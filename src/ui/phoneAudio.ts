/**
 * Töne des IP-Telefons, selbst erzeugt mit WebAudio (keine Aufnahmen, keine fremden Klänge):
 * Wähltöne (DTMF, ITU-T Q.23), Rufton, Besetztton, Klingeln und eine Hörprobe.
 *
 * Die Hörprobe ist eine synthetische Stimme (Formant-Synthese: Stimmimpulse durch drei
 * Resonatoren je Vokal), abgetastet mit 8 kHz und durch G.711 µ-law kodiert und wieder
 * dekodiert (ITU-T G.711), wie im echten Telefon. Dann wird sie in 20-ms-Pakete zerlegt:
 * Pakete, die in der Simulation verloren gingen oder später als der Jitter-Puffer ankamen,
 * fehlen (Stille). So hört man, was die gemessenen Werte bedeuten.
 */

export const SAMPLE_RATE = 8000;
export const FRAME_SAMPLES = 160;

/** DTMF-Frequenzen (Hz): Zeile und Spalte der Taste (ITU-T Q.23). */
export const DTMF: Record<string, [number, number]> = {
  '1': [697, 1209],
  '2': [697, 1336],
  '3': [697, 1477],
  '4': [770, 1209],
  '5': [770, 1336],
  '6': [770, 1477],
  '7': [852, 1209],
  '8': [852, 1336],
  '9': [852, 1477],
  '*': [941, 1209],
  '0': [941, 1336],
  '#': [941, 1477],
};

// --- G.711 µ-law --------------------------------------------------------------------------

const BIAS = 0x84;
const CLIP = 32635;

/** 16-Bit-Abtastwert → 8 Bit µ-law. */
export function ulawEncode(sample: number): number {
  let s = Math.max(-32768, Math.min(32767, Math.round(sample)));
  const sign = s < 0 ? 0x80 : 0;
  if (sign) s = -s;
  if (s > CLIP) s = CLIP;
  s += BIAS;
  let exponent = 7;
  for (let mask = 0x4000; (s & mask) === 0 && exponent > 0; exponent--, mask >>= 1);
  const mantissa = (s >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

/** 8 Bit µ-law → 16-Bit-Abtastwert. */
export function ulawDecode(code: number): number {
  const u = ~code & 0xff;
  const sign = u & 0x80;
  const exponent = (u >> 4) & 0x07;
  const mantissa = u & 0x0f;
  const s = (((mantissa << 3) + BIAS) << exponent) - BIAS;
  return sign ? -s : s;
}

// --- Synthetische Stimme ------------------------------------------------------------------

/** Formanten (Hz) der Vokale a, e, i, o, u, grob nach Messungen an Erwachsenenstimmen. */
const VOWELS: [number, number, number][] = [
  [730, 1090, 2440],
  [530, 1840, 2480],
  [270, 2290, 3010],
  [570, 840, 2410],
  [300, 870, 2240],
];
/** Silben der Hörprobe: Vokal-Index und Grundfrequenz (Satzmelodie). */
const SYLLABLES: [number, number][] = [
  [0, 130],
  [2, 142],
  [1, 136],
  [3, 124],
  [0, 128],
  [4, 118],
  [1, 132],
  [2, 146],
  [3, 126],
  [0, 112],
];

/**
 * `frames` × 20 ms synthetische Stimme (16 Bit, 8 kHz). Deterministisch, damit die Hörprobe
 * immer gleich klingt und nur die Netzwerkfehler den Unterschied machen.
 */
export function speechSamples(frames: number): Float64Array {
  const n = frames * FRAME_SAMPLES;
  const out = new Float64Array(n);
  const syllable = 0.28 * SAMPLE_RATE;
  const pause = 0.06 * SAMPLE_RATE;
  const state = VOWELS[0]!.map(() => [0, 0]);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const k = Math.floor(i / (syllable + pause));
    const pos = i - k * (syllable + pause);
    const [vowel, f0] = SYLLABLES[k % SYLLABLES.length]!;
    const voiced = pos < syllable;
    // Hüllkurve: weich ein- und ausblenden, damit keine Klicks entstehen.
    const env = voiced ? Math.min(1, pos / 300, (syllable - pos) / 400) : 0;
    const pitch = f0 * (1 + 0.04 * Math.sin((2 * Math.PI * pos) / syllable));
    phase += pitch / SAMPLE_RATE;
    // Stimmimpuls: kurzer Puls je Periode plus etwas Hauch.
    const pulse = phase >= 1 ? 1 : 0;
    if (phase >= 1) phase -= 1;
    const breath = (((i * 1103515245 + 12345) >>> 16) % 1000) / 1000 - 0.5;
    const source = voiced ? pulse * env + 0.02 * breath * env : 0;
    let y = 0;
    VOWELS[vowel]!.forEach((f, j) => {
      const bw = 60 + 40 * j;
      const r = Math.exp((-Math.PI * bw) / SAMPLE_RATE);
      const a1 = 2 * r * Math.cos((2 * Math.PI * f) / SAMPLE_RATE);
      const a2 = -r * r;
      const s = state[j]!;
      const v = a1 * s[0]! + a2 * s[1]! + source * (1 - r);
      s[1] = s[0]!;
      s[0] = v;
      y += v / (j + 1);
    });
    out[i] = y * 30000;
  }
  // Auf einen festen Pegel bringen (Spitze etwa -6 dB).
  let peak = 1;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < n; i++) out[i] = (out[i]! / peak) * 16000;
  return out;
}

export interface SampleResult {
  /** Abtastwerte nach µ-law und Verlust, -1 … 1. */
  samples: Float32Array;
  /** Pakete, die fehlen: verloren bzw. zu spät für den Jitter-Puffer. */
  lost: number;
  late: number;
}

/**
 * Hörprobe aus den gemessenen Laufzeiten: je Paket der Wert aus `trace` (ms, -1 = verloren).
 * Ein Paket, das mehr als `bufferMs` nach dem schnellsten ankam, kommt zu spät und fehlt.
 */
export function degrade(trace: readonly number[], bufferMs = 60): SampleResult {
  const frames = trace.length;
  const voice = speechSamples(frames);
  const arrived = trace.filter((x) => x >= 0);
  const base = arrived.length ? Math.min(...arrived) : 0;
  const samples = new Float32Array(frames * FRAME_SAMPLES);
  let lost = 0;
  let late = 0;
  for (let f = 0; f < frames; f++) {
    const transit = trace[f]!;
    const missing = transit < 0;
    const tooLate = !missing && transit - base > bufferMs;
    if (missing) lost++;
    if (tooLate) late++;
    if (missing || tooLate) continue;
    for (let i = 0; i < FRAME_SAMPLES; i++) {
      const at = f * FRAME_SAMPLES + i;
      samples[at] = ulawDecode(ulawEncode(voice[at]!)) / 32768;
    }
  }
  return { samples, lost, late };
}

// --- Abspielen ----------------------------------------------------------------------------

let context: AudioContext | null = null;

function audio(): AudioContext | null {
  const Ctor = typeof window !== 'undefined' ? window.AudioContext : undefined;
  if (!Ctor) return null;
  context ??= new Ctor();
  if (context.state === 'suspended') void context.resume();
  return context;
}

/** Wählton einer Taste (120 ms). */
export function playDtmf(key: string) {
  const pair = DTMF[key];
  const ctx = audio();
  if (!pair || !ctx) return;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(0.06, ctx.currentTime + 0.005);
  gain.gain.setValueAtTime(0.06, ctx.currentTime + 0.11);
  gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.12);
  gain.connect(ctx.destination);
  for (const f of pair) {
    const osc = ctx.createOscillator();
    osc.frequency.value = f;
    osc.connect(gain);
    osc.start();
    osc.stop(ctx.currentTime + 0.13);
  }
}

export type ToneKind = 'ringback' | 'busy' | 'ring';

/** Takt der Töne in Sekunden: ein, aus (Rufton und Besetztton mit 425 Hz, wie in der Schweiz üblich). */
const CADENCE: Record<ToneKind, { on: number; off: number; freqs: number[] }> = {
  ringback: { on: 1, off: 4, freqs: [425] },
  busy: { on: 0.5, off: 0.5, freqs: [425] },
  ring: { on: 1.2, off: 2.8, freqs: [880, 1100] },
};

/** Ton im Takt abspielen, bis die zurückgegebene Funktion aufgerufen wird (höchstens 60 s). */
export function playTone(kind: ToneKind): () => void {
  const ctx = audio();
  if (!ctx) return () => {};
  const { on, off, freqs } = CADENCE[kind];
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(ctx.destination);
  const start = ctx.currentTime + 0.02;
  const level = kind === 'ring' ? 0.05 : 0.07;
  for (let t = start; t < start + 60; t += on + off) {
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + 0.01);
    gain.gain.setValueAtTime(level, t + on - 0.01);
    gain.gain.linearRampToValueAtTime(0, t + on);
  }
  const oscs = freqs.map((f, i) => {
    const osc = ctx.createOscillator();
    osc.frequency.value = f;
    // Klingeln: zwei Töne im Wechsel (25 Hz Triller).
    if (kind === 'ring') {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.type = 'square';
      lfo.frequency.value = 12.5;
      depth.gain.value = i === 0 ? 110 : -110;
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(start);
      lfo.stop(start + 60);
    }
    osc.connect(gain);
    osc.start(start);
    osc.stop(start + 60);
    return osc;
  });
  return () => {
    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(0, now);
    for (const o of oscs) {
      try {
        o.stop(now + 0.01);
      } catch {
        /* schon gestoppt */
      }
    }
  };
}

/** Hörprobe abspielen; liefert die Auswertung (verlorene und zu späte Pakete). */
export function playSample(trace: readonly number[], bufferMs = 60): SampleResult | null {
  const ctx = audio();
  if (!ctx || trace.length === 0) return null;
  const result = degrade(trace.slice(-250), bufferMs);
  const buffer = ctx.createBuffer(1, result.samples.length, SAMPLE_RATE);
  buffer.copyToChannel(result.samples as Float32Array<ArrayBuffer>, 0);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const gain = ctx.createGain();
  gain.gain.value = 0.6;
  src.connect(gain).connect(ctx.destination);
  src.start();
  return result;
}
