<script lang="ts">
  import Icon from './Icon.svelte';
  import { backupFilename, parseBundle, serializeBundle } from '../../core';
  import { locale, t } from '../../i18n';
  import { pickFile } from '../actions';
  import { downloadText } from '../persist/files';
  import { dialogs } from '../state/dialogs.svelte';
  import { reviewInbox } from '../state/reviewInbox';
  import { seatCardsHtml, type SheetSeat } from '../seatCards';
  import { examMessage, examSheetsPdf } from '../examSheetsPdf';
  import { examLink } from '../invite';
  import { SEB_DEFAULTS, cleanSebSettings } from '../seb';
  import SebPanel from './SebPanel.svelte';
  import AdminExamBuilder from './AdminExamBuilder.svelte';

  /**
   * Admin-Konsole, Reiter «Prüfungen»: Prüfung auf den Server laden, Platz-Codes
   * drucken und verteilen, starten, Nachteilsausgleich je Platz, beenden,
   * automatisch auswerten oder alle Abgaben herunterladen.
   */
  let {
    call,
    notify,
    version = 0,
    focus = null,
    onwatch,
  }: {
    version?: number;
    /** Diese Prüfung gleich öffnen (z.B. aus der Leiste «Prüfung läuft»). */
    focus?: string | null;
    call: <T>(method: string, path: string, body?: unknown) => Promise<T>;
    notify: (kind: 'ok' | 'error', text: string) => void;
    /** Platz live ansehen (nur lesen). */
    onwatch?: (session: string, label: string) => void;
  } = $props();

  interface Seat {
    id: string;
    code: string;
    extra: number;
    until: number | null;
    /** Von den Lernenden abgegeben um (ms); fehlt, wenn die Zeit ablief oder die Lehrperson beendete. */
    submitted?: number | null;
    state: 'waiting' | 'open' | 'closed';
    joined: boolean;
    saved: number | null;
    /** Gerät hat sich in der letzten Minute gemeldet. */
    online?: boolean;
    session?: string | null;
    /** Code zum Beenden: Fehlversuche und gesperrt (bis Ablauf bzw. Freigabe). */
    unlockFails?: number;
    unlockLocked?: boolean;
  }
  interface Exam {
    id: string;
    label: string;
    title: string;
    minutes: number;
    state: 'ready' | 'running' | 'ended';
    started: number | null;
    created: number;
    expires: number;
    hasKey: boolean;
    /** Nur im Safe Exam Browser; key fehlt, sobald die Prüfung beendet ist. */
    seb: { key: string | null; quitLink?: boolean } | null;
    /** Code zum Beenden: erlaubte Versuche und Sperre in Minuten (0 = bis zur Freigabe). */
    unlock?: { attempts: number; lockMinutes: number };
    seats: Seat[] | number;
    joined?: number;
  }
  interface Submissions {
    title: string;
    label: string;
    key: unknown;
    keyError: string | null;
    submissions: { seat: string; code: string; updated: number; project: unknown }[];
  }

  let exams = $state<Exam[]>([]);
  let open = $state<Exam | null>(null);
  let label = $state('');
  let learner = $state<{ name: string; data: Record<string, unknown>; variants: number; minutes: number | null; title: string } | null>(null);
  let key = $state<{ name: string; data: unknown } | null>(null);
  let seats = $state(20);
  let seb = $state(false);
  let minutes = $state(60);
  let busy = $state(false);
  let now = $state(Date.now());
  /** Neue Prüfung: hier erstellen (Vorlage) oder Prüfungsdatei hochladen. */
  let createMode = $state<'build' | 'upload'>('build');
  let policy = $state({ attempts: 5, lockMinutes: 10 });
  $effect(() => {
    if (open?.unlock) policy = { ...open.unlock };
  });

  const when = (ms: number | null) => (ms ? new Date(ms).toLocaleString(locale() === 'en' ? 'en-GB' : 'de-CH', { dateStyle: 'short', timeStyle: 'short' }) : '–');
  const time = (ms: number | null) => (ms ? new Date(ms).toLocaleTimeString(locale() === 'en' ? 'en-GB' : 'de-CH', { hour: '2-digit', minute: '2-digit' }) : '–');
  const seatList = $derived(open && Array.isArray(open.seats) ? open.seats : []);

  /**
   * «Neue Prüfung» auf- und zuklappen: eigener Zustand, damit das Nachladen der Liste (alle 10 s)
   * das Formular nicht wieder schliesst. Ohne Prüfungen beim ersten Laden offen.
   */
  let createOpen = $state(false);
  let firstLoad = true;

  async function load() {
    exams = await call<Exam[]>('GET', 'exams');
    if (firstLoad) {
      firstLoad = false;
      if (exams.length === 0) createOpen = true;
    }
    if (open) open = await call<Exam>('GET', `exams/${open.id}`);
  }

  $effect(() => {
    if (!focus) return;
    void call<Exam>('GET', `exams/${focus}`)
      .then((e) => (open = e))
      .catch(() => undefined);
  });

  $effect(() => {
    void version;
    void load().catch(() => undefined);
    // Während einer Prüfung die Platztabelle laufend nachführen.
    const timer = setInterval(() => {
      now = Date.now();
      if (open && open.state !== 'ended') void load().catch(() => undefined);
    }, 10_000);
    return () => clearInterval(timer);
  });

  async function chooseLearner() {
    const file = await pickFile('.json,application/json');
    if (!file) return;
    try {
      const data = JSON.parse(file.text) as Record<string, unknown> & { tasks?: { title?: string; exam?: { variants?: unknown[]; minutes?: number } } };
      const exam = data.tasks?.exam;
      if (!exam) throw new Error();
      createOpen = true;
      learner = { name: file.name, data, variants: exam.variants?.length ?? 1, minutes: exam.minutes ?? null, title: data.tasks?.title ?? file.name };
      if (exam.minutes) minutes = exam.minutes;
      if (!label) label = learner.title.slice(0, 60);
    } catch {
      notify('error', t('admin.exams.notAnExam'));
    }
  }

  async function chooseKey() {
    const file = await pickFile('.json,application/json');
    if (!file) return;
    try {
      const data = JSON.parse(file.text) as { meta?: { format?: string } };
      if (data.meta?.format !== 'netzwerk-simulator-pruefungsschluessel') throw new Error();
      key = { name: file.name, data };
    } catch {
      notify('error', t('review.keyInvalid'));
    }
  }

  function errorText(error: unknown): string {
    const code = (error as { code?: string }).code ?? 'other';
    return t(`admin.exams.error.${['notAnExam', 'labelRequired', 'badSeats', 'badMinutes', 'keyMismatch', 'alreadyStarted', 'notStarted', 'unknownExam', 'tooLarge', 'examEnded', 'timeOver', 'notSubmitted', 'badUnlockPolicy', 'sebOff', 'quotaExceeded'].includes(code) ? code : 'other'}`);
  }

  async function create(event: SubmitEvent) {
    event.preventDefault();
    if (!learner) return;
    busy = true;
    try {
      const exam = await call<Exam>('POST', 'exams', { label, learner: learner.data, key: key?.data ?? null, seats, minutes, seb });
      learner = null;
      seb = false;
      key = null;
      label = '';
      open = exam;
      createOpen = false;
      await load();
      notify('ok', t('admin.exams.created', { label: exam.label }));
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      busy = false;
    }
  }

  async function act(path: string, body?: unknown, confirmText?: string): Promise<boolean> {
    if (!open || (confirmText && !confirm(confirmText))) return false;
    try {
      open = await call<Exam>('POST', `exams/${open.id}/${path}`, body);
      await load();
      return true;
    } catch (error) {
      notify('error', errorText(error));
      return false;
    }
  }

  /** Restzeit, die ein abgegebener Platz beim Wiederöffnen noch hat (Minuten, abgerundet). */
  function regularLeft(s: Seat): number {
    if (!open?.started) return 0;
    return Math.floor((open.started + (open.minutes + (s.extra || 0)) * 60_000 - Date.now()) / 60_000);
  }

  function reopen(s: Seat) {
    const min = regularLeft(s);
    if (min < 1) return notify('error', t('admin.exams.error.timeOver'));
    void act(`seats/${s.id}/reopen`, {}, t('admin.exams.reopenConfirm', { seat: s.id, min }));
  }

  async function remove(exam: Exam) {
    if (!confirm(t('admin.exams.confirmDelete', { label: exam.label }))) return;
    try {
      await call('DELETE', `exams/${exam.id}`);
      if (open?.id === exam.id) open = null;
      await load();
    } catch (error) {
      notify('error', errorText(error));
    }
  }

  async function submissions(): Promise<Submissions | null> {
    if (!open) return null;
    try {
      const data = await call<Submissions>('GET', `exams/${open.id}/submissions`);
      if (data.keyError) notify('error', t('admin.exams.keyUnreadable'));
      return data;
    } catch (error) {
      notify('error', errorText(error));
      return null;
    }
  }

  /** Sicherung der Prüfung: Schlüssel, alle Abgaben und Angaben je Platz (Dauer, Start, Abgabezeit). */
  const bundleText = (data: Submissions) =>
    serializeBundle({
      title: data.title,
      label: data.label,
      key: data.key ? JSON.stringify(data.key) : null,
      submissions: data.submissions.map(({ seat, updated, project }) => ({ seat, updated, project })),
      exam: { minutes: open?.minutes, started: open?.started ?? null, saved: Date.now(), seats: seatList.map((x) => ({ id: x.id, submitted: x.submitted ?? null, extra: x.extra })) },
    });

  /** Abgaben samt Schlüssel an die Auswertung übergeben: sofortige automatische Korrektur. */
  async function evaluate() {
    const data = await submissions();
    if (!data) return;
    if (data.submissions.length === 0) return notify('error', t('admin.exams.noSubmissions'));
    const parsed = parseBundle(bundleText(data), t('exam.seatWord'))!;
    reviewInbox.value = { title: data.title, key: parsed.key, files: parsed.files, bundle: parsed };
    if (!parsed.key) notify('error', t('admin.exams.noKey'));
    dialogs.show('review');
  }

  /** Prüfung mit allen Abgaben sichern: «Prüfungsname_Datum.json». */
  async function download() {
    // Platzangaben (Abgabezeiten) frisch laden, nicht den Stand der letzten Nachführung.
    if (open) open = await call<Exam>('GET', `exams/${open.id}`).catch(() => open);
    const data = await submissions();
    if (!data) return;
    downloadText(backupFilename(data.label, new Date()), bundleText(data));
  }

  /** Sicherung einlesen: öffnet die Auswertung mit allen Abgaben, Schlüssel und Korrektur. */
  async function importBackup() {
    const file = await pickFile('.json,application/json');
    if (!file) return;
    const parsed = parseBundle(file.text, t('exam.seatWord'));
    if (!parsed) return notify('error', t('admin.exams.backupInvalid'));
    if (parsed.files.length === 0) return notify('error', t('admin.exams.noSubmissions'));
    reviewInbox.value = { title: parsed.title, key: parsed.key, files: parsed.files, bundle: parsed };
    dialogs.show('review');
  }

  function printCards() {
    if (!open) return;
    const html = seatCardsHtml({ title: open.title, label: open.label, minutes: open.minutes, seats: seatList.map((s) => ({ id: s.id, code: s.code, extra: s.extra })), url: location.origin + location.pathname });
    downloadText(`platzkarten-${open.label.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.html`, html, 'text/html');
  }

  /** Code zum Beenden des Prüfungsmodus (aus dem Schlüssel), erst auf Klick geladen. */
  let unlock = $state<{ exam: string; code: string | null } | null>(null);
  const slug = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase();

  async function sheet() {
    return call<{ code: string | null; seats: SheetSeat[] }>('GET', `exams/${open!.id}/sheet`);
  }

  // --- Prüfungsblätter als PDF, Eigenständigkeitserklärung, Text für die Klasse ---------------
  const DECLARATION_KEY = 'netzwerk-simulator.examDeclaration';
  function storedDeclaration(): string | null {
    try {
      return localStorage.getItem(DECLARATION_KEY);
    } catch {
      return null;
    }
  }
  let withDeclaration = $state(true);
  /** Eigener Text der Lehrperson; null = Standardtext (bleibt nur in diesem Browser). */
  let ownDeclaration = $state<string | null>(storedDeclaration());
  const declaration = $derived(ownDeclaration ?? t('examSheets.pdf.declaration'));
  function setDeclaration(text: string | null) {
    ownDeclaration = text && text.trim() !== t('examSheets.pdf.declaration') ? text.slice(0, 2000) : null;
    try {
      if (ownDeclaration === null) localStorage.removeItem(DECLARATION_KEY);
      else localStorage.setItem(DECLARATION_KEY, ownDeclaration);
    } catch {
      // Ohne Speicher gilt der Text bis zum Neuladen.
    }
  }
  const link = $derived(examLink(location.origin));
  /** Erlaubte Monitore aus den SEB-Einstellungen dieses Browsers (Vorgabe 1). */
  function displays(): number {
    try {
      return cleanSebSettings(JSON.parse(localStorage.getItem('netzwerk-simulator.seb') ?? '{}')).displays;
    } catch {
      return SEB_DEFAULTS.displays;
    }
  }
  const message = $derived(open ? examMessage({ label: open.label, minutes: open.minutes, link, seb: !!open.seb, displays: displays() }) : '');

  async function printSheets() {
    if (!open) return;
    try {
      const data = await sheet();
      const pdf = examSheetsPdf({ title: open.title, label: open.label, minutes: open.minutes, link, seb: !!open.seb, seats: data.seats, declaration: withDeclaration ? declaration : '' });
      downloadText(`pruefungsblaetter-${slug(open.label)}.pdf`, pdf, 'application/pdf');
    } catch {
      notify('error', t('admin.exams.sheetError'));
    }
  }

  function showSheets() {
    const panel = document.getElementById('exam-sheets');
    panel?.setAttribute('open', '');
    panel?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      notify('ok', t('admin.exams.copied'));
    } catch {
      // Ohne Zugriff auf die Zwischenablage: Text markieren, damit Strg+C reicht.
      (document.getElementById('exam-message') as HTMLTextAreaElement | null)?.select();
    }
  }

  /** Farbe je Platz (wie die Lernendenliste von deep-check). */
  function seatTone(s: Seat): 'submitted' | 'online' | 'offline' | 'waiting' | 'absent' | 'locked' {
    if (s.unlockLocked) return 'locked';
    if (s.submitted || s.state === 'closed') return 'submitted';
    if (!s.joined) return 'absent';
    if (s.state === 'waiting') return 'waiting';
    return s.online ? 'online' : 'offline';
  }
  const tones = $derived(seatList.reduce<Record<string, number>>((acc, s) => ((acc[seatTone(s)] = (acc[seatTone(s)] ?? 0) + 1), acc), {}));

  async function showUnlock() {
    if (!open) return;
    try {
      unlock = { exam: open.id, code: (await sheet()).code };
    } catch {
      notify('error', t('admin.exams.sheetError'));
    }
  }

  const left = (seat: Seat) => {
    if (!seat.until) return '';
    const s = Math.round((seat.until - now) / 1000);
    return s > 0 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '';
  };
</script>

<div class="row top-actions">
  <button onclick={importBackup} title={t('admin.exams.importHint')}><Icon name="upload" size={16} />{t('admin.exams.import')}</button>
</div>
<details class="create-box" bind:open={createOpen}>
<summary><Icon name="plus" size={16} />{t('admin.exams.createTitle')}</summary>
<div class="modes" role="tablist">
  <button type="button" role="tab" aria-selected={createMode === 'build'} class:on={createMode === 'build'} onclick={() => (createMode = 'build')}>{t('admin.build.tabBuild')}</button>
  <button type="button" role="tab" aria-selected={createMode === 'upload'} class:on={createMode === 'upload'} onclick={() => (createMode = 'upload')}>{t('admin.build.tabUpload')}</button>
</div>
{#if createMode === 'build'}
  <AdminExamBuilder {call} {notify} oncreated={async (exam) => ((open = exam as Exam), (createOpen = false), await load())} />
{:else}
<form class="create" onsubmit={create}>
  <div class="row">
    <button type="button" onclick={chooseLearner}><Icon name="book" size={16} />{learner ? learner.name : t('admin.exams.learnerFile')}</button>
    <button type="button" onclick={chooseKey}><Icon name="key" size={16} />{key ? key.name : t('admin.exams.keyFile')}</button>
  </div>
  {#if learner}
    <div class="row">
      <label>{t('admin.exams.label')}<input bind:value={label} maxlength="60" required /></label>
      {#if learner.variants > 1}
        <span class="muted">{t('admin.exams.seatsFromVariants', { n: learner.variants })}</span>
      {:else}
        <label class="short">{t('exam.seats')}<input type="number" min="1" max="60" bind:value={seats} /></label>
      {/if}
      <label class="short">{t('admin.exams.minutesRequired')}<input type="number" min="1" max="600" step="1" bind:value={minutes} required /></label>
      <button type="submit" class="primary" disabled={busy || !label.trim()}>{t('admin.exams.create')}</button>
      {#if !label.trim()}<span class="warn" role="status">{t('admin.build.missing.label')}</span>{/if}
    </div>
    <label class="check"><input type="checkbox" bind:checked={seb} /> {t('seb.create')}</label>
    {#if !key}<p class="warn">{t('admin.exams.withoutKey')}</p>{/if}
  {/if}
  <p class="muted">{t('admin.exams.hint')}</p>
</form>
{/if}
</details>

{#if exams.length === 0}
  <p class="muted">{t('admin.exams.none')}</p>
{:else}
  <table>
    <thead>
      <tr><th>{t('admin.exams.label')}</th><th>{t('admin.exams.state')}</th><th>{t('exam.seats')}</th><th>{t('admin.until')}</th><th></th></tr>
    </thead>
    <tbody>
      {#each exams as e (e.id)}
        <tr class:active={open?.id === e.id}>
          <td><span class="name"><strong>{e.label}</strong>{#if e.seb}<span class="pill">{t('seb.short')}</span>{/if}{#if !e.hasKey}<span class="pill warn" title={t('admin.exams.withoutKey')}>{t('admin.exams.noKeyShort')}</span>{/if}</span></td>
          <td><span class="pill {e.state === 'running' ? 'live' : e.state === 'ready' ? 'ok' : ''}">{#if e.state === 'running'}<span class="led live"></span>{/if}{t(`admin.exams.state.${e.state}`)}</span></td>
          <td>{Array.isArray(e.seats) ? e.seats.length : `${e.joined ?? 0}/${e.seats}`}</td>
          <td>{when(e.expires)}</td>
          <td class="actions">
            <button onclick={async () => (open = await call<Exam>('GET', `exams/${e.id}`))}>{t('admin.show')}</button>
            <button class="danger icon" title={t('inspector.delete')} aria-label={`${t('inspector.delete')}: ${e.label}`} onclick={() => remove(e)}><Icon name="trash" size={16} /></button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

{#if open}
  <section class="cockpit">
  <div class="cockpit-head">
    <div>
      <h3>{open.label} <span class="pill {open.state === 'running' ? 'live' : open.state === 'ready' ? 'ok' : ''}">{#if open.state === 'running'}<span class="led live"></span>{/if}{t(`admin.exams.state.${open.state}`)}</span></h3>
      {#if open.title !== open.label}<p class="muted small">{open.title}</p>{/if}
    </div>
    {#if open.state !== 'ready'}
      <div class="progress">
        <strong>{t('admin.exams.submittedCount', { n: seatList.filter((x) => x.submitted).length, total: seatList.length })}</strong>
        <span class="muted small">{t('admin.exams.startedAt', { time: time(open.started) })}</span>
      </div>
    {/if}
  </div>
  <div class="row toolbar">
    {#if open.state === 'ready'}
      <button class="primary" onclick={() => act('start', undefined, t('admin.exams.confirmStart', { n: seatList.length, min: open!.minutes }))}><Icon name="play" size={16} />{t('admin.exams.start')}</button>
      <button onclick={showSheets}><Icon name="printer" size={16} />{t('admin.exams.printSheets')}</button>
      <button onclick={printCards}><Icon name="tag" size={16} />{t('admin.exams.print')}</button>
    {:else if open.state === 'running'}
      <button onclick={showSheets}><Icon name="printer" size={16} />{t('admin.exams.printSheets')}</button>
    {/if}
    <button onclick={showUnlock} title={t('admin.exams.unlockHint')}><Icon name="key" size={16} />{t('admin.exams.unlock')}</button>
    <button onclick={evaluate} disabled={open.state === 'ready'}><Icon name="checks" size={16} />{t('admin.exams.evaluate')}</button>
    <button onclick={download} disabled={open.state === 'ready'} title={t('admin.exams.downloadHint')}><Icon name="download" size={16} />{t('admin.exams.download')}</button>
    {#if open.state === 'running'}<button class="danger push" onclick={() => act('end', undefined, t('admin.exams.confirmEnd'))}>{t('admin.exams.end')}</button>{/if}
  </div>
  {#if unlock && unlock.exam === open.id}
    <p class="unlock" role="status">
      {#if unlock.code}{t('admin.exams.unlockIs')} <code>{unlock.code}</code>{:else}{t('admin.exams.unlockMissing')}{/if}
      <button class="ghost" onclick={() => (unlock = null)} aria-label={t('about.close')}><Icon name="close" size={16} /></button>
    </p>
  {/if}
  <p class="muted">{t(`admin.exams.help.${open.state}`)}</p>
  <SebPanel exam={open} onchange={(on, text) => act('seb', { on }, text)} onquitlink={(on) => act('seb', { quitLink: on })} />
  <form class="unlock-rule" onsubmit={(e) => (e.preventDefault(), void act('unlock', $state.snapshot(policy)).then((ok) => ok && notify('ok', t('admin.unlock.saved'))))}>
    <strong>{t('admin.unlock.title')}</strong>
    <label>{t('admin.unlock.attempts')}<input type="number" min="1" max="20" bind:value={policy.attempts} /></label>
    <label>{t('admin.unlock.lockMinutes')}<input type="number" min="0" max="240" bind:value={policy.lockMinutes} /></label>
    <button type="submit" disabled={open.state === 'ended' || (policy.attempts === open.unlock?.attempts && policy.lockMinutes === open.unlock?.lockMinutes)}>{t('admin.unlock.save')}</button>
    <p class="muted small">{t('admin.unlock.hint')}</p>
  </form>
  <ul class="legend" aria-label={t('admin.exams.state')}>
    {#each ['online', 'offline', 'waiting', 'submitted', 'absent', 'locked'] as tone (tone)}
      {#if tones[tone]}<li><span class="swatch {tone}"></span>{tones[tone]} {t(`admin.exams.legend.${tone}`)}</li>{/if}
    {/each}
  </ul>
  <table class="seats">
    <thead>
      <tr><th>{t('exam.seatWord')}</th><th>{t('admin.exams.code')}</th><th>{t('admin.exams.state')}</th><th>{t('admin.exams.saved')}</th><th>{t('admin.exams.until')}</th><th>{t('admin.exams.extra')}</th><th>{t('admin.exams.live')}</th></tr>
    </thead>
    <tbody>
      {#each seatList as s (s.id)}
        <tr class="tone-{seatTone(s)}">
          <td><strong>{s.id}</strong></td>
          <td><code>{s.code}</code></td>
          <td>
            {#if s.submitted}<span class="pill ok">✓ {t('admin.exams.seat.submittedAt', { time: time(s.submitted) })}</span>
            {:else if s.state === 'open' && !s.joined}<span class="pill warn">{t('admin.exams.seat.absent')}</span>
            {:else if s.state === 'open'}<span class="pill live"><span class="led live"></span>{t('admin.exams.seat.open')}</span>
            {:else}<span class="pill">{t(`admin.exams.seat.${s.state}`)}</span>{/if}
            {#if s.unlockLocked}
              <span class="pill alert"><Icon name="lock" size={12} />{t('admin.unlock.locked')}</span>
              <button class="small" title={t('admin.unlock.resetHint')} onclick={() => act(`seats/${s.id}/unlock-reset`, {})}>{t('admin.unlock.reset')}</button>
            {:else if s.unlockFails}<span class="pill warn">{t('admin.unlock.fails', { n: s.unlockFails })}</span>{/if}
          </td>
          <td>{time(s.saved)}</td>
          <td>{time(s.until)} {#if s.state === 'open'}<span class="muted">({left(s)})</span>{/if}</td>
          <td class="actions">
            <span class="extra">{s.extra ? `+${s.extra}′` : ''}</span>
            <button title={t('admin.exams.extraAdd', { n: 5 })} onclick={() => act(`seats/${s.id}/extra`, { minutes: 5 })}>+5′</button>
            <button title={t('admin.exams.extraAdd', { n: 15 })} onclick={() => act(`seats/${s.id}/extra`, { minutes: 15 })}>+15′</button>
            <button title={t('admin.exams.extraRemove')} disabled={!s.extra} onclick={() => act(`seats/${s.id}/extra`, { minutes: -5 })}>−5′</button>
          </td>
          <td class="actions">
            <span class="led" class:ok={s.online} title={s.online ? t('admin.exams.online') : t('admin.exams.offline')} aria-label={s.online ? t('admin.exams.online') : t('admin.exams.offline')} role="img"></span>
            {#if s.submitted && open.state === 'running'}<button class="small" title={t('admin.exams.reopenHint')} onclick={() => reopen(s)}>{t('admin.exams.reopen')}</button>{/if}
            <button class="icon" disabled={!s.session || !onwatch} title={t('admin.exams.watchHint')} aria-label={`${t('admin.exams.watch')}: ${t('exam.seatWord')} ${s.id}`} onclick={() => s.session && onwatch?.(s.session, `${open?.label ?? ''} · ${t('exam.seatWord')} ${s.id}`)}><Icon name="eye" size={16} /></button>
            <button disabled={!s.joined} title={t('admin.exams.releaseHint')} onclick={() => act(`seats/${s.id}/release`, {}, t('admin.exams.releaseConfirm', { seat: s.id }))}>{t('admin.exams.release')}</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
  {#if open.state !== 'ended'}
    <details class="panel" id="exam-sheets" open={open.state === 'ready'}>
      <summary>{t('admin.exams.sheetsTitle')}</summary>
      <p class="muted small">{t('admin.exams.sheetsHint')}</p>
      <label class="check"><input type="checkbox" bind:checked={withDeclaration} /> {t('admin.exams.declaration')}</label>
      {#if withDeclaration}
        <label class="block">{t('admin.exams.declarationText')}
          <textarea rows="4" value={declaration} maxlength="2000" onchange={(e) => setDeclaration(e.currentTarget.value)}></textarea>
        </label>
      {/if}
      <div class="row">
        <button class="primary" onclick={printSheets}><Icon name="printer" size={16} />{t('admin.exams.sheetsPdf')}</button>
        {#if withDeclaration && ownDeclaration !== null}<button class="quiet" onclick={() => setDeclaration(null)}>{t('admin.exams.declarationReset')}</button>{/if}
      </div>
    </details>
    <details class="panel">
      <summary>{t('admin.exams.messageTitle')}</summary>
      <p class="muted small">{t('admin.exams.messageHint')}</p>
      <textarea id="exam-message" class="message" rows="9" readonly value={message} onfocus={(e) => e.currentTarget.select()}></textarea>
      <div class="row"><button onclick={copyMessage}><Icon name="copy" size={16} />{t('admin.exams.copy')}</button></div>
    </details>
  {/if}
</section>
{/if}

<style>
  .top-actions {
    justify-content: flex-end;
    margin: 0 0 8px;
  }
  .name {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .modes {
    display: inline-flex;
    gap: 2px;
    margin-top: 14px;
    padding: 3px;
    background: var(--surface-2);
    border-radius: var(--a-radius-s);
  }
  .modes button {
    border: none;
    background: transparent;
    min-height: 30px;
  }
  .modes button.on {
    background: var(--surface);
    color: var(--text);
    box-shadow: 0 0 0 1px var(--border);
  }
  .unlock-rule {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 10px 14px;
    margin: 10px 0 16px;
    padding: 12px 14px;
    border: 1px solid var(--border);
    border-radius: var(--a-radius-s);
  }
  .unlock-rule strong {
    width: 100%;
  }
  .unlock-rule label {
    display: grid;
    gap: 4px;
  }
  .unlock-rule input {
    width: 7rem;
  }
  .unlock-rule p {
    width: 100%;
    margin: 0;
  }
  .create-box summary {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .create {
    display: grid;
    gap: 12px;
    margin-top: 14px;
  }
  .create .row {
    align-items: flex-end;
    margin: 0;
  }
  .create label:not(.check) {
    display: grid;
    gap: 6px;
  }
  .cockpit {
    margin-top: 24px;
    padding: 20px 22px 6px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--a-radius);
  }
  .cockpit table {
    border-radius: var(--a-radius-s);
  }
  .cockpit-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    margin-bottom: 14px;
  }
  .cockpit-head h3 {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0;
    font-size: 1.2rem;
  }
  .cockpit-head p {
    margin: 2px 0 0;
  }
  .progress {
    display: grid;
    justify-items: end;
    text-align: right;
  }
  .toolbar {
    padding-bottom: 14px;
    border-bottom: 1px solid var(--a-line);
  }
  .toolbar .push {
    margin-left: auto;
  }
  .icon {
    min-width: 32px;
    padding: 0 8px;
  }
  td.actions .led {
    vertical-align: middle;
    margin-right: 4px;
  }
  .create-box {
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 8px 12px;
    margin-bottom: 12px;
    background: var(--surface);
  }
  .create-box summary {
    cursor: pointer;
    font-weight: 600;
  }
  .unlock {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    border-radius: 6px;
    background: var(--panel-2, #f1f5f9);
  }
  .unlock code {
    font-size: 1.3rem;
    letter-spacing: 0.12em;
    font-weight: 600;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 0.85rem;
  }
  .short input {
    width: 6em;
  }
  /* Platzliste in Farben: grün verbunden, rot arbeitet ohne Verbindung, blau abgegeben,
     hellgrün wartet, grau nicht beigetreten, orange gesperrt. */
  .seats code {
    white-space: nowrap;
  }
  .seats tr > td:first-child {
    border-left: 4px solid transparent;
  }
  .seats tr.tone-online td {
    background: var(--a-ok-soft);
  }
  .seats tr.tone-online td:first-child {
    border-left-color: var(--a-ok);
  }
  .seats tr.tone-offline td {
    background: var(--a-alert-soft);
  }
  .seats tr.tone-offline td:first-child {
    border-left-color: var(--a-alert);
  }
  .seats tr.tone-submitted td {
    background: var(--a-done-soft);
  }
  .seats tr.tone-submitted td:first-child {
    border-left-color: var(--a-done);
  }
  .seats tr.tone-waiting td:first-child {
    border-left-color: var(--a-ok);
  }
  .seats tr.tone-absent td {
    color: var(--muted);
  }
  .seats tr.tone-locked td {
    background: var(--a-check-soft);
  }
  .seats tr.tone-locked td:first-child {
    border-left-color: var(--a-check);
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin: 12px 0 6px;
    padding: 0;
    list-style: none;
    font-size: 0.82rem;
    color: var(--muted);
  }
  .legend li {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .swatch {
    width: 12px;
    height: 12px;
    border-radius: 3px;
    border: 1px solid var(--border);
  }
  .swatch.online {
    background: var(--a-ok);
  }
  .swatch.offline {
    background: var(--a-alert);
  }
  .swatch.submitted {
    background: var(--a-done);
  }
  .swatch.waiting {
    background: var(--a-ok-soft);
    border-color: var(--a-ok);
  }
  .swatch.locked {
    background: var(--a-check);
  }
  .panel {
    margin: 10px 0;
    padding: 8px 12px;
    border: 1px solid var(--border);
    border-radius: var(--a-radius-s);
  }
  .panel summary {
    cursor: pointer;
    font-weight: 600;
  }
  .panel .block {
    display: grid;
    gap: 4px;
    margin: 8px 0;
    font-size: 0.85rem;
  }
  .panel textarea {
    width: 100%;
  }
  .message {
    margin-top: 6px;
    font-size: 0.85rem;
  }
  .extra {
    color: #b45309;
    font-weight: 600;
    margin-right: 4px;
  }
  .warn {
    color: #b45309;
  }
</style>
