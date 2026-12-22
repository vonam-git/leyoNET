import { describe, expect, it } from 'vitest';
import { analogFromLoss, analogTrace, DEFAULT_SAMPLES_PER_UNIT } from './analog';
import { signalOfBytes } from './signal';

const wave = signalOfBytes([0x55, 0xd5], 'nrz');

describe('analogTrace', () => {
  it('tastet jeden Teilschritt gleich oft ab', () => {
    const trace = analogTrace(wave, { samplesPerUnit: 8 });
    expect(trace.samplesPerUnit).toBe(8);
    expect(trace.samples.length).toBe(wave.levels.length * 8);
  });

  it('liefert ohne Effekte die idealen Pegel (gerundet)', () => {
    const trace = analogTrace(wave, { samplesPerUnit: 4 });
    // riseTime 0 ⇒ alpha 1 ⇒ Wert springt sofort auf das Ziel.
    for (let u = 0; u < wave.levels.length; u++) {
      expect(trace.samples[u * 4]).toBeCloseTo(wave.levels[u]!, 6);
    }
  });

  it('dämpft die Amplitude', () => {
    const ideal = analogTrace(wave, {});
    const gedaempft = analogTrace(wave, { attenuation: 0.5 });
    const pp = (s: number[]) => Math.max(...s) - Math.min(...s);
    expect(pp(gedaempft.samples)).toBeCloseTo(pp(ideal.samples) * 0.5, 6);
  });

  it('rundet die Flanken ab (Zwischenwerte an der Flanke)', () => {
    const scharf = analogTrace(wave, { riseTime: 0, samplesPerUnit: 16 });
    const weich = analogTrace(wave, { riseTime: 0.5, samplesPerUnit: 16 });
    // Bei der scharfen Kurve sind alle Werte ±1; bei der weichen gibt es Werte dazwischen.
    const zwischen = (s: number[]) => s.some((v) => Math.abs(v) < 0.9);
    expect(zwischen(scharf.samples)).toBe(false);
    expect(zwischen(weich.samples)).toBe(true);
  });

  it('ist mit gleichem Startwert reproduzierbar, mit Rauschen aber verschieden', () => {
    const a = analogTrace(wave, { noise: 0.1, seed: 7 });
    const b = analogTrace(wave, { noise: 0.1, seed: 7 });
    const c = analogTrace(wave, { noise: 0.1, seed: 8 });
    expect(a.samples).toEqual(b.samples);
    expect(a.samples).not.toEqual(c.samples);
  });

  it('nutzt die Standardauflösung', () => {
    expect(analogTrace(wave).samplesPerUnit).toBe(DEFAULT_SAMPLES_PER_UNIT);
  });
});

describe('analogFromLoss', () => {
  it('ist bei 0 % ideal', () => {
    expect(analogFromLoss(0)).toEqual({ attenuation: 0, riseTime: 0, noise: 0 });
  });

  it('steigt mit dem Verlust', () => {
    const low = analogFromLoss(25);
    const high = analogFromLoss(100);
    expect(high.attenuation!).toBeGreaterThan(low.attenuation!);
    expect(high.riseTime!).toBeGreaterThan(low.riseTime!);
    expect(high.noise!).toBeGreaterThan(low.noise!);
    expect(high.attenuation!).toBeLessThanOrEqual(1);
  });
});
