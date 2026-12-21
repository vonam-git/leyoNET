<script lang="ts">
  import Icon from './components/Icon.svelte';
  /** Titel aus dev.html, wie Suchmaschinen ihn sehen. */
  const START_TITLE = document.title;
  import Splitter from './components/Splitter.svelte';
  import { onMount, untrack } from 'svelte';
  import { takeSebKey } from './seb';
  import { installPasteGuard } from './pasteGuard';
  import { showcase } from './state/showcase.svelte';
  import { embed } from './state/embed.svelte';
  import { verbund } from './state/verbund.svelte';
  import { setupClassLive } from './classLive.svelte';
  import { takeExamLink, takeExerciseLink, takeInvite } from './invite';
  import { CATALOG } from './catalog';
  import AttackBanner from './components/AttackBanner.svelte';
  import ResponseCard from './components/ResponseCard.svelte';
  import IdentifyFlash from './components/IdentifyFlash.svelte';
  import { parseProject, serializeProject } from '../core';
  import { locale, t } from '../i18n';
  import { ensureProjectFeatures, saveProject, submitServerExam } from './actions';
  import { handleShortcut } from './commands.svelte';
  import Canvas from './components/Canvas.svelte';
  import CliWindow from './components/CliWindow.svelte';
  import Desktop from './components/Desktop.svelte';
  import DialogHost from './components/DialogHost.svelte';
  import FloorBar from './components/FloorBar.svelte';
  import HelpPanel from './components/HelpPanel.svelte';
  import Inspector from './components/Inspector.svelte';
  import MenuBar from './components/MenuBar.svelte';
  import PacketList from './components/PacketList.svelte';
  import PanelToggles from './components/PanelToggles.svelte';
  import Palette from './components/Palette.svelte';
  import ShopFlyout from './components/ShopFlyout.svelte';
  import SimControls from './components/SimControls.svelte';
  import StormBanner from './components/StormBanner.svelte';
  import TaskPanel from './components/TaskPanel.svelte';
  import ExamBanner from './components/ExamBanner.svelte';
  import AdminConsole from './components/AdminConsole.svelte';
  import { adminView, isAdminPage } from './adminPage.svelte';
  import SessionBanner from './components/SessionBanner.svelte';
  import { examMode } from './state/exam.svelte';
  import Toast from './components/Toast.svelte';
  import ToolBar from './components/ToolBar.svelte';
  import { loadAutosave, saveAutosave } from './persist/storage';
  import { closeDesktop } from './state/desktop.svelte';
  import { dialogs } from './state/dialogs.svelte';
  import { editor } from './state/editor.svelte';
  import { closeDetachedTask } from './taskPopout';
  import { session } from './state/session.svelte';
  import { simStore } from './state/sim.svelte';
  import { normalizePolicy, ui } from './state/ui.svelte';
  import { reportActivity } from './activity';

  /** Alle paar Minuten automatisch einen Zwischenstand sichern (nur bei Änderungen). */
  const AUTO_SNAPSHOT_MS = 5 * 60_000;

  // Hell/Dunkel: «auto» folgt dem System.
  $effect(() => {
    const root = document.documentElement;
    if (ui.theme === 'auto') delete root.dataset.theme;
    else root.dataset.theme = ui.theme;
  });

  // Vom Admin gesperrte Modi verlassen (Webversion).
  $effect(() => {
    const mode = editor.mode;
    if (!ui.allowed(mode)) {
      const fallback = (['design', 'simulation'] as const).find((m) => ui.allowed(m));
      if (fallback) untrack(() => editor.setMode(fallback));
    }
  });

  // Prüfung: Ist die Zeit um, wird automatisch abgegeben. Webversion: letzter Stand sofort an den
  // Server, danach «Abgegeben». Prüfungsdatei: einmal den Stand als Datei speichern.
  // Kommt die Abgabe nicht an (Netz), wird sie alle 10 Sekunden erneut versucht; die Arbeit bleibt
  // so lange stehen.
  const adminPage = isAdminPage();
  let autoSubmitted = $state<string | null>(null);
  let autoTried = 0;
  $effect(() => {
    const a = examMode.active;
    if (!a) return;
    const s = a.server;
    const left = s?.until ? s.until - (examMode.now + s.offset) : a.minutes ? a.started + a.minutes * 60_000 - examMode.now : null;
    const key = `${a.started}`;
    if (left === null || left > 0 || autoSubmitted === key || s?.state === 'closed' || s?.state === 'waiting') return;
    if (s && examMode.now - autoTried < 10_000) return;
    untrack(() => {
      if (!s) {
        autoSubmitted = key;
        editor.notify(t('exam.mode.autoSubmit'));
        saveProject();
        return;
      }
      if (!autoTried) editor.notify(t('exam.mode.autoSubmit'));
      autoTried = examMode.now;
      void submitServerExam().then((ok) => {
        if (ok) autoSubmitted = key;
      });
    });
  });

  // Sprache der Seite für Vorlesehilfen und Silbentrennung.
  $effect(() => {
    document.documentElement.lang = locale();
    const title = editor.topology.title;
    const name = session.config?.channel === 'beta' ? `${t('beta.titlePrefix')} ${t('app.title')}` : t('app.title');
    // Ohne Projekttitel bleibt der beschreibende Titel aus dev.html (Suchmaschinen, Lesezeichen).
    if (adminPage) document.title = `${t('admin.page.title')} – leyoNET`;
    else document.title = title ? `${title} – ${name}` : session.config?.channel === 'beta' ? `${t('beta.titlePrefix')} ${START_TITLE}` : START_TITLE;
  });

  // In der Simulation läuft die Zeit, im Entwurf pausiert sie (Zustände bleiben).
  // Klassen-Verbund: Infrastruktur und andere Standorte regelmässig holen.
  // Beim Ansehen einer Klassen-Session: Verbund dieser Klasse und dieses Platzes.
  $effect(() => {
    const code = session.viewClass;
    const enabled = session.viewVerbund;
    untrack(() => verbund.follow(code, enabled));
  });
  setupClassLive();

  // Dateien, die die Simulation ablegt (TFTP, Datensicherung), und zurückgeholte Konfigurationen ins Projekt übernehmen.
  simStore.onPersist = (changes) => {
    if (editor.viewOnly) return;
    editor.applyConfig(changes.reduce((t, change) => change(t), editor.topology));
  };

  /** Netz, mit dem die Simulation zuletzt lief: Beim Wechsel aus dem Entwurf neu beginnen, wenn es sich geändert hat. */
  let simulatedTopology: unknown = null;
  let wasSimulating = false;
  $effect(() => {
    const { mode, topology, generation } = editor;
    // Im Verbund simuliert die Simulation das ganze Netz (eigener Standort bleibt unverändert).
    const simTopology = (verbund.version, verbund.simTopology(topology));
    untrack(() => {
      if (mode === 'simulation') {
        // Aus dem Entwurf mit Änderungen: neu beginnen (Leases, Tabellen, Zeit), ausser «Stand behalten».
        const restart = !wasSimulating && simulatedTopology !== null && topology !== simulatedTopology;
        wasSimulating = true;
        simulatedTopology = topology;
        if (simStore.activate(simTopology, generation, restart)) editor.notify(t('sim.restarted'));
        return;
      }
      wasSimulating = false;
      simStore.deactivate();
      closeDesktop();
    });
  });

  let restored = $state(false);
  let leftPanel: HTMLDivElement | undefined = $state();
  let packetPanel: HTMLDivElement | undefined = $state();

  onMount(() => {
    void restore();
    // Nur wenn sich seit dem letzten automatischen Snapshot etwas geändert hat.
    let last = editor.topology;
    const timer = setInterval(() => {
      if (editor.topology === last) return;
      last = editor.topology;
      if (ui.has('tool.snapshots') && editor.topology.devices.length > 0) editor.createSnapshot(t('snapshot.autoTimer', { time: new Date().toLocaleTimeString().slice(0, 5) }), true);
    }, AUTO_SNAPSHOT_MS);
    // Eingefügter Text: kürzen und Formulare benachrichtigen (Safe Exam Browser, pasteGuard.ts).
    const unguard = installPasteGuard();
    return () => (clearInterval(timer), unguard());
  });

  async function restore() {
    // Einbett-Modus («?einbetten»): leeres Netz, Profil/Ansicht aus der Adresse, Stand per
    // postMessage an die Gastgeber-Seite. Kein Browser- oder Server-Speicher.
    const embedding = embed.fromUrl();
    if (embedding) {
      embed.start(embedding);
      restored = true;
      return;
    }
    // Schaufenster: Demo zeigen statt eigenen Stand laden; gespeichert wird nichts.
    const featured = showcase.fromUrl();
    if (featured) {
      if (ui.online) {
        const config = await session.loadConfig();
        if (config) ui.setPolicy(normalizePolicy(config.policy));
      }
      showcase.start(featured);
      restored = true;
      return;
    }
    // Admin-Seite («/admin», eigener Tab): Regeln laden, aber keine Session fortsetzen und nichts
    // speichern; sonst schrieben Editor-Tab und Admin-Tab in dieselbe Session.
    if (adminPage) {
      const config = await session.loadConfig();
      if (config) ui.setPolicy(normalizePolicy(config.policy));
      restored = true;
      return;
    }
    // Webversion: Regeln des Admins laden und eine laufende Session fortsetzen.
    // Ohne Session beginnt die Webversion leer (keine Reste aus dem Browser).
    if (ui.online) {
      // Aus dem Safe Exam Browser gestartet («?seb=<Schlüssel>»): Schlüssel nur im Speicher
      // halten, aus der Adresszeile entfernen und gleich «Prüfung beitreten» öffnen.
      const seb = takeSebKey();
      if (seb) session.sebKey = seb;
      // Einladungslink der Lehrperson («?klasse=…»): Dialog «Klasse beitreten» mit eingetragenem Code.
      const invite = seb ? null : takeInvite();
      // Link zur Prüfung («?pruefung», z.B. aus Teams): gleich «Prüfung beitreten» öffnen.
      const examLinkUsed = takeExamLink();
      // Direktlink zu einer Übung («?uebung=…», z.B. aus dem IPv6-Grundkurs auf leyonet.ch).
      const exercise = takeExerciseLink(knownExercise);
      const config = await session.loadConfig();
      if (config) ui.setPolicy(normalizePolicy(config.policy));
      const remote = await session.restore();
      if (remote) {
        editor.replace(remote.topology, { undoable: false, tasks: remote.tasks ?? null, snapshots: remote.snapshots ?? [] });
        editor.notify(t('session.restored', { code: session.code ?? '' }));
        ensureProjectFeatures();
      }
      restored = true;
      if ((seb || examLinkUsed) && !examMode.active) dialogs.show('examJoin');
      else if (invite && !examMode.active && session.classCode !== invite) {
        dialogs.sessionClassCode = invite;
        dialogs.show('session');
      } else if (exercise && !examMode.active) startExercise(exercise);
      return;
    }
    const exercise = takeExerciseLink(knownExercise);
    const text = await loadAutosave();
    const parsed = text ? parseProject(text) : null;
    if (parsed?.ok && (parsed.topology.devices.length > 0 || parsed.tasks || parsed.snapshots)) {
      editor.replace(parsed.topology, { undoable: false, tasks: parsed.tasks ?? null, snapshots: parsed.snapshots ?? [] });
      if (parsed.tasks?.exam) examMode.enter(parsed.tasks);
      editor.notify(t('status.restored'));
      ensureProjectFeatures();
    }
    restored = true;
    if (exercise && !examMode.active) startExercise(exercise);
  }

  /** Übung aus dem Katalog, ob sie gezeigt werden darf (Freigaben der Lehrperson), prüft der Katalog selbst. */
  const knownExercise = (id: string) => CATALOG.some((e) => e.id === id);
  function startExercise(id: string) {
    dialogs.catalogStart = id;
    dialogs.show('catalog');
  }

  // Erst nach dem Wiederherstellen speichern, sonst überschreibt das leere Startprojekt den alten Stand.
  let pendingSave: (() => void) | null = null;
  $effect(() => {
    const { topology, tasks, snapshots } = editor;
    // Im Admin-Tab nur speichern, wenn die Lehrperson eine Session ihrer Klasse bearbeitet (geht an diese Session).
    if (!restored || (adminPage && !session.watching?.edit)) return;
    const flush = () => {
      clearTimeout(timer);
      pendingSave = null;
      if (showcase.active) return;
      // Einbett-Modus: den Stand nur an die Gastgeber-Seite melden, nichts im Browser speichern.
      if (embed.active) {
        embed.sendProject();
        return;
      }
      const json = serializeProject(topology, tasks, snapshots);
      if (!ui.online) saveAutosave(json);
      else session.schedule(json, topology.devices.length > 0);
    };
    const timer = setTimeout(flush, 400);
    pendingSave = flush;
    return () => clearTimeout(timer);
  });

  // Beim Schliessen oder Neuladen nicht auf das Zeitfenster warten.
  function onpagehide() {
    closeDetachedTask();
    pendingSave?.();
    void session.flush();
  }

  function onvisibilitychange() {
    if (document.visibilityState === 'hidden') pendingSave?.();
  }

  const ARROWS: Record<string, [number, number]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  };

  /**
   * Eingaben übernehmen, wenn man mit der Maus weiterklickt: Die Zeichenfläche
   * verhindert beim Anklicken den Fokuswechsel (Ziehen), darum verlöre ein Feld
   * sonst seine Eingabe, sobald ein anderes Gerät gewählt wird. Vorher das Feld
   * verlassen, damit es speichert (autosave.ts bzw. «change»).
   */
  function onpointerdowncapture(event: PointerEvent) {
    const active = document.activeElement;
    if (!(active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)) return;
    const target = event.target as Node | null;
    const scope = active.closest('form, dialog, .device-window') ?? active;
    if (target && scope.contains(target)) return;
    active.blur();
  }

  function onkeydown(event: KeyboardEvent) {
    // Admin-Seite: Solange die Konsole zu sehen ist, gelten keine Tasten des Editors.
    if (adminPage && adminView.view === 'console') return;
    // Offene Dialoge und Geräte-Fenster behandeln ihre Tasten selbst.
    if (document.querySelector('dialog[open]') || (event.target as Element | null)?.closest('.device-window')) return;
    if (handleShortcut(event)) {
      event.preventDefault();
      return;
    }
    if ((event.target as Element | null)?.closest('input, textarea, select, [contenteditable], [role="menu"], [role="menubar"]')) return;
    const arrow = ARROWS[event.key];
    if (arrow && editor.selection && editor.selection.kind !== 'cable' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const step = event.shiftKey ? 50 : 10;
      editor.nudgeSelection(arrow[0] * step, arrow[1] * step);
      event.preventDefault();
    }
  }
</script>

<svelte:window
  {onkeydown}
  {onpagehide}
  onpointerdowncapture={() => (reportActivity(), session.noteInput())}
  onkeydowncapture={() => (reportActivity(), session.noteInput())}
  onpointermove={() => session.noteInput()}
  onwheel={() => session.noteInput()}
/>
<svelte:document {onvisibilitychange} onpointerdowncapture={onpointerdowncapture} />

{#if adminPage}
  <AdminConsole hidden={adminView.view !== 'console'} oneditor={() => adminView.editor()} />
{/if}
<div class="app" class:gone={adminPage && adminView.view === 'console'} class:help-open={dialogs.help !== null} class:no-left={!ui.panels.left} class:no-right={!ui.panels.right}>
  {#if session.config?.channel === 'beta'}
    <div class="beta" role="note"><strong>{t('beta.label')}</strong> {t('beta.text')}</div>
  {/if}
  {#if adminPage}
    <div class="admin-strip" role="note">
      <span><Icon name={session.watching?.edit ? 'edit' : 'lock'} size="1.1em" inline /> {t(session.watching?.edit ? 'admin.page.editorNoteEdit' : 'admin.page.editorNote')}</span>
      <button onclick={() => adminView.show()}>← {t('admin.page.back')}</button>
    </div>
  {/if}
  {#if !embed.lean}<MenuBar />{/if}
  <ToolBar />
  <div class="body" style:--left-w={ui.sizes.left ? `${ui.sizes.left}px` : null} style:--right-w={ui.sizes.right ? `${ui.sizes.right}px` : null}>
    <div class="left" hidden={!ui.panels.left} bind:this={leftPanel}>
      <Splitter name="left" edge="right" current={() => leftPanel?.offsetWidth ?? 210} label={t('splitter.left')} />
      <div class="left-scroll">
        <Palette />
        {#if !embed.lean}<TaskPanel />{/if}
      </div>
      <ShopFlyout />
    </div>
    <main>
      <ExamBanner />
      <SessionBanner />
      <AttackBanner />
      <IdentifyFlash />
      {#if editor.acting}
        <SimControls />
        <StormBanner />
      {/if}
      {#if !embed.lean}<FloorBar />{/if}
      <Canvas />
      <ResponseCard />
      <CliWindow />
      <PanelToggles />
      {#if ui.panels.right}
        <div class="edge-right"><Splitter name="right" edge="left" current={() => (document.querySelector('.inspector') as HTMLElement | null)?.offsetWidth ?? 310} label={t('splitter.right')} /></div>
      {/if}
      {#if editor.acting && ui.has('tool.sniffer') && ui.panels.bottom}
        <div class="packet-panel" bind:this={packetPanel} style:height={ui.sizes.bottom ? `${ui.sizes.bottom}px` : null}>
          <Splitter name="bottom" edge="top" current={() => packetPanel?.offsetHeight ?? 240} label={t('splitter.bottom')} />
          <PanelToggles inside />
          <PacketList />
        </div>
      {/if}
      {#if editor.acting}
        <Desktop />
      {/if}
    </main>
    {#if ui.panels.right}<Inspector />{/if}
  </div>
</div>
<DialogHost />
{#if dialogs.help !== null}
  <HelpPanel />
{/if}
<Toast />

<style>
  .app.gone {
    display: none;
  }
  .admin-strip {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 4px 12px;
    background: color-mix(in srgb, var(--accent) 14%, var(--surface));
    border-bottom: 1px solid var(--border);
    font-size: 0.85rem;
  }
  .admin-strip button {
    margin-left: auto;
    font-weight: 600;
  }
  .app {
    display: flex;
    flex-direction: column;
    height: 100vh;
    height: 100dvh;
    overflow: clip;
  }
  .beta {
    padding: 3px 12px;
    background: repeating-linear-gradient(-45deg, #fde68a, #fde68a 12px, #fcd34d 12px, #fcd34d 24px);
    color: #422006;
    font-size: 0.8rem;
    text-align: center;
    border-bottom: 1px solid #f59e0b;
  }
  .body {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: var(--left-w, 210px) minmax(0, 1fr) var(--right-w, 310px);
  }
  .left {
    position: relative;
    background: var(--surface);
    border-right: 1px solid var(--border);
    min-height: 0;
    z-index: 5;
  }
  .left-scroll {
    height: 100%;
    overflow-y: auto;
  }
  .body > :global(aside) {
    background: var(--surface);
    border-left: 1px solid var(--border);
    min-height: 0;
  }
  main {
    position: relative;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  main > :global(.canvas) {
    flex: 1;
    min-height: 0;
  }
  .packet-panel {
    position: relative;
    height: 40%;
    min-height: 110px;
    max-height: calc(100% - 120px);
  }
  .edge-right {
    position: absolute;
    top: 0;
    bottom: 0;
    right: 0;
    width: 0;
  }
  .no-left .body {
    grid-template-columns: minmax(0, 1fr) var(--right-w, 310px);
  }
  .no-right .body {
    grid-template-columns: var(--left-w, 210px) minmax(0, 1fr);
  }
  .no-left.no-right .body {
    grid-template-columns: minmax(0, 1fr);
  }
  .left[hidden] {
    display: none;
  }
  @media (max-width: 1100px) {
    .body {
      grid-template-columns: var(--left-w, 180px) minmax(0, 1fr) var(--right-w, 260px);
    }
    .no-left .body {
      grid-template-columns: minmax(0, 1fr) var(--right-w, 260px);
    }
    .no-right .body {
      grid-template-columns: var(--left-w, 180px) minmax(0, 1fr);
    }
    .no-left.no-right .body {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
