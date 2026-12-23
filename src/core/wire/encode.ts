import type { Medium } from '../model/types';
import { decodeBgp, isBgpData } from '../sim/bgp';
import { decodeUtf8 } from '../net/http';
import { TCP_APPS } from '../sim/protocol';
import {
  BROADCAST_MAC,
  type ArpPacket,
  type DhcpMessage,
  type DnsMessage,
  type Dhcpv6Message,
  type EspPacket,
  type VrrpPacket,
  type IkeMessage,
  type WireguardMessage,
  type Icmpv6Message,
  type Ipv6Packet,
  type EthernetFrame,
  type IcmpMessage,
  type Ipv4Packet,
  type LinkControl,
  type OspfLsa,
  type RipngMessage,
  type OspfPacket,
  type PppControl,
  type RipMessage,
  type StpBpdu,
  type LacpPdu,
  type LldpPdu,
  type VxlanMessage,
  type SipMessage,
  type RtpPacket,
  type DataBlock,
  type FlowExportMessage,
  type SyslogMessage,
  type NtpMessage,
  type SnmpMessage,
  type SnmpVarbind,
  type TftpMessage,
  type CapwapMessage,
  type EapMessage,
  type EapolPdu,
  type RadiusMessage,
  type LdapMessage,
  type KerberosMessage,
  type CapwapType,
  type TcpSegment,
  type UdpDatagram,
} from '../sim/frames';
import { Part, crc32, fcs16, hex, internetChecksum, ipBytes, latin1, le, macBytes, u16, u32, utf8, type WireField, type WireLayer } from './part';
import { ip6Bytes } from '../net/ipv6';
import { dscpName } from '../net/qos';
import { formatSyslog } from '../sim/syslog';
import { CODECS, codecByPt } from '../net/emodel';

export type { WireField, WireLayer, OsiLayer } from './part';

/**
 * pcap-Linktypen (tcpdump.org/linktypes.html), damit Wireshark die Datei lesen kann.
 * Steuermeldungen ohne eigenes Format (GPON-PLOAM, DSL-Training, LTE-RRC) haben keinen.
 */
export const LINKTYPE = { ethernet: 1, pppHdlc: 50, rawIp: 101, ciscoHdlc: 104, ieee80211: 105, docsis: 143 } as const;

export interface Dissection {
  bytes: Uint8Array;
  /** Schichten von aussen nach innen (Schicht 1 zuerst). */
  layers: WireLayer[];
  /** Für den pcap-Export; null = nicht exportierbar. */
  linkType: number | null;
  /** Bytes für den pcap-Export, falls sie von der Anzeige abweichen (z.B. LTE: nur das IP-Paket). */
  pcapBytes?: Uint8Array;
}

// --- Schicht 7 und 4 -------------------------------------------------------------

const DHCP_TYPES: Record<DhcpMessage['op'], number> = { discover: 1, offer: 2, request: 3, ack: 5, nak: 6, release: 7 };

function dhcp(m: DhcpMessage): Part {
  const p = new Part();
  const reply = m.op === 'offer' || m.op === 'ack' || m.op === 'nak';
  p.u8('dhcp.op', reply ? 2 : 1, reply ? '2 (BOOTREPLY)' : '1 (BOOTREQUEST)');
  p.u8('dhcp.htype', 1, '1 (Ethernet)');
  p.u8('dhcp.hlen', 6);
  p.u8('dhcp.hops', 0);
  p.u32('dhcp.xid', m.xid, hex(m.xid, 8));
  p.u16('dhcp.secs', 0);
  const broadcast = !reply || !m.giaddr;
  p.u16('dhcp.flags', broadcast ? 0x8000 : 0, broadcast ? '0x8000 (Broadcast)' : '0x0000');
  p.ip('dhcp.ciaddr', '0.0.0.0');
  p.ip('dhcp.yiaddr', m.yourIp ?? '0.0.0.0');
  p.ip('dhcp.siaddr', '0.0.0.0');
  p.ip('dhcp.giaddr', m.giaddr ?? '0.0.0.0');
  p.field('dhcp.chaddr', m.clientMac, [...macOrZero(m.clientMac), ...new Array(10).fill(0)]);
  p.field('dhcp.sname', '', new Array(64).fill(0));
  p.field('dhcp.file', '', new Array(128).fill(0));
  p.u32('dhcp.cookie', 0x63825363, '0x63825363 (DHCP)');
  const option = (key: string, code: number, value: string, data: number[]) => p.field(key, value, [code, data.length, ...data]);
  option('dhcp.opt53', 53, `DHCP${m.op.toUpperCase()}`, [DHCP_TYPES[m.op]]);
  if (m.requestedIp) option('dhcp.opt50', 50, m.requestedIp, ipBytes(m.requestedIp));
  if (m.serverIp) option('dhcp.opt54', 54, m.serverIp, ipBytes(m.serverIp));
  if (m.leaseTime !== undefined) option('dhcp.opt51', 51, `${m.leaseTime} s`, u32(m.leaseTime));
  if (m.mask) option('dhcp.opt1', 1, m.mask, ipBytes(m.mask));
  if (m.gateway) option('dhcp.opt3', 3, m.gateway, ipBytes(m.gateway));
  if (m.dns) option('dhcp.opt6', 6, m.dns, ipBytes(m.dns));
  p.u8('dhcp.end', 255, '255 (End)');
  p.close(7, 'DHCP', 0);
  return p;
}

function labels(name: string): number[] {
  const out: number[] = [];
  for (const label of name.split('.').filter(Boolean)) {
    const bytes = utf8(label);
    out.push(bytes.length, ...bytes);
  }
  out.push(0);
  return out;
}

/** Typ-Codes nach RFC 1035 (A 1, NS 2, CNAME 5, PTR 12, MX 15, TXT 16) und RFC 3596 (AAAA 28). */
const DNS_TYPE_CODES: Record<DnsMessage['question']['type'], number> = { A: 1, NS: 2, CNAME: 5, PTR: 12, MX: 15, TXT: 16, AAAA: 28 };

function dnsRdata(a: DnsMessage['answers'][number]): number[] {
  switch (a.type) {
    case 'A':
      return ipBytes(a.value);
    case 'AAAA':
      return ip6Bytes(a.value);
    case 'MX':
      return [...u16(a.priority ?? 10), ...labels(a.value)];
    case 'TXT': {
      const text = utf8(a.value).slice(0, 255);
      return [text.length, ...text];
    }
    default:
      return labels(a.value);
  }
}

function dns(m: DnsMessage): Part {
  const p = new Part();
  p.u16('dns.id', m.id, hex(m.id, 4));
  // QR, AA, RD (Rekursion gewünscht) und RA (Rekursion verfügbar); RCODE 3 = NXDOMAIN, 2 = SERVFAIL.
  const rcode = m.rcode === 'nxdomain' ? 3 : m.rcode === 'servfail' ? 2 : 0;
  const flags = m.response ? 0x8000 | (m.authoritative ? 0x0400 : 0) | 0x0100 | 0x0080 | rcode : 0x0100;
  const meaning = m.response ? `Response${m.authoritative ? ', Authoritative' : ''}, ${rcode === 3 ? 'NXDOMAIN' : rcode === 2 ? 'SERVFAIL' : 'No error'}` : 'Standard query';
  p.u16('dns.flags', flags, `${hex(flags, 4)} (${meaning})`);
  p.u16('dns.qdcount', 1);
  p.u16('dns.ancount', m.answers.length);
  p.u16('dns.nscount', 0);
  p.u16('dns.arcount', 0);
  const qtype = DNS_TYPE_CODES[m.question.type] ?? 1;
  p.field('dns.question', `${m.question.name} ${m.question.type} IN`, [...labels(m.question.name), ...u16(qtype), ...u16(1)]);
  for (const a of m.answers) {
    const rdata = dnsRdata(a);
    const shown = a.type === 'MX' ? `${a.priority ?? 10} ${a.value}` : a.type === 'TXT' ? `"${a.value}"` : a.value;
    // Der Name wird voll geschrieben (bei Aliasen weicht er von der Frage ab).
    p.field('dns.answer', `${a.name} ${a.type} ${shown} TTL ${a.ttl}`, [...labels(a.name), ...u16(DNS_TYPE_CODES[a.type] ?? 1), ...u16(1), ...u32(a.ttl), ...u16(rdata.length), ...rdata]);
  }
  p.close(7, 'DNS', 0);
  return p;
}

/** SIP (RFC 3261) als Text; Rumpf mit SDP (RFC 8866) bei INVITE und 200 OK. */
export function sipText(m: SipMessage): string {
  const REASONS: Record<number, string> = {
    100: 'Trying',
    180: 'Ringing',
    181: 'Call Is Being Forwarded',
    200: 'OK',
    202: 'Accepted',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    480: 'Temporarily Unavailable',
    486: 'Busy Here',
    487: 'Request Terminated',
    488: 'Not Acceptable Here',
    503: 'Service Unavailable',
    603: 'Decline',
  };
  const start = m.method ? `${m.method} ${m.uri} SIP/2.0` : `SIP/2.0 ${m.status} ${REASONS[m.status ?? 0] ?? ''}`.trimEnd();
  const body = m.sdp
    ? sdpText(m.sdp, m.cseq)
    : m.body
      ? `${m.body}\r\n`
      : '';
  const type = m.sdp ? 'application/sdp' : m.body ? (m.event === 'message-summary' ? 'application/simple-message-summary' : 'message/sipfrag') : '';
  const headers = [
    start,
    ...m.via.map((v) => `Via: SIP/2.0/UDP ${v}`),
    `From: <${m.from}>`,
    `To: <${m.to}>`,
    `Call-ID: ${m.callId}`,
    `CSeq: ${m.cseq} ${m.cseqMethod}`,
    ...(m.contact ? [`Contact: <sip:${m.contact}>`] : []),
    ...(m.referTo ? [`Refer-To: <${m.referTo}>`] : []),
    ...(m.challenge ? [`WWW-Authenticate: Digest realm="${m.challenge.realm}", nonce="${m.challenge.nonce}", algorithm=SHA-256`] : []),
    ...(m.authorization ? [`Authorization: Digest username="${m.authorization.username}", realm="${m.authorization.realm}", nonce="${m.authorization.nonce}", uri="${m.authorization.uri}", response="${m.authorization.response}", algorithm=SHA-256`] : []),
    ...(m.event ? [`Event: ${m.event}`] : []),
    ...(type ? [`Content-Type: ${type}`] : []),
    `Content-Length: ${body.length}`,
  ];
  return `${headers.join('\r\n')}\r\n\r\n${body}`;
}

/** SDP (RFC 8866) mit den angebotenen Codecs (RFC 3551; G.729 ohne Anhang B, RFC 4856). */
function sdpText(sdp: NonNullable<SipMessage['sdp']>, version: number): string {
  const codecs = (sdp.codecs ?? ['pcmu']).map((c) => CODECS[c]);
  return [
    'v=0',
    `o=- ${version} 1 IN IP4 ${sdp.ip}`,
    's=leyoNET',
    `c=IN IP4 ${sdp.ip}`,
    't=0 0',
    `m=audio ${sdp.port} ${sdp.encrypted ? 'RTP/SAVP' : 'RTP/AVP'} ${codecs.map((c) => c.pt).join(' ')}`,
    ...codecs.flatMap((c) => [`a=rtpmap:${c.pt} ${c.sdp}/8000`, ...(c.pt === 18 ? ['a=fmtp:18 annexb=no'] : [])]),
    // SRTP-Schlüssel (RFC 4568); in der Simulation ein fester Platzhalter, keine echte Verschlüsselung.
    ...(sdp.encrypted ? ['a=crypto:1 AES_CM_128_HMAC_SHA1_80 inline:(SRTP-Schluessel)'] : []),
    `a=${sdp.direction ?? 'sendrecv'}`,
    '',
  ].join('\r\n');
}

function sip(m: SipMessage): Part {
  const p = new Part();
  const text = sipText(m);
  if (m.tls) {
    // Über TLS (SIPS): auf der Leitung nur verschlüsselte Anwendungsdaten.
    const bytes = latin1(text).map((b, i) => (b * 167 + i * 59 + 123) & 0xff);
    p.field('app.encrypted', `${bytes.length} Bytes`, bytes);
    p.close(7, 'TLS', 0, { note: 'note.sips' });
    return p;
  }
  p.field('app.data', text.split('\r\n')[0]!, latin1(text));
  p.close(7, 'SIP', 0, { text });
  return p;
}

/** RTP-Kopf (RFC 3550, 12 Bytes) und 20 ms Sprache im ausgehandelten Codec (RFC 3551). */
function rtp(m: RtpPacket): Part {
  const p = new Part();
  const codec = CODECS[codecByPt(m.pt)];
  p.u8('rtp.flags', 0x80, '0x80 (Version 2)');
  p.u8('rtp.payloadType', codec.pt, `${codec.pt} (${codec.sdp}, ${codec.label})`);
  p.u16('rtp.seq', m.seq & 0xffff);
  p.u32('rtp.timestamp', m.timestamp >>> 0);
  p.u32('rtp.ssrc', m.ssrc >>> 0, hex(m.ssrc >>> 0, 8));
  if (m.srtp) {
    // SRTP (RFC 3711): Kopf im Klartext, Nutzlast verschlüsselt, dazu ein Authentisierungs-Anhang.
    p.field('srtp.payload', `${codec.bytes} Bytes`, new Array(codec.bytes).fill(0).map((_, i) => (m.seq * 31 + i * 101 + 7) & 0xff));
    p.field('srtp.authTag', '10 Bytes (HMAC-SHA1)', new Array(10).fill(0).map((_, i) => (m.ssrc + i * 13) & 0xff));
    p.close(7, 'SRTP', 0, { note: 'note.srtp' });
    return p;
  }
  // Stille (µ-law 0xFF, A-law 0xD5); die Simulation überträgt keine echte Sprache.
  p.field('rtp.payload', `${codec.bytes} Bytes`, new Array(codec.bytes).fill(codec.silence));
  p.close(7, 'RTP', 0);
  return p;
}

/** Testdaten (iperf): Sequenznummer und Füllbytes. */
function data(m: DataBlock): Part {
  const p = new Part();
  p.u32('data.seq', m.seq >>> 0);
  p.field('app.data', `${m.bytes} Bytes`, new Array(Math.max(0, m.bytes - 4)).fill(0x30 + (m.seq % 10)));
  p.close(7, 'iperf', 0);
  return p;
}

/**
 * Flussdaten-Export (NetFlow v9 RFC 3954 / IPFIX RFC 7011): Paket-Header (Version, Anzahl,
 * Betriebszeit, Zeit, Sequenz, Quelle) und je Fluss ein Satz Felder (Quelle/Ziel, Ports,
 * Protokoll, Pakete, Bytes). Als ein Datenblock mit beschreibendem Namen.
 */
function flow(m: FlowExportMessage): Part {
  const p = new Part();
  const header = [...u16(m.version), ...u16(m.records.length), ...u32(0), ...u32(0), ...u32(m.seq >>> 0), ...u32(0)];
  const body: number[] = [];
  for (const r of m.records) body.push(...ipBytes(r.src), ...ipBytes(r.dst), ...u16(r.srcPort), ...u16(r.dstPort), r.protocol & 0xff, 0, ...u32(r.packets >>> 0), ...u32(r.bytes >>> 0));
  const name = m.version === 10 ? 'IPFIX' : 'NetFlow v9';
  p.field('app.data', `${name}: ${m.records.length} ${m.records.length === 1 ? 'Fluss' : 'Flüsse'}`, [...header, ...body]);
  p.close(7, name, 0);
  return p;
}

/** Syslog (RFC 5424) als Text in einem UDP-Datagramm (RFC 5426). */
function syslog(m: SyslogMessage): Part {
  const p = new Part();
  const text = formatSyslog(m);
  p.field('app.data', text, utf8(text));
  p.close(7, 'Syslog', 0, { text });
  return p;
}


// --- NTP (RFC 5905) -----------------------------------------------------------------

/** Sekunden zwischen 1900 (NTP-Epoche) und 1970 (Unix). */
const NTP_UNIX_OFFSET = 2_208_988_800;

/** NTP-Zeitstempel: 32 Bit Sekunden seit 1900, 32 Bit Bruchteile. */
function ntpTimestamp(ms: number | undefined): number[] {
  if (ms === undefined) return new Array(8).fill(0);
  const seconds = Math.floor(ms / 1000);
  const fraction = Math.round(((ms - seconds * 1000) / 1000) * 4294967296) >>> 0;
  return [...u32((seconds + NTP_UNIX_OFFSET) >>> 0), ...u32(fraction)];
}

const ntpTime = (ms: number | undefined) => (ms === undefined ? '0 (–)' : `${new Date(ms).toISOString().replace('T', ' ').replace('Z', ' UTC')}`);

function ntp(m: NtpMessage): Part {
  const p = new Part();
  p.u8('ntp.flags', (m.leap << 6) | (4 << 3) | m.mode, `LI ${m.leap}${m.leap === 3 ? ' (alarm, unsynchronized)' : ''}, Version 4, Mode ${m.mode} (${m.mode === 3 ? 'client' : 'server'})`);
  p.u8('ntp.stratum', m.stratum, m.stratum === 1 ? '1 (primary reference)' : m.stratum >= 16 ? `${m.stratum} (unsynchronized)` : String(m.stratum));
  p.u8('ntp.poll', m.poll, `${m.poll} (${2 ** m.poll} s)`);
  p.u8('ntp.precision', 0xec, '-20 (about 1 µs)');
  p.u32('ntp.rootDelay', 0);
  p.u32('ntp.rootDispersion', 0);
  const ref = m.refId && /^\d+\.\d+\.\d+\.\d+$/.test(m.refId) ? ipBytes(m.refId) : [...utf8(m.refId).slice(0, 4), 0, 0, 0, 0].slice(0, 4);
  p.field('ntp.refId', m.refId || '–', ref);
  p.field('ntp.reference', ntpTime(m.reference), ntpTimestamp(m.reference));
  p.field('ntp.origin', ntpTime(m.origin), ntpTimestamp(m.origin));
  p.field('ntp.receive', ntpTime(m.receive), ntpTimestamp(m.receive));
  p.field('ntp.transmit', ntpTime(m.transmit), ntpTimestamp(m.transmit));
  p.close(7, 'NTP', 0, { note: 'wire.note.ntp' });
  return p;
}

// --- SNMP (BER nach ITU-T X.690) ------------------------------------------------------

function berLength(n: number): number[] {
  if (n < 0x80) return [n];
  if (n < 0x100) return [0x81, n];
  return [0x82, (n >>> 8) & 0xff, n & 0xff];
}

const tlv = (tag: number, content: number[]) => [tag, ...berLength(content.length), ...content];

/** INTEGER in Zweierkomplement, so kurz wie möglich. */
function berInt(n: number): number[] {
  const bytes: number[] = [];
  let v = Math.trunc(n);
  do {
    bytes.unshift(v & 0xff);
    v = Math.floor(v / 256);
  } while (v !== 0 && v !== -1);
  if (n >= 0 && bytes[0]! & 0x80) bytes.unshift(0);
  if (n < 0 && !(bytes[0]! & 0x80)) bytes.unshift(0xff);
  return bytes;
}

/** Vorzeichenlos (Counter32, TimeTicks): führende 0, wenn das oberste Bit gesetzt ist. */
function berUnsigned(n: number): number[] {
  const bytes: number[] = [];
  let v = Math.max(0, Math.trunc(n)) >>> 0;
  do {
    bytes.unshift(v & 0xff);
    v = Math.floor(v / 256);
  } while (v > 0);
  if (bytes[0]! & 0x80) bytes.unshift(0);
  return bytes;
}

function berOid(oid: string): number[] {
  const arcs = oid.split('.').map(Number);
  const out = [40 * (arcs[0] ?? 1) + (arcs[1] ?? 3)];
  for (const arc of arcs.slice(2)) {
    const chunk = [arc & 0x7f];
    for (let v = Math.floor(arc / 128); v > 0; v = Math.floor(v / 128)) chunk.unshift((v & 0x7f) | 0x80);
    out.push(...chunk);
  }
  return out;
}

function berValue(v: SnmpVarbind): number[] {
  switch (v.type) {
    case 'integer':
      return tlv(0x02, berInt(Number(v.value ?? 0)));
    case 'string':
      return tlv(0x04, utf8(String(v.value ?? '')));
    case 'oid':
      return tlv(0x06, berOid(String(v.value ?? '0.0')));
    case 'ipaddress':
      return tlv(0x40, ipBytes(String(v.value ?? '0.0.0.0')));
    case 'counter32':
      return tlv(0x41, berUnsigned(Number(v.value ?? 0)));
    case 'gauge32':
      return tlv(0x42, berUnsigned(Number(v.value ?? 0)));
    case 'timeticks':
      return tlv(0x43, berUnsigned(Number(v.value ?? 0)));
    case 'noSuchObject':
      return [0x80, 0];
    case 'endOfMibView':
      return [0x82, 0];
    default:
      return [0x05, 0];
  }
}

const SNMP_PDU: Record<SnmpMessage['pdu'], [number, string]> = { get: [0xa0, 'GetRequest'], getNext: [0xa1, 'GetNextRequest'], response: [0xa2, 'Response'], trap: [0xa7, 'SNMPv2-Trap'] };

function varbindText(v: SnmpVarbind): string {
  if (v.type === 'null') return v.oid;
  if (v.type === 'noSuchObject' || v.type === 'endOfMibView') return `${v.oid} = ${v.type}`;
  return `${v.oid} = ${v.type === 'string' ? `"${v.value}"` : v.value}${v.type === 'timeticks' ? ` (${(Number(v.value) / 100).toFixed(2)} s)` : ''}`;
}

function snmp(m: SnmpMessage): Part {
  const p = new Part();
  const binds = m.varbinds.map((v) => tlv(0x30, [...tlv(0x06, berOid(v.oid)), ...berValue(v)]));
  const list = binds.flat();
  const requestId = tlv(0x02, berInt(m.requestId));
  const errorStatus = tlv(0x02, berInt(m.errorStatus ?? 0));
  const errorIndex = tlv(0x02, berInt(m.errorIndex ?? 0));
  const listHeader = [0x30, ...berLength(list.length)];
  const pduBody = requestId.length + errorStatus.length + errorIndex.length + listHeader.length + list.length;
  const [pduTag, pduName] = SNMP_PDU[m.pdu];
  const pduHeader = [pduTag, ...berLength(pduBody)];
  const version = tlv(0x02, [1]);
  const community = tlv(0x04, utf8(m.community));
  const messageHeader = [0x30, ...berLength(version.length + community.length + pduHeader.length + pduBody)];
  p.field('snmp.message', 'SEQUENCE', messageHeader);
  p.field('snmp.version', '1 (SNMPv2c)', version);
  p.field('snmp.community', m.community, community);
  p.field('snmp.pdu', pduName, pduHeader);
  p.field('snmp.requestId', m.requestId, requestId);
  p.field('snmp.errorStatus', m.errorStatus === 1 ? '1 (tooBig)' : (m.errorStatus ?? 0), errorStatus);
  p.field('snmp.errorIndex', m.errorIndex ?? 0, errorIndex);
  p.field('snmp.varbinds', `${m.varbinds.length}`, listHeader);
  m.varbinds.forEach((v, i) => p.field('snmp.varbind', varbindText(v), binds[i]!));
  p.close(7, 'SNMP', 0, { note: 'wire.note.snmp' });
  return p;
}

// --- TFTP (RFC 1350) ------------------------------------------------------------------

const TFTP_OPCODES: Record<TftpMessage['op'], number> = { RRQ: 1, WRQ: 2, DATA: 3, ACK: 4, ERROR: 5 };

function tftp(m: TftpMessage): Part {
  const p = new Part();
  p.u16('tftp.opcode', TFTP_OPCODES[m.op], `${TFTP_OPCODES[m.op]} (${m.op})`);
  if (m.op === 'RRQ' || m.op === 'WRQ') {
    p.field('tftp.file', m.file ?? '', [...utf8(m.file ?? ''), 0]);
    p.field('tftp.mode', m.mode ?? 'octet', [...utf8(m.mode ?? 'octet'), 0]);
  } else if (m.op === 'DATA') {
    p.u16('tftp.block', m.block ?? 0);
    const data = utf8(m.data ?? '');
    p.field('app.data', `${data.length} Bytes`, data);
  } else if (m.op === 'ACK') {
    p.u16('tftp.block', m.block ?? 0);
  } else {
    p.u16('tftp.error', m.code ?? 0);
    p.field('tftp.message', m.message ?? '', [...utf8(m.message ?? ''), 0]);
  }
  p.close(7, 'TFTP', 0, m.op === 'DATA' ? { text: m.data ?? '' } : {});
  return p;
}

// --- 802.1X / EAP (RFC 3748) und RADIUS (RFC 2865) ----------------------------------------------

const EAP_CODE = { request: 1, response: 2, success: 3, failure: 4 } as const;
const EAP_TYPE = { identity: 1, md5: 4 } as const;

function fromHex(hex: string): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
  return out;
}

/** EAP-Paket (RFC 3748, Abschnitt 4): Code, Identifier, Länge und bei Request/Response Typ und Daten. */
function eapBytes(m: EapMessage): number[] {
  const body: number[] = [];
  if ((m.code === 'request' || m.code === 'response') && m.type) {
    body.push(EAP_TYPE[m.type]);
    if (m.type === 'identity') body.push(...utf8(m.identity ?? ''));
    else {
      const value = fromHex(m.challenge ?? m.response ?? '');
      body.push(value.length, ...value);
    }
  }
  return [EAP_CODE[m.code], m.id & 0xff, ...u16(4 + body.length), ...body];
}

function eapLabel(m: EapMessage): string {
  const method = m.type === 'identity' ? '/Identity' : m.type === 'md5' ? '/MD5-Challenge' : '';
  return `${m.code}${method}, id ${m.id}`;
}

const RADIUS_CODE = { accessRequest: 1, accessAccept: 2, accessReject: 3, accessChallenge: 11 } as const;

/** RADIUS (RFC 2865, Abschnitt 3): Code, Identifier, Länge, 16-Byte-Authenticator, dann Attribute. */
function radius(m: RadiusMessage): Part {
  const p = new Part();
  const attrs: { type: number; name: string; shown: string; bytes: number[] }[] = [];
  if (m.user !== undefined) attrs.push({ type: 1, name: 'radius.userName', shown: m.user, bytes: utf8(m.user) });
  if (m.state !== undefined) attrs.push({ type: 24, name: 'radius.state', shown: m.state, bytes: utf8(m.state) });
  if (m.eap) attrs.push({ type: 79, name: 'radius.eapMessage', shown: eapLabel(m.eap), bytes: eapBytes(m.eap) });
  if (m.vlan !== undefined) attrs.push({ type: 81, name: 'radius.tunnelGroup', shown: `VLAN ${m.vlan}`, bytes: utf8(String(m.vlan)) });
  const attrBytes = attrs.flatMap((a) => [a.type, 2 + a.bytes.length, ...a.bytes]);
  p.u8('radius.code', RADIUS_CODE[m.code], `${RADIUS_CODE[m.code]} (${m.code})`);
  p.u8('radius.id', m.id);
  p.u16('radius.length', 20 + attrBytes.length);
  p.field('radius.authenticator', '16 Bytes', Array(16).fill(0));
  for (const a of attrs) p.field(a.name, a.shown, [a.type, 2 + a.bytes.length, ...a.bytes]);
  p.close(7, 'RADIUS', 0, {});
  return p;
}

/** LDAP (RFC 4511): MessageID, Operation und die logischen Felder (vereinfacht, ohne BER/ASN.1). */
const LDAP_RESULT_NAME: Record<number, string> = { 0: 'success', 32: 'noSuchObject', 49: 'invalidCredentials' };
function ldap(m: LdapMessage): Part {
  const p = new Part();
  p.u8('ldap.messageId', m.id);
  p.field('ldap.protocolOp', m.op, utf8(m.op));
  if (m.dn !== undefined) p.field('ldap.dn', m.dn, utf8(m.dn));
  // Passwort im Mitschnitt nicht im Klartext zeigen (gute Praxis; es reist nur zu Lehrzwecken).
  if (m.password !== undefined) p.field('ldap.password', '••••••', utf8('******'));
  if (m.filter !== undefined) p.field('ldap.filter', `(uid=${m.filter})`, utf8(m.filter));
  if (m.result !== undefined) p.field('ldap.resultCode', `${m.result} (${LDAP_RESULT_NAME[m.result] ?? '?'})`, [m.result]);
  if (m.groups !== undefined) p.field('ldap.memberOf', m.groups.length ? m.groups.join(', ') : '(keine)', utf8(m.groups.join(',')));
  p.close(7, 'LDAP', 0, {});
  return p;
}

/** Kerberos (RFC 4120): Message-Type, Realm, Principal, Dienst und Tickets (vereinfacht, SHA-256 statt AES). */
const KRB_OP_NAME: Record<KerberosMessage['op'], string> = {
  asRequest: 'AS-REQ', asReply: 'AS-REP', tgsRequest: 'TGS-REQ', tgsReply: 'TGS-REP', apRequest: 'AP-REQ', apReply: 'AP-REP', error: 'KRB-ERROR',
};
const KRB_ERR_NAME: Record<number, string> = { 6: 'C_PRINCIPAL_UNKNOWN', 7: 'S_PRINCIPAL_UNKNOWN', 24: 'PREAUTH_FAILED' };
function kerberos(m: KerberosMessage): Part {
  const p = new Part();
  p.u8('kerberos.id', m.id);
  p.field('kerberos.msgType', KRB_OP_NAME[m.op], utf8(m.op));
  if (m.realm !== undefined) p.field('kerberos.realm', m.realm, utf8(m.realm));
  if (m.user !== undefined) p.field('kerberos.cname', m.user, utf8(m.user));
  if (m.service !== undefined) p.field('kerberos.sname', m.service, utf8(m.service));
  if (m.preAuth !== undefined) p.field('kerberos.padata', 'PA-ENC-TIMESTAMP', utf8(m.preAuth));
  if (m.ticket !== undefined) p.field('kerberos.ticket', `${m.ticket.slice(0, 12)}…`, utf8(m.ticket));
  if (m.code !== undefined) p.field('kerberos.errorCode', `${m.code} (${KRB_ERR_NAME[m.code] ?? '?'})`, [m.code]);
  p.close(7, 'Kerberos', 0, {});
  return p;
}

// --- CAPWAP (RFC 5415) mit Bindung an IEEE 802.11 (RFC 5416) -------------------------------------

/** Nachrichtentypen: CAPWAP selbst (Enterprise 0), IEEE 802.11 mit Enterprise 13277 (13277·256 + n). */
const CAPWAP_MESSAGE: Record<CapwapType, number> = {
  'Discovery Request': 1,
  'Discovery Response': 2,
  'Join Request': 3,
  'Join Response': 4,
  'Configuration Status Request': 5,
  'Configuration Status Response': 6,
  'WTP Event Request': 9,
  'WTP Event Response': 10,
  'Change State Event Request': 11,
  'Change State Event Response': 12,
  'Echo Request': 13,
  'Echo Response': 14,
  'WLAN Configuration Request': 3398913,
  'WLAN Configuration Response': 3398914,
};
const CAPWAP_DISCOVERY_TYPE = { broadcast: 0, static: 1, dhcp: 2 } as const;
const CAPWAP_RESULT: Record<number, string> = { 0: 'Success', 2: 'Join Failure', 4: 'Unrecognized Request' };
/** Unternehmensnummer für Dokumentation und Beispiele (RFC 5612), für die herstellerspezifischen Elemente. */
const CAPWAP_VENDOR = 32473;

function hexBytes(text: string, length: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < length; i++) out.push(parseInt(text.slice(i * 2, i * 2 + 2), 16) || 0);
  return out;
}

function capwap(m: CapwapMessage): Part {
  const p = new Part();
  // Kopf (Abschnitt 4.3): Preamble (Version 0, Typ 0 = ohne DTLS), HLEN 2 (8 Bytes), RID 0, WBID 1 (IEEE 802.11), keine Flags.
  p.u8('capwap.preamble', 0, '0 (version 0, no DTLS)');
  p.field('capwap.header', 'HLEN 2, RID 0, WBID 1 (IEEE 802.11), Flags 0', [0x10, 0x02, 0x00]);
  p.u16('capwap.fragmentId', 0);
  p.u16('capwap.fragmentOffset', 0);
  // Steuernachricht (Abschnitt 4.5.1).
  const type = CAPWAP_MESSAGE[m.type];
  p.u32('capwap.messageType', type, `${type} (${m.type})`);
  p.u8('capwap.seq', m.seq);
  const lengthAt = p.length;
  p.u16('capwap.elementLength', 0);
  p.u8('capwap.flags', 0);
  const start = p.length;
  const element = (key: string, code: number, shown: string, value: number[]) => p.field(key, shown, [...u16(code), ...u16(value.length), ...value]);
  const text = (s: string) => utf8(s).slice(0, 512);
  if (m.discovery !== undefined) element('capwap.discoveryType', 20, `${CAPWAP_DISCOVERY_TYPE[m.discovery]} (${m.discovery})`, [CAPWAP_DISCOVERY_TYPE[m.discovery]]);
  if (m.result !== undefined) element('capwap.resultCode', 33, `${m.result} (${CAPWAP_RESULT[m.result] ?? '?'})`, u32(m.result));
  if (m.acName !== undefined) element('capwap.acName', 4, m.acName, text(m.acName));
  if (m.wtpName !== undefined) element('capwap.wtpName', 45, m.wtpName, text(m.wtpName));
  if (m.sessionId) element('capwap.sessionId', 35, m.sessionId, hexBytes(m.sessionId, 16));
  if (m.radio) {
    // IEEE 802.11 WTP Radio Information (RFC 5416, 6.25): Bits b=1, a=2, g=4, n=8.
    const bits = m.radio === '2.4' ? 0x0d : 0x0a;
    element('capwap.radioInfo', 1048, m.radio === '2.4' ? 'Radio 1: 2.4 GHz (b, g, n)' : 'Radio 1: 5 GHz (a, n)', [1, ...u32(bits)]);
  }
  if (m.type === 'Configuration Status Request') element('capwap.radioAdmin', 31, 'Radio 1: Enabled', [1, 1]);
  if (m.type === 'Change State Event Request') element('capwap.radioOper', 32, 'Radio 1: Enabled', [1, 2, 0]);
  if (m.group !== undefined) element('capwap.vendor', 37, `AP group ${m.group}`, [...u32(CAPWAP_VENDOR), ...u16(1), ...text(m.group)]);
  if (m.wlan && m.wlanOp === 'delete') {
    element('capwap.deleteWlan', 1027, `WLAN ${m.wlan.id}`, [1, m.wlan.id]);
  } else if (m.wlan) {
    // IEEE 802.11 Add WLAN (RFC 5416, 6.1). Den WPA2-Schlüssel schützt in echt DTLS.
    const w = m.wlan;
    const key = w.key ? utf8(w.key) : [];
    const capability = 0x8000 | (w.key ? 0x0800 : 0);
    const value = [1, w.id, ...u16(capability), 0, w.key ? 1 : 0, ...u16(key.length), ...key, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, w.hidden ? 0 : 1, ...text(w.ssid)];
    element('capwap.addWlan', 1024, `WLAN ${w.id} "${w.ssid}"${w.key ? ', WPA2-PSK' : ', open'}${w.hidden ? ', hidden' : ''}, local bridging`, value);
    element('capwap.vendor', 37, `VLAN ${w.vlan}`, [...u32(CAPWAP_VENDOR), ...u16(2), ...u16(w.vlan)]);
  }
  if (m.station?.op === 'delete') {
    element('capwap.deleteStation', 18, m.station.mac, [1, 6, ...macBytes(m.station.mac)]);
  } else if (m.station) {
    element('capwap.station', 1036, `${m.station.mac}, WLAN ${m.station.wlanId}`, [1, ...u16(1), 0, ...macBytes(m.station.mac), ...u16(0x8000), m.station.wlanId, 0x0c]);
  }
  p.patch(lengthAt, u16(p.length - start + 3));
  p.close(7, 'CAPWAP', 0, { note: 'wire.note.capwap' });
  return p;
}

function rip(m: RipMessage): Part {
  const p = new Part();
  p.u8('rip.command', m.command === 'request' ? 1 : 2, m.command === 'request' ? '1 (Request)' : '2 (Response)');
  p.u8('rip.version', 2);
  p.u16('rip.zero', 0);
  if (m.command === 'request' && m.entries.length === 0) {
    p.field('rip.entry', 'whole table, metric 16', [...u16(0), ...u16(0), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(16)]);
  }
  for (const e of m.entries) {
    p.field('rip.entry', `${e.network} ${e.mask} → ${e.nextHop}, metric ${e.metric}`, [...u16(2), ...u16(0), ...ipBytes(e.network), ...ipBytes(e.mask), ...ipBytes(e.nextHop), ...u32(e.metric)]);
  }
  p.close(7, 'RIPv2', 0);
  return p;
}

/** RIPng (RFC 2080): Routeneinträge zu 20 Bytes (Präfix, Tag, Präfixlänge, Metrik). */
function ripng(m: RipngMessage): Part {
  const p = new Part();
  p.u8('rip.command', m.command === 'request' ? 1 : 2, m.command === 'request' ? '1 (Request)' : '2 (Response)');
  p.u8('rip.version', 1);
  p.u16('rip.zero', 0);
  if (m.command === 'request' && m.entries.length === 0) p.field('rip.entry', ':: /0, metric 16 (whole table)', [...new Array(16).fill(0), 0, 0, 0, 16]);
  for (const e of m.entries) p.field('rip.entry', `${e.prefix}/${e.length}, metric ${e.metric}`, [...ip6Bytes(e.prefix), 0, 0, e.length, e.metric]);
  p.close(7, 'RIPng', 0);
  return p;
}

function bgp(data: string): Part {
  const p = new Part();
  const bytes = latin1(data);
  let offset = 0;
  for (const message of decodeBgp(data)) {
    const length = (bytes[offset + 16]! << 8) | bytes[offset + 17]!;
    const summary =
      message.type === 'OPEN'
        ? `OPEN AS ${message.asn}, Hold ${message.holdTime} s, ID ${message.bgpId}`
        : message.type === 'UPDATE'
          ? `UPDATE ${message.nlri.length ? `NLRI ${message.nlri.join(', ')} AS_PATH ${message.asPath.join(' ') || '–'} NEXT_HOP ${message.nextHop}` : ''}${message.withdrawn.length ? ` Withdrawn ${message.withdrawn.join(', ')}` : ''}`
          : message.type === 'NOTIFICATION'
            ? `NOTIFICATION ${message.code}`
            : 'KEEPALIVE';
    p.field('bgp.message', summary.trim(), bytes.slice(offset, offset + length));
    offset += length;
  }
  if (offset < bytes.length) p.field('bgp.fragment', `${bytes.length - offset} Bytes`, bytes.slice(offset));
  p.close(7, 'BGP-4', 0);
  return p;
}

const APP_NAMES: Record<number, string> = { ...TCP_APPS };

function tcp(segment: TcpSegment, srcIp: string, dstIp: string, v6 = false): Part {
  const p = new Part();
  const binary = isBgpData(segment.data);
  // TCP-Nutzdaten sind Bytes («Binärtext»); nur Zeichen über 255 (z.B. € in einer Mail) werden UTF-8-kodiert.
  const payload = binary || !/[^\u0000-\u00ff]/.test(segment.data) ? latin1(segment.data) : utf8(segment.data);
  const syn = segment.flags.includes('SYN');
  const headerLength = syn ? 24 : 20;
  p.u16('tcp.srcPort', segment.srcPort, portName(segment.srcPort));
  p.u16('tcp.dstPort', segment.dstPort, portName(segment.dstPort));
  p.u32('tcp.seq', segment.seq);
  p.u32('tcp.ack', segment.ack);
  const bits = { FIN: 1, SYN: 2, RST: 4, PSH: 8, ACK: 16 } as const;
  const flags = segment.flags.reduce((sum, f) => sum + bits[f], 0);
  p.field('tcp.offsetFlags', `${headerLength} Bytes, [${segment.flags.join(', ')}]`, [(headerLength / 4) << 4, flags]);
  p.u16('tcp.window', 64240);
  const checksumAt = p.length;
  p.u16('tcp.checksum', 0);
  p.u16('tcp.urgent', 0);
  if (syn) p.field('tcp.options', 'MSS 1460', [2, 4, ...u16(1460)]);
  const app = segment.data ? (binary ? bgp(segment.data) : appText(segment, payload)) : null;
  if (app) p.append(app);
  const sum = internetChecksum([...(v6 ? pseudoHeader6(srcIp, dstIp, 6, p.length) : pseudoHeader(srcIp, dstIp, 6, p.length)), ...p.bytes]);
  p.patch(checksumAt, u16(sum));
  p.fields.find((f) => f.key === 'tcp.checksum')!.value = hex(sum, 4);
  p.close(4, 'TCP', 0, { note: 'note.tcpSeq' });
  return p;
}

function appText(segment: TcpSegment, payload: number[]): Part {
  const p = new Part();
  if (segment.tls) {
    // Über TLS (z.B. Syslog, RFC 5425): auf der Leitung nur verschlüsselte Anwendungsdaten.
    const bytes = payload.map((b, i) => (b * 167 + i * 59 + 123) & 0xff);
    p.field('app.encrypted', `${bytes.length} Bytes`, bytes);
    p.close(7, 'TLS', 0, { note: 'note.syslogTls' });
    return p;
  }
  const name = APP_NAMES[segment.dstPort] ?? APP_NAMES[segment.srcPort] ?? 'Data';
  const encrypted = name === 'SSH' && !segment.data.startsWith('SSH-');
  p.field(encrypted ? 'app.encrypted' : 'app.data', encrypted ? `${payload.length} Bytes` : (segment.data.split('\r\n')[0] ?? '').slice(0, 120), payload);
  p.close(7, name, 0, encrypted ? { note: 'note.sshEncrypted' } : { text: readable(segment.data) });
  return p;
}

/** Anwendungsdaten lesbar machen: UTF-8 dekodieren, Binäres (Bilder) abkürzen. */
function readable(data: string): string {
  const head = data.indexOf('\r\n\r\n');
  const type = /content-type:\s*([^\r\n;]+)/i.exec(data.slice(0, head > 0 ? head : 400))?.[1] ?? '';
  if (type.startsWith('image/') && !type.includes('svg') && head > 0) return `${data.slice(0, head)}\r\n\r\n[${data.length - head - 4} Bytes ${type}]`;
  // Nicht-druckbare Bytes in Fortsetzungssegmenten (Bilddaten) zusammenfassen.
  if (/[\u0000-\u0008\u000e-\u001f]/.test(data)) return `[${data.length} Bytes]`;
  return decodeUtf8(data);
}

function portName(port: number): string {
  const names: Record<number, string> = { 69: 'TFTP', 123: 'NTP', 5246: 'CAPWAP Control', 161: 'SNMP', 162: 'SNMP Trap', 5060: 'SIP', 5201: 'iperf', 514: 'Syslog', 53: 'DNS', 67: 'DHCP Server', 68: 'DHCP Client', 500: 'IKE', 520: 'RIP', 521: 'RIPng', 546: 'DHCPv6 Client', 547: 'DHCPv6 Server', 1812: 'RADIUS', 389: 'LDAP', 88: 'Kerberos', ...TCP_APPS };
  return names[port] ? `${port} (${names[port]})` : String(port);
}

function pseudoHeader(src: string, dst: string, protocol: number, length: number): number[] {
  return [...ipBytes(src), ...ipBytes(dst), 0, protocol, ...u16(length)];
}

/** Pseudo-Header für die Prüfsumme über IPv6 (RFC 8200, Abschnitt 8.1). */
function pseudoHeader6(src: string, dst: string, nextHeader: number, length: number): number[] {
  return [...ip6Bytes(src), ...ip6Bytes(dst), ...u32(length), 0, 0, 0, nextHeader];
}

function udp(d: UdpDatagram, srcIp: string, dstIp: string, v6 = false): Part {
  const p = new Part();
  const m = d.payload;
  const inner =
    m.kind === 'dhcp' ? dhcp(m) : m.kind === 'dns' ? dns(m) : m.kind === 'dhcpv6' ? dhcp6(m) : m.kind === 'ike' ? ike(m) : m.kind === 'wg' ? wg(m) : m.kind === 'ripng' ? ripng(m) : m.kind === 'vxlan' ? vxlan(m) : m.kind === 'sip' ? sip(m) : m.kind === 'rtp' ? rtp(m) : m.kind === 'data' ? data(m) : m.kind === 'syslog' ? syslog(m) : m.kind === 'ntp' ? ntp(m) : m.kind === 'snmp' ? snmp(m) : m.kind === 'tftp' ? tftp(m) : m.kind === 'capwap' ? capwap(m) : m.kind === 'radius' ? radius(m) : m.kind === 'ldap' ? ldap(m) : m.kind === 'kerberos' ? kerberos(m) : m.kind === 'flow' ? flow(m) : rip(m);
  p.u16('udp.srcPort', d.srcPort, portName(d.srcPort));
  p.u16('udp.dstPort', d.dstPort, portName(d.dstPort));
  p.u16('udp.length', 8 + inner.length);
  const checksumAt = p.length;
  p.u16('udp.checksum', 0);
  p.append(inner);
  const sum = internetChecksum([...(v6 ? pseudoHeader6(srcIp, dstIp, 17, p.length) : pseudoHeader(srcIp, dstIp, 17, p.length)), ...p.bytes]) || 0xffff;
  p.patch(checksumAt, u16(sum));
  p.fields.find((f) => f.key === 'udp.checksum')!.value = hex(sum, 4);
  p.close(4, 'UDP', 0);
  return p;
}

// --- IPv6, ICMPv6, DHCPv6 ---------------------------------------------------------

const DHCP6_TYPES: Record<Dhcpv6Message['type'], number> = { solicit: 1, advertise: 2, request: 3, reply: 7 };

/** DUID-LL (Typ 3, Hardware Ethernet) aus der MAC-Adresse. */
const duid = (mac: string) => [...u16(3), ...u16(1), ...macBytes(mac)];

function dhcp6Option(p: Part, key: string, code: number, data: number[], shown: string) {
  p.field(key, shown, [...u16(code), ...u16(data.length), ...data]);
}

/** DHCPv6 (RFC 9915): Nachrichtentyp, Transaktion, Optionen. */
function dhcp6(m: Dhcpv6Message): Part {
  const p = new Part();
  p.u8('dhcp6.type', DHCP6_TYPES[m.type], `${DHCP6_TYPES[m.type]} (${m.type[0]!.toUpperCase()}${m.type.slice(1)})`);
  p.field('dhcp6.xid', hex(m.xid & 0xffffff, 6), [(m.xid >> 16) & 0xff, (m.xid >> 8) & 0xff, m.xid & 0xff]);
  dhcp6Option(p, 'dhcp6.clientId', 1, duid(m.clientMac), `DUID-LL ${m.clientMac}`);
  if (m.serverMac) dhcp6Option(p, 'dhcp6.serverId', 2, duid(m.serverMac), `DUID-LL ${m.serverMac}`);
  if (m.type === 'solicit' || m.type === 'request') dhcp6Option(p, 'dhcp6.elapsed', 8, u16(0), '0 ms');
  const lifetime = m.lifetime ?? 0;
  const iaAddr = m.address ? [...u16(5), ...u16(24), ...ip6Bytes(m.address), ...u32(Math.floor(lifetime / 2)), ...u32(lifetime)] : [];
  dhcp6Option(p, 'dhcp6.iaNa', 3, [...u32(1), ...u32(Math.floor(lifetime / 2)), ...u32(Math.floor(lifetime * 0.8)), ...iaAddr], m.address ? `IAID 1, ${m.address}` : 'IAID 1');
  if (m.dns) dhcp6Option(p, 'dhcp6.dns', 23, ip6Bytes(m.dns), m.dns);
  p.close(7, 'DHCPv6', 0);
  return p;
}

const ICMP6_TYPES: Record<Icmpv6Message['type'], number> = {
  destUnreachable: 1,
  timeExceeded: 3,
  echoRequest: 128,
  echoReply: 129,
  routerSolicitation: 133,
  routerAdvertisement: 134,
  neighborSolicitation: 135,
  neighborAdvertisement: 136,
};

/** ND-Option: Typ, Länge in 8-Byte-Einheiten, Daten (RFC 4861, Abschnitt 4.6). */
function ndOption(p: Part, key: string, type: number, data: number[], shown: string) {
  const length = Math.ceil((data.length + 2) / 8);
  const padded = [...data, ...Array<number>(length * 8 - 2 - data.length).fill(0)];
  p.field(key, shown, [type, length, ...padded]);
}

/** ICMPv6 (RFC 4443) mit Neighbor Discovery (RFC 4861); Prüfsumme über den IPv6-Pseudo-Header. */
function icmpv6(m: Icmpv6Message, src: string, dst: string): Part {
  const p = new Part();
  const type = ICMP6_TYPES[m.type];
  p.u8('icmp6.type', type, `${type} (${m.type})`);
  const code = m.type === 'destUnreachable' ? (m.code === 'host' ? 3 : m.code === 'port' ? 4 : 0) : 0;
  p.u8('icmp6.code', code, m.type === 'destUnreachable' ? `${code} (${m.code === 'host' ? 'address unreachable' : m.code === 'port' ? 'port unreachable' : 'no route to destination'})` : code);
  p.u16('icmp6.checksum', 0);
  switch (m.type) {
    case 'echoRequest':
    case 'echoReply':
      p.u16('icmp6.id', m.id, hex(m.id, 4));
      p.u16('icmp6.seq', m.seq);
      p.field('icmp6.data', `${m.size} Bytes`, Array.from({ length: m.size }, (_, i) => 0x61 + (i % 23)));
      break;
    case 'destUnreachable':
    case 'timeExceeded': {
      p.u32('icmp6.unused', 0);
      // So viel vom auslösenden Paket wie möglich (hier: IPv6-Kopf und Echo-Kopf).
      const o = m.original!;
      const header = [0x60, 0, 0, 0, ...u16(8 + 32), 58, 1, ...ip6Bytes(o.src), ...ip6Bytes(o.dst)];
      p.field('icmp6.original', `${o.src} → ${o.dst}`, [...header, 128, 0, 0, 0, ...u16(o.id), ...u16(o.seq)]);
      break;
    }
    case 'routerSolicitation':
      p.u32('icmp6.reserved', 0);
      if (m.linkAddr) ndOption(p, 'nd.sourceLinkAddr', 1, macBytes(m.linkAddr), m.linkAddr);
      break;
    case 'routerAdvertisement': {
      p.u8('nd.curHopLimit', 64);
      const flags = (m.flags?.managed ? 0x80 : 0) | (m.flags?.other ? 0x40 : 0);
      p.u8('nd.raFlags', flags, `${hex(flags, 2)} (M=${m.flags?.managed ? 1 : 0}, O=${m.flags?.other ? 1 : 0})`);
      p.u16('nd.routerLifetime', m.routerLifetime ?? 0, `${m.routerLifetime ?? 0} s`);
      p.u32('nd.reachable', 0);
      p.u32('nd.retrans', 0);
      if (m.linkAddr) ndOption(p, 'nd.sourceLinkAddr', 1, macBytes(m.linkAddr), m.linkAddr);
      if (m.mtu) ndOption(p, 'nd.mtu', 5, [0, 0, ...u32(m.mtu)], String(m.mtu));
      if (m.prefix) {
        const pf = m.prefix;
        const pflags = 0x80 | (pf.autonomous ? 0x40 : 0);
        ndOption(p, 'nd.prefix', 3, [pf.length, pflags, ...u32(pf.valid), ...u32(pf.preferred), 0, 0, 0, 0, ...ip6Bytes(pf.network)], `${pf.network}/${pf.length} (L=1, A=${pf.autonomous ? 1 : 0})`);
      }
      // RDNSS (RFC 8106): DNS-Server für SLAAC-Clients.
      if (m.rdnss) ndOption(p, 'nd.rdnss', 25, [0, 0, ...u32(m.routerLifetime ?? 0), ...ip6Bytes(m.rdnss)], m.rdnss);
      break;
    }
    case 'neighborSolicitation':
      p.u32('icmp6.reserved', 0);
      p.field('nd.target', m.target ?? '', ip6Bytes(m.target ?? '::'));
      if (m.linkAddr) ndOption(p, 'nd.sourceLinkAddr', 1, macBytes(m.linkAddr), m.linkAddr);
      break;
    case 'neighborAdvertisement': {
      const f = (m.flags?.router ? 0x80 : 0) | (m.flags?.solicited ? 0x40 : 0) | (m.flags?.override ? 0x20 : 0);
      p.field('nd.naFlags', `R=${m.flags?.router ? 1 : 0}, S=${m.flags?.solicited ? 1 : 0}, O=${m.flags?.override ? 1 : 0}`, [f, 0, 0, 0]);
      p.field('nd.target', m.target ?? '', ip6Bytes(m.target ?? '::'));
      if (m.linkAddr) ndOption(p, 'nd.targetLinkAddr', 2, macBytes(m.linkAddr), m.linkAddr);
      break;
    }
  }
  const sum = internetChecksum([...pseudoHeader6(src, dst, 58, p.length), ...p.bytes]);
  p.patch(2, u16(sum));
  p.fields.find((f) => f.key === 'icmp6.checksum')!.value = hex(sum, 4);
  const nd = type >= 133 && type <= 136;
  p.close(3, nd ? 'ICMPv6 (Neighbor Discovery)' : 'ICMPv6', 0);
  return p;
}

/** IPv6-Kopf (RFC 8200): 40 Bytes, ohne Prüfsumme; Next Header 58 = ICMPv6, 6 = TCP, 17 = UDP, 4 = IPv4 (DS-Lite). */
function ipv6(packet: Ipv6Packet): Part {
  const inner = packet.payload;
  const payload =
    inner.kind === 'icmpv6'
      ? icmpv6(inner, packet.src, packet.dst)
      : inner.kind === 'udp'
        ? udp(inner, packet.src, packet.dst, true)
        : inner.kind === 'tcp'
          ? tcp(inner, packet.src, packet.dst, true)
          : inner.kind === 'ospf'
            ? ospf3(inner, packet.src, packet.dst)
            : ipv4(inner);
  const nextHeader = inner.kind === 'icmpv6' ? 58 : inner.kind === 'udp' ? 17 : inner.kind === 'tcp' ? 6 : inner.kind === 'ospf' ? 89 : 4;
  const p = new Part();
  p.field('ip6.version', '6, Traffic Class 0, Flow Label 0', [0x60, 0, 0, 0]);
  p.u16('ip6.payloadLength', payload.length);
  p.u8('ip6.nextHeader', nextHeader, `${nextHeader} (${{ 58: 'ICMPv6', 17: 'UDP', 6: 'TCP', 89: 'OSPFv3', 4: 'IPv4 (DS-Lite)' }[nextHeader]})`);
  p.u8('ip6.hopLimit', packet.hopLimit);
  p.field('ip6.src', packet.src, ip6Bytes(packet.src));
  p.field('ip6.dst', packet.dst, ip6Bytes(packet.dst));
  p.append(payload);
  p.close(3, nextHeader === 4 ? 'IPv6 (DS-Lite-Tunnel)' : 'IPv6', 0, nextHeader === 4 ? { note: 'note.dsLite' } : undefined);
  return p;
}

// --- Schicht 3 ------------------------------------------------------------------

const ICMP_TYPES: Record<IcmpMessage['type'], number> = { echoRequest: 8, echoReply: 0, destUnreachable: 3, timeExceeded: 11 };

function icmp(m: IcmpMessage): Part {
  const p = new Part();
  const type = ICMP_TYPES[m.type];
  p.u8('icmp.type', type, `${type} (${m.type})`);
  const code = m.type === 'destUnreachable' ? (m.code === 'host' ? 1 : m.code === 'port' ? 3 : 0) : 0;
  p.u8('icmp.code', code);
  p.u16('icmp.checksum', 0);
  if (m.original) {
    p.u32('icmp.unused', 0);
    // Kopf des auslösenden Pakets (IPv4 + erste 8 Bytes), wie RFC 792 es verlangt.
    const original = ipv4Header({ kind: 'ipv4', src: m.original.src, dst: m.original.dst, ttl: 1, id: 0, payload: { kind: 'icmp', type: 'echoRequest', id: m.original.id, seq: m.original.seq, size: 0 } }, 8, 1);
    p.field('icmp.original', `${m.original.src} → ${m.original.dst}`, [...original, 8, 0, 0, 0, ...u16(m.original.id), ...u16(m.original.seq)]);
  } else {
    p.u16('icmp.id', m.id, hex(m.id, 4));
    p.u16('icmp.seq', m.seq);
    p.field('icmp.data', `${m.size} Bytes`, Array.from({ length: m.size }, (_, i) => 0x61 + (i % 23)));
  }
  const sum = internetChecksum(p.bytes);
  p.patch(2, u16(sum));
  p.fields.find((f) => f.key === 'icmp.checksum')!.value = hex(sum, 4);
  p.close(3, 'ICMP', 0);
  return p;
}

const OSPF_TYPES: Record<OspfPacket['type'], number> = { hello: 1, dbd: 2, lsr: 3, lsu: 4, lsack: 5 };
const LSA_TYPES = { router: 1, external: 5, intraAreaPrefix: 9 } as const;
/** OSPFv3: LS-Typ mit Geltungsbereich (RFC 5340, A.4.2.1): Router 0x2001, AS-External 0x4005, Intra-Area-Prefix 0x2009. */
const LSA_TYPES6 = { router: 0x2001, external: 0x4005, intraAreaPrefix: 0x2009 } as const;
const LSA_NAMES = { router: 'Router-LSA', external: 'AS-External-LSA', intraAreaPrefix: 'Intra-Area-Prefix-LSA' } as const;

function lsaHeader(h: { type: OspfLsa['type']; advertisingRouter: string; seq: number }, length: number, linkStateId = h.advertisingRouter): number[] {
  return [...u16(1), 0x02, LSA_TYPES[h.type], ...ipBytes(linkStateId), ...ipBytes(h.advertisingRouter), ...u32(h.seq >>> 0), ...u16(0), ...u16(length)];
}

/** LSA-Kopf OSPFv3: ohne Options-Byte, dafür 16-Bit-LS-Typ; Link State ID als Zahl. */
function lsaHeader6(h: { type: OspfLsa['type']; advertisingRouter: string; seq: number }, length: number, linkStateId = 0): number[] {
  return [...u16(1), ...u16(LSA_TYPES6[h.type]), ...u32(linkStateId), ...ipBytes(h.advertisingRouter), ...u32(h.seq >>> 0), ...u16(0), ...u16(length)];
}

/** IPv6-Präfix in OSPFv3: Länge, Optionen, dann nur so viele 32-Bit-Wörter wie nötig (RFC 5340, A.4.1). */
function prefix6(network: string, length: number): number[] {
  return ip6Bytes(network).slice(0, Math.ceil(length / 32) * 4);
}

/**
 * OSPFv3 (RFC 5340): 16-Byte-Kopf ohne Authentisierung, Prüfsumme über den
 * IPv6-Pseudo-Header (Next Header 89). Netze stehen im Intra-Area-Prefix-LSA.
 */
function ospf3(m: OspfPacket, src: string, dst: string): Part {
  const p = new Part();
  p.u8('ospf.version', 3);
  p.u8('ospf.type', OSPF_TYPES[m.type], `${OSPF_TYPES[m.type]} (${{ hello: 'Hello', dbd: 'Database Description', lsr: 'LS Request', lsu: 'LS Update', lsack: 'LS Acknowledge' }[m.type]})`);
  const lengthAt = p.length;
  p.u16('ospf.length', 0);
  p.ip('ospf.routerId', m.routerId);
  p.ip('ospf.area', `${(m.area >>> 24) & 255}.${(m.area >>> 16) & 255}.${(m.area >>> 8) & 255}.${m.area & 255}`, `${m.area}`);
  const checksumAt = p.length;
  p.u16('ospf.checksum', 0);
  p.u8('ospf.instance', 0);
  p.u8('ospf.reserved', 0);
  const name = (t: OspfLsa['type']) => LSA_NAMES[t];
  if (m.type === 'hello' && m.hello) {
    p.u32('ospf.interfaceId', m.hello.interfaceId ?? 0);
    p.u8('ospf.priority', 1);
    p.field('ospf.options', '0x000013 (R, E, V6)', [0, 0, 0x13]);
    p.u16('ospf.helloInterval', m.hello.helloInterval, `${m.hello.helloInterval} s`);
    p.u16('ospf.deadInterval', m.hello.deadInterval, `${m.hello.deadInterval} s`);
    p.ip('ospf.dr', '0.0.0.0');
    p.ip('ospf.bdr', '0.0.0.0');
    for (const n of m.hello.neighbors) p.ip('ospf.neighbor', n);
  } else if (m.type === 'dbd') {
    p.field('ospf.options', '0x000013 (R, E, V6)', [0, 0, 0, 0x13]);
    p.u16('ospf.mtu', 1500);
    p.u8('ospf.reserved', 0);
    p.u8('ospf.dbdFlags', 0x07, '0x07 (I, M, MS)');
    p.u32('ospf.ddSeq', 1);
    for (const h of m.headers ?? []) p.field('ospf.lsaHeader', `${name(h.type)} ${h.advertisingRouter} seq ${hex(h.seq >>> 0, 8)}`, lsaHeader6(h, 20));
  } else if (m.type === 'lsr') {
    for (const h of m.headers ?? []) p.field('ospf.request', `${name(h.type)} ${h.advertisingRouter}`, [0, 0, ...u16(LSA_TYPES6[h.type]), ...u32(0), ...ipBytes(h.advertisingRouter)]);
  } else if (m.type === 'lsu') {
    const encoded: { label: string; bytes: number[] }[] = [];
    for (const lsa of m.lsas ?? []) {
      if (lsa.type === 'router') {
        // Verbindung Typ 1 (Punkt-zu-Punkt): Metrik, eigene und fremde Interface-ID, Router-ID des Nachbarn.
        const links = lsa.links.filter((l) => l.kind === 'p2p').flatMap((l) => [1, 0, ...u16(l.cost), ...u32(Number(l.data) || 0), ...u32(0), ...ipBytes(l.id)]);
        const body = [0, 0, 0, 0x13, ...links];
        encoded.push({ label: `Router-LSA ${lsa.advertisingRouter}: ${lsa.links.map((l) => `→${l.id} (${l.cost})`).join(', ') || '–'}`, bytes: [...lsaHeader6(lsa, 20 + body.length), ...body] });
      } else if (lsa.type === 'intraAreaPrefix') {
        const prefixes = lsa.links.flatMap((l) => {
          const length = Number(l.data);
          return [length, 0, ...u16(l.cost), ...prefix6(l.id, length)];
        });
        const body = [...u16(lsa.links.length), ...u16(LSA_TYPES6.router), ...u32(0), ...ipBytes(lsa.advertisingRouter), ...prefixes];
        encoded.push({ label: `Intra-Area-Prefix-LSA ${lsa.advertisingRouter}: ${lsa.links.map((l) => `${l.id}/${l.data} (${l.cost})`).join(', ')}`, bytes: [...lsaHeader6(lsa, 20 + body.length), ...body] });
      } else {
        lsa.links.forEach((l, i) => {
          const length = Number(l.data);
          const body = [0x04, (l.cost >> 16) & 255, (l.cost >> 8) & 255, l.cost & 255, length, 0, ...u16(0), ...prefix6(l.id, length)];
          encoded.push({ label: `AS-External-LSA ${l.id}/${l.data} E2 ${l.cost}`, bytes: [...lsaHeader6(lsa, 20 + body.length, i), ...body] });
        });
      }
    }
    p.u32('ospf.lsaCount', encoded.length);
    for (const e of encoded) p.field('ospf.lsa', e.label, e.bytes);
  } else if (m.type === 'lsack') {
    for (const h of m.headers ?? []) p.field('ospf.lsaHeader', `${name(h.type)} ${h.advertisingRouter} seq ${hex(h.seq >>> 0, 8)}`, lsaHeader6(h, 20));
  }
  p.patch(lengthAt, u16(p.length));
  p.fields.find((f) => f.key === 'ospf.length')!.value = String(p.length);
  const sum = internetChecksum([...pseudoHeader6(src, dst, 89, p.length), ...p.bytes]);
  p.patch(checksumAt, u16(sum));
  p.fields.find((f) => f.key === 'ospf.checksum')!.value = hex(sum, 4);
  p.close(3, 'OSPFv3', 0, { note: 'note.ospf' });
  return p;
}

function ospf(m: OspfPacket): Part {
  const p = new Part();
  p.u8('ospf.version', 2);
  p.u8('ospf.type', OSPF_TYPES[m.type], `${OSPF_TYPES[m.type]} (${{ hello: 'Hello', dbd: 'Database Description', lsr: 'LS Request', lsu: 'LS Update', lsack: 'LS Acknowledge' }[m.type]})`);
  const lengthAt = p.length;
  p.u16('ospf.length', 0);
  p.ip('ospf.routerId', m.routerId);
  p.ip('ospf.area', `${(m.area >>> 24) & 255}.${(m.area >>> 16) & 255}.${(m.area >>> 8) & 255}.${m.area & 255}`, `${m.area}`);
  const checksumAt = p.length;
  p.u16('ospf.checksum', 0);
  p.u16('ospf.auType', 0, '0 (Null)');
  p.field('ospf.auth', '', new Array(8).fill(0));
  if (m.type === 'hello' && m.hello) {
    p.ip('ospf.mask', m.hello.mask);
    p.u16('ospf.helloInterval', m.hello.helloInterval, `${m.hello.helloInterval} s`);
    p.u8('ospf.options', 0x02, '0x02 (E)');
    p.u8('ospf.priority', 1);
    p.u32('ospf.deadInterval', m.hello.deadInterval, `${m.hello.deadInterval} s`);
    p.ip('ospf.dr', m.hello.dr ?? '0.0.0.0');
    p.ip('ospf.bdr', '0.0.0.0');
    for (const n of m.hello.neighbors) p.ip('ospf.neighbor', n);
  } else if (m.type === 'dbd') {
    p.u16('ospf.mtu', 1500);
    p.u8('ospf.options', 0x02, '0x02 (E)');
    p.u8('ospf.dbdFlags', 0x07, '0x07 (I, M, MS)');
    p.u32('ospf.ddSeq', 1);
    for (const h of m.headers ?? []) p.field('ospf.lsaHeader', `${LSA_NAMES[h.type]} ${h.advertisingRouter} seq ${hex(h.seq >>> 0, 8)}`, lsaHeader(h, 20));
  } else if (m.type === 'lsr') {
    for (const h of m.headers ?? []) p.field('ospf.request', `${h.type} ${h.advertisingRouter}`, [...u32(LSA_TYPES[h.type]), ...ipBytes(h.advertisingRouter), ...ipBytes(h.advertisingRouter)]);
  } else if (m.type === 'lsu') {
    const lsas = m.lsas ?? [];
    const encoded: { label: string; bytes: number[] }[] = [];
    for (const lsa of lsas) {
      if (lsa.type === 'router') {
        const links = lsa.links.flatMap((l) => [...ipBytes(l.id), ...ipBytes(l.data), l.kind === 'p2p' ? 1 : 3, 0, ...u16(l.cost)]);
        const body = [0, 0, ...u16(lsa.links.length), ...links];
        encoded.push({ label: `Router-LSA ${lsa.advertisingRouter}: ${lsa.links.map((l) => (l.kind === 'p2p' ? `→${l.id} (${l.cost})` : `${l.id}/${l.data} (${l.cost})`)).join(', ')}`, bytes: [...lsaHeader(lsa, 20 + body.length), ...body] });
      } else {
        for (const l of lsa.links) {
          const body = [...ipBytes(l.data), 0x80, 0, ...u16(l.cost), 0, 0, 0, 0, 0, 0, 0, 0];
          encoded.push({ label: `AS-External-LSA ${l.id}/${l.data} E2 ${l.cost}`, bytes: [...lsaHeader(lsa, 20 + body.length, l.id), ...body] });
        }
      }
    }
    p.u32('ospf.lsaCount', encoded.length);
    for (const e of encoded) p.field('ospf.lsa', e.label, e.bytes);
  } else if (m.type === 'lsack') {
    for (const h of m.headers ?? []) p.field('ospf.lsaHeader', `${h.type} ${h.advertisingRouter} seq ${hex(h.seq >>> 0, 8)}`, lsaHeader(h, 20));
  }
  p.patch(lengthAt, u16(p.length));
  p.fields.find((f) => f.key === 'ospf.length')!.value = String(p.length);
  // Prüfsumme über das ganze Paket ohne die 8 Bytes Authentisierung.
  const sum = internetChecksum([...p.bytes.slice(0, 16), ...p.bytes.slice(24)]);
  p.patch(checksumAt, u16(sum));
  p.fields.find((f) => f.key === 'ospf.checksum')!.value = hex(sum, 4);
  p.close(3, 'OSPFv2', 0, { note: 'note.ospf' });
  return p;
}

function ipv4Header(packet: Ipv4Packet, payloadLength: number, protocol: number, df = false): number[] {
  const header = [0x45, ((packet.dscp ?? 0) & 63) << 2, ...u16(20 + payloadLength), ...u16(packet.id & 0xffff), ...u16(df ? 0x4000 : 0), packet.ttl & 0xff, protocol, 0, 0, ...ipBytes(packet.src), ...ipBytes(packet.dst)];
  const sum = internetChecksum(header);
  header[10] = sum >> 8;
  header[11] = sum & 0xff;
  return header;
}

// --- IPsec: IKEv2 und ESP ---------------------------------------------------------

/** Pseudozufällige Bytes aus einem Startwert (LCG); für Schlüsselmaterial und Verwürfelung in der Simulation. */
function stream(seed: number, length: number): number[] {
  let x = seed >>> 0 || 1;
  return Array.from({ length }, () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x >>> 24;
  });
}

/** Generischer IKEv2-Payload-Kopf: nächster Payload, Flags, Länge (RFC 7296, 3.2). */
function ikePayload(p: Part, key: string, next: number, data: number[], shown: string) {
  p.field(key, shown, [next, 0, ...u16(4 + data.length), ...data]);
}

/** IKEv2 (RFC 7296): Kopf mit SPIs, Austauschtyp, Flags; IKE_AUTH ist verschlüsselt (SK-Payload). */
/**
 * WireGuard (eigene Spezifikation, kein RFC): Nachrichtentyp, Sender-Index und – beim Datenpaket –
 * die (angedeutet verschlüsselte) Nutzlast. Hier stark vereinfacht, ohne echte Kryptografie.
 */
function wg(m: WireguardMessage): Part {
  const p = new Part();
  const typeByte = m.type === 'handshakeInit' ? 1 : m.type === 'handshakeResponse' ? 2 : m.type === 'reject' ? 3 : 4;
  const label = m.type === 'handshakeInit' ? '1 (Handshake Initiation)' : m.type === 'handshakeResponse' ? '2 (Handshake Response)' : m.type === 'reject' ? '3 (Cookie Reply)' : '4 (Transport Data)';
  const senderIdx = (utf8(m.sender).reduce((a, b) => (a + Math.imul(a, 31) + b) >>> 0, 7) >>> 0);
  p.u8('wg.type', typeByte, label);
  p.field('wg.reserved', '0', [0, 0, 0]);
  p.u32('wg.sender', senderIdx, m.sender ? `Schlüssel ${m.sender.slice(0, 8)}…` : '');
  if (m.type === 'data' && m.inner) {
    const plain = utf8(`${m.inner.src}>${m.inner.dst}`);
    const key = stream(senderIdx, plain.length);
    const secret = plain.map((b, i) => b ^ key[i]!);
    p.field('wg.counter', '0', [...u32(0), ...u32(0)]);
    p.field('wg.packet', 'verschlüsselt (inneres IP-Paket)', secret);
  } else {
    p.field('wg.ephemeral', '32 Bytes', stream(senderIdx ^ 0x1234, 32));
    p.field('wg.mac1', '16 Bytes', stream(senderIdx ^ 0x5678, 16));
  }
  p.close(7, 'WireGuard', 0);
  return p;
}

function ike(m: IkeMessage): Part {
  const p = new Part();
  const init = m.exchange === 'IKE_SA_INIT';
  // I-Flag: Nachricht vom ursprünglichen Initiator; R-Flag: Antwort.
  const flags = (m.response ? 0x20 : 0x08);
  const body = new Part();
  if (init) {
    ikePayload(body, 'ike.sa', 34, utf8('ENCR_AES_GCM_16(256) PRF_HMAC_SHA2_256 ECP_256'), 'AES-GCM-256, SHA-256, DH-Gruppe 19');
    ikePayload(body, 'ike.ke', 40, [0, 19, 0, 0, ...stream(m.ispi ^ m.rspi ^ (m.response ? 0x5a : 0xa5), 64)], 'DH-Gruppe 19, 64 Bytes');
    ikePayload(body, 'ike.nonce', 0, stream((m.response ? m.rspi : m.ispi) * 31, 32), '32 Bytes');
  } else {
    const content = `${m.proof ?? ''}|${m.tsi ?? ''}|${m.tsr ?? ''}|${m.notify ?? ''}`;
    const plain = utf8(content);
    const secret = plain.map((b, i) => b ^ stream(m.ispi + m.rspi, plain.length)[i]!);
    ikePayload(body, 'ike.sk', 0, [...stream(m.msgId + 7, 16), ...secret, ...stream(m.rspi, 16)], m.notify ? `verschlüsselt (Notify ${m.notify})` : 'verschlüsselt (IDi/IDr, AUTH, SA, TSi, TSr)');
  }
  p.field('ike.ispi', hex(m.ispi, 16), [0, 0, 0, 0, ...u32(m.ispi)]);
  p.field('ike.rspi', hex(m.rspi, 16), [0, 0, 0, 0, ...u32(m.rspi)]);
  p.u8('ike.nextPayload', init ? 33 : 46, init ? '33 (SA)' : '46 (Encrypted and Authenticated)');
  p.u8('ike.version', 0x20, '2.0');
  p.u8('ike.exchange', init ? 34 : 35, init ? '34 (IKE_SA_INIT)' : '35 (IKE_AUTH)');
  p.u8('ike.flags', flags, m.response ? '0x20 (Response)' : '0x08 (Initiator)');
  p.u32('ike.msgId', m.msgId);
  p.u32('ike.length', 28 + body.length);
  p.append(body);
  p.close(7, 'IKEv2', 0, { note: 'note.ike' });
  return p;
}

/**
 * ESP (RFC 4303): SPI, Sequenznummer, verschlüsselte Nutzlast (inneres
 * IPv4-Paket mit Trailer) und Prüfwert (ICV). Die Verschlüsselung ist nur
 * angedeutet: Die Bytes werden mit einem Schlüsselstrom verwürfelt.
 */
function esp(m: EspPacket): Part {
  const p = new Part();
  p.u32('esp.spi', m.spi, hex(m.spi, 8));
  p.u32('esp.seq', m.seq);
  const inner = ipv4(m.inner).bytes;
  // Trailer: Auffüllen auf 4 Bytes, Länge der Auffüllung, Next Header 4 (IPv4, Tunnelmodus).
  const padLength = (4 - ((inner.length + 2) % 4)) % 4;
  const plain = [...inner, ...Array.from({ length: padLength }, (_, i) => i + 1), padLength, 4];
  const key = stream(m.keyHash ^ m.seq, plain.length);
  p.field('esp.encrypted', `${plain.length} Bytes (verschlüsselt)`, plain.map((b, i) => b ^ key[i]!));
  p.field('esp.icv', '16 Bytes', stream(m.keyHash + m.seq * 2654435761, 16));
  p.close(3, 'ESP (IPsec)', 0, { note: 'note.esp' });
  return p;
}

/**
 * VRRPv3 (RFC 9568, 5.1): Version 3 und Typ 1 (Advertisement), VRID, Priorität, Anzahl Adressen,
 * Max Adver Int (12 Bit, Hundertstelsekunden), Prüfsumme über Pseudo-Header (Protokoll 112) und Nachricht.
 */
function vrrp(m: VrrpPacket, src: string, dst: string): Part {
  const p = new Part();
  p.u8('vrrp.versionType', 0x31, '3, 1 (Advertisement)');
  p.u8('vrrp.vrid', m.vrid);
  p.u8('vrrp.priority', m.priority, m.priority === 255 ? '255 (Besitzer der Adresse)' : m.priority === 0 ? '0 (Master tritt zurück)' : m.priority);
  p.u8('vrrp.count', m.addresses.length);
  p.u16('vrrp.interval', m.interval & 0x0fff, `${m.interval} (${m.interval / 100} s)`);
  const checksumAt = p.length;
  p.u16('vrrp.checksum', 0);
  for (const a of m.addresses) p.ip('vrrp.address', a);
  const sum = internetChecksum([...pseudoHeader(src, dst, 112, p.length), ...p.bytes]);
  p.patch(checksumAt, u16(sum));
  p.fields.find((f) => f.key === 'vrrp.checksum')!.value = hex(sum, 4);
  p.close(3, 'VRRP', 0, { note: 'note.vrrp' });
  return p;
}

function ipv4(packet: Ipv4Packet): Part {
  const inner = packet.payload;
  const payload =
    inner.kind === 'icmp' ? icmp(inner) : inner.kind === 'udp' ? udp(inner, packet.src, packet.dst) : inner.kind === 'tcp' ? tcp(inner, packet.src, packet.dst) : inner.kind === 'esp' ? esp(inner) : inner.kind === 'vrrp' ? vrrp(inner, packet.src, packet.dst) : ospf(inner);
  const protocol = inner.kind === 'icmp' ? 1 : inner.kind === 'udp' ? 17 : inner.kind === 'tcp' ? 6 : inner.kind === 'esp' ? 50 : inner.kind === 'vrrp' ? 112 : 89;
  const df = inner.kind === 'tcp';
  const header = ipv4Header(packet, payload.length, protocol, df);
  const p = new Part();
  p.field('ip.versionIhl', '4, 20 Bytes', [header[0]!]);
  p.field('ip.dscp', `${hex(packet.dscp ?? 0, 2)} (${dscpName(packet.dscp ?? 0)})`, [header[1]!]);
  p.field('ip.totalLength', 20 + payload.length, header.slice(2, 4));
  p.field('ip.id', hex(packet.id & 0xffff, 4), header.slice(4, 6));
  p.field('ip.flags', df ? "0x4000 (Don't Fragment)" : '0x0000', header.slice(6, 8));
  p.field('ip.ttl', packet.ttl, [header[8]!]);
  p.field('ip.protocol', `${protocol} (${{ 1: 'ICMP', 6: 'TCP', 17: 'UDP', 50: 'ESP', 89: 'OSPF', 112: 'VRRP' }[protocol]})`, [header[9]!]);
  p.field('ip.checksum', hex((header[10]! << 8) | header[11]!, 4), header.slice(10, 12));
  p.field('ip.src', packet.src, header.slice(12, 16));
  p.field('ip.dst', packet.dst, header.slice(16, 20));
  p.append(payload);
  p.close(3, 'IPv4', 0);
  return p;
}

function arp(a: ArpPacket): Part {
  const p = new Part();
  p.u16('arp.htype', 1, '1 (Ethernet)');
  p.u16('arp.ptype', 0x0800, '0x0800 (IPv4)');
  p.u8('arp.hlen', 6);
  p.u8('arp.plen', 4);
  p.u16('arp.op', a.op === 'request' ? 1 : 2, a.op === 'request' ? '1 (Request)' : '2 (Reply)');
  p.mac('arp.sha', a.senderMac);
  p.ip('arp.spa', a.senderIp);
  p.mac('arp.tha', a.targetMac);
  p.ip('arp.tpa', a.targetIp);
  // ARP liegt zwischen Schicht 2 und 3; Analysatoren ordnen es meist Schicht 2 zu.
  p.close(2, 'ARP', 0, { note: 'note.arp' });
  return p;
}

function stp(b: StpBpdu): Part {
  const p = new Part();
  const bridge = (id: string) => {
    const [prio = '32768', mac = ''] = id.split('.');
    return [...u16(Number(prio)), ...macOrZero(mac)];
  };
  p.field('stp.llc', 'DSAP 0x42, SSAP 0x42, UI', [0x42, 0x42, 0x03]);
  p.u16('stp.protocol', 0, '0 (Spanning Tree)');
  const rstp = b.version === 2;
  p.u8('stp.version', rstp ? 2 : 0, rstp ? '2 (RSTP, IEEE 802.1Q)' : '0 (STP, IEEE 802.1D)');
  p.u8('stp.type', rstp ? 2 : 0, rstp ? '0x02 (Rapid/Multiple Spanning Tree)' : '0x00 (Configuration)');
  // RST BPDU (IEEE 802.1Q, 14.2.1): Bit 0 TC, 1 Proposal, 2–3 Rolle, 4 Learning, 5 Forwarding, 6 Agreement.
  const f = b.flags ?? {};
  const role = { alternate: 1, root: 2, designated: 3 }[f.role ?? 'designated'];
  const flags = rstp ? (f.tc ? 1 : 0) | (f.proposal ? 2 : 0) | (role << 2) | (f.learning ? 16 : 0) | (f.forwarding ? 32 : 0) | (f.agreement ? 64 : 0) : 0;
  const names = rstp ? [f.tc && 'TC', f.proposal && 'Proposal', `${f.role ?? 'designated'}`, f.learning && 'Learning', f.forwarding && 'Forwarding', f.agreement && 'Agreement'].filter(Boolean).join(', ') : '';
  p.u8('stp.flags', flags, rstp ? `${hex(flags, 2)} (${names})` : 0);
  p.field('stp.rootId', b.rootId, bridge(b.rootId));
  p.u32('stp.rootCost', b.cost);
  p.field('stp.bridgeId', b.bridgeId, bridge(b.bridgeId));
  p.u16('stp.portId', 0x8000 + b.portId + 1, hex(0x8000 + b.portId + 1, 4));
  p.u16('stp.messageAge', 0, '0 s');
  p.u16('stp.maxAge', 20 * 256, '20 s');
  p.u16('stp.helloTime', 2 * 256, '2 s');
  p.u16('stp.forwardDelay', 15 * 256, '15 s');
  if (rstp) p.u8('stp.version1Length', 0);
  p.close(2, rstp ? 'RSTP' : 'STP', 0, { note: rstp ? 'note.rstp' : 'note.stp' });
  return p;
}

/** VXLAN-Kopf (RFC 7348): Flags (I = VNI gültig), VNI, danach der innere Ethernet-Rahmen. */
function vxlan(m: VxlanMessage): Part {
  const p = new Part();
  p.u8('vxlan.flags', 0x08, '0x08 (I: VNI gültig)');
  p.field('vxlan.reserved1', '0', [0, 0, 0]);
  p.field('vxlan.vni', String(m.vni), [(m.vni >> 16) & 0xff, (m.vni >> 8) & 0xff, m.vni & 0xff]);
  p.u8('vxlan.reserved2', 0);
  p.close(4, 'VXLAN', 0, { note: 'note.vxlan' });
  const { part, etherType } = payloadPart(m.frame);
  p.append(ethernet(m.frame, part, etherType));
  return p;
}

/** LACPDU nach IEEE 802.1AX (Slow Protocols, Subtyp 1), 110 Bytes. */
function lacp(l: LacpPdu): Part {
  const p = new Part();
  const info = (prefix: string, system: string, key: number, port: number, state: number) => {
    p.u8(`lacp.${prefix}Type`, prefix === 'actor' ? 1 : 2);
    p.u8(`lacp.${prefix}Length`, 20);
    p.u16(`lacp.${prefix}SystemPriority`, 32768);
    p.mac(`lacp.${prefix}System`, system);
    p.u16(`lacp.${prefix}Key`, key);
    p.u16(`lacp.${prefix}PortPriority`, 32768);
    p.u16(`lacp.${prefix}Port`, port);
    p.u8(`lacp.${prefix}State`, state, `${hex(state, 2)} (${LACP_STATE.filter((_, i) => state & (1 << i)).join(', ') || '–'})`);
    p.field(`lacp.${prefix}Reserved`, '0', [0, 0, 0]);
  };
  p.u8('lacp.subtype', 1, '1 (LACP)');
  p.u8('lacp.version', 1);
  info('actor', l.actorSystem, l.actorKey, l.actorPort, l.actorState);
  info('partner', l.partnerSystem, l.partnerKey, l.partnerPort, l.partnerState);
  p.u8('lacp.collectorType', 3);
  p.u8('lacp.collectorLength', 16);
  p.u16('lacp.collectorMaxDelay', 0);
  p.field('lacp.collectorReserved', '0', Array(12).fill(0));
  p.u8('lacp.terminatorType', 0);
  p.u8('lacp.terminatorLength', 0);
  p.field('lacp.reserved', '0', Array(50).fill(0));
  p.close(2, 'LACP', 0, { note: 'note.lacp' });
  return p;
}

/**
 * LLDPDU nach IEEE 802.1AB: TLVs mit 7 Bit Typ und 9 Bit Länge. Chassis-ID (MAC), Port-ID
 * (Name), TTL, Systemname; LLDP-MED (ANSI/TIA-1057, OUI 00-12-BB): Fähigkeiten und Network
 * Policy für Sprache (Voice-VLAN mit Tag, Priorität, DSCP); am Ende das End-TLV.
 */
function lldp(l: LldpPdu): Part {
  const p = new Part();
  const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0) & 0x7f);
  const head = (key: string, type: number, length: number, shown: string) => p.u16(key, (type << 9) | (length & 0x1ff), shown);
  const port = ascii(l.port).slice(0, 255);
  const system = ascii(l.system).slice(0, 255);
  head('lldp.chassisTlv', 1, 7, 'Chassis ID, 7 Bytes');
  p.u8('lldp.chassisSubtype', 4, '4 (MAC-Adresse)');
  p.mac('lldp.chassisId', l.chassis);
  head('lldp.portTlv', 2, port.length + 1, `Port ID, ${port.length + 1} Bytes`);
  p.u8('lldp.portSubtype', 5, '5 (Interface-Name)');
  p.field('lldp.portId', l.port, port);
  head('lldp.ttlTlv', 3, 2, 'Time To Live, 2 Bytes');
  p.u16('lldp.ttl', l.ttl, `${l.ttl} s`);
  head('lldp.systemTlv', 5, system.length, `System Name, ${system.length} Bytes`);
  p.field('lldp.systemName', l.system, system);
  if (l.voice) {
    const { vlan, priority, dscp } = l.voice;
    head('lldp.medCapTlv', 127, 7, 'LLDP-MED Capabilities, 7 Bytes');
    p.field('lldp.medOui', '00-12-BB (TIA)', [0x00, 0x12, 0xbb]);
    p.u8('lldp.medSubtype', 1, '1 (Capabilities)');
    p.u16('lldp.medCapabilities', 0x0003, '0x0003 (Capabilities, Network Policy)');
    p.u8('lldp.medDeviceType', 4, '4 (Network Connectivity)');
    head('lldp.policyTlv', 127, 8, 'LLDP-MED Network Policy, 8 Bytes');
    p.field('lldp.policyOui', '00-12-BB (TIA)', [0x00, 0x12, 0xbb]);
    p.u8('lldp.policySubtype', 2, '2 (Network Policy)');
    p.u8('lldp.policyApp', 1, '1 (Voice)');
    // U = 0 (Policy bekannt), T = 1 (mit Tag), X = 0, VLAN (12 Bit), Priorität (3 Bit), DSCP (6 Bit).
    const bits = (1 << 22) | ((vlan & 0xfff) << 9) | ((priority & 7) << 6) | (dscp & 0x3f);
    p.field('lldp.policy', `VLAN ${vlan}, mit Tag, Priorität ${priority}, DSCP ${dscp}`, [(bits >> 16) & 0xff, (bits >> 8) & 0xff, bits & 0xff]);
  }
  head('lldp.endTlv', 0, 0, 'End of LLDPDU');
  p.close(2, 'LLDP', 0, { note: 'note.lldp' });
  return p;
}

const LACP_STATE = ['Activity', 'Timeout', 'Aggregation', 'Synchronization', 'Collecting', 'Distributing', 'Defaulted', 'Expired'];

function macOrZero(mac: string): number[] {
  const parts = mac.split(':').map((h) => parseInt(h, 16));
  return parts.length === 6 && parts.every((n) => Number.isFinite(n)) ? parts : [0, 0, 0, 0, 0, 0];
}

// --- Schicht 2 ------------------------------------------------------------------

const PPP_CODES: Record<PppControl['code'], number> = { configureRequest: 1, configureAck: 2, terminateRequest: 5, terminateAck: 6, echoRequest: 9, echoReply: 10, configureNak: 3 };

function pppControl(c: PppControl): Part {
  const p = new Part();
  p.u8('ppp.code', PPP_CODES[c.code], `${PPP_CODES[c.code]} (${c.code})`);
  p.u8('ppp.id', c.id);
  const option = c.protocol === 'lcp' && c.magic !== undefined ? [5, 6, ...u32(c.magic)] : c.protocol === 'ipcp' && c.ip ? [3, 6, ...ipBytes(c.ip)] : [];
  p.u16('ppp.length', 4 + option.length);
  if (option.length) p.field(c.protocol === 'lcp' ? 'ppp.magic' : 'ppp.ipAddress', c.protocol === 'lcp' ? hex(c.magic!, 8) : c.ip!, option);
  p.close(2, c.protocol === 'lcp' ? 'PPP LCP' : 'PPP IPCP', 0);
  return p;
}

const EAPOL_TYPE = { eap: 0, start: 1, logoff: 2 } as const;

/** EAPOL-Rahmen (IEEE 802.1X): Version, Typ, Länge und bei «EAP-Packet» das eingebettete EAP-Paket. */
function eapol(e: EapolPdu): Part {
  const p = new Part();
  const eap = e.type === 'eap' && e.eap ? eapBytes(e.eap) : [];
  p.u8('eapol.version', 2, '2 (802.1X-2004)');
  p.u8('eapol.type', EAPOL_TYPE[e.type], `${EAPOL_TYPE[e.type]} (${e.type === 'eap' ? 'EAP-Packet' : e.type === 'start' ? 'EAPOL-Start' : 'EAPOL-Logoff'})`);
  p.u16('eapol.length', eap.length);
  if (eap.length && e.eap) p.field('eapol.eap', eapLabel(e.eap), eap);
  p.close(2, 'EAPOL', 0x888e, {});
  return p;
}

/** Innerer Teil eines Rahmens (alles oberhalb von Ethernet/HDLC/PPP). */
function payloadPart(frame: EthernetFrame): { part: Part; etherType: number; pppProtocol: number } {
  const p = frame.payload;
  if (p.kind === 'arp') return { part: arp(p), etherType: 0x0806, pppProtocol: 0 };
  if (p.kind === 'ipv4') return { part: ipv4(p), etherType: 0x0800, pppProtocol: 0x0021 };
  if (p.kind === 'ipv6') return { part: ipv6(p), etherType: 0x86dd, pppProtocol: 0x0057 };
  if (p.kind === 'stp') return { part: stp(p), etherType: 0, pppProtocol: 0 };
  if (p.kind === 'lacp') return { part: lacp(p), etherType: 0x8809, pppProtocol: 0 };
  if (p.kind === 'lldp') return { part: lldp(p), etherType: 0x88cc, pppProtocol: 0 };
  if (p.kind === 'ppp') return { part: pppControl(p), etherType: 0, pppProtocol: p.protocol === 'lcp' ? 0xc021 : 0x8021 };
  if (p.kind === 'eapol') return { part: eapol(p), etherType: 0x888e, pppProtocol: 0 };
  return { part: new Part(), etherType: 0, pppProtocol: 0 };
}

function ethernet(frame: EthernetFrame, inner: Part, etherType: number, header = 'Ethernet II'): Part {
  const p = new Part();
  p.mac('eth.dst', frame.dst, frame.dst === BROADCAST_MAC ? `${frame.dst} (Broadcast)` : frame.dst.startsWith('01:') ? `${frame.dst} (Multicast)` : frame.dst);
  p.mac('eth.src', frame.src);
  if (frame.vlan !== undefined) {
    p.u16('eth.tpid', 0x8100, '0x8100 (802.1Q)');
    const pcp = (frame.pcp ?? 0) & 7;
    p.u16('eth.tci', (pcp << 13) | (frame.vlan & 0xfff), `PCP ${pcp}, VLAN ${frame.vlan}`);
  }
  if (etherType) p.u16('eth.type', etherType, `${hex(etherType, 4)} (${{ 0x0800: 'IPv4', 0x86dd: 'IPv6', 0x0806: 'ARP', 0x8863: 'PPPoE Discovery', 0x8864: 'PPPoE Session', 0x888e: '802.1X', 0x8809: 'Slow Protocols', 0x88cc: 'LLDP' }[etherType] ?? ''})`);
  else p.u16('eth.length', inner.length, `${inner.length} (IEEE 802.3)`);
  p.append(inner);
  // Mindestlänge 64 Byte mit FCS: kürzere Rahmen füllt der Sender mit Nullen auf (IEEE 802.3, 3.2.8).
  if (p.length < 60) p.field('eth.padding', `${60 - p.length} × 0x00`, new Array(60 - p.length).fill(0));
  fcs32(p, 'eth.fcs');
  p.close(2, frame.vlan !== undefined ? `${header} + 802.1Q` : header, 0, { note: 'note.ethernet' });
  return p;
}

/** Rahmenprüfsumme CRC-32 über alle bisherigen Bytes anhängen (Ethernet, WLAN). */
function fcs32(p: Part, key: string) {
  const crc = crc32(p.bytes);
  p.field(key, `${hex(crc, 8)} (CRC-32)`, le(crc, 4));
}

// --- Steuermeldungen der Zugangstechniken und WLAN ---------------------------------

const DOCSIS_TYPES: Record<string, number> = { 'RNG-REQ': 4, 'RNG-RSP': 5, 'REG-ACK': 8, MDD: 33, UCD: 35, 'REG-REQ-MP': 44, 'REG-RSP-MP': 45 };
const PPPOE_CODES: Record<string, number> = { PADI: 0x09, PADO: 0x07, PADR: 0x19, PADS: 0x65 };
const SUBTYPES: Record<string, number> = { 'Association Request': 0, 'Association Response': 1, 'Reassociation Request': 2, 'Reassociation Response': 3, 'Probe Request': 4, 'Probe Response': 5, Authentication: 11 };

function tlvs(fields: Record<string, string | number> | undefined): Part {
  const p = new Part();
  let type = 1;
  for (const [key, value] of Object.entries(fields ?? {})) {
    const data = utf8(String(value));
    p.field(`link.${key}`, String(value), [type++, data.length & 0xff, ...data]);
  }
  return p;
}

function ie(id: number, data: number[]) {
  return [id, data.length, ...data];
}

function wlan80211(frame: EthernetFrame, c: LinkControl, from: string): { part: Part; linkType: number } {
  const p = new Part();
  const eapol = c.message.startsWith('EAPOL');
  const subtype = SUBTYPES[c.message] ?? 0;
  const fc = eapol ? 0x08 : subtype << 4;
  p.field('wlan.fc', eapol ? 'Data' : `Management, ${c.message}`, [fc, eapol ? (frame.dst === from ? 0x02 : 0x01) : 0]);
  p.le16('wlan.duration', 0x013a, '314 µs');
  p.mac('wlan.addr1', frame.dst || 'FF:FF:FF:FF:FF:FF');
  p.mac('wlan.addr2', frame.src);
  p.mac('wlan.bssid', c.fields?.bssid ? String(c.fields.bssid) : frame.dst || frame.src);
  p.le16('wlan.seq', 0x0010);
  const ssid = utf8(String(c.fields?.ssid ?? ''));
  const rates = ie(1, [0x8c, 0x12, 0x98, 0x24, 0xb0, 0x48, 0x60, 0x6c]);
  const rsn = ie(48, [1, 0, 0x00, 0x0f, 0xac, 4, 1, 0, 0x00, 0x0f, 0xac, 4, 1, 0, 0x00, 0x0f, 0xac, 2, 0, 0]);
  const secured = c.fields?.security !== 'open';
  if (eapol) {
    const n = Number(c.message.slice(-3, -2));
    const info = [0x008a, 0x010a, 0x13ca, 0x030a][n - 1] ?? 0;
    const key = [2, ...u16(info), ...u16(16), ...u32(0), ...u32(n), ...new Array(32).fill(n === 1 || n === 3 ? 0x5a : n === 2 ? 0x3c : 0), ...new Array(16).fill(0), ...new Array(8).fill(0), ...new Array(8).fill(0), ...new Array(16).fill(n > 1 ? 0x77 : 0), ...u16(0)];
    p.field('wlan.llc', 'SNAP, 802.1X (0x888e)', [0xaa, 0xaa, 0x03, 0, 0, 0, 0x88, 0x8e]);
    p.field('wlan.eapol', `${c.message} (WPA2 4-Way-Handshake)`, [2, 3, ...u16(key.length), ...key]);
  } else if (c.message === 'Authentication') {
    p.le16('wlan.authAlgorithm', 0, '0 (Open System)');
    p.le16('wlan.authSeq', Number(c.fields?.seq ?? 1));
    p.le16('wlan.status', 0, '0 (Successful)');
  } else if (c.message.endsWith('Response') && c.message.includes('ssociation')) {
    p.le16('wlan.capability', secured ? 0x0011 : 0x0001);
    p.le16('wlan.status', 0, '0 (Successful)');
    p.le16('wlan.aid', 0xc001, '1');
    p.field('wlan.rates', '6, 9, 12, 18, 24, 36, 48, 54 Mbit/s', rates);
  } else {
    if (c.message === 'Probe Response') {
      p.field('wlan.timestamp', '', new Array(8).fill(0));
      p.le16('wlan.beaconInterval', 100, '100 TU (102.4 ms)');
      p.le16('wlan.capability', secured ? 0x0011 : 0x0001, secured ? '0x0011 (ESS, Privacy)' : '0x0001 (ESS)');
    }
    if (c.message.endsWith('ssociation Request')) {
      p.le16('wlan.capability', 0x0011);
      p.le16('wlan.listenInterval', 10);
      if (c.message.startsWith('Reassociation')) p.mac('wlan.currentAp', frame.dst);
    }
    p.field('wlan.ssid', String(c.fields?.ssid ?? ''), ie(0, ssid));
    p.field('wlan.rates', '6, 9, 12, 18, 24, 36, 48, 54 Mbit/s', rates);
    if (c.message === 'Probe Response' && secured) p.field('wlan.rsn', 'WPA2, CCMP, PSK', rsn);
  }
  fcs32(p, 'wlan.fcs');
  p.close(2, eapol ? 'IEEE 802.11 + EAPOL' : 'IEEE 802.11', 0, { note: 'note.wlan' });
  return { part: p, linkType: LINKTYPE.ieee80211 };
}

/**
 * DHCP und TFTP des Kabelmodems (DOCSIS-Provisionierung): Anwendungsdaten in
 * UDP und IPv4, in einem Ethernet-Rahmen, der als DOCSIS-Datenrahmen läuft.
 * Adressen wie im Ablauf (access.ts): Modem 10.200.0.17, Provisionierungsserver 10.200.0.1.
 */
function docsisProvisioning(frame: EthernetFrame, c: LinkControl): { part: Part; linkType: number | null } {
  const tftp = c.message.startsWith('TFTP');
  const fromModem = /DISCOVER|REQUEST|RRQ/.test(c.message);
  const app = tlvs(c.fields);
  app.close(7, tftp ? `TFTP ${c.message.slice(5)}` : `DHCP ${c.message.replace(' (CM)', '')} (Kabelmodem)`, 0, { note: 'note.docsis' });
  const [srcPort, dstPort] = tftp ? (fromModem ? [49152, 69] : [69, 49152]) : fromModem ? [68, 67] : [67, 68];
  const [src, dst] = tftp
    ? fromModem ? ['10.200.0.17', '10.200.0.1'] : ['10.200.0.1', '10.200.0.17']
    : fromModem ? ['0.0.0.0', '255.255.255.255'] : ['10.200.0.1', '255.255.255.255'];
  const u = new Part();
  u.u16('udp.srcPort', srcPort, portName(srcPort));
  u.u16('udp.dstPort', dstPort, portName(dstPort));
  u.u16('udp.length', 8 + app.length);
  u.u16('udp.checksum', 0, '0x0000 (none)');
  u.append(app);
  u.close(4, 'UDP', 0);
  const header = ipv4Header({ src, dst, ttl: 64, id: 0 } as Ipv4Packet, u.length, 17);
  const ip = new Part();
  ip.field('ip.versionIhl', '4, 20 Bytes', [header[0]!]);
  ip.field('ip.dscp', '0x00 (Best Effort)', [header[1]!]);
  ip.field('ip.totalLength', 20 + u.length, header.slice(2, 4));
  ip.field('ip.id', '0x0000', header.slice(4, 6));
  ip.field('ip.flags', '0x0000', header.slice(6, 8));
  ip.field('ip.ttl', 64, [header[8]!]);
  ip.field('ip.protocol', '17 (UDP)', [header[9]!]);
  ip.field('ip.checksum', hex((header[10]! << 8) | header[11]!, 4), header.slice(10, 12));
  ip.field('ip.src', src, header.slice(12, 16));
  ip.field('ip.dst', dst, header.slice(16, 20));
  ip.append(u);
  ip.close(3, 'IPv4', 0);
  const eth = ethernet(frame, ip, 0x0800);
  const p = new Part();
  p.u8('docsis.fc', 0x00, '0x00 (packet PDU)');
  p.u8('docsis.macParm', 0);
  p.u16('docsis.len', eth.length);
  p.u16('docsis.hcs', internetChecksum([0x00, 0, ...u16(eth.length)]));
  p.append(eth);
  p.close(2, 'DOCSIS', 0);
  return { part: p, linkType: LINKTYPE.docsis };
}

function linkControl(frame: EthernetFrame, c: LinkControl): { part: Part; linkType: number | null } {
  if (c.tech === 'wlan') return wlan80211(frame, c, frame.src);
  if (c.tech === 'pppoe') {
    const discovery = PPPOE_CODES[c.message];
    const inner = new Part();
    if (discovery !== undefined) {
      inner.u8('pppoe.verType', 0x11, '1, 1');
      inner.u8('pppoe.code', discovery, `${hex(discovery, 2)} (${c.message})`);
      inner.u16('pppoe.session', c.message === 'PADS' ? 0x1a2b : 0, c.message === 'PADS' ? '0x1a2b' : '0x0000');
      const tags = Object.entries(c.fields ?? {}).flatMap(([k, v]) => {
        const data = utf8(String(v));
        return [...u16(k === 'acName' ? 0x0102 : 0x0101), ...u16(data.length), ...data];
      });
      const hostUniq = [...u16(0x0103), ...u16(4), 0x00, 0x00, 0x12, 0x34];
      inner.u16('pppoe.length', tags.length + hostUniq.length);
      inner.field('pppoe.tags', Object.values(c.fields ?? {}).join(', ') || 'Host-Uniq', [...tags, ...hostUniq]);
      inner.close(2, `PPPoE ${c.message}`, 0, { note: 'note.pppoe' });
      return { part: ethernet(frame, inner, 0x8863), linkType: LINKTYPE.ethernet };
    }
    // PPP über PPPoE-Session (LCP, PAP).
    const ppp = new Part();
    const isLcp = c.message.includes('LCP');
    const code = c.message.includes('Ack') ? 2 : 1;
    ppp.u16('ppp.protocol', isLcp ? 0xc021 : 0xc023, isLcp ? '0xc021 (LCP)' : '0xc023 (PAP)');
    const data = isLcp ? [1, 4, ...u16(1492)] : utf8(String(c.fields?.user ?? ''));
    ppp.u8('ppp.code', code, c.message.split(' ').pop() ?? '');
    ppp.u8('ppp.id', 1);
    ppp.u16('ppp.length', 4 + data.length);
    ppp.field(isLcp ? 'ppp.mru' : 'ppp.peerId', isLcp ? 'MRU 1492' : String(c.fields?.user ?? ''), data);
    ppp.close(2, isLcp ? 'PPP LCP' : 'PPP PAP', 0);
    const session = new Part();
    session.u8('pppoe.verType', 0x11, '1, 1');
    session.u8('pppoe.code', 0, '0x00 (Session Data)');
    session.u16('pppoe.session', 0x1a2b, '0x1a2b');
    session.u16('pppoe.length', ppp.length);
    session.append(ppp);
    session.close(2, 'PPPoE Session', 0, { note: 'note.pppoe' });
    return { part: ethernet(frame, session, 0x8864), linkType: LINKTYPE.ethernet };
  }
  if (c.tech === 'docsis' && DOCSIS_TYPES[c.message] !== undefined) {
    const mgmt = new Part();
    mgmt.mac('docsis.da', '01:E0:2F:00:00:01');
    mgmt.mac('docsis.sa', frame.src);
    const body = tlvs(c.fields);
    mgmt.u16('docsis.msgLength', 6 + body.length);
    mgmt.field('docsis.llc', 'DSAP 0, SSAP 0, Control 0x03', [0, 0, 0x03]);
    mgmt.u8('docsis.version', 5);
    mgmt.u8('docsis.type', DOCSIS_TYPES[c.message]!, `${DOCSIS_TYPES[c.message]} (${c.message})`);
    mgmt.u8('docsis.reserved', 0);
    mgmt.append(body);
    mgmt.close(2, `DOCSIS MAC-Management ${c.message}`, 0, { note: 'note.docsis' });
    const p = new Part();
    p.u8('docsis.fc', 0xc2, '0xc2 (MAC-specific, management)');
    p.u8('docsis.macParm', 0);
    p.u16('docsis.len', mgmt.length);
    p.u16('docsis.hcs', internetChecksum([0xc2, 0, ...u16(mgmt.length)]));
    p.append(mgmt);
    p.close(2, 'DOCSIS', 0);
    return { part: p, linkType: LINKTYPE.docsis };
  }
  // Kabelmodem holt Adresse und Konfiguration per DHCP und TFTP: über IPv4/UDP, nicht auf Schicht 2.
  if (c.tech === 'docsis' && /^(DHCP|TFTP)/.test(c.message)) return docsisProvisioning(frame, c);
  // GPON-PLOAM/OMCI, DSL-Handshake und LTE-Signalisierung: angezeigt, aber ohne pcap-Format.
  const p = tlvs(c.fields);
  const osi = c.tech === 'dsl' && !c.message.startsWith('G.hs') ? 1 : c.tech === 'lte' && !c.message.startsWith('RRC') ? 3 : 2;
  const name = { gpon: 'GPON', dsl: 'DSL', lte: 'LTE', docsis: 'DOCSIS', bluetooth: 'Bluetooth', ble: 'BLE' }[c.tech as 'gpon' | 'dsl' | 'lte' | 'docsis' | 'bluetooth' | 'ble'] ?? c.tech;
  p.close(osi as 1 | 2 | 3, `${name} ${c.message}`, 0, { note: `note.${c.tech}` });
  return { part: p, linkType: null };
}

// --- Schicht 1 ------------------------------------------------------------------

/** Physische Schicht: Medium, Norm und tatsächliche Bytes auf der Leitung. */
export function physicalLayer(medium: Medium, frameLength: number, frame: EthernetFrame): WireLayer {
  const ethernetLike = !frame.l2 && !frame.access && (frame.payload.kind !== 'link' || frame.payload.tech === 'pppoe');
  const describe: Record<Medium, { standard: string; rate: string; signal: string }> = {
    tp: { standard: '1000BASE-T (IEEE 802.3ab)', rate: '1 Gbit/s', signal: 'PAM-5, 4 pairs, RJ45' },
    fiber: { standard: '1000BASE-SX/LX (IEEE 802.3z)', rate: '1–10 Gbit/s', signal: 'light 850/1310 nm, 8b/10b' },
    wireless: { standard: 'IEEE 802.11ac (Wi-Fi 5)', rate: 'bis 867 Mbit/s', signal: 'OFDM, 5 GHz radio' },
    serial: { standard: 'V.35 / RS-449 (synchron)', rate: '2 Mbit/s (E1)', signal: 'clock from DCE, NRZ' },
    coax: { standard: 'DOCSIS 3.1 PHY', rate: '1 Gbit/s ↓ / 100 Mbit/s ↑', signal: 'OFDM on coax' },
    dsl: { standard: frame.access === 'adsl' ? 'ADSL2+ (G.992.5)' : 'VDSL2 (G.993.2)', rate: frame.access === 'adsl' ? '16/1 Mbit/s' : '100/40 Mbit/s', signal: 'DMT on telephone copper pair' },
    cellular: { standard: 'LTE (3GPP Rel. 8+)', rate: '150/50 Mbit/s', signal: 'OFDMA ↓ / SC-FDMA ↑, radio' },
    bluetooth: { standard: 'Bluetooth BR/EDR (IEEE 802.15.1)', rate: '1–3 Mbit/s', signal: 'GFSK, 2.4 GHz ISM, FHSS' },
    ble: { standard: 'Bluetooth Low Energy (Bluetooth Core)', rate: '125 kbit/s – 2 Mbit/s', signal: 'GFSK, 2.4 GHz ISM, 40 Kanäle' },
  };
  const info = describe[frame.access === 'gpon' ? 'fiber' : medium];
  const standard = frame.access === 'gpon' ? 'GPON (ITU-T G.984)' : info.standard;
  // Ethernet: Präambel 7 + SFD 1 vor dem Rahmen und eine Pause von 12 Byte danach (Rahmen samt FCS mindestens 64 Byte).
  const onWire = ethernetLike && medium !== 'wireless' ? frameLength + 8 + 12 : frameLength;
  const fields: WireField[] = [
    { key: 'phy.standard', value: standard, start: 0, length: 0 },
    { key: 'phy.rate', value: info.rate, start: 0, length: 0 },
    { key: 'phy.signal', value: info.signal, start: 0, length: 0 },
    { key: 'phy.frameBytes', value: String(frameLength), start: 0, length: 0 },
  ];
  if (onWire !== frameLength) fields.push({ key: 'phy.wireBytes', value: `${onWire} (+ preamble, SFD, IFG)`, start: 0, length: 0 });
  return { osi: 1, protocol: standard, start: 0, length: 0, fields, note: ethernetLike ? 'note.phyEthernet' : undefined };
}

/**
 * Kodiert einen Rahmen in Bytes nach den jeweiligen Normen und liefert die
 * Schichten mit ihren Feldern. Prüfsummen (IPv4, ICMP, UDP, TCP, OSPF) sind echt.
 */
export function dissect(frame: EthernetFrame, medium: Medium = 'tp'): Dissection {
  let result: { part: Part; linkType: number | null };
  const c = frame.payload;
  if (c.kind === 'link') {
    result = linkControl(frame, c);
  } else if (frame.l2) {
    const { part, pppProtocol } = payloadPart(frame);
    const p = new Part();
    if (frame.l2 === 'ppp') {
      p.u8('ppp.address', 0xff, '0xff (all stations)');
      p.u8('ppp.control', 0x03, '0x03 (UI)');
      p.u16('ppp.protocol', pppProtocol, `${hex(pppProtocol, 4)} (${{ 0x0021: 'IPv4', 0xc021: 'LCP', 0x8021: 'IPCP' }[pppProtocol] ?? ''})`);
      p.append(part);
      const pcap = [...p.bytes];
      const fcs = fcs16(p.bytes);
      p.field('ppp.fcs', `${hex(fcs, 4)} (FCS-16)`, le(fcs, 2));
      p.close(2, 'PPP (RFC 1662)', 0, { note: 'note.serial' });
      // Mitschnitte von PPP enthalten die FCS üblicherweise nicht.
      return finish({ part: p, linkType: null }, medium, frame, { pcap, linkType: LINKTYPE.pppHdlc });
    } else {
      p.u8('hdlc.address', 0x0f, '0x0f (Unicast)');
      p.u8('hdlc.control', 0x00);
      p.u16('hdlc.protocol', 0x0800, '0x0800 (IPv4)');
      p.append(part);
      const pcap = [...p.bytes];
      const fcs = fcs16(p.bytes);
      p.field('hdlc.fcs', `${hex(fcs, 4)} (FCS-16)`, le(fcs, 2));
      p.close(2, 'Cisco HDLC', 0, { note: 'note.serial' });
      return finish({ part: p, linkType: null }, medium, frame, { pcap, linkType: LINKTYPE.ciscoHdlc });
    }
  } else {
    const { part, etherType } = payloadPart(frame);
    if (frame.access === 'lte' && c.kind === 'ipv4') {
      // Mobilfunk: IP-Pakete ohne Ethernet, mit PDCP-Kopf (Sequenznummer) über die Funkschnittstelle.
      const p = new Part();
      p.u16('lte.pdcp', 0x8000 | (c.id & 0xfff), `D/C=data, SN ${c.id & 0xfff}`);
      p.close(2, 'LTE PDCP/RLC/MAC', 0, { note: 'note.lte' });
      const inner = new Part().append(part);
      result = { part: new Part().append(p).append(inner), linkType: LINKTYPE.rawIp };
      // Für pcap: nur das IP-Paket (Linktyp «Raw IP»).
      const ip = new Part().append(part);
      return finish({ part: result.part, linkType: null }, medium, frame, { pcap: ip.bytes, linkType: LINKTYPE.rawIp });
    }
    if ((frame.access === 'adsl' || frame.access === 'vdsl') && c.kind === 'ipv4') {
      const ppp = new Part();
      ppp.u16('ppp.protocol', 0x0021, '0x0021 (IPv4)');
      ppp.append(part);
      ppp.close(2, 'PPP', 0);
      const session = new Part();
      session.u8('pppoe.verType', 0x11, '1, 1');
      session.u8('pppoe.code', 0, '0x00 (Session Data)');
      session.u16('pppoe.session', 0x1a2b, '0x1a2b');
      session.u16('pppoe.length', ppp.length);
      session.append(ppp);
      session.close(2, 'PPPoE Session', 0, { note: frame.access === 'adsl' ? 'note.adsl' : 'note.vdsl' });
      result = { part: ethernet(frame, session, 0x8864), linkType: LINKTYPE.ethernet };
    } else {
      const eth = ethernet(frame, part, etherType, c.kind === 'stp' ? 'IEEE 802.3' : 'Ethernet II');
      if (frame.access === 'docsis') {
        const p = new Part();
        p.u8('docsis.fc', 0x00, '0x00 (packet data)');
        p.u8('docsis.macParm', 0);
        p.u16('docsis.len', eth.length);
        p.u16('docsis.hcs', internetChecksum([0, 0, ...u16(eth.length)]));
        p.append(eth);
        p.close(2, 'DOCSIS', 0, { note: 'note.docsis' });
        result = { part: p, linkType: LINKTYPE.docsis };
      } else if (frame.access === 'gpon') {
        const p = new Part();
        const pli = eth.length;
        p.field('gpon.gem', `PLI ${pli}, Port-ID 1031, PTI 1`, [(pli >> 4) & 0xff, ((pli & 0xf) << 4) | ((1031 >> 8) & 0xf), 1031 & 0xff, 0x20 | 0x00, 0x00]);
        p.append(eth);
        p.close(2, 'GPON GEM', 0, { note: 'note.gpon' });
        return finish({ part: p, linkType: null }, medium, frame, { pcap: eth.bytes, linkType: LINKTYPE.ethernet });
      } else {
        result = { part: eth, linkType: LINKTYPE.ethernet };
      }
    }
  }
  return finish(result, medium, frame);
}

function finish(
  result: { part: Part; linkType: number | null },
  medium: Medium,
  frame: EthernetFrame,
  pcap?: { pcap: number[]; linkType: number },
): Dissection {
  const bytes = Uint8Array.from(result.part.bytes);
  const layers = [physicalLayer(medium, bytes.length, frame), ...result.part.layers];
  return { bytes, layers, linkType: pcap ? pcap.linkType : result.linkType, ...(pcap ? { pcapBytes: Uint8Array.from(pcap.pcap) } : {}) };
}
