'use strict';
/**
 * Ratenbegrenzung, nur im Arbeitsspeicher. IP-Adressen werden nie gespeichert: clientIp
 * liefert die Adresse nur für bucketKey(), das sie gesalzen hasht (siehe docs/datenschutz.md).
 */

const crypto = require('node:crypto');
const net = require('node:net');

const SALT = crypto.randomBytes(16);
const buckets = new Map();

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/**
 * Adresse für die Ratenbegrenzung (nur gehasht im Arbeitsspeicher, nie gespeichert).
 * Hinter dem Proxy von Plesk (Verbindung von 127.0.0.1) gilt der letzte Eintrag im
 * Weiterleitungs-Kopf, den der Proxy selbst anhängt; andere Absender können ihn nicht fälschen.
 */
function clientIp(req) {
  const direct = req.socket.remoteAddress || '';
  // Ohne Adresse: Unix-Socket (so bindet Phusion Passenger die App an). Dort kommt jede
  // Anfrage vom Proxy auf demselben Rechner; ohne diese Zeile teilten sich alle einen Zähler.
  if (direct && !LOOPBACK.has(direct)) return rateAddress(direct);
  const forwarded = String(req.headers['x-forwarded-for'] || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
  return rateAddress(forwarded.length ? forwarded[forwarded.length - 1] : String(req.headers['x-real-ip'] || direct));
}

/**
 * IPv6 auf das /64-Netz kürzen: Ein Anschluss erhält meist ein ganzes /64 und könnte sonst mit
 * wechselnden Adressen jede Grenze umgehen und die Zählerliste füllen. IPv4 bleibt unverändert.
 */
function rateAddress(address) {
  const a = String(address || '').slice(0, 64).replace(/%.*$/, '');
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(a);
  if (mapped) return mapped[1];
  if (!net.isIPv6(a)) return a;
  const [head, tail = ''] = a.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = a.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return `${groups.slice(0, 4).map((g) => (parseInt(g, 16) || 0).toString(16)).join(':')}::/64`;
}

function limited(req, kind, perMinute) {
  return count(bucketKey(req, kind), perMinute);
}

/**
 * Codes raten (Session- und Platz-Codes): Treffer sind normal, Fehlversuche selten. Wer viele
 * unbekannte Codes probiert, wird für den Rest der Minute gebremst. Gezählt werden nur
 * Fehlversuche, je Adresse (eine Schulklasse hinter einer Adresse vertippt sich kaum 30-mal
 * pro Minute). Bewusst ohne gesamte Grenze: sonst könnte jemand mit Fehlversuchen allen
 * anderen das Beitreten sperren.
 */
const MISSES_PER_MINUTE = 30;
function tooManyMisses(req, kind) {
  return peek(`miss:${kind}`, req, MISSES_PER_MINUTE);
}
function countMiss(req, kind) {
  limited(req, `miss:${kind}`, Infinity);
}
const bucketKey = (req, kind) => crypto.createHash('sha256').update(SALT).update(clientIp(req)).update(kind).digest('base64url').slice(0, 16);
function peek(kind, req, perMinute) {
  const b = buckets.get(bucketKey(req, kind));
  return !!b && Date.now() - b.start <= 60_000 && b.count >= perMinute;
}

/** Höchstens so viele Anfragen dieser Art pro Minute insgesamt (falls Adressen gefälscht werden können). */
function limitedGlobal(kind, perMinute) {
  return count(`*${kind}`, perMinute);
}

const MAX_BUCKETS = 50_000;

function count(key, perMinute) {
  const now = Date.now();
  // Viele verschiedene Adressen auf einmal: Speicher nicht volllaufen lassen.
  if (!buckets.has(key) && buckets.size >= MAX_BUCKETS) {
    for (const [k, b] of buckets) if (now - b.start > 60_000) buckets.delete(k);
    if (buckets.size >= MAX_BUCKETS) return true;
  }
  const bucket = buckets.get(key) || { start: now, count: 0 };
  if (now - bucket.start > 60_000) {
    bucket.start = now;
    bucket.count = 0;
  }
  bucket.count++;
  buckets.set(key, bucket);
  return bucket.count > perMinute;
}

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) if (now - bucket.start > 120_000) buckets.delete(key);
}, 60_000).unref();

// clientIp bleibt bewusst intern: Ausserhalb dieser Datei gibt es nur gehashte Zähler.
module.exports = { rateAddress, limited, tooManyMisses, countMiss, limitedGlobal, countKey: count };
