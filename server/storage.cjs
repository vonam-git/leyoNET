'use strict';
/**
 * Dateien des Datenordners: JSON lesen, atomar schreiben, löschen.
 * Teil des Servers (siehe app.cjs), nur Node.js-Bordmittel.
 *
 * Verschlüsselung (DATA_KEY): Jede Datei wird mit AES-256-GCM verschlüsselt
 * (zufälliger IV je Schreibvorgang, Authentisierung gegen Veränderung). Aufbau:
 * «LNE1» + IV (12 Byte) + Tag (16 Byte) + Chiffrat. Ältere unverschlüsselte
 * Dateien bleiben lesbar und werden beim Start verschlüsselt (migrate).
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const MAGIC = Buffer.from('LNE1');
/** Datei, an der sich prüfen lässt, ob DATA_KEY zum Datenordner passt. */
const MARKER = 'verschluesselung.json';
const MARKER_TEXT = 'leyonet-datenordner';

let dataKey = null;

class LockedError extends Error {}

/** Schlüssel aus DATA_KEY ableiten (einmal beim Start; DATA_KEY ist ein langer Zufallswert). */
function deriveKey(secret) {
  return crypto.scryptSync(String(secret), 'leyonet-daten-v1', 32);
}

const isEncrypted = (buf) => buf.length >= MAGIC.length + 28 && buf.subarray(0, MAGIC.length).equals(MAGIC);

function encode(value, key = dataKey) {
  const text = Buffer.from(JSON.stringify(value), 'utf8');
  if (!key) return text;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(text), cipher.final()]);
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), data]);
}

/** Liest Klartext oder Verschlüsseltes; verschlüsselt ohne passenden Schlüssel: LockedError. */
function decode(buf, key = dataKey) {
  if (!isEncrypted(buf)) return JSON.parse(buf.toString('utf8'));
  if (!key) throw new LockedError('locked');
  try {
    const iv = buf.subarray(4, 16);
    const tag = buf.subarray(16, 32);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return JSON.parse(Buffer.concat([decipher.update(buf.subarray(32)), decipher.final()]).toString('utf8'));
  } catch {
    throw new LockedError('locked');
  }
}

function readJson(file) {
  try {
    return decode(fs.readFileSync(file));
  } catch {
    return null;
  }
}

/**
 * Asynchron lesen für Verzeichnisdurchläufe. Liefert { value } oder { error: 'locked' | 'broken' },
 * damit Aufräumen verschlüsselte Dateien nie für kaputt hält und löscht.
 */
async function readJsonAsync(file) {
  let buf;
  try {
    buf = await fs.promises.readFile(file);
  } catch {
    return { error: 'missing' };
  }
  try {
    return { value: decode(buf) };
  } catch (e) {
    return { error: e instanceof LockedError ? 'locked' : 'broken' };
  }
}

/** Atomar schreiben: erst Temporärdatei, dann umbenennen. */
function writeBytes(file, bytes) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, bytes, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function writeJson(file, value) {
  writeBytes(file, encode(value));
}

function remove(file) {
  try {
    fs.unlinkSync(file);
  } catch {
    // schon weg
  }
}

/**
 * Beim Start: DATA_KEY prüfen und setzen. Wirft einen Fehler (Server startet nicht), wenn der
 * Datenordner verschlüsselt ist und DATA_KEY fehlt oder nicht passt; so gehen keine Daten
 * verloren, weil der Server sie für unlesbar hält. Liefert true, wenn verschlüsselt wird.
 */
function setupEncryption(dataDir, secret) {
  const marker = path.join(dataDir, MARKER);
  const exists = fs.existsSync(marker);
  if (!secret) {
    dataKey = null;
    if (exists) throw new Error('Der Datenordner ist verschlüsselt, aber DATA_KEY fehlt. Bitte DATA_KEY wieder setzen (Node.js → Umgebungsvariablen).');
    return false;
  }
  if (String(secret).length < 32) throw new Error('DATA_KEY ist zu kurz (mindestens 32 Zeichen, z.B. «openssl rand -base64 48»).');
  const key = deriveKey(secret);
  if (exists) {
    let ok = false;
    try {
      const buf = fs.readFileSync(marker);
      ok = isEncrypted(buf) && decode(buf, key)?.check === MARKER_TEXT;
    } catch {
      ok = false;
    }
    if (!ok) throw new Error('DATA_KEY passt nicht zum Datenordner. Bitte den bisherigen DATA_KEY verwenden.');
  } else {
    fs.mkdirSync(dataDir, { recursive: true });
    writeBytes(marker, encode({ check: MARKER_TEXT, since: Date.now() }, key));
  }
  dataKey = key;
  return true;
}

const encrypting = () => !!dataKey;

/**
 * Unverschlüsselte JSON-Dateien in den Ordnern verschlüsseln (einmalig nach dem Einschalten,
 * danach findet der Durchlauf nichts mehr). In kleinen Stapeln, damit der Server antwortet.
 */
async function migrate(dirs) {
  if (!dataKey) return 0;
  let n = 0;
  for (const dir of dirs) {
    let names = [];
    try {
      names = await fs.promises.readdir(dir);
    } catch {
      continue;
    }
    for (let i = 0; i < names.length; i += 25) {
      for (const name of names.slice(i, i + 25)) {
        if (!name.endsWith('.json') || name === MARKER) continue;
        const file = path.join(dir, name);
        try {
          // Synchron lesen und schreiben: dazwischen kann keine Anfrage die Datei ändern.
          const buf = fs.readFileSync(file);
          if (isEncrypted(buf)) continue;
          writeBytes(file, encode(JSON.parse(buf.toString('utf8'))));
          n++;
        } catch {
          // unlesbar: liegen lassen, das Aufräumen entscheidet
        }
      }
      await new Promise((resolve) => setImmediate(resolve));
    }
  }
  return n;
}

module.exports = { readJson, readJsonAsync, writeJson, writeBytes, encode, decode, remove, setupEncryption, encrypting, migrate, isEncrypted, MARKER };
