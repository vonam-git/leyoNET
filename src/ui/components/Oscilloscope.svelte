<script lang="ts">
  import {
    analogFromLength,
    analogFromLoss,
    analogTrace,
    defaultBitrate,
    defaultLineCode,
    LINE_CODES,
    signalOfBytes,
    type AnalogOptions,
    type LineCode,
    type Medium,
  } from '../../core';
  import { t } from '../../i18n';
  import Knob from './Knob.svelte';

  /**
   * Oszilloskop: zeigt das Signal auf dem Kabel als Leitungskodierung (aus Bytes, deterministisch).
   * Grundmodus = ideale, saubere Kurve. Modus «Realistisch» (vereinfacht) legt Analog-Effekte
   * darüber (Dämpfung, Flankenrundung, Rauschen). Der Lernende wählt den Leitungscode und
   * untersucht die Kurve mit Reglern (Zeitbasis = sichtbare Bits, Verstärkung, Trigger).
   *
   * `variant`: «inline» = kompakte Schieberegler (Seitenpanel). «instrument» = Frontplatte mit
   * Drehknöpfen und Leuchtschirm wie ein echtes Oszilloskop (Fenster).
   */
  let { medium, frameBytes = [], loss = 0, length = 0, variant = 'inline' }: { medium: Medium; frameBytes?: number[]; loss?: number; length?: number; variant?: 'inline' | 'instrument' } = $props();
  const instrument = $derived(variant === 'instrument');

  /** Analog-Vorgabe aus dem Kabel: Länge × Medium hat Vorrang, sonst der Verlust. */
  function cablePreset(): AnalogOptions {
    return length > 0 ? analogFromLength(length, medium) : analogFromLoss(loss);
  }

  // Muster als Hex-Bytes; Standard: Präambel (0x55) + SFD (0xD5) – zeigt die Synchronisation.
  const PRESETS: { key: string; hex: string }[] = [
    { key: 'preamble', hex: '55 55 D5' },
    { key: 'alt', hex: '55' },
    { key: 'ones', hex: 'FF' },
    { key: 'zeros', hex: '00' },
  ];

  // Wählbare Bitraten für die Zeitachse/Bitdauer (Bit/s).
  const BITRATES = [9600, 64_000, 1_000_000, 10_000_000, 100_000_000, 1_000_000_000];
  /** Didaktische Nennamplitude (±1 V) für die Vpp-Anzeige. */
  const NOMINAL_V = 1;

  let code = $state<LineCode>(defaultLineCode(medium));
  let bitrate = $state(defaultBitrate(medium));
  let hex = $state('55 55 D5');
  let visibleBits = $state(12);
  let gain = $state(1);
  let trigger = $state(true);
  let start = $state(0);
  let source = $state<'pattern' | 'frame'>('pattern');

  // Analog-Modus (Stufe 2): vereinfachte Effekte über der idealen Kurve.
  const preset = cablePreset();
  let realistic = $state(loss > 0 || length > 0);
  let atten = $state(preset.attenuation ?? 0.3);
  let rise = $state(preset.riseTime ?? 0.25);
  let jit = $state(preset.jitter ?? 0);
  let refl = $state(preset.reflection ?? 0);
  let noise = $state(preset.noise ?? 0.05);
  const SPU = 16;

  let eye = $state(false);

  function fromCable() {
    const p = cablePreset();
    atten = p.attenuation ?? 0;
    rise = p.riseTime ?? 0;
    jit = p.jitter ?? 0;
    refl = p.reflection ?? 0;
    noise = p.noise ?? 0;
  }

  const hasFrame = $derived(frameBytes.length > 0);
  const patternBytes = $derived(
    hex
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((h) => parseInt(h, 16))
      .filter((n) => Number.isFinite(n) && n >= 0 && n <= 255)
      .slice(0, 64),
  );
  const bytes = $derived(source === 'frame' && hasFrame ? frameBytes.slice(0, 48) : patternBytes);

  const wave = $derived(signalOfBytes(bytes, code));

  /** Erster Teilschritt mit steigender Flanke (tief → hoch) für den Trigger. */
  const triggerIndex = $derived.by(() => {
    if (!trigger) return 0;
    for (let i = 1; i < wave.levels.length; i++) if (wave.levels[i - 1]! < wave.levels[i]!) return i;
    return 0;
  });

  // Zeichenfläche
  const W = 520;
  const H = 180;
  const PAD = 14;

  const unitsPerBit = $derived(wave.unitsPerBit);
  const unitsVisible = $derived(Math.max(1, visibleBits * unitsPerBit));
  const offset = $derived(Math.min(start * unitsPerBit + triggerIndex, Math.max(0, wave.levels.length - 1)));
  const dx = $derived((W - 2 * PAD) / unitsVisible);
  const midY = H / 2;

  function yFor(level: number): number {
    return midY - level * Math.min(H / 2 - PAD, (H / 2 - PAD) * gain);
  }

  /** Stückweise konstante Kurve als SVG-Pfad. */
  const path = $derived.by(() => {
    const levels = wave.levels.slice(offset, offset + unitsVisible);
    if (!levels.length) return '';
    let d = `M ${PAD} ${yFor(levels[0]!)}`;
    for (let i = 0; i < levels.length; i++) {
      const x0 = PAD + i * dx;
      const x1 = PAD + (i + 1) * dx;
      const y = yFor(levels[i]!);
      d += ` L ${x0} ${y} L ${x1} ${y}`;
    }
    return d;
  });

  /** Abgetastete Analog-Kurve und ihr SVG-Pfad (nur im Modus «Realistisch»). */
  const trace = $derived(
    realistic
      ? analogTrace(wave, { attenuation: atten, riseTime: rise, jitter: jit, reflection: refl, noise, samplesPerUnit: SPU, seed: 1 })
      : null,
  );
  const analogPath = $derived.by(() => {
    if (!trace) return '';
    const from = offset * SPU;
    const to = (offset + unitsVisible) * SPU;
    const dxs = (W - 2 * PAD) / (unitsVisible * SPU);
    let d = '';
    for (let i = from; i < to && i < trace.samples.length; i++) {
      const x = PAD + (i - from) * dxs;
      const y = yFor(trace.samples[i]!);
      d += `${d ? ' L' : 'M'} ${x.toFixed(2)} ${y.toFixed(2)}`;
    }
    return d;
  });

  // Augendiagramm: alle Signalabschnitte von je zwei Teilschritten übereinanderlegen.
  const EYE_W = 180;
  const EYE_H = 130;
  const eyeMid = EYE_H / 2;
  const eyeSlices = $derived.by(() => {
    if (!trace || !eye) return [];
    const win = 2 * SPU;
    const paths: string[] = [];
    for (let i = 0; i + win < trace.samples.length && paths.length < 256; i += SPU) {
      let d = '';
      for (let s = 0; s <= win; s++) {
        const x = PAD + (s / win) * (EYE_W - 2 * PAD);
        const y = eyeMid - trace.samples[i + s]! * (EYE_H / 2 - PAD) * 0.9;
        d += `${s ? ' L' : 'M'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      }
      paths.push(d);
    }
    return paths;
  });

  /** Senkrechte Bit-Rasterlinien. */
  const bitLines = $derived(Array.from({ length: visibleBits + 1 }, (_, b) => PAD + b * unitsPerBit * dx));

  const maxStart = $derived(Math.max(0, wave.bits - visibleBits));

  /** Anzahl Flanken (Pegelwechsel) in der ganzen Kurve. */
  const edges = $derived(wave.levels.reduce((n, lvl, i) => (i > 0 && lvl !== wave.levels[i - 1] ? n + 1 : n), 0));

  /** Spitze-Spitze-Spannung: aus der Analogkurve gemessen, sonst aus den idealen Pegeln. */
  const vpp = $derived.by(() => {
    const s = trace?.samples;
    const span = s && s.length ? Math.max(...s) - Math.min(...s) : wave.high - wave.low;
    return span * NOMINAL_V;
  });

  /** Bitdauer in Sekunden (1 / Bitrate). */
  const bitSeconds = $derived(1 / bitrate);

  /**
   * Symbolrate (Baud) = Bitrate × Teilschritte je Bit: Manchester signalisiert zwei Symbole je Bit
   * (doppelte Symbolrate), NRZ/NRZI/MLT-3 eines (Symbolrate = Bitrate).
   */
  const symbolRate = $derived(bitrate * wave.unitsPerBit);

  function fmtDuration(s: number): string {
    if (s >= 1) return `${s.toPrecision(3)} s`;
    if (s >= 1e-3) return `${(s * 1e3).toPrecision(3)} ms`;
    if (s >= 1e-6) return `${(s * 1e6).toPrecision(3)} µs`;
    return `${(s * 1e9).toPrecision(3)} ns`;
  }

  function fmtRate(r: number): string {
    if (r >= 1e9) return `${r / 1e9} Gbit/s`;
    if (r >= 1e6) return `${r / 1e6} Mbit/s`;
    if (r >= 1e3) return `${r / 1e3} kbit/s`;
    return `${r} bit/s`;
  }

  function fmtBaud(r: number): string {
    if (r >= 1e9) return `${r / 1e9} GBd`;
    if (r >= 1e6) return `${r / 1e6} MBd`;
    if (r >= 1e3) return `${r / 1e3} kBd`;
    return `${r} Bd`;
  }
</script>

<div class="scope" class:instrument>
  {#if instrument}<div class="brand">leyoSCOPE <span>DSO-1</span></div>{/if}
  <div class="controls top">
    <label>{t('scope.code')}
      <select bind:value={code}>
        {#each LINE_CODES as c}<option value={c}>{t(`scope.code.${c}`)}</option>{/each}
      </select>
    </label>
    {#if hasFrame}
      <label>{t('scope.source')}
        <select bind:value={source}>
          <option value="pattern">{t('scope.source.pattern')}</option>
          <option value="frame">{t('scope.source.frame')}</option>
        </select>
      </label>
    {/if}
    {#if source === 'pattern' || !hasFrame}
      <label>{t('scope.pattern')}
        <input class="hex" bind:value={hex} spellcheck="false" autocomplete="off" aria-label={t('scope.pattern')} />
      </label>
      <div class="presets">
        {#each PRESETS as p}<button type="button" onclick={() => (hex = p.hex)}>{t(`scope.preset.${p.key}`)}</button>{/each}
      </div>
    {/if}
  </div>

  <div class="stage">
    <svg viewBox="0 0 {W} {H}" class="screen" role="img" aria-label={t('scope.aria', { code: t(`scope.code.${code}`), bits: wave.bits })}>
      <rect x="0" y="0" width={W} height={H} class="bg" />
      {#each bitLines as x}<line x1={x} y1={PAD} x2={x} y2={H - PAD} class="grid" />{/each}
      <line x1={PAD} y1={midY} x2={W - PAD} y2={midY} class="axis" />
      <line x1={PAD} y1={yFor(1)} x2={W - PAD} y2={yFor(1)} class="level" />
      <line x1={PAD} y1={yFor(-1)} x2={W - PAD} y2={yFor(-1)} class="level" />
      {#if realistic}
        <path d={path} class="ideal" />
        <path d={analogPath} class="trace" />
      {:else}
        <path d={path} class="trace" />
      {/if}
    </svg>
  </div>

  {#if instrument}
    <div class="deck">
      <fieldset class="group">
        <legend>{t('scope.grp.horizontal')}</legend>
        <Knob bind:value={visibleBits} min={4} max={24} step={1} label={t('scope.timebase')} readout={`${visibleBits} ${t('scope.bits')}`} />
        {#if maxStart > 0}
          <Knob bind:value={start} min={0} max={maxStart} step={1} label={t('scope.start')} readout={`${start}`} />
        {/if}
        <label class="selector">
          <span>{t('scope.bitrate')}</span>
          <select bind:value={bitrate}>
            {#each BITRATES as r}<option value={r}>{fmtRate(r)}</option>{/each}
          </select>
        </label>
      </fieldset>
      <fieldset class="group">
        <legend>{t('scope.grp.vertical')}</legend>
        <Knob bind:value={gain} min={0.4} max={1.6} step={0.1} label={t('scope.gain')} readout={`${gain.toFixed(1)}×`} />
      </fieldset>
      <fieldset class="group buttons">
        <legend>{t('scope.grp.mode')}</legend>
        <button type="button" class="lamp" class:on={trigger} onclick={() => (trigger = !trigger)}>{t('scope.trigger')}</button>
        <button type="button" class="lamp" class:on={realistic} onclick={() => (realistic = !realistic)}>{t('scope.realistic')}</button>
        {#if realistic}<button type="button" class="lamp" class:on={eye} onclick={() => (eye = !eye)}>{t('scope.eye')}</button>{/if}
      </fieldset>
      {#if realistic}
        <fieldset class="group">
          <legend>{t('scope.grp.analog')}</legend>
          <Knob bind:value={atten} min={0} max={0.9} step={0.05} label={t('scope.atten')} readout={atten.toFixed(2)} />
          <Knob bind:value={rise} min={0} max={0.8} step={0.05} label={t('scope.rise')} readout={rise.toFixed(2)} />
          <Knob bind:value={jit} min={0} max={1} step={0.05} label={t('scope.jitter')} readout={jit.toFixed(2)} />
          <Knob bind:value={refl} min={0} max={0.6} step={0.05} label={t('scope.reflection')} readout={refl.toFixed(2)} />
          <Knob bind:value={noise} min={0} max={0.3} step={0.01} label={t('scope.noise')} readout={noise.toFixed(2)} />
          <button type="button" class="deck-btn" onclick={fromCable}>{t('scope.fromCable')}</button>
        </fieldset>
      {/if}
    </div>
  {:else}
    <div class="controls">
      <label>{t('scope.timebase')}
        <input type="range" min="4" max="24" step="1" bind:value={visibleBits} />
        <span class="val">{visibleBits} {t('scope.bits')}</span>
      </label>
      <label>{t('scope.gain')}
        <input type="range" min="0.4" max="1.6" step="0.1" bind:value={gain} />
      </label>
      <label>{t('scope.bitrate')}
        <select bind:value={bitrate}>
          {#each BITRATES as r}<option value={r}>{fmtRate(r)}</option>{/each}
        </select>
      </label>
      {#if maxStart > 0}
        <label>{t('scope.start')}
          <input type="range" min="0" max={maxStart} step="1" bind:value={start} />
        </label>
      {/if}
      <label class="check"><input type="checkbox" bind:checked={trigger} /> {t('scope.trigger')}</label>
      <label class="check"><input type="checkbox" bind:checked={realistic} /> {t('scope.realistic')}</label>
    </div>

    {#if realistic}
      <div class="controls">
        <label>{t('scope.atten')}
          <input type="range" min="0" max="0.9" step="0.05" bind:value={atten} />
        </label>
        <label>{t('scope.rise')}
          <input type="range" min="0" max="0.8" step="0.05" bind:value={rise} />
        </label>
        <label>{t('scope.jitter')}
          <input type="range" min="0" max="1" step="0.05" bind:value={jit} />
        </label>
        <label>{t('scope.reflection')}
          <input type="range" min="0" max="0.6" step="0.05" bind:value={refl} />
        </label>
        <label>{t('scope.noise')}
          <input type="range" min="0" max="0.3" step="0.01" bind:value={noise} />
        </label>
        <button type="button" onclick={fromCable}>{t('scope.fromCable')}</button>
        <label class="check"><input type="checkbox" bind:checked={eye} /> {t('scope.eye')}</label>
      </div>
    {/if}
  {/if}

  {#if realistic && eye}
    <figure class="eye">
      <svg viewBox="0 0 {EYE_W} {EYE_H}" role="img" aria-label={t('scope.eye')}>
        <rect x="0" y="0" width={EYE_W} height={EYE_H} class="bg" />
        <line x1={EYE_W / 2} y1={PAD} x2={EYE_W / 2} y2={EYE_H - PAD} class="grid" />
        <line x1={PAD} y1={eyeMid} x2={EYE_W - PAD} y2={eyeMid} class="axis" />
        {#each eyeSlices as d}<path {d} class="eye-trace" />{/each}
      </svg>
      <figcaption class="muted">{t('scope.eyeHint')}</figcaption>
    </figure>
  {/if}

  <p class="meas">
    {t('scope.meas', { vpp: `${vpp.toFixed(2)} V`, dur: fmtDuration(bitSeconds), sym: fmtBaud(symbolRate), bits: wave.bits, edges })}
  </p>
  <p class="muted">{realistic ? t('scope.noteAnalog') : t('scope.note', { bits: wave.bits })}</p>
</div>

<style>
  .scope {
    display: grid;
    gap: 8px;
  }
  .screen {
    width: 100%;
    border-radius: 8px;
    border: 1px solid var(--border);
  }
  .bg {
    fill: #0b1020;
  }
  .grid {
    stroke: #26314f;
    stroke-width: 1;
  }
  .axis {
    stroke: #41507a;
    stroke-width: 1;
  }
  .level {
    stroke: #26314f;
    stroke-width: 1;
    stroke-dasharray: 3 3;
  }
  .trace {
    fill: none;
    stroke: #46d17a;
    stroke-width: 2;
    stroke-linejoin: round;
  }
  .ideal {
    fill: none;
    stroke: #41507a;
    stroke-width: 1;
    stroke-dasharray: 2 3;
  }
  .eye {
    margin: 0;
    display: grid;
    gap: 4px;
    justify-items: start;
  }
  .eye svg {
    width: 180px;
    max-width: 100%;
    border-radius: 8px;
    border: 1px solid var(--border);
  }
  .eye-trace {
    fill: none;
    stroke: #46d17a;
    stroke-width: 1;
    opacity: 0.22;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    font-size: 0.8rem;
  }
  .controls label {
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }
  .hex {
    width: 9rem;
    font-family: var(--mono, monospace);
  }
  .presets {
    display: flex;
    gap: 4px;
  }
  .presets button {
    font-size: 0.72rem;
    padding: 1px 6px;
  }
  select,
  input {
    font: inherit;
  }
  .val {
    color: var(--muted);
  }
  .muted {
    margin: 0;
    font-size: 0.75rem;
    color: var(--muted);
  }
  .meas {
    margin: 0;
    font-size: 0.78rem;
    font-family: var(--mono, monospace);
  }

  /* --- Instrumenten-Variante: Frontplatte mit Drehknöpfen ------------------ */
  .scope.instrument {
    gap: 10px;
    padding: 14px;
    border-radius: 14px;
    background: linear-gradient(180deg, #2b3140, #1b2029);
    border: 1px solid #0a0d14;
    box-shadow: inset 0 1px 0 #3d4556, 0 10px 24px rgba(0, 0, 0, 0.35);
    color: #cdd7e6;
  }
  .scope.instrument .brand {
    font-weight: 700;
    letter-spacing: 0.12em;
    color: #46d17a;
    font-size: 0.9rem;
  }
  .scope.instrument .brand span {
    color: #7f8ca3;
    font-weight: 500;
    font-size: 0.72rem;
  }
  .scope.instrument .top {
    gap: 12px;
  }
  .scope.instrument .top :global(select),
  .scope.instrument .top .hex,
  .scope.instrument .selector select {
    background: #11151d;
    color: #cfe;
    border: 1px solid #0a0d14;
    border-radius: 6px;
    padding: 3px 6px;
  }
  .scope.instrument .top label,
  .scope.instrument .top .presets button {
    color: #9fb0c8;
  }
  .stage {
    border-radius: 10px;
  }
  .scope.instrument .stage {
    padding: 10px;
    background: #05070c;
    border: 2px solid #0a0d14;
    box-shadow: inset 0 0 18px rgba(70, 209, 122, 0.12), inset 0 0 0 1px #141a26;
  }
  .scope.instrument .screen {
    border: none;
    border-radius: 4px;
  }
  .deck {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: flex-start;
  }
  .group {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: flex-end;
    margin: 0;
    padding: 8px 12px 10px;
    border: 1px solid #0a0d14;
    border-radius: 10px;
    background: linear-gradient(180deg, #232935, #1a1f28);
  }
  .group legend {
    padding: 0 6px;
    font-size: 0.6rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: #7f8ca3;
  }
  .group.buttons {
    align-items: center;
    gap: 8px;
  }
  .selector {
    display: inline-flex;
    flex-direction: column;
    gap: 3px;
    font-size: 0.62rem;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: #9fb0c8;
  }
  .lamp {
    position: relative;
    padding: 6px 12px 6px 22px;
    font-size: 0.72rem;
    color: #cdd7e6;
    background: #11151d;
    border: 1px solid #0a0d14;
    border-radius: 6px;
    cursor: pointer;
  }
  .lamp::before {
    content: '';
    position: absolute;
    left: 8px;
    top: 50%;
    transform: translateY(-50%);
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #33404f;
    box-shadow: inset 0 0 2px #000;
  }
  .lamp.on::before {
    background: #46d17a;
    box-shadow: 0 0 6px #46d17a;
  }
  .deck-btn {
    padding: 6px 12px;
    font-size: 0.72rem;
    color: #cdd7e6;
    background: #11151d;
    border: 1px solid #0a0d14;
    border-radius: 6px;
    cursor: pointer;
  }
  .scope.instrument .meas,
  .scope.instrument .muted {
    color: #9fb0c8;
  }
</style>
