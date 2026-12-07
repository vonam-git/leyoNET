import { restoreBackupData } from '../io/project';
import { MAX_FILE_SIZE, backupData, storeFile } from '../model/topology';
import type { Device, Topology } from '../model/types';
import type { NodeContext } from './simulation';
import type { TcpConnection, TcpError, TcpStack } from './tcp';

/**
 * Datensicherung: Ein Rechner mit Sicherungsjob schickt die Daten seiner Dienste (DNS-Zone,
 * Webseiten, Postfächer, DHCP-Bereich, Load Balancer, abgelegte Konfigurationen) regelmässig über
 * TCP an einen Sicherungsserver. Der Server bewahrt die letzten Sicherungen jedes Rechners auf.
 * Beim Wiederherstellen holt der Rechner eine Sicherung zurück und übernimmt ihre Daten.
 *
 * Eigenes, einfaches Textprotokoll auf TCP 873 (dem Port von rsync), damit man es im Mitschnitt
 * lesen kann:
 *   BACKUP <name> <länge> <aufbewahren>\r\n<daten>   →  OK\r\n  oder  ERR <grund>\r\n
 *   RESTORE <name>\r\n                               →  DATA <länge>\r\n<daten>  oder  ERR <grund>\r\n
 *
 * Wie bei rsync ohne SSH ist die Verbindung nicht verschlüsselt: Die Sicherung enthält auch die
 * Passwörter der Postfächer. Deshalb gehört der Sicherungsserver in ein Verwaltungsnetz.
 */

export const BACKUP_PORT = 873;
/** Erste Sicherung kurz nach dem Start. */
export const BACKUP_FIRST = 5000;
/** Kopfzeile plus höchstens eine Datei in voller Grösse. */
const MAX_REQUEST = MAX_FILE_SIZE + 200;

export interface BackupState {
  running: boolean;
  last?: { name: string; ok: boolean; at: number; bytes?: number; error?: string; restore?: boolean };
  count: number;
}

export interface BackupHost {
  readonly ctx: NodeContext;
  readonly tcp: TcpStack;
  device(): Device | undefined;
  /** Uhrzeit des Rechners (ms seit 1970) und ob sie synchronisiert ist. */
  clock(): { time: number; synchronized: boolean };
}

/** Dateiname einer Sicherung: «Web-1_20260302-070512.bak». */
export function backupName(device: string, time: number): string {
  const stamp = new Date(time).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const base = device.replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'server';
  return `${base}_${stamp}.bak`;
}

export class Backup {
  #state: BackupState = { running: false, count: 0 };
  #run = 0;
  #config = '';

  constructor(private readonly host: BackupHost) {
    host.tcp.listen(BACKUP_PORT, () => this.#accept());
  }

  get #ctx() {
    return this.host.ctx;
  }

  boot() {
    const job = this.host.device()?.backupJob;
    const key = job ? JSON.stringify(job) : '';
    if (key === this.#config) return;
    this.#config = key;
    const run = ++this.#run;
    if (job) this.#ctx.schedule(BACKUP_FIRST, () => this.#scheduled(run));
  }

  #scheduled(run: number) {
    const job = this.host.device()?.backupJob;
    if (run !== this.#run || !job) return;
    this.backupNow();
    this.#ctx.schedule((job.interval ?? 60) * 60_000, () => this.#scheduled(run));
  }

  /** Jetzt sichern (Sicherungsjob oder Knopf «Jetzt sichern»). */
  backupNow() {
    const device = this.host.device();
    const job = device?.backupJob;
    if (!device || !job || this.#state.running) return;
    const data = backupData(device);
    if (!data) {
      this.#ctx.print('backup.nothing');
      return;
    }
    const name = backupName(device.name, this.host.clock().time);
    this.#exchange(job.server, `BACKUP ${name} ${data.length} ${job.keep ?? 5}\r\n${data}`, name, false, (reply) => {
      if (reply === 'OK') return { ok: true, bytes: data.length };
      return { ok: false, error: reply.replace(/^ERR\s*/, '') || 'error' };
    });
  }

  /** Sicherung vom Server zurückholen und ihre Daten übernehmen. */
  restore(name: string) {
    const device = this.host.device();
    const job = device?.backupJob;
    if (!device || !job || this.#state.running) return;
    const id = device.id;
    this.#exchange(job.server, `RESTORE ${name}\r\n`, name, true, (reply, body) => {
      if (!reply.startsWith('DATA ')) return { ok: false, error: reply.replace(/^ERR\s*/, '') || 'error' };
      const current = this.host.device();
      const restored = current ? restoreBackupData(current, body) : null;
      if (!restored) return { ok: false, error: 'invalid' };
      this.#ctx.persist((t: Topology) => ({ ...t, devices: t.devices.map((d) => (d.id === id ? (restoreBackupData(d, body) ?? d) : d)) }));
      return { ok: true, bytes: body.length };
    });
  }

  /** Verbindung zum Server, Anfrage senden, eine Antwort lesen. */
  #exchange(server: string, request: string, name: string, restore: boolean, handle: (reply: string, body: string) => { ok: boolean; bytes?: number; error?: string }) {
    this.#state = { ...this.#state, running: true };
    let buffer = '';
    let done = false;
    const finish = (result: { ok: boolean; bytes?: number; error?: string }) => {
      if (done) return;
      done = true;
      this.#state = { running: false, count: this.#state.count + (result.ok && !restore ? 1 : 0), last: { name, at: this.#ctx.now, ...result, ...(restore ? { restore: true } : {}) } };
      if (result.ok) this.#ctx.print(restore ? 'backup.restored' : 'backup.done', { name, bytes: result.bytes ?? 0, server });
      else this.#ctx.print(restore ? 'backup.restoreFailed' : 'backup.failed', { name, server, reason: result.error ?? 'error' });
    };
    const conn = this.host.tcp.connect(server, BACKUP_PORT, {
      onOpen: (c) => c.write(request),
      onData: (c, data) => {
        buffer += data;
        const end = buffer.indexOf('\r\n');
        if (end < 0) return;
        const line = buffer.slice(0, end);
        if (line.startsWith('DATA ')) {
          const length = Number(line.slice(5));
          if (buffer.length - end - 2 < length) return;
          finish(handle(line, buffer.slice(end + 2, end + 2 + length)));
        } else finish(handle(line, ''));
        c.close();
      },
      onEnd: (c) => {
        finish({ ok: false, error: 'closed' });
        c.close();
      },
      onError: (_c: TcpConnection, error: TcpError) => finish({ ok: false, error }),
    });
    if (!conn) finish({ ok: false, error: 'noRoute' });
  }

  /** Sicherungsserver: Verbindung annehmen, eine Anfrage beantworten. */
  #accept() {
    if (!this.host.device()?.backupServer) return null;
    let buffer = '';
    let answered = false;
    return {
      onData: (conn: TcpConnection, data: string) => {
        if (answered) return;
        buffer += data;
        if (buffer.length > MAX_REQUEST) {
          answered = true;
          conn.write('ERR too large\r\n');
          return conn.close();
        }
        const end = buffer.indexOf('\r\n');
        if (end < 0) return;
        const [command, name = '', length = '', keep = ''] = buffer.slice(0, end).split(' ');
        if (command === 'BACKUP') {
          const size = Number(length);
          if (!Number.isInteger(size) || size < 0 || size > MAX_FILE_SIZE) {
            answered = true;
            conn.write('ERR bad request\r\n');
            return conn.close();
          }
          if (buffer.length - end - 2 < size) return;
          answered = true;
          conn.write(`${this.#store(name, buffer.slice(end + 2, end + 2 + size), Number(keep), conn.remote.ip)}\r\n`);
          return conn.close();
        }
        answered = true;
        if (command === 'RESTORE') {
          const file = this.host.device()?.files?.find((f) => f.kind === 'backup' && f.name === name);
          if (file) this.#ctx.print('backup.sent', { name, to: conn.remote.ip });
          conn.write(file ? `DATA ${file.content.length}\r\n${file.content}` : 'ERR not found\r\n');
        } else conn.write('ERR bad request\r\n');
        conn.close();
      },
      onEnd: (conn: TcpConnection) => conn.close(),
    };
  }

  #store(name: string, content: string, keep: number, from: string): string {
    const device = this.host.device();
    if (!device?.backupServer) return 'ERR not a backup server';
    let owner = '';
    try {
      const parsed = JSON.parse(content) as { device?: unknown };
      owner = typeof parsed.device === 'string' ? parsed.device : '';
    } catch {
      return 'ERR invalid';
    }
    const clock = this.host.clock();
    const file = { name, kind: 'backup' as const, content, from: owner || from, ...(clock.synchronized ? { time: new Date(clock.time).toISOString() } : {}) };
    const limit = Number.isInteger(keep) && keep >= 1 && keep <= 10 ? keep : 5;
    const check = storeFile(this.#ctx.topology(), device.id, file, limit);
    if (!check.ok) return `ERR ${check.error.code === 'storageFull' ? 'disk full' : 'invalid'}`;
    const id = device.id;
    this.#ctx.persist((t) => {
      const result = storeFile(t, id, file, limit);
      return result.ok ? result.value : t;
    });
    this.#ctx.print('backup.stored', { name, from: owner || from, bytes: content.length });
    return 'OK';
  }

  state(): BackupState {
    return { ...this.#state };
  }
}
