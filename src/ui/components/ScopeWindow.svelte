<script lang="ts">
  import { dissect, getCable, getDevice, mediumOf } from '../../core';
  import { t } from '../../i18n';
  import { interfaceLabel } from '../labels';
  import { dialogs, type ScopeWindowState } from '../state/dialogs.svelte';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';
  import { ui } from '../state/ui.svelte';
  import Icon from './Icon.svelte';
  import Oscilloscope from './Oscilloscope.svelte';
  import ResizeGrip from './ResizeGrip.svelte';

  /**
   * Oszilloskop als Instrument-Fenster an einem Kabel: verschiebbar (am Kopf) und in der Grösse
   * veränderbar (unten rechts). Mehrere gleichzeitig möglich. Die Frontplatte mit Drehknöpfen
   * steckt in `Oscilloscope.svelte` (variant «instrument»).
   */
  let { win }: { win: ScopeWindowState } = $props();

  let dialog = $state<HTMLElement>();

  const cable = $derived(getCable(editor.topology, win.cableId));
  const medium = $derived(cable ? mediumOf(cable) : 'tp');
  const stacked = $derived([...dialogs.deviceWindows, ...dialogs.scopeWindows]);
  const front = $derived(stacked.every((w) => w.z <= win.z));
  const rank = $derived(stacked.filter((w) => w.z < win.z).length);

  /** Kurzname des Kabels aus seinen beiden Enden, für den Fensterkopf. */
  const label = $derived.by(() => {
    if (!cable) return '';
    const name = (end: 'a' | 'b') => {
      const dev = getDevice(editor.topology, cable[end].device);
      return dev ? `${dev.name}:${interfaceLabel(dev, cable[end].iface, true)}` : '?';
    };
    return `${name('a')} ↔ ${name('b')}`;
  });

  /** Bytes des letzten Rahmens auf diesem Kabel (mit Präambel + SFD), wie im Kabel-Inspektor. */
  const frameBytes = $derived.by(() => {
    if (!cable || !ui.has('tool.signal')) return [];
    void simStore.tick;
    const log = simStore.sim?.getPacketLog();
    const last = log?.filter((e) => e.cable === cable.id).at(-1);
    if (!last) return [];
    return [0x55, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55, 0xd5, ...dissect(last.frame, medium).bytes];
  });

  // --- Verschieben (wie beim Gerätefenster) -----------------------------------
  let drag: { dx: number; dy: number } | null = null;
  function onHeadDown(event: PointerEvent) {
    if (event.button !== 0 || (event.target as Element).closest('button')) return;
    drag = { dx: event.clientX - win.x, dy: event.clientY - win.y };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  function topLimit(): number {
    const bar = document.querySelector('.menubar');
    return bar ? Math.max(0, Math.ceil(bar.getBoundingClientRect().bottom)) : 0;
  }
  function onHeadMove(event: PointerEvent) {
    if (!drag || !dialog) return;
    win.x = Math.min(window.innerWidth - 120, Math.max(-dialog.offsetWidth + 160, event.clientX - drag.dx));
    win.y = Math.min(window.innerHeight - 48, Math.max(topLimit(), event.clientY - drag.dy));
  }
  function onHeadUp() {
    drag = null;
  }
  function keepVisible() {
    const top = topLimit();
    if (win.y < top) win.y = top + 4;
    if (win.y > window.innerHeight - 48) win.y = Math.max(top, window.innerHeight - 48);
  }
  $effect(() => {
    keepVisible();
    window.addEventListener('resize', keepVisible);
    return () => window.removeEventListener('resize', keepVisible);
  });

  // Schliesst sich, wenn das Kabel weg ist (gelöscht oder neues Projekt).
  $effect(() => {
    if (!getCable(editor.topology, win.cableId)) dialogs.closeScope(win.key);
  });
</script>

<div
  bind:this={dialog}
  class="scope-window"
  class:front
  role="dialog"
  aria-label={t('scope.title')}
  tabindex="-1"
  style:left="{win.x}px"
  style:top="{win.y}px"
  style:z-index={40 + rank}
  onpointerdown={() => dialogs.focusScope(win.key)}
  onfocusin={() => dialogs.focusScope(win.key)}
>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header onpointerdown={onHeadDown} onpointermove={onHeadMove} onpointerup={onHeadUp} onpointercancel={onHeadUp}>
    <div class="title">
      <h2>{t('scope.title')}</h2>
      <span class="muted">{label}</span>
    </div>
    <span class="spacer"></span>
    <button class="ghost" onclick={() => dialogs.showHelp('signal')} title={t('help.contextHint')} aria-label={t('menu.help.help')}><Icon name="help" size={16} /></button>
    <button class="ghost" onclick={() => dialogs.closeScope(win.key)} aria-label={t('about.close')} title={t('about.close')}><Icon name="close" size={16} /></button>
  </header>

  <div class="body">
    {#if cable}
      <Oscilloscope variant="instrument" {medium} {frameBytes} loss={cable.loss ?? 0} length={cable.length ?? 0} />
    {/if}
  </div>

  <ResizeGrip target={() => dialog} setX={(x) => (win.x = x)} minWidth={460} minHeight={360} />
</div>

<style>
  .scope-window {
    position: fixed;
    display: flex;
    flex-direction: column;
    width: min(840px, calc(100vw - 32px));
    height: min(720px, calc(100vh - 72px));
    min-width: 460px;
    min-height: 360px;
    background: var(--panel, #161a22);
    border: 1px solid var(--border);
    border-radius: 14px;
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.4);
    overflow: hidden;
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px 6px 12px;
    cursor: move;
    background: var(--panel-head, #1f2430);
    border-bottom: 1px solid var(--border);
    touch-action: none;
  }
  .title {
    display: flex;
    flex-direction: column;
    line-height: 1.1;
    overflow: hidden;
  }
  .title h2 {
    margin: 0;
    font-size: 0.9rem;
  }
  .muted {
    font-size: 0.72rem;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .spacer {
    flex: 1;
  }
  .ghost {
    display: inline-flex;
    padding: 4px;
    background: none;
    border: none;
    color: var(--muted);
    cursor: pointer;
    border-radius: 6px;
  }
  .ghost:hover {
    color: var(--fg);
    background: rgba(255, 255, 255, 0.08);
  }
  .body {
    flex: 1;
    overflow: auto;
    padding: 12px;
  }
  .scope-window:not(.front) header {
    opacity: 0.85;
  }
</style>
