import { correctedScore, goalPoints, pointsOf, type Correction, type SubmissionReview } from '../core';
import { t } from '../i18n';

/**
 * Vergleich «abgegeben – erwartet» einer Abgabe, aufgebaut wie ein git diff: erfüllte Ziele sind
 * Kontextzeilen, bei Abweichungen steht rot (−), was die Abgabe enthält, und grün (+), was erwartet war.
 * Werte, die sich unterscheiden (z.B. das Gateway), sind wie bei einem Wort-Diff zusätzlich markiert.
 */

type Ok = Extract<SubmissionReview, { ok: true }>;

/** Textstück; `hi` = der abweichende Wert. */
export interface DiffPart {
  text: string;
  hi?: boolean;
}

export interface DiffLine {
  /** same: Kontext (erfüllt), del: Abgabe, add: erwartet, note: Hinweis für die Lehrperson. */
  kind: 'same' | 'del' | 'add' | 'note';
  parts: DiffPart[];
}

export interface DiffGoal {
  /** Kennung des Ziels; fehlt im freigegebenen Bericht (der Server speichert sie nicht). */
  id: string;
  /** Laufnummer wie in der Tabelle (1, 2, …). */
  n: number;
  text: string;
  state: 'ok' | 'partial' | 'failed' | 'check' | 'skipped';
  /** Erreicht/möglich, schon mit Nachkorrektur. */
  points: number | null;
  max: number;
  lines: DiffLine[];
}

export interface DiffHunk {
  section: string | null;
  points: number;
  max: number;
  goals: DiffGoal[];
}

/** Lange Antworten kürzen, damit eine Zeile lesbar bleibt. */
const MAX_TEXT = 300;
const clip = (s: string) => {
  const flat = s.replace(/\s+/g, ' ').trim();
  return flat.length > MAX_TEXT ? `${flat.slice(0, MAX_TEXT)}…` : flat;
};
const plain = (text: string): DiffPart[] => [{ text }];

/** Paare (abgegeben, erwartet) in den Parametern der Begründung, je nach Prüfbaustein. */
const PAIRS: [string, string][] = [
  ['actual', 'expected'],
  ['state', 'wanted'],
  ['actual', 'vlan'],
];

function valuePair(params: Record<string, string | number> | undefined): { name: string; given: string; wanted: string } | null {
  if (!params) return null;
  for (const [a, b] of PAIRS) {
    if (params[a] !== undefined && params[b] !== undefined) {
      return { name: String(params.name ?? params.to ?? ''), given: String(params[a]), wanted: String(params[b]) };
    }
  }
  return null;
}

const labelled = (label: string, name: string, value: string): DiffPart[] => [
  { text: `${label} ` },
  ...(name ? [{ text: `${name}: ` }] : []),
  { text: value || '–', hi: true },
];

/** Schlüssel in den Parametern einer Begründung, die einen erwarteten Wert (Teil der Lösung) tragen. */
const WANTED_KEYS = new Set(PAIRS.map(([, b]) => b).concat(['min']));

/**
 * Zeilen eines Ziels: was abgegeben wurde und was erwartet war. `values: false` (Freigabe ohne
 * Vergleich): nur was abgegeben wurde und warum es nicht reicht, keine erwarteten Werte.
 */
function goalLines(review: Ok, goalId: string, state: DiffGoal['state'], correction: Correction | undefined, learner: boolean, values = true): DiffLine[] {
  const goal = review.tasks.goals.find((g) => g.id === goalId)!;
  const mark = review.marks.find((m) => m.id === goalId);
  const given = t('review.diff.given');
  const wanted = t('review.diff.wanted');
  const lines: DiffLine[] = [];
  const answer = goal.check.type === 'answer' ? clip(review.answers?.[goalId] ?? '') : null;

  if (state === 'skipped') {
    lines.push({ kind: 'note', parts: plain(t('review.diff.skipped')) });
  } else if (state === 'ok') {
    if (answer) lines.push({ kind: 'same', parts: [{ text: `${given} ` }, { text: `«${answer}»` }] });
  } else if (goal.check.type === 'answer') {
    lines.push({ kind: 'del', parts: answer ? [{ text: `${given} ` }, { text: `«${answer}»`, hi: true }] : plain(`${given} ${t('review.diff.noAnswer')}`) });
    const accept = values ? (goal.check.accept ?? []) : [];
    if (accept.length) lines.push({ kind: 'add', parts: [{ text: `${wanted} ` }, { text: accept.map((a) => `«${clip(a)}»`).join(` ${t('review.diff.or')} `), hi: true }] });
  } else if (mark && !mark.skipped && mark.reason && mark.reason.code !== 'manual') {
    const pair = valuePair(mark.reason.params);
    if (!values) {
      // Ohne Lösung: der abgegebene Wert bzw. der Grund, sofern er keinen erwarteten Wert nennt.
      const params = mark.reason.params ?? {};
      if (pair) lines.push({ kind: 'del', parts: labelled(given, pair.name, pair.given) });
      else if (!Object.keys(params).some((k) => WANTED_KEYS.has(k))) lines.push({ kind: 'del', parts: [{ text: `${given} ` }, { text: t(`tasks.reason.${mark.reason.code}`, params) }] });
    } else if (pair) {
      lines.push({ kind: 'del', parts: labelled(given, pair.name, pair.given) });
      lines.push({ kind: 'add', parts: labelled(wanted, pair.name, pair.wanted) });
    } else {
      lines.push({ kind: 'del', parts: [{ text: `${given} ` }, { text: t(`tasks.reason.${mark.reason.code}`, mark.reason.params) }] });
      lines.push({ kind: 'add', parts: [{ text: `${wanted} ` }, { text: goal.text }] });
    }
  }
  if (mark && !mark.skipped && mark.assumed) lines.push({ kind: 'note', parts: plain(t('review.assumed', { names: clip(mark.assumed) })) });
  if (!learner && mark && !mark.skipped && mark.check && correction?.points?.[goalId] === undefined) {
    lines.push({ kind: 'note', parts: plain(`${t('review.checkHint')}: ${t(`review.check.${mark.check.code}`, mark.check.params)}`) });
  }
  const own = correction?.points?.[goalId];
  if (own !== undefined) lines.push({ kind: 'note', parts: plain(t('review.diff.own', { n: String(own).replace('.', ',') })) });
  const note = correction?.notes?.[goalId];
  if (note) lines.push({ kind: 'note', parts: plain(`${t('review.note')}: ${clip(note)}`) });
  return lines;
}

/** Vergleich einer Abgabe, nach Teilen (`section`) gegliedert wie die Hunks eines diff. */
export function reviewDiff(review: Ok, correction?: Correction, learner = false, values = true): DiffHunk[] {
  const hunks: DiffHunk[] = [];
  review.tasks.goals.forEach((goal, i) => {
    const mark = review.marks.find((m) => m.id === goal.id);
    const max = pointsOf(goal);
    const points = goalPoints(review, goal.id, correction);
    const own = correction?.points?.[goal.id] !== undefined;
    const state: DiffGoal['state'] =
      !mark || mark.skipped
        ? 'skipped'
        : mark.check && !own
          ? 'check'
          : points !== null && points >= max
            ? 'ok'
            : points !== null && points > 0
              ? 'partial'
              : 'failed';
    const section = goal.section ?? null;
    let hunk = hunks[hunks.length - 1];
    if (!hunk || hunk.section !== section) hunks.push((hunk = { section, points: 0, max: 0, goals: [] }));
    if (state !== 'skipped') {
      hunk.points += points ?? 0;
      hunk.max += max;
    }
    hunk.goals.push({ id: goal.id, n: i + 1, text: goal.text, state, points, max, lines: goalLines(review, goal.id, state, correction, learner, values) });
  });
  return hunks;
}

/** Bericht eines Platzes für die Lernenden (Freigabe über den Platz-Code): ohne Namen, ohne interne Hinweise. */
export interface LearnerReport {
  points: number;
  max: number;
  grade?: number;
  comment?: string;
  hunks?: DiffHunk[];
}

/** Antwort des Servers auf «Resultat ansehen». */
export interface ExamResult {
  title: string;
  seat: string;
  released: number;
  report: LearnerReport;
}

/** Höchstens so viele Zeichen je Text, wie der Server annimmt (server/results.cjs). */
const SERVER_TEXT = 500;
const short = (s: string) => (s.length > SERVER_TEXT ? `${s.slice(0, SERVER_TEXT - 1)}…` : s);

/**
 * Bericht für die Freigabe: Punkte, Note, Bemerkung und die Bewertung je Ziel (Punkte, Zustand,
 * was abgegeben wurde, Bemerkungen); mit `withDiff` auch die erwarteten Werte (Vergleich mit der Lösung).
 * «Bitte prüfen»-Hinweise der Automatik gehören nicht dazu (die Lehrperson hat sie entschieden).
 */
export function learnerReport(review: Ok, correction: Correction | undefined, withDiff: boolean): LearnerReport {
  const score = correctedScore(review, correction);
  const comment = correction?.comment?.trim();
  const hunks = reviewDiff(review, correction, true, withDiff).map((h) => ({
        ...h,
        section: h.section === null ? null : h.section.slice(0, 80),
        goals: h.goals.map((g) => ({ ...g, text: short(g.text), lines: g.lines.slice(0, 8).map((l) => ({ ...l, parts: l.parts.slice(0, 8).map((p) => ({ ...p, text: short(p.text) })) })) })),
      }));
  return {
    points: score.points,
    max: score.max,
    ...(score.grade !== undefined ? { grade: score.grade } : {}),
    ...(comment ? { comment: comment.slice(0, 2000) } : {}),
    hunks,
  };
}
