/**
 * Verschlüsseltes DNS, stark vereinfacht, aber mit echtem Verbindungsaufbau über TLS:
 *
 * - DNS over TLS (DoT, RFC 7858) über TCP 853.
 * - DNS over HTTPS (DoH, RFC 8484) über TCP 443 (HTTP-artige Anfrage auf `/dns-query`).
 *
 * Der Lerneffekt: Eine klassische DNS-Abfrage (UDP 53) zeigt im Mitschnitt den gefragten
 * Namen im Klartext; DoT und DoH laufen über eine verschlüsselte TCP-Verbindung, sodass der
 * Mitschnitt nur «TLS» mit Geheimtext zeigt – der Name bleibt verborgen (Datenschutz, Zensur).
 *
 * Beide nutzen dieselbe Zonen- und Weiterleitungslogik wie der klassische Dienst
 * (`DnsServer.query`). Es werden keine echten TLS-Schlüssel ausgehandelt – die Verschlüsselung
 * ist wie überall in leyoNET nachgebildet (das Datensegment ist als `tls` markiert).
 */
import type { DnsRecord, DnsType } from '../model/types';
import { isValidName, normalizeName } from '../net/dns';
import type { DnsServer } from './dns';
import { verifyServerCert } from './pki';
import type { NodeContext } from './simulation';
import type { TcpStack } from './tcp';

export type EncDnsProtocol = 'doh' | 'dot';
export const DOT_PORT = 853;
export const DOH_PORT = 443;
export const DOH_PATH = '/dns-query';

/** Was der verschlüsselte DNS-Server braucht (Teil des HostNode). */
interface EncDnsServerHost {
  readonly tcp: TcpStack;
  readonly ctx: NodeContext;
  readonly dnsService: DnsServer;
}

/** Was der Client braucht (Teil des HostNode). */
export interface EncDnsClientHost {
  readonly tcp: TcpStack;
  readonly ctx: NodeContext;
  readonly resolver: { resolveAddress(name: string, done: (result: { ok: boolean; ip?: string }) => void): void };
}

/** Eine Abfrage, die der Host-Befehl stellt. */
export interface EncDnsRequest {
  protocol: EncDnsProtocol;
  target: string;
  name: string;
  type?: DnsType;
}

/** Antwortzeile aus den Einträgen bauen: «A/93.184.216.34,CNAME/www.example». */
function encodeAnswers(answers: DnsRecord[]): string {
  return answers.map((r) => `${r.type}/${r.value}`).join(',');
}

/**
 * Verschlüsselten DNS-Server einrichten: DoT (Port 853) und DoH (Port 443). Beide hören nur,
 * wenn der DNS-Dienst läuft und das jeweilige Protokoll eingeschaltet ist.
 */
export function startEncryptedDns(host: EncDnsServerHost) {
  const enabled = (protocol: EncDnsProtocol) => {
    const config = host.ctx.device()?.dnsServer;
    return config ? (protocol === 'doh' ? !!config.doh : !!config.dot) : false;
  };

  // Mit installiertem Server-Zertifikat zeigt der Server es beim Öffnen vor (wie ein HTTPS-Server).
  const greet = (conn: { write(data: string): void }) => {
    const cert = host.ctx.device()?.serverCert;
    if (cert) conn.write(`CERT ${JSON.stringify(cert)}\n`);
  };

  // DoT: verschlüsselte TCP-Verbindung auf 853, eine Anfrage je Verbindung.
  host.tcp.listen(DOT_PORT, () => {
    if (!enabled('dot')) return null;
    let buffer = '';
    let answered = false;
    return {
      onOpen: greet,
      onData: (conn, data) => {
        buffer += data;
        const line = buffer.split('\n')[0];
        if (answered || !buffer.includes('\n') || !line) return;
        answered = true;
        const [, type = 'A', ...rest] = line.trim().split(' ');
        const name = rest.join(' ');
        serve(host, 'dot', conn.remote.ip, name, type as DnsType, (reply) => {
          conn.write(reply);
          conn.close();
        });
      },
      onEnd: (conn) => conn.close(),
    };
  });

  // DoH: HTTP-artige Anfrage über TLS auf 443, Pfad /dns-query.
  host.tcp.listen(DOH_PORT, () => {
    if (!enabled('doh')) return null;
    let buffer = '';
    let answered = false;
    return {
      onOpen: greet,
      onData: (conn, data) => {
        buffer += data;
        const line = buffer.split('\n')[0];
        if (answered || !buffer.includes('\n') || !line) return;
        answered = true;
        const [method = '', path = '', type = 'A', ...rest] = line.trim().split(' ');
        const name = rest.join(' ');
        if (method !== 'POST' || path !== DOH_PATH) {
          conn.write('404\r\n');
          conn.close();
          return;
        }
        serve(host, 'doh', conn.remote.ip, name, type as DnsType, (reply) => {
          conn.write(reply);
          conn.close();
        });
      },
      onEnd: (conn) => conn.close(),
    };
  });
}

/** Die gemeinsame Abfrage für DoT und DoH: über `DnsServer.query`, dann Antwortzeile bilden. */
function serve(host: EncDnsServerHost, protocol: EncDnsProtocol, client: string, rawName: string, type: DnsType, done: (reply: string) => void) {
  const name = normalizeName(rawName);
  if (!isValidName(name)) return done((protocol === 'doh' ? '400 ' : 'ERR ') + 'badName\r\n');
  host.ctx.print(protocol === 'doh' ? 'doh.served' : 'dot.served', { name, type, client });
  host.dnsService.query({ name, type }, client, (answers, rcode) => {
    const ok = rcode === 'ok' && answers.length > 0;
    const body = ok ? encodeAnswers(answers) : rcode;
    // DoH antwortet immer mit HTTP 200; ein NXDOMAIN steckt dann in der DNS-Nutzlast (hier: body).
    done((protocol === 'doh' ? '200 ' : 'A ') + body + '\r\n');
  });
}

/** Verschlüsseltes DNS vom Endgerät aus abfragen (Befehl `doh`/`dot`). */
export function encDnsClient(host: EncDnsClientHost, req: EncDnsRequest) {
  const ctx = host.ctx;
  const type = req.type ?? 'A';
  // Der Server wird fast immer mit seiner Adresse genannt (klassisches DNS wäre sonst nötig,
  // um den verschlüsselten DNS-Server zu finden – ein Henne-Ei-Problem).
  const byIp = /^[0-9.]+$/.test(req.target) || req.target.includes(':');
  // Name für die Zertifikatsprüfung: nur, wenn der Server mit Namen angesprochen wurde (sonst entfällt sie).
  const expectedName = byIp ? null : req.target;
  const start = (ip: string) => connect(host, req.protocol, ip, req.name, type, expectedName);
  if (byIp) return start(req.target);
  host.resolver.resolveAddress(req.target, (result) => {
    if (result.ok && result.ip) start(result.ip);
    else ctx.print(req.protocol === 'doh' ? 'doh.noHost' : 'dot.noHost', { target: req.target });
  });
}

function connect(host: EncDnsClientHost, protocol: EncDnsProtocol, ip: string, name: string, type: DnsType, expectedName: string | null) {
  const ctx = host.ctx;
  const port = protocol === 'doh' ? DOH_PORT : DOT_PORT;
  let buffer = '';
  let done = false;
  // Handschlag: Schickt der Server ein Zertifikat («CERT …»), wird es geprüft, bevor die Antwort zählt.
  let certChecked = false;
  let certStarted = false;
  ctx.print(protocol === 'doh' ? 'doh.connecting' : 'dot.connecting', { server: ip, name });
  const finish = (reply: string) => {
    if (done) return;
    done = true;
    const line = reply.trim();
    const prefix = protocol === 'doh' ? 'doh' : 'dot';
    // DoH: «200 <einträge>» / «404» / «400 …»; DoT: «A <einträge>» / «nxdomain» …
    const body = line.replace(/^(200|A)\s*/, '');
    if (/^(200|A)\b/.test(line) && body && !['nxdomain', 'nodata', 'servfail'].includes(body)) {
      const first = body.split(',')[0] ?? '';
      const [, value = ''] = first.split('/');
      ctx.print(`${prefix}.answer`, { name, value, all: body.split(',').map((p) => p.split('/').join(' ')).join(', ') });
    } else if (body === 'nxdomain' || line === '404') {
      ctx.print(`${prefix}.nxdomain`, { name });
    } else {
      ctx.print(`${prefix}.servfail`, { name });
    }
  };
  const conn = host.tcp.connect(
    ip,
    port,
    {
      onOpen: (c) => c.write(protocol === 'doh' ? `POST ${DOH_PATH} ${type} ${name}\r\n` : `Q ${type} ${name}\r\n`),
      onData: (c, data) => {
        buffer += data;
        // Zuerst, falls vorhanden, die Zertifikatszeile abarbeiten.
        if (!certChecked && !certStarted) {
          const nl = buffer.indexOf('\n');
          if (nl < 0) return;
          const firstLine = buffer.slice(0, nl);
          if (firstLine.startsWith('CERT ')) {
            certStarted = true;
            buffer = buffer.slice(nl + 1);
            verifyServerCert(host, firstLine, expectedName, (result) => {
              if (done) return;
              if (!result.ok) {
                done = true;
                ctx.print(`encdns.cert.${result.reason}`, { server: ip, name });
                return c.close();
              }
              certChecked = true;
              ctx.print('encdns.secure', { server: ip, subject: result.cert.subject });
              if (buffer.includes('\n')) {
                finish(buffer);
                c.close();
              }
            });
            return;
          }
          // Keine Zertifikatszeile: Server ohne Zertifikat (opportunistisch), wie bisher.
          certChecked = true;
        }
        if (certChecked && buffer.includes('\n')) {
          finish(buffer);
          c.close();
        }
      },
      onClose: () => finish(buffer || ''),
      onError: (_c, error) => {
        if (done) return;
        done = true;
        ctx.print(error === 'refused' || error === 'reset' ? `${protocol}.off` : `${protocol}.noHost`, { target: ip, name });
      },
    },
    true,
  );
  if (!conn) ctx.print(`${protocol}.noHost`, { target: ip, name });
}
