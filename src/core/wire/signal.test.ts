import { describe, expect, it } from 'vitest';
import { bitsOfBytes, defaultBitrate, defaultLineCode, encodeSignal, signalOfBytes } from './signal';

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
