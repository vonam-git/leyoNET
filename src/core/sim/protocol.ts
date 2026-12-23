import { asIpv4View, type EthernetFrame } from './frames';

/** Bekannte TCP-Ports und ihr Anwendungsprotokoll. */
export const TCP_APPS: Record<number, string> = { 22: 'SSH', 80: 'HTTP', 25: 'SMTP', 110: 'POP3', 143: 'IMAP', 179: 'BGP', 445: 'SMB', 514: 'Syslog', 830: 'NETCONF', 853: 'DoT', 873: 'Backup', 2049: 'NFS', 2560: 'OCSP', 57400: 'gNMI' };

const LINK_NAMES = { docsis: 'DOCSIS', gpon: 'GPON', dsl: 'DSL', pppoe: 'PPPoE', lte: 'LTE', wlan: '802.11', bluetooth: 'Bluetooth', ble: 'BLE' } as const;

/** Oberstes erkennbares Protokoll eines Rahmens, wie ein Paketanalysator es anzeigt. */
export function protocolOf(frame: EthernetFrame): string {
  const p = frame.payload;
  if (p.kind === 'arp') return 'ARP';
  if (p.kind === 'stp') return p.version === 2 ? 'RSTP' : 'STP';
  if (p.kind === 'lacp') return 'LACP';
  if (p.kind === 'lldp') return 'LLDP';
  if (p.kind === 'ppp') return p.protocol === 'lcp' ? 'PPP LCP' : 'PPP IPCP';
  if (p.kind === 'link') return LINK_NAMES[p.tech];
  if (p.kind === 'eapol') return p.type === 'eap' && p.eap ? (p.eap.code === 'success' ? 'EAP Success' : p.eap.code === 'failure' ? 'EAP Failure' : 'EAP') : 'EAPOL';
  if (p.kind === 'ipv6') {
    const v6 = p.payload;
    if (v6.kind === 'icmpv6') return 'ICMPv6';
    // DS-Lite: Ein Analysator zeigt das innerste Protokoll des getunnelten IPv4-Pakets.
    if (v6.kind === 'ipv4') return protocolOf({ ...frame, payload: v6 });
    if (v6.kind === 'udp' && v6.payload.kind === 'dhcpv6') return 'DHCPv6';
    if (v6.kind === 'ospf') return 'OSPFv3';
    if (v6.kind === 'udp' && v6.payload.kind === 'ripng') return 'RIPng';
    // TCP (HTTP, SMTP, SSH …) und DNS über IPv6: Anwendung wie bei IPv4 bestimmen.
    return protocolOf({ ...frame, payload: asIpv4View(p, v6) });
  }
  const inner = p.payload;
  if (inner.kind === 'icmp') return 'ICMP';
  if (inner.kind === 'esp') return 'ESP';
  if (inner.kind === 'ospf') return 'OSPF';
  if (inner.kind === 'vrrp') return 'VRRP';
  if (inner.kind === 'udp') {
    const u = inner.payload;
    if (u.kind === 'ike') return 'IKEv2';
    if (u.kind === 'wg') return 'WireGuard';
    if (u.kind === 'data') return 'iperf';
    if (u.kind === 'sip' && u.tls) return 'TLS';
    if (u.kind === 'rtp' && u.srtp) return 'SRTP';
    return u.kind.toUpperCase();
  }
  // TLS-Datensegmente (z.B. Syslog über TLS) zeigen nur verschlüsselte Nutzdaten.
  if (inner.tls && inner.data) return 'TLS';
  // TCP-Segmente mit Nutzdaten zählen zum Anwendungsprotokoll, reine Steuersegmente zu TCP.
  const app = TCP_APPS[inner.dstPort] ?? TCP_APPS[inner.srcPort];
  return inner.data && app ? app : 'TCP';
}
