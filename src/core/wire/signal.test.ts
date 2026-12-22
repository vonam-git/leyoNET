import { describe, expect, it } from 'vitest';
import { bitsOfBytes, defaultBitrate, defaultLineCode, encodeSignal, LINE_CODES, signalOfBytes } from './signal';

describe('bitsOfBytes', () => {
  it('liest Bytes höchstwertiges Bit zuerst', () => {
    expect(bitsOfBytes([0b10000001])).toEqual([true, false, false, false, false, false, false, true]);
    expect(bitsOfBytes([0x00, 0xff]).filter(Boolean)).toHaveLength(8);
  });
});

describe('encodeSignal', () => {
  const bits = [true, false, true, true, false];

  it('NRZ: ein Pegel je Bit (1 hoch, 0 tief)', () => {
    const w = encodeSignal(bits, 'nrz');
    expect(w.unitsPerBit).toBe(1);
    expect(w.levels).toEqual([1, -1, 1, 1, -1]);
    expect(w.bits).toBe(5);
  });

  it('NRZI: Wechsel bei 1, halten bei 0 (Start tief)', () => {
    // bits: 1 0 1 1 0 → 1:wechsel→+1, 0:halten→+1, 1:wechsel→-1, 1:wechsel→+1, 0:halten→+1
    expect(encodeSignal(bits, 'nrzi').levels).toEqual([1, 1, -1, 1, 1]);
  });

  it('Manchester: zwei Hälften je Bit (1 tief→hoch, 0 hoch→tief)', () => {
    const w = encodeSignal(bits, 'manchester');
    expect(w.unitsPerBit).toBe(2);
    // 1→[-1,1] 0→[1,-1] 1→[-1,1] 1→[-1,1] 0→[1,-1]
    expect(w.levels).toEqual([-1, 1, 1, -1, -1, 1, -1, 1, 1, -1]);
  });

  it('MLT-3: dreistufig, Schritt bei jeder 1', () => {
    // bits 1 0 1 1 0 → +1, (halten)+1, 0, -1, (halten)-1
    const w = encodeSignal(bits, 'mlt3');
    expect(w.levels).toEqual([1, 1, 0, -1, -1]);
    expect(w.low).toBe(-1);
    expect(w.high).toBe(1);
  });

  it('leere Eingabe liefert eine leere Kurve', () => {
    expect(encodeSignal([], 'nrz').levels).toEqual([]);
  });
});

describe('signalOfBytes', () => {
  it('kodiert Bytes als Kurve', () => {
    const w = signalOfBytes([0xff], 'nrz');
    expect(w.levels).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
  });

  it('Manchester eines Bytes hat doppelt so viele Teilschritte wie Bits', () => {
    const w = signalOfBytes([0xa5], 'manchester');
    expect(w.levels).toHaveLength(16);
  });
});

describe('weitere Leitungscodes', () => {
  const bitsOf = (arr: number[]) => arr.map((b) => b === 1);

  it('AMI: 0 = Ruhe, 1 = abwechselnd +/-', () => {
    expect(encodeSignal(bitsOf([1, 0, 1, 1, 0, 1]), 'ami').levels).toEqual([1, 0, -1, 1, 0, -1]);
  });

  it('Differential Manchester: 1 ohne, 0 mit Wechsel am Anfang; immer Wechsel in der Mitte', () => {
    expect(encodeSignal(bitsOf([1]), 'diffmanchester').levels).toEqual([1, -1]);
    expect(encodeSignal(bitsOf([0]), 'diffmanchester').levels).toEqual([-1, 1]);
    const w = encodeSignal(bitsOf([1, 0, 1]), 'diffmanchester');
    expect(w.unitsPerBit).toBe(2);
    expect(w.levels).toHaveLength(6);
    expect(w.bits).toBe(3);
  });

  it('4B5B: je 4 Datenbits werden zu 5 Leitungsbits, danach MLT-3', () => {
    // Ein Null-Byte = zwei Nibbles 0x0 → je 11110 = 10 Leitungsbits.
    const w = signalOfBytes([0x00], '4b5b');
    expect(w.unitsPerBit).toBe(1);
    expect(w.bits).toBe(10);
    expect(w.levels).toHaveLength(10);
    // Erstes Nibble 0000 → 11110 → MLT-3: +1, 0, -1, 0, 0
    expect(w.levels.slice(0, 5)).toEqual([1, 0, -1, 0, 0]);
  });

  it('alle Codes stehen in LINE_CODES', () => {
    expect(LINE_CODES).toEqual(['nrz', 'nrzi', 'manchester', 'diffmanchester', 'mlt3', 'ami', '4b5b']);
  });
});

describe('Vorgaben je Medium', () => {
  it('Leitungscode je Medium', () => {
    expect(defaultLineCode('tp')).toBe('manchester');
    expect(defaultLineCode('fiber')).toBe('nrzi');
    expect(defaultLineCode('serial')).toBe('nrz');
  });

  it('Bitrate je Medium', () => {
    expect(defaultBitrate('tp')).toBe(10_000_000);
    expect(defaultBitrate('fiber')).toBe(100_000_000);
    expect(defaultBitrate('serial')).toBe(64_000);
    expect(defaultBitrate('coax')).toBe(10_000_000);
  });
});
