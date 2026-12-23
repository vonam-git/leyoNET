/**
 * Reverse Proxy auf Schicht 7 (inhaltsbewusst, wie nginx oder ein Apache-Virtualhost): Er nimmt
 * HTTP (Port 80) an, liest aus der Anfrage den **Host-Kopf** und den **Pfad** und leitet sie an
 * den passenden Webserver dahinter weiter. So liegen mehrere Websites hinter einer Adresse (nach
 * Hostname getrennt) oder Teile einer Website auf verschiedenen Servern (nach Pfad). Anders als der
 * Load Balancer (Schicht 4) sieht der Reverse Proxy den Inhalt und setzt den Kopf `X-Forwarded-For`
 * mit der echten Client-Adresse.
 *
 * Vereinfacht: ein Request je Verbindung, GET. Mit installiertem Server-Zertifikat terminiert der
 * Proxy zusätzlich **HTTPS auf Port 443**: Er zeigt dem Browser sein Zertifikat vor (CERT-Zeile,
 * geprüft wie beim Webserver), entschlüsselt und leitet die Anfrage im Klartext (Port 80) an den
 * passenden Server dahinter weiter – das übliche «TLS-Offloading».
 */
import { parseRequest } from '../net/http';
import { parseIp } from '../net/ipv4';
import { parseIp6 } from '../net/ipv6';
import type { ProxyRule, ReverseProxyConfig } from '../model/types';
import type { NodeContext } from './simulation';
import type { TcpConnection, TcpHandlers, TcpStack } from './tcp';

export const PROXY_HTTP_PORT = 80;
export const PROXY_HTTPS_PORT = 443;

export interface ReverseProxyHost {
  readonly ctx: NodeContext;
  readonly tcp: TcpStack;
  readonly resolver: { resolveAddress(name: string, done: (result: { ok: boolean; ip?: string }) => void): void };
}

/** Host-Kopf ohne Port (und ohne eckige Klammern bei IPv6). */
function hostOnly(header: string): string {
  const h = header.trim();
  if (h.startsWith('[')) return h.slice(1, h.indexOf(']') > 0 ? h.indexOf(']') : h.length);
  return (h.split(':')[0] ?? '').toLowerCase();
}

/** Erste passende Regel: Host-Kopf und Pfad-Präfix müssen passen (leer = passt immer). */
function match(rules: ProxyRule[], host: string, path: string): ProxyRule | undefined {
  return rules.find((r) => (!r.host || r.host.toLowerCase() === host) && (!r.pathPrefix || path === r.pathPrefix || path.startsWith(r.pathPrefix)));
}

export class ReverseProxy {
  constructor(private readonly host: ReverseProxyHost) {
    host.tcp.listenAny((conn) => this.#accept(conn));
  }

  get #config() {
    return this.host.ctx.device()?.reverseProxy;
  }

  #accept(client: TcpConnection): TcpHandlers | null {
    const config = this.#config;
    if (!config) return null;
    const device = this.host.ctx.device();
    const cert = device?.serverCert;
    // Port 80 immer; Port 443 nur mit installiertem Server-Zertifikat (TLS-Terminierung).
    const secure = client.local.port === PROXY_HTTPS_PORT;
    if (secure) {
      if (!cert) return null;
    } else if (client.local.port !== PROXY_HTTP_PORT) {
      return null;
    }
    let buffer = '';
    let handled = false;
    return {
      onOpen: secure && cert ? (c) => c.write(`CERT ${JSON.stringify(cert)}\n`) : undefined,
      onData: (_c, data) => {
        buffer += data;
        if (handled) return;
        const request = parseRequest(buffer);
        if (!request) return;
        handled = true;
        this.#route(client, config, request.method, request.path, request.headers['host'] ?? '', secure);
      },
      onEnd: (c) => c.close(),
    };
  }

  #route(client: TcpConnection, config: ReverseProxyConfig, method: string, path: string, hostHeader: string, secure: boolean) {
    const host = hostOnly(hostHeader);
    const rule = match(config.rules, host, path);
    if (!rule) {
      this.host.ctx.print('proxy.noRule', { host: host || '—', path });
      client.write('HTTP/1.1 404 Not Found\r\nServer: leyoNET\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\nNo matching proxy rule');
      return client.close();
    }
    const start = (ip: string) => this.#forward(client, rule, ip, method, path, hostHeader, secure);
    if (parseIp(rule.backend) !== null || parseIp6(rule.backend) !== null) return start(rule.backend);
    this.host.resolver.resolveAddress(rule.backend, (result) => {
      if (result.ok && result.ip) start(result.ip);
      else this.#badGateway(client, rule.backend);
    });
  }

  /** Zeigt eine Regel auf den Proxy selbst, würde die Weiterleitung endlos kreisen – das verhindern wir. */
  #isSelf(ip: string): boolean {
    return (this.host.ctx.device()?.interfaces ?? []).some((i) => i.ip === ip);
  }

  #forward(client: TcpConnection, rule: ProxyRule, ip: string, method: string, path: string, hostHeader: string, secure: boolean) {
    if (this.#isSelf(ip)) return this.#badGateway(client, rule.backend);
    this.host.ctx.print('proxy.forward', { host: rule.host || hostOnly(hostHeader) || '—', path, backend: rule.backend });
    // Anfrage an den Server dahinter neu aufbauen: echte Client-Adresse als X-Forwarded-For,
    // X-Forwarded-Proto zeigt dem Backend, dass der Client über HTTPS kam (TLS endet am Proxy).
    const upstreamRequest = [`${method} ${path} HTTP/1.1`, `Host: ${hostHeader || rule.backend}`, `X-Forwarded-For: ${client.remote.ip}`, `X-Forwarded-Proto: ${secure ? 'https' : 'http'}`, 'User-Agent: leyoNET', 'Connection: close', '', ''].join('\r\n');
    let opened = false;
    const upstream = this.host.tcp.connect(ip, PROXY_HTTP_PORT, {
      onOpen: (c) => {
        opened = true;
        c.write(upstreamRequest);
      },
      onData: (_c, data) => client.write(data),
      onEnd: (c) => {
        client.close();
        c.close();
      },
      onError: () => {
        if (!opened) this.#badGateway(client, rule.backend);
      },
    });
    if (!upstream) this.#badGateway(client, rule.backend);
  }

  #badGateway(client: TcpConnection, backend: string) {
    this.host.ctx.print('proxy.badGateway', { backend });
    client.write('HTTP/1.1 502 Bad Gateway\r\nServer: leyoNET\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\nBackend not reachable');
    client.close();
  }
}
