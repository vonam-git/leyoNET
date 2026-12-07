'use strict';
/**
 * Freigegebene Resultate einer Prüfung: je Platz ein Bericht (Punkte, Note, Bemerkungen und der
 * Vergleich «abgegeben – erwartet»), den die Lernenden mit ihrem Platz-Code ansehen. Der Bericht
 * entsteht im Browser der Lehrperson; der Server nimmt nur ein enges Format an (nur Texte, Zahlen
 * und feste Werte, alles gekürzt) und gibt es unverändert als JSON zurück. Die Oberfläche zeigt
 * Texte maskiert an, HTML gibt es nicht. Namen kommen nie mit: Die Namensliste bleibt im Browser.
 */

const MAX_TEXT = 500;
const MAX_COMMENT = 2000;
const MAX_HUNKS = 50;
const MAX_GOALS = 200;
const MAX_LINES = 8;
const MAX_PARTS = 8;
/** Grösse eines Berichts als JSON. */
const MAX_REPORT_BYTES = 32 * 1024;
const STATES = new Set(['ok', 'partial', 'failed', 'check', 'skipped']);
const KINDS = new Set(['same', 'del', 'add', 'note']);

/** Text ohne Steuerzeichen (ausser Zeilenumbruch), gekürzt; sonst null. */
function text(v, max = MAX_TEXT) {
  if (typeof v !== 'string') return null;
  return v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').slice(0, max);
}
const num = (v, min = 0, max = 10_000) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? Math.round(v * 100) / 100 : null);

function cleanParts(v) {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_PARTS) return null;
  const out = [];
  for (const p of v) {
    const t = p && text(p.text);
    if (t === null) return null;
    out.push(p.hi === true ? { text: t, hi: true } : { text: t });
  }
  return out;
}

function cleanGoal(g) {
  if (!g || typeof g !== 'object') return null;
  const n = Number.isInteger(g.n) && g.n >= 1 && g.n <= 1000 ? g.n : null;
  const t = text(g.text);
  const max = num(g.max);
  const points = g.points === null ? null : num(g.points);
  if (n === null || t === null || max === null || (g.points !== null && points === null) || !STATES.has(g.state)) return null;
  if (!Array.isArray(g.lines) || g.lines.length > MAX_LINES) return null;
  const lines = [];
  for (const l of g.lines) {
    const parts = l && KINDS.has(l.kind) ? cleanParts(l.parts) : null;
    if (!parts) return null;
    lines.push({ kind: l.kind, parts });
  }
  return { n, text: t, state: g.state, points, max, lines };
}

/**
 * Bericht eines Platzes prüfen und auf das erlaubte Format bringen; ungültig: null.
 * Titel und Platz setzt der Server selbst (aus der Prüfung), nicht der Browser.
 */
function cleanReport(r) {
  if (!r || typeof r !== 'object') return null;
  const points = num(r.points);
  const max = num(r.max);
  if (points === null || max === null || points > max) return null;
  const out = { points, max };
  if (r.grade !== undefined) {
    const grade = num(r.grade, 1, 6);
    if (grade === null) return null;
    out.grade = grade;
  }
  if (r.comment !== undefined) {
    const c = text(r.comment, MAX_COMMENT);
    if (c === null) return null;
    if (c.trim()) out.comment = c;
  }
  if (r.hunks !== undefined) {
    if (!Array.isArray(r.hunks) || r.hunks.length > MAX_HUNKS) return null;
    const hunks = [];
    let goals = 0;
    for (const h of r.hunks) {
      if (!h || typeof h !== 'object' || !Array.isArray(h.goals)) return null;
      const section = h.section === null ? null : text(h.section, 80);
      const hp = num(h.points);
      const hm = num(h.max);
      if ((h.section !== null && section === null) || hp === null || hm === null) return null;
      goals += h.goals.length;
      if (goals > MAX_GOALS) return null;
      const list = h.goals.map(cleanGoal);
      if (list.some((g) => g === null)) return null;
      hunks.push({ section, points: hp, max: hm, goals: list });
    }
    out.hunks = hunks;
  }
  return Buffer.byteLength(JSON.stringify(out)) <= MAX_REPORT_BYTES ? out : null;
}

module.exports = { cleanReport, MAX_REPORT_BYTES };
