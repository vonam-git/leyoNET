import { FILE_NAME, MAX_FILE_SIZE, storeFile } from '../model/topology';
import type { Device } from '../model/types';
import { TFTP_BLOCK, TFTP_PORT, type Ipv4Packet, type TftpMessage, type UdpDatagram } from './frames';
import type { SendError } from './ip';
import type { NodeContext } from './simulation';

/**
 * TFTP (Trivial File Transfer Protocol, RFC 1350) über UDP. Der Client fragt an Port 69 an
 * (RRQ = lesen, WRQ = schreiben); der Server antwortet von einem neuen Port (Transfer-ID). Die Datei
 * wandert in Blöcken zu 512 Bytes, jeder wird einzeln bestätigt (ACK). Ein Block unter 512 Bytes
 * beendet die Übertragung. Bleibt die Antwort aus, wird der letzte Block wiederholt.
 *
 * TFTP kennt weder Anmeldung noch Verschlüsselung: Wer den Server erreicht, kann Dateien lesen und
 * schreiben. Deshalb gehört er in ein Verwaltungsnetz (eigenes VLAN, Firewall).
 *
 * Vereinfacht: nur Modus «octet», Zeichen zählen als Bytes, keine Optionen (RFC 2347).
 */

export const TFTP_TIMEOUT = 1000;
export const TFTP_RETRIES = 4;
/** Gleichzeitige Übertragungen eines Servers (Schutz gegen Überlastung). */
export const TFTP_MAX_SESSIONS = 16;
/** RFC 1350, Abschnitt 5. */
export const TFTP_ERRORS = { notFound: 1, accessViolation: 2, diskFull: 3, illegal: 4, unknownTid: 5 } as const;

export interface TftpHost {
  readonly ctx: NodeContext;
  device(): Device | undefined;
  sendIp(dst: string, payload: UdpDatagram, options?: { src?: string }, onError?: (e: SendError) => void): void;
}

export type TftpResult = { ok: true; content: string; bytes: number; ms: number } | { ok: false; error: 'timeout' | 'notFound' | 'accessViolation' | 'diskFull' | 'noRoute' | 'error'; message?: string };

interface Transfer {
  /** Gegenstelle und ihr Port (Transfer-ID); beim Client bis zur ersten Antwort Port 69. */
  peer: string;
  peerPort: number;
  localPort: number;
  /** Senden (Datei hinaus) oder Empfangen. */
  sending: boolean;
  content: string;
  received: string;
  /** Senden: zuletzt gesendeter Block; Empfangen: zuletzt bestätigter. */
  block: number;
  retries: number;
  last: TftpMessage | null;
  started: number;
  /** Server: eigene Adresse für die Antworten. */
  src?: string;
  done: (result: TftpResult) => void;
  server: boolean;
  file: string;
  /** Empfänger nach dem letzten Block: wartet noch kurz, um ein verlorenes letztes ACK zu wiederholen. */
  dallying?: boolean;
}

const errorCode = (code: number | undefined): Exclude<TftpResult, { ok: true }>['error'] =>
  code === 1 ? 'notFound' : code === 2 ? 'accessViolation' : code === 3 ? 'diskFull' : 'error';

export class Tftp {
  /** Übertragungen nach eigenem Port. */
  #transfers = new Map<number, Transfer>();
  #nextPort: number;

  constructor(
    private readonly host: TftpHost,
    seq: number,
  ) {
    this.#nextPort = 50000 + ((seq * 211) % 9000);
  }

  get #ctx() {
    return this.host.ctx;
  }

  #port(): number {
    let port = this.#nextPort;
    while (this.#transfers.has(port)) port = port >= 60000 ? 50000 : port + 1;
    this.#nextPort = port >= 60000 ? 50000 : port + 1;
    return port;
  }

  /** Datei zum Server schreiben (WRQ). */
  put(server: string, file: string, content: string, done: (result: TftpResult) => void) {
    const localPort = this.#port();
    const transfer: Transfer = { peer: server, peerPort: TFTP_PORT, localPort, sending: true, content, received: '', block: 0, retries: 0, last: null, started: this.#ctx.now, done, server: false, file };
    this.#transfers.set(localPort, transfer);
    this.#send(transfer, { kind: 'tftp', op: 'WRQ', file, mode: 'octet' });
  }

  /** Datei vom Server lesen (RRQ). */
  get(server: string, file: string, done: (result: TftpResult) => void) {
    const localPort = this.#port();
    const transfer: Transfer = { peer: server, peerPort: TFTP_PORT, localPort, sending: false, content: '', received: '', block: 0, retries: 0, last: null, started: this.#ctx.now, done, server: false, file };
    this.#transfers.set(localPort, transfer);
    this.#send(transfer, { kind: 'tftp', op: 'RRQ', file, mode: 'octet' });
  }

  #send(transfer: Transfer, message: TftpMessage) {
    transfer.last = message;
    this.host.sendIp(transfer.peer, { kind: 'udp', srcPort: transfer.localPort, dstPort: transfer.peerPort, payload: message }, transfer.src ? { src: transfer.src } : {}, () => this.#finish(transfer, { ok: false, error: 'noRoute' }));
    const sent = message;
    this.#ctx.schedule(TFTP_TIMEOUT, () => this.#timeout(transfer, sent));
  }

  #timeout(transfer: Transfer, sent: TftpMessage) {
    if (this.#transfers.get(transfer.localPort) !== transfer || transfer.last !== sent || transfer.dallying) return;
    if (++transfer.retries > TFTP_RETRIES) return this.#finish(transfer, { ok: false, error: 'timeout' });
    this.#send(transfer, sent);
  }

  #finish(transfer: Transfer, result: TftpResult) {
    if (this.#transfers.get(transfer.localPort) !== transfer || transfer.dallying) return;
    this.#transfers.delete(transfer.localPort);
    transfer.done(result);
  }

  /** UDP-Datagramm mit TFTP; false = Port geschlossen (keine Übertragung, kein Server). */
  receive(packet: Ipv4Packet, datagram: UdpDatagram): boolean {
    const msg = datagram.payload;
    if (msg.kind !== 'tftp') return false;
    if (datagram.dstPort === TFTP_PORT) return this.#request(packet, datagram, msg);
    const transfer = this.#transfers.get(datagram.dstPort);
    if (!transfer || packet.src !== transfer.peer) return false;
    // Erste Antwort des Servers: sein neuer Port wird zur Transfer-ID.
    if (!transfer.server && transfer.peerPort === TFTP_PORT) transfer.peerPort = datagram.srcPort;
    if (datagram.srcPort !== transfer.peerPort) {
      // Fremde Transfer-ID: Fehler 5 an den Absender, die Übertragung läuft weiter.
      this.host.sendIp(packet.src, { kind: 'udp', srcPort: datagram.dstPort, dstPort: datagram.srcPort, payload: { kind: 'tftp', op: 'ERROR', code: TFTP_ERRORS.unknownTid, message: 'Unknown transfer ID' } });
      return true;
    }
    if (msg.op === 'ERROR') {
      this.#finish(transfer, { ok: false, error: errorCode(msg.code), ...(msg.message ? { message: msg.message } : {}) });
      return true;
    }
    if (transfer.sending && msg.op === 'ACK') this.#onAck(transfer, msg.block ?? -1);
    else if (!transfer.sending && msg.op === 'DATA') this.#onData(transfer, msg.block ?? -1, msg.data ?? '');
    return true;
  }

  #onAck(transfer: Transfer, block: number) {
    if (block !== transfer.block) return;
    const sentAll = transfer.block > 0 && (transfer.last?.data?.length ?? TFTP_BLOCK) < TFTP_BLOCK;
    if (sentAll) {
      return this.#finish(transfer, { ok: true, content: transfer.content, bytes: transfer.content.length, ms: this.#ctx.now - transfer.started });
    }
    transfer.block++;
    transfer.retries = 0;
    const data = transfer.content.slice((transfer.block - 1) * TFTP_BLOCK, transfer.block * TFTP_BLOCK);
    this.#send(transfer, { kind: 'tftp', op: 'DATA', block: transfer.block & 0xffff, data });
  }

  #onData(transfer: Transfer, block: number, data: string) {
    const ack = (n: number) => this.#send(transfer, { kind: 'tftp', op: 'ACK', block: n });
    // Wiederholter Block (unser ACK ging verloren): nochmals bestätigen.
    if (block === transfer.block) return ack(block);
    if (block !== transfer.block + 1 || transfer.dallying) return;
    transfer.block = block;
    transfer.retries = 0;
    transfer.received += data;
    // Nie mehr annehmen, als eine Datei im Projekt gross sein darf.
    if (transfer.received.length > MAX_FILE_SIZE) {
      this.#send(transfer, { kind: 'tftp', op: 'ERROR', code: TFTP_ERRORS.diskFull, message: 'File too large' });
      return this.#finish(transfer, { ok: false, error: 'diskFull' });
    }
    const last = data.length < TFTP_BLOCK;
    if (last && transfer.server) {
      // Server: Datei ablegen, dann das letzte ACK (oder einen Fehler, wenn der Speicher voll ist).
      const stored = this.#store(transfer);
      if (!stored) {
        this.#send(transfer, { kind: 'tftp', op: 'ERROR', code: TFTP_ERRORS.diskFull, message: 'Disk full' });
        return this.#finish(transfer, { ok: false, error: 'diskFull' });
      }
    }
    ack(block);
    if (!last) return;
    // Fertig: Ergebnis melden, aber noch kurz bereit bleiben, falls das letzte ACK verloren ging
    // und der Sender den letzten Block wiederholt (RFC 1350, Abschnitt 6).
    this.#transfers.delete(transfer.localPort);
    transfer.done({ ok: true, content: transfer.received, bytes: transfer.received.length, ms: this.#ctx.now - transfer.started });
    transfer.dallying = true;
    this.#transfers.set(transfer.localPort, transfer);
    this.#ctx.schedule(TFTP_TIMEOUT * 3, () => {
      if (this.#transfers.get(transfer.localPort) === transfer) this.#transfers.delete(transfer.localPort);
    });
  }

  #store(transfer: Transfer): boolean {
    const device = this.host.device();
    if (!device?.tftpServer) return false;
    const file = { name: transfer.file, kind: 'config' as const, content: transfer.received, from: transfer.peer, ...(this.clockTime ? { time: this.clockTime() } : {}) };
    const check = storeFile(this.#ctx.topology(), device.id, file);
    if (!check.ok) return false;
    const id = device.id;
    this.#ctx.persist((t) => {
      const result = storeFile(t, id, file);
      return result.ok ? result.value : t;
    });
    this.#ctx.print('tftp.stored', { file: transfer.file, bytes: transfer.received.length, from: transfer.peer });
    return true;
  }

  /** Uhrzeit für abgelegte Dateien (nur wenn die Uhr synchronisiert ist), vom Gerät gesetzt. */
  clockTime: (() => string | undefined) | null = null;

  /** Server: neue Anfrage an Port 69. */
  #request(packet: Ipv4Packet, datagram: UdpDatagram, msg: TftpMessage): boolean {
    const device = this.host.device();
    if (!device?.tftpServer) return false;
    if (msg.op !== 'RRQ' && msg.op !== 'WRQ') return true;
    const reply = (error: number, text: string) => this.host.sendIp(packet.src, { kind: 'udp', srcPort: this.#port(), dstPort: datagram.srcPort, payload: { kind: 'tftp', op: 'ERROR', code: error, message: text } }, { src: packet.dst });
    const name = msg.file ?? '';
    if (!FILE_NAME.test(name)) {
      reply(TFTP_ERRORS.accessViolation, 'Access violation');
      return true;
    }
    if ([...this.#transfers.values()].filter((t) => t.server).length >= TFTP_MAX_SESSIONS) {
      reply(TFTP_ERRORS.diskFull, 'Server busy');
      return true;
    }
    // Wiederholte Anfrage derselben Gegenstelle: die laufende Übertragung gilt.
    if ([...this.#transfers.values()].some((t) => t.server && t.peer === packet.src && t.peerPort === datagram.srcPort)) return true;
    const base = { peer: packet.src, peerPort: datagram.srcPort, localPort: this.#port(), received: '', block: 0, retries: 0, last: null, started: this.#ctx.now, server: true, file: name, src: packet.dst, done: (result: TftpResult) => this.#logServer(packet.src, name, msg.op === 'RRQ', result) };
    if (msg.op === 'RRQ') {
      const file = device.files?.find((f) => f.name === name);
      if (!file) {
        reply(TFTP_ERRORS.notFound, 'File not found');
        this.#ctx.print('tftp.notFound', { file: name, from: packet.src });
        return true;
      }
      const transfer: Transfer = { ...base, sending: true, content: file.content };
      this.#transfers.set(transfer.localPort, transfer);
      this.#onAck(transfer, 0);
      return true;
    }
    const transfer: Transfer = { ...base, sending: false, content: '' };
    this.#transfers.set(transfer.localPort, transfer);
    this.#send(transfer, { kind: 'tftp', op: 'ACK', block: 0 });
    return true;
  }

  #logServer(peer: string, file: string, read: boolean, result: TftpResult) {
    if (read && result.ok) this.#ctx.print('tftp.served', { file, bytes: result.bytes, to: peer });
  }
}
