'use strict';
// Verschlüsselter Datenordner (DATA_KEY): npm run test:server
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-verschl-'));
process.env.DATA_DIR = dataDir;
process.env.ADMIN_PASSWORD = 'test-admin-passwort';
delete process.env.DATA_KEY;
const { createServer } = require('./app.cjs');
const storage = require('./storage.cjs');

const KEY = 'k'.repeat(20) + 'Zufall-und-lang-genug-1234567890';
const project = () => ({ meta: { format: 'netzwerk-simulator', version: 1 }, topology: { devices: [{ id: 'd1' }], cables: [], nextId: 2 }, configuration: {} });
const servers = [];

async function start(key) {
  if (key === undefined) delete process.env.DATA_KEY;
  else process.env.DATA_KEY = key;
  const server = createServer();
  servers.push(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  await server.ready;
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, body, token) => {
    const res = await fetch(base + url, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  return { server, call };
}
const stop = (server) => new Promise((resolve) => server.close(resolve));

after(async () => {
  for (const s of servers) if (s.listening) await stop(s);
  delete process.env.DATA_KEY;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

/** Alle JSON-Dateien des Datenordners (ohne Website-Statistik). */
function dataFiles(dir = dataDir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'stats' ? [] : dataFiles(p);
    return e.name.endsWith('.json') ? [p] : [];
  });
}

test('Speicherschicht: verschlüsselt, Klartext bleibt lesbar, falscher Schlüssel liest nichts', () => {
  const key = require('node:crypto').scryptSync('a'.repeat(40), 'x', 32);
  const other = require('node:crypto').scryptSync('b'.repeat(40), 'x', 32);
  const box = storage.encode({ geheim: 'Lösung 192.168.1.1' }, key);
  assert.ok(storage.isEncrypted(box));
  assert.equal(box.includes(Buffer.from('Lösung')), false);
  assert.deepEqual(storage.decode(box, key), { geheim: 'Lösung 192.168.1.1' });
  assert.throws(() => storage.decode(box, other));
  assert.throws(() => storage.decode(box, null));
  // Zwei Schreibvorgänge desselben Inhalts ergeben verschiedene Dateien (zufälliger IV).
  assert.notDeepEqual(storage.encode({ a: 1 }, key), storage.encode({ a: 1 }, key));
  // Verändertes Chiffrat fällt auf (GCM-Tag).
  box[box.length - 1] ^= 1;
  assert.throws(() => storage.decode(box, key));
  assert.deepEqual(storage.decode(Buffer.from('{"alt":true}'), key), { alt: true });
});

test('DATA_KEY: vorhandene Daten werden verschlüsselt, alles bleibt nutzbar, ohne Schlüssel startet der Server nicht', async () => {
  // 1. Ohne Verschlüsselung: Session und Prüfung anlegen (Klartext auf der Platte).
  let { server, call } = await start(undefined);
  const { code } = (await call('POST', '/api/sessions', { project: project() })).data;
  const token = (await call('POST', '/api/admin/login', { password: 'test-admin-passwort' })).data.token;
  const learner = { ...project(), tasks: { title: 'LB-Geheim', goals: [], exam: { id: 'P-ENC', variant: '1' } } };
  const exam = (await call('POST', '/api/admin/exams', { label: 'Klasse Geheim', learner, minutes: 30, seats: 2 }, token)).data;
  assert.ok(exam.id);
  assert.ok(dataFiles().some((f) => fs.readFileSync(f, 'utf8').includes('Klasse Geheim')));
  await stop(server);

  // 2. Zu kurzer Schlüssel: kein Start.
  process.env.DATA_KEY = 'kurz';
  assert.throws(() => createServer(), /zu kurz/);

  // 3. Mit DATA_KEY: beim Start alles verschlüsselt, Daten weiter lesbar.
  ({ server, call } = await start(KEY));
  for (const file of dataFiles()) {
    const buf = fs.readFileSync(file);
    assert.ok(storage.isEncrypted(buf), `${path.relative(dataDir, file)} ist nicht verschlüsselt`);
    assert.equal(buf.includes(Buffer.from('Klasse Geheim')), false);
  }
  assert.equal((await call('GET', `/api/sessions/${code}?watch=1`)).status, 200);
  const token2 = (await call('POST', '/api/admin/login', { password: 'test-admin-passwort' })).data.token;
  const list = (await call('GET', '/api/admin/exams', null, token2)).data;
  assert.ok(JSON.stringify(list).includes('Klasse Geheim'));
  assert.equal((await call('GET', '/api/admin/me', null, token2)).data.encrypted, true);
  // Neue Einträge werden gleich verschlüsselt geschrieben.
  const fresh = (await call('POST', '/api/sessions', { project: project() })).data.code;
  assert.equal((await call('GET', `/api/sessions/${fresh}?watch=1`)).status, 200);
  for (const file of dataFiles()) assert.ok(storage.isEncrypted(fs.readFileSync(file)));
  await stop(server);

  // 4. Ohne oder mit falschem Schlüssel: Start verweigert, keine Datei gelöscht.
  const before = dataFiles().length;
  delete process.env.DATA_KEY;
  assert.throws(() => createServer(), /DATA_KEY fehlt/);
  process.env.DATA_KEY = 'falsch-'.repeat(8);
  assert.throws(() => createServer(), /passt nicht/);
  assert.equal(dataFiles().length, before);

  // 5. Mit dem richtigen Schlüssel wieder alles da (auch nach dem Aufräumen).
  ({ server, call } = await start(KEY));
  assert.equal((await call('GET', `/api/sessions/${code}?watch=1`)).status, 200);
  assert.equal(dataFiles().length, before);
  await stop(server);
});
