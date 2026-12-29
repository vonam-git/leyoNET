import type { Codec } from '../net/emodel';

export const ATTACK_KINDS = ['arpSpoof', 'synFlood', 'portScan', 'sshGuess', 'dhcpRogue', 'macFlood', 'sipFraud'] as const;
export type AttackKind = (typeof ATTACK_KINDS)[number];
export interface AttackConfig {
  kind: AttackKind;
  /** Adresse oder Gerätename; leer = passendes Ziel im Netz. */
  target?: string;
  /** Sekunden nach dem Start der Simulation (Standard 2). */
  delay?: number;
}

export type DeviceType =
  | 'notebook'
  | 'pc'
  | 'server'
  | 'nas'
  | 'ipphone'
  | 'camera'
  | 'printer'
  | 'smartphone'
  | 'display'
  | 'sensor'
  | 'clientgroup'
  | 'switch'
  | 'l3switch'
  | 'router'
  | 'firewall'
  | 'accesspoint'
  | 'wlc'
  | 'modem'
  | 'cpe'
  | 'cloud'
  | 'internet';

/**
 * Übertragungsmedium einer Verbindung.
 * tp: Twisted-Pair (RJ45), fiber: Glasfaser, wireless: WLAN,
 * serial: serielle WAN-Leitung zwischen Routern, coax: Koaxialkabel (Kabelnetz/DOCSIS),
 * dsl: Telefon-Kupferleitung (ADSL/VDSL), cellular: Mobilfunk (LTE/5G),
 * bluetooth: Nahbereichsfunk zwischen gekoppelten Geräten (IEEE 802.15.1 «klassisch»),
 * ble: Bluetooth Low Energy – stromsparender Funk zwischen einem BLE-Gerät (Sensor) und einer Zentrale.
 */
export type Medium = 'tp' | 'fiber' | 'wireless' | 'serial' | 'coax' | 'dsl' | 'cellular' | 'bluetooth' | 'ble';
export const MEDIA: readonly Medium[] = ['tp', 'fiber', 'wireless', 'serial', 'coax', 'dsl', 'cellular', 'bluetooth', 'ble'];

/** Zugangstechnik eines Modems; bestimmt das Medium des WAN-Anschlusses und die Simulation. */
/** «ipv4»: nur IPv4, «dual»: IPv4 und IPv6 (Dual Stack), «ipv6»: nur IPv6. */
export type IpMode = 'ipv4' | 'dual' | 'ipv6';
export const IP_MODES: readonly IpMode[] = ['ipv4', 'dual', 'ipv6'];

/** Statische IPv6-Route: Zielnetz mit Präfix und nächster Router (oft eine Link-Local-Adresse mit Anschluss). */
export interface StaticRoute6 {
  network: string;
  gateway?: string;
  iface?: number;
}

import type { AccessList, FirewallConfig, RemoteVpnServer, VpnClient, VpnTunnel, WireguardServer, WireguardClient } from './security';
export type { FirewallConfig, FirewallRule, FirewallAction, FirewallProtocol, VpnTunnel, RemoteVpnServer, VpnClient, VpnUser, WireguardServer, WireguardClient, WgPeer } from './security';

export type RoutingMode = 'auto' | 'static' | 'dynamic';
export const ROUTING_MODES: readonly RoutingMode[] = ['auto', 'static', 'dynamic'];

export type ModemKind = 'cable' | 'fiber' | 'mobile' | 'adsl' | 'vdsl';
export const MODEM_KINDS: readonly ModemKind[] = ['cable', 'fiber', 'mobile', 'adsl', 'vdsl'];

export interface ModemConfig {
  kind: ModemKind;
}

/** Kapselung einer seriellen Leitung: Cisco-HDLC oder PPP (RFC 1661). Beide Enden müssen gleich sein. */
export type SerialEncapsulation = 'hdlc' | 'ppp';

/** Farbmarkierung für Anschlüsse und Bereiche (Dokumentationsmodus). */
export type ChannelMode = 'active' | 'passive' | 'on';
export const CHANNEL_MODES: readonly ChannelMode[] = ['active', 'passive', 'on'];
export const MAX_CHANNEL = 64;

export type TagColor = 'red' | 'orange' | 'yellow' | 'green' | 'teal' | 'blue' | 'purple' | 'pink' | 'gray';

/** Rolle eines Geräts, bestimmt u.a. die Farbe in der Oberfläche. */
export type DeviceRole = 'endpoint' | 'distribution' | 'routing';

export interface Point {
  x: number;
  y: number;
}

/** PoE-Typ der Speisequelle (PSE): Typ 1 (802.3af), Typ 2 (802.3at), Typ 3 und 4 (802.3bt). */
export type PoeStandard = 'af' | 'at' | 'bt3' | 'bt4';
export interface PoeConfig {
  standard: PoeStandard;
  /** Leistungsbudget des ganzen Switches in Watt. */
  budget: number;
}
export type PowerSource = 'poe' | 'local';

export interface VoipConfig {
  /** Rufnummer: Nebenstelle (z.B. 201) oder Nummer beim SIP-Provider (z.B. 0441234567), 2–15 Ziffern. */
  number: string;
  /** Adresse der Telefonanlage; fehlt = nur direkte Anrufe an eine IP-Adresse. */
  server?: string;
  /** Sprache mit EF (46), Signalisierung mit CS5 (40) markieren (RFC 4594); false = alles Best Effort. */
  marking?: boolean;
  /** Abnehmen: fehlt = von selbst nach einer Sekunde; false = klingelt, bis jemand abnimmt. */
  autoAnswer?: false;
  /** Nicht stören: Anrufe mit «besetzt» (486) abweisen. */
  dnd?: true;
  /** Codecs in der Reihenfolge der Vorliebe (RFC 3551); fehlt = alle, G.711 µ-law zuerst. */
  codecs?: Codec[];
  /** SIP-Passwort für die Anmeldung bei der Anlage (nur nötig, wenn sie Passwörter verlangt). */
  password?: string;
  /** Verschlüsselt telefonieren: Signalisierung über TLS (SIPS), Sprache als SRTP (RFC 3711). */
  encrypt?: true;
}

/** Rufgruppe (Sammelnummer): alle Mitglieder gleichzeitig oder der Reihe nach. */
export interface PbxGroup {
  number: string;
  name?: string;
  members: string[];
  /** Fehlt = alle gleichzeitig; «sequential» = der Reihe nach, je die Klingeldauer. */
  mode?: 'sequential';
}
export type ForwardWhen = 'always' | 'busy' | 'noAnswer';
/** Umleitung einer Nebenstelle oder Rufgruppe: immer, bei besetzt oder wenn niemand abnimmt. */
export interface PbxForward {
  from: string;
  when: ForwardWhen;
  /** Ziel: Nebenstelle, Rufgruppe oder die Combox-Nummer. */
  to: string;
}
/** Wählplan-Regel für Nummern ausserhalb der Anlage: Muster aus Ziffern, X (eine Ziffer) und «.» am Ende (beliebig viele). */
export interface DialRule {
  pattern: string;
  /** «trunk» = nach aussen (SIP-Trunk), «block» = sperren (403). */
  action: 'trunk' | 'block';
}
/** Telefonanlage: Rufgruppen, Umleitungen, Combox und Wählplan. */
export interface PbxConfig {
  groups?: PbxGroup[];
  forwards?: PbxForward[];
  /** Combox: Nummer zum Abhören und Nebenstellen mit Combox. */
  voicemail?: { number: string; boxes: string[] };
  /** Wählplan der Reihe nach; die erste passende Regel gilt. Ohne Treffer: 404. */
  dialPlan?: DialRule[];
  /** Klingeldauer bis «keine Antwort» in Sekunden (3–60); fehlt = 10. */
  ringSeconds?: number;
  /** SIP-Trunk zum Provider: Anmeldung mit Digest (RFC 8760), Durchwahlen (DDI). */
  trunk?: PbxTrunk;
  /** Als Provider: Konten für SIP-Trunks (Benutzer, Passwort, Nummernblock). */
  accounts?: PbxAccount[];
  /**
   * Nebenstellen mit Passwort: Dann melden sich nur diese Nummern an, mit Digest (RFC 8760), und
   * Anrufe kommen nur von der angemeldeten Adresse. Fehlt = jede Nummer darf sich anmelden.
   */
  extensions?: PbxExtension[];
  /** Telefonanlage macht TLS: Signalisierung zu und von den Telefonen ist verschlüsselt. */
  encrypt?: true;
}

/** Nebenstelle mit SIP-Passwort. */
export interface PbxExtension {
  number: string;
  password: string;
}

/** SIP-Trunk einer Telefonanlage. */
export interface PbxTrunk {
  /** Adresse des SIP-Providers. */
  provider: string;
  user: string;
  password: string;
  /** Durchwahl-Präfix (DDI), z.B. 0441234: Nebenstelle 201 ist von aussen 0441234201. */
  ddi: string;
  /** Unbekannte Durchwahl (z.B. die Hauptnummer) geht an diese Nebenstelle oder Rufgruppe. */
  main?: string;
}

/** Konto beim SIP-Provider: Anmeldung des Trunks und zugeteilter Nummernblock. */
export interface PbxAccount {
  user: string;
  password: string;
  ddi: string;
}

export interface QosConfig {
  /** DSCP der ankommenden Pakete übernehmen («trust dscp»); false = auf 0 zurücksetzen. Fehlt = true. */
  trust?: boolean;
}

export interface NetInterface {
  index: number;
  mac: string;
  /** IPv4-Adresse als Text, z.B. "192.168.0.10"; fehlt, solange nicht konfiguriert. */
  ip?: string;
  /** Subnetzmaske in Punktschreibweise, z.B. "255.255.255.0". */
  mask?: string;
  /** Nur Router: Interface bezieht seine Adresse per DHCP-Client (z.B. der Aussenanschluss am Provider, meist mit `nat`). Statische `ip`/`mask` entfallen dann; Adresse, Maske, Gateway und DNS kommen aus der Lease. */
  dhcp?: boolean;
  /** Nur Router: DHCP-Anfragen aus diesem Netz an diesen Server weiterleiten (DHCP-Relay). */
  dhcpRelay?: string;
  /** Nur Router: Interface zeigt ins Internet; ausgehende Pakete erhalten dessen Adresse (NAT). */
  nat?: boolean;
  /** Nur Switch: VLAN eines Access-Ports (fehlt = VLAN 1). */
  vlan?: number;
  /** Nur Switch: Trunk-Port, überträgt alle VLANs mit 802.1Q-Tag (VLAN 1 ohne Tag). */
  trunk?: boolean;
  /** Nur Switch, Access-Port: Voice-VLAN («switchport voice vlan»), per LLDP-MED an IP-Telefone gemeldet; Sprache mit Tag. */
  voiceVlan?: number;
  /** Router, Firewall: VRF, zu dem der Anschluss gehört («vrf forwarding KUNDE-A»); fehlt = globale Tabelle. */
  vrf?: string;
  /** Nur Switch, Trunk: erlaubte VLANs («switchport trunk allowed vlan»); fehlt = alle. */
  allowedVlans?: number[];
  /** Nur Switch, Trunk: VLAN ohne Tag («switchport trunk native vlan»); fehlt = 1. */
  nativeVlan?: number;
  /** Nur Switch: Port-Channel (Link Aggregation), dem der Port angehört («channel-group 1»). */
  channel?: number;
  /** Nur Switch: Aushandlung im Port-Channel: LACP aktiv, passiv oder fest ohne LACP («on»). Fehlt = aktiv. */
  channelMode?: ChannelMode;
  /** Switch und Router: Name der Zugriffsliste für eingehende Pakete («ip access-group NAME in»). */
  aclIn?: string;
  /** Nur Router: Zugriffsliste für Pakete, die der Router über diesen Anschluss hinausschickt («ip access-group NAME out»). */
  aclOut?: string;
  /** Nur Switch mit DHCP-Snooping: An diesem Port darf ein DHCP-Server antworten («ip dhcp snooping trust», RFC 7513 «DHCP-Trust»). */
  dhcpTrusted?: boolean;
  /** Nur Switch: Port-Sicherheit, höchstens so viele MAC-Adressen an diesem Port («switchport port-security maximum»); weitere werden verworfen. */
  portSecurity?: number;
  /** Nur Switch (Zugangsport): BPDU Guard («spanning-tree bpduguard enable»). Empfängt der Port ein STP-BPDU, wird er sofort stillgelegt (err-disabled), damit ein untergeschobener Switch keine Schleife oder Root-Übernahme auslösen kann. Erholung: Port aus- und wieder einschalten. */
  bpduGuard?: boolean;
  /**
   * Nur Switch (Zugangsport): 802.1X-Portkontrolle (IEEE 802.1X-2020). Der Port bleibt gesperrt,
   * bis sich das Gerät per EAP über einen RADIUS-Server (`Device.radius`) angemeldet hat. EAPOL
   * (EtherType 0x888E) ist immer erlaubt, alles andere erst nach «authorized».
   */
  dot1x?: boolean;
  /**
   * Nur Switch mit DHCP-Snooping: IP Source Guard («ip verify source»). IPv4-Pakete von diesem Port
   * nur mit der Adresse, die der DHCP-Server dem Gerät (MAC) zugeteilt hat; gefälschte oder fest
   * eingetragene Absender werden verworfen.
   */
  ipSourceGuard?: boolean;
  /** Administrativ abgeschaltet («shutdown»): Link ist aus, nichts wird gesendet oder empfangen. */
  shutdown?: boolean;
  /**
   * Duplex-Modus dieses Ethernet-Anschlusses («duplex auto|full|half»); fehlt = auto.
   * «auto» handelt Vollduplex aus, wenn die Gegenseite ebenfalls auto ist; ist die Gegenseite
   * fest eingestellt, fällt die auto-Seite auf Halbduplex zurück (IEEE 802.3, keine Duplex-Erkennung
   * bei paralleler Erkennung). Unterschiedliche Modi an den Enden = Duplex-Fehlanpassung (Teilverlust
   * durch späte Kollisionen); Behebung durch «auto» auf beiden Seiten oder gleiche feste Einstellung.
   */
  duplex?: Duplex;
  /** Eingebaute Hardware-Störung an diesem Anschluss (für Fehlersuche-Übungen): CRC (Rahmen kaputt), Duplex-Fehler (Teilverlust) oder flackernder Link. */
  fault?: PortFault;
  /** Nur Switch mit PoE: an diesem Anschluss kein Strom liefern («power inline never»). */
  poeOff?: boolean;
  /** Bandbreite in kbit/s, mit der der Port sendet (Engpass, z.B. WAN-Leitung); fehlt = unbegrenzt. */
  rate?: number;
  /** Farbmarkierung des Anschlusses (z.B. für Patchfelder und Dokumentation). */
  color?: TagColor;
  /** Beschreibung, z.B. «Uplink Stock 2» («description» in der CLI). */
  description?: string;
  /** SFP-Einschub (für Glasfaser) statt RJ45-Buchse. */
  sfpSlot?: boolean;
  /** Eingestecktes SFP-Modul; ohne Modul funktioniert der Einschub nicht. */
  sfp?: SfpModule;
  /** Nur Router: serieller WAN-Anschluss statt Ethernet (kein ARP, Punkt-zu-Punkt). */
  serial?: boolean;
  /** Serielle Anschlüsse: Kapselung; fehlt = HDLC. */
  encapsulation?: SerialEncapsulation;
  /** OSPF-Kosten dieses Anschlusses; fehlt = 10. */
  ospfCost?: number;
  /** Nur Internet (Provider): Kunden an diesem Anschluss erhalten CGNAT (100.64.0.0/10 wird übersetzt). */
  cgnat?: boolean;
  /** IPv6-Adresse mit Präfix, z.B. "2001:db8:1::1/64" (RFC 5952). Link-Local entsteht automatisch. */
  ipv6?: string;
  /** Nur Router/Internet-Box: in diesem Netz Adressen per DHCPv6 vergeben (Router Advertisement mit M-Flag). */
  dhcp6?: boolean;
  /** Nur Router/Internet-Box: IPv6-DNS-Server, den dieses Netz im Router Advertisement (RDNSS) und per DHCPv6 erhält. */
  dns6?: string;
  /** Präfix-Delegation (RFC 9915): aus diesem Präfix (z.B. "2001:db8:ff00::/40") delegiert dieser Anschluss Teilpräfixe an anfragende Router. */
  pd6Pool?: string;
  /** Präfix-Delegation: Länge der delegierten Teilpräfixe (Standard 56). */
  pd6Len?: number;
  /** Präfix-Delegation: dieser Anschluss (zum Provider) fordert per DHCPv6 ein Präfix an. */
  pd6Client?: boolean;
  /** Präfix-Delegation: dieser Anschluss (ins eigene Netz) erhält ein /64 aus dem delegierten Präfix und kündigt es per Router Advertisement an. */
  pd6Lan?: boolean;
}

/**
 * SFP-Module: Beide Enden einer Glasfaserverbindung brauchen denselben Typ
 * (Multimode SX/SR auf kurze, Singlemode LX/LR auf lange Distanzen).
 */
export type SfpModule = '1G-SX' | '1G-LX' | '10G-SR' | '10G-LR';
export const SFP_MODULES: readonly SfpModule[] = ['1G-SX', '1G-LX', '10G-SR', '10G-LR'];

/**
 * Eingebaute Hardware-Störung an einem Anschluss (Fehlersuche): «crc» = defektes Kabel/Buchse,
 * Rahmen kommen kaputt an und werden verworfen (Totalausfall trotz «up»); «duplex» = Duplex-/
 * Geschwindigkeits-Fehlanpassung, ein Teil der Rahmen geht verloren; «flap» = Link flackert
 * (wiederholt up/down). Von Lehrpersonen gesetzt, von Lernenden zu finden und zu beheben.
 */
export type PortFault = 'crc' | 'duplex' | 'flap';
export const PORT_FAULTS: readonly PortFault[] = ['crc', 'duplex', 'flap'];

/**
 * Duplex-Modus eines Ethernet-Anschlusses: «auto» (Autonegotiation, Vorgabe), «full» (fest
 * Vollduplex) oder «half» (fest Halbduplex). Siehe `NetInterface.duplex`.
 */
export type Duplex = 'auto' | 'full' | 'half';
export const PORT_DUPLEX: readonly Duplex[] = ['auto', 'full', 'half'];

/**
 * Router: logisches Interface auf einem physischen Anschluss für ein VLAN
 * (802.1Q-Subinterface, z.B. eth0.10). Grundlage für Router-on-a-Stick.
 */
export interface SubInterface {
  /** Physischer Anschluss (Index). */
  parent: number;
  vlan: number;
  ip?: string;
  mask?: string;
  dhcpRelay?: string;
  vrf?: string;
  /** Zugriffsliste für Pakete aus diesem VLAN («ip access-group NAME in»). */
  aclIn?: string;
  /** Zugriffsliste für Pakete, die in dieses VLAN geroutet werden («ip access-group NAME out»). */
  aclOut?: string;
}

/** Loopback-Interface eines Routers oder Layer-3-Switches («interface loopback0»): immer aktiv, z.B. für die Router-ID. */
export interface Loopback {
  /** Nummer 0–99. */
  id: number;
  ip?: string;
  mask?: string;
  vrf?: string;
}

/** VXLAN-Segment: VNI, zugeordnetes VLAN und die anderen VTEPs (statische Liste, Ingress Replication). */
export interface VxlanVni {
  vni: number;
  /** VLAN dieses Switches, das über die VNI verlängert wird («vn-segment» im VLAN). */
  vlan?: number;
  /** Adressen der anderen VTEPs («peer-ip»). */
  peers: string[];
}

/** Layer-3-Switch als VTEP («interface nve1»). */
export interface VxlanConfig {
  /** Logisches Interface mit der Absenderadresse, meist ein Loopback («source-interface loopback0»). */
  source?: number;
  vnis: VxlanVni[];
}

export const MAX_VNI = 16_777_215;

/**
 * VRF (Virtual Routing and Forwarding): eigene Routingtabelle auf demselben
 * Gerät, z.B. für zwei Kunden mit überlappenden Adressen. Anschlüsse werden
 * per `vrf` zugeordnet; Pakete bleiben in ihrer VRF.
 */
export interface Vrf {
  /** Name, z.B. «KUNDE-A» (Buchstaben, Ziffern, «-», «_»). */
  name: string;
  /** Statische Routen dieser VRF. */
  routes?: StaticRoute[];
}

/**
 * VRRP-Gruppe (RFC 9568, Version 3) auf einem logischen Interface eines Routers, einer Firewall oder
 * eines Layer-3-Switches: Mehrere Geräte teilen sich eine virtuelle Gateway-Adresse; das mit der
 * höchsten Priorität ist Master und beantwortet sie, die anderen springen bei einem Ausfall ein.
 */
export interface VrrpGroup {
  /** Logisches Interface (Anschluss, Subinterface oder VLAN-Interface). */
  iface: number;
  /** Virtual Router ID 1–255; bestimmt die virtuelle MAC 00:00:5E:00:01:{VRID}. */
  vrid: number;
  /** Virtuelle IPv4-Adresse, die Endgeräte als Gateway eintragen. */
  ip: string;
  /** Priorität 1–254 (fehlt = 100); der Besitzer der Adresse (eigene Interface-Adresse) hat immer 255. */
  priority?: number;
  /** false = ein Backup mit höherer Priorität übernimmt nicht von einem laufenden Master (fehlt = übernimmt, RFC 9568). */
  preempt?: false;
  /** Accept Mode: Der Master nimmt auch Pakete an die virtuelle Adresse selbst an, z.B. Ping (fehlt = nein, RFC 9568). */
  accept?: boolean;
  /** Fällt dieser Anschluss aus (z.B. der Uplink), sinkt die Priorität um `decrement` (Objekt-Tracking). */
  track?: { iface: number; decrement: number };
}

/** Layer-3-Switch: virtuelles Interface eines VLANs (SVI, «interface vlan 10»). */
export interface Svi {
  vlan: number;
  vrf?: string;
  /** Zugriffsliste für Pakete aus dem VLAN («ip access-group NAME in»), auch an den Switch selbst. */
  aclIn?: string;
  /** Zugriffsliste für Pakete, die ins VLAN geroutet werden («ip access-group NAME out»). */
  aclOut?: string;
  ip?: string;
  mask?: string;
  dhcpRelay?: string;
  /** IPv6-Adresse mit Präfix, z.B. "2001:db8:10::1/64"; der Switch kündigt das Präfix im VLAN an. */
  ipv6?: string;
  /** In diesem VLAN IPv6-Adressen per DHCPv6 vergeben. */
  dhcp6?: boolean;
  /** IPv6-DNS-Server für dieses VLAN (RDNSS, DHCPv6). */
  dns6?: string;
}

export interface PortForward {
  protocol: 'tcp' | 'udp';
  /** Port auf der Internet-Adresse des Routers. */
  port: number;
  /** Interner Rechner und Port, an den weitergeleitet wird. */
  to: string;
  toPort: number;
}

/** SD-WAN-Richtlinie: lenkt eine Verkehrsart über bevorzugte Uplinks. */
export interface SdwanPolicy {
  /** Name der Richtlinie (nur zur Anzeige). */
  name: string;
  /** Protokoll, auf das die Richtlinie passt (fehlt = jedes). */
  proto?: 'tcp' | 'udp' | 'icmp';
  /** Zielport, auf den die Richtlinie passt (nur TCP/UDP; fehlt = jeder). */
  dstPort?: number;
  /** DSCP-Wert, auf den die Richtlinie passt (fehlt = jeder). */
  dscp?: number;
  /** Bevorzugte Uplink-Anschlüsse in Reihenfolge. */
  prefer: number[];
}

export interface Device {
  /** Form "d<n>"; n bestimmt die MAC-Adressen des Geräts. */
  id: string;
  type: DeviceType;
  name: string;
  position: Point;
  /** Farbmarkierung (Tag) zur Dokumentation; auch von der Gastgeber-Seite per «markieren» setzbar. */
  color?: TagColor;
  /** Gesperrt: lässt sich nicht verschieben, löschen oder ändern (z.B. vorgegebenes Startnetz einer Prüfung). */
  locked?: true;
  interfaces: NetInterface[];
  /** Nur Endgeräte: Standardgateway und DNS-Server. */
  gateway?: string;
  dns?: string;
  /** Nur Endgeräte: Adresse per DHCP beziehen statt statisch. */
  dhcp?: boolean;
  /** Nur Rechner: DHCP-Server-Dienst. */
  dhcpServer?: DhcpServerConfig;
  /** Router, Firewall, Layer-3-Switch: DHCP-Pools je Netz (Cisco-Stil). */
  dhcpPools?: DhcpPool[];
  /** Router, Firewall, Layer-3-Switch: von den Pools ausgeschlossene Adressen. */
  dhcpExcluded?: DhcpExcluded[];
  /** Nur Rechner: DNS-Server-Dienst mit seiner Zone. */
  dnsServer?: DnsServerConfig;
  /** Nur Router/Internet-Box: DNS-Weiterleiter (Proxy) ohne eigene Zone. Clients fragen den Router (z.B. als per DHCP verteilten DNS-Server), er leitet an diesen Server weiter und gibt die Antwort zurück. */
  dnsForwarder?: string;
  /** Nur Rechner: Webserver mit seinen Seiten. */
  webServer?: WebServerConfig;
  /** Nur Server: Container-Host (internes Bridge-Netz mit Containern, veröffentlichte Ports). */
  containerHost?: ContainerHostConfig;
  /** Nur Server: Load Balancer, verteilt Verbindungen auf mehrere Server dahinter. */
  loadBalancer?: LoadBalancerConfig;
  reverseProxy?: ReverseProxyConfig;
  /** Nur Server: Zertifizierungsstelle (CA), stellt Zertifikate aus und beantwortet OCSP. */
  ca?: CaConfig;
  /** Rechner: installiertes Server-Zertifikat, das TLS-Dienste (HTTPS, DoH/DoT, Reverse Proxy, Syslog/TLS) vorzeigen. */
  serverCert?: Certificate;
  /** Endgeräte und Dienste: Namen der CAs, deren Wurzel als vertrauenswürdig gilt (Trust Store). */
  trustedCas?: string[];
  /** Nur NAS: Dateifreigabe über SMB und/oder NFS mit ihren Freigaben. */
  fileShare?: FileShareConfig;
  /** Notebook als Angreifer (nur für Sicherheits-Szenarien in der Simulation). */
  attack?: AttackConfig;
  /** PC, Notebook, Server: ARP-Schutz (unverlangte ARP-Angaben werden ignoriert). */
  arpGuard?: boolean;
  /** PC, Notebook, Server: SYN-Cookies (RFC 4987) gegen halb offene Verbindungen. */
  synCookies?: boolean;
  /** PC, Notebook, Server: Netzscanner installiert. */
  scanner?: boolean;
  /** Nur Rechner: Mailserver (SMTP, POP3, IMAP) mit Postfächern. */
  mailServer?: MailServerConfig;
  /** Endgeräte: E-Mail-Konto für die Anwendung "E-Mail". */
  mailAccount?: MailAccount;
  /** Nur Vermittlungsrechner: statische Routen. */
  routes?: StaticRoute[];
  /** Nur Router mit NAT: Portweiterleitungen von aussen an interne Rechner. */
  portForwards?: PortForward[];
  /**
   * Nur Switch (Layer 2): unmanaged, also ein einfacher Switch ohne Verwaltung. Er lernt MAC-Adressen
   * und leitet weiter, hat aber keine Konsole, keine Verwaltungsadresse, keine VLANs, kein Spanning Tree
   * und keine Schutzfunktionen (Einstellungen dazu lehnt das Modell ab). Fehlt = managed (alte Projekte).
   */
  unmanaged?: boolean;
  /** Nur Switch: Spanning Tree aktiv; erst dann sind Schleifen zwischen Switches erlaubt. */
  stp?: boolean;
  /** Nur Switch: STP-Priorität (Standard 32768); kleiner = eher Root-Bridge. */
  stpPriority?: number;
  /** Nur Switch: «rstp» = Rapid Spanning Tree (IEEE 802.1Q, Klausel 13); fehlt = klassisches STP (IEEE 802.1D). */
  stpMode?: 'rstp';
  /**
   * Nur Switch: DHCP-Snooping. Antworten von DHCP-Servern (Offer, Ack, Nak) nur an vertrauenswürdigen
   * Ports (`dhcpTrusted`), Anfragen nur mit der eigenen MAC-Adresse als Client (RFC 7513, SAVI-DHCP).
   */
  dhcpSnooping?: boolean;
  /** Router, Switch mit Verwaltungs-Interface, Firewall, Rechner: Meldungen per Syslog (RFC 5424 über UDP, RFC 5426) an diesen Server. */
  syslog?: string;
  /** Transport der Syslog-Meldungen: fehlt = UDP 514 (RFC 5426); «tcp» = TCP 514 (RFC 6587); «tls» = TLS 6514 (RFC 5425). */
  syslogTransport?: 'tcp' | 'tls';
  /** Nur Rechner: Syslog-Server, sammelt die Meldungen anderer Geräte (UDP/TCP 514, TLS 6514). */
  syslogServer?: boolean;
  /** Zeitserver, bei dem das Gerät seine Uhr stellt (NTP, RFC 5905, UDP 123). */
  ntp?: string;
  /** Nur Rechner: Zeitserver-Dienst (NTP). Ohne eigenen Zeitserver (`ntp`) mit eigener Referenzuhr (Stratum 1). */
  ntpServer?: boolean;
  /** SNMP-Agent (SNMPv2c, RFC 3416): beantwortet Abfragen eines Managers und meldet Ereignisse (Traps). */
  snmp?: SnmpAgentConfig;
  /** Nur Rechner: SNMP-Manager (Überwachung), fragt Geräte regelmässig ab und sammelt Traps (UDP 162). */
  snmpManager?: SnmpManagerConfig;
  /** Router, L3-Switch, Firewall: Flussdaten-Export (NetFlow v9 RFC 3954 bzw. IPFIX RFC 7011) an einen Collector. */
  flowExport?: FlowExportConfig;
  /** Nur Rechner: Flussanalyse-Dienst (Collector), nimmt Flussdaten entgegen (IPFIX UDP 4739, NetFlow v9 UDP 2055). */
  flowCollector?: boolean;
  /** Nur Rechner: System-Exporter, stellt Kennzahlen im OpenMetrics-Textformat unter /metrics bereit (Pull-Modell). */
  metricsExporter?: boolean;
  /** Nur Rechner: Metrik-Server, holt periodisch /metrics von den eingetragenen Zielen (Pull). */
  metricsServer?: MetricsServerConfig;
  /** Router/Firewall: Streaming-Telemetrie (gNMI-vereinfacht), schickt den Zustand periodisch an einen Collector (Push, TCP/TLS 57400). */
  telemetry?: TelemetryConfig;
  /** Nur Rechner: Telemetrie-Collector, nimmt gestreamte Zustandsdaten der Geräte entgegen (TCP/TLS 57400). */
  telemetryCollector?: boolean;
  /** Router/Firewall: NETCONF-Dienst (RFC 6241, über SSH Port 830), modellbasierte Konfiguration per API. */
  netconf?: boolean;
  /** Router/Firewall: RESTCONF-Dienst (RFC 8040, über HTTPS), modellbasierte Konfiguration per API. */
  restconf?: boolean;
  /** Nur Rechner: TFTP-Server (RFC 1350, UDP 69), z.B. für Sicherungen von Router-Konfigurationen. */
  tftpServer?: boolean;
  /** Nur Rechner: Sicherungsserver (Datensicherung), nimmt Sicherungen anderer Server an (TCP 873). */
  backupServer?: boolean;
  /** Nur Rechner: RADIUS-Server (RFC 2865), prüft 802.1X-Anmeldungen der Switches (UDP 1812). */
  radiusServer?: RadiusServerConfig;
  /** Nur Switch: RADIUS-Client (Authenticator) für die 802.1X-Portkontrolle (`Interface.dot1x`). */
  radius?: RadiusClientConfig;
  /** Nur Rechner: Verzeichnisdienst (LDAP RFC 4511 + Kerberos-KDC RFC 4120) mit Benutzern und Gruppen. */
  directoryServer?: DirectoryServerConfig;
  /** Endgeräte und Dienste: Anbindung an einen Verzeichnisdienst (zentrale Anmeldung bzw. Kerberos-Dienst). */
  directory?: DirectoryClientConfig;
  /** Switch/L3-Switch/Router: LLDP eingeschaltet (IEEE 802.1AB) – stellt sich am Port vor und sammelt Nachbarn. */
  lldp?: boolean;
  /** Nur Switch: Port-Mirroring (SPAN) – kopiert Rahmen von Quellports auf einen Zielport zum Mitschneiden. */
  monitors?: MonitorSession[];
  /** Router/Firewall: Verfügbarkeitsmessung (IP SLA) – ICMP-Echo-Proben an Ziele. */
  slaProbes?: SlaProbe[];
  /** PC, Notebook, Server: 802.1X-Supplicant mit Anmeldedaten für die Portanmeldung per EAP. */
  dot1x?: Dot1xSupplicant;
  /** Nur Rechner: Sicherungsjob, sichert die Daten der Dienste regelmässig auf einen Sicherungsserver. */
  backupJob?: BackupJob;
  /** Nur Rechner: abgelegte Dateien (TFTP-Server, Sicherungsserver). */
  files?: StoredFile[];
  /** Nur Switch, Layer-3-Switch: Power over Ethernet nach IEEE 802.3 (Typ und Leistungsbudget). */
  poe?: PoeConfig;
  /** IP-Telefon, Kamera, Access Point: Stromversorgung; fehlt = PoE bei Telefon und Kamera, Netzteil beim Access Point. */
  power?: PowerSource;
  /** Gespeistes Gerät: PoE-Klasse 0–8 (IEEE 802.3, Klausel 33 und 145); fehlt = Standard des Geräts. */
  poeClass?: number;
  /** Gespeicherte Konfiguration («copy running-config startup-config»), als Text wie «show running-config». */
  startupConfig?: string;
  /** IP-Telefon: Rufnummer und Telefonanlage (SIP, RFC 3261). */
  voip?: VoipConfig;
  /**
   * Physischer Schutz vor Vorfällen (Reiter «Schutz»): «Bad USB» wirkt nicht auf ein Gerät mit
   * gesperrten USB-Anschlüssen; Überspannung zerstört ein Gerät mit Überspannungsschutz/USV nicht;
   * bei Diebstahl bleiben die Daten einer verschlüsselten Festplatte geschützt.
   */
  usbLocked?: true;
  surgeProtection?: true;
  diskEncrypted?: true;
  /** Server: Telefonanlage (SIP-Registrar und -Proxy). */
  sipServer?: boolean;
  /** Telefonanlage: Rufgruppen, Umleitungen, Combox und Wählplan (nur mit `sipServer`). */
  pbx?: PbxConfig;
  /** Switch, Layer-3-Switch, Router, Firewall: QoS mit Prioritäts-Warteschlangen (DiffServ, RFC 2474). */
  qos?: QosConfig;
  /** Nur Router: 802.1Q-Subinterfaces (Router-on-a-Stick). */
  subinterfaces?: SubInterface[];
  /** Router, Firewall, Layer-3-Switch: Loopback-Interfaces. */
  loopbacks?: Loopback[];
  /** Router, Firewall, Layer-3-Switch: VRFs (eigene Routingtabellen). */
  vrfs?: Vrf[];
  /** Layer-3-Switch: VXLAN-Tunnelendpunkt (VTEP). */
  vxlan?: VxlanConfig;
  /** Nur Layer-3-Switch: VLAN-Interfaces mit Adresse. */
  svis?: Svi[];
  /** Router, Firewall, Layer-3-Switch: VRRP-Gruppen (redundantes Gateway, RFC 9568). */
  vrrp?: VrrpGroup[];
  /** Nur Layer-3-Switch: false = Routing zwischen VLANs ausgeschaltet («no ip routing»). */
  ipRouting?: boolean;
  /** Nur Access Point: Funknetz, das er ausstrahlt (und Mesh-Verbund). */
  wlan?: WlanConfig;
  /** Endgeräte: Funknetz, mit dem sie sich verbinden. */
  wifi?: WifiClient;
  /** Smartphone, Notebook, PC, Drucker: Bluetooth (Nahbereichsfunk, IEEE 802.15.1 «klassisch»). */
  bluetooth?: BluetoothConfig;
  /** Sensor, Smartphone, Notebook, PC: Bluetooth Low Energy (GATT). */
  ble?: BleConfig;
  /** Nur WLAN-Controller: WLAN-Profile, AP-Gruppen und Zuordnungen. */
  wlc?: WlcConfig;
  /** Stockwerk (Index in `Topology.floors`); fehlt = Stockwerk 0. */
  floor?: number;
  /** Zugang zur Befehlszeile (Router und Switches). */
  cli?: CliConfig;
  /** Nur Switches: Namen der VLANs («vlan 10» / «name Verwaltung»). */
  vlanNames?: VlanName[];
  /**
   * Nur Switches: angelegte VLANs ausser VLAN 1 («vlan 10»). Ein Switch leitet
   * nur VLANs weiter, die er kennt. Fehlt das Feld (Dateien vor Version 1.2),
   * gelten alle verwendeten VLANs als angelegt.
   */
  vlanDb?: number[];
  /** In diesem Rack (Bereich der Art «rack») eingebaut. */
  rack?: string;
  /** Nur Client-Gruppe: Anzahl Rechner, die sich den Anschluss teilen (alle per DHCP). */
  groupSize?: number;
  /** Nur Modem: Zugangstechnik. */
  modem?: ModemConfig;
  /**
   * Klassen-Verbund: Dieses Gerät (Modem, Internet-Box oder Router) ist der Anschluss des
   * Standorts an die Klassen-Infrastruktur; `iface` ist der Anschluss zum Provider.
   */
  verbund?: { iface: number };
  /** Nur Internet: Provider der Klassen-Infrastruktur, hier hängen die Standorte an. */
  verbundProvider?: boolean;
  /** Nur Router: statisches NAT 1:1 (Source-NAT mit Rückweg). */
  staticNat?: StaticNat[];
  /**
   * NAT-Geräte: SIP-ALG eingeschaltet. Schreibt die Adresse im SDP auf die öffentliche um, öffnet
   * aber keinen Port für die Sprache: der Provider schickt seine Sprache ins Leere (einseitiger Ton).
   * Häufige Fehlerquelle in der Praxis; Abhilfe: ausschalten.
   */
  sipAlg?: true;
  /** Router, Internet-Box, Endgeräte: Paketfilter (Router: weitergeleitete Pakete, Endgerät: eingehende). */
  firewall?: FirewallConfig;
  /** Switches und Router: benannte Zugriffslisten (ACL), zugewiesen über `aclIn`/`aclOut` am Anschluss. */
  acls?: AccessList[];
  /** Nur Router: IPsec-Tunnel zu anderen Standorten (Site-to-Site-VPN). */
  vpn?: VpnTunnel[];
  /** Nur Router: SD-WAN-Richtlinien (steuern weitergeleiteten Verkehr über mehrere Uplinks). */
  sdwan?: SdwanPolicy[];
  /** Nur Router: Remote-Access-VPN-Gateway (einzelne Geräte wählen sich ein, IKEv2/EAP). */
  vpnServer?: RemoteVpnServer;
  /** Endgerät: Remote-Access-VPN-Client (wählt sich bei einem Gateway ein). */
  vpnClient?: VpnClient;
  /** Nur Router: WireGuard-Gateway (Public-Key-Einwahl). */
  wgServer?: WireguardServer;
  /** Endgerät: WireGuard-Client. */
  wgClient?: WireguardClient;
  /** Nur Internet (Provider): öffentliche Adresse, hinter der CGNAT-Kunden erscheinen. */
  cgnatAddress?: string;
  /**
   * Routing-Art (Router und Layer-3-Switches): «auto» berechnet die Routen
   * selbst aus dem Netzplan (für Einsteiger), «static» nur eigene statische
   * Routen, «dynamic» zusätzlich OSPF/RIP/BGP. Fehlt = wie bisher: statisch,
   * mit eingerichtetem Protokoll dynamisch.
   */
  routingMode?: RoutingMode;
  /** Endgeräte: IPv6 automatisch beziehen (SLAAC oder DHCPv6, je nach Router Advertisement). */
  ipv6Auto?: boolean;
  /** Endgeräte: IPv6-Standardgateway bei fester Adresse (globale oder Link-Local-Adresse des Routers). */
  gateway6?: string;
  /** Endgeräte: IPv6-DNS-Server bei fester Adresse (bei automatischer Konfiguration vom Router). */
  dns6?: string;
  /** Router, Internet-Box, Internet: statische IPv6-Routen. */
  routes6?: StaticRoute6[];
  /** Internet-Box: DS-Lite (RFC 6333). IPv4 aus dem Heimnetz geht im IPv6-Tunnel zum AFTR des Providers. */
  dsLite?: { aftr: string };
  /** Internet (Provider): arbeitet als AFTR für DS-Lite und übersetzt die getunnelten IPv4-Pakete per CGNAT. */
  aftr?: boolean;
  /** Router: arbeitet als NAT64-Übersetzer (RFC 6146). Pakete an 64:ff9b::v4 werden nach IPv4 übersetzt. */
  nat64?: boolean;
  /** IPv6: OSPFv3 und RIPng (Router und Layer-3-Switches). */
  ospf6?: Ospf6Config;
  ripng?: RipngConfig;
  /** Dynamisches Routing (Router und Layer-3-Switches). */
  ospf?: OspfConfig;
  bgp?: BgpConfig;
  rip?: RipConfig;
  /** Shop-Variante, z.B. «rack» beim Server; bestimmt Preis und Symbol. */
  variant?: string;
}

/** SNMP-Agent eines Geräts (SNMPv2c, RFC 3416; Community nach RFC 1901). */
export interface SnmpAgentConfig {
  /** Community (Lesezugriff), z.B. «public»; nur für die Simulation, im Klartext. */
  community: string;
  /** Manager, an den Traps gehen (UDP 162); fehlt = keine Traps. */
  trapHost?: string;
  /** sysLocation, z.B. «Rack 1, Raum 204». */
  location?: string;
  /** sysContact, z.B. «Informatik». */
  contact?: string;
}

/** Protokoll des Flussdaten-Exports: IPFIX (RFC 7011) oder NetFlow v9 (RFC 3954). */
export type FlowProtocol = 'ipfix' | 'netflow9';

/** Vergleich einer Alarmregel. */
export type AlertOp = '>' | '>=' | '<' | '<=';

/** Schweregrad eines Alarms. */
export type AlertSeverity = 'info' | 'warning' | 'critical';

/**
 * Alarmregel auf einer Kennzahl: Trifft der Vergleich (Wert op Schwelle) für die Haltezeit `for`
 * zu, geht der Alarm von «pending» auf «firing». Idee wie bei der normierten Schwellenüberwachung
 * in SNMP RMON (RFC 2819) / Alarm-MIB (RFC 3877), hier auf den eingelesenen Metriken.
 */
export interface AlertRule {
  /** Name der Regel (erscheint im Alarm). */
  name: string;
  /** Kennzahl, die beobachtet wird (z.B. `up`, `node_interface_up`). */
  metric: string;
  op: AlertOp;
  threshold: number;
  /** Haltezeit in Sekunden, die der Vergleich zutreffen muss, bevor der Alarm feuert (fehlt = 0). */
  for?: number;
  /** Schweregrad (fehlt = warning). */
  severity?: AlertSeverity;
}

/** Metrik-Server: holt periodisch /metrics von den Zielen (Pull-Modell, OpenMetrics). */
export interface MetricsServerConfig {
  /** Adressen der Ziele (System-Exporter), die abgefragt werden. */
  targets: string[];
  /** Abfrage-Intervall in Sekunden (fehlt = 15). */
  interval?: number;
  /** Alarmregeln auf den eingelesenen Kennzahlen. */
  rules?: AlertRule[];
}

/**
 * Streaming-Telemetrie eines Geräts (Router/Firewall), gNMI-vereinfacht: Das Gerät schickt seinen
 * Zustand (Modellpfade nach Art von OpenConfig) periodisch an den Collector (Push), statt ihn
 * abzuwarten. Übertragung über TCP (Standard) oder TLS. Leere Pfadliste = alle Pfade abonnieren.
 */
export interface TelemetryConfig {
  /** Collector (Telemetrie-Dienst auf einem Rechner), an den gestreamt wird. */
  collector: string;
  /** Sendeintervall in Sekunden (fehlt = 10). */
  interval?: number;
  /** Transport: TCP (Standard, unverschlüsselt) oder TLS (verschlüsselt). */
  transport?: 'tcp' | 'tls';
  /** Abonnierte Modellpfade (z.B. «/interfaces»); leer = alle. */
  paths?: string[];
}

/**
 * Flussdaten-Export eines Geräts (Router/L3-Switch/Firewall): Es fasst gesehene Pakete zu
 * Flüssen zusammen (Schlüssel: Quelle, Ziel, Ports, Protokoll, Eingang) und schickt sie als
 * NetFlow v9 (RFC 3954) bzw. IPFIX (RFC 7011) an einen Collector.
 */
export interface FlowExportConfig {
  /** Collector (Flussanalyse-Dienst), an den die Flussdaten gehen. */
  collector: string;
  /** Protokoll: IPFIX (Standard, UDP 4739) oder NetFlow v9 (UDP 2055). */
  protocol: FlowProtocol;
  /** Aktives Timeout in Sekunden: laufende Flüsse werden spätestens so oft exportiert (fehlt = 60). */
  activeTimeout?: number;
  /** Inaktives Timeout in Sekunden: ruhende Flüsse gelten als beendet (fehlt = 15). */
  idleTimeout?: number;
}

/** SNMP-Manager auf einem Rechner: fragt die Geräte in `targets` alle `interval` Sekunden ab. */
export interface SnmpManagerConfig {
  community: string;
  targets: string[];
  /** Abfrageintervall in Sekunden (fehlt = 30). */
  interval?: number;
}

/** Ein Benutzer auf dem RADIUS-Server (Name und Passwort, nur für die Simulation im Klartext). */
export interface RadiusUser {
  user: string;
  pass: string;
  /** Wird dieser Benutzer angenommen, teilt der Server dem Port dieses VLAN zu (RFC 3580, Tunnel-Private-Group-ID); fehlt = VLAN des Ports. */
  vlan?: number;
}

/**
 * RADIUS-Server (Authentifizierungsserver, RFC 2865) auf einem Rechner: prüft 802.1X-Anmeldungen
 * (EAP, RFC 3748) der Authenticators (Switches) und antwortet mit Access-Accept oder Access-Reject.
 */
export interface RadiusServerConfig {
  /** Gemeinsames Geheimnis mit den Authenticators (Switches); nur für die Simulation im Klartext. */
  secret: string;
  /** Erlaubte Benutzer (EAP-Identität und Passwort). */
  users: RadiusUser[];
}

/** RADIUS-Client auf einem Switch (Authenticator): Adresse des Servers und das gemeinsame Geheimnis. */
export interface RadiusClientConfig {
  server: string;
  secret: string;
}

/** Ein Benutzer im Verzeichnisdienst (Name, Passwort und Gruppen-Zugehörigkeit; nur für die Simulation im Klartext). */
export interface DirectoryUser {
  user: string;
  pass: string;
  /** Gruppen des Benutzers (z.B. «admins», «lernende»); für Gruppenregeln und didaktische Anzeige. */
  groups?: string[];
}

/**
 * Verzeichnisdienst auf einem Rechner: hält Benutzer und Gruppen zentral. Bietet eine einfache
 * LDAP-Anmeldung (RFC 4511, simple bind + Gruppen-Suche) und wirkt als Kerberos-KDC (RFC 4120):
 * Anmeldung (AS) gibt ein Ticket-Granting Ticket, damit holt der Client Service-Tickets (TGS),
 * die der Dienst mit seinem gemeinsamen Schlüssel prüft (Single Sign-on). Stark vereinfacht: alle
 * «Schlüssel» und «Tickets» sind SHA-256-Werte, kein echtes AES – nur für den Unterricht.
 */
export interface DirectoryServerConfig {
  /** Realm/Bereich des KDC (z.B. «EXAMPLE»); auch die LDAP-Basis. */
  realm: string;
  /** Hauptgeheimnis des KDC, aus dem die krbtgt- und Dienstschlüssel abgeleitet werden (Simulation: Klartext). */
  secret: string;
  /** Benutzerkonten (Name, Passwort, Gruppen). */
  users: DirectoryUser[];
  /** LDAP-Dienst (einfache Anmeldung und Gruppen-Suche) eingeschaltet; fehlt = ein. */
  ldap?: boolean;
  /** Kerberos-KDC (AS/TGS) eingeschaltet; fehlt = ein. */
  kerberos?: boolean;
}

/**
 * Verzeichnis-Anbindung eines Geräts: Adresse des Verzeichnisdienstes und wie das Gerät ihn nutzt.
 * «login» = zentrale Anmeldung beim Geräte-Login (LDAP bzw. Kerberos); «service» = das Gerät bietet
 * einen Kerberos-geschützten Dienst an und teilt mit dem KDC den Dienstschlüssel.
 */
export interface DirectoryClientConfig {
  /** Adresse des Verzeichnisdienstes (KDC/LDAP-Server). */
  server: string;
  /** Realm/Bereich, zu dem das Gerät gehört. */
  realm: string;
  /** Angemeldeter Benutzer auf diesem Gerät (zentrales Konto). */
  user: string;
  /** Passwort des angemeldeten Benutzers (nur für die Simulation im Klartext). */
  pass: string;
  /** Anmeldeverfahren: LDAP (simple bind) oder Kerberos (Ticket). Fehlt = ldap. */
  method?: 'ldap' | 'kerberos';
}

/** 802.1X-Supplicant auf einem Endgerät: Anmeldedaten für die Portanmeldung (EAP-Identität und Passwort). */
export interface Dot1xSupplicant {
  user: string;
  pass: string;
}

/** Verfügbarkeitsmessung (IP SLA): eine wiederkehrende ICMP-Echo-Probe an ein Ziel. */
export interface SlaProbe {
  /** Probennummer (wie «ip sla 1 …»). */
  id: number;
  /** Zieladresse (IPv4), die regelmässig angepingt wird. */
  target: string;
  /** Messintervall in Sekunden. */
  interval: number;
}

/** Richtung einer SPAN-Sitzung: empfangene (rx), gesendete (tx) oder beide Rahmen des Quellports. */
export type MonitorDirection = 'rx' | 'tx' | 'both';

/**
 * Port-Mirroring (SPAN): kopiert die Rahmen des Quellports `source` auf den Zielport `destination`.
 * Quelle und Ziel werden in Cisco mit getrennten Befehlen gesetzt; erst wenn beide da sind und sich
 * unterscheiden, kopiert der Switch wirklich.
 */
export interface MonitorSession {
  /** Sitzungsnummer (wie «monitor session 1 …»). */
  id: number;
  /** Quell-Anschluss (0-basiert), dessen Rahmen kopiert werden. */
  source?: number;
  /** Welche Rahmen kopiert werden (Standard: beide). */
  direction: MonitorDirection;
  /** Ziel-Anschluss (0-basiert), an dem der Analyse-Rechner mitschneidet. */
  destination?: number;
}

/** Sicherungsjob: Daten der Dienste alle `interval` Minuten zum Sicherungsserver `server`. */
export interface BackupJob {
  server: string;
  /** Minuten (fehlt = 60). */
  interval?: number;
  /** So viele Sicherungen behält der Server von diesem Gerät (fehlt = 5). */
  keep?: number;
}

/** Datei auf einem Rechner: Konfiguration (über TFTP) oder Sicherung (Datensicherung). */
export interface StoredFile {
  name: string;
  kind: 'config' | 'backup';
  content: string;
  /** Absender (Gerätename), bei Sicherungen der gesicherte Rechner. */
  from?: string;
  /** Zeitpunkt nach der Uhr des Servers (ISO 8601, RFC 3339); fehlt, solange die Uhr nicht gestellt ist. */
  time?: string;
}

/** Statisches NAT: Der interne Rechner erscheint aussen unter einer eigenen öffentlichen Adresse. */
export interface StaticNat {
  inside: string;
  outside: string;
  /**
   * Richtung: «snat» ersetzt nur die Quelladresse ausgehender Verbindungen
   * (Antworten kommen zurück, neue Verbindungen von aussen nicht), «dnat» nur
   * die Zieladresse eingehender (Antworten gehen mit der äusseren Adresse
   * hinaus). Fehlt = 1:1-NAT in beide Richtungen (SNAT und DNAT).
   */
  kind?: 'snat' | 'dnat';
}

export interface RoutedNetwork {
  network: string;
  /** Maske in Punktschreibweise. */
  mask: string;
}

export type RedistributeSource = 'connected' | 'static' | 'ospf' | 'bgp' | 'rip';

export interface OspfConfig {
  /** Router-ID; fehlt = höchste Interface-Adresse. */
  routerId?: string;
  /** Interfaces in diesen Netzen nehmen an OSPF teil (Area). */
  networks: (RoutedNetwork & { area: number })[];
  /** Diese Anschlüsse senden keine Hellos (Netz wird trotzdem bekanntgegeben). */
  passive?: number[];
  /** Standardroute an alle OSPF-Nachbarn verteilen («default-information originate»). */
  defaultOriginate?: boolean;
  redistribute?: RedistributeSource[];
}

/**
 * OSPFv3 (RFC 5340) für IPv6: anders als bei OSPFv2 nimmt man Anschlüsse auf,
 * nicht Netze («ipv6 ospf6 area 0» am Interface in FRRouting).
 */
export interface Ospf6Config {
  /** Router-ID (32 Bit, als IPv4-Adresse geschrieben); fehlt = höchste IPv4-Adresse, sonst aus der MAC. */
  routerId?: string;
  /** Anschlüsse (bei Layer-3-Switches VLAN-Interfaces) mit OSPFv3 und ihre Area. */
  interfaces: { iface: number; area: number }[];
  passive?: number[];
  defaultOriginate?: boolean;
  /** «ospf»/«rip» meinen hier die IPv6-Protokolle (OSPFv3, RIPng). */
  redistribute?: RedistributeSource[];
}

/** RIPng (RFC 2080) für IPv6: Anschlüsse mit RIPng. */
export interface RipngConfig {
  interfaces: number[];
  passive?: number[];
  defaultOriginate?: boolean;
  redistribute?: RedistributeSource[];
}

export interface BgpNeighbor {
  ip: string;
  remoteAs: number;
}

export interface BgpConfig {
  /** Autonomes System (1–4294967295; privat 64512–65534). */
  asn: number;
  routerId?: string;
  neighbors: BgpNeighbor[];
  /** Diese Netze werden angekündigt, sofern sie in der Routingtabelle stehen. */
  networks: RoutedNetwork[];
  redistribute?: RedistributeSource[];
}

export interface RipConfig {
  networks: RoutedNetwork[];
  passive?: number[];
  defaultOriginate?: boolean;
  redistribute?: RedistributeSource[];
}

/** Dokumentiertes VLAN mit Farbe; Switch-Anschlüsse im VLAN erscheinen in dieser Farbe. */
export interface VlanDef {
  id: number;
  name?: string;
  color: TagColor;
}

export interface VlanName {
  vlan: number;
  name: string;
}

export type WlanBand = '2.4' | '5';

/**
 * Sicherheitsverfahren eines Funknetzes (IEEE 802.11-2020 §12).
 * - `open`: keine Verschlüsselung.
 * - `wpa2`/`wpa3`: Personal, PSK bzw. SAE (ein gemeinsames Passwort).
 * - `wpa2-enterprise`/`wpa3-enterprise`: 802.1X/EAP mit RADIUS (je Person eigene Anmeldung).
 * Fehlt die Angabe, gilt WPA2-Personal, wenn ein Passwort gesetzt ist, sonst offen (abwärtskompatibel vor 1.23).
 */
export type WlanSecurity = 'open' | 'wpa2' | 'wpa3' | 'wpa2-enterprise' | 'wpa3-enterprise';

/** Betriebsart eines Access Points: eigenständig (eigene SSID) oder vom WLAN-Controller verwaltet (CAPWAP, RFC 5415). */
export type ApMode = 'standalone' | 'managed';

export interface WlanConfig {
  /** Eigenständig: ausgestrahlte SSID. Verwaltet: ohne Bedeutung (leer), die SSIDs kommen vom Controller. */
  ssid: string;
  /** WPA2/WPA3-Passwort (Personal); leer = offenes Netz. Nur für die Simulation, Klartext. */
  password?: string;
  /** Sicherheitsverfahren; fehlt = WPA2-Personal bei gesetztem Passwort, sonst offen. */
  security?: WlanSecurity;
  /** Enterprise: Verwaltungsadresse des RADIUS-Servers (IPv4). */
  radius?: string;
  /** Gäste-Isolation: Clients dieses Netzes dürfen nicht untereinander, nur zum Gateway. */
  guest?: boolean;
  band: WlanBand;
  channel: number;
  /** Mesh: verbindet sich drahtlos mit anderen Mesh-Access-Points derselben SSID. */
  mesh?: boolean;
  /** Betriebsart; fehlt = «standalone» (Verhalten wie vor Version 1.16). */
  mode?: ApMode;
  /** Verwaltet: Adresse des Controllers, fest eingetragen («capwap ap controller ip address»); fehlt = per DHCP-Option 43. */
  controller?: string;
  /** Verwaltet: feste Verwaltungsadresse des Access Points; fehlt = per DHCP. */
  ip?: string;
  mask?: string;
  gateway?: string;
}

/** Frequenzband eines WLAN-Profils auf dem Controller. */
export type WlanProfileBand = '2.4' | '5' | 'both';

/** WLAN-Profil auf dem Controller («wlan <id> <profil> <ssid>»). */
export interface WlanProfile {
  /** WLAN-ID 1–16. */
  id: number;
  /** Profilname, z.B. «BUERO». */
  name: string;
  ssid: string;
  /** WPA2/WPA3-PSK (Personal); fehlt = offenes Netz. Nur für die Simulation, Klartext. */
  password?: string;
  /** Sicherheitsverfahren; fehlt = WPA2-Personal bei gesetztem Passwort, sonst offen. */
  security?: WlanSecurity;
  /** Enterprise: Verwaltungsadresse des RADIUS-Servers (IPv4). */
  radius?: string;
  /** Gäste-Isolation: Clients dieses Netzes dürfen nicht untereinander, nur zum Gateway. */
  guest?: boolean;
  /** VLAN, in das der Access Point den Verkehr der Clients schaltet (lokales Switching). */
  vlan: number;
  band: WlanProfileBand;
  /** SSID wird nicht in Beacons angekündigt (Clients müssen sie kennen). */
  hidden?: boolean;
}

/** AP-Gruppe: welche WLANs die Access Points der Gruppe ausstrahlen. */
export interface ApGroup {
  name: string;
  /** WLAN-IDs der Profile. */
  profiles: number[];
}

/** Zuordnung eines Access Points (Gerätename) zu einer AP-Gruppe. */
export interface ApAssignment {
  ap: string;
  group: string;
}

/**
 * WLAN-Controller: verwaltet Access Points per CAPWAP (RFC 5415, Bindung an IEEE 802.11 nach RFC 5416).
 * Access Points ohne eigene Zuordnung gehören zur Gruppe «default»; gibt es sie nicht, strahlen sie alle Profile aus.
 */
export interface WlcConfig {
  profiles: WlanProfile[];
  groups?: ApGroup[];
  aps?: ApAssignment[];
}

export interface WifiClient {
  ssid: string;
  /** Personal: WPA2/WPA3-Passwort. Enterprise: Passwort der 802.1X-Anmeldung. Nur Simulation, Klartext. */
  password?: string;
  /** Enterprise: Benutzername der 802.1X-Anmeldung (EAP-Identität). */
  user?: string;
}

/**
 * Bluetooth eines Geräts (Nahbereichsfunk, IEEE 802.15.1 «klassisch»). Zwei Geräte reden nur
 * miteinander, wenn sie zuvor **gekoppelt** (gebondet) wurden; die Kopplung bindet die Adressen
 * gegenseitig. Reichweite deutlich kürzer als WLAN (Klasse 2, rund 10 m).
 */
export interface BluetoothConfig {
  /** Eingeschaltet: Gerät sendet/empfängt und ist für die Suche (Inquiry) sichtbar. */
  on?: boolean;
  /** Angezeigter Gerätename bei der Suche; fehlt = Gerätename. */
  name?: string;
  /** Kopplungscode (PIN/Passkey) für das Pairing; fehlt = «0000». Nur Simulation, Klartext. */
  pin?: string;
  /** Gekoppelte Gegenstellen: deren Bluetooth-Adressen (BD_ADDR = Basis-MAC). */
  bonded?: string[];
}

/** Bluetooth Low Energy (BLE). Ein Sensor ist Peripheriegerät (advertised GATT-Dienste), Smartphone/Notebook/PC sind Zentrale. */
export interface BleConfig {
  /** Eingeschaltet: Peripheriegerät sendet Advertising; Zentrale verbindet und liest GATT. */
  on?: boolean;
  /** Angezeigter Gerätename im Advertising; fehlt = Gerätename. */
  name?: string;
}

export interface CliUser {
  name: string;
  /** Nur für die Simulation, Klartext. */
  password: string;
}

export interface CliConfig {
  /** SSH-Zugang aktiv («ip ssh» / «line vty … transport input ssh»). */
  ssh?: boolean;
  users?: CliUser[];
  /** Passwort für den privilegierten Modus («enable secret»). */
  enableSecret?: string;
  /** Banner, das beim Anmelden erscheint. */
  banner?: string;
}

/** Eintragstypen nach RFC 1035 (A, NS, CNAME, PTR, MX, TXT) und RFC 3596 (AAAA). */
export type DnsType = 'A' | 'AAAA' | 'CNAME' | 'MX' | 'TXT' | 'NS' | 'PTR';
export const DNS_TYPES: readonly DnsType[] = ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS', 'PTR'];

export interface DnsRecord {
  /** Name in Kleinbuchstaben, z.B. "webserver1" oder "www.schule.example"; bei PTR z.B. "10.1.168.192.in-addr.arpa". */
  name: string;
  type: DnsType;
  /**
   * A: IPv4-Adresse, AAAA: IPv6-Adresse, CNAME/NS/PTR/MX: ein Name,
   * TXT: freier Text (höchstens 255 Zeichen).
   */
  value: string;
  /** Nur MX: Vorrang, kleiner = bevorzugt (Standard 10). */
  priority?: number;
  /** Gültigkeit im Cache der Clients in Sekunden. */
  ttl: number;
}

export interface DnsServerConfig {
  records: DnsRecord[];
  /**
   * Weiterleitung: Namen, die nicht in der eigenen Zone stehen, fragt der Server
   * bei diesem DNS-Server nach (rekursive Auflösung, z.B. Schul-DNS → Provider).
   */
  forwarder?: string;
  /** Verschlüsseltes DNS zusätzlich anbieten: DNS over HTTPS (RFC 8484, TCP 443). */
  doh?: boolean;
  /** Verschlüsseltes DNS zusätzlich anbieten: DNS over TLS (RFC 7858, TCP 853). */
  dot?: boolean;
  /** DNS64 (RFC 6147): fehlt zu einem Namen ein AAAA, aber ein A, eine AAAA aus dem Präfix 64:ff9b::/96 bilden (für NAT64). */
  dns64?: boolean;
}

export interface WebFile {
  /** Pfad mit führendem Schrägstrich, z.B. "/index.html". */
  path: string;
  /** Text (HTML, CSS …) oder bei Bildern eine data:-URL (image/jpeg, image/png, image/svg+xml, image/gif, image/webp). */
  content: string;
}

export interface WebServerConfig {
  files: WebFile[];
}

/** Ein veröffentlichter Port eines Containers: aussen am Host, innen am Container. */
export interface ContainerPublish {
  /** Port am Host (von aussen erreichbar). */
  hostPort: number;
  /** Port im Container (dort lauscht der Dienst). */
  containerPort: number;
}

/** Ein Container auf einem Container-Host. */
export interface Container {
  /** Name des Containers, z.B. "web1". */
  name: string;
  /** Abbild (nur zur Anzeige), z.B. "webserver". */
  image?: string;
  /** Adresse im Bridge-Netz, z.B. 172.17.0.2. */
  ip: string;
  /** Veröffentlichte Ports (Host → Container). */
  publish?: ContainerPublish[];
  /** Eigene Webseite des Containers (wird auf Container-Port 80 ausgeliefert). */
  web?: WebFile[];
}

/** Container-Host: internes Bridge-Netz mit Containern, nach aussen über den Host (NAT). */
export interface ContainerHostConfig {
  /** Bridge-Netz in CIDR-Schreibweise, z.B. 172.17.0.0/16. */
  subnet: string;
  /** Adresse der Bridge (Standard-Gateway der Container), z.B. 172.17.0.1. */
  gateway: string;
  containers: Container[];
}

/** Eine Regel des Reverse Proxy: passt sie, geht die Anfrage an diesen Server dahinter. */
export interface ProxyRule {
  /** Host-Kopf, auf den die Regel passt (leer = jeder Host). */
  host?: string;
  /** Pfad-Präfix, z.B. "/shop" (leer = jeder Pfad). */
  pathPrefix?: string;
  /** Ziel-Webserver: Name oder IPv4-/IPv6-Adresse. */
  backend: string;
}

/**
 * Reverse Proxy (Schicht 7): nimmt HTTP (Port 80) an und leitet jede Anfrage anhand von
 * Host-Kopf und Pfad an den passenden Webserver dahinter weiter.
 */
export interface ReverseProxyConfig {
  rules: ProxyRule[];
}

/**
 * Ein X.509-Zertifikat (RFC 5280), stark vereinfacht: Es bindet einen Namen (Common Name) an einen
 * Aussteller und eine Gültigkeit. Statt echter Schlüssel und Signaturen genügt für den Unterricht der
 * Name der ausstellenden CA; die Prüfung folgt der Kette bis zu einer vertrauten Wurzel-CA.
 */
export interface Certificate {
  /** Wem das Zertifikat gehört (Common Name), z.B. «www.schule.example» oder der Name der CA. */
  subject: string;
  /** Name der ausstellenden CA; bei der Wurzel gleich dem subject (selbstsigniert). */
  issuer: string;
  /** Von der CA vergebene Seriennummer, eindeutig innerhalb der CA. */
  serial: string;
  /** Gültig ab/bis als Tag «JJJJ-MM-TT» (RFC 5280, Validity). */
  notBefore: string;
  notAfter: string;
  /** true beim selbstsignierten Wurzelzertifikat einer CA. */
  ca?: true;
  /** Adresse des OCSP-Responders der ausstellenden CA (wie die AIA-Erweiterung in RFC 5280). */
  ocsp?: string;
}

/** Ein von der CA ausgestelltes Zertifikat samt Widerrufszustand (für CRL/OCSP). */
export interface IssuedCert {
  cert: Certificate;
  /** Widerrufen: die CA meldet es über OCSP/CRL als «revoked». */
  revoked?: true;
}

/**
 * Zertifizierungsstelle (CA) auf einem Server: eigene selbstsignierte Wurzel, eine laufende
 * Seriennummer und die Liste der ausgestellten Zertifikate. Die CA beantwortet Statusabfragen
 * (OCSP, RFC 6960) über das Netz.
 */
export interface CaConfig {
  /** Selbstsigniertes Wurzelzertifikat dieser CA. */
  root: Certificate;
  /** Nächste freie Seriennummer. */
  nextSerial: number;
  /** Ausgestellte Zertifikate (ohne die Wurzel). */
  issued: IssuedCert[];
}

/**
 * Eine Freigabe (geteilter Ordner) auf dem NAS: Name und ein paar Beispiel-Dateien zur Anschauung.
 * `readOnly` = nur lesen. Die Dateinamen dienen der Veranschaulichung, es wird kein echter Inhalt übertragen.
 */
export interface FileShare {
  name: string;
  files?: string[];
  readOnly?: boolean;
}

/**
 * Dateifreigabe eines NAS (Netzwerkspeicher), vereinfacht: SMB (TCP 445, Microsoft-Protokoll) und/oder
 * NFS (TCP 2049, RFC 8881) lassen sich einzeln einschalten. Ein Client «verbindet» eine Freigabe und
 * erhält die Liste der Dateien. Es werden keine echten Inhalte gespeichert oder übertragen.
 */
export interface FileShareConfig {
  smb?: boolean;
  nfs?: boolean;
  shares: FileShare[];
}

/** Verteilverfahren des Load Balancers. */
export type LbMethod = 'roundRobin' | 'leastConn' | 'sourceHash';
export const LB_METHODS: readonly LbMethod[] = ['roundRobin', 'leastConn', 'sourceHash'];

export interface LbBackend {
  /** Adresse des Servers dahinter. */
  ip: string;
  /** Port des Dienstes auf dem Server; fehlt = derselbe wie beim Load Balancer. */
  port?: number;
  /** Gewicht 1–100 (fehlt = 1): Ein Server mit Gewicht 3 bekommt dreimal so viele Verbindungen (wie HAProxy «weight»). */
  weight?: number;
}

/**
 * Load Balancer (Reverse Proxy auf Schicht 4, wie HAProxy im TCP-Modus): nimmt Verbindungen an
 * seinem Port an und leitet jede an einen der Server dahinter weiter. Die Server sehen als
 * Absender den Load Balancer.
 */
export interface LoadBalancerConfig {
  /** Port, an dem der Load Balancer Verbindungen annimmt (z.B. 80 für HTTP). */
  port: number;
  method: LbMethod;
  backends: LbBackend[];
  /** false = keine Health Checks; fehlt = alle 2 s ein TCP-Verbindungsaufbau zu jedem Server. */
  healthCheck?: false;
}

export interface Mailbox {
  /** Teil vor dem @, z.B. "anna". */
  user: string;
  /** Nur für die Simulation, im Klartext gespeichert: keine echten Passwörter verwenden. */
  password: string;
}

export interface MailServerConfig {
  /** Domain, für die der Server Post annimmt, z.B. "schule.example". */
  domain: string;
  mailboxes: Mailbox[];
}

export type MailProtocol = 'pop3' | 'imap';

export interface MailAccount {
  address: string;
  password: string;
  /** Name oder IP des Servers für ausgehende Post (SMTP). */
  smtpServer: string;
  /** Name oder IP des Servers für eingehende Post (POP3 oder IMAP). */
  incomingServer: string;
  protocol: MailProtocol;
}

export interface DhcpServerConfig {
  /** Erste und letzte vergebene Adresse; die Maske ist die des Servers. */
  start: string;
  end: string;
  gateway?: string;
  dns?: string;
  /** DHCP-Option 43: Adresse des WLAN-Controllers für Access Points (CAPWAP, RFC 5415 Abschnitt 3.3). */
  wlc?: string;
  /** Lease-Dauer in Sekunden. */
  leaseTime: number;
  /** Weitere Bereiche für entfernte Netze, die über ein DHCP-Relay angefragt werden. */
  scopes?: DhcpScope[];
  /** Feste Zuweisungen: Dieses Gerät (MAC) bekommt immer diese Adresse, auch ausserhalb des Bereichs. */
  reservations?: DhcpReservation[];
}

export interface DhcpReservation {
  /** MAC-Adresse in Grossbuchstaben, z.B. "02:00:00:00:05:00". */
  mac: string;
  ip: string;
}

/** DHCP-Pool auf einem Router oder Layer-3-Switch («ip dhcp pool NAME»). Vergeben wird das ganze Netz ohne ausgeschlossene Adressen. */
export interface DhcpPool {
  name: string;
  /** Netz, z.B. "192.168.10.0", und Maske in Punktschreibweise. Fehlt, solange «network» noch nicht gesetzt ist. */
  network?: string;
  mask?: string;
  gateway?: string;
  dns?: string;
  /** DHCP-Option 43: Adresse des WLAN-Controllers («option 43 ip …»). */
  wlc?: string;
  /** Gültigkeit in Sekunden; fehlt = 1 Tag wie auf Cisco-Geräten. */
  leaseTime?: number;
}

/** Ausgeschlossener Adressbereich («ip dhcp excluded-address A [B]»). */
export interface DhcpExcluded {
  start: string;
  end?: string;
}

export interface DhcpScope {
  start: string;
  end: string;
  mask: string;
  gateway?: string;
  dns?: string;
  /** DHCP-Option 43: Adresse des WLAN-Controllers. */
  wlc?: string;
}

export interface StaticRoute {
  /** Zielnetz, z.B. "10.1.0.0". */
  network: string;
  /** Maske in Punktschreibweise. */
  mask: string;
  /** Nächster Router; fehlt, wenn das Ziel über `iface` direkt erreichbar ist. */
  gateway?: string;
  /** Ausgangsanschluss; fehlt er, ergibt er sich aus dem Gateway. */
  iface?: number;
  /**
   * Administrative Distanz 1–255 («ip route … 200»); fehlt = 1. Eine grössere Distanz ergibt eine
   * Reserve-Route (Floating Static Route), die erst gilt, wenn die bessere wegfällt; 255 = nie verwenden.
   */
  distance?: number;
}

export interface Endpoint {
  device: string;
  iface: number;
}

export interface Cable {
  /** Form "c<n>". */
  id: string;
  a: Endpoint;
  b: Endpoint;
  /** Beschädigtes Kabel: so viele Prozent der Rahmen gehen verloren (für Fehlersuche-Übungen). */
  loss?: number;
  /** Medium; fehlt = Twisted-Pair-Kabel. */
  medium?: Medium;
  /** Kabellänge in Metern (optional). Beeinflusst die Signal-Laufzeit und das Oszilloskop. */
  length?: number;
}

/** Dokumentationsmodus: farbiger Bereich auf der Zeichenfläche, z.B. ein Subnetz oder ein Raum. */
export interface DocArea {
  /** Form "a<n>". */
  id: string;
  /**
   * «rack»: 19-Zoll-Schrank, in den Netzwerkgeräte eingebaut werden; «note»: Textfeld
   * mit Titel und frei formatiertem Text (Absätze, Listen, **fett**); sonst ein farbiger Bereich.
   */
  kind?: 'rack' | 'note';
  title: string;
  color: TagColor;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Netzadresse mit Präfix, z.B. "192.168.10.0/24"; die Oberfläche berechnet daraus die Netzinfos. */
  network?: string;
  /** VLAN-Nummer, falls der Bereich ein VLAN darstellt. */
  vlan?: number;
  /** Freitext, z.B. Zweck, Gateway, Verantwortliche. */
  note?: string;
  /** Öffentliches Netz (im Internet geroutete Adressen) statt privates Firmennetz. */
  public?: boolean;
  /** Stockwerk, auf dem der Bereich liegt; fehlt = auf allen sichtbar. */
  floor?: number;
  /** Nur «rack»: abschliessbarer Schrank; eingebaute Geräte sind vor Diebstahl geschützt. */
  locked?: true;
}

export interface Floor {
  name: string;
}

/** Unveränderlich: Jede Operation liefert eine neue Topologie. */
export interface Topology {
  /** Name des Projekts, z.B. «Übung 02»; wird auch zum Dateinamen beim Speichern. */
  title?: string;
  /** IP-Version des Projekts; fehlt = nur IPv4 (wie alle älteren Projekte). */
  ipMode?: IpMode;
  /** Simuliertes «heute» für die Gültigkeit von Zertifikaten «JJJJ-MM-TT»; fehlt = Standarddatum. */
  pkiDate?: string;
  devices: Device[];
  cables: Cable[];
  /** Nächste freie Nummer für Geräte- und Kabel-IDs, wird nie wiederverwendet. */
  nextId: number;
  /** Dokumentationsmodus: Bereiche mit Farbe, Titel und Netzinfos. */
  areas?: DocArea[];
  /** Stockwerke; fehlt = nur ein Stockwerk. */
  floors?: Floor[];
  /** Dokumentierte VLANs mit Farbe. */
  vlans?: VlanDef[];
}
