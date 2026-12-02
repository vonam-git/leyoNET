'use strict';
/**
 * Zufallscodes für Sessions, Klassen und Prüfungsplätze, und die Prüfung eingereichter
 * Projekte (nur Projekte des Simulators, Inhalt bleibt unangetastet).
 */

const crypto = require('node:crypto');

/** Ohne leicht verwechselbare Zeichen (0/O, 1/I/L). */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function newCode(length = 8) {
  let code = '';
  for (let i = 0; i < length; i++) code += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** Normalisiert Eingaben wie «k7f2 9qxm» → «K7F2-9QXM»; null bei ungültigem Format. */
function normalizeCode(raw) {
  const clean = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length !== 8 || [...clean].some((c) => !ALPHABET.includes(c))) return null;
  return `${clean.slice(0, 4)}-${clean.slice(4)}`;
}


/** Nur Projekte des Simulators annehmen; Inhalt bleibt sonst unangetastet. */
function validProject(project) {
  return (
    project &&
    typeof project === 'object' &&
    project.meta &&
    project.meta.format === 'netzwerk-simulator' &&
    project.topology &&
    Array.isArray(project.topology.devices)
  );
}

function summary(project) {
  const t = project.topology;
  return {
    devices: t.devices.length,
    cables: Array.isArray(t.cables) ? t.cables.length : 0,
    task: project.tasks && typeof project.tasks.title === 'string' ? project.tasks.title.slice(0, 120) : null,
  };
}

module.exports = { ALPHABET, newCode, normalizeCode, validProject, summary };
