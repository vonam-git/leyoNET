/**
 * Analog-Effekte auf der idealen Leitungskodierung (Oszilloskop Stufe 2).
 *
 * `signal.ts` liefert eine ideale, stückweise konstante Kurve. Dieses Modul formt daraus eine
 * **abgetastete, verrauschte und verschliffene** Kurve, wie sie am realen Kabel ankommt –
 * **stark vereinfacht und didaktisch**, nicht als physikalisch exakte Leitungssimulation.
 *
 * Modelliert werden die wichtigsten Effekte:
 * - **Dämpfung:** die Amplitude nimmt mit Länge/Verlust ab (Faktor auf den Pegel).
 * - **Bandbegrenzung (Anstiegszeit):** endliche Bandbreite rundet die Flanken ab. Modelliert als
 *   einpoliger Tiefpass (RC-Glied) – die klassische Ursache verschliffener Kanten auf Kupfer.
 * - **Jitter:** die Flanken zittern zeitlich – jede Teilschritt-Grenze wird zufällig etwas früher
 *   oder später gelegt (deterministisch, eigener Zufallsstrom).
 * - **Reflexion:** ein gedämpftes, verzögertes Echo des Signals überlagert sich (Impedanzsprung).
 * - **Rauschen:** additives, gleichverteiltes Rauschen.
 *
 * Alles deterministisch über Startwerte, damit die Ansicht ruhig bleibt und Tests reproduzierbar
 * sind. Jitter und Rauschen nutzen getrennte Zufallsströme, damit das eine das andere nicht ändert.
 */

import type { Waveform } from './signal';

/** Parameter der Analog-Nachbildung (alle 0 = ideale Kurve). */
export interface AnalogOptions {
  /** Dämpfung 0…1: Anteil der verlorenen Amplitude (0 = keine, 0.5 = halbe Höhe). */
  attenuation?: number;
  /** Anstiegszeit 0…1: Flankenrundung als Bruchteil eines Teilschritts (0 = ideal scharf). */
  riseTime?: number;
  /** Jitter 0…1: zeitliches Zittern der Flanken, als Bruchteil eines Teilschritts (max ~0.45). */
  jitter?: number;
  /** Reflexion 0…1: Stärke des verzögerten Echos (0 = keine). */
  reflection?: number;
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
/** Maximale Flankenverschiebung durch Jitter, als Bruchteil eines Teilschritts (< 0.5, damit die Grenzen geordnet bleiben). */
const MAX_JITTER = 0.45;
/** Verzögerung des Echos in Teilschritten. */
const REFLECTION_DELAY = 1.5;

export function analogTrace(wave: Waveform, options: AnalogOptions = {}): AnalogTrace {
  const attenuation = clamp01(options.attenuation ?? 0);
  const riseTime = clamp01(options.riseTime ?? 0);
  const jitter = clamp01(options.jitter ?? 0);
  const reflection = clamp01(options.reflection ?? 0);
  const noise = clamp01(options.noise ?? 0);
  const spu = Math.max(1, Math.round(options.samplesPerUnit ?? DEFAULT_SAMPLES_PER_UNIT));
  const seed = options.seed ?? 1;
  const jrand = seededRandom(seed ^ 0x9e3779b9); // eigener Strom für den Jitter
  const nrand = seededRandom(seed); // eigener Strom für das Rauschen

  const gain = 1 - attenuation;
  // Zeitkonstante des Tiefpasses in Abtastpunkten; daraus der Glättungsfaktor alpha.
  const tau = riseTime * spu;
  const alpha = tau > 0 ? 1 - Math.exp(-1 / tau) : 1;
  const n = wave.levels.length;

  // Jitter: jede Teilschritt-Grenze zufällig etwas verschieben (in Abtastpunkten).
  const maxShift = jitter * MAX_JITTER * spu;
  const boundary = (k: number) => k * spu + (maxShift > 0 && k > 0 && k < n ? (jrand() * 2 - 1) * maxShift : 0);
  const shifts = maxShift > 0 ? Array.from({ length: n }, (_, k) => boundary(k)) : null;
  const edgeAt = (k: number) => (shifts ? shifts[k]! : k * spu);

  // Saubere, bandbegrenzte Kurve (ohne Reflexion und Rauschen).
  const total = n * spu;
  const clean: number[] = new Array(total);
  let value = n ? wave.levels[0]! * gain : 0;
  let u = 0;
  for (let i = 0; i < total; i++) {
    while (u + 1 < n && i >= edgeAt(u + 1)) u++; // Flanke (ggf. verschoben) erreicht
    const target = wave.levels[u]! * gain;
    value += (target - value) * alpha; // einpoliger Tiefpass: Flanke läuft dem Ziel nach
    clean[i] = value;
  }

  // Reflexion (verzögertes Echo) und Rauschen überlagern.
  const delay = Math.max(1, Math.round(REFLECTION_DELAY * spu));
  const samples: number[] = new Array(total);
  for (let i = 0; i < total; i++) {
    const echo = reflection > 0 && i - delay >= 0 ? reflection * clean[i - delay]! : 0;
    const noiseValue = noise > 0 ? (nrand() * 2 - 1) * noise : 0;
    samples[i] = clean[i]! + echo + noiseValue;
  }
  return { samples, samplesPerUnit: spu };
}

/**
 * Didaktische Vorauswahl der Analog-Parameter aus dem Kabelverlust (0…100 %).
 * Mehr Verlust ⇒ mehr Dämpfung, trägere Flanken und mehr Rauschen. Nur ein Vorschlag;
 * im Oszilloskop frei einstellbar.
 */
export function analogFromLoss(loss: number): AnalogOptions {
  return optionsFromQuotient(clamp01((loss ?? 0) / 100));
}

function optionsFromQuotient(q: number): AnalogOptions {
  return {
    attenuation: Number((q * 0.7).toFixed(3)),
    riseTime: Number((q * 0.4).toFixed(3)),
    jitter: Number((q * 0.3).toFixed(3)),
    reflection: Number((q * 0.25).toFixed(3)),
    noise: Number((q * 0.15).toFixed(3)),
  };
}

/**
 * Länge (in Metern), ab der das Signal je Medium als stark gedämpft gilt (didaktischer Richtwert).
 * Kupfer altert schnell (tp bis ~100 m), Glasfaser trägt viel weiter; seriell ist kurz.
 */
export const DEGRADE_LENGTH: Record<string, number> = {
  tp: 100,
  coax: 500,
  fiber: 2000,
  serial: 50,
  wireless: 100,
  dsl: 5000,
  cellular: 5000,
};

/**
 * Didaktische Vorauswahl der Analog-Parameter aus Kabellänge (Meter) und Medium. Je näher die
 * Länge an der Medium-Grenze, desto stärker Dämpfung, Flankenrundung, Jitter, Reflexion und Rauschen.
 */
export function analogFromLength(metres: number, medium: string): AnalogOptions {
  const limit = DEGRADE_LENGTH[medium] ?? DEGRADE_LENGTH.tp!;
  return optionsFromQuotient(clamp01((metres ?? 0) / limit));
}
