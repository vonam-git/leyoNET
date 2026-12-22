/**
 * Analog-Effekte auf der idealen Leitungskodierung (Oszilloskop Stufe 2).
 *
 * `signal.ts` liefert eine ideale, stückweise konstante Kurve. Dieses Modul formt daraus eine
 * **abgetastete, verrauschte und verschliffene** Kurve, wie sie am realen Kabel ankommt –
 * **stark vereinfacht und didaktisch**, nicht als physikalisch exakte Leitungssimulation.
 *
 * Modelliert werden die drei dominanten Effekte:
 * - **Dämpfung:** die Amplitude nimmt mit Länge/Verlust ab (Faktor auf den Pegel).
 * - **Bandbegrenzung (Anstiegszeit):** endliche Bandbreite rundet die Flanken ab. Modelliert als
 *   einpoliger Tiefpass (RC-Glied) – die klassische Ursache verschliffener Kanten auf Kupfer.
 * - **Rauschen:** additives, gleichverteiltes Rauschen (deterministisch über einen Startwert,
 *   damit die Ansicht ruhig bleibt und Tests reproduzierbar sind).
 *
 * Jitter (Zeitzittern der Flanken) und Reflexionen sind bewusst noch nicht enthalten.
 */

import type { Waveform } from './signal';

/** Parameter der Analog-Nachbildung (alle 0 = ideale Kurve). */
export interface AnalogOptions {
  /** Dämpfung 0…1: Anteil der verlorenen Amplitude (0 = keine, 0.5 = halbe Höhe). */
  attenuation?: number;
  /** Anstiegszeit 0…1: Flankenrundung als Bruchteil eines Teilschritts (0 = ideal scharf). */
  riseTime?: number;
  /** Rauschen 0…1: Amplitude des additiven Rauschens, bezogen auf die volle Höhe. */
  noise?: number;
  /** Abtastpunkte je Teilschritt (Auflösung der Kurve). */
  samplesPerUnit?: number;
  /** Startwert des Zufallsgenerators (gleicher Wert ⇒ gleiche Kurve). */
  seed?: number;
}

/** Abgetastete Analog-Kurve. */
export interface AnalogTrace {
  /** Spannungswerte je Abtastpunkt. */
  samples: number[];
  /** Abtastpunkte je Teilschritt (zum Umrechnen auf Bits via `Waveform.unitsPerBit`). */
  samplesPerUnit: number;
}

export const DEFAULT_SAMPLES_PER_UNIT = 16;

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** Kleiner, schneller Zufallsgenerator mit festem Startwert (Mulberry32): gleiche Startwerte, gleiche Kurve. */
function seededRandom(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = state;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Ideale Kurvenform mit Analog-Effekten abtasten. Reine Funktion: gleiche Eingaben ⇒ gleiche Ausgabe.
 */
export function analogTrace(wave: Waveform, options: AnalogOptions = {}): AnalogTrace {
  const attenuation = clamp01(options.attenuation ?? 0);
  const riseTime = clamp01(options.riseTime ?? 0);
  const noise = clamp01(options.noise ?? 0);
  const spu = Math.max(1, Math.round(options.samplesPerUnit ?? DEFAULT_SAMPLES_PER_UNIT));
  const rand = seededRandom(options.seed ?? 1);

  const gain = 1 - attenuation;
  // Zeitkonstante des Tiefpasses in Abtastpunkten; daraus der Glättungsfaktor alpha.
  const tau = riseTime * spu;
  const alpha = tau > 0 ? 1 - Math.exp(-1 / tau) : 1;

  const samples: number[] = [];
  let value = wave.levels.length ? wave.levels[0]! * gain : 0;
  for (let u = 0; u < wave.levels.length; u++) {
    const target = wave.levels[u]! * gain;
    for (let s = 0; s < spu; s++) {
      value += (target - value) * alpha; // einpoliger Tiefpass: Flanke läuft dem Ziel nach
      const n = noise > 0 ? (rand() * 2 - 1) * noise : 0;
      samples.push(value + n);
    }
  }
  return { samples, samplesPerUnit: spu };
}

/**
 * Didaktische Vorauswahl der Analog-Parameter aus dem Kabelverlust (0…100 %).
 * Mehr Verlust ⇒ mehr Dämpfung, trägere Flanken und mehr Rauschen. Nur ein Vorschlag;
 * im Oszilloskop frei einstellbar.
 */
export function analogFromLoss(loss: number): AnalogOptions {
  const q = clamp01((loss ?? 0) / 100);
  return {
    attenuation: Number((q * 0.7).toFixed(3)),
    riseTime: Number((q * 0.4).toFixed(3)),
    noise: Number((q * 0.15).toFixed(3)),
  };
}
