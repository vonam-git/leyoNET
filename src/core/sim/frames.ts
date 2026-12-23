import type { DnsRecord, DnsType, WlanSecurity } from '../model/types';
import type { SyslogMessage } from './syslog';
import type { Codec } from '../net/emodel';
export type { SyslogMessage } from './syslog';

export type { DnsRecord, DnsType };

// Pakete sind verschachtelte, unveränderliche Objekte statt Bytefolgen:
// Ethernet-Rahmen enthält ARP oder IPv4, IPv4 enthält ICMP oder UDP,
// UDP enthält Anwendungsdaten (DHCP, später DNS).

export const BROADCAST_MAC = 'FF:FF:FF:FF:FF:FF';
export const ZERO_MAC = '00:00:00:00:00:00';

export interface ArpPacket {
  kind: 'arp';
  op: 'request' | 'reply';
  senderMac: string;
  senderIp: string;
  targetMac: string;
  targetIp: string;
}

export type IcmpType = 'echoRequest' | 'echoReply' | 'destUnreachable' | 'timeExceeded';

export interface IcmpMessage {
  kind: 'icmp';
  type: IcmpType;
  id: number;
  seq: number;
  /** Nutzdaten in Byte (nur die Länge wird simuliert). */
  size: number;
  /** Bei "destUnreachable": Netz, einzelner Host oder UDP-Port (kein Dienst, RFC 792 Code 3) nicht erreichbar. */
  code?: 'net' | 'host' | 'port';
  /** Bei Fehlermeldungen: Kopfdaten des auslösenden Pakets. */
  original?: { src: string; dst: string; id: number; seq: number };
}

export type DhcpOp = 'discover' | 'offer' | 'request' | 'ack' | 'nak' | 'release';

export interface DhcpMessage {
  kind: 'dhcp';
  op: DhcpOp;
  /** Transaktionsnummer: ordnet Antworten der Anfrage zu. */
  xid: number;
  clientMac: string;
  /** Angebotene bzw. zugewiesene Adresse ("yiaddr"). */
  yourIp?: string;
  /** Vom Client gewünschte Adresse (Request). */
  requestedIp?: string;
  /** Adresse des DHCP-Servers ("Server Identifier"). */
  serverIp?: string;
  mask?: string;
  gateway?: string;
  dns?: string;
  /** Option 43 (herstellerspezifisch): Adresse des WLAN-Controllers für Access Points. */
  wlc?: string;
  /** Lease-Dauer in Sekunden. */
  leaseTime?: number;
  /** Adresse des DHCP-Relays, über das die Anfrage kam ("giaddr"); fehlt bei direkter Anfrage. */
  giaddr?: string;
}

export interface DnsMessage {
  kind: 'dns';
  id: number;
  response: boolean;
  question: { name: string; type: DnsType };
  answers: DnsRecord[];
  /** "nxdomain": Name unbekannt; "servfail": Server konnte nicht antworten (z.B. Weiterleitung ohne Antwort). */
  rcode: 'ok' | 'nxdomain' | 'servfail';
  /** Antwort aus der eigenen Zone (AA-Bit); sonst weitergeleitet («nicht autorisierend»). */
  authoritative?: boolean;
}

/** RIP Version 2 (RFC 2453), UDP-Port 520. */
export interface RipMessage {
  kind: 'rip';
  command: 'request' | 'response';
  entries: { network: string; mask: string; nextHop: string; metric: number }[];
}

/** RIPng (RFC 2080) für IPv6, UDP-Port 521 an ff02::9; nächster Hop ist der Absender (Link-Local). */
export interface RipngMessage {
  kind: 'ripng';
  command: 'request' | 'response';
  entries: { prefix: string; length: number; metric: number }[];
}

/**
 * DHCPv6 (RFC 9915): Solicit → Advertise → Request → Reply, UDP 546/547.
 * Client und Server werden über ihre DUID erkannt (hier aus der MAC, DUID-LL).
 */
export interface Dhcpv6Message {
  kind: 'dhcpv6';
  type: 'solicit' | 'advertise' | 'request' | 'reply';
  xid: number;
  clientMac: string;
  serverMac?: string;
  /** Vergebene Adresse (IA_NA). */
  address?: string;
  /** Gültigkeit in Sekunden. */
  lifetime?: number;
  dns?: string;
  /** Präfix-Delegation (IA_PD, RFC 9915): Der Client fordert ein Präfix an. */
  pd?: boolean;
  /** Präfix-Delegation: das vom Server delegierte Präfix (Netzadresse). */
  delegated?: string;
  /** Präfix-Delegation: Länge des delegierten Präfixes (z.B. 56). */
  delegatedLength?: number;
}

/**
 * IKEv2 (RFC 7296), UDP 500: zwei Router handeln den IPsec-Tunnel aus.
 * IKE_SA_INIT legt Verfahren und Schlüsselmaterial fest, IKE_AUTH beweist
 * den gemeinsamen Schlüssel (hier ein Prüfwert statt echter Kryptografie)
 * und vereinbart, welche Netze durch den Tunnel dürfen (Traffic Selectors).
 */
export interface IkeMessage {
  kind: 'ike';
  exchange: 'IKE_SA_INIT' | 'IKE_AUTH';
  response: boolean;
  /** SPI des Initiators und des Responders (identifizieren die Aushandlung). */
  ispi: number;
  rspi: number;
  msgId: number;
  /** IKE_AUTH: Beweis, dass man den Schlüssel kennt (Prüfwert, nie der Schlüssel selbst). */
  proof?: string;
  /** Traffic Selectors: eigenes und entferntes Netz. */
  tsi?: string;
  tsr?: string;
  /** Remote-Access (IKEv2/EAP): EAP-Identität des einwählenden Clients. */
  eapUser?: string;
  /** Remote-Access: Adresse, die der Gateway dem Client zuweist (Configuration Payload, RFC 7296). */
  assignedIp?: string;
  /** Fehler der Gegenseite. */
  notify?: 'AUTHENTICATION_FAILED' | 'TS_UNACCEPTABLE';
}

/**
 * WireGuard (UDP 51820): schlanker VPN-Handshake mit öffentlichen Schlüsseln (kein Benutzer/Passwort),
 * danach Datenpakete mit dem eingepackten Originalpaket. Stark vereinfacht, keine echte Kryptografie;
 * WireGuard ist eine eigene Spezifikation (kein RFC). Der Schlüssel identifiziert die Gegenstelle.
 */
export interface WireguardMessage {
  kind: 'wg';
  type: 'handshakeInit' | 'handshakeResponse' | 'data' | 'reject';
  /** Öffentlicher Schlüssel des Absenders. */
  sender: string;
  /** Datenpaket: das eingepackte Originalpaket. */
  inner?: Ipv4Packet;
}

/**
 * VXLAN (RFC 7348): ein ganzer Ethernet-Rahmen in UDP (Port 4789). Die VNI
 * (24 Bit) kennzeichnet das Layer-2-Segment, wie eine VLAN-Nummer, über ein geroutetes Netz hinweg.
 */
export interface VxlanMessage {
  kind: 'vxlan';
  vni: number;
  frame: EthernetFrame;
}

export const VXLAN_PORT = 4789;

/** SIP (RFC 3261): Anfrage (REGISTER, INVITE, ACK, BYE) oder Antwort (Statuscode), als Text über UDP 5060. */
export type SipMethod = 'REGISTER' | 'INVITE' | 'ACK' | 'BYE' | 'CANCEL' | 'REFER' | 'NOTIFY';
/** Richtung der Sprache im SDP (RFC 3264, Abschnitt 8.4): Halten = sendonly bzw. inactive. */
export type MediaDirection = 'sendrecv' | 'sendonly' | 'recvonly' | 'inactive';
export interface SipMessage {
  kind: 'sip';
  method?: SipMethod;
  status?: number;
  /** Anfrage-URI bzw. Ziel, z.B. «sip:202@192.168.10.5». */
  uri: string;
  from: string;
  to: string;
  callId: string;
  cseq: number;
  cseqMethod: SipMethod;
  /** Adresse, unter der der Absender erreichbar ist. */
  contact?: string;
  /** Session Description (RFC 8866): Adresse und Port für die Sprache, Codecs (fehlt = nur G.711 µ-law). */
  sdp?: { ip: string; port: number; direction?: MediaDirection; codecs?: Codec[]; encrypted?: true };
  /** Weg über die Telefonanlage (Via), damit Antworten zurückfinden. */
  via: string[];
  /** Diese Nachricht läuft über TLS (SIPS, Port 5061): auf der Leitung nur Chiffrat. */
  tls?: true;
  /** Weiterverbinden (REFER, RFC 3515): neues Ziel, z.B. «sip:203@192.168.10.5». */
  referTo?: string;
  /** Ereignis bei NOTIFY (RFC 6665): «refer» (Stand des Weiterverbindens) oder «message-summary» (Combox, RFC 3842). */
  event?: string;
  /** Rumpf ohne SDP, z.B. «Messages-Waiting: yes» oder «SIP/2.0 200 OK» (sipfrag). */
  body?: string;
  /** 401: Aufforderung zur Digest-Anmeldung (WWW-Authenticate, RFC 8760). */
  challenge?: { realm: string; nonce: string };
  /** Antwort auf die Aufforderung (Authorization): Benutzer, Nonce und Hash, nie das Passwort. */
  authorization?: { username: string; realm: string; nonce: string; uri: string; response: string };
}
export const SIP_PORT = 5060;

/** RTP (RFC 3550) mit G.711 µ-law (Payload Type 0, RFC 3551): alle 20 ms 160 Bytes Sprache. */
export interface RtpPacket {
  kind: 'rtp';
  ssrc: number;
  seq: number;
  timestamp: number;
  /** Nutzlasttyp (RFC 3551); fehlt = 0 (PCMU). */
  pt?: number;
  /** SRTP (RFC 3711): Nutzlast verschlüsselt, Kopf im Klartext; auf der Leitung nicht abhörbar. */
  srtp?: true;
  /** Nur für die Auswertung in der Simulation (nicht auf der Leitung): Sendezeit in ms. */
  sentAt: number;
}
export const RTP_PAYLOAD_BYTES = 160;

/** Testdaten des Lastgenerators (iperf): nur Füllbytes. */
export interface DataBlock {
  kind: 'data';
  seq: number;
  bytes: number;
}
export const IPERF_PORT = 5201;

/** Ein exportierter Fluss: 5-Tupel und Zähler (NetFlow v9 RFC 3954, IPFIX RFC 7011/7012). */
export interface FlowExportRecord {
  src: string;
  dst: string;
  srcPort: number;
  dstPort: number;
  /** IP-Protokollnummer (6 TCP, 17 UDP, 1 ICMP …). */
  protocol: number;
  packets: number;
  bytes: number;
}

/** Flussdaten-Export: ein Exporter schickt zusammengefasste Flüsse an einen Collector. */
export interface FlowExportMessage {
  kind: 'flow';
  /** 9 = NetFlow v9 (RFC 3954), 10 = IPFIX (RFC 7011). */
  version: 9 | 10;
  seq: number;
  records: FlowExportRecord[];
}

/**
 * NTP Version 4 (RFC 5905), UDP 123: Der Client schickt seine Sendezeit (Mode 3), der Server
 * antwortet mit Empfangs- und Sendezeit (Mode 4). Aus den vier Zeitstempeln berechnet der Client
 * Abweichung (Offset) und Laufzeit (Delay). Zeiten hier in Millisekunden seit 1970 (UTC).
 */
export interface NtpMessage {
  kind: 'ntp';
  /** 3 = Client, 4 = Server. */
  mode: 3 | 4;
  /** 0 = ok, 3 = Uhr nicht synchronisiert (Alarm). */
  leap: 0 | 3;
  /** 1 = Referenzuhr (z.B. GPS), 2… = über so viele Server; 16 = nicht synchronisiert. */
  stratum: number;
  /** Abfrageintervall als Zweierpotenz in Sekunden (6 = 64 s). */
  poll: number;
  /** Referenz: «GPS» bei Stratum 1, sonst die IPv4-Adresse des eigenen Zeitservers. */
  refId: string;
  reference?: number;
  /** T1: Sendezeit der Anfrage (kopiert aus der Anfrage). */
  origin?: number;
  /** T2: Empfang beim Server. */
  receive?: number;
  /** T3 (Antwort) bzw. T1 (Anfrage): Sendezeit. */
  transmit: number;
}
export const NTP_PORT = 123;

/** Typen der SNMP-Werte (RFC 2578, Kodierung nach BER). */
export type SnmpType = 'integer' | 'string' | 'oid' | 'null' | 'ipaddress' | 'counter32' | 'gauge32' | 'timeticks' | 'noSuchObject' | 'endOfMibView';
export interface SnmpVarbind {
  oid: string;
  type: SnmpType;
  value?: string | number;
}

/** SNMPv2c (RFC 3416 Operationen, RFC 3417 über UDP 161/162, Community nach RFC 1901). */
export interface SnmpMessage {
  kind: 'snmp';
  community: string;
  pdu: 'get' | 'getNext' | 'response' | 'trap';
  requestId: number;
  /** 0 = kein Fehler. */
  errorStatus?: number;
  errorIndex?: number;
  varbinds: SnmpVarbind[];
}
export const SNMP_PORT = 161;
export const SNMP_TRAP_PORT = 162;

/** CAPWAP-Steuerkanal (RFC 5415): UDP 5246 beim Controller (AC). */
export const CAPWAP_CONTROL_PORT = 5246;

/** Steuernachrichten nach RFC 5415 und der Bindung an IEEE 802.11 (RFC 5416), soweit leyoNET sie verwendet. */
export const CAPWAP_TYPES = [
  'Discovery Request',
  'Discovery Response',
  'Join Request',
  'Join Response',
  'Configuration Status Request',
  'Configuration Status Response',
  'Change State Event Request',
  'Change State Event Response',
  'Echo Request',
  'Echo Response',
  'WTP Event Request',
  'WTP Event Response',
  'WLAN Configuration Request',
  'WLAN Configuration Response',
] as const;
export type CapwapType = (typeof CAPWAP_TYPES)[number];

/** WLAN, wie es der Controller einem Access Point aufträgt (IEEE 802.11 Add WLAN, RFC 5416 Abschnitt 6.1). */
export interface CapwapWlan {
  id: number;
  ssid: string;
  /** WPA2/WPA3-PSK (Personal); fehlt = offenes Netz. Im echten CAPWAP schützt DTLS den Steuerkanal. */
  key?: string;
  /** Sicherheitsverfahren; fehlt = WPA2-Personal bei gesetztem Schlüssel, sonst offen. */
  security?: WlanSecurity;
  /** Enterprise: Verwaltungsadresse des RADIUS-Servers. */
  radius?: string;
  /** Gäste-Isolation: Clients dürfen nicht untereinander. */
  guest?: boolean;
  /** Herstellerspezifisch (Vendor Specific Payload): VLAN für lokales Switching. */
  vlan: number;
  hidden?: boolean;
}

export interface CapwapMessage {
  kind: 'capwap';
  type: CapwapType;
  /** Sequenznummer (0–255): ordnet die Antwort der Anfrage zu. */
  seq: number;
  /** Discovery Request: wie der Access Point den Controller kennt. */
  discovery?: 'static' | 'dhcp' | 'broadcast';
  /** Name des Access Points (WTP Name). */
  wtpName?: string;
  /** Join Request: Funkband des Access Points (IEEE 802.11 WTP Radio Information). */
  radio?: '2.4' | '5';
  /** Name des Controllers (AC Name). */
  acName?: string;
  /** Result Code (0 = Success, 2 = Join Failure, 4 = Unrecognized Request). */
  result?: number;
  /** Join Request: Session ID (16 Bytes, als Hex). */
  sessionId?: string;
  /** Join Response: AP-Gruppe (herstellerspezifisch). */
  group?: string;
  /** WLAN Configuration Request: «add» richtet ein WLAN ein, «delete» entfernt es. */
  wlanOp?: 'add' | 'delete';
  wlan?: CapwapWlan;
  /** WTP Event Request: Client an- oder abgemeldet (IEEE 802.11 Station bzw. Delete Station). */
  station?: { mac: string; wlanId: number; op: 'add' | 'delete' };
}

/** TFTP (RFC 1350), UDP 69: Datei lesen (RRQ) oder schreiben (WRQ) in Blöcken zu 512 Bytes, jeder wird bestätigt. */
export interface TftpMessage {
  kind: 'tftp';
  op: 'RRQ' | 'WRQ' | 'DATA' | 'ACK' | 'ERROR';
  file?: string;
  /** Übertragungsart; hier immer «octet» (Bytes unverändert). */
  mode?: 'octet';
  block?: number;
  data?: string;
  /** ERROR: 1 Datei fehlt, 2 Zugriff verweigert, 3 Speicher voll (RFC 1350, Abschnitt 5). */
  code?: number;
  message?: string;
}
export const TFTP_PORT = 69;
export const TFTP_BLOCK = 512;

/** RADIUS-Code (RFC 2865, Abschnitt 3). Für die Simulation die vier Codes der Authentifizierung. */
export type RadiusCode = 'accessRequest' | 'accessAccept' | 'accessReject' | 'accessChallenge';

/**
 * RADIUS-Meldung (RFC 2865) zwischen Authenticator (Switch) und RADIUS-Server, UDP 1812.
 * Die EAP-Meldung reist im Attribut EAP-Message (RFC 3579); ein Access-Accept kann über
 * Tunnel-Private-Group-ID (RFC 3580) ein VLAN zuweisen. `state` bindet Challenge und Antwort zusammen.
 */
export interface RadiusMessage {
  kind: 'radius';
  code: RadiusCode;
  id: number;
  /** Attribut User-Name (EAP-Identität). */
  user?: string;
  /** Attribut EAP-Message: die eingepackte EAP-Meldung. */
  eap?: EapMessage;
  /** Access-Accept: zugewiesenes VLAN (Tunnel-Private-Group-ID). */
  vlan?: number;
  /** Attribut State, das der Server in Challenge und Request wiederholt. */
  state?: string;
}
export const RADIUS_PORT = 1812;

/**
 * LDAP (RFC 4511), hier über UDP 389 vereinfacht (echtes LDAP läuft über TCP): der Verzeichnisdienst
 * prüft eine einfache Anmeldung (simple bind) und gibt die Gruppen eines Benutzers zurück. Das Passwort
 * reist wie bei der SIP-Digest-/EAP-Anmeldung nur zu Lehrzwecken; der Server vergleicht mit SHA-256.
 */
export interface LdapMessage {
  kind: 'ldap';
  op: 'bindRequest' | 'bindResponse' | 'searchRequest' | 'searchResponse';
  id: number;
  /** Benutzername bzw. Distinguished Name (vereinfacht nur der Benutzername). */
  dn?: string;
  /** bindRequest: Passwort der einfachen Anmeldung. */
  password?: string;
  /** Ergebniscode (RFC 4511, Abschnitt 4.1.9): 0 success, 49 invalidCredentials, 32 noSuchObject. */
  result?: number;
  /** searchRequest: gesuchter Benutzer (vereinfachter Filter). */
  filter?: string;
  /** searchResponse: Gruppen des gefundenen Benutzers. */
  groups?: readonly string[];
}
export const LDAP_PORT = 389;

/** Kerberos-Austausch (RFC 4120, Abschnitt 3): Anmeldung (AS), Ticket holen (TGS), Dienst nutzen (AP). */
export type KerberosOp = 'asRequest' | 'asReply' | 'tgsRequest' | 'tgsReply' | 'apRequest' | 'apReply' | 'error';

/**
 * Kerberos-Meldung (RFC 4120), über UDP 88. Stark vereinfacht für den Unterricht: «Schlüssel» und
 * «Tickets» sind SHA-256-Werte (kein echtes AES). Kernidee bleibt erhalten: einmal anmelden (AS → TGT),
 * damit Service-Tickets holen (TGS), und der Dienst prüft das Ticket mit seinem gemeinsamen Schlüssel
 * ohne erneute Rückfrage beim KDC (Single Sign-on).
 */
export interface KerberosMessage {
  kind: 'kerberos';
  op: KerberosOp;
  id: number;
  /** Principal (Benutzer). */
  user?: string;
  /** Realm (Bereich), z.B. «EXAMPLE». */
  realm?: string;
  /** Angefragter Dienst (TGS-REQ/AP-REQ), vereinfacht der Gerätename. */
  service?: string;
  /** Ticket-Granting Ticket (AS-REP/TGS-REQ) bzw. Service-Ticket (TGS-REP/AP-REQ), als Hash. */
  ticket?: string;
  /** AS-REQ: Pre-Authentication – mit dem Passwort-Schlüssel «verschlüsselter» Zeitstempel. */
  preAuth?: string;
  /** Fehlercode (RFC 4120, Abschnitt 7.5.9): 6 unknown principal, 24 pre-authentication failed, 7 unknown service. */
  code?: number;
}
export const KERBEROS_PORT = 88;

export type AppMessage = DhcpMessage | DnsMessage | RipMessage | RipngMessage | Dhcpv6Message | IkeMessage | WireguardMessage | VxlanMessage | SipMessage | RtpPacket | DataBlock | SyslogMessage | NtpMessage | SnmpMessage | TftpMessage | CapwapMessage | RadiusMessage | LdapMessage | KerberosMessage | FlowExportMessage;

export interface UdpDatagram {
  kind: 'udp';
  srcPort: number;
  dstPort: number;
  payload: AppMessage;
}

export type TcpFlag = 'SYN' | 'ACK' | 'FIN' | 'RST' | 'PSH';

/**
 * TCP-Segment. Die Nutzdaten sind Text (z.B. eine HTTP-Anfrage); Sequenz-
 * nummern zählen Zeichen statt Bytes.
 */
export interface TcpSegment {
  kind: 'tcp';
  srcPort: number;
  dstPort: number;
  seq: number;
  ack: number;
  flags: TcpFlag[];
  data: string;
  /** Datensegment einer TLS-Sitzung: der Mitschnitt zeigt nur Chiffrat (z.B. Syslog über TLS, RFC 5425). */
  tls?: true;
}

/** Link-State-Advertisement eines Routers (OSPF Typ 1, Router-LSA), vereinfacht. */
export interface OspfLsa {
  /** «intraAreaPrefix» nur OSPFv3: die Netze eines Routers (bei OSPFv2 stehen sie im Router-LSA). */
  type: 'router' | 'external' | 'intraAreaPrefix';
  /** Router-ID des Erzeugers. */
  advertisingRouter: string;
  seq: number;
  /** Router-LSA: Verbindungen zu Nachbarn und Netzen; external: per Redistribution importierte Netze. */
  links: { kind: 'transit' | 'stub' | 'p2p'; id: string; data: string; cost: number }[];
}

/**
 * OSPFv2 (RFC 2328), IP-Protokoll 89, an 224.0.0.5 (alle OSPF-Router);
 * mit `version: 3` OSPFv3 (RFC 5340) über IPv6 an ff02::5, Absender Link-Local.
 */
export interface OspfPacket {
  kind: 'ospf';
  version?: 3;
  type: 'hello' | 'dbd' | 'lsr' | 'lsu' | 'lsack';
  routerId: string;
  area: number;
  /** Hello: Netzmaske, Intervalle und gesehene Nachbarn. */
  hello?: { mask: string; helloInterval: number; deadInterval: number; neighbors: string[]; dr?: string; /** OSPFv3: Interface-ID statt Maske. */ interfaceId?: number };
  /** DBD/LSR/LSAck: Kopf der LSAs; LSU: vollständige LSAs. */
  headers?: { advertisingRouter: string; seq: number; type: OspfLsa['type'] }[];
  lsas?: OspfLsa[];
}

/**
 * VRRP-Advertisement (RFC 9568, Version 3), IP-Protokoll 112 an 224.0.0.18 mit TTL 255. Der Master
 * schickt es jede Sekunde mit der virtuellen MAC als Absender; bleibt es aus, übernimmt ein Backup.
 */
export interface VrrpPacket {
  kind: 'vrrp';
  vrid: number;
  /** 255 = Besitzer der Adresse, 0 = Master tritt zurück (Backups übernehmen sofort). */
  priority: number;
  /** Max Advertise Interval in Hundertstelsekunden (100 = 1 s). */
  interval: number;
  addresses: string[];
}
export const VRRP_MULTICAST = '224.0.0.18';
export const VRRP_PROTOCOL = 112;
/** Virtuelle MAC-Adresse einer VRRP-Gruppe für IPv4 (RFC 9568, Abschnitt 7.3). */
export function vrrpMac(vrid: number): string {
  return `00:00:5E:00:01:${vrid.toString(16).toUpperCase().padStart(2, '0')}`;
}

export interface Ipv4Packet {
  kind: 'ipv4';
  src: string;
  dst: string;
  ttl: number;
  id: number;
  /** Differentiated Services Code Point (RFC 2474); fehlt = 0 (Best Effort). */
  dscp?: number;
  payload: IcmpMessage | UdpDatagram | TcpSegment | OspfPacket | EspPacket | VrrpPacket;
}

/**
 * ESP (RFC 4303), IP-Protokoll 50: das ganze innere IPv4-Paket verschlüsselt
 * im Tunnel. `inner` dient der Simulation; auf der Leitung (und im
 * Mitschnitt) sind nur SPI, Sequenznummer und verwürfelte Bytes zu sehen.
 */
export interface EspPacket {
  kind: 'esp';
  spi: number;
  seq: number;
  inner: Ipv4Packet;
  /** Aus dem gemeinsamen Schlüssel abgeleitet; bestimmt die (simulierte) Verschlüsselung. */
  keyHash: number;
}

export type Icmpv6Type =
  | IcmpType
  | 'routerSolicitation'
  | 'routerAdvertisement'
  | 'neighborSolicitation'
  | 'neighborAdvertisement';

/**
 * ICMPv6 (RFC 4443) mit Neighbor Discovery (RFC 4861). Echo und Fehler wie
 * bei ICMP; dazu Router- und Nachbar-Anfragen/-Ankündigungen, die ARP und
 * DHCP-Gateway-Angaben ersetzen.
 */
export interface Icmpv6Message {
  kind: 'icmpv6';
  type: Icmpv6Type;
  id: number;
  seq: number;
  size: number;
  /** Fehler: «net» = keine Route (Code 0), «host» = Adresse nicht erreichbar (Code 3). */
  code?: 'net' | 'host' | 'port';
  original?: { src: string; dst: string; id: number; seq: number };
  /** NS/NA: gesuchte bzw. angekündigte Adresse. */
  target?: string;
  /** Option «Source/Target Link-Layer Address»: MAC des Absenders bzw. Ziels. */
  linkAddr?: string;
  /** NA: R = Router, S = auf Anfrage, O = überschreiben; RA: M = Adressen per DHCPv6, O = weitere Angaben per DHCPv6. */
  flags?: { router?: boolean; solicited?: boolean; override?: boolean; managed?: boolean; other?: boolean };
  /** RA: Präfix für SLAAC (Option «Prefix Information»). */
  prefix?: { network: string; length: number; autonomous: boolean; valid: number; preferred: number };
  /** RA: Gültigkeit als Standardrouter in Sekunden (0 = kein Standardrouter). */
  routerLifetime?: number;
  mtu?: number;
  /** RA: DNS-Server (Option «Recursive DNS Server», RFC 8106). */
  rdnss?: string;
}

/**
 * IPv6-Paket (RFC 8200). Nutzlast: ICMPv6, UDP, TCP oder – bei DS-Lite – ein
 * ganzes IPv4-Paket (Next Header 4, RFC 2473).
 */
export interface Ipv6Packet {
  kind: 'ipv6';
  src: string;
  dst: string;
  hopLimit: number;
  payload: Icmpv6Message | UdpDatagram | TcpSegment | OspfPacket | Ipv4Packet;
}

/**
 * IPv6-Paket mit TCP oder UDP so darstellen, dass Anwendungen und Anzeige es wie
 * ein IPv4-Paket behandeln können (es zählen nur Absender, Ziel und Nutzlast).
 */
export function asIpv4View(packet: Ipv6Packet, payload: Ipv4Packet['payload']): Ipv4Packet {
  return { kind: 'ipv4', src: packet.src, dst: packet.dst, ttl: packet.hopLimit, id: 0, payload };
}

/** Bridge Protocol Data Unit des Spanning Tree (vereinfacht). */
export interface StpBpdu {
  kind: 'stp';
  /** Bridge-ID der Root-Bridge, z.B. "32768.02:00:00:00:03:00". */
  rootId: string;
  /** Pfadkosten des Absenders zur Root-Bridge. */
  cost: number;
  bridgeId: string;
  /** Port des Absenders (Index). */
  portId: number;
  /** RSTP (IEEE 802.1Q, Klausel 13): RST BPDU, Protokollversion 2; fehlt = STP (Version 0). */
  version?: 2;
  /** RSTP: Flags des RST BPDU (Vorschlag, Zustimmung, Topologieänderung, Rolle und Zustand des Ports). */
  flags?: RstpFlags;
}

export interface RstpFlags {
  proposal?: boolean;
  agreement?: boolean;
  /** Topology Change: Empfänger vergessen gelernte MAC-Adressen. */
  tc?: boolean;
  learning?: boolean;
  forwarding?: boolean;
  role?: 'root' | 'designated' | 'alternate';
}

/**
 * LACPDU (IEEE 802.1AX): Link Aggregation Control Protocol. Beide Enden eines
 * Port-Channels tauschen ihre Kennung (System-MAC, Schlüssel = Channel-Nummer,
 * Port) aus; nur Ports mit demselben Partner werden gebündelt.
 */
export interface LacpPdu {
  kind: 'lacp';
  actorSystem: string;
  actorKey: number;
  actorPort: number;
  /** Zustandsbits: 0 Activity, 1 Timeout, 2 Aggregation, 3 Synchronization, 4 Collecting, 5 Distributing, 6 Defaulted, 7 Expired. */
  actorState: number;
  partnerSystem: string;
  partnerKey: number;
  partnerPort: number;
  partnerState: number;
}

/** Ziel-MAC der Slow Protocols (LACP), wird von Switches nie weitergeleitet. */
export const LACP_MAC = '01:80:C2:00:00:02';
/** Ziel-MAC für LLDP (Nearest Bridge, IEEE 802.1AB): bleibt auf der Leitung, kein Switch leitet weiter. */
export const LLDP_MAC = '01:80:C2:00:00:0E';

/**
 * LLDPDU (IEEE 802.1AB) mit LLDP-MED-Erweiterung (ANSI/TIA-1057): Der Switch stellt sich vor
 * (Chassis, Port, Name) und meldet in der «Network Policy» das Voice-VLAN, die Priorität im
 * 802.1Q-Tag und den DSCP-Wert für Sprache.
 */
/** Fähigkeiten eines Geräts in der LLDP «System Capabilities» (IEEE 802.1AB, Tabelle 8-4). */
export type LldpCapability = 'bridge' | 'router' | 'station' | 'wlan' | 'phone';

export interface LldpPdu {
  kind: 'lldp';
  chassis: string;
  port: string;
  ttl: number;
  system: string;
  /** Verwaltungsadresse (Management Address TLV), z.B. die SVI- oder Anschlussadresse. */
  mgmt?: string;
  /** Fähigkeiten (System Capabilities TLV): Bridge, Router, Station … */
  caps?: LldpCapability[];
  voice?: { vlan: number; priority: number; dscp: number };
}

/**
 * PPP-Steuerpaket (RFC 1661/1332): LCP handelt die Verbindung aus, IPCP die
 * IP-Adressen. Erst danach fliessen IP-Pakete.
 */
export interface PppControl {
  kind: 'ppp';
  protocol: 'lcp' | 'ipcp';
  code: 'configureRequest' | 'configureAck' | 'configureNak' | 'terminateRequest' | 'terminateAck' | 'echoRequest' | 'echoReply';
  id: number;
  /** LCP: Magic-Number; IPCP: IP-Adresse. */
  magic?: number;
  ip?: string;
}

/**
 * Steuermeldungen von Zugangstechniken und WLAN, die nur zwischen zwei direkt
 * verbundenen Geräten laufen (Schicht 1/2): DOCSIS, GPON, DSL/PPPoE, LTE, 802.11.
 */
export interface LinkControl {
  kind: 'link';
  tech: 'docsis' | 'gpon' | 'dsl' | 'pppoe' | 'lte' | 'wlan' | 'bluetooth' | 'ble';
  /** Name der Meldung, wie sie in der Norm heisst, z.B. "RNG-REQ" oder "Association Request". */
  message: string;
  /** Felder für die Detailansicht. */
  fields?: Record<string, string | number>;
}

/** Ziel-MAC für EAPOL (IEEE 802.1X PAE-Gruppe): bleibt zwischen Port und Switch, wird nie weitergeleitet. */
export const EAPOL_MAC = '01:80:C2:00:00:03';

/** EAP-Code und -Typ (RFC 3748). Für die Simulation nur Identity und MD5-Challenge (RFC 1994). */
export type EapCode = 'request' | 'response' | 'success' | 'failure';
export type EapType = 'identity' | 'md5';

/**
 * EAP-Meldung (RFC 3748). Bei `request`/`response` gibt `type` die Methode an:
 * «identity» (Name) oder «md5» (Challenge/Response). `success`/`failure` schliessen ab.
 */
export interface EapMessage {
  code: EapCode;
  id: number;
  type?: EapType;
  /** EAP-Response/Identity: der Benutzername (EAP-Identität). */
  identity?: string;
  /** EAP-Request/MD5: die Zufalls-Challenge des Servers (hex). */
  challenge?: string;
  /** EAP-Response/MD5: MD5(id · Passwort · Challenge) als hex. */
  response?: string;
}

/**
 * EAPOL-Rahmen (EAP over LAN, IEEE 802.1X, EtherType 0x888E) zwischen Supplicant (Endgerät)
 * und Authenticator (Switch-Port). «start» eröffnet, «eap» trägt eine EAP-Meldung, «logoff» meldet ab.
 */
export interface EapolPdu {
  kind: 'eapol';
  type: 'start' | 'eap' | 'logoff';
  eap?: EapMessage;
}

/**
 * Rahmen auf einer Leitung. Ohne `l2` ist es Ethernet II (mit MAC-Adressen);
 * serielle Leitungen tragen Cisco-HDLC oder PPP (ohne MAC-Adressen).
 * `access` vermerkt, über welche Zugangstechnik der Rahmen auf dieser Leitung
 * transportiert wird (z.B. DOCSIS zwischen Kabelmodem und Provider).
 */
export interface EthernetFrame {
  src: string;
  dst: string;
  /** 802.1Q-Tag, nur auf Trunk-Verbindungen. */
  vlan?: number;
  /** Priority Code Point im 802.1Q-Tag (IEEE 802.1Q); fehlt = 0. */
  pcp?: number;
  l2?: 'hdlc' | 'ppp';
  access?: AccessTech;
  payload: ArpPacket | Ipv4Packet | Ipv6Packet | StpBpdu | LacpPdu | LldpPdu | PppControl | LinkControl | EapolPdu;
}

export type AccessTech = 'docsis' | 'gpon' | 'adsl' | 'vdsl' | 'lte';

/** Ziel-MAC für BPDUs (Multicast, nur zwischen Switches). */
export const STP_MAC = '01:80:C2:00:00:00';

export const DHCP_SERVER_PORT = 67;
export const DHCP_CLIENT_PORT = 68;
export const DNS_PORT = 53;
export const HTTP_PORT = 80;
export const SMTP_PORT = 25;
export const POP3_PORT = 110;
export const IMAP_PORT = 143;
export const RIP_PORT = 520;
export const RIPNG_PORT = 521;
export const IKE_PORT = 500;
export const WG_PORT = 51820;
export const DHCP6_CLIENT_PORT = 546;
export const DHCP6_SERVER_PORT = 547;
export const BGP_PORT = 179;
export const OSPF_ALL_ROUTERS = '224.0.0.5';
export const RIP_MULTICAST = '224.0.0.9';
/** IPv6-Gruppen: alle OSPF-Router (OSPFv3) und alle RIPng-Router. */
export const OSPF6_ALL_ROUTERS = 'ff02::5';
export const RIPNG_MULTICAST = 'ff02::9';
/** Ethernet-Multicast-Adressen zu 224.0.0.5 und 224.0.0.9 (01:00:5E + untere 23 Bit). */
export const OSPF_MAC = '01:00:5E:00:00:05';
export const RIP_MAC = '01:00:5E:00:00:09';
