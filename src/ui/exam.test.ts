import { describe, expect, it } from 'vitest';
import { emptyTopology, evaluateTasks, parseProject, scoreOf, serializeProject, swissGrade } from '../core';
import { setLocale } from '../i18n';
import { HOLZER } from './catalogM117';
import { EXAM_POINTS, buildExamSolution, buildExamTasks, checkExamSpec, examDescription, examSheetsHtml, randomExam, siteCode, siteFacts, workstationName, type ExamSpec } from './exam';

const SPECS: ExamSpec[] = [HOLZER, ...[1, 2, 3, 4].map((seed) => randomExam(seed, String(seed)))];

setLocale('de');

describe('Prüfungen «Firmennetz mit drei Standorten»', () => {
  for (const spec of SPECS) {
    it(`Variante ${spec.id} (${spec.company}): Vorgabe gültig, Musterlösung erreicht ${EXAM_POINTS.total} Punkte`, () => {
      expect(checkExamSpec(spec)).toBeNull();
      const tasks = buildExamTasks(spec);
      expect(tasks.goals.reduce((s, g) => s + (g.points ?? 1), 0)).toBe(EXAM_POINTS.total);
      const solution = buildExamSolution(spec);
      const results = evaluateTasks(solution, tasks);
      const failed = results.filter((r) => !r.passed).map((r) => `${r.id}: ${JSON.stringify(r.reason)}`);
      expect(failed).toEqual([]);
      expect(scoreOf(tasks, results)).toEqual({ points: EXAM_POINTS.total, max: EXAM_POINTS.total });
      // Projektdatei mit Aufgabe lässt sich wieder öffnen.
      const reopened = parseProject(serializeProject(solution, tasks));
      expect(reopened.ok && reopened.tasks?.goals.length).toBe(tasks.goals.length);
    });
  }

  it('leere Abgabe gibt 0 Punkte und Note 1', () => {
    const tasks = buildExamTasks(SPECS[0]!);
    const score = scoreOf(tasks, evaluateTasks(emptyTopology(), tasks));
    expect(score.points).toBe(0);
    expect(swissGrade(score.points, score.max)).toBe(1);
  });

  it('Teilleistung: falsche Farbe und fehlender DNS-Eintrag kosten Punkte, falsche Router-Adresse nur einmal', () => {
    const spec = randomExam(11, 'T');
    const tasks = buildExamTasks(spec);
    let solution = buildExamSolution({ ...spec, sites: [spec.sites[0], spec.sites[1], { ...spec.sites[2], color: 'gray' }] });
    const name = siteFacts(spec.sites[1]).serverName;
    const server = solution.devices.find((d) => d.name === name)!;
    solution = { ...solution, devices: solution.devices.map((d) => (d.id === server.id ? { ...d, dnsServer: { records: [] } } : d)) };
    const results = evaluateTasks(solution, tasks);
    expect(results.filter((r) => !r.passed).map((r) => r.id)).toEqual(['s3-area', 'd-dns-2', 'd-http-2']);
    const score = scoreOf(tasks, results);
    // Falsche Farbe: Netz stimmt, darum die Hälfte der 4 Punkte des Bereichs.
    expect(score.points).toBe(EXAM_POINTS.total - 2 - 1 - 1);
    expect(swissGrade(score.points, EXAM_POINTS.total)).toBe(5.8);
  });

  it('Transitnetze: Aufgabe und Lernziele nennen nur Netz und Anschluss, die Hostadressen rechnen die Lernenden selbst', () => {
    const spec = randomExam(21, 'H');
    const text = [examDescription(spec), ...buildExamTasks(spec).goals.map((g) => g.text)].join('\n');
    for (const net of spec.transfers) {
      const [ip] = net.split('/');
      const parts = ip!.split('.').map(Number);
      const host = (n: number) => [...parts.slice(0, 3), parts[3]! + n].join('.');
      expect(text).toContain(net);
      expect(text).not.toContain(host(1) + '/');
      expect(text).not.toContain(host(2) + '/');
      expect(text).not.toMatch(new RegExp(`${host(1).replace(/\./g, '\\.')}(?!\\d)`));
    }
    expect(text).toContain('kleinste Hostadresse');
  });

  it('Auftrag: Standorte mit Bereichsfarbe, Transitnetze als Liste, Routing-Hinweis, Vertiefung Intranet und DNS am Schluss', () => {
    const spec = randomExam(21, 'H');
    const text = examDescription(spec);
    for (const site of spec.sites) expect(text).toContain(`[[color:${site.color}]]`);
    // Jede Transitnetz-Zeile ist ein eigener Listenpunkt.
    for (const net of spec.transfers) expect(text).toMatch(new RegExp(`^• ${net.replace(/\./g, '\\.')}:`, 'm'));
    expect(text).toContain('automatische Routing');
    expect(text).toContain('DHCP- und DNS-Server');
    expect(text).toContain(`Server «SRV_${spec.sites[0].name}»`);
    expect(text).toContain('Server SRV_Standort');
    expect(text).toContain('Anschluss eth0 (ins LAN) mit der kleinsten Adresse im Netz');
    const deeper = text.indexOf('Vertiefung');
    expect(deeper).toBeGreaterThan(text.indexOf('**Auftrag**'));
    expect(text.indexOf(spec.intranet.domain)).toBeGreaterThan(deeper);
  });

  it('Transitnetze: vertauschte Anschlüsse kosten nichts, falsch verbundene Router schon', () => {
    const spec = randomExam(13, 'T');
    const tasks = buildExamTasks(spec);
    const solution = buildExamSolution(spec);
    const router = solution.devices.find((d) => d.name === siteFacts(spec.sites[0]).routerName)!;
    // eth1 und eth2 am Hauptsitz vertauschen: Adressen und Kabel wechseln den Anschluss.
    const swap = (port: number) => (port === 1 ? 2 : port === 2 ? 1 : port);
    const swapped = {
      ...solution,
      devices: solution.devices.map((d) => (d.id === router.id ? { ...d, interfaces: d.interfaces.map((x, i) => ({ ...x, ip: d.interfaces[swap(i)]!.ip, mask: d.interfaces[swap(i)]!.mask })) } : d)),
      cables: solution.cables.map((c) => ({
        ...c,
        a: c.a.device === router.id ? { ...c.a, iface: swap(c.a.iface) } : c.a,
        b: c.b.device === router.id ? { ...c.b, iface: swap(c.b.iface) } : c.b,
      })),
    };
    const ok = evaluateTasks(swapped, tasks);
    expect(ok.filter((r) => !r.passed).map((r) => r.id)).toEqual([]);
    // Nur die Kabel vertauschen (Adressen bleiben): jetzt passen Adresse und Leitung nicht zusammen.
    const crossed = { ...solution, cables: swapped.cables };
    const bad = evaluateTasks(crossed, tasks).filter((r) => !r.passed).map((r) => r.id);
    expect(bad).toContain('t1-link');
    expect(bad).toContain('t2-link');
    expect(tasks.goals.filter((g) => g.section === 'Transitnetze').reduce((s, g) => s + (g.points ?? 1), 0)).toBe(EXAM_POINTS.transit);
  });

  it('Folgefehler: Router mit falscher Adresse, Server und DHCP zeigen konsequent darauf', () => {
    const spec = randomExam(12, 'T');
    const tasks = buildExamTasks(spec);
    const f = siteFacts(spec.sites[0]);
    // Router .2 statt .1, Gateway von Server und DHCP ebenfalls .2: nur die Router-Adresse ist falsch.
    const wrong = f.router.replace(/\d+$/, (x) => String(Number(x) + 1));
    const json = JSON.stringify(buildExamSolution(spec)).split(`"${f.router}"`).join(`"${wrong}"`);
    const results = evaluateTasks(JSON.parse(json), tasks);
    expect(results.filter((r) => !r.passed).map((r) => r.id)).toEqual(['s1-router-ip']);
  });

  it('Varianten unterscheiden sich in Netzen, Präfixen und Namen', () => {
    const prefixes = new Set(SPECS.flatMap((s) => s.sites.map((x) => siteFacts(x).prefix)));
    expect(prefixes.size).toBeGreaterThanOrEqual(6);
    expect(new Set(SPECS.map((s) => s.sites[0].network)).size).toBe(5);
  });

  it('zufällige Varianten sind gültig, wiederholbar und lösbar', () => {
    expect(randomExam(42)).toEqual(randomExam(42));
    for (const seed of [1, 7, 99, 2026]) {
      const spec = randomExam(seed);
      expect(checkExamSpec(spec)).toBeNull();
      const tasks = buildExamTasks(spec);
      const results = evaluateTasks(buildExamSolution(spec), tasks);
      expect(results.filter((r) => !r.passed)).toEqual([]);
    }
  });

  it('meldet Fehler in einer angepassten Vorgabe', () => {
    const spec = randomExam(3);
    expect(checkExamSpec({ ...spec, transfers: ['172.16.255.0/29', spec.transfers[1], spec.transfers[2]] })).toMatchObject({ code: 'transfer' });
    expect(checkExamSpec({ ...spec, sites: [{ ...spec.sites[0], dhcpStart: '192.0.2.5' }, spec.sites[1], spec.sites[2]] })).toMatchObject({ code: 'outside' });
    expect(checkExamSpec({ ...spec, sites: [spec.sites[0], { ...spec.sites[1], network: spec.sites[0].network }, spec.sites[2]] })).toMatchObject({ code: 'overlap' });
    expect(checkExamSpec({ ...spec, intranet: { ...spec.intranet, domain: 'bern.ch' } })).toMatchObject({ code: 'domain' });
  });
});

describe('Server-Prüfung: Abgaben-Sammlung wird automatisch korrigiert', () => {
  it('Musterlösung des Platzes erhält volle Punkte, leerer Platz keine', async () => {
    const { buildExam, chooseVariant, parseBundle, readTasks, reviewSubmission, serializeBundle, serializeExamKey, parseExamKey } = await import('../core');
    const specs = [1, 2].map((s) => randomExam(s, String(s)));
    const { learner, key } = await buildExam({ id: 'P-WEB', title: 'Web', code: 'X1', totalLabel: 'Total', variants: specs.map((s, i) => ({ id: `0${i + 1}`, tasks: buildExamTasks(s), topology: emptyTopology() })) });
    const chosen = chooseVariant(learner.tasks, '02')!;
    const done = JSON.parse(serializeProject(buildExamSolution(specs[1]!), chosen.tasks));
    const empty = JSON.parse(serializeProject(emptyTopology(), chooseVariant(learner.tasks, '01')!.tasks));
    const text = serializeBundle({ title: 'Web', key: serializeExamKey(key), submissions: [{ seat: '01', updated: 1, project: empty }, { seat: '02', updated: 2, project: done }] });
    const bundle = parseBundle(text, 'Platz')!;
    const parsedKey = parseExamKey(bundle.key!, readTasks);
    expect(parsedKey.ok).toBe(true);
    const k = parsedKey.ok ? parsedKey.key : null;
    const [a, b] = bundle.files.map((f) => reviewSubmission(f.name, f.text, null, k));
    expect(a).toMatchObject({ ok: true, name: 'Platz 01', variant: '01' });
    expect(b).toMatchObject({ ok: true, name: 'Platz 02', variant: '02' });
    if (!a!.ok || !b!.ok) return;
    expect(a!.points).toBe(0);
    expect(b!.maxPoints).toBe(EXAM_POINTS.total);
    expect(b!.points).toBe(b!.maxPoints);
  });

  it('Dokumentation nur mit Bereich (Titel, Farbe, Netz), keine Notiz; Auftrag ohne «Datei speichern»', () => {
    const spec = randomExam(12, 'D');
    const tasks = buildExamTasks(spec);
    expect(tasks.goals.some((g) => g.check.type === 'areaNote')).toBe(false);
    const solution = buildExamSolution(spec);
    // Bereiche ohne Notiz: volle Punkte.
    const plain = { ...solution, areas: solution.areas!.map(({ note: _n, ...a }) => a) };
    expect(scoreOf(tasks, evaluateTasks(plain, tasks))).toEqual({ points: EXAM_POINTS.total, max: EXAM_POINTS.total });
    // Ohne Netz im Bereich: die Hälfte.
    const noNet = { ...plain, areas: plain.areas.map(({ network: _x, ...a }) => (a.title === spec.sites[0].name ? a : { ...a, network: plain.areas.find((b) => b.id === a.id)!.network })) };
    expect(scoreOf(tasks, evaluateTasks(noNet, tasks)).points).toBe(EXAM_POINTS.total - 2);
    expect(examDescription(spec)).not.toMatch(/\.json/);
  });

  it('Hostnamen: WS + Standortkürzel + Nummer statt IP-Adresse; gleiche Kürzel werden abgewiesen', () => {
    expect(siteCode('Bern')).toBe('BE');
    expect(siteCode('Zürich')).toBe('ZU');
    expect(workstationName('BE', 1)).toBe('WSBE01');
    const spec = randomExam(13, 'H');
    const f = siteFacts(spec.sites[0]);
    expect(f.dynamicNames[0]).toBe(`WS${f.code}01`);
    expect(f.fixedNames[0]).toBe(workstationName(f.code, spec.sites[0].dynamic + 1));
    const solution = buildExamSolution(spec);
    expect(solution.devices.filter((d) => d.type === 'notebook').every((d) => /^WS[A-Z]{2}\d{2}$/.test(d.name))).toBe(true);
    expect(scoreOf(buildExamTasks(spec), evaluateTasks(solution, buildExamTasks(spec))).points).toBe(EXAM_POINTS.total);
    const clash: ExamSpec = { ...spec, sites: [{ ...spec.sites[0], name: 'Burgdorf' }, { ...spec.sites[1], name: 'Bulle' }, spec.sites[2]] };
    expect(checkExamSpec(clash)?.code).toBe('siteCode');
  });

  it('Abgabezeile je Modus: Server-Prüfung «Abgeben», Prüfungsdatei Strg+S, Übung ohne Abgabe', () => {
    const spec = randomExam(8, 'A');
    expect(examDescription(spec)).toContain('«Abgeben»');
    expect(buildExamTasks(spec).description).toContain('«Abgeben»');
    const file = buildExamTasks(spec, 'file').description ?? '';
    expect(file).toContain('Strg+S');
    expect(file).not.toContain('«Abgeben»');
    expect(examSheetsHtml([spec])).toContain('Strg+S');
    const none = examDescription(spec, 'none');
    expect(none).not.toContain('Abgabe:');
    expect(none).toContain('Vertiefung');
  });
});

