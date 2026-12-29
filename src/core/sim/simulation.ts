import { ApNode, WlcNode } from './ap';
import type { CapwapApState, WlcState } from './capwap';
import { DEVICE_SPECS } from '../model/devices';
import { linkStatus } from '../model/links';
import { cableAt, getCable, getDevice, otherEnd } from '../model/topology';
import type { Device, Duplex, Endpoint, Medium, Topology } from '../model/types';
import { runCommand } from './commands';
import { applyConfigText } from '../cli/cli';
import { setStartupConfig } from '../model/topology';
import type { AttackState } from './attack';
import type { Alert } from './host';
import type { ScanError, ScanRequest, ScanState } from './scan';
import type { LeaseRecord } from './dhcp';
import type { AccessTech, EthernetFrame } from './frames';
import type { LldpNeighbor } from './lldp';
import type { DirectoryLoginState } from './directory';
import type { SlaResult } from './sla';
import { ACCESS_PROFILES } from './access';
import { isModemWan } from '../model/links';
import type { DnsCacheEntry } from './dns';
import { HostNode, type AddressState, type ConnectionInfo } from './host';
import { ClientGroupNode, type GroupMemberState } from './group';
import type { BrowserState } from './http';
import type { MailClientState } from './mail';
import { InternetNode, IpNode, RouterNode, type ArpEntry, type NatEntry } from './ip';
import type { Route } from '../net/routing';
import type { OspfState } from './ospf';
import type { BgpPeerInfo } from './bgp';
import type { PppStatus } from './ppp';
import type { Ip6State } from './ip6';
import type { FirewallState } from './firewall';
import type { VpnState } from './vpn';
import type { RaClientState, RaServerState } from './ravpn';
import type { WgClientState, WgServerState } from './wireguard';
import type { ClockState } from './clock';
import type { SnmpAgentState, SnmpManagerState } from './snmp';
import type { FlowCollectorState, FlowExporterState } from './flow';
import type { TelemetryAgentState, TelemetryCollectorState } from './telemetry';
import type { MetricsServerState } from './metrics';
import type { BackupState } from './backup';
import type { TftpResult } from './tftp';
import type { VrrpGroupState } from './vrrp';
import type { LoadBalancerState } from './loadbalancer';
import { EventQueue } from './queue';
import { QUEUE_COUNT, QUEUE_LIMIT, pcpOfDscp, queueOf } from '../net/qos';
import { frameBytes } from './size';
import type { CdrEntry, TrunkState, VoicemailMessage, VoipState } from './voip';
import { L3SwitchNode } from './l3switch';
import { ModemNode, SwitchNode, type AclState, type ChannelState, type MacEntry, type ModemState, type StormState, type StpState } from './switch';
import { CpeNode } from './cpe';

/** Übertragungszeit pro Kabel in Millisekunden (virtuelle Zeit). */
export const LINK_DELAY = 1;
/**
 * Verzögerung je Medium: Zugangsleitungen sind langsamer als das LAN
 * (Interleaving bei DSL, Funkstrecke bei LTE, Zeitschlitze bei DOCSIS).
 * Die Werte sind gerundete typische Laufzeiten, damit Traceroute sie zeigt.
 */
export const MEDIUM_DELAY: Record<Medium, number> = { tp: 1, fiber: 1, wireless: 1, serial: 5, coax: 4, dsl: 8, cellular: 15, bluetooth: 3, ble: 3 };
/** Zusätzliche Laufzeit je Meter Kabellänge (ms/m); nur wirksam, wenn eine Länge gesetzt ist. */
export const LENGTH_DELAY_PER_M = 0.01;
/** Teilverlust (%) bei einer Duplex-Fehlanpassung (späte Kollisionen auf der Halbduplex-Seite). */
export const DUPLEX_MISMATCH_LOSS = 50;
const LOG_LIMIT = 5000;
const CONSOLE_LIMIT = 500;

export interface PacketLogEntry {
  id: number;
  sent: number;
  arrives: number;
  from: Endpoint;
  to: Endpoint;
  cable: string;
  frame: EthernetFrame;
  /** "lost": Rahmen kam nicht an, siehe `lostBecause`. */
  status: 'inTransit' | 'delivered' | 'lost';
  /** "removed": Kabel während der Übertragung entfernt; "damaged": beschädigtes Kabel. */
  lostBecause?: 'removed' | 'damaged' | 'queueFull';
  /** Wartezeit in der Warteschlange eines Ports mit begrenzter Bandbreite (ms). */
  queued?: number;
}

/** Kleiner, schneller Zufallsgenerator mit festem Startwert (Mulberry32): gleiche Abläufe, gleiche Verluste. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = state;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ausgabe einer Anwendung; Text entsteht erst in der Oberfläche aus Code und Parametern. */
export interface ConsoleLine {
  time: number;
  code: string;
  params?: Record<string, string | number>;
}

export interface DeviceState {
  console: ConsoleLine[];
  arp?: ArpEntry[];
  macTable?: MacEntry[];
  address?: AddressState;
  dhcpLeases?: LeaseRecord[];
  dnsCache?: DnsCacheEntry[];
  connections?: ConnectionInfo[];
  pinging?: boolean;
  attack?: AttackState;
  alerts?: Alert[];
  scan?: ScanState;
  browser?: BrowserState;
  mail?: MailClientState;
  mailboxes?: { user: string; count: number }[];
  voip?: VoipState;
  sipRegistrations?: { number: string; address: string; nat?: boolean }[];
  /** Telefonanlage: Nachrichten auf den Comboxen. */
  voicemails?: VoicemailMessage[];
  /** Telefonanlage: Stand des SIP-Trunks; als Provider: angemeldete Trunks. */
  sipTrunk?: TrunkState | null;
  sipTrunks?: { user: string; ddi: string; address: string }[];
  /** Telefonanlage: Anrufliste (CDR). */
  cdr?: CdrEntry[];
  nat?: NatEntry[];
  stp?: StpState;
  /** Switch: Portnummern (1-basiert), die BPDU Guard stillgelegt hat (err-disabled). */
  errDisabled?: number[];
  /** Router: Anschlüsse mit DHCP-Client und ihre bezogene Lease (Adresse per DHCP am WAN). */
  dhcpWan?: { index: number; ip: string; mask: string; gateway?: string; dns?: string }[];
  /** Switch im Broadcast-Sturm (Schleife ohne Spanning Tree). */
  storm?: StormState;
  /** Switch: Treffer der Zugriffslisten (ACL). */
  acls?: AclState[];
  /** Switch: Port-Channels mit Zustand der Ports. */
  channels?: ChannelState[];
  /** Switch: 802.1X-Sitzungen je Port (angemeldet oder gesperrt). */
  dot1x?: { port: number; mac: string; user?: string; authorized: boolean; vlan?: number }[];
  /** Endgerät mit zentraler Anmeldung: Ergebnis der Verzeichnis-Anmeldung (LDAP bzw. Kerberos). */
  directory?: DirectoryLoginState;
  /** Switch/Router mit LLDP: die am Port gesehenen Nachbarn (IEEE 802.1AB). */
  lldp?: LldpNeighbor[];
  /** Router/Firewall mit IP SLA: je Probe Verfügbarkeit, Laufzeit, Jitter und Verlust. */
  sla?: SlaResult[];
  /** Client-Gruppe: Adressen der einzelnen Rechner. */
  group?: GroupMemberState[];
  /** Verwalteter Access Point: Beitritt zum Controller (CAPWAP), Funknetze und Clients. */
  capwap?: CapwapApState;
  /** WLAN-Controller: beigetretene Access Points und Clients. */
  wlc?: WlcState;
  /** Modem: Zustand der Zugangsleitung. */
  modem?: ModemState;
  ospf?: OspfState;
  ospf6?: OspfState;
  /** VRRP-Gruppen des Routers bzw. Layer-3-Switches mit Zustand (Master, Backup). */
  vrrp?: VrrpGroupState[];
  /** Server mit Load Balancer: Server dahinter (Health Check, Verbindungen). */
  loadBalancer?: LoadBalancerState;
  bgp?: BgpPeerInfo[];
  /** Wirksame Routingtabelle (Router, Layer-3-Switches), inklusive gelernter Routen. */
  routes?: Route[];
  ppp?: PppStatus[];
  /** IPv6: Adressen, Nachbarn (Neighbor Discovery), Routen. */
  ipv6?: Ip6State;
  /** Firewall: Treffer je Regel, gesperrte Pakete. */
  firewall?: FirewallState;
  /** VPN-Tunnel des Routers. */
  vpn?: VpnState[];
  /** Remote-Access-VPN-Client eines Endgeräts. */
  raClient?: RaClientState;
  /** Remote-Access-VPN-Gateway eines Routers. */
  raServer?: RaServerState;
  /** WireGuard-Client eines Endgeräts. */
  wgClient?: WgClientState;
  /** WireGuard-Gateway eines Routers. */
  wgServer?: WgServerState;
  /** Uhr des Geräts und NTP. */
  clock?: ClockState;
  /** SNMP-Agent: Zähler. */
  snmpAgent?: SnmpAgentState;
  /** SNMP-Manager: überwachte Geräte und Traps. */
  snmpManager?: SnmpManagerState;
  /** Flussdaten-Exporter: Zähler und aktive Flüsse. */
  flowExporter?: FlowExporterState;
  /** Flussdaten-Collector: gesammelte Flüsse (Top-Talker) und Exporter. */
  flowCollector?: FlowCollectorState;
  /** Streaming-Telemetrie-Agent: Collector, Transport und Zähler. */
  telemetry?: TelemetryAgentState;
  /** Telemetrie-Collector: je Ziel die zuletzt gemeldeten Werte. */
  telemetryCollector?: TelemetryCollectorState;
  /** Metrik-Server: Zustand der abgefragten Ziele. */
  metricsServer?: MetricsServerState;
  /** Sicherungsjob: letzte Sicherung. */
  backup?: BackupState;
}

/** TFTP-Auftrag aus der Befehlszeile. */
export interface TftpRequest {
  op: 'put' | 'get';
  server: string;
  file: string;
  /** put: zu sendender Text. */
  content?: string;
  /** get: als laufende Konfiguration übernehmen (zusammenführen) oder als startup-config speichern. */
  into?: 'running' | 'startup';
}

/** Was ein Gerät von der Simulation sehen und auslösen darf. */
export interface NodeContext {
  readonly now: number;
  device(): Device | undefined;
  /** Gesamte Topologie, z.B. damit ein Switch weiss, was an seinen Ports hängt. */
  topology(): Topology;
  schedule(delay: number, run: () => void): void;
  transmit(iface: number, frame: EthernetFrame): boolean;
  isConnected(iface: number): boolean;
  print(code: string, params?: ConsoleLine['params']): void;
  clearConsole(): void;
  /** Gesendete und empfangene Bytes eines Anschlusses (für SNMP ifInOctets/ifOutOctets). */
  octets(iface: number): { in: number; out: number };
  /**
   * Bleibende Änderung am Netz aus der Simulation heraus (z.B. eine per TFTP empfangene Datei).
   * Die Simulation übernimmt sie sofort; die Oberfläche holt sie mit `takePersisted` ab.
   */
  persist(change: (t: Topology) => Topology): void;
}

export interface SimNode {
  receive(iface: number, frame: EthernetFrame): void;
  state(): Omit<DeviceState, 'console'>;
  /** Start bzw. Neustart nach Änderungen an der Topologie (wiederholbar). */
  boot?(): void;
  /** Das Netz wurde geändert (Kabel, Abschalten eines Anschlusses …), z.B. für SNMP-Traps. */
  topologyChanged?(): void;
}

/**
 * Diskrete Ereignis-Simulation. Die Oberfläche treibt die Zeit mit `runUntil`
 * oder `step` voran und liest Zustände ab; der Kern kennt die Oberfläche nicht.
 */
export class Simulation {
  #topology: Topology;
  #queue = new EventQueue();
  #now = 0;
  #log: PacketLogEntry[] = [];
  #inFlight = new Set<PacketLogEntry>();
  #nextLogId = 1;
  #nodes = new Map<string, SimNode>();
  #consoles = new Map<string, ConsoleLine[]>();
  #random = seededRandom(20_260_001);
  /** Ports mit begrenzter Bandbreite: Warteschlangen und ob gerade gesendet wird. */
  #ports = new Map<string, { queues: { frame: EthernetFrame; at: number }[][]; busy: boolean }>();
  /** Bytes je Anschluss («Gerät:Anschluss»). */
  #octets = new Map<string, { in: number; out: number }>();
  /** Bleibende Änderungen aus der Simulation, die die Oberfläche noch nicht übernommen hat. */
  #persisted: ((t: Topology) => Topology)[] = [];

  constructor(topology: Topology) {
    this.#topology = topology;
    this.#bootDhcpClients();
  }

  get now(): number {
    return this.#now;
  }

  get topology(): Topology {
    return this.#topology;
  }

  /** Übernimmt eine geänderte Topologie; Zustände (z.B. ARP-Caches) bestehender Geräte bleiben erhalten. */
  updateTopology(topology: Topology) {
    this.#topology = topology;
    for (const id of [...this.#nodes.keys()]) {
      if (!getDevice(topology, id)) {
        this.#nodes.delete(id);
        this.#consoles.delete(id);
      }
    }
    // Zuerst Änderungen an den Anschlüssen melden (SNMP-Traps), dann wie beim Einschalten starten.
    for (const node of [...this.#nodes.values()]) node.topologyChanged?.();
    this.#bootDhcpClients();
  }

  /** Bleibende Änderungen seit dem letzten Aufruf (z.B. abgelegte Dateien), zum Übernehmen ins Projekt. */
  takePersisted(): ((t: Topology) => Topology)[] {
    const changes = this.#persisted;
    this.#persisted = [];
    return changes;
  }

  /**
   * Wie beim Einschalten: Switches mit STP senden BPDUs, Router handeln PPP
   * aus und starten Routingprotokolle, Modems bauen ihre Zugangsleitung auf,
   * DHCP-Clients fragen nach einer Adresse. `boot` ist wiederholbar und
   * startet nur, was noch nicht läuft.
   */
  #bootDhcpClients() {
    const order = (d: Device) => (DEVICE_SPECS[d.type].role === 'endpoint' ? 1 : 0);
    for (const device of [...this.#topology.devices].sort((a, b) => order(a) - order(b))) {
      const operations = !!(device.ntp || device.snmp?.trapHost || device.snmpManager || device.backupJob || device.metricsServer);
      const teamed = device.interfaces.some((i) => i.channel);
      if (DEVICE_SPECS[device.type].role === 'endpoint' && device.type !== 'wlc' && !device.dhcp && !device.wifi && !device.voip && !device.attack && !device.loadBalancer && !device.pbx?.trunk && !device.dot1x && !device.radiusServer && !device.directory && !device.directoryServer && !device.vpnClient && !device.wgClient && !device.lldp && !device.bluetooth?.on && !device.ble?.on && !operations && !teamed) continue;
      this.#node(device.id)?.boot?.();
    }
  }

  get idle(): boolean {
    return this.#queue.size === 0;
  }

  nextEventTime(): number | undefined {
    return this.#queue.peekTime();
  }

  /** Verarbeitet genau ein Ereignis. */
  step(): boolean {
    const event = this.#queue.pop();
    if (!event) return false;
    this.#now = event.time;
    event.run();
    return true;
  }

  /**
   * Lässt die Zeit bis `time` laufen; liefert die Anzahl verarbeiteter Ereignisse.
   * Höchstens `maxEvents` pro Aufruf, damit die Oberfläche auch bei sehr viel Verkehr bedienbar bleibt;
   * die Uhr bleibt dann beim letzten Ereignis stehen und holt beim nächsten Aufruf auf.
   */
  runUntil(time: number, maxEvents = 20_000): number {
    let count = 0;
    for (let next = this.#queue.peekTime(); next !== undefined && next <= time; next = this.#queue.peekTime()) {
      if (count >= maxEvents) return count;
      this.step();
      count++;
    }
    this.#now = Math.max(this.#now, time);
    return count;
  }

  /** Uhr vorstellen, ohne Ereignisse zu verarbeiten (zum exakten Wiederholen eines Ablaufs). */
  advanceClock(time: number) {
    this.#now = Math.max(this.#now, time);
  }

  /** Für Tests: alles abarbeiten, mit Obergrenze gegen Endlosschleifen. */
  runUntilIdle(maxEvents = 100_000) {
    for (let i = 0; i < maxEvents && this.step(); i++);
  }

  getPacketLog(): readonly PacketLogEntry[] {
    return this.#log;
  }

  /** Rahmen, die gerade über ein Kabel unterwegs sind (für die Animation). */
  getInFlight(): PacketLogEntry[] {
    return [...this.#inFlight];
  }

  /** Wirksame Routingtabelle eines Routers, Layer-3-Switches oder Endgeräts (inkl. dynamisch gelernter Routen). */
  getRoutes(id: string): Route[] {
    const node = getDevice(this.#topology, id) ? this.#node(id) : undefined;
    if (node instanceof L3SwitchNode) return node.router.routes();
    if (node instanceof IpNode) return node.routes();
    if (node instanceof ClientGroupNode) return node.member(1)?.routes() ?? [];
    return [];
  }

  /** Switches, die gerade einen Broadcast-Sturm erleben (für die Warnung in der Oberfläche). */
  stormingDevices(): string[] {
    return [...this.#nodes.entries()].filter(([, node]) => node instanceof SwitchNode && node.storm).map(([id]) => id);
  }

  clearPacketLog() {
    this.#log = [];
  }

  /** Momentaufnahme; spätere Änderungen der Simulation verändern sie nicht. */
  getDeviceState(id: string): DeviceState {
    const node = getDevice(this.#topology, id) ? this.#node(id) : undefined;
    return { console: [...(this.#consoles.get(id) ?? [])], ...node?.state() };
  }

  clearConsole(id: string) {
    this.#consoles.delete(id);
  }

  /** Startet "ping <ziel>" auf einem Endgerät oder (aus der Befehlszeile) auf einem Router/Layer-3-Switch. */
  ping(deviceId: string, target: string, member = 1, vrf?: string, options: { count?: number; source?: string } = {}) {
    const node = this.#node(deviceId);
    if (node instanceof HostNode) node.ping(target);
    else if (node instanceof ClientGroupNode) node.member(member)?.ping(target);
    else if (node instanceof RouterNode) node.ping(target, vrf, options);
    else if (node instanceof L3SwitchNode) node.router.ping(target, vrf, options);
  }

  /** Strg+C in der Befehlszeile des Geräts. */
  interrupt(deviceId: string, member = 1) {
    this.#host(deviceId, member)?.interrupt();
  }

  /** Netzscanner starten (Programm auf PC, Notebook oder Server); liefert bei falschen Angaben einen Fehlercode. */
  scan(deviceId: string, request: ScanRequest): ScanError | null {
    return this.#host(deviceId)?.scanner.start(request) ?? null;
  }

  scanStop(deviceId: string) {
    this.#host(deviceId)?.scanner.stop();
  }

  /** Traceroute auf einem Endgerät («tracert») oder aus der Befehlszeile eines Routers bzw. Layer-3-Switches. */
  traceroute(deviceId: string, target: string, member = 1, vrf?: string) {
    const node = this.#node(deviceId);
    if (node instanceof RouterNode) return node.traceroute(target, vrf);
    if (node instanceof L3SwitchNode) return node.router.traceroute(target, vrf);
    this.#host(deviceId, member)?.traceroute(target);
  }

  /** Ruft im Webbrowser des Geräts eine URL auf, z.B. "http://webserver1/index.html". */
  browse(deviceId: string, url: string) {
    this.#host(deviceId)?.browse(url);
  }

  /** IP-Telefon: Rufnummer oder IP-Adresse anrufen; das Gespräch dauert `seconds` Sekunden. */
  call(deviceId: string, target: string, seconds?: number) {
    const host = this.#host(deviceId);
    if (host && this.#topology.devices.find((d) => d.id === deviceId)?.type === 'ipphone') host.phone.call(target, seconds);
  }

  hangup(deviceId: string) {
    this.#host(deviceId)?.phone.hangup();
  }

  /** Telefon: eingehenden Anruf annehmen bzw. ablehnen (wenn «von selbst abnehmen» aus ist). */
  answer(deviceId: string) {
    this.#host(deviceId)?.phone.answer();
  }

  reject(deviceId: string) {
    this.#host(deviceId)?.phone.reject();
  }

  /** Telefon: Gespräch halten bzw. zurückholen (re-INVITE). */
  hold(deviceId: string, on: boolean) {
    this.#host(deviceId)?.phone.hold(on);
  }

  /** Telefon: Gespräch weiterverbinden (REFER) an eine Rufnummer oder IP-Adresse. */
  transfer(deviceId: string, target: string) {
    this.#host(deviceId)?.phone.transfer(target);
  }

  /** Lastgenerator (wie iperf -u): `kbps` kbit/s UDP an `target` während `seconds` Sekunden. */
  iperf(deviceId: string, target: string, kbps: number, seconds: number, dscp = 0) {
    this.#host(deviceId)?.iperf.start(target, kbps, seconds, dscp);
  }

  /** E-Mail-Programm: Nachricht über den SMTP-Server des Kontos senden. */
  sendMail(deviceId: string, message: { to: string[]; subject: string; body: string }) {
    this.#host(deviceId)?.mail.send(message);
  }

  /** E-Mail-Programm: Posteingang per POP3 oder IMAP abholen. */
  fetchMail(deviceId: string) {
    this.#host(deviceId)?.mail.fetch();
  }

  /** SSH-Sitzung vom Endgerät zu einem Router oder Layer-3-Switch öffnen. */
  ssh(deviceId: string, target: string, user: string, password: string) {
    this.#host(deviceId)?.ssh.connect(target, user, password);
  }

  /** Eine Befehlszeile über die offene SSH-Sitzung übertragen. */
  sshSend(deviceId: string, line: string) {
    this.#host(deviceId)?.ssh.send(line);
  }

  sshClose(deviceId: string) {
    this.#host(deviceId)?.ssh.close();
  }

  /** WLAN-Client hat den Access Point gewechselt: neu anmelden (Reassociation) und Gratuitous ARP. */
  reassociate(deviceId: string) {
    this.#host(deviceId)?.wlanConnect(true);
  }

  /** Rechner mit Sicherungsjob: jetzt sichern. */
  backupNow(deviceId: string) {
    this.#host(deviceId)?.backup.backupNow();
  }

  /** Rechner mit Sicherungsjob: Sicherung `name` vom Sicherungsserver zurückholen. */
  restoreBackup(deviceId: string, name: string) {
    this.#host(deviceId)?.backup.restore(name);
  }

  /**
   * TFTP aus der Befehlszeile eines Routers oder Switches: Konfiguration zum Server kopieren
   * («copy running-config tftp://…») oder von dort holen und übernehmen.
   */
  tftp(deviceId: string, request: TftpRequest) {
    const node = this.#node(deviceId);
    const ip = node instanceof L3SwitchNode ? node.router : node instanceof IpNode ? node : undefined;
    if (!ip) return;
    const ctx = ip.ctx;
    const report = (result: TftpResult) => {
      if (!result.ok) return ctx.print('tftp.failed', { error: result.error, server: request.server, file: request.file });
      ctx.print('tftp.copied', { bytes: result.bytes, ms: Math.max(1, Math.round(result.ms)) });
    };
    if (request.op === 'put') return ip.tftp.put(request.server, request.file, request.content ?? '', report);
    ip.tftp.get(request.server, request.file, (result) => {
      report(result);
      if (!result.ok) return;
      const content = result.content;
      ctx.persist((t) => (request.into === 'startup' ? setStartupFrom(t, deviceId, content) : mergeConfig(t, deviceId, content)));
    });
  }

  /** Führt eine Zeile der simulierten Befehlszeile aus, z.B. "ipconfig /renew". */
  runCommand(deviceId: string, line: string, member = 1) {
    const host = this.#host(deviceId, member);
    if (host) runCommand(host, line);
  }

  /** Endgerät; bei einer Client-Gruppe deren erstes (oder gewähltes) Mitglied. */
  #accessOn(a: Endpoint, b: Endpoint): AccessTech | undefined {
    for (const end of [a, b]) {
      const device = getDevice(this.#topology, end.device);
      if (device?.modem && isModemWan(device, end.iface)) return ACCESS_PROFILES[device.modem.kind].data;
    }
    return undefined;
  }

  #host(id: string, member = 1): HostNode | undefined {
    const node = this.#node(id);
    if (node instanceof ClientGroupNode) return node.member(member);
    return node instanceof HostNode ? node : undefined;
  }

  #node(id: string): SimNode | undefined {
    const existing = this.#nodes.get(id);
    if (existing) return existing;
    const device = getDevice(this.#topology, id);
    if (!device) return undefined;
    const ctx = this.#context(id);
    const node: SimNode =
      device.type === 'accesspoint'
        ? new ApNode(ctx)
        : device.type === 'wlc'
          ? new WlcNode(ctx)
        : device.type === 'l3switch' || device.type === 'switch'
          ? new L3SwitchNode(ctx)
        : device.type === 'modem'
          ? new ModemNode(ctx)
          : device.type === 'cpe'
            ? new CpeNode(ctx)
          : device.type === 'router' || device.type === 'firewall' || device.type === 'cloud'
            ? new RouterNode(ctx)
            : device.type === 'internet'
              ? new InternetNode(ctx)
              : device.type === 'clientgroup'
                ? new ClientGroupNode(ctx)
                : new HostNode(ctx);
    this.#nodes.set(id, node);
    return node;
  }

  #context(id: string): NodeContext {
    const sim = this;
    return {
      get now() {
        return sim.#now;
      },
      device: () => getDevice(sim.#topology, id),
      topology: () => sim.#topology,
      schedule: (delay, run) => sim.#queue.push(sim.#now + delay, run),
      transmit: (iface, frame) => sim.#transmit({ device: id, iface }, frame),
      isConnected: (iface) => {
        const cable = cableAt(sim.#topology, { device: id, iface });
        return !!cable && linkStatus(sim.#topology, cable).up;
      },
      print: (code, params) => {
        const lines = sim.#consoles.get(id) ?? [];
        lines.push({ time: sim.#now, code, params });
        sim.#consoles.set(id, lines.slice(-CONSOLE_LIMIT));
      },
      clearConsole: () => sim.#consoles.delete(id),
      octets: (iface) => ({ ...(sim.#octets.get(`${id}:${iface}`) ?? { in: 0, out: 0 }) }),
      persist: (change) => {
        sim.#topology = change(sim.#topology);
        sim.#persisted.push(change);
      },
    };
  }

  /** QoS ohne Vertrauen («no trust»): DSCP und PCP ankommender Pakete auf 0 zurücksetzen. */
  #ingress(deviceId: string, frame: EthernetFrame): EthernetFrame {
    const qos = getDevice(this.#topology, deviceId)?.qos;
    if (qos?.trust !== false || frame.payload.kind !== 'ipv4' || !frame.payload.dscp) return frame;
    const { pcp: _p, ...rest } = frame;
    return { ...rest, payload: { ...frame.payload, dscp: 0 } };
  }

  #transmit(from: Endpoint, original: EthernetFrame): boolean {
    const cable = cableAt(this.#topology, from);
    // Abgeschaltete Anschlüsse und Funkverbindungen ohne Anmeldung übertragen nichts.
    if (!cable || !linkStatus(this.#topology, cable).up) return false;
    const device = getDevice(this.#topology, from.device);
    let frame = original;
    // QoS: Auf Trunks trägt der 802.1Q-Tag die Priorität aus dem DSCP (Klassenauswahl, RFC 2474).
    if (device?.qos && frame.vlan !== undefined && frame.payload.kind === 'ipv4' && frame.payload.dscp) frame = { ...frame, pcp: pcpOfDscp(frame.payload.dscp) };
    const rate = device?.interfaces[from.iface]?.rate;
    if (rate) return this.#enqueue(from, frame, rate, !!device?.qos);
    return this.#send(from, frame, 0);
  }

  /** Port mit begrenzter Bandbreite: einreihen (mit QoS nach Klasse, sonst eine Warteschlange). */
  #enqueue(from: Endpoint, frame: EthernetFrame, rate: number, qos: boolean): boolean {
    const key = `${from.device}:${from.iface}`;
    let port = this.#ports.get(key);
    if (!port) this.#ports.set(key, (port = { queues: Array.from({ length: QUEUE_COUNT }, () => []), busy: false }));
    const dscp = frame.payload.kind === 'ipv4' ? frame.payload.dscp : undefined;
    const queue = port.queues[qos ? queueOf(dscp, frame.pcp) : QUEUE_COUNT - 1]!;
    if (queue.length >= QUEUE_LIMIT) {
      // Tail Drop: Die Warteschlange ist voll, der Rahmen geht verloren.
      const cable = cableAt(this.#topology, from);
      if (cable) this.#record(from, otherEnd(cable, from.device), cable.id, frame, this.#now, 'lost', 'queueFull');
      return true;
    }
    queue.push({ frame, at: this.#now });
    if (!port.busy) this.#serve(from, rate);
    return true;
  }

  /** Nächsten Rahmen senden: strikte Priorität, Warteschlange 0 zuerst. */
  #serve(from: Endpoint, rate: number) {
    const port = this.#ports.get(`${from.device}:${from.iface}`)!;
    const next = port.queues.find((q) => q.length > 0)?.shift();
    if (!next) {
      port.busy = false;
      return;
    }
    port.busy = true;
    // Sendezeit: Bits / (kbit/s) = Millisekunden.
    const ms = (frameBytes(next.frame) * 8) / rate;
    const current = getDevice(this.#topology, from.device)?.interfaces[from.iface]?.rate ?? rate;
    this.#send(from, next.frame, ms, this.#now - next.at);
    this.#queue.push(this.#now + ms, () => this.#serve(from, current));
  }

  #record(from: Endpoint, to: Endpoint, cable: string, frame: EthernetFrame, arrives: number, status: PacketLogEntry['status'], lostBecause?: PacketLogEntry['lostBecause']): PacketLogEntry {
    const entry: PacketLogEntry = { id: this.#nextLogId++, sent: this.#now, arrives, from, to, cable, frame, status, ...(lostBecause ? { lostBecause } : {}) };
    this.#log.push(entry);
    if (this.#log.length > LOG_LIMIT) this.#log.splice(0, this.#log.length - LOG_LIMIT);
    return entry;
  }

  #send(from: Endpoint, original: EthernetFrame, txMs: number, waited = 0): boolean {
    const cable = cableAt(this.#topology, from);
    if (!cable || !linkStatus(this.#topology, cable).up) return false;
    const to = otherEnd(cable, from.device);
    // Eingebaute Port-Störung (CRC/Duplex/Flackern) am sendenden oder empfangenden Anschluss.
    const fault = this.#portFault(from, to);
    if (fault.down) return false;
    // Auf der Zugangsleitung eines Modems reisen Nutzdaten in dessen Technik (DOCSIS, GPON, PPPoE, LTE).
    const access = original.payload.kind === 'link' ? undefined : this.#accessOn(from, to);
    const frame = access ? { ...original, access } : original;
    const entry: PacketLogEntry = {
      id: this.#nextLogId++,
      sent: this.#now,
      ...(waited > 0 ? { queued: Math.round(waited * 10) / 10 } : {}),
      arrives: this.#now + txMs + MEDIUM_DELAY[cable.medium ?? 'tp'] + (cable.length ?? 0) * LENGTH_DELAY_PER_M,
      from,
      to,
      cable: cable.id,
      frame,
      status: 'inTransit',
    };
    this.#log.push(entry);
    if (this.#log.length > LOG_LIMIT) this.#log.splice(0, this.#log.length - LOG_LIMIT);
    this.#inFlight.add(entry);
    const bytes = frameBytes(frame);
    this.#count(from, 'out', bytes);
    // Beschädigtes Kabel oder defekter Anschluss: Die Entscheidung fällt beim Senden, damit die Reihenfolge der Zufallszahlen feststeht.
    const damaged = ((cable.loss ?? 0) > 0 && this.#random() * 100 < cable.loss!) || (fault.loss > 0 && this.#random() * 100 < fault.loss);

    this.#queue.push(entry.arrives, () => {
      this.#inFlight.delete(entry);
      // Wurde das Kabel inzwischen entfernt oder umgesteckt, geht der Rahmen verloren.
      const current = getCable(this.#topology, cable.id);
      const intact = current && linkStatus(this.#topology, current).up && cableAt(this.#topology, from)?.id === cable.id && cableAt(this.#topology, to)?.id === cable.id;
      if (!intact || damaged) {
        entry.status = 'lost';
        entry.lostBecause = intact ? 'damaged' : 'removed';
        return;
      }
      entry.status = 'delivered';
      this.#count(to, 'in', bytes);
      this.#node(to.device)?.receive(to.iface, this.#ingress(to.device, frame));
    });
    return true;
  }

  /**
   * Wirkung einer eingebauten Port-Störung (`NetInterface.fault`) an einem der beiden Enden:
   * «crc» verwirft alle Rahmen, «duplex» die Hälfte, «flap» legt den Link im Wechsel lahm
   * (4 s auf, 4 s ab). Deterministisch über die simulierte Zeit bzw. die gesetzte Zufallszahl.
   */
  #portFault(from: Endpoint, to: Endpoint): { down: boolean; loss: number } {
    const faults = [getDevice(this.#topology, from.device)?.interfaces[from.iface]?.fault, getDevice(this.#topology, to.device)?.interfaces[to.iface]?.fault];
    let down = false;
    let loss = 0;
    for (const f of faults) {
      if (f === 'flap') down = down || Math.floor(this.#now / 4000) % 2 === 1;
      else if (f === 'crc') loss = Math.max(loss, 100);
      else if (f === 'duplex') loss = Math.max(loss, 50);
    }
    if (this.#duplexMismatch(from, to)) loss = Math.max(loss, DUPLEX_MISMATCH_LOSS);
    return { down, loss };
  }

  /**
   * Duplex-Fehlanpassung an einem Ethernet-Link: Eine fest eingestellte Seite zwingt die auto-Seite
   * auf Halbduplex (IEEE 802.3, parallele Erkennung kennt kein Duplex). Stehen die wirksamen Modi
   * beider Enden nicht überein, gibt es späte Kollisionen – Teilverlust. Nur bei verdrahtetem
   * Ethernet (Kupfer/Glas), nicht bei seriell oder Funk.
   */
  #duplexMismatch(from: Endpoint, to: Endpoint): boolean {
    const a = getDevice(this.#topology, from.device)?.interfaces[from.iface];
    const b = getDevice(this.#topology, to.device)?.interfaces[to.iface];
    if (!a || !b || a.serial || b.serial) return false;
    const cable = cableAt(this.#topology, from);
    const medium = cable?.medium ?? 'tp';
    if (medium !== 'tp' && medium !== 'fiber') return false;
    const effective = (own: Duplex, other: Duplex): 'full' | 'half' => (own === 'auto' ? (other === 'auto' ? 'full' : 'half') : own);
    return effective(a.duplex ?? 'auto', b.duplex ?? 'auto') !== effective(b.duplex ?? 'auto', a.duplex ?? 'auto');
  }

  #count(end: Endpoint, direction: 'in' | 'out', bytes: number) {
    const key = `${end.device}:${end.iface}`;
    const entry = this.#octets.get(key) ?? { in: 0, out: 0 };
    // Counter32 läuft bei 2^32 über (RFC 2578).
    entry[direction] = (entry[direction] + bytes) % 4294967296;
    this.#octets.set(key, entry);
  }
}

/** Per TFTP geholte Konfiguration in die laufende übernehmen (wie «copy tftp: running-config»: zusammenführen). */
function mergeConfig(t: Topology, id: string, text: string): Topology {
  return applyConfigText(t, id, text).topology;
}

function setStartupFrom(t: Topology, id: string, text: string): Topology {
  const result = setStartupConfig(t, id, text);
  return result.ok ? result.value : t;
}
