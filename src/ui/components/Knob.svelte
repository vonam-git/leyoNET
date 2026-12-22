<script lang="ts">
  /**
   * Drehknopf (Potentiometer) wie an einem echten Messgerät. Ziehen (hoch/runter),
   * Mausrad oder Pfeiltasten verstellen den Wert; der Zeiger dreht von −135° bis +135°.
   * Reine Darstellung – der Wert steuert denselben Parameter wie ein Schieberegler.
   */
  let {
    value = $bindable(),
    min,
    max,
    step = 1,
    label,
    readout,
    size = 54,
  }: { value: number; min: number; max: number; step?: number; label: string; readout?: string; size?: number } = $props();

  const ANGLE = 135; // Grad je Seite aus der Mittelstellung
  const frac = $derived((value - min) / (max - min || 1));
  const angle = $derived(-ANGLE + frac * 2 * ANGLE);

  function clamp(v: number): number {
    const snapped = Math.round(v / step) * step;
    return Math.min(max, Math.max(min, Number(snapped.toFixed(6))));
  }

  let dragging = $state(false);
  let startY = 0;
  let startValue = 0;

  function onDown(event: PointerEvent) {
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
    dragging = true;
    startY = event.clientY;
    startValue = value;
    event.preventDefault();
  }
  function onMove(event: PointerEvent) {
    if (!dragging) return;
    // 150 px voller Ziehweg über den ganzen Bereich; nach oben = mehr.
    const delta = ((startY - event.clientY) / 150) * (max - min);
    value = clamp(startValue + delta);
  }
  function onUp(event: PointerEvent) {
    dragging = false;
    try {
      (event.currentTarget as Element).releasePointerCapture(event.pointerId);
    } catch {
      // Pointer bereits freigegeben – unkritisch.
    }
  }
  function onWheel(event: WheelEvent) {
    event.preventDefault();
    value = clamp(value + (event.deltaY < 0 ? step : -step));
  }
  function onKey(event: KeyboardEvent) {
    const big = (max - min) / 10;
    if (event.key === 'ArrowUp' || event.key === 'ArrowRight') value = clamp(value + step);
    else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') value = clamp(value - step);
    else if (event.key === 'PageUp') value = clamp(value + big);
    else if (event.key === 'PageDown') value = clamp(value - big);
    else if (event.key === 'Home') value = min;
    else if (event.key === 'End') value = max;
    else return;
    event.preventDefault();
  }
</script>

<div class="knob" style="--size: {size}px">
  <div
    class="dial"
    class:dragging
    role="slider"
    tabindex="0"
    aria-label={label}
    aria-valuemin={min}
    aria-valuemax={max}
    aria-valuenow={value}
    aria-valuetext={readout ?? String(value)}
    onpointerdown={onDown}
    onpointermove={onMove}
    onpointerup={onUp}
    onpointercancel={onUp}
    onwheel={onWheel}
    onkeydown={onKey}
  >
    <svg viewBox="-50 -50 100 100" aria-hidden="true">
      <circle class="skirt" cx="0" cy="0" r="46" />
      {#each Array.from({ length: 11 }, (_, i) => -ANGLE + (i * 2 * ANGLE) / 10) as tick}
        <line class="tick" x1="0" y1="-48" x2="0" y2="-42" transform="rotate({tick})" />
      {/each}
      <g transform="rotate({angle})">
        <circle class="cap" cx="0" cy="0" r="34" />
        <line class="pointer" x1="0" y1="-6" x2="0" y2="-32" />
        <circle class="hub" cx="0" cy="0" r="4" />
      </g>
    </svg>
  </div>
  <span class="label">{label}</span>
  {#if readout}<span class="readout">{readout}</span>{/if}
</div>

<style>
  .knob {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    user-select: none;
  }
  .dial {
    width: var(--size);
    height: var(--size);
    cursor: ns-resize;
    touch-action: none;
    border-radius: 50%;
    outline-offset: 3px;
  }
  .dial svg {
    width: 100%;
    height: 100%;
    display: block;
  }
  .skirt {
    fill: #1c2230;
    stroke: #0a0d14;
    stroke-width: 2;
  }
  .cap {
    fill: #2b3342;
    stroke: #556;
    stroke-width: 1.5;
  }
  .tick {
    stroke: #607089;
    stroke-width: 2;
  }
  .pointer {
    stroke: #46d17a;
    stroke-width: 3.5;
    stroke-linecap: round;
  }
  .hub {
    fill: #46d17a;
  }
  .dial:focus-visible {
    outline: 2px solid var(--accent);
  }
  .dial.dragging .cap {
    stroke: #46d17a;
  }
  .label {
    font-size: 0.62rem;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: #9fb0c8;
  }
  .readout {
    font-size: 0.68rem;
    font-family: var(--mono, monospace);
    color: #cfe;
  }
</style>
