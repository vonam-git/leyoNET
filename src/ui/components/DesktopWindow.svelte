<script lang="ts">
  import ResizeGrip from './ResizeGrip.svelte';
  import { canInstall, getDevice, isAttacker } from '../../core';
  import { t } from '../../i18n';
  import { closeDesktop, desktops, minimizeDesktop, type DesktopWindow } from '../state/desktop.svelte';
  import { editor } from '../state/editor.svelte';
  import AddressView from './AddressView.svelte';
  import Browser from './Browser.svelte';
  import { session } from '../state/session.svelte';
  import { simStore } from '../state/sim.svelte';
  import DhcpServerView from './DhcpServerView.svelte';
  import MailApp from './MailApp.svelte';
  import PhoneApp from './PhoneApp.svelte';
  import Programs from './Programs.svelte';
  import Scanner from './Scanner.svelte';
  import Security from './Security.svelte';
  import { ui } from '../state/ui.svelte';
  import ServiceLog from './ServiceLog.svelte';
  import Terminal from './Terminal.svelte';

  /** Simulierter Desktop eines Endgeräts mit seinen Anwendungen (ein Fenster). */
  let { win, index }: { win: DesktopWindow; index: number } = $props();
  const device = $derived(getDevice(editor.topology, win.deviceId));

  /**
   * Fenster anfassen: aktiv setzen und, solange es noch am rechten Rand verankert ist, an seiner Stelle
   * festmachen (links/oben). Sonst wächst es beim Ziehen an der Ecke nach links statt mit der Maus,
   * also scheinbar nur nach unten. Die Grösse gilt bis zum Schliessen; neu geöffnet ist es wieder normal gross.
   */
  function pin() {
    desktops.active = win.deviceId;
    if (win.x === undefined && el) {
      win.x = el.offsetLeft;
      win.y = el.offsetTop;
    }
  }
  const active = $derived(desktops.active === win.deviceId);
  // IP-Telefon: Telefon, Befehlszeile, Netzwerk; Kamera: nur Befehlszeile und Netzwerk.
  const special = $derived(device?.type === 'ipphone' ? ['phone', 'terminal', 'network'] : device?.type === 'camera' ? ['terminal', 'network'] : null);
  const apps = $derived([
    ...(special ?? ['terminal', 'browser', 'mail', 'network']),
    ...(device?.scanner ? ['scanner'] : []),
    // Während eines Szenarios der Lehrperson auch bei tiefem Funktionsprofil, sonst liesse sich nichts abwehren.
    ...(device && canInstall(device.type) && !isAttacker(device) && (ui.has('tool.security') || session.attack || device.arpGuard || device.synCookies) ? ['security'] : []),
    ...(device?.dhcpServer ? ['dhcpServer'] : []),
    ...(device?.dnsServer ? ['dnsServer'] : []),
    ...(device?.webServer ? ['webServer'] : []),
    ...(device?.mailServer ? ['mailServer'] : []),
    ...(device?.sipServer ? ['pbx'] : []),
    // Programme installieren: am Schluss, nur auf Rechnern und wenn es im Funktionsumfang ist.
    ...(device && canInstall(device.type) && (ui.has('tool.scanner') || device.scanner) ? ['programs'] : []),
  ]);
  const pbxSummary = $derived(
    ((simStore.tick, simStore.sim?.getDeviceState(win.deviceId).sipRegistrations) || []).map((r) => t(r.nat ? 'pbx.lineNat' : 'pbx.line', { number: r.number, address: r.address })),
  );
  // Gewählte Anwendung gibt es auf diesem Gerät nicht (z.B. Browser beim Telefon): die erste nehmen.
  $effect(() => {
    if (!apps.includes(win.app)) win.app = apps[0]!;
  });
  const mailboxSummary = $derived(
    ((simStore.tick, simStore.sim?.getDeviceState(win.deviceId).mailboxes) || []).map((m) =>
      t('mailServer.boxSummary', { address: `${m.user}@${device?.mailServer?.domain ?? ''}`, count: m.count }),
    ),
  );
  const dnsSummary = $derived((device?.dnsServer?.records ?? []).map((r) => `${r.name}  ${r.type}  ${r.value}  (TTL ${r.ttl} s)`));

  // --- Verschieben am Kopf (innerhalb des Zeichenbereichs) ---------------------
  let el = $state<HTMLElement>()!;
  let drag: { dx: number; dy: number } | null = null;
  function onHeadDown(event: PointerEvent) {
    if (event.button !== 0 || (event.target as Element).closest('button')) return;
    const box = el.getBoundingClientRect();
    const parent = el.offsetParent!.getBoundingClientRect();
    drag = { dx: event.clientX - box.left + parent.left, dy: event.clientY - box.top + parent.top };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  function onHeadMove(event: PointerEvent) {
    if (!drag) return;
    const parent = el.offsetParent as HTMLElement;
    // Immer ein Stück des Kopfes sichtbar lassen.
    win.x = Math.min(parent.clientWidth - 120, Math.max(160 - el.offsetWidth, event.clientX - drag.dx));
    win.y = Math.min(parent.clientHeight - 40, Math.max(0, event.clientY - drag.dy));
  }
  function onHeadUp() {
    drag = null;
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      minimizeDesktop(win.deviceId);
    }
  }
</script>

{#if device}
  <div
    bind:this={el}
    class="desktop"
    class:active
    hidden={win.minimized}
    class:placed={win.x !== undefined}
    style:--offset="{(index % 5) * 26}px"
    style:left={win.x !== undefined ? `${win.x}px` : undefined}
    style:top={win.y !== undefined ? `${win.y}px` : undefined}
    role="dialog"
    aria-labelledby="desktop-title-{win.deviceId}"
    tabindex="-1"
    {onkeydown}
    onpointerdown={pin}
    onfocusin={() => (desktops.active = win.deviceId)}
  >
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <header onpointerdown={onHeadDown} onpointermove={onHeadMove} onpointerup={onHeadUp} onpointercancel={onHeadUp} title={t('desktop.dragHint')}>
      <h2 id="desktop-title-{win.deviceId}">{t('desktop.title', { name: device.name })}</h2>
      <span class="buttons">
        <button class="win" onclick={() => minimizeDesktop(win.deviceId)} aria-label={t('desktop.minimize')} title={t('desktop.minimize')}>—</button>
        <button class="win" onclick={() => closeDesktop(win.deviceId)} aria-label={t('desktop.close')} title={t('desktop.close')}>✕</button>
      </span>
    </header>
    <div class="apps" role="tablist">
      {#each apps as app (app)}
        <button role="tab" aria-selected={win.app === app} onclick={() => (win.app = app)}>
          {t(`desktop.app.${app}`)}
        </button>
      {/each}
    </div>
    <div class="content" role="tabpanel">
      {#if win.app === 'phone'}
        <PhoneApp {device} />
      {:else if win.app === 'scanner'}
        <Scanner {device} />
      {:else if win.app === 'security'}
        <Security {device} />
      {:else if win.app === 'programs'}
        <Programs {device} onopen={(app) => (win.app = app)} />
      {:else if win.app === 'network'}
        <div class="padded"><AddressView {device} /></div>
      {:else if win.app === 'browser'}
        <Browser {device} />
      {:else if win.app === 'dhcpServer'}
        <DhcpServerView {device} />
      {:else if win.app === 'dnsServer'}
        <ServiceLog {device} prefix="dnsServer." summary={dnsSummary.length ? dnsSummary : [t('dnsServer.noRecords')]} />
      {:else if win.app === 'mail'}
        <MailApp {device} />
      {:else if win.app === 'mailServer'}
        <ServiceLog {device} prefix={['smtp.', 'pop3.', 'imap.']} summary={mailboxSummary.length ? mailboxSummary : [t('mailServer.noMailboxes')]} />
      {:else if win.app === 'pbx'}
        <ServiceLog {device} prefix="sip." summary={pbxSummary.length ? pbxSummary : [t('voip.noRegistrations')]} />
      {:else if win.app === 'webServer'}
        <ServiceLog {device} prefix="http." summary={(device.webServer?.files ?? []).map((f) => f.path)} />
      {:else}
        <Terminal {device} />
      {/if}
    </div>
    <ResizeGrip target={() => el} setX={(x) => ((win.y ??= el.offsetTop), (win.x = x))} />
</div>
{/if}

<style>
  .desktop {
    position: absolute;
    top: calc(52px + var(--offset));
    right: calc(16px + var(--offset));
    width: min(620px, calc(100% - 32px));
    height: min(420px, calc(100% - 72px));
    display: flex;
    flex-direction: column;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    box-shadow: 0 10px 30px rgba(15, 23, 42, 0.25);
    overflow: hidden;
    resize: both;
    min-width: 320px;
    min-height: 220px;
    max-width: calc(100% - 8px);
    max-height: calc(100% - 8px);
    z-index: 5;
  }
  .desktop.placed {
    right: auto;
  }
  .desktop[hidden] {
    display: none;
  }
  .desktop.active {
    z-index: 6;
    box-shadow: 0 14px 38px rgba(15, 23, 42, 0.35);
  }
  .desktop:not(.active) header {
    filter: saturate(0.4) brightness(1.05);
  }
  .buttons {
    display: flex;
    gap: 2px;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 8px 6px 12px;
    cursor: move;
    user-select: none;
    touch-action: none;
    background: var(--accent);
    color: var(--on-accent);
  }
  h2 {
    margin: 0;
    font-size: 0.9rem;
  }
  .win {
    padding: 2px 8px;
    color: inherit;
    background: transparent;
    border-color: transparent;
  }
  .win:hover {
    background: rgba(255, 255, 255, 0.15) !important;
  }
  .apps {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 6px 8px;
    border-bottom: 1px solid var(--border);
    background: var(--surface-2);
  }
  .apps button {
    font-size: 0.8rem;
    padding: 3px 10px;
  }
  .apps button[aria-selected='true'] {
    background: var(--selected-soft);
    border-color: var(--accent);
  }
  .content {
    flex: 1;
    min-height: 0;
  }
  .padded {
    padding: 12px;
  }
</style>
