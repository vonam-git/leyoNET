'use strict';
/**
 * Zwei-Faktor-Anmeldung: TOTP (RFC 6238) auf HOTP (RFC 4226), Base32 und
 * Wiederherstellungscodes. Reine Funktionen; Speichern und Sperren regelt app.cjs.
 */

const crypto = require('node:crypto');

const sameHash = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
function unbase32(text) {
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of String(text).toUpperCase().replace(/[\s=]/g, '')) {
    const v = B32.indexOf(ch);
    if (v < 0) return null;
    value = (value << 5) | v;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}
/** HOTP (RFC 4226): sechs Ziffern aus Geheimnis und Zähler. */
function hotp(secret, counter) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', secret).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
const TOTP_STEP_MS = 30_000;
/** Gültiger Code im Fenster ±1 Schritt (Uhren weichen ab), nur Schritte nach dem zuletzt benutzten. */
function totpStep(secret, code, lastStep, now = Date.now()) {
  if (!/^\d{6}$/.test(code)) return null;
  const current = Math.floor(now / TOTP_STEP_MS);
  for (const step of [current - 1, current, current + 1]) {
    if (step <= (lastStep || 0)) continue;
    if (sameHash(hotp(secret, step), code)) return step;
  }
  return null;
}
const recoveryHash = (code) => crypto.createHash('sha256').update(String(code).toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex');
function newRecoveryCodes() {
  return Array.from({ length: 8 }, () => {
    const c = base32(crypto.randomBytes(7)).slice(0, 10);
    return `${c.slice(0, 5)}-${c.slice(5)}`;
  });
}

module.exports = { sameHash, base32, unbase32, hotp, TOTP_STEP_MS, totpStep, recoveryHash, newRecoveryCodes };
