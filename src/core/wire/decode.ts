import { formatIp6 } from '../net/ipv6';
import { crc32, internetChecksum, hex, type WireField, type WireLayer } from './part';
import { LINKTYPE, type Dissection } from './encode';

/**
 * Zerlegt rohe Bytes (ein Hex-Block oder ein Rahmen aus einem pcap/pcapng-Mitschnitt)
 * in Schichten mit Feldern – die Gegenrichtung zu {@link dissect}. Erkannt werden die
 * strukturgebenden Schichten: Ethernet II mit 802.1Q, ARP, IPv4/IPv6, ICMP/ICMPv6, TCP
 * und UDP. Anwendungsdaten darüber bleiben eine Nutzlast-Schicht (Bytes mit lesbarem
 * Text und – wo bekannt – dem Dienstnamen des Ports); sie werden nicht weiter geparst.
 * Prüfsummen (IPv4, ICMP, TCP, UDP, Ethernet-FCS) werden nachgerechnet und als gültig
 * oder ungültig ausgewiesen. Unverständliche Reste erscheinen als «unbekannt», damit
 * auch kaputte oder abgeschnittene Eingaben nie einen Fehler werfen.
 */
export function decodeFrame(bytes: Uint8Array, linkType: number = LINKTYPE.ethernet): Dissection {
  const r = new Reader(bytes);
  try {
    if (linkType === LINKTYPE.rawIp) ipVersion(r);
    else if (linkType === LINKTYPE.ethernet) ethernet(r);
    else rest(r, 2, 'unbekannt');
  } catch {
    // Abgeschnittene oder fehlerhafte Eingabe: was schon erkannt wurde, bleibt stehen.
    r.discardOpen();
    if (r.remaining > 0) rest(r, r.layers.length ? 7 : 2, 'unbekannt');
  }
  return { bytes, layers: r.layers, linkType };
}

/** Byteweiser Leser, der je Feld Lage und Länge festhält (wie {@link Part} beim Kodieren). */
class Reader {
  off = 0;
  #fields: WireField[] = [];
  readonly layers: WireLayer[] = [];
  constructor(readonly bytes: Uint8Array) {}

  get remaining() {
    return this.bytes.length - this.off;
  }

  #need(n: number) {
    if (this.remaining < n) throw new RangeError('truncated');
  }

  field(key: string, value: string, length: number) {
    this.#fields.push({ key, value, start: this.off, length });
    this.off += length;
  }

  /** Wert eines schon gelesenen, noch offenen Feldes nachträglich setzen (z.B. Prüfsummen-Urteil). */
  annotate(key: string, value: string) {
    for (let i = this.#fields.length - 1; i >= 0; i--)
      if (this.#fields[i]!.key === key) {
        this.#fields[i]!.value = value;
        return;
      }
  }

  u8(key: string, shown?: (n: number) => string): number {
    this.#need(1);
    const n = this.bytes[this.off]!;
    this.field(key, shown ? shown(n) : String(n), 1);
    return n;
  }

  u16(key: string, shown?: (n: number) => string): number {
    this.#need(2);
    const n = (this.bytes[this.off]! << 8) | this.bytes[this.off + 1]!;
    this.field(key, shown ? shown(n) : String(n), 2);
    return n;
  }

  u32(key: string, shown?: (n: number) => string): number {
    this.#need(4);
    const n = ((this.bytes[this.off]! << 24) | (this.bytes[this.off + 1]! << 16) | (this.bytes[this.off + 2]! << 8) | this.bytes[this.off + 3]!) >>> 0;
    this.field(key, shown ? shown(n) : String(n), 4);
    return n;
  }

  /** 16 Bit an fester Stelle lesen, ohne ein Feld zu erzeugen (Vorausschau, z.B. EtherType). */
  peek16(at: number): number {
    return ((this.bytes[at] ?? 0) << 8) | (this.bytes[at + 1] ?? 0);
  }

  mac(key: string): string {
    this.#need(6);
    const value = macText(this.bytes, this.off);
    this.field(key, value, 6);
    return value;
  }

  ip(key: string): string {
    this.#need(4);
    const value = `${this.bytes[this.off]}.${this.bytes[this.off + 1]}.${this.bytes[this.off + 2]}.${this.bytes[this.off + 3]}`;
    this.field(key, value, 4);
    return value;
  }

  ip6(key: string): string {
    this.#need(16);
    let value = 0n;
    for (let i = 0; i < 16; i++) value = (value << 8n) | BigInt(this.bytes[this.off + i]!);
    const text = formatIp6(value);
    this.field(key, text, 16);
    return text;
  }

  slice(start: number, length: number): number[] {
    return Array.from(this.bytes.slice(start, start + length));
  }

  /**
   * Die bisher gelesenen Kopf-Felder als Schicht abschliessen und die Schicht zurückgeben.
   * Umschliesst sie weitere Schichten (z.B. IPv4 die TCP-Schicht), setzt der Aufrufer ihre
   * `length` nach dem Parsen der inneren Schichten mit {@link Reader.off} neu.
   */
  close(osi: WireLayer['osi'], protocol: string, start: number, extra: Partial<WireLayer> = {}): WireLayer {
    const fields = this.#fields;
    this.#fields = [];
    const layer: WireLayer = { osi, protocol, start, length: this.off - start, fields, ...extra };
    this.layers.push(layer);
    return layer;
  }

  /** Noch offene Felder (einer halb gelesenen Schicht) verwerfen – bei abgeschnittener Eingabe. */
  discardOpen() {
    this.off -= this.#fields.reduce((sum, f) => sum + f.length, 0);
    this.#fields = [];
  }

  /** Offene Felder (Auffüllung, FCS) an eine bestehende Schicht anhängen. */
  moveFieldsTo(layer: WireLayer) {
    layer.fields.push(...this.#fields);
    this.#fields = [];
  }
}

const ETHERTYPES: Record<number, string> = { 0x0800: 'IPv4', 0x86dd: 'IPv6', 0x0806: 'ARP', 0x8863: 'PPPoE Discovery', 0x8864: 'PPPoE Session', 0x888e: '802.1X', 0x8809: 'Slow Protocols', 0x88cc: 'LLDP' };
const IP_PROTOCOLS: Record<number, string> = { 1: 'ICMP', 6: 'TCP', 17: 'UDP', 50: 'ESP', 58: 'ICMPv6', 89: 'OSPF', 112: 'VRRP' };
const PORT_NAMES: Record<number, string> = { 20: 'FTP-Data', 21: 'FTP', 22: 'SSH', 23: 'Telnet', 25: 'SMTP', 53: 'DNS', 67: 'DHCP Server', 68: 'DHCP Client', 69: 'TFTP', 80: 'HTTP', 88: 'Kerberos', 110: 'POP3', 123: 'NTP', 143: 'IMAP', 161: 'SNMP', 162: 'SNMP Trap', 389: 'LDAP', 443: 'HTTPS', 500: 'IKE', 514: 'Syslog', 520: 'RIP', 521: 'RIPng', 546: 'DHCPv6 Client', 547: 'DHCPv6 Server', 1812: 'RADIUS', 5060: 'SIP' };

function macText(bytes: Uint8Array, off: number): string {
  return Array.from(bytes.slice(off, off + 6), (b) => b.toString(16).padStart(2, '0')).join(':').toUpperCase();
}

function portName(port: number): string {
  return PORT_NAMES[port] ? `${port} (${PORT_NAMES[port]})` : String(port);
}

function ethernet(r: Reader) {
  r.mac('eth.dst');
  r.mac('eth.src');
  let tagged = false;
  let type = r.peek16(r.off);
  if (type === 0x8100) {
    r.u16('eth.tpid', (n) => `${hex(n, 4)} (802.1Q)`);
    r.u16('eth.tci', (n) => `PCP ${(n >> 13) & 7}, VLAN ${n & 0xfff}`);
    tagged = true;
    type = r.peek16(r.off);
  }
  let l2: WireLayer;
  if (type > 0x05dc) {
    r.u16('eth.type', (n) => `${hex(n, 4)}${ETHERTYPES[n] ? ` (${ETHERTYPES[n]})` : ''}`);
    l2 = r.close(2, tagged ? 'Ethernet II + 802.1Q' : 'Ethernet II', 0, { note: 'note.ethernet' });
    const start = r.off;
    if (type === 0x0800) ipv4(r);
    else if (type === 0x86dd) ipv6(r);
    else if (type === 0x0806) arp(r);
    else rest(r, 3, ETHERTYPES[type] ?? 'unbekannt', start);
  } else {
    // Längenfeld (IEEE 802.3): darüber folgt LLC (z.B. STP). Hier nur als Nutzlast gezeigt.
    r.u16('eth.length', (n) => `${n} (IEEE 802.3)`);
    l2 = r.close(2, tagged ? 'IEEE 802.3 + 802.1Q' : 'IEEE 802.3', 0, { note: 'note.ethernet' });
    rest(r, 2, 'LLC/802.2');
  }
  trailer(r, l2);
  l2.length = r.off - l2.start;
}

/** Auffüllung und Rahmenprüfsumme (FCS) am Ende, falls der Mitschnitt sie enthält. */
function trailer(r: Reader, l2: WireLayer) {
  if (r.remaining < 4) return;
  const end = r.bytes.length;
  // Die FCS steht niederwertigstes Byte zuerst (IEEE 802.3) – so, wie der Kodierer sie anhängt.
  const stored = (r.bytes[end - 4]! | (r.bytes[end - 3]! << 8) | (r.bytes[end - 2]! << 16) | (r.bytes[end - 1]! << 24)) >>> 0;
  const fcs = crc32(r.slice(0, end - 4));
  if (stored !== fcs) return;
  if (r.remaining > 4) {
    const pad = r.remaining - 4;
    r.field('eth.padding', `${pad} × 0x00`, pad);
  }
  r.field('eth.fcs', `${hex(fcs, 8)} (gültig)`, 4);
  r.moveFieldsTo(l2);
}

function ipVersion(r: Reader) {
  const version = (r.bytes[r.off] ?? 0) >> 4;
  if (version === 4) ipv4(r);
  else if (version === 6) ipv6(r);
  else rest(r, 3, 'unbekannt');
}

function ipv4(r: Reader) {
  const start = r.off;
  const vihl = r.u8('ip.versionIhl', (n) => `${n >> 4}, ${(n & 0xf) * 4} Bytes`);
  const ihl = (vihl & 0xf) * 4;
  r.u8('ip.dscp', (n) => hex(n >> 2, 2));
  const total = r.u16('ip.totalLength');
  r.u16('ip.id', (n) => hex(n, 4));
  r.u16('ip.flags', (n) => `${hex(n & 0xe000, 4)}${n & 0x4000 ? " (Don't Fragment)" : ''}`);
  r.u8('ip.ttl');
  const protocol = r.u8('ip.protocol', (n) => `${n} (${IP_PROTOCOLS[n] ?? '?'})`);
  const checksum = r.u16('ip.checksum', (n) => hex(n, 4));
  const src = r.ip('ip.src');
  const dst = r.ip('ip.dst');
  if (ihl > 20 && r.remaining >= ihl - 20) r.field('ip.options', `${ihl - 20} Bytes`, ihl - 20);
  const ok = internetChecksum(r.slice(start, ihl)) === 0;
  r.annotate('ip.checksum', `${hex(checksum, 4)} (${ok ? 'gültig' : 'ungültig'})`);
  const layer = r.close(3, 'IPv4', start);
  const payloadLen = Math.max(0, Math.min(total - ihl, r.remaining));
  l4(r, protocol, payloadLen, src, dst, false);
  layer.length = r.off - start;
}

function ipv6(r: Reader) {
  const start = r.off;
  r.u32('ip6.version', (n) => `${n >>> 28}, Traffic Class ${(n >>> 20) & 0xff}, Flow Label ${n & 0xfffff}`);
  const payloadLength = r.u16('ip6.payloadLength');
  const next = r.u8('ip6.nextHeader', (n) => `${n} (${IP_PROTOCOLS[n] ?? '?'})`);
  r.u8('ip6.hopLimit');
  const src = r.ip6('ip6.src');
  const dst = r.ip6('ip6.dst');
  const layer = r.close(3, 'IPv6', start);
  const payloadLen = Math.max(0, Math.min(payloadLength, r.remaining));
  l4(r, next, payloadLen, src, dst, true);
  layer.length = r.off - start;
}

function arp(r: Reader) {
  const start = r.off;
  r.u16('arp.htype', (n) => `${n}${n === 1 ? ' (Ethernet)' : ''}`);
  r.u16('arp.ptype', (n) => `${hex(n, 4)}${n === 0x0800 ? ' (IPv4)' : ''}`);
  r.u8('arp.hlen');
  r.u8('arp.plen');
  r.u16('arp.op', (n) => `${n} (${n === 1 ? 'Request' : n === 2 ? 'Reply' : '?'})`);
  r.mac('arp.sha');
  r.ip('arp.spa');
  r.mac('arp.tha');
  r.ip('arp.tpa');
  r.close(2, 'ARP', start, { note: 'note.arp' });
}

function l4(r: Reader, protocol: number, length: number, src: string, dst: string, v6: boolean) {
  const end = r.off + length;
  if (protocol === 6) tcp(r, end, src, dst, v6);
  else if (protocol === 17) udp(r, end, src, dst, v6);
  else if (protocol === 1) icmp(r, end);
  else if (protocol === 58) icmp6(r, end);
  else if (length > 0) payload(r, length, IP_PROTOCOLS[protocol] ?? 'Daten');
}

const TCP_FLAGS: [number, string][] = [
  [0x01, 'FIN'],
  [0x02, 'SYN'],
  [0x04, 'RST'],
  [0x08, 'PSH'],
  [0x10, 'ACK'],
  [0x20, 'URG'],
];

function tcp(r: Reader, end: number, src: string, dst: string, v6: boolean) {
  const start = r.off;
  const srcPort = r.u16('tcp.srcPort', (n) => portName(n));
  const dstPort = r.u16('tcp.dstPort', (n) => portName(n));
  r.u32('tcp.seq');
  r.u32('tcp.ack');
  const dataOffset = ((r.bytes[r.off]! >> 4) & 0xf) * 4;
  r.u16('tcp.offsetFlags', (n) => {
    const flags = TCP_FLAGS.filter(([bit]) => n & bit).map(([, name]) => name);
    return `${((n >> 12) & 0xf) * 4} Bytes, [${flags.join(', ')}]`;
  });
  r.u16('tcp.window');
  const checksum = r.u16('tcp.checksum', (n) => hex(n, 4));
  r.u16('tcp.urgent');
  const optionLen = Math.max(0, Math.min(dataOffset - 20, end - r.off));
  if (optionLen > 0) r.field('tcp.options', `${optionLen} Bytes`, optionLen);
  const headerEnd = r.off;
  const segmentLen = Math.min(end - start, r.bytes.length - start);
  const ok = internetChecksum([...pseudo(src, dst, 6, segmentLen, v6), ...r.slice(start, segmentLen)]) === 0;
  r.annotate('tcp.checksum', `${hex(checksum, 4)} (${ok ? 'gültig' : 'ungültig'})`);
  const layer = r.close(4, 'TCP', start, { note: 'note.tcpSeq' });
  const dataLen = Math.max(0, end - headerEnd);
  if (dataLen > 0) payload(r, dataLen, PORT_NAMES[dstPort] ?? PORT_NAMES[srcPort] ?? 'Daten');
  layer.length = r.off - start;
}

function udp(r: Reader, end: number, src: string, dst: string, v6: boolean) {
  const start = r.off;
  const srcPort = r.u16('udp.srcPort', (n) => portName(n));
  const dstPort = r.u16('udp.dstPort', (n) => portName(n));
  const udpLength = r.u16('udp.length');
  const checksum = r.u16('udp.checksum', (n) => hex(n, 4));
  const segmentLen = Math.min(Math.max(udpLength, 8), end - start, r.bytes.length - start);
  const ok = checksum === 0 || internetChecksum([...pseudo(src, dst, 17, segmentLen, v6), ...r.slice(start, segmentLen)]) === 0;
  r.annotate('udp.checksum', checksum === 0 ? '0x0000 (keine)' : `${hex(checksum, 4)} (${ok ? 'gültig' : 'ungültig'})`);
  const layer = r.close(4, 'UDP', start);
  const dataLen = Math.max(0, Math.min(udpLength - 8, end - r.off));
  if (dataLen > 0) payload(r, dataLen, PORT_NAMES[dstPort] ?? PORT_NAMES[srcPort] ?? 'Daten');
  layer.length = r.off - start;
}

function icmp(r: Reader, end: number) {
  const start = r.off;
  const names: Record<number, string> = { 0: 'echoReply', 3: 'destUnreachable', 8: 'echoRequest', 11: 'timeExceeded' };
  const type = r.u8('icmp.type', (n) => `${n} (${names[n] ?? '?'})`);
  r.u8('icmp.code');
  const checksum = r.u16('icmp.checksum', (n) => hex(n, 4));
  const segmentLen = Math.min(end - start, r.bytes.length - start);
  const ok = internetChecksum(r.slice(start, segmentLen)) === 0;
  r.annotate('icmp.checksum', `${hex(checksum, 4)} (${ok ? 'gültig' : 'ungültig'})`);
  if (type === 0 || type === 8) {
    r.u16('icmp.id', (n) => hex(n, 4));
    r.u16('icmp.seq');
  } else {
    r.u32('icmp.unused');
  }
  const dataLen = Math.max(0, end - r.off);
  if (dataLen > 0) r.field('icmp.data', `${dataLen} Bytes`, dataLen);
  r.close(3, 'ICMP', start);
}

function icmp6(r: Reader, end: number) {
  const start = r.off;
  const names: Record<number, string> = { 1: 'destUnreachable', 3: 'timeExceeded', 128: 'echoRequest', 129: 'echoReply', 133: 'routerSolicitation', 134: 'routerAdvertisement', 135: 'neighborSolicitation', 136: 'neighborAdvertisement' };
  const type = r.u8('icmp6.type', (n) => `${n} (${names[n] ?? '?'})`);
  r.u8('icmp6.code');
  r.u16('icmp6.checksum', (n) => hex(n, 4));
  if (type === 128 || type === 129) {
    r.u16('icmp6.id', (n) => hex(n, 4));
    r.u16('icmp6.seq');
  } else {
    r.u32('icmp6.reserved');
  }
  const dataLen = Math.max(0, end - r.off);
  if (dataLen > 0) r.field('icmp6.data', `${dataLen} Bytes`, dataLen);
  r.close(3, 'ICMPv6', start);
}

/** Nutzlast einer Transportschicht: Bytes mit lesbarem Text und – wo bekannt – dem Dienstnamen. */
function payload(r: Reader, length: number, protocol: string) {
  const start = r.off;
  const slice = r.bytes.slice(start, start + length);
  r.field('app.data', `${length} Bytes`, length);
  r.close(7, protocol, start, { text: printable(slice) });
}

/** Rest als Rohbytes, wenn eine Schicht nicht (weiter) verstanden wird. */
function rest(r: Reader, osi: WireLayer['osi'], protocol: string, start = r.off) {
  const length = r.bytes.length - r.off;
  if (length <= 0) return;
  const slice = r.bytes.slice(r.off, r.off + length);
  r.field('app.data', `${length} Bytes`, length);
  r.close(osi, protocol, start, { text: printable(slice) });
}

function printable(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += b === 9 || b === 10 || b === 13 || (b >= 0x20 && b <= 0x7e) ? String.fromCharCode(b) : '·';
  return out;
}

function pseudo(src: string, dst: string, protocol: number, length: number, v6: boolean): number[] {
  if (v6) return [...ip6Bytes(src), ...ip6Bytes(dst), ...u32be(length), 0, 0, 0, protocol];
  return [...ip4Bytes(src), ...ip4Bytes(dst), 0, protocol, (length >> 8) & 0xff, length & 0xff];
}

function ip4Bytes(ip: string): number[] {
  const parts = ip.split('.').map(Number);
  return parts.length === 4 ? parts.map((n) => n & 0xff) : [0, 0, 0, 0];
}

function ip6Bytes(ip: string): number[] {
  const value = parseIp6(ip);
  const out: number[] = new Array(16).fill(0);
  for (let i = 15; i >= 0; i--) out[i] = Number((value >> BigInt((15 - i) * 8)) & 0xffn);
  return out;
}

function u32be(n: number): number[] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

/** IPv6-Text zu 128-Bit-Zahl (für den Pseudo-Header); vereinfachte Umkehr von formatIp6. */
function parseIp6(ip: string): bigint {
  const [head, tail] = ip.split('::');
  const toBlocks = (s: string) => (s ? s.split(':').filter((x) => x !== '') : []);
  const left = toBlocks(head ?? '');
  const right = toBlocks(tail ?? '');
  const blocks = tail !== undefined ? [...left, ...new Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  let value = 0n;
  for (let i = 0; i < 8; i++) value = (value << 16n) | BigInt(parseInt(blocks[i] ?? '0', 16) || 0);
  return value;
}
