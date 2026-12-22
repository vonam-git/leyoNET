import { describe, expect, it } from 'vitest';
import { analogFromLength, analogFromLoss, analogTrace, DEFAULT_SAMPLES_PER_UNIT } from './analog';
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

  it('verschiebt mit Jitter die Flanken (reproduzierbar)', () => {
    const ohne = analogTrace(wave, { riseTime: 0.2, samplesPerUnit: 16, seed: 3 });
    const mit = analogTrace(wave, { riseTime: 0.2, jitter: 0.4, samplesPerUnit: 16, seed: 3 });
    const mit2 = analogTrace(wave, { riseTime: 0.2, jitter: 0.4, samplesPerUnit: 16, seed: 3 });
    expect(mit.samples).not.toEqual(ohne.samples);
    expect(mit.samples).toEqual(mit2.samples); // deterministisch
    expect(mit.samples.length).toBe(ohne.samples.length);
  });

  it('überlagert mit Reflexion ein Echo', () => {
    const ohne = analogTrace(wave, { samplesPerUnit: 16 });
    const mit = analogTrace(wave, { reflection: 0.4, samplesPerUnit: 16 });
    expect(mit.samples).not.toEqual(ohne.samples);
    // Reflexion 0 lässt die Kurve unverändert.
    expect(analogTrace(wave, { reflection: 0, samplesPerUnit: 16 }).samples).toEqual(ohne.samples);
  });

  it('nutzt für Reflexion keinen Zufall – das Rauschen bleibt gleich', () => {
    const noiseOnly = analogTrace(wave, { noise: 0.1, seed: 5, samplesPerUnit: 8 });
    const withEcho = analogTrace(wave, { noise: 0.1, reflection: 0.3, seed: 5, samplesPerUnit: 8 });
    // Die Reflexion verbraucht keinen Zufall, also ist der Rauschanteil identisch:
    // withEcho - noiseOnly = reines Echo (eine ruhige, nicht verrauschte Differenz).
    const clean = analogTrace(wave, { reflection: 0.3, seed: 5, samplesPerUnit: 8 }).samples;
    const cleanNo = analogTrace(wave, { seed: 5, samplesPerUnit: 8 }).samples;
    for (let i = 0; i < withEcho.samples.length; i++) {
      expect(withEcho.samples[i]! - noiseOnly.samples[i]!).toBeCloseTo(clean[i]! - cleanNo[i]!, 6);
    }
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
    expect(analogFromLoss(0)).toEqual({ attenuation: 0, riseTime: 0, jitter: 0, reflection: 0, noise: 0 });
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

describe('analogFromLength', () => {
  it('ist bei 0 m ideal', () => {
    expect(analogFromLength(0, 'tp')).toEqual({ attenuation: 0, riseTime: 0, jitter: 0, reflection: 0, noise: 0 });
  });

  it('steigt mit der Länge und sättigt an der Medium-Grenze', () => {
    const kurz = analogFromLength(25, 'tp');
    const lang = analogFromLength(100, 'tp');
    const sehrLang = analogFromLength(1000, 'tp');
    expect(lang.attenuation!).toBeGreaterThan(kurz.attenuation!);
    expect(lang.attenuation!).toBeCloseTo(0.7, 3); // volle Grenze bei 100 m (tp)
    expect(sehrLang.attenuation!).toBe(lang.attenuation!); // darüber gesättigt
  });

  it('dämpft Glasfaser über die gleiche Länge schwächer als Twisted-Pair', () => {
    expect(analogFromLength(100, 'fiber').attenuation!).toBeLessThan(analogFromLength(100, 'tp').attenuation!);
  });

  it('nutzt für unbekannte Medien die tp-Grenze', () => {
    expect(analogFromLength(100, 'unbekannt')).toEqual(analogFromLength(100, 'tp'));
  });
});
