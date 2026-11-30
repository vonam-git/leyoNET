<script lang="ts">
  import { t } from '../../i18n';

  /**
   * Griff unten links an verschiebbaren Fenstern: nach links breiter, nach unten höher. Unten rechts
   * hilft der Browser (CSS resize); die Fenster öffnen aber oft nahe am rechten Rand, dort ist kein
   * Platz zum Verbreitern. Die Grösse steht nur am Element (Inline-Stil) und ist beim nächsten Öffnen
   * wieder die normale.
   */
  let {
    target,
    setX,
    minWidth = 320,
    minHeight = 220,
  }: {
    /** Das Fenster, dessen Grösse sich ändert. */
    target: () => HTMLElement | undefined;
    /** Neue linke Kante (gleiches Koordinatensystem wie die Position des Fensters). */
    setX: (x: number) => void;
    minWidth?: number;
    minHeight?: number;
  } = $props();

  let start: { x: number; y: number; left: number; width: number; height: number } | null = null;

  function down(event: PointerEvent) {
    const el = target();
    if (!el || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    start = { x: event.clientX, y: event.clientY, left: el.offsetLeft, width: el.offsetWidth, height: el.offsetHeight };
  }

  function move(event: PointerEvent) {
    const el = target();
    if (!el || !start) return;
    // Nicht über den linken Rand hinaus und nicht kleiner als das Minimum.
    const width = Math.max(minWidth, Math.min(start.width + start.left - 4, start.width + (start.x - event.clientX)));
    const height = Math.max(minHeight, Math.min(window.innerHeight - 16, start.height + (event.clientY - start.y)));
    el.style.width = `${width}px`;
    el.style.height = `${height}px`;
    el.style.maxWidth = 'none';
    setX(start.left + start.width - width);
  }

  function up() {
    start = null;
  }

  /** Mit der Tastatur: Pfeil links/unten vergrössert, rechts/oben verkleinert (je 20 px). */
  function key(event: KeyboardEvent) {
    const el = target();
    if (!el) return;
    const dx = event.key === 'ArrowLeft' ? 20 : event.key === 'ArrowRight' ? -20 : 0;
    const dy = event.key === 'ArrowDown' ? 20 : event.key === 'ArrowUp' ? -20 : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    const left = el.offsetLeft;
    const old = el.offsetWidth;
    const width = Math.max(minWidth, Math.min(old + left - 4, old + dx));
    el.style.width = `${width}px`;
    el.style.height = `${Math.max(minHeight, el.offsetHeight + dy)}px`;
    el.style.maxWidth = 'none';
    // Rechte Kante bleibt stehen: links um die Verbreiterung verschieben.
    setX(left - (width - old));
  }
</script>

<button
  type="button"
  class="grip"
  aria-label={t('window.resizeLeft')}
  title={t('window.resizeLeft')}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
  onkeydown={key}
></button>

<style>
  .grip {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 16px;
    height: 16px;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    cursor: nesw-resize;
    z-index: 3;
    touch-action: none;
    /* Drei kurze Striche wie der Griff des Browsers, gespiegelt. */
    background:
      linear-gradient(45deg, transparent 0 45%, var(--muted) 45% 52%, transparent 52%) no-repeat 2px 2px / 12px 12px,
      linear-gradient(45deg, transparent 0 70%, var(--muted) 70% 77%, transparent 77%) no-repeat 2px 2px / 12px 12px;
    opacity: 0.55;
  }
  .grip:hover,
  .grip:focus-visible {
    opacity: 1;
  }
  .grip:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
</style>
