<script lang="ts">
  import Icon from './Icon.svelte';
  import { backupFilename, parseBundle, serializeBundle, type Corrections } from '../../core';
  import { locale, t } from '../../i18n';
  import { pickFile, pickFiles } from '../actions';
  import { downloadText } from '../persist/files';
  import { dialogs } from '../state/dialogs.svelte';
  import { reviewInbox } from '../state/reviewInbox';
  import { seatCardsHtml, type SheetSeat } from '../seatCards';
  import { examMessage, examSheetsPdf } from '../examSheetsPdf';
  import { examDossier } from '../examDossier';
  import { parseExamKey, parseProject, parseSealed, unsealSubmission, readTasks, fromExamExchange, toExamExchange, serializeExamKey, serializeProject, randomExamId, randomCode, emptyTopology, learningObjectives, pointsOf, MAX_EXAM_VARIANTS, type ObjectiveItem, type ParsedExamVariant, type TaskSet, type Topology } from '../../core';
  import { prepareExam, fileBase } from '../examFiles';
  import { buildAiPrompt } from '../examAi';
  import { examLink } from '../invite';
  import { appUrl } from '../adminPage.svelte';
  import { SEB_DEFAULTS, cleanSebSettings, isSebHash } from '../seb';
  import ExamProfileField from './ExamProfileField.svelte';
  import Modal from './Modal.svelte';
  import SebPanel from './SebPanel.svelte';
  import AdminExamBuilder from './AdminExamBuilder.svelte';
  import ExamPlanFields from './ExamPlanFields.svelte';
  import { examErrorText, FACTORS, MAX_FACTOR, MAX_SEATS, MIN_FACTOR, defaultPlan, factorLabel, fromLocalInput, planBody, planProblem, toLocalInput } from '../examPlan';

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
    onedit,
  }: {
    version?: number;
    /** Diese Prüfung gleich öffnen (z.B. aus der Leiste «Prüfung läuft»). */
    focus?: string | null;
    call: <T>(method: string, path: string, body?: unknown) => Promise<T>;
    notify: (kind: 'ok' | 'error', text: string) => void;
    /** Platz live ansehen (nur lesen). */
    onwatch?: (session: string, label: string) => void;
    /** Zur Zeichenfläche wechseln (Abgabe aus Sicherung oder Archiv im Simulator ansehen). */
    onedit?: () => void;
  } = $props();

  interface Seat {
    id: string;
    code: string;
    /** Gruppe (Kennung), z.B. «g1». */
    group: string;
    extra: number;
    /** Nachteilsausgleich als Faktor (null = wie die Gruppe). */
    factor?: number | null;
    /** Arbeitszeit in Minuten (Prüfungszeit × Faktor + Minuten). */
    minutes?: number;
    /** Beginn der Arbeitszeit (Start der Gruppe bzw. im Zeitfenster erstes Beitreten). */
    start?: number | null;
    until: number | null;
    /** Von den Lernenden abgegeben um (ms); fehlt, wenn die Zeit ablief oder die Lehrperson beendete. */
    submitted?: number | null;
    state: 'waiting' | 'ready' | 'open' | 'closed';
    joined: boolean;
    saved: number | null;
    /** Gerät hat sich in der letzten Minute gemeldet. */
    online?: boolean;
    session?: string | null;
    /** Code zum Beenden: Fehlversuche und gesperrt (bis Ablauf bzw. Freigabe). */
    unlockFails?: number;
    unlockLocked?: boolean;
    /** Resultat für die Lernenden freigegeben. */
    released?: boolean;
  }
  interface Group {
    id: string;
    name: string;
    factor: number;
    started: number | null;
    /** Freigegeben um: Lernende starten selbst. */
    released?: number | null;
    /** Starten nur bis dann (z.B. Nachprüfung). */
    closesAt?: number | null;
    ended: number | null;
    state: 'ready' | 'running' | 'ended';
    seats: number;
  }
  interface Exam {
    id: string;
    label: string;
    title: string;
    minutes: number;
    /** Gemeinsamer Start (je Gruppe) oder Zeitfenster (Lernende beginnen selbst). */
    mode?: 'together' | 'window';
    opensAt?: number | null;
    closesAt?: number | null;
    groups?: Group[];
    state: 'ready' | 'running' | 'ended';
    started: number | null;
    created: number;
    /** Aus Sicherung oder Archiv zurückgeladen: nur noch auswerten und freigeben. */
    restored?: number | null;
    expires: number;
    hasKey: boolean;
    /** Nur im Safe Exam Browser; key fehlt, sobald die Prüfung beendet ist. */
    seb: { key: string | null; quitLink?: boolean; secrets?: boolean } | null;
    /** Funktionsprofil der Lernenden (1–5), null = ihr eigenes. */
    profile?: number | null;
    /** Code zum Beenden: erlaubte Versuche und Sperre in Minuten (0 = bis zur Freigabe). */
    unlock?: { attempts: number; lockMinutes: number };
    seats: Seat[] | number;
    joined?: number;
    /** Freigegebene Resultate: wann zuletzt, wie viele Plätze. */
    results?: { released: number; count: number } | null;
  }
  interface Submissions {
    title: string;
    label: string;
    key: unknown;
    keyError: string | null;
    submissions: { seat: string; code: string; group?: string; session?: string; updated: number; project: unknown }[];
    /** Nachkorrektur je Platz (aus der Auswertung, auf dem Server abgelegt). */
    corrections?: Corrections;
    /** Freigegebene Resultate: wann und welche Plätze. */
    results?: { released: number; seats: string[] } | null;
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
  let createMode = $state<'build' | 'upload' | 'json'>('build');
  let policy = $state({ attempts: 5, lockMinutes: 10 });
  /** Art und Gruppen beim Hochladen einer Prüfungsdatei. */
  let plan = $state(defaultPlan());
  const uploadProblem = $derived(learner ? planProblem(plan, learner.variants > 1 ? learner.variants : seats, minutes) : null);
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
    await loadTrash();
  }

  /** Papierkorb: gelöschte Prüfungen, mit allen Abgaben erhalten und wiederherstellbar. */
  type Trashed = { id: string; label: string; title: string; trashedAt: number | null; created: number; expires: number; seats: number; submissions: number };
  let trash = $state<Trashed[]>([]);
  let trashOpen = $state(false);

  async function loadTrash() {
    try {
      trash = await call<Trashed[]>('GET', 'exams/trash');
    } catch {
      trash = [];
    }
  }

  /** Rote Rückfrage vor dem Löschen (eigener Dialog statt des blassen Browser-Hinweises). */
  let danger = $state<{ title: string; body: string; ok: string; resolve: (v: boolean) => void } | null>(null);
  function confirmDanger(opts: { title: string; body: string; ok: string }): Promise<boolean> {
    return new Promise((resolve) => (danger = { ...opts, resolve }));
  }
  function closeDanger(ok: boolean) {
    danger?.resolve(ok);
    danger = null;
  }

  async function restoreTrash(x: Trashed) {
    try {
      const exam = await call<Exam>('POST', `exams/trash/${x.id}/restore`, {});
      await load();
      open = exam;
      notify('ok', t('admin.exams.trash.restored', { label: x.label }));
    } catch (error) {
      notify('error', errorText(error));
    }
  }

  async function purgeTrash(x: Trashed) {
    if (!(await confirmDanger({ title: t('admin.exams.trash.purgeTitle'), body: t('admin.exams.trash.purgeBody', { label: x.label }), ok: t('admin.exams.trash.purgeOk') }))) return;
    try {
      await call('DELETE', `exams/trash/${x.id}`);
      await loadTrash();
      notify('ok', t('admin.exams.trash.purged', { label: x.label }));
    } catch (error) {
      notify('error', errorText(error));
    }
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

  const errorText = (error: unknown) => examErrorText(error, t);

  async function create(event: SubmitEvent) {
    event.preventDefault();
    if (!learner) return;
    busy = true;
    try {
      const exam = await call<Exam>('POST', 'exams', { label, learner: learner.data, key: key?.data ?? null, ...planBody($state.snapshot(plan), learner.variants > 1 ? learner.variants : seats), minutes, seb, sebQuitLink: seb, profile: uploadProfile === 'own' ? null : Number(uploadProfile) });
      learner = null;
      plan = defaultPlan();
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

  /**
   * Prüfung aus einer oder mehreren JSON-Dateien zusammenstellen (Format «leyonet-pruefung» oder eine
   * einzelne «leyonet-ki-aufgabe»). Jede Datei bringt eine oder mehrere Varianten; sie werden gesammelt
   * und am Ende zu einer Prüfung gebaut. So lassen sich Prüfungen von einer KI oder von Hand schreiben.
   */
  let jsonVariants = $state<ParsedExamVariant[]>([]);
  let jsonFiles = $state<string[]>([]);
  let jsonLabel = $state('');
  let jsonError = $state('');

  async function addJsonFile() {
    const file = await pickFile('.json,application/json');
    if (!file) return;
    const result = fromExamExchange(file.text);
    if (!result.ok) {
      jsonError = t('admin.exams.json.invalid', { path: result.path });
      return;
    }
    jsonError = '';
    if (jsonVariants.length === 0) {
      jsonLabel = result.title.slice(0, 60);
      if (result.minutes) minutes = result.minutes;
    }
    if (jsonVariants.length + result.variants.length > MAX_EXAM_VARIANTS) {
      jsonError = t('admin.exams.json.tooMany', { max: MAX_EXAM_VARIANTS });
      return;
    }
    jsonVariants = [...jsonVariants, ...result.variants];
    jsonFiles = [...jsonFiles, file.name];
  }

  function clearJson() {
    jsonVariants = [];
    jsonFiles = [];
    jsonLabel = '';
    jsonError = '';
  }

  // KI-Anleitung für eine ganze Prüfung (Format «leyonet-pruefung»): kopieren oder als Datei speichern,
  // in einer KI nach Wahl ausfüllen lassen und die Antwort oben mit «JSON-Datei wählen» einlesen.
  let aiWish = $state('');
  let aiCopied = $state(false);
  const examPrompt = () => buildAiPrompt(locale(), null, aiWish, 'exam');
  async function copyExamPrompt() {
    try {
      await navigator.clipboard.writeText(examPrompt());
      aiCopied = true;
      setTimeout(() => (aiCopied = false), 2000);
    } catch {
      saveExamPrompt();
    }
  }
  function saveExamPrompt() {
    downloadText(t('admin.exams.json.aiFileName') + '.md', examPrompt(), 'text/markdown');
  }

  async function createFromJson(event: SubmitEvent) {
    event.preventDefault();
    if (!jsonVariants.length || !jsonLabel.trim()) return;
    busy = true;
    try {
      // Kennungen neu und eindeutig vergeben (Dateien könnten dieselbe id nennen).
      const variants = jsonVariants.map((v, i) => ({ id: String(i + 1).padStart(2, '0'), tasks: v.tasks, topology: v.topology }));
      const built = await prepareExam({ id: randomExamId(), title: jsonLabel.trim(), minutes, code: randomCode(8), variants });
      const learnerData = JSON.parse(serializeProject(built.learner.topology, built.learner.tasks));
      const keyData = JSON.parse(serializeExamKey(built.key));
      const seatsWanted = plan.groups.length ? undefined : Math.max(seats, variants.length);
      const exam = await call<Exam>('POST', 'exams', { label: jsonLabel.trim(), learner: learnerData, key: keyData, ...planBody($state.snapshot(plan), seatsWanted ?? variants.length), minutes, seb, sebQuitLink: seb, profile: uploadProfile === 'own' ? null : Number(uploadProfile) });
      clearJson();
      plan = defaultPlan();
      seb = false;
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

  /**
   * Prüfung als JSON exportieren (Format «leyonet-pruefung»): Startnetz, Ziele und Autokorrektur je
   * Variante plus Eckdaten, zum Weiterbearbeiten oder als Vorlage für eine KI. Startnetze kommen aus
   * der Prüfungsdatei, die Ziele mit Lösungen aus dem Schlüssel (nur für die angemeldete Lehrperson).
   */
  async function exportJson() {
    if (!open) return;
    try {
      const data = await call<{ title: string; label: string; minutes: number; learner: unknown; key: unknown; keyError: string | null }>('GET', `exams/${open.id}/dossier`);
      if (data.keyError || !data.key) return notify('error', t('admin.exams.keyUnreadable'));
      const parsedKey = parseExamKey(JSON.stringify(data.key), readTasks);
      if (!parsedKey.ok) return notify('error', t('admin.exams.keyUnreadable'));
      const learner = parseProject(JSON.stringify(data.learner));
      const startFor = (id: string): Topology => {
        if (!learner.ok) return emptyTopology();
        const vs = learner.tasks?.exam?.variants;
        if (vs && vs.length) return vs.find((x) => x.id === id)?.topology ?? emptyTopology();
        return learner.topology;
      };
      const variants = parsedKey.key.variants.map((v) => ({ id: v.id, title: v.tasks.title, topology: startFor(v.id), tasks: v.tasks }));
      const exchange = toExamExchange({ title: data.label || data.title, minutes: data.minutes, grading: variants.some((v) => v.tasks.grading), variants });
      downloadText(`${fileBase(data.label || data.title)}.json`, JSON.stringify(exchange, null, 2), 'application/json');
      notify('ok', t('admin.exams.json.exported'));
    } catch (error) {
      notify('error', errorText(error));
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
    if (!open || !s.start) return 0;
    let until = s.minutes ? s.start + s.minutes * 60_000 : (open.closesAt ?? 0);
    if (open.mode === 'window' && open.closesAt) until = Math.min(until, open.closesAt);
    return Math.floor((until - Date.now()) / 60_000);
  }

  function reopen(s: Seat) {
    const min = regularLeft(s);
    if (min < 1) return notify('error', t('admin.exams.error.timeOver'));
    void act(`seats/${s.id}/reopen`, {}, t('admin.exams.reopenConfirm', { seat: s.id, min }));
  }

  async function remove(exam: Exam) {
    if (!(await confirmDanger({ title: t('admin.exams.confirmDeleteTitle'), body: t('admin.exams.confirmDelete', { label: exam.label }), ok: t('admin.exams.confirmDeleteOk') }))) return;
    try {
      await call('DELETE', `exams/${exam.id}`);
      if (open?.id === exam.id) open = null;
      await load();
      notify('ok', t('admin.exams.trash.moved', { label: exam.label }));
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

  /**
   * Notfall-Abgabe(n) einlesen: Hat ein Platz die Verbindung verloren und seine Abgabe als
   * versiegelte Datei heruntergeladen, liest die Lehrperson sie hier ein. Das Entsiegeln
   * geschieht im Browser mit dem privaten Schlüssel der Prüfung; nur das entsiegelte Projekt
   * geht zum Server und landet als Abgabe des Platzes.
   */
  let importing = $state(false);
  async function importSealed() {
    if (!open || importing) return;
    const data = await submissions();
    if (!data) return;
    if (data.keyError || !data.key) return notify('error', t('admin.exams.keyUnreadable'));
    const parsed = parseExamKey(JSON.stringify(data.key), readTasks);
    if (!parsed.ok || !parsed.key.seal) return notify('error', t('admin.exams.import.noSeal'));
    const files = await pickFiles('.json,application/json');
    if (!files.length) return;
    const priv = parsed.key.seal;
    importing = true;
    let done = 0;
    const bad: string[] = [];
    for (const f of files) {
      const sealed = parseSealed(f.text);
      if (!sealed || sealed.exam !== parsed.key.id) {
        bad.push(f.name);
        continue;
      }
      try {
        const out = await unsealSubmission(sealed, priv);
        await call('POST', `exams/${open.id}/submission`, { seatCode: out.seat, project: out.project });
        done++;
      } catch {
        bad.push(f.name);
      }
    }
    importing = false;
    await load();
    if (done) notify('ok', t('admin.exams.import.done', { n: done }));
    if (bad.length) notify('error', t('admin.exams.import.failed', { names: bad.join(', ') }));
  }

  const groupName = (id: string) => {
    const g = open?.groups?.find((x) => x.id === id);
    return g?.name || (open?.groups && open.groups.length > 1 ? id : '');
  };

  /** Sicherung der Prüfung: Schlüssel, alle Abgaben und Angaben je Platz (Dauer, Start, Abgabezeit, Gruppe, Zeitfaktor). */
  const bundleText = (data: Submissions, archived = 0) =>
    serializeBundle({
      title: data.title,
      label: data.label,
      key: data.key ? JSON.stringify(data.key) : null,
      submissions: data.submissions.map(({ seat, updated, project }) => ({ seat, updated, project })),
      exam: {
        minutes: open?.minutes,
        started: open?.started ?? null,
        saved: Date.now(),
        ...(archived ? { archived } : {}),
        ...(data.results ? { results: data.results } : {}),
        seats: seatList.map((x) => ({ id: x.id, submitted: x.submitted ?? null, extra: x.extra, ...(groupName(x.group) ? { group: groupName(x.group) } : {}), ...(x.factor && x.factor !== 1 ? { factor: x.factor } : {}) })),
      },
      ...(data.corrections && Object.keys(data.corrections).length ? { corrections: data.corrections } : {}),
    });

  /**
   * Abgaben samt Schlüssel an die Auswertung übergeben: sofortige automatische Korrektur.
   * Mit Gruppe nur deren Abgaben. Aus der Auswertung lässt sich jede Abgabe ansehen und
   * simulieren (nur lesen, nichts wird gespeichert).
   */
  async function evaluate(group?: Group) {
    const all = await submissions();
    if (!all) return;
    const ids = group ? new Set(seatList.filter((x) => x.group === group.id).map((x) => x.id)) : null;
    const data = ids ? { ...all, submissions: all.submissions.filter((x) => ids.has(x.seat)) } : all;
    if (data.submissions.length === 0) return notify('error', t('admin.exams.noSubmissions'));
    const parsed = parseBundle(bundleText(data), t('exam.seatWord'))!;
    const label = open?.label ?? '';
    const sessions = new Map(data.submissions.map((x) => [x.seat, x.session]));
    const examId = open!.id;
    reviewInbox.value = {
      release: {
        released: seatList.filter((x) => x.released).map((x) => x.id),
        // Noch nicht begonnene Plätze, die starten können (z.B. Nachprüfung): Die Bewertung zeigt die Ziele.
        pending: seatList.some((x) => x.state === 'ready' || x.state === 'waiting'),
        send: async (results) => {
          try {
            const next = await call<Exam>('POST', `exams/${examId}/results`, { results });
            if (open?.id === examId) open = next;
            notify('ok', t('admin.exams.released', { n: results.length }));
            return releasedOf(next);
          } catch (error) {
            notify('error', examErrorText(error, t));
            return null;
          }
        },
        withdraw: async (seats) => {
          try {
            const next = await call<Exam>('POST', `exams/${examId}/results/withdraw`, { seats });
            if (open?.id === examId) open = next;
            notify('ok', t('admin.exams.releaseWithdrawn'));
            return releasedOf(next);
          } catch (error) {
            notify('error', examErrorText(error, t));
            return null;
          }
        },
      },
      title: group ? `${data.title} – ${group.name}` : data.title,
      key: parsed.key,
      files: parsed.files,
      bundle: parsed,
      saveCorrections: async (bySeat) => {
        try {
          await call('POST', `exams/${examId}/corrections`, { corrections: bySeat });
          return true;
        } catch (error) {
          notify('error', `${t('admin.exams.correctionsNotSaved')} ${examErrorText(error, t)}`);
          return false;
        }
      },
      ...(onwatch
        ? {
            inspect: (seat: string) => {
              const code = sessions.get(seat);
              if (!code) return false;
              onwatch(code, `${label} · ${t('exam.seatWord')} ${seat}`);
              return true;
            },
          }
        : {}),
    };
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

  /**
   * Archivieren (z.B. für einen späteren Rekurs): Archivdatei mit Schlüssel, allen Abgaben, Angaben je
   * Platz, Nachkorrektur und Freigaben herunterladen, danach die Prüfung auf dem Server löschen. Die
   * Datei liest «Sicherung einlesen» wieder ein (Auswertung, Berichte, Abgaben im Simulator ansehen).
   */
  async function archive() {
    if (!open) return;
    const exam = open;
    if (exam.state !== 'ended' && !confirm(t('admin.exams.archiveRunning'))) return;
    open = await call<Exam>('GET', `exams/${exam.id}`).catch(() => open);
    const data = await submissions();
    if (!data) return;
    if (data.keyError) return;
    const now = new Date();
    downloadText(backupFilename(data.label, now, '_Archiv'), bundleText(data, now.getTime()));
    // Erst löschen, wenn die Lehrperson bestätigt, dass die Datei gespeichert ist (rote Rückfrage).
    if (!(await confirmDanger({ title: t('admin.exams.archiveConfirmTitle'), body: t('admin.exams.archiveConfirm', { label: exam.label, n: data.submissions.length }), ok: t('admin.exams.archiveConfirmOk') }))) return notify('ok', t('admin.exams.archiveKept'));
    try {
      await call('DELETE', `exams/${exam.id}`);
      if (open?.id === exam.id) open = null;
      await load();
      notify('ok', t('admin.exams.archived', { label: exam.label }));
    } catch (error) {
      notify('error', errorText(error));
    }
  }

  /**
   * Prüfungsdossier für die Ablage (ZIP): Übersicht, Auftrag, Bewertung, Startnetz, Prüfungsdatei,
   * Schlüssel und die Offline-Datei dieser Version. Ohne Abgaben, Platz-Codes und Namen.
   */
  async function dossier() {
    if (!open) return;
    try {
      const data = await call<{ title: string; label: string; minutes: number; created: number; seats: number; groups: { name: string; seats: number; factor: number }[]; learner: unknown; key: unknown; keyError: string | null }>('GET', `exams/${open.id}/dossier`);
      if (data.keyError) notify('error', t('admin.exams.keyUnreadable'));
      const learner = parseProject(JSON.stringify(data.learner));
      if (!learner.ok || !learner.tasks) throw new Error('learner');
      const key = data.key ? parseExamKey(JSON.stringify(data.key), readTasks) : null;
      const offline = await call<{ html: string }>('GET', 'offline').then((r) => new TextEncoder().encode(r.html)).catch(() => null);
      const { name, bytes } = examDossier({
        title: data.title,
        label: data.label,
        minutes: data.minutes,
        created: data.created,
        seats: data.seats,
        groups: data.groups,
        learner: { topology: learner.topology, tasks: learner.tasks },
        key: key?.ok ? key.key : null,
        offline,
        version: __APP_VERSION__,
      });
      downloadText(name, bytes, 'application/zip');
      notify('ok', offline ? t('dossier.done', { name }) : t('dossier.noOffline'));
    } catch {
      notify('error', t('dossier.failed'));
    }
  }

  /**
   * Lernziel-Liste der Prüfung («Was du können musst») als Markdown in die Zwischenablage (sonst
   * .md-Datei), zum Weitergeben an die Lernenden. Quelle ist die Lernenden-Prüfungsdatei, die keine
   * Prüfbausteine/Sollwerte enthält – übernommen werden nur Zieltexte, Teile und Punkte.
   */
  async function objectives() {
    if (!open) return;
    try {
      const data = await call<{ title: string; label: string; learner: unknown }>('GET', `exams/${open.id}/dossier`);
      const learner = parseProject(JSON.stringify(data.learner));
      if (!learner.ok || !learner.tasks) throw new Error('tasks');
      const md = objectivesMarkdown(learner.tasks, data.label || data.title);
      try {
        await navigator.clipboard.writeText(md);
      } catch {
        downloadText(t('objectives.fileName') + '.md', md, 'text/markdown');
      }
      notify('ok', t('objectives.copied'));
    } catch {
      notify('error', t('objectives.failed'));
    }
  }

  function objectivesMarkdown(tasks: TaskSet, title: string): string {
    const withPoints = !!tasks.grading || tasks.goals.some((g) => g.points !== undefined);
    const items: ObjectiveItem[] = tasks.goals.map((g) => ({
      text: g.text,
      ...(g.section ? { section: g.section } : {}),
      ...(withPoints ? { points: pointsOf(g) } : {}),
    }));
    return learningObjectives(title, items, {
      heading: t('objectives.heading'),
      intro: t('objectives.intro'),
      general: t('objectives.general'),
      total: t('objectives.total'),
      points: (n) => t('tasks.points', { n }),
    });
  }

  /**
   * Sicherung oder Archiv zurück auf den Server laden: als beendete Prüfung mit allen Abgaben, Schlüssel
   * und Nachkorrektur, z.B. für einen Rekurs oder um Resultate (wieder) freizugeben. Die Platz-Codes
   * sind neu; Lernende brauchen für das Resultat eine neue Platzkarte.
   */
  async function restoreBackup() {
    const file = await pickFile('.json,application/json');
    if (!file) return;
    const parsed = parseBundle(file.text, '');
    if (!parsed) return notify('error', t('admin.exams.backupInvalid'));
    if (!parsed.key) return notify('error', t('admin.exams.restoreNoKey'));
    const label = prompt(t('admin.exams.restoreLabel'), parsed.label || parsed.title)?.trim();
    if (!label) return;
    let corrections: unknown = undefined;
    try {
      corrections = (JSON.parse(file.text) as { corrections?: unknown }).corrections;
    } catch {
      /* bereits von parseBundle geprüft */
    }
    try {
      const exam = await call<Exam>('POST', 'exams/restore', {
        label,
        title: parsed.title,
        minutes: parsed.exam?.minutes ?? 0,
        started: parsed.exam?.started ?? null,
        key: JSON.parse(parsed.key),
        seats: parsed.exam?.seats ?? [],
        submissions: parsed.raw.submissions,
        ...(corrections ? { corrections } : {}),
      });
      await load();
      open = exam;
      notify('ok', t('admin.exams.restored', { label, n: parsed.files.length }));
    } catch (error) {
      notify('error', errorText(error));
    }
  }

  /** Sicherung einlesen: öffnet die Auswertung mit allen Abgaben, Schlüssel und Korrektur. */
  async function importBackup() {
    const file = await pickFile('.json,application/json');
    if (!file) return;
    const parsed = parseBundle(file.text, t('exam.seatWord'));
    if (!parsed) return notify('error', t('admin.exams.backupInvalid'));
    if (parsed.files.length === 0) return notify('error', t('admin.exams.noSubmissions'));
    reviewInbox.value = { title: parsed.title, key: parsed.key, files: parsed.files, bundle: parsed, ...(onedit ? { onopened: onedit } : {}) };
    dialogs.show('review');
  }

  function printCards(group?: Group) {
    if (!open) return;
    const list = group ? seatList.filter((s) => s.group === group.id) : seatList;
    const label = group ? `${open.label} – ${group.name}` : open.label;
    // Platzkarte: Arbeitszeit des Platzes (Faktor eingerechnet), Minuten Nachteilsausgleich wie bisher.
    const html = seatCardsHtml({ title: open.title, label, minutes: open.minutes, seats: list.map((s) => ({ id: s.id, code: s.code, extra: (s.minutes ?? open!.minutes) - open!.minutes })), url: appUrl() });
    downloadText(`platzkarten-${label.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.html`, html, 'text/html');
  }

  /** Code zum Beenden des Prüfungsmodus (aus dem Schlüssel), erst auf Klick geladen. */
  interface SebSecrets {
    settings: string;
    admin: string;
    quit: string;
    saved?: number | null;
  }
  /** Codes und Passwörter der Prüfung (auf Klick geladen): Code zum Beenden und Passwörter der SEB-Datei. */
  let unlock = $state<{ exam: string; code: string | null; seb: SebSecrets | null } | null>(null);
  /** Passwörter der verteilten SEB-Datei für den SEB-Bereich (damit eine neue Datei dieselben hat). */
  let sebStored = $state<{ exam: string; seb: SebSecrets | null } | null>(null);
  $effect(() => {
    const id = open?.id;
    if (!id || !open?.seb?.secrets || sebStored?.exam === id) return;
    sebStored = { exam: id, seb: null };
    void sheet()
      .then((d) => {
        if (open?.id === id) sebStored = { exam: id, seb: d.seb ?? null };
      })
      .catch(() => undefined);
  });
  async function saveSebSecrets(secrets: SebSecrets): Promise<boolean> {
    if (!open) return false;
    try {
      open = await call<Exam>('POST', `exams/${open.id}/seb/secrets`, secrets);
      sebStored = { exam: open.id, seb: secrets };
      if (unlock?.exam === open.id) unlock = { ...unlock, seb: { ...secrets, saved: Date.now() } };
      return true;
    } catch (error) {
      notify('error', errorText(error));
      return false;
    }
  }
  const slug = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase();

  async function sheet() {
    return call<{ code: string | null; seb?: SebSecrets | null; seats: SheetSeat[] }>('GET', `exams/${open!.id}/sheet`);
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
  /** Startpasswort der verteilten SEB-Datei (nur Klartext, kein Hash), sonst leer. */
  const startPassword = $derived.by(() => {
    const pw = sebStored?.exam === open?.id ? (sebStored?.seb?.settings ?? '') : '';
    return pw && !isSebHash(pw) ? pw : '';
  });
  /** Startpasswort in den Text für die Klasse übernehmen (Vorgabe aus, siehe Hinweis). */
  let withStartPassword = $state(false);
  const message = $derived(open ? examMessage({ label: open.label, minutes: open.minutes, link, seb: !!open.seb, displays: displays(), startPassword: withStartPassword ? startPassword : '' }) : '');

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

  async function copyText(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify('ok', done);
    } catch {
      notify('error', t('admin.exams.copyFailed'));
    }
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

  // --- Eckdaten nachträglich ändern --------------------------------------------------------
  /** Hochgeladene Prüfung: Profil wählen (ohne Musterlösung keine Automatik). */
  let uploadProfile = $state('own');
  let edit = $state({ label: '', minutes: 0, mode: 'together' as 'together' | 'window', opensAt: '', closesAt: '', profile: 'own' });
  let editFor = '';
  function resetEdit() {
    if (!open) return;
    const fallback = defaultPlan();
    edit = {
      label: open.label,
      minutes: open.minutes,
      mode: open.mode ?? 'together',
      opensAt: open.opensAt ? toLocalInput(open.opensAt) : fallback.opensAt,
      closesAt: open.closesAt ? toLocalInput(open.closesAt) : fallback.closesAt,
      profile: open.profile ? String(open.profile) : 'own',
    };
  }
  $effect(() => {
    if (open && open.id !== editFor) {
      editFor = open.id;
      resetEdit();
    }
  });
  const editDirty = $derived(
    !!open &&
      (edit.label.trim() !== open.label ||
        edit.minutes !== open.minutes ||
        edit.mode !== (open.mode ?? 'together') ||
        edit.profile !== (open.profile ? String(open.profile) : 'own') ||
        (edit.mode === 'window' && (fromLocalInput(edit.opensAt) !== open.opensAt || fromLocalInput(edit.closesAt) !== open.closesAt))),
  );
  async function saveSettings(event: SubmitEvent) {
    event.preventDefault();
    if (!open) return;
    const body: Record<string, unknown> = { label: edit.label.trim(), minutes: edit.minutes, profile: edit.profile === 'own' ? null : Number(edit.profile) };
    if (edit.mode !== (open.mode ?? 'together')) body.mode = edit.mode;
    if (edit.mode === 'window') {
      body.opensAt = fromLocalInput(edit.opensAt);
      body.closesAt = fromLocalInput(edit.closesAt);
    }
    const working = seatList.filter((s) => s.state === 'open' && s.start).length;
    if (await act('settings', body, working && edit.minutes !== open.minutes ? t('admin.settings.confirmRunning', { n: working }) : undefined)) {
      resetEdit();
      notify('ok', t('admin.settings.saved'));
    }
  }

  // --- Gruppen ------------------------------------------------------------------------------
  const groups = $derived<Group[]>(open?.groups ?? []);
  /** Gruppen mit Namen bzw. mehr als eine: einklappbar. Eine Gruppe ohne Namen sieht aus wie bisher. */
  const grouped = $derived(groups.length > 1 || !!groups[0]?.name);
  /** Aufgeklappt: gemerkt je Gruppe; anfangs die laufenden bzw. bei nur einer Gruppe diese. */
  let expanded = $state<Record<string, boolean>>({});
  $effect(() => {
    for (const g of groups) if (expanded[g.id] === undefined) expanded[g.id] = groups.length === 1 || g.state === 'running';
  });
  const seatsOf = (g: Group) => seatList.filter((s) => s.group === g.id);
  let groupEdit = $state<Record<string, { name: string; seats: number; factor: number }>>({});
  function editGroup(g: Group) {
    groupEdit[g.id] = { name: g.name, seats: g.seats, factor: g.factor };
  }
  async function saveGroup(g: Group) {
    const e = groupEdit[g.id];
    if (!e) return;
    const body: Record<string, unknown> = {};
    if (e.name.trim() !== g.name) body.name = e.name.trim();
    if (e.seats !== g.seats) body.seats = e.seats;
    if (e.factor !== g.factor) body.factor = e.factor;
    if (!Object.keys(body).length || (await act(`groups/${g.id}`, body))) delete groupEdit[g.id];
  }
  async function removeGroup(g: Group) {
    if (!open || !confirm(t('admin.groups.confirmDelete', { name: g.name }))) return;
    try {
      open = await call<Exam>('DELETE', `exams/${open.id}/groups/${g.id}`);
    } catch (error) {
      notify('error', errorText(error));
    }
  }
  let newGroup = $state<{ name: string; seats: number; factor: number; release: boolean; until: string } | null>(null);
  /** Vorgabe für «starten bis»: in 14 Tagen, 17 Uhr (Ortszeit, Format von datetime-local). */
  function defaultUntil(): string {
    const d = new Date(Date.now() + 14 * 86_400_000);
    d.setHours(17, 0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T17:00`;
  }
  const released = (g: Group) => !!(g.released || g.started);
  function startNewGroup(makeUp = false) {
    const last = groups[groups.length - 1];
    newGroup = makeUp
      ? { name: t('admin.groups.makeUpName'), seats: 1, factor: 1, release: true, until: defaultUntil() }
      : { name: t('admin.plan.groupName', { n: groups.length + 1 }), seats: last?.seats || 25, factor: 1, release: false, until: defaultUntil() };
  }
  /** «Starten bis» einer freigegebenen Gruppe ändern bzw. eine beendete für die Übrigen wieder freigeben. */
  async function releaseUntil(g: Group, value: string) {
    const closesAt = value ? new Date(value).getTime() : 0;
    if (value && !Number.isFinite(closesAt)) return;
    await act(`groups/${g.id}/release`, { closesAt });
  }
  const localInput = (ms: number | null | undefined) => {
    if (!ms) return '';
    const d = new Date(ms);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  async function addGroup(event: SubmitEvent) {
    event.preventDefault();
    if (!newGroup || !open) return;
    try {
      const sebBefore = open.seb?.key ?? null;
      const closesAt = newGroup.release && newGroup.until ? new Date(newGroup.until).getTime() : 0;
      open = await call<Exam>('POST', `exams/${open.id}/groups`, { name: newGroup.name.trim(), seats: newGroup.seats, factor: newGroup.factor, ...(newGroup.release ? { release: true, closesAt } : {}) });
      const added = open.groups?.[open.groups.length - 1];
      if (added) expanded[added.id] = true;
      newGroup = null;
      // Nach dem Ende der Hauptprüfung gibt es für die Nachprüfung einen neuen SEB-Schlüssel.
      if (open.seb?.key && open.seb.key !== sebBefore) notify('ok', t('admin.groups.newSebFile'));
    } catch (error) {
      notify('error', errorText(error));
    }
  }
  /** Nachteilsausgleich als Faktor für einen Platz («» = wie die Gruppe). */
  function setSeatFactor(s: Seat, value: string) {
    const factor = value === '' ? null : Number(value);
    void act(`seats/${s.id}/factor`, { factor });
  }
  const submittedIn = (list: Seat[]) => list.filter((x) => x.submitted).length;

  /** Plätze mit freigegebenem Resultat. */
  const releasedOf = (e: Exam) => (Array.isArray(e.seats) ? e.seats.filter((x) => x.released).map((x) => x.id) : []);
  /** Farbe je Platz (wie die Lernendenliste von deep-check). */
  function seatTone(s: Seat): 'submitted' | 'online' | 'offline' | 'waiting' | 'absent' | 'locked' {
    if (s.unlockLocked) return 'locked';
    if (s.submitted || s.state === 'closed') return 'submitted';
    if (!s.joined) return 'absent';
    if (s.state === 'waiting' || s.state === 'ready') return 'waiting';
    return s.online ? 'online' : 'offline';
  }
  const tones = $derived(seatList.reduce<Record<string, number>>((acc, s) => ((acc[seatTone(s)] = (acc[seatTone(s)] ?? 0) + 1), acc), {}));

  async function showUnlock() {
    if (!open) return;
    try {
      const data = await sheet();
      unlock = { exam: open.id, code: data.code, seb: data.seb ?? null };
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
  <button onclick={restoreBackup} title={t('admin.exams.restoreHint')}><Icon name="upload" size={16} />{t('admin.exams.restore')}</button>
</div>
<details class="create-box" bind:open={createOpen}>
<summary><Icon name="plus" size={16} />{t('admin.exams.createTitle')}</summary>
<div class="modes" role="tablist">
  <button type="button" role="tab" aria-selected={createMode === 'build'} class:on={createMode === 'build'} onclick={() => (createMode = 'build')}>{t('admin.build.tabBuild')}</button>
  <button type="button" role="tab" aria-selected={createMode === 'json'} class:on={createMode === 'json'} onclick={() => (createMode = 'json')}>{t('admin.build.tabJson')}</button>
  <button type="button" role="tab" aria-selected={createMode === 'upload'} class:on={createMode === 'upload'} onclick={() => (createMode = 'upload')}>{t('admin.build.tabUpload')}</button>
</div>
{#if createMode === 'build'}
  <AdminExamBuilder {call} {notify} oncreated={async (exam) => ((open = exam as Exam), (createOpen = false), await load())} />
{:else if createMode === 'json'}
<form class="create" onsubmit={createFromJson}>
  <p class="muted small">{t('admin.exams.json.intro')}</p>
  <details class="ai-box">
    <summary>{t('admin.exams.json.aiTitle')}</summary>
    <p class="muted small">{t('admin.exams.json.aiIntro')}</p>
    <label>{t('admin.exams.json.aiWish')}<textarea bind:value={aiWish} rows="2" maxlength="2000" placeholder={t('admin.exams.json.aiWishPlaceholder')}></textarea></label>
    <div class="row">
      <button type="button" class="primary" onclick={copyExamPrompt}>{aiCopied ? t('examAi.copied') : t('examAi.copy')}</button>
      <button type="button" onclick={saveExamPrompt}>{t('examAi.save')}</button>
    </div>
  </details>
  <div class="row">
    <button type="button" onclick={addJsonFile}><Icon name="upload" size={16} />{jsonVariants.length ? t('admin.exams.json.add') : t('admin.exams.json.choose')}</button>
    {#if jsonVariants.length}<button type="button" class="quiet" onclick={clearJson}>{t('admin.exams.json.clear')}</button>{/if}
  </div>
  {#if jsonError}<p class="warn" role="status">{jsonError}</p>{/if}
  {#if jsonVariants.length}
    <p class="muted small">{t('admin.exams.json.loaded', { files: jsonFiles.join(', '), n: jsonVariants.length })}</p>
    <div class="row">
      <label>{t('admin.exams.label')}<input bind:value={jsonLabel} maxlength="60" required /></label>
      {#if plan.groups.length}
        <span class="muted">{t('admin.plan.total', { n: plan.groups.reduce((n, g) => n + g.seats, 0) })}</span>
      {:else}
        <label class="short">{t('exam.seats')}<input type="number" min={jsonVariants.length} max={MAX_SEATS} bind:value={seats} /></label>
      {/if}
      <label class="short">{t('admin.exams.minutesRequired')}<input type="number" min={plan.mode === 'window' ? 0 : 1} max="600" step="1" bind:value={minutes} required /></label>
      <ExamProfileField bind:value={uploadProfile} />
      <button type="submit" class="primary" disabled={busy || !jsonLabel.trim()}>{t('admin.exams.create')}</button>
      {#if !jsonLabel.trim()}<span class="warn" role="status">{t('admin.build.missing.label')}</span>{/if}
    </div>
    <ExamPlanFields bind:plan {seats} {minutes} />
    <label class="check"><input type="checkbox" bind:checked={seb} /> {t('seb.create')}</label>
  {/if}
  <p class="muted">{t('admin.exams.json.hint')}</p>
</form>
{:else}
<form class="create" onsubmit={create}>
  <div class="row">
    <button type="button" onclick={chooseLearner}><Icon name="book" size={16} />{learner ? learner.name : t('admin.exams.learnerFile')}</button>
    <button type="button" onclick={chooseKey}><Icon name="key" size={16} />{key ? key.name : t('admin.exams.keyFile')}</button>
  </div>
  {#if learner}
    <div class="row">
      <label>{t('admin.exams.label')}<input bind:value={label} maxlength="60" required /></label>
      {#if plan.groups.length}
        <span class="muted">{t('admin.plan.total', { n: plan.groups.reduce((n, g) => n + g.seats, 0) })}</span>
      {:else if learner.variants > 1}
        <span class="muted">{t('admin.exams.seatsFromVariants', { n: learner.variants })}</span>
      {:else}
        <label class="short">{t('exam.seats')}<input type="number" min="1" max={MAX_SEATS} bind:value={seats} /></label>
      {/if}
      <label class="short">{t('admin.exams.minutesRequired')}<input type="number" min={plan.mode === 'window' ? 0 : 1} max="600" step="1" bind:value={minutes} required /></label>
      <ExamProfileField bind:value={uploadProfile} />
      <button type="submit" class="primary" disabled={busy || !label.trim() || !!uploadProblem}>{t('admin.exams.create')}</button>
      {#if !label.trim()}<span class="warn" role="status">{t('admin.build.missing.label')}</span>{:else if uploadProblem}<span class="warn" role="status">{t(`admin.build.missing.${uploadProblem}`)}</span>{/if}
    </div>
    <ExamPlanFields bind:plan {seats} {minutes} />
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
          <td><span class="name"><strong>{e.label}</strong>{#if e.mode === 'window'}<span class="pill" title={t('admin.plan.mode.window')}><Icon name="clock" size={12} />{when(e.opensAt ?? null)} – {when(e.closesAt ?? null)}</span>{/if}{#if (e.groups?.length ?? 0) > 1}<span class="pill">{t('admin.groups.count', { n: e.groups!.length })}</span>{/if}{#if e.seb}<span class="pill">{t('seb.short')}</span>{/if}{#if !e.hasKey}<span class="pill warn" title={t('admin.exams.withoutKey')}>{t('admin.exams.noKeyShort')}</span>{/if}</span></td>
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

{#if trash.length}
  <details class="trash-box" bind:open={trashOpen}>
    <summary><Icon name="trash" size={16} />{t('admin.exams.trash.title', { n: trash.length })}</summary>
    <p class="muted small">{t('admin.exams.trash.hint')}</p>
    <div class="table-wrap">
      <table>
        <thead>
          <tr><th>{t('admin.exams.label')}</th><th>{t('admin.exams.trash.deleted')}</th><th>{t('exam.seats')}</th><th>{t('admin.until')}</th><th></th></tr>
        </thead>
        <tbody>
          {#each trash as x (x.id)}
            <tr>
              <td><span class="name"><strong>{x.label}</strong>{#if x.submissions}<span class="pill">{t('admin.exams.trash.subs', { n: x.submissions })}</span>{/if}</span></td>
              <td>{when(x.trashedAt)}</td>
              <td>{x.seats}</td>
              <td>{when(x.expires)}</td>
              <td class="actions">
                <button onclick={() => restoreTrash(x)}><Icon name="upload" size={16} />{t('admin.exams.trash.restore')}</button>
                <button class="danger icon" title={t('admin.exams.trash.purge')} aria-label={`${t('admin.exams.trash.purge')}: ${x.label}`} onclick={() => purgeTrash(x)}><Icon name="trash" size={16} /></button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </details>
{/if}

{#if danger}
  <Modal title={danger.title} width={460} onclose={() => closeDanger(false)}>
    <p class="error">{danger.body}</p>
    {#snippet actions()}
      <button class="danger" onclick={() => closeDanger(true)}>{danger?.ok}</button>
    {/snippet}
  </Modal>
{/if}

{#if open}
  <section class="cockpit">
  <div class="cockpit-head">
    <div>
      <h3>{open.label} <span class="pill {open.state === 'running' ? 'live' : open.state === 'ready' ? 'ok' : ''}">{#if open.state === 'running'}<span class="led live"></span>{/if}{t(`admin.exams.state.${open.state}`)}</span></h3>
      {#if open.title !== open.label}<p class="muted small">{open.title}</p>{/if}
      {#if open.restored}<p class="muted small">{t('admin.exams.restoredNote', { date: new Date(open.restored).toLocaleDateString() })}</p>{/if}
    </div>
    {#if open.state !== 'ready'}
      <div class="progress">
        <strong>{t('admin.exams.submittedCount', { n: seatList.filter((x) => x.submitted).length, total: seatList.length })}</strong>
        <span class="muted small">{t('admin.exams.startedAt', { time: time(open.started) })}</span>
      </div>
    {/if}
  </div>
  <div class="row toolbar">
    {#if open.mode === 'window'}
      {#if open.opensAt && open.opensAt > now}<button class="primary" onclick={() => act('start', undefined, t('admin.exams.confirmOpenNow'))}><Icon name="play" size={16} />{t('admin.exams.openNow')}</button>{/if}
    {:else if groups.some((g) => !released(g))}
      {@const waiting = groups.filter((g) => !released(g))}
      {@const n = seatList.filter((s) => waiting.some((g) => g.id === s.group)).length}
      <button class="primary" onclick={() => act('start', undefined, t('admin.exams.confirmStart', { n, min: open!.minutes }))}><Icon name="play" size={16} />{grouped && waiting.length > 1 ? t('admin.groups.startAll', { n: waiting.length }) : t('admin.exams.start')}</button>
    {/if}
    {#if open.state !== 'ended'}
      <button onclick={showSheets}><Icon name="printer" size={16} />{t('admin.exams.printSheets')}</button>
    {/if}
    {#if open.state !== 'ended' || open.restored}
      <!-- Zurückgeladen: neue Platz-Codes, damit die Lernenden ihr Resultat ansehen können. -->
      <button onclick={() => printCards()}><Icon name="tag" size={16} />{t('admin.exams.print')}</button>
    {/if}
    <button onclick={showUnlock} title={t('admin.exams.unlockHint')}><Icon name="key" size={16} />{t('admin.exams.unlock')}</button>
    <button onclick={() => evaluate()} disabled={!open.started}><Icon name="checks" size={16} />{grouped ? t('admin.groups.evaluateAll') : t('admin.exams.evaluate')}</button>
    <button onclick={download} disabled={!open.started} title={t('admin.exams.downloadHint')}><Icon name="download" size={16} />{t('admin.exams.download')}</button>
    <button onclick={importSealed} disabled={!open.started || importing} title={t('admin.exams.import.hint')}><Icon name="upload" size={16} />{t('admin.exams.import.button')}</button>
    <button onclick={archive} disabled={!open.started} title={t('admin.exams.archiveHint')}><Icon name="archive" size={16} />{t('admin.exams.archive')}</button>
    <button onclick={dossier} title={t('dossier.buttonHint')}><Icon name="download" size={16} />{t('dossier.button')}</button>
    <button onclick={objectives} title={t('objectives.hint')}><Icon name="clipboard" size={16} />{t('objectives.copy')}</button>
    <button onclick={exportJson} title={t('admin.exams.json.exportHint')}><Icon name="download" size={16} />{t('admin.exams.json.export')}</button>
    {#if open.state === 'running'}<button class="danger push" onclick={() => act('end', undefined, t(open!.mode === 'window' ? 'admin.exams.confirmCloseWindow' : 'admin.exams.confirmEnd'))}>{open.mode === 'window' ? t('admin.exams.closeWindow') : t('admin.exams.end')}</button>{/if}
  </div>
  {#if open.results}<p class="muted small released" role="status"><Icon name="send" size={14} inline /> {t('admin.exams.resultsReleased', { n: open.results.count, date: when(open.results.released) })}</p>{/if}
  {#if unlock && unlock.exam === open.id}
    <div class="unlock" role="status">
      <dl>
        <dt>{t('admin.exams.unlockIs')}</dt>
        <dd>{#if unlock.code}<code>{unlock.code}</code>{:else}<span class="muted">{t('admin.exams.unlockMissing')}</span>{/if}</dd>
        {#if open.seb}
          {#if unlock.seb}
            {#each [['settings', 'seb.settings'], ['admin', 'seb.admin'], ['quit', 'seb.quit']] as const as [k, label] (k)}
              <dt>{t(label)} <span class="muted small">(SEB)</span></dt>
              <dd>{#if !unlock.seb[k]}<span class="muted">{t('admin.access.none')}</span>{:else if isSebHash(unlock.seb[k])}<span class="muted">{t('seb.hashGiven')}</span>{:else}<code>{unlock.seb[k]}</code> <button class="quiet small" onclick={() => copyText(unlock!.seb![k], t('admin.exams.copiedPw'))} aria-label={t('admin.exams.copyPw', { what: t(label) })}><Icon name="copy" size={14} /></button>{/if}</dd>
            {/each}
            {#if unlock.seb.saved}<dd class="muted small full">{t('admin.access.saved', { time: when(unlock.seb.saved) })}</dd>{/if}
          {:else}
            <dd class="muted small full">{t('admin.access.noSebFile')}</dd>
          {/if}
        {/if}
      </dl>
      <button class="ghost" onclick={() => (unlock = null)} aria-label={t('about.close')}><Icon name="close" size={16} /></button>
    </div>
  {/if}
  <p class="muted">{t(open.mode === 'window' ? `admin.exams.help.window.${open.state}` : `admin.exams.help.${open.state}`, { from: when(open.opensAt ?? null), to: when(open.closesAt ?? null) })}</p>
  <details class="panel settings" data-help="webExam">
    <summary><Icon name="edit" size={16} />{t('admin.settings.title')} <span class="muted small">{t(open.mode === 'window' ? 'admin.settings.sumWindow' : 'admin.settings.sumTogether', { min: open.minutes, from: when(open.opensAt ?? null), to: when(open.closesAt ?? null) })}</span></summary>
    <form class="settings-form" onsubmit={saveSettings}>
      <label class="wide">{t('admin.exams.label')}<input bind:value={edit.label} maxlength="60" required /></label>
      <ExamProfileField bind:value={edit.profile} />
      <label class="short" title={edit.mode === 'window' ? t('admin.plan.minutesWindowHint') : undefined}>{t('admin.exams.minutesRequired')}<input type="number" min={edit.mode === 'window' ? 0 : 1} max="600" bind:value={edit.minutes} required /></label>
      <label>{t('admin.plan.mode')}
        <select bind:value={edit.mode} disabled={!!open.started} title={open.started ? t('admin.settings.modeLocked') : undefined}>
          <option value="together">{t('admin.plan.mode.together')}</option>
          <option value="window">{t('admin.plan.mode.window')}</option>
        </select>
      </label>
      {#if edit.mode === 'window'}
        <label>{t('admin.plan.opensAt')}<input type="datetime-local" bind:value={edit.opensAt} required /></label>
        <label>{t('admin.plan.closesAt')}<input type="datetime-local" bind:value={edit.closesAt} required /></label>
      {/if}
      <div class="row">
        <button type="submit" class="primary" disabled={!editDirty || !edit.label.trim()}>{t('admin.settings.save')}</button>
        {#if editDirty}<button type="button" class="quiet" onclick={resetEdit}>{t('admin.settings.reset')}</button>{/if}
      </div>
      <p class="muted small">{t('admin.settings.hint')}</p>
    </form>
  </details>
  <SebPanel exam={open} stored={sebStored?.exam === open.id ? sebStored.seb : null} onsave={saveSebSecrets} onchange={(on, text) => act('seb', { on }, text)} onquitlink={(on) => act('seb', { quitLink: on })} />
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
  {#snippet seatTable(list: Seat[])}
    <div class="table-wrap">
    <table class="seats">
      <thead>
        <tr><th>{t('exam.seatWord')}</th><th>{t('admin.exams.code')}</th><th>{t('admin.exams.state')}</th><th>{t('admin.exams.saved')}</th><th>{t('admin.exams.until')}</th><th>{t('admin.exams.extra')}</th><th>{t('admin.exams.live')}</th></tr>
      </thead>
      <tbody>
        {#each list as s (s.id)}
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
              <select class="factor" aria-label={t('admin.groups.seatFactor', { seat: s.id })} title={t('admin.groups.seatFactorHint')} value={s.factor ? String(s.factor) : ''} onchange={(e) => setSeatFactor(s, e.currentTarget.value)}>
                <option value="">{t('admin.groups.factorAsGroup')}</option>
                {#each [...new Set([...FACTORS.filter((f) => f !== 1), ...(s.factor ? [s.factor] : [])])] as f (f)}<option value={String(f)}>{factorLabel(f)}</option>{/each}
              </select>
              <span class="extra">{s.extra ? `+${s.extra}′` : ''}</span>
              {#if s.minutes !== undefined && s.minutes !== open?.minutes}<span class="muted small" title={t('admin.groups.workTime')}>= {s.minutes ? `${s.minutes}′` : '–'}</span>{/if}
              <button title={t('admin.exams.extraAdd', { n: 5 })} onclick={() => act(`seats/${s.id}/extra`, { minutes: 5 })}>+5′</button>
              <button title={t('admin.exams.extraAdd', { n: 15 })} onclick={() => act(`seats/${s.id}/extra`, { minutes: 15 })}>+15′</button>
              <button title={t('admin.exams.extraRemove')} disabled={!s.extra} onclick={() => act(`seats/${s.id}/extra`, { minutes: -5 })}>−5′</button>
            </td>
            <td class="actions">
              <span class="led" class:ok={s.online} title={s.online ? t('admin.exams.online') : t('admin.exams.offline')} aria-label={s.online ? t('admin.exams.online') : t('admin.exams.offline')} role="img"></span>
              {#if s.submitted && s.state !== 'waiting' && regularLeft(s) >= 1}<button class="small" title={t('admin.exams.reopenHint')} onclick={() => reopen(s)}>{t('admin.exams.reopen')}</button>{/if}
              <button class="icon" disabled={!s.session || !onwatch} title={t('admin.exams.watchHint')} aria-label={`${t('admin.exams.watch')}: ${t('exam.seatWord')} ${s.id}`} onclick={() => s.session && onwatch?.(s.session, `${open?.label ?? ''} · ${t('exam.seatWord')} ${s.id}`)}><Icon name="eye" size={16} /></button>
              <button disabled={!s.joined} title={t('admin.exams.releaseHint')} onclick={() => act(`seats/${s.id}/release`, {}, t('admin.exams.releaseConfirm', { seat: s.id }))}>{t('admin.exams.release')}</button>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
    </div>
  {/snippet}
  {#if grouped}
    <div class="groups">
      {#each groups as g (g.id)}
        {@const list = seatsOf(g)}
        <details class="group" bind:open={expanded[g.id]}>
          <summary>
            <span class="caret"><Icon name="chevron" size={14} /></span>
            <strong>{g.name || t('admin.groups.unnamed')}</strong>
            {#if g.factor !== 1}<span class="pill" title={t('admin.plan.factorHint')}>{factorLabel(g.factor)}</span>{/if}
            <span class="pill {g.state === 'running' ? 'live' : g.state === 'ready' ? 'ok' : ''}">{#if g.state === 'running'}<span class="led live"></span>{/if}{t(`admin.exams.state.${g.state}`)}</span>
            <span class="muted small">{t('admin.groups.summary', { seats: list.length, submitted: submittedIn(list), joined: list.filter((x) => x.joined).length })}</span>
            {#if list.some((x) => x.released)}<span class="pill ok" title={t('admin.groups.resultsHint')}><Icon name="send" size={12} />{t('admin.groups.results', { n: list.filter((x) => x.released).length, total: list.length })}</span>{/if}
            <span class="group-actions">
              {#if open.mode !== 'window' && !released(g)}<button class="small primary" onclick={(e) => (e.preventDefault(), act(`groups/${g.id}/start`, undefined, t('admin.groups.confirmStart', { name: g.name, n: list.length, min: open!.minutes })))}><Icon name="play" size={14} />{t('admin.groups.start')}</button>{/if}
              {#if open.mode !== 'window' && g.state === 'running'}<button class="small danger" onclick={(e) => (e.preventDefault(), act(`groups/${g.id}/end`, undefined, t('admin.groups.confirmEnd', { name: g.name })))}>{t('admin.groups.end')}</button>{/if}
              {#if g.state !== 'ended'}<button class="small" onclick={(e) => (e.preventDefault(), printCards(g))} title={t('admin.exams.print')}><Icon name="tag" size={14} /></button>{/if}
              <button class="small" disabled={!submittedIn(list) && !list.some((x) => x.joined)} onclick={(e) => (e.preventDefault(), evaluate(g))}><Icon name="checks" size={14} />{t('admin.groups.evaluate')}</button>
            </span>
          </summary>
          {#if groupEdit[g.id]}
            {@const ge = groupEdit[g.id]!}
            <form class="group-edit" onsubmit={(e) => (e.preventDefault(), void saveGroup(g))}>
              <label>{t('admin.plan.group')}<input bind:value={ge.name} maxlength="40" required /></label>
              <label class="short">{t('exam.seats')}<input type="number" min="1" max={MAX_SEATS} bind:value={ge.seats} required /></label>
              <label class="short" title={t('admin.plan.factorHint')}>{t('admin.plan.factor')}<input type="number" min={MIN_FACTOR} max={MAX_FACTOR} step="0.05" list="cockpit-factors" bind:value={ge.factor} required /></label>
              <button type="submit" class="primary">{t('admin.settings.save')}</button>
              <button type="button" class="quiet" onclick={() => delete groupEdit[g.id]}>{t('admin.settings.reset')}</button>
              <button type="button" class="danger push" disabled={groups.length === 1} onclick={() => removeGroup(g)}><Icon name="trash" size={14} />{t('admin.groups.delete')}</button>
              <p class="muted small">{t('admin.groups.editHint')}</p>
            </form>
          {:else}
            <div class="row group-bar">
              <button class="small quiet" onclick={() => editGroup(g)}><Icon name="edit" size={14} />{t('admin.groups.edit')}</button>
              {#if g.released}<span class="muted small">{t('admin.groups.releasedAt', { time: time(g.released) })}</span>
              {:else if g.started}<span class="muted small">{t('admin.exams.startedAt', { time: time(g.started) })}</span>{/if}
              {#if g.released && open.mode !== 'window'}
                <label class="muted small until" title={t('admin.groups.closesAtHint')}>{t('admin.groups.closesAt')}
                  <input type="datetime-local" value={localInput(g.closesAt)} onchange={(e) => releaseUntil(g, (e.currentTarget as HTMLInputElement).value)} />
                </label>
              {/if}
            </div>
          {/if}
          {@render seatTable(list)}
        </details>
      {/each}
    </div>
  {:else}
    {@render seatTable(seatList)}
  {/if}
  <datalist id="cockpit-factors">{#each FACTORS as f (f)}<option value={f}></option>{/each}</datalist>
  {#if newGroup}
    <form class="group-edit new" onsubmit={addGroup}>
      <strong>{t('admin.groups.add')}</strong>
      <label>{t('admin.plan.group')}<input bind:value={newGroup.name} maxlength="40" required /></label>
      <label class="short">{t('exam.seats')}<input type="number" min="1" max={MAX_SEATS} bind:value={newGroup.seats} required /></label>
      <label class="short" title={t('admin.plan.factorHint')}>{t('admin.plan.factor')}<input type="number" min={MIN_FACTOR} max={MAX_FACTOR} step="0.05" list="cockpit-factors" bind:value={newGroup.factor} required /></label>
      {#if open.mode !== 'window'}
        <label class="check" title={t('admin.groups.releaseNowHint')}><input type="checkbox" bind:checked={newGroup.release} />{t('admin.groups.releaseNow')}</label>
        {#if newGroup.release}<label>{t('admin.groups.closesAt')}<input type="datetime-local" bind:value={newGroup.until} /></label>{/if}
      {/if}
      <button type="submit" class="primary">{t('admin.groups.addSave')}</button>
      <button type="button" class="quiet" onclick={() => (newGroup = null)}>{t('admin.settings.reset')}</button>
    </form>
  {:else if open.state !== 'ended' || open.mode !== 'window'}
    <div class="row"><button onclick={() => startNewGroup()}><Icon name="plus" size={16} />{t('admin.groups.add')}</button>{#if open.mode !== 'window'}<button onclick={() => startNewGroup(true)} title={t('admin.groups.makeUpHint')}><Icon name="plus" size={16} />{t('admin.groups.makeUp')}</button>{/if}<span class="muted small">{t('admin.groups.addHint')}</span></div>
  {/if}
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
    <details class="panel" open={open.state === 'ready'}>
      <summary>{t('admin.exams.messageTitle')}</summary>
      <p class="muted small">{t('admin.exams.messageHint')}</p>
      {#if open.seb && startPassword}
        <label class="check"><input type="checkbox" bind:checked={withStartPassword} /> {t('admin.exams.withStartPassword')}</label>
        {#if withStartPassword}<p class="warn small">{t('admin.exams.withStartPasswordWarn')}</p>{/if}
      {/if}
      <textarea id="exam-message" class="message" rows="11" readonly value={message} onfocus={(e) => e.currentTarget.select()}></textarea>
      <div class="row">
        <button class="primary" onclick={copyMessage}><Icon name="copy" size={16} />{t('admin.exams.copy')}</button>
        {#if open.seb}
          {#if startPassword}
            <button onclick={() => copyText(startPassword, t('admin.exams.copiedPw'))}><Icon name="key" size={16} />{t('admin.exams.copyStart')}</button>
            <code class="pw">{startPassword}</code>
          {:else}
            <span class="muted small">{t('admin.exams.noStartPassword')}</span>
          {/if}
        {/if}
      </div>
    </details>
  {/if}
</section>
{/if}

<style>
  code.pw {
    align-self: center;
    font-size: 0.95rem;
    user-select: all;
  }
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
  .trash-box {
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 8px 12px;
    margin: 16px 0 12px;
    background: var(--surface);
  }
  .ai-box {
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 6px 10px;
    margin: 6px 0 10px;
  }
  .ai-box summary {
    cursor: pointer;
    font-weight: 600;
    font-size: 0.85rem;
  }
  .ai-box textarea {
    width: 100%;
    resize: vertical;
    font: inherit;
    font-size: 0.85rem;
  }
  .trash-box summary {
    cursor: pointer;
    font-weight: 600;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .trash-box .table-wrap {
    margin-top: 8px;
  }
  .unlock {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    border-radius: 6px;
    background: var(--panel-2, #f1f5f9);
  }
  .unlock {
    align-items: flex-start;
    justify-content: space-between;
  }
  .unlock dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 6px 14px;
    align-items: center;
    margin: 4px 0;
  }
  .unlock dt {
    font-weight: 600;
  }
  .unlock dd {
    margin: 0;
  }
  .unlock dd.full {
    grid-column: 1 / -1;
  }
  .unlock code {
    font-size: 1.15rem;
    letter-spacing: 0.08em;
    font-weight: 600;
    user-select: all;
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
  .settings summary,
  .group summary {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .settings-form {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 10px 14px;
    margin-top: 10px;
  }
  .settings-form label,
  .group-edit label {
    display: grid;
    gap: 4px;
  }
  .group-edit label.check {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .group-bar .until {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .settings-form .wide {
    flex: 1 1 260px;
  }
  .settings-form p,
  .group-edit p {
    width: 100%;
    margin: 0;
  }
  .groups {
    display: grid;
    /* Breite Platztabellen scrollen in ihrer Gruppe, statt sie über den Hintergrund hinaus zu dehnen. */
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    margin: 12px 0;
  }
  .group {
    min-width: 0;
    border: 1px solid var(--border);
    border-radius: var(--a-radius-s);
    padding: 8px 12px;
    background: var(--surface);
  }
  .group summary {
    cursor: pointer;
    list-style: none;
  }
  .group summary::-webkit-details-marker {
    display: none;
  }
  .caret {
    display: inline-flex;
    transition: transform 0.15s;
  }
  .group[open] > summary .caret {
    transform: rotate(90deg);
  }
  .group-actions {
    display: inline-flex;
    gap: 6px;
    margin-left: auto;
  }
  .group-edit {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 10px 14px;
    margin: 10px 0;
    padding: 10px 12px;
    border: 1px dashed var(--border);
    border-radius: var(--a-radius-s);
  }
  .group-edit.new strong {
    width: 100%;
  }
  .group-edit .push {
    margin-left: auto;
  }
  .group-bar {
    margin: 8px 0 4px;
    align-items: center;
  }
  select.factor {
    width: auto;
    max-width: 9.5em;
    min-height: 28px;
    padding: 0 4px;
    margin-right: 4px;
    font-size: 0.82rem;
  }
  .table-wrap {
    overflow-x: auto;
  }
  .small {
    font-size: 0.85rem;
  }
</style>
