<script lang="ts">
  import {
    backupFilename,
    correctionsBySeat,
    serializeBundle,
    type ParsedBundle,
    checkedCount,
    correctedScore,
    openChecks,
    goalPoints,
    parseBundle,
    parseNameList,
    parseCorrections,
    parseExamKey,
    pointsOf,
    readTasks,
    reviewCsv,
    reviewSubmission,
    serializeCorrections,
    similarPairs,
    type Corrections,
    type ExamKey,
    type SubmissionReview,
  } from '../../core';
  import { t } from '../../i18n';
  import Icon from './Icon.svelte';
  import ReviewDiff from './ReviewDiff.svelte';
  import '../admin.css';
  import { pickFile } from '../actions';
  import { errorText } from '../labels';
  import { downloadText } from '../persist/files';
  import { learnerReport, reviewDiff } from '../reviewDiff';
  import { reviewReportHtml } from '../reviewReport';
  import { editor } from '../state/editor.svelte';
  import { reviewInbox, type ResultRelease, type ReviewInput } from '../state/reviewInbox';

  /**
   * Für Lehrpersonen: Projektdateien der Klasse auf einmal öffnen und gegen die
   * Aufgabe bzw. den Prüfungsschlüssel prüfen. Punkte lassen sich von Hand
   * korrigieren und mit Bemerkungen versehen (Korrekturdatei), Berichte gibt es
   * für die Einsicht. Alles bleibt im Browser; nichts wird hochgeladen.
   */
  let { onclose }: { onclose: () => void } = $props();

  type Ok = Extract<SubmissionReview, { ok: true }>;
  let reviews = $state.raw<SubmissionReview[]>([]);
  let texts = $state.raw<{ name: string; text: string | null }[]>([]);
  let key = $state.raw<ExamKey | null>(null);
  let corrections = $state<Corrections>({});
  /** Geladene Sammeldatei bzw. Sicherung einer Prüfung: lässt sich samt Korrektur wieder sichern. */
  let bundle = $state.raw<ParsedBundle | null>(null);
  /** Abgabe in der Admin-Konsole ansehen und simulieren (nur bei einer Server-Prüfung). */
  let inspect = $state.raw<((seat: string) => boolean) | null>(null);
  /** Resultate über den Platz-Code freigeben (nur Server-Prüfung). */
  let release = $state.raw<ResultRelease | null>(null);
  /** Server-Prüfung: Nachkorrektur laufend auf dem Server ablegen (für Sicherung und Archiv). */
  let saveRemote: ReviewInput['saveCorrections'] | null = null;
  let onopened: (() => void) | null = null;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let lastSaved = '';
  /** Nachkorrektur aller Plätze dieser Auswertung (leer = keine, damit der Server sie löscht). */
  function correctionsToSave() {
    const plain = $state.snapshot(corrections) as Corrections;
    return Object.fromEntries((bundle?.files ?? []).map((f) => [f.seat, plain[f.name] ?? {}]));
  }
  function flushCorrections() {
    clearTimeout(saveTimer);
    if (!saveRemote || !bundle) return;
    const next = correctionsToSave();
    const text = JSON.stringify(next);
    if (text === lastSaved) return;
    lastSaved = text;
    void saveRemote(next).then((ok) => {
      if (!ok) lastSaved = '';
    });
  }
  // Jede Änderung der Nachkorrektur nach kurzer Ruhe speichern; beim Schliessen sofort.
  $effect(() => {
    JSON.stringify(corrections);
    if (!saveRemote) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushCorrections, 1200);
  });
  $effect(() => () => flushCorrections());

  /** Abgabe aus einer Sicherung bzw. einem Archiv im Simulator öffnen (z.B. bei einem Rekurs); ohne Prüfungsmodus. */
  function openArchived(review: Ok) {
    const { exam: _exam, ...tasks } = review.tasks;
    if (editor.acting) editor.setMode('design');
    editor.replace(review.topology, { undoable: true, tasks, snapshots: [] });
    editor.notify(t('review.openedArchived', { name: review.name }));
    close();
    onopened?.();
  }
  /** Freigegebene Plätze (alle Gruppen); angezeigt und zurückgezogen werden nur die der angezeigten Abgaben. */
  let releasedSeats = $state<string[]>([]);
  /** Vergleich «abgegeben – erwartet» (mit der Lösung) in die Freigabe aufnehmen. */
  let releaseDiff = $state(true);
  let releasing = $state(false);
  /** Gruppe (z.B. Klasse) je Abgabe, aus den Angaben der Prüfung; Filter «alle» = ''. */
  const groupOf = $derived.by(() => {
    const bySeat = new Map((bundle?.exam?.seats ?? []).filter((x) => x.group).map((x) => [x.id, x.group!]));
    return new Map((bundle?.files ?? []).map((f) => [f.name, bySeat.get(f.seat) ?? '']));
  });
  const groupNames = $derived([...new Set([...groupOf.values()].filter(Boolean))]);
  let groupFilter = $state('');
  const shown = $derived(groupFilter && groupNames.includes(groupFilter) ? reviews.filter((r) => groupOf.get(r.name) === groupFilter) : reviews);
  const seatOfFile = (name: string) => bundle?.files.find((f) => f.name === name)?.seat ?? null;
  function useBundle(b: ParsedBundle) {
    bundle = b;
    if (Object.keys(b.corrections).length) {
      corrections = { ...b.corrections };
      editor.notify(t('review.backupCorrections', { n: Object.keys(b.corrections).length }));
    }
  }
  let selected = $state<{ file: string; goal: string | null } | null>(null);
  /** Spalte (Ziel), deren Text unten in der Legende hervorgehoben ist. */
  let column = $state<string | null>(null);
  const activeColumn = $derived(selected?.goal ?? column);
  function showGoal(id: string) {
    column = id;
    // Den Text des Ziels unten zeigen, ohne die Tabelle zu verlassen.
    queueMicrotask(() => dialog.querySelector('.legend li.active, .diff .goal.active')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }
  let running = $state(0);
  let total = $state(0);
  /** Namensliste der Lehrperson: bleibt nur in diesem Fenster, wird nirgends gespeichert. */
  let nameText = $state('');
  const names = $derived(parseNameList(nameText));
  const seatOf = (file: string) => file.split(/\s+/).pop()!.replace(/\.json$/i, '').toUpperCase();
  const person = (file: string) => names.get(seatOf(file)) ?? null;
  const display = (file: string) => (person(file) ? `${file} – ${person(file)}` : file);
  let dialog: HTMLDialogElement;

  // Spalten: Schlüssel, geladene Aufgabe, sonst die der ersten lesbaren Datei.
  const columns = $derived(key?.variants[0]?.tasks ?? editor.tasks ?? reviews.find((r) => r.ok)?.tasks ?? null);
  /** Noten (bzw. ohne Notenskala Punkte) der lesbaren Abgaben einer Liste, mit Nachkorrektur. */
  function results(list: SubmissionReview[]) {
    const ok = list.filter((r): r is Ok => r.ok);
    const scores = ok.map((r) => correctedScore(r, corrections[r.name]));
    const grades = columns?.grading ? scores.map((x) => x.grade ?? 1) : [];
    const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
    return { ok, grades, average: mean(grades), points: mean(scores.map((x) => x.points)), max: scores[0]?.max ?? 0 };
  }
  /** Kopf der Auswertung: Abgaben, Notendurchschnitt (sonst Punkteschnitt), genügend (Note ab 4), ungenügend. */
  const summary = $derived.by(() => {
    if (!columns) return null;
    const { ok, grades, average, points, max } = results(shown);
    return {
      total: shown.length,
      failed: shown.length - ok.length,
      open: ok.reduce((n, r) => n + openChecks(r, corrections[r.name]).length, 0),
      checked: ok.reduce((n, r) => n + checkedCount(r, corrections[r.name]), 0),
      average,
      points: !columns.grading && withPoints ? points : null,
      max,
      pass: grades.filter((g) => g >= 4).length,
      below: grades.filter((g) => g < 4).length,
    };
  });
  const withPoints = $derived(!!columns && (columns.grading || columns.goals.some((g) => g.points !== undefined)));
  const similar = $derived(similarPairs(reviews));
  const similarTo = (name: string) => similar.filter((p) => p.a === name || p.b === name).map((p) => `${p.a === name ? p.b : p.a} (${Math.round(p.score * 100)} %)`);
  const title = $derived(key?.title ?? columns?.title ?? '');

  $effect(() => {
    dialog.showModal();
    // Abgaben aus der Admin-Konsole (Server-Prüfung): sofort automatisch auswerten.
    const inbox = reviewInbox.value;
    reviewInbox.value = null;
    if (inbox) {
      if (inbox.key) useKey(inbox.key);
      if (inbox.bundle) useBundle(inbox.bundle);
      inspect = inbox.inspect ?? null;
      release = inbox.release ?? null;
      saveRemote = inbox.saveCorrections ?? null;
      onopened = inbox.onopened ?? null;
      // Was vom Server kam, gilt als gespeichert.
      lastSaved = saveRemote && inbox.bundle ? JSON.stringify(Object.fromEntries(inbox.bundle.files.map((f) => [f.seat, inbox.bundle!.corrections[f.name] ?? {}]))) : '';
      releasedSeats = inbox.release?.released ?? [];
      // Kann noch jemand starten (z.B. Nachprüfung), zeigt die Freigabe vorerst keine Lösung: Varianten wiederholen sich.
      releaseDiff = !inbox.release?.pending;
      texts = inbox.files;
      void evaluate();
    }
  });

  let run = 0;
  /** Eine Abgabe nach der anderen auswerten, damit Fortschritt sichtbar bleibt und der Browser nicht hängt. */
  async function evaluate() {
    const id = ++run;
    const list = texts;
    total = list.length;
    running = list.length;
    const out: SubmissionReview[] = [];
    for (const { name, text } of list) {
      await new Promise((r) => setTimeout(r, 0));
      if (id !== run) return;
      out.push(text === null ? { ok: false, name, error: { code: 'readFailed' } } : reviewSubmission(name, text, key ? null : editor.tasks, key));
      running = list.length - out.length;
    }
    reviews = out;
    running = 0;
  }

  function useKey(text: string): boolean {
    const parsed = parseExamKey(text, readTasks);
    if (!parsed.ok) {
      editor.notify(t('review.keyInvalid'), 'error');
      return false;
    }
    key = parsed.key;
    editor.notify(t('review.keyLoaded', { title: parsed.key.title, n: parsed.key.variants.length }));
    return true;
  }

  async function choose(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const files = [...(input.files ?? [])].sort((a, b) => a.name.localeCompare(b.name));
    input.value = '';
    if (files.length === 0) return;
    const read = await Promise.all(files.map((f) => f.text().catch(() => null)));
    // Sammeldatei einer Server-Prüfung: je Platz eine Abgabe, Schlüssel dabei.
    const bundles = read.map((text) => (text ? parseBundle(text, t('exam.seatWord')) : null));
    bundle = null;
    if (bundles.some(Boolean)) {
      const keyText = bundles.find((b) => b?.key)?.key;
      if (keyText) useKey(keyText);
      const only = bundles.filter(Boolean);
      if (only.length === 1 && files.length === 1) useBundle(only[0]!);
    }
    texts = files.flatMap((f, i) => bundles[i]?.files ?? [{ name: f.name, text: read[i] ?? null }]);
    void evaluate();
  }

  async function loadKey() {
    const file = await pickFile('.json,application/json');
    if (!file) return;
    if (useKey(parseBundle(file.text, '')?.key ?? file.text) && texts.length) void evaluate();
  }

  async function loadCorrections() {
    const file = await pickFile('.json,application/json');
    if (!file) return;
    const parsed = parseCorrections(file.text);
    if (!parsed) return editor.notify(t('review.correctionsInvalid'), 'error');
    corrections = parsed;
  }

  /** Dateinamen wie «Prüfungsname_Datum…» (Bezeichnung der Prüfung, sonst Titel). */
  const fileName = (suffix: string, ext = 'json') => backupFilename(bundle?.label || title || t('review.title'), new Date(), suffix, ext);

  /** Gewählte Gruppe im Dateinamen der CSV und Berichte (eine Notenliste je Klasse). */
  const groupSuffix = () => (groupFilter && groupNames.includes(groupFilter) ? `_${groupFilter.replace(/[^\p{L}\p{N}-]+/gu, '-')}` : '');

  /** Prüfung mit allen Abgaben und der Nachkorrektur sichern: «Prüfungsname_Datum.json». */
  function saveBackup() {
    if (!bundle) return;
    const plain = $state.snapshot(corrections) as Corrections;
    const text = serializeBundle({ ...bundle.raw, exam: { ...(bundle.raw.exam ?? {}), saved: Date.now() }, corrections: correctionsBySeat(plain, bundle.files) });
    downloadText(fileName(''), text);
  }

  function saveCorrections() {
    downloadText(fileName('_Korrektur'), serializeCorrections(key?.id, $state.snapshot(corrections) as Corrections));
  }

  /** Für CSV und Berichte: Namen aus der Namensliste anfügen (nur in der Datei bei der Lehrperson). */
  function labelled(): { reviews: SubmissionReview[]; corrections: Corrections } {
    const plain = $state.snapshot(corrections) as Corrections;
    if (names.size === 0) return { reviews: shown, corrections: plain };
    return {
      reviews: shown.map((r) => ({ ...r, name: display(r.name) })),
      corrections: Object.fromEntries(Object.entries(plain).map(([file, c]) => [display(file), c])),
    };
  }

  /** Zur nächsten Stelle, die noch von Hand geprüft werden muss (orange), ab der gewählten Zelle. */
  function nextOpen() {
    if (!columns) return;
    const list = shown.flatMap((r) => (r.ok ? columns.goals.filter((g) => openChecks(r, corrections[r.name]).includes(g.id)).map((g) => ({ file: r.name, goal: g.id })) : []));
    if (!list.length) return;
    const at = selected ? list.findIndex((x) => x.file === selected!.file && x.goal === selected!.goal) : -1;
    const next = list[(at + 1) % list.length]!;
    selected = next;
    showGoal(next.goal);
    queueMicrotask(() => dialog.querySelector<HTMLElement>('td.sel button')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }));
  }

  /** Vor dem Export warnen, wenn noch unsichere Stellen offen sind (wie «Freigeben» bei deep-check). */
  const exportOk = () => !summary?.open || confirm(t('review.openWarning', { n: summary.open }));

  function saveCsv() {
    if (!columns || !exportOk()) return;
    const out = labelled();
    const csv = reviewCsv(
      columns,
      out.reviews,
      { file: t('review.file'), score: t('review.score'), error: t('review.error'), points: t('review.points'), grade: t('review.grade'), name: t('review.name'), variant: t('exam.seatWord'), comment: t('review.report.comment') },
      out.corrections,
    );
    // BOM, damit Excel Umlaute richtig liest.
    downloadText(fileName(`${groupSuffix()}_Auswertung`, 'csv'), '\ufeff' + csv, 'text/csv');
  }

  function saveReports() {
    if (!exportOk()) return;
    const out = labelled();
    downloadText(fileName(`${groupSuffix()}_Berichte`, 'html'), reviewReportHtml(out.reviews, out.corrections, title), 'text/html');
  }

  /** Resultate der angezeigten Abgaben (gewählte Klasse) freigeben: ohne Namen, je Platz ein Bericht. */
  async function releaseResults() {
    if (!release || !exportOk()) return;
    const plain = $state.snapshot(corrections) as Corrections;
    const results = shown.flatMap((r) => {
      const seat = r.ok ? seatOfFile(r.name) : null;
      return r.ok && seat ? [{ seat, report: learnerReport(r, plain[r.name], releaseDiff) }] : [];
    });
    if (results.length === 0) return editor.notify(t('review.release.none'), 'error');
    const warn = release.pending ? `\n\n${t('review.release.pending')}` : '';
    if (!confirm(t(releaseDiff ? 'review.release.confirmDiff' : 'review.release.confirm', { n: results.length }) + warn)) return;
    releasing = true;
    const seats = await release.send(results);
    releasing = false;
    if (seats !== null) releasedSeats = seats;
  }

  /** Freigegebene Plätze unter den angezeigten Abgaben (z.B. der gewählten Gruppe). */
  const releasedShown = $derived(
    shown.flatMap((r) => {
      const seat = r.ok ? seatOfFile(r.name) : null;
      return seat && releasedSeats.includes(seat) ? [seat] : [];
    }),
  );

  async function withdrawResults() {
    if (!release || !releasedShown.length || !confirm(t('review.release.withdrawConfirm', { n: releasedShown.length }))) return;
    const rest = await release.withdraw(releasedShown);
    if (rest !== null) releasedSeats = rest;
  }

  function close() {
    dialog.close();
    onclose();
  }

  const mark = (review: SubmissionReview, id: string) => (review.ok ? review.marks.find((m) => m.id === id) : undefined);
  const selectedReview = $derived(selected ? (reviews.find((r) => r.ok && r.name === selected!.file) as Ok | undefined) : undefined);
  /**
   * Aufgabenblatt unter der Tabelle: das des gewählten Platzes (jeder Platz kann eine eigene
   * Variante haben), sonst das der Spalten. So passen Texte immer zur angeschauten Abgabe.
   */
  const sheet = $derived(selectedReview?.tasks ?? columns);
  const sheetGoal = (id: string) => sheet?.goals.find((g) => g.id === id);
  const selectedGoal = $derived(selected?.goal ? selectedReview?.tasks.goals.find((g) => g.id === selected!.goal) : undefined);
  /** Vergleich «abgegeben – erwartet» der gewählten Abgabe (wie ein git diff). */
  const diff = $derived(selectedReview ? reviewDiff(selectedReview, corrections[selectedReview.name]) : null);
  const selectedMark = $derived(selectedReview && selected?.goal ? selectedReview.marks.find((m) => m.id === selected!.goal) : undefined);

  function correction(file: string) {
    corrections[file] ??= {};
    return corrections[file]!;
  }
  function setPoints(file: string, goal: string, value: string) {
    const c = correction(file);
    const v = value.trim() === '' ? NaN : Number(value.replace(',', '.'));
    c.points ??= {};
    if (Number.isNaN(v)) delete c.points[goal];
    else c.points[goal] = v;
  }
  function setNote(file: string, goal: string, value: string) {
    const c = correction(file);
    c.notes ??= {};
    if (value.trim()) c.notes[goal] = value;
    else delete c.notes[goal];
  }
  const fmt = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
  const autoPoints = (review: Ok, goalId: string) => goalPoints(review, goalId) ?? 0;
  /** Bestätigen oder Vorschlag übernehmen: Punkte eintragen, damit gilt das Ziel als geprüft. */
  function settle(file: string, goal: string, points: number | null) {
    setPoints(file, goal, points === null ? '' : String(points));
  }
</script>

<dialog bind:this={dialog} class="admin-look" aria-labelledby="review-title" onclose={onclose}>
  <header class="head">
    <div>
      <h2 id="review-title">{t('review.title')}</h2>
      <p class="muted">
        {#if key}{t('review.helpKey', { title: key.title, n: key.variants.length })}{:else if editor.tasks}{t('review.helpTask', { title: editor.tasks.title })}{/if}
        {t('review.help')}
      </p>
    </div>
    <button class="quiet close" onclick={close} aria-label={t('review.close')}><Icon name="close" size={18} /></button>
  </header>
  <div class="body">
  <div class="toolbar">
    <label class="choose">
      <span class="button"><Icon name="plus" size={16} />{t('review.choose')}</span>
      <input type="file" accept=".json,application/json" multiple onchange={choose} class="visually-hidden" />
    </label>
    <button onclick={loadKey}><Icon name="key" size={16} />{key ? t('review.keyOther') : t('review.loadKey')}</button>
    {#if key}<button class="quiet" onclick={() => ((key = null), texts.length && evaluate())}>{t('review.keyRemove')}</button>{/if}
    <button onclick={loadCorrections}><Icon name="download" size={16} />{t('review.loadCorrections')}</button>
  </div>
  <details class="names">
    <summary>{t('review.names')}{names.size ? ` (${names.size})` : ''}</summary>
    <p class="muted">{t('review.namesHint')}</p>
    <textarea bind:value={nameText} rows="4" placeholder={t('review.namesPlaceholder')} spellcheck="false" autocomplete="off"></textarea>
  </details>

  {#if running}
    <p role="status">{t('review.running', { n: running })} <progress max={total} value={total - running}></progress></p>
  {:else if reviews.length === 0}
    <p class="muted">{t('review.empty')}</p>
  {:else if !columns}
    <p class="error">{t('error.noTasks')}</p>
  {:else}
    {#if groupNames.length > 1}
      <div class="group-tabs" role="tablist" aria-label={t('review.groups')}>
        {#each ['', ...groupNames] as g (g)}
          {@const list = g ? reviews.filter((r) => groupOf.get(r.name) === g) : reviews}
          {@const avg = results(list).average}
          <button role="tab" aria-selected={groupFilter === g} class:on={groupFilter === g} onclick={() => ((groupFilter = g), (selected = null))} title={avg !== null ? t('review.groupAverage', { avg: avg.toFixed(2) }) : undefined}>
            {g || t('review.allGroups')} <span class="muted">({list.length})</span>{#if avg !== null}<span class="avg">⌀ {avg.toFixed(2)}</span>{/if}
          </button>
        {/each}
      </div>
    {/if}
    {#if summary}
      <section class="figures" aria-label={t('review.summary')}>
        <div class="fig"><span class="fignum">{summary.total}</span><span class="lbl">{t('review.sumTotal')}</span></div>
        {#if summary.points !== null}
          <div class="fig"><span class="fignum">{fmt(summary.points)}<span class="of">/{summary.max}</span></span><span class="lbl">{t('review.sumAveragePoints')}</span></div>
        {/if}
        {#if summary.average !== null}
          <div class="fig"><span class="fignum">{summary.average.toFixed(2)}</span><span class="lbl">{groupFilter && groupNames.includes(groupFilter) ? t('review.sumAverageOf', { group: groupFilter }) : t('review.sumAverage')}</span></div>
          <div class="fig"><span class="fignum ok">{summary.pass}</span><span class="lbl">{t('review.sumPass')}</span></div>
          <div class="fig"><span class="fignum bad">{summary.below}</span><span class="lbl">{t('review.sumBelow')}</span></div>
        {/if}
        {#if summary.open || summary.checked}
          <div class="fig">
            <span class="fignum" class:check={summary.open > 0} class:ok={summary.open === 0}>{summary.open}</span>
            <span class="lbl">{summary.open ? t('review.toCheck') : t('review.allChecked', { n: summary.checked })}</span>
          </div>
          {#if summary.open}<div class="fig next"><button onclick={nextOpen}>{t('review.nextOpen')}</button></div>{/if}
        {/if}
        {#if summary.failed}<div class="fig"><span class="fignum bad">{summary.failed}</span><span class="lbl">{t('review.sumError')}</span></div>{/if}
      </section>
    {/if}
    {#if similar.length}
      <p class="alert-box" role="alert">{t('review.similar', { n: similar.length })}</p>
    {/if}
    <div class="scroller">
      <table>
        <thead>
          <tr>
            <th scope="col">{t('review.file')}</th>
            {#if key}<th scope="col">{t('exam.seatWord')}</th>{/if}
            <th scope="col" class="num">{t('review.score')}</th>
            {#if withPoints}<th scope="col" class="num">{t('review.points')}</th>{/if}
            {#if columns.grading}<th scope="col" class="num">{t('review.grade')}</th>{/if}
            {#each columns.goals as goal, i (goal.id)}
              <th scope="col" class="goal" class:col={activeColumn === goal.id} title={sheetGoal(goal.id)?.text ?? goal.text}><button class="link" onclick={() => showGoal(goal.id)} aria-label={t('review.showGoal', { n: i + 1 })}>{i + 1}</button></th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each shown as review, i (i)}
            {@const c = corrections[review.name]}
            <tr class:similar={similarTo(review.name).length > 0} class:active={selected?.file === review.name} aria-current={selected?.file === review.name ? 'true' : undefined}>
              <th scope="row">
                <button class="link" onclick={() => (selected = { file: review.name, goal: null })} disabled={!review.ok} title={t('review.commentHint')}>{review.name}</button>
                {#if person(review.name)}<span class="person">{person(review.name)}</span>{/if}
                {#if c?.comment}<span class="pill" title={c.comment}>{t('review.hasComment')}</span>{/if}
                {#if review.ok && openChecks(review, c).length}<span class="pill check">{t('review.toCheckRow', { n: openChecks(review, c).length })}</span>{/if}
                {#if similarTo(review.name).length}<span class="pill warn" title={t('review.similarTo', { list: similarTo(review.name).join(', ') })}>{t('review.similarShort')}</span>{/if}
                {#if review.ok && review.ownTasks && review.tasks.title !== columns.title}
                  <span class="muted">({t('review.ownTasks')})</span>
                {/if}
              </th>
              {#if review.ok}
                {@const score = correctedScore(review, c)}
                {#if key}<td>{review.variant ?? ''}</td>{/if}
                <td class="num">{review.passed}/{review.assessable}</td>
                {#if withPoints}<td class="num">{fmt(score.points)}/{score.max}</td>{/if}
                {#if columns.grading}<td class="num"><span class="grade" class:low={(score.grade ?? 1) < 4}>{(score.grade ?? 1).toFixed(1)}</span></td>{/if}
                {#each columns.goals as goal (goal.id)}
                  {@const m = mark(review, goal.id)}
                  {@const own = c?.points?.[goal.id] !== undefined}
                  {@const p = goalPoints(review, goal.id, c)}
                  {@const g = review.tasks.goals.find((x) => x.id === goal.id)}
                  <td
                    class="goal"
                    class:passed={p !== null && g && p >= pointsOf(g)}
                    class:partial={p !== null && g && p > 0 && p < pointsOf(g)}
                    class:failed={p === 0 && !(m && !m.skipped && m.check && !own)}
                    class:check={m && !m.skipped && m.check && !own}
                    class:sel={selected?.file === review.name && selected.goal === goal.id}
                    class:col={activeColumn === goal.id}
                  >
                    <button
                      class="cell"
                      onclick={() => ((selected = { file: review.name, goal: goal.id }), showGoal(goal.id))}
                      title={m?.skipped ? t('review.skipped') : m && !m.skipped && m.check && !own ? `${t('review.checkHint')}: ${t(`review.check.${m.check.code}`, m.check.params)}` : m && !m.skipped && m.assumed ? t('review.assumed', { names: m.assumed }) : m && !m.passed && m.reason ? t(`tasks.reason.${m.reason.code}`, m.reason.params) : (g?.text ?? goal.text)}
                    >
                      {#if !m}{''}{:else if m.skipped}–{:else if m.check && !own}{m.manual ? '✎' : '?'}{:else if withPoints && g}{fmt(p ?? 0)}{:else if g && p !== null}{p >= pointsOf(g) ? '✓' : p > 0 ? '◐' : '✗'}{:else}{m.passed ? '✓' : '✗'}{/if}{#if own && m && !m.skipped && m.check}<Icon name="check" size="0.9em" inline />{:else if own || c?.notes?.[goal.id]}*{/if}
                    </button>
                  </td>
                {/each}
              {:else}
                <td colspan={columns.goals.length + 1 + (key ? 1 : 0) + (withPoints ? 1 : 0) + (columns.grading ? 1 : 0)} class="error">{review.error.code === 'otherExam' || review.error.code === 'noVariant' ? t(`review.error.${review.error.code}`) : errorText(review.error)}</td>
              {/if}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

    <ul class="colors" aria-label={t('review.colors')}>
      <li><span class="swatch passed"></span>{t('review.color.full')}</li>
      <li><span class="swatch partial"></span>{t('review.color.partial')}</li>
      <li><span class="swatch failed"></span>{t('review.color.none')}</li>
      <li><span class="swatch check"></span>{t('review.color.check')}</li>
      <li><span class="swatch"></span>{t('review.color.skipped')}</li>
      <li><Icon name="check" size="0.9em" inline /> {t('review.color.checked')} · * {t('review.color.own')}</li>
    </ul>

    {#if selected && selectedReview}
      <div class="editor" aria-label={t('review.correct')}>
        <strong>{selectedReview.name}</strong>
        {#if inspect && seatOfFile(selectedReview.name)}
          <button class="inspect" title={t('review.inspectHint')} onclick={() => inspect && inspect(seatOfFile(selectedReview.name)!) && close()}><Icon name="eye" size={14} />{t('review.inspect')}</button>
        {:else if bundle && !inspect}
          <button class="inspect" title={t('review.openArchivedHint')} onclick={() => openArchived(selectedReview)}><Icon name="eye" size={14} />{t('review.openArchived')}</button>
        {/if}
        {#if selectedGoal && selected.goal}
          {@const goalId = selected.goal}
          <span>– {selectedGoal.text} ({t('tasks.points', { n: pointsOf(selectedGoal) })})</span>
          {#if selectedMark && !selectedMark.skipped && !selectedMark.passed && selectedMark.reason}<p class="muted">{t(`tasks.reason.${selectedMark.reason.code}`, selectedMark.reason.params)}</p>{/if}
          {#if selectedMark && !selectedMark.skipped && selectedMark.assumed}<p class="muted">{t('review.assumed', { names: selectedMark.assumed })}</p>{/if}
          {#if selectedMark && !selectedMark.skipped && selectedMark.check}
            {@const chk = selectedMark.check}
            {@const own = corrections[selectedReview.name]?.points?.[goalId]}
            {@const auto = autoPoints(selectedReview, goalId)}
            <div class="checkbox" class:done={own !== undefined}>
              {#if own === undefined}
                <strong>{t('review.checkHint')}</strong>
                <span>{t(`review.check.${chk.code}`, chk.params)}</span>
                <div class="check-actions">
                  {#if chk.code !== 'manual'}<button onclick={() => settle(selectedReview.name, goalId, auto)}>{t('review.confirm', { n: fmt(auto) })}</button>{/if}
                  {#if chk.suggested !== undefined && chk.suggested !== auto}<button class="primary" onclick={() => settle(selectedReview.name, goalId, chk.suggested!)}>{t('review.suggest', { n: fmt(chk.suggested) })}</button>{/if}
                  {#if chk.code === 'manual'}<span class="muted">{t('review.enterPoints')}</span>{/if}
                  <button class="quiet" onclick={nextOpen}>{t('review.nextOpen')}</button>
                </div>
              {:else}
                <span class="checked"><Icon name="check" size="0.9em" inline /> {own === auto ? t('review.checked') : t('review.checkedOther', { own: fmt(own), auto: fmt(auto) })}</span>
                <button class="quiet" onclick={() => settle(selectedReview.name, goalId, null)} title={t('review.reopenHint')}>{t('review.reopen')}</button>
                {#if summary?.open}<button class="quiet" onclick={nextOpen}>{t('review.nextOpen')}</button>{/if}
              {/if}
            </div>
          {/if}
          <div class="fields">
            <label>{t('review.ownPoints')}<input value={corrections[selectedReview.name]?.points?.[goalId] ?? ''} placeholder={fmt(goalPoints(selectedReview, goalId) ?? 0)} inputmode="decimal" onchange={(e) => setPoints(selectedReview.name, goalId, e.currentTarget.value)} /></label>
            <label class="grow">{t('review.note')}<input value={corrections[selectedReview.name]?.notes?.[goalId] ?? ''} onchange={(e) => setNote(selectedReview.name, goalId, e.currentTarget.value)} /></label>
          </div>
        {:else}
          <label class="block">{t('review.report.comment')}<textarea value={corrections[selectedReview.name]?.comment ?? ''} onchange={(e) => (correction(selectedReview.name).comment = e.currentTarget.value)}></textarea></label>
        {/if}
      </div>
    {/if}

    {#if sheet}
      <p class="sheet-title">
        {#if selectedReview}<strong>{t('review.sheetOf', { name: display(selectedReview.name) })}</strong>{#if selectedReview.variant}<span class="muted"> · {t('exam.seatWord')} {selectedReview.variant}</span>{/if}
        {:else if key && key.variants.length > 1}<strong>{t('review.sheetVariant', { id: key.variants[0]!.id })}</strong><span class="muted"> · {t('review.sheetPick')}</span>
        {:else}<strong>{sheet.title}</strong>{/if}
      </p>
    {/if}
    {#if selectedReview && diff}
      <ReviewDiff hunks={diff} active={activeColumn} {withPoints} onpick={(goal) => ((selected = { file: selectedReview.name, goal }), showGoal(goal))} />
    {:else}
      <ol class="legend muted">
        {#each sheet?.goals ?? [] as goal (goal.id)}
          <li class:active={activeColumn === goal.id}><span>{goal.section ? `${goal.section}: ` : ''}{goal.text}{#if withPoints}<span class="pts">{t('tasks.points', { n: goal.points ?? 1 })}</span>{/if}</span></li>
        {/each}
      </ol>
    {/if}
  {/if}

  </div>
  <footer class="actions">
    {#if bundle}<button onclick={saveBackup} title={t('review.saveBackupHint')}><Icon name="download" size={16} />{t('review.saveBackup')}</button>{/if}
    <button onclick={saveCorrections} disabled={reviews.length === 0}>{t('review.saveCorrections')}</button>
    <span class="spacer"></span>
    {#if release}
      <span class="release">
        <strong>{t('review.release.label')}</strong>
        <label title={t('review.release.diffHint')}><input type="checkbox" bind:checked={releaseDiff} />{t('review.release.diff')}</label>
        <button onclick={releaseResults} disabled={!columns || reviews.length === 0 || running > 0 || releasing} title={t('review.release.hint')}><Icon name="send" size={16} />{groupFilter && groupNames.includes(groupFilter) ? t('review.release.buttonGroup', { group: groupFilter }) : t('review.release.button')}</button>
        {#if releasedShown.length}<span class="released"><span class="muted">{t('review.release.count', { n: releasedShown.length })}</span><button class="quiet" onclick={withdrawResults}>{t('review.release.withdraw')}</button></span>{/if}
      </span>
    {/if}
    <button onclick={saveReports} disabled={!columns || reviews.length === 0 || running > 0}><Icon name="book" size={16} />{t('review.reports')}</button>
    <button class="primary" onclick={saveCsv} disabled={!columns || reviews.length === 0 || running > 0}><Icon name="download" size={16} />{t('review.csv')}</button>
  </footer>
</dialog>

<style>
  dialog {
    width: min(1240px, calc(100vw - 32px));
    max-height: calc(100vh - 48px);
    padding: 0;
    display: flex;
    flex-direction: column;
    border: 1px solid var(--border);
    border-radius: 16px;
    background: var(--bg);
    color: var(--text);
    box-shadow: 0 24px 60px -20px rgb(15 23 42 / 0.45);
  }
  dialog:not([open]) {
    display: none;
  }
  dialog::backdrop {
    background: rgb(15 23 42 / 0.45);
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    padding: 20px 24px 14px;
    background: var(--surface);
    border-bottom: 1px solid var(--border);
  }
  .head h2 {
    margin: 0 0 4px;
    font-size: 1.35rem;
  }
  .head p {
    margin: 0;
    max-width: 90ch;
  }
  .close {
    min-width: 34px;
    padding: 0 8px;
  }
  .body {
    padding: 18px 24px;
    overflow: auto;
    flex: 1;
  }
  .toolbar {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    align-items: center;
    margin-bottom: 12px;
  }
  .choose .button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 34px;
    padding: 0 14px;
    border-radius: var(--a-radius-s);
    background: var(--accent);
    color: var(--on-accent);
    font-size: 0.88rem;
    font-weight: 520;
    cursor: pointer;
  }
  .choose:focus-within .button {
    outline: 3px solid var(--focus);
  }
  .names {
    font-size: 0.9rem;
  }
  .group-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin: 0 0 10px;
  }
  .group-tabs button.on {
    background: var(--accent);
    color: var(--on-accent);
  }
  .group-tabs button.on .muted {
    color: inherit;
  }
  .group-tabs .avg {
    margin-left: 8px;
    padding-left: 8px;
    border-left: 1px solid currentColor;
    font-variant-numeric: tabular-nums;
    opacity: 0.85;
  }
  .inspect {
    margin-left: 8px;
    min-height: 26px;
  }
  .names textarea {
    width: 100%;
    margin-top: 6px;
    font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  }
  .figures {
    display: flex;
    flex-wrap: wrap;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--a-radius);
    margin-bottom: 12px;
  }
  .fig {
    display: flex;
    flex-direction: column;
    padding: 12px 22px;
    border-left: 1px solid var(--a-line);
  }
  .fig:first-child {
    border-left: none;
  }
  .fignum {
    font-size: 1.5rem;
    font-weight: 650;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
  }
  .fignum .of {
    font-size: 0.9rem;
    font-weight: 500;
    color: var(--muted);
  }
  .fignum.ok {
    color: var(--a-ok);
  }
  .fignum.bad {
    color: var(--a-alert);
  }
  .lbl {
    font-size: 0.82rem;
    color: var(--muted);
  }
  .alert-box {
    padding: 10px 14px;
    border-radius: var(--a-radius-s);
    background: var(--a-warn-soft);
    color: var(--a-warn);
    font-weight: 550;
  }
  .scroller {
    max-height: 52vh;
    overflow: auto;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--a-radius);
  }
  table {
    border: none;
    border-radius: 0;
    margin: 0;
    overflow: visible;
    font-size: 0.86rem;
  }
  th,
  td {
    white-space: nowrap;
    padding: 8px 10px;
  }
  thead th {
    position: sticky;
    top: 0;
    z-index: 2;
  }
  tbody th {
    text-align: left;
    font-weight: 550;
    border-bottom: 1px solid var(--a-line);
    background: var(--surface);
  }
  tbody tr:hover th {
    background: linear-gradient(var(--hover), var(--hover)), var(--surface);
  }
  /* Platzspalte bleibt beim seitlichen Scrollen stehen, damit man immer weiss, welche Zeile man liest. */
  thead th:first-child,
  tbody th {
    position: sticky;
    left: 0;
    box-shadow: 1px 0 0 var(--a-line);
  }
  tbody th {
    z-index: 1;
  }
  thead th:first-child {
    z-index: 3;
  }
  /* Gewählter Platz: ganze Zeile markiert, auch beim Scrollen gut wiederzufinden. */
  tbody tr.active th {
    background: color-mix(in srgb, var(--accent) 18%, var(--surface));
    box-shadow:
      inset 4px 0 0 var(--accent),
      1px 0 0 var(--a-line);
  }
  tbody tr.active td {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }
  tbody tr.active td.col {
    background: color-mix(in srgb, var(--accent) 22%, transparent);
  }
  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  th.goal {
    text-align: center;
    padding: 6px 4px;
  }
  th.goal .link {
    display: inline-grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    text-decoration: none;
    font-weight: 600;
  }
  th.goal .link:hover {
    background: var(--hover);
  }
  th.goal.col .link {
    background: var(--accent);
    color: var(--on-accent);
  }
  th.goal.col {
    background: color-mix(in srgb, var(--accent) 14%, var(--surface-2));
  }
  td.goal {
    padding: 4px 3px;
    text-align: center;
  }
  .cell {
    display: inline-grid;
    place-items: center;
    min-width: 30px;
    min-height: 26px;
    padding: 0 4px;
    border: 0;
    border-radius: 6px;
    background: var(--surface-2);
    color: var(--muted);
    font: inherit;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }
  .passed .cell {
    background: var(--a-ok-soft);
    color: var(--a-ok);
  }
  .partial .cell {
    background: var(--a-part-soft);
    color: var(--a-part);
  }
  .failed .cell {
    background: var(--a-alert-soft);
    color: var(--a-alert);
  }
  /* Bitte prüfen: orange, gestrichelt, bis die Lehrperson bestätigt oder Punkte einträgt. */
  .check .cell {
    background: var(--a-check-soft);
    color: var(--a-check);
    outline: 1.5px dashed var(--a-check);
    outline-offset: -1.5px;
  }
  .fignum.check {
    color: var(--a-check);
  }
  .fig.next {
    justify-content: center;
  }
  tbody th .pill.check {
    background: var(--a-check-soft);
    color: var(--a-check);
  }
  .checkbox {
    display: grid;
    gap: 6px;
    margin: 8px 0;
    padding: 10px 12px;
    border-radius: var(--a-radius-s);
    border-left: 4px solid var(--a-check);
    background: var(--a-check-soft);
  }
  .checkbox strong {
    color: var(--a-check);
  }
  .checkbox.done {
    display: flex;
    align-items: center;
    gap: 10px;
    border-left-color: var(--a-ok);
    background: var(--a-ok-soft);
  }
  .checked {
    color: var(--a-ok);
    font-weight: 600;
  }
  .check-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .colors {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin: 8px 0 0;
    padding: 0;
    list-style: none;
    font-size: 0.8rem;
    color: var(--muted);
  }
  .colors li {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .swatch {
    width: 14px;
    height: 14px;
    border-radius: 4px;
    background: var(--surface-2);
  }
  .swatch.passed {
    background: var(--a-ok-soft);
    box-shadow: inset 0 0 0 1px var(--a-ok);
  }
  .swatch.partial {
    background: var(--a-part-soft);
    box-shadow: inset 0 0 0 1px var(--a-part);
  }
  .swatch.failed {
    background: var(--a-alert-soft);
    box-shadow: inset 0 0 0 1px var(--a-alert);
  }
  .swatch.check {
    background: var(--a-check-soft);
    outline: 1.5px dashed var(--a-check);
    outline-offset: -1.5px;
  }
  .sel .cell {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }
  td.col {
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }
  .grade {
    display: inline-block;
    min-width: 38px;
    padding: 2px 8px;
    border-radius: 999px;
    text-align: center;
    font-weight: 650;
    background: var(--a-ok-soft);
    color: var(--a-ok);
  }
  .grade.low {
    background: var(--a-alert-soft);
    color: var(--a-alert);
  }
  .error {
    color: var(--a-alert);
  }
  .link {
    border: 0;
    background: none;
    padding: 0;
    min-height: 0;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    text-decoration: underline dotted;
  }
  tr.similar th {
    background: var(--a-warn-soft);
  }
  .person {
    margin-left: 6px;
    font-weight: 650;
  }
  tbody th .pill {
    margin-left: 6px;
  }
  .editor {
    margin-top: 12px;
    padding: 12px 16px;
    background: var(--surface);
    border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--border));
    border-radius: var(--a-radius);
    font-size: 0.9rem;
  }
  .editor p {
    margin: 6px 0;
  }
  .fields {
    display: flex;
    gap: 12px;
    margin-top: 8px;
  }
  .fields label,
  .block {
    display: grid;
    gap: 4px;
    font-size: 0.82rem;
    color: var(--muted);
  }
  .fields input {
    width: 8em;
  }
  .fields .grow {
    flex: 1;
  }
  .fields .grow input {
    width: 100%;
  }
  .block textarea {
    width: 100%;
    min-height: 5em;
  }
  .sheet-title {
    margin: 12px 0 0;
    font-size: 0.85rem;
  }
  .legend {
    margin: 14px 0 0;
    padding: 0;
    list-style: none;
    counter-reset: goal;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
    gap: 4px 18px;
    font-size: 0.84rem;
  }
  .legend li {
    counter-increment: goal;
    display: flex;
    gap: 8px;
    padding: 4px 6px;
    border-radius: 6px;
  }
  .legend li::before {
    content: counter(goal);
    flex: none;
    display: inline-grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--surface-2);
    color: var(--text);
    font-size: 0.75rem;
    font-weight: 650;
  }
  .pts {
    margin-left: 6px;
    color: var(--muted);
    white-space: nowrap;
  }
  .legend li.active {
    color: var(--text);
    background: var(--selected-soft);
  }
  .legend li.active::before {
    background: var(--accent);
    color: var(--on-accent);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    padding: 14px 24px;
    background: var(--surface);
    border-top: 1px solid var(--border);
  }
  /* Eigene Zeile über den Knöpfen: Freigabe für die Lernenden. */
  .release {
    order: -1;
    flex-basis: 100%;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    padding-bottom: 10px;
    border-bottom: 1px dashed var(--border);
  }
  .release .released {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .release label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .spacer {
    flex: 1;
  }
</style>
