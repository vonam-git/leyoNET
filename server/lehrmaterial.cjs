'use strict';
/**
 * Lehrmaterial für Lehrpersonen (Schulungsvideos auf leyonet.ch/lehrmaterial.html).
 *
 * Die Videos liegen nur hier auf dem Server (DATA_DIR/lehrmaterial/dateien), nie im öffentlichen
 * Repository. Zugang mit einem gemeinsamen Code, den die Admin-Konsole zeigt (alle Zugänge sehen
 * ihn, nur der Hauptadmin erneuert ihn und lädt Dateien hoch). Ohne Personendaten: kein Konto,
 * kein Cookie, nichts über die Besucherinnen und Besucher wird gespeichert.
 *
 * Ablauf: Die Website schickt den Code an POST /api/lehrmaterial/zugang und erhält ein Token
 * (HMAC, 6 Stunden gültig) und den Katalog. Videos, Untertitel und Bilder lädt der Browser mit
 * dem Token in der Adresse von GET /api/lehrmaterial/datei/<name>?t=<token> (mit Range, damit
 * man spulen kann). Ein neuer Code macht alle Tokens ungültig.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { readJson, writeJson } = require('./storage.cjs');
const { SECURITY_HEADERS, send, json, fail, readBody } = require('./http.cjs');
const { tooManyMisses, countMiss, limited } = require('./ratelimit.cjs');
const { sameHash } = require('./totp.cjs');

/** Dateinamen: klein, ohne Pfad, feste Endungen. «katalog.json» beschreibt die Videos. */
const FILE = /^(?:[a-z0-9][a-z0-9-]{0,58}\.(?:mp4|webm|vtt|webp|jpg|png|pdf)|katalog\.json)$/;
const TYPES = { mp4: 'video/mp4', webm: 'video/webm', vtt: 'text/vtt; charset=utf-8', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf', json: 'application/json; charset=utf-8' };
const MAX_FILE = 500 * 1024 * 1024;
/** Teilstück beim Hochladen: base64 rund 700 KB, bleibt unter der üblichen Proxy-Grenze von 1 MB. */
const CHUNK = 512 * 1024;
const TOKEN_HOURS = 6;
/** Code ohne verwechselbare Zeichen (kein 0/O, 1/I/L), 3 × 4 Zeichen ≈ 60 Bit. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function createLehrmaterial({ dataDir, origins, maxTotalMb = 4000 }) {
  const dir = path.join(dataDir, 'lehrmaterial');
  const files = path.join(dir, 'dateien');
  const accessFile = path.join(dir, 'zugang.json');
  const allowed = new Set(origins);
  fs.mkdirSync(files, { recursive: true });

  const newCode = () => {
    const bytes = crypto.randomBytes(12);
    const chars = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('');
    return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
  };
  const normalize = (code) => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 40);
  /** Zugang lesen; beim ersten Mal anlegen. */
  function access() {
    let a = readJson(accessFile);
    if (!a || typeof a.code !== 'string' || typeof a.secret !== 'string') {
      a = { code: newCode(), secret: crypto.randomBytes(32).toString('base64url'), changed: Date.now() };
      writeJson(accessFile, a);
    }
    return a;
  }
  function renew() {
    const a = { code: newCode(), secret: crypto.randomBytes(32).toString('base64url'), changed: Date.now() };
    writeJson(accessFile, a);
    return a;
  }
  const sign = (secret, exp) => crypto.createHmac('sha256', secret).update(`lehrmaterial:${exp}`).digest('base64url').slice(0, 32);
  function tokenFor(a) {
    const exp = Date.now() + TOKEN_HOURS * 3_600_000;
    return { token: `${exp}.${sign(a.secret, exp)}`, expires: exp };
  }
  function validToken(t) {
    const m = /^(\d{13})\.([A-Za-z0-9_-]{32})$/.exec(String(t || ''));
    if (!m || Number(m[1]) < Date.now()) return false;
    return sameHash(m[2], sign(access().secret, m[1]));
  }

  // --- Katalog -------------------------------------------------------------------------------
  const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');
  const both = (v, max) => ({ de: text(v && v.de, max), en: text(v && v.en, max) || text(v && v.de, max) });
  const fileRef = (v) => (typeof v === 'string' && FILE.test(v) && v !== 'katalog.json' && fs.existsSync(path.join(files, v)) ? v : null);
  /** Katalog aus der hochgeladenen Datei, geprüft: nur bekannte Felder, Längen begrenzt, Dateien vorhanden. */
  function catalog() {
    const raw = readJson(path.join(files, 'katalog.json'));
    const list = raw && Array.isArray(raw.videos) ? raw.videos.slice(0, 100) : [];
    return list
      .map((v) => {
        const video = fileRef(v && v.datei);
        if (!video) return null;
        const subs = {};
        for (const l of ['de', 'en']) {
          const f = fileRef(v.untertitel && v.untertitel[l]);
          if (f && f.endsWith('.vtt')) subs[l] = f;
        }
        const chapters = Array.isArray(v.kapitel)
          ? v.kapitel
              .slice(0, 40)
              .filter((k) => k && Number.isFinite(k.t) && k.t >= 0 && k.t < 36_000)
              .map((k) => ({ t: Math.round(k.t), ...both(k, 80) }))
          : [];
        return {
          id: /^[a-z0-9-]{1,40}$/.test(v.id) ? v.id : video.replace(/\.\w+$/, ''),
          gruppe: both(v.gruppe, 60),
          titel: both(v.titel, 120),
          text: both(v.text, 600),
          dauer: Number.isFinite(v.dauer) && v.dauer > 0 && v.dauer < 36_000 ? Math.round(v.dauer) : null,
          datei: video,
          poster: (() => {
            const p = fileRef(v.poster);
            return p && /\.(webp|jpg|png)$/.test(p) ? p : null;
          })(),
          untertitel: subs,
          kapitel: chapters,
          material: (Array.isArray(v.material) ? v.material.slice(0, 10) : [])
            .map((m) => ({ datei: fileRef(m && m.datei), ...both(m && m.titel, 80) }))
            .filter((m) => m.datei),
        };
      })
      .filter(Boolean);
  }

  function listFiles() {
    try {
      return fs
        .readdirSync(files)
        .filter((n) => FILE.test(n))
        .map((n) => ({ name: n, size: fs.statSync(path.join(files, n)).size }))
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      return [];
    }
  }
  const totalBytes = () => listFiles().reduce((s, f) => s + f.size, 0);

  // --- Öffentlich (Website) ------------------------------------------------------------------
  /** CORS nur für die eigene Website; ohne passenden Origin liest der Browser die Antwort nicht. */
  function cors(req) {
    const origin = String(req.headers.origin || '');
    return allowed.has(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : { Vary: 'Origin' };
  }

  /** Liefert true, wenn die Anfrage hierher gehörte. */
  async function handlePublic(req, res, url) {
    if (url.pathname === '/api/lehrmaterial/zugang') {
      if (req.method !== 'POST') return (fail(res, 405, 'methodNotAllowed'), true);
      const headers = cors(req);
      // Code raten: Fehlversuche je Adresse begrenzt (wie Session-Codes), dazu eine Obergrenze.
      if (tooManyMisses(req, 'lehrmaterial') || limited(req, 'lehrmaterial', 120)) {
        send(res, 429, JSON.stringify({ error: 'rateLimited' }), { 'Content-Type': 'application/json; charset=utf-8', ...headers });
        return true;
      }
      // text/plain wie bei /api/hit: einfache Anfrage ohne Preflight; Inhalt ist trotzdem JSON.
      const body = await readBody(req, 1024).catch(() => ({}));
      const a = access();
      const given = normalize(body.code);
      if (!given || !sameHash(crypto.createHash('sha256').update(given).digest('hex'), crypto.createHash('sha256').update(normalize(a.code)).digest('hex'))) {
        countMiss(req, 'lehrmaterial');
        send(res, 403, JSON.stringify({ error: 'wrongCode' }), { 'Content-Type': 'application/json; charset=utf-8', ...headers });
        return true;
      }
      send(res, 200, JSON.stringify({ ...tokenFor(a), videos: catalog() }), { 'Content-Type': 'application/json; charset=utf-8', ...headers });
      return true;
    }
    const m = /^\/api\/lehrmaterial\/datei\/([^/]+)$/.exec(url.pathname);
    if (!m) return false;
    if (req.method !== 'GET' && req.method !== 'HEAD') return (fail(res, 405, 'methodNotAllowed'), true);
    let name = '';
    try {
      name = decodeURIComponent(m[1]);
    } catch {
      return (fail(res, 400, 'badRequest'), true);
    }
    if (!FILE.test(name) || name === 'katalog.json' || !validToken(url.searchParams.get('t'))) return (fail(res, 403, 'notAllowed'), true);
    if (limited(req, 'lehrmaterialFile', 1200)) return (fail(res, 429, 'rateLimited'), true);
    const file = path.join(files, name);
    let stat;
    try {
      stat = fs.statSync(file);
    } catch {
      return (fail(res, 404, 'notFound'), true);
    }
    const headers = {
      ...SECURITY_HEADERS,
      ...cors(req),
      'Content-Type': TYPES[name.split('.').pop()] || 'application/octet-stream',
      'Accept-Ranges': 'bytes',
      // Die Adresse enthält das Token: privat zwischenspeichern ist unbedenklich und spart Daten.
      'Cache-Control': 'private, max-age=21600',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'X-Robots-Tag': 'noindex, nofollow',
    };
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
    let start = 0;
    let end = stat.size - 1;
    let status = 200;
    if (range && (range[1] || range[2])) {
      if (range[1]) {
        start = Number(range[1]);
        if (range[2]) end = Math.min(Number(range[2]), stat.size - 1);
      } else {
        start = Math.max(0, stat.size - Number(range[2]));
      }
      if (!(start <= end) || start >= stat.size) {
        res.writeHead(416, { ...headers, 'Content-Range': `bytes */${stat.size}` });
        res.end();
        return true;
      }
      status = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
    }
    headers['Content-Length'] = String(end - start + 1);
    res.writeHead(status, headers);
    if (req.method === 'HEAD' || stat.size === 0) return (res.end(), true);
    const stream = fs.createReadStream(file, { start, end });
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
    return true;
  }

  // --- Admin-Konsole -------------------------------------------------------------------------
  /** /api/admin/lehrmaterial[/…]; `who` ist angemeldet (ohne offene Zwei-Faktor-Einrichtung). */
  async function admin(req, res, parts, method, who) {
    const isSuper = who.role === 'super';
    if (parts.length === 0 && method === 'GET') {
      // Abgebrochene Uploads (Teildateien) nach einem Tag wegräumen.
      try {
        for (const n of fs.readdirSync(files)) {
          const f = path.join(files, n);
          if (n.endsWith('.teil') && Date.now() - fs.statSync(f).mtimeMs > 86_400_000) fs.rmSync(f, { force: true });
        }
      } catch {
        /* nichts */
      }
      const a = access();
      return json(res, 200, { code: a.code, changed: a.changed, canManage: isSuper, ...(isSuper ? { files: listFiles(), videos: catalog().length, totalMb: Math.round(totalBytes() / 1048576), maxMb: maxTotalMb } : { videos: catalog().length }) });
    }
    if (!isSuper) return fail(res, 403, 'notAllowed');
    if (parts.length === 1 && parts[0] === 'code' && method === 'POST') {
      const a = renew();
      return json(res, 200, { code: a.code, changed: a.changed });
    }
    if (parts.length === 2 && parts[0] === 'dateien') {
      const name = parts[1];
      if (!FILE.test(name)) return fail(res, 400, 'badName');
      const target = path.join(files, name);
      const part = path.join(files, `.${name}.teil`);
      if (method === 'DELETE') {
        for (const f of [target, part]) fs.rmSync(f, { force: true });
        return json(res, 200, { ok: true });
      }
      if (method === 'POST') {
        // Hochladen in Teilen (JSON, base64), damit die Grenze von 1 MB je Anfrage bleibt.
        const body = await readBody(req, Math.ceil((CHUNK * 4) / 3) + 1024);
        const offset = Number(body.offset);
        if (!Number.isInteger(offset) || offset < 0 || typeof body.daten !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(body.daten)) return fail(res, 400, 'badChunk');
        const data = Buffer.from(body.daten, 'base64');
        if (data.length > CHUNK) return fail(res, 413, 'tooLarge');
        const have = offset === 0 ? 0 : fs.existsSync(part) ? fs.statSync(part).size : -1;
        if (have !== offset) return json(res, 409, { error: 'wrongOffset', have: Math.max(0, have) });
        if (offset + data.length > MAX_FILE) return fail(res, 413, 'tooLarge');
        if ((totalBytes() + offset + data.length) / 1048576 > maxTotalMb) return fail(res, 507, 'quotaExceeded');
        if (offset === 0) fs.writeFileSync(part, data);
        else fs.appendFileSync(part, data);
        if (body.ende === true) {
          if (name === 'katalog.json') {
            // Katalog muss lesbares JSON sein, sonst bleibt der alte.
            try {
              const parsed = JSON.parse(fs.readFileSync(part, 'utf8'));
              if (!parsed || !Array.isArray(parsed.videos)) throw new Error('form');
            } catch {
              fs.rmSync(part, { force: true });
              return fail(res, 400, 'badCatalog');
            }
          }
          fs.renameSync(part, target);
          return json(res, 200, { ok: true, size: fs.statSync(target).size });
        }
        return json(res, 200, { ok: true, have: offset + data.length });
      }
    }
    return fail(res, 404, 'notFound');
  }

  return { handlePublic, admin, catalog, _access: access };
}

module.exports = { createLehrmaterial, LEHRMATERIAL_FILE: FILE, LEHRMATERIAL_CHUNK: CHUNK };
