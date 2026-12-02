'use strict';
/**
 * Dateien des Datenordners: JSON lesen, atomar schreiben, löschen.
 * Teil des Servers (siehe app.cjs), nur Node.js-Bordmittel.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/** Atomar schreiben: erst Temporärdatei, dann umbenennen. */
function writeJson(file, value) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function remove(file) {
  try {
    fs.unlinkSync(file);
  } catch {
    // schon weg
  }
}

module.exports = { readJson, writeJson, remove };
