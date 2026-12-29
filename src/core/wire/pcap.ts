import type { PacketLogEntry } from '../sim/simulation';
import type { Topology } from '../model/types';
import { cableAt, getCable, getDevice } from '../model/topology';
import { LINKTYPE, dissect } from './encode';
import { utf8 } from './part';

/**
 * Export im Format pcapng (IETF-Entwurf «PCAP Next Generation»), das
 * Wireshark direkt öffnet. Jeder Linktyp erhält ein eigenes Interface;
 * jeder Rahmen trägt als Kommentar, über welches Kabel er lief.
 * Steuermeldungen ohne Format (GPON-PLOAM, DSL-Training, LTE-RRC) fehlen.
 */
export function toPcapng(topology: Topology, log: readonly PacketLogEntry[]): Uint8Array {
  const out: number[] = [];
  const le16 = (n: number) => [n & 0xff, (n >>> 8) & 0xff];
  const le32 = (n: number) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
  const pad = (bytes: number[]) => [...bytes, ...new Array((4 - (bytes.length % 4)) % 4).fill(0)];
  const option = (code: number, value: number[]) => [...le16(code), ...le16(value.length), ...pad(value)];
  const block = (type: number, body: number[]) => {
    const length = 12 + body.length;
    out.push(...le32(type), ...le32(length), ...body, ...le32(length));
  };

  // Section Header Block
  block(0x0a0d0d0a, [...le32(0x1a2b3c4d), ...le16(1), ...le16(0), 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, ...option(4, utf8('leyoNET')), ...option(0, [])]);

  const interfaces = new Map<number, number>();
  const interfaceFor = (linkType: number) => {
    let id = interfaces.get(linkType);
    if (id === undefined) {
      id = interfaces.size;
      interfaces.set(linkType, id);
      // Interface Description Block mit Zeitauflösung Mikrosekunden (Standard). Ethernet- und
      // WLAN-Rahmen enthalten die 4 Byte FCS: Option if_fcslen sagt das Wireshark.
      const fcs = linkType === LINKTYPE.ethernet || linkType === LINKTYPE.ieee80211 ? option(13, [4]) : [];
      block(0x00000001, [...le16(linkType), ...le16(0), ...le32(0), ...fcs, ...option(0, [])]);
    }
    return id;
  };

  const name = (id: string) => getDevice(topology, id)?.name ?? id;
  for (const entry of log) {
    const cable = getCable(topology, entry.cable) ?? cableAt(topology, entry.from);
    const d = dissect(entry.frame, cable?.medium ?? 'tp');
    if (d.linkType === null) continue;
    const data = Array.from(d.pcapBytes ?? d.bytes);
    const id = interfaceFor(d.linkType);
    const micros = Math.round(entry.sent * 1000);
    const high = Math.floor(micros / 2 ** 32);
    const low = micros >>> 0;
    const comment = utf8(`${entry.id}: ${name(entry.from.device)} → ${name(entry.to.device)}${entry.status === 'lost' ? ' (lost)' : ''}`);
    block(0x00000006, [...le32(id), ...le32(high), ...le32(low), ...le32(data.length), ...le32(data.length), ...pad(data), ...option(1, comment), ...option(0, [])]);
  }
  return Uint8Array.from(out);
}

/** Ein gelesener Rahmen aus einem Mitschnitt: die Bytes und der Linktyp seines Interfaces. */
export interface CaptureFrame {
  bytes: Uint8Array;
  linkType: number;
}

/**
 * Liest einen Mitschnitt (die Gegenrichtung zu {@link toPcapng}): erkennt sowohl das
 * moderne **pcapng** (wie leyoNET es schreibt und Wireshark bevorzugt) als auch das
 * klassische **pcap**. Liefert die einzelnen Rahmen mit ihrem Linktyp; defekte oder
 * abgeschnittene Dateien liefern so viele Rahmen, wie sich sauber lesen lassen.
 */
export function readCapture(bytes: Uint8Array): CaptureFrame[] {
  if (bytes.length >= 4 && bytes[0] === 0x0a && bytes[1] === 0x0d && bytes[2] === 0x0d && bytes[3] === 0x0a) return readPcapng(bytes);
  if (bytes.length >= 24) {
    const magic = ((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>> 0;
    if (magic === 0xa1b2c3d4 || magic === 0xd4c3b2a1) return readPcap(bytes, magic === 0xa1b2c3d4);
  }
  return [];
}

/** Klassisches pcap: 24-Byte-Kopf (Linktyp an Offset 20), dann Datensätze mit 16-Byte-Kopf. */
function readPcap(bytes: Uint8Array, be: boolean): CaptureFrame[] {
  const u32 = (at: number) => (be ? ((bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!) : (bytes[at]! | (bytes[at + 1]! << 8) | (bytes[at + 2]! << 16) | (bytes[at + 3]! << 24))) >>> 0;
  const linkType = u32(20) & 0xffff;
  const frames: CaptureFrame[] = [];
  for (let i = 24; i + 16 <= bytes.length; ) {
    const inclLen = u32(i + 8);
    const start = i + 16;
    if (inclLen <= 0 || inclLen > 262144 || start + inclLen > bytes.length) break;
    frames.push({ bytes: bytes.slice(start, start + inclLen), linkType });
    i = start + inclLen;
    if (frames.length > 100000) break;
  }
  return frames;
}

/** pcapng: Blöcke mit Typ und Länge (little-endian); IDB nennt den Linktyp, EPB/SPB tragen die Rahmen. */
function readPcapng(bytes: Uint8Array): CaptureFrame[] {
  const u16 = (at: number) => bytes[at]! | (bytes[at + 1]! << 8);
  const u32 = (at: number) => (bytes[at]! | (bytes[at + 1]! << 8) | (bytes[at + 2]! << 16) | (bytes[at + 3]! << 24)) >>> 0;
  const linkTypes: number[] = [];
  const frames: CaptureFrame[] = [];
  for (let i = 0; i + 12 <= bytes.length; ) {
    const type = u32(i);
    const length = u32(i + 4);
    if (length < 12 || length % 4 !== 0 || i + length > bytes.length) break;
    if (type === 0x00000001) {
      // Interface Description Block: Linktyp (2 Byte) nach dem Blockkopf.
      linkTypes.push(u16(i + 8));
    } else if (type === 0x00000006) {
      // Enhanced Packet Block: Interface-Id, Zeit (2×4), erfasste Länge, dann die Bytes.
      const iface = u32(i + 8);
      const capLen = u32(i + 20);
      const start = i + 28;
      if (start + capLen <= i + length) frames.push({ bytes: bytes.slice(start, start + capLen), linkType: linkTypes[iface] ?? 1 });
    } else if (type === 0x00000003) {
      // Simple Packet Block: nur die ursprüngliche Länge, Interface 0.
      const origLen = u32(i + 8);
      const start = i + 12;
      if (start + origLen <= i + length) frames.push({ bytes: bytes.slice(start, start + origLen), linkType: linkTypes[0] ?? 1 });
    }
    i += length;
    if (frames.length > 100000) break;
  }
  return frames;
}

/**
 * Wandelt einen eingefügten Hex-Block in Bytes. Erlaubt sind Ziffern 0–9/a–f, dazwischen
 * Leerzeichen, Doppelpunkte und Zeilenumbrüche sowie ein führendes «0x»; ein «|…|»-Teil
 * (lesbarer Text in `hexdump -C`) und Offset-Spalten am Zeilenanfang werden entfernt.
 */
export function parseHex(text: string): Uint8Array {
  const cleaned = text
    .split(/\r?\n/)
    .map((line) => {
      const noAscii = line.replace(/\s\s\|.*\|\s*$/, ''); // hexdump -C: lesbare Spalte am Ende weg
      // Offset-Spalte (Wireshark/hexdump: 4+ Hexziffern, dann 2+ Leerzeichen oder Tab) weg.
      // Byte-getrennte Eingaben mit einfachen Leerzeichen («00 11 22») bleiben unberührt.
      const noOffset = noAscii.replace(/^\s*[0-9a-fA-F]{4,8}(?:\s{2,}|\t)/, '');
      return noOffset;
    })
    .join(' ')
    .replace(/0x/gi, ' ')
    .replace(/[^0-9a-fA-F]/g, '');
  const pairs = cleaned.match(/../g) ?? [];
  return Uint8Array.from(pairs.map((h) => parseInt(h, 16)));
}
