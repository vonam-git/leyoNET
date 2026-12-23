/**
 * OCSP (Online Certificate Status Protocol, RFC 6960), stark vereinfacht: Statt binär kodierter
 * Anfragen über HTTP schickt der Client eine kurze Textzeile «OCSP <Seriennummer>» über TCP an die
 * CA, die mit `good`, `revoked` oder `unknown` antwortet. So lässt sich der Widerruf eines
 * Zertifikats im Mitschnitt verfolgen. Echte OCSP-Antworten sind signiert und über HTTP verpackt –
 * das lassen wir für den Unterricht weg (siehe docs/protokolle.md).
 */
import { parseIp } from '../net/ipv4';
import { parseIp6 } from '../net/ipv6';
import { DEFAULT_PKI_DATE, verifyPresented, type PresentedVerdict } from '../model/pki';
import type { CaConfig, Certificate } from '../model/types';
import type { TcpHandlers } from './tcp';

export const OCSP_PORT = 2560;

export type OcspStatus = 'good' | 'revoked' | 'unknown';

interface OcspHost {
  readonly ctx: {
    device(): { ca?: CaConfig; name?: string } | undefined;
    print(code: string, params?: Record<string, string | number>): void;
  };
  readonly tcp: { connect(ip: string, port: number, handlers: TcpHandlers, secure?: boolean): unknown };
  readonly resolver: { resolveAddress(name: string, cb: (r: { ok: boolean; ip?: string }) => void): void };
}

/** Status einer Seriennummer nach der Ausstellungsliste der CA. */
export function ocspStatus(ca: CaConfig, serial: string): OcspStatus {
  const entry = ca.issued.find((i) => i.cert.serial === serial);
  if (!entry) return 'unknown';
  return entry.revoked ? 'revoked' : 'good';
}

/** Server-Handler: die CA beantwortet eine OCSP-Statusabfrage. */
export function ocspServe(host: OcspHost): TcpHandlers | null {
  const ca = host.ctx.device()?.ca;
  if (!ca) return null;
  let buffer = '';
  return {
    onData: (conn, data) => {
      buffer = (buffer + data).slice(-256);
      const nl = buffer.indexOf('\n');
      if (nl < 0) return;
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      const m = /^OCSP\s+(\S+)$/.exec(line);
      if (!m) return conn.write('error\n');
      const serial = m[1]!;
      const status = ocspStatus(host.ctx.device()?.ca ?? ca, serial);
      conn.write(`${status}\n`);
      host.ctx.print('ocsp.served', { serial, status });
    },
  };
}

export interface OcspRequest {
  target: string;
  serial: string;
}

/** Client: den Status eines Zertifikats bei der CA erfragen. */
export function ocspClient(host: OcspHost, req: OcspRequest, done?: (status: OcspStatus | 'off') => void) {
  const ctx = host.ctx;
  const finish = (result: OcspStatus | 'off') => done?.(result);
  const start = (ip: string) => {
    ctx.print('ocsp.asking', { target: ip, serial: req.serial });
    let answered = false;
    const conn = host.tcp.connect(ip, OCSP_PORT, {
      onOpen: (c) => c.write(`OCSP ${req.serial}\n`),
      onData: (c, data) => {
        if (answered) return;
        answered = true;
        const status = data.trim() as OcspStatus;
        ctx.print(`ocsp.${status === 'good' || status === 'revoked' || status === 'unknown' ? status : 'unknown'}`, { serial: req.serial });
        finish(status === 'good' || status === 'revoked' || status === 'unknown' ? status : 'unknown');
        c.close();
      },
      onClose: () => {
        if (answered) return;
        answered = true;
        ctx.print('ocsp.off', { target: ip });
        finish('off');
      },
      onError: (_c, error) => {
        if (answered) return;
        answered = true;
        ctx.print('ocsp.off', { target: ip });
        finish('off');
        void error;
      },
    });
    if (!conn) {
      ctx.print('ocsp.off', { target: ip });
      finish('off');
    }
  };
  if (parseIp(req.target) !== null || parseIp6(req.target) !== null) {
    start(req.target);
    return;
  }
  host.resolver.resolveAddress(req.target, (result) => {
    if (result.ok && result.ip) start(result.ip);
    else {
      ctx.print('ocsp.noHost', { target: req.target });
      finish('off');
    }
  });
}

/** Ergebnis der Zertifikatsprüfung: «none» = kein/kaputtes Zertifikat, «revoked» = per OCSP widerrufen. */
export type CertVerdict = PresentedVerdict | 'none' | 'revoked';

/** Was der Prüfhelfer braucht: Trust Store, simuliertes Datum, OCSP-Verbindung. */
export interface CertCheckHost {
  readonly ctx: {
    device(): { ca?: CaConfig; name?: string; trustedCas?: string[] } | undefined;
    topology(): { pkiDate?: string };
    print(code: string, params?: Record<string, string | number>): void;
  };
  readonly tcp: { connect(ip: string, port: number, handlers: TcpHandlers, secure?: boolean): unknown };
  readonly resolver: { resolveAddress(name: string, cb: (r: { ok: boolean; ip?: string }) => void): void };
}

/**
 * Ein vom Server vorgezeigtes Zertifikat («CERT <json>») prüfen: Kette/Name/Gültigkeit (`verifyPresented`)
 * und danach den Widerruf über OCSP. `expectedName === null` überspringt die Namensprüfung (Verbindung
 * per IP, z.B. DoT). Gemeinsam für Browser-artige Clients (verschlüsseltes DNS, Syslog/TLS).
 */
export function verifyServerCert(host: CertCheckHost, line: string, expectedName: string | null, done: (result: { ok: true; cert: Certificate } | { ok: false; reason: CertVerdict }) => void) {
  const m = /^CERT (.+)$/.exec(line.trim());
  let cert: Certificate | undefined;
  if (m) {
    try {
      cert = JSON.parse(m[1]!) as Certificate;
    } catch {
      cert = undefined;
    }
  }
  if (!cert || typeof cert.subject !== 'string') return done({ ok: false, reason: 'none' });
  const today = host.ctx.topology().pkiDate ?? DEFAULT_PKI_DATE;
  const trusted = host.ctx.device()?.trustedCas ?? [];
  const verdict = verifyPresented(cert, expectedName, today, trusted);
  if (verdict !== 'ok') return done({ ok: false, reason: verdict });
  if (!cert.ocsp) return done({ ok: true, cert });
  ocspClient(host, { target: cert.ocsp, serial: cert.serial }, (status) => {
    if (status === 'revoked') return done({ ok: false, reason: 'revoked' });
    done({ ok: true, cert });
  });
}
