import { describe, expect, it } from 'vitest';
import { FAULT_GOAL_PREFIX, evaluateTasks, parseExamKey, parseProject, readTasks } from '../core';
import { setLocale } from '../i18n';
import { cockpitExam, cockpitProfile, cockpitVariants } from './examCockpit';
import { buildExamSolution, randomExam } from './exam';
import { inLevel, levelFor, usedFeatures } from './features';

setLocale('de');

describe('Prüfung im Cockpit erstellen', () => {
  it('Fehlersuche: je Platz andere Fehler, ohne Hinweis im Ziel-Text', () => {
    const { variants, short } = cockpitVariants({ template: 'faults', title: 'FS', seats: 6, minutes: 30, code: 'ABCD12', seed: 4711, count: 5, hideHints: true });
    expect(short).toBeUndefined();
    expect(variants).toHaveLength(6);
    for (const v of variants) {
      expect(v.tasks.goals).toHaveLength(5);
      expect(v.tasks.goals.every((g) => g.id.startsWith(FAULT_GOAL_PREFIX) && /^Fehler \d von 5 behoben$/.test(g.text))).toBe(true);
      // Jeder Fehler ist im Startnetz wirklich offen.
      expect(evaluateTasks(v.topology, v.tasks).every((r) => !r.passed)).toBe(true);
    }
    expect(new Set(variants.map((v) => JSON.stringify(v.tasks.goals.map((g) => g.check)))).size).toBeGreaterThan(4);
  });

  it('Prüfungsdatei der Lernenden ohne Prüfbausteine und Fehlerliste; Schlüssel mit allem', async () => {
    const r = await cockpitExam({ template: 'faults', title: 'FS', seats: 3, minutes: 30, code: 'ABCD12', seed: 99, count: 4 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const learner = JSON.stringify(r.learner);
    expect(learner).not.toMatch(/"check"|"notes"|"solution"/);
    // Die Fehler («… statt …») stehen nur im Schlüssel.
    expect(learner).not.toContain(' statt ');
    expect(parseProject(learner).ok).toBe(true);
    const key = parseExamKey(JSON.stringify(r.key), readTasks);
    expect(key.ok).toBe(true);
    expect(JSON.stringify(r.key)).toContain(' statt ');
  });

  it('Aufbauen (M117): je Platz eine eigene Variante, leeres Startnetz', async () => {
    const r = await cockpitExam({ template: 'build', title: 'LB3', seats: 4, minutes: 80, code: 'ABCD12', seed: 1 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.variants.map((v) => v.id)).toEqual(['01', '02', '03', '04']);
    expect(r.variants.every((v) => v.topology.devices.length === 0)).toBe(true);
    expect(JSON.stringify(r.learner)).not.toMatch(/"check"/);
  });

  it('mehr als 60 Plätze: höchstens 60 Varianten (der Server verteilt sie reihum)', async () => {
    const r = await cockpitExam({ template: 'build', title: 'LB3', seats: 75, minutes: 80, code: 'ABCD12', seed: 1 });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.variants).toHaveLength(60);
    expect(cockpitVariants({ template: 'faults', title: 'FS', seats: 75, minutes: 30, code: 'ABCD12', seed: 4711, count: 3 }).variants).toHaveLength(60);
  });

  it('Funktionsprofil automatisch: das kleinste, mit dem sich die Musterlösung bauen lässt', () => {
    const level = cockpitProfile({ seed: 99 });
    const solution = buildExamSolution(randomExam(99, '1'));
    expect(level).toBe(levelFor(solution));
    expect(usedFeatures(solution).every((id) => inLevel(id, level))).toBe(true);
    if (level > 1) expect(usedFeatures(solution).every((id) => inLevel(id, (level - 1) as 1 | 2 | 3 | 4))).toBe(false);
  });

  it('«Alle dieselbe Aufgabe»: eine Variante für alle Plätze, bei beiden Vorlagen', () => {
    expect(cockpitVariants({ template: 'build', title: 'LB3', seats: 24, minutes: 80, code: 'ABCD12', seed: 9, same: true }).variants).toHaveLength(1);
    expect(cockpitVariants({ template: 'faults', title: 'FS', seats: 24, minutes: 30, code: 'ABCD12', seed: 4711, count: 3, same: true }).variants).toHaveLength(1);
    expect(cockpitVariants({ template: 'build', title: 'LB3', seats: 24, minutes: 80, code: 'ABCD12', seed: 9 }).variants).toHaveLength(24);
  });

  it('Startwert mit 128 Bit: wiederholbar, je Platz anders, und ganz anders als jede 32-Bit-Zahl', async () => {
    const seed = [0x12345678, 0x9abcdef0, 0x0fedcba9, 0x87654321];
    const a = cockpitVariants({ template: 'build', title: 'LB3', seats: 3, minutes: 80, code: 'ABCD12', seed });
    const b = cockpitVariants({ template: 'build', title: 'LB3', seats: 3, minutes: 80, code: 'ABCD12', seed: [...seed] });
    expect(JSON.stringify(a.variants)).toBe(JSON.stringify(b.variants));
    expect(new Set(a.variants.map((v) => JSON.stringify(v.tasks.goals))).size).toBe(3);
    // Nur ein Wort anders: andere Prüfung (der Zustand hängt von allen 128 Bit ab).
    expect(JSON.stringify(randomExam([...seed.slice(0, 3), 0x87654322]))).not.toBe(JSON.stringify(randomExam(seed)));
    const faults = await cockpitExam({ template: 'faults', title: 'FS', seats: 2, minutes: 30, code: 'ABCD12', seed, count: 3 });
    expect(faults.ok).toBe(true);
  });
});
