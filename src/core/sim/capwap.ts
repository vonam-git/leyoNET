import { MAX_AP_ASSIGNMENTS, apGroupOf, profilesForAp } from '../model/wlc';
import type { Device, WlanBand } from '../model/types';
import { CAPWAP_CONTROL_PORT, type CapwapMessage, type CapwapType, type CapwapWlan, type Ipv4Packet, type UdpDatagram } from './frames';
import type { NodeContext } from './simulation';

/**
 * CAPWAP (Control And Provisioning of Wireless Access Points, RFC 5415) mit der Bindung an
 * IEEE 802.11 (RFC 5416): Ein Access Point (WTP) tritt einem WLAN-Controller (AC) bei und
 * bekommt von ihm seine Funknetze.
 *
 * Ablauf (Zustandsmaschine nach RFC 5415, Abschnitt 2.3, vereinfacht):
 * 1. **Discovery:** Discovery Request an die fest eingetragene Controller-Adresse, an die per
 *    DHCP-Option 43 erhaltene oder als Broadcast ins eigene Netz; der Controller antwortet.
 * 2. **Join:** Join Request mit Name und Funkband des AP, Join Response mit dem Ergebnis.
 * 3. **Configure:** Configuration Status Request/Response.
 * 4. **Run:** Change State Event Request/Response; danach richtet der Controller mit je einer
 *    IEEE 802.11 WLAN Configuration Request (Add WLAN) die Funknetze ein.
 * 5. Im Betrieb: Echo Request alle 30 s; Clients meldet der AP mit WTP Event Request.
 *
 * Bleibt eine Antwort aus, wiederholt der AP die Anfrage alle 3 s, höchstens 5-mal
 * (RetransmitInterval, MaxRetransmit); danach gilt der Controller als verloren. Der AP behält
 * dann seine Funknetze (lokales Switching) und sucht den Controller wieder.
 *
 * Vereinfacht: kein DTLS (in echt ist der Steuerkanal verschlüsselt und die Geräte weisen sich
 * mit Zertifikaten aus), kein Datenkanal (UDP 5247), kein Image-Update, keine Fragmentierung.
 */

export const CAPWAP_TIMERS = {
  /** Abstand der Discovery Requests (DiscoveryInterval, Standard 5 s). */
  discovery: 5_000,
  /** So viele Discovery-Versuche, dann eine Pause (MaxDiscoveries 10, SilentInterval 30 s). */
  maxDiscoveries: 10,
  silent: 30_000,
  /** Echo Request im Betrieb (EchoInterval, Standard 30 s). */
  echo: 30_000,
  /** Wiederholen einer unbeantworteten Anfrage (RetransmitInterval 3 s, MaxRetransmit 5). */
  retransmit: 3_000,
  maxRetransmit: 5,
} as const;

/** Ohne Echo so lange hält der Controller einen AP noch für verbunden. */
export const WLC_AP_TIMEOUT = 2 * CAPWAP_TIMERS.echo + CAPWAP_TIMERS.retransmit * CAPWAP_TIMERS.maxRetransmit;
/** Höchstens so viele Clients merkt sich der Controller (Schutz vor Überflutung). */
export const WLC_MAX_CLIENTS = 2000;

export type WtpPhase = 'idle' | 'discovery' | 'join' | 'configure' | 'run';

export interface CapwapApState {
  phase: WtpPhase;
  /** Im Betrieb mit dem Controller verbunden. */
  connected: boolean;
  controller?: string;
  acName?: string;
  group?: string;
  /** Verwaltungsadresse des Access Points. */
  ip?: string;
  /** Wie der Controller gefunden wurde. */
  discovery?: 'static' | 'dhcp' | 'broadcast';
  /** Seit dann im Betrieb («run»). */
  since?: number;
  /** Funknetze vom Controller (ohne Schlüssel). */
  wlans: Omit<CapwapWlan, 'key'>[];
  /** Angemeldete Clients. */
  clients: { port: number; mac: string; ssid: string; vlan: number }[];
}

const datagram = (payload: CapwapMessage): UdpDatagram => ({ kind: 'udp', srcPort: CAPWAP_CONTROL_PORT, dstPort: CAPWAP_CONTROL_PORT, payload });

/** Was der AP-Teil vom Gerät braucht. */
export interface WtpHost {
  /** Kontext des Access Points (Zeit, Zeitgeber, Konsole, Gerät). */
  ctx: NodeContext;
  /** Verwaltungsadresse, sobald vorhanden. */
  ip(): string | undefined;
  /** Per DHCP-Option 43 erhaltene Controller-Adresse. */
  dhcpController(): string | undefined;
  send(dst: string, payload: UdpDatagram): void;
  /** Die Funknetze haben sich geändert (neu, entfernt). */
  wlansChanged(): void;
}

/** CAPWAP auf dem Access Point (WTP). */
export class CapwapWtp {
  phase: WtpPhase = 'idle';
  controller?: string;
  acName?: string;
  group?: string;
  since?: number;
  discovery?: 'static' | 'dhcp' | 'broadcast';
  /** Funknetze vom Controller; bleiben erhalten, wenn der Controller wegfällt. */
  readonly wlans = new Map<number, CapwapWlan>();
  #seq = 0;
  /** Zählt Zustandswechsel; ältere Zeitgeber verfallen damit. */
  #round = 0;
  #discoveries = 0;
  #pending: { seq: number; type: CapwapType } | null = null;
  /** Anfragen, die warten, bis die laufende beantwortet ist (immer nur eine offen, RFC 5415 Abschnitt 4.5.3). */
  #queue: { type: CapwapType; extra: Partial<CapwapMessage> }[] = [];

  constructor(private readonly host: WtpHost) {}

  get connected(): boolean {
    return this.phase === 'run';
  }

  #device(): Device | undefined {
    return this.host.ctx.device();
  }

  #nextSeq(): number {
    this.#seq = (this.#seq + 1) % 256;
    return this.#seq;
  }

  /** Beitritt beginnen, sobald der AP eine Adresse hat (wiederholbar). */
  start() {
    if (this.phase !== 'idle' || !this.host.ip()) return;
    this.#discoveries = 0;
    this.#discover();
  }

  /** Betriebsart gewechselt oder Strom weg: alles zurücksetzen. */
  reset() {
    this.#round++;
    this.phase = 'idle';
    this.#pending = null;
    this.#queue = [];
    this.controller = undefined;
    this.acName = undefined;
    this.group = undefined;
    this.since = undefined;
    if (this.wlans.size) {
      this.wlans.clear();
      this.host.wlansChanged();
    }
  }

  #discover() {
    const round = ++this.#round;
    this.phase = 'discovery';
    this.#pending = null;
    this.#queue = [];
    const configured = this.#device()?.wlan?.controller;
    const fromDhcp = this.host.dhcpController();
    const [target, kind] = configured ? [configured, 'static' as const] : fromDhcp ? [fromDhcp, 'dhcp' as const] : ['255.255.255.255', 'broadcast' as const];
    this.discovery = kind;
    this.host.send(target, datagram({ kind: 'capwap', type: 'Discovery Request', seq: this.#nextSeq(), discovery: kind }));
    this.#discoveries++;
    const pause = this.#discoveries >= CAPWAP_TIMERS.maxDiscoveries ? CAPWAP_TIMERS.silent : CAPWAP_TIMERS.discovery;
    if (this.#discoveries >= CAPWAP_TIMERS.maxDiscoveries) this.#discoveries = 0;
    this.host.ctx.schedule(pause, () => {
      if (round === this.#round && this.phase === 'discovery') this.#discover();
    });
  }

  /** Anfrage senden und bei ausbleibender Antwort wiederholen; danach gilt der Controller als verloren. */
  #request(type: CapwapType, extra: Partial<CapwapMessage> = {}) {
    const controller = this.controller;
    if (!controller) return;
    if (this.#pending) {
      if (this.#queue.length < 64) this.#queue.push({ type, extra });
      return;
    }
    const seq = this.#nextSeq();
    const round = this.#round;
    this.#pending = { seq, type };
    const message: CapwapMessage = { kind: 'capwap', type, seq, ...extra };
    let tries = 0;
    const attempt = () => {
      if (round !== this.#round || this.#pending?.seq !== seq) return;
      if (tries > CAPWAP_TIMERS.maxRetransmit) return this.#lost();
      tries++;
      this.host.send(controller, datagram(message));
      this.host.ctx.schedule(CAPWAP_TIMERS.retransmit, attempt);
    };
    attempt();
  }

  /** Controller antwortet nicht mehr: Funknetze behalten, neu suchen. */
  #lost() {
    const wasRunning = this.phase === 'run';
    this.host.ctx.print('capwap.lost', { controller: this.controller ?? '' });
    this.controller = undefined;
    this.since = undefined;
    if (wasRunning || this.phase !== 'discovery') {
      this.#discoveries = 0;
      this.#discover();
    }
  }

  #echoLoop() {
    const round = this.#round;
    this.host.ctx.schedule(CAPWAP_TIMERS.echo, () => {
      if (round !== this.#round || this.phase !== 'run') return;
      // Läuft noch eine andere Anfrage (z.B. WTP Event), kommt das Echo beim nächsten Mal.
      if (!this.#pending) this.#request('Echo Request');
      this.#echoLoop();
    });
  }

  receive(packet: Ipv4Packet, msg: CapwapMessage) {
    const device = this.#device();
    if (!device) return;
    switch (msg.type) {
      case 'Discovery Response': {
        if (this.phase !== 'discovery') return;
        this.#round++;
        this.controller = packet.src;
        this.acName = msg.acName;
        this.phase = 'join';
        const band: WlanBand = device.wlan?.band ?? '5';
        this.#request('Join Request', { wtpName: device.name, radio: band, sessionId: sessionId(device.id, this.host.ctx.now) });
        return;
      }
      case 'Join Response': {
        if (!this.#answers(packet, msg) || this.phase !== 'join') return;
        this.#pending = null;
        if (msg.result !== 0) {
          this.host.ctx.print('capwap.joinFailed', { controller: packet.src });
          this.controller = undefined;
          this.#discover();
          return;
        }
        this.group = msg.group;
        this.phase = 'configure';
        this.#request('Configuration Status Request', { acName: this.acName ?? '' });
        return;
      }
      case 'Configuration Status Response': {
        if (!this.#answers(packet, msg) || this.phase !== 'configure') return;
        this.#pending = null;
        this.#request('Change State Event Request', { result: 0 });
        return;
      }
      case 'Change State Event Response': {
        if (!this.#answers(packet, msg) || this.phase !== 'configure') return;
        this.#pending = null;
        this.phase = 'run';
        this.since = this.host.ctx.now;
        this.host.ctx.print('capwap.joined', { controller: packet.src, name: this.acName ?? '', group: this.group ?? '' });
        this.#echoLoop();
        return;
      }
      case 'Echo Response':
      case 'WTP Event Response': {
        if (this.#answers(packet, msg)) this.#answered();
        return;
      }
      case 'WLAN Configuration Request': {
        // Nur vom eigenen Controller, nach dem Beitritt.
        if (packet.src !== this.controller || (this.phase !== 'run' && this.phase !== 'configure') || !msg.wlan) return;
        const wlan = msg.wlan;
        if (msg.wlanOp === 'delete') this.wlans.delete(wlan.id);
        else this.wlans.set(wlan.id, { ...wlan });
        this.host.send(packet.src, datagram({ kind: 'capwap', type: 'WLAN Configuration Response', seq: msg.seq, result: 0 }));
        this.host.ctx.print(msg.wlanOp === 'delete' ? 'capwap.wlanRemoved' : 'capwap.wlanAdded', { ssid: wlan.ssid, vlan: wlan.vlan });
        this.host.wlansChanged();
        return;
      }
      default:
        return;
    }
  }

  /** Antwort erhalten: nächste wartende Anfrage senden. */
  #answered() {
    this.#pending = null;
    const next = this.#queue.shift();
    if (next) this.#request(next.type, next.extra);
  }

  #answers(packet: Ipv4Packet, msg: CapwapMessage): boolean {
    return packet.src === this.controller && this.#pending?.seq === msg.seq;
  }

  /** Client an- oder abgemeldet: dem Controller melden (nur im Betrieb). */
  station(mac: string, wlanId: number, op: 'add' | 'delete') {
    if (this.phase !== 'run') return;
    this.#request('WTP Event Request', { station: { mac, wlanId, op } });
  }

  state(ip: string | undefined, clients: CapwapApState['clients']): CapwapApState {
    return {
      phase: this.phase,
      connected: this.connected,
      ...(this.controller ? { controller: this.controller } : {}),
      ...(this.acName ? { acName: this.acName } : {}),
      ...(this.group ? { group: this.group } : {}),
      ...(ip ? { ip } : {}),
      ...(this.discovery ? { discovery: this.discovery } : {}),
      ...(this.since !== undefined ? { since: this.since } : {}),
      wlans: [...this.wlans.values()].sort((a, b) => a.id - b.id).map(({ key: _k, ...w }) => w),
      clients,
    };
  }
}

/** Session ID (16 Bytes) aus Gerät und Zeit, als Hex. */
function sessionId(id: string, now: number): string {
  let h = 0x811c9dc5;
  for (const c of `${id}:${now}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return [h, h ^ 0xa5a5a5a5, Math.imul(h, 31) >>> 0, (h >>> 7) ^ 0x5a5a5a5a].map((n) => (n >>> 0).toString(16).padStart(8, '0')).join('');
}

// --- Controller (AC) ------------------------------------------------------------------------

export interface WlcApState {
  name: string;
  ip: string;
  phase: 'join' | 'configure' | 'run' | 'down';
  group: string;
  band?: WlanBand;
  /** Seit dann in diesem Zustand. */
  since: number;
  lastSeen: number;
  /** WLAN-IDs, die der AP ausstrahlt. */
  wlans: number[];
}

export interface WlcClientState {
  mac: string;
  /** Name des Access Points. */
  ap: string;
  wlanId: number;
  ssid: string;
  vlan: number;
  since: number;
}

export interface WlcState {
  aps: WlcApState[];
  clients: WlcClientState[];
}

/** Was der Controller-Teil vom Gerät braucht. */
export interface AcHost {
  ctx: NodeContext;
  send(dst: string, payload: UdpDatagram): void;
}

interface ApRecord extends WlcApState {
  /** Dem AP aufgetragene WLANs. */
  sent: Map<number, CapwapWlan>;
}

/** CAPWAP auf dem WLAN-Controller (AC). */
export class CapwapController {
  #aps = new Map<string, ApRecord>();
  #clients = new Map<string, WlcClientState>();
  #seq = 0;
  #watching = false;

  constructor(private readonly host: AcHost) {}

  #device(): Device | undefined {
    return this.host.ctx.device();
  }

  #reply(packet: Ipv4Packet, msg: CapwapMessage, type: CapwapType, extra: Partial<CapwapMessage> = {}) {
    this.host.send(packet.src, datagram({ kind: 'capwap', type, seq: msg.seq, ...extra }));
  }

  receive(packet: Ipv4Packet, msg: CapwapMessage) {
    const device = this.#device();
    if (device?.type !== 'wlc') return;
    const now = this.host.ctx.now;
    const ap = this.#aps.get(packet.src);
    switch (msg.type) {
      case 'Discovery Request':
        this.#reply(packet, msg, 'Discovery Response', { acName: device.name });
        return;
      case 'Join Request': {
        const name = (msg.wtpName ?? '').slice(0, 32) || packet.src;
        // Höchstens so viele Access Points wie Zuordnungen möglich sind; weitere werden abgewiesen.
        const full = !ap && [...this.#aps.values()].filter((a) => a.phase !== 'down').length >= MAX_AP_ASSIGNMENTS;
        if (full) return this.#reply(packet, msg, 'Join Response', { result: 2 });
        // Gleicher Name unter anderer Adresse (neue DHCP-Adresse): alten Eintrag ersetzen.
        for (const [ip, other] of this.#aps) if (ip !== packet.src && other.name === name) this.#aps.delete(ip);
        // Getrennte APs nicht endlos aufbewahren.
        if (this.#aps.size >= 2 * MAX_AP_ASSIGNMENTS) for (const [ip, other] of this.#aps) if (other.phase === 'down') this.#aps.delete(ip);
        const group = apGroupOf(device.wlc, name);
        this.#aps.set(packet.src, { name, ip: packet.src, phase: 'join', group, ...(msg.radio ? { band: msg.radio } : {}), since: now, lastSeen: now, wlans: [], sent: new Map() });
        this.#dropClients(name);
        this.host.ctx.print('wlc.join', { ap: name, ip: packet.src });
        this.#reply(packet, msg, 'Join Response', { result: 0, acName: device.name, group });
        this.#watch();
        return;
      }
      case 'Configuration Status Request':
        if (!ap) return this.#reply(packet, msg, 'Configuration Status Response', { result: 4 });
        ap.phase = 'configure';
        ap.lastSeen = now;
        this.#reply(packet, msg, 'Configuration Status Response', { result: 0 });
        return;
      case 'Change State Event Request':
        if (!ap) return this.#reply(packet, msg, 'Change State Event Response', { result: 4 });
        ap.phase = 'run';
        ap.since = now;
        ap.lastSeen = now;
        this.#reply(packet, msg, 'Change State Event Response', { result: 0 });
        this.host.ctx.print('wlc.run', { ap: ap.name });
        this.#push(ap);
        return;
      case 'Echo Request':
        // Nur für beigetretene APs; sonst bleibt die Anfrage unbeantwortet und der AP tritt neu bei.
        if (!ap || ap.phase === 'down') return;
        ap.lastSeen = now;
        this.#reply(packet, msg, 'Echo Response');
        return;
      case 'WTP Event Request': {
        if (!ap || ap.phase !== 'run' || !msg.station) return;
        ap.lastSeen = now;
        const { mac, wlanId, op } = msg.station;
        const wlan = ap.sent.get(wlanId);
        if (op === 'delete') {
          if (this.#clients.get(mac)?.ap === ap.name) this.#clients.delete(mac);
        } else if (wlan && (this.#clients.has(mac) || this.#clients.size < WLC_MAX_CLIENTS)) {
          this.#clients.set(mac, { mac, ap: ap.name, wlanId, ssid: wlan.ssid, vlan: wlan.vlan, since: now });
        }
        this.#reply(packet, msg, 'WTP Event Response');
        return;
      }
      case 'WLAN Configuration Response':
        if (ap) ap.lastSeen = now;
        return;
      default:
        return;
    }
  }

  /** WLANs, die ein AP laut Konfiguration ausstrahlen soll. */
  #desired(ap: ApRecord): CapwapWlan[] {
    const config = this.#device()?.wlc;
    return profilesForAp(config, ap.name, ap.band).map((p) => ({
      id: p.id,
      ssid: p.ssid,
      vlan: p.vlan,
      ...(p.password ? { key: p.password } : {}),
      ...(p.security ? { security: p.security } : {}),
      ...(p.radius ? { radius: p.radius } : {}),
      ...(p.guest ? { guest: true } : {}),
      ...(p.hidden ? { hidden: true } : {}),
    }));
  }

  /** Abweichungen zum Aufgetragenen schicken: entfernte WLANs löschen, neue und geänderte einrichten. */
  #push(ap: ApRecord) {
    if (ap.phase !== 'run') return;
    const desired = this.#desired(ap);
    const ids = new Set(desired.map((w) => w.id));
    for (const [id, wlan] of ap.sent) {
      if (ids.has(id)) continue;
      ap.sent.delete(id);
      this.#send(ap, 'delete', wlan);
    }
    for (const wlan of desired) {
      const before = ap.sent.get(wlan.id);
      if (before && JSON.stringify(before) === JSON.stringify(wlan)) continue;
      ap.sent.set(wlan.id, wlan);
      this.#send(ap, 'add', wlan);
    }
    ap.wlans = [...ap.sent.keys()].sort((a, b) => a - b);
  }

  #send(ap: ApRecord, op: 'add' | 'delete', wlan: CapwapWlan) {
    this.#seq = (this.#seq + 1) % 256;
    this.host.send(ap.ip, datagram({ kind: 'capwap', type: 'WLAN Configuration Request', seq: this.#seq, wlanOp: op, wlan }));
  }

  /** Konfiguration geändert (Profile, Gruppen): beigetretene APs nachführen. */
  topologyChanged() {
    const config = this.#device()?.wlc;
    for (const ap of this.#aps.values()) {
      ap.group = apGroupOf(config, ap.name);
      this.#push(ap);
    }
  }

  #dropClients(apName: string) {
    for (const [mac, c] of this.#clients) if (c.ap === apName) this.#clients.delete(mac);
  }

  /** APs ohne Lebenszeichen gelten als getrennt; ihre Clients sieht der Controller nicht mehr. */
  #watch() {
    if (this.#watching) return;
    this.#watching = true;
    const check = () => {
      const now = this.host.ctx.now;
      for (const ap of this.#aps.values()) {
        if (ap.phase === 'down' || now - ap.lastSeen <= WLC_AP_TIMEOUT) continue;
        ap.phase = 'down';
        ap.since = now;
        ap.sent.clear();
        ap.wlans = [];
        this.#dropClients(ap.name);
        this.host.ctx.print('wlc.apDown', { ap: ap.name });
      }
      if ([...this.#aps.values()].some((a) => a.phase !== 'down')) this.host.ctx.schedule(CAPWAP_TIMERS.echo / 2, check);
      else this.#watching = false;
    };
    this.host.ctx.schedule(CAPWAP_TIMERS.echo / 2, check);
  }

  state(): WlcState {
    return {
      aps: [...this.#aps.values()].sort((a, b) => a.name.localeCompare(b.name)).map(({ sent: _s, ...ap }) => ({ ...ap, wlans: [...ap.wlans] })),
      clients: [...this.#clients.values()].sort((a, b) => a.ap.localeCompare(b.ap) || a.mac.localeCompare(b.mac)).map((c) => ({ ...c })),
    };
  }
}
