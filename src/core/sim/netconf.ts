/**
 * Geräteseite der modellbasierten API-Konfiguration auf Routern und Firewalls.
 *
 * - NETCONF (RFC 6241) als SSH-Subsystem auf Port 830: wie bei SSH tauschen beide Seiten zuerst
 *   ihre Version im Klartext aus, danach sind die Nachrichten verschleiert (seal/unseal), damit in
 *   der Paketliste keine Passwörter oder Werte lesbar sind.
 * - RESTCONF (RFC 8040) über HTTPS auf Port 443: eine HTTP-artige Anfrage (GET/PUT auf
 *   `/restconf/data`), über TLS übertragen (im Mitschnitt nur Geheimtext).
 *
 * Beide nutzen dasselbe YANG-Modell (RFC 7950): `get-config` liest die Konfiguration als
 * Modellpfade, `edit-config` setzt ein schreibbares Blatt. Die Änderung wird mit `ctx.persist`
 * bleibend übernommen – denselben Weg geht eine per TFTP empfangene Datei – und gilt damit wie
 * jede andere Konfiguration (die Oberfläche übernimmt sie in den Entwurf).
 */
import { parseIp } from '../net/ipv4';
import { parseIp6 } from '../net/ipv6';
import { NETCONF_PORT, RESTCONF_PORT, applyConfigPath, configModel, type ConfigItem } from '../net/netconf';
import type { IpNode } from './ip';
import type { NodeContext } from './simulation';
import { seal, unseal } from './ssh';
import type { TcpStack } from './tcp';

const RESTCONF_PREFIX = '/restconf/data';

/** Zeichenweise Zeilen aus eingehenden Daten (Segmente können Zeilen teilen). */
function lineSplitter() {
  let buffer = '';
  return (data: string): string[] => {
    buffer += data;
    const parts = buffer.split('\r\n');
    buffer = parts.pop() ?? '';
    return parts;
  };
}

/** Stimmt Name und Passwort mit einem eingerichteten Benutzer überein? */
function authorized(ctx: NodeContext, user: string, password: string): boolean {
  const device = ctx.device();
  return !!device?.cli?.users?.some((u) => u.name === user && u.password === password);
}

/** Konfiguration als JSON (Liste aus Pfad und Wert) für get-config. */
function configJson(ctx: NodeContext): string {
  const device = ctx.device();
  return JSON.stringify(device ? configModel(device) : ([] as ConfigItem[]));
}

/**
 * Ein Blatt per edit-config setzen: erst gegen die aktuelle Topologie prüfen (für die Antwort),
 * dann die Änderung bleibend übernehmen. Gibt null bei Erfolg oder den Fehlercode zurück.
 */
function edit(ctx: NodeContext, path: string, value: string): string | null {
  const id = ctx.device()?.id;
  if (!id) return 'unknownDevice';
  const result = applyConfigPath(ctx.topology(), id, path, value);
  if (!result.ok) return result.error.code;
  ctx.persist((t) => {
    const again = applyConfigPath(t, id, path, value);
    return again.ok ? again.value : t;
  });
  return null;
}

/** NETCONF-Server (SSH-Subsystem, Port 830) und RESTCONF-Server (HTTPS, Port 443) einrichten. */
export function startNetconfServer(node: IpNode & { tcp: TcpStack }, ctx: NodeContext) {
  // NETCONF über SSH (verschleierte Zeilen).
  node.tcp.listen(NETCONF_PORT, () => {
    if (!ctx.device()?.netconf) return null;
    const read = lineSplitter();
    let authed = false;
    return {
      onOpen: (conn) => conn.write('SSH-2.0-NetzSim_NETCONF\r\n'),
      onData: (conn, data) => {
        for (const line of read(data)) {
          if (line.startsWith('SSH-')) continue;
          const message = unseal(line);
          if (message === null) continue;
          const [kind, ...rest] = message.split(' ');
          if (kind === 'AUTH') {
            const [user = '', password = ''] = rest;
            authed = authorized(ctx, user, password);
            ctx.print(authed ? 'netconf.server.login' : 'netconf.server.denied', { user, from: conn.remote.ip });
            node.syslog(authed ? 5 : 4, authed ? 'NETCONFLOGIN' : 'NETCONFFAIL', `netconf ${authed ? 'login' : 'failed login'} user ${user} from ${conn.remote.ip}`, { user, from: conn.remote.ip });
            conn.write(seal(authed ? `OK ${ctx.device()!.id}` : 'DENIED') + '\r\n');
            if (!authed) conn.close();
          } else if (kind === 'GET' && authed) {
            conn.write(seal(`DATA ${configJson(ctx)}`) + '\r\n');
          } else if (kind === 'EDIT' && authed) {
            const path = rest[0] ?? '';
            const value = rest.slice(1).join(' ');
            const error = edit(ctx, path, value);
            ctx.print(error ? 'netconf.server.editFail' : 'netconf.server.edit', { path, from: conn.remote.ip });
            conn.write(seal(error ? `ERR ${error}` : 'OK') + '\r\n');
          } else if (kind === 'BYE') {
            conn.close();
          }
        }
      },
      onEnd: (conn) => conn.close(),
    };
  });

  // RESTCONF über HTTPS (TLS). Eine HTTP-artige Anfrage je Verbindung.
  node.tcp.listen(RESTCONF_PORT, () => {
    if (!ctx.device()?.restconf) return null;
    const read = lineSplitter();
    return {
      onData: (conn, data) => {
        for (const line of read(data)) {
          const [method = '', target = '', cred = '', ...rest] = line.split(' ');
          const [user = '', password = ''] = cred.split(':');
          if (!authorized(ctx, user, password)) {
            ctx.print('netconf.server.denied', { user, from: conn.remote.ip });
            conn.write('401\r\n');
            conn.close();
            return;
          }
          if (method === 'GET') {
            conn.write(`200 ${configJson(ctx)}\r\n`);
          } else if (method === 'PUT') {
            const path = target.startsWith(RESTCONF_PREFIX) ? target.slice(RESTCONF_PREFIX.length) : target;
            const value = rest.join(' ');
            const error = edit(ctx, path, value);
            ctx.print(error ? 'netconf.server.editFail' : 'netconf.server.edit', { path, from: conn.remote.ip });
            conn.write((error ? `400 ${error}` : '204') + '\r\n');
          } else {
            conn.write('400 badMethod\r\n');
          }
          conn.close();
          return;
        }
      },
      onEnd: (conn) => conn.close(),
    };
  });
}

/** Was der NETCONF/RESTCONF-Client eines Endgeräts braucht (strukturell, um Zyklen zu vermeiden). */
export interface NetconfClientHost {
  readonly tcp: TcpStack;
  readonly ctx: NodeContext;
  readonly resolver: { resolveAddress(name: string, done: (result: { ok: boolean; ip?: string }) => void): void };
}

/** Eine Anfrage, die der Host-Befehl stellt. */
export interface NetconfRequest {
  protocol: 'netconf' | 'restconf';
  target: string;
  user: string;
  password: string;
  op: 'get' | 'edit';
  path?: string;
  value?: string;
}

/** Die empfangene Konfiguration (JSON) auf der Konsole ausgeben. */
function printConfig(ctx: NodeContext, json: string) {
  let items: ConfigItem[] = [];
  try {
    items = JSON.parse(json) as ConfigItem[];
  } catch {
    ctx.print('netconf.badReply');
    return;
  }
  if (!Array.isArray(items) || items.length === 0) {
    ctx.print('netconf.empty');
    return;
  }
  ctx.print('netconf.config');
  for (const item of items) ctx.print('netconf.item', { path: String(item.path), value: String(item.value) });
}

/** NETCONF (SSH 830) oder RESTCONF (HTTPS 443) vom Endgerät aus aufrufen (get-config / edit-config). */
export function netconfClient(host: NetconfClientHost, req: NetconfRequest) {
  const ctx = host.ctx;
  const start = (ip: string) => (req.protocol === 'netconf' ? netconfOverSsh(host, ip, req) : restconfOverHttps(host, ip, req));
  if (parseIp(req.target) !== null || parseIp6(req.target) !== null) {
    start(req.target);
    return;
  }
  ctx.print('netconf.resolve', { target: req.target });
  host.resolver.resolveAddress(req.target, (result) => {
    if (result.ok && result.ip) start(result.ip);
    else ctx.print('netconf.unknownHost', { target: req.target });
  });
}

function netconfOverSsh(host: NetconfClientHost, ip: string, req: NetconfRequest) {
  const ctx = host.ctx;
  const read = lineSplitter();
  ctx.print('netconf.connecting', { target: ip, user: req.user });
  const conn = host.tcp.connect(ip, NETCONF_PORT, {
    onOpen: (c) => {
      c.write('SSH-2.0-NetzSim_NETCONF_Client\r\n');
      c.write(seal(`AUTH ${req.user} ${req.password}`) + '\r\n');
    },
    onData: (c, data) => {
      for (const line of read(data)) {
        if (line.startsWith('SSH-')) continue;
        const message = unseal(line);
        if (message === null) continue;
        if (message === 'DENIED') {
          ctx.print('netconf.denied', { target: ip });
          c.write(seal('BYE') + '\r\n');
          c.close();
        } else if (message.startsWith('OK ')) {
          // Anmeldung bestätigt: Operation senden.
          c.write(seal(req.op === 'get' ? 'GET' : `EDIT ${req.path} ${req.value ?? ''}`) + '\r\n');
        } else if (message.startsWith('DATA ')) {
          printConfig(ctx, message.slice(5));
          c.write(seal('BYE') + '\r\n');
          c.close();
        } else if (message === 'OK') {
          ctx.print('netconf.editOk', { path: req.path ?? '' });
          c.write(seal('BYE') + '\r\n');
          c.close();
        } else if (message.startsWith('ERR ')) {
          ctx.print('netconf.editFail', { path: req.path ?? '', reason: message.slice(4) });
          c.write(seal('BYE') + '\r\n');
          c.close();
        }
      }
    },
    onError: (_c, error) => ctx.print(error === 'refused' || error === 'reset' ? 'netconf.refused' : error === 'timeout' ? 'netconf.timeout' : 'netconf.noRoute', { target: ip }),
  });
  if (!conn) ctx.print('netconf.noRoute', { target: ip });
}

function restconfOverHttps(host: NetconfClientHost, ip: string, req: NetconfRequest) {
  const ctx = host.ctx;
  const read = lineSplitter();
  ctx.print('netconf.connecting', { target: ip, user: req.user });
  const conn = host.tcp.connect(
    ip,
    RESTCONF_PORT,
    {
      onOpen: (c) => {
        const auth = `${req.user}:${req.password}`;
        if (req.op === 'get') c.write(`GET ${RESTCONF_PREFIX} ${auth}\r\n`);
        else c.write(`PUT ${RESTCONF_PREFIX}${req.path} ${auth} ${req.value ?? ''}\r\n`);
      },
      onData: (c, data) => {
        for (const line of read(data)) {
          const [status, ...rest] = line.split(' ');
          if (status === '200') printConfig(ctx, rest.join(' '));
          else if (status === '204') ctx.print('netconf.editOk', { path: req.path ?? '' });
          else if (status === '401') ctx.print('netconf.denied', { target: ip });
          else ctx.print('netconf.editFail', { path: req.path ?? '', reason: rest[0] ?? 'badRequest' });
          c.close();
          return;
        }
      },
      onError: (_c, error) => ctx.print(error === 'refused' || error === 'reset' ? 'netconf.refused' : error === 'timeout' ? 'netconf.timeout' : 'netconf.noRoute', { target: ip }),
    },
    true,
  );
  if (!conn) ctx.print('netconf.noRoute', { target: ip });
}
