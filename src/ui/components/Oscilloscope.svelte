<script lang="ts">
  import { defaultLineCode, LINE_CODES, signalOfBytes, type LineCode, type Medium } from '../../core';
  import { t } from '../../i18n';

  /**
   * Oszilloskop: zeigt das Signal auf dem Kabel als idealisierte Leitungskodierung (aus Bytes,
   * deterministisch, keine Analog-Effekte). Der Lernende wählt den Leitungscode und untersucht
   * die Kurve mit Reglern (Zeitbasis = sichtbare Bits, Verstärkung, Trigger auf die erste Flanke).
   */
  let { medium, frameBytes = [] }: { medium: Medium; frameBytes?: number[] } = $props();

  // Muster als Hex-Bytes; Standard: Präambel (0x55) + SFD (0xD5) – zeigt die Synchronisation.
  const PRESETS: { key: string; hex: string }[] = [
    { key: 'preamble', hex: '55 55 D5' },
    { key: 'alt', hex: '55' },
    { key: 'ones', hex: 'FF' },
    { key: 'zeros', hex: '00' },
  ];

  let code = $state<LineCode>(defaultLineCode(medium));
  let hex = $state('55 55 D5');
  let visibleBits = $state(12);
  let gain = $state(1);
  let trigger = $state(true);
  let start = $state(0);
  let source = $state<'pattern' | 'frame'>('pattern');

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

  /** Senkrechte Bit-Rasterlinien. */
  const bitLines = $derived(Array.from({ length: visibleBits + 1 }, (_, b) => PAD + b * unitsPerBit * dx));

  const maxStart = $derived(Math.max(0, wave.bits - visibleBits));

  /** Anzahl Flanken (Pegelwechsel) in der ganzen Kurve. */
  const edges = $derived(wave.levels.reduce((n, lvl, i) => (i > 0 && lvl !== wave.levels[i - 1] ? n + 1 : n), 0));
</script>

<div class="scope">
  <div class="controls">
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

  <svg viewBox="0 0 {W} {H}" class="screen" role="img" aria-label={t('scope.aria', { code: t(`scope.code.${code}`), bits: wave.bits })}>
    <rect x="0" y="0" width={W} height={H} class="bg" />
    {#each bitLines as x}<line x1={x} y1={PAD} x2={x} y2={H - PAD} class="grid" />{/each}
    <line x1={PAD} y1={midY} x2={W - PAD} y2={midY} class="axis" />
    <line x1={PAD} y1={yFor(1)} x2={W - PAD} y2={yFor(1)} class="level" />
    <line x1={PAD} y1={yFor(-1)} x2={W - PAD} y2={yFor(-1)} class="level" />
    <path d={path} class="trace" />
  </svg>

  <div class="controls">
    <label>{t('scope.timebase')}
      <input type="range" min="4" max="24" step="1" bind:value={visibleBits} />
      <span class="val">{visibleBits} {t('scope.bits')}</span>
    </label>
    <label>{t('scope.gain')}
      <input type="range" min="0.4" max="1.6" step="0.1" bind:value={gain} />
    </label>
    {#if maxStart > 0}
      <label>{t('scope.start')}
        <input type="range" min="0" max={maxStart} step="1" bind:value={start} />
      </label>
    {/if}
    <label class="check"><input type="checkbox" bind:checked={trigger} /> {t('scope.trigger')}</label>
  </div>

  <p class="meas">{t('scope.meas', { bits: wave.bits, edges, low: wave.low, high: wave.high })}</p>
  <p class="muted">{t('scope.note', { bits: wave.bits })}</p>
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
</style>
