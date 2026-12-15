import { describe, expect, it } from 'vitest';
import { AI_FORMAT } from './aiExchange';
import { EXAM_FORMAT, fromExamExchange, toExamExchange } from './examExchange';
import { buildExam } from './exam';
import { evaluateTasks } from './tasks';

const variant = (title: string, ip: string) => ({
  title,
  start: {
    devices: [
      { name: 'PC1', type: 'pc', x: 100, y: 100, addresses: [{ port: 0, ip, mask: '255.255.255.0' }] },
      { name: 'PC2', type: 'pc', x: 400, y: 100, addresses: [{ port: 0, ip: ip.replace(/\.\d+$/, '.20'), mask: '255.255.255.0' }] },
      { name: 'SW1', type: 'switch' },
    ],
    links: [
      { a: 'PC1', b: 'SW1' },
      { a: 'PC2', b: 'SW1' },
    ],
  },
  goals: [{ text: 'PC1 erreicht PC2.', check: { type: 'ping', from: 'PC1', to: 'PC2' }, points: 4 }],
});

const exam = {
  format: EXAM_FORMAT,
  version: 1,
  title: 'M117 LB3',
  minutes: 45,
  grading: true,
  variants: [
    { id: 'A', ...variant('Variante A', '192.168.10.10') },
    { id: 'B', ...variant('Variante B', '192.168.20.10') },
  ],
};

describe('Prüfungs-Austauschformat', () => {
  it('liest eine ganze Prüfung mit mehreren Varianten ein', () => {
    const r = fromExamExchange(JSON.stringify(exam));
    expect(r.ok ? 'ok' : JSON.stringify(r)).toBe('ok');
    if (!r.ok) return;
    expect(r.title).toBe('M117 LB3');
    expect(r.minutes).toBe(45);
    expect(r.grading).toBe(true);
    expect(r.variants.map((v) => v.id)).toEqual(['A', 'B']);
    expect(r.variants[0]!.tasks.grading).toBe(true);
    expect(r.variants[1]!.topology.devices.map((d) => d.name)).toEqual(['PC1', 'PC2', 'SW1']);
    // Jede Variante läuft auf ihrem Netz.
    expect(evaluateTasks(r.variants[0]!.topology, r.variants[0]!.tasks).length).toBe(1);
  });

  it('nimmt eine einzelne KI-Aufgabe als Prüfung mit einer Variante an', () => {
    const single = { format: AI_FORMAT, version: 1, grading: true, ...variant('Einzelne Frage', '10.0.0.10') };
    const r = fromExamExchange(JSON.stringify(single));
    expect(r.ok ? 'ok' : JSON.stringify(r)).toBe('ok');
    if (!r.ok) return;
    expect(r.variants).toHaveLength(1);
    expect(r.variants[0]!.id).toBe('01');
    expect(r.title).toBe('Einzelne Frage');
  });

  it('Export und erneuter Import ergeben dieselben Varianten', () => {
    const first = fromExamExchange(JSON.stringify(exam));
    if (!first.ok) throw new Error(first.path);
    const again = fromExamExchange(JSON.stringify(toExamExchange({ title: first.title, minutes: first.minutes, grading: first.grading, variants: first.variants })));
    if (!again.ok) throw new Error(again.path);
    expect(again.title).toBe(first.title);
    expect(again.minutes).toBe(first.minutes);
    expect(again.variants.map((v) => v.id)).toEqual(first.variants.map((v) => v.id));
    expect(again.variants[0]!.topology.devices.map((d) => [d.name, d.interfaces[0]?.ip])).toEqual(first.variants[0]!.topology.devices.map((d) => [d.name, d.interfaces[0]?.ip]));
    expect(again.variants[1]!.tasks.goals).toEqual(first.variants[1]!.tasks.goals);
  });

  it('eine eingelesene Prüfung wird zu einer Prüfung mit Autokorrektur im Schlüssel', async () => {
    const r = fromExamExchange(JSON.stringify(exam));
    if (!r.ok) throw new Error(r.path);
    const built = await buildExam({ id: 'P-X', title: r.title, code: 'CODE42', totalLabel: 'Total', minutes: r.minutes ?? undefined, variants: r.variants.map((v) => ({ id: v.id, tasks: v.tasks, topology: v.topology })) });
    expect(built.key.variants.map((v) => v.id)).toEqual(['A', 'B']);
    // Die Autokorrektur (der Prüfbaustein) steckt im Schlüssel.
    expect(built.key.variants[0]!.tasks.goals[0]!.check.type).toBe('ping');
    // Die Prüfungsdatei trägt die Startnetze je Variante, aber nicht die Lösungen.
    expect(built.learner.tasks.exam?.variants?.length).toBe(2);
  });

  it('meldet Fehler mit Pfad bis zur Variante', () => {
    const bad = (patch: (s: typeof exam) => unknown) => {
      const r = fromExamExchange(JSON.stringify(patch(structuredClone(exam))));
      return r.ok ? 'ok' : r.path;
    };
    expect(bad((s) => ({ ...s, format: 'x' }))).toBe('format');
    expect(bad((s) => ({ ...s, version: 2 }))).toBe('version');
    expect(bad((s) => ({ ...s, title: '' }))).toBe('title');
    expect(bad((s) => ({ ...s, minutes: 9999 }))).toBe('minutes');
    expect(bad((s) => ({ ...s, variants: [] }))).toBe('variants');
    expect(bad((s) => ({ ...s, variants: [{ id: 'A', ...variant('A', '192.168.10.10') }, { id: 'A', ...variant('B', '192.168.20.10') }] }))).toBe('variants[1].id');
    // Fehler in einer Variante wird mit Variantenpfad gemeldet.
    expect(bad((s) => ((s.variants[1]!.goals = []), s))).toBe('variants[1].goals');
    expect(bad((s) => ((s.variants[0]!.start.devices[0]!.type = 'nixgerät' as never), s))).toBe('variants[0].start.devices[0].type');
  });
});
