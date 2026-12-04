<script lang="ts">
  import Icon from './Icon.svelte';
  import { applyIncident, INCIDENT_ICONS, serializeProject, type IncidentKind } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';
  import { session, SessionStore } from '../state/session.svelte';
  import { startWatch, stopWatch } from '../watch';
  import IdentifyButton from './IdentifyButton.svelte';
  import IncidentPicker from './IncidentPicker.svelte';
  import { showcase } from '../state/showcase.svelte';
  import { tour } from '../state/tour.svelte';

  /**
   * Hinweise zur Online-Session: Ansehen einer fremden Session (nur lesen, wird laufend
   * neu geladen) oder: ein anderes Gerät arbeitet in dieser Session, hier wird nichts gespeichert.
   */
  const time = (ms: number | null) => (ms ? new Date(ms).toLocaleTimeString() : '–');
  let busy = $state(false);

  // Beim Ansehen: kurzer Hinweis, wenn ein neuer Stand angekommen ist (nicht beim ersten Laden).
  let fresh = $state(false);
  let last: number | null | undefined;
  let freshTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const updated = session.watching?.updated;
    if (updated === undefined) last = undefined;
    else if (last !== undefined && last !== null && updated !== null && updated !== last) {
      fresh = true;
      clearTimeout(freshTimer);
      freshTimer = setTimeout(() => (fresh = false), 4000);
    }
    if (updated !== undefined) last = updated;
    return () => clearTimeout(freshTimer);
  });

  async function saveAsNew() {
    busy = true;
    try {
      const code = await session.saveAsNew(serializeProject(editor.topology, editor.tasks, editor.snapshots));
      editor.notify(t('session.created', { code }));
    } catch {
      editor.notify(t('session.error.other'), 'error');
    } finally {
      busy = false;
    }
  }

  /** Lehrperson: Hilfe erledigen («Erkennen» siehe IdentifyButton), zwischen Ansehen und Bearbeiten wechseln. */
  async function signal(kind: 'help') {
    const w = session.watching;
    if (!w?.admin) return;
    try {
      await SessionStore.signal(w.admin, w.code, kind);
      editor.notify(t('classLive.help.cleared'));
      if (session.watching) session.watching = { ...session.watching, help: null };
    } catch {
      editor.notify(t('session.error.other'), 'error');
    }
  }
  async function switchMode(edit: boolean) {
    const w = session.watching;
    if (!w?.admin) return;
    busy = true;
    try {
      await startWatch(w.code, w.admin, w.label, edit);
    } finally {
      busy = false;
    }
  }

  /**
   * Physischer Vorfall direkt aus der Ansicht eines Platzes, damit man die Folgen gleich sieht.
   * Beim Bearbeiten wendet ihn der Browser der Lehrperson selbst an (sofort sichtbar, wird wie jede
   * Änderung an die Session gespeichert, rückgängig machbar); die Lernenden bekommen die Meldung.
   * Beim Ansehen wendet ihn der Browser der Lernenden an, die Ansicht zeigt es beim nächsten Neuladen.
   */
  async function fireIncident(kind: IncidentKind, count: number) {
    const w = session.watching;
    if (!w?.admin || !w.classCode) return;
    const name = t(`incident.${kind}.name`);
    if (!confirm(t('incident.watch.confirm', { kind: name, count, name: w.label ?? w.code }))) return;
    busy = true;
    try {
      if (w.edit) {
        const seed = crypto.getRandomValues(new Uint32Array(1))[0]! % 2 ** 31 || 1;
        const { topology, victims } = applyIncident(editor.topology, kind, count, seed);
        if (victims.length) editor.replace(topology, { undoable: true, tasks: editor.tasks, snapshots: editor.snapshots });
        const view = await SessionStore.launchIncident(w.admin, w.code, kind, count, victims);
        if (session.watching?.code === w.code) session.watching = { ...session.watching, incident: view };
        editor.notify(victims.length ? t('incident.watch.applied', { kind: name, names: victims.join(', ') }) : t('incident.none'));
      } else {
        const view = await SessionStore.launchIncident(w.admin, w.code, kind, count);
        if (session.watching?.code === w.code) session.watching = { ...session.watching, incident: view };
        editor.notify(t(w.connected ? 'incident.watch.sent' : 'incident.watch.sentOffline', { kind: name }));
      }
    } catch {
      editor.notify(t('session.error.other'), 'error');
    } finally {
      busy = false;
    }
  }

  async function watchOwn() {
    if (session.code) await startWatch(session.code);
  }
</script>

{#if showcase.active && showcase.demo}
  {@const demo = showcase.demo}
  <div class="banner showcase" role="status">
    <strong><Icon name="sparkle" size="1.1em" inline /> {t('showcase.title', { title: t(`demo.${demo.id}.title`) })}</strong>
    <span>{t('showcase.text')}</span>
    {#if demo.tour?.length}<button onclick={() => tour.start(demo)}>{t('showcase.tour')}</button>{/if}
    <button class="primary" onclick={() => showcase.leave()}>{t('showcase.leave')}</button>
  </div>
{:else if session.watching}
  {@const w = session.watching}
  <div class="banner watch" class:edit={w.edit} role="status">
    <strong><Icon name={w.edit ? 'edit' : 'eye'} size="1.1em" inline /> {t(w.edit ? 'classLive.edit.title' : 'watch.title', { code: w.label ?? w.code })}</strong>
    <span>{t(w.edit ? 'classLive.edit.text' : 'watch.readOnly')}</span>
    {#if w.help}<span class="help-pill"><Icon name="hand" size="1.1em" inline /> {t('classLive.help.pill')}</span><button onclick={() => signal('help')}>{t('classLive.help.done')}</button>{/if}
    {#if w.admin && w.classCode}
      <IdentifyButton admin={w.admin} code={w.code} onerror={() => editor.notify(t('session.error.other'), 'error')} />
      <button onclick={() => switchMode(!w.edit)} disabled={busy} title={t(w.edit ? 'classLive.edit.toViewHint' : 'classLive.edit.toEditHint')}>{t(w.edit ? 'classLive.edit.toView' : 'classLive.edit.toEdit')}</button>
      <span class="incident" data-help="attacks">
        <strong>{t('incident.admin.title')}</strong>
        <IncidentPicker compact {busy} onfire={fireIncident} />
        {#if w.incident}
          <span class="incident-state {w.incident.state}" title={t(`incident.${w.incident.kind}.name`)}><Icon name={INCIDENT_ICONS[w.incident.kind]} size="1em" inline /> {t(`incident.admin.state.${w.incident.state}`, { n: w.incident.hit ?? w.incident.count })}</span>
          {#if w.incident.state === 'pending'}<span class="muted">{t(w.connected ? 'incident.watch.pendingHint' : 'incident.watch.offlineHint')}</span>{/if}
        {:else}
          <span class="muted">{t(w.edit ? 'incident.watch.editHint' : 'incident.watch.viewHint')}</span>
        {/if}
      </span>
    {/if}
    {#if fresh}<span class="fresh">⟳ {t('watch.fresh')}</span>{/if}
    <span class="muted">{t('watch.updated', { time: time(session.watching.updated) })} · {session.watching.connected ? t('watch.online') : t('watch.offline')}</span>
    {#if session.watching.error}<span class="error">{t('watch.error')}</span>{/if}
    <button onclick={stopWatch}>{t('watch.stop')}</button>
  </div>
{:else if session.teacherEditing}
  <div class="banner teacher" role="alert">
    <strong><Icon name="edit" size="1.1em" inline /> {t('classLive.teacher.title')}</strong>
    <span>{t('classLive.teacher.text')}</span>
  </div>
{:else if session.takenOver}
  <div class="banner taken" role="alert">
    <strong>{t('session.takenOver.title', { code: session.code ?? '' })}</strong>
    <span>{t(session.locked ? 'session.takenOver.locked' : 'session.takenOver.text')}</span>
    <button onclick={saveAsNew} disabled={busy}>{t('session.takenOver.saveAsNew')}</button>
    <button onclick={watchOwn} disabled={busy || !session.code}>{t('session.takenOver.watch')}</button>
  </div>
{/if}

<style>
  .banner {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 12px;
    align-items: center;
    padding: 6px 12px;
    font-size: 0.82rem;
    border-bottom: 1px solid var(--border);
  }
  .watch {
    background: color-mix(in srgb, var(--accent) 12%, var(--surface));
  }
  .incident {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    flex-basis: 100%;
    padding: 4px 8px;
    border-left: 3px solid #c2410c;
    background: color-mix(in srgb, #c2410c 8%, transparent);
    border-radius: 4px;
  }
  .incident-state {
    padding: 1px 8px;
    border-radius: 999px;
    background: #c2410c;
    color: #fff;
    font-weight: 600;
  }
  .incident-state.missed {
    background: var(--border);
    color: var(--text);
  }
  .watch.edit {
    background: color-mix(in srgb, #d97706 16%, var(--surface));
  }
  .teacher {
    background: color-mix(in srgb, #d97706 16%, var(--surface));
  }
  .help-pill {
    padding: 1px 8px;
    border-radius: 999px;
    color: #fff;
    background: #c026d3;
    font-weight: 600;
  }
  .fresh {
    padding: 1px 8px;
    border-radius: 999px;
    color: var(--surface);
    background: var(--accent);
    font-weight: 600;
    animation: pop 0.4s ease-out;
  }
  @keyframes pop {
    from {
      transform: scale(0.85);
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .fresh {
      animation: none;
    }
  }
  .showcase {
    background: color-mix(in srgb, #7c3aed 14%, var(--surface));
  }
  .taken {
    background: var(--warning-soft);
  }
  .muted {
    color: var(--muted);
  }
  .error {
    color: var(--danger);
  }
</style>
