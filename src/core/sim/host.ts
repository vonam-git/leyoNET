import { cableAt, deviceSeq, getDevice, otherEnd } from '../model/topology';
import { toLink, wlanRun, wlanStepIndex, wlanSteps, type WlanStep } from './wlan';
import type { EapolPdu, EthernetFrame, LacpPdu, LldpPdu } from './frames';
import { EAPOL_MAC, KERBEROS_PORT, LACP_MAC, LDAP_PORT, RADIUS_PORT, SIP_PORT, type KerberosMessage, type LdapMessage, type SipMessage } from './frames';
import { digestResponse } from '../net/sha256';
import { RadiusServer, supplicantReply } from './dot1x';
import { DirectoryClient, handleKerberos, handleLdap, type DirectoryLoginState } from './directory';
import { isGroupMac, LACP_INTERVAL, LACP_TIMEOUT } from './switch';
import type { LldpNeighbor } from './lldp';
import type { Device, WlanSecurity } from '../model/types';
import { formatIp, networkOf, parseIp } from '../net/ipv4';
import { lookupRoute } from '../net/routing';
import { PingRun, TracerouteRun, icmpView, type IcmpApp, type IcmpHost, type PingOptions } from './apps';
import { formatIp6, parseIp6 } from '../net/ipv6';
import type { Ip6State } from './ip6';
import type { FirewallState } from './firewall';
import { DhcpClient, DhcpServer, type LeaseRecord } from './dhcp';
import { DnsResolver, DnsServer, type DnsCacheEntry } from './dns';
import { startEncryptedDns } from './encdns';
import { ReverseProxy } from './reverseproxy';
import { ALERT_MSGID, MAX_SYSLOG, parseSyslog, SYSLOG_PORT, SYSLOG_SEVERITY, SYSLOG_TLS_PORT, type SyslogEntry, type SyslogMessage } from './syslog';
import { CAPWAP_CONTROL_PORT, DHCP_CLIENT_PORT, DHCP_SERVER_PORT, DNS_PORT, IKE_PORT, IPERF_PORT, WG_PORT, type CapwapMessage, type EspPacket, type IcmpMessage, type Ipv4Packet, type Ipv6Packet, type TcpSegment, type UdpDatagram } from './frames';
import { HttpClient, HttpServer, type BrowserState } from './http';
import { MetricsScraper, MetricsServer, type MetricsServerState } from './metrics';
import { LoadBalancer, type LoadBalancerState } from './loadbalancer';
import { IpNode, asIpv4View, type ArpEntry, type SendError, type SendOptions } from './ip';
import { RaVpnClient, type RaClientState } from './ravpn';
import { WgClient, type WgClientState } from './wireguard';
import { MailClient, MailServer, type MailClientState } from './mail';
import { AttackRun, type AttackState } from './attack';
import { NetScan, type ScanState } from './scan';
import type { NodeContext } from './simulation';
import { SSH_PORT, SshClient, seal, unseal } from './ssh';
import { TcpStack, type TcpState, type TcpHandlers } from './tcp';
import { Iperf, SipPhone, SipServer, type VoipHost, type VoipState, type VoicemailMessage, type TrunkState, type CdrEntry } from './voip';
import { SnmpManager, type SnmpManagerState } from './snmp';
import { FlowCollector } from './flow';
import { feedTelemetry, TelemetryCollector } from './telemetry';
import { fileShareServe, SMB_PORT, NFS_PORT } from './fileshare';
import { ocspServe, OCSP_PORT } from './pki';
import { TELEMETRY_PORT } from '../net/telemetry';
import { Backup, type BackupState } from './backup';
import type { ClockState } from './clock';
import type { SnmpAgentState } from './snmp';

/** Wirksame Adresskonfiguration, wie sie "ipconfig" zeigt. */
export interface AddressState {
  mode: 'static' | 'dhcp';
  ip?: string;
  mask?: string;
  gateway?: string;
  dns?: string;
  /** Nur bei DHCP. */
  server?: string;
  expires?: number;
  dhcpState?: string;
}

export interface ConnectionInfo {
  local: string;
  remote: string;
  state: TcpState;
}

export interface HostState {
  arp: ArpEntry[];
  firewall?: FirewallState;
  ipv6?: Ip6State;
  /** LLDP-Nachbarn (nur mit aktivem `lldp`; IEEE 802.1AB). */
  lldp?: LldpNeighbor[];
  address: AddressState;
  raClient?: RaClientState;
  wgClient?: WgClientState;
  dhcpLeases?: LeaseRecord[];
  /** Syslog-Server: empfangene Meldungen. */
  syslog?: SyslogEntry[];
  /** Load Balancer: Server dahinter mit Zustand und Verbindungen. */
  loadBalancer?: LoadBalancerState;
  dnsCache: DnsCacheEntry[];
  connections: ConnectionInfo[];
  /** Dauerping oder Ping läuft noch (Stopp mit Strg+C). */
  pinging?: boolean;
  /** Angreifer: laufender Angriff. */
  attack?: AttackState;
  /** Wächter: auffällige Ereignisse, neueste zuletzt. */
  alerts?: Alert[];
  /** Netzscanner: laufende oder letzte Suche. */
  scan?: ScanState;
  browser?: BrowserState;
  mail: MailClientState;
  mailboxes?: { user: string; count: number }[];
  /** IP-Telefon: Anmeldung und Gespräch. */
  voip?: VoipState;
  /** Telefonanlage: angemeldete Rufnummern. */
  sipRegistrations?: { number: string; address: string; nat?: boolean }[];
  /** Telefonanlage: Nachrichten auf den Comboxen. */
  voicemails?: VoicemailMessage[];
  /** Telefonanlage: Stand des SIP-Trunks; als Provider: angemeldete Trunks. */
  sipTrunk?: TrunkState | null;
  sipTrunks?: { user: string; ddi: string; address: string }[];
  /** Telefonanlage: Anrufliste (CDR). */
  cdr?: CdrEntry[];
  /** Uhr und NTP. */
  clock?: ClockState;
  snmpAgent?: SnmpAgentState;
  /** SNMP-Manager: überwachte Geräte und empfangene Traps. */
  snmpManager?: SnmpManagerState;
  /** Sicherungsjob: letzte Sicherung. */
  backup?: BackupState;
}

/** Auffälliges Ereignis, das der Wächter eines Endgeräts meldet. */
export interface Alert {
  time: number;
  kind: 'arpChange' | 'arpBlocked' | 'arpFlood' | 'arpRejected' | 'synFlood' | 'portScan';
  params: Record<string, string | number>;
  /** So oft in Folge. */
  count: number;
}
const MAX_ALERTS = 30;
/** Ab so vielen verschiedenen Ports eines Absenders in 10 s meldet der Wächter einen Portscan. */
const SCAN_ALERT_PORTS = 5;
/** Ab so vielen ungefragten ARP-Anfragen desselben Geräts in 10 s meldet der Wächter. */
const ARP_ALERT_ASKS = 4;

type Command = 'ping' | 'tracert';

interface WlanSession {
  steps: WlanStep[];
  done: boolean;
  onDone: () => void;
  /** Reassociation (Roaming) und gesuchte SSID: um die Schritte neu zu bauen, wenn der AP sein Verfahren nennt. */
  reassociation: boolean;
  ssid: string;
  /** Verfahren aus der Probe Response bereits übernommen? */
  adopted?: boolean;
  /** Der Access Point hat geantwortet (sonst sucht der Client weiter). */
  answered?: boolean;
  /** Bisherige Suchen ohne Antwort. */
  probes?: number;
}

/** Ohne Antwort auf den Probe Request sucht der Client erneut: zuerst nach 3 s, dann alle 10 s (aktives Scannen). */
const PROBE_RETRY = 3_000;
const PROBE_RETRY_SLOW = 10_000;

/** Endgerät: IP-Stack plus Anwendungen und Dienste. */
export class HostNode extends IpNode {
  readonly dhcpClient: DhcpClient;
  readonly dhcpServer: DhcpServer;
  readonly resolver: DnsResolver;
  readonly dnsService: DnsServer;
  readonly tcp: TcpStack;
  readonly browser: HttpClient;
  /** Load Balancer (nur Server mit eingerichtetem Dienst). */
  readonly loadBalancer: LoadBalancer;
  readonly mailServer: MailServer;
  readonly mail: MailClient;
  readonly ssh: SshClient;
  readonly raClient: RaVpnClient;
  readonly wgClient: WgClient;
  readonly phone: SipPhone;
  readonly pbx: SipServer;
  readonly iperf: Iperf;
  /** SNMP-Manager (nur mit eingerichtetem Dienst). */
  readonly snmpManager: SnmpManager;
  /** Flussdaten-Collector (nur mit dem Dienst «Flussanalyse»). */
  readonly flowCollector = new FlowCollector();
  readonly telemetryCollector = new TelemetryCollector();
  /** Metrik-Server (nur mit dem Dienst «Metrik-Server»). */
  readonly metricsScraper: MetricsScraper;
  /** Datensicherung: Sicherungsjob und Sicherungsserver. */
  readonly backup: Backup;
  readonly scanner = new NetScan(this);
  readonly attacker = new AttackRun(
    this,
    (target, user, password, done) => this.#trySsh(target, user, password, done),
    (target, extension, password, done) => this.#trySip(target, extension, password, done),
  );
  /** Laufende Anmeldeversuche des Gebührenbetrugs, nach Call-ID. */
  readonly #sipFraud = new Map<string, { extension: string; password: string; done: (ok: boolean) => void; authed: boolean }>();
  #sipFraudSeq = 0;
  /** Falscher DHCP-Server des Angreifers: vergibt oben im eigenen Netz und nennt sich selbst als Gateway und DNS. */
  readonly #rogue = new DhcpServer(this, {
    resolve: () => {
      const own = this.interfaces()[0];
      if (!own || !this.attacker.rogueDhcp) return null;
      const size = 2 ** (32 - own.prefix);
      const base = networkOf(own.ip, own.prefix);
      const ip = formatIp(own.ip);
      return { scope: { start: base + Math.max(2, size - 60), end: base + Math.max(2, size - 30), prefix: own.prefix, reserved: new Map(), gateway: ip, dns: ip }, own, leaseTime: 3600 };
    },
  });
  /** RADIUS-Server (nur Geräte mit eingerichtetem Dienst). */
  readonly #radius = new RadiusServer();
  /** Verzeichnis-Client (nur Geräte mit zentraler Anmeldung); hält das Anmelde-Ergebnis. */
  #directory: DirectoryClient | null = null;
  #directoryLogin: DirectoryLoginState | null = null;
  /** Syslog-Server: zuletzt empfangene Meldungen. */
  #syslog: SyslogEntry[] = [];
  #alerts: Alert[] = [];
  #arpAsks = new Map<string, { since: number; n: number }>();
  #synPorts = new Map<string, { since: number; ports: Set<number> }>();
  #ping: PingRun | null = null;
  #trace: IcmpApp | null = null;
  #icmpId = 0;

  constructor(ctx: NodeContext) {
    super(ctx);
    const seq = deviceSeq(ctx.device()?.id ?? 'd0');
    this.dhcpClient = new DhcpClient(this, seq);
    this.dhcpServer = new DhcpServer(this);
    this.resolver = new DnsResolver(this);
    this.dnsService = new DnsServer(this);
    this.tcp = new TcpStack(this, seq);
    this.browser = new HttpClient(this);
    new HttpServer(this);
    new MetricsServer(this);
    this.metricsScraper = new MetricsScraper(this);
    this.loadBalancer = new LoadBalancer(this);
    new ReverseProxy(this);
    this.tcp.onBacklog = (halfOpen, port) => this.#alert('synFlood', { port, halfOpen });
    // Syslog über TCP (RFC 6587, Port 514) und TLS (RFC 5425, Port 6514), falls der Dienst läuft.
    this.tcp.listen(SYSLOG_PORT, () => this.#syslogServe(false));
    this.tcp.listen(SYSLOG_TLS_PORT, () => this.#syslogServe(true));
    this.tcp.listen(TELEMETRY_PORT, () => this.#telemetryServe());
    // Dateifreigabe (NAS oder Server): SMB (TCP 445) und NFS (TCP 2049), falls eingeschaltet.
    this.tcp.listen(SMB_PORT, () => fileShareServe(this, 'smb'));
    this.tcp.listen(NFS_PORT, () => fileShareServe(this, 'nfs'));
    // Verschlüsseltes DNS: DoH (TCP 443) und DoT (TCP 853), falls der DNS-Dienst sie anbietet.
    startEncryptedDns(this);
    // Zertifizierungsstelle: OCSP-Statusabfragen (TCP 2560), falls das Gerät eine CA ist.
    this.tcp.listen(OCSP_PORT, () => ocspServe(this));
    this.mailServer = new MailServer(this);
    this.mail = new MailClient(this);
    const voipHost: VoipHost = {
      ctx,
      sendIp: (dst, payload, options, onError) => this.sendIp(dst, payload, options, onError ? (e) => onError(String(e)) : undefined),
      ownIp: () => this.effectiveDevice()?.interfaces[0]?.ip,
      syslog: (severity, msgid, text, params) => this.syslog(severity, msgid, text, params),
    };
    this.phone = new SipPhone(voipHost, seq);
    this.pbx = new SipServer(voipHost);
    this.iperf = new Iperf(voipHost);
    const management = {
      ctx,
      device: () => ctx.device(),
      sendIp: (dst: string, payload: UdpDatagram, options?: { src?: string }, onError?: (e: SendError) => void) => this.sendIp(dst, payload, options, onError),
      ready: () => this.ipv4On() && this.interfaces().length > 0,
    };
    this.snmpManager = new SnmpManager(management, seq);
    this.backup = new Backup({ ctx, tcp: this.tcp, device: () => ctx.device(), clock: () => ({ time: this.clock.now(), synchronized: this.clock.synchronized() }) });
    this.ssh = new SshClient(this.tcp, ctx, (name, done) => this.resolver.resolveAddress(name, (r) => done(r.ok ? r.ip : null)));
    const vpnHost = { ctx, device: () => ctx.device(), sendIp: (dst: string, payload: Ipv4Packet['payload'], options?: { src?: string }) => this.sendIp(dst, payload, options) };
    this.raClient = new RaVpnClient(vpnHost, seq, (packet) => this.deliverToSelf(packet));
    this.wgClient = new WgClient(vpnHost, (packet) => this.deliverToSelf(packet));
  }

  /** Im DHCP-Modus gelten Adresse, Gateway und DNS aus der Lease (oder gar keine). */
  protected override effectiveDevice(): Device | undefined {
    const device = this.ctx.device();
    if (!device?.dhcp) return device;
    const { gateway: _g, dns: _d, ...rest } = device;
    const [first, ...others] = device.interfaces;
    if (!first) return device;
    const lease = this.dhcpClient.lease;
    const base = { index: first.index, mac: first.mac };
    if (!lease) return { ...rest, interfaces: [base, ...others] };
    return {
      ...rest,
      interfaces: [{ ...base, ip: lease.ip, mask: lease.mask }, ...others],
      ...(lease.gateway ? { gateway: lease.gateway } : {}),
      ...(lease.dns ? { dns: lease.dns } : {}),
    };
  }

  /** DNS-Server über IPv4; im Modus «nur IPv6» gibt es keinen. */
  dnsServer(): string | undefined {
    return this.ipv4On() ? this.effectiveDevice()?.dns : undefined;
  }

  /** Aktueller Stand der zentralen Anmeldung am Verzeichnisdienst (für die Befehlszeile «directory»). */
  directoryState(): DirectoryLoginState | null {
    return this.#directoryLogin;
  }

  /** DNS-Server über IPv6: fest eingetragen oder aus dem Router Advertisement (RDNSS) bzw. DHCPv6. */
  dnsServer6(): string | undefined {
    const device = this.ctx.device();
    if (!device || !this.v6.enabled()) return undefined;
    return device.ipv6Auto ? this.v6.state()?.dns : device.dns6;
  }

  /**
   * Welche Adressen ein Name liefern soll: nur IPv4 → A; nur IPv6 → AAAA;
   * Dual Stack mit globaler IPv6-Adresse → zuerst AAAA, dann A (RFC 6724, IPv6 bevorzugt).
   */
  addressTypes(): ('A' | 'AAAA')[] {
    if (!this.v6.enabled()) return ['A'];
    if (!this.ipv4On()) return ['AAAA'];
    const global = this.v6.state()?.addresses.some((a) => a.origin !== 'link-local');
    return global ? ['AAAA', 'A'] : ['A'];
  }

  protected override onIcmp(packet: Ipv4Packet) {
    this.#ping?.onIcmp(packet);
    this.#trace?.onIcmp(packet);
    this.scanner.onIcmp(packet);
  }

  /** ICMPv6 für Ping und Traceroute: dieselben Anwendungen, Hop Limit statt TTL. */
  protected override onIcmp6(packet: Ipv6Packet) {
    const view = icmpView(packet);
    if (!view) return;
    this.#ping?.onIcmp(view);
    this.#trace?.onIcmp(view);
    this.scanner.onIcmp(view);
  }

  /** Anwendungs-Sicht auf den IPv6-Stack: Ping/Traceroute senden ICMPv6-Echos. */
  readonly #icmp6: IcmpHost = {
    ctx: this.ctx,
    sendIp: (dst, payload, options, onError) => {
      if (payload.kind !== 'icmp') return;
      this.v6.send(dst, { ...payload, kind: 'icmpv6' }, options?.ttl !== undefined ? { hopLimit: options.ttl } : {}, onError);
    },
  };

  /** Ping/Traceroute zu einer IPv6-Adresse: Was lässt sich ohne Netzverkehr feststellen? */
  #reachable6(target: bigint): boolean {
    if (this.v6.isOwn(target)) return true;
    if (!this.v6.enabled()) {
      this.ctx.print('ping.noIpv6');
      return false;
    }
    const iface = this.v6.interfaces()[0];
    if (!iface || !this.ctx.isConnected(iface.index)) {
      this.ctx.print('ping.noLink');
      return false;
    }
    if (!this.v6.hasRoute(target)) {
      this.ctx.print(iface.addresses.length < 2 ? 'ping.noAddress6' : 'ping.noRoute', { target: formatIp6(target) });
      return false;
    }
    return true;
  }

  /** CAPWAP-Steuernachrichten (WLAN-Controller bzw. Verwaltung eines Access Points); ohne Empfänger ist der Port zu. */
  capwapHandler: ((packet: Ipv4Packet, message: CapwapMessage) => void) | null = null;

  protected override onUdp(packet: Ipv4Packet, datagram: UdpDatagram, index: number, srcMac: string) {
    const msg = datagram.payload;
    if (this.scanner.onUdp(packet, datagram)) return;
    if (msg.kind === 'ike' && datagram.dstPort === IKE_PORT) return this.raClient.onIke(packet, msg);
    if (msg.kind === 'wg' && datagram.dstPort === WG_PORT) return this.wgClient.onWg(packet, msg);
    if (msg.kind === 'capwap') {
      if (this.capwapHandler && datagram.dstPort === CAPWAP_CONTROL_PORT) this.capwapHandler(packet, msg);
      else if (packet.dst !== '255.255.255.255') this.portUnreachable(packet, index);
      return;
    }
    if (msg.kind === 'dns') {
      if (datagram.dstPort === DNS_PORT) {
        // Kein DNS-Server auf diesem Gerät: Port geschlossen (z.B. UDP-Scan).
        if (!msg.response && !this.ctx.device()?.dnsServer) return this.portUnreachable(packet, index);
        // Antwort eines Weiterleiters an diesen DNS-Server, sonst eine Anfrage.
        if (msg.response) this.dnsService.onForwardResponse(msg);
        else this.dnsService.onQuery(packet, datagram);
      } else if (datagram.srcPort === DNS_PORT) this.resolver.onResponse(msg);
      return;
    }
    if (msg.kind === 'sip') {
      const device = this.ctx.device();
      // Antwort der Anlage auf einen Gebührenbetrug-Versuch dieses Angreifers.
      if (msg.status !== undefined && this.#sipFraud.has(msg.callId)) return this.#onFraudReply(packet.src, msg);
      // Anfragen an die Anlage (REGISTER, Rufnummer bei dieser Adresse) und Nachrichten laufender Gespräche.
      if (device?.sipServer && this.pbx.handles(packet, msg)) return this.pbx.onSip(packet, datagram, msg);
      if (device?.type === 'ipphone') this.phone.onSip(packet, msg);
      return;
    }
    if (msg.kind === 'rtp') {
      if (this.ctx.device()?.sipServer && datagram.dstPort >= 20000) return this.pbx.onRtp(packet, datagram, msg);
      if (this.ctx.device()?.type === 'ipphone') this.phone.onRtp(msg);
      return;
    }
    if (msg.kind === 'snmp') {
      if (!this.snmpManager.receive(packet, datagram)) this.portUnreachable(packet, index);
      return;
    }
    if (msg.kind === 'flow') {
      if (this.ctx.device()?.flowCollector) this.flowCollector.receive(packet.src, msg);
      else this.portUnreachable(packet, index);
      return;
    }
    if (msg.kind === 'syslog') {
      if (datagram.dstPort === SYSLOG_PORT && this.ctx.device()?.syslogServer) this.#storeSyslog(msg, packet.src);
      else this.portUnreachable(packet, index);
      return;
    }
    if (msg.kind === 'radius') {
      const config = this.ctx.device()?.radiusServer;
      if (config && datagram.dstPort === RADIUS_PORT) {
        const reply = this.#radius.handle(config, msg);
        if (reply) this.sendIp(packet.src, { kind: 'udp', srcPort: RADIUS_PORT, dstPort: datagram.srcPort, payload: reply }, { src: packet.dst });
      } else this.portUnreachable(packet, index);
      return;
    }
    if (msg.kind === 'ldap') {
      const config = this.ctx.device()?.directoryServer;
      if (config && datagram.dstPort === LDAP_PORT) {
        const reply = handleLdap(config, msg);
        if (reply) this.sendIp(packet.src, { kind: 'udp', srcPort: LDAP_PORT, dstPort: datagram.srcPort, payload: reply }, { src: packet.dst });
        else this.portUnreachable(packet, index);
      } else if (this.#directory) this.#directory.onLdap(msg);
      else this.portUnreachable(packet, index);
      return;
    }
    if (msg.kind === 'kerberos') {
      const config = this.ctx.device()?.directoryServer;
      if (config && datagram.dstPort === KERBEROS_PORT) {
        const reply = handleKerberos(config, msg);
        if (reply) this.sendIp(packet.src, { kind: 'udp', srcPort: KERBEROS_PORT, dstPort: datagram.srcPort, payload: reply }, { src: packet.dst });
        else this.portUnreachable(packet, index);
      } else if (this.#directory) this.#directory.onKerberos(msg);
      else this.portUnreachable(packet, index);
      return;
    }
    // Daten ohne Anwendung (UDP-Scan): Der Lastgenerator nimmt sie an, sonst ist der Port zu.
    if (msg.kind === 'data') {
      if (datagram.dstPort !== IPERF_PORT && !(datagram.dstPort === SYSLOG_PORT && this.ctx.device()?.syslogServer)) this.portUnreachable(packet, index);
      return;
    }
    if (msg.kind !== 'dhcp') return;
    if (datagram.dstPort === DHCP_CLIENT_PORT) {
      this.attacker.onDhcp(msg);
      this.dhcpClient.onMessage(msg);
      // Den Server kennen wir aus seinem Ack; Erneuern und Freigeben brauchen so kein ARP.
      // Kam die Antwort über ein Relay, steht der Server in einem anderen Netz: dann nichts lernen.
      if (msg.op === 'ack' && msg.serverIp && !msg.giaddr && this.dhcpClient.lease) this.learnNeighbor(msg.serverIp, srcMac, index);
    } else if (datagram.dstPort === DHCP_SERVER_PORT) {
      this.dhcpServer.onMessage(packet, msg);
      if (this.attacker.rogueDhcp) {
        const before = this.#rogue.leases().length;
        this.#rogue.onMessage(packet, msg);
        if (this.#rogue.leases().length > before) this.attacker.onRogueLease();
      }
    }
  }

  protected override onTcp(packet: Ipv4Packet, segment: TcpSegment) {
    this.#watchSyn(packet, segment);
    this.scanner.onTcp(packet, segment);
    this.tcp.receive(packet.src, packet.dst, segment);
  }

  /** DNS über IPv6 (Anfragen an den eigenen Server und Antworten an den Resolver). */
  protected override onUdp6(packet: Ipv6Packet, datagram: UdpDatagram, index: number) {
    if (datagram.payload.kind === 'dns' || datagram.payload.kind === 'data' || datagram.payload.kind === 'syslog') this.onUdp(asIpv4View(packet, datagram), datagram, index, '');
  }

  /** ESP vom VPN-Gateway: ausgepacktes Paket an den eigenen Stack geben. */
  protected override onEsp(packet: Ipv4Packet, esp: EspPacket) {
    this.raClient.onEsp(packet, esp);
  }

  /** Remote-Access-VPN-Client: eigenes Paket ins erreichbare Netz durch den Tunnel schicken. */
  protected override raClientSend(dst: string, payload: Ipv4Packet['payload'], _options: SendOptions): boolean {
    return this.raClient.route(dst, payload) || this.wgClient.route(dst, payload);
  }

  #wlan: WlanSession | null = null;

  // --- Link Aggregation (NAS-Team, LACP nach IEEE 802.1AX) --------------------
  /** LACP: zuletzt gehörter Partner (Switch) je Team-Anschluss. */
  #lacpPartner = new Map<number, { system: string; key: number; port: number; state: number; expires: number }>();
  #lacpRunning = false;

  boot() {
    this.#bluetoothStart();
    this.#bleStart();
    if (this.#wirelessPeer() && !this.#wlan) this.wlanConnect(false, () => this.#start());
    else this.#start();
  }

  /** Aktive, gekoppelte Bluetooth-Verbindungen dieses Geräts in Reichweite. */
  #bluetoothLinks(): { port: number; src: string; peer: Device; peerMac: string }[] {
    const device = this.ctx.device();
    if (!device?.bluetooth?.on) return [];
    const topology = this.ctx.topology();
    const links: { port: number; src: string; peer: Device; peerMac: string }[] = [];
    for (const iface of device.interfaces) {
      const cable = cableAt(topology, { device: device.id, iface: iface.index });
      if (!cable || cable.medium !== 'bluetooth' || !this.ctx.isConnected(iface.index)) continue;
      const end = otherEnd(cable, device.id);
      const peer = getDevice(topology, end.device);
      const peerMac = peer?.interfaces[end.iface]?.mac;
      if (peer && peerMac) links.push({ port: iface.index, src: iface.mac, peer, peerMac });
    }
    return links;
  }

  /** Eine Folge von Bluetooth-Steuermeldungen über einen Anschluss senden (für Mitschnitt). */
  #bluetoothEmit(port: number, src: string, peerMac: string, steps: { message: string; fields?: Record<string, string> }[]) {
    steps.forEach((step, i) => {
      this.ctx.schedule(i + 1, () => {
        if (!this.ctx.isConnected(port)) return;
        this.ctx.transmit(port, { src, dst: peerMac, payload: { kind: 'link', tech: 'bluetooth', message: step.message, ...(step.fields ? { fields: step.fields } : {}) } });
      });
    });
  }

  /**
   * Bluetooth-Verbindungsaufbau sichtbar machen: Der Initiator (kleinere Geräte-Nummer) baut zu jedem
   * gekoppelten Nachbarn in Reichweite die Verbindung auf (Paging, Connection Request, Authentisierung
   * mit dem Link Key, Connection Complete) – als Steuermeldungen im Mitschnitt (Filter «bluetooth»).
   */
  #bluetoothStart() {
    const device = this.ctx.device();
    if (!device) return;
    for (const link of this.#bluetoothLinks()) {
      // Nur der Initiator baut auf, damit der Ablauf nicht doppelt läuft.
      if (deviceSeq(device.id) > deviceSeq(link.peer.id)) continue;
      this.#bluetoothEmit(link.port, link.src, link.peerMac, [
        { message: 'Paging', fields: { bd_addr: link.peerMac } },
        { message: 'Connection Request' },
        { message: 'Authentication (Link Key)' },
        { message: 'Connection Complete', fields: { status: 'success' } },
      ]);
    }
  }

  /**
   * Datei an ein gekoppeltes Gerät senden (Bluetooth OBEX Object Push, vereinfacht). Im Mitschnitt
   * erscheinen OBEX Connect, OBEX Put (Name, Grösse) und OBEX Success.
   */
  bluetoothSend(peerName: string, file: string, sizeKb = 256) {
    const link = this.#bluetoothLinks().find((l) => l.peer.name.toLowerCase() === peerName.toLowerCase());
    if (!link) return this.ctx.print('bt.send.noPeer', { peer: peerName });
    this.#bluetoothEmit(link.port, link.src, link.peerMac, [
      { message: 'OBEX Connect' },
      { message: 'OBEX Put', fields: { name: file, length: `${sizeKb} KB` } },
      { message: 'OBEX Success' },
    ]);
    this.ctx.schedule(4, () => this.ctx.print('bt.send.done', { file, peer: link.peer.name }));
  }

  /**
   * Ein Dokument an einen gekoppelten Bluetooth-Drucker schicken (Basic Printing Profile, vereinfacht).
   * Im Mitschnitt erscheinen OBEX Connect, Print Job (Dokument) und Job Complete.
   */
  bluetoothPrint(peerName: string, doc = 'dokument.pdf') {
    const link = this.#bluetoothLinks().find((l) => l.peer.name.toLowerCase() === peerName.toLowerCase());
    if (!link) return this.ctx.print('bt.print.noPeer', { peer: peerName });
    if (link.peer.type !== 'printer') return this.ctx.print('bt.print.notPrinter', { peer: link.peer.name });
    this.#bluetoothEmit(link.port, link.src, link.peerMac, [
      { message: 'OBEX Connect', fields: { service: 'BPP' } },
      { message: 'Print Job', fields: { document: doc } },
      { message: 'Job Complete', fields: { status: 'success' } },
    ]);
    this.ctx.schedule(4, () => this.ctx.print('bt.print.done', { doc, peer: link.peer.name }));
  }

  // --- Bluetooth Low Energy (GATT) --------------------------------------------
  /** Aktive BLE-Verbindungen dieses Geräts (Sensor ↔ Zentrale). */
  #bleLinks(): { port: number; src: string; peer: Device; peerMac: string }[] {
    const device = this.ctx.device();
    if (!device?.ble?.on) return [];
    const topology = this.ctx.topology();
    const links: { port: number; src: string; peer: Device; peerMac: string }[] = [];
    for (const iface of device.interfaces) {
      const cable = cableAt(topology, { device: device.id, iface: iface.index });
      if (!cable || cable.medium !== 'ble' || !this.ctx.isConnected(iface.index)) continue;
      const end = otherEnd(cable, device.id);
      const peer = getDevice(topology, end.device);
      const peerMac = peer?.interfaces[end.iface]?.mac;
      if (peer && peerMac) links.push({ port: iface.index, src: iface.mac, peer, peerMac });
    }
    return links;
  }

  #bleEmit(port: number, src: string, peerMac: string, message: string, fields?: Record<string, string>) {
    if (!this.ctx.isConnected(port)) return;
    this.ctx.transmit(port, { src, dst: peerMac, payload: { kind: 'link', tech: 'ble', message, ...(fields ? { fields } : {}) } });
  }

  /**
   * BLE beim Einschalten: Ein Sensor (Peripheriegerät) sendet Advertising und – einmal verbunden –
   * periodische Benachrichtigungen (Notify). Eine Zentrale verbindet sich und liest die GATT-Werte.
   */
  #bleStart() {
    const device = this.ctx.device();
    if (!device?.ble?.on) return;
    const links = this.#bleLinks();
    if (device.type === 'sensor') {
      const name = device.ble.name || device.name;
      for (const link of links) {
        this.ctx.schedule(1, () => this.#bleEmit(link.port, link.src, link.peerMac, 'ADV_IND', { name, services: 'Temperature, Battery' }));
        // Benachrichtigungen (Notify): die Temperatur ändert sich und wird gepusht.
        [2500, 4500, 6500].forEach((at, i) => this.ctx.schedule(at, () => this.#bleEmit(link.port, link.src, link.peerMac, 'ATT Notification', { characteristic: 'Temperature', value: `${(21.5 + i * 0.1).toFixed(1)} °C` })));
      }
      return;
    }
    for (const link of links) {
      if (link.peer.type !== 'sensor') continue;
      ['Connect Request', 'ATT Read (Temperature)', 'ATT Read (Battery)'].forEach((m, i) => this.ctx.schedule(i + 2, () => this.#bleEmit(link.port, link.src, link.peerMac, m)));
      this.ctx.schedule(5, () => this.ctx.print('ble.reading', { sensor: link.peer.ble?.name || link.peer.name, temperature: '21.5 °C', battery: '87 %' }));
    }
  }

  /** «bluetooth list»: gekoppelte Gegenstellen in Reichweite auflisten. */
  bluetoothList() {
    const peers = this.#bluetoothLinks().map((l) => l.peer.name);
    if (!peers.length) return this.ctx.print('bt.list.empty');
    this.ctx.print('bt.list', { peers: peers.join(', ') });
  }

  /** «ble list»: verbundene BLE-Sensoren auflisten. */
  bleList() {
    const peers = this.#bleLinks().filter((l) => l.peer.type === 'sensor').map((l) => l.peer.ble?.name || l.peer.name);
    if (!peers.length) return this.ctx.print('ble.list.empty');
    this.ctx.print('ble.list', { peers: peers.join(', ') });
  }

  /** BLE-Sensor von der Zentrale lesen (GATT Read Temperatur + Batterie). */
  bleRead(peerName: string) {
    const link = this.#bleLinks().find((l) => l.peer.type === 'sensor' && l.peer.name.toLowerCase() === peerName.toLowerCase());
    if (!link) return this.ctx.print('ble.noSensor', { sensor: peerName });
    ['ATT Read (Temperature)', 'ATT Read (Battery)'].forEach((m, i) => this.ctx.schedule(i + 1, () => this.#bleEmit(link.port, link.src, link.peerMac, m)));
    this.ctx.schedule(3, () => this.ctx.print('ble.reading', { sensor: link.peer.ble?.name || link.peer.name, temperature: '21.5 °C', battery: '87 %' }));
  }

  /** Benachrichtigungen eines BLE-Sensors abonnieren (ATT Write auf das CCCD). */
  bleNotify(peerName: string) {
    const link = this.#bleLinks().find((l) => l.peer.type === 'sensor' && l.peer.name.toLowerCase() === peerName.toLowerCase());
    if (!link) return this.ctx.print('ble.noSensor', { sensor: peerName });
    this.ctx.schedule(1, () => this.#bleEmit(link.port, link.src, link.peerMac, 'ATT Write (CCCD notify)'));
    this.ctx.schedule(2, () => this.ctx.print('ble.notify.on', { sensor: link.peer.ble?.name || link.peer.name }));
  }

  #storeSyslog(msg: SyslogMessage, from: string) {
    if (this.ctx.device()?.syslogServer) this.#syslog = [...this.#syslog, { ...msg, from, received: this.ctx.now }].slice(-MAX_SYSLOG);
  }

  protected override tcpStack(): TcpStack {
    return this.tcp;
  }

  /** Syslog-Server über TCP/TLS: Octet-Frames (RFC 6587) zusammensetzen und je Meldung ablegen. */
  #syslogServe(secure: boolean): TcpHandlers | null {
    const device = this.ctx.device();
    if (!device?.syslogServer) return null;
    let buffer = '';
    return {
      // Über TLS zeigt der Server – falls installiert – sein Zertifikat vor (der Client prüft es und meldet).
      onOpen: secure && device.serverCert ? (conn) => conn.write(`CERT ${JSON.stringify(device.serverCert)}\n`) : undefined,
      onData: (conn, data) => {
        // Puffer begrenzen, damit ein Absender den Server nicht über den Strom überlastet.
        buffer = (buffer + data).slice(-8192);
        for (;;) {
          const sp = buffer.indexOf(' ');
          if (sp <= 0) break;
          if (sp > 6) {
            buffer = '';
            break;
          }
          const len = Number(buffer.slice(0, sp));
          if (!Number.isInteger(len) || len <= 0 || len > 2048) {
            buffer = '';
            break;
          }
          if (buffer.length < sp + 1 + len) break;
          const msg = parseSyslog(buffer.slice(sp + 1, sp + 1 + len));
          buffer = buffer.slice(sp + 1 + len);
          if (msg) this.#storeSyslog(msg, conn.remote.ip);
        }
      },
    };
  }

  /** Telemetrie-Collector über TCP/TLS (gNMI-vereinfacht, Port 57400): Rahmen aus dem Strom sammeln. */
  #telemetryServe(): TcpHandlers | null {
    const device = this.ctx.device();
    if (!device?.telemetryCollector) return null;
    let buffer = '';
    return {
      // Hat der Collector ein Zertifikat, zeigt er es beim Öffnen vor; ein TLS-Agent prüft und meldet.
      onOpen: device.serverCert ? (conn) => conn.write(`CERT ${JSON.stringify(device.serverCert)}\n`) : undefined,
      onData: (conn, data) => {
        // Puffer begrenzen, damit ein Absender den Server nicht über den Strom überlastet.
        buffer = (buffer + data).slice(-16384);
        buffer = feedTelemetry(this.telemetryCollector, buffer, conn.remote.ip, this.ctx.now);
      },
    };
  }

  protected override ownSyslog(message: SyslogMessage) {
    this.#storeSyslog(message, this.interfaces()[0] ? formatIp(this.interfaces()[0]!.ip) : '127.0.0.1');
  }

  // --- Wächter und Angreifer ------------------------------------------------------------

  #alert(kind: Alert['kind'], params: Alert['params']) {
    const last = this.#alerts.at(-1);
    // Neue Warnung (nicht nur ein weiterer Zähler) auch an den Syslog-Server, Schweregrad «warning».
    if (last?.kind !== kind) this.syslog(SYSLOG_SEVERITY.warning, ALERT_MSGID[kind], `${kind} ${Object.entries(params).map(([k, v]) => `${k}=${v}`).join(' ')}`, Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])));
    const { halfOpen: _a, ports: _b, ...id } = params;
    const { halfOpen: _c, ports: _d, ...lastId } = last?.params ?? {};
    if (last?.kind === kind && JSON.stringify(lastId) === JSON.stringify(id)) this.#alerts[this.#alerts.length - 1] = { ...last, params, count: last.count + 1 };
    else this.#alerts = [...this.#alerts, { time: this.ctx.now, kind, params, count: 1 }].slice(-MAX_ALERTS);
  }

  protected override onArpChange(ip: string, from: string, to: string, blocked: boolean) {
    this.#alert(blocked ? 'arpBlocked' : 'arpChange', { ip, from, to });
  }

  /**
   * Dasselbe Gerät fragt immer wieder per ARP: Normal ist das nicht, weil ARP-Einträge Minuten halten.
   * So fällt ARP-Spoofing auch auf, wenn die falsche Angabe die erste war.
   */
  protected override onUnaskedArp(ip: string, mac: string) {
    const key = `${ip}|${mac}`;
    const seen = this.#arpAsks.get(key);
    if (!seen || this.ctx.now - seen.since > 10_000) {
      if (this.#arpAsks.size > 64) this.#arpAsks.clear();
      this.#arpAsks.set(key, { since: this.ctx.now, n: 1 });
      return;
    }
    if (++seen.n >= ARP_ALERT_ASKS) this.#alert(this.ctx.device()?.arpGuard ? 'arpRejected' : 'arpFlood', { ip, mac });
  }

  /** Viele verschiedene Ports vom selben Absender: Portscan. */
  #watchSyn(packet: Ipv4Packet, segment: TcpSegment) {
    if (!segment.flags.includes('SYN') || segment.flags.includes('ACK')) return;
    let seen = this.#synPorts.get(packet.src);
    if (!seen || this.ctx.now - seen.since > 10_000) {
      if (this.#synPorts.size > 64) this.#synPorts.clear();
      seen = { since: this.ctx.now, ports: new Set() };
      this.#synPorts.set(packet.src, seen);
    }
    seen.ports.add(segment.dstPort);
    if (seen.ports.size >= SCAN_ALERT_PORTS) this.#alert('portScan', { ip: packet.src, ports: seen.ports.size });
  }

  /** ICMPv6-Echo für den Netzscanner. */
  sendEcho6(dst: string, echo: IcmpMessage, onError: () => void) {
    this.v6.send(dst, { ...echo, kind: 'icmpv6' }, {}, onError);
  }

  sendRaw(index: number, frame: EthernetFrame) {
    this.sendFrame(index, frame);
  }

  override receiveOn(index: number, frame: EthernetFrame) {
    // Fremder Verkehr an die eigene MAC-Adresse: Folge von ARP-Spoofing.
    if (frame.payload.kind === 'ipv4' && frame.dst === this.macOf(index) && this.attacker.state() && !this.isOwn(parseIp(frame.payload.dst) ?? 0)) this.attacker.onForeign();
    // MAC-Flooding: Der Switch flutet Rahmen an andere Geräte, die Karte liest mit.
    else if (this.attacker.sniffing && frame.payload.kind === 'ipv4' && frame.dst !== this.macOf(index) && !isGroupMac(frame.dst)) this.attacker.onForeign();
    super.receiveOn(index, frame);
  }

  /** Ein Anmeldeversuch am SSH-Zugang. */
  #trySsh(target: string, user: string, password: string, done: (ok: boolean) => void) {
    let buffer = '';
    let finished = false;
    const finish = (ok: boolean) => {
      if (finished) return;
      finished = true;
      done(ok);
    };
    const conn = this.tcp.connect(target, SSH_PORT, {
      onOpen: (c) => c.write(`SSH-2.0-Attacker\r\n${seal(`AUTH ${user} ${password}`)}\r\n`),
      onData: (c, data) => {
        buffer += data;
        for (const line of buffer.split('\r\n')) {
          const message = line.startsWith('SSH-') ? null : unseal(line);
          if (message?.startsWith('OK ')) finish(true);
          else if (message === 'DENIED') finish(false);
          else continue;
          c.close();
        }
      },
      onEnd: (c) => c.close(),
      onError: () => finish(false),
    });
    if (!conn) finish(false);
  }

  /**
   * Gebührenbetrug (Toll Fraud): sich bei der Telefonanlage als Nebenstelle anmelden. Ohne
   * Nebenstellen-Passwörter antwortet die Anlage sofort mit 200 (Betrug gelingt). Mit Passwörtern
   * schickt sie 401 mit Nonce; der Angreifer versucht einmal eine Digest-Antwort mit dem geratenen
   * Passwort. Falsch → 403 und ein Eintrag «SIPFAIL» im Syslog.
   */
  #trySip(target: string, extension: string, password: string, done: (ok: boolean) => void) {
    const ip = this.effectiveDevice()?.interfaces[0]?.ip;
    if (!ip) return done(false);
    const callId = `fraud-${extension}-${++this.#sipFraudSeq}`;
    this.#sipFraud.set(callId, { extension, password, done, authed: false });
    const aor = `sip:${extension}@${target}`;
    this.#sendFraud(target, { kind: 'sip', method: 'REGISTER', uri: `sip:${target}`, from: aor, to: aor, callId, cseq: 1, cseqMethod: 'REGISTER', contact: `${extension}@${ip}`, via: [ip] });
    // Antwortet die Anlage nicht (nicht erreichbar), gilt der Versuch als gescheitert.
    this.ctx.schedule(4000, () => {
      const pending = this.#sipFraud.get(callId);
      if (!pending) return;
      this.#sipFraud.delete(callId);
      pending.done(false);
    });
  }

  #onFraudReply(from: string, msg: SipMessage) {
    const pending = this.#sipFraud.get(msg.callId);
    if (!pending) return;
    // 401 mit Nonce: einmal mit dem geratenen Passwort antworten.
    if (msg.status === 401 && msg.challenge && !pending.authed) {
      pending.authed = true;
      const ip = this.effectiveDevice()?.interfaces[0]?.ip;
      if (!ip) return;
      const aor = `sip:${pending.extension}@${from}`;
      const uri = `sip:${from}`;
      const authorization = {
        username: pending.extension,
        realm: msg.challenge.realm,
        nonce: msg.challenge.nonce,
        uri,
        response: digestResponse({ username: pending.extension, realm: msg.challenge.realm, password: pending.password, method: 'REGISTER', uri, nonce: msg.challenge.nonce }),
      };
      this.#sendFraud(from, { kind: 'sip', method: 'REGISTER', uri, from: aor, to: aor, callId: msg.callId, cseq: 2, cseqMethod: 'REGISTER', contact: `${pending.extension}@${ip}`, via: [ip], authorization });
      return;
    }
    this.#sipFraud.delete(msg.callId);
    pending.done(msg.status === 200);
  }

  #sendFraud(target: string, msg: SipMessage) {
    this.sendIp(target, { kind: 'udp', srcPort: SIP_PORT, dstPort: SIP_PORT, payload: msg });
  }

  #start() {
    this.bootManagement();
    this.snmpManager.boot();
    this.metricsScraper.boot();
    this.backup.boot();
    this.attacker.boot();
    this.ensureDhcp();
    this.v6.boot();
    this.loadBalancer.boot();
    if (this.ctx.device()?.type === 'ipphone') this.phone.boot();
    if (this.ctx.device()?.sipServer) this.pbx.boot();
    if (this.ctx.device()?.dot1x && this.ctx.isConnected(0)) this.ctx.transmit(0, { src: this.macOf(0) ?? '', dst: EAPOL_MAC, payload: { kind: 'eapol', type: 'start' } });
    this.#startTeamLacp();
    if (this.ctx.device()?.vpnClient) this.raClient.start();
    if (this.ctx.device()?.wgClient) this.wgClient.start();
    this.#directoryStart();
  }

  /** Zentrale Anmeldung beim Verzeichnisdienst (LDAP bzw. Kerberos), wenn eingerichtet. */
  #directoryStart() {
    const config = this.ctx.device()?.directory;
    if (!config) return;
    const DIRECTORY_CLIENT_PORT = 51389;
    this.#directory = new DirectoryClient(config, {
      send: (m: LdapMessage | KerberosMessage) => {
        const port = m.kind === 'kerberos' ? KERBEROS_PORT : LDAP_PORT;
        this.sendIp(config.server, { kind: 'udp', srcPort: DIRECTORY_CLIENT_PORT, dstPort: port, payload: m });
      },
      done: (state) => {
        this.#directoryLogin = state;
        this.ctx.print(state.phase === 'ok' ? 'directory.log.ok' : 'directory.log.fail', { user: state.user, realm: state.realm, method: state.method.toUpperCase() });
      },
    });
    this.#directoryLogin = this.#directory.state();
    this.ctx.schedule(1, () => this.#directory?.start());
  }

  // --- NAS-Team (Link Aggregation) -------------------------------------------
  /** Anschlüsse, die zum Team gehören (Channel gesetzt), aufsteigend. */
  #teamMembers(): number[] {
    const device = this.ctx.device();
    if (!device) return [];
    return device.interfaces.filter((i) => i.channel).map((i) => i.index).sort((a, b) => a - b);
  }

  /** Primärer Team-Anschluss (trägt die gemeinsame Adresse); fehlt, wenn kein Team. */
  #teamPrimary(): number | undefined {
    return this.#teamMembers()[0];
  }

  #memberUsable(index: number): boolean {
    const iface = this.ctx.device()?.interfaces[index];
    return !!iface && !iface.shutdown && this.ctx.isConnected(index);
  }

  #teamPartner(port: number) {
    const p = this.#lacpPartner.get(port);
    return p && p.expires > this.ctx.now && p.key !== 0 ? p : undefined;
  }

  /** Ist der Team-Anschluss gebündelt (verbunden und Partner einig bzw. fest «on»)? */
  #memberBundled(index: number): boolean {
    const iface = this.ctx.device()?.interfaces[index];
    if (!iface?.channel || !this.#memberUsable(index)) return false;
    if ((iface.channelMode ?? 'active') === 'on') return true;
    return !!this.#teamPartner(index);
  }

  /**
   * Ausgehender Anschluss des Teams: unter den gebündelten nach Hash der MAC-Adressen (gleicher Fluss,
   * gleicher Weg). Ist nichts gebündelt (Switch ohne channel-group), geht alles über den ersten
   * nutzbaren Anschluss – so lernt der Switch die MAC an genau einem Port (kein Flattern).
   */
  #teamEgress(frame: EthernetFrame): number | undefined {
    const members = this.#teamMembers();
    const bundled = members.filter((m) => this.#memberBundled(m));
    if (bundled.length === 0) return members.find((m) => this.#memberUsable(m));
    if (bundled.length === 1) return bundled[0];
    let hash = 0;
    for (const ch of frame.src + frame.dst) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    return bundled[hash % bundled.length];
  }

  #startTeamLacp() {
    if (this.#lacpRunning || !this.#teamMembers().length) return;
    this.#lacpRunning = true;
    const tick = () => {
      const members = this.#teamMembers();
      if (!members.length) {
        this.#lacpRunning = false;
        return;
      }
      for (const port of members) {
        const iface = this.ctx.device()?.interfaces[port];
        const mode = iface?.channelMode ?? 'active';
        if (mode === 'on' || !this.#memberUsable(port)) continue;
        // Passiv: antwortet erst, wenn der Partner LACPDUs schickt.
        if (mode === 'passive' && !this.#teamPartner(port)) continue;
        this.#sendTeamLacp(port);
      }
      this.ctx.schedule(LACP_INTERVAL, tick);
    };
    this.ctx.schedule(0, tick);
  }

  #sendTeamLacp(port: number) {
    const device = this.ctx.device();
    const iface = device?.interfaces[port];
    if (!device || !iface?.channel) return;
    const partner = this.#teamPartner(port);
    const bundled = this.#memberBundled(port);
    const actorState = ((iface.channelMode ?? 'active') === 'active' ? 1 : 0) | 2 | 4 | (bundled ? 8 | 16 | 32 : 0) | (partner ? 0 : 64);
    const system = this.macOf(this.#teamPrimary() ?? port) ?? '00:00:00:00:00:00';
    const pdu: LacpPdu = {
      kind: 'lacp',
      actorSystem: system,
      actorKey: iface.channel,
      actorPort: port + 1,
      actorState,
      partnerSystem: partner?.system ?? '00:00:00:00:00:00',
      partnerKey: partner?.key ?? 0,
      partnerPort: partner?.port ?? 0,
      partnerState: partner?.state ?? 0,
    };
    this.ctx.transmit(port, { src: this.macOf(port) ?? system, dst: LACP_MAC, payload: pdu });
  }

  #onTeamLacp(port: number, pdu: LacpPdu) {
    const iface = this.ctx.device()?.interfaces[port];
    if (!iface?.channel || (iface.channelMode ?? 'active') === 'on') return;
    const known = this.#teamPartner(port);
    this.#lacpPartner.set(port, { system: pdu.actorSystem, key: pdu.actorKey, port: pdu.actorPort, state: pdu.actorState, expires: this.ctx.now + LACP_TIMEOUT });
    if (!known) this.#sendTeamLacp(port);
    this.#startTeamLacp();
  }

  /** 802.1X-Supplicant: auf EAP-Requests des Switch-Ports antworten. */
  #onEapol(port: number, pdu: EapolPdu) {
    const sup = this.ctx.device()?.dot1x;
    if (!sup) return;
    const { pdu: next, result } = supplicantReply(sup.user, sup.pass, pdu);
    if (result === 'success') this.ctx.print('dot1x.ok', { user: sup.user });
    else if (result === 'failure') this.ctx.print('dot1x.fail', { user: sup.user });
    if (next) this.ctx.transmit(port, { src: this.macOf(port) ?? '', dst: EAPOL_MAC, payload: next });
  }

  /** Access Point und dessen Funkplatz, falls das Gerät per WLAN verbunden ist. */
  #wirelessPeer(): { mac: string } | null {
    const device = this.ctx.device();
    if (!device?.wifi) return null;
    const topology = this.ctx.topology();
    const cable = cableAt(topology, { device: device.id, iface: 0 });
    if (!cable || cable.medium !== 'wireless' || !this.ctx.isConnected(0)) return null;
    const end = otherEnd(cable, device.id);
    const mac = getDevice(topology, end.device)?.interfaces[end.iface]?.mac;
    return mac ? { mac } : null;
  }

  /**
   * Beim Access Point anmelden (802.11 + WPA2-Handshake). `reassociation` beim
   * Roaming; danach meldet sich der Client mit einem Gratuitous ARP, damit die
   * Switches seinen neuen Weg lernen.
   */
  wlanConnect(reassociation: boolean, onDone: () => void = () => this.announce()) {
    const device = this.ctx.device();
    if (!device?.wifi || !this.#wirelessPeer()) return;
    const ssid = device.wifi.ssid;
    // Anfangsverfahren geraten; der Probe Request ist überall gleich. Das echte Verfahren
    // übernimmt der Client aus der Probe Response des Access Points.
    const guess: WlanSecurity = device.wifi.user ? 'wpa2-enterprise' : device.wifi.password ? 'wpa2' : 'open';
    const steps = wlanSteps(guess, reassociation, ssid);
    this.#wlan = { steps, done: false, onDone, reassociation, ssid };
    this.#wlanSend(0);
  }

  #wlanSend(index: number) {
    const wlan = this.#wlan;
    const peer = this.#wirelessPeer();
    if (!wlan || !peer) return;
    // Erster Schritt (Probe Request): Antwortet kein Access Point (z.B. ein verwalteter ohne Funknetze), später nochmals.
    if (index === 0) {
      const probes = (wlan.probes = (wlan.probes ?? 0) + 1);
      this.ctx.schedule(probes < 3 ? PROBE_RETRY : PROBE_RETRY_SLOW, () => {
        if (this.#wlan === wlan && !wlan.answered && !wlan.done) this.#wlanSend(0);
      });
    }
    const run = wlanRun(wlan.steps, index, 'sta');
    let delay = 0;
    run.forEach((step, i) => {
      delay += 1;
      this.ctx.schedule(delay, () => {
        if (this.#wlan !== wlan) return;
        this.ctx.transmit(0, { src: this.macOf(0) ?? '', dst: peer.mac, payload: toLink(step) });
        if (index + i === wlan.steps.length - 1) this.#wlanDone(wlan);
      });
    });
  }

  #wlanDone(wlan: WlanSession) {
    if (wlan.done) return;
    wlan.done = true;
    this.ctx.print('wlan.connected', { ssid: this.ctx.device()?.wifi?.ssid ?? '' });
    wlan.onDone();
  }

  #voiceVlan: number | undefined;

  protected override voiceVlan(): number | undefined {
    return this.#voiceVlan;
  }

  /** LLDP-MED: Ein IP-Telefon übernimmt das gemeldete Voice-VLAN und holt dort eine neue Adresse. */
  #onLldp(pdu: LldpPdu) {
    if (this.ctx.device()?.type !== 'ipphone' || !pdu.voice || pdu.voice.vlan === this.#voiceVlan) return;
    this.#voiceVlan = pdu.voice.vlan;
    this.ctx.print('lldp.voiceVlan', { vlan: pdu.voice.vlan, system: pdu.system, port: pdu.port, priority: pdu.voice.priority, dscp: pdu.voice.dscp });
    if (this.ctx.device()?.dhcp && this.ipv4On()) this.dhcpClient.start();
  }

  override receive(port: number, frame: EthernetFrame) {
    const control = frame.payload;
    if (control.kind === 'lldp') {
      // LLDP-MED-Voice (für IP-Telefone) auswerten und – bei aktivem LLDP – den Nachbarn verbuchen.
      this.#onLldp(control);
      super.receive(port, frame);
      return;
    }
    if (control.kind === 'eapol') return this.#onEapol(port, control);
    if (control.kind === 'lacp') return this.#onTeamLacp(port, control);
    if (control.kind === 'link') {
      const wlan = this.#wlan;
      if (!wlan || control.tech !== 'wlan') return;
      // Verfahren vom Access Point übernehmen (es steht in der Probe Response), dann die Schritte darauf ausrichten.
      if (!wlan.adopted && control.message === 'Probe Response' && typeof control.fields?.security === 'string') {
        wlan.steps = wlanSteps(control.fields.security as WlanSecurity, wlan.reassociation, wlan.ssid);
        wlan.adopted = true;
      }
      const index = wlanStepIndex(wlan.steps, control, 'ap');
      if (index < 0) return;
      wlan.answered = true;
      if (index === wlan.steps.length - 1) this.#wlanDone(wlan);
      else this.#wlanSend(index + 1);
      return;
    }
    // NAS-Team: ein Rahmen auf einem Member-Anschluss wird wie auf dem primären behandelt
    // (dort liegt die gemeinsame Adresse/MAC), damit ARP und IP den ganzen Verkehr annehmen.
    const primary = this.#teamPrimary();
    if (primary !== undefined && port !== primary && this.ctx.device()?.interfaces[port]?.channel && this.#memberUsable(port)) {
      return super.receive(primary, frame);
    }
    super.receive(port, frame);
  }

  /** NAS-Team: ausgehende Rahmen vom primären Anschluss über einen gebündelten Member schicken. */
  protected override sendFrame(index: number, frame: EthernetFrame): boolean {
    const primary = this.#teamPrimary();
    if (primary !== undefined && index === primary) {
      const out = this.#teamEgress(frame);
      if (out !== undefined && out !== primary) return super.sendFrame(out, frame);
    }
    return super.sendFrame(index, frame);
  }

  /** Beim Start der Simulation: DHCP-Clients beziehen ihre Adresse. */
  ensureDhcp() {
    if (!this.ipv4On()) return;
    if (this.ctx.device()?.dhcp && this.dhcpClient.state === 'idle' && !this.dhcpClient.lease) this.dhcpClient.start();
  }

  renewDhcp() {
    if (!this.ctx.device()?.dhcp) return this.ctx.print('dhcp.static');
    this.dhcpClient.renew();
  }

  releaseDhcp() {
    if (!this.ctx.device()?.dhcp) return this.ctx.print('dhcp.static');
    this.dhcpClient.release();
  }

  /** Prüft vor Ping/Traceroute, was ohne Netzverkehr feststellbar ist; meldet das Problem und liefert false. */
  #reachable(target: number): boolean {
    if (this.isOwn(target)) return true;
    const iface = this.interfaces()[0];
    if (!iface) {
      this.ctx.print(this.ctx.device()?.dhcp ? 'ping.noLease' : 'ping.noAddress');
      return false;
    }
    if (!this.ctx.isConnected(iface.index)) {
      this.ctx.print('ping.noLink');
      return false;
    }
    if (!lookupRoute(this.routes(), target)) {
      this.ctx.print('ping.noRoute', { target: formatIp(target) });
      return false;
    }
    return true;
  }

  /** Ziel als IP oder Name; Namen werden zuerst per DNS aufgelöst. */
  #withTarget(text: string, command: Command, start: (ip: string, name?: string) => void) {
    const target = text.trim();
    const ip = parseIp(target);
    if (ip !== null) {
      if (this.#reachable(ip)) start(formatIp(ip));
      return;
    }
    const ip6 = parseIp6(target);
    if (ip6 !== null) {
      if (this.#reachable6(ip6)) start(formatIp6(ip6));
      return;
    }
    if (/^[\d.]+$/.test(target) || target.includes(':')) return this.ctx.print('ping.invalidTarget', { target });
    this.resolver.resolveAddress(target, (result) => {
      if (!result.ok) {
        const code = result.error === 'nxdomain' || result.error === 'nodata' || result.error === 'invalidName' ? 'unknownHost' : `dns.${result.error}`;
        return this.ctx.print(`${command}.${code}`, { name: target, server: result.server });
      }
      if (result.type === 'AAAA') {
        const resolved6 = parseIp6(result.ip);
        if (resolved6 !== null && this.#reachable6(resolved6)) start(formatIp6(resolved6), target);
        return;
      }
      const resolved = parseIp(result.ip);
      if (resolved !== null && this.#reachable(resolved)) start(formatIp(resolved), target);
    });
  }

  ping(target: string, options: PingOptions = {}) {
    if (this.#ping?.endless) this.interrupt();
    this.#withTarget(target, 'ping', (ip, name) => {
      this.#ping?.cancel();
      const v6 = parseIp(ip) === null;
      const run = v6
        ? new PingRun(this.#icmp6, ip, ++this.#icmpId, this.v6.state()?.gateway ?? '', name, options)
        : new PingRun(this, ip, ++this.#icmpId, this.effectiveDevice()?.gateway ?? '', name, options);
      this.#ping = run;
      run.start();
    });
  }

  /** Strg+C in der Befehlszeile: laufenden Ping und eine mit «nmap» gestartete Suche beenden. */
  interrupt() {
    this.#ping?.stop();
    this.scanner.stop();
  }

  traceroute(target: string) {
    this.#withTarget(target, 'tracert', (ip, name) => {
      this.#trace?.cancel();
      const run = new TracerouteRun(parseIp(ip) === null ? this.#icmp6 : this, ip, ++this.#icmpId, name);
      this.#trace = run;
      run.start();
    });
  }

  browse(url: string) {
    this.browser.get(url);
  }

  address(): AddressState {
    const device = this.effectiveDevice();
    const iface = device?.interfaces[0];
    const lease = this.dhcpClient.lease;
    return {
      mode: this.ctx.device()?.dhcp ? 'dhcp' : 'static',
      ...(iface?.ip ? { ip: iface.ip } : {}),
      ...(iface?.mask ? { mask: iface.mask } : {}),
      ...(device?.gateway ? { gateway: device.gateway } : {}),
      ...(device?.dns ? { dns: device.dns } : {}),
      ...(this.ctx.device()?.dhcp
        ? { dhcpState: this.dhcpClient.state, ...(lease ? { server: lease.server, expires: lease.expires } : {}) }
        : {}),
    };
  }

  connections(): ConnectionInfo[] {
    // IPv6 mit Port in eckigen Klammern (RFC 3986): [2001:db8::1]:80.
    const at = (ip: string, port: number) => (ip.includes(':') ? `[${ip}]:${port}` : `${ip}:${port}`);
    return this.tcp.connections().map((c) => ({
      local: at(c.local.ip, c.local.port),
      remote: at(c.remote.ip, c.remote.port),
      state: c.state,
    }));
  }

  override state(): HostState {
    const browser = this.browser.state;
    const mail = this.mail.state;
    const device = this.ctx.device();
    const ipv6 = this.v6.state();
    const firewall = this.firewall.state();
    const lldp = this.lldpNeighbors();
    return {
      arp: this.arpEntries(),
      ...(ipv6 ? { ipv6 } : {}),
      ...(firewall ? { firewall } : {}),
      ...(lldp.length ? { lldp } : {}),
      ...(this.#ping?.running ? { pinging: true } : {}),
      ...(this.attacker.state() ? { attack: this.attacker.state()! } : {}),
      ...(this.#alerts.length ? { alerts: this.#alerts } : {}),
      ...(this.scanner.state() ? { scan: this.scanner.state()! } : {}),
      address: this.address(),
      ...(device?.vpnClient ? { raClient: this.raClient.state() } : {}),
      ...(device?.wgClient ? { wgClient: this.wgClient.state() } : {}),
      ...(this.#directoryLogin ? { directory: this.#directoryLogin } : {}),
      dnsCache: this.resolver.cacheEntries(),
      connections: this.connections(),
      ...(device?.dhcpServer ? { dhcpLeases: this.dhcpServer.leases() } : {}),
      ...(device?.syslogServer ? { syslog: [...this.#syslog] } : {}),
      ...(device?.loadBalancer ? { loadBalancer: this.loadBalancer.state()! } : {}),
      // Kopien, damit die Oberfläche eine unveränderliche Momentaufnahme erhält.
      ...(browser ? { browser: { ...browser, steps: [...browser.steps] } } : {}),
      mail: { ...mail, steps: [...mail.steps], inbox: [...mail.inbox], sent: [...mail.sent] },
      ...(device?.mailServer ? { mailboxes: this.mailServer.mailboxes() } : {}),
      ...(device?.type === 'ipphone' ? { voip: this.phone.state() } : {}),
      ...(device?.sipServer ? { sipRegistrations: this.pbx.state(), voicemails: this.pbx.voicemails(), sipTrunk: this.pbx.trunkState(), sipTrunks: this.pbx.trunkList(), cdr: this.pbx.cdr() } : {}),
      clock: this.clock.state(),
      ...(device?.snmp ? { snmpAgent: this.snmp.state() } : {}),
      ...(device?.snmpManager ? { snmpManager: this.snmpManager.state() } : {}),
      ...(device?.flowCollector ? { flowCollector: this.flowCollector.state() } : {}),
      ...(device?.telemetryCollector ? { telemetryCollector: this.telemetryCollector.state() } : {}),
      ...(device?.metricsServer ? { metricsServer: this.metricsScraper.state() } : {}),
      ...(device?.backupJob ? { backup: this.backup.state() } : {}),
    };
  }
}
