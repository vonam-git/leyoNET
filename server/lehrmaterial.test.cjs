'use strict';
// Lehrmaterial (Schulungsvideos für Lehrpersonen): Code in der Admin-Konsole, Zugang von leyonet.ch.
// npm run test:server
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-lehrmaterial-'));
process.env.DATA_DIR = dataDir;
process.env.ADMIN_PASSWORD = 'test-admin-passwort';
process.env.STATS_ORIGINS = 'https://leyonet.ch';
process.env.STATS_GITHUB_REPO = 'off';
const { createServer } = require('./app.cjs');

let server;
let base;
let admin;
const SITE = 'https://leyonet.ch';

const call = (method, p, body, token = admin) =>
  fetch(`${base}/api/admin/${p}`, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
/** Wie die Website: text/plain (keine Vorabanfrage), Origin leyonet.ch. */
const zugang = (code, origin = SITE) => fetch(`${base}/api/lehrmaterial/zugang`, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8', Origin: origin }, body: JSON.stringify({ code }) });
async function upload(name, buf) {
  const res = await call('POST', `lehrmaterial/dateien/${name}`, { offset: 0, daten: buf.toString('base64'), ende: true });
  return res;
}

before(async () => {
  server = createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const res = await fetch(`${base}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'test-admin-passwort' }) });
  admin = (await res.json()).token;
});

after(() => {
  server.closeAllConnections();
  server.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('Admin sieht den Code; Website erhält mit richtigem Code ein Token und den Katalog', async () => {
  const info = await (await call('GET', 'lehrmaterial')).json();
  assert.match(info.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(info.canManage, true);

  const video = Buffer.alloc(5000, 7);
  assert.equal((await upload('video-1.mp4', video)).status, 200);
  assert.equal((await upload('video-1-de.vtt', Buffer.from('WEBVTT\n'))).status, 200);
  const katalog = { videos: [{ id: 'v1', titel: { de: 'Einführung', en: 'Introduction' }, datei: 'video-1.mp4', untertitel: { de: 'video-1-de.vtt', en: 'fehlt.vtt' }, kapitel: [{ t: 12.4, de: 'Start' }], extra: '<script>' }, { datei: '../app.cjs' }] };
  assert.equal((await upload('katalog.json', Buffer.from(JSON.stringify(katalog)))).status, 200);

  const wrong = await zugang('AAAA-BBBB-CCCC');
  assert.equal(wrong.status, 403);
  const res = await zugang(info.code.toLowerCase().replace(/-/g, ' '));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), SITE);
  const data = await res.json();
  assert.equal(data.videos.length, 1, 'nur gültige Einträge mit vorhandener Datei');
  assert.deepEqual(data.videos[0].untertitel, { de: 'video-1-de.vtt' });
  assert.deepEqual(data.videos[0].kapitel, [{ t: 12, de: 'Start', en: 'Start' }]);
  assert.equal('extra' in data.videos[0], false);

  // Datei mit Token, auch in Teilen (Spulen).
  const file = await fetch(`${base}/api/lehrmaterial/datei/video-1.mp4?t=${data.token}`, { headers: { Range: 'bytes=100-199', Origin: SITE } });
  assert.equal(file.status, 206);
  assert.equal(file.headers.get('content-range'), 'bytes 100-199/5000');
  assert.equal(file.headers.get('cross-origin-resource-policy'), 'cross-origin');
  assert.equal((await file.arrayBuffer()).byteLength, 100);
  const all = await fetch(`${base}/api/lehrmaterial/datei/video-1.mp4?t=${data.token}`);
  assert.equal(all.status, 200);
  assert.equal((await all.arrayBuffer()).byteLength, 5000);
  const outside = await fetch(`${base}/api/lehrmaterial/datei/video-1.mp4?t=${data.token}`, { headers: { Range: 'bytes=9000-' } });
  assert.equal(outside.status, 416);
});

test('ohne gültiges Token keine Dateien; Pfade, Katalog und fremde Origins abgewiesen', async () => {
  for (const t of ['', '1.abc', `${Date.now() - 1000}.${'a'.repeat(32)}`, `${Date.now() + 99999}.${'a'.repeat(32)}`]) {
    const res = await fetch(`${base}/api/lehrmaterial/datei/video-1.mp4?t=${encodeURIComponent(t)}`);
    assert.equal(res.status, 403, t);
  }
  const { code } = await (await call('GET', 'lehrmaterial')).json();
  const { token } = await (await zugang(code)).json();
  for (const name of ['katalog.json', '..%2Fapp.cjs', '%2e%2e%2fzugang.json', 'VIDEO.MP4', '%E0%A4%A']) {
    const res = await fetch(`${base}/api/lehrmaterial/datei/${name}?t=${token}`);
    assert.ok([400, 403, 404].includes(res.status), name);
  }
  // Fremde Website: Antwort ohne CORS-Freigabe (der Browser gibt sie nicht heraus).
  const foreign = await zugang(code, 'https://evil.example');
  assert.equal(foreign.headers.get('access-control-allow-origin'), null);
});

test('neuer Code macht alte Tokens ungültig; nur der Hauptadmin verwaltet', async () => {
  const { code } = await (await call('GET', 'lehrmaterial')).json();
  const { token } = await (await zugang(code)).json();
  const renewed = await (await call('POST', 'lehrmaterial/code')).json();
  assert.notEqual(renewed.code, code);
  assert.equal((await fetch(`${base}/api/lehrmaterial/datei/video-1.mp4?t=${token}`)).status, 403);
  assert.equal((await zugang(code)).status, 403);

  // Lehrperson-Zugang: sieht den Code, darf aber nichts ändern.
  const created = await (await call('POST', 'tenants', { label: 'LP Test', role: 'teacher' })).json();
  const key = created.key;
  assert.ok(key, 'Zugangsschlüssel');
  const login = await (await fetch(`${base}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: key }) })).json();
  const lp = await (await call('GET', 'lehrmaterial', undefined, login.token)).json();
  assert.equal(lp.code, renewed.code);
  assert.equal(lp.canManage, false);
  assert.equal('files' in lp, false);
  assert.equal((await call('POST', 'lehrmaterial/code', undefined, login.token)).status, 403);
  assert.equal((await call('DELETE', 'lehrmaterial/dateien/video-1.mp4', undefined, login.token)).status, 403);
  // Ohne Anmeldung nichts.
  assert.equal((await fetch(`${base}/api/admin/lehrmaterial`)).status, 401);
});

test('Hochladen in Teilen: Reihenfolge geprüft, Namen und Katalog geprüft, Löschen', async () => {
  const part = Buffer.alloc(1000, 1);
  assert.equal((await call('POST', 'lehrmaterial/dateien/teil.webm', { offset: 0, daten: part.toString('base64') })).status, 200);
  const gap = await call('POST', 'lehrmaterial/dateien/teil.webm', { offset: 5000, daten: part.toString('base64') });
  assert.equal(gap.status, 409);
  assert.equal((await gap.json()).have, 1000);
  assert.equal((await call('POST', 'lehrmaterial/dateien/teil.webm', { offset: 1000, daten: part.toString('base64'), ende: true })).status, 200);
  const info = await (await call('GET', 'lehrmaterial')).json();
  assert.deepEqual(info.files.find((f) => f.name === 'teil.webm'), { name: 'teil.webm', size: 2000 });

  for (const name of ['..%2Fx.mp4', 'x.exe', 'x.html', '.versteckt.mp4', 'Gross.mp4']) {
    assert.equal((await call('POST', `lehrmaterial/dateien/${name}`, { offset: 0, daten: 'AA==', ende: true })).status, 400, name);
  }
  assert.equal((await upload('katalog.json', Buffer.from('kein json'))).status, 400);
  assert.equal((await call('POST', 'lehrmaterial/dateien/x.mp4', { offset: 0, daten: '<b>' })).status, 400);
  assert.equal((await call('DELETE', 'lehrmaterial/dateien/teil.webm')).status, 200);
  assert.equal(fs.existsSync(path.join(dataDir, 'lehrmaterial', 'dateien', 'teil.webm')), false);
});

test('Code raten wird gebremst', async () => {
  let last = 0;
  for (let i = 0; i < 35; i++) last = (await zugang(`XXXX-XXXX-XX${String(i).padStart(2, 'A')}`)).status;
  assert.equal(last, 429);
});
