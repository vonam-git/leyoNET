import { parseIp } from '../net/ipv4';
import { parseIp6 } from '../net/ipv6';
import { buildRequest, buildResponse, decodeUtf8, formatUrl, imagePaths, parseRequest, parseResponse, parseUrl, serve, type HttpResponse, type Url as ParsedUrl } from '../net/http';
import { DEFAULT_PKI_DATE, verifyPresented } from '../model/pki';
import type { Certificate, WebFile } from '../model/types';
import type { DnsResolver } from './dns';
import { HTTP_PORT } from './frames';
import { ocspClient } from './pki';
import type { NodeContext } from './simulation';
import type { TcpConnection, TcpStack } from './tcp';

export const HTTPS_PORT = 443;

/** Ein Schritt beim Laden einer Seite; die Oberfläche übersetzt Code und Parameter. */
export interface BrowserStep {
  time: number;
  code: string;
  params?: Record<string, string | number>;
}

export interface BrowserState {
  url: string;
  status: 'loading' | 'done' | 'error';
  steps: BrowserStep[];
  response?: HttpResponse;
  /** Vollständige Antwort als Text, für die Quelltext-Ansicht. */
  raw?: string;
  /** Nachgeladene Bilder der Seite: Pfad → data:-URL. */
  images?: Record<string, string>;
  /** Bei https und erfolgreicher Zertifikatsprüfung: Verbindung ist sicher (Schloss). */
  secure?: boolean;
  /** Das vom Server vorgezeigte Zertifikat (für die Anzeige). */
  cert?: Certificate;
}

interface HttpHost {
  readonly ctx: NodeContext;
  readonly resolver: DnsResolver;
  readonly tcp: TcpStack;
}

/**
 * Webbrowser: Name per DNS auflösen, TCP-Verbindung zu Port 80 aufbauen,
 * GET senden, Antwort lesen, bis der Server die Verbindung schliesst.
 */
export class HttpClient {
  state: BrowserState | null = null;
  #run = 0;

  constructor(private readonly host: HttpHost) {}

  #step(code: string, params?: BrowserStep['params']) {
    this.state?.steps.push({ time: this.host.ctx.now, code, ...(params ? { params } : {}) });
  }

  #fail(code: string, params?: BrowserStep['params']) {
    this.#step(code, params);
    if (this.state) this.state.status = 'error';
  }

  #loadImages(ip: string, url: ParsedUrl, paths: string[], run: number) {
    loadImagesImpl(this, this.host, ip, url, paths, () => run === this.#run);
  }

  /**
   * Vereinfachter TLS-Handschlag: Der Server schickt zuerst «CERT <json>». Der Browser prüft die
   * Kette (Name, Gültigkeit, Trust Store) und danach den Widerruf über OCSP. `done(true)` setzt die
   * Anfrage fort, `done(false)` bricht mit einer Zertifikatswarnung ab.
   */
  #handshake(line: string, url: ParsedUrl, _ip: string, run: number, done: (ok: boolean) => void) {
    const current = () => run === this.#run;
    const m = /^CERT (.+)$/.exec(line.trim());
    let cert: Certificate | undefined;
    if (m) {
      try {
        cert = JSON.parse(m[1]!) as Certificate;
      } catch {
        cert = undefined;
      }
    }
    if (!cert || typeof cert.subject !== 'string') {
      this.#fail('browser.cert.none', { host: url.host });
      return done(false);
    }
    if (this.state) this.state.cert = cert;
    this.#step('browser.tls', { host: url.host });
    const today = this.host.ctx.topology().pkiDate ?? DEFAULT_PKI_DATE;
    const trusted = this.host.ctx.device()?.trustedCas ?? [];
    const verdict = verifyPresented(cert, url.host, today, trusted);
    if (verdict !== 'ok') {
      this.#fail(`browser.cert.${verdict}`, { host: url.host, issuer: cert.issuer });
      return done(false);
    }
    if (!cert.ocsp) {
      this.#secured(cert);
      return done(true);
    }
    this.#step('browser.ocsp', { serial: cert.serial });
    ocspClient(this.host, { target: cert.ocsp, serial: cert.serial }, (status) => {
      if (!current()) return done(false);
      if (status === 'revoked') {
        this.#fail('browser.cert.revoked', { host: url.host });
        return done(false);
      }
      this.#secured(cert!);
      done(true);
    });
  }

  #secured(cert: Certificate) {
    if (this.state) this.state.secure = true;
    this.#step('browser.secure', { subject: cert.subject });
  }

  get(urlText: string) {
    const run = ++this.#run;
    const url = parseUrl(urlText);
    if (typeof url === 'string') {
      this.state = { url: urlText.trim(), status: 'error', steps: [] };
      this.#fail(`browser.${url}`, { url: urlText.trim() });
      return;
    }
    this.state = { url: formatUrl(url), status: 'loading', steps: [] };
    const current = () => run === this.#run;

    const connect = (ip: string) => {
      this.#step('browser.connect', { ip, port: url.port });
      let buffer = '';
      let complete = false;
      // Bei https wird erst das Zertifikat geprüft, dann die Anfrage gesendet.
      let tlsReady = !url.secure;
      const finishWith = (response: HttpResponse) => {
        complete = true;
        if (!current() || !this.state) return;
        this.state.response = response;
        // Quelltext lesbar: Kopf und Text dekodiert, Bilder nur mit Grösse.
        this.state.raw = response.dataUrl ? `${buffer.slice(0, buffer.indexOf('\r\n\r\n'))}\r\n\r\n[${response.size} Bytes]` : decodeUtf8(buffer);
        this.#step('browser.response', { status: response.status, reason: response.reason, size: response.size });
        // Eingebundene Bilder wie ein echter Browser mit eigenen Anfragen nachladen.
        const images = response.status === 200 && !response.dataUrl ? imagePaths(response.body, url.path) : [];
        if (images.length) this.#loadImages(ip, url, images, run);
        else this.state.status = 'done';
      };
      const sendRequest = (c: TcpConnection) => {
        this.#step('browser.request', { path: url.path, host: url.host });
        c.write(buildRequest(url));
      };
      const conn = this.host.tcp.connect(
        ip,
        url.port,
        {
          onOpen: (c) => {
            if (!current()) return c.close();
            this.#step('browser.connected', { ip, port: url.port, localPort: c.local.port });
            if (!url.secure) sendRequest(c);
            // Bei https wartet der Browser auf das Zertifikat des Servers (CERT …).
          },
          onData: (c, data) => {
            buffer += data;
            if (!tlsReady) {
              const nl = buffer.indexOf('\n');
              if (nl < 0) return;
              const line = buffer.slice(0, nl);
              buffer = buffer.slice(nl + 1);
              this.#handshake(line, url, ip, run, (ok) => {
                if (!current()) return c.close();
                if (!ok) return c.close();
                tlsReady = true;
                sendRequest(c);
                const rest = parseResponse(buffer);
                if (rest && !complete) finishWith(rest);
              });
              return;
            }
            const response = parseResponse(buffer);
            if (response && !complete) finishWith(response);
          },
          onEnd: (c) => {
            if (!complete && tlsReady) {
              const response = parseResponse(buffer, true);
              if (response) finishWith(response);
              else if (current()) this.#fail('browser.incomplete');
            }
            c.close();
          },
          onClose: () => {
            if (current()) this.#step('browser.closed');
          },
          onError: (_c, error) => {
            if (current() && !complete) this.#fail(`browser.tcp.${error}`, { ip, port: url.port });
          },
        },
        url.secure,
      );
      if (!conn) this.#fail('browser.noAddress');
    };

    if (parseIp(url.host) !== null || parseIp6(url.host) !== null) return connect(url.host);
    this.#step('browser.resolve', { host: url.host });
    this.host.resolver.resolveAddress(url.host, (result) => {
      if (!current()) return;
      if (!result.ok) return this.#fail(`browser.dns.${result.error === 'nodata' ? 'nxdomain' : result.error}`, { host: url.host, server: result.server });
      const ip = result.ip;
      this.#step(result.cached ? 'browser.resolvedCached' : 'browser.resolved', { host: url.host, ip, server: result.server });
      connect(ip);
    });
  }
}

/** Bilder einer Seite nacheinander laden, je mit eigener TCP-Verbindung (HTTP/1.1 mit «Connection: close»). */
function loadImagesImpl(client: HttpClient, host: HttpHost, ip: string, url: ParsedUrl, paths: string[], isCurrent: () => boolean) {
  const state = client.state;
  if (!state) return;
  state.images = {};
  const next = (i: number) => {
    if (!isCurrent()) return;
    const path = paths[i];
    if (path === undefined) {
      state.status = 'done';
      return;
    }
    let buffer = '';
    let done = false;
    // Bei https schickt der Server zuerst das Zertifikat (CERT …); die Seite ist bereits geprüft.
    let tlsSkipped = !url.secure;
    const finish = (response: HttpResponse | null) => {
      if (done) return;
      done = true;
      if (response?.dataUrl && state.images) state.images[path] = response.dataUrl;
      state.steps.push({ time: host.ctx.now, code: 'browser.image', params: { path, status: response?.status ?? 0, size: response?.size ?? 0 } });
      next(i + 1);
    };
    const conn = host.tcp.connect(
      ip,
      url.port,
      {
        onOpen: (c) => {
          if (!url.secure) c.write(buildRequest({ ...url, path }));
        },
        onData: (c, data) => {
          buffer += data;
          if (!tlsSkipped) {
            const nl = buffer.indexOf('\n');
            if (nl < 0) return;
            buffer = buffer.slice(nl + 1);
            tlsSkipped = true;
            c.write(buildRequest({ ...url, path }));
          }
          const response = parseResponse(buffer);
          if (response) finish(response);
        },
        onEnd: (c) => {
          finish(parseResponse(buffer, true));
          c.close();
        },
        onError: () => finish(null),
      },
      url.secure,
    );
    if (!conn) finish(null);
  };
  next(0);
}

/** Webserver-Dienst: HTTP auf Port 80 und – mit installiertem Zertifikat – HTTPS auf Port 443. */
export class HttpServer {
  constructor(private readonly host: HttpHost) {
    host.tcp.listen(HTTP_PORT, () => (this.host.ctx.device()?.webServer ? this.#serve(false) : null));
    // HTTPS nur, wenn ein Server-Zertifikat installiert ist; über listenAny, damit es neben DoH (443) besteht.
    host.tcp.listenAny((conn) => {
      if (conn.local.port !== HTTPS_PORT) return null;
      const device = this.host.ctx.device();
      if (!device?.webServer || !device.serverCert) return null;
      return this.#serve(true);
    });
    // Container-Host: veröffentlichte Ports (Host → Container) liefern die Webseite des Containers
    // (Container-Port 80). Das entspricht der Portveröffentlichung mit DNAT auf den Container.
    host.tcp.listenAny((conn) => {
      const container = this.#publishedContainer(conn.local.port);
      if (!container) return null;
      return this.#serve(false, () => this.#publishedContainer(conn.local.port)?.web);
    });
  }

  /** Container, dessen veröffentlichter Host-Port (auf Container-Port 80 mit Webseite) hier ankommt. */
  #publishedContainer(hostPort: number) {
    return this.host.ctx.device()?.containerHost?.containers.find(
      (c) => c.web?.length && c.publish?.some((p) => p.hostPort === hostPort && p.containerPort === HTTP_PORT),
    );
  }

  /** Behandelt eine Verbindung; bei https schickt der Server zuerst sein Zertifikat (CERT <json>). */
  #serve(secure: boolean, filesFn?: () => WebFile[] | undefined) {
    let buffer = '';
    let answered = false;
    return {
      onOpen: secure
        ? (conn: TcpConnection) => {
            const cert = this.host.ctx.device()?.serverCert;
            if (cert) conn.write(`CERT ${JSON.stringify(cert)}\n`);
          }
        : undefined,
      onData: (conn: TcpConnection, data: string) => {
        buffer += data;
        const request = parseRequest(buffer);
        const files = filesFn ? filesFn() : this.host.ctx.device()?.webServer?.files;
        if (!request || answered || !files) return;
        answered = true;
        const { status, body, type } = serve(files, request, { serverName: this.host.ctx.device()?.name ?? '', serverAddr: conn.local.ip, remoteAddr: conn.remote.ip });
        this.host.ctx.print('http.request', { method: request.method, path: request.path, status, client: conn.remote.ip, scheme: secure ? 'https' : 'http' });
        conn.write(buildResponse(status, body, type));
        conn.close();
      },
      onEnd: (conn: TcpConnection) => conn.close(),
    };
  }
}
