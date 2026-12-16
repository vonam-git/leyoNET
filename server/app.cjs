'use strict';
/**
 * Server der Webversion von leyoNET.
 *
 * Liefert die fertige Datei release/leyonet.html aus und bietet eine
 * kleine JSON-API für
 *   - Sessions: technische Projektstände unter einem Zufallscode, die nach
 *     einer einstellbaren Zeit automatisch gelöscht werden,
 *   - Klassen-Sessions: Lehrpersonen sehen die Sessions ihrer Klasse,
 *   - Prüfungen: Plätze mit eigenem Code, laufendes Speichern, Ende und
 *     Nachteilsausgleich je Platz, Abgaben für die automatische Auswertung,
 *   - Rückmeldungen (Probleme, Ideen) an den Admin,
 *   - das Admin-Dashboard (Einstellungen, Klassen, Rückmeldungen).
 *
 * Datenschutz (revDSG / DSGVO): Es gibt keine Konten, keine Namen, keine
 * E-Mail-Adressen. Gespeichert werden nur Netzwerk-Konfigurationen. IP-Adressen
 * werden nicht gespeichert und nicht protokolliert; die Ratenbegrenzung hält
 * nur einen gesalzenen Hash für wenige Minuten im Arbeitsspeicher.
 *
 * Nur Node.js-Bordmittel, keine Abhängigkeiten. Start: node server/start.cjs
 * Umgebung: PORT, ADMIN_PASSWORD (ohne: Admin gesperrt), DATA_DIR, DATA_KEY (verschlüsselt den Datenordner),
 * MAX_SESSIONS (Standard 5000), MAX_STORAGE_MB (Standard 1024), LEYONET_CHANNEL=beta (Testumgebung).
 */

const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');
const { createSiteStats } = require('./sitestats.cjs');
const { createLehrmaterial } = require('./lehrmaterial.cjs');
const { readJson, readJsonAsync, writeJson, writeBytes, encode, remove, setupEncryption, encrypting, migrate } = require('./storage.cjs');
const { newCode, normalizeCode, validProject, summary } = require('./codes.cjs');
const { cleanReport, cleanCorrection } = require('./results.cjs');
const { rateAddress, limited, tooManyMisses, countMiss, limitedGlobal, countKey } = require('./ratelimit.cjs');
const { sameHash, base32, unbase32, totpStep, recoveryHash, newRecoveryCodes } = require('./totp.cjs');
const { CHANNEL, MAX_BODY, CSP, send, json, fail, readBody } = require('./http.cjs');
const scrypt = promisify(crypto.scrypt);

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const RELEASE_FILE = path.join(ROOT, 'release', 'leyonet.html');
const NOTICES_FILE = path.join(ROOT, 'release', 'THIRD_PARTY_NOTICES.md');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
/** Prüfungsdatei samt Schlüssel (bis 60 Varianten). */
const MAX_EXAM_BODY = 12 * 1024 * 1024;
/** Freigegebene Resultate aller Plätze (je Bericht höchstens 32 KB, siehe results.cjs). */
const MAX_RESULTS_BODY = 8 * 1024 * 1024;
/** Sicherung oder Archiv zurückladen: alle Abgaben einer Prüfung (bis 75 Plätze à rund 300 KB). */
const MAX_RESTORE_BODY = 24 * 1024 * 1024;
const MAX_FEEDBACK_TEXT = 2000;
/**
 * Schutz gegen Überlastung ohne Anmeldung: Gesamtzahl der Sessions und Platz für
 * Sessions und Rückmeldungen. Darüber gibt es «507 storageFull» für neue Daten;
 * Prüfungsplätze und Admin-Funktionen sind ausgenommen. Mit Umgebungsvariablen anpassbar.
 */
const MAX_SESSIONS = Math.max(1, Number(process.env.MAX_SESSIONS) || 5000);
const MAX_STORAGE_BYTES = Math.max(1, Number(process.env.MAX_STORAGE_MB) || 1024) * 1024 * 1024;
const MAX_FEEDBACK = 500;
/**
 * Mengengrenzen je Zugang (Schule oder Lehrperson; der Hauptadmin ist ausgenommen): So kann ein
 * Zugangsschlüssel, der in falsche Hände gerät, den Speicher nicht mit Klassen oder Prüfungen füllen.
 * Dazu eine Grenze für Sessions je Klasse (der Klassencode ist unter den Lernenden bekannt).
 */
const MAX_CLASSES_PER_TENANT = Math.max(1, Number(process.env.MAX_CLASSES_PER_TENANT) || 100);
const MAX_EXAMS_PER_TENANT = Math.max(1, Number(process.env.MAX_EXAMS_PER_TENANT) || 40);
const MAX_EXAM_MB_PER_TENANT = Math.max(1, Number(process.env.MAX_EXAM_MB_PER_TENANT) || 200);
const MAX_SESSIONS_PER_CLASS = Math.max(1, Number(process.env.MAX_SESSIONS_PER_CLASS) || 200);
/** Neue Sessions je Adresse und Minute (eine Klasse tritt auf einmal bei). */
const NEW_SESSIONS_PER_MINUTE = 60;
const ADMIN_TOKEN_HOURS = 8;
/** Admin-Anmeldung endet nach so langer Untätigkeit (offene Konsole fragt regelmässig nach und bleibt angemeldet). */
const ADMIN_IDLE_MS = 60 * 60_000;

/** Feature-IDs dürfen nur aus Buchstaben, Ziffern und Punkten bestehen (Liste in src/ui/features.ts). */
const FEATURE_ID = /^[a-z]+\.[A-Za-z0-9]+$/;
const CHECKS_FILE = path.join(ROOT, 'release', 'checks.json');
/**
 * Website-Statistik: Adressen der Website, deren Aufrufe gezählt werden (kommagetrennt), und das
 * GitHub-Repository der Downloads («off» schaltet die Abfrage ab). Siehe server/sitestats.cjs.
 */
/** Höchstens so viele MB Lehrmaterial (Videos) im Datenverzeichnis. */
const LEHRMATERIAL_MB = Math.max(10, Math.min(100_000, Number(process.env.LEHRMATERIAL_MB) || 4000));
const STATS_ORIGINS = String(process.env.STATS_ORIGINS ?? 'https://leyonet.ch,https://www.leyonet.ch')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter((o) => /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o));
const STATS_GITHUB_REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(String(process.env.STATS_GITHUB_REPO ?? 'vonam-git/leyoNET'))
  ? String(process.env.STATS_GITHUB_REPO ?? 'vonam-git/leyoNET')
  : null;
/** Höchstens so viele Meldungen der Website pro Minute je Adresse bzw. insgesamt. */
const HITS_PER_MINUTE = 120;
const HITS_PER_MINUTE_TOTAL = 6000;
let siteStats = null;
/** Lehrmaterial für Lehrpersonen (lehrmaterial.cjs), angelegt in createServer. */
let lehrmaterial = null;

const DEFAULT_SETTINGS = {
  modes: { design: true, simulation: true },
  /** Funktionsumfang: höchstes und voreingestelltes Profil (1 = 1. Lehrjahr … 5 = Studium), gesperrte Funktionen. */
  maxLevel: 5,
  defaultLevel: 2,
  disabled: [],
  sessionHours: 24,
  feedbackEnabled: true,
  feedbackDays: 30,
  classHours: 24 * 14,
  /** Aufgaben-Katalog in der Webversion: ausgeblendete Übungen und Reihen, Verbund-Aufgaben erlaubt. */
  catalog: { hidden: [], hiddenSeries: [], verbund: true },
  /** Zwei-Faktor-Anmeldung (Authenticator-App) für alle Admin-Zugänge verlangen. */
  mfaRequired: false,
};

// --- Speicher ------------------------------------------------------------------

const dirs = {
  sessions: path.join(DATA_DIR, 'sessions'),
  feedback: path.join(DATA_DIR, 'feedback'),
  classes: path.join(DATA_DIR, 'classes'),
  tenants: path.join(DATA_DIR, 'tenants'),
  exams: path.join(DATA_DIR, 'exams'),
  // Papierkorb: gelöschte Prüfungen bleiben hier erhalten (gleiche Aufbewahrung wie Prüfungen),
  // damit versehentliches Löschen rückgängig gemacht werden kann.
  trash: path.join(DATA_DIR, 'trash'),
};

/** Prüfungen: Aufbewahrung der Abgaben, Gnadenfrist fürs letzte Speichern, Grenzen. */
const EXAM_DAYS = 60;
const EXAM_GRACE_MS = 30_000;
/** Statistik: höchstens so viele Zeilen; Sessions höchstens so lange gültig (auch verlängert). */
const MAX_STATS_ROWS = 2000;
const MAX_SESSION_DAYS = 60;
/** Ein Gerät gilt als verbunden, solange es sich innerhalb dieser Zeit gemeldet hat (Speichern oder Ping alle 20 s). */
const LEASE_MS = 60_000;
/** PIN zum Sperren einer Session: 4 bis 8 Ziffern. */
const PIN = /^\d{4,8}$/;
const PIN_FAILS = 5;
const PIN_WINDOW_MS = 10 * 60_000;
/** Ein Klassencode gilt höchstens so lange (beim Anlegen und beim Verlängern, ab heute gerechnet). */
const MAX_CLASS_DAYS = 180;
const validDays = (v) => Number.isInteger(v) && v >= 1 && v <= MAX_CLASS_DAYS;
const MAX_EXAM_SEATS = 200;
const MAX_EXAM_MINUTES = 600;
/** Gruppen einer Prüfung (z.B. Klassen), Zeitfaktor (z.B. 1.5 für Fachleute ICT) und längstes Zeitfenster. */
const MAX_EXAM_GROUPS = 12;
/** «Starten bis» einer freigegebenen Gruppe (Nachprüfung) höchstens so viele Tage voraus. */
const MAX_RELEASE_DAYS = 60;
const MAX_GROUP_NAME = 40;
const MIN_TIME_FACTOR = 1;
const MAX_TIME_FACTOR = 3;
const MAX_WINDOW_DAYS = 60;
/** Passwort der SEB-Datei (oder SHA-256-Hash), höchstens so viele Zeichen. */
const MAX_SEB_SECRET = 128;
/** Code zum Beenden des Prüfungsmodus: Versuche, danach Sperre (0 Minuten = bis die Lehrperson freigibt). */
const UNLOCK_DEFAULT = { attempts: 5, lockMinutes: 10 };
const MAX_UNLOCK_ATTEMPTS = 20;
const MAX_UNLOCK_LOCK = 240;

function ensureDirs() {
  for (const dir of Object.values(dirs)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  // Sicherung, falls der Webserver den Datenordner doch ausliefern würde (falscher Dokumentstamm).
  const guard = path.join(DATA_DIR, '.htaccess');
  if (!fs.existsSync(guard)) fs.writeFileSync(guard, 'Require all denied\n', { mode: 0o644 });
}

// --- Verzeichnis der Sessions und Rückmeldungen (im Arbeitsspeicher) ------------------
//
// Damit der Server nie alle Dateien auf einmal lesen muss (das würde ihn blockieren),
// stehen Eckdaten (ohne Projekt) und Grösse jeder Datei hier. Aufgebaut beim Start
// in kleinen Stapeln, danach bei jedem Schreiben und Löschen nachgeführt.

const indexes = { sessions: new Map(), feedback: new Map() };

function metaOf(item, size) {
  const { project, ...rest } = item;
  return { ...rest, hasProject: !!project, size };
}

/** Speichert einen Eintrag und führt das Verzeichnis nach; liefert die Grösse in Bytes. */
function store(kind, key, item) {
  const size = Buffer.byteLength(JSON.stringify(item));
  writeBytes(fileFor(dirs[kind], key), encode(item));
  indexes[kind].set(key, metaOf(item, size));
  return size;
}

function drop(kind, key) {
  remove(fileFor(dirs[kind], key));
  indexes[kind].delete(key);
}

/** Gültige Einträge (ohne Projekt); das Projekt liest bei Bedarf loadSession(). */
function entries(kind) {
  const now = Date.now();
  return [...indexes[kind].values()].filter((m) => m.expires > now);
}

function usage() {
  let bytes = 0;
  for (const index of Object.values(indexes)) for (const m of index.values()) bytes += m.size || 0;
  return { bytes, sessions: indexes.sessions.size, feedback: indexes.feedback.size };
}

/** Passt ein neuer bzw. grösserer Eintrag noch in den Speicher? */
function fits(extraBytes, newSessions = 0) {
  const u = usage();
  return u.bytes + Math.max(0, extraBytes) <= MAX_STORAGE_BYTES && u.sessions + newSessions <= MAX_SESSIONS;
}

const projectSize = (project) => Buffer.byteLength(JSON.stringify(project));

async function buildIndexes() {
  const now = Date.now();
  for (const kind of Object.keys(indexes)) {
    let names = [];
    try {
      names = await fs.promises.readdir(dirs[kind]);
    } catch {
      continue;
    }
    for (let i = 0; i < names.length; i += 25) {
      await Promise.all(
        names.slice(i, i + 25).map(async (name) => {
          const file = path.join(dirs[kind], name);
          if (name.endsWith('.tmp')) return remove(file);
          if (!name.endsWith('.json')) return;
          // Verschlüsselt und nicht lesbar: nie löschen (setupEncryption verhindert den Start ohne Schlüssel).
          const read = await readJsonAsync(file);
          if (read.error === 'locked' || read.error === 'missing') return;
          const item = read.value;
          if (!item || typeof item !== 'object' || typeof item.expires !== 'number' || item.expires < now) return remove(file);
          indexes[kind].set(name.slice(0, -5), metaOf(item, Buffer.byteLength(JSON.stringify(item))));
        }),
      );
      // Zwischen den Stapeln andere Anfragen bedienen.
      await new Promise((resolve) => setImmediate(resolve));
    }
  }
}

function settings() {
  const stored = readJson(path.join(DATA_DIR, 'settings.json')) || {};
  // Ältere Einstellungen: Modi design/action/doc und Schalter «pro».
  const modes = stored.modes || {};
  const migrated = {
    design: modes.design !== false,
    simulation: (modes.simulation !== undefined ? modes.simulation : modes.action) !== false,
  };
  const maxLevel = Number.isInteger(stored.maxLevel) ? stored.maxLevel : stored.pro === false ? 3 : DEFAULT_SETTINGS.maxLevel;
  const { pro: _pro, ...rest } = stored;
  return {
    ...DEFAULT_SETTINGS,
    ...rest,
    modes: migrated,
    maxLevel,
    defaultLevel: Math.min(Number.isInteger(stored.defaultLevel) ? stored.defaultLevel : DEFAULT_SETTINGS.defaultLevel, maxLevel),
    disabled: Array.isArray(stored.disabled) ? stored.disabled.filter((f) => typeof f === 'string' && FEATURE_ID.test(f)) : [],
    catalog: readCatalog(stored.catalog, DEFAULT_SETTINGS.catalog),
  };
}

// --- Sichtbarkeit von Aufgaben ------------------------------------------------------

const CATALOG_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const SERIES_ID = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,31}$/;
/** Ausgeblendete Übungen und Reihen bereinigen (nur Kennungen, höchstens 500). */
function readCatalog(v, fallback) {
  const o = v && typeof v === 'object' ? v : {};
  const ids = (a, re) => (Array.isArray(a) ? [...new Set(a.filter((x) => typeof x === 'string' && re.test(x)))].slice(0, 500) : []);
  return {
    hidden: o.hidden !== undefined ? ids(o.hidden, CATALOG_ID) : fallback.hidden,
    hiddenSeries: o.hiddenSeries !== undefined ? ids(o.hiddenSeries, SERIES_ID) : fallback.hiddenSeries,
    verbund: typeof o.verbund === 'boolean' ? o.verbund : fallback.verbund,
  };
}

// Codes, Projektprüfung: codes.cjs. Ratenbegrenzung: ratelimit.cjs. HTTP-Hilfen: http.cjs.

const fileFor = (dir, code) => path.join(dir, `${code}.json`);

// --- Admin-Anmeldung -----------------------------------------------------------------

const tokens = new Map();

function checkPassword(given) {
  if (!ADMIN_PASSWORD) return false;
  const a = crypto.createHash('sha256').update(String(given)).digest();
  const b = crypto.createHash('sha256').update(ADMIN_PASSWORD).digest();
  return crypto.timingSafeEqual(a, b);
}

// --- Zwei-Faktor-Anmeldung (TOTP, RFC 6238) --------------------------------------------
//
// Optional je Zugang (Hauptadmin, Schule, Lehrperson): Nach dem Passwort bzw. Schlüssel ein
// sechsstelliger Code aus einer Authenticator-App. Die App rechnet nur lokal (keine Verbindung,
// keine Personendaten); der Server speichert je Zugang das Geheimnis verschlüsselt (wie den
// Prüfungsschlüssel), den zuletzt verwendeten Zeitschritt (kein Code zweimal) und die Hashes von
// acht Wiederherstellungscodes. Kein Konto, keine E-Mail, keine Telefonnummer. Rechnen: totp.cjs.

const SECURITY_FILE = () => path.join(DATA_DIR, 'security.json');
/** Sicherheitsdaten eines Zugangs: Zwei-Faktor und letzte Anmeldung. Hauptadmin in security.json, Zugänge in ihrer Datei. */
function accountData(who) {
  if (who.role === 'super') return (readJson(SECURITY_FILE()) || {}).super || {};
  const t = loadTenant(who.tenant);
  return (t && t.security) || {};
}
function saveAccountData(who, data) {
  if (who.role === 'super') {
    const all = readJson(SECURITY_FILE()) || {};
    writeJson(SECURITY_FILE(), { ...all, super: data });
    return;
  }
  const t = loadTenant(who.tenant);
  if (t) saveTenant({ ...t, security: data });
}
const accountId = (who) => (who.role === 'super' ? 'super' : `t:${who.tenant}`);
/** Angefangene Einrichtungen (Geheimnis noch nicht bestätigt), nur im Arbeitsspeicher, 10 Minuten. */
const mfaPending = new Map();
/** Fehlversuche beim zweiten Faktor je Zugang: nach 5 in 15 Minuten gesperrt (Raten von 6 Ziffern). */
const mfaFails = new Map();
const MFA_FAIL_WINDOW_MS = 15 * 60_000;
function mfaLocked(id) {
  const f = mfaFails.get(id);
  if (!f) return false;
  if (Date.now() - f.since > MFA_FAIL_WINDOW_MS) {
    mfaFails.delete(id);
    return false;
  }
  return f.count >= 5;
}
function countMfaFail(id) {
  const f = mfaFails.get(id);
  if (!f || Date.now() - f.since > MFA_FAIL_WINDOW_MS) mfaFails.set(id, { since: Date.now(), count: 1 });
  else f.count++;
}

/**
 * Zweiten Faktor prüfen: TOTP-Code oder einmaliger Wiederherstellungscode. Bei Erfolg wird der
 * Zeitschritt bzw. der verbrauchte Code gespeichert. Liefert 'ok', 'wrong' oder 'unreadable'
 * (Geheimnis nicht entschlüsselbar, z.B. nach Wechsel von ADMIN_PASSWORD: dann nur noch
 * Wiederherstellungscodes).
 */
function checkSecondFactor(who, data, given) {
  const code = String(given || '').trim();
  const mfa = data.mfa;
  if (/^\d{6}$/.test(code.replace(/\s/g, ''))) {
    const box = decryptKey(mfa.secret);
    const secret = box && typeof box.secret === 'string' ? unbase32(box.secret) : null;
    if (!secret) return 'unreadable';
    const step = totpStep(secret, code.replace(/\s/g, ''), mfa.step);
    if (step === null) return 'wrong';
    saveAccountData(who, { ...data, mfa: { ...mfa, step } });
    return 'ok';
  }
  const hash = recoveryHash(code);
  const list = Array.isArray(mfa.recovery) ? mfa.recovery : [];
  const index = list.findIndex((h) => sameHash(h, hash));
  if (index < 0) return 'wrong';
  saveAccountData(who, { ...data, mfa: { ...mfa, recovery: list.filter((_, i) => i !== index) } });
  return 'ok';
}

/** Anmeldung abschliessen: Zeitpunkt merken, Token ausstellen. */
function issueToken(res, who) {
  const now = Date.now();
  const fresh = accountData(who);
  saveAccountData(who, { ...fresh, lastLogin: now, previousLogin: fresh.lastLogin || null });
  // Zwei-Faktor verlangt, aber noch nicht eingerichtet: Anmeldung nur zum Einrichten.
  const mfaSetup = !!settings().mfaRequired && !(fresh.mfa && fresh.mfa.enabled);
  const token = crypto.randomBytes(32).toString('base64url');
  for (const [k, e] of tokens) if (e.expires < now || now - (e.seen || 0) > ADMIN_IDLE_MS) tokens.delete(k);
  tokens.set(token, { ...who, created: now, seen: now, expires: now + ADMIN_TOKEN_HOURS * 3_600_000, ...(mfaSetup ? { mfaSetup: true } : {}) });
  return json(res, 200, { token, role: who.role, label: who.label, mfaSetup });
}

// --- Schreibrecht einer Session ------------------------------------------------------
//
// Nur ein Gerät schreibt: Wer eine Session öffnet, erhält ein zufälliges Schreib-Token
// (nur sein Hash liegt in der Session). Ist das Gerät verbunden (meldet sich alle 20 s),
// kann kein anderes übernehmen. Eine gesperrte Session übernimmt ein anderes Gerät nur
// mit der PIN. Ansehen («watch») geht mit dem Code immer, aber nur lesend.

/** Letzte Meldung des schreibenden Geräts je Session (nur im Arbeitsspeicher). */
const leases = new Map();
const pinFails = new Map();

// --- Klassen: Signale je Session (nur im Arbeitsspeicher, keine Personendaten) ---
// help: Zeitpunkt der Hilfe-Anfrage der Lernenden; identify: bis wann der Bildschirm der
// Lernenden aufblinkt («Erkennen»); teacher: letzte Meldung der Lehrperson, die die Session
// gerade bearbeitet (solange ist die Session für die Lernenden nur lesbar).
const signals = new Map();
/** «Erkennen»: so lange wartet der Auftrag auf das nächste Lebenszeichen der Lernenden. */
const IDENTIFY_MS = 12_000;
/** Blinkdauer in Sekunden (die Lehrperson wählt; Standard 7). */
const IDENTIFY_SECONDS = { min: 3, max: 15, standard: 7 };
const TEACHER_EDIT_MS = 30_000;
/** Simulierte Angriffe (laufen nur im Browser der Lernenden): erlaubte Arten, Ergebnis, Dauer. */
const ATTACK_KINDS = ['arpSpoof', 'synFlood', 'portScan', 'sshGuess', 'dhcpRogue', 'macFlood', 'sipFraud'];
const ATTACK_EFFECTS = ['effective', 'blocked', 'noTarget'];
const ATTACK_MS = 45 * 60_000;
/** Höchste Punktzahl eines Abwehr-Einsatzes (wie SCORE.max in src/core/tasks/response.ts). */
const MAX_RESPONSE_SCORE = 1200;
let attackId = 0;
// Physische Vorfälle (Brand, Überspannung, Diebstahl, Bad USB): einmal zustellen, der Browser der
// Lernenden entfernt bzw. setzt die Geräte zurück. Wartet höchstens 45 Minuten auf die Lernenden.
const INCIDENT_KINDS = ['fire', 'surge', 'theft', 'badUsb'];
const MAX_INCIDENT_COUNT = 10;
const incidentPending = (i, now = Date.now()) => !!i && !i.shown && i.until > now;
/** Namen der Geräte, die die Lehrperson beim Bearbeiten schon getroffen hat: höchstens 10, je höchstens 60 Zeichen, ohne Steuerzeichen. */
function readVictims(v) {
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.length > MAX_INCIDENT_COUNT) return null;
  return v.every((x) => typeof x === 'string' && x.length > 0 && x.length <= 60 && !/[\u0000-\u001f\u007f]/.test(x)) ? v : null;
}
/** Stand des letzten Vorfalls für die Lehrperson (ohne Startwert). */
const incidentView = (code) => {
  const i = signals.get(code)?.incident;
  if (!i) return null;
  if (incidentPending(i)) return { kind: i.kind, count: i.count, state: 'pending' };
  return i.shown ? { kind: i.kind, count: i.count, state: 'done', hit: typeof i.hit === 'number' ? i.hit : null, ...(i.response ? { response: i.response } : {}) } : { kind: i.kind, count: i.count, state: 'missed' };
};
const attackView = (code) => {
  const a = attackOf(code);
  return a ? { kind: a.kind, effect: a.effect, ...(a.response ? { response: a.response } : {}) } : null;
};
/** Laufender Angriff einer Session oder null. */
function attackOf(code, now = Date.now()) {
  const a = signals.get(code)?.attack;
  return a && a.until > now ? a : null;
}
const MAX_SIGNALS = 20_000;
function signalOf(code) {
  let s = signals.get(code);
  if (!s) {
    if (signals.size >= MAX_SIGNALS) {
      const now = Date.now();
      for (const [k, v] of signals) if (!v.help && !(v.attack && v.attack.until > now) && !incidentPending(v.incident, now) && v.identify < now && (v.identifyShown || 0) + (v.identifyMs || 0) < now && now - v.teacher > TEACHER_EDIT_MS) signals.delete(k);
      if (signals.size >= MAX_SIGNALS) return { help: 0, identify: 0, teacher: 0 };
    }
    s = { help: 0, identify: 0, teacher: 0 };
    signals.set(code, s);
  }
  return s;
}
const helpOf = (code) => signals.get(code)?.help || null;
/** Fortschritt: der neueste aus dem Lebenszeichen, sonst der gespeicherte. */
const progressOf = (code, stored) => signals.get(code)?.progress || stored || null;
const PROGRESS_STORE_MS = 30_000;
const teacherEditing = (code, now = Date.now()) => now - (signals.get(code)?.teacher || 0) < TEACHER_EDIT_MS;

const digest = (value) => crypto.createHash('sha256').update(String(value)).digest();

// --- Safe Exam Browser ---
// Prüfung «nur im Safe Exam Browser»: Zufallsschlüssel (256 Bit) je Prüfung, steckt in der
// Start-Adresse der SEB-Datei. Gilt, solange die Prüfung läuft; beim Beenden wird er gelöscht.
const SEB_KEY = /^[0-9a-f]{64}$/;
const newSebKey = () => crypto.randomBytes(32).toString('hex');
/** Anfrage kommt aus dem SEB mit dem Schlüssel dieser Prüfung? (Kennung «SEB/x.y» im User-Agent.) */
function sebAllowed(req, exam, key) {
  if (!exam.seb) return true;
  const ua = String(req.headers['user-agent'] || '');
  return !!exam.seb.key && typeof key === 'string' && SEB_KEY.test(key) && /\bSEB\/\d/.test(ua) && sameHash(key, exam.seb.key);
}
const writerHash = (token) => digest(token).toString('base64url');

function writerOf(req) {
  const token = req.headers['x-leyonet-writer'];
  return typeof token === 'string' && /^[A-Za-z0-9_-]{20,64}$/.test(token) ? token : '';
}

function isWriter(item, token) {
  return !!token && sameHash(item.writer, writerHash(token));
}

/** Fortschritt der Lernziele aus einer Anfrage: nur ganze Zahlen 0–99, sonst null. */
function readProgress(p) {
  const count = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x <= y && y <= 99;
  if (!p || typeof p !== 'object' || !count(p.goals, p.total)) return null;
  return { goals: p.goals, total: p.total, ...(p.faults && count(p.faults.fixed, p.faults.total) && p.faults.total > 0 ? { faults: { fixed: p.faults.fixed, total: p.faults.total } } : {}) };
}

function connected(code, now = Date.now()) {
  const seen = leases.get(code);
  return seen !== undefined && now - seen < LEASE_MS;
}

/** Asynchron: scrypt kostet rund 30 ms und darf den Server nicht für alle anderen anhalten. */
async function pinHash(pin, salt) {
  return (await scrypt(String(pin), salt, 32)).toString('base64url');
}

/** PIN prüfen; nach zu vielen Fehlversuchen für diese Session vorübergehend gesperrt. */
async function checkPin(code, item, pin) {
  const now = Date.now();
  const fails = pinFails.get(code);
  if (fails && now - fails.since < PIN_WINDOW_MS && fails.count >= PIN_FAILS) return 'tooMany';
  if (typeof pin !== 'string' || !PIN.test(pin)) return pin ? 'wrong' : 'missing';
  // Vor dem Rechnen zählen: gleichzeitige Versuche dürfen die Grenze nicht umgehen.
  pinFails.set(code, fails && now - fails.since < PIN_WINDOW_MS ? { since: fails.since, count: fails.count + 1 } : { since: now, count: 1 });
  if (sameHash(await pinHash(pin, item.lock.salt), item.lock.hash)) {
    pinFails.delete(code);
    return 'ok';
  }
  return 'wrong';
}

/**
 * Schreibrecht holen: das eigene Token gilt weiter; sonst nur, wenn gerade kein anderes
 * Gerät verbunden ist (und bei gesperrter Session mit PIN). Liefert das (neue) Token.
 */
async function claimWriter(code, item, token, pin) {
  if (isWriter(item, token)) {
    leases.set(code, Date.now());
    return { token, item };
  }
  // Prüfungsplatz: Ein anderes Gerät kommt nur hinein, nachdem die Lehrperson den Platz freigegeben
  // hat (auch wenn das erste Gerät gerade still ist). Sonst könnte jemand mit dem Code der Platzkarte
  // die Arbeit lesen und das erste Gerät am Speichern hindern.
  if (item.exam && item.writer) return { error: 'sessionInUse', status: 409 };
  if (connected(code)) return { error: 'sessionInUse', status: 409 };
  let current = item;
  if (item.lock) {
    const pinState = await checkPin(code, item, pin);
    if (pinState === 'tooMany') return { error: 'rateLimited', status: 429 };
    if (pinState !== 'ok') return { error: pinState === 'wrong' ? 'wrongPin' : 'sessionLocked', status: 423 };
    // Während der Rechnung kann sich die Session geändert haben: neu lesen und nochmals prüfen.
    current = loadSession(code);
    if (!current) return { error: 'unknownSession', status: 404 };
    if (current.writer !== item.writer || connected(code)) return { error: 'sessionInUse', status: 409 };
    if (!current.lock || current.lock.hash !== item.lock.hash) return { error: 'sessionLocked', status: 423 };
  }
  const now = Date.now();
  const fresh = crypto.randomBytes(24).toString('base64url');
  const next = { ...current, writer: writerHash(fresh) };
  store('sessions', code, next);
  leases.set(code, now);
  return { token: fresh, item: next };
}

/** Angemeldete Person: { role: 'super' | 'school' | 'teacher', tenant, school } oder null. */
function principal(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const entry = tokens.get(token);
  const now = Date.now();
  if (!entry || entry.expires < now || now - (entry.seen || 0) > ADMIN_IDLE_MS) {
    tokens.delete(token);
    return null;
  }
  // Automatische Abfragen der offenen Konsole (ohne Eingabe) halten die Anmeldung nicht wach.
  if (req.headers['x-leyonet-auto'] !== '1') entry.seen = now;
  // Gelöschter oder gesperrter Zugang: sofort abgemeldet.
  const tenant = entry.tenant ? loadTenant(entry.tenant) : null;
  if (entry.tenant && (!tenant || tenant.disabled)) {
    tokens.delete(token);
    return null;
  }
  return entry;
}
const isAdmin = (req) => {
  const who = principal(req);
  return !!who && !who.mfaSetup;
};

// --- Zugänge (Schulen und Lehrpersonen) ----------------------------------------------
//
// Ohne Personendaten: ein Zugang hat nur eine Bezeichnung (z.B. «Schule Sursee», «LP 3»),
// eine Rolle und einen Zugangsschlüssel «LN-<id>-<geheim>». Gespeichert wird nur der Hash des
// geheimen Teils. Der Hauptadmin (ADMIN_PASSWORD) legt Schulen an, eine Schule ihre
// Lehrpersonen. Klassen und Prüfungen gehören dem Zugang, der sie angelegt hat; die Schule
// sieht die ihrer Lehrpersonen, der Hauptadmin alles.

const TENANT_ID = /^[0-9a-f]{8}$/;
const TENANT_KEY = /^LN-([0-9a-f]{8})-([A-Za-z0-9_-]{24,64})$/;
const MAX_TENANTS = 500;
const secretHash = (secret) => crypto.createHash('sha256').update(secret).digest('hex');

function loadTenant(id) {
  return TENANT_ID.test(String(id || '')) ? readJson(path.join(dirs.tenants, `${id}.json`)) : null;
}
function saveTenant(t) {
  writeJson(path.join(dirs.tenants, `${t.id}.json`), t);
}
function tenants() {
  try {
    return fs
      .readdirSync(dirs.tenants)
      .filter((n) => n.endsWith('.json'))
      .map((n) => readJson(path.join(dirs.tenants, n)))
      .filter(Boolean);
  } catch {
    return [];
  }
}
const newTenantSecret = () => crypto.randomBytes(24).toString('base64url');
const tenantKey = (t, secret) => `LN-${t.id}-${secret}`;

/** Zugangsschlüssel prüfen; liefert den Zugang oder null. */
function tenantByKey(key) {
  const m = TENANT_KEY.exec(String(key || '').trim());
  if (!m) return null;
  const t = loadTenant(m[1]);
  return t && sameHash(secretHash(m[2]), t.secret) ? t : null;
}

/** Darf diese Person ein Element (Klasse, Prüfung) mit Besitzer `owner` sehen? */
function canSee(who, owner) {
  if (!who) return false;
  if (who.role === 'super') return true;
  if (!owner) return false;
  if (owner === who.tenant) return true;
  if (who.role === 'school') return loadTenant(owner)?.school === who.tenant;
  return false;
}
const ownerOf = (who) => (who.role === 'super' ? null : who.tenant);
/** Offene Anmeldungen eines Zugangs (nur Anzahl, ohne Adressen oder Geräte). */
function onlineCount(id) {
  const now = Date.now();
  let n = 0;
  for (const e of tokens.values()) if (e.tenant === id && e.expires > now && now - (e.seen || 0) <= ADMIN_IDLE_MS) n++;
  return n;
}
const tenantView = (t, counts) => ({
  id: t.id,
  label: t.label,
  role: t.role,
  school: t.school || null,
  created: t.created,
  mfa: !!(t.security && t.security.mfa && t.security.mfa.enabled),
  lastLogin: (t.security && t.security.lastLogin) || null,
  online: onlineCount(t.id),
  ...(t.disabled ? { disabled: true } : {}),
  ...(counts ? { classes: counts.classes.get(t.id) || 0, exams: counts.exams.get(t.id) || 0 } : {}),
});

// Protokoll je Zugang: nur Zeitpunkt, Ereignis und wer es ausgelöst hat (Rolle bzw. Bezeichnung
// eines Zugangs), ohne IP-Adressen oder Geräte. Höchstens 100 Einträge, nicht älter als 180 Tage.
const TENANT_LOG_MAX = 100;
const TENANT_LOG_DAYS = 180;
const TENANT_EVENTS = new Set(['created', 'login', 'loginFailed', 'mfaFailed', 'keyNew', 'mfaReset', 'renamed', 'disabled', 'enabled', 'loggedOut']);
function trimLog(log) {
  const since = Date.now() - TENANT_LOG_DAYS * 86_400_000;
  return (Array.isArray(log) ? log : []).filter((e) => e && e.at >= since && TENANT_EVENTS.has(e.ev)).slice(-TENANT_LOG_MAX);
}
/** Ereignis anhängen; `by` = wer es ausgelöst hat (who), fehlt bei Anmeldungen. */
function withLog(t, ev, by) {
  const entry = { at: Date.now(), ev, ...(by ? { by: by.role === 'super' ? 'super' : String(by.label || '').slice(0, 40) } : {}) };
  return { ...t, log: trimLog([...(t.log || []), entry]) };
}
function logTenant(id, ev, by) {
  const t = loadTenant(id);
  if (t) saveTenant(withLog(t, ev, by));
}
/** Anzahl Klassen und Prüfungen je Zugang (für die Übersicht der Zugänge). */
function ownerCounts() {
  const count = (items) => {
    const m = new Map();
    for (const x of items) if (x.owner) m.set(x.owner, (m.get(x.owner) || 0) + 1);
    return m;
  };
  return { classes: count(list(dirs.classes)), exams: count(list(dirs.exams)) };
}

// --- Aufräumen ---------------------------------------------------------------------

/** Abgelaufenes löschen: Sessions und Rückmeldungen über das Verzeichnis, ohne alles zu lesen. */
async function cleanup() {
  // Lebenszeichen und PIN-Fehlversuche nicht unbegrenzt behalten.
  const now = Date.now();
  for (const [code, seen] of leases) if (now - seen > LEASE_MS) leases.delete(code);
  for (const [code, f] of pinFails) if (now - f.since > PIN_WINDOW_MS) pinFails.delete(code);
  for (const kind of Object.keys(indexes)) {
    for (const [key, m] of indexes[kind]) if (!(m.expires > now)) drop(kind, key);
  }
  // Klassen und Prüfungen legt nur der Admin an; es sind wenige Dateien. Der Papierkorb hat dieselbe
  // Aufbewahrungsfrist wie die Prüfungen (expires); abgelaufene Einträge fallen hier ebenfalls weg.
  for (const dir of [dirs.classes, dirs.exams, dirs.trash]) {
    let names = [];
    try {
      names = await fs.promises.readdir(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      const file = path.join(dir, name);
      if (name.endsWith('.tmp')) {
        remove(file);
        continue;
      }
      const read = await readJsonAsync(file);
      if (read.error === 'locked' || read.error === 'missing') continue;
      const item = read.value;
      if (!item || typeof item !== 'object' || typeof item.expires !== 'number' || item.expires < now) remove(file);
    }
  }
}

// --- Auslieferung der App ---------------------------------------------------------------

/**
 * Die App mit freigegebener API: CSP erlaubt Anfragen an den eigenen Server.
 * Eingebettete Skripte und das Stylesheet werden herausgelöst und unter
 * /assets/… ausgeliefert, damit keine Inline-Skripte nötig sind.
 */
function appBundle() {
  let html = fs.readFileSync(RELEASE_FILE, 'utf8');
  const assets = new Map();
  let n = 0;
  const extract = (open, close, make) => {
    for (;;) {
      const start = html.indexOf(open);
      if (start < 0) return;
      const bodyStart = start + open.length;
      const end = html.indexOf(close, bodyStart);
      if (end < 0) return;
      const tag = make(html.slice(bodyStart, end), n++);
      html = html.slice(0, start) + tag + html.slice(end + close.length);
    }
  };
  // Modul-Skript (der Simulator) und klassische Skripte (Startanzeige); JSON-Daten bleiben eingebettet.
  extract('<script type="module" crossorigin>', '</script>', (code, i) => {
    assets.set(`/assets/app-${i}.js`, { type: 'text/javascript; charset=utf-8', body: code });
    return `<script type="module" src="/assets/app-${i}.js"></script>`;
  });
  extract('<script>', '</script>', (code, i) => {
    assets.set(`/assets/boot-${i}.js`, { type: 'text/javascript; charset=utf-8', body: code });
    return `<script src="/assets/boot-${i}.js"></script>`;
  });
  extract('<style rel="stylesheet" crossorigin>', '</style>', (css, i) => {
    assets.set(`/assets/style-${i}.css`, { type: 'text/css; charset=utf-8', body: css });
    return `<link rel="stylesheet" href="/assets/style-${i}.css" />`;
  });
  html = html
    // frame-ancestors wirkt nur als HTTP-Header; im Meta-Tag würde der Browser warnen.
    .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, `<meta http-equiv="Content-Security-Policy" content="${CSP.replace("; frame-ancestors 'none'", '')}" />`)
    .replace('<head>', `<head>\n    <meta name="ns-server" content="1" />${CHANNEL === 'beta' ? '\n    <meta name="robots" content="noindex, nofollow" />' : ''}`)
    // Suchmaschinen: /, /index.html, /?schaufenster, /?klasse=… usw. sind dieselbe Seite (sonst
    // «Duplikat ohne kanonische Seite» in der Search Console). Relativ, damit es für jeden Host gilt.
    .replace('</head>', '    <link rel="canonical" href="/" />\n  </head>');
  return { html, assets };
}

let cached = null;
let cachedMtime = 0;
function bundle() {
  const mtime = fs.statSync(RELEASE_FILE).mtimeMs;
  if (!cached || mtime !== cachedMtime) {
    cached = appBundle();
    cachedMtime = mtime;
  }
  return cached;
}

function html() {
  return bundle().html;
}

// --- Prüfungen ----------------------------------------------------------------------

/**
 * Der Prüfungsschlüssel (Lösungen) liegt verschlüsselt auf dem Server
 * (AES-256-GCM, Schlüssel aus ADMIN_PASSWORD abgeleitet). Wer nur den
 * Datenordner hat, kann ihn nicht lesen; ausgeliefert wird er nur an den Admin.
 */
function encryptKey(value) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(ADMIN_PASSWORD, salt, 32);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return { salt: salt.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') };
}

function decryptKey(box) {
  try {
    const key = crypto.scryptSync(ADMIN_PASSWORD, Buffer.from(box.salt, 'base64'), 32);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(box.tag, 'base64'));
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(box.data, 'base64')), decipher.final()]).toString('utf8'));
  } catch {
    return null;
  }
}

// Prüfungsdateien sind gross (bis 12 MB) und werden beim Warten auf den Start von jedem Platz
// alle paar Sekunden gebraucht. Darum: zuletzt gelesene Prüfungen im Arbeitsspeicher (neu gelesen,
// wenn sich die Datei geändert hat) und ein Verzeichnis Platz-Code → Prüfung. So liest eine
// Anfrage ohne Anmeldung nie alle Prüfungsdateien.
const examCache = new Map();
const MAX_EXAM_CACHE = 20;
let seatIndex = null;

const examFile = (id) => path.join(dirs.exams, `${id}.json`);
/** Freigegebene Resultate einer Prüfung (eigene Datei, nicht .json: gehört nicht zur Liste der Prüfungen). */
const resultsFile = (id) => path.join(dirs.exams, `${id}.results`);
/** Nachkorrektur der Lehrperson je Platz (aus der Auswertung), damit sie in jede Sicherung und jedes Archiv kommt. */
const correctionsFile = (id) => path.join(dirs.exams, `${id}.corrections`);
/** Grösse aller Nachkorrekturen einer Prüfung als JSON. */
const MAX_CORRECTIONS_BYTES = 2 * 1024 * 1024;
/** Papierkorb: dieselbe Dateistruktur wie bei Prüfungen, nur in einem anderen Ordner. */
const trashFile = (id) => path.join(dirs.trash, `${id}.json`);
const trashResultsFile = (id) => path.join(dirs.trash, `${id}.results`);
const trashCorrectionsFile = (id) => path.join(dirs.trash, `${id}.corrections`);
/** Höchstens so viele Prüfungen je Zugang im Papierkorb; ältere werden endgültig entfernt. */
const MAX_TRASH_PER_TENANT = 30;

/** Bericht eines Platzes, falls freigegeben. */
function seatResult(exam, seat) {
  if (!exam.results || !exam.results.seats.includes(seat.id)) return null;
  const all = readJson(resultsFile(exam.id));
  const report = all && all.seats && Object.prototype.hasOwnProperty.call(all.seats, seat.id) ? all.seats[seat.id] : null;
  return report && typeof report === 'object' ? report : null;
}

function loadExam(id) {
  if (!/^[0-9a-f]{16}$/.test(id || '')) return null;
  let stat;
  try {
    stat = fs.statSync(examFile(id));
  } catch {
    examCache.delete(id);
    return null;
  }
  let hit = examCache.get(id);
  if (!hit || hit.mtimeMs !== stat.mtimeMs || hit.size !== stat.size) {
    const exam = readJson(examFile(id));
    if (!exam) return null;
    hit = { mtimeMs: stat.mtimeMs, size: stat.size, exam };
    examCache.delete(id);
    examCache.set(id, hit);
    while (examCache.size > MAX_EXAM_CACHE) examCache.delete(examCache.keys().next().value);
  }
  // Kopie der veränderlichen Teile: Aufrufer ändern Plätze und Eckdaten und speichern danach.
  return hit.exam.expires > Date.now() ? normalizeExam(hit.exam) : null;
}

/** Arbeitskopie einer gespeicherten Prüfung. Ältere ohne Gruppen: eine Gruppe mit allen Plätzen, Start der Prüfung als Start der Gruppe. */
function normalizeExam(exam) {
  const groups = Array.isArray(exam.groups) && exam.groups.length ? exam.groups.map((g) => ({ ...g })) : [{ id: 'g1', name: '', prefix: '', started: exam.started || 0 }];
  return {
    ...exam,
    mode: exam.mode === 'window' ? 'window' : 'together',
    groups,
    seats: exam.seats.map((s) => ({ ...s, group: groups.some((g) => g.id === s.group) ? s.group : groups[0].id })),
    ...(exam.seb ? { seb: { ...exam.seb } } : {}),
  };
}

function saveExam(exam) {
  writeJson(examFile(exam.id), exam);
  examCache.delete(exam.id);
  if (seatIndex) for (const s of exam.seats) seatIndex.set(s.code, exam.id);
}

function removeExam(exam) {
  remove(examFile(exam.id));
  remove(resultsFile(exam.id));
  remove(correctionsFile(exam.id));
  examCache.delete(exam.id);
  if (seatIndex) for (const s of exam.seats) seatIndex.delete(s.code);
}

/**
 * In den Papierkorb legen statt endgültig löschen: die Prüfung mit allen Abgaben bleibt erhalten und
 * kann wiederhergestellt werden. Die Plätze werden aus dem Platz-Index genommen (keine neuen Beitritte),
 * die Sessions bleiben aber liegen, damit beim Wiederherstellen alle Abgaben wieder da sind.
 */
function trashExam(exam) {
  // Nicht unbegrenzt wachsen lassen: zu viele im Papierkorb? Die ältesten endgültig entfernen.
  const mine = listTrash(exam.owner).sort((a, b) => (a.trashedAt || 0) - (b.trashedAt || 0));
  while (mine.length >= MAX_TRASH_PER_TENANT) purgeTrashed(mine.shift());
  writeJson(trashFile(exam.id), { ...exam, trashedAt: Date.now() });
  for (const [from, to] of [[resultsFile(exam.id), trashResultsFile(exam.id)], [correctionsFile(exam.id), trashCorrectionsFile(exam.id)]]) {
    try {
      fs.renameSync(from, to);
    } catch {
      // keine Datei vorhanden
    }
  }
  remove(examFile(exam.id));
  examCache.delete(exam.id);
  if (seatIndex) for (const s of exam.seats) seatIndex.delete(s.code);
}

/** Prüfungen im Papierkorb (gültig, also nicht abgelaufen), auf Wunsch nur die eines Zugangs. */
function listTrash(owner) {
  const now = Date.now();
  let names = [];
  try {
    names = fs.readdirSync(dirs.trash).filter((n) => n.endsWith('.json'));
  } catch {
    return [];
  }
  const out = [];
  for (const n of names) {
    const e = readJson(path.join(dirs.trash, n));
    if (!e || !(e.expires > now)) continue;
    if (owner !== undefined && e.owner !== owner) continue;
    out.push(e);
  }
  return out;
}

/** Eine einzelne Prüfung aus dem Papierkorb (als Arbeitskopie). */
function loadTrashed(id) {
  if (!/^[0-9a-f]{16}$/.test(id || '')) return null;
  const e = readJson(trashFile(id));
  return e && e.expires > Date.now() ? normalizeExam(e) : null;
}

/** Aus dem Papierkorb zurück als wieder voll nutzbare Prüfung (Abgaben und Freigaben inbegriffen). */
function restoreTrashed(exam) {
  const { trashedAt, ...clean } = exam;
  for (const [from, to] of [[trashResultsFile(exam.id), resultsFile(exam.id)], [trashCorrectionsFile(exam.id), correctionsFile(exam.id)]]) {
    try {
      fs.renameSync(from, to);
    } catch {
      // keine Datei vorhanden
    }
  }
  remove(trashFile(exam.id));
  saveExam(clean);
  return normalizeExam(clean);
}

/** Endgültig entfernen: Papierkorb-Dateien und alle Abgaben dieser Prüfung. */
function purgeTrashed(exam) {
  remove(trashFile(exam.id));
  remove(trashResultsFile(exam.id));
  remove(trashCorrectionsFile(exam.id));
  for (const s of entries('sessions')) if (s.exam && s.exam.id === exam.id) drop('sessions', s.code);
}

/** Kurzinfo einer Prüfung im Papierkorb (für die Liste). */
function trashSummary(exam) {
  const submissions = entries('sessions').filter((x) => x.exam && x.exam.id === exam.id).length;
  return { id: exam.id, label: exam.label, title: exam.title, trashedAt: exam.trashedAt || null, created: exam.created, expires: exam.expires, seats: exam.seats.length, submissions };
}

/** Platz-Code → Kennung der Prüfung; einmal aufgebaut, danach beim Speichern und Löschen nachgeführt. */
function seatCodes() {
  if (!seatIndex) {
    seatIndex = new Map();
    for (const exam of list(dirs.exams)) for (const s of exam.seats) seatIndex.set(s.code, exam.id);
  }
  return seatIndex;
}

/** Prüfung und Platz zu einem Platz-Code. */
function findSeat(seatCode) {
  const id = seatCodes().get(seatCode);
  const exam = id ? loadExam(id) : null;
  const seat = exam && exam.seats.find((s) => s.code === seatCode);
  if (!seat) {
    if (id) seatIndex.delete(seatCode);
    return null;
  }
  return { exam, seat };
}

/** Zeitfaktor eines Platzes: eigener Nachteilsausgleich (Faktor), sonst der seiner Gruppe, sonst 1. */
function cleanFactor(v) {
  if (v === null) return 1;
  return typeof v === 'number' && Number.isFinite(v) && v >= MIN_TIME_FACTOR && v <= MAX_TIME_FACTOR ? Math.round(v * 100) / 100 : null;
}
const groupOf = (exam, seat) => exam.groups.find((g) => g.id === seat.group) || exam.groups[0];
const seatFactor = (exam, seat) => seat.factor || groupOf(exam, seat).factor || 1;
/** Arbeitszeit eines Platzes in Minuten: Prüfungszeit × Faktor (gerundet) + Minuten Nachteilsausgleich. 0 = ohne Grenze (nur Zeitfenster). */
function seatMinutes(exam, seat) {
  if (!exam.minutes) return 0;
  return Math.round(exam.minutes * seatFactor(exam, seat)) + (seat.extra || 0);
}
/**
 * Beginn der Arbeitszeit eines Platzes: eigener Start (nach der Freigabe «Prüfung starten», im Zeitfenster
 * das erste Beitreten) bzw. bei älteren Prüfungen der gemeinsame Start der Gruppe. 0 = noch nicht.
 */
function seatStart(exam, seat) {
  return exam.mode === 'window' ? seat.started || 0 : seat.started || groupOf(exam, seat).started || 0;
}
/** Gruppe freigegeben (oder nach altem Muster gemeinsam gestartet)? */
const groupReleased = (group) => !!(group.released || group.started);
/** Kann ein Platz dieser Gruppe jetzt noch beginnen? Freigegeben, nicht beendet, «starten bis» nicht vorbei. */
const groupOpen = (group, now) => !!group.released && !group.ended && !(group.closesAt && now >= group.closesAt);
/** Regulärer Schluss eines Platzes ab seinem Beginn; im Zeitfenster höchstens bis zum Ende des Fensters. */
function plannedUntil(exam, seat, start) {
  if (exam.mode !== 'window') return start + seatMinutes(exam, seat) * 60_000;
  const min = seatMinutes(exam, seat);
  return min ? Math.min(start + min * 60_000, exam.closesAt) : exam.closesAt;
}
/**
 * Nach geänderter Zeit, Faktor oder Zeitfenster: Schluss aller Plätze neu rechnen, die gerade
 * arbeiten. Abgegebene und abgelaufene Plätze bleiben, wie sie sind (dafür gibt es «+ Minuten»).
 */
function retime(exam, now, only = null) {
  for (const s of exam.seats) {
    if (only && !only(s)) continue;
    const start = seatStart(exam, s);
    if (!start || s.submitted || s.until < now) continue;
    s.until = plannedUntil(exam, s, start);
  }
}

/** Zustand eines Platzes: wartet (nicht gestartet), offen (Zeit läuft) oder abgegeben. */
function seatState(exam, seat, now = Date.now()) {
  const start = seatStart(exam, seat);
  if (exam.mode === 'window' && !start) {
    // Zeitfenster: Wer noch nicht begonnen hat, beginnt beim Beitreten (solange das Fenster offen ist).
    if (seat.submitted) return 'closed';
    return now < exam.opensAt ? 'waiting' : now < exam.closesAt ? 'open' : 'closed';
  }
  if (!start) {
    // Freigegeben: Die Person startet selbst («ready»); beendet oder «starten bis» vorbei: geschlossen.
    const group = groupOf(exam, seat);
    if (!groupReleased(group)) return 'waiting';
    return groupOpen(group, now) ? 'ready' : 'closed';
  }
  if (seat.submitted) return 'closed';
  return now <= seat.until ? 'open' : 'closed';
}

/** Zustand einer Gruppe (gemeinsamer Start): bereit, läuft oder beendet. */
function groupState(exam, group, now = Date.now()) {
  const seats = exam.seats.filter((s) => s.group === group.id);
  if (exam.mode === 'window') return examState(exam, now);
  if (!groupReleased(group)) return 'ready';
  if (seats.some((s) => seatStart(exam, s) && !s.submitted && now <= s.until)) return 'running';
  // Freigegeben und noch nicht alle haben begonnen: läuft, bis die Lehrperson beendet oder «starten bis» vorbei ist.
  return groupOpen(group, now) && seats.some((s) => !seatStart(exam, s) && !s.submitted) ? 'running' : 'ended';
}

function examState(exam, now = Date.now()) {
  const working = exam.seats.some((s) => seatStart(exam, s) && !s.submitted && now <= s.until);
  if (exam.mode === 'window') {
    if (working || (now >= exam.opensAt && now < exam.closesAt)) return 'running';
    return now < exam.opensAt ? 'ready' : 'ended';
  }
  if (working || exam.groups.some((g) => groupState(exam, g, now) === 'running')) return 'running';
  // Gruppen nacheinander (z.B. Klassen an verschiedenen Tagen): bereit, solange eine noch nicht freigegeben ist.
  return exam.groups.some((g) => !groupReleased(g)) ? 'ready' : 'ended';
}

/** Regel für den Code zum Beenden (Versuche, Sperre) aus dem Formular; ungültig: null. */
function cleanUnlockPolicy(v) {
  if (!v || typeof v !== 'object') return null;
  const attempts = Number.isInteger(v.attempts) && v.attempts >= 1 && v.attempts <= MAX_UNLOCK_ATTEMPTS ? v.attempts : null;
  const lockMinutes = Number.isInteger(v.lockMinutes) && v.lockMinutes >= 0 && v.lockMinutes <= MAX_UNLOCK_LOCK ? v.lockMinutes : null;
  return attempts === null || lockMinutes === null ? null : { attempts, lockMinutes };
}
const unlockPolicy = (exam) => exam.unlockPolicy || UNLOCK_DEFAULT;
/** Funktionsprofil der Lernenden während der Prüfung (1–5), sonst null (eigenes Profil). */
const cleanProfile = (v) => (Number.isInteger(v) && v >= 1 && v <= 5 ? v : null);

/** Sperre des Codes zum Beenden für einen Platz: noch erlaubte Versuche und gesperrt bis (0 = nicht, -1 = bis zur Freigabe). */
function unlockState(exam, seat, now = Date.now()) {
  const policy = unlockPolicy(exam);
  const fails = seat.unlockFails || 0;
  const lockedUntil = fails >= policy.attempts ? (policy.lockMinutes === 0 ? -1 : (seat.unlockLast || 0) + policy.lockMinutes * 60_000) : 0;
  // Abgelaufene Sperre: wieder alle Versuche.
  if (lockedUntil > 0 && lockedUntil <= now) return { left: policy.attempts, lockedUntil: 0, fails: 0, expired: true };
  return { left: Math.max(0, policy.attempts - fails), lockedUntil, fails };
}

/**
 * Prüfungsdatei, wie sie ein Platz bekommt: nur seine Variante (nicht die Startnetze und Ziele
 * der anderen Plätze, aus denen sich bei einer Fehlersuche die Lösung ablesen liesse) und ohne
 * Prüfwert des Codes zum Beenden (den prüft der Server, sonst liesse er sich offline erraten).
 * Wie chooseVariant im Kern (src/core/tasks/exam.ts).
 */
function learnerProject(project, seat) {
  if (!project || typeof project !== 'object' || !project.tasks || !project.tasks.exam) return project;
  const out = { ...project, tasks: { ...project.tasks } };
  const { variants, unlock: _u, ...exam } = project.tasks.exam;
  if (Array.isArray(variants)) {
    const v = variants.find((x) => x && String(x.id) === String(seat && (seat.variant || seat.id)));
    if (v) {
      out.tasks.title = v.title;
      if (v.description) out.tasks.description = v.description;
      out.tasks.goals = Array.isArray(v.goals) ? v.goals : [];
      if (v.topology) out.topology = v.topology;
      out.tasks.exam = { ...exam, variant: v.id, ...(v.raster ? { raster: v.raster } : {}) };
      return out;
    }
  }
  out.tasks.exam = exam;
  return out;
}

function seatStatus(exam, seat) {
  const now = Date.now();
  const lock = unlockState(exam, seat, now);
  return {
    state: seatState(exam, seat, now),
    until: seat.until || null,
    submitted: seat.submitted || null,
    now,
    title: exam.title,
    seat: seat.id,
    ...(exam.mode === 'window' ? { opensAt: exam.opensAt, closesAt: exam.closesAt } : groupOf(exam, seat).closesAt ? { closesAt: groupOf(exam, seat).closesAt } : {}),
    // Vor dem eigenen Start: Arbeitszeit für die Anzeige «Prüfung starten (60 Minuten)».
    minutes: seatMinutes(exam, seat),
    ...(exam.seb && exam.seb.quitLink ? { sebQuit: true } : {}),
    ...(exam.profile ? { profile: exam.profile } : {}),
    unlock: { left: lock.left, lockedUntil: lock.lockedUntil },
  };
}

/** Übersicht für den Admin (ohne Schlüssel und ohne Projekte). */
function examSummary(exam, withSeats = false) {
  const now = Date.now();
  const sessions = withSeats ? new Map(entries('sessions').filter((x) => x.exam && x.exam.id === exam.id).map((x) => [x.exam.seat, x])) : null;
  return {
    id: exam.id,
    label: exam.label,
    title: exam.title,
    minutes: exam.minutes,
    mode: exam.mode,
    opensAt: exam.mode === 'window' ? exam.opensAt : null,
    closesAt: exam.mode === 'window' ? exam.closesAt : null,
    state: examState(exam, now),
    started: exam.started || null,
    groups: exam.groups.map((g) => ({ id: g.id, name: g.name, factor: g.factor || 1, started: g.started || null, released: g.released || null, closesAt: g.closesAt || null, ended: g.ended || null, state: groupState(exam, g, now), seats: exam.seats.filter((s) => s.group === g.id).length })),
    created: exam.created,
    restored: exam.restored || null,
    expires: exam.expires,
    hasKey: !!exam.key,
    seb: exam.seb ? { key: exam.seb.key || null, quitLink: !!exam.seb.quitLink, secrets: !!exam.sebSecrets } : null,
    profile: exam.profile || null,
    unlock: unlockPolicy(exam),
    results: exam.results ? { released: exam.results.released, count: exam.results.seats.length } : null,
    seats: withSeats
      ? exam.seats.map((s) => {
          const session = sessions.get(s.id);
          const lock = unlockState(exam, s, now);
          return {
            id: s.id,
            code: s.code,
            group: s.group,
            extra: s.extra || 0,
            factor: s.factor || null,
            minutes: seatMinutes(exam, s),
            start: seatStart(exam, s) || null,
            until: s.until || null,
            submitted: s.submitted || null,
            state: seatState(exam, s, now),
            joined: !!session,
            saved: session ? session.updated : null,
            online: session ? connected(session.code, now) : false,
            session: session ? session.code : null,
            unlockFails: lock.fails || 0,
            unlockLocked: lock.lockedUntil !== 0,
            released: !!(exam.results && exam.results.seats.includes(s.id)),
          };
        })
      : exam.seats.length,
    joined: withSeats ? undefined : entries('sessions').filter((x) => x.exam && x.exam.id === exam.id).length,
  };
}

// --- API ---------------------------------------------------------------------------

function publicConfig() {
  const s = settings();
  return {
    policy: { modes: s.modes, maxLevel: s.maxLevel, defaultLevel: s.defaultLevel, disabled: s.disabled, sessionHours: s.sessionHours },
    feedbackEnabled: s.feedbackEnabled,
    feedbackDays: s.feedbackDays,
    admin: !!ADMIN_PASSWORD,
    channel: CHANNEL,
    catalog: s.catalog,
  };
}

function loadSession(code) {
  const item = readJson(fileFor(dirs.sessions, code));
  return item && item.expires > Date.now() ? item : null;
}

function loadClass(code) {
  const item = readJson(fileFor(dirs.classes, code));
  return item && item.expires > Date.now() ? item : null;
}

const EMPTY_CATALOG = { hidden: [], hiddenSeries: [], verbund: true };
// seatChoice: Lernende wählen Platz und Gruppe beim Beitreten selbst (sonst vergibt der Server den nächsten freien Platz).
const verbundOf = (c) => ({ enabled: false, shareSites: false, showMap: false, seatChoice: false, infra: null, infraUpdated: 0, ...(c.verbund || {}) });
function classView(c, sessions) {
  const v = verbundOf(c);
  return {
    code: c.code,
    label: c.label,
    created: c.created,
    expires: c.expires,
    owner: c.owner || null,
    sessions: sessions.filter((s) => s.classCode === c.code).length,
    catalog: c.catalog || EMPTY_CATALOG,
    verbund: { enabled: v.enabled, shareSites: v.shareSites, showMap: v.showMap, seatChoice: v.seatChoice, hasInfra: !!v.infra, infraUpdated: v.infraUpdated },
  };
}

// --- Klassen-Verbund ---------------------------------------------------------------
//
// Status je Standort (vom Dashboard der Lehrperson) und Nachrichten nur im Arbeitsspeicher:
// kurzlebig, nach einem Neustart weg. Nachrichten sind Text von Lernenden: begrenzt, ohne Protokoll.
const verbundStatus = new Map();
const messages = new Map();
const STATUS_LEVELS = ['offline', 'connected', 'online', 'services', 'done'];
const MESSAGE_TTL_MS = 30 * 60_000;
const MAX_MESSAGES = 200;
const MAX_MESSAGE_TEXT = 500;
const MAX_SEAT = 62;
const validSeat = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_SEAT;
const cleanLabel = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 30) : '');

function cleanStatus(sites) {
  const out = {};
  if (!sites || typeof sites !== 'object') return out;
  for (const [seat, v] of Object.entries(sites).slice(0, MAX_SEAT)) {
    const n = Number(seat);
    if (!validSeat(n) || !v || typeof v !== 'object') continue;
    out[n] = {
      level: STATUS_LEVELS.includes(v.level) ? v.level : 'offline',
      goals: Number.isInteger(v.goals) && v.goals >= 0 && v.goals <= 99 ? v.goals : 0,
      total: Number.isInteger(v.total) && v.total >= 0 && v.total <= 99 ? v.total : 0,
      ...(v.faults && Number.isInteger(v.faults.fixed) && Number.isInteger(v.faults.total) && v.faults.fixed >= 0 && v.faults.total > 0 && v.faults.fixed <= v.faults.total && v.faults.total <= 99
        ? { faults: { fixed: v.faults.fixed, total: v.faults.total } }
        : {}),
    };
  }
  return out;
}

/** Platz für eine neue Session in der Klasse: gewünschter, sonst der nächste freie. */
function seatFor(classCode, wanted) {
  // Platz und Gruppe stehen im Verzeichnis (alles ausser dem Projekt): keine Datei lesen.
  const taken = new Set(entries('sessions').filter((s) => s.classCode === classCode).map((s) => s.site && s.site.seat).filter(Boolean));
  if (validSeat(wanted) && !taken.has(wanted)) return wanted;
  for (let n = 1; n <= MAX_SEAT; n++) if (!taken.has(n)) return n;
  return null;
}

/**
 * Beenden-Code der Prüfung prüfen: PBKDF2-HMAC-SHA-256 mit Salz (RFC 8018), Format
 * `pbkdf2-sha256$<Runden>$<Salz hex>$<Wert hex>` wie im Kern (src/core/tasks/exam.ts); ältere
 * Dateien nur SHA-256. Asynchron im Thread-Pool, damit der Server nicht blockiert; die Runden
 * sind gedeckelt, eine präparierte Datei kann den Server nicht beliebig lange rechnen lassen.
 */
const MAX_UNLOCK_ITERATIONS = 1_200_000;
async function unlockMatches(given, wanted) {
  const input = `leyonet-pruefung:${given}`;
  const m = /^pbkdf2-sha256\$(\d{1,7})\$([0-9a-f]{16,64})\$([0-9a-f]{64})$/.exec(wanted);
  if (m) {
    const rounds = Number(m[1]);
    if (rounds < 1 || rounds > MAX_UNLOCK_ITERATIONS) return false;
    const derived = await new Promise((resolve, reject) => crypto.pbkdf2(input, Buffer.from(m[2], 'hex'), rounds, 32, 'sha256', (e, key) => (e ? reject(e) : resolve(key))));
    return sameHash(derived.toString('hex'), m[3]);
  }
  return /^[0-9a-f]{64}$/.test(wanted) && sameHash(crypto.createHash('sha256').update(input).digest('hex'), wanted);
}

function classMessages(code, now = Date.now()) {
  const list = (messages.get(code) || []).filter((m) => now - m.time < MESSAGE_TTL_MS);
  messages.set(code, list);
  return list;
}

async function api(req, res, url) {
  const method = req.method || 'GET';
  const parts = url.pathname.split('/').filter(Boolean).slice(1); // ohne «api»

  if (parts[0] === 'config' && method === 'GET') return json(res, 200, publicConfig());

  // --- Sessions ---
  if (parts[0] === 'sessions') {
    // Ganze Klassen hinter einer Schul-Adresse (NAT) speichern laufend: grosszügige Grenze.
    // Lebenszeichen kommen in Klassen alle paar Sekunden und kosten fast nichts: eigene Grenze.
    if (parts[2] === 'ping' && method === 'POST' ? limited(req, 'ping', 2400) : limited(req, 'sessions', 600)) return fail(res, 429, 'rateLimited');
    // Neue Sessions legen Dateien an: eigene, engere Grenze.
    if (parts.length === 1 && method === 'POST' && (limited(req, 'newSession', NEW_SESSIONS_PER_MINUTE) || limitedGlobal('newSession', 1200))) return fail(res, 429, 'rateLimited');
    const s = settings();
    const ttl = s.sessionHours * 3_600_000;

    if (parts.length === 1 && method === 'POST') {
      const body = await readBody(req);
      if (!validProject(body.project)) return fail(res, 400, 'invalidProject');
      let classCode = null;
      if (body.classCode) {
        classCode = normalizeCode(body.classCode);
        if (!classCode || !loadClass(classCode)) return fail(res, 404, 'unknownClass');
      }
      // Ein Gerät tritt einer Klasse nur einmal bei: Der Browser schickt eine zufällige Gerätekennung
      // (nur in seinem Speicher, keine Personendaten); gespeichert wird nur ihr Hash. Kommt dasselbe Gerät
      // wieder, bekommt es seine bisherige Session zurück (mit neuem Schreib-Token) statt einer neuen.
      const device = classCode && typeof body.device === 'string' && /^[A-Za-z0-9_-]{24,64}$/.test(body.device) ? writerHash(`device:${body.device}`) : null;
      if (device) {
        const now = Date.now();
        const known = entries('sessions').find((m) => m.classCode === classCode && m.device === device && !m.exam);
        const full = known && loadSession(known.code);
        if (full) {
          const writer = crypto.randomBytes(24).toString('base64url');
          store('sessions', full.code, { ...full, writer: writerHash(writer), expires: Math.max(full.expires, now + ttl) });
          leases.set(full.code, now);
          return json(res, 200, { code: full.code, expires: Math.max(full.expires, now + ttl), classCode, site: full.site || null, writer, existing: true, project: full.project });
        }
      }
      if (!fits(projectSize(body.project), 1)) return fail(res, 507, 'storageFull');
      if (classCode && entries('sessions').filter((m) => m.classCode === classCode).length >= MAX_SESSIONS_PER_CLASS) return fail(res, 507, 'classFull');
      let code = newCode();
      while (indexes.sessions.has(code) || fs.existsSync(fileFor(dirs.sessions, code))) code = newCode();
      const now = Date.now();
      const writer = crypto.randomBytes(24).toString('base64url');
      // In einer Klasse: Platz (gewünscht oder nächster freier) und Gruppenbezeichnung für den Verbund.
      let site = null;
      if (classCode) {
        // Platz und Gruppe nur, wenn die Lehrperson die Wahl freigibt; sonst der nächste freie Platz.
        const cls = loadClass(classCode);
        const choose = !!cls && verbundOf(cls).enabled && verbundOf(cls).seatChoice;
        const seat = seatFor(classCode, choose ? body.site && body.site.seat : undefined);
        if (seat) site = { seat, label: choose ? cleanLabel(body.site && body.site.label) : '' };
      }
      const item = { code, created: now, updated: now, expires: now + ttl, classCode, ...(site ? { site } : {}), ...(device ? { device } : {}), project: body.project, writer: writerHash(writer) };
      store('sessions', code, item);
      leases.set(code, now);
      return json(res, 201, { code, expires: item.expires, classCode, site, writer });
    }

    if (tooManyMisses(req, 'session')) return fail(res, 429, 'rateLimited');
    const code = normalizeCode(parts[1]);
    // Erst den Inhalt der Anfrage lesen (kann bei langsamer Leitung dauern), dann den Stand laden:
    // sonst überschriebe ein laufendes Speichern eine inzwischen gesetzte Sperre, eine Freigabe
    // oder brächte eine gelöschte Session zurück.
    // Lebenszeichen sind klein (Fortschritt, Hilfe): enge Grösse und eine Grenze je Session.
    const isPing = parts[2] === 'ping' && method === 'POST';
    if (isPing && code && countKey(`ping:${code}`, 40)) return fail(res, 429, 'rateLimited');
    const body = code && (method === 'PUT' || method === 'POST') ? await readBody(req, isPing ? 2048 : MAX_BODY) : {};
    const item = code && parts.length <= 3 ? loadSession(code) : null;
    if (!item) {
      countMiss(req, 'session');
      return fail(res, 404, 'unknownSession');
    }
    const token = writerOf(req);
    const about = (it) => ({ locked: !!it.lock, connected: connected(code) });

    // Lebenszeichen des schreibenden Geräts (alle 20 s), damit kein zweites übernimmt.
    if (parts[2] === 'ping' && method === 'POST') {
      if (!isWriter(item, token)) return json(res, 409, { error: 'sessionTakenOver', ...about(item) });
      // Abgegebener Prüfungsplatz: nicht mehr belegen.
      if (item.submitted) return json(res, 423, { error: 'examClosed' });
      const now = Date.now();
      leases.set(code, now);
      if (!item.classCode) return json(res, 200, { ok: true, ...about(item) });
      // Klasse: Fortschritt (zwei kleine Zahlen) und Hilfe-Anfrage mitschicken.
      // Den Fortschritt hält der Server im Arbeitsspeicher und schreibt ihn höchstens alle 30 s in die Datei.
      const progress = readProgress(body.progress);
      const sig = signalOf(code);
      if (progress) {
        sig.progress = progress;
        if (JSON.stringify(progress) !== JSON.stringify(item.progress || null) && now - (sig.stored || 0) >= PROGRESS_STORE_MS) {
          sig.stored = now;
          store('sessions', code, { ...item, progress });
        }
      }
      if (body.help === true && !sig.help) sig.help = now;
      if (body.help === false) sig.help = 0;
      // Ergebnis des Angriffs (nur für den laufenden, nur bekannte Werte).
      const attack = attackOf(code, now);
      if (attack && body.attack && typeof body.attack === 'object' && body.attack.id === attack.id) {
        if (ATTACK_EFFECTS.includes(body.attack.effect)) attack.effect = body.attack.effect;
        // Abwehr-Einsatz abgeschlossen: Punkte und Dauer, nur einmal, nur ganze Zahlen im erlaubten Bereich.
        const { score, ms } = body.attack;
        if (!attack.response && Number.isInteger(score) && score >= 0 && score <= MAX_RESPONSE_SCORE && Number.isInteger(ms) && ms >= 0 && ms <= ATTACK_MS) attack.response = { score, ms };
      }
      // Physischer Vorfall: Rückmeldung, wie viele Geräte es getroffen hat (nur für den zugestellten).
      const inc = sig.incident;
      if (inc && inc.shown && body.incident && typeof body.incident === 'object' && body.incident.id === inc.id && Number.isInteger(body.incident.hit) && body.incident.hit >= 0 && body.incident.hit <= MAX_INCIDENT_COUNT) inc.hit = body.incident.hit;
      // Abwehr-Einsatz zum Vorfall abgeschlossen (Wiederherstellen): Punkte und Dauer, nur einmal, nur gültige Werte.
      const done = body.incidentResponse;
      if (inc && inc.shown && !inc.response && done && typeof done === 'object' && done.id === inc.id && Number.isInteger(done.score) && done.score >= 0 && done.score <= MAX_RESPONSE_SCORE && Number.isInteger(done.ms) && done.ms >= 0 && done.ms <= ATTACK_MS) inc.response = { score: done.score, ms: done.ms };
      // Zustellen nur einmal, und nicht, solange die Lehrperson die Session bearbeitet (sonst ginge die Änderung verloren).
      // Hat die Lehrperson den Vorfall beim Bearbeiten schon angewendet, geht nur die Meldung mit den Namen.
      let incident = null;
      if (incidentPending(inc, now) && (inc.victims || !teacherEditing(code, now))) {
        inc.shown = now;
        incident = inc.victims ? { id: inc.id, kind: inc.kind, count: inc.count, victims: inc.victims } : { id: inc.id, kind: inc.kind, count: inc.count, seed: inc.seed };
      }
      // «Erkennen» nur einmal zustellen (als Blinkdauer in ms); die Lehrperson sieht, ab wann es blinkt.
      let identify = false;
      if (sig.identify > now && !sig.identifyShown) {
        sig.identifyShown = now;
        identify = sig.identifyMs || IDENTIFY_SECONDS.standard * 1000;
      }
      return json(res, 200, { ok: true, ...about(item), updated: item.updated, help: !!sig.help, identify, teacher: teacherEditing(code, now), attack: attack ? { id: attack.id, kind: attack.kind } : null, ...(incident ? { incident } : {}) });
    }
    // Platz und Gruppe im Klassen-Verbund ändern (nur das schreibende Gerät).
    if (parts[2] === 'site' && method === 'PUT') {
      if (!item.classCode) return fail(res, 400, 'notInClass');
      if (!isWriter(item, token)) return json(res, 409, { error: 'sessionTakenOver', ...about(item) });
      // Platz und Gruppe selbst ändern nur, wenn die Lehrperson die Wahl freigegeben hat.
      const cls = loadClass(item.classCode);
      if (!cls || !verbundOf(cls).seatChoice) return fail(res, 403, 'seatFixed');
      const current = item.site || {};
      let seat = current.seat;
      if (body.seat !== undefined && body.seat !== current.seat) {
        if (!validSeat(body.seat)) return fail(res, 400, 'badSeat');
        if (seatFor(item.classCode, body.seat) !== body.seat) return fail(res, 409, 'seatTaken');
        seat = body.seat;
      }
      const site = { seat: seat || seatFor(item.classCode), label: body.label !== undefined ? cleanLabel(body.label) : current.label || '' };
      if (!site.seat) return fail(res, 409, 'seatTaken');
      store('sessions', code, { ...item, site });
      return json(res, 200, { site });
    }
    // Sperren mit PIN (nur das schreibende Gerät); Prüfungsplätze lassen sich nicht sperren.
    if (parts[2] === 'lock') {
      if (item.exam) return fail(res, 403, 'examSession');
      if (!isWriter(item, token)) return json(res, 409, { error: 'sessionTakenOver', ...about(item) });
      if (method === 'POST') {
        if (typeof body.pin !== 'string' || !PIN.test(body.pin)) return fail(res, 400, 'invalidPin');
        // Sperren rechnet (scrypt): eigene, enge Grenze.
        if (limited(req, 'lock', 20)) return fail(res, 429, 'rateLimited');
        const salt = crypto.randomBytes(16).toString('base64url');
        const hash = await pinHash(body.pin, salt);
        // Nach der Rechnung neu lesen: inzwischen kann gespeichert worden sein.
        const latest = loadSession(code);
        if (!latest || !isWriter(latest, token)) return json(res, 409, { error: 'sessionTakenOver', ...about(latest || item) });
        store('sessions', code, { ...latest, lock: { salt, hash } });
        return json(res, 200, { locked: true });
      }
      if (method === 'DELETE') {
        const { lock: _lock, ...rest } = item;
        store('sessions', code, rest);
        return json(res, 200, { locked: false });
      }
      return fail(res, 405, 'methodNotAllowed');
    }
    // Prüfung abgeben: letzten Stand speichern und den Platz sofort schliessen (nur das schreibende
    // Gerät). Danach nimmt der Server nichts mehr an, auch nicht in der Gnadenfrist; der Zeitpunkt
    // steht im Cockpit der Lehrperson.
    if (parts[2] === 'submit' && method === 'POST') {
      if (!item.exam) return fail(res, 400, 'notAnExam');
      if (!isWriter(item, token)) return json(res, 409, { error: 'sessionTakenOver', ...about(item) });
      const exam = loadExam(item.exam.id);
      const seat = exam && exam.seats.find((s) => s.id === item.exam.seat);
      if (!exam || !seat) return fail(res, 404, 'unknownSession');
      if (!sebAllowed(req, exam, req.headers['x-leyonet-seb'])) return fail(res, 403, 'sebRequired');
      if (seat.submitted) return json(res, 200, { exam: seatStatus(exam, seat) });
      const now = Date.now();
      if (!seatStart(exam, seat) || now > seat.until + EXAM_GRACE_MS) return json(res, 423, { error: 'examClosed', exam: seatStatus(exam, seat) });
      if (body.project !== undefined && !validProject(body.project)) return fail(res, 400, 'invalidProject');
      seat.submitted = now;
      seat.until = Math.min(seat.until, now);
      saveExam(exam);
      store('sessions', code, { ...item, ...(body.project !== undefined ? { project: body.project, updated: now } : {}), submitted: now });
      leases.delete(code);
      return json(res, 200, { exam: seatStatus(exam, seat) });
    }
    // Code zum Beenden des Prüfungsmodus prüfen: auf dem Server, mit begrenzten Versuchen pro Platz.
    if (parts[2] === 'unlock' && method === 'POST') {
      if (!item.exam) return fail(res, 400, 'notAnExam');
      // Zuerst das Schreib-Token: Ein fremdes Gerät (gleiche Schul-Adresse) verbraucht so kein Kontingent.
      if (!isWriter(item, token)) return json(res, 409, { error: 'sessionTakenOver', ...about(item) });
      if (limited(req, `unlock:${code}`, 10)) return fail(res, 429, 'rateLimited');
      if (typeof body.code !== 'string' || !body.code.replace(/\s+/g, '')) return fail(res, 400, 'codeRequired');
      const exam = loadExam(item.exam.id);
      const seat = exam && exam.seats.find((s) => s.id === item.exam.seat);
      if (!exam || !seat) return fail(res, 404, 'unknownSession');
      if (!sebAllowed(req, exam, req.headers['x-leyonet-seb'])) return fail(res, 403, 'sebRequired');
      const now = Date.now();
      let lock = unlockState(exam, seat, now);
      if (lock.expired) {
        delete seat.unlockFails;
        lock = unlockState(exam, seat, now);
      }
      if (lock.lockedUntil !== 0) return json(res, 423, { error: 'unlockLocked', exam: seatStatus(exam, seat) });
      const wanted = exam.learner && exam.learner.tasks && exam.learner.tasks.exam && exam.learner.tasks.exam.unlock;
      const given = typeof body.code === 'string' ? body.code.replace(/\s+/g, '').toUpperCase().slice(0, 40) : '';
      // Ohne Code in der Prüfungsdatei lässt sich der Modus nicht hier beenden (nur durch Ende der Prüfung).
      if (typeof wanted === 'string' && given && (await unlockMatches(given, wanted))) {
        delete seat.unlockFails;
        delete seat.unlockLast;
        saveExam(exam);
        return json(res, 200, { ok: true, exam: seatStatus(exam, seat) });
      }
      seat.unlockFails = Math.min((seat.unlockFails || 0) + 1, MAX_UNLOCK_ATTEMPTS);
      seat.unlockLast = now;
      saveExam(exam);
      return json(res, 403, { error: 'wrongCode', exam: seatStatus(exam, seat) });
    }
    if (parts.length !== 2) return fail(res, 404, 'unknownSession');

    if (method === 'GET') {
      // Prüfungsplatz mit SEB-Pflicht: auch Lesen nur aus dem Safe Exam Browser (die Lehrperson
      // sieht Plätze über die Admin-Konsole an).
      let examSeat = null;
      if (item.exam) {
        const exam = loadExam(item.exam.id);
        if (!exam) return fail(res, 404, 'unknownSession');
        if (!sebAllowed(req, exam, req.headers['x-leyonet-seb'])) return fail(res, 403, 'sebRequired');
        examSeat = exam.seats.find((s) => s.id === item.exam.seat) || { id: item.exam.seat };
      }
      const forLearner = (project) => (examSeat ? learnerProject(project, examSeat) : project);
      const base = { code, expires: item.expires, classCode: item.classCode, site: item.site || null, project: forLearner(item.project) };
      // Nur ansehen (z.B. Lehrperson): kein Schreibrecht, verdrängt niemanden.
      // Prüfungsplätze nie über den Session-Code ansehen: Die Lehrperson sieht sie über die Admin-Konsole.
      if (url.searchParams.get('watch') === '1') {
        if (item.exam) return fail(res, 403, 'examSession');
        return json(res, 200, { ...base, updated: item.updated, watch: true, ...about(item) });
      }
      const pin = req.headers['x-leyonet-pin'];
      const claimed = await claimWriter(code, item, token, typeof pin === 'string' ? pin : '');
      if (claimed.error) return json(res, claimed.status, { error: claimed.error, ...about(item) });
      return json(res, 200, { ...base, project: forLearner(claimed.item.project), writer: claimed.token, ...about(claimed.item) });
    }
    if (method === 'PUT') {
      if (!validProject(body.project)) return fail(res, 400, 'invalidProject');
      // Ältere Sessions ohne Schreib-Token übernimmt das erste Gerät, das speichert.
      if (item.writer && !isWriter(item, token)) return json(res, 409, { error: 'sessionTakenOver', ...about(item) });
      let writer = null;
      if (!item.writer) {
        writer = crypto.randomBytes(24).toString('base64url');
        item.writer = writerHash(writer);
      }
      leases.set(code, Date.now());
      const now = Date.now();
      // Prüfungs-Session: nur speichern, solange die Zeit des Platzes läuft (plus kurze Gnadenfrist).
      if (item.exam) {
        const exam = loadExam(item.exam.id);
        const seat = exam && exam.seats.find((s) => s.id === item.exam.seat);
        if (!exam || !seat) return fail(res, 404, 'unknownSession');
        if (!seatStart(exam, seat) || seat.submitted || now > seat.until + EXAM_GRACE_MS) return json(res, 423, { error: 'examClosed', exam: seatStatus(exam, seat) });
        if (!sebAllowed(req, exam, req.headers['x-leyonet-seb'])) return fail(res, 403, 'sebRequired');
        store('sessions', code, { ...item, project: body.project, updated: now });
        return json(res, 200, { code, expires: item.expires, exam: seatStatus(exam, seat), ...(writer ? { writer } : {}) });
      }
      // Die Lehrperson bearbeitet die Session gerade: Lernende sehen nur zu.
      if (teacherEditing(code, now)) return json(res, 423, { error: 'teacherEditing', ...about(item) });
      // Die Frist läuft ab der letzten Änderung (Arbeit geht nicht mitten in der Lektion verloren).
      const before = indexes.sessions.get(code);
      if (!fits(projectSize(body.project) - (before ? before.size : 0))) return fail(res, 507, 'storageFull');
      // Fortschritt der Lernziele (für das Dashboard), nur zwei kleine Zahlen.
      const progress = readProgress(body.progress) || item.progress;
      const next = { ...item, project: body.project, updated: now, expires: now + ttl, ...(progress ? { progress } : {}) };
      store('sessions', code, next);
      return json(res, 200, { code, expires: next.expires, ...(writer ? { writer } : {}), ...about(next) });
    }
    if (method === 'DELETE') {
      // Abgaben einer Prüfung löscht nur der Admin.
      if (item.exam) return fail(res, 403, 'examSession');
      // Löschen darf nur das schreibende Gerät (sonst könnte jeder mit dem Code fremde Arbeit löschen).
      if (item.writer && !isWriter(item, token)) return json(res, 409, { error: 'sessionTakenOver', ...about(item) });
      drop('sessions', code);
      leases.delete(code);
      return json(res, 200, { deleted: true });
    }
    return fail(res, 405, 'methodNotAllowed');
  }

  // --- Prüfung beitreten (mit Platz-Code) ---
  if (parts[0] === 'exams' && parts[1] === 'join' && method === 'POST') {
    if (limited(req, 'examJoin', 600) || tooManyMisses(req, 'seat')) return fail(res, 429, 'rateLimited');
    const body = await readBody(req);
    const seatCode = normalizeCode(body.seatCode);
    const found = seatCode && findSeat(seatCode);
    if (!found) {
      countMiss(req, 'seat');
      return fail(res, 404, 'unknownSeat');
    }
    const { exam, seat } = found;
    if (!sebAllowed(req, exam, body.sebKey)) return fail(res, 403, 'sebRequired');
    // Zeitfenster: Die Arbeitszeit beginnt beim ersten Beitreten (nicht schon beim blossen Nachschauen, ob es offen ist).
    if (exam.mode === 'window' && !seat.started && !seat.submitted && seatState(exam, seat) === 'open') {
      const now = Date.now();
      seat.started = now;
      seat.until = plannedUntil(exam, seat, now);
      if (!exam.started) exam.started = now;
      saveExam(exam);
    }
    // Freigegeben: Die Arbeitszeit beginnt erst, wenn die Person «Prüfung starten» drückt (start: true).
    if (exam.mode !== 'window' && body.start === true && seatState(exam, seat) === 'ready') {
      const now = Date.now();
      seat.started = now;
      seat.until = plannedUntil(exam, seat, now);
      if (!exam.started) exam.started = now;
      saveExam(exam);
    }
    const status = seatStatus(exam, seat);
    if (status.state === 'waiting' || status.state === 'ready') return json(res, 200, { exam: status });
    // Weiterarbeiten: vorhandene Session des Platzes; sonst neue mit der Prüfungsdatei.
    // Abgegeben: Die Arbeit geht nicht mehr hinaus (der Platz-Code steht auf der Platzkarte).
    // Öffnet die Lehrperson den Platz wieder (Nachteilsausgleich), geht es normal weiter.
    if (status.state === 'closed') return json(res, 200, { exam: status });
    const known = entries('sessions').find((x) => x.exam && x.exam.id === exam.id && x.exam.seat === seat.id);
    let session = known ? loadSession(known.code) : null;
    let fresh = false;
    if (!session) {
      let code = newCode();
      while (indexes.sessions.has(code) || fs.existsSync(fileFor(dirs.sessions, code))) code = newCode();
      const now = Date.now();
      session = { code, created: now, updated: now, expires: exam.expires, classCode: null, exam: { id: exam.id, seat: seat.id }, project: learnerProject(exam.learner, seat) };
      // Prüfungsplätze zählen nicht zur Grenze: Eine Prüfung darf nie an vollem Speicher scheitern.
      store('sessions', code, session);
      fresh = true;
    }
    // Ein Platz ist nur an einem Gerät offen; ein zweiter Browser wartet, bis die Lehrperson freigibt.
    const claimed = await claimWriter(session.code, session, typeof body.writer === 'string' ? body.writer : '', '');
    if (claimed.error) return json(res, 409, { error: 'seatInUse', exam: status });
    return json(res, 200, { exam: status, session: session.code, fresh, variant: seat.variant || null, project: learnerProject(claimed.item.project, seat), writer: claimed.token });
  }

  // --- Resultat einer Prüfung ansehen (mit Platz-Code, nach der Freigabe durch die Lehrperson) ---
  if (parts[0] === 'exams' && parts[1] === 'result' && method === 'POST') {
    if (limited(req, 'examResult', 30) || tooManyMisses(req, 'seat')) return fail(res, 429, 'rateLimited');
    const body = await readBody(req, 1024);
    const seatCode = normalizeCode(body.seatCode);
    const found = seatCode && findSeat(seatCode);
    if (!found) {
      countMiss(req, 'seat');
      return fail(res, 404, 'unknownSeat');
    }
    const { exam, seat } = found;
    const report = seatResult(exam, seat);
    if (!report) return fail(res, 404, 'noResult');
    return json(res, 200, { title: exam.title, seat: seat.id, released: exam.results.released, report });
  }

  // --- Klassen beitreten ---
  if (parts[0] === 'classes' && parts[1] === 'join' && method === 'POST') {
    if (limited(req, 'join', 30)) return fail(res, 429, 'rateLimited');
    const body = await readBody(req);
    const code = normalizeCode(body.classCode);
    const item = code && loadClass(code);
    if (!item) return fail(res, 404, 'unknownClass');
    const v = verbundOf(item);
    return json(res, 200, { classCode: code, label: item.label, catalog: item.catalog || EMPTY_CATALOG, verbund: { enabled: v.enabled, shareSites: v.shareSites, showMap: v.showMap, seatChoice: v.enabled && v.seatChoice } });
  }

  // --- Klassen-Verbund (öffentlich mit Klassen-Code) ---
  if (parts[0] === 'classes' && parts[2] === 'verbund' && method === 'GET') {
    if (limited(req, 'verbund', 600) || tooManyMisses(req, 'class')) return fail(res, 429, 'rateLimited');
    const code = normalizeCode(parts[1]);
    const item = code && loadClass(code);
    if (!item) {
      countMiss(req, 'class');
      return fail(res, 404, 'unknownClass');
    }
    const v = verbundOf(item);
    if (!v.enabled) return json(res, 200, { enabled: false });
    // Nur Geändertes seit `since` mitschicken: Die ganze Klasse fragt alle paar Sekunden.
    const since = Number(new URL(req.url, 'http://x').searchParams.get('since')) || 0;
    // Eckdaten aus dem Verzeichnis; das Projekt nur von der Platte, wenn es mitgeschickt wird.
    const members = entries('sessions').filter((m) => m.classCode === code && m.site);
    const status = verbundStatus.get(code);
    return json(res, 200, {
      enabled: true,
      label: item.label,
      shareSites: v.shareSites,
      showMap: v.showMap,
      infraUpdated: v.infraUpdated,
      ...(v.infra && v.infraUpdated > since ? { infra: v.infra } : {}),
      // Andere Standorte (Netzwerk-Konfiguration) nur, wenn die Lehrperson das freigibt; nie Session-Codes.
      sites: members.map((x) => {
        const full = v.shareSites && x.updated > since ? loadSession(x.code) : null;
        return { seat: x.site.seat, label: x.site.label || '', updated: x.updated, ...(full ? { project: full.project } : {}) };
      }),
      ...(v.showMap && status ? { status: status.sites, statusTime: status.time } : {}),
      now: Date.now(),
    });
  }

  // Nachrichten im Verbund: nur Mitglieder der Klasse (Session mit Schreibrecht) senden.
  if (parts[0] === 'classes' && parts[2] === 'messages') {
    if (limited(req, 'messages', 600)) return fail(res, 429, 'rateLimited');
    const code = normalizeCode(parts[1]);
    const item = code && loadClass(code);
    if (!item || !verbundOf(item).enabled) return fail(res, 404, 'unknownClass');
    if (method === 'GET') {
      // Lesen nur mit einer eigenen Session der Klasse (Schreibrecht). Nachrichten an andere Standorte
      // erscheinen ohne Betreff und Text (nur für die Funkspur auf der Karte); die Zentrale liest alles
      // über die Admin-Konsole (`/api/admin/classes/<code>/messages`).
      const q = new URL(req.url, 'http://x').searchParams;
      const after = Number(q.get('after')) || 0;
      const own = normalizeCode(q.get('session'));
      const reader = own && loadSession(own);
      if (!reader || reader.classCode !== code || !reader.site || !isWriter(reader, writerOf(req))) return fail(res, 403, 'notInClass');
      const seat = reader.site.seat;
      return json(
        res,
        200,
        classMessages(code)
          .filter((m) => m.id > after)
          .map((m) => (m.to === seat || m.to === -1 || m.from === seat ? m : { id: m.id, time: m.time, from: m.from, fromLabel: m.fromLabel, to: m.to, hidden: true })),
      );
    }
    if (method === 'POST') {
      const body = await readBody(req);
      const own = normalizeCode(body.session);
      const sender = own && loadSession(own);
      if (!sender || sender.classCode !== code || !sender.site || !isWriter(sender, writerOf(req))) return fail(res, 403, 'notInClass');
      if (limited(req, `msg:${own}`, 6)) return fail(res, 429, 'rateLimited');
      const text = typeof body.text === 'string' ? body.text.replace(/\u0000/g, '').trim().slice(0, MAX_MESSAGE_TEXT) : '';
      const subject = cleanLabel(body.subject) || 'Nachricht';
      // 0 = Zentrale, -1 = alle Standorte
      const to = body.to === 0 || body.to === -1 || validSeat(body.to) ? body.to : null;
      if (!text || to === null) return fail(res, 400, 'emptyText');
      const list = classMessages(code);
      const id = (list.at(-1)?.id || 0) + 1;
      list.push({ id, time: Date.now(), from: sender.site.seat, fromLabel: sender.site.label || '', to, subject, text });
      while (list.length > MAX_MESSAGES) list.shift();
      return json(res, 201, { id });
    }
    return fail(res, 405, 'methodNotAllowed');
  }

  // --- Rückmeldungen ---
  if (parts[0] === 'feedback' && parts.length === 1 && method === 'POST') {
    if (limited(req, 'feedback', 5) || limitedGlobal('feedback', 60)) return fail(res, 429, 'rateLimited');
    const s = settings();
    if (!s.feedbackEnabled) return fail(res, 403, 'feedbackDisabled');
    const body = await readBody(req);
    const kind = ['problem', 'idea', 'other'].includes(body.kind) ? body.kind : 'other';
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, MAX_FEEDBACK_TEXT) : '';
    if (!text) return fail(res, 400, 'emptyText');
    const withProject = validProject(body.project);
    if (indexes.feedback.size >= MAX_FEEDBACK || !fits((withProject ? projectSize(body.project) : 0) + text.length)) return fail(res, 507, 'storageFull');
    const id = crypto.randomUUID();
    const now = Date.now();
    const item = {
      id,
      kind,
      text,
      created: now,
      expires: now + s.feedbackDays * 86_400_000,
      status: 'open',
      // Nur technische Angaben, keine Personendaten.
      version: typeof body.version === 'string' ? body.version.slice(0, 20) : '',
      locale: typeof body.locale === 'string' ? body.locale.slice(0, 5) : '',
      project: withProject ? body.project : null,
    };
    store('feedback', id, item);
    return json(res, 201, { ok: true });
  }

  // --- Admin ---
  if (parts[0] === 'admin') return admin(req, res, parts.slice(1), method);

  return fail(res, 404, 'notFound');
}

function list(dir) {
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith('.json'));
  } catch {
    return [];
  }
  const now = Date.now();
  return names.map((n) => readJson(path.join(dir, n))).filter((item) => item && item.expires > now);
}

async function admin(req, res, parts, method) {
  if (parts[0] === 'login' && method === 'POST') {
    // Auch insgesamt begrenzt: Raten des Passworts bleibt aussichtslos, selbst mit vielen Adressen.
    if (!ADMIN_PASSWORD) return fail(res, 403, 'adminDisabled');
    if (limited(req, 'loginAny', 120)) return fail(res, 429, 'rateLimited');
    const body = await readBody(req, 4096);
    const given = typeof body.password === 'string' ? body.password : '';
    let who = null;
    if (TENANT_KEY.test(given.trim())) {
      // Zugangsschlüssel haben 192 Bit Zufall: Raten ist aussichtslos, darum zählt hier nicht die
      // enge Grenze der Passwörter. So sperrt niemand aus dem Schulnetz mit falschen Anmeldungen
      // die Lehrpersonen aus (z.B. vor einer Prüfung).
      const t = tenantByKey(given);
      if (t && t.disabled) {
        logTenant(t.id, 'loginFailed');
        return fail(res, 403, 'accountDisabled');
      }
      if (t) who = { role: t.role, tenant: t.id, label: t.label };
      // Richtige Kennung, falsches Geheimnis: im Protokoll des Zugangs festhalten.
      else logTenant(TENANT_KEY.exec(given.trim())[1], 'loginFailed');
    } else {
      // Passwort (von Menschen gewählt): je Adresse und insgesamt begrenzt. Greift die Grenze für
      // alle (viele Fehlversuche von vielen Adressen), kommt der Hauptadmin mit Zwei-Faktor trotzdem
      // hinein: nur wenn Passwort und Code zusammen stimmen, sonst ohne jeden Hinweis 429 (kein
      // Raten möglich, und die Fehlversuche sperren den Zugang nicht).
      if (limited(req, 'login', 10)) return fail(res, 429, 'rateLimited');
      if (limitedGlobal('login', 30)) {
        const data = accountData({ role: 'super' });
        const code = typeof body.code === 'string' ? body.code.slice(0, 40) : '';
        if (!(data.mfa && data.mfa.enabled) || !code.trim() || !checkPassword(given)) return fail(res, 429, 'rateLimited');
        if (checkSecondFactor({ role: 'super' }, data, code) !== 'ok') return fail(res, 429, 'rateLimited');
        return issueToken(res, { role: 'super', tenant: null, label: null });
      }
      if (checkPassword(given)) who = { role: 'super', tenant: null, label: null };
    }
    if (!who) return fail(res, 401, 'wrongPassword');
    // Zweiter Faktor (falls eingerichtet): erst nach richtigem Passwort bzw. Schlüssel gefragt.
    const data = accountData(who);
    const id = accountId(who);
    if (data.mfa && data.mfa.enabled) {
      if (typeof body.code !== 'string' || !body.code.trim()) return json(res, 401, { error: 'mfaRequired' });
      if (limited(req, 'mfa', 60) || mfaLocked(id)) return fail(res, 429, 'rateLimited');
      const result = checkSecondFactor(who, data, body.code.slice(0, 40));
      if (result !== 'ok') {
        countMfaFail(id);
        if (who.tenant) logTenant(who.tenant, 'mfaFailed');
        if (result === 'unreadable') console.error('Zwei-Faktor: Geheimnis nicht lesbar (ADMIN_PASSWORD geändert?). Anmeldung mit Wiederherstellungscode möglich.');
        return fail(res, 401, result === 'unreadable' ? 'mfaUnreadable' : 'wrongCode');
      }
      mfaFails.delete(id);
    }
    if (who.tenant) logTenant(who.tenant, 'login');
    return issueToken(res, who);
  }
  const who = principal(req);
  if (!who) return fail(res, 401, 'notLoggedIn');
  /** Nur der Hauptadmin: sonst 403 senden und true liefern (Aufrufer bricht ab). */
  const superOnly = () => {
    if (who.role === 'super') return false;
    fail(res, 403, 'notAllowed');
    return true;
  };

  const current = (req.headers.authorization || '').slice(7);
  if (parts[0] === 'logout' && method === 'POST') {
    const body = await readBody(req, 1024);
    // «Überall abmelden»: alle Anmeldungen dieses Zugangs ausser der aktuellen beenden.
    if (body.others === true) {
      let n = 0;
      for (const [k, e] of tokens) if (k !== current && accountId(e) === accountId(who)) (tokens.delete(k), n++);
      return json(res, 200, { ok: true, ended: n });
    }
    tokens.delete(current);
    return json(res, 200, { ok: true });
  }

  // Eigene Sicherheit: Zwei-Faktor, letzte Anmeldung, offene Anmeldungen (ohne Adressen oder Geräte).
  if (parts[0] === 'me' && method === 'GET') {
    const data = accountData(who);
    const now = Date.now();
    const logins = [...tokens.values()].filter((e) => accountId(e) === accountId(who) && e.expires > now && now - (e.seen || 0) <= ADMIN_IDLE_MS).length;
    return json(res, 200, {
      role: who.role,
      label: who.label,
      mfa: { enabled: !!(data.mfa && data.mfa.enabled), recoveryLeft: data.mfa && Array.isArray(data.mfa.recovery) ? data.mfa.recovery.length : 0, required: !!settings().mfaRequired, setupNeeded: !!who.mfaSetup || (!!settings().mfaRequired && !(data.mfa && data.mfa.enabled)) },
      previousLogin: data.previousLogin || null,
      logins,
      idleMinutes: ADMIN_IDLE_MS / 60_000,
      ...(who.role === 'super' ? { encrypted: encrypting() } : {}),
    });
  }
  if (parts[0] === 'mfa' && method === 'POST') {
    const body = await readBody(req, 2048);
    const id = accountId(who);
    const data = accountData(who);
    // Einrichten, Schritt 1: neues Geheimnis (noch nicht aktiv), für App bzw. QR-Code.
    // Ist Zwei-Faktor schon an, lässt er sich nicht einfach ersetzen (sonst bände ein entwendetes
    // Token den Zugang an eine fremde App): erst mit gültigem Code ausschalten, dann neu einrichten.
    if ((parts[1] === 'setup' || parts[1] === 'enable') && data.mfa && data.mfa.enabled) return fail(res, 409, 'mfaOn');
    // Fehlversuche mit einem Token zählen getrennt von der Anmeldung (sperren sie nicht).
    const tokenId = `${id}:token`;
    if (parts[1] === 'setup') {
      const secret = base32(crypto.randomBytes(20));
      mfaPending.set(id, { secret, expires: Date.now() + 10 * 60_000 });
      const name = who.role === 'super' ? 'Admin' : String(who.label || 'Zugang').replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 40) || 'Zugang';
      const issuer = 'leyoNET';
      return json(res, 200, { secret, uri: `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(name)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30` });
    }
    // Schritt 2: mit einem Code aus der App bestätigen, dann aktiv; Wiederherstellungscodes einmal anzeigen.
    if (parts[1] === 'enable') {
      if (limited(req, 'mfa', 60) || mfaLocked(tokenId)) return fail(res, 429, 'rateLimited');
      const pending = mfaPending.get(id);
      if (!pending || pending.expires < Date.now()) return fail(res, 409, 'mfaNoSetup');
      const step = totpStep(unbase32(pending.secret), String(body.code || '').replace(/\s/g, ''), 0);
      if (step === null) {
        countMfaFail(tokenId);
        return fail(res, 401, 'wrongCode');
      }
      mfaPending.delete(id);
      const recovery = newRecoveryCodes();
      saveAccountData(who, { ...data, mfa: { enabled: true, since: Date.now(), secret: encryptKey({ secret: pending.secret }), step, recovery: recovery.map(recoveryHash) } });
      const entry = tokens.get(current);
      if (entry) delete entry.mfaSetup;
      // Andere Anmeldungen dieses Zugangs (ohne zweiten Faktor ausgestellt) beenden.
      for (const [k, e] of tokens) if (k !== current && accountId(e) === id) tokens.delete(k);
      return json(res, 200, { enabled: true, recovery });
    }
    // Ausschalten oder neue Wiederherstellungscodes: nur mit gültigem Code (oder Wiederherstellungscode).
    if (parts[1] === 'disable' || parts[1] === 'recovery') {
      if (!data.mfa || !data.mfa.enabled) return fail(res, 409, 'mfaOff');
      if (parts[1] === 'disable' && settings().mfaRequired) return fail(res, 409, 'mfaRequired');
      if (limited(req, 'mfa', 60) || mfaLocked(tokenId)) return fail(res, 429, 'rateLimited');
      const result = checkSecondFactor(who, data, String(body.code || '').slice(0, 40));
      if (result !== 'ok') {
        countMfaFail(tokenId);
        return fail(res, 401, result === 'unreadable' ? 'mfaUnreadable' : 'wrongCode');
      }
      const after = accountData(who);
      if (parts[1] === 'disable') {
        const { mfa: _m, ...rest } = after;
        saveAccountData(who, rest);
        return json(res, 200, { enabled: false });
      }
      const recovery = newRecoveryCodes();
      saveAccountData(who, { ...after, mfa: { ...after.mfa, recovery: recovery.map(recoveryHash) } });
      return json(res, 200, { enabled: true, recovery });
    }
    return fail(res, 404, 'notFound');
  }
  // Zwei-Faktor verlangt und noch nicht eingerichtet: nur Einrichten und Abmelden.
  // Auch Anmeldungen von vor dem Einschalten von «für alle verlangen» gelten nur noch zum Einrichten.
  if (who.mfaSetup || (settings().mfaRequired && !(accountData(who).mfa && accountData(who).mfa.enabled))) return fail(res, 403, 'mfaSetupRequired');

  // Offline-Datei genau dieser Version (unverändert, ohne die Anpassungen der Webversion), z.B. für das
  // Prüfungsdossier: So lässt sich eine Prüfung in Jahren ohne Server öffnen. Nur für Angemeldete.
  if (parts[0] === 'offline' && parts.length === 1 && method === 'GET') {
    return json(res, 200, { html: fs.readFileSync(RELEASE_FILE, 'utf8') });
  }
  if (parts[0] === 'overview' && method === 'GET') {
    const sessions = entries('sessions');
    const feedback = who.role === 'super' ? entries('feedback') : [];
    const u = usage();
    return json(res, 200, {
      me: { role: who.role, label: who.label },
      settings: settings(),
      sessions: who.role === 'super' ? sessions.length : null,
      storage: who.role === 'super' ? { bytes: u.bytes, maxBytes: MAX_STORAGE_BYTES, sessions: u.sessions, maxSessions: MAX_SESSIONS } : null,
      classes: list(dirs.classes)
        .filter((c) => canSee(who, c.owner))
        .map((c) => classView(c, sessions))
        .sort((a, b) => b.created - a.created),
      feedbackOpen: feedback.filter((f) => f.status === 'open').length,
      feedbackTotal: feedback.length,
    });
  }

  // --- Zugänge ---
  if (parts[0] === 'tenants') {
    if (who.role === 'teacher') return fail(res, 403, 'notAllowed');
    const mine = (t) => who.role === 'super' || t.school === who.tenant;
    if (parts.length === 1 && method === 'GET') {
      const counts = ownerCounts();
      return json(res, 200, tenants().filter(mine).map((t) => tenantView(t, counts)).sort((a, b) => a.label.localeCompare(b.label)));
    }
    // Protokoll aller sichtbaren Zugänge, neueste zuerst (höchstens 300 Einträge).
    if (parts[1] === 'log' && parts.length === 2 && method === 'GET') {
      const all = tenants()
        .filter(mine)
        // Je Zugang neueste zuerst, damit gleichzeitige Einträge (gleiche Millisekunde) richtig liegen.
        .flatMap((t) => trimLog(t.log).slice().reverse().map((e) => ({ ...e, id: t.id, label: t.label })))
        .sort((a, b) => b.at - a.at)
        .slice(0, 300);
      return json(res, 200, all);
    }
    if (parts.length === 1 && method === 'POST') {
      const body = await readBody(req);
      const label = typeof body.label === 'string' ? body.label.trim().slice(0, 40) : '';
      if (!label) return fail(res, 400, 'labelRequired');
      const role = who.role === 'school' ? 'teacher' : body.role === 'teacher' ? 'teacher' : 'school';
      let school = null;
      if (role === 'teacher') {
        school = who.role === 'school' ? who.tenant : body.school ? String(body.school) : null;
        if (school && loadTenant(school)?.role !== 'school') return fail(res, 400, 'unknownSchool');
      }
      if (tenants().length >= MAX_TENANTS) return fail(res, 507, 'storageFull');
      let id = crypto.randomBytes(4).toString('hex');
      while (loadTenant(id)) id = crypto.randomBytes(4).toString('hex');
      const secret = newTenantSecret();
      const t = withLog({ id, label, role, school, secret: secretHash(secret), created: Date.now() }, 'created', who);
      saveTenant(t);
      return json(res, 201, { ...tenantView(t), key: tenantKey(t, secret) });
    }
    const t = loadTenant(parts[1]);
    if (!t || !mine(t)) return fail(res, 404, 'unknownTenant');
    // Zwei-Faktor zurücksetzen (Handy verloren): Hauptadmin für alle, Schule für ihre Lehrpersonen.
    if (parts[2] === 'mfa' && parts.length === 3 && method === 'DELETE') {
      const { mfa: _m, ...rest } = t.security || {};
      saveTenant(withLog({ ...t, security: rest }, 'mfaReset', who));
      for (const [k, e] of tokens) if (e.tenant === t.id) tokens.delete(k);
      return json(res, 200, tenantView({ ...t, security: rest }));
    }
    if (parts[2] === 'log' && parts.length === 3 && method === 'GET') return json(res, 200, trimLog(t.log).slice().reverse());
    // Sperren (z.B. Lehrperson verlässt die Schule) oder wieder freigeben; Klassen und Prüfungen bleiben.
    if (parts[2] === 'disabled' && parts.length === 3 && method === 'PUT') {
      const body = await readBody(req, 1024);
      if (typeof body.on !== 'boolean') return fail(res, 400, 'badRequest');
      const { disabled: _d, ...base } = t;
      const next = withLog(body.on ? { ...base, disabled: true } : base, body.on ? 'disabled' : 'enabled', who);
      saveTenant(next);
      if (body.on) for (const [k, e] of tokens) if (e.tenant === t.id) tokens.delete(k);
      return json(res, 200, tenantView(next));
    }
    // Überall abmelden (z.B. Gerät im Schulzimmer angemeldet geblieben).
    if (parts[2] === 'logout' && parts.length === 3 && method === 'POST') {
      let n = 0;
      for (const [k, e] of tokens) if (e.tenant === t.id) (tokens.delete(k), n++);
      saveTenant(withLog(t, 'loggedOut', who));
      return json(res, 200, { ended: n });
    }
    if (parts[2] === 'key' && parts.length === 3 && method === 'POST') {
      // Neuer Schlüssel: der alte gilt sofort nicht mehr, Anmeldungen damit enden.
      const secret = newTenantSecret();
      saveTenant(withLog({ ...t, secret: secretHash(secret) }, 'keyNew', who));
      for (const [k, e] of tokens) if (e.tenant === t.id) tokens.delete(k);
      return json(res, 200, { ...tenantView(t), key: tenantKey(t, secret) });
    }
    if (parts.length === 2 && method === 'PATCH') {
      const body = await readBody(req);
      const label = typeof body.label === 'string' ? body.label.trim().slice(0, 40) : '';
      if (!label) return fail(res, 400, 'labelRequired');
      saveTenant(withLog({ ...t, label }, 'renamed', who));
      return json(res, 200, tenantView({ ...t, label }));
    }
    if (parts.length === 2 && method === 'DELETE') {
      // Lehrpersonen einer gelöschten Schule gleich mit; ihre Klassen und Prüfungen sieht danach nur der Hauptadmin.
      for (const x of tenants()) if (x.id === t.id || x.school === t.id) {
        remove(path.join(dirs.tenants, `${x.id}.json`));
        for (const [k, e] of tokens) if (e.tenant === x.id) tokens.delete(k);
      }
      return json(res, 200, { ok: true });
    }
    return fail(res, 405, 'methodNotAllowed');
  }

  // Ergebnis der Release-Prüfungen (Datenschutz, Sicherheit, Lizenzen), erzeugt von scripts/release-checks.mjs.
  if (parts[0] === 'checks' && method === 'GET') {
    if (superOnly()) return;
    const report = readJson(CHECKS_FILE);
    return report ? json(res, 200, report) : fail(res, 404, 'noChecks');
  }

  if (parts[0] === 'settings' && method === 'PUT') {
    if (superOnly()) return;
    const body = await readBody(req);
    const current = settings();
    const int = (v, min, max, fallback) => (Number.isInteger(v) && v >= min && v <= max ? v : fallback);
    const modes = { ...current.modes };
    for (const m of ['design', 'simulation']) if (body.modes && typeof body.modes[m] === 'boolean') modes[m] = body.modes[m];
    if (!modes.design && !modes.simulation) modes.design = true;
    const maxLevel = int(body.maxLevel, 1, 5, current.maxLevel);
    const next = {
      modes,
      maxLevel,
      defaultLevel: Math.min(int(body.defaultLevel, 1, 5, current.defaultLevel), maxLevel),
      disabled: Array.isArray(body.disabled) ? [...new Set(body.disabled.filter((f) => typeof f === 'string' && FEATURE_ID.test(f)))].slice(0, 200) : current.disabled,
      sessionHours: int(body.sessionHours, 1, 24 * 30, current.sessionHours),
      feedbackEnabled: typeof body.feedbackEnabled === 'boolean' ? body.feedbackEnabled : current.feedbackEnabled,
      feedbackDays: int(body.feedbackDays, 1, 365, current.feedbackDays),
      classHours: int(body.classHours, 1, 24 * 180, current.classHours),
      catalog: readCatalog(body.catalog, current.catalog),
      mfaRequired: typeof body.mfaRequired === 'boolean' ? body.mfaRequired : !!current.mfaRequired,
    };
    // Wer Zwei-Faktor für alle verlangt, muss ihn selbst eingerichtet haben (sonst sperrt man sich aus).
    if (next.mfaRequired && !current.mfaRequired && !(accountData(who).mfa && accountData(who).mfa.enabled)) return fail(res, 409, 'mfaOwnFirst');
    writeJson(path.join(DATA_DIR, 'settings.json'), next);
    return json(res, 200, next);
  }

  if (parts[0] === 'feedback') {
    if (superOnly()) return;
    if (parts.length === 1 && method === 'GET') {
      return json(res, 200, entries('feedback').sort((a, b) => b.created - a.created).map(({ size, ...f }) => f));
    }
    const id = parts.length === 2 && /^[0-9a-f-]{36}$/.test(parts[1] || '') ? parts[1] : null;
    const item = id && readJson(fileFor(dirs.feedback, id));
    if (!item) return fail(res, 404, 'notFound');
    if (method === 'GET') return json(res, 200, item);
    if (method === 'PATCH') {
      const body = await readBody(req);
      if (body.status === 'open' || body.status === 'done') store('feedback', id, { ...item, status: body.status });
      return json(res, 200, { ok: true });
    }
    if (method === 'DELETE') {
      drop('feedback', id);
      return json(res, 200, { ok: true });
    }
  }

  if (parts[0] === 'exams') return adminExams(req, res, parts.slice(1), method, who);
  // Lehrmaterial (Schulungsvideos für Lehrpersonen): Code sehen alle, verwalten nur der Hauptadmin.
  if (parts[0] === 'lehrmaterial') return lehrmaterial.admin(req, res, parts.slice(1), method, who);

  if (parts[0] === 'classes') {
    if (parts.length === 1 && method === 'POST') {
      const body = await readBody(req);
      const label = typeof body.label === 'string' ? body.label.trim().slice(0, 40) : '';
      if (!label) return fail(res, 400, 'labelRequired');
      if (who.role !== 'super' && list(dirs.classes).filter((c) => c.owner === who.tenant).length >= MAX_CLASSES_PER_TENANT) return fail(res, 507, 'quotaExceeded');
      const s = settings();
      let code = newCode();
      while (fs.existsSync(fileFor(dirs.classes, code))) code = newCode();
      const now = Date.now();
      // Gültigkeit direkt beim Anlegen wählbar (Tage), sonst die Voreinstellung des Hauptadmins.
      const ttl = validDays(body.days) ? body.days * 86_400_000 : s.classHours * 3_600_000;
      const item = { code, label, created: now, expires: now + ttl, owner: ownerOf(who), catalog: readCatalog(body.catalog, EMPTY_CATALOG), verbund: { enabled: false, shareSites: false, infra: null, infraUpdated: 0 } };
      writeJson(fileFor(dirs.classes, code), item);
      return json(res, 201, classView(item, []));
    }
    const code = normalizeCode(parts[1]);
    // Inhalt zuerst lesen, dann den Stand laden (siehe Sessions).
    const body = code && method !== 'GET' && method !== 'DELETE' ? await readBody(req) : {};
    const item = code && loadClass(code);
    if (!item || !canSee(who, item.owner)) return fail(res, 404, 'unknownClass');
    // Nur bekannte Pfade: «classes/<code>/<beliebig>» wirkt nicht wie «classes/<code>».
    if (parts.length > 3 || (parts.length === 3 && !['sessions', 'infra', 'status', 'messages'].includes(parts[2]))) return fail(res, 404, 'notFound');
    if (parts[2] === 'sessions' && method === 'GET') {
      const withProjects = new URL(req.url, 'http://x').searchParams.get('projects') === '1';
      const sessions = entries('sessions')
        .filter((s) => s.classCode === code)
        .sort((a, b) => a.created - b.created)
        .map((m) => loadSession(m.code))
        .filter(Boolean)
        .map((s) => ({ code: s.code, created: s.created, updated: s.updated, expires: s.expires, site: s.site || null, progress: progressOf(s.code, s.progress), connected: connected(s.code), help: helpOf(s.code), attack: attackView(s.code), incident: incidentView(s.code), teacher: teacherEditing(s.code), ...summary(s.project), ...(withProjects ? { project: s.project } : {}) }));
      return json(res, 200, sessions);
    }
    if (parts.length === 2 && method === 'PATCH') {
      const next = { ...item };
      if (typeof body.label === 'string' && body.label.trim()) next.label = body.label.trim().slice(0, 40);
      if (body.catalog !== undefined) next.catalog = readCatalog(body.catalog, item.catalog || EMPTY_CATALOG);
      // Verlängern: ab dem bisherigen Ablauf, aber nie weiter als MAX_CLASS_DAYS ab heute.
      if (body.extendDays !== undefined) {
        if (!validDays(body.extendDays)) return fail(res, 400, 'badDays');
        const now = Date.now();
        next.expires = Math.min(Math.max(item.expires, now) + body.extendDays * 86_400_000, now + MAX_CLASS_DAYS * 86_400_000);
      }
      if (body.verbund && typeof body.verbund === 'object') {
        const v = verbundOf(item);
        next.verbund = {
          ...v,
          enabled: typeof body.verbund.enabled === 'boolean' ? body.verbund.enabled : v.enabled,
          shareSites: typeof body.verbund.shareSites === 'boolean' ? body.verbund.shareSites : v.shareSites,
          showMap: typeof body.verbund.showMap === 'boolean' ? body.verbund.showMap : v.showMap,
          seatChoice: typeof body.verbund.seatChoice === 'boolean' ? body.verbund.seatChoice : v.seatChoice,
        };
      }
      writeJson(fileFor(dirs.classes, code), next);
      return json(res, 200, classView(next, entries('sessions')));
    }
    // Infrastruktur des Verbunds (Projekt der Lehrperson).
    if (parts[2] === 'infra' && method === 'PUT') {
      if (body.project !== null && !validProject(body.project)) return fail(res, 400, 'invalidProject');
      if (body.project && !fits(projectSize(body.project))) return fail(res, 507, 'storageFull');
      const next = { ...item, verbund: { ...verbundOf(item), infra: body.project || null, infraUpdated: Date.now() } };
      writeJson(fileFor(dirs.classes, code), next);
      return json(res, 200, classView(next, entries('sessions')));
    }
    if (parts[2] === 'messages' && parts.length === 3 && method === 'GET') {
      const after = Number(new URL(req.url, 'http://x').searchParams.get('after')) || 0;
      return json(res, 200, classMessages(code).filter((m) => m.id > after));
    }
    // Status vom Dashboard der Lehrperson (berechnet in ihrem Browser), für die Karte der Lernenden.
    if (parts[2] === 'status' && method === 'POST') {
      verbundStatus.set(code, { time: Date.now(), sites: cleanStatus(body.sites) });
      return json(res, 200, { ok: true });
    }
    if (parts.length === 2 && method === 'DELETE') {
      // Klasse schliessen: auch alle ihre Sessions löschen.
      for (const s of entries('sessions')) if (s.classCode === code) drop('sessions', s.code);
      remove(fileFor(dirs.classes, code));
      return json(res, 200, { ok: true });
    }
  }

  // Website-Statistik und Downloads: nur der Hauptadmin (es geht um das ganze Projekt, nicht um eine Schule).
  if (parts[0] === 'website' && parts.length === 1 && method === 'GET') {
    if (superOnly()) return;
    if (!siteStats) return fail(res, 503, 'unavailable');
    const days = Number(new URL(req.url || '/', 'http://localhost').searchParams.get('days')) || 30;
    const [report, downloads] = await Promise.all([siteStats.report(days), siteStats.downloads()]);
    return json(res, 200, { ...report, downloads });
  }

  // Statistik: aktive Sessions (nur Kennzahlen, ohne Projekte). Zugänge sehen nur ihre Klassen und Prüfungen.
  if (parts[0] === 'stats' && method === 'GET') {
    const now = Date.now();
    const classes = new Map(list(dirs.classes).map((c) => [c.code, { label: c.label, owner: c.owner || null }]));
    const exams = new Map(list(dirs.exams).map((e) => [e.id, { label: e.label, owner: e.owner || null }]));
    const visible = (m) =>
      who.role === 'super' || (m.classCode && classes.has(m.classCode) && canSee(who, classes.get(m.classCode).owner)) || (m.exam && exams.has(m.exam.id) && canSee(who, exams.get(m.exam.id).owner));
    const all = entries('sessions').filter(visible);
    const kindOf = (m) => (m.exam ? 'exam' : m.classCode ? 'class' : 'single');
    const day = 86_400_000;
    const rows = all
      .sort((a, b) => (b.updated || 0) - (a.updated || 0))
      .slice(0, MAX_STATS_ROWS)
      .map((m) => ({
        code: m.code,
        kind: kindOf(m),
        group: m.exam ? (exams.get(m.exam.id) || {}).label || '' : m.classCode ? (classes.get(m.classCode) || {}).label || m.classCode : null,
        seat: m.exam ? m.exam.seat : m.site ? m.site.seat : null,
        created: m.created || null,
        updated: m.updated || null,
        expires: m.expires,
        size: m.size || 0,
        connected: connected(m.code, now),
        locked: !!m.lock,
        submitted: m.submitted || null,
      }));
    const u = usage();
    return json(res, 200, {
      total: all.length,
      counts: {
        single: all.filter((m) => kindOf(m) === 'single').length,
        class: all.filter((m) => kindOf(m) === 'class').length,
        exam: all.filter((m) => kindOf(m) === 'exam').length,
        connected: all.filter((m) => connected(m.code, now)).length,
        changed24h: all.filter((m) => now - (m.updated || 0) < day).length,
        created24h: all.filter((m) => now - (m.created || 0) < day).length,
        created7d: all.filter((m) => now - (m.created || 0) < 7 * day).length,
        bytes: all.reduce((s, m) => s + (m.size || 0), 0),
      },
      storage: who.role === 'super' ? { bytes: u.bytes, maxBytes: MAX_STORAGE_BYTES, sessions: u.sessions, maxSessions: MAX_SESSIONS } : null,
      sessions: rows,
    });
  }

  if (parts[0] === 'sessions') {
    if (parts.length === 1 && method === 'DELETE') {
      if (superOnly()) return;
      // Abgaben von Prüfungen bleiben (sie werden mit der Prüfung gelöscht).
      for (const s of entries('sessions')) if (!s.exam) drop('sessions', s.code);
      return json(res, 200, { ok: true });
    }
    const code = normalizeCode(parts[1]);
    const item = code && loadSession(code);
    // Zugänge sehen nur Sessions ihrer Klassen und Prüfungen, der Hauptadmin alle.
    const visible = item && (who.role === 'super' || (item.classCode && canSee(who, loadClass(item.classCode)?.owner)) || (item.exam && canSee(who, loadExam(item.exam.id)?.owner)));
    if (!visible) return fail(res, 404, 'unknownSession');
    // Nur bekannte Pfade: «sessions/<code>/<beliebig>» wirkt nicht wie «sessions/<code>».
    if (parts.length > 3 || (parts.length === 3 && !['identify', 'help', 'edit', 'attack', 'incident'].includes(parts[2]))) return fail(res, 404, 'notFound');
    if (method === 'GET' && parts.length === 2) return json(res, 200, { code, project: item.project, classCode: item.classCode, site: item.site || null, updated: item.updated, connected: connected(code), locked: !!item.lock, help: helpOf(code), incident: incidentView(code) });
    // Klassen: Bildschirm der Lernenden kurz aufblinken lassen, Hilfe-Anfrage erledigen,
    // Session bearbeiten (solange sehen die Lernenden nur zu). Nie für Prüfungsplätze.
    // Stand von «Erkennen»: wartet auf die Lernenden, blinkt (noch so lange), nicht erreicht.
    if (parts.length === 3 && method === 'GET' && parts[2] === 'identify') {
      const sig = signals.get(code);
      const now = Date.now();
      if (!sig || !sig.identify) return json(res, 200, { state: 'none' });
      if (sig.identifyShown) {
        const left = sig.identifyShown + (sig.identifyMs || 0) - now;
        return json(res, 200, left > 0 ? { state: 'shown', left } : { state: 'done' });
      }
      return json(res, 200, sig.identify > now ? { state: 'pending' } : { state: 'missed' });
    }
    if (parts.length === 3 && method === 'POST' && ['identify', 'help', 'edit', 'attack', 'incident'].includes(parts[2])) {
      if (item.exam || !item.classCode) return fail(res, 409, 'notInClass');
      // Vorfall mit Gerätenamen (höchstens 10 × 60 Zeichen) braucht etwas mehr Platz.
      const body = await readBody(req, parts[2] === 'incident' ? 4096 : 1024);
      const sig = signalOf(code);
      const now = Date.now();
      if (parts[2] === 'identify') {
        const seconds = Number.isInteger(body.seconds) ? Math.min(IDENTIFY_SECONDS.max, Math.max(IDENTIFY_SECONDS.min, body.seconds)) : IDENTIFY_SECONDS.standard;
        sig.identify = now + IDENTIFY_MS;
        sig.identifyMs = seconds * 1000;
        sig.identifyShown = 0;
      }
      if (parts[2] === 'help') sig.help = 0;
      if (parts[2] === 'attack') {
        if (body.kind !== null && !ATTACK_KINDS.includes(body.kind)) return fail(res, 400, 'badAttack');
        sig.attack = body.kind === null ? undefined : { id: ++attackId, kind: body.kind, effect: null, until: now + ATTACK_MS };
      }
      if (parts[2] === 'incident') {
        if (!INCIDENT_KINDS.includes(body.kind)) return fail(res, 400, 'badIncident');
        if (!Number.isInteger(body.count) || body.count < 1 || body.count > MAX_INCIDENT_COUNT) return fail(res, 400, 'badIncident');
        const victims = readVictims(body.victims);
        if (victims === null) return fail(res, 400, 'badIncident');
        sig.incident = { id: ++attackId, kind: body.kind, count: body.count, seed: crypto.randomInt(1, 2 ** 31), until: now + ATTACK_MS, shown: 0, ...(victims ? { victims, hit: victims.length } : {}) };
      }
      if (parts[2] === 'edit') sig.teacher = body.active === false ? 0 : now;
      return json(res, 200, { ok: true, help: !!sig.help, teacher: teacherEditing(code, now), ...(parts[2] === 'identify' ? { ms: sig.identifyMs } : {}), ...(parts[2] === 'incident' ? { incident: incidentView(code) } : {}) });
    }
    if (method === 'PUT' && parts.length === 2) {
      if (item.exam || !item.classCode) return fail(res, 409, 'notInClass');
      const body = await readBody(req);
      if (!validProject(body.project)) return fail(res, 400, 'invalidProject');
      const latest = loadSession(code);
      if (!latest) return fail(res, 404, 'unknownSession');
      // Nur auf den Stand, den die Lehrperson geladen hat: Haben die Lernenden inzwischen gespeichert
      // (z.B. weil der Tab der Lehrperson im Hintergrund war), nichts überschreiben.
      if (body.base !== undefined && body.base !== latest.updated) return json(res, 409, { error: 'sessionChanged', updated: latest.updated });
      const before = indexes.sessions.get(code);
      if (!fits(projectSize(body.project) - (before ? before.size : 0))) return fail(res, 507, 'storageFull');
      const now = Date.now();
      signalOf(code).teacher = now;
      const ttl = settings().sessionHours * 3_600_000;
      store('sessions', code, { ...latest, project: body.project, updated: now, expires: Math.max(latest.expires, now + ttl) });
      return json(res, 200, { code, updated: now });
    }
    if (method === 'GET') return fail(res, 404, 'notFound');
    // Verlängern (nicht für Prüfungsplätze: die gelten so lange wie die Prüfung).
    if (method === 'PATCH' && parts.length === 2) {
      const body = await readBody(req, 1024);
      if (item.exam) return fail(res, 409, 'examSession');
      if (!(Number.isInteger(body.extendHours) && body.extendHours >= 1 && body.extendHours <= 24 * 30)) return fail(res, 400, 'badHours');
      const now = Date.now();
      const latest = loadSession(code) || item;
      const expires = Math.min(Math.max(latest.expires, now) + body.extendHours * 3_600_000, now + MAX_SESSION_DAYS * 86_400_000);
      store('sessions', code, { ...latest, expires });
      return json(res, 200, { code, expires });
    }
    if (method === 'DELETE' && parts.length === 2) {
      // Prüfungsabgaben nur mit der Prüfung löschen (nie versehentlich einzeln).
      if (item.exam) return fail(res, 409, 'examSession');
      leases.delete(code);
      drop('sessions', code);
      return json(res, 200, { ok: true });
    }
  }

  return fail(res, 404, 'notFound');
}

/** Zeitfenster (ms seit 1970): öffnet vor dem Schluss, Schluss höchstens MAX_WINDOW_DAYS ab heute. */
function cleanWindow(opensAt, closesAt, now) {
  if (!Number.isInteger(opensAt) || !Number.isInteger(closesAt) || opensAt < 0 || closesAt <= opensAt) return null;
  if (closesAt > now + MAX_WINDOW_DAYS * 86_400_000) return null;
  return { opensAt, closesAt };
}

/** Neuer Platz-Code, der in keiner Prüfung vorkommt. */
function uniqueSeatCode() {
  const used = seatCodes();
  let code = newCode();
  while (used.has(code)) code = newCode();
  used.set(code, '');
  return code;
}

/** Plätze an eine Gruppe anhängen: Nummern ab der höchsten der Gruppe, Varianten reihum über die Prüfung. */
function addSeats(exam, group, count, variants) {
  const mine = exam.seats.filter((s) => s.group === group.id);
  let n = mine.reduce((max, s) => Math.max(max, Number(/(\d+)$/.exec(s.id)?.[1] || 0)), 0);
  const ids = new Set(exam.seats.map((s) => s.id));
  for (let i = 0; i < count; i++) {
    let id;
    do id = `${group.prefix || ''}${String(++n).padStart(2, '0')}`;
    while (ids.has(id));
    ids.add(id);
    // Reihum über die ganze Prüfung: Nachbarn haben verschiedene Varianten, auch über Gruppen hinweg.
    const variant = variants && variants.length ? variants[exam.seats.length % variants.length] : null;
    exam.seats.push({ id, variant, code: uniqueSeatCode(), group: group.id, extra: 0, until: 0 });
  }
}

/** Variantenkennungen der Prüfungsdatei (Plätze bekommen sie reihum), sonst null. */
function variantIds(exam) {
  const info = exam.learner && exam.learner.tasks && exam.learner.tasks.exam;
  return info && Array.isArray(info.variants) && info.variants.length ? info.variants.map((v) => String(v.id)) : null;
}

/** Aufbewahrung verlängern (längeres Zeitfenster): Prüfung und schon vorhandene Abgaben. */
function extendExam(exam, until) {
  if (until <= exam.expires) return;
  exam.expires = until;
  // Freigegebene Resultate und Nachkorrektur leben so lange wie die Prüfung.
  for (const file of [resultsFile(exam.id), correctionsFile(exam.id)]) {
    const extra = readJson(file);
    if (extra && typeof extra === 'object' && extra.expires < until) writeJson(file, { ...extra, expires: until });
  }
  for (const m of entries('sessions')) {
    if (!m.exam || m.exam.id !== exam.id) continue;
    const item = loadSession(m.code);
    if (item && item.expires < until) store('sessions', item.code, { ...item, expires: until });
  }
}

/** Sessions eines Platzes (Abgabe). */
const seatSession = (exam, seat) => entries('sessions').find((x) => x.exam && x.exam.id === exam.id && x.exam.seat === seat.id);

/**
 * Gruppe freigeben: Ab jetzt starten die Lernenden selbst («Prüfung starten»); die Uhr läuft je Platz
 * ab dem eigenen Start. `closesAt`: starten nur bis dann (z.B. Nachprüfung), begonnene laufen fertig.
 */
function releaseGroup(exam, group, now, closesAt = 0) {
  group.released = now;
  delete group.ended;
  if (closesAt) group.closesAt = closesAt;
  else delete group.closesAt;
  // «Art» (gemeinsam/Zeitfenster) lässt sich danach nicht mehr ändern.
  if (!exam.started) exam.started = now;
  // Nach dem Ende der Hauptprüfung ist der SEB-Schlüssel verworfen: für die Nachprüfung ein neuer
  // (die Lehrperson lädt die SEB-Datei neu herunter).
  if (exam.seb && !exam.seb.key) exam.seb = { ...exam.seb, key: newSebKey() };
  if (closesAt) extendExam(exam, closesAt + EXAM_DAYS * 86_400_000);
}
/** «Starten bis» aus dem Formular: in der Zukunft und höchstens 60 Tage weit; 0 = ohne. Ungültig: null. */
function cleanClosesAt(v, now) {
  if (v === undefined || v === null || v === 0) return 0;
  return Number.isInteger(v) && v > now + 60_000 && v <= now + MAX_RELEASE_DAYS * 86_400_000 ? v : null;
}

/** Gruppe beenden: laufende Plätze schliessen (eine Millisekunde zurück, siehe «end»). */
function endGroup(exam, group, now) {
  group.ended = now;
  for (const s of exam.seats) if (s.group === group.id && seatStart(exam, s)) s.until = Math.min(s.until, now - 1);
}

async function adminExams(req, res, parts, method, who) {
  if (parts.length === 0 && method === 'GET') {
    return json(res, 200, list(dirs.exams).filter((e) => canSee(who, e.owner)).sort((a, b) => b.created - a.created).map((e) => examSummary(normalizeExam(e))));
  }
  // Sicherung oder Archiv zurück auf den Server: eine beendete Prüfung mit allen Abgaben, Schlüssel und
  // Nachkorrektur (z.B. für einen Rekurs oder um weiter zu korrigieren). Die Platz-Codes sind neu (die
  // Sicherung enthält keine), Lernende können also nicht mehr beitreten.
  if (parts[0] === 'restore' && parts.length === 1 && method === 'POST') {
    const body = await readBody(req, MAX_RESTORE_BODY);
    const label = typeof body.label === 'string' ? body.label.trim().slice(0, 60) : '';
    if (!label) return fail(res, 400, 'labelRequired');
    const k = body.key;
    if (!k || typeof k !== 'object' || !k.meta || k.meta.format !== 'netzwerk-simulator-pruefungsschluessel' || !k.key || typeof k.key.id !== 'string' || !k.key.id || k.key.id.length > 200 || !Array.isArray(k.key.variants)) return fail(res, 400, 'keyMismatch');
    const minutes = Number.isInteger(body.minutes) && body.minutes >= 0 && body.minutes <= MAX_EXAM_MINUTES ? body.minutes : 0;
    const now = Date.now();
    const started = Number.isFinite(body.started) && body.started > 0 && body.started <= now ? Math.floor(body.started) : now;
    const SEAT_ID = /^[A-Za-z0-9-]{1,12}$/;
    const givenSeats = Array.isArray(body.seats) ? body.seats : [];
    const submissions = Array.isArray(body.submissions) ? body.submissions : [];
    if (givenSeats.length > MAX_EXAM_SEATS || submissions.length > MAX_EXAM_SEATS) return fail(res, 400, 'badSeats');
    // Plätze: aus den Angaben je Platz, ergänzt um Plätze mit Abgabe.
    const seatInfo = new Map();
    for (const x of givenSeats) {
      if (!x || typeof x.id !== 'string' || !SEAT_ID.test(x.id)) return fail(res, 400, 'badSeats');
      seatInfo.set(x.id, x);
    }
    for (const x of submissions) {
      if (!x || typeof x.seat !== 'string' || !SEAT_ID.test(x.seat) || !validProject(x.project) || projectSize(x.project) > MAX_BODY) return fail(res, 400, 'badSubmission');
      if (!seatInfo.has(x.seat)) seatInfo.set(x.seat, { id: x.seat });
    }
    if (!seatInfo.size || seatInfo.size > MAX_EXAM_SEATS) return fail(res, 400, 'badSeats');
    if (new Set(submissions.map((x) => x.seat)).size !== submissions.length) return fail(res, 400, 'badSubmission');
    const projectBytes = submissions.reduce((n, x) => n + projectSize(x.project), 0);
    if (who.role !== 'super') {
      const own = list(dirs.exams).filter((e) => e.owner === who.tenant);
      const bytes = own.reduce((sum, e) => sum + Buffer.byteLength(JSON.stringify(e)), 0) + Buffer.byteLength(JSON.stringify(k));
      if (own.length >= MAX_EXAMS_PER_TENANT || bytes > MAX_EXAM_MB_PER_TENANT * 1024 * 1024) return fail(res, 507, 'quotaExceeded');
    }
    if (!fits(projectBytes, submissions.length)) return fail(res, 507, 'storageFull');
    const groupNames = [...new Set([...seatInfo.values()].map((x) => (typeof x.group === 'string' ? x.group.trim().slice(0, MAX_GROUP_NAME) : '')))].slice(0, MAX_EXAM_GROUPS);
    const groups = groupNames.map((name, i) => ({ id: `g${i + 1}`, name, prefix: '', started, ended: now }));
    const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 160) : label;
    const variants = k.key.variants.slice(0, 200).map((v) => ({ id: String(v && v.id).slice(0, 12), title: String((v && v.tasks && v.tasks.title) || title).slice(0, 160) }));
    const exam = {
      id: crypto.randomBytes(8).toString('hex'),
      examId: k.key.id,
      label,
      title,
      minutes,
      mode: 'together',
      created: now,
      started,
      restored: now,
      expires: now + EXAM_DAYS * 86_400_000,
      // Nur noch zum Ansehen: eine leere Prüfungsdatei mit den Varianten aus dem Schlüssel.
      learner: { meta: { format: 'netzwerk-simulator', version: 1 }, topology: { devices: [], cables: [], nextId: 1 }, tasks: { title, goals: [], exam: { id: k.key.id, variants } } },
      key: encryptKey(k),
      groups,
      seats: [],
      owner: ownerOf(who),
    };
    const submitted = new Map(submissions.map((x) => [x.seat, x]));
    for (const [id, x] of seatInfo) {
      const sub = submitted.get(id);
      const at = Number.isFinite(x.submitted) && x.submitted > 0 ? Math.floor(x.submitted) : sub && Number.isFinite(sub.updated) ? Math.floor(sub.updated) : started;
      const group = groups[Math.max(0, groupNames.indexOf(typeof x.group === 'string' ? x.group.trim().slice(0, MAX_GROUP_NAME) : ''))];
      exam.seats.push({ id, code: uniqueSeatCode(), group: group.id, extra: Number.isInteger(x.extra) && x.extra >= 0 && x.extra <= MAX_EXAM_MINUTES ? x.extra : 0, until: at, submitted: at });
    }
    saveExam(exam);
    for (const x of submissions) {
      let code = newCode();
      while (indexes.sessions.has(code) || fs.existsSync(fileFor(dirs.sessions, code))) code = newCode();
      const updated = Number.isFinite(x.updated) && x.updated > 0 && x.updated <= now ? Math.floor(x.updated) : now;
      store('sessions', code, { code, created: now, updated, expires: exam.expires, classCode: null, exam: { id: exam.id, seat: x.seat }, project: x.project });
    }
    // Nachkorrektur je Platz (geprüft wie beim Speichern aus der Auswertung).
    if (body.corrections && typeof body.corrections === 'object' && !Array.isArray(body.corrections)) {
      const all = {};
      for (const [id, c] of Object.entries(body.corrections).slice(0, MAX_EXAM_SEATS)) {
        if (!seatInfo.has(id)) continue;
        const clean = cleanCorrection(c);
        if (clean && Object.keys(clean).length) all[id] = clean;
      }
      if (Object.keys(all).length && Buffer.byteLength(JSON.stringify(all)) <= MAX_CORRECTIONS_BYTES) writeJson(correctionsFile(exam.id), { id: exam.id, expires: exam.expires, seats: all });
    }
    return json(res, 201, examSummary(exam, true));
  }
  // Papierkorb: gelöschte Prüfungen ansehen, wiederherstellen oder endgültig entfernen.
  if (parts[0] === 'trash') {
    if (parts.length === 1 && method === 'GET') {
      return json(res, 200, listTrash(ownerOf(who)).sort((a, b) => (b.trashedAt || 0) - (a.trashedAt || 0)).map((e) => trashSummary(e)));
    }
    if (parts.length >= 2) {
      const trashed = loadTrashed(parts[1]);
      if (!trashed || !canSee(who, trashed.owner)) return fail(res, 404, 'unknownExam');
      if (parts.length === 3 && parts[2] === 'restore' && method === 'POST') {
        // Die Zahl der aktiven Prüfungen prüfen (der Papierkorb zählt nicht mit, beim Zurückholen aber schon).
        if (who.role !== 'super') {
          const own = list(dirs.exams).filter((e) => e.owner === who.tenant);
          if (own.length >= MAX_EXAMS_PER_TENANT) return fail(res, 507, 'quotaExceeded');
        }
        return json(res, 201, examSummary(restoreTrashed(trashed), true));
      }
      if (parts.length === 2 && method === 'DELETE') {
        purgeTrashed(trashed);
        return json(res, 200, { ok: true });
      }
    }
    return fail(res, 404, 'unknownExam');
  }
  if (parts.length === 0 && method === 'POST') {
    const body = await readBody(req, MAX_EXAM_BODY);
    const learner = body.learner;
    const info = learner && learner.tasks && learner.tasks.exam;
    if (!validProject(learner) || !info || typeof info.id !== 'string') return fail(res, 400, 'notAnExam');
    const label = typeof body.label === 'string' ? body.label.trim().slice(0, 60) : '';
    if (!label) return fail(res, 400, 'labelRequired');
    if (who.role !== 'super') {
      const own = list(dirs.exams).filter((e) => e.owner === who.tenant);
      const bytes = own.reduce((sum, e) => sum + Buffer.byteLength(JSON.stringify(e)), 0) + Buffer.byteLength(JSON.stringify(learner));
      if (own.length >= MAX_EXAMS_PER_TENANT || bytes > MAX_EXAM_MB_PER_TENANT * 1024 * 1024) return fail(res, 507, 'quotaExceeded');
    }
    let key = null;
    if (body.key !== undefined && body.key !== null) {
      if (!body.key.meta || body.key.meta.format !== 'netzwerk-simulator-pruefungsschluessel' || !body.key.key || body.key.key.id !== info.id) return fail(res, 400, 'keyMismatch');
      key = encryptKey(body.key);
    }
    const now = Date.now();
    const mode = body.mode === 'window' ? 'window' : 'together';
    // Die Prüfungszeit muss angegeben sein (Formular oder Prüfungsdatei). Im Zeitfenster darf sie 0 sein: Zeit bis zum Ende des Fensters.
    const valid = (m) => Number.isInteger(m) && m > 0 && m <= MAX_EXAM_MINUTES;
    const minutes = valid(body.minutes) ? body.minutes : mode === 'window' && body.minutes === 0 ? 0 : valid(info.minutes) ? info.minutes : 0;
    if (!minutes && mode !== 'window') return fail(res, 400, 'badMinutes');
    const window = mode === 'window' ? cleanWindow(body.opensAt, body.closesAt, now) : null;
    if (mode === 'window' && !window) return fail(res, 400, 'badWindow');
    const variants = Array.isArray(info.variants) ? info.variants.map((v) => String(v.id)) : null;
    // Gruppen (z.B. Klassen) mit je eigener Platzzahl und Zeitfaktor; ohne Angabe eine Gruppe.
    let plan;
    if (Array.isArray(body.groups) && body.groups.length) {
      if (body.groups.length > MAX_EXAM_GROUPS) return fail(res, 400, 'badGroups');
      plan = [];
      for (const g of body.groups) {
        const name = g && typeof g.name === 'string' ? g.name.trim().slice(0, MAX_GROUP_NAME) : '';
        const count = g && Number.isInteger(g.seats) && g.seats >= 1 && g.seats <= MAX_EXAM_SEATS ? g.seats : 0;
        const factor = cleanFactor(g && g.factor !== undefined ? g.factor : null);
        if (!name || !count || factor === null) return fail(res, 400, 'badGroups');
        plan.push({ name, count, factor });
      }
    } else {
      // Bisher: je Variante ein Platz, bei nur einer Variante so viele wie gewünscht. Mehr Plätze als
      // Varianten (höchstens 60 Varianten, z.B. 75 Plätze): Varianten reihum.
      const wanted = Number.isInteger(body.seats) && body.seats >= 1 && body.seats <= MAX_EXAM_SEATS ? body.seats : 0;
      const legacy = !!variants && (!wanted || wanted === variants.length);
      const count = legacy ? variants.length : wanted;
      plan = [{ name: '', count, factor: 1, legacy }];
    }
    const total = plan.reduce((n, g) => n + g.count, 0);
    if (!total || total > MAX_EXAM_SEATS) return fail(res, 400, 'badSeats');
    const exam = {
      id: crypto.randomBytes(8).toString('hex'),
      examId: info.id,
      label,
      title: typeof learner.tasks.title === 'string' ? learner.tasks.title.slice(0, 160) : label,
      minutes,
      mode,
      ...(window || {}),
      created: now,
      started: 0,
      expires: Math.max(now + EXAM_DAYS * 86_400_000, window ? window.closesAt + EXAM_DAYS * 86_400_000 : 0),
      learner,
      key,
      groups: [],
      seats: [],
      owner: ownerOf(who),
      // Beenden-Link nach der Abgabe ist Vorgabe (sonst bleibt nach der Abgabe nur «Schliessen» und eine leere
      // Fläche im SEB); aus nur, wenn ausdrücklich sebQuitLink: false.
      ...(body.seb === true ? { seb: { key: newSebKey(), ...(body.sebQuitLink !== false ? { quitLink: true } : {}) } } : {}),
      ...(cleanUnlockPolicy(body.unlock) ? { unlockPolicy: cleanUnlockPolicy(body.unlock) } : {}),
      ...(cleanProfile(body.profile) ? { profile: cleanProfile(body.profile) } : {}),
    };
    plan.forEach((g, i) => {
      const group = { id: `g${i + 1}`, name: g.name, prefix: plan.length > 1 ? String.fromCharCode(65 + i) : '', started: 0, ...(g.factor !== 1 ? { factor: g.factor } : {}) };
      exam.groups.push(group);
      if (g.legacy) for (const v of variants) exam.seats.push({ id: v, variant: v, code: uniqueSeatCode(), group: group.id, extra: 0, until: 0 });
      else addSeats(exam, group, g.count, variants);
    });
    saveExam(exam);
    return json(res, 201, examSummary(exam, true));
  }
  // Inhalt zuerst lesen, dann den Stand laden (siehe Sessions).
  const body = method === 'POST' ? await readBody(req, (parts[1] === 'results' || parts[1] === 'corrections') && parts.length === 2 ? MAX_RESULTS_BODY : MAX_BODY) : {};
  const exam = loadExam(parts[0]);
  if (!exam || !canSee(who, exam.owner)) return fail(res, 404, 'unknownExam');
  const now = Date.now();
  if (parts.length === 1 && method === 'GET') return json(res, 200, examSummary(exam, true));
  if (parts.length === 1 && method === 'DELETE') {
    // Nicht endgültig löschen: in den Papierkorb legen, damit versehentliches Löschen rückgängig
    // gemacht werden kann. Die Abgaben bleiben erhalten; Platz-Codes werden stillgelegt.
    trashExam(exam);
    return json(res, 200, { ok: true, trashed: true });
  }
  // Zurückgeladene Prüfung (aus Sicherung oder Archiv): nur noch auswerten, korrigieren und Resultate
  // freigeben. Kein Start, keine neuen Plätze, keine Nachprüfung (die Prüfungsdatei fehlt).
  if (exam.restored && method === 'POST' && !(parts[1] === 'results' || parts[1] === 'corrections')) return fail(res, 409, 'restoredExam');
  // Safe Exam Browser verlangen (neuer Schlüssel) oder nicht mehr verlangen.
  if (parts[1] === 'seb' && parts.length === 2 && method === 'POST') {
    if (examState(exam, now) === 'ended') return fail(res, 409, 'examEnded');
    // Nur den Beenden-Link (quitURL in der SEB-Datei) ein- oder ausschalten, Schlüssel bleibt.
    if (body.on !== undefined && typeof body.on !== 'boolean') return fail(res, 400, 'badRequest');
    if (body.on === undefined && typeof body.quitLink !== 'boolean') return fail(res, 400, 'badRequest');
    if (body.on === undefined) {
      if (!exam.seb || !exam.seb.key) return fail(res, 409, 'sebOff');
      exam.seb = { key: exam.seb.key, ...(body.quitLink ? { quitLink: true } : {}) };
    } else if (body.on === false) {
      delete exam.seb;
      delete exam.sebSecrets;
    }
    // Neuer Schlüssel behält die Wahl; SEB neu verlangen schaltet den Beenden-Link ein (Vorgabe).
    else exam.seb = { key: newSebKey(), ...(!exam.seb || exam.seb.quitLink ? { quitLink: true } : {}) };
    saveExam(exam);
    return json(res, 200, examSummary(exam, true));
  }
  // Passwörter der verteilten SEB-Datei (Start, Admin, Beenden), damit die Lehrperson sie im Cockpit
  // wieder sieht. Verschlüsselt wie der Schlüssel; ausgegeben nur über «sheet» (angemeldet, eigene Prüfung).
  if (parts[1] === 'seb' && parts[2] === 'secrets' && parts.length === 3 && method === 'POST') {
    if (!exam.seb) return fail(res, 409, 'sebOff');
    const clean = (v) => (v === undefined || v === null || v === '' ? '' : typeof v === 'string' && v.length <= MAX_SEB_SECRET && !/[\u0000-\u001f\u007f]/.test(v) ? v : null);
    const secrets = { settings: clean(body.settings), admin: clean(body.admin), quit: clean(body.quit) };
    if (Object.values(secrets).some((v) => v === null)) return fail(res, 400, 'badRequest');
    exam.sebSecrets = encryptKey({ ...secrets, saved: now });
    saveExam(exam);
    return json(res, 200, examSummary(exam, true));
  }
  // Notfall-Abgabe einlesen: Hat ein Platz die Verbindung verloren, liest die Lehrperson die im
  // Cockpit entsiegelte Abgabe hier ein (der private Schlüssel bleibt im Browser). Sie landet als
  // Abgabe dieses Platzes; Benotung, Freigabe und Archiv laufen danach ganz normal.
  if (parts[1] === 'submission' && parts.length === 2 && method === 'POST') {
    const seatCode = typeof body.seatCode === 'string' ? body.seatCode.trim().toUpperCase() : '';
    const seat = exam.seats.find((s) => s.code === seatCode);
    if (!seat) return fail(res, 404, 'unknownSeat');
    if (!validProject(body.project) || projectSize(body.project) > MAX_BODY) return fail(res, 400, 'invalidProject');
    const prev = entries('sessions').find((x) => x.exam && x.exam.id === exam.id && x.exam.seat === seat.id);
    const before = prev ? projectSize(prev.project) : 0;
    if (!fits(projectSize(body.project) - before, prev ? 0 : 1)) return fail(res, 507, 'storageFull');
    let code = prev ? prev.code : newCode();
    while (!prev && (indexes.sessions.has(code) || fs.existsSync(fileFor(dirs.sessions, code)))) code = newCode();
    const base = prev || { code, created: now, classCode: null };
    store('sessions', code, { ...base, code, exam: { id: exam.id, seat: seat.id }, project: body.project, updated: now, submitted: now, expires: exam.expires, offline: true });
    if (!seat.submitted) {
      seat.submitted = now;
      seat.until = Math.min(seat.until || now, now);
    }
    saveExam(exam);
    return json(res, 200, examSummary(exam, true));
  }
  // Resultate freigeben: je Platz ein Bericht, den die Lernenden mit dem Platz-Code ansehen.
  // Nur abgeschlossene Plätze; eine zweite Freigabe (z.B. die nächste Klasse) ergänzt bzw. ersetzt.
  if (parts[1] === 'results' && parts.length === 2 && method === 'POST') {
    if (!Array.isArray(body.results) || body.results.length === 0 || body.results.length > MAX_EXAM_SEATS) return fail(res, 400, 'badRequest');
    const prior = exam.results ? readJson(resultsFile(exam.id)) : null;
    const seats = prior && prior.seats && typeof prior.seats === 'object' ? { ...prior.seats } : {};
    for (const item of body.results) {
      const seat = item && typeof item.seat === 'string' ? exam.seats.find((x) => x.id === item.seat) : null;
      if (!seat) return fail(res, 404, 'unknownSeat');
      if (seatState(exam, seat, now) !== 'closed') return fail(res, 409, 'seatOpen');
      const report = cleanReport(item.report);
      if (!report) return fail(res, 400, 'badReport');
      seats[seat.id] = report;
    }
    writeJson(resultsFile(exam.id), { id: exam.id, expires: exam.expires, seats });
    exam.results = { released: now, seats: Object.keys(seats) };
    saveExam(exam);
    return json(res, 200, examSummary(exam, true));
  }
  // Nachkorrektur speichern (die Auswertung schickt die Plätze, die sie zeigt; leer = löschen).
  // Die übrigen Plätze (z.B. andere Gruppen) bleiben, wie sie sind.
  if (parts[1] === 'corrections' && parts.length === 2 && method === 'POST') {
    const given = body.corrections;
    if (!given || typeof given !== 'object' || Array.isArray(given) || Object.keys(given).length > MAX_EXAM_SEATS) return fail(res, 400, 'badRequest');
    const prior = readJson(correctionsFile(exam.id));
    const all = prior && prior.seats && typeof prior.seats === 'object' ? { ...prior.seats } : {};
    for (const [id, c] of Object.entries(given)) {
      if (!exam.seats.some((s) => s.id === id)) return fail(res, 404, 'unknownSeat');
      const clean = cleanCorrection(c);
      if (!clean) return fail(res, 400, 'badRequest');
      if (Object.keys(clean).length) all[id] = clean;
      else delete all[id];
    }
    if (Buffer.byteLength(JSON.stringify(all)) > MAX_CORRECTIONS_BYTES) return fail(res, 413, 'tooLarge');
    if (Object.keys(all).length) writeJson(correctionsFile(exam.id), { id: exam.id, expires: exam.expires, seats: all });
    else remove(correctionsFile(exam.id));
    return json(res, 200, { ok: true, count: Object.keys(all).length });
  }
  // Freigabe für einzelne Plätze zurückziehen (z.B. eine Gruppe); die übrigen bleiben freigegeben.
  if (parts[1] === 'results' && parts[2] === 'withdraw' && parts.length === 3 && method === 'POST') {
    if (!Array.isArray(body.seats) || body.seats.length === 0 || body.seats.length > MAX_EXAM_SEATS || body.seats.some((x) => typeof x !== 'string')) return fail(res, 400, 'badRequest');
    if (!exam.results) return json(res, 200, examSummary(exam, true));
    const all = readJson(resultsFile(exam.id));
    const seats = all && all.seats && typeof all.seats === 'object' ? { ...all.seats } : {};
    for (const id of body.seats) delete seats[id];
    if (Object.keys(seats).length) {
      writeJson(resultsFile(exam.id), { id: exam.id, expires: exam.expires, seats });
      exam.results = { released: exam.results.released, seats: Object.keys(seats) };
    } else {
      remove(resultsFile(exam.id));
      delete exam.results;
    }
    saveExam(exam);
    return json(res, 200, examSummary(exam, true));
  }
  // Freigabe zurückziehen: Die Berichte werden gelöscht.
  if (parts[1] === 'results' && parts.length === 2 && method === 'DELETE') {
    remove(resultsFile(exam.id));
    delete exam.results;
    saveExam(exam);
    return json(res, 200, examSummary(exam, true));
  }
  // Code zum Beenden: erlaubte Versuche und Sperrzeit (gilt sofort für alle Plätze).
  if (parts[1] === 'unlock' && parts.length === 2 && method === 'POST') {
    const policy = cleanUnlockPolicy(body);
    if (!policy) return fail(res, 400, 'badUnlockPolicy');
    exam.unlockPolicy = policy;
    saveExam(exam);
    return json(res, 200, examSummary(exam, true));
  }
  // Gesperrten Platz wieder freigeben (Fehlversuche zurücksetzen).
  if (parts[1] === 'seats' && parts[3] === 'unlock-reset' && parts.length === 4 && method === 'POST') {
    const seat = exam.seats.find((s) => s.id === parts[2]);
    if (!seat) return fail(res, 404, 'unknownSeat');
    delete seat.unlockFails;
    delete seat.unlockLast;
    saveExam(exam);
    return json(res, 200, examSummary(exam, true));
  }
  // Starten: gemeinsamer Start aller noch nicht gestarteten Gruppen; im Zeitfenster «jetzt öffnen».
  if (parts[1] === 'start' && parts.length === 2 && method === 'POST') {
    if (exam.mode === 'window') {
      if (now >= exam.opensAt) return fail(res, 409, 'alreadyStarted');
      exam.opensAt = now;
    } else {
      const waiting = exam.groups.filter((g) => !groupReleased(g));
      if (!waiting.length) return fail(res, 409, 'alreadyStarted');
      for (const g of waiting) releaseGroup(exam, g, now);
    }
    saveExam(exam);
    return json(res, 200, examSummary(exam, true));
  }
  if (parts[1] === 'end' && parts.length === 2 && method === 'POST') {
    if (!exam.started && exam.mode !== 'window') return fail(res, 409, 'notStarted');
    // Eine Millisekunde zurück: «läuft» gilt bis einschliesslich `until`; sonst liefe die Prüfung für
    // Anfragen in derselben Millisekunde noch (z.B. das Abschalten von SEB direkt nach dem Beenden).
    if (exam.mode === 'window') {
      exam.closesAt = Math.max(exam.opensAt + 1, Math.min(exam.closesAt, now - 1));
      exam.opensAt = Math.min(exam.opensAt, exam.closesAt - 1);
      for (const s of exam.seats) if (seatStart(exam, s)) s.until = Math.min(s.until, now - 1);
    } else for (const g of exam.groups) if (groupReleased(g) && !g.ended) endGroup(exam, g, now);
    // Der SEB-Schlüssel gilt nur, solange die Prüfung läuft.
    if (exam.seb && examState(exam, now) === 'ended') exam.seb = { key: null, ...(exam.seb.quitLink ? { quitLink: true } : {}) };
    saveExam(exam);
    return json(res, 200, examSummary(exam, true));
  }
  // Eckdaten nachträglich ändern: Bezeichnung, Prüfungszeit, Art (vor dem ersten Start) und Zeitfenster.
  // Geänderte Zeiten gelten sofort für alle Plätze, die gerade arbeiten.
  if (parts[1] === 'settings' && parts.length === 2 && method === 'POST') {
    if (body.label !== undefined) {
      const label = typeof body.label === 'string' ? body.label.trim().slice(0, 60) : '';
      if (!label) return fail(res, 400, 'labelRequired');
      exam.label = label;
    }
    if (body.mode !== undefined && body.mode !== exam.mode) {
      if (body.mode !== 'window' && body.mode !== 'together') return fail(res, 400, 'badRequest');
      if (exam.started) return fail(res, 409, 'alreadyStarted');
      exam.mode = body.mode;
      if (exam.mode === 'together') {
        delete exam.opensAt;
        delete exam.closesAt;
        for (const g of exam.groups) g.started = 0;
      }
    }
    if (exam.mode === 'window' && (body.opensAt !== undefined || body.closesAt !== undefined || !exam.closesAt)) {
      const w = cleanWindow(body.opensAt !== undefined ? body.opensAt : exam.opensAt, body.closesAt !== undefined ? body.closesAt : exam.closesAt, now);
      if (!w) return fail(res, 400, 'badWindow');
      exam.opensAt = w.opensAt;
      exam.closesAt = w.closesAt;
    }
    if (body.minutes !== undefined) {
      const ok = Number.isInteger(body.minutes) && body.minutes >= (exam.mode === 'window' ? 0 : 1) && body.minutes <= MAX_EXAM_MINUTES;
      if (!ok) return fail(res, 400, 'badMinutes');
      exam.minutes = body.minutes;
    }
    if (exam.mode === 'together' && !exam.minutes) return fail(res, 400, 'badMinutes');
    // Funktionsprofil: 1–5 oder null (Lernende behalten ihr eigenes); gilt beim nächsten Abgleich.
    if (body.profile !== undefined) {
      if (body.profile !== null && !cleanProfile(body.profile)) return fail(res, 400, 'badRequest');
      if (body.profile === null) delete exam.profile;
      else exam.profile = body.profile;
    }
    retime(exam, now);
    // Abgaben bleiben mindestens so lange wie die Prüfung offen ist und danach die übliche Frist.
    if (exam.mode === 'window') extendExam(exam, exam.closesAt + EXAM_DAYS * 86_400_000);
    saveExam(exam);
    return json(res, 200, examSummary(exam, true));
  }
  // Gruppen: neu anlegen, ändern (Name, Plätze, Zeitfaktor), starten, beenden, löschen.
  if (parts[1] === 'groups' && parts.length === 2 && method === 'POST') {
    if (exam.groups.length >= MAX_EXAM_GROUPS) return fail(res, 400, 'badGroups');
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, MAX_GROUP_NAME) : '';
    const count = Number.isInteger(body.seats) && body.seats >= 1 ? body.seats : 0;
    const factor = cleanFactor(body.factor === undefined ? null : body.factor);
    if (!name || factor === null) return fail(res, 400, 'badGroups');
    // Nachprüfung: gleich freigegeben, starten bis `closesAt` (Plätze bleiben offen, bis ihr Code verwendet wird).
    const closesAt = body.release === true ? cleanClosesAt(body.closesAt, now) : 0;
    if (closesAt === null || (body.release === true && exam.mode === 'window')) return fail(res, 400, 'badWindow');
    if (!count || exam.seats.length + count > MAX_EXAM_SEATS) return fail(res, 400, 'badSeats');
    // Die erste Gruppe bekommt einen Buchstaben erst, wenn sie Plätze dazubekommt; bestehende Plätze behalten ihre Nummer.
    const letters = new Set(exam.groups.map((g) => g.prefix));
    // Buchstabe nach Reihenfolge (2. Gruppe B, 3. C …), sonst der nächste freie.
    let i = exam.groups.length;
    while (letters.has(String.fromCharCode(65 + (i % 26))) && i < exam.groups.length + 26) i++;
    const prefix = String.fromCharCode(65 + (i % 26));
    let id = exam.groups.length + 1;
    while (exam.groups.some((g) => g.id === `g${id}`)) id++;
    const group = { id: `g${id}`, name, prefix, started: 0, ...(factor !== 1 ? { factor } : {}) };
    exam.groups.push(group);
    addSeats(exam, group, count, variantIds(exam));
    if (body.release === true) releaseGroup(exam, group, now, closesAt);
    saveExam(exam);
    return json(res, 201, examSummary(exam, true));
  }
  if (parts[1] === 'groups' && (parts.length === 3 || parts.length === 4)) {
    const group = exam.groups.find((g) => g.id === parts[2]);
    if (!group) return fail(res, 404, 'unknownGroup');
    const mine = exam.seats.filter((s) => s.group === group.id);
    const used = (s) => !!seatSession(exam, s) || !!seatStart(exam, s) || !!s.submitted;
    if (parts.length === 3 && method === 'DELETE') {
      if (exam.groups.length === 1) return fail(res, 409, 'lastGroup');
      if (mine.some(used)) return fail(res, 409, 'seatsInUse');
      for (const s of mine) seatIndex && seatIndex.delete(s.code);
      exam.seats = exam.seats.filter((s) => s.group !== group.id);
      exam.groups = exam.groups.filter((g) => g.id !== group.id);
      saveExam(exam);
      return json(res, 200, examSummary(exam, true));
    }
    if (parts.length === 3 && method === 'POST') {
      if (body.name !== undefined) {
        const name = typeof body.name === 'string' ? body.name.trim().slice(0, MAX_GROUP_NAME) : '';
        if (!name) return fail(res, 400, 'badGroups');
        group.name = name;
      }
      if (body.factor !== undefined) {
        const factor = cleanFactor(body.factor);
        if (factor === null) return fail(res, 400, 'badFactor');
        if (factor === 1) delete group.factor;
        else group.factor = factor;
        retime(exam, now, (s) => s.group === group.id && !s.factor);
      }
      if (body.seats !== undefined) {
        const count = Number.isInteger(body.seats) && body.seats >= 1 ? body.seats : 0;
        if (!count || exam.seats.length - mine.length + count > MAX_EXAM_SEATS) return fail(res, 400, 'badSeats');
        if (count > mine.length) {
          addSeats(exam, group, count - mine.length, variantIds(exam));
          // Schon gestartete Gruppe: neue Plätze bekommen ihre Zeit ab dem Start der Gruppe.
          if (exam.mode !== 'window' && group.started && !group.released) for (const s of exam.seats) if (s.group === group.id && !s.until) s.until = plannedUntil(exam, s, group.started);
        } else if (count < mine.length) {
          // Nur unbenutzte Plätze am Ende wegnehmen (wer schon arbeitet oder abgegeben hat, bleibt).
          const drop = mine.slice(count);
          if (drop.some(used)) return fail(res, 409, 'seatsInUse');
          for (const s of drop) seatIndex && seatIndex.delete(s.code);
          exam.seats = exam.seats.filter((s) => !drop.includes(s));
        }
      }
      saveExam(exam);
      return json(res, 200, examSummary(exam, true));
    }
    // Freigeben («start» heisst noch so für ältere Oberflächen); mit closesAt: starten nur bis dann.
    // Nochmals freigeben ändert «starten bis» bzw. öffnet eine beendete Gruppe für die, die noch nicht begonnen haben.
    if (parts.length === 4 && (parts[3] === 'start' || parts[3] === 'release') && method === 'POST') {
      if (exam.mode === 'window') return fail(res, 409, 'windowMode');
      const closesAt = cleanClosesAt(body.closesAt, now);
      if (closesAt === null) return fail(res, 400, 'badWindow');
      if (group.started && !group.released) return fail(res, 409, 'alreadyStarted');
      releaseGroup(exam, group, group.released && !group.ended ? group.released : now, closesAt);
      saveExam(exam);
      return json(res, 200, examSummary(exam, true));
    }
    if (parts.length === 4 && parts[3] === 'end' && method === 'POST') {
      if (exam.mode === 'window') return fail(res, 409, 'windowMode');
      if (!groupReleased(group)) return fail(res, 409, 'notStarted');
      endGroup(exam, group, now);
      if (exam.seb && examState(exam, now) === 'ended') exam.seb = { key: null, ...(exam.seb.quitLink ? { quitLink: true } : {}) };
      saveExam(exam);
      return json(res, 200, examSummary(exam, true));
    }
    return fail(res, 404, 'notFound');
  }
  // Nachteilsausgleich als Faktor für einen Platz (null = wie die Gruppe).
  if (parts[1] === 'seats' && parts[3] === 'factor' && parts.length === 4 && method === 'POST') {
    const seat = exam.seats.find((s) => s.id === parts[2]);
    if (!seat) return fail(res, 404, 'unknownSeat');
    const factor = body.factor === null ? null : cleanFactor(body.factor);
    if (body.factor !== null && factor === null) return fail(res, 400, 'badFactor');
    if (factor === null) delete seat.factor;
    else seat.factor = factor;
    retime(exam, now, (s) => s === seat);
    saveExam(exam);
    return json(res, 200, examSummary(exam, true));
  }
  // Nachteilsausgleich: Minuten für einen Platz dazugeben (vor dem Start oder später; ein abgegebener Platz öffnet wieder).
  if (parts[1] === 'seats' && parts[3] === 'extra' && parts.length === 4 && method === 'POST') {
    const seat = exam.seats.find((s) => s.id === parts[2]);
    if (!seat) return fail(res, 404, 'unknownSeat');
    const minutes = Number.isInteger(body.minutes) && Math.abs(body.minutes) <= MAX_EXAM_MINUTES && body.minutes !== 0 ? body.minutes : null;
    if (minutes === null) return fail(res, 400, 'badMinutes');
    seat.extra = Math.max(0, (seat.extra || 0) + minutes);
    // Mehr Zeit für einen abgegebenen Platz öffnet ihn wieder (z.B. versehentlich abgegeben).
    if (minutes > 0 && seat.submitted) {
      delete seat.submitted;
      const known = entries('sessions').find((x) => x.exam && x.exam.id === exam.id && x.exam.seat === seat.id);
      const item = known && loadSession(known.code);
      if (item && item.submitted) {
        const { submitted: _s, ...rest } = item;
        store('sessions', item.code, rest);
      }
    }
    const start = seatStart(exam, seat);
    if (start) seat.until = minutes > 0 ? Math.max(seat.until, now) + minutes * 60_000 : Math.max(start, seat.until + minutes * 60_000);
    saveExam(exam);
    return json(res, 200, examSummary(exam, true));
  }
  // Versehentlich abgegeben: Platz wieder öffnen, mit der Zeit, die ihm regulär noch bleibt
  // (Prüfungszeit plus Nachteilsausgleich ab Start). Ist sie schon um, braucht es «+ Minuten».
  // Das Gerät der Person lädt den abgegebenen Stand von selbst wieder (oder ein anderes mit dem Platz-Code).
  if (parts[1] === 'seats' && parts[3] === 'reopen' && parts.length === 4 && method === 'POST') {
    const seat = exam.seats.find((s) => s.id === parts[2]);
    if (!seat) return fail(res, 404, 'unknownSeat');
    const start = seatStart(exam, seat);
    if (!start || !seat.submitted) return fail(res, 409, 'notSubmitted');
    const regular = plannedUntil(exam, seat, start);
    if (regular <= now + 30_000) return fail(res, 409, 'timeOver');
    delete seat.submitted;
    seat.until = regular;
    const known = entries('sessions').find((x) => x.exam && x.exam.id === exam.id && x.exam.seat === seat.id);
    const item = known && loadSession(known.code);
    if (item) {
      const { submitted: _s, writer: _w, ...rest } = item;
      store('sessions', item.code, rest);
      leases.delete(item.code);
    }
    saveExam(exam);
    return json(res, 200, examSummary(exam, true));
  }
  // Platz freigeben: z.B. Browser abgestürzt, die Person arbeitet an einem anderen Gerät weiter.
  if (parts[1] === 'seats' && parts[3] === 'release' && parts.length === 4 && method === 'POST') {
    const seat = exam.seats.find((s) => s.id === parts[2]);
    if (!seat) return fail(res, 404, 'unknownSeat');
    const known = entries('sessions').find((x) => x.exam && x.exam.id === exam.id && x.exam.seat === seat.id);
    const item = known && loadSession(known.code);
    if (item) {
      const { writer: _w, ...rest } = item;
      store('sessions', item.code, rest);
      leases.delete(item.code);
    }
    return json(res, 200, examSummary(exam, true));
  }
  // Abgaben für die Auswertung, mit entschlüsseltem Schlüssel.
  // Für die Lehrperson: Aufgabentexte je Platz (für die gedruckten Prüfungsblätter) und der
  // Code zum Beenden des Prüfungsmodus aus dem Schlüssel. Nur Text, keine Prüfbausteine.
  // Prüfungsdossier für die Ablage: Prüfungsdatei der Lernenden (mit Startnetz je Variante) und Schlüssel,
  // ohne Platz-Codes und ohne Abgaben (Personendaten bleiben in Sicherung und Archiv).
  if (parts[1] === 'dossier' && parts.length === 2 && method === 'GET') {
    const key = exam.key ? decryptKey(exam.key) : null;
    return json(res, 200, {
      title: exam.title,
      label: exam.label,
      minutes: exam.minutes,
      created: exam.created,
      seats: exam.seats.length,
      groups: (exam.groups || []).map((g) => ({ name: g.name, seats: exam.seats.filter((x) => x.group === g.id).length, factor: g.factor || 1 })),
      learner: exam.learner || null,
      key: key || null,
      keyError: exam.key && !key ? 'unreadable' : null,
    });
  }
  if (parts[1] === 'sheet' && parts.length === 2 && method === 'GET') {
    const key = exam.key ? decryptKey(exam.key) : null;
    const tasks = exam.learner && exam.learner.tasks;
    const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : undefined);
    const goals = (list) => (Array.isArray(list) ? list.slice(0, 200).map((g) => ({ text: text(g && g.text, 2000) || '', points: Number.isFinite(g && g.points) ? g.points : undefined, section: text(g && g.section, 80) })) : []);
    const raster = (list) => (Array.isArray(list) ? list.slice(0, 50).map((r) => ({ label: text(r && r.label, 120) || '', points: Number.isFinite(r && r.points) ? r.points : 0 })) : []);
    const variants = tasks && tasks.exam && Array.isArray(tasks.exam.variants) ? tasks.exam.variants : [];
    const sheetOf = (v) => ({ title: text(v.title, 160) || exam.title, description: text(v.description, 20000) || '', goals: goals(v.goals), raster: raster(v.raster) });
    const base = tasks ? sheetOf({ title: tasks.title, description: tasks.description, goals: tasks.goals, raster: tasks.exam && tasks.exam.raster }) : null;
    const sebSecrets = exam.seb && exam.sebSecrets ? decryptKey(exam.sebSecrets) : null;
    return json(res, 200, {
      code: key && key.key && typeof key.key.code === 'string' ? key.key.code : null,
      seb: sebSecrets ? { settings: sebSecrets.settings || '', admin: sebSecrets.admin || '', quit: sebSecrets.quit || '', saved: sebSecrets.saved || null } : null,
      seats: exam.seats.map((s) => {
        const v = s.variant ? variants.find((x) => String(x.id) === s.variant) : null;
        return { id: s.id, code: s.code, group: s.group, extra: s.extra || 0, minutes: seatMinutes(exam, s), sheet: v ? sheetOf(v) : base };
      }),
    });
  }
  if (parts[1] === 'submissions' && parts.length === 2 && method === 'GET') {
    const key = exam.key ? decryptKey(exam.key) : null;
    const submissions = entries('sessions')
      .filter((s) => s.exam && s.exam.id === exam.id)
      .map((m) => loadSession(m.code))
      .filter(Boolean)
      .sort((a, b) => a.exam.seat.localeCompare(b.exam.seat))
      .map((s) => {
        const seat = exam.seats.find((x) => x.id === s.exam.seat);
        const group = seat ? groupOf(exam, seat) : null;
        return { seat: s.exam.seat, code: seat ? seat.code : '', group: group ? group.name : '', session: s.code, updated: s.updated, submitted: s.submitted || null, project: s.project };
      });
    const stored = readJson(correctionsFile(exam.id));
    const corrections = stored && stored.seats && typeof stored.seats === 'object' ? stored.seats : {};
    const results = exam.results ? { released: exam.results.released, seats: exam.results.seats } : null;
    return json(res, 200, { id: exam.id, examId: exam.examId, title: exam.title, label: exam.label, key, keyError: exam.key && !key ? 'unreadable' : null, submissions, corrections, results });
  }
  return fail(res, 404, 'notFound');
}

// --- Server ------------------------------------------------------------------------

function createServer() {
  ensureDirs();
  // Datenordner verschlüsseln (DATA_KEY). Fehlt der Schlüssel bei verschlüsselten Daten oder passt
  // er nicht, startet der Server nicht (Fehler), statt Dateien für kaputt zu halten.
  setupEncryption(DATA_DIR, process.env.DATA_KEY || '');
  // Handy mit der Authenticator-App verloren und keine Wiederherstellungscodes: einmal mit
  // ADMIN_MFA_RESET=1 starten, dann ist die Zwei-Faktor-Anmeldung des Hauptadmins aus.
  if (process.env.ADMIN_MFA_RESET === '1') {
    const all = readJson(SECURITY_FILE()) || {};
    if (all.super && all.super.mfa) {
      const { mfa: _m, ...rest } = all.super;
      writeJson(SECURITY_FILE(), { ...all, super: rest });
      console.warn('Zwei-Faktor des Hauptadmins zurückgesetzt (ADMIN_MFA_RESET=1). Variable wieder entfernen.');
    }
  }
  // Verzeichnis im Hintergrund aufbauen, danach regelmässig aufräumen.
  const ready = migrate([DATA_DIR, ...Object.values(dirs), path.join(DATA_DIR, 'lehrmaterial')])
    .then((n) => n && console.log(`Datenordner: ${n} Dateien verschlüsselt.`))
    .then(buildIndexes)
    .then(cleanup)
    .catch((error) => console.error('Verzeichnis:', error && error.message));
  const timer = setInterval(() => void cleanup().catch(() => undefined), 10 * 60_000);
  timer.unref();
  siteStats = createSiteStats({ dataDir: DATA_DIR, origins: STATS_ORIGINS, githubRepo: STATS_GITHUB_REPO });
  lehrmaterial = createLehrmaterial({ dataDir: DATA_DIR, origins: STATS_ORIGINS, maxTotalMb: LEHRMATERIAL_MB });

  const server = http.createServer(async (req, res) => {
    let url;
    try {
      url = new URL(req.url || '/', 'http://localhost');
    } catch {
      return fail(res, 400, 'badRequest');
    }
    try {
      // Website meldet einen Aufruf (navigator.sendBeacon, daher text/plain und von leyonet.ch).
      // Antwortet immer gleich, damit niemand erfährt, ob gezählt wurde.
      if (url.pathname === '/api/hit') {
        if (req.method !== 'POST') return fail(res, 405, 'methodNotAllowed');
        const body = await readBody(req, 2048).catch(() => null);
        if (body && siteStats && siteStats.accepts(req) && !limited(req, 'hit', HITS_PER_MINUTE) && !limitedGlobal('hit', HITS_PER_MINUTE_TOTAL)) siteStats.record(body);
        return send(res, 204, '');
      }
      // Lehrmaterial: Zugang von leyonet.ch (text/plain ohne Preflight) und Dateien mit Token.
      if (url.pathname.startsWith('/api/lehrmaterial/') && (await lehrmaterial.handlePublic(req, res, url))) return;
      if (url.pathname.startsWith('/api/')) {
        // Nur JSON von der eigenen Seite (Schutz gegen fremde Formulare).
        const hasBody = Number(req.headers['content-length'] || 0) > 0 || !!req.headers['transfer-encoding'];
        if (hasBody && !(req.headers['content-type'] || '').startsWith('application/json')) {
          return fail(res, 415, 'jsonOnly');
        }
        return await api(req, res, url);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'methodNotAllowed');
      // Admin-Konsole als eigene Seite (eigener Tab): dieselbe App, sie erkennt die Adresse.
      if (url.pathname === '/' || url.pathname === '/index.html' || url.pathname === '/admin' || url.pathname === '/admin/') {
        // Aufrufe der Web-App zählen (nur die Zahl pro Tag, siehe sitestats.cjs).
        if (req.method === 'GET' && !url.pathname.startsWith('/admin') && siteStats) siteStats.countApp(req);
        // Admin-Konsole nicht in Suchmaschinen (sie ist nur für Lehrpersonen und sieht aus wie die App).
        const robots = url.pathname.startsWith('/admin') ? { 'X-Robots-Tag': 'noindex, nofollow' } : {};
        return send(res, 200, req.method === 'HEAD' ? '' : html(), { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': CSP, ...robots });
      }
      const asset = url.pathname.startsWith('/assets/') ? bundle().assets.get(url.pathname) : undefined;
      if (asset) return send(res, 200, req.method === 'HEAD' ? '' : asset.body, { 'Content-Type': asset.type });
      if (url.pathname === '/THIRD_PARTY_NOTICES.md') {
        return send(res, 200, fs.readFileSync(NOTICES_FILE), { 'Content-Type': 'text/markdown; charset=utf-8' });
      }
      // Testumgebung: Suchmaschinen sollen nichts aufnehmen; die stabile Version darf gefunden werden.
      if (url.pathname === '/robots.txt') {
        return send(res, 200, CHANNEL === 'beta' ? 'User-agent: *\nDisallow: /\n' : 'User-agent: *\nAllow: /\nDisallow: /api/\n', { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      if (url.pathname === '/healthz') return send(res, 200, 'ok', { 'Content-Type': 'text/plain' });
      // Meldestelle für Sicherheitslücken (RFC 9116); läuft immer ein Jahr ab heute.
      if (url.pathname === '/.well-known/security.txt') {
        const expires = new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10);
        const host = /^[a-z0-9.-]+(:\d+)?$/i.test(String(req.headers.host || '')) ? req.headers.host : 'app.leyonet.ch';
        return send(res, 200, `Contact: https://github.com/vonam-git/leyoNET/security/advisories/new\nExpires: ${expires}T00:00:00.000Z\nPreferred-Languages: de, en\nCanonical: https://${host}/.well-known/security.txt\nPolicy: https://github.com/vonam-git/leyoNET/blob/main/SECURITY.md\n`, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      return fail(res, 404, 'notFound');
    } catch (error) {
      const status = error && error.status ? error.status : 500;
      // Keine Anfragedaten ins Log: nur der Fehlercode.
      if (status === 500) console.error('Serverfehler:', error && error.message);
      // Platte voll (z.B. durch andere Programme): sauber melden statt Serverfehler.
      if (error && error.code === 'ENOSPC') return fail(res, 507, 'storageFull');
      // Zu gross: Rest verwerfen (bis 16 MB, damit der Absender die Antwort sicher erhält),
      // bei noch grösseren Anfragen die Verbindung nach der Antwort schliessen.
      if (status === 413) {
        const declared = Number(req.headers['content-length'] || 0);
        if (declared > 0 && declared <= 16 * 1024 * 1024) req.resume();
        else res.on('finish', () => req.destroy());
        return send(res, 413, JSON.stringify({ error: 'tooLarge' }), { 'Content-Type': 'application/json; charset=utf-8', Connection: 'close' });
      }
      return fail(res, status, error && error.status ? error.message : 'serverError');
    }
  });
  // Langsame oder hängende Verbindungen nicht ewig offen halten (Slowloris).
  server.headersTimeout = 20_000;
  server.requestTimeout = 120_000;
  server.keepAliveTimeout = 5_000;
  server.maxHeadersCount = 60;
  server.ready = ready;
  return server;
}

// `_leases` nur für Tests (Gerät «verschwindet»).
module.exports = { siteStats: () => siteStats, createServer, normalizeCode, newCode, cleanup, DATA_DIR, ROOT, ADMIN_PASSWORD, rateAddress, _leases: leases };
