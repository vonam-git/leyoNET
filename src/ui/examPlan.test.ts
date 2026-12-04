import { describe, expect, it } from 'vitest';
import { defaultPlan, factorLabel, fromLocalInput, nextGroup, planBody, planProblem, toLocalInput, totalSeats, workMinutes } from './examPlan';

describe('Ablauf einer Server-Prüfung', () => {
  const now = new Date(2026, 11, 4, 9, 30).getTime();

  it('rechnet Ortszeit-Felder hin und zurück', () => {
    expect(toLocalInput(now)).toBe('2026-12-04T09:30');
    expect(fromLocalInput('2026-12-04T09:30')).toBe(now);
    expect(fromLocalInput('morgen')).toBeNull();
  });

  it('schlägt ein Fenster ab der nächsten vollen Stunde für eine Woche vor', () => {
    const plan = defaultPlan(now);
    expect(plan.mode).toBe('together');
    expect(plan.opensAt).toBe('2026-12-04T10:00');
    expect(plan.closesAt).toBe('2026-12-11T10:00');
  });

  it('Arbeitszeit mit Faktor und Nachteilsausgleich in Minuten', () => {
    expect(workMinutes(60, 1.5)).toBe(90);
    expect(workMinutes(45, 1.5, 10)).toBe(78);
    expect(workMinutes(0, 1.5, 10)).toBe(0);
  });

  it('drei Klassen zu 25 Plätzen ergeben 75 Plätze', () => {
    let groups = [nextGroup([], (n) => `Klasse ${n}`)];
    groups = [...groups, nextGroup(groups, (n) => `Klasse ${n}`), nextGroup(groups, (n) => `Klasse ${n}`)];
    const plan = { ...defaultPlan(now), groups };
    expect(totalSeats(plan, 20)).toBe(75);
    expect(planBody(plan, 20)).toEqual({ mode: 'together', groups: groups.map((g) => ({ name: g.name, seats: 25, factor: 1 })) });
  });

  it('meldet das erste Problem', () => {
    const plan = defaultPlan(now);
    expect(planProblem(plan, 20, 45, now)).toBeNull();
    expect(planProblem(plan, 20, 0, now)).toBe('minutes');
    expect(planProblem({ ...plan, mode: 'window' }, 20, 0, now)).toBeNull();
    expect(planProblem({ ...plan, groups: [{ name: ' ', seats: 3, factor: 1 }] }, 20, 45, now)).toBe('groupName');
    expect(planProblem({ ...plan, groups: [{ name: 'ICT', seats: 3, factor: 0.5 }] }, 20, 45, now)).toBe('factor');
    expect(planProblem({ ...plan, groups: [{ name: 'A', seats: 150, factor: 1 }, { name: 'B', seats: 60, factor: 1 }] }, 20, 45, now)).toBe('seats');
    expect(planProblem({ ...plan, mode: 'window', closesAt: plan.opensAt }, 20, 45, now)).toBe('window');
    expect(planProblem({ ...plan, mode: 'window', closesAt: '2027-06-01T08:00' }, 20, 45, now)).toBe('windowLong');
  });

  it('schickt das Zeitfenster nur im Zeitfenster-Modus mit', () => {
    const plan = { ...defaultPlan(now), mode: 'window' as const };
    const body = planBody(plan, 12);
    expect(body.seats).toBe(12);
    expect(body.opensAt).toBe(fromLocalInput(plan.opensAt));
    expect(factorLabel(1.5)).toBe('×1.5');
    expect(factorLabel(1)).toBe('');
  });
});

describe('Fehlermeldungen der Prüfungsverwaltung', () => {
  const t = (key: string, p?: Record<string, string | number>) => (p ? `${key}:${JSON.stringify(p)}` : key);
  it('bekannte Codes, alter Server und unbekannte Codes', async () => {
    const { examErrorText } = await import('./examPlan');
    expect(examErrorText({ code: 'badWindow' }, t)).toBe('admin.exams.error.badWindow');
    expect(examErrorText({ code: 'notFound' }, t)).toBe('admin.exams.error.notFound');
    expect(examErrorText({ code: 'storageFull' }, t)).toBe('admin.exams.error.otherCode:{"code":"storageFull"}');
    expect(examErrorText({ code: '<b>' }, t)).toBe('admin.exams.error.other');
    expect(examErrorText(new Error('variants'), t)).toBe('admin.exams.error.otherCode:{"code":"variants"}');
    expect(examErrorText(new Error('a long sentence with spaces'), t)).toBe('admin.exams.error.other');
    expect(examErrorText(null, t)).toBe('admin.exams.error.other');
  });
});
