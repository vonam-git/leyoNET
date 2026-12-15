/**
 * Kleiner ZIP-Schreiber ohne Kompression («stored», APPNOTE 4.3), für Dossiers zum Herunterladen.
 * Keine fremde Bibliothek: CRC-32 kommt aus dem Simulationskern. Dateinamen in UTF-8 (Bit 11).
 */
import { crc32 } from '../core/wire/part';

export interface ZipEntry {
  /** Pfad im Archiv mit «/», ohne führenden Schrägstrich und ohne «..». */
  name: string;
  data: Uint8Array | string;
}

/** Höchstens so viele Bytes im Archiv (ZIP ohne ZIP64 kennt nur 32 Bit). */
export const MAX_ZIP_BYTES = 0xffff_ff00;

const utf8 = (s: string) => new TextEncoder().encode(s);

/** Sicherer Pfad: nur «/» als Trenner, keine leeren, «.»- oder «..»-Teile, keine Steuerzeichen. */
export function safeZipName(name: string): string {
  const parts = name
    .replace(/\\/g, '/')
    .split('/')
    .map((p) => p.replace(/[\u0000-\u001f\u007f:*?"<>|]/g, '_').trim())
    .filter((p) => p && p !== '.' && p !== '..');
  return parts.join('/') || 'datei';
}

/** DOS-Zeit und -Datum (lokale Zeit, wie Explorer und Finder sie zeigen). */
function dosTime(date: Date): { time: number; date: number } {
  const y = Math.max(1980, Math.min(2107, date.getFullYear()));
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    date: ((y - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

/** ZIP-Archiv aus den Einträgen; gleiche Namen bekommen « (2)», « (3)» … */
export function zip(entries: readonly ZipEntry[], when = new Date()): Uint8Array {
  const { time, date } = dosTime(when);
  const used = new Set<string>();
  const files = entries.map((e) => {
    let name = safeZipName(e.name);
    if (used.has(name)) {
      const dot = name.lastIndexOf('.');
      const [stem, ext] = dot > name.lastIndexOf('/') ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
      let n = 2;
      while (used.has(`${stem} (${n})${ext}`)) n++;
      name = `${stem} (${n})${ext}`;
    }
    used.add(name);
    const data = typeof e.data === 'string' ? utf8(e.data) : e.data;
    return { name: utf8(name), data, crc: crc32(data) >>> 0 };
  });
  const total = files.reduce((s, f) => s + 30 + f.name.length + f.data.length + 46 + f.name.length, 22);
  if (total > MAX_ZIP_BYTES || files.length > 0xffff) throw new Error('zipTooLarge');
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let pos = 0;
  const u16 = (v: number) => {
    view.setUint16(pos, v, true);
    pos += 2;
  };
  const u32 = (v: number) => {
    view.setUint32(pos, v >>> 0, true);
    pos += 4;
  };
  const bytes = (b: Uint8Array) => {
    out.set(b, pos);
    pos += b.length;
  };
  const offsets: number[] = [];
  for (const f of files) {
    offsets.push(pos);
    u32(0x04034b50);
    u16(20); // Version zum Entpacken 2.0
    u16(0x0800); // UTF-8-Namen
    u16(0); // gespeichert, ohne Kompression
    u16(time);
    u16(date);
    u32(f.crc);
    u32(f.data.length);
    u32(f.data.length);
    u16(f.name.length);
    u16(0);
    bytes(f.name);
    bytes(f.data);
  }
  const dirStart = pos;
  files.forEach((f, i) => {
    u32(0x02014b50);
    u16(20);
    u16(20);
    u16(0x0800);
    u16(0);
    u16(time);
    u16(date);
    u32(f.crc);
    u32(f.data.length);
    u32(f.data.length);
    u16(f.name.length);
    u16(0);
    u16(0);
    u16(0);
    u16(0);
    u32(0);
    u32(offsets[i]!);
    bytes(f.name);
  });
  const dirSize = pos - dirStart;
  u32(0x06054b50);
  u16(0);
  u16(0);
  u16(files.length);
  u16(files.length);
  u32(dirSize);
  u32(dirStart);
  u16(0);
  return out;
}
