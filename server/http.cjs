'use strict';
/**
 * HTTP-Hilfen des Servers: Sicherheits-Kopfzeilen (CSP), Antworten als JSON und
 * begrenztes Lesen des Anfragekörpers.
 */

/**
 * «beta»: Testumgebung (z.B. beta.leyonet.ch mit Branch develop). Die Oberfläche zeigt
 * «Testversion», Suchmaschinen sollen nichts aufnehmen. Alles andere gilt als stabil.
 */
const CHANNEL = String(process.env.LEYONET_CHANNEL || '').trim().toLowerCase() === 'beta' ? 'beta' : 'stable';
/** Grösste Anfrage bzw. grösstes Projekt (Webserver-Bilder sind auf 160 KB je Datei begrenzt). */
const MAX_BODY = 1024 * 1024;

// Skripte und das Stylesheet liefert der Server als eigene Dateien aus ('self'),
// damit die Seite auch läuft, wenn das Hosting zusätzlich eine strengere
// Richtlinie ohne 'unsafe-inline' setzt. Inline-Stile bleiben für style-Attribute nötig.
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  'img-src data: blob:',
  "connect-src 'self'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cache-Control': 'no-store',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Resource-Policy': 'same-origin',
  // Wirkt nur über HTTPS (Plesk mit Let's Encrypt); über HTTP ignorieren Browser den Kopf.
  'Strict-Transport-Security': 'max-age=15552000',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...(CHANNEL === 'beta' ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}), ...headers });
  res.end(body);
}

function json(res, status, value) {
  send(res, status, JSON.stringify(value), { 'Content-Type': 'application/json; charset=utf-8' });
}

function fail(res, status, code) {
  json(res, status, { error: code });
}

function readBody(req, max = MAX_BODY) {
  return new Promise((resolve, reject) => {
    const tooLarge = () => Object.assign(new Error('tooLarge'), { status: 413 });
    // Angekündigte Grösse zu gross: gar nicht erst lesen.
    if (Number(req.headers['content-length'] || 0) > max) return reject(tooLarge());
    let size = 0;
    let done = false;
    const chunks = [];
    req.on('data', (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > max) {
        done = true;
        chunks.length = 0;
        reject(tooLarge());
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (done) return;
      if (size === 0) return resolve({});
      let value;
      try {
        value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return reject(Object.assign(new Error('invalidJson'), { status: 400 }));
      }
      // Nur Objekte: «null», Zahlen oder Listen würden später zu Serverfehlern führen.
      if (!value || typeof value !== 'object' || Array.isArray(value)) return reject(Object.assign(new Error('invalidJson'), { status: 400 }));
      resolve(value);
    });
    req.on('error', reject);
  });
}

module.exports = { CHANNEL, MAX_BODY, CSP, SECURITY_HEADERS, send, json, fail, readBody };
