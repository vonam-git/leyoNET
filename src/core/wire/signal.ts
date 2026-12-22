/**
 * Leitungskodierung als idealisierte Kurvenform (für die Oszilloskop-Ansicht).
 *
 * leyoNET ist ein diskreter Ereignis-Simulator mit echter Byte-Kodierung (siehe `encode.ts`);
 * physikalische Spannungen gibt es sonst nicht. Dieses Modul leitet aus den bereits kodierten
 * Bytes die Leitungskodierung je Verfahren ab und erzeugt eine **ideale, saubere** Kurve
 * (deterministisch, aus der Norm) – keine echten Analog-Effekte (Rauschen, Dämpfung, Jitter).
 *
 * Verfahren (alle normdefiniert):
 * - NRZ: ein Pegel je Bit (1 = hoch, 0 = tief). Grundform z.B. für synchrone serielle Leitungen.
 * - NRZI: Pegelwechsel bei einer 1, sonst halten (z.B. in 8b/10b-Ketten).
 * - Manchester: je Bit ein Wechsel in der Bitmitte (10BASE-T, IEEE 802.3 Klausel 14).
 * - Differential Manchester: immer ein Wechsel in der Bitmitte, bei 0 zusätzlich am Bitanfang (IEEE 802.5).
 * - MLT-3: dreistufig (-1, 0, +1), schaltet bei jeder 1 eine Stufe weiter (100BASE-TX).
 * - AMI: bipolar, 0 = Ruhe, 1 = abwechselnd +/- (ITU-T G.703, T1/E1).
 * - 4B5B: Blockcode, je 4 Datenbits → 5 Leitungsbits, danach MLT-3 (100BASE-TX, IEEE 802.3 Klausel 25).
 */

/** Unterstützte Leitungscodes. */
export type LineCode = 'nrz' | 'nrzi' | 'manchester' | 'diffmanchester' | 'mlt3' | 'ami' | '4b5b';
export const LINE_CODES: readonly LineCode[] = ['nrz', 'nrzi', 'manchester', 'diffmanchester', 'mlt3', 'ami', '4b5b'];

/** Erzeugte Kurvenform: Pegel in gleich langen Teilschritten (stückweise konstant). */
export interface Waveform {
  code: LineCode;
  /** Pegel je Teilschritt, normiert (typisch -1 … +1). */
  levels: number[];
  /** Teilschritte je Bit (NRZ/NRZI/MLT-3 = 1, Manchester = 2). */
  unitsPerBit: number;
  /** Anzahl kodierter Bits. */
  bits: number;
  /** Niedrigster und höchster vorkommender Pegel (für die Achse). */
  low: number;
  high: number;
}

/** Bytes (je 0…255) in eine Bitfolge, höchstwertiges Bit zuerst (wie auf der Leitung). */
export function bitsOfBytes(bytes: readonly number[]): boolean[] {
  const bits: boolean[] = [];
  for (const byte of bytes) for (let i = 7; i >= 0; i--) bits.push(((byte >> i) & 1) === 1);
  return bits;
}

const HIGH = 1;
const LOW = -1;

function nrz(bits: readonly boolean[]): number[] {
  return bits.map((bit) => (bit ? HIGH : LOW));
}

function nrzi(bits: readonly boolean[]): number[] {
  let level = LOW;
  return bits.map((bit) => {
    if (bit) level = -level; // Wechsel bei 1, halten bei 0
    return level;
  });
}

function manchester(bits: readonly boolean[]): number[] {
  // IEEE 802.3 (Klausel 14): erste Bithälfte = Komplement des Bits, zweite Hälfte = Bit.
  // 1 → tief, dann hoch (steigende Flanke in der Mitte); 0 → hoch, dann tief (fallende Flanke).
  const levels: number[] = [];
  for (const bit of bits) {
    levels.push(bit ? LOW : HIGH);
    levels.push(bit ? HIGH : LOW);
  }
  return levels;
}

function diffManchester(bits: readonly boolean[]): number[] {
  // IEEE 802.5: immer ein Wechsel in der Bitmitte; bei 0 zusätzlich ein Wechsel am Bitanfang, bei 1 nicht.
  const levels: number[] = [];
  let level = HIGH;
  for (const bit of bits) {
    if (!bit) level = -level; // 0: Wechsel am Anfang
    levels.push(level);
    level = -level; // immer Wechsel in der Mitte (Takt)
    levels.push(level);
  }
  return levels;
}

function mlt3(bits: readonly boolean[]): number[] {
  // Dreistufig: Folge 0 → +1 → 0 → -1 → 0 …; bei einer 1 einen Schritt weiter, bei 0 halten.
  const cycle = [0, HIGH, 0, LOW];
  let index = 0;
  return bits.map((bit) => {
    if (bit) index = (index + 1) % cycle.length;
    return cycle[index]!;
  });
}

function ami(bits: readonly boolean[]): number[] {
  // Bipolar (ITU-T G.703): 0 = Ruhepegel, 1 = Puls mit abwechselnder Polarität (erste 1 = +).
  let mark = LOW;
  return bits.map((bit) => {
    if (!bit) return 0;
    mark = -mark;
    return mark;
  });
}

/**
 * 4B5B-Tabelle der 16 Datensymbole (IEEE 802.3 Klausel 25 / Tabelle 25-1, auch FDDI).
 * Standardisierte Zuordnung je 4-Bit-Nibble → 5 Leitungsbits; keine Steuersymbole.
 */
const CODE_4B5B = [
  '11110', '01001', '10100', '10101', '01010', '01011', '01110', '01111',
  '10010', '10011', '10110', '10111', '11010', '11011', '11100', '11101',
];

/** Datenbits in 4B5B-Leitungsbits umsetzen (je 4 Bit → 5 Bit; letzte Gruppe mit Nullen aufgefüllt). */
function expand4b5b(bits: readonly boolean[]): boolean[] {
  const out: boolean[] = [];
  for (let i = 0; i < bits.length; i += 4) {
    let nibble = 0;
    for (let j = 0; j < 4; j++) nibble = (nibble << 1) | (bits[i + j] ? 1 : 0);
    for (const ch of CODE_4B5B[nibble]!) out.push(ch === '1');
  }
  return out;
}

function levelsFor(bits: readonly boolean[], code: LineCode): number[] {
  switch (code) {
    case 'nrz':
      return nrz(bits);
    case 'nrzi':
      return nrzi(bits);
    case 'manchester':
      return manchester(bits);
    case 'diffmanchester':
      return diffManchester(bits);
    case 'mlt3':
      return mlt3(bits);
    case 'ami':
      return ami(bits);
    case '4b5b':
      return mlt3(expand4b5b(bits)); // 100BASE-TX: 4B5B, dann MLT-3
  }
}

/** Kurvenform für eine Bitfolge und einen Leitungscode erzeugen. */
export function encodeSignal(bits: readonly boolean[], code: LineCode): Waveform {
  const levels = levelsFor(bits, code);
  const unitsPerBit = code === 'manchester' || code === 'diffmanchester' ? 2 : 1;
  return {
    code,
    levels,
    unitsPerBit,
    // Für 4B5B zählt bits die Leitungsbits (nach dem Blockcode), sonst die Eingangsbits.
    bits: Math.floor(levels.length / unitsPerBit),
    low: levels.length ? Math.min(...levels) : LOW,
    high: levels.length ? Math.max(...levels) : HIGH,
  };
}

/** Kurvenform direkt aus Bytes. */
export function signalOfBytes(bytes: readonly number[], code: LineCode): Waveform {
  return encodeSignal(bitsOfBytes(bytes), code);
}

/**
 * Didaktische Vorauswahl des Leitungscodes je Medium (nur Vorschlag; im Oszilloskop frei wählbar).
 * tp → Manchester (klassisch 10BASE-T), fiber → NRZI (8b/10b-Kette), serial → NRZ, sonst NRZ.
 */
export function defaultLineCode(medium: string): LineCode {
  if (medium === 'tp') return 'manchester';
  if (medium === 'fiber') return 'nrzi';
  return 'nrz';
}

/**
 * Didaktische Vorgabe der Bitrate je Medium (Bit/s), nur für die Zeitachse/Bitdauer im
 * Oszilloskop. Nur ein Richtwert, im Oszilloskop frei wählbar.
 * tp → 10 Mbit/s (10BASE-T), fiber → 100 Mbit/s, serial → 64 kbit/s, sonst 10 Mbit/s.
 */
export function defaultBitrate(medium: string): number {
  if (medium === 'fiber') return 100_000_000;
  if (medium === 'serial') return 64_000;
  return 10_000_000;
}
