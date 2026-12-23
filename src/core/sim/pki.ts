/**
 * OCSP (Online Certificate Status Protocol, RFC 6960), stark vereinfacht: Statt binär kodierter
 * Anfragen über HTTP schickt der Client eine kurze Textzeile «OCSP <Seriennummer>» über TCP an die
 * CA, die mit `good`, `revoked` oder `unknown` antwortet. So lässt sich der Widerruf eines
 * Zertifikats im Mitschnitt verfolgen. Echte OCSP-Antworten sind signiert und über HTTP verpackt –
 * das lassen wir für den Unterricht weg (siehe docs/protokolle.md).
 */
import { parseIp } from '../net/ipv4';
import { parseIp6 } from '../net/ipv6';
import type { CaConfig } from '../model/types';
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
