/**
 * Telefonie über IP: SIP (RFC 3261) für den Verbindungsaufbau, SDP (RFC 8866) für Adresse und
 * Port der Sprache, RTP (RFC 3550) mit G.711 µ-law (RFC 3551) für die Sprache selbst.
 *
 * Telefonanlage (Stufe A): Wählplan, Rufgruppen (gleichzeitig oder der Reihe nach), Umleitungen
 * (immer, besetzt, keine Antwort), Combox mit Nachrichtenanzeige (NOTIFY message-summary,
 * RFC 3842), Halten (re-INVITE mit a=sendonly, RFC 3264) und Weiterverbinden (REFER, RFC 3515).
 *
 * Vereinfachungen für den Unterricht:
 * - Die Telefonanlage ist Registrar und Proxy in einem; alle Anfragen eines Gesprächs laufen
 *   über sie (wie mit Record-Route). Ohne Anlage ruft ein Telefon direkt eine IP-Adresse an.
 * - Das angerufene Telefon nimmt nach einer Sekunde von selbst ab, ausser «von selbst abnehmen»
 *   ist aus; dann klingelt es, bis jemand abnimmt oder die Anlage umleitet.
 * - Gesprochen wird nicht: RTP trägt Stille, gemessen werden Verlust, Laufzeit und Jitter
 *   (zwischenzeitliche Laufzeitschwankung nach RFC 3550, Abschnitt 6.4.1). Die Combox zählt
 *   die Dauer einer Nachricht aus den empfangenen Sprachpaketen.
 * - Weiterverbinden ohne Rückfrage (blind): Nach «202 Accepted» und der ersten NOTIFY legt der
 *   Weiterverbindende auf, der Angerufene wählt das neue Ziel.
 * - Bewertung der Qualität angelehnt an ITU-T G.114 (Laufzeit in eine Richtung) und übliche
 *   Grenzen für Verlust und Jitter.
 */
import { DSCP } from '../net/qos';
import { parseIp } from '../net/ipv4';
import { PHONE_NUMBER, matchesDialPattern } from '../model/topology';
import { digestResponse } from '../net/sha256';
import { CODECS, DEFAULT_CODECS, eModel, ipKbps, type Codec } from '../net/emodel';
import type { PbxConfig } from '../model/types';
import { IPERF_PORT, SIP_PORT, type Ipv4Packet, type MediaDirection, type RtpPacket, type SipMessage, type SipMethod, type UdpDatagram } from './frames';
import type { SendOptions } from './ip';
import type { NodeContext } from './simulation';

export interface VoipHost {
  ctx: NodeContext;
  sendIp(dst: string, payload: UdpDatagram, options?: SendOptions, onError?: (e: string) => void): void;
  /** Eigene IPv4-Adresse (fest oder per DHCP), sonst undefined. */
  ownIp(): string | undefined;
  /** Meldung an den Syslog-Server des Geräts (RFC 5424), falls eingerichtet. */
  syslog?(severity: number, msgid: string, text: string, params?: Record<string, string>): void;
}

export const RTP_PORT = 4000;
export const RTP_INTERVAL = 20;
export const DEFAULT_CALL_SECONDS = 10;
const ANSWER_DELAY = 1000;
/** Ohne Antwort (nicht einmal «Trying»/«Ringing») gibt das Telefon nach 8 s auf, beim Klingeln nach 60 s. */
const NO_RESPONSE_MS = 8000;
const RING_LIMIT_MS = 60_000;
/** Für das Abspielen: so viele Sprachpakete merkt sich das Telefon (10 s). */
export const TRACE_PACKETS = 500;

export type CallPhase = 'calling' | 'ringing' | 'active' | 'ended' | 'failed';
export type CallQuality = 'good' | 'fair' | 'poor';

export interface CallStats {
  sent: number;
  received: number;
  lost: number;
  /** Verlust in Prozent. */
  loss: number;
  /** Mittlere Laufzeit in eine Richtung (ms). */
  delay: number;
  /** Jitter nach RFC 3550 (ms). */
  jitter: number;
  quality: CallQuality;
  /** Ausgehandelter Codec, Bandbreite in eine Richtung auf IP-Ebene (kbit/s). */
  codec: Codec;
  kbps: number;
  /** E-Modell (ITU-T G.107): R-Faktor und MOS (1–4.5); erst mit empfangener Sprache. */
  r?: number;
  mos?: number;
}

export interface CallState {
  phase: CallPhase;
  peer: string;
  /** Grund bei «failed»: Statuscode (404, 486 …) oder «timeout», «noServer», «noAddress». */
  reason?: string;
  incoming: boolean;
  /** Selbst gehalten bzw. von der Gegenseite gehalten. */
  held?: boolean;
  remoteHold?: boolean;
  /** Weitergeleitet an (beim Weiterverbindenden) bzw. weiterverbunden von (beim Angerufenen). */
  transferredTo?: string;
  stats: CallStats;
  /**
   * Laufzeit (ms) der letzten empfangenen Sprachpakete in der Reihenfolge der Sequenznummern,
   * -1 = verloren. Für das Abspielen mit den gemessenen Werten.
   */
  trace?: number[];
}

export interface VoipState {
  number?: string;
  server?: string;
  registered: boolean;
  /** Nicht stören. */
  dnd?: boolean;
  /** Neue Nachrichten auf der Combox (NOTIFY message-summary). */
  messages?: number;
  call?: CallState;
}

/** Bewertung: gut bis 150 ms Laufzeit (ITU-T G.114), 1 % Verlust und 30 ms Jitter; schlecht ab 400 ms, 5 %, 60 ms. */
export function rateCall(s: { loss: number; delay: number; jitter: number }): CallQuality {
  if (s.loss > 5 || s.delay > 400 || s.jitter > 60) return 'poor';
  if (s.loss > 1 || s.delay > 150 || s.jitter > 30) return 'fair';
  return 'good';
}

interface Call {
  callId: string;
  peer: string;
  /** Wohin SIP-Anfragen gehen (Anlage oder Gegenstelle). */
  next: string;
  uri: string;
  from: string;
  to: string;
  incoming: boolean;
  phase: CallPhase;
  reason?: string;
  media?: { ip: string; port: number; direction?: MediaDirection };
  cseq: number;
  seconds: number;
  sent: number;
  received: number;
  firstSeq?: number;
  maxSeq: number;
  delaySum: number;
  jitter: number;
  lastTransit?: number;
  seq: number;
  ssrc: number;
  timer?: boolean;
  /** «100 Trying» erhalten: nicht nach 8 s aufgeben. */
  trying?: boolean;
  held?: boolean;
  remoteHold?: boolean;
  /** Eingehender Anruf, der noch klingelt: die INVITE, um später zu antworten. */
  invite?: { msg: SipMessage; src: string };
  /** Weiterverbinden: Ziel, an das der Angerufene nach dem Auflegen wählt. */
  referTo?: string;
  transferredTo?: string;
  /** Laufzeiten je Sequenznummer ab `firstSeq` (-1 = fehlt). */
  trace: number[];
  /** Ausgehandelter Codec (bis zur Antwort der erste eigene). */
  codec: Codec;
  /** Sprache als SRTP (beide Seiten verschlüsseln). */
  srtp?: true;
}

/** SIP-Telefon (User Agent) auf einem IP-Telefon. */
export class SipPhone {
  #registered = false;
  /** Anmeldung abgelehnt (403): nicht weiter versuchen. */
  #denied = false;
  #call: Call | null = null;
  #tries = 0;
  #calls = 0;
  #messages = 0;

  constructor(
    private readonly host: VoipHost,
    private readonly seq: number,
  ) {}

  #config() {
    return this.host.ctx.device()?.voip;
  }

  #dscp(kind: 'voice' | 'signaling') {
    return this.#config()?.marking === false ? 0 : kind === 'voice' ? DSCP.EF : DSCP.CS5;
  }

  /** Eigene Codecs in der Reihenfolge der Vorliebe. */
  #codecs(): readonly Codec[] {
    return this.#config()?.codecs ?? DEFAULT_CODECS;
  }

  /** SDP-Angebot bzw. -Antwort: im Gespräch nur noch der ausgehandelte Codec. */
  #sdp(call: Call | null, ip: string, direction?: MediaDirection): NonNullable<SipMessage['sdp']> {
    const codecs = call && (call.phase === 'active' || call.incoming) ? [call.codec] : [...this.#codecs()];
    // Verschlüsselte Sprache (SRTP) anbieten, wenn eingeschaltet; im Gespräch nur das Ausgehandelte.
    const srtp = call && (call.phase === 'active' || call.incoming) ? call.srtp : this.#config()?.encrypt;
    return { ip, port: RTP_PORT, ...(direction ? { direction } : {}), codecs, ...(srtp ? { encrypted: true as const } : {}) };
  }

  #self(): string {
    const c = this.#config();
    const ip = this.host.ownIp() ?? '0.0.0.0';
    return c?.number && c.server ? `sip:${c.number}@${c.server}` : `sip:${ip}`;
  }

  #sendSip(dst: string, msg: SipMessage) {
    // Mit Verschlüsselung läuft die Signalisierung über TLS (SIPS): auf der Leitung nur Chiffrat.
    const out = this.#config()?.encrypt ? { ...msg, tls: true as const } : msg;
    this.host.sendIp(dst, { kind: 'udp', srcPort: SIP_PORT, dstPort: SIP_PORT, payload: out }, { dscp: this.#dscp('signaling') });
  }

  #live(call: Call | null): call is Call {
    return !!call && (call.phase === 'calling' || call.phase === 'ringing' || call.phase === 'active');
  }

  /** Nach dem Start bei der Anlage anmelden (wartet, bis eine Adresse da ist). */
  boot() {
    this.#tries = 0;
    this.#denied = false;
    this.host.ctx.schedule(1500, () => this.#register());
  }

  #register(challenge?: { realm: string; nonce: string }) {
    const c = this.#config();
    if (!c?.server || this.#registered || this.#denied) return;
    const ip = this.host.ownIp();
    if (!ip) {
      if (++this.#tries < 15) this.host.ctx.schedule(1000, () => this.#register());
      return;
    }
    const aor = `sip:${c.number}@${c.server}`;
    const uri = `sip:${c.server}`;
    // Antwort auf «401 Unauthorized»: Digest aus Nummer, Passwort und Nonce (RFC 8760, SHA-256).
    const authorization = challenge && c.password ? { username: c.number, realm: challenge.realm, nonce: challenge.nonce, uri, response: digestResponse({ username: c.number, realm: challenge.realm, password: c.password, method: 'REGISTER', uri, nonce: challenge.nonce }) } : undefined;
    this.#sendSip(c.server, { kind: 'sip', method: 'REGISTER', uri, from: aor, to: aor, callId: `reg-${this.seq}`, cseq: challenge ? 2 : 1, cseqMethod: 'REGISTER', contact: `${c.number}@${ip}`, via: [ip], ...(authorization ? { authorization } : {}) });
    // Ohne Antwort später nochmals versuchen.
    if (!challenge && ++this.#tries < 15) this.host.ctx.schedule(3000, () => this.#register());
  }

  /** Anruf an eine Rufnummer (über die Anlage) oder an eine IP-Adresse (direkt). */
  call(target: string, seconds = DEFAULT_CALL_SECONDS) {
    const ctx = this.host.ctx;
    const ip = this.host.ownIp();
    if (this.#live(this.#call)) return ctx.print('voip.busy');
    if (!ip) return ctx.print('voip.noAddress');
    const direct = parseIp(target) !== null;
    const server = this.#config()?.server;
    if (!direct && !server) return ctx.print('voip.noServer', { target });
    const next = direct ? target : server!;
    const uri = direct ? `sip:${target}` : `sip:${target}@${server}`;
    this.#call = this.#newCall(`call-${this.seq}-${++this.#calls}`, target, next, uri, this.#self(), uri, false, seconds);
    ctx.print('voip.calling', { target });
    this.#request('INVITE', this.#sdp(null, ip));
    // Keine Antwort: aufgeben (Timer B von RFC 3261 ist länger, 32 s). Klingelt es, wartet das
    // Telefon länger, damit die Anlage umleiten kann (Rufgruppe, Combox).
    const call = this.#call;
    ctx.schedule(NO_RESPONSE_MS, () => {
      if (this.#call === call && call.phase === 'calling' && !call.trying) this.#cancel(call, 'timeout');
    });
    ctx.schedule(RING_LIMIT_MS, () => {
      if (this.#call === call && (call.phase === 'ringing' || call.phase === 'calling')) this.#cancel(call, 'noAnswer');
    });
  }

  /** Auflegen; während es klingelt: abbrechen (CANCEL) bzw. ablehnen (603). */
  hangup() {
    const call = this.#call;
    if (!this.#live(call)) return this.host.ctx.print('voip.noCall');
    if (call.phase === 'active') {
      this.#request('BYE');
      this.#end(call);
    } else if (call.incoming) this.reject();
    else this.#cancel(call, 'cancelled');
  }

  /** Eingehenden Anruf annehmen (wenn «von selbst abnehmen» aus ist). */
  answer() {
    const call = this.#call;
    if (!call || !call.incoming || call.phase !== 'ringing' || !call.invite) return this.host.ctx.print('voip.noCall');
    this.#accept(call);
  }

  /** Eingehenden Anruf ablehnen (603 Decline). */
  reject() {
    const call = this.#call;
    if (!call || !call.incoming || call.phase !== 'ringing' || !call.invite) return this.host.ctx.print('voip.noCall');
    this.#respond(call.invite.msg, 603, call.invite.src);
    call.phase = 'ended';
    call.reason = '603';
    this.host.ctx.print('voip.rejected', { from: call.peer });
  }

  /** Halten bzw. zurückholen: re-INVITE mit a=sendonly bzw. a=sendrecv (RFC 3264, 8.4). */
  hold(on: boolean) {
    const call = this.#call;
    const ip = this.host.ownIp();
    if (!call || call.phase !== 'active' || !ip) return this.host.ctx.print('voip.noCall');
    if (!!call.held === on) return;
    call.held = on;
    this.#request('INVITE', this.#sdp(call, ip, on ? 'sendonly' : 'sendrecv'));
    this.host.ctx.print(on ? 'voip.holding' : 'voip.resumed', { peer: call.peer });
    if (!on) this.#startMedia(call);
  }

  /** Weiterverbinden ohne Rückfrage (REFER, RFC 3515): Die Gegenseite ruft `target` an. */
  transfer(target: string) {
    const call = this.#call;
    if (!call || call.phase !== 'active') return this.host.ctx.print('voip.noCall');
    const clean = target.trim();
    const server = this.#config()?.server;
    const direct = parseIp(clean) !== null;
    if (!clean || (!direct && (!server || !/^[0-9]{2,15}$/.test(clean)))) return this.host.ctx.print('voip.badTransfer', { target: clean });
    call.transferredTo = clean;
    call.cseq++;
    const [from, to] = call.incoming ? [call.to, call.from] : [call.from, call.to];
    this.#sendSip(call.next, { kind: 'sip', method: 'REFER', uri: call.uri, from, to, callId: call.callId, cseq: call.cseq, cseqMethod: 'REFER', referTo: direct ? `sip:${clean}` : `sip:${clean}@${server}`, via: [this.host.ownIp() ?? '0.0.0.0'] });
    this.host.ctx.print('voip.transferring', { peer: call.peer, target: clean });
  }

  #newCall(callId: string, peer: string, next: string, uri: string, from: string, to: string, incoming: boolean, seconds: number): Call {
    return { callId, peer, next, uri, from, to, incoming, phase: incoming ? 'ringing' : 'calling', cseq: 1, seconds, sent: 0, received: 0, maxSeq: -1, delaySum: 0, jitter: 0, seq: 0, ssrc: (this.seq * 2654435761 + this.#calls * 40503) >>> 0, trace: [], codec: this.#codecs()[0]! };
  }

  #request(method: SipMethod, sdp?: SipMessage['sdp']) {
    const call = this.#call!;
    const ip = this.host.ownIp() ?? '0.0.0.0';
    // ACK und CANCEL tragen die CSeq-Nummer der INVITE (RFC 3261, 9.1 und 17.1.1.3).
    if (method !== 'ACK' && method !== 'CANCEL' && !(method === 'INVITE' && call.phase === 'calling')) call.cseq++;
    // Bei Anfragen des Angerufenen sind From und To vertauscht.
    const [from, to] = call.incoming ? [call.to, call.from] : [call.from, call.to];
    this.#sendSip(call.next, { kind: 'sip', method, uri: call.uri, from, to, callId: call.callId, cseq: call.cseq, cseqMethod: method === 'ACK' ? 'INVITE' : method, contact: ip, ...(sdp ? { sdp } : {}), via: [ip] });
  }

  #respond(req: SipMessage, status: number, src: string, sdp?: SipMessage['sdp']) {
    const ip = this.host.ownIp() ?? '0.0.0.0';
    const { method: _m, referTo: _r, body: _b, event: _e, ...rest } = req;
    this.#sendSip(req.via[0] ?? src, { ...rest, status, contact: ip, ...(sdp ? { sdp } : { sdp: undefined }) });
  }

  #accept(call: Call) {
    const ip = this.host.ownIp() ?? '0.0.0.0';
    this.#respond(call.invite!.msg, 200, call.invite!.src, this.#sdp(call, ip));
    call.invite = undefined;
    call.phase = 'active';
    this.host.ctx.print('voip.answered', { from: call.peer });
  }

  /** Abgehenden Anruf abbrechen, solange niemand abgenommen hat (CANCEL, RFC 3261, 9). */
  #cancel(call: Call, reason: string) {
    this.#request('CANCEL');
    this.#fail(call, reason);
  }

  onSip(packet: Ipv4Packet, msg: SipMessage) {
    const ctx = this.host.ctx;
    if (msg.status !== undefined) return this.#onResponse(msg);
    const call = this.#call;
    if (msg.method === 'NOTIFY' && msg.event === 'message-summary') {
      // Nachrichtenanzeige der Combox (RFC 3842): «Voice-Message: neu/alt».
      const count = Number(/Voice-Message:\s*(\d+)/.exec(msg.body ?? '')?.[1] ?? 0);
      if (count > this.#messages) ctx.print('voip.newMessage', { n: count });
      this.#messages = count;
      return this.#respond(msg, 200, packet.src);
    }
    if (msg.method === 'INVITE' && call && call.callId === msg.callId && call.phase === 'active') {
      // re-INVITE der Gegenseite: Halten oder zurückholen.
      const ip = this.host.ownIp() ?? '0.0.0.0';
      const hold = msg.sdp?.direction === 'sendonly' || msg.sdp?.direction === 'inactive';
      call.remoteHold = hold;
      if (msg.sdp) call.media = { ip: msg.sdp.ip, port: msg.sdp.port };
      this.#respond(msg, 200, packet.src, this.#sdp(call, ip, hold ? 'recvonly' : 'sendrecv'));
      ctx.print(hold ? 'voip.heldByPeer' : 'voip.resumedByPeer', { peer: call.peer });
      if (!hold) this.#startMedia(call);
      return;
    }
    if (msg.method === 'INVITE') {
      if (this.#live(call) && call.callId !== msg.callId) return this.#respond(msg, 486, packet.src);
      if (this.#config()?.dnd) {
        ctx.print('voip.dndRejected', { from: msg.from.replace(/^sip:/, '').replace(/@.*$/, '') });
        return this.#respond(msg, 486, packet.src);
      }
      // Codec: der erste aus dem Angebot, den auch dieses Telefon kann (RFC 3264, 6.1); sonst 488.
      const offered = msg.sdp ? (msg.sdp.codecs ?? ['pcmu']) : this.#codecs();
      const codec = offered.find((c) => this.#codecs().includes(c));
      const caller = msg.from.replace(/^sip:/, '').replace(/@.*$/, '');
      if (!codec) {
        ctx.print('voip.noCodec', { from: caller, offered: offered.map((c) => CODECS[c].label).join(', ') });
        return this.#respond(msg, 488, packet.src);
      }
      const viaServer = msg.via.length > 1;
      // Anfragen des Angerufenen gehen den gleichen Weg zurück: über die Anlage oder direkt.
      const next = viaServer ? msg.via[0]! : packet.src;
      const c = this.#newCall(msg.callId, caller, next, viaServer ? msg.from : `sip:${packet.src}`, msg.from, msg.to, true, DEFAULT_CALL_SECONDS);
      c.media = msg.sdp;
      c.codec = codec;
      if (this.#config()?.encrypt && msg.sdp?.encrypted) c.srtp = true;
      c.invite = { msg, src: packet.src };
      this.#call = c;
      this.#respond(msg, 180, packet.src);
      ctx.print('voip.ringing', { from: caller });
      if (this.#config()?.autoAnswer === false) return;
      ctx.schedule(ANSWER_DELAY, () => {
        if (this.#call === c && c.phase === 'ringing' && c.invite) this.#accept(c);
      });
      return;
    }
    if (!call || call.callId !== msg.callId) {
      // Unbekanntes Gespräch: BYE oder CANCEL trotzdem bestätigen (481 wäre genauer).
      if (msg.method === 'BYE' || msg.method === 'CANCEL') this.#respond(msg, 200, packet.src);
      return;
    }
    if (msg.method === 'ACK' && call.incoming) this.#startMedia(call);
    if (msg.method === 'CANCEL') {
      this.#respond(msg, 200, packet.src);
      if (call.phase === 'ringing' && call.invite) {
        this.#respond(call.invite.msg, 487, call.invite.src);
        call.invite = undefined;
        call.phase = 'ended';
        call.reason = 'missed';
        ctx.print('voip.missed', { from: call.peer });
      }
      return;
    }
    if (msg.method === 'REFER' && call.phase === 'active' && msg.referTo) {
      // Weiterverbinden: annehmen, Stand melden; nach dem BYE des Weiterverbindenden neu wählen.
      call.referTo = msg.referTo;
      this.#respond(msg, 202, packet.src);
      call.cseq++;
      const [from, to] = call.incoming ? [call.to, call.from] : [call.from, call.to];
      this.#sendSip(call.next, { kind: 'sip', method: 'NOTIFY', uri: call.uri, from, to, callId: call.callId, cseq: call.cseq, cseqMethod: 'NOTIFY', event: 'refer', body: 'SIP/2.0 100 Trying', via: [this.host.ownIp() ?? '0.0.0.0'] });
      ctx.print('voip.referred', { target: msg.referTo.replace(/^sip:/, '').replace(/@.*$/, '') });
      return;
    }
    if (msg.method === 'NOTIFY' && msg.event === 'refer') {
      this.#respond(msg, 200, packet.src);
      // Die Gegenseite wählt das neue Ziel: Gespräch hier beenden.
      if (call.phase === 'active' && call.transferredTo) {
        this.#request('BYE');
        this.#end(call, 'voip.transferred');
      }
      return;
    }
    if (msg.method === 'BYE') {
      this.#respond(msg, 200, packet.src);
      const refer = call.referTo;
      if (refer) {
        const target = refer.replace(/^sip:/, '').replace(/@.*$/, '');
        this.#end(call);
        // Kurz danach das neue Ziel wählen (wie ein Telefon nach dem Weiterverbinden).
        ctx.schedule(50, () => {
          if (this.#call === call) this.call(target);
        });
        return;
      }
      ctx.print('voip.remoteHangup', { peer: call.peer });
      this.#end(call);
    }
  }

  #onResponse(msg: SipMessage) {
    const ctx = this.host.ctx;
    if (msg.cseqMethod === 'REGISTER') {
      if (msg.status === 200) {
        this.#registered = true;
        ctx.print('voip.registered', { number: this.#config()?.number ?? '', server: this.#config()?.server ?? '' });
      } else if (msg.status === 401 && msg.challenge && !this.#registered) {
        if (!this.#config()?.password) {
          this.#denied = true;
          return ctx.print('voip.authRequired', { server: this.#config()?.server ?? '' });
        }
        this.#register(msg.challenge);
      } else if (msg.status === 403 && !this.#registered && !this.#denied) {
        this.#denied = true;
        ctx.print('voip.authFailed', { number: this.#config()?.number ?? '', server: this.#config()?.server ?? '' });
      }
      return;
    }
    const call = this.#call;
    if (!call || call.callId !== msg.callId) return;
    if (msg.cseqMethod === 'REFER') {
      if ((msg.status ?? 0) >= 300) {
        ctx.print('voip.transferFailed', { target: call.transferredTo ?? '', reason: String(msg.status) });
        call.transferredTo = undefined;
      }
      return;
    }
    if (msg.cseqMethod !== 'INVITE') return;
    // Antwort auf das eigene re-INVITE (Halten, Zurückholen): nur bestätigen.
    if (call.phase === 'active') {
      if (msg.status === 200) this.#request('ACK');
      return;
    }
    if (call.incoming) return;
    // «100 Trying» bzw. «181 wird umgeleitet»: Die Anlage kümmert sich, also weiter warten.
    if (msg.status === 100 || msg.status === 181) call.trying = true;
    if (msg.status === 180 && call.phase === 'calling') {
      call.phase = 'ringing';
      ctx.print('voip.remoteRinging', { target: call.peer });
    } else if (msg.status === 200 && (call.phase === 'calling' || call.phase === 'ringing')) {
      call.phase = 'active';
      call.media = msg.sdp;
      call.codec = msg.sdp?.codecs?.[0] ?? (msg.sdp ? 'pcmu' : call.codec);
      if (this.#config()?.encrypt && msg.sdp?.encrypted) call.srtp = true;
      this.#request('ACK');
      ctx.print('voip.connected', { target: call.peer });
      this.#startMedia(call);
      ctx.schedule(call.seconds * 1000, () => {
        if (this.#call === call && call.phase === 'active') {
          this.#request('BYE');
          this.#end(call);
        }
      });
    } else if ((msg.status ?? 0) >= 300 && (call.phase === 'calling' || call.phase === 'ringing')) {
      this.#request('ACK');
      this.#fail(call, String(msg.status));
    }
  }

  #startMedia(call: Call) {
    if (call.timer || !call.media) return;
    call.timer = true;
    const tick = () => {
      if (this.#call !== call || call.phase !== 'active' || !call.media || call.held || call.remoteHold) {
        call.timer = false;
        return;
      }
      const now = this.host.ctx.now;
      const pt = CODECS[call.codec].pt;
      const rtp: RtpPacket = { kind: 'rtp', ssrc: call.ssrc, seq: call.seq++, timestamp: call.seq * 160, ...(pt ? { pt } : {}), ...(call.srtp ? { srtp: true as const } : {}), sentAt: now };
      this.host.sendIp(call.media.ip, { kind: 'udp', srcPort: RTP_PORT, dstPort: call.media.port, payload: rtp }, { dscp: this.#dscp('voice') });
      call.sent++;
      this.host.ctx.schedule(RTP_INTERVAL, tick);
    };
    tick();
  }

  onRtp(rtp: RtpPacket) {
    const call = this.#call;
    if (!call || call.phase !== 'active') return;
    const now = this.host.ctx.now;
    call.received++;
    call.firstSeq ??= rtp.seq;
    call.maxSeq = Math.max(call.maxSeq, rtp.seq);
    const transit = now - rtp.sentAt;
    call.delaySum += transit;
    // RFC 3550, 6.4.1: J = J + (|D| − J) / 16
    if (call.lastTransit !== undefined) call.jitter += (Math.abs(transit - call.lastTransit) - call.jitter) / 16;
    call.lastTransit = transit;
    // Für das Abspielen: Laufzeit je Sequenznummer, Lücken als -1; nur die letzten Sekunden.
    const index = rtp.seq - call.firstSeq;
    if (index >= 0 && index < 30_000) {
      while (call.trace.length <= index) call.trace.push(-1);
      call.trace[index] = Math.round(transit * 10) / 10;
    }
  }

  #fail(call: Call, reason: string) {
    call.phase = 'failed';
    call.reason = reason;
    this.host.ctx.print('voip.failed', { target: call.peer, reason });
  }

  #end(call: Call, message?: string) {
    if (call.phase === 'ended') return;
    call.phase = 'ended';
    const s = statsOf(call);
    if (message) this.host.ctx.print(message, { peer: call.peer, target: call.transferredTo ?? '' });
    // Selbst gesendet, aber nichts empfangen: einseitiger Ton (typisch NAT, Firewall oder SIP-ALG).
    else if (s.received === 0 && s.sent >= 25) this.host.ctx.print('voip.oneWay', { peer: call.peer, sent: s.sent });
    else this.host.ctx.print(`voip.ended.${s.quality}`, { peer: call.peer, received: s.received, loss: s.loss, delay: s.delay, jitter: s.jitter, codec: CODECS[s.codec].label, mos: s.mos?.toFixed(2) ?? '–' });
  }

  state(): VoipState {
    const c = this.#config();
    const call = this.#call;
    return {
      ...(c?.number ? { number: c.number } : {}),
      ...(c?.server ? { server: c.server } : {}),
      registered: this.#registered,
      ...(c?.dnd ? { dnd: true } : {}),
      ...(this.#messages ? { messages: this.#messages } : {}),
      ...(call
        ? {
            call: {
              phase: call.phase,
              peer: call.peer,
              incoming: call.incoming,
              ...(call.reason ? { reason: call.reason } : {}),
              ...(call.held ? { held: true } : {}),
              ...(call.remoteHold ? { remoteHold: true } : {}),
              ...(call.transferredTo ? { transferredTo: call.transferredTo } : {}),
              stats: statsOf(call),
              ...(call.trace.length ? { trace: call.trace.slice(-TRACE_PACKETS) } : {}),
            },
          }
        : {}),
    };
  }
}

function statsOf(call: Call): CallStats {
  const expected = call.firstSeq === undefined ? 0 : call.maxSeq - call.firstSeq + 1;
  const lost = Math.max(0, expected - call.received);
  const round = (n: number) => Math.round(n * 10) / 10;
  const s = { sent: call.sent, received: call.received, lost, loss: expected ? round((lost / expected) * 100) : 0, delay: call.received ? round(call.delaySum / call.received) : 0, jitter: round(call.jitter) };
  return { ...s, quality: call.received ? rateCall(s) : 'poor', codec: call.codec, kbps: ipKbps(call.codec), ...(call.received ? eModel(s, call.codec) : {}) };
}

/** Adresse und Port, wie die Anlage sie sieht (nach NAT). */
interface Addr {
  ip: string;
  port: number;
}

interface Relay {
  /** Hier sendet der Anrufer seine Sprache hin, von hier geht die Sprache an ihn. */
  a: number;
  /** Dasselbe für den Angerufenen. */
  b: number;
  /** Gelernte Absender (symmetrisches RTP, «Latching»). */
  callerMedia?: Addr;
  calleeMedia?: Addr;
}

/** Ein Telefon, bei dem es für diesen Anruf klingelt (bei Rufgruppen mehrere gleichzeitig). */
interface Branch {
  number: string;
  addr: Addr;
  nat: boolean;
  /** Anfrage-URI (bei einem Trunk die Nummer beim Provider). */
  uri: string;
  state: 'trying' | 'ringing' | 'answered' | 'done';
}

/** Ziel, bei dem es klingeln soll: Telefon, Trunk zur Anlage eines Kunden oder der Provider. */
interface RingTarget {
  number: string;
  addr: Addr;
  nat: boolean;
  uri?: string;
  from?: string;
}

/** Combox in einem Gespräch: Nachricht aufnehmen oder Nachrichten abspielen. */
interface VoicemailLeg {
  codec: Codec;
  srtp?: true;
  box: string;
  play: boolean;
  port: number;
  packets: number;
  media?: Addr;
  started?: boolean;
}

interface ProxyCall {
  caller: Addr;
  /** INVITE des Anrufers, wie sie ankam (für Umleitungen und Antworten). */
  invite: SipMessage;
  own: string;
  callerNumber: string;
  /** SDP-Adressen der Telefone; ohne NAT direkt erreichbar. */
  callerSdp?: { ip: string; port: number };
  calleeSdp?: { ip: string; port: number };
  callerNat: boolean;
  calleeNat: boolean;
  callee?: Addr;
  relay?: Relay;
  /** Nummer, die gerade erreicht werden soll (nach Umleitungen), und woher umgeleitet wurde. */
  target: string;
  forwardedFrom?: string;
  hops: number;
  branches: Branch[];
  /** Rufgruppe der Reihe nach: noch nicht angerufene Mitglieder. */
  queue: string[];
  answered: boolean;
  ringing: boolean;
  /** Zähler für Zeitgeber (Klingeldauer): ändert sich bei jedem neuen Ziel. */
  gen: number;
  vm?: VoicemailLeg;
  byeSeq: number;
  /** Über den Trunk hereingekommen: nicht wieder hinausschicken. */
  inbound?: boolean;
  /** Eintrag in der Anrufliste. */
  cdr: CdrEntry;
}

/** Eintrag der Anrufliste (Call Detail Record, CDR). */
export interface CdrEntry {
  /** Beginn (Simulationszeit in ms). */
  at: number;
  /** Anrufer (Nummer, sonst Adresse) und gewählte Nummer. */
  from: string;
  to: string;
  /** Abgenommen hat (nach Umleitungen und Rufgruppen). */
  answeredBy?: string;
  /** Nach aussen: angezeigte Nummer (DDI + Nebenstelle). */
  cli?: string;
  route: CdrRoute;
  result: CdrResult;
  /** SIP-Status bei einem erfolglosen Anruf. */
  status?: number;
  /** Gesprächsdauer in Sekunden (ab dem Abnehmen). */
  seconds: number;
  codec?: Codec;
  answeredAt?: number;
}
export type CdrRoute = 'internal' | 'outbound' | 'inbound' | 'voicemail';
export type CdrResult = 'ringing' | 'active' | 'answered' | 'busy' | 'noAnswer' | 'cancelled' | 'blocked' | 'failed';
/** So viele Einträge behält die Anlage (die ältesten fallen weg). */
export const MAX_CDR = 200;

/**
 * Anrufliste als CSV (RFC 4180) für die Tabellenkalkulation. Felder stehen in Anführungszeichen;
 * beginnt ein Feld mit = + - @ (Formel), kommt ein Apostroph davor (CSV-Injection).
 */
export function cdrCsv(entries: readonly CdrEntry[]): string {
  const cell = (v: string | number | undefined) => {
    const text = String(v ?? '');
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const head = ['start_s', 'from', 'to', 'answered_by', 'cli', 'route', 'result', 'status', 'seconds', 'codec'];
  const rows = entries.map((e) => [(e.at / 1000).toFixed(1), e.from, e.to, e.answeredBy, e.cli, e.route, e.result, e.status, e.seconds, e.codec ? CODECS[e.codec].label : ''].map(cell).join(','));
  return [head.join(','), ...rows].join('\r\n') + '\r\n';
}

/** Nachricht auf der Combox. */
export interface VoicemailMessage {
  box: string;
  from: string;
  at: number;
  seconds: number;
  heard: boolean;
}

/** Zustand der Anlage für die Anzeige: Anmeldungen und Combox. */
export interface PbxState {
  registrations: { number: string; address: string; nat?: boolean }[];
  voicemails: VoicemailMessage[];
}

/** Stand des SIP-Trunks einer Anlage. */
export type TrunkState = 'pending' | 'registered' | 'failed';

const RELAY_PORT = 20000;
const TRUNK_CALL_ID = 'trunk-register';
const DIGEST_REALM = 'leyonet';
/** Kurzer Nonce aus SHA-256 (16 Hex-Zeichen), deterministisch für die Simulation. */
const sha256Short = (text: string) => digestResponse({ username: text, realm: '', password: '', method: '', uri: '', nonce: '' }).slice(0, 16);
const VOICEMAIL_PORT = 30000;
const MAX_HOPS = 5;
const MAX_MESSAGES_PER_BOX = 20;
const MAX_RECORD_MS = 60_000;
const DEFAULT_RING_SECONDS = 10;
const sameAddr = (a: Addr, b: Addr) => a.ip === b.ip && a.port === b.port;
const userOf = (uri: string) => /^sip:([^@]+)@/.exec(uri)?.[1] ?? '';

/**
 * Telefonanlage bzw. SIP-Provider: Registrar (Rufnummer → Adresse) und Proxy für alle Anfragen
 * eines Gesprächs. Hinter NAT (Heimnetz mit Internet-Box) gilt die Adresse, von der die
 * Anfrage wirklich kam, samt Port (wie «received» und «rport», RFC 3581). Ist ein Telefon
 * hinter NAT, leitet die Anlage auch die Sprache weiter (Media-Relay wie ein Session Border
 * Controller): Die SDP-Adresse wird durch die eigene ersetzt, Ziel ist der Absender der
 * ersten RTP-Pakete (symmetrisches RTP).
 *
 * Wohin ein Anruf geht, entscheidet die Anlage der Reihe nach: Combox-Nummer, Umleitung
 * «immer», Rufgruppe, angemeldetes Telefon, sonst der Wählplan (sperren oder nach aussen).
 */
export class SipServer {
  readonly registrations = new Map<string, { addr: Addr; nat: boolean }>();
  /** Als Provider: angemeldete Trunks (Benutzer → Adresse und Nummernblock). */
  readonly trunks = new Map<string, { addr: Addr; nat: boolean; ddi: string }>();
  readonly #calls = new Map<string, ProxyCall>();
  /** Als Provider: ausgegebene Nonces je Absender und Fehlversuche. */
  readonly #nonces = new Map<string, string>();
  #nonceSeq = 0;
  #authFailures = 0;
  /** Als Anlage: Stand der Anmeldung beim Provider. */
  #trunkState: TrunkState | null = null;
  #trunkTries = 0;
  #trunkCseq = 0;
  readonly #messages: VoicemailMessage[] = [];
  readonly #cdr: CdrEntry[] = [];
  #relays = 0;
  #legs = 0;
  #mwiSeq = 0;

  constructor(private readonly host: VoipHost) {}

  #cfg(): PbxConfig {
    return this.host.ctx.device()?.pbx ?? {};
  }

  #send(to: Addr, msg: SipMessage) {
    // Die Anlage macht TLS: Signalisierung zu und von den Telefonen verschlüsselt.
    const out = this.#cfg().encrypt ? { ...msg, tls: true as const } : msg;
    this.host.sendIp(to.ip, { kind: 'udp', srcPort: SIP_PORT, dstPort: to.port, payload: out }, { dscp: DSCP.CS5 });
  }

  /** Gespräch ist vorbei: Dauer in die Anrufliste und vergessen. */
  #close(call: ProxyCall) {
    const cdr = call.cdr;
    if (cdr.result === 'active') {
      cdr.result = 'answered';
      cdr.seconds = Math.round((this.host.ctx.now - (cdr.answeredAt ?? cdr.at)) / 100) / 10;
    }
    this.#calls.delete(call.invite.callId);
  }

  /** Ist diese SIP-Nachricht für die Anlage (und nicht für ein Telefon auf demselben Gerät)? */
  handles(packet: Ipv4Packet, msg: SipMessage): boolean {
    if (msg.status !== undefined) return this.#calls.has(msg.callId) || msg.callId === TRUNK_CALL_ID;
    const trunk = this.#cfg().trunk;
    return msg.method === 'REGISTER' || msg.uri.endsWith(`@${packet.dst}`) || this.#calls.has(msg.callId) || (!!trunk && packet.src === trunk.provider);
  }

  /** Beim Start: Trunk beim Provider anmelden (wartet, bis eine Adresse da ist). */
  boot() {
    this.#trunkTries = 0;
    this.#trunkState = this.#cfg().trunk ? 'pending' : null;
    if (this.#cfg().trunk) this.host.ctx.schedule(2000, () => this.#registerTrunk());
  }

  #registerTrunk(challenge?: { realm: string; nonce: string }) {
    const trunk = this.#cfg().trunk;
    const ip = this.host.ownIp();
    if (!trunk || this.#trunkState === 'registered') return;
    if (!ip) {
      if (++this.#trunkTries < 15) this.host.ctx.schedule(1000, () => this.#registerTrunk());
      return;
    }
    const aor = `sip:${trunk.user}@${trunk.provider}`;
    const uri = `sip:${trunk.provider}`;
    const authorization = challenge ? { username: trunk.user, realm: challenge.realm, nonce: challenge.nonce, uri, response: digestResponse({ username: trunk.user, realm: challenge.realm, password: trunk.password, method: 'REGISTER', uri, nonce: challenge.nonce }) } : undefined;
    this.#send({ ip: trunk.provider, port: SIP_PORT }, { kind: 'sip', method: 'REGISTER', uri, from: aor, to: aor, callId: TRUNK_CALL_ID, cseq: ++this.#trunkCseq, cseqMethod: 'REGISTER', contact: `${trunk.user}@${ip}`, via: [ip], ...(authorization ? { authorization } : {}) });
    if (!challenge && ++this.#trunkTries < 15) {
      this.host.ctx.schedule(4000, () => {
        if (this.#trunkState === 'pending') this.#registerTrunk();
      });
    }
  }

  #onTrunkResponse(msg: SipMessage) {
    const ctx = this.host.ctx;
    const trunk = this.#cfg().trunk;
    if (!trunk || msg.cseqMethod !== 'REGISTER') return;
    if (msg.status === 401 && msg.challenge && !msg.authorization) {
      ctx.print('sip.trunkChallenge', { provider: trunk.provider });
      return this.#registerTrunk(msg.challenge);
    }
    if (msg.status === 200) {
      this.#trunkState = 'registered';
      ctx.print('sip.trunkRegistered', { provider: trunk.provider, user: trunk.user });
    } else if ((msg.status ?? 0) >= 400) {
      this.#trunkState = 'failed';
      ctx.print('sip.trunkFailed', { provider: trunk.provider, status: msg.status ?? 0 });
    }
  }

  onSip(packet: Ipv4Packet, datagram: UdpDatagram, msg: SipMessage) {
    const own = packet.dst;
    const src: Addr = { ip: packet.src, port: datagram.srcPort };
    const ctx = this.host.ctx;
    const call = this.#calls.get(msg.callId);

    if (msg.status !== undefined) {
      if (msg.callId === TRUNK_CALL_ID) return this.#onTrunkResponse(msg);
      if (!call) return;
      if (call.vm) {
        if (msg.cseqMethod === 'BYE') this.#close(call);
        return;
      }
      if (msg.cseqMethod === 'CANCEL') return;
      if (!call.answered) {
        const branch = call.branches.find((b) => b.state !== 'done' && sameAddr(b.addr, src));
        if (branch && msg.cseqMethod === 'INVITE') this.#branchResponse(call, branch, msg);
        return;
      }
      const fromCallee = !!call.callee && sameAddr(src, call.callee);
      if (!fromCallee && !sameAddr(src, call.caller)) {
        // Später «200 OK» eines anderen Mitglieds der Rufgruppe: bestätigen und gleich beenden.
        const branch = call.branches.find((b) => sameAddr(b.addr, src));
        if (branch && msg.status === 200 && msg.cseqMethod === 'INVITE') {
          branch.state = 'done';
          const base = { kind: 'sip' as const, uri: msg.to, from: msg.from, to: msg.to, callId: msg.callId, via: [own] };
          this.#send(src, { ...base, method: 'ACK', cseq: msg.cseq, cseqMethod: 'INVITE' });
          this.#send(src, { ...base, method: 'BYE', cseq: msg.cseq + 1, cseqMethod: 'BYE' });
        }
        return;
      }
      // Antworten im Gespräch (re-INVITE, BYE, REFER, NOTIFY) an die Gegenseite.
      const out: SipMessage = { ...msg, via: msg.via[0] === own ? msg.via.slice(1) : msg.via };
      if (msg.sdp) {
        if (fromCallee) call.calleeSdp = msg.sdp;
        else call.callerSdp = msg.sdp;
        if (call.relay) out.sdp = { ...msg.sdp, ip: own, port: fromCallee ? call.relay.a : call.relay.b };
      }
      this.#send(fromCallee ? call.caller : call.callee!, out);
      if (msg.cseqMethod === 'BYE' && msg.status === 200) this.#close(call);
      return;
    }

    if (msg.method === 'REGISTER') {
      const contactIp = msg.contact?.split('@')[1];
      const nat = contactIp !== undefined && (contactIp !== packet.src || datagram.srcPort !== SIP_PORT);
      // Konto eines SIP-Trunks: Anmeldung nur mit Digest (RFC 8760, SHA-256).
      const account = this.#cfg().accounts?.find((a) => a.user === userOf(msg.from));
      if (account) return this.#registerAccount(msg, src, nat, account);
      const number = /^sip:([0-9]+)@/.exec(msg.from)?.[1];
      const extensions = this.#cfg().extensions;
      if (extensions?.length) {
        // Mit Passwörtern: Digest verlangen. Auch unbekannte Nummern bekommen zuerst 401, damit
        // ein Angreifer nicht herausfindet, welche Nebenstellen es gibt.
        const user = userOf(msg.from).slice(0, 32);
        const result = this.#digest(msg, src, user, extensions.find((e) => e.number === number)?.password ?? null);
        if (result === 'challenge') return;
        if (result === 'fail') {
          this.#failed(src, user);
          return this.#send(src, { ...withoutMethod(msg), status: 403 });
        }
      }
      if (number) {
        this.registrations.set(number, { addr: src, nat });
        ctx.print(nat ? 'sip.registerNat' : 'sip.register', { number, address: `${src.ip}:${src.port}`, contact: contactIp ?? '' });
      }
      this.#send(src, { ...withoutMethod(msg), status: number ? 200 : 404 });
      // Wartende Nachrichten gleich anzeigen.
      if (number && this.#messages.some((m) => m.box === number && !m.heard)) ctx.schedule(10, () => this.#notify(number, own));
      return;
    }

    if (call) return this.#inDialog(call, msg, src, own);
    if (msg.method !== 'INVITE') return;
    if (!this.#mayCall(msg, src)) {
      const from = userOf(msg.from).slice(0, 32) || src.ip;
      ctx.print('sip.unauthorized', { from, address: `${src.ip}:${src.port}` });
      this.#failed(src, from);
      return this.#send(src, { ...withoutMethod(msg), status: 403 });
    }
    const number = /^sip:([0-9]+)@/.exec(msg.uri)?.[1];
    const callerSdpNat = !!msg.sdp && msg.sdp.ip !== packet.src;
    const entry: ProxyCall = {
      caller: src,
      invite: msg,
      own,
      callerNumber: userOf(msg.from),
      ...(msg.sdp ? { callerSdp: msg.sdp } : {}),
      callerNat: callerSdpNat,
      calleeNat: false,
      target: number ?? '',
      hops: 0,
      branches: [],
      queue: [],
      answered: false,
      ringing: false,
      gen: 0,
      byeSeq: 100,
      cdr: { at: ctx.now, from: (userOf(msg.from) || packet.src).slice(0, 64), to: (number ?? msg.uri).slice(0, 64), route: 'internal', result: 'ringing', seconds: 0 },
    };
    if (!number) {
      ctx.print('sip.notFound', { number: msg.uri });
      return this.#send(src, { ...withoutMethod(msg), status: 404 });
    }
    // Vom Provider über den Trunk: Durchwahl (DDI) → Nebenstelle; unbekannt → Hauptnummer.
    const trunk = this.#cfg().trunk;
    let internal = number;
    if (trunk && packet.src === trunk.provider) {
      entry.inbound = true;
      entry.cdr.route = 'inbound';
      const ext = number.startsWith(trunk.ddi) ? number.slice(trunk.ddi.length) : '';
      internal = ext && this.#reachable(ext) ? ext : (trunk.main ?? '');
      ctx.print('sip.ddi', { number, ext: internal || '–' });
      if (!internal) return this.#send(src, { ...withoutMethod(msg), status: 404 });
    }
    this.#calls.set(msg.callId, entry);
    this.#cdr.push(entry.cdr);
    if (this.#cdr.length > MAX_CDR) this.#cdr.shift();
    // «100 Trying» (RFC 3261, 16.2): Die Anlage kümmert sich, das Telefon wartet geduldig.
    this.#send(src, { ...withoutMethod(msg), status: 100 });
    this.#route(entry, internal);
  }

  /**
   * Digest-Anmeldung (RFC 8760, SHA-256): ohne gültige Antwort 401 mit frischem Nonce
   * («challenge»), dann «ok» oder «fail». Jeder Nonce gilt einmal; höchstens 200 offene.
   * `password` null: Nummer unbekannt, die Antwort kann nie stimmen.
   */
  #digest(msg: SipMessage, src: Addr, user: string, password: string | null): 'challenge' | 'ok' | 'fail' {
    const key = `${src.ip}:${src.port}`;
    const auth = msg.authorization;
    const nonce = this.#nonces.get(key);
    if (!auth || !nonce || auth.nonce !== nonce) {
      const fresh = sha256Short(`${key}:${++this.#nonceSeq}`);
      this.#nonces.set(key, fresh);
      if (this.#nonces.size > 200) this.#nonces.delete(this.#nonces.keys().next().value!);
      this.host.ctx.print('sip.challenge', { user, address: key });
      this.#send(src, { ...withoutMethod(msg), status: 401, challenge: { realm: DIGEST_REALM, nonce: fresh } });
      return 'challenge';
    }
    this.#nonces.delete(key);
    if (password === null || auth.username !== user) return 'fail';
    const expected = digestResponse({ username: user, realm: DIGEST_REALM, password, method: 'REGISTER', uri: auth.uri, nonce });
    return auth.response === expected ? 'ok' : 'fail';
  }

  /** Fehlversuch zählen und melden (Konsole und Syslog, Grundlage für «logged»). */
  #failed(src: Addr, user: string) {
    this.#authFailures++;
    this.host.ctx.print('sip.authFailed', { user, address: `${src.ip}:${src.port}`, n: this.#authFailures });
    this.host.syslog?.(4, 'SIPFAIL', `sip auth failed user ${user} from ${src.ip}`, { user, from: src.ip });
  }

  /**
   * Darf diese INVITE einen Anruf auslösen? Ohne Nebenstellen-Passwörter immer. Mit Passwörtern nur
   * von der Adresse, an der die Nummer angemeldet ist, oder vom Provider bzw. einem Trunk.
   */
  #mayCall(msg: SipMessage, src: Addr): boolean {
    const cfg = this.#cfg();
    if (!cfg.extensions?.length) return true;
    if (cfg.trunk && src.ip === cfg.trunk.provider) return true;
    for (const trunk of this.trunks.values()) if (sameAddr(trunk.addr, src)) return true;
    const reg = this.registrations.get(userOf(msg.from));
    return !!reg && sameAddr(reg.addr, src);
  }

  /** Provider: Trunk-Konto anmelden. Ohne gültige Antwort zuerst 401 mit Nonce, falsche Antwort 403. */
  #registerAccount(msg: SipMessage, src: Addr, nat: boolean, account: { user: string; password: string; ddi: string }) {
    const ctx = this.host.ctx;
    const key = `${src.ip}:${src.port}`;
    const result = this.#digest(msg, src, account.user, account.password);
    if (result === 'challenge') return;
    if (result === 'fail') {
      this.#failed(src, account.user);
      return this.#send(src, { ...withoutMethod(msg), status: 403 });
    }
    this.trunks.set(account.user, { addr: src, nat, ddi: account.ddi });
    ctx.print('sip.trunkAccepted', { user: account.user, ddi: account.ddi, address: key });
    this.#send(src, { ...withoutMethod(msg), status: 200 });
  }

  /** Anfragen in einem bestehenden Gespräch: CANCEL, ACK, BYE, re-INVITE, REFER, NOTIFY. */
  #inDialog(call: ProxyCall, msg: SipMessage, src: Addr, own: string) {
    const ctx = this.host.ctx;
    const fromCaller = sameAddr(src, call.caller);
    if (msg.method === 'CANCEL') {
      this.#send(src, { ...withoutMethod(msg), status: 200 });
      if (!call.answered && fromCaller) {
        ctx.print('sip.cancelled', { from: call.callerNumber || call.caller.ip, to: call.target });
        this.#finish(call, 487);
      }
      return;
    }
    if (call.vm) {
      if (msg.method === 'ACK' && call.vm.play && !call.vm.started) this.#play(call);
      if (msg.method === 'BYE') {
        this.#send(src, { ...withoutMethod(msg), status: 200 });
        this.#hangupVoicemail(call);
      }
      return;
    }
    if (!call.answered || !call.callee) return;
    // Weitere Anfragen eines Gesprächs an die Gegenseite.
    const out: SipMessage = { ...msg, via: [own, ...msg.via] };
    if (msg.sdp) {
      if (fromCaller) call.callerSdp = msg.sdp;
      else call.calleeSdp = msg.sdp;
      if (call.relay) out.sdp = { ...msg.sdp, ip: own, port: fromCaller ? call.relay.b : call.relay.a };
    }
    if (msg.method === 'REFER' && msg.referTo) ctx.print('sip.refer', { from: fromCaller ? call.callerNumber : call.target, to: userOf(msg.referTo) || msg.referTo });
    this.#send(fromCaller ? call.callee : call.caller, out);
  }

  /** Ziel suchen: Combox, Umleitung «immer», Rufgruppe, Telefon, Wählplan. */
  #route(call: ProxyCall, number: string) {
    const ctx = this.host.ctx;
    const cfg = this.#cfg();
    call.target = number;
    call.gen++;
    call.branches = call.branches.filter((b) => b.state !== 'done');
    if (call.hops > MAX_HOPS) {
      ctx.print('sip.loop', { number });
      return this.#finish(call, 480);
    }
    const vm = cfg.voicemail;
    if (vm && number === vm.number) {
      // Über eine Umleitung: Nachricht für die umgeleitete Nummer. Direkt gewählt: eigene Nachrichten abhören.
      const box = call.forwardedFrom ?? call.callerNumber;
      const play = call.forwardedFrom === undefined;
      if (!vm.boxes.includes(box)) {
        ctx.print('sip.noBox', { number: box || call.caller.ip });
        return this.#finish(call, play ? 403 : 480);
      }
      return this.#voicemail(call, box, play);
    }
    const always = this.#forward(number, 'always');
    if (always) return this.#redirect(call, number, always, 'always');
    const group = cfg.groups?.find((g) => g.number === number);
    if (group) {
      const members = group.members.filter((m) => this.registrations.has(m));
      ctx.print(group.mode === 'sequential' ? 'sip.group.sequential' : 'sip.group.parallel', { number, name: group.name ?? number, members: members.join(', ') || '–' });
      if (!members.length) return this.#exhausted(call, 480);
      if (group.mode === 'sequential') {
        call.queue = members.slice(1);
        this.#ring(call, [this.#target(members[0]!)], true);
      } else this.#ring(call, members.map((m) => this.#target(m)), !!this.#forward(number, 'noAnswer'));
      return;
    }
    if (this.registrations.has(number)) return this.#ring(call, [this.#target(number)], !!this.#forward(number, 'noAnswer'));
    // Provider: Nummer aus dem Block eines angemeldeten Trunks → an die Anlage des Kunden.
    for (const trunk of this.trunks.values()) {
      if (number.startsWith(trunk.ddi)) return this.#ring(call, [{ number, addr: trunk.addr, nat: trunk.nat, uri: `sip:${number}@${call.own}` }], false);
    }
    // Bekannte Nebenstelle (Combox oder Umleitung eingerichtet), aber nicht angemeldet.
    const known = vm?.boxes.includes(number) || cfg.forwards?.some((f) => f.from === number);
    if (known) {
      ctx.print('sip.unavailable', { number });
      return this.#exhausted(call, 480);
    }
    const rule = cfg.dialPlan?.find((r) => matchesDialPattern(r.pattern, number));
    if (rule?.action === 'block') {
      call.cdr.result = 'blocked';
      ctx.print('sip.blocked', { number, pattern: rule.pattern });
      return this.#finish(call, 403);
    }
    if (rule?.action === 'trunk' && !call.inbound) return this.#trunk(call, number);
    ctx.print('sip.notFound', { number });
    this.#finish(call, 404);
  }

  /** Ist diese Nummer in der Anlage erreichbar (Telefon, Rufgruppe, Combox, Umleitung)? */
  #reachable(number: string): boolean {
    const cfg = this.#cfg();
    return this.registrations.has(number) || !!cfg.groups?.some((g) => g.number === number) || cfg.voicemail?.number === number || !!cfg.forwards?.some((f) => f.from === number);
  }

  #target(number: string): RingTarget {
    return { number, ...this.registrations.get(number)! };
  }

  /** Nach aussen über den SIP-Trunk: Absender ist die Durchwahl (DDI + Nebenstelle). Ohne Trunk: 503. */
  #trunk(call: ProxyCall, number: string) {
    const ctx = this.host.ctx;
    const trunk = this.#cfg().trunk;
    if (!trunk) {
      ctx.print('sip.noTrunk', { number });
      return this.#finish(call, 503);
    }
    if (this.#trunkState !== 'registered') {
      ctx.print('sip.trunkDown', { number, provider: trunk.provider });
      return this.#finish(call, 503);
    }
    const ext = PHONE_NUMBER.test(call.callerNumber) && this.registrations.has(call.callerNumber) ? call.callerNumber : (trunk.main ?? '');
    const cli = `${trunk.ddi}${ext}`;
    ctx.print('sip.outbound', { number, cli, provider: trunk.provider });
    call.cdr.route = 'outbound';
    call.cdr.cli = cli;
    this.#ring(call, [{ number, addr: { ip: trunk.provider, port: SIP_PORT }, nat: false, uri: `sip:${number}@${trunk.provider}`, from: `sip:${cli}@${trunk.provider}` }], false);
  }

  #forward(number: string, when: 'always' | 'busy' | 'noAnswer'): string | undefined {
    return this.#cfg().forwards?.find((f) => f.from === number && f.when === when)?.to;
  }

  #redirect(call: ProxyCall, from: string, to: string, when: string) {
    call.hops++;
    call.forwardedFrom = from;
    this.host.ctx.print(`sip.forward.${when}`, { from, to });
    // «181 Call Is Being Forwarded» an den Anrufer (RFC 3261, 21.1.3).
    if (!call.ringing) this.#send(call.caller, { ...withoutMethod(call.invite), status: 181 });
    this.#route(call, to);
  }

  /** Bei diesen Nummern klingeln lassen; mit `timed` endet das Klingeln nach der Klingeldauer. */
  #ring(call: ProxyCall, targets: RingTarget[], timed: boolean) {
    const ctx = this.host.ctx;
    const own = call.own;
    if (!call.relay && (call.callerNat || targets.some((t) => t.nat))) {
      const n = this.#relays++ % 1000;
      call.relay = { a: RELAY_PORT + 2 * n, b: RELAY_PORT + 2 * n + 1 };
    }
    for (const target of targets) {
      const uri = target.uri ?? `sip:${target.number}@${own}`;
      call.branches.push({ number: target.number, addr: target.addr, nat: target.nat, uri, state: 'trying' });
      const out: SipMessage = { ...call.invite, uri, via: [own, ...call.invite.via], ...(target.from ? { from: target.from } : {}) };
      if (call.relay && call.invite.sdp) out.sdp = { ...call.invite.sdp, ip: own, port: call.relay.b };
      ctx.print(call.relay ? 'sip.inviteRelay' : 'sip.invite', { from: call.invite.from.replace(/^sip:/, ''), to: target.number, address: `${target.addr.ip}:${target.addr.port}` });
      this.#send(target.addr, out);
    }
    if (!timed) return;
    const gen = call.gen;
    const seconds = this.#cfg().ringSeconds ?? DEFAULT_RING_SECONDS;
    ctx.schedule(seconds * 1000, () => {
      if (call.gen !== gen || call.answered || !this.#calls.has(call.invite.callId)) return;
      ctx.print('sip.noAnswer', { number: call.target, seconds });
      this.#cancelBranches(call);
      this.#exhausted(call, 480);
    });
  }

  #cancelBranches(call: ProxyCall, except?: Branch) {
    for (const b of call.branches) {
      if (b === except || (b.state !== 'trying' && b.state !== 'ringing')) continue;
      b.state = 'done';
      this.#send(b.addr, { kind: 'sip', method: 'CANCEL', uri: b.uri, from: call.invite.from, to: call.invite.to, callId: call.invite.callId, cseq: call.invite.cseq, cseqMethod: 'CANCEL', via: [call.own] });
    }
  }

  #branchResponse(call: ProxyCall, branch: Branch, msg: SipMessage) {
    const ctx = this.host.ctx;
    const status = msg.status ?? 0;
    const toCaller: SipMessage = { ...msg, via: msg.via[0] === call.own ? msg.via.slice(1) : msg.via };
    if (status === 180 || status === 181 || status === 183) {
      branch.state = 'ringing';
      if (!call.ringing) {
        call.ringing = true;
        this.#send(call.caller, toCaller);
      }
      return;
    }
    if (status === 200) {
      branch.state = 'answered';
      call.answered = true;
      call.callee = branch.addr;
      call.calleeNat = branch.nat;
      call.target = branch.number;
      if (msg.sdp) call.calleeSdp = msg.sdp;
      call.queue = [];
      call.gen++;
      this.#cancelBranches(call, branch);
      if (msg.sdp && call.relay) toCaller.sdp = { ...msg.sdp, ip: call.own, port: call.relay.a };
      Object.assign(call.cdr, { result: 'active', answeredBy: branch.number, answeredAt: ctx.now, ...(msg.sdp ? { codec: msg.sdp.codecs?.[0] ?? 'pcmu' } : {}) });
      ctx.print('sip.answered', { number: branch.number });
      this.#send(call.caller, toCaller);
      return;
    }
    if (status >= 300) {
      branch.state = 'done';
      if (status !== 487 && !call.branches.some((b) => b.state === 'trying' || b.state === 'ringing')) this.#exhausted(call, status);
    }
  }

  /** Niemand hat abgenommen bzw. alle besetzt: nächstes Mitglied, Umleitung oder Ende. */
  #exhausted(call: ProxyCall, status: number) {
    if (call.queue.length) {
      const next = call.queue.shift()!;
      return this.#ring(call, [this.#target(next)], true);
    }
    const busy = status === 486 || status === 603;
    const to = this.#forward(call.target, busy ? 'busy' : 'noAnswer');
    if (to) return this.#redirect(call, call.target, to, busy ? 'busy' : 'noAnswer');
    this.#finish(call, status);
  }

  /** Endgültige Antwort an den Anrufer und Gespräch vergessen. */
  #finish(call: ProxyCall, status: number) {
    const cdr = call.cdr;
    if (cdr.result === 'ringing') {
      cdr.result = status === 486 || status === 603 ? 'busy' : status === 480 || status === 408 ? 'noAnswer' : status === 487 ? 'cancelled' : 'failed';
      cdr.status = status;
    } else if (cdr.result === 'blocked') cdr.status = status;
    this.#cancelBranches(call);
    this.#send(call.caller, { ...withoutMethod(call.invite), status });
    this.#calls.delete(call.invite.callId);
  }

  /** Combox nimmt ab: Nachricht aufnehmen bzw. abspielen. */
  #voicemail(call: ProxyCall, box: string, play: boolean) {
    const ctx = this.host.ctx;
    const port = VOICEMAIL_PORT + (this.#legs++ % 1000);
    // Die Combox kann jeden Codec: der erste aus dem Angebot.
    const codec = call.invite.sdp?.codecs?.[0] ?? 'pcmu';
    const srtp = this.#cfg().encrypt && call.invite.sdp?.encrypted ? (true as const) : undefined;
    call.vm = { box, play, port, packets: 0, codec, ...(srtp ? { srtp } : {}) };
    Object.assign(call.cdr, { route: 'voicemail', result: 'active', answeredBy: box, answeredAt: ctx.now, codec });
    call.answered = true;
    call.gen++;
    this.#cancelBranches(call);
    const waiting = this.#messages.filter((m) => m.box === box && !m.heard).length;
    ctx.print(play ? 'sip.voicemailPlay' : 'sip.voicemailRecord', { box, n: waiting });
    this.#send(call.caller, { ...withoutMethod(call.invite), status: 200, contact: call.own, sdp: { ip: call.own, port, codecs: [codec], ...(srtp ? { encrypted: true as const } : {}) } });
    if (!play) {
      const gen = call.gen;
      ctx.schedule(MAX_RECORD_MS, () => {
        if (call.gen === gen && this.#calls.get(call.invite.callId) === call) this.#bye(call);
      });
    }
  }

  /** Nachrichten abspielen: so lange, wie sie aufgenommen wurden (mindestens 2 s Ansage, höchstens 30 s). */
  #play(call: ProxyCall) {
    const vm = call.vm!;
    vm.started = true;
    const box = vm.box;
    const list = this.#messages.filter((m) => m.box === box);
    const fresh = list.filter((m) => !m.heard);
    const seconds = Math.min(30, Math.max(2, (fresh.length ? fresh : list).reduce((n, m) => n + m.seconds, 0)));
    const end = this.host.ctx.now + seconds * 1000;
    let seq = 0;
    const ssrc = (0x5ca1ab1e + this.#legs * 7919) >>> 0;
    const gen = call.gen;
    const tick = () => {
      if (call.gen !== gen || this.#calls.get(call.invite.callId) !== call) return;
      const now = this.host.ctx.now;
      if (now >= end) {
        for (const m of fresh) m.heard = true;
        if (fresh.length) this.#notify(box, call.own);
        return this.#bye(call);
      }
      const dest = vm.media ?? (call.callerNat ? undefined : call.callerSdp);
      const pt = CODECS[vm.codec].pt;
      if (dest) this.host.sendIp(dest.ip, { kind: 'udp', srcPort: vm.port, dstPort: dest.port, payload: { kind: 'rtp', ssrc, seq: seq++, timestamp: seq * 160, ...(pt ? { pt } : {}), ...(vm.srtp ? { srtp: true as const } : {}), sentAt: now } }, { dscp: DSCP.EF });
      this.host.ctx.schedule(RTP_INTERVAL, tick);
    };
    tick();
  }

  /** Die Anlage legt auf (Ende der Aufnahme oder der Ansage). */
  #bye(call: ProxyCall) {
    call.gen++;
    const inv = call.invite;
    this.#send(call.caller, { kind: 'sip', method: 'BYE', uri: inv.from, from: inv.to, to: inv.from, callId: inv.callId, cseq: ++call.byeSeq, cseqMethod: 'BYE', via: [call.own] });
    this.#hangupVoicemail(call);
  }

  /** Gespräch mit der Combox ist vorbei: Nachricht speichern und anzeigen. */
  #hangupVoicemail(call: ProxyCall) {
    const vm = call.vm!;
    call.gen++;
    if (!vm.play && !vm.started) {
      vm.started = true;
      const seconds = Math.round(vm.packets * RTP_INTERVAL) / 1000;
      if (vm.packets > 0) {
        const box = this.#messages.filter((m) => m.box === vm.box);
        if (box.length >= MAX_MESSAGES_PER_BOX) this.#messages.splice(this.#messages.indexOf(box[0]!), 1);
        this.#messages.push({ box: vm.box, from: call.callerNumber || call.caller.ip, at: this.host.ctx.now, seconds: Math.round(seconds * 10) / 10, heard: false });
        this.host.ctx.print('sip.voicemailSaved', { box: vm.box, from: call.callerNumber || call.caller.ip, seconds: Math.round(seconds) });
        this.#notify(vm.box, call.own);
      }
    }
    // Das 200 OK auf ein eigenes BYE räumt auf; sonst gleich.
    if (call.cdr.result === 'active') {
      call.cdr.result = 'answered';
      call.cdr.seconds = Math.round((this.host.ctx.now - (call.cdr.answeredAt ?? call.cdr.at)) / 100) / 10;
    }
    this.host.ctx.schedule(2000, () => this.#calls.delete(call.invite.callId));
  }

  /** Nachrichtenanzeige an das Telefon der Combox (NOTIFY message-summary, RFC 3842). */
  #notify(box: string, own: string) {
    const reg = this.registrations.get(box);
    if (!reg) return;
    const fresh = this.#messages.filter((m) => m.box === box && !m.heard).length;
    const old = this.#messages.filter((m) => m.box === box && m.heard).length;
    const vmNumber = this.#cfg().voicemail?.number ?? box;
    this.#send(reg.addr, {
      kind: 'sip',
      method: 'NOTIFY',
      uri: `sip:${box}@${reg.addr.ip}`,
      from: `sip:${vmNumber}@${own}`,
      to: `sip:${box}@${own}`,
      callId: `mwi-${box}`,
      cseq: ++this.#mwiSeq,
      cseqMethod: 'NOTIFY',
      event: 'message-summary',
      body: `Messages-Waiting: ${fresh ? 'yes' : 'no'}\r\nVoice-Message: ${fresh}/${old}`,
      via: [own],
    });
  }

  /** Sprache über die Anlage (bei NAT) oder zur Combox. */
  onRtp(packet: Ipv4Packet, datagram: UdpDatagram, rtp: RtpPacket) {
    const port = datagram.dstPort;
    const src: Addr = { ip: packet.src, port: datagram.srcPort };
    for (const call of this.#calls.values()) {
      if (call.vm && call.vm.port === port) {
        call.vm.media = src;
        if (!call.vm.play) call.vm.packets++;
        return;
      }
      const relay = call.relay;
      if (!relay || (port !== relay.a && port !== relay.b)) continue;
      const fromCaller = port === relay.a;
      if (fromCaller) relay.callerMedia = src;
      else relay.calleeMedia = src;
      // Ziel: gelernter Absender der Gegenseite, ohne NAT auch die Adresse aus ihrem SDP.
      const dest = fromCaller ? (relay.calleeMedia ?? (call.calleeNat ? undefined : call.calleeSdp)) : (relay.callerMedia ?? (call.callerNat ? undefined : call.callerSdp));
      if (!dest) return;
      this.host.sendIp(dest.ip, { kind: 'udp', srcPort: fromCaller ? relay.b : relay.a, dstPort: dest.port, payload: rtp }, { dscp: DSCP.EF });
      return;
    }
  }

  state(): { number: string; address: string; nat?: boolean }[] {
    return [...this.registrations]
      .map(([number, r]) => ({ number, address: r.addr.port === SIP_PORT ? r.addr.ip : `${r.addr.ip}:${r.addr.port}`, ...(r.nat ? { nat: true } : {}) }))
      .sort((a, b) => a.number.localeCompare(b.number));
  }

  /** Als Anlage: Stand des Trunks (null = kein Trunk eingerichtet). */
  trunkState(): TrunkState | null {
    return this.#cfg().trunk ? (this.#trunkState ?? 'pending') : null;
  }

  /** Als Provider: angemeldete Trunks. */
  trunkList(): { user: string; ddi: string; address: string }[] {
    return [...this.trunks].map(([user, t]) => ({ user, ddi: t.ddi, address: `${t.addr.ip}:${t.addr.port}` }));
  }

  /** Anrufliste (CDR), neueste zuletzt. */
  cdr(): CdrEntry[] {
    return this.#cdr.map((e) => ({ ...e }));
  }

  /** Nachrichten auf den Comboxen, neueste zuletzt. */
  voicemails(): VoicemailMessage[] {
    return this.#messages.map((m) => ({ ...m }));
  }
}

const withoutMethod = (msg: SipMessage): SipMessage => {
  const { method: _m, sdp: _s, referTo: _r, event: _e, body: _b, ...rest } = msg;
  return rest;
};

/** Lastgenerator wie «iperf -u»: UDP-Daten mit fester Rate an ein Ziel. */
export class Iperf {
  #run = 0;

  constructor(private readonly host: VoipHost) {}

  start(target: string, kbps: number, seconds: number, dscp = 0) {
    const ctx = this.host.ctx;
    const run = ++this.#run;
    const bytes = 1400;
    // Abstand zwischen zwei Paketen: (Nutzlast + 46 Bytes Köpfe) × 8 Bit / Rate.
    const interval = ((bytes + 46) * 8) / kbps;
    const end = ctx.now + seconds * 1000;
    let seq = 0;
    ctx.print('iperf.start', { target, rate: kbps, seconds });
    const tick = () => {
      if (run !== this.#run) return;
      if (ctx.now >= end) return ctx.print('iperf.done', { target, sent: seq, kbytes: Math.round((seq * bytes) / 1000) });
      this.host.sendIp(target, { kind: 'udp', srcPort: 40000 + (run % 1000), dstPort: IPERF_PORT, payload: { kind: 'data', seq: seq++, bytes } }, dscp ? { dscp } : {});
      ctx.schedule(interval, tick);
    };
    tick();
  }
}
