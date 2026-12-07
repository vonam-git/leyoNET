// Auswertung von Abgaben: Lehrpersonen öffnen mehrere Projektdateien der
// Lernenden und prüfen sie gegen die Aufgabe bzw. den Prüfungsschlüssel.
// Dazu kommen Nachkorrektur (Punkte und Bemerkungen je Ziel) und ein Hinweis
// auf auffällig ähnliche Abgaben.

import { parseProject, type ParseError } from '../io/project';
import type { Topology } from '../model/types';
import { keyVariantFor, type ExamKey } from './exam';
import { earnedPoints, evaluateGoal, pointsOf, scoreOf, swissGrade, type Goal, type GoalResult, type TaskSet } from './tasks';

/**
 * «Bitte prüfen»: Die Automatik ist bei diesem Ziel unsicher (wie bei deep-check). Die Lehrperson
 * bestätigt die automatischen Punkte oder trägt eigene ein; erst dann gilt das Ziel als geprüft.
 * - manual: Ziel bewertet ohnehin die Lehrperson
 * - answerDiffers: Freitext-Antwort weicht ab, ist aber vielleicht gleichwertig formuliert
 * - answerUnchecked: im Schlüssel steht keine Lösung
 * - noteFormat: Dokumentation teilweise erkannt, Werte evtl. anders geschrieben
 * - nameSimilar: Gerät heisst ähnlich (Tippfehler?); `suggested` = Punkte mit dem richtigen Namen
 */
export interface ReviewCheck {
  code: 'manual' | 'answerDiffers' | 'answerUnchecked' | 'noteFormat' | 'nameSimilar';
  params?: Record<string, string | number>;
  /** Vorschlag für die Punkte, falls die Abweichung gilt (nameSimilar). */
  suggested?: number;
}

/** Ergebnis je Ziel; "skipped": aus einer Datei nicht prüfbar (z.B. selbst ausgelöste Pakete). */
export type ReviewMark = (GoalResult & { skipped?: false; check?: ReviewCheck }) | { id: string; passed: false; skipped: true };

export type SubmissionReview =
  | {
      ok: true;
      name: string;
      tasks: TaskSet;
      marks: ReviewMark[];
      passed: number;
      assessable: number;
      ownTasks: boolean;
      /** Erreichte und mögliche Punkte (ohne nicht prüfbare Ziele). */
      points: number;
      maxPoints: number;
      /** Note 1–6, nur bei Prüfungen mit Note. */
      grade?: number;
      /** Variante (Platz) bei Prüfungen. */
      variant?: string;
      /** Startnetz war vorgegeben (Fehlersuche): kein Ähnlichkeitsvergleich. */
      prebuilt?: boolean;
      topology: Topology;
      /** Antworten der Abgabe auf Fragen (für den Vergleich «abgegeben – erwartet»). */
      answers?: Record<string, string>;
    }
  | { ok: false; name: string; error: ParseError | { code: 'noTasks' | 'readFailed' | 'otherExam' | 'noVariant' } };

/** Nachkorrektur einer Abgabe: eigene Punkte und Bemerkungen je Ziel, Gesamtbemerkung. */
export interface Correction {
  points?: Record<string, number>;
  notes?: Record<string, string>;
  comment?: string;
}
export type Corrections = Record<string, Correction>;

export const CORRECTIONS_FORMAT = 'netzwerk-simulator-korrektur';

/**
 * Prüft eine Abgabe. Mit Schlüssel: die Variante der Abgabe aus dem Schlüssel.
 * Sonst die Aufgabe der Lehrperson (`tasks`), sonst die in der Datei mitgespeicherte.
 */
export function reviewSubmission(name: string, text: string, tasks: TaskSet | null, key: ExamKey | null = null): SubmissionReview {
  const parsed = parseProject(text);
  if (!parsed.ok) return { ok: false, name, error: parsed.error };
  let taskSet = tasks ?? parsed.tasks;
  let variant: string | undefined;
  let prebuilt = false;
  if (key) {
    if (parsed.tasks?.exam?.id !== key.id) return { ok: false, name, error: { code: 'otherExam' } };
    const v = keyVariantFor(key, parsed.tasks);
    if (!v) return { ok: false, name, error: { code: 'noVariant' } };
    taskSet = v.tasks;
    variant = v.id;
    prebuilt = !!v.prebuilt;
  }
  if (!taskSet) return { ok: false, name, error: { code: 'noTasks' } };
  // Antworten auf Fragen stehen in der Abgabe, die Lösungen im Schlüssel.
  const answers = parsed.tasks?.answers ?? {};
  const marks: ReviewMark[] = taskSet.goals.map((goal) => {
    if (goal.check.type === 'packetSeen') return { id: goal.id, passed: false, skipped: true };
    const result = evaluateGoal(parsed.topology, goal, [], answers);
    const check = reviewCheck(parsed.topology, goal, result, answers);
    return check ? { ...result, check } : result;
  });
  const assessable = marks.filter((m) => !m.skipped);
  const score = scoreOf(taskSet, marks);
  return {
    ok: true,
    points: score.points,
    maxPoints: score.max,
    ...(taskSet.grading ? { grade: swissGrade(score.points, score.max) } : {}),
    name,
    tasks: taskSet,
    marks,
    passed: assessable.filter((m) => m.passed).length,
    assessable: assessable.length,
    ownTasks: !tasks && !key,
    ...(variant ? { variant } : {}),
    ...(prebuilt ? { prebuilt: true } : {}),
    topology: parsed.topology,
    ...(Object.keys(answers).length ? { answers } : {}),
  };
}

const squash = (name: string) => name.toLowerCase().replace(/[\s_\-.]+/g, '');

/** Bearbeitungsabstand (Levenshtein) für kurze Namen. */
function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length]!;
}

/** Gerät mit ähnlichem Namen (gleich bis auf Gross/klein, Leerzeichen, Bindestriche oder höchstens 2 Tippfehler). */
export function similarDevice(topology: Topology, wanted: string): Topology['devices'][number] | undefined {
  const w = squash(wanted);
  if (!w) return undefined;
  const names = new Set(topology.devices.map((d) => d.name.trim().toLowerCase()));
  if (names.has(wanted.trim().toLowerCase())) return undefined;
  const candidates = topology.devices.filter((d) => {
    const n = squash(d.name);
    return n === w || (w.length >= 4 && distance(n, w) <= (w.length >= 8 ? 2 : 1));
  });
  return candidates.length === 1 ? candidates[0] : undefined;
}

/** Ist die Automatik bei diesem Ziel unsicher? Dann «bitte prüfen» (siehe ReviewCheck). */
export function reviewCheck(topology: Topology, goal: Goal, result: GoalResult, answers: Record<string, string>): ReviewCheck | undefined {
  if (result.manual) return { code: 'manual' };
  if (result.passed) return undefined;
  const check = goal.check;
  if (check.type === 'answer') {
    const given = (answers[goal.id] ?? '').trim();
    if (!given) return undefined;
    if (!check.accept?.length) return { code: 'answerUnchecked', params: { answer: given.slice(0, 200) } };
    // Auswahl ist eindeutig; Freitext kann gleichwertig, aber anders formuliert sein.
    if (check.kind === 'choice') return undefined;
    return { code: 'answerDiffers', params: { answer: given.slice(0, 200), accept: check.accept.join(' | ').slice(0, 200) } };
  }
  if (check.type === 'areaNote' && result.reason?.code === 'noteIncomplete') {
    const wanted = check.title.trim().toLowerCase();
    const note = (topology.areas ?? []).find((a) => a.kind !== 'rack' && a.title.toLowerCase().includes(wanted) && a.note?.trim())?.note?.trim();
    if (note) return { code: 'noteFormat', params: { note: note.replace(/\s+/g, ' ').slice(0, 200), missing: String(result.reason.params?.missing ?? '') } };
    return undefined;
  }
  if (result.reason?.code === 'deviceMissing') {
    // Gerät falsch benannt? Mit dem richtigen Namen nochmals prüfen (höchstens 3 Namen je Ziel).
    let renamed = topology;
    let last: GoalResult = result;
    const pairs: string[] = [];
    for (let i = 0; i < 3 && last.reason?.code === 'deviceMissing'; i++) {
      const wanted = String(last.reason.params?.name ?? '');
      const found = similarDevice(renamed, wanted);
      if (!found) break;
      pairs.push(`${found.name} → ${wanted}`);
      renamed = { ...renamed, devices: renamed.devices.map((d) => (d.id === found.id ? { ...d, name: wanted } : d)) };
      last = evaluateGoal(renamed, goal, [], answers);
    }
    if (!pairs.length) return undefined;
    return { code: 'nameSimilar', params: { names: pairs.join(', ') }, suggested: earnedPoints(goal, last) };
  }
  return undefined;
}

/** Ziele einer Abgabe, die noch von Hand geprüft werden müssen (unsicher und ohne eigene Punkte). */
export function openChecks(review: Extract<SubmissionReview, { ok: true }>, correction?: Correction): string[] {
  return review.marks.filter((m) => !m.skipped && m.check && correction?.points?.[m.id] === undefined).map((m) => m.id);
}

/** Wie viele unsichere Ziele schon geprüft sind (eigene Punkte eingetragen oder bestätigt). */
export function checkedCount(review: Extract<SubmissionReview, { ok: true }>, correction?: Correction): number {
  return review.marks.filter((m) => !m.skipped && m.check && correction?.points?.[m.id] !== undefined).length;
}

/** Punkte einer Abgabe mit Nachkorrektur. */
export function correctedScore(review: Extract<SubmissionReview, { ok: true }>, correction?: Correction): { points: number; max: number; grade?: number } {
  const score = scoreOf(review.tasks, review.marks, correction?.points ?? {});
  return { ...score, ...(review.tasks.grading ? { grade: swissGrade(score.points, score.max) } : {}) };
}

/** Punkte eines Ziels in einer Abgabe (Nachkorrektur vor Automatik); null = nicht prüfbar. */
export function goalPoints(review: Extract<SubmissionReview, { ok: true }>, goalId: string, correction?: Correction): number | null {
  const goal = review.tasks.goals.find((g) => g.id === goalId);
  const mark = review.marks.find((m) => m.id === goalId);
  if (!goal || !mark || mark.skipped) return null;
  const own = correction?.points?.[goalId];
  return own !== undefined ? Math.min(Math.max(own, 0), pointsOf(goal)) : earnedPoints(goal, mark);
}

/**
 * Ähnlichkeit zweier Abgaben (0–1): Anteil Geräte gleichen Typs an genau
 * derselben Stelle. Wer selbst aufbaut, setzt Geräte kaum je auf dieselben
 * Punkte; gleiche Positionen deuten auf eine kopierte Datei.
 */
export function similarity(a: Topology, b: Topology): number {
  if (a.devices.length < 3 || b.devices.length < 3) return 0;
  const key = (d: Topology['devices'][number]) => `${d.type}|${Math.round(d.position.x)}|${Math.round(d.position.y)}`;
  const seen = new Map<string, number>();
  for (const d of a.devices) seen.set(key(d), (seen.get(key(d)) ?? 0) + 1);
  let same = 0;
  for (const d of b.devices) {
    const n = seen.get(key(d)) ?? 0;
    if (n > 0) {
      same++;
      seen.set(key(d), n - 1);
    }
  }
  return same / Math.max(a.devices.length, b.devices.length);
}

/** Auffällig ähnliche Paare (ab `threshold`), ohne vorgegebene Startnetze. */
export function similarPairs(reviews: readonly SubmissionReview[], threshold = 0.8): { a: string; b: string; score: number }[] {
  const ok = reviews.filter((r): r is Extract<SubmissionReview, { ok: true }> => r.ok && !r.prebuilt);
  const out: { a: string; b: string; score: number }[] = [];
  for (let i = 0; i < ok.length; i++) {
    for (let j = i + 1; j < ok.length; j++) {
      const score = similarity(ok[i]!.topology, ok[j]!.topology);
      if (score >= threshold) out.push({ a: ok[i]!.name, b: ok[j]!.name, score });
    }
  }
  return out;
}

/** Tabelle für Excel (Semikolon als Trennzeichen, wie in der Schweiz üblich). */
export function reviewCsv(
  tasks: TaskSet,
  reviews: SubmissionReview[],
  labels: { file: string; score: string; error: string; points?: string; grade?: string; variant?: string; comment?: string },
  corrections: Corrections = {},
): string {
  // Zellen, die mit = + - @ beginnen, würde Excel als Formel ausführen (CSV-Injektion): mit ' entschärfen.
  const quote = (s: string) => `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  // Mit Punkten: je Ziel die erreichten Punkte, dazu Total und Note (Dezimalkomma für Excel in der Schweiz).
  const withPoints = tasks.grading || tasks.goals.some((g) => g.points !== undefined);
  const decimal = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
  const variants = reviews.some((r) => r.ok && r.variant);
  const extra = [
    ...(variants ? [labels.variant ?? 'Variante'] : []),
    ...(withPoints ? [labels.points ?? 'Punkte', ...(tasks.grading ? [labels.grade ?? 'Note'] : [])] : []),
  ];
  const goalHeader = tasks.goals.map((g) => (withPoints ? `${g.text} (${pointsOf(g)})` : g.text));
  const header = [labels.file, labels.score, ...extra, ...goalHeader, labels.comment ?? 'Bemerkung'].map(quote).join(';');
  const lines = reviews.map((r) => {
    if (!r.ok) return [quote(r.name), quote(labels.error)].join(';');
    const c = corrections[r.name];
    const marks = tasks.goals.map((g) => {
      const p = goalPoints(r, g.id, c);
      if (p === null) return r.marks.some((m) => m.id === g.id) ? '–' : '';
      if (withPoints) return decimal(p);
      return p >= pointsOf(g) ? '1' : '0';
    });
    const score = correctedScore(r, c);
    const totals = [...(variants ? [r.variant ?? ''] : []), ...(withPoints ? [`${decimal(score.points)}/${score.max}`, ...(tasks.grading ? [decimal(score.grade ?? 1)] : [])] : [])];
    return [quote(r.name), quote(`${r.passed}/${r.assessable}`), ...totals.map(quote), ...marks, quote(c?.comment ?? '')].join(';');
  });
  return [header, ...lines].join('\r\n') + '\r\n';
}

export function serializeCorrections(examId: string | undefined, corrections: Corrections): string {
  return JSON.stringify({ meta: { format: CORRECTIONS_FORMAT, version: 1 }, ...(examId ? { examId } : {}), corrections }, null, 2) + '\n';
}

/** Liest eine Korrekturdatei; nur Zahlen und Texte werden übernommen. */
export function parseCorrections(text: string): Corrections | null {
  try {
    const data = JSON.parse(text) as { meta?: { format?: string }; corrections?: Record<string, Correction> };
    if (data.meta?.format !== CORRECTIONS_FORMAT || typeof data.corrections !== 'object' || !data.corrections) return null;
    const out: Corrections = {};
    for (const [file, c] of Object.entries(data.corrections)) {
      const points = Object.fromEntries(Object.entries(c.points ?? {}).filter(([, v]) => typeof v === 'number' && v >= 0 && v <= 1000));
      const notes = Object.fromEntries(Object.entries(c.notes ?? {}).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, (v as string).slice(0, 2000)]));
      out[file] = { ...(Object.keys(points).length ? { points } : {}), ...(Object.keys(notes).length ? { notes } : {}), ...(typeof c.comment === 'string' ? { comment: c.comment.slice(0, 4000) } : {}) };
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * Abgaben einer Server-Prüfung als eine Datei (Webversion → Download für die Lehrperson). Dient auch
 * als Sicherung: Angaben zur Prüfung (Dauer, Start, Abgabezeiten je Platz) und die Nachkorrektur
 * (je Platz) können mitgespeichert und wieder eingelesen werden. Version 1 bleibt lesbar.
 */
export const BUNDLE_FORMAT = 'netzwerk-simulator-abgaben';

export interface BundleExam {
  minutes?: number;
  started?: number | null;
  /** Zeitpunkt der Sicherung (ms). */
  saved?: number;
  /** Je Platz: Abgabezeit, Minuten Nachteilsausgleich, Gruppe (z.B. Klasse) und Zeitfaktor. */
  seats?: { id: string; submitted?: number | null; extra?: number; group?: string; factor?: number }[];
}

export interface SubmissionBundle {
  title: string;
  label?: string;
  /** Prüfungsschlüssel als Text (Datei der Lehrperson), falls hinterlegt. */
  key: string | null;
  submissions: { seat: string; updated: number; project: unknown }[];
  exam?: BundleExam;
  /** Nachkorrektur je Platz (nicht je Dateiname, damit die Sprache keine Rolle spielt). */
  corrections?: Corrections;
}

export function serializeBundle(bundle: SubmissionBundle): string {
  const { key, corrections, ...rest } = bundle;
  const hasCorrections = corrections && Object.keys(corrections).length > 0;
  return JSON.stringify({ meta: { format: BUNDLE_FORMAT, version: 1 }, ...rest, key: key ? JSON.parse(key) : null, ...(hasCorrections ? { corrections } : {}) }, null, 1) + '\n';
}

export interface ParsedBundle {
  title: string;
  label: string;
  key: string | null;
  /** Je Platz eine «Datei» (Name = Präfix + Platz). */
  files: { name: string; text: string; seat: string }[];
  exam: BundleExam | null;
  /** Nachkorrektur, bereits auf die Dateinamen (Präfix + Platz) umgeschrieben. */
  corrections: Corrections;
  /** Die gelesenen Daten ohne Korrektur, um sie mit neuer Korrektur wieder zu speichern. */
  raw: Omit<SubmissionBundle, 'corrections'>;
}

/** Liest eine Abgabe-Sammlung bzw. Sicherung einer Prüfung. */
export function parseBundle(text: string, prefix: string): ParsedBundle | null {
  try {
    const data = JSON.parse(text) as { meta?: { format?: string }; title?: unknown; label?: unknown; key?: unknown; submissions?: unknown; exam?: unknown; corrections?: unknown };
    if (data.meta?.format !== BUNDLE_FORMAT || !Array.isArray(data.submissions)) return null;
    const submissions = (data.submissions as { seat?: unknown; updated?: unknown; project?: unknown }[])
      .filter((s) => typeof s.seat === 'string' && /^[A-Za-z0-9-]{1,12}$/.test(s.seat) && s.project && typeof s.project === 'object')
      .map((s) => ({ seat: s.seat as string, updated: typeof s.updated === 'number' ? s.updated : 0, project: s.project }));
    const name = (seat: string) => (prefix ? `${prefix} ${seat}` : seat);
    const files = submissions.map((s) => ({ name: name(s.seat), text: JSON.stringify(s.project), seat: s.seat }));
    const title = typeof data.title === 'string' ? data.title.slice(0, 200) : '';
    const label = typeof data.label === 'string' ? data.label.slice(0, 60) : '';
    const key = data.key && typeof data.key === 'object' ? JSON.stringify(data.key) : null;
    // Korrektur mit derselben Prüfung wie die Korrekturdatei; Plätze → Dateinamen.
    const parsed = data.corrections && typeof data.corrections === 'object' ? parseCorrections(JSON.stringify({ meta: { format: CORRECTIONS_FORMAT }, corrections: data.corrections })) : null;
    const corrections: Corrections = {};
    for (const [seat, c] of Object.entries(parsed ?? {})) if (submissions.some((s) => s.seat === seat)) corrections[name(seat)] = c;
    const e = data.exam && typeof data.exam === 'object' ? (data.exam as Record<string, unknown>) : null;
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
    const exam: BundleExam | null = e
      ? {
          ...(num(e.minutes) !== undefined ? { minutes: num(e.minutes)! } : {}),
          ...(num(e.started) !== undefined ? { started: num(e.started)! } : {}),
          ...(num(e.saved) !== undefined ? { saved: num(e.saved)! } : {}),
          ...(Array.isArray(e.seats)
            ? {
                seats: (e.seats as Record<string, unknown>[])
                  .filter((x) => x && typeof x.id === 'string' && /^[A-Za-z0-9-]{1,12}$/.test(x.id))
                  .slice(0, 200)
                  .map((x) => ({
                    id: x.id as string,
                    submitted: num(x.submitted) ?? null,
                    extra: num(x.extra) ?? 0,
                    ...(typeof x.group === 'string' && x.group.trim() ? { group: x.group.trim().slice(0, 40) } : {}),
                    ...(num(x.factor) !== undefined && num(x.factor)! >= 1 && num(x.factor)! <= 3 ? { factor: num(x.factor)! } : {}),
                  })),
              }
            : {}),
        }
      : null;
    return { title, label, key, files, exam, corrections, raw: { title, ...(label ? { label } : {}), key, submissions, ...(exam ? { exam } : {}) } };
  } catch {
    return null;
  }
}

/** Korrektur je Dateiname (Präfix + Platz) → je Platz, für die Sicherung. */
export function correctionsBySeat(corrections: Corrections, files: readonly { name: string; seat: string }[]): Corrections {
  const out: Corrections = {};
  for (const f of files) {
    const c = corrections[f.name];
    if (c && (c.comment || Object.keys(c.points ?? {}).length || Object.keys(c.notes ?? {}).length)) out[f.seat] = c;
  }
  return out;
}

/** Dateiname einer Sicherung: «Prüfungsname_JJJJ-MM-TT.json» (nur ASCII, Umlaute ausgeschrieben). */
export function backupFilename(label: string, date: Date, suffix = '', ext = 'json'): string {
  const umlauts: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue', ß: 'ss' };
  const safe =
    label
      .replace(/[äöüÄÖÜß]/g, (c) => umlauts[c]!)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'Pruefung';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${safe}_${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}${suffix}.${ext}`;
}

/**
 * Namensliste der Lehrperson (nur im Browser): Zeilen wie «07 Anna Muster»,
 * «07; Anna Muster» oder «Platz 07: Anna Muster». Schlüssel = Platz.
 */
export function parseNameList(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:\p{L}+\s+)?([A-Za-z0-9-]{1,12})\s*[:;,=\t ]\s*(.+?)\s*$/u.exec(line);
    if (m) out.set(m[1]!.toUpperCase(), m[2]!);
  }
  return out;
}
