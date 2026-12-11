// Ordner mit den privaten Unterlagen (nie im öffentlichen Repository): Ortsangabe für Impressum und
// Datenschutz (ort.txt), Musterlösungen der Arbeitsblätter, offene Aufgaben. Gesucht wird in
//   1. der Umgebungsvariable LEYONET_PRIVAT,
//   2. ~/KI_Workspace/leyonet-privat (eigene VM, seit Dezember 2026),
//   3. ~/leyonet-privat (früherer Ort).
// Gibt es keinen davon, liefert privatDir() null.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const PRIVAT_KANDIDATEN = [
  process.env.LEYONET_PRIVAT,
  join(homedir(), 'KI_Workspace', 'leyonet-privat'),
  join(homedir(), 'leyonet-privat'),
].filter(Boolean);

/** @returns {string | null} */
export function privatDir() {
  return PRIVAT_KANDIDATEN.find((d) => existsSync(d)) ?? null;
}
