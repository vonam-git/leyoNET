'use strict';
// Tests der Server-API: npm run test:server
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-data-'));
process.env.DATA_DIR = dataDir;
process.env.ADMIN_PASSWORD = 'test-admin-passwort';
const { createServer, normalizeCode } = require('./app.cjs');

let server;
let base;
const project = (n = 1) => ({ meta: { format: 'netzwerk-simulator', version: 1 }, topology: { devices: Array.from({ length: n }, (_, i) => ({ id: `d${i + 1}` })), cables: [], nextId: n + 1 }, configuration: {} });

/** Schreib-Tokens wie im Browser: aus Antworten merken und bei Sessions mitschicken. */
const writers = new Map();
const sessionOf = (url) => (/\/api\/sessions\/([^/?]+)/.exec(url)?.[1] ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

async function call(method, url, body, token) {
  const key = sessionOf(url);
  const writer = key && writers.get(key);
  const res = await fetch(base + url, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(writer ? { 'X-Leyonet-Writer': writer } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  const owner = data && typeof data === 'object' && data.writer ? String(data.code ?? data.session ?? key).toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
  if (owner) writers.set(owner, data.writer);
  return { status: res.status, data, headers: res.headers };
}

before(async () => {
  server = createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.closeAllConnections();
  server.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('liefert die App mit Server-Kennung und CSP für die eigene API', async () => {
  const res = await call('GET', '/');
  assert.equal(res.status, 200);
  assert.match(res.data, /<meta name="ns-server" content="1"/);
  assert.match(res.data, /connect-src 'self'/);
  assert.doesNotMatch(res.data, /connect-src 'none'/);
  assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/);
});

test('liefert Skripte und Stile als eigene Dateien, ohne Inline-Skripte', async () => {
  const res = await call('GET', '/');
  const html = res.data;
  // Keine ausführbaren Inline-Skripte: so läuft die Seite auch unter einer strengeren Hosting-CSP.
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)(?![^>]*application\/json)[^>]*>/);
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
  const sources = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(sources.some((s) => s.endsWith('.js')));
  assert.ok(sources.some((s) => s.endsWith('.css')));
  for (const src of sources) {
    const asset = await fetch(base + src);
    assert.equal(asset.status, 200, src);
    assert.match(asset.headers.get('content-type'), src.endsWith('.js') ? /javascript/ : /text\/css/);
    assert.ok((await asset.text()).length > 0);
  }
  assert.equal((await call('GET', '/assets/gibtsnicht.js')).status, 404);
});

test('Codes: normalisiert und ohne verwechselbare Zeichen', () => {
  assert.equal(normalizeCode('k7f2 9qxm'), 'K7F2-9QXM');
  assert.equal(normalizeCode('K7F2-9QX0'), null);
  assert.equal(normalizeCode('../etc'), null);
});

/** Wie ein zweites Gerät: ohne das Schreib-Token des ersten. */
async function foreign(method, url, body, headers = {}) {
  const res = await fetch(base + url, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => null) };
}

test('Session nur an einem Gerät offen, Ansehen, Sperre mit PIN', async () => {
  const { code, writer } = (await call('POST', '/api/sessions', { project: project(1) })).data;
  assert.match(writer, /^[A-Za-z0-9_-]{30,}$/);
  // Zweites Gerät: verbunden ist das erste, also kein Schreibrecht, aber Ansehen geht.
  assert.equal((await foreign('GET', `/api/sessions/${code}`)).data.error, 'sessionInUse');
  const watched = await foreign('GET', `/api/sessions/${code}?watch=1`);
  assert.equal(watched.status, 200);
  assert.equal(watched.data.watch, true);
  assert.equal(watched.data.writer, undefined);
  assert.equal(watched.data.connected, true);
  assert.equal((await foreign('PUT', `/api/sessions/${code}`, { project: project(5) })).status, 409);
  assert.equal((await foreign('DELETE', `/api/sessions/${code}`)).status, 409);
  assert.equal((await foreign('POST', `/api/sessions/${code}/ping`)).status, 409);
  assert.equal((await call('POST', `/api/sessions/${code}/ping`)).data.ok, true);
  // Sperren: nur mit gültiger PIN.
  assert.equal((await call('POST', `/api/sessions/${code}/lock`, { pin: '12' })).status, 400);
  assert.equal((await call('POST', `/api/sessions/${code}/lock`, { pin: '4711' })).data.locked, true);
  assert.equal((await foreign('POST', `/api/sessions/${code}/lock`, { pin: '0000' })).status, 409);
  // Gerät weg (nicht mehr verbunden): ohne PIN gesperrt, mit falscher PIN abgewiesen, mit richtiger übernommen.
  const { _leases } = require('./app.cjs');
  _leases.clear();
  assert.equal((await foreign('GET', `/api/sessions/${code}`)).data.error, 'sessionLocked');
  assert.equal((await foreign('GET', `/api/sessions/${code}`, undefined, { 'X-Leyonet-Pin': '1234' })).data.error, 'wrongPin');
  const taken = await foreign('GET', `/api/sessions/${code}`, undefined, { 'X-Leyonet-Pin': '4711' });
  assert.equal(taken.status, 200);
  assert.ok(taken.data.writer && taken.data.writer !== writer);
  assert.equal(taken.data.locked, true);
  // Das erste Gerät hat das Schreibrecht verloren.
  assert.equal((await call('PUT', `/api/sessions/${code}`, { project: project(2) })).data.error, 'sessionTakenOver');
  // Zu viele falsche PINs: vorübergehend gesperrt.
  _leases.clear();
  for (let i = 0; i < 5; i++) await foreign('GET', `/api/sessions/${code}`, undefined, { 'X-Leyonet-Pin': '9999' });
  assert.equal((await foreign('GET', `/api/sessions/${code}`, undefined, { 'X-Leyonet-Pin': '4711' })).status, 429);
  // Entsperren nur mit Schreibrecht.
  assert.equal((await foreign('DELETE', `/api/sessions/${code}/lock`, undefined, { 'X-Leyonet-Writer': taken.data.writer })).data.locked, false);
});

test('Session anlegen, laden, ändern, löschen', async () => {
  const created = await call('POST', '/api/sessions', { project: project(2) });
  assert.equal(created.status, 201);
  const { code } = created.data;
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const loaded = await call('GET', `/api/sessions/${code.toLowerCase().replace('-', '')}`);
  assert.equal(loaded.data.project.topology.devices.length, 2);
  const updated = await call('PUT', `/api/sessions/${code}`, { project: project(3) });
  assert.equal(updated.status, 200);
  assert.equal((await call('GET', `/api/sessions/${code}`)).data.project.topology.devices.length, 3);
  assert.equal((await call('DELETE', `/api/sessions/${code}`)).status, 200);
  assert.equal((await call('GET', `/api/sessions/${code}`)).status, 404);
});

test('nimmt nur Projekte des Simulators an', async () => {
  assert.equal((await call('POST', '/api/sessions', { project: { name: 'Max Muster' } })).status, 400);
});

test('speichert keine IP-Adressen', async () => {
  await call('POST', '/api/sessions', { project: project() });
  await call('POST', '/api/feedback', { kind: 'idea', text: 'Mehr Aufgaben' });
  const all = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name);
      if (fs.statSync(file).isDirectory()) walk(file);
      else all.push(fs.readFileSync(file, 'utf8'));
    }
  };
  walk(dataDir);
  assert.ok(all.length > 0);
  for (const content of all) assert.doesNotMatch(content, /127\.0\.0\.1|::ffff/);
});

test('Admin: Anmeldung, Einstellungen, Klassen, Rückmeldungen', async () => {
  assert.equal((await call('GET', '/api/admin/overview')).status, 401);
  assert.equal((await call('POST', '/api/admin/login', { password: 'falsch' })).status, 401);
  const { token } = (await call('POST', '/api/admin/login', { password: 'test-admin-passwort' })).data;
  assert.ok(token);

  const saved = await call('PUT', '/api/admin/settings', { modes: { simulation: false }, maxLevel: 3, defaultLevel: 4, disabled: ['routing.bgp', 'kein gültiger Name'], sessionHours: 48 }, token);
  assert.equal(saved.data.sessionHours, 48);
  const config = (await call('GET', '/api/config')).data;
  assert.deepEqual(config.policy, { modes: { design: true, simulation: false }, maxLevel: 3, defaultLevel: 3, disabled: ['routing.bgp'], sessionHours: 48 });
  // Release-Prüfungen: ohne Bericht 404, sonst JSON.
  assert.ok([200, 404].includes((await call('GET', '/api/admin/checks', null, token)).status));

  const cls = (await call('POST', '/api/admin/classes', { label: 'INF22a' }, token)).data;
  assert.equal((await call('POST', '/api/classes/join', { classCode: cls.code })).data.label, 'INF22a');
  const s1 = (await call('POST', '/api/sessions', { project: project(4), classCode: cls.code })).data;
  assert.equal(s1.classCode, cls.code);
  const sessions = (await call('GET', `/api/admin/classes/${cls.code}/sessions`, null, token)).data;
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].devices, 4);
  assert.equal((await call('GET', `/api/admin/sessions/${s1.code}`, null, token)).data.project.topology.devices.length, 4);
  // Fortschritt mit Fehlersuche: nur gültige kleine Zahlen werden übernommen.
  await call('PUT', `/api/sessions/${s1.code}`, { project: project(4), progress: { goals: 3, total: 9, faults: { fixed: 2, total: 5 } } });
  assert.deepEqual((await call('GET', `/api/admin/classes/${cls.code}/sessions`, null, token)).data[0].progress, { goals: 3, total: 9, faults: { fixed: 2, total: 5 } });
  await call('PUT', `/api/sessions/${s1.code}`, { project: project(4), progress: { goals: 3, total: 9, faults: { fixed: 7, total: 5, x: '<b>' } } });
  assert.deepEqual((await call('GET', `/api/admin/classes/${cls.code}/sessions`, null, token)).data[0].progress, { goals: 3, total: 9 });
  await call('POST', `/api/admin/classes/${cls.code}/status`, { sites: { 1: { level: 'done', goals: 9, total: 9, faults: { fixed: 5, total: 5 } }, 2: { level: 'x', faults: { fixed: -1, total: 5 } } } }, token);

  // Klasse schliessen löscht auch ihre Sessions.
  await call('DELETE', `/api/admin/classes/${cls.code}`, null, token);
  assert.equal((await call('GET', `/api/sessions/${s1.code}`)).status, 404);

  const feedback = (await call('GET', '/api/admin/feedback', null, token)).data;
  assert.ok(feedback.some((f) => f.text === 'Mehr Aufgaben' && f.status === 'open'));
  const id = feedback[0].id;
  await call('PATCH', `/api/admin/feedback/${id}`, { status: 'done' }, token);
  assert.equal((await call('GET', `/api/admin/feedback/${id}`, null, token)).data.status, 'done');
});

test('stabile Version: kein noindex, robots.txt erlaubt alles, Kanal «stable»', async () => {
  const config = await call('GET', '/api/config');
  assert.equal(config.data.channel, 'stable');
  const page = await call('GET', '/');
  assert.equal(page.headers.get('x-robots-tag'), null);
  assert.doesNotMatch(page.data, /name="robots"/);
  assert.match((await call('GET', '/robots.txt')).data, /Allow: \//);
});

test('Suchmaschinen: App mit kanonischem Link im Kopf, Admin-Konsole und API nicht indexieren', async () => {
  const page = (await call('GET', '/?schaufenster')).data;
  const head = page.slice(0, page.indexOf('<body'));
  assert.match(head, /<link rel="canonical" href="\/" \/>\s*<\/head>/);
  assert.equal(page.split('rel="canonical"').length, 2);
  const admin = await call('GET', '/admin');
  assert.equal(admin.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.match((await call('GET', '/robots.txt')).data, /Disallow: \/api\//);
});

test('lehnt Formular-Posts ohne JSON ab', async () => {
  const res = await fetch(base + '/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'text=x' });
  assert.equal(res.status, 415);
});

test('Prüfung: Plätze mit Code, warten, starten, speichern, Nachteilsausgleich, Ende, Abgaben mit Schlüssel', async () => {
  const { token } = (await call('POST', '/api/admin/login', { password: 'test-admin-passwort' })).data;
  const learner = { ...project(0), tasks: { title: 'LB3', goals: [], noSelfCheck: true, exam: { id: 'P-SRV', unlock: 'a'.repeat(64), minutes: 30, variants: [{ id: '01', title: 'Platz 1' }, { id: '02', title: 'Platz 2' }] } } };
  const key = { meta: { format: 'netzwerk-simulator-pruefungsschluessel', version: 1 }, key: { id: 'P-SRV', title: 'LB3', code: 'ABCD', variants: [] } };
  assert.equal((await call('POST', '/api/admin/exams', { label: 'INF22a LB3', learner, key: { ...key, key: { ...key.key, id: 'ANDERS' } } }, token)).data.error, 'keyMismatch');
  const created = await call('POST', '/api/admin/exams', { label: 'INF22a LB3', learner, key, minutes: 45 }, token);
  assert.equal(created.status, 201);
  const exam = created.data;
  assert.equal(exam.seats.length, 2);
  assert.equal(exam.minutes, 45);
  const [seat1, seat2] = exam.seats;
  assert.match(seat1.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  // Der Schlüssel liegt verschlüsselt im Datenordner.
  const raw = fs.readFileSync(path.join(dataDir, 'exams', `${exam.id}.json`), 'utf8');
  assert.doesNotMatch(raw, /pruefungsschluessel/);

  // Prüfungsblätter: Aufgabentext je Platz und Code zum Beenden, nur für die Lehrperson.
  const sheet = (await call('GET', `/api/admin/exams/${exam.id}/sheet`, null, token)).data;
  assert.equal(sheet.code, 'ABCD');
  assert.deepEqual(sheet.seats.map((s) => [s.id, s.code, s.sheet.title]), [['01', seat1.code, 'Platz 1'], ['02', seat2.code, 'Platz 2']]);
  assert.equal((await call('GET', `/api/admin/exams/${exam.id}/sheet`)).status, 401);

  // Dossier für die Ablage: Prüfungsdatei und Schlüssel, aber keine Platz-Codes und keine Abgaben.
  const dossier = (await call('GET', `/api/admin/exams/${exam.id}/dossier`, null, token)).data;
  assert.equal(dossier.key.key.code, 'ABCD');
  assert.equal(dossier.learner.tasks.exam.id, 'P-SRV');
  assert.equal(dossier.seats, 2);
  assert.doesNotMatch(JSON.stringify(dossier), new RegExp(seat1.code));
  assert.equal((await call('GET', `/api/admin/exams/${exam.id}/dossier`)).status, 401);
  // Offline-Datei dieser Version, unverändert (ohne die Anpassungen der Webversion), nur angemeldet.
  const offline = (await call('GET', '/api/admin/offline', null, token)).data;
  assert.ok(offline.html === fs.readFileSync(path.join(__dirname, '..', 'release', 'leyonet.html'), 'utf8'), 'Offline-Datei unverändert');
  assert.ok(!offline.html.includes('<meta name="ns-server"'), 'ohne Anpassungen der Webversion');
  assert.equal((await call('GET', '/api/admin/offline')).status, 401);

  // Vor dem Start: warten, keine Session.
  assert.equal((await call('POST', '/api/exams/join', { start: true, seatCode: seat1.code })).data.exam.state, 'waiting');
  assert.equal((await call('POST', '/api/exams/join', { start: true, seatCode: 'AAAA-AAAA' })).status, 404);
  await call('POST', `/api/admin/exams/${exam.id}/seats/02/extra`, { minutes: 15 }, token);
  const started = (await call('POST', `/api/admin/exams/${exam.id}/start`, {}, token)).data;
  assert.equal(started.state, 'running');
  // Freigegeben: Die Uhr läuft erst ab dem eigenen Start («Prüfung starten»).
  assert.ok(started.seats.every((s) => s.state === 'ready' && !s.until));
  assert.equal(started.seats.find((s) => s.id === '02').minutes - started.seats.find((s) => s.id === '01').minutes, 15);
  const ready = (await call('POST', '/api/exams/join', { seatCode: seat1.code })).data;
  assert.equal(ready.exam.state, 'ready');
  assert.equal(ready.exam.minutes, 45);
  assert.equal(ready.session, undefined);

  // Beitreten: neue Session mit der Prüfungsdatei, Variante des Platzes.
  const join = (await call('POST', '/api/exams/join', { start: true, seatCode: seat1.code.toLowerCase().replace('-', ' ') })).data;
  assert.equal(join.fresh, true);
  assert.equal(join.variant, '01');
  assert.ok(Math.abs(join.exam.until - Date.now() - 45 * 60_000) < 5000);
  assert.equal(join.project.tasks.exam.id, 'P-SRV');
  const work = { ...project(3), tasks: { ...learner.tasks, exam: { id: 'P-SRV', variant: '01' } } };
  const put = await call('PUT', `/api/sessions/${join.session}`, { project: work });
  assert.equal(put.status, 200);
  assert.equal(put.data.exam.state, 'open');
  // Zweites Gerät, solange das erste verbunden ist: abgewiesen (ein Platz ist nur einmal offen).
  const other = await call('POST', '/api/exams/join', { start: true, seatCode: seat1.code });
  assert.equal(other.status, 409);
  assert.equal(other.data.error, 'seatInUse');
  // Dasselbe Gerät (mit seinem Token) kommt wieder hinein.
  const same = (await call('POST', '/api/exams/join', { start: true, seatCode: seat1.code, writer: join.writer })).data;
  assert.equal(same.session, join.session);
  assert.equal(same.writer, join.writer);
  // Lehrperson sieht den Platz als verbunden und gibt ihn frei; dann übernimmt ein anderes Gerät mit dem Stand.
  const online = (await call('GET', `/api/admin/exams/${exam.id}`, null, token)).data.seats.find((s) => s.id === '01');
  assert.equal(online.online, true);
  assert.equal(online.session, join.session);
  await call('POST', `/api/admin/exams/${exam.id}/seats/01/release`, {}, token);
  const again = (await call('POST', '/api/exams/join', { start: true, seatCode: seat1.code })).data;
  assert.equal(again.session, join.session);
  assert.equal(again.fresh, false);
  assert.equal(again.project.topology.devices.length, 3);
  assert.notEqual(again.writer, join.writer);
  // Lernende können ihre Abgabe nicht löschen.
  assert.equal((await call('DELETE', `/api/sessions/${join.session}`)).status, 403);

  // Übersicht: wer ist dabei, wann zuletzt gespeichert.
  const detail = (await call('GET', `/api/admin/exams/${exam.id}`, null, token)).data;
  assert.equal(detail.seats.find((s) => s.id === '01').joined, true);
  assert.equal(detail.seats.find((s) => s.id === '02').joined, false);

  // Ende: Speichern abgewiesen (nach der Gnadenfrist sicher; hier sofort, weil until in der Vergangenheit liegt).
  const ended = (await call('POST', `/api/admin/exams/${exam.id}/end`, {}, token)).data;
  assert.ok(ended.seats.every((s) => s.until <= Date.now()));
  // Nachteilsausgleich nach dem Ende öffnet den Platz wieder.
  const reopened = (await call('POST', `/api/admin/exams/${exam.id}/seats/01/extra`, { minutes: 10 }, token)).data;
  assert.equal(reopened.seats.find((s) => s.id === '01').state, 'open');
  assert.equal((await call('PUT', `/api/sessions/${join.session}`, { project: work })).status, 200);

  // Abgaben mit entschlüsseltem Schlüssel.
  const subs = (await call('GET', `/api/admin/exams/${exam.id}/submissions`, null, token)).data;
  assert.equal(subs.key.key.id, 'P-SRV');
  assert.equal(subs.submissions.length, 1);
  assert.equal(subs.submissions[0].seat, '01');
  assert.equal(subs.submissions[0].project.topology.devices.length, 3);

  // Notfall-Abgabe einlesen: Platz 2 hatte keine Verbindung; die im Cockpit entsiegelte Abgabe wird eingespielt.
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/submission`, { seatCode: seat2.code, project: work })).status, 401, 'nur angemeldet');
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/submission`, { seatCode: 'AAAA-AAAA', project: work }, token)).status, 404, 'unbekannter Platz');
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/submission`, { seatCode: seat2.code, project: { nein: 1 } }, token)).status, 400, 'kein Projekt');
  const imported = (await call('POST', `/api/admin/exams/${exam.id}/submission`, { seatCode: seat2.code, project: work }, token)).data;
  assert.ok(imported.seats.find((s) => s.id === '02').submitted, 'Platz 2 gilt als abgegeben');
  const subs2 = (await call('GET', `/api/admin/exams/${exam.id}/submissions`, null, token)).data;
  assert.equal(subs2.submissions.length, 2);
  assert.equal(subs2.submissions.find((x) => x.seat === '02').project.topology.devices.length, 3);

  // «Alle Sessions löschen» lässt Prüfungsabgaben stehen; die Prüfung löschen legt sie in den Papierkorb.
  await call('DELETE', '/api/admin/sessions', null, token);
  assert.equal((await call('GET', `/api/admin/exams/${exam.id}/submissions`, null, token)).data.submissions.length, 2);
  const del = (await call('DELETE', `/api/admin/exams/${exam.id}`, null, token)).data;
  assert.equal(del.trashed, true);
  // Nicht mehr aktiv, aber im Papierkorb; die Abgabe bleibt erhalten.
  assert.equal((await call('GET', `/api/admin/exams/${exam.id}`, null, token)).status, 404);
  const trash = (await call('GET', '/api/admin/exams/trash', null, token)).data;
  assert.equal(trash.length, 1);
  assert.equal(trash[0].id, exam.id);
  assert.equal(trash[0].submissions, 2);
  // Wiederherstellen: Prüfung wieder da, Abgabe wieder erreichbar, Papierkorb leer.
  const restored = (await call('POST', `/api/admin/exams/trash/${exam.id}/restore`, {}, token)).data;
  assert.equal(restored.id, exam.id);
  assert.equal((await call('GET', `/api/admin/exams/${exam.id}/submissions`, null, token)).data.submissions.length, 2);
  assert.equal((await call('GET', '/api/admin/exams/trash', null, token)).data.length, 0);
  // Erneut löschen, dann endgültig entfernen: Abgabe und Session sind weg.
  await call('DELETE', `/api/admin/exams/${exam.id}`, null, token);
  await call('DELETE', `/api/admin/exams/trash/${exam.id}`, null, token);
  assert.equal((await call('GET', '/api/admin/exams/trash', null, token)).data.length, 0);
  assert.equal((await call('GET', `/api/sessions/${join.session}`)).status, 404);
  void seat2;
});

test('Prüfung: Speichern nach Ablauf der Zeit wird abgewiesen', async () => {
  const { token } = (await call('POST', '/api/admin/login', { password: 'test-admin-passwort' })).data;
  const learner = { ...project(0), tasks: { title: 'Kurz', goals: [], exam: { id: 'P-KURZ', variant: '1' } } };
  const exam = (await call('POST', '/api/admin/exams', { label: 'Kurz', learner, seats: 3, minutes: 1 }, token)).data;
  assert.deepEqual(exam.seats.map((s) => s.id), ['01', '02', '03']);
  await call('POST', `/api/admin/exams/${exam.id}/start`, {}, token);
  const join = (await call('POST', '/api/exams/join', { start: true, seatCode: exam.seats[2].code })).data;
  assert.equal(join.variant, null);
  // Zeit künstlich ablaufen lassen: Platz-Ende in die Vergangenheit (Datei direkt anpassen).
  const file = path.join(dataDir, 'exams', `${exam.id}.json`);
  const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const s of stored.seats) s.until = Date.now() - 60_000;
  fs.writeFileSync(file, JSON.stringify(stored));
  const put = await call('PUT', `/api/sessions/${join.session}`, { project: learner });
  assert.equal(put.status, 423);
  assert.equal(put.data.exam.state, 'closed');
  // Plätze 01 und 02 haben nicht begonnen: Die Gruppe bleibt offen, bis die Lehrperson beendet.
  assert.equal((await call('GET', `/api/admin/exams/${exam.id}`, null, token)).data.state, 'running');
  await call('POST', `/api/admin/exams/${exam.id}/end`, {}, token);
  const after = (await call('GET', `/api/admin/exams/${exam.id}`, null, token)).data;
  assert.equal(after.state, 'ended');
  assert.equal(after.seats.find((s) => s.id === '01').state, 'closed');
  assert.equal((await call('POST', '/api/exams/join', { start: true, seatCode: exam.seats[0].code })).data.exam.state, 'closed');

  // Funktionsprofil der Lernenden: beim Erstellen und nachträglich, im Platzstatus.
  const learnerP = { ...project(0), tasks: { title: 'Profil', goals: [], exam: { id: 'P-PROF', variant: '1' } } };
  const examP = (await call('POST', '/api/admin/exams', { label: 'Profil', learner: learnerP, seats: 1, minutes: 20, profile: 2 }, token)).data;
  assert.equal(examP.profile, 2);
  const joinP = (await call('POST', '/api/exams/join', { start: true, seatCode: examP.seats[0].code })).data;
  assert.equal(joinP.exam.profile, 2);
  // Ungültig: abgewiesen; null: Lernende behalten ihr eigenes Profil.
  assert.equal((await call('POST', `/api/admin/exams/${examP.id}/settings`, { profile: 9 }, token)).status, 400);
  assert.equal((await call('POST', `/api/admin/exams/${examP.id}/settings`, { profile: null }, token)).data.profile, null);
  const again = (await call('POST', '/api/exams/join', { start: true, seatCode: examP.seats[0].code, writer: joinP.writer })).data;
  assert.equal(again.exam.profile, undefined);
  // Unsinn beim Erstellen wird ignoriert.
  assert.equal((await call('POST', '/api/admin/exams', { label: 'P', learner: learnerP, seats: 1, minutes: 20, profile: 'x' }, token)).data.profile, null);
});

test('Prüfung: Zeit ist Pflicht; Abgeben schliesst den Platz sofort, mit Zeitpunkt im Cockpit', async () => {
  const { token } = (await call('POST', '/api/admin/login', { password: 'test-admin-passwort' })).data;
  const learner = { ...project(0), tasks: { title: 'Abgabe', goals: [], exam: { id: 'P-ABG', variant: '1' } } };
  const missing = await call('POST', '/api/admin/exams', { label: 'Ohne Zeit', learner, seats: 1 }, token);
  assert.equal(missing.status, 400);
  assert.equal(missing.data.error, 'badMinutes');
  const exam = (await call('POST', '/api/admin/exams', { label: 'Abgabe', learner, seats: 2, minutes: 20 }, token)).data;
  // Vor dem Start: Abgeben geht nicht (Session gibt es noch nicht).
  await call('POST', `/api/admin/exams/${exam.id}/start`, {}, token);
  const join = (await call('POST', '/api/exams/join', { start: true, seatCode: exam.seats[0].code })).data;
  const work = { ...project(2), tasks: learner.tasks };
  assert.equal((await call('PUT', `/api/sessions/${join.session}`, { project: work })).status, 200);
  // Ein fremdes Gerät ohne Schreib-Token kann nicht für den Platz abgeben.
  const foreign = await fetch(`${base}/api/sessions/${join.session}/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(foreign.status, 409);
  // Abgeben mit dem letzten Stand.
  const final = { ...project(4), tasks: learner.tasks };
  const sub = await call('POST', `/api/sessions/${join.session}/submit`, { project: final });
  assert.equal(sub.status, 200);
  assert.equal(sub.data.exam.state, 'closed');
  assert.ok(sub.data.exam.submitted > 0);
  // Danach nimmt der Server nichts mehr an, auch nicht in der Gnadenfrist.
  const put = await call('PUT', `/api/sessions/${join.session}`, { project: work });
  assert.equal(put.status, 423);
  // Zweites Abgeben ändert nichts (gleicher Zeitpunkt).
  const again = await call('POST', `/api/sessions/${join.session}/submit`, { project: work });
  assert.equal(again.data.exam.submitted, sub.data.exam.submitted);
  // Mit dem Platz-Code kommt man nicht mehr an die Arbeit.
  const rejoin = (await call('POST', '/api/exams/join', { start: true, seatCode: exam.seats[0].code })).data;
  assert.equal(rejoin.exam.state, 'closed');
  assert.equal(rejoin.project, undefined);
  assert.equal(rejoin.session, undefined);
  // Cockpit: abgegeben mit Zeitpunkt, der andere Platz arbeitet noch.
  const detail = (await call('GET', `/api/admin/exams/${exam.id}`, null, token)).data;
  assert.equal(detail.state, 'running');
  assert.equal(detail.seats[0].state, 'closed');
  assert.equal(detail.seats[0].submitted, sub.data.exam.submitted);
  assert.equal(detail.seats[1].submitted, null);
  const subs = (await call('GET', `/api/admin/exams/${exam.id}/submissions`, null, token)).data;
  assert.equal(subs.submissions[0].project.topology.devices.length, 4);
  assert.equal(subs.submissions[0].submitted, sub.data.exam.submitted);
  // Wieder öffnen (versehentlich abgegeben): mit der regulären Restzeit, der abgegebene Stand bleibt.
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/seats/${exam.seats[1].id}/reopen`, {}, token)).data.error, 'notSubmitted');
  const back = (await call('POST', `/api/admin/exams/${exam.id}/seats/${exam.seats[0].id}/reopen`, {}, token)).data;
  assert.equal(back.seats[0].state, 'open');
  assert.equal(back.seats[0].submitted, null);
  assert.ok(back.seats[0].until > Date.now() + 18 * 60_000 && back.seats[0].until <= Date.now() + 20 * 60_000);
  const resumed = (await call('POST', '/api/exams/join', { start: true, seatCode: exam.seats[0].code })).data;
  assert.equal(resumed.exam.state, 'open');
  assert.equal(resumed.project.topology.devices.length, 4);
  assert.ok(resumed.writer);
  // Nochmals abgeben, dann der bisherige Weg mit «+ Minuten».
  assert.equal((await call('POST', `/api/sessions/${resumed.session}/submit`, {})).status, 200);
  // Mehr Zeit öffnet den Platz wieder (z.B. versehentlich abgegeben).
  const reopened = (await call('POST', `/api/admin/exams/${exam.id}/seats/${exam.seats[0].id}/extra`, { minutes: 5 }, token)).data;
  assert.equal(reopened.seats[0].state, 'open');
  assert.equal(reopened.seats[0].submitted, null);
  // Normale Sessions können nicht «abgeben».
  const normal = (await call('POST', '/api/sessions', { project: project(1) })).data;
  assert.equal((await call('POST', `/api/sessions/${normal.code}/submit`, {})).status, 400);
  await call('DELETE', `/api/admin/exams/${exam.id}`, null, token);
});

test('Prüfung nur im Safe Exam Browser: Schlüssel, Kennung, gilt bis zum Ende', async () => {
  const { token } = (await call('POST', '/api/admin/login', { password: 'test-admin-passwort' })).data;
  const learner = { ...project(0), tasks: { title: 'SEB', goals: [], noSelfCheck: true, exam: { id: 'P-SEB', unlock: 'b'.repeat(64), minutes: 30 } } };
  const exam = (await call('POST', '/api/admin/exams', { label: 'SEB-Test', learner, seats: 1, seb: true, minutes: 30 }, token)).data;
  assert.match(exam.seb.key, /^[0-9a-f]{64}$/);
  const seatCode = exam.seats[0].code;
  await call('POST', `/api/admin/exams/${exam.id}/start`, {}, token);
  const seb = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 SEB/3.8' };
  // Normaler Browser, falscher Schlüssel oder ohne SEB-Kennung: abgewiesen.
  assert.equal((await foreign('POST', '/api/exams/join', { start: true, seatCode })).data.error, 'sebRequired');
  assert.equal((await foreign('POST', '/api/exams/join', { start: true, seatCode, sebKey: 'c'.repeat(64) }, seb)).data.error, 'sebRequired');
  assert.equal((await foreign('POST', '/api/exams/join', { start: true, seatCode, sebKey: exam.seb.key })).data.error, 'sebRequired');
  assert.equal((await foreign('POST', '/api/exams/join', { start: true, seatCode, sebKey: { x: 1 } }, seb)).data.error, 'sebRequired');
  // Im SEB mit dem Schlüssel der Prüfung: beitreten und speichern.
  const join = await foreign('POST', '/api/exams/join', { start: true, seatCode, sebKey: exam.seb.key }, seb);
  assert.equal(join.status, 200);
  const headers = { ...seb, 'X-Leyonet-Writer': join.data.writer };
  assert.equal((await foreign('PUT', `/api/sessions/${join.data.session}`, { project: learner }, headers)).data.error, 'sebRequired');
  assert.equal((await foreign('PUT', `/api/sessions/${join.data.session}`, { project: learner }, { ...headers, 'X-Leyonet-Seb': exam.seb.key })).status, 200);
  // Neuer Schlüssel: der alte gilt nicht mehr.
  const renewed = (await call('POST', `/api/admin/exams/${exam.id}/seb`, { on: true }, token)).data;
  assert.notEqual(renewed.seb.key, exam.seb.key);
  assert.equal((await foreign('PUT', `/api/sessions/${join.data.session}`, { project: learner }, { ...headers, 'X-Leyonet-Seb': exam.seb.key })).data.error, 'sebRequired');
  // Prüfung beendet: Schlüssel gelöscht, SEB lässt sich nicht wieder abschalten.
  const ended = (await call('POST', `/api/admin/exams/${exam.id}/end`, {}, token)).data;
  assert.equal(ended.seb.key, null);
  // Sofort beendet, auch in derselben Millisekunde (früher wackelte der Test auf schnellen Rechnern).
  assert.equal(ended.state, 'ended');
  assert.doesNotMatch(fs.readFileSync(path.join(dataDir, 'exams', `${exam.id}.json`), 'utf8'), new RegExp(renewed.seb.key));
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/seb`, { on: false }, token)).data.error, 'examEnded');
  assert.equal((await foreign('POST', '/api/exams/join', { start: true, seatCode, sebKey: renewed.seb.key }, seb)).data.error, 'sebRequired');
  // Ohne Admin-Anmeldung kein Zugriff auf den Schlüssel.
  assert.equal((await foreign('POST', `/api/admin/exams/${exam.id}/seb`, { on: true })).status, 401);
});

test('Codes raten: nach 30 Fehlversuchen pro Minute gebremst (je Adresse, nicht für andere)', async () => {
  const angreifer = { 'X-Forwarded-For': '198.51.100.7' };
  for (let i = 0; i < 30; i++) assert.equal((await foreign('GET', `/api/sessions/ZZZZ-ZZ${String(i).padStart(2, '0')}`, null, angreifer)).status, 404);
  assert.equal((await foreign('GET', '/api/sessions/ZZZZ-ZZZZ', null, angreifer)).status, 429);
  // Platz-Codes zählen getrennt; andere Adressen bleiben unberührt.
  assert.equal((await foreign('POST', '/api/exams/join', { start: true, seatCode: 'ZZZZ-ZZZZ' }, angreifer)).status, 404);
  assert.equal((await foreign('GET', '/api/sessions/ZZZZ-ZZZZ', null, { 'X-Forwarded-For': '198.51.100.8' })).status, 404);
  for (let i = 0; i < 30; i++) await foreign('POST', '/api/exams/join', { start: true, seatCode: `ZZZZ-ZY${String(i).padStart(2, '0')}` }, angreifer);
  assert.equal((await foreign('POST', '/api/exams/join', { start: true, seatCode: 'ZZZZ-ZZZZ' }, angreifer)).data.error, 'rateLimited');
});

/** Anmelden von eigener Adresse aus (die Anmeldung ist pro Adresse begrenzt). */
let anmeldeNr = 0;
test('Prüfung: Sicherung zurück auf den Server laden (beendet, nur auswerten und freigeben)', async () => {
  const { token } = await anmelden('test-admin-passwort');
  const key = { meta: { format: 'netzwerk-simulator-pruefungsschluessel', version: 1 }, key: { id: 'P-BAK', title: 'Rekurs', code: 'WXYZ', variants: [{ id: '01', tasks: { title: 'V1', goals: [] } }] } };
  const work = project(2);
  const backup = {
    label: 'INF22a Rekurs',
    title: 'Rekurs',
    minutes: 45,
    started: Date.now() - 86_400_000,
    key,
    seats: [{ id: '01', submitted: Date.now() - 80_000_000, extra: 10, group: 'INF22a' }, { id: '02', submitted: null, group: 'INF22b' }],
    submissions: [{ seat: '01', updated: Date.now() - 80_000_000, project: work }],
    corrections: { '01': { comment: 'Nachkorrektur', points: { 1: 2 } }, XX: { comment: 'fremder Platz' } },
  };
  // Ohne Anmeldung, ohne Schlüssel, mit kaputter Abgabe oder unsinnigem Platz: abgewiesen.
  assert.equal((await call('POST', '/api/admin/exams/restore', backup)).status, 401);
  assert.equal((await call('POST', '/api/admin/exams/restore', { ...backup, key: null }, token)).data.error, 'keyMismatch');
  assert.equal((await call('POST', '/api/admin/exams/restore', { ...backup, submissions: [{ seat: '01', project: { meta: {} } }] }, token)).data.error, 'badSubmission');
  assert.equal((await call('POST', '/api/admin/exams/restore', { ...backup, seats: [{ id: '../x' }] }, token)).data.error, 'badSeats');
  assert.equal((await call('POST', '/api/admin/exams/restore', { ...backup, submissions: [backup.submissions[0], backup.submissions[0]] }, token)).data.error, 'badSubmission');

  const restored = await call('POST', '/api/admin/exams/restore', backup, token);
  assert.equal(restored.status, 201);
  const exam = restored.data;
  assert.equal(exam.state, 'ended');
  assert.ok(exam.restored);
  assert.deepEqual(exam.groups.map((g) => g.name), ['INF22a', 'INF22b']);
  assert.deepEqual(exam.seats.map((s) => [s.id, s.state, s.extra]), [['01', 'closed', 10], ['02', 'closed', 0]]);
  // Abgaben, Schlüssel und Nachkorrektur wie vorher; der fremde Platz fällt weg.
  const subs = (await call('GET', `/api/admin/exams/${exam.id}/submissions`, null, token)).data;
  assert.equal(subs.key.key.code, 'WXYZ');
  assert.deepEqual(subs.submissions.map((x) => x.seat), ['01']);
  assert.deepEqual(subs.submissions[0].project.topology, work.topology);
  assert.deepEqual(Object.keys(subs.corrections), ['01']);
  // Neue Platz-Codes: Beitreten geht nicht mehr, nur das Resultat nach der Freigabe.
  const seat = exam.seats[0];
  assert.equal((await call('POST', '/api/exams/join', { start: true, seatCode: seat.code })).data.exam.state, 'closed');
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/start`, {}, token)).data.error, 'restoredExam');
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/groups`, { name: 'Nachprüfung', seats: 1 }, token)).data.error, 'restoredExam');
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/seats/01/reopen`, {}, token)).data.error, 'restoredExam');
  const report = { points: 3, max: 5, grade: 4, comment: '', hunks: [] };
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/results`, { results: [{ seat: '01', report }] }, token)).status, 200);
  assert.equal((await call('POST', '/api/exams/result', { seatCode: seat.code })).data.report.grade, 4);
  // Löschen entfernt auch die zurückgeladenen Abgaben.
  await call('DELETE', `/api/admin/exams/${exam.id}`, null, token);
  assert.equal((await call('GET', `/api/admin/exams/${exam.id}/submissions`, null, token)).status, 404);
});

test('Prüfung: Resultate freigeben, mit dem Platz-Code ansehen, Freigabe zurückziehen', async () => {
  const { token } = await anmelden('test-admin-passwort');
  const learner = { ...project(0), tasks: { title: 'Resultat', goals: [], exam: { id: 'P-RES', variant: '1' } } };
  const exam = (await call('POST', '/api/admin/exams', { label: 'Resultat', learner, seats: 2, minutes: 20 }, token)).data;
  const [seat1, seat2] = exam.seats;
  const report = {
    points: 3,
    max: 5,
    grade: 4,
    comment: 'Gut gemacht.',
    hunks: [{ section: 'Teil A', points: 3, max: 5, goals: [{ n: 1, text: 'PC1 hat das Gateway 192.168.1.1.', state: 'failed', points: 0, max: 2, lines: [{ kind: 'del', parts: [{ text: 'abgegeben: ' }, { text: '<img src=x onerror=alert(1)>', hi: true }] }, { kind: 'add', parts: [{ text: 'erwartet: 192.168.1.1' }] }] }] }],
  };
  await call('POST', `/api/admin/exams/${exam.id}/start`, {}, token);
  const join = (await call('POST', '/api/exams/join', { start: true, seatCode: seat1.code })).data;
  // Vor der Freigabe: nichts zu sehen; laufender Platz lässt sich nicht freigeben.
  assert.equal((await call('POST', '/api/exams/result', { seatCode: seat1.code })).data.error, 'noResult');
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/results`, { results: [{ seat: seat1.id, report }] }, token)).data.error, 'seatOpen');
  await call('POST', `/api/sessions/${join.session}/submit`, {});
  // Ohne Anmeldung und mit kaputtem Bericht: abgewiesen.
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/results`, { results: [{ seat: seat1.id, report }] })).status, 401);
  for (const bad of [{ ...report, points: 9 }, { ...report, grade: 7 }, { ...report, hunks: 'x' }, { ...report, hunks: [{ ...report.hunks[0], goals: [{ ...report.hunks[0].goals[0], state: 'html' }] }] }, { ...report, hunks: Array.from({ length: 60 }, () => report.hunks[0]) }, { ...report, hunks: [{ ...report.hunks[0], goals: Array.from({ length: 100 }, (_, i) => ({ ...report.hunks[0].goals[0], n: i + 1, text: 'x'.repeat(500) })) }] }]) {
    assert.equal((await call('POST', `/api/admin/exams/${exam.id}/results`, { results: [{ seat: seat1.id, report: bad }] }, token)).data.error, 'badReport');
  }
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/results`, { results: [{ seat: 'XX', report }] }, token)).data.error, 'unknownSeat');
  const released = await call('POST', `/api/admin/exams/${exam.id}/results`, { results: [{ seat: seat1.id, report: { ...report, extra: 'weg', name: 'Anna Muster' } }] }, token);
  assert.equal(released.status, 200);
  assert.equal(released.data.results.count, 1);
  assert.equal(released.data.seats[0].released, true);
  assert.equal(released.data.seats[1].released, false);
  // Lernende: nur der eigene Bericht, ohne fremde Felder; Texte bleiben Text (die Oberfläche maskiert).
  const seen = await call('POST', '/api/exams/result', { seatCode: seat1.code.toLowerCase() });
  assert.equal(seen.status, 200);
  assert.equal(seen.data.title, 'Resultat');
  assert.equal(seen.data.seat, seat1.id);
  assert.equal(seen.data.report.grade, 4);
  assert.equal(seen.data.report.name, undefined);
  assert.equal(seen.data.report.extra, undefined);
  assert.equal(seen.data.report.hunks[0].goals[0].lines[0].parts[1].text, '<img src=x onerror=alert(1)>');
  assert.equal((await call('POST', '/api/exams/result', { seatCode: seat2.code })).data.error, 'noResult');
  assert.equal((await call('POST', '/api/exams/result', { seatCode: 'ZZZZ-ZZZZ' })).data.error, 'unknownSeat');
  // Auf der Platte verschlüsselt wie alles andere, wenn DATA_KEY gesetzt ist; hier nur: eigene Datei.
  assert.ok(fs.existsSync(path.join(dataDir, 'exams', `${exam.id}.results`)));
  // Je Gruppe bzw. Platz zurückziehen: nur diese, die übrigen bleiben freigegeben.
  await call('POST', `/api/admin/exams/${exam.id}/end`, {}, token);
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/results`, { results: [{ seat: seat2.id, report }] }, token)).data.results.count, 2);
  for (const bad of [{}, { seats: [] }, { seats: 'A01' }, { seats: [1] }]) assert.equal((await call('POST', `/api/admin/exams/${exam.id}/results/withdraw`, bad, token)).status, 400);
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/results/withdraw`, { seats: [seat2.id] })).status, 401);
  const partly = (await call('POST', `/api/admin/exams/${exam.id}/results/withdraw`, { seats: [seat2.id, 'XX'] }, token)).data;
  assert.equal(partly.results.count, 1);
  assert.deepEqual(partly.seats.map((x) => x.released), [true, false]);
  assert.equal((await call('POST', '/api/exams/result', { seatCode: seat2.code })).data.error, 'noResult');
  assert.equal((await call('POST', '/api/exams/result', { seatCode: seat1.code })).status, 200);
  // Zurückziehen: weg; Löschen der Prüfung entfernt auch die Berichte.
  const withdrawn = (await call('DELETE', `/api/admin/exams/${exam.id}/results`, null, token)).data;
  assert.equal(withdrawn.results, null);
  assert.equal((await call('POST', '/api/exams/result', { seatCode: seat1.code })).data.error, 'noResult');
  assert.ok(!fs.existsSync(path.join(dataDir, 'exams', `${exam.id}.results`)));
  await call('POST', `/api/admin/exams/${exam.id}/results`, { results: [{ seat: seat1.id, report }] }, token);
  await call('DELETE', `/api/admin/exams/${exam.id}`, null, token);
  assert.ok(!fs.existsSync(path.join(dataDir, 'exams', `${exam.id}.results`)));
  assert.equal((await call('POST', '/api/exams/result', { seatCode: seat1.code })).data.error, 'unknownSeat');
});

async function anmelden(password) {
  return (await foreign('POST', '/api/admin/login', { password }, { 'X-Forwarded-For': `198.51.100.${50 + (anmeldeNr++ % 100)}` })).data;
}

test('Zugänge: Schule und Lehrpersonen sehen nur ihre Klassen und Prüfungen, ohne Personendaten', async () => {
  const { token: root } = (await anmelden('test-admin-passwort'));
  const school = (await call('POST', '/api/admin/tenants', { label: 'Schule A', role: 'school' }, root)).data;
  assert.match(school.key, /^LN-[0-9a-f]{8}-[A-Za-z0-9_-]{24,}$/);
  const other = (await call('POST', '/api/admin/tenants', { label: 'Schule B', role: 'school' }, root)).data;
  // Gespeichert wird nur der Hash des Schlüssels.
  const stored = fs.readFileSync(path.join(dataDir, 'tenants', `${school.id}.json`), 'utf8');
  assert.ok(!stored.includes(school.key.split('-').slice(2).join('-')));
  const loginA = (await anmelden(school.key));
  assert.equal(loginA.role, 'school');
  const teacher = (await call('POST', '/api/admin/tenants', { label: 'LP 1', role: 'school' }, loginA.token)).data;
  assert.equal(teacher.role, 'teacher');
  const lp = (await anmelden(teacher.key)).token;
  const b = (await anmelden(other.key)).token;
  const classLp = (await call('POST', '/api/admin/classes', { label: 'INF22a' }, lp)).data;
  const classB = (await call('POST', '/api/admin/classes', { label: 'INF22b' }, b)).data;
  const ov = async (t) => (await call('GET', '/api/admin/overview', null, t)).data;
  assert.deepEqual((await ov(lp)).classes.map((c) => c.label), ['INF22a']);
  assert.deepEqual((await ov(loginA.token)).classes.map((c) => c.label), ['INF22a']);
  assert.deepEqual((await ov(b)).classes.map((c) => c.label), ['INF22b']);
  assert.ok((await ov(root)).classes.length >= 2);
  // Fremde Klasse: wie nicht vorhanden.
  assert.equal((await call('GET', `/api/admin/classes/${classB.code}/sessions`, null, lp)).status, 404);
  assert.equal((await call('PATCH', `/api/admin/classes/${classB.code}`, { label: 'x' }, lp)).status, 404);
  // Nur der Hauptadmin: Einstellungen, Rückmeldungen, alle Sessions löschen, Prüfberichte.
  assert.equal((await call('PUT', '/api/admin/settings', { sessionHours: 2 }, lp)).status, 403);
  assert.equal((await call('GET', '/api/admin/feedback', null, loginA.token)).status, 403);
  assert.equal((await call('DELETE', '/api/admin/sessions', null, lp)).status, 403);
  assert.equal((await call('GET', '/api/admin/tenants', null, lp)).status, 403);
  // Schule sieht nur eigene Lehrpersonen; neuer Schlüssel meldet ab.
  assert.deepEqual((await call('GET', '/api/admin/tenants', null, loginA.token)).data.map((t) => t.label), ['LP 1']);
  await call('POST', `/api/admin/tenants/${teacher.id}/key`, {}, loginA.token);
  assert.equal((await call('GET', '/api/admin/overview', null, lp)).status, 401);
  assert.equal((await foreign('POST', '/api/admin/login', { password: teacher.key }, { 'X-Forwarded-For': '198.51.100.40' })).status, 401);
  // Gelöschte Schule: Anmeldung endet sofort.
  await call('DELETE', `/api/admin/tenants/${other.id}`, null, root);
  assert.equal((await call('GET', '/api/admin/overview', null, b)).status, 401);
  void classLp;
});

test('Klassen-Verbund: Plätze, Infrastruktur, Standorte nur bei Freigabe, Nachrichten nur von Mitgliedern', async () => {
  const { token } = (await anmelden('test-admin-passwort'));
  const klasse = (await call('POST', '/api/admin/classes', { label: 'Verbund' }, token)).data;
  const p = project(0);
  // Ohne Freigabe der Platzwahl vergibt der Server die Plätze und ignoriert Wünsche.
  const z = (await foreign('POST', '/api/sessions', { project: p, classCode: klasse.code, site: { seat: 9, label: 'Zug' } })).data;
  assert.deepEqual(z.site, { seat: 1, label: '' });
  assert.equal((await foreign('PUT', `/api/sessions/${z.code}/site`, { seat: 9 }, { 'X-Leyonet-Writer': z.writer })).status, 403);
  assert.equal((await call('DELETE', `/api/admin/sessions/${z.code}`, null, token)).status, 200);
  await call('PATCH', `/api/admin/classes/${klasse.code}`, { verbund: { enabled: true, seatChoice: true } }, token);
  const a = (await foreign('POST', '/api/sessions', { project: p, classCode: klasse.code, site: { seat: 3, label: 'Bern' } })).data;
  const b = (await foreign('POST', '/api/sessions', { project: p, classCode: klasse.code, site: { seat: 3 } })).data;
  assert.deepEqual(a.site, { seat: 3, label: 'Bern' });
  assert.equal(b.site.seat, 1);
  // Ohne Freigabe: kein Verbund.
  await call('PATCH', `/api/admin/classes/${klasse.code}`, { verbund: { enabled: false } }, token);
  assert.equal((await foreign('GET', `/api/classes/${klasse.code}/verbund`)).data.enabled, false);
  await call('PATCH', `/api/admin/classes/${klasse.code}`, { verbund: { enabled: true } }, token);
  await call('PUT', `/api/admin/classes/${klasse.code}/infra`, { project: p }, token);
  let v = (await foreign('GET', `/api/classes/${klasse.code}/verbund`)).data;
  assert.ok(v.infra);
  assert.deepEqual(v.sites.map((s) => [s.seat, s.label, 'project' in s]), [[3, 'Bern', false], [1, '', false]]);
  assert.ok(!JSON.stringify(v).includes(a.code), 'nie Session-Codes anderer');
  await call('PATCH', `/api/admin/classes/${klasse.code}`, { verbund: { shareSites: true } }, token);
  v = (await foreign('GET', `/api/classes/${klasse.code}/verbund`)).data;
  assert.ok(v.sites.every((s) => s.project));
  // Nur Geändertes seit `since`.
  v = (await foreign('GET', `/api/classes/${klasse.code}/verbund?since=${v.now}`)).data;
  assert.ok(!v.infra && v.sites.every((s) => !s.project));
  // Platz wechseln: belegt → 409, frei → ok.
  assert.equal((await foreign('PUT', `/api/sessions/${b.code}/site`, { seat: 3 }, { 'X-Leyonet-Writer': b.writer })).status, 409);
  assert.equal((await foreign('PUT', `/api/sessions/${b.code}/site`, { seat: 7, label: '<b>Genf</b>' }, { 'X-Leyonet-Writer': b.writer })).data.site.label, 'bGenf/b');
  // Nachrichten: nur mit Schreibrecht einer Session der Klasse.
  assert.equal((await foreign('POST', `/api/classes/${klasse.code}/messages`, { session: a.code, to: 7, text: 'Hallo' })).status, 403);
  assert.equal((await foreign('POST', `/api/classes/${klasse.code}/messages`, { session: a.code, to: 7, text: 'Hallo Genf' }, { 'X-Leyonet-Writer': a.writer })).status, 201);
  // Lesen: nicht ohne eigene Session, nicht mit fremdem Code ohne Schreibrecht.
  assert.equal((await foreign('GET', `/api/classes/${klasse.code}/messages`)).status, 403);
  assert.equal((await foreign('GET', `/api/classes/${klasse.code}/messages?session=${b.code}`)).status, 403);
  const list = (await foreign('GET', `/api/classes/${klasse.code}/messages?session=${b.code}`, undefined, { 'X-Leyonet-Writer': b.writer })).data;
  assert.deepEqual(list.map((m) => [m.from, m.to, m.text]), [[3, 7, 'Hallo Genf']]);
  assert.equal((await foreign('GET', `/api/classes/${klasse.code}/messages?after=${list[0].id}&session=${b.code}`, undefined, { 'X-Leyonet-Writer': b.writer })).data.length, 0);
  // Nachricht an einen dritten Standort: Genf sieht nur, dass sie unterwegs ist, nicht den Inhalt.
  assert.equal((await foreign('POST', `/api/classes/${klasse.code}/messages`, { session: a.code, to: 12, subject: 'Geheim', text: 'Nur für 12' }, { 'X-Leyonet-Writer': a.writer })).status, 201);
  const seen = (await foreign('GET', `/api/classes/${klasse.code}/messages?session=${b.code}`, undefined, { 'X-Leyonet-Writer': b.writer })).data.at(-1);
  assert.deepEqual([seen.from, seen.to, seen.hidden, 'text' in seen, 'subject' in seen], [3, 12, true, false, false]);
  // Die Lehrperson (Zentrale) liest alles in der Admin-Konsole.
  const all = (await call('GET', `/api/admin/classes/${klasse.code}/messages`, undefined, token)).data;
  assert.equal(all.at(-1).text, 'Nur für 12');
  // An alle (-1) geht, unbekannte Ziele nicht.
  assert.equal((await foreign('POST', `/api/classes/${klasse.code}/messages`, { session: a.code, to: -1, text: 'An alle' }, { 'X-Leyonet-Writer': a.writer })).status, 201);
  assert.equal((await foreign('POST', `/api/classes/${klasse.code}/messages`, { session: a.code, to: -2, text: 'x' }, { 'X-Leyonet-Writer': a.writer })).status, 400);
  // Status vom Dashboard erscheint auf der Karte nur, wenn die Lehrperson sie zeigt.
  await call('POST', `/api/admin/classes/${klasse.code}/status`, { sites: { 3: { level: 'online', goals: 2, total: 4 }, 99: { level: 'x' } } }, token);
  assert.equal((await foreign('GET', `/api/classes/${klasse.code}/verbund`)).data.status, undefined);
  await call('PATCH', `/api/admin/classes/${klasse.code}`, { verbund: { showMap: true } }, token);
  assert.deepEqual((await foreign('GET', `/api/classes/${klasse.code}/verbund`)).data.status, { 3: { level: 'online', goals: 2, total: 4 } });
});

test('Klasse: Gültigkeit beim Anlegen wählen und später verlängern (höchstens 180 Tage ab heute)', async () => {
  const { token } = (await call('POST', '/api/admin/login', { password: 'test-admin-passwort' })).data;
  const day = 86_400_000;
  const created = (await call('POST', '/api/admin/classes', { label: 'INF24a', days: 3 }, token)).data;
  assert.ok(Math.abs(created.expires - created.created - 3 * day) < 1000);
  // Ohne Angabe gilt die Voreinstellung (14 Tage), ungültige Angaben ebenfalls.
  const standard = (await call('POST', '/api/admin/classes', { label: 'INF24b', days: 9999 }, token)).data;
  assert.ok(Math.abs(standard.expires - standard.created - 14 * day) < 1000);
  const longer = (await call('PATCH', `/api/admin/classes/${created.code}`, { extendDays: 7 }, token)).data;
  assert.ok(Math.abs(longer.expires - created.expires - 7 * day) < 1000);
  assert.equal(longer.label, 'INF24a');
  // Deckel: nie weiter als 180 Tage ab heute; ungültige Werte werden abgewiesen.
  const capped = (await call('PATCH', `/api/admin/classes/${created.code}`, { extendDays: 180 }, token)).data;
  assert.ok(capped.expires <= Date.now() + 180 * day);
  assert.equal((await call('PATCH', `/api/admin/classes/${created.code}`, { extendDays: 0 }, token)).data.error, 'badDays');
  assert.equal((await call('PATCH', `/api/admin/classes/${created.code}`, { extendDays: '7' }, token)).data.error, 'badDays');
  // Ohne Anmeldung nicht möglich.
  assert.equal((await call('PATCH', `/api/admin/classes/${created.code}`, { extendDays: 7 })).status, 401);
});

test('Prüfung: Code zum Beenden wird auf dem Server geprüft, mit begrenzten Versuchen und Sperre', async () => {
  const { token } = (await call('POST', '/api/admin/login', { password: 'test-admin-passwort' })).data;
  const crypto = require('node:crypto');
  const unlock = crypto.createHash('sha256').update('leyonet-pruefung:AB12CD').digest('hex');
  const learner = { ...project(0), tasks: { title: 'Code', goals: [], exam: { id: 'P-CODE', variant: '1', unlock } } };
  assert.equal((await call('POST', '/api/admin/exams', { label: 'X', learner, seats: 1, minutes: 20, unlock: { attempts: 0, lockMinutes: 5 } }, token)).data.unlock.attempts, 5);
  const exam = (await call('POST', '/api/admin/exams', { label: 'Code', learner, seats: 2, minutes: 20, unlock: { attempts: 2, lockMinutes: 0 }, seb: true, sebQuitLink: true }, token)).data;
  assert.deepEqual(exam.unlock, { attempts: 2, lockMinutes: 0 });
  assert.equal(exam.seb.quitLink, true);
  await call('POST', `/api/admin/exams/${exam.id}/start`, {}, token);
  // Ohne SEB kein Beitritt; SEB-Pflicht wieder aus, um den Ablauf ohne SEB zu testen.
  await call('POST', `/api/admin/exams/${exam.id}/seb`, { on: false }, token);
  const join = (await call('POST', '/api/exams/join', { start: true, seatCode: exam.seats[0].code })).data;
  assert.equal(join.exam.unlock.left, 2);
  // Der Prüfwert des Codes bleibt auf dem Server (sonst liesse sich der Code offline erraten).
  assert.equal(join.project.tasks.exam.unlock, undefined);
  assert.equal((await call('GET', `/api/sessions/${join.session}`)).data.project.tasks.exam.unlock, undefined);
  assert.equal((await call('POST', `/api/sessions/${join.session}/unlock`, { code: '  ' })).status, 400);
  assert.equal(join.exam.sebQuit, undefined);
  // Fremdes Gerät (ohne Schreib-Token) darf nicht raten.
  const foreign = await fetch(`${base}/api/sessions/${join.session}/unlock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"code":"AB12CD"}' });
  assert.equal(foreign.status, 409);
  const w1 = await call('POST', `/api/sessions/${join.session}/unlock`, { code: 'falsch' });
  assert.equal(w1.status, 403);
  assert.equal(w1.data.exam.unlock.left, 1);
  await call('POST', `/api/sessions/${join.session}/unlock`, { code: 'auch falsch' });
  // Gesperrt (0 Minuten = bis zur Freigabe): auch der richtige Code geht nicht mehr.
  const locked = await call('POST', `/api/sessions/${join.session}/unlock`, { code: 'ab12 cd' });
  assert.equal(locked.status, 423);
  assert.equal(locked.data.exam.unlock.lockedUntil, -1);
  const seats = (await call('GET', `/api/admin/exams/${exam.id}`, null, token)).data.seats;
  assert.equal(seats[0].unlockLocked, true);
  assert.equal(seats[0].unlockFails, 2);
  await call('POST', `/api/admin/exams/${exam.id}/seats/${seats[0].id}/unlock-reset`, {}, token);
  const ok = await call('POST', `/api/sessions/${join.session}/unlock`, { code: 'ab12 cd' });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.ok, true);
  // Regel ändern; ungültige Werte abgewiesen.
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/unlock`, { attempts: 99, lockMinutes: 1 }, token)).status, 400);
  assert.deepEqual((await call('POST', `/api/admin/exams/${exam.id}/unlock`, { attempts: 3, lockMinutes: 15 }, token)).data.unlock, { attempts: 3, lockMinutes: 15 });
  // Beenden-Link nur mit SEB; Schlüssel bleibt beim Umschalten.
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/seb`, { quitLink: true }, token)).status, 409);
  // Ungültige Anfrage erzeugt keinen neuen SEB-Schlüssel.
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/seb`, {}, token)).status, 400);
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/seb`, { on: 'ja' }, token)).status, 400);
  const on = (await call('POST', `/api/admin/exams/${exam.id}/seb`, { on: true }, token)).data;
  const toggled = (await call('POST', `/api/admin/exams/${exam.id}/seb`, { quitLink: true }, token)).data;
  assert.equal(toggled.seb.key, on.seb.key);
  assert.equal(toggled.seb.quitLink, true);
  // SEB neu verlangen und Hochladen ohne Angabe: Beenden-Link ist Vorgabe (sonst nach der Abgabe nur
  // «Schliessen» und eine leere Fläche im SEB).
  assert.equal(on.seb.quitLink, true);
  await call('POST', `/api/admin/exams/${exam.id}/seb`, { quitLink: false }, token);
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/seb`, { on: true }, token)).data.seb.quitLink, false, 'neuer Schlüssel behält «aus»');
  const plain = (await call('POST', '/api/admin/exams', { label: 'Ohne Angabe', learner, seats: 1, minutes: 20, seb: true }, token)).data;
  assert.equal(plain.seb.quitLink, true);
  const off = (await call('POST', '/api/admin/exams', { label: 'Bewusst aus', learner, seats: 1, minutes: 20, seb: true, sebQuitLink: false }, token)).data;
  assert.equal(off.seb.quitLink, false);
});

test('Prüfung mit Varianten: Ein Platz bekommt nur seine Variante, nie die der anderen', async () => {
  const { token } = (await call('POST', '/api/admin/login', { password: 'test-admin-passwort' })).data;
  const topo = (n) => ({ devices: Array.from({ length: n }, (_, i) => ({ id: `d${i + 1}` })), cables: [], nextId: n + 1 });
  const variants = ['01', '02', '03'].map((id, i) => ({ id, title: `Platz ${id}`, goals: [{ id: 'fehler-1', text: `Fehler ${id}`, points: 2 }], topology: topo(i + 2), raster: [] }));
  const learner = { ...project(0), tasks: { title: 'Varianten', goals: [], exam: { id: 'P-VAR', unlock: 'a'.repeat(64), variants } } };
  const exam = (await call('POST', '/api/admin/exams', { label: 'Var', learner, minutes: 20 }, token)).data;
  assert.equal(exam.seats.length, 3);
  await call('POST', `/api/admin/exams/${exam.id}/start`, {}, token);
  const join = (await call('POST', '/api/exams/join', { start: true, seatCode: exam.seats[1].code })).data;
  const text = JSON.stringify(join.project);
  assert.equal(join.project.tasks.exam.variants, undefined);
  assert.equal(join.project.tasks.exam.variant, '02');
  assert.equal(join.project.tasks.title, 'Platz 02');
  assert.equal(join.project.topology.devices.length, 3);
  assert.doesNotMatch(text, /Fehler 01|Fehler 03|"unlock"/);
  const again = (await call('GET', `/api/sessions/${join.session}`)).data;
  assert.doesNotMatch(JSON.stringify(again.project), /Fehler 01|Fehler 03|"unlock"|"variants"/);
});

let liveToken = null;
test('Klasse: Fortschritt per Lebenszeichen, Hilfe, Erkennen, Bearbeiten durch die Lehrperson', async () => {
  const { token } = (await call('POST', '/api/admin/login', { password: 'test-admin-passwort' })).data;
  liveToken = token;
  const cls = (await call('POST', '/api/admin/classes', { label: 'Live' }, token)).data;
  await call('PATCH', `/api/admin/classes/${cls.code}`, { verbund: { enabled: true, seatChoice: true } }, token);
  const s = (await call('POST', '/api/sessions', { project: project(2), classCode: cls.code, site: { seat: 3, label: 'Bern' } })).data;
  const solo = (await call('POST', '/api/sessions', { project: project(1) })).data;
  const row = async () => (await call('GET', `/api/admin/classes/${cls.code}/sessions`, null, token)).data.find((x) => x.code === s.code);

  // Fortschritt und Hilfe kommen mit dem Lebenszeichen, ohne Speichern; Unsinn wird verworfen.
  let ping = (await call('POST', `/api/sessions/${s.code}/ping`, { progress: { goals: 2, total: 4 }, help: true })).data;
  assert.equal(ping.help, true);
  assert.equal(ping.identify, false);
  assert.equal(ping.teacher, false);
  let r = await row();
  assert.deepEqual(r.progress, { goals: 2, total: 4 });
  assert.ok(r.help > 0);
  await call('POST', `/api/sessions/${s.code}/ping`, { progress: { goals: 9, total: 4 }, help: 'ja' });
  r = await row();
  assert.deepEqual(r.progress, { goals: 2, total: 4 });
  assert.ok(r.help > 0, 'nur true/false ändert die Hilfe-Anfrage');
  // Einzel-Session ausserhalb einer Klasse: keine Signale, nichts gespeichert.
  const soloPing = (await call('POST', `/api/sessions/${solo.code}/ping`, { progress: { goals: 1, total: 1 }, help: true })).data;
  assert.equal(soloPing.help, undefined);
  assert.equal((await call('POST', `/api/admin/sessions/${solo.code}/identify`, {}, token)).status, 409);

  // Lehrperson: Hilfe erledigen, Erkennen.
  assert.equal((await call('POST', `/api/admin/sessions/${s.code}/help`, {})).status, 401);
  assert.equal((await call('POST', `/api/admin/sessions/${s.code}/help`, {}, token)).data.help, false);
  assert.equal((await row()).help, null);
  // Erkennen: Blinkdauer wählbar (3–15 s, sonst 7 s), wird einmal zugestellt; die Lehrperson sieht den Stand.
  const idState = async () => (await call('GET', `/api/admin/sessions/${s.code}/identify`, null, token)).data;
  assert.equal((await call('GET', `/api/admin/sessions/${s.code}/identify`, null)).status, 401);
  assert.equal((await idState()).state, 'none');
  assert.equal((await call('POST', `/api/admin/sessions/${s.code}/identify`, { seconds: 99 }, token)).data.ms, 15_000);
  assert.equal((await call('POST', `/api/admin/sessions/${s.code}/identify`, { seconds: 'x' }, token)).data.ms, 7000);
  assert.equal((await call('POST', `/api/admin/sessions/${s.code}/identify`, { seconds: 5 }, token)).data.ms, 5000);
  assert.equal((await idState()).state, 'pending');
  ping = (await call('POST', `/api/sessions/${s.code}/ping`, {})).data;
  assert.equal(ping.identify, 5000);
  assert.equal(ping.help, false);
  const shown = await idState();
  assert.equal(shown.state, 'shown');
  assert.ok(shown.left > 4000 && shown.left <= 5000);
  ping = (await call('POST', `/api/sessions/${s.code}/ping`, {})).data;
  assert.equal(ping.identify, false, 'nur einmal zustellen');
  assert.equal((await call('GET', `/api/sessions/${s.code}/identify`, null)).status >= 400, true, 'Lernende sehen den Stand nicht über die eigene Route');
  const watched = (await call('GET', `/api/admin/sessions/${s.code}`, null, token)).data;
  assert.deepEqual(watched.site, { seat: 3, label: 'Bern' });
  assert.equal(watched.classCode, cls.code);

  // Bearbeiten: Lernende können solange nicht speichern und sehen den Stand der Lehrperson.
  assert.equal((await call('PUT', `/api/admin/sessions/${s.code}`, { project: project(5) })).status, 401);
  assert.equal((await call('PUT', `/api/admin/sessions/${s.code}`, { project: { kaputt: true } }, token)).status, 400);
  const edited = await call('PUT', `/api/admin/sessions/${s.code}`, { project: project(5) }, token);
  assert.equal(edited.status, 200);
  ping = (await call('POST', `/api/sessions/${s.code}/ping`, {})).data;
  assert.equal(ping.teacher, true);
  assert.equal(ping.updated, edited.data.updated);
  const blocked = await call('PUT', `/api/sessions/${s.code}`, { project: project(1) });
  assert.equal(blocked.status, 423);
  assert.equal(blocked.data.error, 'teacherEditing');
  assert.equal((await call('GET', `/api/sessions/${s.code}?watch=1`)).data.project.topology.devices.length, 5);
  assert.equal((await row()).teacher, true);
  await call('POST', `/api/admin/sessions/${s.code}/edit`, { active: false }, token);
  assert.equal((await call('POST', `/api/sessions/${s.code}/ping`, {})).data.teacher, false);
  assert.equal((await call('PUT', `/api/sessions/${s.code}`, { project: project(6) })).status, 200);
  await call('DELETE', `/api/admin/classes/${cls.code}`, null, token);
});

test('Sicherheits-Szenario: nur die Lehrperson startet, nur bekannte Angriffe, Ergebnis nur zum laufenden', async () => {
  // Anmeldung aus dem Test davor: Die Anmeldung ist begrenzt.
  const token = liveToken;
  const cls = (await call('POST', '/api/admin/classes', { label: 'Szenario' }, token)).data;
  const s = (await call('POST', '/api/sessions', { project: project(1), classCode: cls.code })).data;
  const solo = (await call('POST', '/api/sessions', { project: project(1) })).data;
  const url = `/api/admin/sessions/${s.code}/attack`;
  const ping = async (body) => (await call('POST', `/api/sessions/${s.code}/ping`, body)).data.attack;
  const row = async () => (await call('GET', `/api/admin/classes/${cls.code}/sessions`, null, token)).data.find((x) => x.code === s.code).attack;

  assert.equal(await ping({}), null);
  assert.equal((await call('POST', url, { kind: 'synFlood' })).status, 401);
  assert.equal((await call('POST', `/api/admin/sessions/${solo.code}/attack`, { kind: 'synFlood' }, token)).status, 409);
  for (const kind of ['rm -rf', 1, {}, undefined, '__proto__']) assert.equal((await call('POST', url, { kind }, token)).status, 400);
  // Lernende können weder starten noch ohne laufenden Angriff etwas melden.
  assert.equal(await ping({ attack: { id: 1, kind: 'synFlood', effect: 'effective' } }), null);
  assert.equal(await row(), null);

  assert.equal((await call('POST', url, { kind: 'synFlood' }, token)).status, 200);
  const running = await ping({});
  assert.equal(running.kind, 'synFlood');
  assert.deepEqual(await row(), { kind: 'synFlood', effect: null });
  // Ergebnis: nur bekannte Werte und nur zur richtigen Kennung.
  for (const attack of [{ id: running.id, effect: '<script>' }, { id: running.id + 1, effect: 'blocked' }, 'blocked', { id: String(running.id), effect: 'blocked' }]) await ping({ attack });
  assert.equal((await row()).effect, null);
  await ping({ attack: { id: running.id, effect: 'blocked' } });
  assert.deepEqual(await row(), { kind: 'synFlood', effect: 'blocked' });
  // Abwehr-Einsatz: Punkte und Dauer nur als ganze Zahlen im Bereich, nur einmal.
  for (const bad of [{ score: 5000, ms: 1000 }, { score: -1, ms: 1000 }, { score: 900, ms: 1e12 }, { score: '900', ms: 1000 }, { score: 900.5, ms: 1000 }, { score: 900 }]) await ping({ attack: { id: running.id, ...bad } });
  assert.equal((await row()).response, undefined);
  await ping({ attack: { id: running.id, score: 880, ms: 60_000 } });
  await ping({ attack: { id: running.id, score: 1200, ms: 1000 } });
  assert.deepEqual(await row(), { kind: 'synFlood', effect: 'blocked', response: { score: 880, ms: 60_000 } });
  // Neuer Angriff: neue Kennung, Ergebnis beginnt von vorn; beenden.
  await call('POST', url, { kind: 'arpSpoof' }, token);
  const next = await ping({ attack: { id: running.id, effect: 'blocked' } });
  assert.notEqual(next.id, running.id);
  assert.deepEqual(await row(), { kind: 'arpSpoof', effect: null });
  await call('POST', url, { kind: null }, token);
  assert.equal(await ping({}), null);
  // Nichts davon steht in der gespeicherten Session; die Arten passen zum Simulationskern.
  assert.doesNotMatch(JSON.stringify((await call('GET', `/api/sessions/${s.code}`)).data), /synFlood|arpSpoof/);
  const core = fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'model', 'types.ts'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, 'app.cjs'), 'utf8');
  const kinds = (text) => /ATTACK_KINDS = \[([^\]]+)\]/.exec(text)[1];
  assert.equal(kinds(server), kinds(core));
});

test('Physischer Vorfall: nur die Lehrperson, nur bekannte Arten und Anzahl, genau einmal zugestellt', async () => {
  const token = liveToken;
  const cls = (await call('POST', '/api/admin/classes', { label: 'Vorfall' }, token)).data;
  const s = (await call('POST', '/api/sessions', { project: project(3), classCode: cls.code })).data;
  const solo = (await call('POST', '/api/sessions', { project: project(1) })).data;
  const url = `/api/admin/sessions/${s.code}/incident`;
  const ping = async (body) => (await call('POST', `/api/sessions/${s.code}/ping`, body)).data.incident;
  const row = async () => (await call('GET', `/api/admin/classes/${cls.code}/sessions`, null, token)).data.find((x) => x.code === s.code).incident;

  assert.equal(await row(), null);
  assert.equal((await call('POST', url, { kind: 'fire', count: 2 })).status, 401);
  assert.equal((await call('POST', `/api/admin/sessions/${solo.code}/incident`, { kind: 'fire', count: 2 }, token)).status, 409);
  for (const kind of ['flood', 1, {}, undefined, '__proto__', 'synFlood']) assert.equal((await call('POST', url, { kind, count: 1 }, token)).status, 400);
  for (const count of [0, 11, 1.5, '2', -1, null]) assert.equal((await call('POST', url, { kind: 'fire', count }, token)).status, 400);
  assert.equal(await ping({}), undefined);

  // Solange die Lehrperson bearbeitet, wartet der Vorfall.
  await call('POST', `/api/admin/sessions/${s.code}/edit`, { active: true }, token);
  assert.equal((await call('POST', url, { kind: 'fire', count: 2 }, token)).status, 200);
  assert.equal(await ping({}), undefined);
  assert.equal((await row()).state, 'pending');
  await call('POST', `/api/admin/sessions/${s.code}/edit`, { active: false }, token);
  const got = await ping({});
  assert.equal(got.kind, 'fire');
  assert.equal(got.count, 2);
  assert.ok(Number.isInteger(got.seed) && got.seed > 0);
  // Nur einmal: Ein zweites Lebenszeichen bekommt ihn nicht noch einmal.
  assert.equal(await ping({}), undefined);
  assert.deepEqual(await row(), { kind: 'fire', count: 2, state: 'done', hit: null });
  // Rückmeldung nur ganze Zahlen 0–10 zur richtigen Kennung; der Startwert geht nicht an die Lehrperson-Liste.
  for (const incident of [{ id: got.id, hit: 99 }, { id: got.id + 1, hit: 1 }, { id: got.id, hit: '2' }, 'x']) await ping({ incident });
  assert.equal((await row()).hit, null);
  await ping({ incident: { id: got.id, hit: 2 } });
  assert.deepEqual(await row(), { kind: 'fire', count: 2, state: 'done', hit: 2 });
  assert.doesNotMatch(JSON.stringify(await row()), /seed/);
  // Abwehr-Einsatz zum Vorfall: Punkte und Dauer nur als ganze Zahlen im Bereich, nur zur richtigen Kennung, nur einmal.
  for (const bad of [{ id: got.id, score: 5000, ms: 1 }, { id: got.id, score: -1, ms: 1 }, { id: got.id, score: 900, ms: 1e12 }, { id: got.id + 1, score: 900, ms: 1 }, { id: got.id, score: '900', ms: 1 }, { id: got.id, score: 900 }, 'x']) await ping({ incidentResponse: bad });
  assert.equal((await row()).response, undefined);
  await ping({ incidentResponse: { id: got.id, score: 910, ms: 90_000 } });
  await ping({ incidentResponse: { id: got.id, score: 1200, ms: 1 } });
  assert.deepEqual((await row()).response, { score: 910, ms: 90_000 });
  // Beim Ansehen sieht die Lehrperson den Stand mit.
  assert.deepEqual((await call('GET', `/api/admin/sessions/${s.code}`, null, token)).data.incident, { kind: 'fire', count: 2, state: 'done', hit: 2, response: { score: 910, ms: 90_000 } });
  // Beim Bearbeiten schon angewendet: nur Namen (höchstens 10, je 60 Zeichen, ohne Steuerzeichen), auch während des Bearbeitens zugestellt.
  for (const victims of ['PC', [1], [''], ['x'.repeat(61)], Array(11).fill('PC'), ['a\nb']]) assert.equal((await call('POST', url, { kind: 'surge', count: 1, victims }, token)).status, 400);
  await call('POST', `/api/admin/sessions/${s.code}/edit`, { active: true }, token);
  const sent = await call('POST', url, { kind: 'surge', count: 2, victims: ['Switch 1', 'Router «A»'] }, token);
  assert.deepEqual(sent.data.incident, { kind: 'surge', count: 2, state: 'pending' });
  const notice = await ping({});
  assert.deepEqual(notice.victims, ['Switch 1', 'Router «A»']);
  assert.equal(notice.seed, undefined);
  assert.deepEqual(await row(), { kind: 'surge', count: 2, state: 'done', hit: 2 });
  await call('POST', `/api/admin/sessions/${s.code}/edit`, { active: false }, token);
  // Nichts davon in der gespeicherten Session; die Arten passen zum Simulationskern.
  assert.doesNotMatch(JSON.stringify((await call('GET', `/api/sessions/${s.code}`)).data), /incident/);
  const core = fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'tasks', 'incidents.ts'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, 'app.cjs'), 'utf8');
  const kinds = (text) => /INCIDENT_KINDS = \[([^\]]+)\]/.exec(text)[1];
  assert.equal(kinds(server), kinds(core));
  await call('DELETE', `/api/admin/classes/${cls.code}`, null, token);
});

test('Klasse: Bearbeiten überschreibt keinen neueren Stand, Lebenszeichen klein und begrenzt', async () => {
  // Gleiche Anmeldung wie oben (die Anmeldung ist pro Minute begrenzt).
  const token = liveToken;
  assert.ok(token);
  const cls = (await call('POST', '/api/admin/classes', { label: 'Stand' }, token)).data;
  const s = (await call('POST', '/api/sessions', { project: project(2), classCode: cls.code })).data;
  const loaded = (await call('GET', `/api/admin/sessions/${s.code}`, null, token)).data.updated;
  // Lernende speichern, ohne dass die Lehrperson schon bearbeitet: Ihr alter Stand darf nichts überschreiben.
  const saved = await call('PUT', `/api/sessions/${s.code}`, { project: project(8) });
  assert.equal(saved.status, 200);
  const stale = await call('PUT', `/api/admin/sessions/${s.code}`, { project: project(3), base: loaded }, token);
  assert.equal(stale.status, 409);
  assert.equal(stale.data.error, 'sessionChanged');
  assert.equal((await call('GET', `/api/sessions/${s.code}?watch=1`)).data.project.topology.devices.length, 8);
  const fresh = await call('PUT', `/api/admin/sessions/${s.code}`, { project: project(3), base: stale.data.updated }, token);
  assert.equal(fresh.status, 200);
  await call('POST', `/api/admin/sessions/${s.code}/edit`, { active: false }, token);
  // Lebenszeichen: grosser Inhalt abgewiesen, höchstens 40 pro Minute und Session.
  assert.equal((await call('POST', `/api/sessions/${s.code}/ping`, { progress: { goals: 1, total: 2 }, pad: 'x'.repeat(5000) })).status, 413);
  let last = 200;
  for (let i = 0; i < 45 && last !== 429; i++) last = (await call('POST', `/api/sessions/${s.code}/ping`, {})).status;
  assert.equal(last, 429);
  await call('DELETE', `/api/admin/classes/${cls.code}`, null, token);
});

test('Klasse: ein Gerät tritt nur einmal bei (Gerätekennung), sonst kommt die bisherige Session zurück', async () => {
  const token = liveToken;
  const cls = (await call('POST', '/api/admin/classes', { label: 'Einmal' }, token)).data;
  const device = 'A'.repeat(32);
  const first = await call('POST', '/api/sessions', { project: project(4), classCode: cls.code, device });
  assert.equal(first.status, 201);
  const again = await call('POST', '/api/sessions', { project: project(1), classCode: cls.code, device });
  assert.equal(again.status, 200);
  assert.equal(again.data.existing, true);
  assert.equal(again.data.code, first.data.code);
  assert.equal(again.data.project.topology.devices.length, 4, 'bisherige Arbeit, nicht die neue leere');
  assert.notEqual(again.data.writer, first.data.writer, 'neues Schreib-Token');
  // Das alte Token schreibt nicht mehr (das neue Gerätefenster hat übernommen).
  assert.equal((await foreign('PUT', `/api/sessions/${first.data.code}`, { project: project(2) }, { 'X-Leyonet-Writer': first.data.writer })).status, 409);
  // Ein anderes Gerät bekommt eine eigene Session; ungültige Kennungen werden ignoriert.
  const other = await call('POST', '/api/sessions', { project: project(1), classCode: cls.code, device: 'B'.repeat(32) });
  assert.notEqual(other.data.code, first.data.code);
  const junk = await call('POST', '/api/sessions', { project: project(1), classCode: cls.code, device: '<script>' });
  assert.equal(junk.status, 201);
  // Die Kennung erscheint nirgends in den Antworten der Lehrperson.
  const list = await call('GET', `/api/admin/classes/${cls.code}/sessions`, null, token);
  assert.ok(!/"device"/.test(JSON.stringify(list.data)));
  // Ohne Klasse keine Wirkung.
  const solo1 = await call('POST', '/api/sessions', { project: project(1), device });
  const solo2 = await call('POST', '/api/sessions', { project: project(1), device });
  assert.notEqual(solo1.data.code, solo2.data.code);
  await call('DELETE', `/api/admin/classes/${cls.code}`, null, token);
});

test('Prüfung: Beenden-Code mit PBKDF2 (neues Format) und Deckel für die Runden', async () => {
  // Eigene Adresse: Die Anmeldungen der anderen Tests zählen nicht mit.
  const login = await fetch(`${base}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '192.0.2.77' }, body: JSON.stringify({ password: 'test-admin-passwort' }) });
  const { token } = await login.json();
  const crypto = require('node:crypto');
  const salt = crypto.randomBytes(16);
  const value = crypto.pbkdf2Sync('leyonet-pruefung:K7Q2MXPA', salt, 2000, 32, 'sha256').toString('hex');
  const unlock = ['pbkdf2-sha256', 2000, salt.toString('hex'), value].join('$');
  const learner = { ...project(0), tasks: { title: 'Code2', goals: [], exam: { id: 'P-PBKDF2', variant: '1', unlock } } };
  const created = await call('POST', '/api/admin/exams', { label: 'PBKDF2', learner, seats: 1, minutes: 20, unlock: { attempts: 5, lockMinutes: 1 } }, token);
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const exam = created.data;
  await call('POST', `/api/admin/exams/${exam.id}/start`, {}, token);
  const join = (await call('POST', '/api/exams/join', { start: true, seatCode: exam.seats[0].code })).data;
  assert.equal((await call('POST', `/api/sessions/${join.session}/unlock`, { code: 'K7Q2MXPB' })).status, 403);
  assert.equal((await call('POST', `/api/sessions/${join.session}/unlock`, { code: 'k7q2 mxpa' })).status, 200);
  // Zu viele Runden in einer präparierten Datei: nie gültig (der Server rechnet nicht ewig).
  const huge = ['pbkdf2-sha256', 9999999, salt.toString('hex'), value].join('$');
  const other = (await call('POST', '/api/admin/exams', { label: 'Gross', learner: { ...learner, tasks: { ...learner.tasks, exam: { id: 'P-HUGE', variant: '1', unlock: huge } } }, seats: 1, minutes: 20 }, token)).data;
  await call('POST', `/api/admin/exams/${other.id}/start`, {}, token);
  const j2 = (await call('POST', '/api/exams/join', { start: true, seatCode: other.seats[0].code })).data;
  assert.equal((await call('POST', `/api/sessions/${j2.session}/unlock`, { code: 'K7Q2MXPA' })).status, 403);
});

/** Anmelden von eigener Adresse (das Login-Limit je Adresse ist durch die Tests davor ausgeschöpft). */
async function freshToken(ip) {
  const login = await fetch(`${base}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify({ password: 'test-admin-passwort' }) });
  return (await login.json()).token;
}

test('Prüfung: Gruppen mit Zeitfaktor, je Gruppe starten, Eckdaten nachträglich ändern', async () => {
  const token = await freshToken('192.0.2.81');
  const learner = { ...project(0), tasks: { title: 'Gruppen', goals: [], exam: { id: 'P-GRP', variant: '1' } } };
  // Ungültige Gruppen werden abgewiesen.
  assert.equal((await call('POST', '/api/admin/exams', { label: 'G', learner, minutes: 60, groups: [{ name: '', seats: 3 }] }, token)).data.error, 'badGroups');
  assert.equal((await call('POST', '/api/admin/exams', { label: 'G', learner, minutes: 60, groups: [{ name: 'X', seats: 3, factor: 5 }] }, token)).data.error, 'badGroups');
  assert.equal((await call('POST', '/api/admin/exams', { label: 'G', learner, minutes: 60, groups: [{ name: 'X', seats: 201 }] }, token)).data.error, 'badGroups');
  const exam = (
    await call('POST', '/api/admin/exams', { label: 'LB2 drei Klassen', learner, minutes: 60, groups: [{ name: 'INF1a', seats: 3 }, { name: 'ICT1b', seats: 2, factor: 1.5 }, { name: 'INF1c', seats: 2 }] }, token)
  ).data;
  assert.deepEqual(exam.seats.map((s) => s.id), ['A01', 'A02', 'A03', 'B01', 'B02', 'C01', 'C02']);
  assert.deepEqual(exam.groups.map((g) => [g.name, g.factor, g.seats]), [['INF1a', 1, 3], ['ICT1b', 1.5, 2], ['INF1c', 1, 2]]);
  const [a, b, c] = exam.groups;
  // Faktor der Gruppe: 60 × 1.5 = 90 Minuten; Nachteilsausgleich je Platz als Faktor und in Minuten zusätzlich.
  assert.equal(exam.seats.find((s) => s.id === 'B01').minutes, 90);
  let d = (await call('POST', `/api/admin/exams/${exam.id}/seats/A02/factor`, { factor: 1.25 }, token)).data;
  d = (await call('POST', `/api/admin/exams/${exam.id}/seats/A02/extra`, { minutes: 10 }, token)).data;
  assert.equal(d.seats.find((s) => s.id === 'A02').minutes, 85);
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/seats/A02/factor`, { factor: 0.5 }, token)).data.error, 'badFactor');

  // Nur die erste Klasse startet; die anderen warten.
  d = (await call('POST', `/api/admin/exams/${exam.id}/groups/${a.id}/start`, {}, token)).data;
  assert.equal(d.state, 'running');
  assert.equal((await call('POST', '/api/exams/join', { start: true, seatCode: exam.seats.find((s) => s.id === 'B01').code })).data.exam.state, 'waiting');
  const join = (await call('POST', '/api/exams/join', { start: true, seatCode: exam.seats[0].code })).data;
  assert.equal(join.exam.state, 'open');
  const until = join.exam.until;
  // Prüfungszeit nachträglich verlängern: gilt sofort für die laufenden Plätze.
  d = (await call('POST', `/api/admin/exams/${exam.id}/settings`, { minutes: 75, label: 'LB2 (neu)' }, token)).data;
  assert.equal(d.label, 'LB2 (neu)');
  assert.equal(d.minutes, 75);
  assert.equal(d.seats[0].until - until, 15 * 60_000);
  // Art lässt sich nach dem ersten Start nicht mehr ändern.
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/settings`, { mode: 'window' }, token)).data.error, 'alreadyStarted');
  // Gruppe beenden: Speichern gesperrt; danach «bereit», weil andere Klassen noch nicht gestartet haben.
  d = (await call('POST', `/api/admin/exams/${exam.id}/groups/${a.id}/end`, {}, token)).data;
  assert.equal(d.state, 'ready');
  assert.equal(d.groups[0].state, 'ended');
  assert.equal(d.seats[0].state, 'closed');
  // Gruppe mit Abgaben lässt sich nicht löschen und nicht unter die benutzten Plätze verkleinern.
  assert.equal((await call('DELETE', `/api/admin/exams/${exam.id}/groups/${a.id}`, null, token)).data.error, 'seatsInUse');
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/groups/${a.id}`, { seats: 0 }, token)).data.error, 'badSeats');
  // Unbenutzte Gruppe: umbenennen, vergrössern, verkleinern, löschen.
  d = (await call('POST', `/api/admin/exams/${exam.id}/groups/${c.id}`, { name: 'INF1d', seats: 4 }, token)).data;
  assert.deepEqual(d.seats.filter((s) => s.group === c.id).map((s) => s.id), ['C01', 'C02', 'C03', 'C04']);
  d = (await call('POST', `/api/admin/exams/${exam.id}/groups/${c.id}`, { seats: 1 }, token)).data;
  assert.equal(d.seats.filter((s) => s.group === c.id).length, 1);
  const dropped = exam.seats.find((s) => s.id === 'C02').code;
  assert.equal((await call('POST', '/api/exams/join', { start: true, seatCode: dropped })).status, 404);
  d = (await call('DELETE', `/api/admin/exams/${exam.id}/groups/${c.id}`, null, token)).data;
  assert.deepEqual(d.groups.map((g) => g.name), ['INF1a', 'ICT1b']);
  d = (await call('POST', `/api/admin/exams/${exam.id}/groups`, { name: 'INF1e', seats: 2 }, token)).data;
  assert.deepEqual(d.seats.filter((s) => s.group === d.groups[2].id).map((s) => s.id), ['C01', 'C02']);
  // Mehr Plätze als Varianten (Generator höchstens 60): Varianten reihum, auch ohne Gruppen.
  const two = { ...learner, tasks: { ...learner.tasks, exam: { id: 'P-V2', variants: [{ id: '01', title: 'V1' }, { id: '02', title: 'V2' }] } } };
  const cyc = (await call('POST', '/api/admin/exams', { label: 'Reihum', learner: two, minutes: 30, seats: 5 }, token)).data;
  assert.deepEqual(cyc.seats.map((s) => s.id), ['01', '02', '03', '04', '05']);
  const cycFile = JSON.parse(fs.readFileSync(path.join(dataDir, 'exams', `${cyc.id}.json`), 'utf8'));
  assert.deepEqual(cycFile.seats.map((s) => s.variant), ['01', '02', '01', '02', '01']);
  // Ohne Platzzahl wie bisher: je Variante ein Platz.
  const legacy = (await call('POST', '/api/admin/exams', { label: 'Je Variante', learner: two, minutes: 30 }, token)).data;
  assert.equal(legacy.seats.length, 2);
  await call('DELETE', `/api/admin/exams/${cyc.id}`, null, token);
  await call('DELETE', `/api/admin/exams/${legacy.id}`, null, token);
  // Faktor der Gruppe ändern: gilt für ihre Plätze.
  d = (await call('POST', `/api/admin/exams/${exam.id}/groups/${b.id}`, { factor: 2 }, token)).data;
  assert.equal(d.seats.find((s) => s.id === 'B01').minutes, 150);
  // Abgaben tragen den Gruppennamen und den Session-Code (Ansehen aus der Auswertung).
  const subs = (await call('GET', `/api/admin/exams/${exam.id}/submissions`, null, token)).data;
  assert.equal(subs.submissions[0].group, 'INF1a');
  assert.equal(subs.submissions[0].session, join.session);
  // Alle übrigen Gruppen auf einmal starten.
  d = (await call('POST', `/api/admin/exams/${exam.id}/start`, {}, token)).data;
  assert.ok(d.groups.every((g) => g.started || g.released));
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/start`, {}, token)).data.error, 'alreadyStarted');
  await call('DELETE', `/api/admin/exams/${exam.id}`, null, token);
});

test('Prüfung im Zeitfenster: Lernende beginnen, wann sie wollen; Fenster nachträglich ändern', async () => {
  const token = await freshToken('192.0.2.82');
  const learner = { ...project(0), tasks: { title: 'Fenster', goals: [], exam: { id: 'P-WIN', variant: '1' } } };
  const now = Date.now();
  assert.equal((await call('POST', '/api/admin/exams', { label: 'W', learner, minutes: 45, seats: 2, mode: 'window', opensAt: now, closesAt: now - 1 }, token)).data.error, 'badWindow');
  assert.equal((await call('POST', '/api/admin/exams', { label: 'W', learner, minutes: 45, seats: 2, mode: 'window', opensAt: now, closesAt: now + 90 * 86_400_000 }, token)).data.error, 'badWindow');
  const exam = (await call('POST', '/api/admin/exams', { label: 'Woche', learner, minutes: 45, seats: 2, mode: 'window', opensAt: now + 3_600_000, closesAt: now + 7 * 86_400_000 }, token)).data;
  assert.equal(exam.mode, 'window');
  assert.equal(exam.state, 'ready');
  // Vor dem Öffnen: warten, mit Angabe, wann es öffnet.
  const early = (await call('POST', '/api/exams/join', { start: true, seatCode: exam.seats[0].code })).data;
  assert.equal(early.exam.state, 'waiting');
  assert.equal(early.exam.opensAt, exam.opensAt);
  // Fenster nachträglich vorverlegen: jetzt offen. Die Zeit beginnt erst beim Beitreten.
  let d = (await call('POST', `/api/admin/exams/${exam.id}/settings`, { opensAt: now - 1000 }, token)).data;
  assert.equal(d.state, 'running');
  assert.equal(d.seats[0].start, null);
  const join = (await call('POST', '/api/exams/join', { start: true, seatCode: exam.seats[0].code })).data;
  assert.equal(join.exam.state, 'open');
  assert.ok(Math.abs(join.exam.until - Date.now() - 45 * 60_000) < 5000);
  d = (await call('GET', `/api/admin/exams/${exam.id}`, null, token)).data;
  assert.ok(d.seats[0].start > 0);
  assert.equal(d.seats[1].start, null);
  // Ohne Zeitgrenze je Person: Zeit bis zum Fensterende.
  d = (await call('POST', `/api/admin/exams/${exam.id}/settings`, { minutes: 0 }, token)).data;
  assert.equal(d.seats[0].until, d.closesAt);
  // Gruppenstart gibt es im Zeitfenster nicht.
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/groups/${d.groups[0].id}/start`, {}, token)).data.error, 'windowMode');
  // Abgabe: danach nimmt der Server nichts mehr an.
  const sub = await call('POST', `/api/sessions/${join.session}/submit`, { project: learner });
  assert.equal(sub.status, 200);
  assert.equal((await call('PUT', `/api/sessions/${join.session}`, { project: learner })).status, 423);
  // Beenden schliesst das Fenster: wer noch nicht begonnen hat, kommt nicht mehr hinein.
  d = (await call('POST', `/api/admin/exams/${exam.id}/end`, {}, token)).data;
  assert.equal(d.state, 'ended');
  assert.equal((await call('POST', '/api/exams/join', { start: true, seatCode: exam.seats[1].code })).data.exam.state, 'closed');
  // Ältere Prüfungsdateien ohne Gruppen bleiben lesbar (eine Gruppe).
  const plain = (await call('POST', '/api/admin/exams', { label: 'Alt', learner, minutes: 10, seats: 2 }, token)).data;
  const file = path.join(dataDir, 'exams', `${plain.id}.json`);
  const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete stored.groups;
  delete stored.mode;
  for (const s of stored.seats) delete s.group;
  fs.writeFileSync(file, JSON.stringify(stored));
  const list = (await call('GET', '/api/admin/exams', null, token)).data;
  assert.equal(list.find((e) => e.id === plain.id).groups.length, 1);
  assert.equal((await call('POST', `/api/admin/exams/${plain.id}/start`, {}, token)).data.state, 'running');
  await call('DELETE', `/api/admin/exams/${exam.id}`, null, token);
  await call('DELETE', `/api/admin/exams/${plain.id}`, null, token);
});

test('Prüfung mit SEB: Passwörter der SEB-Datei verschlüsselt gespeichert, nur für die Lehrperson', async () => {
  const token = await freshToken('192.0.2.83');
  const learner = { ...project(0), tasks: { title: 'SEB-PW', goals: [], exam: { id: 'P-SEBPW', variant: '1' } } };
  const plain = (await call('POST', '/api/admin/exams', { label: 'Ohne SEB', learner, seats: 1, minutes: 30 }, token)).data;
  assert.equal((await call('POST', `/api/admin/exams/${plain.id}/seb/secrets`, { admin: 'x' }, token)).data.error, 'sebOff');
  const exam = (await call('POST', '/api/admin/exams', { label: 'Mit SEB', learner, seats: 1, minutes: 30, seb: true }, token)).data;
  assert.equal(exam.seb.secrets, false);
  assert.equal((await call('GET', `/api/admin/exams/${exam.id}/sheet`, null, token)).data.seb, null);
  // Ungültige Werte (Steuerzeichen, zu lang, kein Text) werden abgewiesen.
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/seb/secrets`, { admin: 'a\nb' }, token)).status, 400);
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/seb/secrets`, { quit: 'x'.repeat(129) }, token)).status, 400);
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/seb/secrets`, { settings: 42 }, token)).status, 400);
  // Ohne Anmeldung nichts.
  assert.equal((await call('POST', `/api/admin/exams/${exam.id}/seb/secrets`, { admin: 'x' })).status, 401);
  const saved = (await call('POST', `/api/admin/exams/${exam.id}/seb/secrets`, { settings: 'START-1234', admin: 'ADMIN-5678', quit: 'a'.repeat(64) }, token)).data;
  assert.equal(saved.seb.secrets, true);
  // Klartext steht nicht in der Datei auf dem Server.
  const raw = fs.readFileSync(path.join(dataDir, 'exams', `${exam.id}.json`), 'utf8');
  assert.doesNotMatch(raw, /START-1234|ADMIN-5678/);
  const sheet = (await call('GET', `/api/admin/exams/${exam.id}/sheet`, null, token)).data;
  assert.deepEqual({ ...sheet.seb, saved: 0 }, { settings: 'START-1234', admin: 'ADMIN-5678', quit: 'a'.repeat(64), saved: 0 });
  assert.equal((await call('GET', `/api/admin/exams/${exam.id}/sheet`)).status, 401);
  // Lernende sehen die Passwörter nicht (weder beim Beitreten noch in der Übersicht ohne Anmeldung).
  const join = await call('POST', '/api/exams/join', { start: true, seatCode: exam.seats[0].code });
  assert.doesNotMatch(JSON.stringify(join.data), /START-1234|ADMIN-5678/);
  // SEB ausschalten löscht die Passwörter.
  const off = (await call('POST', `/api/admin/exams/${exam.id}/seb`, { on: false }, token)).data;
  assert.equal(off.seb, null);
  assert.doesNotMatch(fs.readFileSync(path.join(dataDir, 'exams', `${exam.id}.json`), 'utf8'), /sebSecrets/);
  await call('DELETE', `/api/admin/exams/${exam.id}`, null, token);
  await call('DELETE', `/api/admin/exams/${plain.id}`, null, token);
});

test('Prüfung: Gruppe freigeben, selbst starten, Nachprüfung mit «starten bis» und neuem SEB-Schlüssel', async () => {
  const token = await freshToken('192.0.2.84');
  const learner = { ...project(0), tasks: { title: 'Nach', goals: [], exam: { id: 'P-NACH', variant: '1' } } };
  const seb = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 SEB/3.8' };
  const exam = (await call('POST', '/api/admin/exams', { label: 'Nach', learner, seats: 2, minutes: 30, seb: true }, token)).data;
  const g1 = exam.groups[0].id;
  // Vor der Freigabe: «Prüfung starten» bewirkt nichts.
  const early = (await foreign('POST', '/api/exams/join', { start: true, seatCode: exam.seats[0].code, sebKey: exam.seb.key }, seb)).data;
  assert.equal(early.exam.state, 'waiting');
  let d = (await call('POST', `/api/admin/exams/${exam.id}/groups/${g1}/release`, {}, token)).data;
  assert.ok(d.groups[0].released);
  assert.equal(d.groups[0].state, 'running');
  const first = (await foreign('POST', '/api/exams/join', { start: true, seatCode: exam.seats[0].code, sebKey: exam.seb.key }, seb)).data;
  assert.ok(first.session);
  // Hauptprüfung beenden: Platz 02 hat nie begonnen und ist nun geschlossen; der SEB-Schlüssel ist verworfen.
  d = (await call('POST', `/api/admin/exams/${exam.id}/groups/${g1}/end`, {}, token)).data;
  assert.equal(d.state, 'ended');
  assert.equal(d.seb.key, null);
  assert.equal(d.seb.quitLink, true, 'Beenden-Link bleibt beim Ende erhalten');
  assert.equal(d.seats.find((s) => s.id === '02').state, 'closed');

  // Nachprüfung: ungültiges «starten bis» abgewiesen.
  const now = Date.now();
  for (const closesAt of [now - 1000, now + 61 * 86_400_000, 'morgen', 1.5]) {
    assert.equal((await call('POST', `/api/admin/exams/${exam.id}/groups`, { name: 'Nachprüfung', seats: 1, release: true, closesAt }, token)).status, 400);
  }
  const closesAt = now + 7 * 86_400_000;
  d = (await call('POST', `/api/admin/exams/${exam.id}/groups`, { name: 'Nachprüfung', seats: 2, release: true, closesAt }, token)).data;
  const late = d.groups.find((g) => g.name === 'Nachprüfung');
  assert.equal(late.closesAt, closesAt);
  assert.equal(d.state, 'running');
  assert.ok(d.seb.key && d.seb.key !== exam.seb.key, 'neuer SEB-Schlüssel für die Nachprüfung');
  assert.equal(d.seb.quitLink, true);
  const lateSeats = d.seats.filter((s) => s.group === late.id);
  assert.ok(lateSeats.every((s) => s.state === 'ready'));
  // Alte SEB-Datei gilt nicht mehr, neue schon; Uhr ab dem eigenen Start.
  assert.equal((await foreign('POST', '/api/exams/join', { start: true, seatCode: lateSeats[0].code, sebKey: exam.seb.key }, seb)).data.error, 'sebRequired');
  const ready = (await foreign('POST', '/api/exams/join', { seatCode: lateSeats[0].code, sebKey: d.seb.key }, seb)).data;
  assert.equal(ready.exam.state, 'ready');
  assert.equal(ready.exam.closesAt, closesAt);
  const go = (await foreign('POST', '/api/exams/join', { start: true, seatCode: lateSeats[0].code, sebKey: d.seb.key }, seb)).data;
  assert.equal(go.exam.state, 'open');
  assert.ok(Math.abs(go.exam.until - Date.now() - 30 * 60_000) < 5000);
  // «Starten bis» vorbei: wer nicht begonnen hat, ist geschlossen; wer arbeitet, arbeitet weiter.
  const file = path.join(dataDir, 'exams', `${exam.id}.json`);
  const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
  stored.groups.find((g) => g.id === late.id).closesAt = Date.now() - 1000;
  fs.writeFileSync(file, JSON.stringify(stored));
  d = (await call('GET', `/api/admin/exams/${exam.id}`, null, token)).data;
  assert.equal(d.seats.find((s) => s.id === lateSeats[1].id).state, 'closed');
  assert.equal(d.seats.find((s) => s.id === lateSeats[0].id).state, 'open');
  // Nochmals freigeben mit neuem Datum öffnet die übrigen Plätze wieder.
  d = (await call('POST', `/api/admin/exams/${exam.id}/groups/${late.id}/release`, { closesAt: Date.now() + 86_400_000 }, token)).data;
  assert.equal(d.seats.find((s) => s.id === lateSeats[1].id).state, 'ready');
  await call('DELETE', `/api/admin/exams/${exam.id}`, null, token);
});

test('Prüfung: Nachkorrektur auf dem Server (für Sicherung und Archiv), nur eigene Plätze, gelöscht mit der Prüfung', async () => {
  const token = await freshToken('192.0.2.85');
  const learner = { ...project(0), tasks: { title: 'Korr', goals: [], exam: { id: 'P-KORR', variant: '1' } } };
  const exam = (await call('POST', '/api/admin/exams', { label: 'Korr', learner, seats: 4, minutes: 30 }, token)).data;
  const [a, b, c, d] = exam.seats.map((s) => s.id);
  const url = `/api/admin/exams/${exam.id}/corrections`;
  assert.equal((await call('POST', url, { corrections: { [a]: { points: { g1: 1 } } } })).status, 401);
  for (const bad of [{}, { corrections: [] }, { corrections: { [a]: { points: { g1: -1 } } } }, { corrections: { [a]: { points: { '../x': 1 } } } }, { corrections: { [a]: { notes: { g1: 5 } } } }, { corrections: { [a]: 'x' } }]) {
    assert.equal((await call('POST', url, bad, token)).status, 400, JSON.stringify(bad));
  }
  assert.equal((await call('POST', url, { corrections: { XX: { comment: 'x' } } }, token)).data.error, 'unknownSeat');
  assert.equal((await call('POST', url, { corrections: { [a]: { points: { g1: 1.5 }, notes: { g1: 'Gateway fehlt', g2: '  ' }, comment: 'Gut' }, [b]: { comment: 'B' } } }, token)).data.count, 2);
  // Nur die geschickten Plätze ändern sich; leer löscht.
  assert.equal((await call('POST', url, { corrections: { [b]: {} } }, token)).data.count, 1);
  const subs = (await call('GET', `/api/admin/exams/${exam.id}/submissions`, null, token)).data;
  assert.deepEqual(subs.corrections, { [a]: { points: { g1: 1.5 }, notes: { g1: 'Gateway fehlt' }, comment: 'Gut' } });
  assert.equal(subs.results, null);
  // Zu gross: abgewiesen.
  const big = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`g${i}`, 'x'.repeat(2000)]));
  assert.equal((await call('POST', url, { corrections: { [a]: { notes: big }, [b]: { notes: big }, [c]: { notes: big }, [d]: { notes: big } } }, token)).status, 413);
  const file = path.join(dataDir, 'exams', `${exam.id}.corrections`);
  assert.ok(fs.existsSync(file));
  await call('DELETE', `/api/admin/exams/${exam.id}`, null, token);
  assert.ok(!fs.existsSync(file));
});
