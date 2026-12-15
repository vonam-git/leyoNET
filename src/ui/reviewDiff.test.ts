import { beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../i18n';
import type { SubmissionReview, Topology } from '../core';
import { learnerReport, reviewDiff } from './reviewDiff';

type Ok = Extract<SubmissionReview, { ok: true }>;

const review: Ok = {
  ok: true,
  name: 'Platz A1.json',
  tasks: {
    title: 'Test',
    goals: [
      { id: 'g1', text: 'PC1 hat das Gateway 192.168.1.1.', check: { type: 'gateway', device: 'PC1', gateway: '192.168.1.1' }, section: 'Teil A', points: 2 },
      { id: 'g2', text: 'Ping PC1 → Server.', check: { type: 'ping', from: 'PC1', to: 'Server' }, section: 'Teil A' },
      { id: 'g3', text: 'Welches Netz hat das Büro?', check: { type: 'answer', accept: ['192.168.1.0/24', '192.168.1.0 /24'] }, section: 'Teil B' },
      { id: 'g4', text: 'Wie viele Hosts?', check: { type: 'answer', accept: ['254'] }, section: 'Teil B' },
    ],
  } as Ok['tasks'],
  marks: [
    { id: 'g1', passed: false, reason: { code: 'wrongGateway', params: { name: 'PC1', actual: '192.168.1.254', expected: '192.168.1.1' } } },
    { id: 'g2', passed: true },
    { id: 'g3', passed: false, reason: { code: 'answerWrong', params: { answer: '10.0.0.0/8' } } },
    { id: 'g4', passed: true },
  ],
  passed: 2,
  assessable: 4,
  ownTasks: false,
  points: 2,
  maxPoints: 5,
  topology: {} as Topology,
  answers: { g3: '10.0.0.0/8', g4: '254' },
};

const text = (parts: { text: string }[]) => parts.map((p) => p.text).join('');

// Die Texte sind deutsch; auf einem Rechner mit englischer Systemsprache (z.B. CI) sonst englisch.
beforeEach(() => setLocale('de'));

describe('Vergleich «abgegeben – erwartet»', () => {
  it('gliedert nach Teilen und zählt die Punkte je Teil', () => {
    const hunks = reviewDiff(review);
    expect(hunks.map((h) => [h.section, h.points, h.max])).toEqual([
      ['Teil A', 1, 3],
      ['Teil B', 1, 2],
    ]);
    expect(hunks[0]!.goals.map((g) => [g.n, g.state])).toEqual([
      [1, 'failed'],
      [2, 'ok'],
    ]);
  });

  it('zeigt abweichende Werte als − und + mit markiertem Wert', () => {
    const [gateway] = reviewDiff(review)[0]!.goals;
    expect(gateway!.lines.map((l) => l.kind)).toEqual(['del', 'add']);
    expect(text(gateway!.lines[0]!.parts)).toBe('abgegeben: PC1: 192.168.1.254');
    expect(gateway!.lines[0]!.parts.filter((p) => p.hi).map((p) => p.text)).toEqual(['192.168.1.254']);
    expect(text(gateway!.lines[1]!.parts)).toBe('erwartet: PC1: 192.168.1.1');
  });

  it('stellt Antworten der Lösung gegenüber, richtige als Kontext', () => {
    const [wrong, right] = reviewDiff(review)[1]!.goals;
    expect(text(wrong!.lines[0]!.parts)).toBe('abgegeben: «10.0.0.0/8»');
    expect(text(wrong!.lines[1]!.parts)).toBe('erwartet: «192.168.1.0/24» oder «192.168.1.0 /24»');
    expect(right!.lines).toEqual([{ kind: 'same', parts: [{ text: 'abgegeben: ' }, { text: '«254»' }] }]);
  });

  it('nimmt die Nachkorrektur auf', () => {
    const hunks = reviewDiff(review, { points: { g1: 1 }, notes: { g1: 'Tippfehler' } });
    const gateway = hunks[0]!.goals[0]!;
    expect(gateway.state).toBe('partial');
    expect(hunks[0]!.points).toBe(2);
    expect(gateway.lines.filter((l) => l.kind === 'note').map((l) => text(l.parts))).toEqual(['Eigene Punkte: 1', 'Bemerkung: Tippfehler']);
  });

  it('kürzt sehr lange Antworten', () => {
    const long = { ...review, answers: { g3: 'x'.repeat(5000) } };
    const line = reviewDiff(long)[1]!.goals[0]!.lines[0]!;
    expect(text(line.parts).length).toBeLessThan(330);
  });

  it('Bericht für die Lernenden: Punkte, Note, Bemerkung, ohne «bitte prüfen» und auf Wunsch ohne Vergleich', () => {
    const checked: Ok = { ...review, tasks: { ...review.tasks, grading: true }, marks: review.marks.map((m) => (m.id === 'g3' && !m.skipped ? { ...m, check: { code: 'answerDiffers' as const } } : m)) };
    const full = learnerReport(checked, { comment: '  Gut gemacht.  ' }, true);
    expect(full.points).toBe(2);
    expect(full.max).toBe(5);
    expect(full.grade).toBeGreaterThanOrEqual(1);
    expect(full.comment).toBe('Gut gemacht.');
    const notes = full.hunks!.flatMap((h) => h.goals.flatMap((g) => g.lines.filter((l) => l.kind === 'note').map((l) => text(l.parts))));
    expect(notes.some((n) => n.startsWith('Bitte prüfen'))).toBe(false);
    expect(reviewDiff(checked).flatMap((h) => h.goals.flatMap((g) => g.lines.filter((l) => l.kind === 'note').map((l) => text(l.parts)))).some((n) => n.startsWith('Bitte prüfen'))).toBe(true);
    const plain = learnerReport(checked, undefined, false);
    expect(plain.comment).toBeUndefined();
    // Ohne Vergleich trotzdem die ganze Bewertung je Ziel, aber keine erwarteten Werte (Lösung).
    expect(plain.hunks!.flatMap((h) => h.goals).length).toBe(full.hunks!.flatMap((h) => h.goals).length);
    expect(plain.hunks!.flatMap((h) => h.goals.map((g) => g.points))).toEqual(full.hunks!.flatMap((h) => h.goals.map((g) => g.points)));
    expect(plain.hunks!.flatMap((h) => h.goals.flatMap((g) => g.lines.filter((l) => l.kind === 'add')))).toEqual([]);
    expect(full.hunks!.flatMap((h) => h.goals.flatMap((g) => g.lines.filter((l) => l.kind === 'add'))).length).toBeGreaterThan(0);
    expect(JSON.stringify(plain)).not.toMatch(/erwartet/i);
  });
});
