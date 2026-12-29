import { MODEM_WAN } from '../model/links';
import { SYSLOG_SEVERITY } from './syslog';
import { cableAt, channelMembers, getDevice, otherEnd, trunkAllows, vlanExists } from '../model/topology';
import type { NetInterface } from '../model/types';
import type { ModemKind } from '../model/types';
import { wlanSecurity } from '../model/wlc';
import { ACCESS_PROFILES, nextSteps, stepIndex } from './access';
import { toLink, wlanRun, wlanStepIndex, wlanSteps, type WlanOffer } from './wlan';
import { BROADCAST_MAC, LACP_MAC, LLDP_MAC, STP_MAC, type EapolPdu, type EthernetFrame, type LacpPdu, type LinkControl, type RadiusMessage, type RstpFlags, type StpBpdu } from './frames';
import type { NodeContext, SimNode } from './simulation';
import { AclCounters, type AclState } from './firewall';
import { Dot1xAuthenticator } from './dot1x';
import { LldpAgent, LLDP_TTL } from './lldp';
import type { LldpCapability } from './frames';

export type { AclState };

/** Lebensdauer eines gelernten Eintrags (5 Minuten virtuelle Zeit). */
export const MAC_TTL = 300_000;
/**
 * Plätze in der MAC-Tabelle. Echte Switches haben 8000 bis 32 000; leyoNET nimmt bewusst wenige,
 * damit MAC-Flooding in Sekunden wirkt. Ist die Tabelle voll, überschreibt der Switch den ältesten
 * Eintrag: Das echte Gerät ist vergessen, Rahmen an es gehen an alle Ports.
 */
export const MAC_TABLE_SIZE = 256;

// Spanning Tree, vereinfacht und mit verkürzten Zeiten (Standard: 2 s, 20 s, 15 s).
export const STP_HELLO = 2000;
export const STP_MAX_AGE = 6000;
export const STP_FORWARD_DELAY = 2000;
export const STP_DEFAULT_PRIORITY = 32768;
/** Pfadkosten pro Verbindung (klassischer Wert für 100 Mbit/s). */
export const STP_PATH_COST = 19;
export const DEFAULT_VLAN = 1;

/**
 * Broadcast-Sturm: Kreist ein Rahmen in einer Schleife, leitet der Switch im
 * Sturm nur noch so viele Rahmen pro Zeitfenster weiter, damit die Simulation
 * bedienbar bleibt – echte Switches würden ihre Leitungen ganz füllen.
 */
export const STORM_WINDOW = 100;
export const STORM_THRESHOLD = 60;
/** So lange ohne kreisende Rahmen, dann gilt der Sturm als vorbei. */
export const STORM_QUIET = 1000;

/** LACP mit kurzen Zeiten (fast rate): LACPDU jede Sekunde, Partner gilt 3 s. */
export const LACP_INTERVAL = 1000;
/** LLDP: alle 30 s (msgTxInterval, IEEE 802.1AB). */
export const LLDP_INTERVAL = 30_000;
export const LACP_TIMEOUT = 3000;

/** Zustand eines Ports in einem Port-Channel. */
export type ChannelPortStatus = 'bundled' | 'suspended' | 'down';
export type ChannelSuspendReason = 'noPartner' | 'otherPartner' | 'config';

export interface ChannelState {
  channel: number;
  ports: { port: number; status: ChannelPortStatus; reason?: ChannelSuspendReason; partner?: string }[];
}

export interface MacEntry {
  mac: string;
  /** Port; OVERLAY_PORT = hinter einem anderen VTEP (VXLAN). */
  port: number;
  vlan: number;
  expires: number;
  /** VXLAN: Adresse des VTEPs, hinter dem die MAC liegt. */
  vtep?: string;
}

/** «Port» für Adressen, die über VXLAN hinter einem anderen VTEP liegen. */
export const OVERLAY_PORT = -1;

/** VXLAN-Verlängerung eines VLANs über das geroutete Netz (vom Layer-3-Switch bereitgestellt). */
export interface Overlay {
  /** Wird dieses VLAN über VXLAN verlängert? */
  carries(vlan: number): boolean;
  /** An alle anderen VTEPs der VNI (Broadcast, unbekannte Ziele). */
  flood(vlan: number, frame: EthernetFrame): void;
  /** An einen bekannten VTEP. */
  unicast(vtep: string, vlan: number, frame: EthernetFrame): void;
}

/** Rolle eines Ports im Spanning Tree; "edge" = Endgerät angeschlossen (wie PortFast). */
export type PortRole = 'root' | 'designated' | 'alternate' | 'edge';
/** STP: blocking, learning, forwarding; RSTP fasst disabled, blocking und listening zu «discarding» zusammen. */
export type PortState = 'forwarding' | 'learning' | 'blocking' | 'discarding';
export type StpMode = 'stp' | 'rstp';

export interface StpPortInfo {
  port: number;
  role: PortRole;
  state: PortState;
}

export interface StormState {
  /** Seit wann der Switch im Sturm ist (virtuelle Zeit). */
  since: number;
  /** Weitergeleitete Rahmen im letzten Zeitfenster. */
  rate: number;
}

export interface StpState {
  mode: StpMode;
  bridgeId: string;
  rootId: string;
  rootPort: number | null;
  rootCost: number;
  ports: StpPortInfo[];
}

interface Received {
  rootId: string;
  cost: number;
  bridgeId: string;
  portId: number;
  expires: number;
}

/** Bridge-IDs vergleichen: zuerst die Priorität, dann die MAC-Adresse (kleiner gewinnt). */
function compareId(a: string, b: string): number {
  const [pa = '0', ma = ''] = a.split('.');
  const [pb = '0', mb = ''] = b.split('.');
  return Number(pa) - Number(pb) || ma.localeCompare(mb);
}

/** Prioritätsvektor (Root, Kosten, Absender, Port): kleiner ist besser. */
type Vector = [rootId: string, cost: number, bridgeId: string, portId: number];

function compareVector(a: Vector, b: Vector): number {
  return compareId(a[0], b[0]) || a[1] - b[1] || compareId(a[2], b[2]) || a[3] - b[3];
}

/**
 * Lernender Switch mit VLANs und optionalem Spanning Tree.
 * VLANs: Access-Ports gehören zu einem VLAN, Trunks übertragen alle mit
 * 802.1Q-Tag (VLAN 1 ohne Tag). Die MAC-Tabelle gilt je VLAN.
 */
/** Lokaler Empfänger im Switch (VLAN-Interfaces eines Layer-3-Switches). */
export interface LocalPort {
  mac: string;
  has(vlan: number): boolean;
  /** Weitere eigene MAC-Adressen im VLAN (virtuelle MAC als VRRP-Master). */
  owns?(vlan: number, mac: string): boolean;
  deliver(vlan: number, frame: EthernetFrame): void;
}

export class SwitchNode implements SimNode {
  protected local: LocalPort | null = null;
  protected overlay: Overlay | null = null;
  #table = new Map<string, MacEntry>();
  /** Letzte Meldung «MAC springt» je Adresse (höchstens alle 5 s, sonst flutet eine Schleife die Konsole). */
  #flapNoted = new Map<string, number>();
  #received = new Map<number, Received>();
  #roles = new Map<number, PortRole>();
  #since = new Map<number, number>();
  #rootId = '';
  #rootPort: number | null = null;
  #rootCost = 0;
  #helloRunning = false;
  #windowStart = 0;
  #windowCount = 0;
  #lastRate = 0;
  #stormSince: number | null = null;
  #lastLoop = 0;
  #seen = new WeakMap<object, number>();
  #acl = new AclCounters(() => this.ctx, () => this.#device?.acls);
  /** LACP: zuletzt gehörter Partner je Port. */
  #lacpPartner = new Map<number, { system: string; key: number; port: number; state: number; expires: number }>();
  /** Zuletzt gemeldeter Zustand je Channel-Port (für Konsolenmeldungen bei Änderungen). */
  #channelNoted = new Map<number, string>();
  #lacpRunning = false;
  #lldpRunning = false;
  #lldp = new LldpAgent();
  /** RSTP: Ports, deren Vorschlag (Proposal) die Gegenseite bestätigt hat (Agreement). */
  #agreed = new Set<number>();
  /** RSTP: Ports, an denen ein Switch mit klassischem STP hängt (BPDU Version 0). */
  #legacy = new Set<number>();
  /** BPDU Guard: Ports, die wegen eines empfangenen BPDUs stillgelegt (err-disabled) wurden. Erholung: Port aus- und wieder einschalten (oder Kabel ziehen). */
  #errDisabled = new Set<number>();
  /** RSTP: Root-Port, für den die Synchronisation schon gelaufen ist. */
  #syncedRoot: number | null = null;
  /** RSTP: bis dann gilt eine gemeldete Topologieänderung als in Arbeit (nicht nochmals weitergeben). */
  #tcUntil = 0;
  /** RSTP: je Port, bis wann eigene BPDUs das TC-Flag tragen (nie zurück zum Port, von dem die Meldung kam). */
  #tcPorts = new Map<number, number>();

  /** 802.1X-Authenticator (nur Ports mit `dot1x`). */
  #dot1x = new Dot1xAuthenticator({
    server: () => this.#device?.radius?.server ?? null,
    toSupplicant: (port, mac, pdu) => {
      this.ctx.transmit(port, { src: this.local?.mac || '02:00:00:00:00:01', dst: mac, payload: pdu });
    },
    toServer: (msg) => this.sendRadius(msg),
    onAuthorized: (port, mac, user, vlan) => {
      this.ctx.print('switch.dot1xAuth', { port: port + 1, mac, user: user || '—' });
      this.syslog(SYSLOG_SEVERITY.notice, 'DOT1XAUTH', `802.1X authorized port ${port + 1} user ${user} mac ${mac}${vlan ? ` vlan ${vlan}` : ''}`, { port: String(port + 1), user, mac, ...(vlan ? { vlan: String(vlan) } : {}) });
    },
    onRejected: (port, mac, user) => {
      this.ctx.print('switch.dot1xFail', { port: port + 1, mac, user: user || '—' });
      this.syslog(SYSLOG_SEVERITY.warning, 'DOT1XFAIL', `802.1X failed port ${port + 1} user ${user} mac ${mac}`, { port: String(port + 1), user, mac });
    },
  });

  constructor(protected readonly ctx: NodeContext) {}

  /** RADIUS-Meldung an den Server schicken; nur Switches mit Verwaltungs-Interface (siehe L3SwitchNode). */
  protected sendRadius(_msg: RadiusMessage): void {}

  /** RADIUS-Antwort vom Server an den Authenticator geben (aus L3SwitchNode). */
  protected handleRadius(msg: RadiusMessage): void {
    this.#dot1x.onRadius(msg);
  }

  /**
   * Schleifenerkennung: Kommt derselbe Rahmen (gleiche Nutzlast) ein zweites
   * Mal an, kreist er in einer Schleife. Der Switch leitet weiter wie ein echter
   * (der Sturm ist sichtbar), aber gedrosselt, damit die Simulation bedienbar bleibt.
   */
  #admit(frame: EthernetFrame): boolean {
    const now = this.ctx.now;
    const seen = (this.#seen.get(frame.payload) ?? 0) + 1;
    this.#seen.set(frame.payload, seen);
    if (seen >= 2) {
      this.#lastLoop = now;
      if (this.#stormSince === null) {
        this.#stormSince = now;
        this.ctx.print('storm.detected');
      }
    } else if (this.#stormSince !== null && now - this.#lastLoop > STORM_QUIET) {
      this.#stormSince = null;
      this.ctx.print('storm.ended');
    }
    if (now - this.#windowStart >= STORM_WINDOW) {
      this.#lastRate = this.#windowCount;
      this.#windowStart = now;
      this.#windowCount = 0;
    }
    this.#windowCount++;
    return this.#stormSince === null || this.#windowCount <= STORM_THRESHOLD;
  }

  get storm(): StormState | null {
    if (this.#stormSince === null) return null;
    return { since: this.#stormSince, rate: Math.max(this.#lastRate, this.#windowCount) };
  }

  get #device() {
    return this.ctx.device();
  }

  get #stp(): boolean {
    return !!this.#device?.stp;
  }

  /** Rapid Spanning Tree (IEEE 802.1Q, Klausel 13; früher 802.1w). */
  get #rstp(): boolean {
    return this.#stp && this.#device?.stpMode === 'rstp';
  }

  #bridgeId(): string {
    const device = this.#device;
    return `${device?.stpPriority ?? STP_DEFAULT_PRIORITY}.${device?.interfaces[0]?.mac ?? ''}`;
  }

  #isTrunk(port: number) {
    return !!this.#device?.interfaces[port]?.trunk;
  }

  #vlanOf(port: number) {
    // 802.1X: Ein angemeldeter Port liegt im vom RADIUS-Server zugewiesenen VLAN (RFC 3580), sonst im konfigurierten.
    return this.#dot1x.assignedVlan(port) ?? this.#device?.interfaces[port]?.vlan ?? DEFAULT_VLAN;
  }

  #voiceVlan(port: number) {
    return this.#device?.interfaces[port]?.voiceVlan;
  }

  #native(port: number) {
    return this.#device?.interfaces[port]?.nativeVlan ?? DEFAULT_VLAN;
  }

  /** Kennt der Switch das VLAN? (VLAN-Datenbank; ältere Dateien ohne Datenbank: jedes) */
  #exists(vlan: number) {
    const device = this.#device;
    return !device || vlanExists(device, vlan);
  }

  #member(port: number, vlan: number) {
    if (!this.#exists(vlan)) return false;
    const iface = this.#device?.interfaces[port];
    return iface?.trunk ? trunkAllows(iface, vlan) : this.#vlanOf(port) === vlan || iface?.voiceVlan === vlan;
  }

  /** Am Port hängt ein Endgerät oder Router: keine Schleifengefahr, darum sofort weiterleiten. */
  #isEdge(port: number): boolean {
    const device = this.#device;
    if (!device) return true;
    const cable = cableAt(this.#topology(), { device: device.id, iface: port });
    if (!cable) return true;
    const peer = getDevice(this.#topology(), otherEnd(cable, device.id).device);
    return !peer || (peer.type !== 'switch' && peer.type !== 'l3switch' && peer.type !== 'modem' && peer.type !== 'accesspoint');
  }

  #topology() {
    return this.ctx.topology();
  }

  // --- Spanning Tree -----------------------------------------------------------

  boot() {
    this.start();
    this.#startLacp();
    this.#startLldp();
    // RSTP reagiert sofort auf eine ausgefallene oder neue Verbindung, nicht erst beim nächsten Hello.
    if (this.#rstp && this.#helloRunning) this.#recompute();
  }

  /** Startet die regelmässigen BPDUs (beim Start der Simulation). */
  start() {
    if (!this.#stp || this.#helloRunning) return;
    this.#helloRunning = true;
    const hello = () => {
      if (!this.#stp) {
        this.#helloRunning = false;
        return;
      }
      this.#recoverErrDisabled();
      // RSTP sendet bei einer Änderung schon selbst; sonst das regelmässige Hello.
      if (!this.#recompute() || !this.#rstp) this.#sendBpdus();
      this.ctx.schedule(STP_HELLO, hello);
    };
    this.ctx.schedule(0, hello);
  }

  #sendBpdus() {
    const device = this.#device;
    if (!device) return;
    for (const port of device.interfaces) {
      if (this.#roles.get(port.index) !== 'designated' || !this.#isLogical(port.index)) continue;
      this.#sendBpdu(port.index);
    }
  }

  /** BPDU Guard: einen stillgelegten Port wieder freigeben, sobald er aus- und wieder eingeschaltet (oder das Kabel gezogen) wurde oder BPDU Guard aus ist. */
  #recoverErrDisabled() {
    if (this.#errDisabled.size === 0) return;
    const device = this.#device;
    for (const port of [...this.#errDisabled]) {
      const iface = device?.interfaces[port];
      if (!iface || iface.shutdown || !iface.bpduGuard || !this.ctx.isConnected(port)) this.#errDisabled.delete(port);
    }
  }

  /** Ein BPDU an einem Port; RSTP mit Flags (Rolle, Zustand, Vorschlag), an STP-Nachbarn als Version 0. */
  #sendBpdu(port: number, extra: RstpFlags = {}) {
    const mac = this.#device?.interfaces[port]?.mac;
    if (mac === undefined || this.#errDisabled.has(port)) return;
    const bpdu: StpBpdu = { kind: 'stp', rootId: this.#rootId, cost: this.#rootCost, bridgeId: this.#bridgeId(), portId: port };
    if (this.#rstp && !this.#legacy.has(port)) {
      const role = this.#roles.get(port);
      const state = this.#state(port);
      const flags: RstpFlags = {
        role: role === 'root' || role === 'alternate' ? role : 'designated',
        ...(role === 'designated' && state !== 'forwarding' ? { proposal: true } : {}),
        ...(state === 'learning' || state === 'forwarding' ? { learning: true } : {}),
        ...(state === 'forwarding' ? { forwarding: true } : {}),
        ...(this.ctx.now < (this.#tcPorts.get(port) ?? 0) ? { tc: true } : {}),
        ...extra,
      };
      bpdu.version = 2;
      bpdu.flags = flags;
    }
    this.ctx.transmit(port, { src: mac, dst: STP_MAC, payload: bpdu });
  }

  #recompute(): boolean {
    const device = this.#device;
    if (!device) return false;
    const now = this.ctx.now;
    for (const [port, info] of this.#received) {
      if (info.expires <= now || !this.ctx.isConnected(port)) this.#received.delete(port);
    }
    // Ausgesteckte Ports vergessen ihre 802.1X-Anmeldung (neues Gerät muss sich neu anmelden).
    for (const iface of this.#device?.interfaces ?? []) if (iface.dot1x && !this.ctx.isConnected(iface.index)) this.#dot1x.reset(iface.index);
    // Ausgesteckte Ports vergessen ihren LLDP-Nachbarn.
    for (const iface of this.#device?.interfaces ?? []) if (!this.ctx.isConnected(iface.index)) this.#lldp.reset(iface.index);
    // Ausgesteckte Ports vergessen ihre Rolle (RSTP: auch Zustimmung und STP-Nachbar).
    for (const port of [...this.#roles.keys()]) {
      if (this.ctx.isConnected(port) && this.#isLogical(port)) continue;
      this.#roles.delete(port);
      this.#agreed.delete(port);
      this.#legacy.delete(port);
    }
    const me = this.#bridgeId();
    let best: Vector = [me, 0, me, -1];
    let rootPort: number | null = null;
    for (const [port, r] of this.#received) {
      const candidate: Vector = [r.rootId, r.cost + STP_PATH_COST, r.bridgeId, r.portId];
      if (compareId(r.rootId, me) < 0 && (rootPort === null || compareVector(candidate, best) < 0)) {
        best = candidate;
        rootPort = port;
      }
    }
    this.#rootId = best[0];
    this.#rootCost = rootPort === null ? 0 : best[1];
    if (this.#rootPort !== rootPort) this.#syncedRoot = null;
    this.#rootPort = rootPort;

    let changed = false;
    for (const port of device.interfaces) {
      // Ein Port-Channel zählt als ein Port (sein erster gebündelter Port vertritt ihn).
      if (!this.ctx.isConnected(port.index) || !this.#isLogical(port.index)) continue;
      let role: PortRole;
      if (this.#isEdge(port.index)) role = 'edge';
      else if (port.index === rootPort) role = 'root';
      else {
        const r = this.#received.get(port.index);
        const offer: Vector = [this.#rootId, this.#rootCost, me, port.index];
        role = !r || compareVector(offer, [r.rootId, r.cost, r.bridgeId, r.portId]) < 0 ? 'designated' : 'alternate';
      }
      if (this.#roles.get(port.index) !== role) {
        changed = true;
        this.#roles.set(port.index, role);
        this.#since.set(port.index, now);
        this.#agreed.delete(port.index);
      }
    }
    if (changed) {
      // Vereinfachte Topologieänderung: gelernte Adressen könnten auf blockierte Ports zeigen.
      this.#table.clear();
      this.ctx.print(this.#rstp ? 'rstp.changed' : 'stp.changed', { root: this.#rootId, rootPort: this.#rootPort === null ? '–' : this.#rootPort + 1 });
      if (this.#rstp) {
        // RSTP: Topologieänderung melden (TC) und neue Rollen sofort bekanntgeben, nicht erst beim nächsten Hello.
        this.#markTc(null);
        this.#sendBpdus();
        if (this.#rootPort !== null) this.#sendBpdu(this.#rootPort);
      }
    }
    return changed;
  }

  #state(member: number): PortState {
    if (this.#suspendedPort(member)) return 'blocking';
    const port = this.#rep(member);
    // BPDU Guard: stillgelegter Port leitet nicht weiter und nimmt nichts an.
    if (this.#errDisabled.has(port)) return 'blocking';
    if (!this.#stp) return 'forwarding';
    const role = this.#roles.get(port) ?? (this.#isEdge(port) ? 'edge' : undefined);
    if (role === 'edge') return 'forwarding';
    const waited = this.ctx.now - (this.#since.get(port) ?? 0);
    if (this.#rstp) {
      if (role === undefined || role === 'alternate') return 'discarding';
      // RSTP: Der Root-Port leitet sofort weiter, ein Designated-Port nach der Zustimmung (Agreement)
      // der Gegenseite. Ohne Zustimmung (z.B. Nachbar mit STP) wie bei STP nach der Weiterleitungsverzögerung.
      if (role === 'root' || this.#agreed.has(port)) return 'forwarding';
      return waited >= STP_FORWARD_DELAY ? 'forwarding' : waited >= STP_FORWARD_DELAY / 2 ? 'learning' : 'discarding';
    }
    if (role === undefined || role === 'alternate') return 'blocking';
    // Neue Root- und Designated-Ports warten die Weiterleitungsverzögerung ab, bevor sie weiterleiten.
    return waited >= STP_FORWARD_DELAY ? 'forwarding' : 'learning';
  }

  #onBpdu(member: number, bpdu: StpBpdu) {
    if (this.#suspendedPort(member)) return;
    const port = this.#rep(member);
    // BPDU Guard: Ein Zugangsport soll nie ein BPDU empfangen. Passiert es doch (untergeschobener Switch),
    // wird der Port sofort stillgelegt (err-disabled). Erholung: Port aus- und wieder einschalten.
    if (this.#device?.interfaces[port]?.bpduGuard) {
      if (!this.#errDisabled.has(port)) {
        this.#errDisabled.add(port);
        this.#received.delete(port);
        this.#roles.delete(port);
        this.#table.clear();
        this.ctx.print('switch.bpduGuard', { port: port + 1 });
        this.syslog(SYSLOG_SEVERITY.error, 'BPDUGUARD', `bpduguard: port ${port + 1} err-disabled after bpdu`, { port: String(port + 1) });
        this.#recompute();
      }
      return;
    }
    this.#received.set(port, { rootId: bpdu.rootId, cost: bpdu.cost, bridgeId: bpdu.bridgeId, portId: bpdu.portId, expires: this.ctx.now + STP_MAX_AGE });
    if (!this.#rstp) {
      this.#recompute();
      return;
    }
    // Nachbar mit klassischem STP: an diesem Port ebenfalls STP sprechen (Kompatibilität, ohne Vorschlag).
    if (bpdu.version === 2) this.#legacy.delete(port);
    else this.#legacy.add(port);
    const flags = bpdu.version === 2 ? (bpdu.flags ?? {}) : {};
    if (flags.tc) this.#topologyChange(port);
    this.#recompute();
    const role = this.#roles.get(port);
    // Zustimmung zum eigenen Vorschlag: Der Designated-Port darf sofort weiterleiten.
    if (flags.agreement && role === 'designated' && !this.#agreed.has(port)) {
      this.#agreed.add(port);
      this.ctx.print('rstp.agreed', { port: port + 1 });
    }
    if (flags.proposal && (role === 'root' || role === 'alternate')) {
      if (role === 'root' && this.#syncedRoot !== port) {
        // Synchronisation: Eigene Designated-Ports zuerst sperren und ihrerseits einen Vorschlag schicken,
        // erst dann dem oberen Switch zustimmen. So entsteht auch während des Wechsels keine Schleife.
        this.#syncedRoot = port;
        const now = this.ctx.now;
        for (const [p, r] of this.#roles) {
          if (r !== 'designated' || p === port) continue;
          this.#agreed.delete(p);
          this.#since.set(p, now);
        }
        this.#sendBpdus();
      }
      this.#sendBpdu(port, { agreement: true, proposal: false });
    }
  }

  /** RSTP: Topologieänderung vom Nachbarn: Adressen an den übrigen Ports vergessen und weitergeben. */
  #topologyChange(from: number) {
    for (const [key, entry] of this.#table) if (entry.port !== from) this.#table.delete(key);
    if (this.ctx.now < this.#tcUntil) return;
    for (const p of this.#markTc(from)) this.#sendBpdu(p);
  }

  /** RSTP: Root- und Designated-Ports (ausser `from`) melden zwei Hello-Intervalle lang die Topologieänderung. */
  #markTc(from: number | null): number[] {
    const until = this.ctx.now + 2 * STP_HELLO;
    this.#tcUntil = until;
    const ports = [...this.#roles].filter(([p, r]) => p !== from && (r === 'designated' || r === 'root')).map(([p]) => p);
    for (const p of ports) this.#tcPorts.set(p, until);
    return ports;
  }

  // --- Weiterleiten -------------------------------------------------------------

  /** Port-Mirroring (SPAN): den Rahmen auf die Zielports passender Sitzungen kopieren (ohne eigene Weiterleitung). */
  #mirror(sourcePort: number, frame: EthernetFrame, dir: 'rx' | 'tx') {
    const sessions = this.#device?.monitors;
    if (!sessions?.length) return;
    for (const s of sessions) {
      if (s.source !== sourcePort || s.destination === undefined || (s.direction !== 'both' && s.direction !== dir)) continue;
      if (s.destination === sourcePort || !this.ctx.isConnected(s.destination)) continue;
      this.ctx.transmit(s.destination, { ...frame });
    }
  }

  #send(port: number, frame: EthernetFrame, vlan: number) {
    // Port-Mirroring (SPAN): Der Rahmen geht am Port hinaus – an einen Monitor-Zielport kopieren.
    this.#mirror(port, frame, 'tx');
    // Auf Trunks mit Tag (ausser dem Native VLAN), auf Access-Ports ohne, ausser im Voice-VLAN.
    const { vlan: _v, ...untagged } = frame;
    // Port-Channel: ein gebündelter Port nach Hash der MAC-Adressen (gleiche Verbindung, gleicher Weg).
    const tagged = this.#isTrunk(port) ? vlan !== this.#native(port) : vlan === this.#voiceVlan(port);
    this.ctx.transmit(this.#egress(port, frame), tagged ? { ...untagged, vlan } : untagged);
  }

  receive(member: number, frame: EthernetFrame) {
    const device = this.#device;
    if (!device) return;
    if (frame.payload.kind === 'lacp') return this.#onLacp(member, frame.payload);
    if (frame.payload.kind === 'stp' && this.#stp) return this.#onBpdu(member, frame.payload);
    // LLDP bleibt auf der Leitung (Nearest Bridge): der Switch nimmt es an und leitet nie weiter.
    if (frame.payload.kind === 'lldp') {
      if (device.lldp) this.#lldp.receive(member, frame.payload, this.ctx.now);
      return;
    }
    // Port-Mirroring (SPAN): Der Rahmen kommt am Port an – an einen Monitor-Zielport kopieren.
    this.#mirror(member, frame, 'rx');
    // Ausgestellter Port im Channel: nimmt nichts an (verhindert Schleifen bei falscher Verkabelung).
    if (this.#suspendedPort(member)) return;
    const inPort = this.#rep(member);
    // Steuermeldungen der Leitung (802.11-Anmeldung) gehen nie weiter.
    if (frame.payload.kind === 'link') return this.#onLinkControl(inPort, frame);
    if (frame.payload.kind === 'ppp') return;
    // EAPOL (802.1X) bleibt zwischen Port und Switch: nur an Ports mit Portkontrolle verarbeiten, nie weiterleiten.
    if (frame.payload.kind === 'eapol') {
      if (this.#device?.interfaces[inPort]?.dot1x) this.#dot1x.onEapol(inPort, frame.src, frame.payload);
      return;
    }
    // Verwalteter Access Point: Funkplätze ohne angemeldeten Client nehmen nichts an.
    if (!this.radioAdmits(inPort)) return;

    // Gesperrte Ports verwerfen sofort; dort ankommende Rahmen kreisen nicht (zählen nicht zum Sturm).
    const inState = this.#state(inPort);
    if (inState === 'blocking' || inState === 'discarding') return;
    // 802.1X: Ein Port mit Portkontrolle nimmt von nicht angemeldeten Geräten nichts ausser EAPOL an.
    if (this.#device?.interfaces[inPort]?.dot1x && !this.#dot1x.isAuthorized(inPort, frame.src)) return;
    if (!this.#admit(frame)) return;
    // Getaggte Rahmen gehören nur auf Trunks, am Access-Port nur ins Voice-VLAN.
    if (!this.#isTrunk(inPort) && frame.vlan !== undefined && frame.vlan !== this.#voiceVlan(inPort)) return;
    const vlan = this.#isTrunk(inPort) ? (frame.vlan ?? this.#native(inPort)) : (frame.vlan ?? this.#vlanOf(inPort));
    // Unbekanntes VLAN (nicht angelegt) oder auf diesem Trunk nicht erlaubt: verwerfen.
    if (!this.#member(inPort, vlan)) return this.#noteVlan(inPort, vlan);
    const now = this.ctx.now;
    // Port-Sicherheit und DHCP-Snooping: verdächtige Rahmen gar nicht erst lernen.
    if (!this.#portSecurityAllows(inPort, vlan, frame) || !this.#snoopingAllows(inPort, frame) || !this.#sourceGuardAllows(inPort, frame)) return;
    this.#snoopBinding(inPort, vlan, frame);
    // Dieselbe Absender-MAC an einem anderen Port: doppelte MAC oder Schleife («MAC flapping»).
    const before = this.#table.get(`${vlan}|${frame.src}`);
    if (before && before.port !== inPort && before.expires > now && this.ctx.isConnected(before.port)) {
      const last = this.#flapNoted.get(frame.src) ?? -Infinity;
      if (now - last >= 5000) {
        this.#flapNoted.set(frame.src, now);
        this.ctx.print('switch.macFlap', { mac: frame.src, vlan, from: before.port + 1, to: inPort + 1 });
      }
    }
    this.#learn(`${vlan}|${frame.src}`, { mac: frame.src, port: inPort, vlan, expires: now + MAC_TTL });
    if (inState === 'learning') return;
    if (!this.#aclAllows(inPort, frame)) return;

    // Layer-3-Switch: Rahmen an die eigene SVI gehen nach oben, Broadcasts und
    // Multicasts (z.B. IPv6 Neighbor Discovery, DHCPv6) zusätzlich; die SVI prüft selbst, ob sie die Gruppe hört.
    if (this.local?.has(vlan)) {
      if (frame.dst === this.local.mac || this.local.owns?.(vlan, frame.dst)) return this.local.deliver(vlan, frame);
      if (frame.dst === BROADCAST_MAC || (isGroupMac(frame.dst) && frame.dst !== STP_MAC)) this.local.deliver(vlan, frame);
    }

    this.#forwardLocal(inPort, vlan, frame, true);
  }

  /** MAC-Adresse lernen; ist die Tabelle voll, fällt der älteste Eintrag heraus (und es gibt eine Meldung). */
  #learn(key: string, entry: MacEntry) {
    if (!this.#table.has(key) && this.#table.size >= MAC_TABLE_SIZE) {
      const now = this.ctx.now;
      let oldest: string | undefined;
      let at = Infinity;
      for (const [k, e] of this.#table) {
        if (e.expires <= now) {
          oldest = k;
          break;
        }
        if (e.expires < at) {
          at = e.expires;
          oldest = k;
        }
      }
      if (oldest !== undefined) this.#table.delete(oldest);
      if (now - this.#fullNoted >= 5000) {
        this.#fullNoted = now;
        this.ctx.print('switch.macTableFull', { size: MAC_TABLE_SIZE, port: entry.port === OVERLAY_PORT ? 'VXLAN' : entry.port + 1 });
        this.syslog(SYSLOG_SEVERITY.warning, 'MACFULL', `mac address table full (${MAC_TABLE_SIZE}), learning on port ${entry.port + 1}`, { size: String(MAC_TABLE_SIZE), port: String(entry.port + 1) });
      }
    }
    this.#table.set(key, entry);
  }
  #fullNoted = -Infinity;

  /** Zuletzt gemeldete Verletzung je Port und Art (höchstens alle 5 s eine Meldung). */
  #violationNoted = new Map<string, number>();
  /** Verworfene Rahmen je Port (Port-Sicherheit) bzw. DHCP-Nachrichten (Snooping), für die Anzeige. */
  #violations = new Map<number, { portSecurity: number; dhcp: number; ipsg: number }>();
  /**
   * DHCP-Snooping-Bindungen (RFC 7513, «show ip dhcp snooping binding»): welche MAC welche Adresse
   * vom DHCP-Server bekam, an welchem Port und in welchem VLAN. Grundlage für IP Source Guard.
   */
  #bindings = new Map<string, { mac: string; ip: string; port: number; vlan: number; expires: number }>();

  /** Meldung an den Syslog-Server (nur Switches mit Verwaltungs-Interface, siehe L3SwitchNode). */
  protected syslog(_severity: number, _msgid: string, _text: string, _params: Record<string, string>) {}

  #violation(port: number, kind: 'portSecurity' | 'dhcp' | 'ipsg', code: string, params: Record<string, string | number>, msgid: string, text: string) {
    const count = this.#violations.get(port) ?? { portSecurity: 0, dhcp: 0, ipsg: 0 };
    count[kind]++;
    this.#violations.set(port, count);
    const key = `${kind}|${port}`;
    if (this.ctx.now - (this.#violationNoted.get(key) ?? -Infinity) < 5000) return;
    this.#violationNoted.set(key, this.ctx.now);
    this.ctx.print(code, params);
    this.syslog(SYSLOG_SEVERITY.warning, msgid, text, Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])));
  }

  /**
   * Port-Sicherheit («switchport port-security maximum n», Verletzung «restrict»): Ist die Höchstzahl
   * MAC-Adressen am Port erreicht, verwirft der Switch Rahmen mit weiteren Absendern und meldet es.
   */
  #portSecurityAllows(port: number, vlan: number, frame: EthernetFrame): boolean {
    const max = this.#device?.interfaces[port]?.portSecurity;
    if (!max) return true;
    const now = this.ctx.now;
    const known = this.#table.get(`${vlan}|${frame.src}`);
    if (known && known.port === port && known.expires > now) return true;
    let count = 0;
    for (const e of this.#table.values()) if (e.port === port && e.expires > now) count++;
    if (count < max) return true;
    this.#violation(port, 'portSecurity', 'switch.portSecurity', { port: port + 1, mac: frame.src, max }, 'PORTSEC', `port-security violation port ${port + 1} mac ${frame.src}`);
    return false;
  }

  /**
   * DHCP-Snooping (RFC 7513, SAVI-DHCP): Antworten von DHCP-Servern (Offer, Ack, Nak) nur von
   * vertrauenswürdigen Ports; Anfragen von Clients nur, wenn die Client-MAC im DHCP-Paket die
   * Absender-MAC des Rahmens ist (gegen erfundene Clients, «verify mac-address»).
   */
  #snoopingAllows(port: number, frame: EthernetFrame): boolean {
    const device = this.#device;
    if (!device?.dhcpSnooping || device.interfaces[port]?.dhcpTrusted) return true;
    const ip = frame.payload;
    if (ip.kind !== 'ipv4' || ip.payload.kind !== 'udp' || ip.payload.payload.kind !== 'dhcp') return true;
    const msg = ip.payload.payload;
    if (msg.op === 'offer' || msg.op === 'ack' || msg.op === 'nak') {
      this.#violation(port, 'dhcp', 'switch.dhcpSnoopServer', { port: port + 1, server: msg.serverIp ?? ip.src }, 'DHCPSNOOP', `untrusted dhcp server ${msg.serverIp ?? ip.src} on port ${port + 1}`);
      return false;
    }
    if (msg.clientMac.toUpperCase() !== frame.src.toUpperCase()) {
      this.#violation(port, 'dhcp', 'switch.dhcpSnoopMac', { port: port + 1, mac: msg.clientMac }, 'DHCPSNOOP', `dhcp client mac ${msg.clientMac} differs from source ${frame.src} on port ${port + 1}`);
      return false;
    }
    return true;
  }

  /** DHCP-Bestätigung (Ack) bzw. Freigabe (Release) mitlesen und die Bindung nachführen. */
  #snoopBinding(port: number, vlan: number, frame: EthernetFrame) {
    if (!this.#device?.dhcpSnooping) return;
    const ip = frame.payload;
    if (ip.kind !== 'ipv4' || ip.payload.kind !== 'udp' || ip.payload.payload.kind !== 'dhcp') return;
    const msg = ip.payload.payload;
    const mac = msg.clientMac.toUpperCase();
    if (msg.op === 'release') {
      if (this.#bindings.get(mac)?.port === port) this.#bindings.delete(mac);
      return;
    }
    if (msg.op !== 'ack' || !msg.yourIp) return;
    // Port des Clients: wo seine MAC gelernt ist (er hat vorher seine Anfrage geschickt).
    const client = this.#table.get(`${vlan}|${mac}`);
    if (!client || client.port === OVERLAY_PORT) return;
    this.#bindings.set(mac, { mac, ip: msg.yourIp, port: client.port, vlan, expires: this.ctx.now + (msg.leaseTime ?? 86_400) * 1000 });
  }

  /**
   * IP Source Guard («ip verify source»): Am geschützten Port nur IPv4-Pakete mit Absender-MAC und
   * -Adresse aus einer DHCP-Bindung dieses Ports. DHCP-Anfragen des Clients gehen immer durch,
   * ARP und IPv6 prüft IP Source Guard nicht (dafür gibt es Dynamic ARP Inspection bzw. SAVI).
   */
  #sourceGuardAllows(port: number, frame: EthernetFrame): boolean {
    const device = this.#device;
    if (!device?.dhcpSnooping || !device.interfaces[port]?.ipSourceGuard) return true;
    const ip = frame.payload;
    if (ip.kind !== 'ipv4') return true;
    if (ip.payload.kind === 'udp' && ip.payload.payload.kind === 'dhcp' && ip.payload.dstPort === 67) return true;
    const b = this.#bindings.get(frame.src.toUpperCase());
    if (b && b.port === port && b.ip === ip.src && b.expires > this.ctx.now) return true;
    this.#violation(port, 'ipsg', 'switch.ipSourceGuard', { port: port + 1, ip: ip.src, mac: frame.src }, 'IPSG', `ip source guard dropped ${ip.src} from ${frame.src} on port ${port + 1}`);
    return false;
  }

  /** Weiterleiten im VLAN: bekannter Port, bekannter VTEP oder an alle (ohne den Eingang). */
  #forwardLocal(inPort: number, vlan: number, frame: EthernetFrame, toOverlay: boolean) {
    const device = this.#device;
    if (!device) return;
    const now = this.ctx.now;
    const flood = frame.dst === BROADCAST_MAC || frame.dst === STP_MAC;
    const known = flood ? undefined : this.#table.get(`${vlan}|${frame.dst}`);
    if (known && known.expires > now && known.port === OVERLAY_PORT && known.vtep) {
      if (toOverlay && this.overlay?.carries(vlan)) this.overlay.unicast(known.vtep, vlan, frame);
      return;
    }
    if (known && known.expires > now && this.ctx.isConnected(known.port) && this.#state(known.port) === 'forwarding' && this.#member(known.port, vlan)) {
      // Ziel hängt am selben Port wie der Absender: Der Rahmen hat sein Ziel schon erreicht.
      if (known.port !== inPort && !this.isolates(inPort, known.port)) this.#send(known.port, frame, vlan);
      return;
    }
    for (const port of device.interfaces) {
      if (port.index === inPort || !this.#isLogical(port.index) || !this.#member(port.index, vlan) || this.#state(port.index) !== 'forwarding') continue;
      if (this.isolates(inPort, port.index)) continue;
      this.#send(port.index, frame, vlan);
    }
    // VXLAN: unbekannte Ziele und Broadcasts auch an die anderen VTEPs (nie zurück ins Overlay).
    if (toOverlay && frame.dst !== STP_MAC && this.overlay?.carries(vlan)) this.overlay.flood(vlan, frame);
  }

  /** Rahmen aus dem VXLAN-Tunnel: Absender hinter dem VTEP lernen, lokal zustellen. */
  receiveOverlay(vlan: number, frame: EthernetFrame, vtep: string) {
    if (!this.#exists(vlan)) return this.#noteVlan(OVERLAY_PORT, vlan);
    this.#learn(`${vlan}|${frame.src}`, { mac: frame.src, port: OVERLAY_PORT, vlan, expires: this.ctx.now + MAC_TTL, vtep });
    if (this.local?.has(vlan)) {
      if (frame.dst === this.local.mac || this.local.owns?.(vlan, frame.dst)) return this.local.deliver(vlan, frame);
      if (frame.dst === BROADCAST_MAC || (isGroupMac(frame.dst) && frame.dst !== STP_MAC)) this.local.deliver(vlan, frame);
    }
    this.#forwardLocal(OVERLAY_PORT, vlan, frame, false);
  }

  // --- Link Aggregation (Port-Channel, LACP nach IEEE 802.1AX) ----------------------

  /** Stellen zwei Ports dasselbe ein (Pflicht im selben Channel)? */
  static #sameSwitchport(a: NetInterface | undefined, b: NetInterface | undefined): boolean {
    if (!a || !b) return false;
    if (!!a.trunk !== !!b.trunk) return false;
    if (!a.trunk) return (a.vlan ?? 1) === (b.vlan ?? 1);
    return (a.nativeVlan ?? 1) === (b.nativeVlan ?? 1) && JSON.stringify(a.allowedVlans ?? null) === JSON.stringify(b.allowedVlans ?? null);
  }

  #partnerOf(port: number) {
    const p = this.#lacpPartner.get(port);
    return p && p.expires > this.ctx.now && p.key !== 0 ? p : undefined;
  }

  /** Zustand eines Ports im Channel; null = gehört keinem Channel an. */
  #channelStatus(port: number): { status: ChannelPortStatus; reason?: ChannelSuspendReason } | null {
    const device = this.#device;
    const iface = device?.interfaces[port];
    if (!device || !iface?.channel) return null;
    if (!this.ctx.isConnected(port) || iface.shutdown) return { status: 'down' };
    const members = channelMembers(device, iface.channel);
    if (!SwitchNode.#sameSwitchport(device.interfaces[members[0]!], iface)) return { status: 'suspended', reason: 'config' };
    if ((iface.channelMode ?? 'active') === 'on') return { status: 'bundled' };
    const partner = this.#partnerOf(port);
    if (!partner) return { status: 'suspended', reason: 'noPartner' };
    // Alle gebündelten Ports müssen zum selben Partner führen; der erste mit Partner gibt ihn vor.
    for (const m of members) {
      if ((device.interfaces[m]?.channelMode ?? 'active') === 'on') continue;
      const reference = this.#partnerOf(m);
      if (!reference) continue;
      if (reference.system !== partner.system || reference.key !== partner.key) return { status: 'suspended', reason: 'otherPartner' };
      break;
    }
    return { status: 'bundled' };
  }

  #suspendedPort(port: number): boolean {
    return this.#channelStatus(port)?.status === 'suspended';
  }

  /** Vertreter eines gebündelten Ports: der erste gebündelte Port seines Channels; sonst der Port selbst. */
  #rep(port: number): number {
    const device = this.#device;
    const channel = device?.interfaces[port]?.channel;
    if (!device || !channel || this.#channelStatus(port)?.status !== 'bundled') return port;
    return channelMembers(device, channel).find((m) => this.#channelStatus(m)?.status === 'bundled') ?? port;
  }

  /** Zählt der Port als eigener (logischer) Port? Nicht für weitere gebündelte und ausgestellte Ports. */
  #isLogical(port: number): boolean {
    return !this.#suspendedPort(port) && this.#rep(port) === port;
  }

  /** Ausgehender Port für einen Rahmen an einen (logischen) Port. */
  #egress(port: number, frame: EthernetFrame): number {
    const device = this.#device;
    const channel = device?.interfaces[port]?.channel;
    if (!device || !channel || this.#channelStatus(port)?.status !== 'bundled') return port;
    const bundled = channelMembers(device, channel).filter((m) => this.#channelStatus(m)?.status === 'bundled');
    if (bundled.length < 2) return port;
    let hash = 0;
    for (const ch of frame.src + frame.dst) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    return bundled[hash % bundled.length]!;
  }

  #startLacp() {
    if (this.#lacpRunning || !this.#usesLacp()) return;
    this.#lacpRunning = true;
    const tick = () => {
      if (!this.#usesLacp()) {
        this.#lacpRunning = false;
        this.#noteChannels();
        return;
      }
      const device = this.#device;
      for (const iface of device?.interfaces ?? []) {
        const mode = iface.channelMode ?? 'active';
        if (!iface.channel || mode === 'on' || !this.ctx.isConnected(iface.index) || iface.shutdown) continue;
        // Passiv: antwortet erst, wenn der Partner LACPDUs schickt.
        if (mode === 'passive' && !this.#partnerOf(iface.index)) continue;
        this.#sendLacp(iface.index);
      }
      this.#noteChannels();
      this.ctx.schedule(LACP_INTERVAL, tick);
    };
    this.ctx.schedule(0, tick);
  }

  /** Fähigkeiten dieses Geräts fürs LLDP «System Capabilities» TLV (im ApNode überschrieben). */
  protected lldpCaps(): LldpCapability[] {
    return this.#device?.type === 'l3switch' ? ['bridge', 'router'] : ['bridge'];
  }

  /** Verwaltungsadresse fürs LLDP «Management Address» TLV (SVI, sonst erster Anschluss mit Adresse). */
  #lldpMgmt(): string | undefined {
    return this.#device?.svis?.find((s) => s.ip)?.ip ?? this.#device?.interfaces.find((i) => i.ip)?.ip;
  }

  /**
   * LLDP (IEEE 802.1AB): Mit `lldp run` stellt sich der Switch alle 30 s an jedem verbundenen Port
   * vor (Chassis, Port, Name, Verwaltungsadresse, Fähigkeiten). Zusätzlich meldet er an Access-Ports
   * mit Voice-VLAN die LLDP-MED «Network Policy» (ANSI/TIA-1057, Priorität 5, DSCP 46 = EF), damit
   * IP-Telefone ihr Voice-VLAN übernehmen und mit Tag senden – das läuft auch ohne `lldp run`.
   */
  #startLldp() {
    const active = () => !!this.#device && (!!this.#device.lldp || this.#device.interfaces.some((i) => i.voiceVlan));
    if (this.#lldpRunning || !active()) return;
    this.#lldpRunning = true;
    const tick = () => {
      const device = this.#device;
      if (!device || !active()) {
        this.#lldpRunning = false;
        return;
      }
      const chassis = device.interfaces[0]?.mac;
      const mgmt = this.#lldpMgmt();
      const caps = this.lldpCaps();
      for (const iface of device.interfaces) {
        if (iface.shutdown || !this.ctx.isConnected(iface.index)) continue;
        const voice = iface.voiceVlan && !iface.trunk ? { vlan: iface.voiceVlan, priority: 5, dscp: 46 } : undefined;
        if (!device.lldp && !voice) continue; // LLDP aus: nur die Voice-MED-Meldung an Voice-Ports
        this.ctx.transmit(iface.index, {
          src: iface.mac,
          dst: LLDP_MAC,
          payload: {
            kind: 'lldp',
            chassis: chassis ?? iface.mac,
            port: `Port ${iface.index + 1}`,
            ttl: LLDP_TTL,
            system: device.name,
            ...(device.lldp && mgmt ? { mgmt } : {}),
            ...(device.lldp ? { caps } : {}),
            ...(voice ? { voice } : {}),
          },
        });
      }
      this.ctx.schedule(LLDP_INTERVAL, tick);
    };
    this.ctx.schedule(0, tick);
  }

  #usesLacp(): boolean {
    return !!this.#device?.interfaces.some((i) => i.channel && (i.channelMode ?? 'active') !== 'on');
  }

  #sendLacp(port: number) {
    const device = this.#device;
    const iface = device?.interfaces[port];
    if (!device || !iface?.channel) return;
    const partner = this.#partnerOf(port);
    const status = this.#channelStatus(port)?.status;
    // Activity (aktiv), Timeout (kurz), Aggregation, dazu Sync/Collecting/Distributing, wenn gebündelt.
    const actorState = ((iface.channelMode ?? 'active') === 'active' ? 1 : 0) | 2 | 4 | (status === 'bundled' ? 8 | 16 | 32 : 0) | (partner ? 0 : 64);
    const pdu: LacpPdu = {
      kind: 'lacp',
      actorSystem: device.interfaces[0]?.mac ?? '00:00:00:00:00:00',
      actorKey: iface.channel,
      actorPort: port + 1,
      actorState,
      partnerSystem: partner?.system ?? '00:00:00:00:00:00',
      partnerKey: partner?.key ?? 0,
      partnerPort: partner?.port ?? 0,
      partnerState: partner?.state ?? 0,
    };
    this.ctx.transmit(port, { src: iface.mac, dst: LACP_MAC, payload: pdu });
  }

  #onLacp(port: number, pdu: LacpPdu) {
    const iface = this.#device?.interfaces[port];
    // Ohne Channel ignoriert der Port LACPDUs (der Partner bleibt dann ausgestellt).
    if (!iface?.channel || (iface.channelMode ?? 'active') === 'on') return;
    const known = this.#partnerOf(port);
    this.#lacpPartner.set(port, { system: pdu.actorSystem, key: pdu.actorKey, port: pdu.actorPort, state: pdu.actorState, expires: this.ctx.now + LACP_TIMEOUT });
    // Passiver Port oder neuer Partner: sofort antworten, damit der Channel ohne Wartezeit steht.
    if (!known) this.#sendLacp(port);
    this.#startLacp();
    this.#noteChannels();
  }

  /** Änderungen im Channel melden; gelernte Adressen verwerfen, weil sich Wege geändert haben. */
  #noteChannels() {
    const device = this.#device;
    if (!device) return;
    let changed = false;
    for (const iface of device.interfaces) {
      const s = this.#channelStatus(iface.index);
      const key = s ? `${s.status}|${s.reason ?? ''}` : '';
      if ((this.#channelNoted.get(iface.index) ?? '') === key) continue;
      this.#channelNoted.set(iface.index, key);
      changed = true;
      if (!s || s.status === 'down') continue;
      this.ctx.print(s.status === 'bundled' ? 'lacp.bundled' : `lacp.suspended.${s.reason}`, { channel: iface.channel!, port: iface.index + 1 });
    }
    if (changed) this.#table.clear();
  }

  #channelState(): ChannelState[] {
    const device = this.#device;
    if (!device) return [];
    const channels = [...new Set(device.interfaces.flatMap((i) => (i.channel ? [i.channel] : [])))].sort((a, b) => a - b);
    return channels.map((channel) => ({
      channel,
      ports: channelMembers(device, channel).map((port) => {
        const s = this.#channelStatus(port)!;
        const partner = this.#partnerOf(port);
        return { port, ...s, ...(partner ? { partner: partner.system } : {}) };
      }),
    }));
  }

  #vlanNoted = new Map<string, number>();

  /** Verworfenen Rahmen wegen eines fehlenden oder nicht erlaubten VLANs melden (höchstens alle 5 s je Port und VLAN). */
  #noteVlan(port: number, vlan: number) {
    const key = `${port}|${vlan}`;
    const now = this.ctx.now;
    if (now - (this.#vlanNoted.get(key) ?? -Infinity) < 5000) return;
    this.#vlanNoted.set(key, now);
    this.ctx.print(!this.#exists(vlan) ? 'switch.vlanMissing' : 'switch.vlanNotAllowed', { vlan, port: port === OVERLAY_PORT ? 'VXLAN' : port + 1 });
  }

  /** Zugriffsliste am Eingangsport prüfen («ip access-group NAME in»). Fehlt die Liste, geht alles durch. */
  #aclAllows(inPort: number, frame: EthernetFrame): boolean {
    const name = this.#device?.interfaces[inPort]?.aclIn;
    return !name || this.aclCheck(name, frame.payload, `Port ${inPort + 1}`);
  }

  /** Rahmen gegen die benannte Liste prüfen (Port oder VLAN-Interface `where`); fehlt die Liste, geht alles durch. */
  aclCheck(name: string, payload: EthernetFrame['payload'], where: string): boolean {
    return this.#acl.check(name, payload, where);
  }

  /** Funkplatz eines Access Points: Rahmen annehmen? (verwaltete Access Points: nur von angemeldeten Clients) */
  protected radioAdmits(_port: number): boolean {
    return true;
  }

  /**
   * Gäste-Isolation: darf ein Rahmen von `inPort` NICHT an `outPort` weitergeleitet werden?
   * Standard: nein (normales Weiterleiten). Access Points überschreiben das für Gastnetze, damit
   * sich Funk-Clients im Gastnetz nicht gegenseitig erreichen (nur der Uplink bleibt erreichbar).
   */
  protected isolates(_inPort: number, _outPort: number): boolean {
    return false;
  }

  /**
   * Funknetz, das der Access Point dem Client an diesem Funkplatz anbietet (null = keine Antwort).
   * Eigenständig: die eigene SSID. Verwaltete Access Points überschreiben das (Netze vom Controller).
   */
  protected wlanFor(_port: number, _requested: string | undefined, _client: string): WlanOffer | null {
    const wlan = this.#device?.wlan;
    if (!wlan) return null;
    return { ssid: wlan.ssid, security: wlanSecurity(wlan), ...(wlan.password ? { key: wlan.password } : {}), ...(wlan.radius ? { radius: wlan.radius } : {}), ...(wlan.guest ? { guest: true } : {}) };
  }

  /** Ein Client hat sich angemeldet (Association bzw. Reassociation Request). */
  protected associated(_port: number, _client: string, _ssid: string) {}

  /**
   * Access Point: Anmeldung eines Clients beantworten (Probe, Authentication, Association, 4-Way-Handshake).
   * Ob der Client überhaupt sendet, entscheidet der Funk-Link (`wirelessStatus`): bei falschem Passwort oder
   * falschem Verfahren steht er gar nicht. Die Schrittfolge richtet sich nach dem Verfahren des Netzes.
   */
  #onLinkControl(port: number, frame: EthernetFrame) {
    const device = this.#device;
    const control = frame.payload;
    if (!device || device.type !== 'accesspoint' || !device.wlan || port === 0 || control.kind !== 'link' || control.tech !== 'wlan') return;
    const requested = typeof control.fields?.ssid === 'string' ? control.fields.ssid : undefined;
    const offer = this.wlanFor(port, requested, frame.src);
    if (!offer) return;
    const reassociation = control.message.startsWith('Reassociation');
    const steps = wlanSteps(offer.security, reassociation, offer.ssid);
    const index = wlanStepIndex(steps, control, 'sta');
    if (index < 0) return;
    if (control.message.endsWith('Request') && control.message.includes('ssociation')) {
      this.ctx.print('wlan.associated', { client: frame.src, port });
      this.associated(port, frame.src, offer.ssid);
    }
    const mac = device.interfaces[port]?.mac ?? '';
    let delay = 0;
    for (const step of wlanRun(steps, index + 1, 'ap')) {
      delay += 1;
      this.ctx.schedule(delay, () => this.ctx.transmit(port, { src: mac, dst: frame.src, payload: toLink(step) }));
    }
  }

  /** Rahmen vom Switch selbst (SVI) ins VLAN schicken: bekannter Port oder an alle. */
  injectLocal(vlan: number, frame: EthernetFrame) {
    // Wie ein Rahmen von einem Port, den es nicht gibt: an alle Ports und ins Overlay.
    this.#forwardLocal(-2, vlan, frame, true);
  }

  state(): object {
    this.#recoverErrDisabled();
    const now = this.ctx.now;
    const macTable = [...this.#table.values()]
      .filter((e) => e.expires > now && (e.port === OVERLAY_PORT || this.ctx.isConnected(e.port)))
      .sort((a, b) => a.vlan - b.vlan || a.port - b.port || a.mac.localeCompare(b.mac));
    const storm = this.storm;
    const acls = this.#acl.state();
    const channels = this.#channelState();
    const violations = [...this.#violations.entries()].sort((a, b) => a[0] - b[0]).map(([port, v]) => ({ port, ...v }));
    const bindings = [...this.#bindings.values()].filter((b) => b.expires > now).map(({ mac, ip, port, vlan }) => ({ mac, ip, port, vlan }));
    const dot1x = this.#dot1x.sessions();
    const lldp = this.#device?.lldp ? this.#lldp.neighbors(now) : [];
    const errDisabled = [...this.#errDisabled].sort((a, b) => a - b).map((p) => p + 1);
    const extra = { ...(storm ? { storm } : {}), ...(acls.length ? { acls } : {}), ...(channels.length ? { channels } : {}), ...(violations.length ? { violations } : {}), ...(bindings.length ? { bindings } : {}), ...(dot1x.length ? { dot1x } : {}), ...(lldp.length ? { lldp } : {}), ...(errDisabled.length ? { errDisabled } : {}) };
    if (!this.#stp) return { macTable, ...extra };
    const device = this.#device;
    const ports = (device?.interfaces ?? [])
      .filter((p) => this.ctx.isConnected(p.index))
      .map((p) => ({ port: p.index, role: this.#roles.get(this.#rep(p.index)) ?? (this.#isEdge(p.index) ? 'edge' : 'designated'), state: this.#state(p.index) }));
    const stp: StpState = { mode: this.#rstp ? 'rstp' : 'stp', bridgeId: this.#bridgeId(), rootId: this.#rootId || this.#bridgeId(), rootPort: this.#rootPort, rootCost: this.#rootCost, ports };
    return { macTable, stp, ...extra };
  }
}

export interface ModemState {
  kind: ModemKind;
  standard: string;
  phase: 'idle' | 'connecting' | 'online';
  /** Erledigte Schritte des Verbindungsaufbaus. */
  progress: number;
  total: number;
  downstream: number;
  upstream: number;
}

/**
 * Modem: Brücke zwischen LAN-Buchse (Anschluss 0) und Zugangsleitung
 * (Anschluss 1). Mit Zugangstechnik baut es zuerst die Leitung zum Provider
 * auf (siehe access.ts) und überträgt erst danach Nutzdaten. Ohne Technik
 * (ältere Projekte) ist es eine reine Transportstrecke.
 */
export class ModemNode implements SimNode {
  #phase: ModemState['phase'] = 'idle';
  #progress = 0;
  #run = 0;

  constructor(protected readonly ctx: NodeContext) {}

  #kind(): ModemKind | undefined {
    return this.ctx.device()?.modem?.kind;
  }

  boot() {
    const kind = this.#kind();
    if (!kind) return;
    if (!this.ctx.isConnected(MODEM_WAN)) {
      if (this.#phase !== 'idle') this.ctx.print('modem.down');
      this.#phase = 'idle';
      this.#progress = 0;
      this.#run++;
      return;
    }
    if (this.#phase !== 'idle') return;
    this.#phase = 'connecting';
    this.ctx.print('modem.connecting', { standard: ACCESS_PROFILES[kind].standard });
    if (ACCESS_PROFILES[kind].steps[0]?.from === 'cpe') this.#sendFrom(kind, 0);
  }

  /** Eigene Schritte ab `index` senden, jeweils nach ihrer Wartezeit. */
  #sendFrom(kind: ModemKind, index: number) {
    const steps = nextSteps(kind, index, 'cpe');
    const run = this.#run;
    let delay = 0;
    steps.forEach((step, i) => {
      delay += step.delay ?? 1;
      this.ctx.schedule(delay, () => {
        if (run !== this.#run) return;
        const mac = this.ctx.device()?.interfaces[MODEM_WAN]?.mac ?? '';
        const payload: LinkControl = { kind: 'link', tech: step.tech, message: step.message, ...(step.fields ? { fields: step.fields } : {}) };
        this.ctx.transmit(MODEM_WAN, { src: mac, dst: '', payload });
        this.#progress = index + i + 1;
        this.#checkDone(kind);
      });
    });
  }

  #checkDone(kind: ModemKind) {
    const total = ACCESS_PROFILES[kind].steps.length;
    if (this.#phase === 'connecting' && this.#progress >= total) {
      this.#phase = 'online';
      const p = ACCESS_PROFILES[kind];
      this.ctx.print('modem.online', { standard: p.standard, down: p.downstream, up: p.upstream });
    }
  }

  receive(inPort: number, frame: EthernetFrame) {
    const device = this.ctx.device();
    const kind = this.#kind();
    if (!kind) {
      for (const port of device?.interfaces ?? []) {
        if (port.index !== inPort) this.ctx.transmit(port.index, frame);
      }
      return;
    }
    if (frame.payload.kind === 'link') {
      if (inPort !== MODEM_WAN) return;
      const index = stepIndex(kind, frame.payload, 'provider');
      if (index < 0) return;
      if (this.#phase === 'idle') this.#phase = 'connecting';
      this.#progress = Math.max(this.#progress, index + 1);
      this.#checkDone(kind);
      if (ACCESS_PROFILES[kind].steps[index + 1]?.from === 'cpe') this.#sendFrom(kind, index + 1);
      return;
    }
    // Nutzdaten erst, wenn die Leitung steht.
    if (this.#phase !== 'online') return;
    const { access: _a, ...plain } = frame;
    this.ctx.transmit(inPort === MODEM_WAN ? 0 : MODEM_WAN, inPort === MODEM_WAN ? plain : frame);
  }

  state() {
    const kind = this.#kind();
    if (!kind) return {};
    const p = ACCESS_PROFILES[kind];
    const modem: ModemState = { kind, standard: p.standard, phase: this.#phase, progress: this.#progress, total: p.steps.length, downstream: p.downstream, upstream: p.upstream };
    return { modem };
  }
}

/** Gruppenadresse (Multicast/Broadcast): niedrigstes Bit des ersten Bytes gesetzt. */
export function isGroupMac(mac: string): boolean {
  return (parseInt(mac.slice(0, 2), 16) & 1) === 1;
}
