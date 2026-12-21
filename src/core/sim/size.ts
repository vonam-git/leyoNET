/**
 * Länge eines Rahmens auf der Leitung in Bytes (Ethernet mit FCS, mindestens 64 Bytes), für die
 * Sendezeit an Ports mit begrenzter Bandbreite. Genau für die Pakete, die dort zählen (RTP,
 * iperf, TCP, ICMP); Steuerpakete werden geschätzt.
 */
import type { EthernetFrame, Ipv4Packet, UdpDatagram } from './frames';
import { CODECS, codecByPt } from '../net/emodel';

function udpApp(d: UdpDatagram): number {
  const m = d.payload;
  if (m.kind === 'rtp') return 12 + CODECS[codecByPt(m.pt)].bytes + (m.srtp ? 10 : 0);
  if (m.kind === 'data') return m.bytes;
  if (m.kind === 'sip') return m.sdp ? 600 : 400;
  if (m.kind === 'dhcp') return 300;
  if (m.kind === 'syslog') return 60 + m.text.length + JSON.stringify(m.params).length;
  if (m.kind === 'vxlan') return 8 + frameBytes(m.frame) - 4;
  if (m.kind === 'ntp') return 48;
  if (m.kind === 'tftp') return 4 + (m.data?.length ?? (m.file?.length ?? 0) + 8);
  if (m.kind === 'snmp') return 30 + m.community.length + m.varbinds.reduce((sum, v) => sum + v.oid.length + 8 + String(v.value ?? '').length, 0);
  return 80;
}

/** Länge eines IPv4-Pakets (Layer 3) in Bytes, für die Byte-Zähler der Flussdaten. */
export function ipv4Bytes(packet: Ipv4Packet): number {
  const inner = packet.payload;
  if (inner.kind === 'udp') return 20 + 8 + udpApp(inner);
  if (inner.kind === 'tcp') return 20 + 20 + inner.data.length;
  if (inner.kind === 'icmp') return 20 + 8 + 32;
  return 20 + 60;
}

export function frameBytes(frame: EthernetFrame): number {
  const header = 14 + 4 + (frame.vlan !== undefined ? 4 : 0);
  const p = frame.payload;
  let body = 46;
  if (p.kind === 'ipv4' || p.kind === 'ipv6') {
    const ip = p.kind === 'ipv4' ? 20 : 40;
    const inner = p.payload;
    if (inner.kind === 'udp') body = ip + 8 + udpApp(inner);
    else if (inner.kind === 'tcp') body = ip + 20 + inner.data.length;
    else if (inner.kind === 'icmp' || inner.kind === 'icmpv6') body = ip + 8 + 32;
    else body = ip + 60;
  } else if (p.kind === 'arp') body = 28;
  return Math.max(64, header + body);
}
