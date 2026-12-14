import { describe, expect, it } from 'vitest';
import { DTMF, FRAME_SAMPLES, degrade, speechSamples, ulawDecode, ulawEncode } from './phoneAudio';

describe('Töne des IP-Telefons', () => {
  it('G.711 µ-law: Stille ist 0xFF, Vorzeichen und Grössenordnung bleiben, Fehler klein', () => {
    expect(ulawEncode(0)).toBe(0xff);
    expect(ulawDecode(0xff)).toBe(0);
    for (const v of [100, 1000, 8000, 30000, -100, -1000, -8000, -30000]) {
      const back = ulawDecode(ulawEncode(v));
      expect(Math.sign(back)).toBe(Math.sign(v));
      // Logarithmische Kennlinie: relativer Fehler höchstens etwa 6 %.
      expect(Math.abs(back - v) / Math.abs(v)).toBeLessThan(0.07);
    }
    expect(ulawDecode(ulawEncode(40000))).toBe(32124);
  });

  it('DTMF: 12 Tasten mit je einer Zeilen- und Spaltenfrequenz (ITU-T Q.23)', () => {
    expect(Object.keys(DTMF)).toHaveLength(12);
    expect(DTMF['5']).toEqual([770, 1336]);
  });

  it('Hörprobe: verlorene und verspätete Pakete fehlen, sonst Stimme', () => {
    const voice = speechSamples(10);
    expect(voice.length).toBe(10 * FRAME_SAMPLES);
    expect(Math.max(...voice.map(Math.abs))).toBeGreaterThan(10000);
    // Paket 2 verloren, Paket 4 kommt 100 ms später als der Rest (Puffer 60 ms).
    const trace = [10, 12, -1, 11, 110, 10, 10, 10, 10, 10];
    const r = degrade(trace, 60);
    expect(r.lost).toBe(1);
    expect(r.late).toBe(1);
    const energy = (f: number) => r.samples.slice(f * FRAME_SAMPLES, (f + 1) * FRAME_SAMPLES).reduce((s, v) => s + v * v, 0);
    expect(energy(2)).toBe(0);
    expect(energy(4)).toBe(0);
    expect(energy(1) + energy(5)).toBeGreaterThan(0);
  });
});
