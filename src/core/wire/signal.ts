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
 * - MLT-3: dreistufig (-1, 0, +1), schaltet bei jeder 1 eine Stufe weiter (100BASE-TX).
 */

/** Unterstützte Leitungscodes. */
export type LineCode = 'nrz' | 'nrzi' | 'manchester' | 'mlt3';
export const LINE_CODES: readonly LineCode[] = ['nrz', 'nrzi', 'manchester', 'mlt3'];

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

function mlt3(bits: readonly boolean[]): number[] {
  // Dreistufig: Folge 0 → +1 → 0 → -1 → 0 …; bei einer 1 einen Schritt weiter, bei 0 halten.
  const cycle = [0, HIGH, 0, LOW];
  let index = 0;
  return bits.map((bit) => {
    if (bit) index = (index + 1) % cycle.length;
    return cycle[index]!;
  });
}

/** Kurvenform für eine Bitfolge und einen Leitungscode erzeugen. */
export function encodeSignal(bits: readonly boolean[], code: LineCode): Waveform {
  const levels = code === 'nrz' ? nrz(bits) : code === 'nrzi' ? nrzi(bits) : code === 'manchester' ? manchester(bits) : mlt3(bits);
  return {
    code,
    levels,
    unitsPerBit: code === 'manchester' ? 2 : 1,
    bits: bits.length,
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
