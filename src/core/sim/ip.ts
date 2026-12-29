import { frameSyslog, SYSLOG_FACILITY, SYSLOG_PORT, SYSLOG_TLS_PORT, type SyslogMessage } from './syslog';
import { DhcpClient, DhcpServer, type DhcpHost } from './dhcp';
import { DnsServer } from './dns';
import { poolScopeFor } from '../net/dhcp';
import type { Device, StaticNat, StaticRoute, Topology } from '../model/types';
import { routingModeOf } from '../model/devices';
import { autoRoutes } from '../net/autoroute';
import { sdwanSteer } from './sdwan';
import { LIMITED_BROADCAST, broadcastOf, formatIp, isCgnatRange, isPrivate, parseIp } from '../net/ipv4';
import { buildRoutes, decodeIface, flowHash, interfaceAddresses, lookupRoute, lookupRoutes, macOfIface, pickPath, relayOf, subifId, vrfOfIface, type IfaceAddress, type Route } from '../net/routing';
import {
  BROADCAST_MAC,
  DHCP_CLIENT_PORT,
  DHCP_SERVER_PORT,
  DNS_PORT,
  ZERO_MAC,
  type ArpPacket,
  type EthernetFrame,
  type IcmpMessage,
  type Ipv4Packet,
  type Ipv6Packet,
  type EspPacket,
  type PppControl,
  type OspfPacket,
  type TcpSegment,
  type UdpDatagram,
  type VrrpPacket,
  VRRP_MULTICAST,
  LLDP_MAC,
  type LldpCapability,
} from './frames';
import { LldpAgent, LLDP_TTL, LLDP_TX_INTERVAL, type LldpNeighbor } from './lldp';
import { SlaAgent } from './sla';
import { Vrrp } from './vrrp';
import type { NodeContext, SimNode } from './simulation';
import { cableAt, deviceSeq, getDevice, otherEnd } from '../model/topology';
import { isModemWan } from '../model/links';
import type { ModemKind } from '../model/types';
import { BGP_PORT, IKE_PORT, WG_PORT, OSPF6_ALL_ROUTERS, OSPF_ALL_ROUTERS, RIPNG_MULTICAST, RIPNG_PORT, RIP_MULTICAST, RIP_PORT } from './frames';
import { ACCESS_PROFILES, nextSteps, stepIndex } from './access';
import { PingRun, TracerouteRun, icmpView, type IcmpApp, type IcmpHost } from './apps';
import { SSH_PORT, startSshServer } from './ssh';
import { startNetconfServer } from './netconf';
import { NETCONF_PORT, RESTCONF_PORT } from '../net/netconf';
import { TcpStack, type TcpConnection } from './tcp';
import { verifyServerCert } from './pki';
import { PppLinks } from './ppp';
import { Ospf } from './ospf';
import { Rip } from './rip';
import { Ospf6, Ripng, type Routing6Host, type Source6 } from './routing6';
import { Bgp } from './bgp';
import type { RoutingHost } from './routing-host';
import { IPV4_ENABLED, Ip6Stack, type Route6 } from './ip6';
import { formatIp6, nat64Embedded, normalizeIp6, parseIp6 } from '../net/ipv6';
import { Nat64Table } from './nat64';
import { asIpv4View } from './frames';
import { DeviceClock, isoTime } from './clock';
import { SnmpAgent } from './snmp';
import { FlowExporter } from './flow';
import { TelemetryAgent } from './telemetry';
import { TELEMETRY_PORT } from '../net/telemetry';
import { deviceMetricFamilies } from './metrics';
import { ipv4Bytes } from './size';
import { Tftp } from './tftp';
import { NTP_PORT, SNMP_PORT } from './frames';
export { asIpv4View };
import { AclCounters, Firewall } from './firewall';
import { cliIfaceName } from '../cli/names';
import { Vpn, type VpnState } from './vpn';
import { RaVpnServer } from './ravpn';
import { WgServer } from './wireguard';
import { matchesAddress } from '../model/security';

export const ARP_TIMEOUT = 1000;
export const ARP_ATTEMPTS = 2;
/** Lebensdauer eines ARP-Eintrags (5 Minuten virtuelle Zeit). */
export const ARP_TTL = 300_000;
export const DEFAULT_TTL = 64;

export interface ArpEntry {
  ip: string;
  mac: string;
  iface: number;
  expires: number;
}

interface Waiter {
  onMac: (mac: string) => void;
  onFail: () => void;
}

interface PendingResolution {
  iface: number;
  attempts: number;
  waiters: Waiter[];
}

/** Fehler, die schon beim Absender auffallen. */
export type SendError = 'noRoute' | 'hostUnreachable' | 'gatewayUnreachable';

export interface SendOptions {
  src?: string;
  ttl?: number;
  /** Routingtabelle einer VRF statt der globalen («ping vrf KUNDE-A …»). */
  vrf?: string;
  /** DSCP-Markierung (RFC 2474), z.B. 46 (EF) für Sprache. */
  dscp?: number;
}

const isLoopback = (ip: number) => ip >>> 24 === 127;

/** Kennung eines Datenflusses für die Lastverteilung (ECMP): Adressen, Protokoll, Ports bzw. ICMP-Kennung. */
function flowKey(src: string, dst: string, payload: Ipv4Packet['payload']): string {
  const ports = payload.kind === 'tcp' || payload.kind === 'udp' ? `${payload.srcPort}|${payload.dstPort}` : payload.kind === 'icmp' ? String(payload.id) : '';
  return `${src}|${dst}|${payload.kind}|${ports}`;
}
export const isIcmpError = (icmp: IcmpMessage) => icmp.type === 'destUnreachable' || icmp.type === 'timeExceeded';

/**
 * IPv4-Teilnehmer mit ARP und ICMP-Echo. Endgeräte (`HostNode`) ergänzen
 * Anwendungen, Vermittlungsrechner (`RouterNode`) die Weiterleitung.
 */
export class IpNode implements SimNode {
  protected readonly forwarding: boolean = false;
  #arp = new Map<string, ArpEntry>();
  #pending = new Map<string, PendingResolution>();
  #ipId = 0;
  /** IPv6-Stack (nur aktiv, wenn das Projekt IPv6 verwendet). */
  readonly v6: Ip6Stack;
  /** Paketfilter (nur aktiv, wenn das Gerät eine Firewall hat). */
  readonly firewall: Firewall;
  /** Router: Zugriffslisten (ACL) an Anschlüssen und Subinterfaces, mit Trefferzählern. */
  readonly acl: AclCounters;
  /** Uhr des Geräts, gestellt per NTP. */
  readonly clock: DeviceClock;
  /** SNMP-Agent (nur aktiv mit `snmp` in der Konfiguration). */
  readonly snmp: SnmpAgent;
  /** TFTP: Client (Router, Switches) und Server (Rechner mit dem Dienst). */
  readonly tftp: Tftp;
  /** Flussdaten-Exporter (nur aktiv mit `flowExport`; beobachtet weitergeleitete Pakete). */
  readonly flowExporter: FlowExporter;
  /** LLDP-Nachbarn (nur mit `lldp`; IEEE 802.1AB). */
  #lldp = new LldpAgent();
  #lldpRunning = false;
  /** Verfügbarkeitsmessung (nur mit `slaProbes`; IP SLA mit ICMP-Echo). */
  protected readonly sla: SlaAgent;

  /**
   * Prüft die Firewall auch Pakete an das Gerät selbst? Endgeräte immer, die
   * Firewall als Gerät ebenfalls (schützt ihre eigenen Adressen, z.B. SSH vom WAN);
   * Router nur weitergeleitete Pakete. Ausnahme: Pakete der eigenen VPN-Gegenstellen (IKE, ESP).
   */
  protected guardsSelf(src?: string): boolean {
    if (!this.forwarding) return true;
    const device = this.ctx.device();
    if (device?.type !== 'firewall') return false;
    return !src || !device.vpn?.some((v) => v.peer === src);
  }

  constructor(readonly ctx: NodeContext) {
    const self = this;
    this.firewall = new Firewall(ctx, () => ctx.device()?.firewall);
    this.acl = new AclCounters(() => ctx, () => ctx.device()?.acls);
    const management = {
      ctx,
      device: () => ctx.device(),
      sendIp: (dst: string, payload: UdpDatagram, options?: SendOptions, onError?: (e: SendError) => void) => this.sendIp(dst, payload, options, onError),
      ready: () => this.ipv4On() && this.interfaces().length > 0,
    };
    this.clock = new DeviceClock(management);
    this.snmp = new SnmpAgent(management);
    this.flowExporter = new FlowExporter(management);
    this.tftp = new Tftp(management, deviceSeq(ctx.device()?.id ?? 'd0'));
    this.sla = new SlaAgent(management);
    this.tftp.clockTime = () => (this.clock.synchronized() ? isoTime(this.clock.now()) : undefined);
    this.v6 = new Ip6Stack(
      {
        ctx,
        get forwarding() {
          return self.forwarding;
        },
        sendFrame: (index, frame) => this.sendFrame(index, frame),
        onIcmp6: (packet) => this.onIcmp6(packet),
        onUdp6: (packet, datagram, index) => this.onUdp6(packet, datagram, index),
        onTcp6: (packet, segment) => this.onTcp6(packet, segment),
        linkUp: (index) => this.linkUp6(index),
        groups6: (index) => this.groups6(index),
        onOspf6: (packet, ospf, index) => this.onOspf6(packet, ospf, index),
        dynamicRoutes6: () => this.dynamicRoutes6(),
        // Dieselbe Firewall wie für IPv4: Endgeräte prüfen eingehende, Router weitergeleitete Pakete.
        // Router: wie bei IPv4 gelten Regeln mit einer eigenen Adresse als Ziel auch für Pakete an ihn selbst.
        filter6: (packet, inIndex, forwarded) => {
          const p = packet.payload;
          if (p.kind === 'ipv4') return true;
          const local = !forwarded && !this.guardsSelf(packet.src);
          if (p.kind === 'icmpv6') {
            if (!local || p.type !== 'echoRequest') return true;
            return this.firewall.allowsLocal(asIpv4View(packet, { kind: 'icmp', type: 'echoRequest', id: p.id, seq: p.seq, size: p.size }), inIndex);
          }
          if (forwarded && !this.forwarding) return true;
          return local ? this.firewall.allowsLocal(asIpv4View(packet, p), inIndex) : this.firewall.allows(asIpv4View(packet, p), inIndex);
        },
        onTunnel: (packet, inner, index) => this.onTunnel(packet, inner, index),
        onNat64Out: (packet) => this.nat64Out(packet),
        acl6: (packet, index, direction) => this.aclAllows(index, direction, packet),
      },
      () => this.effectiveDevice(),
    );
  }

  #syslogSent = new Map<string, number>();

  /**
   * Meldung an den Syslog-Server des Geräts (RFC 5424 über UDP, RFC 5426). Dieselbe MSGID höchstens
   * einmal pro Sekunde, damit ein Angriff den Server nicht mit Meldungen überschwemmt.
   */
  syslog(severity: number, msgid: string, text: string, params: Record<string, string> = {}) {
    const device = this.ctx.device();
    const target = device?.syslog;
    if (!device || !target || !this.ipv4On()) return;
    const last = this.#syslogSent.get(msgid) ?? -Infinity;
    if (this.ctx.now - last < 1000) return;
    this.#syslogSent.set(msgid, this.ctx.now);
    // Zeitstempel nur mit gestellter Uhr (NTP); sonst NILVALUE (RFC 5424, Abschnitt 6.2.3).
    const time = this.clock.synchronized() ? isoTime(this.clock.now()) : undefined;
    const message: SyslogMessage = { kind: 'syslog', facility: SYSLOG_FACILITY, severity, host: device.name, msgid, text, params, ...(time ? { time } : {}) };
    // Der Syslog-Server meldet sich selbst: direkt ablegen.
    if (this.isOwn(parseIp(target) ?? 0)) return this.ownSyslog(message);
    const transport = device.syslogTransport ?? 'udp';
    const tcp = transport === 'udp' ? undefined : this.tcpStack();
    if (!tcp) {
      this.sendIp(target, { kind: 'udp', srcPort: SYSLOG_PORT, dstPort: SYSLOG_PORT, payload: message });
      return;
    }
    // Über TCP (RFC 6587) oder TLS (RFC 5425, Port 6514): eine stehende Verbindung, Octet-Framing.
    const port = transport === 'tls' ? SYSLOG_TLS_PORT : SYSLOG_PORT;
    const key = `${target}:${port}`;
    if (!this.#syslogConn || this.#syslogKey !== key) {
      this.#syslogConn?.close();
      this.#syslogKey = key;
      this.#syslogCertChecked = false;
      const drop = () => {
        this.#syslogConn = undefined;
        this.#syslogKey = '';
      };
      // Über TLS prüft der Client ein vorgezeigtes Server-Zertifikat und meldet das Ergebnis (der
      // Strom läuft opportunistisch weiter – Syslog ist einseitig, kein «erst prüfen, dann senden»).
      const onData = transport === 'tls' ? (_c: TcpConnection, data: string) => this.#checkSyslogCert(target, tcp, data) : undefined;
      this.#syslogConn = tcp.connect(target, port, { onData, onError: drop, onClose: drop, onEnd: drop }, transport === 'tls') ?? undefined;
    }
    this.#syslogConn?.write(frameSyslog(message));
  }

  #syslogConn: TcpConnection | undefined;
  #syslogKey = '';
  #syslogCertChecked = false;
  #syslogCertBuffer = '';

  /** Erste Zeile der TLS-Verbindung auf ein Server-Zertifikat prüfen und das Ergebnis melden. */
  #checkSyslogCert(target: string, tcp: TcpStack, data: string) {
    if (this.#syslogCertChecked) return;
    this.#syslogCertBuffer += data;
    const nl = this.#syslogCertBuffer.indexOf('\n');
    if (nl < 0) return;
    const firstLine = this.#syslogCertBuffer.slice(0, nl);
    this.#syslogCertBuffer = '';
    this.#syslogCertChecked = true;
    if (!firstLine.startsWith('CERT ')) return; // Server ohne Zertifikat: opportunistisch, keine Meldung.
    const certHost = { ctx: this.ctx, tcp, resolver: { resolveAddress: (_n: string, cb: (r: { ok: boolean; ip?: string }) => void) => cb({ ok: false }) } };
    verifyServerCert(certHost, firstLine, null, (result) => {
      if (result.ok) this.ctx.print('syslog.secure', { server: target, subject: result.cert.subject });
      else this.ctx.print(`syslog.cert.${result.reason}`, { server: target });
    });
  }

  /** TCP-Stack des Geräts für Syslog über TCP/TLS; nur Geräte mit eigenem Stack (Rechner, Router). */
  protected tcpStack(): TcpStack | undefined {
    return undefined;
  }

  /** Eigene Meldung, wenn das Gerät selbst der Syslog-Server ist. */
  protected ownSyslog(_message: SyslogMessage) {}

  /** IPv4 aktiv? Im Modus «nur IPv6» schweigt der IPv4-Stack. */
  protected ipv4On(): boolean {
    return IPV4_ENABLED(this.ctx.topology());
  }

  /** ICMPv6-Echo-Antworten und -Fehler für Anwendungen (Ping, Traceroute). */
  protected onIcmp6(_packet: Ipv6Packet) {}

  protected onUdp6(_packet: Ipv6Packet, _datagram: UdpDatagram, _index: number) {}

  /** Zusätzliche IPv6-Multicast-Gruppen (Routingprotokolle). */
  protected groups6(_index: number): string[] {
    return [];
  }

  protected onOspf6(_packet: Ipv6Packet, _ospf: OspfPacket, _index: number) {}

  /** Routen aus OSPFv3 und RIPng. */
  protected dynamicRoutes6(): Route6[] {
    return [];
  }

  /** Anschluss verbunden (für IPv6)? Router und Layer-3-Switches: VLAN-Interfaces immer. */
  protected linkUp6(index: number): boolean {
    return this.ctx.isConnected(index);
  }

  /**
   * TCP über IPv6: dieselben Dienste wie über IPv4 (Web, Mail, SSH, BGP). Der
   * TCP-Stack braucht nur Absender und Ziel, darum dieselbe Verteilung wie bei IPv4.
   */
  protected onTcp6(packet: Ipv6Packet, segment: TcpSegment) {
    this.onTcp(asIpv4View(packet, segment), segment);
  }

  /** DS-Lite: getunneltes IPv4-Paket. true = erledigt. */
  protected onTunnel(_packet: Ipv6Packet, _inner: Ipv4Packet, _index: number): boolean {
    return false;
  }

  /** Gerät mit der tatsächlich wirksamen Konfiguration (Endgeräte: ggf. per DHCP bezogen). */
  protected effectiveDevice(): Device | undefined {
    return this.ctx.device();
  }

  interfaces(): IfaceAddress[] {
    const device = this.effectiveDevice();
    return device && this.ipv4On() ? interfaceAddresses(device) : [];
  }

  routes(): Route[] {
    const device = this.effectiveDevice();
    return device ? buildRoutes(device).routes : [];
  }

  /** VRF eines logischen Interfaces (undefined = global). */
  vrfOf(index: number): string | undefined {
    const device = this.effectiveDevice();
    return device && index >= 0 ? vrfOfIface(device, index) : undefined;
  }

  /** Routingtabelle einer VRF; ohne Namen die globale (mit dynamischen Routen). */
  routesIn(vrf?: string): Route[] {
    if (!vrf) return this.routes();
    const device = this.effectiveDevice();
    return device ? buildRoutes(device, vrf).routes : [];
  }

  /** VRF des Pakets, das gerade zugestellt wird: Antworten (Ping, ICMP) gehen in dieselbe VRF zurück. */
  #replyVrf: string | undefined;

  arpEntries(): ArpEntry[] {
    const now = this.ctx.now;
    return [...this.#arp.values()]
      .filter((e) => e.expires > now)
      .sort((a, b) => (parseIp(a.ip) ?? 0) - (parseIp(b.ip) ?? 0));
  }

  clearArp() {
    this.#arp.clear();
  }

  /** LLDP-Nachbarn dieses Geräts (nur mit aktivem `lldp`); auch von Unterklassen für den Zustand genutzt. */
  protected lldpNeighbors(): LldpNeighbor[] {
    return this.ctx.device()?.lldp ? this.#lldp.neighbors(this.ctx.now) : [];
  }

  state(): object {
    const ipv6 = this.v6.state();
    const firewall = this.firewall.state();
    const device = this.ctx.device();
    const acls = device?.type === 'router' && device.acls?.length ? this.acl.state() : undefined;
    const lldp = this.lldpNeighbors();
    const sla = device?.slaProbes?.length ? this.sla.results() : [];
    return { arp: this.arpEntries(), ...(ipv6 ? { ipv6 } : {}), ...(firewall ? { firewall } : {}), ...(acls ? { acls } : {}), clock: this.clock.state(), ...(device?.snmp ? { snmpAgent: this.snmp.state() } : {}), ...(device?.flowExport ? { flowExporter: this.flowExporter.state() } : {}), ...(lldp.length ? { lldp } : {}), ...(sla.length ? { sla } : {}) };
  }

  /**
   * Router: Zugriffsliste am Anschluss oder Subinterface prüfen («ip access-group NAME in|out»).
   * «in» gilt für Pakete, die dort hereinkommen (weitergeleitete und solche an den Router selbst),
   * «out» für Pakete, die der Router dort hinaus weiterleitet; selbst erzeugte Pakete prüft «out» nicht
   * (wie bei Cisco). Ohne Zuweisung oder ohne die Liste geht alles durch.
   */
  protected aclAllows(index: number, direction: 'in' | 'out', packet: Ipv4Packet | Ipv6Packet): boolean {
    const device = this.ctx.device();
    if (device?.type !== 'router' || !device.acls?.length) return true;
    const ref = decodeIface(index);
    const holder = ref.kind === 'port' ? device.interfaces[ref.port] : ref.kind === 'sub' ? device.subinterfaces?.find((s) => s.parent === ref.port && s.vlan === ref.vlan) : undefined;
    const name = direction === 'in' ? holder?.aclIn : holder?.aclOut;
    return !name || this.acl.check(name, packet, `${cliIfaceName(device, index)} ${direction}`);
  }

  /**
   * Rahmen am physischen Anschluss `port`. Getaggte Rahmen gehören zum
   * passenden Subinterface (Router-on-a-Stick); ohne Subinterface werden sie
   * verworfen, wie bei echten Geräten.
   */
  receive(port: number, frame: EthernetFrame) {
    const device = this.ctx.device();
    if (!device) return;
    let index = port;
    if (frame.vlan !== undefined && frame.vlan === this.voiceVlan()) {
      // IP-Telefon im Voice-VLAN: getaggte Rahmen gehören zum Telefon selbst.
    } else if (frame.vlan !== undefined) {
      if (!device.subinterfaces?.some((s) => s.parent === port && s.vlan === frame.vlan)) return;
      index = subifId(port, frame.vlan);
    }
    this.receiveOn(index, frame);
  }

  /** Rahmen auf einem logischen Interface; Ziel muss dessen MAC oder Broadcast sein. */
  receiveOn(index: number, frame: EthernetFrame) {
    const device = this.ctx.device();
    if (frame.l2) {
      // Serielle Leitung (HDLC/PPP): Punkt-zu-Punkt, keine MAC-Adressen.
      if (!this.isSerial(index)) return;
      if (frame.payload.kind === 'ppp') return this.onPpp(index, frame.payload);
      if (frame.l2 === 'ppp' && !this.serialOpen(index)) return;
      if (frame.payload.kind === 'ipv4') this.#onIp(index, frame.payload, '');
      return;
    }
    if (frame.payload.kind === 'lldp') {
      if (device?.lldp) this.#lldp.receive(index, frame.payload, this.ctx.now);
      return;
    }
    const mac = device && macOfIface(device, index);
    if (frame.payload.kind === 'ipv6') {
      if (mac && (frame.dst === mac || this.v6.acceptsMac(frame.dst, index))) this.v6.receive(index, frame.payload, frame.src);
      return;
    }
    if (!mac || (frame.dst !== mac && frame.dst !== BROADCAST_MAC && !this.acceptsMulticast(frame.dst) && !this.acceptsVirtualMac(index, frame.dst))) return;
    if (!this.ipv4On()) return;
    if (frame.payload.kind === 'arp') this.#onArp(index, frame.payload);
    else if (frame.payload.kind === 'ipv4') this.#onIp(index, frame.payload, frame.src);
  }

  /** Proxy-ARP: zusätzliche Adressen, für die das Interface ARP-Anfragen beantwortet. */
  protected answersArpFor(_index: number, _ip: string): boolean {
    return false;
  }

  /** VRRP: virtuelle MAC, mit der das Interface eine ARP-Anfrage nach `ip` beantwortet (nur als Master). */
  protected virtualMacFor(_index: number, _ip: string): string | undefined {
    return undefined;
  }

  /** VRRP: Rahmen an eine virtuelle MAC, für die das Gerät Master ist, gehören ihm. */
  acceptsVirtualMac(_index: number, _mac: string): boolean {
    return false;
  }

  /** Router hören zusätzlich auf Multicast ihrer Routingprotokolle (OSPF, RIP). */
  protected acceptsMulticast(mac: string): boolean {
    return mac.startsWith('01:00:5E:') && this.joinedGroup(`224.0.0.${parseInt(mac.slice(-2), 16)}`);
  }

  /** Mitglied der Multicast-Gruppe (z.B. 224.0.0.5 für OSPF)? */
  protected joinedGroup(_group: string): boolean {
    return false;
  }

  /** Multicast im lokalen Netz senden (TTL 1), z.B. OSPF-Hello an 224.0.0.5. */
  sendMulticast(index: number, group: string, payload: Ipv4Packet['payload']) {
    const iface = this.interfaces().find((i) => i.index === index);
    if (!iface) return;
    const last = Number(group.split('.')[3] ?? 0);
    const mac = `01:00:5E:00:00:${last.toString(16).toUpperCase().padStart(2, '0')}`;
    this.sendFrame(index, { src: iface.mac, dst: mac, payload: { kind: 'ipv4', src: formatIp(iface.ip), dst: group, ttl: 1, id: ++this.#ipId, payload } });
  }

  /** Serieller Anschluss? (nur physische Ports von Routern) */
  isSerial(index: number): boolean {
    const ref = decodeIface(index);
    return ref.kind === 'port' && !!this.ctx.device()?.interfaces[ref.port]?.serial;
  }

  /** PPP: Leitung ausgehandelt? HDLC-Leitungen sind immer bereit. */
  protected serialOpen(_index: number): boolean {
    return true;
  }

  protected onPpp(_index: number, _control: PppControl) {}

  /** Sendet einen Rahmen auf einem logischen Interface, bei Subinterfaces mit 802.1Q-Tag. */
  /** Voice-VLAN, in dem das Gerät mit Tag sendet (nur IP-Telefone, per LLDP-MED gelernt). */
  protected voiceVlan(): number | undefined {
    return undefined;
  }

  protected sendFrame(index: number, frame: EthernetFrame): boolean {
    const ref = decodeIface(index);
    if (ref.kind === 'port' && this.isSerial(index)) {
      const port = this.ctx.device()?.interfaces[ref.port];
      const l2 = port?.encapsulation === 'ppp' ? 'ppp' : 'hdlc';
      if (l2 === 'ppp' && frame.payload.kind !== 'ppp' && !this.serialOpen(index)) return false;
      if (frame.payload.kind === 'arp') return false;
      return this.ctx.transmit(ref.port, { src: '', dst: '', l2, payload: frame.payload });
    }
    if (ref.kind === 'port') {
      const voice = this.voiceVlan();
      // Voice-VLAN (per LLDP-MED gelernt): mit 802.1Q-Tag und Priorität 5 (Sprache).
      return this.ctx.transmit(ref.port, voice === undefined ? frame : { ...frame, vlan: voice, pcp: frame.pcp ?? 5 });
    }
    if (ref.kind === 'sub') return this.ctx.transmit(ref.port, { ...frame, vlan: ref.vlan });
    return false;
  }

  /** MAC des logischen Interfaces. */
  macOf(index: number): string | undefined {
    const device = this.ctx.device();
    return device && macOfIface(device, index);
  }

  /** Gratuitous ARP: die eigene Adresse im Netz bekannt machen (z.B. nach dem WLAN-Roaming). */
  announce() {
    for (const iface of this.interfaces()) {
      const ip = formatIp(iface.ip);
      this.sendFrame(iface.index, { src: iface.mac, dst: BROADCAST_MAC, payload: { kind: 'arp', op: 'request', senderMac: iface.mac, senderIp: ip, targetMac: ZERO_MAC, targetIp: ip } });
    }
  }

  /** Nachbarn auch ohne ARP bekannt machen, z.B. den DHCP-Server aus seinem Ack. */
  learnNeighbor(ip: string, mac: string, iface: number) {
    this.#learn(ip, mac, iface);
  }

  // --- ARP -----------------------------------------------------------------

  #onArp(index: number, arp: ArpPacket) {
    const iface = this.interfaces().find((i) => i.index === index);
    if (!iface) return;
    const virtualMac = this.virtualMacFor(index, arp.targetIp);
    const forMe = parseIp(arp.targetIp) === iface.ip || this.answersArpFor(index, arp.targetIp) || !!virtualMac;
    // Wie RFC 826: Absender lernen, wenn die Anfrage uns gilt oder er schon bekannt ist.
    const key = this.#arpKey(arp.senderIp, index);
    if (forMe && arp.op === 'request') this.onUnaskedArp(arp.senderIp, arp.senderMac);
    if (this.ctx.device()?.arpGuard) {
      // ARP-Schutz: nur Antworten auf eigene Anfragen gelten, unverlangte Angaben nicht.
      const known = this.#arp.get(key);
      if (arp.op === 'reply' && this.#pending.has(key)) this.#learn(arp.senderIp, arp.senderMac, index);
      else if (known && known.mac !== arp.senderMac) this.onArpChange(arp.senderIp, known.mac, arp.senderMac, true);
    } else if (forMe || this.#arp.has(key)) this.#learn(arp.senderIp, arp.senderMac, index);
    if (arp.op === 'request' && forMe) {
      // VRRP-Master antworten für die virtuelle Adresse mit der virtuellen MAC (RFC 9568, 8.1.2).
      const replyMac = virtualMac ?? iface.mac;
      this.sendFrame(index, {
        src: replyMac,
        dst: arp.senderMac,
        payload: {
          kind: 'arp',
          op: 'reply',
          senderMac: replyMac,
          senderIp: arp.targetIp,
          targetMac: arp.senderMac,
          targetIp: arp.senderIp,
        },
      });
    }
  }

  /** ARP-Cache je VRF: Dieselbe Adresse kann in zwei VRFs zu verschiedenen Geräten gehören. */
  #arpKey(ip: string, index: number): string {
    const vrf = this.vrfOf(index);
    return vrf ? `${vrf}|${ip}` : ip;
  }

  /** Eine bekannte Adresse meldet sich mit anderer MAC (Hinweis für den Wächter). */
  protected onArpChange(_ip: string, _from: string, _to: string, _blocked: boolean) {}

  /** ARP-Angabe ohne eigene Anfrage (Hinweis für den Wächter). */
  protected onUnaskedArp(_ip: string, _mac: string) {}

  #learn(ip: string, mac: string, iface: number) {
    const key = this.#arpKey(ip, iface);
    const before = this.#arp.get(key);
    if (before && before.mac !== mac && before.expires > this.ctx.now) this.onArpChange(ip, before.mac, mac, false);
    this.#arp.set(key, { ip, mac, iface, expires: this.ctx.now + ARP_TTL });
    const pending = this.#pending.get(key);
    if (!pending) return;
    this.#pending.delete(key);
    for (const waiter of pending.waiters) waiter.onMac(mac);
  }

  /** Liefert die MAC zu einer IP, nötigenfalls per ARP-Anfrage. */
  #resolve(index: number, ip: number, waiter: Waiter) {
    // Punkt-zu-Punkt-Leitungen brauchen keine Adressauflösung.
    if (this.isSerial(index)) return waiter.onMac('');
    const key = this.#arpKey(formatIp(ip), index);
    const cached = this.#arp.get(key);
    if (cached && cached.expires > this.ctx.now) {
      waiter.onMac(cached.mac);
      return;
    }
    const pending = this.#pending.get(key);
    if (pending) {
      pending.waiters.push(waiter);
      return;
    }
    this.#pending.set(key, { iface: index, attempts: 1, waiters: [waiter] });
    this.#sendArpRequest(index, ip);
    const retry = () => {
      const current = this.#pending.get(key);
      if (!current) return;
      if (current.attempts >= ARP_ATTEMPTS) {
        this.#pending.delete(key);
        for (const w of current.waiters) w.onFail();
        return;
      }
      current.attempts++;
      this.#sendArpRequest(index, ip);
      this.ctx.schedule(ARP_TIMEOUT, retry);
    };
    this.ctx.schedule(ARP_TIMEOUT, retry);
  }

  #sendArpRequest(index: number, ip: number) {
    const iface = this.interfaces().find((i) => i.index === index);
    if (!iface) return;
    this.sendFrame(index, {
      src: iface.mac,
      dst: BROADCAST_MAC,
      payload: {
        kind: 'arp',
        op: 'request',
        senderMac: iface.mac,
        senderIp: formatIp(iface.ip),
        targetMac: ZERO_MAC,
        targetIp: formatIp(ip),
      },
    });
  }

  // --- IPv4 ----------------------------------------------------------------

  isOwn(ip: number): boolean {
    return isLoopback(ip) || this.interfaces().some((i) => i.ip === ip);
  }

  #onIp(index: number, packet: Ipv4Packet, srcMac: string) {
    const dst = parseIp(packet.dst);
    if (dst === null) return;
    const iface = this.interfaces().find((i) => i.index === index);
    // Multicast (224.0.0.0/4) wird nie weitergeleitet; Router nehmen OSPF/RIP-Gruppen an.
    if (dst >>> 28 === 0xe) {
      if (this.joinedGroup(packet.dst)) this.#deliver(packet, true, index, srcMac);
      return;
    }
    const broadcast = dst === LIMITED_BROADCAST || (iface !== undefined && dst === broadcastOf(iface.ip, iface.prefix));
    // Router-ACL «in»: vor NAT und Routing (Reihenfolge wie bei Cisco), Broadcasts gehen immer durch.
    if (this.forwarding && !broadcast && !this.aclAllows(index, 'in', packet)) return;
    if (this.forwarding && iface && this.intercept(iface, packet)) return;
    // NAT64: Antwort an die eigene Adresse, die zu einer übersetzten IPv6-Verbindung gehört.
    if (this.forwarding && iface && this.isOwn(dst) && this.nat64In(iface, packet)) return;
    // NAT: Antworten an die Internet-Adresse des Routers gehen an den internen Rechner weiter.
    const translated = this.forwarding && iface ? this.inbound(iface, packet) : null;
    if (translated && iface) this.#forward(iface, translated);
    else if (this.isOwn(dst) || broadcast) {
      // Endgerät mit Firewall: eingehende Pakete prüfen (Broadcasts und DHCP-Antworten sind immer erlaubt).
      const dhcpReply = packet.payload.kind === 'udp' && packet.payload.dstPort === DHCP_CLIENT_PORT;
      if (this.guardsSelf(packet.src) && !broadcast && !dhcpReply && !this.firewall.allows(packet, index)) return;
      // Router: Regeln, die ausdrücklich eine eigene Adresse nennen, gelten auch für Pakete an ihn selbst.
      if (!this.guardsSelf(packet.src) && !broadcast && !this.firewall.allowsLocal(packet, index)) return;
      if (!this.localAllowed(index, packet)) return;
      this.#deliver(packet, broadcast, index, srcMac);
    }
    else if (this.forwarding && iface) this.#forward(iface, packet);
  }

  /** DS-Lite (B4): IPv4-Paket in den IPv6-Tunnel geben statt weiterleiten. true = erledigt. */
  protected tunnelOut(_inIface: IfaceAddress, _packet: Ipv4Packet): boolean {
    return false;
  }

  /** VPN: Paket ins entfernte Netz verschlüsselt durch den Tunnel schicken. true = erledigt. */
  protected vpnRoute(_packet: Ipv4Packet): boolean {
    return false;
  }

  /** VPN: eigenes Paket (z.B. Ping-Antwort des Routers) ins entfernte Netz; true = erledigt. */
  protected vpnSend(_dst: string, _build: (src: string) => Ipv4Packet): boolean {
    return false;
  }

  /** Remote-Access-VPN-Client: eigenes Paket durch den Tunnel schicken; true = erledigt. */
  protected raClientSend(_dst: string, _payload: Ipv4Packet['payload'], _options: SendOptions): boolean {
    return false;
  }

  /** Aus einem Tunnel ausgepacktes Paket dem eigenen Stack zustellen (unabhängig von der Zieladresse). */
  protected deliverToSelf(packet: Ipv4Packet) {
    this.#deliver(packet, false, -1);
  }

  /** ESP-Pakete (IP-Protokoll 50) für Router mit VPN. */
  protected onEsp(_packet: Ipv4Packet, _esp: EspPacket) {}

  /** DS-Lite (AFTR): Antwort abfangen und zurück in den Tunnel geben. true = erledigt. */
  protected intercept(_iface: IfaceAddress, _packet: Ipv4Packet): boolean {
    return false;
  }

  /** NAT64 (RFC 6146): IPv6-Paket an 64:ff9b::v4 nach IPv4 übersetzen und senden. true = erledigt. */
  protected nat64Out(_packet: Ipv6Packet): boolean {
    return false;
  }

  /** NAT64: IPv4-Antwort an die eigene Adresse zurück nach IPv6 übersetzen. true = erledigt. */
  protected nat64In(_iface: IfaceAddress, _packet: Ipv4Packet): boolean {
    return false;
  }

  /**
   * Aus dem Tunnel ausgepacktes IPv4-Paket: zustellen oder weiterleiten, als
   * käme es über ein eigenes Interface mit der Tunneladresse `via` (RFC 6333:
   * B4 192.0.0.2, AFTR 192.0.0.1).
   */
  protected injectIpv4(packet: Ipv4Packet, via: string) {
    const dst = parseIp(packet.dst);
    if (dst === null) return;
    if (this.isOwn(dst)) return this.#deliver(packet, false, -1);
    this.#forward({ index: -1, mac: '', ip: parseIp(via) ?? 0, prefix: 29 }, packet);
  }

  /** Darf ein Paket an das Gerät selbst zugestellt werden (z.B. Zugriffsliste am VLAN-Interface)? */
  protected localAllowed(_index: number, _packet: Ipv4Packet): boolean {
    return true;
  }

  /** Eingehende Übersetzung (NAT) vor der Zustellung; null = nichts zu übersetzen. */
  protected inbound(_iface: IfaceAddress, _packet: Ipv4Packet): Ipv4Packet | null {
    return null;
  }

  /** Letzter Schritt vor dem Weiterleiten (NAT, Filter); null = verwerfen. */
  protected outbound(_inIface: IfaceAddress, _outIface: IfaceAddress, packet: Ipv4Packet): Ipv4Packet | null {
    return packet;
  }

  /** Weiterleiten wie ein Router: TTL senken, Route wählen, bei Problemen ICMP an den Absender. */
  #forward(inIface: IfaceAddress, packet: Ipv4Packet) {
    if (packet.ttl <= 1) {
      this.#icmpError(inIface, packet, 'timeExceeded');
      return;
    }
    // Firewall des Routers: weitergeleitete Pakete prüfen (nach DNAT, vor SNAT).
    if (!this.firewall.allows(packet, inIface.index)) return;
    // Flussdaten: zugelassenes, weitergeleitetes Paket am Eingangs-Anschluss erfassen.
    if (inIface.index >= 0 && this.ctx.device()?.flowExport) this.flowExporter.observe(inIface.index, packet, ipv4Bytes(packet));
    if (this.tunnelOut(inIface, { ...packet, ttl: packet.ttl - 1 })) return;
    if (this.vpnRoute({ ...packet, ttl: packet.ttl - 1 })) return;
    const dst = parseIp(packet.dst)!;
    // VRF: Das Paket bleibt in der Tabelle des Anschlusses, über den es kam.
    const matching = lookupRoutes(this.routesIn(this.vrfOf(inIface.index)), dst);
    // SD-WAN: Richtlinien lenken Standard-gebundenen Verkehr über einen bevorzugten Uplink;
    // sonst mehrere gleich gute Wege (ECMP) je Datenfluss nach dem Hash der Verbindung (RFC 2992).
    const sdwan = this.ctx.device()?.sdwan;
    const route = (sdwan?.length ? sdwanSteer(sdwan, matching, packet, (i) => this.ctx.isConnected(i)) : null)
      ?? pickPath(matching, flowHash(flowKey(packet.src, packet.dst, packet.payload)));
    const out = route && this.interfaces().find((i) => i.index === route.iface);
    if (!route || !out) {
      this.#icmpError(inIface, packet, 'destUnreachable', 'net');
      return;
    }
    const forwarded = this.outbound(inIface, out, { ...packet, ttl: packet.ttl - 1 });
    // Router-ACL «out»: nach der Adressübersetzung (NAT), wie bei Cisco.
    if (!forwarded || !this.aclAllows(out.index, 'out', forwarded)) return;
    this.#resolve(out.index, route.via ?? dst, {
      onMac: (mac) => this.sendFrame(out.index, { src: out.mac, dst: mac, payload: forwarded }),
      onFail: () => this.#icmpError(inIface, packet, 'destUnreachable', 'host'),
    });
  }

  /**
   * UDP an einen Port ohne Dienst: «Port unreachable» an den Absender (RFC 1122, 4.1.3.1; RFC 792 Code 3).
   * Nie auf Broadcasts (RFC 1122, 3.2.2). Über IPv6 als ICMPv6 Code 4 (RFC 4443).
   */
  protected portUnreachable(packet: Ipv4Packet, index: number) {
    const datagram = packet.payload;
    if (datagram.kind !== 'udp' || packet.dst === '255.255.255.255') return;
    if (parseIp6(packet.src) !== null) {
      this.v6.send(packet.src, { kind: 'icmpv6', type: 'destUnreachable', code: 'port', id: 0, seq: 0, size: 0, original: { src: packet.src, dst: packet.dst, id: datagram.srcPort, seq: datagram.dstPort } } as Ipv6Packet['payload']);
      return;
    }
    const from = this.interfaces().find((i) => i.index === index) ?? this.interfaces()[0];
    if (!from || !this.isOwn(parseIp(packet.dst) ?? 0)) return;
    const message: IcmpMessage = { kind: 'icmp', type: 'destUnreachable', code: 'port', id: 0, seq: 0, size: 0, original: { src: packet.src, dst: packet.dst, id: datagram.srcPort, seq: datagram.dstPort } };
    this.sendIp(packet.src, message, { src: packet.dst });
  }

  #icmpError(from: IfaceAddress, original: Ipv4Packet, type: 'destUnreachable' | 'timeExceeded', code?: 'net' | 'host') {
    const payload = original.payload;
    // Auf Fehlermeldungen antwortet man nie mit Fehlermeldungen (sonst Ping-Pong).
    if (payload.kind === 'icmp' && isIcmpError(payload)) return;
    const message: IcmpMessage = {
      kind: 'icmp',
      type,
      id: 0,
      seq: 0,
      size: 0,
      original: {
        src: original.src,
        dst: original.dst,
        id: payload.kind === 'icmp' ? payload.id : 0,
        seq: payload.kind === 'icmp' ? payload.seq : 0,
      },
      ...(code ? { code } : {}),
    };
    this.sendIp(original.src, message, { src: formatIp(from.ip), ...(this.vrfOf(from.index) ? { vrf: this.vrfOf(from.index) } : {}) });
  }

  #deliver(packet: Ipv4Packet, broadcast: boolean, index: number, srcMac = '') {
    const before = this.#replyVrf;
    this.#replyVrf = this.vrfOf(index);
    try {
      this.#dispatch(packet, broadcast, index, srcMac);
    } finally {
      this.#replyVrf = before;
    }
  }

  #dispatch(packet: Ipv4Packet, broadcast: boolean, index: number, srcMac: string) {
    const payload = packet.payload;
    if (payload.kind === 'ospf') {
      this.onOspf(packet, payload, index);
    } else if (payload.kind === 'vrrp') {
      this.onVrrp(packet, payload, index);
    } else if (payload.kind === 'udp') {
      if (this.#management(packet, payload, index)) return;
      this.onUdp(packet, payload, index, srcMac);
    } else if (payload.kind === 'tcp') {
      this.onTcp(packet, payload);
    } else if (payload.kind === 'esp') {
      this.onEsp(packet, payload);
    } else if (payload.type === 'echoRequest') {
      if (!broadcast) this.sendIp(packet.src, { ...payload, type: 'echoReply' }, { src: packet.dst });
    } else {
      this.onIcmp(packet);
    }
  }

  /** NTP, SNMP-Abfragen und TFTP: auf allen Geräten mit IP-Stack. true = erledigt. */
  #management(packet: Ipv4Packet, datagram: UdpDatagram, index: number): boolean {
    const kind = datagram.payload.kind;
    if (kind === 'ntp' && datagram.dstPort === NTP_PORT) {
      if (!this.clock.receive(packet, datagram)) this.portUnreachable(packet, index);
      return true;
    }
    if (kind === 'snmp' && datagram.dstPort === SNMP_PORT) {
      if (!this.snmp.receive(packet, datagram)) this.portUnreachable(packet, index);
      return true;
    }
    if (kind === 'tftp') {
      if (!this.tftp.receive(packet, datagram)) this.portUnreachable(packet, index);
      return true;
    }
    return false;
  }

  /** Netz geändert: SNMP meldet Anschlüsse, die aus- oder eingeschaltet wurden. */
  topologyChanged() {
    this.snmp.topologyChanged();
  }

  /** Uhr, SNMP und Verwaltungsdienste starten (wiederholbar). */
  protected bootManagement() {
    this.clock.boot();
    if (this.ctx.device()?.snmp) this.snmp.boot();
    if (this.ctx.device()?.flowExport) this.flowExporter.boot();
    if (this.ctx.device()?.slaProbes?.length) this.sla.boot();
    this.#startLldp();
  }

  /**
   * LLDP (IEEE 802.1AB): Mit `lldp run` stellt sich der Router alle 30 s an jedem verbundenen
   * Anschluss vor (Chassis, Port, Name, Verwaltungsadresse, Fähigkeit «Router») und sammelt die
   * Meldungen der Nachbarn in einer Tabelle (`show lldp neighbors`).
   */
  #startLldp() {
    const device = this.ctx.device();
    // Hier senden echte Router/Firewalls (Fähigkeit «Router») und Endgeräte/Stationen (Fähigkeit
    // «Station»). Switches und Access Points sprechen LLDP über den SwitchNode mit ihren Fähigkeiten.
    const isRouter = device?.type === 'router' || device?.type === 'firewall';
    const isStation = device?.type === 'pc' || device?.type === 'notebook' || device?.type === 'server' || device?.type === 'nas' || device?.type === 'smartphone';
    if (this.#lldpRunning || !device?.lldp || (!isRouter && !isStation)) return;
    const caps: LldpCapability[] = isRouter ? ['router'] : ['station'];
    this.#lldpRunning = true;
    const tick = () => {
      const device = this.ctx.device();
      if (!device?.lldp) {
        this.#lldpRunning = false;
        return;
      }
      const chassis = device.interfaces[0]?.mac;
      const mgmt = device.interfaces.find((i) => i.ip)?.ip;
      for (const iface of device.interfaces) {
        if (iface.shutdown || !this.ctx.isConnected(iface.index)) continue;
        this.ctx.transmit(iface.index, {
          src: iface.mac,
          dst: LLDP_MAC,
          payload: { kind: 'lldp', chassis: chassis ?? iface.mac, port: `Port ${iface.index + 1}`, ttl: LLDP_TTL, system: device.name, ...(mgmt ? { mgmt } : {}), caps },
        });
      }
      this.ctx.schedule(LLDP_TX_INTERVAL, tick);
    };
    this.ctx.schedule(0, tick);
  }

  /** OSPF-Pakete (IP-Protokoll 89) für Router. */
  protected onOspf(_packet: Ipv4Packet, _ospf: OspfPacket, _index: number) {}

  /** VRRP-Advertisements (IP-Protokoll 112) für Router und Layer-3-Switches. */
  protected onVrrp(_packet: Ipv4Packet, _vrrp: VrrpPacket, _index: number) {}

  /** Anwendungen hängen sich hier ein (Ping, Traceroute). */
  protected onIcmp(_packet: Ipv4Packet) {}

  /** UDP-Dienste hängen sich hier ein (DHCP, DNS). */
  protected onUdp(_packet: Ipv4Packet, _datagram: UdpDatagram, _index: number, _srcMac: string) {}

  /** TCP-Segmente gehen an den TCP-Stack des Endgeräts. */
  protected onTcp(_packet: Ipv4Packet, _segment: TcpSegment) {}

  /** Eigene Adresse, über die `remote` erreicht wird (oder null). */
  localIpFor(remote: string): string | null {
    const dst = parseIp(remote);
    if (dst === null) {
      // IPv6-Ziel: eigene IPv6-Adresse über die passende Route.
      const dst6 = parseIp6(remote);
      const local = dst6 === null || !this.v6.enabled() ? null : this.v6.localFor(dst6);
      return local === null ? null : formatIp6(local);
    }
    if (this.isOwn(dst)) return remote;
    const route = lookupRoute(this.routes(), dst);
    const iface = route && this.interfaces().find((i) => i.index === route.iface);
    return iface ? formatIp(iface.ip) : null;
  }

  /**
   * Sendet ein IP-Paket: Route suchen, nächsten Hop per ARP auflösen, Rahmen senden.
   * Fehler, die schon beim Absender auffallen, meldet `onError`.
   */
  sendIp(dstText: string, payload: Ipv4Packet['payload'], options: SendOptions = {}, onError?: (e: SendError) => void) {
    const dst = parseIp(dstText);
    if (dst === null) {
      // Anwendungen (DNS, TCP) sind adressunabhängig: IPv6-Ziele gehen über den IPv6-Stack.
      if ((payload.kind === 'udp' || payload.kind === 'tcp') && parseIp6(dstText) !== null && this.v6.enabled()) {
        // Eigene Verbindung merken, damit die Antworten durch die Firewall dürfen.
        const local = options.src ?? this.localIpFor(dstText);
        if (this.guardsSelf() && local) this.firewall.track({ kind: 'ipv4', src: local, dst: normalizeIp6(dstText) ?? dstText, ttl: 0, id: 0, payload });
        this.v6.send(dstText, payload, { ...(options.src ? { src: options.src } : {}), ...(options.ttl !== undefined ? { hopLimit: options.ttl } : {}) }, onError);
      } else if (parseIp6(dstText) !== null) onError?.('noRoute');
      return;
    }
    const build = (src: string): Ipv4Packet => {
      const packet: Ipv4Packet = { kind: 'ipv4', src: options.src ?? src, dst: dstText, ttl: options.ttl ?? DEFAULT_TTL, id: ++this.#ipId, ...(options.dscp ? { dscp: options.dscp } : {}), payload };
      // Endgerät mit Firewall: eigene Verbindungen merken, damit die Antworten herein dürfen.
      if (this.guardsSelf()) this.firewall.track(packet);
      return packet;
    };

    // Remote-Access-VPN-Client: eigenes Paket ins erreichbare Netz geht durch den Tunnel.
    if (!this.isOwn(dst) && this.raClientSend(dstText, payload, options)) return;

    if (this.forwarding && !this.isOwn(dst) && this.vpnSend(dstText, build)) return;

    // Eigene Adresse und Loopback verlassen das Gerät nicht.
    if (this.isOwn(dst)) {
      const packet = build(dstText);
      this.ctx.schedule(0, () => this.#deliver(packet, false, 0));
      return;
    }

    // Broadcast an alle im eigenen Netz, unabhängig von Routen.
    if (dst === LIMITED_BROADCAST) {
      const iface = this.interfaces()[0];
      if (!iface) return void onError?.('noRoute');
      this.sendFrame(iface.index, { src: iface.mac, dst: BROADCAST_MAC, payload: build(formatIp(iface.ip)) });
      return;
    }

    const route = pickPath(lookupRoutes(this.routesIn(options.vrf ?? this.#replyVrf), dst), flowHash(flowKey(options.src ?? '', dstText, payload)));
    const iface = route && this.interfaces().find((i) => i.index === route.iface);
    if (!route || !iface) {
      onError?.('noRoute');
      return;
    }
    const packet = build(formatIp(iface.ip));
    if (route.via === null && dst === broadcastOf(iface.ip, iface.prefix)) {
      this.sendFrame(iface.index, { src: iface.mac, dst: BROADCAST_MAC, payload: packet });
      return;
    }
    this.#resolve(iface.index, route.via ?? dst, {
      onMac: (mac) => this.sendFrame(iface.index, { src: iface.mac, dst: mac, payload: packet }),
      onFail: () => onError?.(route.via === null ? 'hostUnreachable' : 'gatewayUnreachable'),
    });
  }

  /** Sendet ohne eigene Adresse an alle (DHCP vor der Adressvergabe): Absender 0.0.0.0. */
  sendUnconfiguredBroadcast(index: number, payload: UdpDatagram, src = '0.0.0.0') {
    const mac = this.macOf(index);
    if (!mac) return;
    this.sendFrame(index, {
      src: mac,
      dst: BROADCAST_MAC,
      payload: { kind: 'ipv4', src, dst: '255.255.255.255', ttl: DEFAULT_TTL, id: ++this.#ipId, payload },
    });
  }
}

/** DS-Lite: «192.168.1.10@2001:db8::2» → innere IPv4-Adresse und IPv6-Adresse des B4. */
export function splitTunnel(inside: string): [string, string] {
  const at = inside.indexOf('@');
  return at < 0 ? [inside, ''] : [inside.slice(0, at), inside.slice(at + 1)];
}

export const NAT_TIMEOUT = 300_000;
export const NAT_PORT_START = 50_000;

export interface NatEntry {
  protocol: 'tcp' | 'udp' | 'icmp';
  inside: string;
  insidePort: number;
  outside: string;
  outsidePort: number;
  /** Durch eine Portweiterleitung entstanden statt durch ausgehenden Verkehr. */
  forwarded: boolean;
  expires: number;
  /** Art der Übersetzung: PAT (viele intern → eine Adresse), statisch 1:1, Portweiterleitung, CGNAT beim Provider. */
  kind?: 'pat' | 'static' | 'snat' | 'dnat' | 'cgnat';
}

type Flow = { protocol: NatEntry['protocol']; port: number };

/** Port bzw. ICMP-Kennung, die NAT umschreibt; `side` = Quelle oder Ziel. */
function flowOf(payload: Ipv4Packet['payload'], side: 'src' | 'dst'): Flow | null {
  if (payload.kind === 'tcp' || payload.kind === 'udp') {
    return { protocol: payload.kind, port: side === 'src' ? payload.srcPort : payload.dstPort };
  }
  if (payload.kind === 'icmp' && (payload.type === 'echoRequest' || payload.type === 'echoReply')) return { protocol: 'icmp', port: payload.id };
  return null;
}

function withFlowPort(payload: Ipv4Packet['payload'], side: 'src' | 'dst', port: number): Ipv4Packet['payload'] {
  if (payload.kind === 'tcp' || payload.kind === 'udp') return side === 'src' ? { ...payload, srcPort: port } : { ...payload, dstPort: port };
  if (payload.kind === 'icmp') return { ...payload, id: port };
  return payload;
}

/**
 * Übersetzungstabelle für PAT (NAPT): viele interne Adressen teilen sich eine
 * äussere; unterschieden wird über den Port. Router (NAT) und Provider (CGNAT)
 * verwenden dieselbe Tabelle.
 */
export class PatTable {
  #byInside = new Map<string, NatEntry>();
  #byOutside = new Map<string, NatEntry>();
  #nextPort = NAT_PORT_START;

  constructor(
    private readonly ctx: NodeContext,
    /** «dslite»: CGNAT im AFTR; `inside` ist dann «innere Adresse@IPv6 des B4». */
    private readonly kind: 'pat' | 'cgnat' | 'dslite',
  ) {}

  entries(): NatEntry[] {
    const now = this.ctx.now;
    return [...this.#byOutside.values()].filter((e) => e.expires > now).sort((a, b) => a.outsidePort - b.outsidePort);
  }

  remember(entry: NatEntry) {
    this.#byInside.set(`${entry.protocol}:${entry.inside}:${entry.insidePort}`, entry);
    this.#byOutside.set(`${entry.protocol}:${entry.outside}:${entry.outsidePort}`, entry);
  }

  /** Ausgehend: Absender wird `outside`, der Port eine freie Nummer. */
  outbound(packet: Ipv4Packet, outside: string): Ipv4Packet {
    const flow = flowOf(packet.payload, 'src');
    if (!flow) return { ...packet, src: outside };
    const now = this.ctx.now;
    let entry = this.#byInside.get(`${flow.protocol}:${packet.src}:${flow.port}`);
    if (!entry || entry.expires <= now || entry.outside !== outside) {
      entry = { protocol: flow.protocol, inside: packet.src, insidePort: flow.port, outside, outsidePort: this.#nextPort++, forwarded: false, expires: 0, kind: this.kind === 'dslite' ? 'cgnat' : this.kind };
      this.remember(entry);
      if (this.kind === 'dslite') {
        const [inside, b4] = splitTunnel(entry.inside);
        this.ctx.print('dslite.new', { protocol: flow.protocol.toUpperCase(), inside: `${inside}:${entry.insidePort}`, b4, outside: `${outside}:${entry.outsidePort}` });
      } else {
        // ICMP kennt keine Ports: NAT unterscheidet Pings an der Echo-Kennung (RFC 5508).
        const at = (ip: string, port: number) => (flow.protocol === 'icmp' ? `${ip} (ID ${port})` : `${ip}:${port}`);
        this.ctx.print(this.kind === 'cgnat' ? 'cgnat.new' : 'nat.new', {
          protocol: flow.protocol.toUpperCase(),
          inside: at(entry.inside, entry.insidePort),
          outside: at(outside, entry.outsidePort),
        });
      }
    }
    entry.expires = now + NAT_TIMEOUT;
    return { ...packet, src: outside, payload: withFlowPort(packet.payload, 'src', entry.outsidePort) };
  }

  /** Eingehend an `outside`: bekannte Verbindung → interne Adresse, sonst null. */
  inbound(packet: Ipv4Packet): Ipv4Packet | null {
    const icmp = packet.payload;
    // ICMP-Fehlermeldung (z.B. Time Exceeded bei traceroute) zu einem übersetzten Ping: Ziel und das
    // eingebettete Paket zurückübersetzen, sonst erreicht sie den Absender nie (RFC 5508, Abschnitt 4).
    if (icmp.kind === 'icmp' && isIcmpError(icmp) && icmp.original) {
      const o = icmp.original;
      if (o.src !== packet.dst) return null;
      const entry = this.#byOutside.get(`icmp:${o.src}:${o.id}`);
      if (!entry || entry.expires <= this.ctx.now) return null;
      return { ...packet, dst: entry.inside, payload: { ...icmp, original: { ...o, src: entry.inside, id: entry.insidePort } } };
    }
    const flow = flowOf(packet.payload, 'dst');
    if (!flow) return null;
    const entry = this.#byOutside.get(`${flow.protocol}:${packet.dst}:${flow.port}`);
    if (!entry || entry.expires <= this.ctx.now) return null;
    entry.expires = this.ctx.now + NAT_TIMEOUT;
    return { ...packet, dst: entry.inside, payload: withFlowPort(packet.payload, 'dst', entry.insidePort) };
  }

  /**
   * Antwort einer übersetzten Verbindung (statisches SNAT/DNAT, Portweiterleitung):
   * Absender wird wieder die äussere Adresse. PAT-Einträge gehen über `outbound`.
   */
  reverse(packet: Ipv4Packet): Ipv4Packet | null {
    const flow = flowOf(packet.payload, 'src');
    if (!flow) return null;
    const entry = this.#byInside.get(`${flow.protocol}:${packet.src}:${flow.port}`);
    if (!entry || entry.expires <= this.ctx.now || entry.kind === 'pat' || entry.kind === 'cgnat') return null;
    entry.expires = this.ctx.now + NAT_TIMEOUT;
    return { ...packet, src: entry.outside, payload: withFlowPort(packet.payload, 'src', entry.outsidePort) };
  }

  /** Verbindung merken, ohne Port zu ändern (statisches SNAT/DNAT). */
  track(kind: 'snat' | 'dnat', protocol: NatEntry['protocol'], inside: string, outside: string, port: number): boolean {
    const existing = this.#byInside.get(`${protocol}:${inside}:${port}`);
    if (existing && existing.outside === outside && existing.expires > this.ctx.now) {
      existing.expires = this.ctx.now + NAT_TIMEOUT;
      return false;
    }
    this.remember({ protocol, inside, insidePort: port, outside, outsidePort: port, forwarded: kind === 'dnat', expires: this.ctx.now + NAT_TIMEOUT, kind });
    return true;
  }

  lookupOutside(protocol: NatEntry['protocol'], outside: string, port: number): NatEntry | undefined {
    const entry = this.#byOutside.get(`${protocol}:${outside}:${port}`);
    return entry && entry.expires > this.ctx.now ? entry : undefined;
  }
}

/**
 * Gemeinsame Basis von Routern und Provider: leitet weiter und spricht
 * dynamische Routingprotokolle (OSPF, RIP, BGP). Deren Routen ergänzen die
 * direkt verbundenen Netze und statischen Routen; bei gleichem Präfix
 * entscheidet die administrative Distanz.
 */
export class ForwardingNode extends IpNode {
  protected override readonly forwarding: boolean = true;
  readonly tcp: TcpStack;
  protected override tcpStack(): TcpStack {
    return this.tcp;
  }
  readonly ospf: Ospf;
  readonly rip: Rip;
  readonly ospf6: Ospf6;
  readonly ripng: Ripng;
  readonly bgp: Bgp;
  /** Redundantes Gateway (VRRP, RFC 9568). */
  readonly vrrp: Vrrp;
  /** Streaming-Telemetrie (gNMI-vereinfacht): schickt den Zustand periodisch an den Collector. */
  readonly telemetryAgent: TelemetryAgent;
  #version = 0;
  #cache: { device: Device | undefined; topology: Topology; version: number; routes: Route[] } | null = null;

  /** Routen-Cache verwerfen, wenn sich etwas ausserhalb von Topologie und Gerät ändert (z.B. eine DHCP-Lease am WAN). */
  protected invalidateRoutes() {
    this.#version++;
  }

  constructor(ctx: NodeContext) {
    super(ctx);
    this.tcp = new TcpStack(this, deviceSeq(ctx.device()?.id ?? 'd0'));
    const host: RoutingHost = {
      ctx,
      tcp: this.tcp,
      device: () => this.routingDevice(),
      // Routingprotokolle laufen nur in der globalen Tabelle; Anschlüsse in einer VRF nehmen nicht teil.
      interfaces: () => this.interfaces().filter((i) => !this.vrfOf(i.index)),
      routesExcept: (kind) => this.#combine(kind),
      sendMulticast: (index, group, payload) => this.sendMulticast(index, group, payload),
      sendIp: (dst, payload, options, onError) => this.sendIp(dst, payload, options, onError),
      ifaceUp: (index) => this.ifaceUp(index),
      routesChanged: () => {
        this.#version++;
      },
    };
    this.ospf = new Ospf(host);
    this.rip = new Rip(host);
    const host6: Routing6Host = {
      ctx,
      v6: this.v6,
      device: () => this.routingDevice(),
      ipv4Interfaces: () => (this.ipv4On() ? this.interfaces() : []),
      ifaceUp: (index) => this.ifaceUp(index),
      sources6: (source) => this.#sources6(source),
      routesChanged: () => {
        this.#version++;
      },
    };
    this.ospf6 = new Ospf6(host6);
    this.ripng = new Ripng(host6);
    this.bgp = new Bgp(host);
    this.vrrp = new Vrrp({
      ctx,
      device: () => ctx.device(),
      interfaces: () => this.interfaces(),
      ifaceUp: (index) => this.ifaceUp(index),
      sendFrame: (index, frame) => this.sendFrame(index, frame),
      syslog: (severity, msgid, text, params) => this.syslog(severity, msgid, text, params),
    });
    this.telemetryAgent = new TelemetryAgent({
      ctx,
      tcp: this.tcp,
      device: () => ctx.device(),
      families: () => {
        const d = ctx.device();
        return d ? deviceMetricFamilies(d, ctx) : [];
      },
    });
  }

  protected override virtualMacFor(index: number, ip: string): string | undefined {
    return this.vrrp.arpMac(index, ip);
  }

  override acceptsVirtualMac(index: number, mac: string): boolean {
    return this.vrrp.ownsMac(index, mac);
  }

  /** Besitzer der virtuellen Adresse oder Master mit Accept Mode: Pakete an die virtuelle Adresse gehören dem Gerät. */
  override isOwn(ip: number): boolean {
    return super.isOwn(ip) || this.vrrp.accepts(ip);
  }

  /** Pakete an eine virtuelle Adresse ohne Accept Mode verwerfen statt weiterleiten (RFC 9568). */
  protected override intercept(_iface: IfaceAddress, packet: Ipv4Packet): boolean {
    return this.vrrp.discards(packet.dst);
  }

  protected override onVrrp(packet: Ipv4Packet, vrrp: VrrpPacket, index: number) {
    this.vrrp.receive(packet, vrrp, index);
  }

  /** Physische Verbindung eines logischen Interfaces; VLAN-Interfaces (SVI) gelten als verbunden. */
  ifaceUp(index: number): boolean {
    const ref = decodeIface(index);
    return ref.kind === 'svi' || ref.kind === 'loopback' ? true : this.ctx.isConnected(ref.port);
  }

  protected override linkUp6(index: number): boolean {
    return this.ifaceUp(index);
  }

  boot() {
    this.bootManagement();
    this.ospf.boot();
    this.rip.boot();
    this.ospf6.boot();
    this.ripng.boot();
    this.bgp.boot();
    this.v6.boot();
    this.vrrp.boot();
    if (this.ctx.device()?.telemetry) this.telemetryAgent.boot();
  }

  /**
   * Gerät, wie es die Routingprotokolle sehen: Bei Routing-Art «auto» oder
   * «static» ruhen OSPF, RIP und BGP (ihre Einstellungen bleiben erhalten).
   */
  protected routingDevice(): Device | undefined {
    const device = this.ctx.device();
    if (!device || (!device.ospf && !device.rip && !device.bgp && !device.ospf6 && !device.ripng) || routingModeOf(device) === 'dynamic') return device;
    let quiet = QUIET.get(device);
    if (!quiet) {
      const { ospf: _o, rip: _r, bgp: _b, ospf6: _o6, ripng: _r6, ...rest } = device;
      quiet = rest;
      QUIET.set(device, quiet);
    }
    return quiet;
  }

  #combine(except: 'ospf' | 'rip' | 'bgp' | null): Route[] {
    // Statische Routen über einen Anschluss ohne Verbindung gelten nicht (RFC 1812, 5.2.4: nur Wege über
    // funktionierende Anschlüsse); so springt eine Reserve-Route mit grösserer Distanz ein.
    const routes = super.routes().filter((r) => r.kind !== 'static' || this.ifaceUp(r.iface));
    const device = this.ctx.device();
    if (device && routingModeOf(device) === 'auto') {
      routes.push(...autoRoutes(this.ctx.topology(), device.id));
      return routes;
    }
    if (except !== 'ospf') routes.push(...this.ospf.routes());
    if (except !== 'rip') routes.push(...this.rip.routes());
    if (except !== 'bgp') routes.push(...this.bgp.routes());
    return routes;
  }

  override routes(): Route[] {
    const device = this.ctx.device();
    const topology = this.ctx.topology();
    if (this.#cache && this.#cache.device === device && this.#cache.topology === topology && this.#cache.version === this.#version) return this.#cache.routes;
    const routes = this.#combine(null);
    this.#cache = { device, topology, version: this.#version, routes };
    return routes;
  }

  protected override joinedGroup(group: string): boolean {
    const device = this.routingDevice();
    return (group === OSPF_ALL_ROUTERS && !!device?.ospf) || (group === RIP_MULTICAST && !!device?.rip) || (group === VRRP_MULTICAST && this.vrrp.active());
  }

  protected override onOspf(packet: Ipv4Packet, ospf: OspfPacket, index: number) {
    this.ospf.receive(packet, ospf, index);
  }

  protected override groups6(index: number): string[] {
    const device = this.routingDevice();
    const groups: string[] = [];
    if (device?.ospf6?.interfaces.some((e) => e.iface === index)) groups.push(OSPF6_ALL_ROUTERS);
    if (device?.ripng?.interfaces.includes(index)) groups.push(RIPNG_MULTICAST);
    return groups;
  }

  protected override onOspf6(packet: Ipv6Packet, ospf: OspfPacket, index: number) {
    this.ospf6.receive(packet, ospf, index);
  }

  protected override onUdp6(packet: Ipv6Packet, datagram: UdpDatagram, index: number) {
    if (datagram.payload.kind === 'ripng' && datagram.dstPort === RIPNG_PORT) this.ripng.receive(packet, datagram.payload, index);
  }

  protected override dynamicRoutes6(): Route6[] {
    return [...this.ospf6.routes(), ...this.ripng.routes()];
  }

  /** IPv6-Routen einer Quelle (für die Redistribution in OSPFv3 und RIPng). */
  #sources6(source: Source6): { network: bigint; prefix: number; iface: number }[] {
    if (source === 'ospf') return this.ospf6.routes();
    if (source === 'rip') return this.ripng.routes();
    if (source === 'connected') return this.v6.routes().filter((r) => r.kind === 'connected');
    return this.v6.routes().filter((r) => r.kind === 'static' || r.kind === 'default');
  }

  protected override onUdp(packet: Ipv4Packet, datagram: UdpDatagram, index: number, _srcMac: string) {
    if (datagram.payload.kind === 'rip' && datagram.dstPort === RIP_PORT) this.rip.receive(packet, datagram.payload, index);
  }

  protected override onTcp(packet: Ipv4Packet, segment: TcpSegment) {
    // BGP (eingehend) sowie die Antworten des Telemetrie-Collectors (gNMI, Port 57400) an den eigenen Stack geben.
    if (segment.dstPort === BGP_PORT || segment.srcPort === BGP_PORT || segment.srcPort === TELEMETRY_PORT || segment.dstPort === TELEMETRY_PORT) this.tcp.receive(packet.src, packet.dst, segment);
  }

  override state(): object {
    const device = this.routingDevice();
    return {
      ...super.state(),
      routes: this.routes(),
      ...(this.vrrp.active() ? { vrrp: this.vrrp.state() } : {}),
      ...(device?.ospf ? { ospf: this.ospf.state() } : {}),
      ...(device?.ospf6 ? { ospf6: this.ospf6.state() } : {}),
      ...(device?.bgp ? { bgp: this.bgp.peers() } : {}),
      ...(this.ctx.device()?.telemetry ? { telemetry: this.telemetryAgent.state() } : {}),
    };
  }
}

/** Geräte ohne ruhende Protokolle, je Konfiguration nur einmal erzeugt. */
const QUIET = new WeakMap<Device, Device>();

/** Vermittlungsrechner: leitet weiter, kann als DHCP-Relay arbeiten und Adressen übersetzen (NAT). */
export class RouterNode extends ForwardingNode {
  readonly nat: PatTable;
  readonly nat64: Nat64Table;

  #ping: IcmpApp | null = null;
  #pingId = 0x4000;
  readonly ppp: PppLinks;

  /** Site-to-Site-VPN (IPsec). */
  readonly vpn: Vpn;
  readonly raServer: RaVpnServer;
  readonly wgServer: WgServer;

  /** DHCP-Server aus den Pools («ip dhcp pool»). */
  readonly pools: DhcpServer;

  /** Zufallsstrom-Startwert für die DHCP-Clients (deterministisch je Gerät). */
  #seq = 0;
  /** DHCP-Clients je Anschluss mit `dhcp` (z.B. der Aussenanschluss am Provider). */
  readonly #dhcpClients = new Map<number, DhcpClient>();

  /** DNS-Weiterleiter (Proxy): beantwortet Anfragen an den Router, indem er sie an `dnsForwarder` weiterreicht. */
  readonly #dnsProxy: DnsServer = new DnsServer({
    ctx: this.ctx,
    dnsServer: () => undefined,
    sendIp: (dst, payload, options, onError) => this.sendIp(dst, payload, options, onError),
    dnsConfig: () => {
      const forwarder = this.ctx.device()?.dnsForwarder;
      return forwarder ? { records: [], forwarder } : undefined;
    },
  });

  /** Adapter, über den ein DHCP-Client Rahmen am richtigen Anschluss sendet. */
  #dhcpHost(): DhcpHost {
    const self = this;
    return {
      get ctx() {
        return self.ctx;
      },
      interfaces: () => self.interfaces(),
      sendIp: (dst, payload, options) => self.sendIp(dst, payload, options),
      sendUnconfiguredBroadcast: (index, payload) => self.sendUnconfiguredBroadcast(index, payload),
      broadcastOn: (index, payload, src) => self.sendUnconfiguredBroadcast(index, payload, src),
    };
  }

  /**
   * Pools: Anfragen direkt am Interface bedient der Pool im Netz dieses Interfaces,
   * weitergeleitete (giaddr) der Pool im Netz des Relays. Absender ist die Interface-Adresse.
   */
  #poolServer(ctx: NodeContext): DhcpServer {
    const self = this;
    const host: DhcpHost = {
      get ctx() {
        return ctx;
      },
      interfaces: () => self.interfaces(),
      sendIp: (dst, payload) => self.sendIp(dst, payload),
      sendUnconfiguredBroadcast: (index, payload) => self.sendUnconfiguredBroadcast(index, payload),
      broadcastOn: (index, payload, src) => self.sendUnconfiguredBroadcast(index, payload, src),
    };
    return new DhcpServer(host, {
      resolve: (packet, msg, index) => {
        const device = ctx.device();
        if (!device?.dhcpPools?.length) return null;
        const all = self.interfaces();
        const own = msg.giaddr ? (all.find((i) => formatIp(i.ip) === packet.dst) ?? all.find((i) => i.index === index)) : all.find((i) => i.index === index);
        if (!own) return null;
        const client = msg.giaddr ? parseIp(msg.giaddr) : own.ip;
        if (client === null) return null;
        const found = poolScopeFor(device, client, all.map((i) => i.ip));
        if (!found) {
          if (msg.giaddr) ctx.print('dhcpServer.noScope', { relay: msg.giaddr });
          return null;
        }
        return { scope: found.scope, own, leaseTime: found.leaseTime };
      },
    });
  }

  constructor(ctx: NodeContext) {
    super(ctx);
    const seq = deviceSeq(ctx.device()?.id ?? 'd0');
    this.#seq = seq;
    this.nat = new PatTable(ctx, 'pat');
    this.nat64 = new Nat64Table(ctx);
    this.vpn = new Vpn(
      {
        ctx,
        device: () => ctx.device(),
        sendIp: (dst, payload, options, onError) => this.sendIp(dst, payload, options, onError),
        // Fehlermeldungen (z.B. «TTL abgelaufen») tragen die Router-Adresse im eigenen VPN-Netz.
        inject: (packet, local) => this.injectIpv4(packet, this.interfaces().map((i) => formatIp(i.ip)).find((ip) => matchesAddress(local, ip)) ?? '0.0.0.0'),
      },
      seq,
    );
    const raHost = { ctx, device: () => ctx.device(), sendIp: (dst: string, payload: Ipv4Packet['payload'], options?: { src?: string }) => this.sendIp(dst, payload, options) };
    const localIn = (network: string) => this.interfaces().map((i) => formatIp(i.ip)).find((ip) => matchesAddress(network, ip));
    this.raServer = new RaVpnServer(raHost, seq, (packet, via) => this.injectIpv4(packet, via), localIn);
    this.wgServer = new WgServer(raHost, (packet, via) => this.injectIpv4(packet, via), localIn);
    startSshServer(this, ctx);
    startNetconfServer(this, ctx);
    this.pools = this.#poolServer(ctx);
    this.ppp = new PppLinks(
      ctx,
      (port, control) => this.sendFrame(port, { src: '', dst: '', payload: control }),
      (port) => ctx.device()?.interfaces[port]?.ip,
      seq,
    );
  }

  override boot() {
    this.start();
    super.boot();
  }

  /** Beim Start und nach Änderungen: PPP-Leitungen aushandeln bzw. zurücksetzen, DHCP-Clients starten. */
  start() {
    for (const port of this.ctx.device()?.interfaces ?? []) {
      if (!port.serial || port.encapsulation !== 'ppp') continue;
      if (this.ctx.isConnected(port.index)) this.ppp.start(port.index);
      else this.ppp.reset(port.index);
    }
    this.#startDhcpClients();
  }

  /** Anschlüsse mit `dhcp` beziehen ihre Adresse per DHCP-Client; an anderen Anschlüssen fällt der Client weg. */
  #startDhcpClients() {
    const device = this.ctx.device();
    const host = this.#dhcpHost();
    for (const port of device?.interfaces ?? []) {
      const wants = !!port.dhcp && this.ctx.isConnected(port.index);
      if (wants && !this.#dhcpClients.has(port.index)) {
        const client = new DhcpClient(host, this.#seq + port.index + 1, port.index, () => this.invalidateRoutes());
        this.#dhcpClients.set(port.index, client);
        client.start();
      } else if (!wants && this.#dhcpClients.has(port.index)) {
        this.#dhcpClients.delete(port.index);
      }
    }
  }

  /** Anschlüsse mit `dhcp` bekommen Adresse, Maske, Gateway und DNS aus ihrer Lease (oder gar keine Adresse, solange keine Lease da ist). Das Gateway wird zur Default-Route (0.0.0.0/0). */
  protected override effectiveDevice(): Device | undefined {
    const device = this.ctx.device();
    if (!device || this.#dhcpClients.size === 0) return device;
    let dns = device.dns;
    const extraRoutes: StaticRoute[] = [];
    const interfaces = device.interfaces.map((i) => {
      if (!i.dhcp) return i;
      const lease = this.#dhcpClients.get(i.index)?.lease;
      if (!lease) {
        const { ip: _ip, mask: _m, ...rest } = i;
        return rest;
      }
      if (lease.dns) dns = lease.dns;
      // Der Router nutzt statische Routen; das Gateway aus der Lease wird eine Default-Route über diesen Anschluss.
      if (lease.gateway) extraRoutes.push({ network: '0.0.0.0', mask: '0.0.0.0', gateway: lease.gateway, iface: i.index });
      return { ...i, ip: lease.ip, mask: lease.mask };
    });
    const routes = extraRoutes.length ? [...(device.routes ?? []), ...extraRoutes] : device.routes;
    return { ...device, interfaces, ...(routes ? { routes } : {}), ...(dns ? { dns } : {}) };
  }

  protected override serialOpen(index: number): boolean {
    const port = this.ctx.device()?.interfaces[index];
    return port?.encapsulation !== 'ppp' || this.ppp.isOpen(index);
  }

  protected override onPpp(index: number, control: PppControl) {
    if (this.ctx.device()?.interfaces[index]?.encapsulation === 'ppp') this.ppp.receive(index, control);
  }

  protected override vpnRoute(packet: Ipv4Packet): boolean {
    // Antwortverkehr an einen eingewählten Remote-Access-Client (IKEv2 oder WireGuard) zuerst, dann Site-to-Site.
    return this.raServer.route(packet) || this.wgServer.route(packet) || this.vpn.route(packet);
  }

  /** Eigene Pakete ins entfernte Netz: Absender ist die Router-Adresse im eigenen VPN-Netz. */
  protected override vpnSend(dst: string, build: (src: string) => Ipv4Packet): boolean {
    const tunnel = this.ctx.device()?.vpn?.find((t) => matchesAddress(t.remote, dst));
    if (!tunnel) return false;
    const own = this.interfaces().find((i) => matchesAddress(tunnel.local, formatIp(i.ip)));
    if (!own) return false;
    return this.vpn.route(build(formatIp(own.ip)));
  }

  protected override onEsp(packet: Ipv4Packet, esp: EspPacket) {
    if (this.raServer.onEsp(packet, esp)) return;
    this.vpn.onEsp(packet, esp);
  }

  vpnState(): VpnState[] {
    return this.vpn.state();
  }

  /** Weg der Echo-Anfragen: IPv6-Stack, VRF-Tabelle oder normal; optional mit fester Absenderadresse. */
  #icmpVia(target: string, vrf?: string, source?: string): IcmpHost {
    // IPv6-Ziel: Echo als ICMPv6 über den IPv6-Stack.
    if (parseIp(target) === null && parseIp6(target) !== null) {
      return {
        ctx: this.ctx,
        sendIp: (dst, payload, options, onError) => {
          if (payload.kind === 'icmp') this.v6.send(dst, { ...payload, kind: 'icmpv6' }, { ...(options?.ttl !== undefined ? { hopLimit: options.ttl } : {}), ...(source ? { src: source } : {}) }, onError);
        },
      };
    }
    if (!vrf && !source) return this;
    return { ctx: this.ctx, sendIp: (dst, payload, options, onError) => this.sendIp(dst, payload, { ...options, ...(vrf ? { vrf } : {}), ...(source ? { src: source } : {}) }, onError) };
  }

  /**
   * «ping» aus der Befehlszeile des Routers; mit VRF über deren Tabelle. Optionen wie bei Cisco IOS:
   * «repeat n» (Anzahl) und «source» (Absenderadresse, eine eigene Adresse des Routers).
   */
  ping(target: string, vrf?: string, options: { count?: number; source?: string } = {}) {
    this.#ping?.cancel();
    this.#trace?.cancel();
    const v6 = parseIp(target) === null && parseIp6(target) !== null;
    const run = new PingRun(this.#icmpVia(target, vrf, options.source), v6 ? (normalizeIp6(target) ?? target) : target, ++this.#pingId, '', undefined, options.count !== undefined ? { count: options.count } : {});
    this.#ping = run;
    run.start();
  }

  /** «traceroute» aus der Befehlszeile: Echo-Anfragen mit steigender TTL; Router auf dem Weg antworten mit ICMP Time Exceeded (RFC 792). */
  traceroute(target: string, vrf?: string) {
    this.#ping?.cancel();
    this.#trace?.cancel();
    const v6 = parseIp(target) === null && parseIp6(target) !== null;
    const run = new TracerouteRun(this.#icmpVia(target, vrf), v6 ? (normalizeIp6(target) ?? target) : target, ++this.#pingId);
    this.#trace = run;
    run.start();
  }

  #trace: TracerouteRun | null = null;

  protected override onIcmp(packet: Ipv4Packet) {
    this.#ping?.onIcmp(packet);
    this.#trace?.onIcmp(packet);
    this.sla.onIcmp(packet);
  }

  protected override onIcmp6(packet: Ipv6Packet) {
    const view = icmpView(packet);
    if (view) this.#ping?.onIcmp(view);
    if (view) this.#trace?.onIcmp(view);
  }

  /** Verwaltung per SSH (22), NETCONF (830) und RESTCONF (443, nur wenn eingeschaltet) sowie BGP (179); alles andere an den Router selbst verwirft er still, wie Heimrouter. */
  protected override onTcp(packet: Ipv4Packet, segment: TcpSegment) {
    // 443 (RESTCONF) nur weiterleiten, wenn der Dienst läuft – sonst bleibt der Port wie bei einem Heimrouter still gefiltert (keine HTTPS-Antwort von aussen).
    if (segment.dstPort === SSH_PORT || segment.dstPort === NETCONF_PORT || (segment.dstPort === RESTCONF_PORT && this.ctx.device()?.restconf)) this.tcp.receive(packet.src, packet.dst, segment);
    else super.onTcp(packet, segment);
  }

  #isNat(index: number) {
    return !!this.ctx.device()?.interfaces[index]?.nat;
  }

  natEntries(): NatEntry[] {
    const statics: NatEntry[] = (this.ctx.device()?.staticNat ?? []).filter((r) => !r.kind).map((r) => ({
      protocol: 'icmp',
      inside: r.inside,
      insidePort: 0,
      outside: r.outside,
      outsidePort: 0,
      forwarded: false,
      expires: Number.POSITIVE_INFINITY,
      kind: 'static',
    }));
    return [...statics, ...this.nat.entries()];
  }

  /** Statische Regel für eine Adresse; `kinds`: welche Arten in Frage kommen (undefined = 1:1). */
  #staticFor(field: 'inside' | 'outside', ip: string, kinds: (StaticNat['kind'])[]) {
    return this.ctx.device()?.staticNat?.find((r) => r[field] === ip && kinds.includes(r.kind));
  }

  /** NAT64 (RFC 6146): IPv6-Paket an 64:ff9b::v4 nach IPv4 übersetzen und selbst versenden. */
  protected override nat64Out(packet: Ipv6Packet): boolean {
    if (!this.ctx.device()?.nat64) return false;
    const dst6 = parseIp6(packet.dst);
    if (dst6 === null) return false;
    const embedded = nat64Embedded(dst6);
    if (embedded === null) return false;
    const pool = this.localIpFor(formatIp(embedded));
    if (pool === null) return false;
    const v4 = this.nat64.translateOut(packet, pool);
    if (!v4) return false;
    this.sendIp(v4.dst, v4.payload, { src: pool });
    return true;
  }

  /** NAT64: IPv4-Antwort an die eigene Adresse zurück nach IPv6 übersetzen und zustellen. */
  protected override nat64In(_iface: IfaceAddress, packet: Ipv4Packet): boolean {
    if (!this.ctx.device()?.nat64) return false;
    const v6 = this.nat64.translateIn(packet);
    if (!v6) return false;
    this.v6.send(v6.dst, v6.payload, { src: v6.src });
    return true;
  }

  /** Proxy-ARP: Der Router antwortet für die öffentlichen Adressen des statischen NAT (alle Arten). */
  protected override answersArpFor(index: number, ip: string): boolean {
    return this.#isNat(index) && !!this.#staticFor('outside', ip, [undefined, 'snat', 'dnat']);
  }

  /**
   * Ausgehend ins Internet (SNAT, Quelladresse ersetzen):
   *  - 1:1-NAT ersetzt nur die Adresse,
   *  - Antworten auf DNAT/Portweiterleitung gehen mit der äusseren Adresse hinaus,
   *  - statisches SNAT ersetzt die Adresse und merkt sich die Verbindung,
   *  - sonst teilen sich alle die Router-Adresse (PAT, Masquerading).
   */
  protected override outbound(inIface: IfaceAddress, outIface: IfaceAddress, packet: Ipv4Packet): Ipv4Packet | null {
    const out = this.#natOutbound(inIface, outIface, packet);
    return out && out.src !== packet.src && this.ctx.device()?.sipAlg ? this.#sipAlg(packet.src, out) : out;
  }

  /**
   * SIP-ALG (Fehlerquelle): ersetzt in SIP-Nachrichten die private Adresse im SDP und im Contact
   * durch die öffentliche, öffnet aber keinen Port für RTP. Die Gegenstelle hält das Telefon für
   * direkt erreichbar und schickt die Sprache an einen Port, den das NAT nicht kennt.
   */
  #sipAlg(inside: string, packet: Ipv4Packet): Ipv4Packet {
    const udp = packet.payload;
    if (udp.kind !== 'udp' || udp.payload.kind !== 'sip') return packet;
    const msg = udp.payload;
    const privateIp = (ip: string) => ip === inside || isPrivate(parseIp(ip) ?? 0);
    const sdp = msg.sdp && privateIp(msg.sdp.ip) ? { ...msg.sdp, ip: packet.src } : msg.sdp;
    const host = msg.contact?.split('@')[1];
    const contact = msg.contact && host && privateIp(host) ? `${msg.contact.slice(0, -host.length)}${packet.src}` : msg.contact;
    if (sdp === msg.sdp && contact === msg.contact) return packet;
    this.ctx.print('nat.sipAlg', { inside, outside: packet.src });
    return { ...packet, payload: { ...udp, payload: { ...msg, ...(sdp ? { sdp } : {}), ...(contact !== undefined ? { contact } : {}) } } };
  }

  #natOutbound(inIface: IfaceAddress, outIface: IfaceAddress, packet: Ipv4Packet): Ipv4Packet | null {
    if (!this.#isNat(outIface.index) || this.#isNat(inIface.index)) return packet;
    const oneToOne = this.#staticFor('inside', packet.src, [undefined]);
    if (oneToOne) return { ...packet, src: oneToOne.outside };
    const reply = this.nat.reverse(packet);
    if (reply) return reply;
    const snat = this.#staticFor('inside', packet.src, ['snat']);
    if (snat) {
      const flow = flowOf(packet.payload, 'src');
      if (!flow || this.nat.track('snat', flow.protocol, packet.src, snat.outside, flow.port)) this.ctx.print('nat.snat', { inside: packet.src, outside: snat.outside });
      return { ...packet, src: snat.outside };
    }
    return this.nat.outbound(packet, formatIp(outIface.ip));
  }

  /**
   * Eingehend aus dem Internet (DNAT, Zieladresse ersetzen): 1:1-NAT oder
   * statisches DNAT, Antwort auf eine bekannte Verbindung (PAT, SNAT) oder
   * Portweiterleitung → interner Rechner. Statisches SNAT allein lässt keine
   * neuen Verbindungen von aussen herein.
   */
  protected override inbound(iface: IfaceAddress, packet: Ipv4Packet): Ipv4Packet | null {
    if (!this.#isNat(iface.index)) return null;
    const known = this.nat.inbound(packet);
    if (known) return known;
    const fixed = this.#staticFor('outside', packet.dst, [undefined, 'dnat']);
    if (fixed) {
      if (fixed.kind === 'dnat') {
        const flow = flowOf(packet.payload, 'dst');
        if (!flow || this.nat.track('dnat', flow.protocol, fixed.inside, fixed.outside, flow.port)) this.ctx.print('nat.dnat', { outside: fixed.outside, inside: fixed.inside });
      }
      return { ...packet, dst: fixed.inside };
    }
    if (packet.dst !== formatIp(iface.ip)) return null;
    const flow = flowOf(packet.payload, 'dst');
    if (!flow) return null;
    const rule = (this.ctx.device()?.portForwards ?? []).find((f) => f.protocol === flow.protocol && f.port === flow.port);
    if (!rule) return null;
    const entry: NatEntry = { protocol: flow.protocol, inside: rule.to, insidePort: rule.toPort, outside: packet.dst, outsidePort: rule.port, forwarded: true, expires: this.ctx.now + NAT_TIMEOUT, kind: 'dnat' };
    this.nat.remember(entry);
    this.ctx.print('nat.forward', { protocol: flow.protocol.toUpperCase(), port: rule.port, inside: `${rule.to}:${rule.toPort}` });
    return { ...packet, dst: rule.to, payload: withFlowPort(packet.payload, 'dst', rule.toPort) };
  }

  override state(): object {
    const vpn = this.vpn.state();
    const raServer = this.raServer.state();
    const wgServer = this.wgServer.state();
    const leases = this.pools.leases();
    const dhcpWan = [...this.#dhcpClients.entries()]
      .filter(([, c]) => c.lease)
      .map(([index, c]) => ({ index, ip: c.lease!.ip, mask: c.lease!.mask, ...(c.lease!.gateway ? { gateway: c.lease!.gateway } : {}), ...(c.lease!.dns ? { dns: c.lease!.dns } : {}) }));
    return { ...super.state(), ...(leases.length ? { dhcpLeases: leases } : {}), ...(dhcpWan.length ? { dhcpWan } : {}), nat: this.natEntries(), ...(this.ppp.status().length ? { ppp: this.ppp.status() } : {}), ...(vpn.length ? { vpn } : {}), ...(raServer ? { raServer } : {}), ...(wgServer ? { wgServer } : {}) };
  }

  /**
   * DHCP-Relay (RFC 1542): Broadcasts von Clients gehen per Unicast an den
   * eingetragenen Server, mit der eigenen Interface-Adresse als giaddr;
   * Antworten des Servers verteilt der Router wieder im Netz des Clients.
   */
  protected override onUdp(packet: Ipv4Packet, datagram: UdpDatagram, index: number, srcMac: string) {
    const msg = datagram.payload;
    // DNS-Weiterleiter (Proxy): nur wenn eingestellt; sonst normal behandeln (Port nicht erreichbar).
    if (msg.kind === 'dns' && datagram.dstPort === DNS_PORT && this.ctx.device()?.dnsForwarder) {
      if (msg.response) this.#dnsProxy.onForwardResponse(msg);
      else this.#dnsProxy.onQuery(packet, datagram);
      return;
    }
    if (msg.kind === 'rip') return super.onUdp(packet, datagram, index, srcMac);
    if (msg.kind === 'ike' && datagram.dstPort === IKE_PORT) {
      // Site-to-Site hat einen konfigurierten Peer; sonst ist es eine Remote-Access-Einwahl.
      if (this.ctx.device()?.vpn?.some((t) => t.peer === packet.src)) return this.vpn.onIke(packet, msg);
      if (this.ctx.device()?.vpnServer) return this.raServer.onIke(packet, msg);
      return this.vpn.onIke(packet, msg);
    }
    if (msg.kind === 'wg' && datagram.dstPort === WG_PORT) return this.wgServer.onWg(packet, msg);
    // Antwort an den eigenen DHCP-Client (Anschluss mit `dhcp`): Offer, Ack oder Nak.
    if (msg.kind === 'dhcp' && datagram.dstPort === DHCP_CLIENT_PORT) return void this.#dhcpClients.get(index)?.onMessage(msg);
    if (msg.kind !== 'dhcp' || datagram.dstPort !== DHCP_SERVER_PORT) return;
    const fromClient = msg.op === 'discover' || msg.op === 'request' || msg.op === 'release';
    if (fromClient) {
      const device = this.ctx.device();
      const server = device && relayOf(device, index);
      // Eigene Pools, wenn am Interface kein Relay eingetragen ist (oder die Anfrage von einem Relay kommt).
      if (device?.dhcpPools?.length && (!server || msg.giaddr)) return this.pools.onMessage(packet, msg, index);
      const own = this.interfaces().find((i) => i.index === index);
      if (!server || !own || msg.giaddr) return;
      this.ctx.print('relay.forward', { op: msg.op, server });
      this.sendIp(server, { ...datagram, srcPort: DHCP_SERVER_PORT, payload: { ...msg, giaddr: formatIp(own.ip) } });
      return;
    }
    const out = this.interfaces().find((i) => formatIp(i.ip) === msg.giaddr);
    if (!out) return;
    this.ctx.print('relay.back', { op: msg.op, iface: out.index });
    this.sendUnconfiguredBroadcast(out.index, { ...datagram, dstPort: DHCP_CLIENT_PORT }, formatIp(out.ip));
  }
}

/**
 * Das Internet als vereinfachter Provider-Router: leitet zwischen seinen
 * Anschlüssen weiter, verwirft aber private Adressen (RFC 1918) und den
 * CGNAT-Bereich (RFC 6598), wie es echte Provider tun. Darum braucht ein
 * Heimnetz NAT.
 *
 * CGNAT: Kunden an Anschlüssen mit `cgnat` erhalten eine Adresse aus
 * 100.64.0.0/10; der Provider übersetzt sie zusätzlich auf seine öffentliche
 * Adresse (`cgnatAddress`). Viele Kunden teilen sich so eine Adresse –
 * Portweiterleitungen von aussen sind dann nicht möglich.
 */
export class InternetNode extends ForwardingNode {
  readonly cgnat: PatTable;
  /** Zugangsleitungen, deren Aufbau begonnen hat (Kabel-ID), damit er nicht doppelt startet. */
  #access = new Set<string>();

  /** DS-Lite: CGNAT für getunnelte Kunden (AFTR). */
  readonly dsLite: PatTable;

  constructor(ctx: NodeContext) {
    super(ctx);
    this.cgnat = new PatTable(ctx, 'cgnat');
    this.dsLite = new PatTable(ctx, 'dslite');
  }

  /** Öffentliche Adresse für die Übersetzung: CGNAT-Adresse oder erste eigene IPv4-Adresse. */
  #publicAddress(): string | undefined {
    const device = this.ctx.device();
    const first = this.interfaces()[0];
    return device?.cgnatAddress ?? (first ? formatIp(first.ip) : undefined);
  }

  /** AFTR: IPv4 aus dem Tunnel auspacken, per CGNAT übersetzen und ins Internet weiterleiten. */
  protected override onTunnel(packet: Ipv6Packet, inner: Ipv4Packet, _index: number): boolean {
    const device = this.ctx.device();
    const address = this.#publicAddress();
    if (!device?.aftr || !address) return false;
    const translated = this.dsLite.outbound({ ...inner, src: `${inner.src}@${packet.src}` }, address);
    this.injectIpv4(translated, '192.0.0.1');
    return true;
  }

  /** AFTR: Antwort an die öffentliche Adresse zurück übersetzen und in den Tunnel zum B4 geben. */
  protected override intercept(_iface: IfaceAddress, packet: Ipv4Packet): boolean {
    const device = this.ctx.device();
    if (!device?.aftr || packet.dst !== this.#publicAddress()) return false;
    const back = this.dsLite.inbound(packet);
    if (!back) return false;
    const [inside, b4] = splitTunnel(back.dst);
    if (!b4 || packet.ttl <= 1) return true;
    this.v6.tunnel(b4, { ...back, dst: inside, ttl: packet.ttl - 1 });
    return true;
  }

  /** Modem der Gegenseite an diesem Anschluss (mit seiner Technik). */
  #modemAt(port: number): ModemKind | undefined {
    const device = this.ctx.device();
    if (!device) return undefined;
    const topology = this.ctx.topology();
    const cable = cableAt(topology, { device: device.id, iface: port });
    if (!cable) return undefined;
    const end = otherEnd(cable, device.id);
    const peer = getDevice(topology, end.device);
    return peer && isModemWan(peer, end.iface) ? peer.modem?.kind : undefined;
  }

  /** Provider-Seite der Zugangsleitungen: beginnt den Aufbau, wo die Norm es so vorsieht. */
  override boot() {
    super.boot();
    const device = this.ctx.device();
    if (!device) return;
    const topology = this.ctx.topology();
    for (const port of device.interfaces) {
      const cable = cableAt(topology, { device: device.id, iface: port.index });
      const kind = this.#modemAt(port.index);
      if (!cable || !kind || this.#access.has(cable.id) || !this.ctx.isConnected(port.index)) continue;
      this.#access.add(cable.id);
      if (ACCESS_PROFILES[kind].steps[0]?.from === 'provider') this.#sendAccess(port.index, kind, 0);
    }
  }

  #sendAccess(port: number, kind: ModemKind, index: number) {
    let delay = 0;
    for (const step of nextSteps(kind, index, 'provider')) {
      delay += step.delay ?? 1;
      this.ctx.schedule(delay, () => {
        const mac = this.ctx.device()?.interfaces[port]?.mac ?? '';
        this.ctx.transmit(port, { src: mac, dst: '', payload: { kind: 'link', tech: step.tech, message: step.message, ...(step.fields ? { fields: step.fields } : {}) } });
      });
    }
  }

  override receive(port: number, frame: EthernetFrame) {
    if (frame.payload.kind === 'link') {
      const kind = this.#modemAt(port);
      if (!kind) return;
      const index = stepIndex(kind, frame.payload, 'cpe');
      if (index >= 0 && ACCESS_PROFILES[kind].steps[index + 1]?.from === 'provider') this.#sendAccess(port, kind, index + 1);
      return;
    }
    super.receive(port, frame);
  }

  #cgnatPort(index: number) {
    return !!this.ctx.device()?.interfaces[index]?.cgnat;
  }

  override isOwn(ip: number): boolean {
    const extra = this.ctx.device()?.cgnatAddress;
    return super.isOwn(ip) || (!!extra && parseIp(extra) === ip);
  }

  protected override inbound(_iface: IfaceAddress, packet: Ipv4Packet): Ipv4Packet | null {
    const address = this.ctx.device()?.cgnatAddress;
    if (!address || packet.dst !== address) return null;
    return this.cgnat.inbound(packet);
  }

  protected override outbound(inIface: IfaceAddress, outIface: IfaceAddress, packet: Ipv4Packet): Ipv4Packet | null {
    let current = packet;
    const address = this.ctx.device()?.cgnatAddress;
    const src = parseIp(packet.src);
    if (address && src !== null && isCgnatRange(src) && this.#cgnatPort(inIface.index) && !this.#cgnatPort(outIface.index)) {
      current = this.cgnat.outbound(packet, address);
    }
    const from = parseIp(current.src);
    const to = parseIp(current.dst);
    const blocked = (ip: number | null) => ip !== null && (isPrivate(ip) || (isCgnatRange(ip) && !this.#cgnatPort(outIface.index) && !this.#cgnatPort(inIface.index)));
    if (blocked(from) || blocked(to)) {
      this.ctx.print('internet.private', { src: current.src, dst: current.dst });
      return null;
    }
    return current;
  }

  override state(): object {
    return { ...super.state(), nat: [...this.cgnat.entries(), ...this.dsLite.entries()] };
  }
}
