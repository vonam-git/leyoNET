'use strict';
// Schutz gegen Überlastung ohne Anmeldung: npm run test:server
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-limits-'));
process.env.DATA_DIR = dataDir;
process.env.ADMIN_PASSWORD = 'test-admin-passwort';
process.env.MAX_SESSIONS = '4';
process.env.MAX_STORAGE_MB = '1';

// Vorhandene Daten vor dem Start: eine gültige und eine abgelaufene Session.
fs.mkdirSync(path.join(dataDir, 'sessions'), { recursive: true });
const project = (n = 1, pad = 0) => ({ meta: { format: 'netzwerk-simulator', version: 1 }, topology: { devices: Array.from({ length: n }, (_, i) => ({ id: `d${i + 1}`, ...(pad ? { note: 'x'.repeat(pad) } : {}) })), cables: [], nextId: n + 1 }, configuration: {} });
const old = { code: 'AAAA-AAAA', created: 1, updated: 1, expires: Date.now() + 3_600_000, classCode: null, project: project() };
fs.writeFileSync(path.join(dataDir, 'sessions', 'AAAA-AAAA.json'), JSON.stringify(old));
fs.writeFileSync(path.join(dataDir, 'sessions', 'BBBB-BBBB.json'), JSON.stringify({ ...old, code: 'BBBB-BBBB', expires: 5 }));

const { createServer } = require('./app.cjs');
let server;
let base;

/** Schreib-Tokens wie im Browser: aus Antworten merken und bei Sessions mitschicken. */
const writers = new Map();
const sessionOf = (url) => (/\/api\/sessions\/([^/?]+)/.exec(url)?.[1] ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

async function call(method, url, body, headers = {}) {
  const key = sessionOf(url);
  const writer = key && writers.get(key);
  const res = await fetch(base + url, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(headers), ...(writer ? { 'X-Leyonet-Writer': writer } : {}) },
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
  return { status: res.status, data };
}

before(async () => {
  server = createServer();
  await server.ready;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.closeAllConnections();
  server.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('Verzeichnis beim Start: vorhandene Sessions gezählt, abgelaufene gelöscht', async () => {
  assert.equal(fs.existsSync(path.join(dataDir, 'sessions', 'BBBB-BBBB.json')), false);
  const login = await call('POST', '/api/admin/login', { password: 'test-admin-passwort' });
  const overview = await call('GET', '/api/admin/overview', undefined, { Authorization: `Bearer ${login.data.token}` });
  assert.equal(overview.data.sessions, 1);
  assert.equal(overview.data.storage.maxSessions, 4);
  assert.ok(overview.data.storage.bytes > 0);
  assert.equal((await call('GET', '/api/sessions/AAAA-AAAA')).data.code, 'AAAA-AAAA');
});

test('zu grosse Projekte werden abgewiesen (413)', async () => {
  // Der Server antwortet sofort mit 413 und schliesst die Verbindung, ohne den Rest zu lesen. Sendet der
  // Client dann noch, meldet sein Betriebssystem manchmal EPIPE/ECONNRESET statt der Antwort (oft auf macOS):
  // Auch das heisst «abgewiesen». Gespeichert wurde in jedem Fall nichts.
  const before = (await call('GET', '/api/config')).status;
  assert.equal(before, 200);
  let status;
  try {
    status = (await call('POST', '/api/sessions', { project: project(1, 1_100_000) }, { 'X-Forwarded-For': '192.0.2.10' })).status;
  } catch (error) {
    const code = error?.cause?.code;
    assert.ok(code === 'EPIPE' || code === 'ECONNRESET', `unerwarteter Fehler: ${code ?? error}`);
    status = 413;
  }
  assert.equal(status, 413);
});

test('Gesamtgrenze: Platz und Anzahl voll → 507, Löschen gibt wieder frei', async () => {
  const xff = { 'X-Forwarded-For': '192.0.2.11' };
  // 1 MB Speicher: zwei Projekte mit je ~400 KB passen, das dritte nicht.
  const a = await call('POST', '/api/sessions', { project: project(1, 400_000) }, xff);
  const b = await call('POST', '/api/sessions', { project: project(1, 400_000) }, xff);
  assert.equal(a.status, 201);
  assert.equal(b.status, 201);
  const c = await call('POST', '/api/sessions', { project: project(1, 400_000) }, xff);
  assert.deepEqual([c.status, c.data.error], [507, 'storageFull']);
  // Ein bestehendes Projekt vergrössern geht ebenfalls nicht.
  assert.equal((await call('PUT', `/api/sessions/${a.data.code}`, { project: project(1, 700_000) }, xff)).status, 507);
  // Kleine Sessions bis zur Höchstzahl (4), dann voll.
  assert.equal((await call('POST', '/api/sessions', { project: project() }, xff)).status, 201);
  assert.equal((await call('POST', '/api/sessions', { project: project() }, xff)).status, 507);
  // Löschen gibt Platz frei.
  assert.equal((await call('DELETE', `/api/sessions/${b.data.code}`, undefined, xff)).status, 200);
  assert.equal((await call('POST', '/api/sessions', { project: project() }, xff)).status, 201);
});

test('Ratenbegrenzung je Adresse hinter dem Proxy (X-Forwarded-For)', async () => {
  // Neue Sessions: höchstens 60 pro Minute und Adresse; die Speichergrenze ist hier schon erreicht (507),
  // gezählt werden die Anfragen trotzdem.
  const one = { 'X-Forwarded-For': '203.0.113.5, 198.51.100.7' };
  let last;
  for (let i = 0; i < 61; i++) last = await call('POST', '/api/sessions', { project: project() }, one);
  assert.equal(last.status, 429);
  // Eine andere Adresse ist nicht betroffen; der erste (vom Absender gefälschte) Eintrag zählt nicht.
  const other = await call('POST', '/api/sessions', { project: project() }, { 'X-Forwarded-For': '203.0.113.5, 198.51.100.8' });
  assert.notEqual(other.status, 429);
});

test('Prüfungsplätze funktionieren auch bei vollem Speicher', async () => {
  const login = await call('POST', '/api/admin/login', { password: 'test-admin-passwort' });
  const auth = { Authorization: `Bearer ${login.data.token}` };
  const learner = { ...project(), tasks: { title: 'P', goals: [], exam: { id: 'E1', minutes: 10 } } };
  const exam = await call('POST', '/api/admin/exams', { label: 'Test', learner, seats: 1, minutes: 30 }, auth);
  assert.equal(exam.status, 201);
  await call('POST', `/api/admin/exams/${exam.data.id}/start`, undefined, auth);
  const join = await call('POST', '/api/exams/join', { start: true, seatCode: exam.data.seats[0].code }, { 'X-Forwarded-For': '192.0.2.20' });
  assert.ok(join.data.session);
  const save = await call('PUT', `/api/sessions/${join.data.session}`, { project: learner }, { 'X-Forwarded-For': '192.0.2.20' });
  assert.equal(save.status, 200);
});

test('nur JSON-Objekte; Sicherheits-Köpfe gesetzt', async () => {
  for (const body of ['null', '42', '[1,2]', '"x"']) {
    const res = await fetch(`${base}/api/sessions`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '192.0.2.30' }, body });
    assert.equal(res.status, 400, body);
  }
  const res = await fetch(`${base}/`);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.match(res.headers.get('strict-transport-security') || '', /max-age=/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

test('Anmeldung: auch insgesamt begrenzt (viele gefälschte Adressen helfen nicht)', async () => {
  let last;
  for (let i = 0; i < 31; i++) last = await call('POST', '/api/admin/login', { password: 'falsch' }, { 'X-Forwarded-For': `198.51.100.${i}` });
  assert.equal(last.status, 429);
});
