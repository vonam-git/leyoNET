/**
 * Dateifreigabe eines NAS (Netzwerkspeicher), stark vereinfacht, aber mit echtem Verbindungsaufbau:
 *
 * - SMB über TCP 445 (Microsoft-Protokoll, offene Spezifikation [MS-SMB2], kein RFC).
 * - NFS über TCP 2049 (RFC 8881).
 *
 * Ein Client «verbindet» eine Freigabe: Er baut eine TCP-Verbindung zum NAS auf und schickt den
 * Freigabenamen; der NAS antwortet mit der Liste der Dateien in der Freigabe (oder einer Absage,
 * wenn es die Freigabe nicht gibt). Es werden keine echten Datei-Inhalte gespeichert oder
 * übertragen – die Dateinamen dienen nur der Veranschaulichung. In der Paketliste erscheinen die
 * Nachrichten als SMB bzw. NFS (Beschriftung nach Port, siehe `protocol.ts`).
 */
import { parseIp } from '../net/ipv4';
import { parseIp6 } from '../net/ipv6';
import type { FileShareConfig } from '../model/types';
import type { TcpHandlers } from './tcp';

export type ShareProtocol = 'smb' | 'nfs';
export const SMB_PORT = 445;
export const NFS_PORT = 2049;
export const SHARE_PORT: Record<ShareProtocol, number> = { smb: SMB_PORT, nfs: NFS_PORT };

/** Die Gegenstelle, die der Server und der Client brauchen (Teil von HostNode). */
interface ShareHost {
  readonly ctx: {
    device(): { fileShare?: FileShareConfig; name?: string } | undefined;
    print(code: string, params?: Record<string, string | number>): void;
  };
  readonly tcp: { connect(ip: string, port: number, handlers: TcpHandlers, secure?: boolean): unknown };
  readonly resolver: { resolveAddress(name: string, cb: (r: { ok: boolean; ip?: string }) => void): void };
}

/** Freigabe im eingeschalteten Protokoll finden (Name ohne Gross-/Kleinschreibung). */
function findShare(config: FileShareConfig, protocol: ShareProtocol, share: string) {
  if (!config[protocol]) return { off: true as const };
  const found = config.shares.find((s) => s.name.toLowerCase() === share.toLowerCase());
  return { off: false as const, share: found };
}

/** Server-Handler für eine eingehende SMB-/NFS-Verbindung auf dem NAS. */
export function fileShareServe(host: ShareHost, protocol: ShareProtocol): TcpHandlers | null {
  const config = host.ctx.device()?.fileShare;
  if (!config || !config[protocol]) return null;
  let buffer = '';
  return {
    onData: (conn, data) => {
      buffer = (buffer + data).slice(-512);
      const nl = buffer.indexOf('\n');
      if (nl < 0) return;
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      const m = /^MOUNT\s+(\S+)$/.exec(line);
      if (!m) return conn.write('DENY bad\n');
      const name = m[1]!;
      const res = findShare(config, protocol, name);
      if (res.off || !res.share) {
        conn.write('DENY none\n');
      } else {
        const files = res.share.files ?? [];
        conn.write(`OK ${files.join(',')}\n`);
        host.ctx.print(`${protocol}.served`, { share: res.share.name, client: conn.remote.ip });
      }
    },
  };
}

export interface ShareRequest {
  protocol: ShareProtocol;
  target: string;
  share: string;
}

/** Client: eine Freigabe auf einem NAS verbinden und ihren Inhalt anzeigen. */
export function fileShareClient(host: ShareHost, req: ShareRequest) {
  const ctx = host.ctx;
  const start = (ip: string) => {
    ctx.print(`${req.protocol}.connecting`, { target: ip, share: req.share });
    let done = false;
    const conn = host.tcp.connect(ip, SHARE_PORT[req.protocol], {
      onOpen: (c) => c.write(`MOUNT ${req.share}\n`),
      onData: (c, data) => {
        if (done) return;
        done = true;
        const line = data.trim();
        if (line.startsWith('OK')) {
          const files = line.slice(2).trim().split(',').map((f) => f.trim()).filter(Boolean);
          if (files.length) ctx.print(`${req.protocol}.listing`, { share: req.share, files: files.join(', ') });
          else ctx.print(`${req.protocol}.empty`, { share: req.share });
        } else {
          ctx.print(`${req.protocol}.noShare`, { share: req.share });
        }
        c.close();
      },
      // Schliesst die Verbindung ohne Antwort: Dienst nicht eingeschaltet → «Freigabe nicht gefunden».
      onClose: () => {
        if (done) return;
        done = true;
        ctx.print(`${req.protocol}.noShare`, { share: req.share });
      },
      // Abgewiesen (RST, Dienst aus) → «nicht gefunden»; sonst (nicht erreichbar) → Hinweis.
      onError: (_c, error) => {
        if (done) return;
        done = true;
        ctx.print(error === 'refused' ? `${req.protocol}.noShare` : `${req.protocol}.off`, error === 'refused' ? { share: req.share } : { target: ip });
      },
    });
    if (!conn) ctx.print(`${req.protocol}.off`, { target: ip });
  };
  if (parseIp(req.target) !== null || parseIp6(req.target) !== null) {
    start(req.target);
    return;
  }
  host.resolver.resolveAddress(req.target, (result) => {
    if (result.ok && result.ip) start(result.ip);
    else ctx.print(`${req.protocol}.noHost`, { target: req.target });
  });
}
