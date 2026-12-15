import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseProject } from '../io/project';
import { serializeProject } from '../io/project';
import { buildExam, parseExamKey, serializeExamKey } from './exam';
import { readTasks } from './tasks';
import { backupFilename, correctionsBySeat, checkedCount, correctedScore, openChecks, reviewCheck, similarDevice, parseBundle, parseNameList, serializeBundle, parseCorrections, reviewCsv, reviewSubmission, serializeCorrections, similarPairs } from './review';

const file = (name: string) => readFileSync(join(__dirname, '../../../docs/aufgaben', name), 'utf8');
const start = file('zwei-subnetze.json');
const solution = file('zwei-subnetze-loesung.json');
const parsed = parseProject(start);
const tasks = parsed.ok ? parsed.tasks! : null;

describe('Abgaben auswerten', () => {
  it('prüft Abgaben gegen die Aufgabe und überspringt selbst ausgelöste Ziele', () => {
    const good = reviewSubmission('anna.json', solution, tasks);
    const empty = reviewSubmission('ben.json', start, tasks);
    expect(good).toMatchObject({ ok: true, passed: 8, assessable: 8 });
    expect(empty).toMatchObject({ ok: true, passed: 0, assessable: 8 });
    expect(good.ok && good.marks.at(-1)).toEqual({ id: 'selbst-gepingt', passed: false, skipped: true });
  });

  it('nimmt ohne geladene Aufgabe die aus der Datei', () => {
    expect(reviewSubmission('anna.json', solution, null)).toMatchObject({ ok: true, ownTasks: true, passed: 8 });
  });

  it('meldet kaputte Dateien und solche ohne Aufgabe', () => {
    expect(reviewSubmission('x.json', '{kaputt', tasks)).toMatchObject({ ok: false, error: { code: 'invalidJson' } });
    const plain = readFileSync(join(__dirname, '../../../docs/beispiele/zwei-subnetze.json'), 'utf8');
    expect(reviewSubmission('y.json', plain, null)).toMatchObject({ ok: false, error: { code: 'noTasks' } });
  });

  it('erzeugt eine CSV-Tabelle für Excel', () => {
    const reviews = [reviewSubmission('anna.json', solution, tasks), reviewSubmission('x.json', '{', tasks)];
    const csv = reviewCsv(tasks!, reviews, { file: 'Datei', score: 'Punkte', error: 'Fehler' });
    const lines = csv.trim().split('\r\n');
    expect(lines[0]).toMatch(/^"Datei";"Punkte";"PC 1 ist mit Router 1 verkabelt\."/);
    expect(lines[1]).toBe('"anna.json";"8/8";1;1;1;1;1;1;1;1;–;""');
    expect(lines[2]).toBe('"x.json";"Fehler"');
  });

  it('CSV: mit Benotung steht eine leere Spalte «SNName» direkt vor der Note', () => {
    const graded = { ...tasks!, grading: true };
    const reviews = [reviewSubmission('anna.json', solution, graded)];
    const csv = reviewCsv(graded, reviews, { file: 'Datei', score: 'Ziele', error: 'Fehler', points: 'Punkte', grade: 'Note', name: 'SNName' });
    const [header, row] = csv.trim().split('\r\n');
    expect(header).toContain('"Punkte";"SNName";"Note"');
    // Nach Total (Punkte/Max) eine leere Namenszelle, dann die Note.
    expect(row).toMatch(/;"";"\d/);
  });

  it('CSV: Formeln in Dateinamen und Bemerkungen werden entschärft', () => {
    const reviews = [reviewSubmission('=HYPERLINK("http://x.example")', solution, tasks)];
    const csv = reviewCsv(tasks!, reviews, { file: 'Datei', score: 'Punkte', error: 'Fehler' }, { '=HYPERLINK("http://x.example")': { comment: '+1 gut' } });
    const line = csv.trim().split('\r\n')[1]!;
    expect(line.startsWith(`"'=HYPERLINK(""http://x.example"")"`)).toBe(true);
    expect(line.endsWith(`"'+1 gut"`)).toBe(true);
  });

  it('Prüfung: wertet mit dem Schlüssel aus, erkennt fremde Prüfungen, Nachkorrektur und Ähnlichkeit', async () => {
    const solved = parseProject(solution);
    if (!solved.ok || !tasks) throw new Error('Testdaten');
    const goals = [...tasks.goals.filter((g) => g.check.type !== 'packetSeen'), { id: 'lp', text: 'Darstellung', check: { type: 'manual' as const }, points: 2 }];
    const exam = await buildExam({ id: 'P-R', title: 'Test', code: 'CODE42', totalLabel: 'Total', variants: [{ id: '1', tasks: { ...tasks, grading: true, goals }, topology: parsed.ok ? parsed.topology : solved.topology }] });
    const key = parseExamKey(serializeExamKey(exam.key), readTasks);
    if (!key.ok) throw new Error('Schlüssel');
    // Abgabe: die Lösung, gespeichert mit der Aufgabe aus der Prüfungsdatei.
    const submission = serializeProject(solved.topology, exam.learner.tasks);
    const r = reviewSubmission('anna.json', submission, null, key.key);
    expect(r).toMatchObject({ ok: true, variant: '1', passed: 8, points: 8, maxPoints: 10 });
    if (!r.ok) return;
    expect(correctedScore(r, { points: { lp: 2 } })).toEqual({ points: 10, max: 10, grade: 6 });
    expect(reviewSubmission('x.json', solution, null, key.key)).toMatchObject({ ok: false, error: { code: 'otherExam' } });
    // Zwei identische Abgaben fallen auf, eine selbst gebaute nicht.
    const copy = reviewSubmission('ben.json', submission, null, key.key);
    expect(similarPairs([r, copy])).toEqual([{ a: 'anna.json', b: 'ben.json', score: 1 }]);
    const moved = JSON.parse(submission);
    for (const d of moved.topology.devices) d.position.x += 37;
    expect(similarPairs([r, reviewSubmission('cem.json', JSON.stringify(moved), null, key.key)])).toEqual([]);
    // Korrekturdatei hin und zurück.
    const corrections = { 'anna.json': { points: { lp: 2 }, notes: { lp: 'sauber' }, comment: 'Gut gemacht' } };
    expect(parseCorrections(serializeCorrections('P-R', corrections))).toEqual(corrections);
  });
});

describe('Bitte prüfen (unsichere Automatik)', () => {
  it('Gerät mit Tippfehler im Namen: zugeordnet, die übrigen Ziele zählen (mit Hinweis)', () => {
    const data = JSON.parse(solution);
    data.topology.devices.find((d: { name: string }) => d.name === 'PC 1').name = 'pc-1';
    const r = reviewSubmission('dana.json', JSON.stringify(data), tasks);
    if (!r.ok) throw new Error('Abgabe');
    expect(r.renamed).toEqual([{ from: 'pc-1', to: 'PC 1' }]);
    expect(r.marks.find((m) => m.id === 'kabel-pc1')).toMatchObject({ passed: true, assumed: 'pc-1 → PC 1' });
    // Ziele, die PC 1 nicht betreffen, ohne Hinweis.
    expect(r.marks.find((m) => m.id === 'kabel-pc2')).not.toHaveProperty('assumed');
    expect(r.passed).toBe(8);
    expect(openChecks(r)).toEqual([]);
  });

  it('falscher Name kostet nur das Benennungsziel (Wunsch Mark 14.12.)', () => {
    const own = { ...tasks!, goals: [{ id: 'name-pc1', text: 'PC 1 vorhanden', points: 1, check: { type: 'device' as const, names: ['PC 1'], deviceType: 'pc' as const } }, ...tasks!.goals] };
    const data = JSON.parse(solution);
    data.topology.devices.find((d: { name: string }) => d.name === 'PC 1').name = 'WS-BE-07';
    const r = reviewSubmission('emil.json', JSON.stringify(data), own);
    if (!r.ok) throw new Error('Abgabe');
    expect(r.marks.find((m) => m.id === 'name-pc1')).toMatchObject({ passed: false });
    for (const id of ['kabel-pc1', 'netz-pc1', 'gw-pc1', 'ping']) expect(r.marks.find((m) => m.id === id)).toMatchObject({ passed: true, assumed: 'WS-BE-07 → PC 1' });
    expect(r.points).toBe(r.maxPoints - 1);
  });

  it('beide PCs umbenannt: Zuordnung nach dem verlangten Netz, nicht nach der Reihenfolge', () => {
    const data = JSON.parse(solution);
    data.topology.devices.find((d: { name: string }) => d.name === 'PC 1').name = 'B';
    data.topology.devices.find((d: { name: string }) => d.name === 'PC 2').name = 'A';
    const r = reviewSubmission('fio.json', JSON.stringify(data), tasks);
    if (!r.ok) throw new Error('Abgabe');
    expect(r.renamed).toEqual(expect.arrayContaining([{ from: 'B', to: 'PC 1' }, { from: 'A', to: 'PC 2' }]));
    expect(r.passed).toBe(8);
  });

  it('unklar (zwei gleich gute Kandidaten): keine Zuordnung, das Ziel bleibt offen', () => {
    const data = JSON.parse(solution);
    const pc1 = data.topology.devices.find((d: { name: string }) => d.name === 'PC 1');
    pc1.name = 'X';
    data.topology.devices.push({ ...structuredClone(pc1), id: 'd9', name: 'Y', position: { x: 900, y: 900 }, interfaces: pc1.interfaces.map((i: { ip?: string }) => ({ ...i, mac: '02:00:00:00:09:00', ip: '192.168.1.11' })) });
    data.topology.nextId = 10;
    const r = reviewSubmission('gil.json', JSON.stringify(data), tasks);
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    expect(r.renamed).toBeUndefined();
    expect(r.marks.find((m) => m.id === 'netz-pc1')).toMatchObject({ passed: false });
  });

  it('ähnliche Namen: nur eindeutige Treffer, kurze Namen nur mit Schreibweise', () => {
    const p = parseProject(solution);
    if (!p.ok) throw new Error('Testdaten');
    expect(similarDevice(p.topology, 'pc1')?.name).toBe('PC 1');
    expect(similarDevice(p.topology, 'Ruter 1')?.name).toBe('Router 1');
    expect(similarDevice(p.topology, 'PC 3')).toBeUndefined();
    expect(similarDevice(p.topology, 'PC 1')).toBeUndefined();
  });

  it('Antworten: Freitext-Abweichung prüfen, Auswahl und leere Antwort sind sicher, «manual» immer', () => {
    const p = parseProject(solution);
    if (!p.ok) throw new Error('Testdaten');
    const text = { id: 'f', text: 'Wozu dient ARP?', check: { type: 'answer' as const, accept: ['Adressauflösung'] } };
    const choice = { id: 'c', text: 'Welche Schicht?', check: { type: 'answer' as const, kind: 'choice' as const, options: ['2', '3'], accept: ['3'] } };
    const wrong = { id: 'f', passed: false, reason: { code: 'answerWrong' } };
    expect(reviewCheck(p.topology, text, wrong, { f: 'MAC zur IP finden' })).toMatchObject({ code: 'answerDiffers', params: { answer: 'MAC zur IP finden' } });
    expect(reviewCheck(p.topology, text, { id: 'f', passed: false }, {})).toBeUndefined();
    expect(reviewCheck(p.topology, choice, { ...wrong, id: 'c' }, { c: '2' })).toBeUndefined();
    expect(reviewCheck(p.topology, { ...text, check: { type: 'answer' as const } }, wrong, { f: 'x' })).toMatchObject({ code: 'answerUnchecked' });
    expect(reviewCheck(p.topology, { id: 'm', text: 'Darstellung', check: { type: 'manual' as const } }, { id: 'm', passed: false, manual: true }, {})).toEqual({ code: 'manual' });
  });
});

describe('Abgaben einer Server-Prüfung', () => {
  it('Sammeldatei hin und zurück, je Platz eine Abgabe, Schlüssel dabei', () => {
    const key = JSON.stringify({ meta: { format: 'netzwerk-simulator-pruefungsschluessel' }, key: { id: 'x' } });
    const text = serializeBundle({ title: 'T', key, submissions: [{ seat: '01', updated: 1, project: JSON.parse(solution) }, { seat: '02', updated: 2, project: JSON.parse(start) }] });
    const b = parseBundle(text, 'Platz')!;
    expect(b.title).toBe('T');
    expect(JSON.parse(b.key!)).toEqual(JSON.parse(key));
    expect(b.files.map((f) => f.name)).toEqual(['Platz 01', 'Platz 02']);
    expect(reviewSubmission(b.files[0]!.name, b.files[0]!.text, tasks)).toMatchObject({ ok: true, passed: 8 });
    expect(parseBundle('{"meta":{"format":"anders"}}', 'Platz')).toBeNull();
  });

  it('Sicherung: Angaben zur Prüfung und Korrektur je Platz hin und zurück, unabhängig von der Sprache', () => {
    const key = JSON.stringify({ meta: { format: 'netzwerk-simulator-pruefungsschluessel' }, key: { id: 'x' } });
    const first = parseBundle(serializeBundle({ title: 'T', label: 'INF22a LB3', key, submissions: [{ seat: '01', updated: 1, project: JSON.parse(solution) }, { seat: '02', updated: 2, project: JSON.parse(start) }], exam: { minutes: 80, started: 5, seats: [{ id: '01', submitted: 9, extra: 15 }] } }), 'Platz')!;
    expect(first.label).toBe('INF22a LB3');
    expect(first.exam).toMatchObject({ minutes: 80, started: 5, seats: [{ id: '01', submitted: 9, extra: 15 }] });
    expect(first.corrections).toEqual({});
    // Korrektur in der Auswertung (Dateiname «Platz 02») → je Platz gesichert → auf Englisch («Seat 02») gelesen.
    const corrections = correctionsBySeat({ 'Platz 02': { points: { a: 1 }, comment: 'gut' }, 'Platz 01': {} }, first.files);
    expect(corrections).toEqual({ '02': { points: { a: 1 }, comment: 'gut' } });
    const again = parseBundle(serializeBundle({ ...first.raw, corrections }), 'Seat')!;
    expect(again.corrections).toEqual({ 'Seat 02': { points: { a: 1 }, comment: 'gut' } });
    expect(again.files.map((f) => f.name)).toEqual(['Seat 01', 'Seat 02']);
    // Ungültige Plätze und Werte fallen weg.
    const bad = parseBundle(JSON.stringify({ meta: { format: 'netzwerk-simulator-abgaben' }, submissions: [{ seat: '../x', project: {} }], corrections: { '../x': { points: { a: -1 } } }, exam: { minutes: 'x', seats: [{ id: '<b>' }] } }), 'P')!;
    expect(bad.files).toEqual([]);
    expect(bad.corrections).toEqual({});
    expect(bad.exam).toEqual({ seats: [] });
  });

  it('Sicherung: Gruppe (Klasse) und Zeitfaktor je Platz bleiben erhalten', () => {
    const text = serializeBundle({ title: 'T', key: null, submissions: [{ seat: 'A01', updated: 1, project: JSON.parse(start) }], exam: { seats: [{ id: 'A01', group: 'ICT1b', factor: 1.5, extra: 10 }, { id: 'A02', group: ' ', factor: 9 }] } });
    const b = parseBundle(text, 'Platz')!;
    expect(b.exam?.seats).toEqual([
      { id: 'A01', submitted: null, extra: 10, group: 'ICT1b', factor: 1.5 },
      { id: 'A02', submitted: null, extra: 0 },
    ]);
  });

  it('Archiv: Zeitpunkt und freigegebene Resultate bleiben erhalten, ungültige fallen weg', () => {
    const text = serializeBundle({ title: 'T', key: null, submissions: [{ seat: '01', updated: 1, project: JSON.parse(start) }], exam: { archived: 7, results: { released: 5, seats: ['01', '../x'] } } });
    expect(parseBundle(text, 'Platz')!.exam).toEqual({ archived: 7, results: { released: 5, seats: ['01'] } });
    const bad = parseBundle(JSON.stringify({ meta: { format: 'netzwerk-simulator-abgaben' }, submissions: [], exam: { archived: 'x', results: { released: 'y', seats: [] } } }), 'P')!;
    expect(bad.exam).toEqual({});
    expect(backupFilename('LB3', new Date(2026, 11, 14), '_Archiv')).toBe('LB3_2026-12-14_Archiv.json');
  });

  it('Dateiname «Prüfungsname_Datum»', () => {
    const d = new Date(2026, 10, 30);
    expect(backupFilename('INF22a LB3 Übung', d)).toBe('INF22a-LB3-Uebung_2026-11-30.json');
    expect(backupFilename('', d, '_Auswertung', 'csv')).toBe('Pruefung_2026-11-30_Auswertung.csv');
    expect(backupFilename('../../etc', d)).toBe('etc_2026-11-30.json');
  });

  it('Namensliste: verschiedene Schreibweisen', () => {
    const names = parseNameList('07 Anna Muster\n08; Ben Beispiel\nPlatz 09: Cleo\n\n');
    expect(names.get('07')).toBe('Anna Muster');
    expect(names.get('08')).toBe('Ben Beispiel');
    expect(names.get('09')).toBe('Cleo');
  });
});
