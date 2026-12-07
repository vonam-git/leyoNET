import { deviceSeq } from '../model/topology';
import type { Device } from '../model/types';
import { formatIp, parseIp } from '../net/ipv4';
import { NTP_PORT, type Ipv4Packet, type NtpMessage, type UdpDatagram } from './frames';
import type { SendError } from './ip';
import type { NodeContext } from './simulation';

/**
 * Uhr eines Geräts und NTP (Network Time Protocol, Version 4, RFC 5905) über UDP 123.
 *
 * Die Simulation beginnt am Montag, 2. März 2026, 07:00 UTC. Jedes Gerät startet mit einer
 * leicht falschen Uhr (wie ein Gerät ohne Zeitserver nach dem Einschalten); wer einen
 * Zeitserver eingetragen hat, fragt ihn ab und stellt die Uhr nach der Antwort:
 *
 *   T1 Client sendet, T2 Server empfängt, T3 Server sendet, T4 Client empfängt
 *   Offset θ = ((T2 − T1) + (T3 − T4)) / 2      Delay δ = (T4 − T1) − (T3 − T2)
 *
 * Ein Rechner mit dem Dienst «Zeitserver» ohne eigenen Zeitserver hat eine Referenzuhr (GPS,
 * Stratum 1). Mit eigenem Zeitserver gibt er dessen Zeit weiter (Stratum eins höher), aber erst,
 * wenn er selbst synchronisiert ist; vorher meldet er Stratum 16 und der Client übernimmt nichts.
 *
 * Vereinfacht: Die Uhr wird sofort gestellt (kein langsames Nachführen), nur ein Zeitserver je
 * Gerät, kein Auswahlverfahren, keine Authentisierung.
 */

/** Beginn der Simulation (UTC). */
export const SIM_EPOCH = Date.UTC(2026, 2, 2, 7, 0, 0);
/** Erste Anfrage kurz nach dem Start, bis zur ersten Antwort alle 8 s, danach alle 64 s (minpoll 6). */
export const NTP_FIRST = 1000;
export const NTP_RETRY = 8000;
export const NTP_POLL = 64_000;
export const NTP_POLL_EXP = 6;
/** Ohne Antwort innert dieser Zeit gilt eine Anfrage als verloren. */
export const NTP_TIMEOUT = 2000;
/** Stratum 16: nicht synchronisiert (RFC 5905, Abschnitt 7.3). */
export const NTP_UNSYNC = 16;

/** Anfangsabweichung der Uhr: bis zu ±12 Minuten, fest je Gerät (gleiche Abläufe bei jedem Start). */
export function initialSkew(seq: number): number {
  const minutes = ((seq * 7919) % 25) - 12;
  const seconds = (seq * 104_729) % 60;
  return (minutes * 60 + seconds) * 1000 + ((seq * 37) % 1000);
}

/** Zeit als Text nach RFC 3339 (UTC), z.B. «2026-03-02T07:00:12.345Z». */
export function isoTime(ms: number): string {
  return new Date(ms).toISOString();
}

export type NtpStatus = 'off' | 'unsynchronized' | 'synchronized';

export interface ClockState {
  /** Uhrzeit des Geräts (ms seit 1970, UTC). */
  time: number;
  synchronized: boolean;
  /** Stratum: 1 = eigene Referenzuhr, 16 = nicht synchronisiert. */
  stratum: number;
  ntp?: {
    server: string;
    status: NtpStatus;
    /** Erreichbarkeit der letzten 8 Abfragen (Bitmuster, oktal angezeigt wie bei ntpq). */
    reach: number;
    /** Letzte Messung in ms. */
    offset?: number;
    delay?: number;
    /** Stratum des Servers. */
    serverStratum?: number;
    refId?: string;
    /** Zeit seit der letzten Antwort (Simulationszeit in ms). */
    lastAnswer?: number;
    polls: number;
  };
  /** Zeitserver: so viele Anfragen beantwortet. */
  served?: number;
}

/** Was die Uhr vom Gerät braucht. */
export interface ClockHost {
  readonly ctx: NodeContext;
  device(): Device | undefined;
  sendIp(dst: string, payload: UdpDatagram, options?: { src?: string }, onError?: (e: SendError) => void): void;
  /** IPv4 aktiv und eine eigene Adresse vorhanden? */
  ready(): boolean;
}

export class DeviceClock {
  #offset: number;
  #synced = false;
  #stratum = NTP_UNSYNC;
  #booted = false;
  #run = 0;
  #pending: { t1: number; run: number } | null = null;
  #reach = 0;
  #polls = 0;
  #last: { offset: number; delay: number; stratum: number; refId: string; at: number } | null = null;
  #served = 0;
  /** Zeitserver, für den der laufende Abfrage-Zyklus gilt (Änderung startet neu). */
  #server: string | null = null;

  constructor(private readonly host: ClockHost) {
    this.#offset = initialSkew(deviceSeq(host.ctx.device()?.id ?? 'd0'));
  }

  get #ctx() {
    return this.host.ctx;
  }

  /** Uhrzeit des Geräts (ms seit 1970, UTC). */
  now(): number {
    return SIM_EPOCH + this.#ctx.now + (this.#reference() ? 0 : this.#offset);
  }

  /** Eigene Referenzuhr: Zeitserver-Dienst ohne eigenen Zeitserver. */
  #reference(): boolean {
    const device = this.host.device();
    return !!device?.ntpServer && !device.ntp;
  }

  /** Synchronisiert, also verlässlich (für Zeitstempel in Syslog und Sicherungen)? */
  synchronized(): boolean {
    return this.#reference() || (this.#synced && !!this.host.device()?.ntp);
  }

  stratum(): number {
    if (this.#reference()) return 1;
    return this.synchronized() ? this.#stratum : NTP_UNSYNC;
  }

  /** Start bzw. nach Änderungen: Abfragen an den eingetragenen Zeitserver planen. */
  boot() {
    const server = this.host.device()?.ntp ?? null;
    if (this.#booted && server === this.#server) return;
    this.#booted = true;
    this.#server = server;
    this.#synced = false;
    this.#reach = 0;
    this.#last = null;
    this.#pending = null;
    const run = ++this.#run;
    if (server) this.#ctx.schedule(NTP_FIRST, () => this.#poll(run));
  }

  #poll(run: number) {
    if (run !== this.#run) return;
    const server = this.host.device()?.ntp;
    if (!server || server !== this.#server) return;
    this.#polls++;
    this.#reach = (this.#reach << 1) & 0xff;
    if (this.host.ready()) {
      const t1 = this.now();
      this.#pending = { t1, run };
      const request: NtpMessage = { kind: 'ntp', mode: 3, leap: this.synchronized() ? 0 : 3, stratum: this.stratum(), poll: NTP_POLL_EXP, refId: '', transmit: t1 };
      this.host.sendIp(server, { kind: 'udp', srcPort: NTP_PORT, dstPort: NTP_PORT, payload: request }, {}, () => {
        this.#pending = null;
      });
      this.#ctx.schedule(NTP_TIMEOUT, () => {
        if (this.#pending?.t1 === t1 && run === this.#run) {
          this.#pending = null;
          this.#ctx.print('ntp.noAnswer', { server });
        }
      });
    }
    this.#ctx.schedule(this.#synced ? NTP_POLL : NTP_RETRY, () => this.#poll(run));
  }

  /** NTP-Paket an UDP 123; false, wenn niemand zuständig ist (Port geschlossen). */
  receive(packet: Ipv4Packet, datagram: UdpDatagram): boolean {
    const msg = datagram.payload;
    if (msg.kind !== 'ntp') return false;
    if (msg.mode === 3) return this.#serve(packet, datagram, msg);
    return this.#answer(packet, msg);
  }

  /** Zeitserver: Anfrage beantworten (T2 beim Empfang, T3 beim Senden; hier derselbe Augenblick). */
  #serve(packet: Ipv4Packet, datagram: UdpDatagram, msg: NtpMessage): boolean {
    const device = this.host.device();
    if (!device?.ntpServer) return false;
    const t2 = this.now();
    const synced = this.synchronized();
    const upstream = device.ntp ? parseIp(device.ntp) : null;
    const reply: NtpMessage = {
      kind: 'ntp',
      mode: 4,
      leap: synced ? 0 : 3,
      stratum: this.stratum(),
      poll: msg.poll,
      refId: this.#reference() ? 'GPS' : upstream !== null ? formatIp(upstream) : '',
      ...(synced ? { reference: this.#reference() ? t2 - (this.#ctx.now % 16_000) : SIM_EPOCH + (this.#last?.at ?? 0) } : {}),
      origin: msg.transmit,
      receive: t2,
      transmit: t2,
    };
    this.#served++;
    this.host.sendIp(packet.src, { kind: 'udp', srcPort: NTP_PORT, dstPort: datagram.srcPort, payload: reply }, { src: packet.dst });
    return true;
  }

  /** Antwort des Zeitservers: nur zur laufenden Anfrage (Origin = eigenes T1) und vom eingetragenen Server. */
  #answer(packet: Ipv4Packet, msg: NtpMessage): boolean {
    const pending = this.#pending;
    const server = this.host.device()?.ntp;
    if (!pending || !server || packet.src !== server || msg.origin !== pending.t1) return true;
    this.#pending = null;
    const t4 = this.now();
    const { t1 } = pending;
    const t2 = msg.receive ?? msg.transmit;
    const t3 = msg.transmit;
    this.#reach |= 1;
    // Server ohne verlässliche Zeit (Alarm, Stratum 16): nicht übernehmen.
    if (msg.leap === 3 || msg.stratum === 0 || msg.stratum >= NTP_UNSYNC) {
      this.#ctx.print('ntp.unsynchronizedServer', { server, stratum: msg.stratum });
      return true;
    }
    const offset = (t2 - t1 + (t3 - t4)) / 2;
    const delay = t4 - t1 - (t3 - t2);
    const wasSynced = this.#synced;
    if (!this.#reference()) this.#offset += offset;
    this.#synced = true;
    this.#stratum = msg.stratum + 1;
    this.#last = { offset, delay, stratum: msg.stratum, refId: msg.refId, at: this.#ctx.now };
    if (!wasSynced) this.#ctx.print('ntp.synchronized', { server, offset: Math.round(offset), delay: Math.round(delay), stratum: this.#stratum });
    return true;
  }

  state(): ClockState {
    const server = this.host.device()?.ntp;
    return {
      time: this.now(),
      synchronized: this.synchronized(),
      stratum: this.stratum(),
      ...(server
        ? {
            ntp: {
              server,
              status: this.#synced ? 'synchronized' : 'unsynchronized',
              reach: this.#reach,
              polls: this.#polls,
              ...(this.#last ? { offset: this.#last.offset, delay: this.#last.delay, serverStratum: this.#last.stratum, refId: this.#last.refId, lastAnswer: this.#last.at } : {}),
            } as ClockState['ntp'],
          }
        : {}),
      ...(this.host.device()?.ntpServer ? { served: this.#served } : {}),
    };
  }
}
