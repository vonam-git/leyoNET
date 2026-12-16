// Prüfungen: Die Lernenden erhalten eine Prüfungsdatei ohne Prüfbausteine
// (nur Vorgabe, Startnetz, Punkteraster und allenfalls Fragen ohne Lösung).
// Die Lehrperson behält den Prüfungsschlüssel mit allen Prüfbausteinen und
// wertet damit die Abgaben aus. Mehrere Varianten (z.B. eine je Platz) stehen
// in einer einzigen Prüfungsdatei; beim Öffnen wählt man seinen Platz.
//
// Die Prüfungsdatei sperrt in leyoNET Katalog, Aufgabeneditor, Generator und
// Auswertung, bis die Lehrperson den Prüfungsmodus mit ihrem Code beendet.
// Gespeichert wird nur ein Prüfwert des Codes, nicht der Code: PBKDF2-HMAC-SHA-256 mit Salz
// (RFC 8018), damit sich der Code aus der Datei nicht in kurzer Zeit erraten lässt. Ältere Dateien
// mit einfachem SHA-256-Prüfwert lassen sich weiterhin beenden.

import { emptyTopology } from '../model/topology';
import type { Topology } from '../model/types';
import { generateSealKeys } from './examSeal';
import type { Goal, TaskSet } from './tasks';

export const EXAM_KEY_FORMAT = 'netzwerk-simulator-pruefungsschluessel';
export const EXAM_KEY_VERSION = 1;
export const MAX_EXAM_VARIANTS = 60;
export const MAX_EXAM_MINUTES = 600;

export interface RasterRow {
  label: string;
  points: number;
}

export interface ExamVariant {
  /** z.B. «07» (Platz 7). */
  id: string;
  title: string;
  description?: string;
  /** Nur Fragen (ohne Lösung). */
  goals?: Goal[];
  /** Startnetz dieser Variante (z.B. Fehlersuche); fehlt = Startnetz der Datei. */
  topology?: Topology;
  raster?: RasterRow[];
}

export interface ExamInfo {
  /** Zufällige Kennung; verbindet Prüfungsdatei, Abgaben und Schlüssel. */
  id: string;
  /** Gewählte Variante (Platz). */
  variant?: string;
  /** Varianten zur Auswahl; nach der Wahl entfernt. */
  variants?: ExamVariant[];
  /** Prüfwert des Codes, mit dem die Lehrperson den Prüfungsmodus beendet: `pbkdf2-sha256$<Runden>$<Salz>$<Wert>` (hex), in älteren Dateien nur SHA-256 (hex). */
  unlock?: string;
  /** Vorgesehene Dauer in Minuten (nur Anzeige). */
  minutes?: number;
  /** Punkte je Teil, ohne die Prüfbausteine zu verraten. */
  raster?: RasterRow[];
  /** Öffentlicher Schlüssel (SPKI, Hex) für die versiegelte Notfall-Abgabe; nur versiegeln, nicht lesen. */
  seal?: string;
}

export interface ExamKeyVariant {
  id: string;
  /** Vollständige Aufgabe mit allen Prüfbausteinen. */
  tasks: TaskSet;
  /** Startnetz war vorgegeben (Fehlersuche): gleiche Positionen sind kein Hinweis auf Abschreiben. */
  prebuilt?: boolean;
  /** Hinweise für die Lehrperson, z.B. eingebaute Fehler. */
  notes?: string[];
}

export interface ExamKey {
  id: string;
  title: string;
  /** Code zum Beenden des Prüfungsmodus (nur im Schlüssel, im Klartext). */
  code: string;
  minutes?: number;
  variants: ExamKeyVariant[];
  /** Privater Schlüssel (PKCS8, Hex) zum Entsiegeln der Notfall-Abgaben; nur im Schlüssel der Lehrperson. */
  seal?: string;
}

// --- Bauen ------------------------------------------------------------------------

/** Punkteraster aus den Teilen (`section`) der Ziele; ohne Teile eine Zeile mit dem Total. */
export function rasterOf(tasks: TaskSet, totalLabel: string): RasterRow[] {
  const rows = new Map<string, number>();
  for (const g of tasks.goals) rows.set(g.section ?? totalLabel, (rows.get(g.section ?? totalLabel) ?? 0) + (g.points ?? 1));
  return [...rows].map(([label, points]) => ({ label, points }));
}

/** Für die Prüfungsdatei: nur Fragen, ohne Lösungen. */
export function learnerGoals(tasks: TaskSet): Goal[] {
  return tasks.goals.flatMap((g) => {
    if (g.check.type !== 'answer') return [];
    const { accept: _accept, ...check } = g.check;
    const { hint: _hint, ...rest } = g;
    return [{ ...rest, check }];
  });
}

export interface ExamBuildVariant {
  id: string;
  tasks: TaskSet;
  topology: Topology;
  prebuilt?: boolean;
  notes?: string[];
}

export interface ExamBuildInput {
  id: string;
  title: string;
  /** Text vor der Platzwahl (bei mehreren Varianten). */
  description?: string;
  minutes?: number;
  code: string;
  totalLabel: string;
  variants: ExamBuildVariant[];
}

/** Prüfungsdatei (für die Lernenden) und Schlüssel (für die Lehrperson). */
export async function buildExam(input: ExamBuildInput): Promise<{ learner: { topology: Topology; tasks: TaskSet }; key: ExamKey }> {
  if (input.variants.length === 0 || input.variants.length > MAX_EXAM_VARIANTS) throw new Error('variants');
  const unlock = await hashCode(input.code);
  const seal = await generateSealKeys();
  const minutes = input.minutes ? { minutes: input.minutes } : {};
  const key: ExamKey = {
    id: input.id,
    title: input.title,
    code: input.code,
    ...minutes,
    seal: seal.private,
    variants: input.variants.map((v) => ({
      id: v.id,
      tasks: { ...v.tasks, noSelfCheck: true, exam: { id: input.id, variant: v.id } },
      ...(v.prebuilt ? { prebuilt: true } : {}),
      ...(v.notes?.length ? { notes: v.notes } : {}),
    })),
  };
  const grading = input.variants.some((v) => v.tasks.grading) ? { grading: true } : {};
  if (input.variants.length === 1) {
    const v = input.variants[0]!;
    return {
      key,
      learner: {
        topology: v.topology,
        tasks: {
          title: v.tasks.title,
          ...(v.tasks.description ? { description: v.tasks.description } : {}),
          ...grading,
          noSelfCheck: true,
          goals: learnerGoals(v.tasks),
          exam: { id: input.id, variant: v.id, unlock, ...minutes, raster: rasterOf(v.tasks, input.totalLabel), seal: seal.public },
        },
      },
    };
  }
  return {
    key,
    learner: {
      // Gemeinsames Startnetz in der Datei, eigene Startnetze in den Varianten.
      topology: emptyTopology(),
      tasks: {
        title: input.title,
        ...(input.description ? { description: input.description } : {}),
        ...grading,
        noSelfCheck: true,
        goals: [],
        exam: {
          id: input.id,
          unlock,
          ...minutes,
          seal: seal.public,
          variants: input.variants.map((v) => ({
            id: v.id,
            title: v.tasks.title,
            ...(v.tasks.description ? { description: v.tasks.description } : {}),
            ...(learnerGoals(v.tasks).length ? { goals: learnerGoals(v.tasks) } : {}),
            ...(v.topology.devices.length ? { topology: v.topology } : {}),
            raster: rasterOf(v.tasks, input.totalLabel),
          })),
        },
      },
    },
  };
}

/** Variante wählen (Platz): Aufgabe und Startnetz dieser Variante, die übrigen Varianten fallen weg. */
export function chooseVariant(tasks: TaskSet, variantId: string): { tasks: TaskSet; topology?: Topology } | null {
  const exam = tasks.exam;
  const v = exam?.variants?.find((x) => x.id === variantId);
  if (!exam || !v) return null;
  const { variants: _all, ...rest } = exam;
  return {
    tasks: {
      ...tasks,
      title: v.title,
      ...(v.description ? { description: v.description } : {}),
      goals: v.goals ?? [],
      exam: { ...rest, variant: v.id, ...(v.raster ? { raster: v.raster } : {}) },
    },
    ...(v.topology ? { topology: v.topology } : {}),
  };
}

/** Passende Variante im Schlüssel zu einer Abgabe (gleiche Prüfung, gleiche Variante). */
export function keyVariantFor(key: ExamKey, tasks: TaskSet | undefined): ExamKeyVariant | null {
  if (!tasks?.exam || tasks.exam.id !== key.id || !tasks.exam.variant) return null;
  return key.variants.find((v) => v.id === tasks.exam!.variant) ?? null;
}

// --- Code ---------------------------------------------------------------------------

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Web Crypto und TextEncoder (Browser und Node.js); der Kern kennt die DOM-Typen nicht. */
const platform = globalThis as unknown as {
  crypto: {
    getRandomValues(a: Uint8Array): Uint8Array;
    subtle: {
      digest(algorithm: string, data: Uint8Array): Promise<ArrayBuffer>;
      importKey(format: 'raw', key: Uint8Array, algorithm: string, extractable: false, usages: string[]): Promise<unknown>;
      deriveBits(algorithm: { name: 'PBKDF2'; hash: string; salt: Uint8Array; iterations: number }, key: unknown, length: number): Promise<ArrayBuffer>;
    };
  };
  TextEncoder: new () => { encode(text: string): Uint8Array };
};

/** Zufälliger Code ohne verwechselbare Zeichen, z.B. «K7Q2MX». */
export function randomCode(length = 8): string {
  const bytes = new Uint8Array(length);
  platform.crypto.getRandomValues(bytes);
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

/** Zufällige Kennung einer Prüfung. */
export function randomExamId(): string {
  return `P-${randomCode(8)}`;
}

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (text: string) => new Uint8Array((text.match(/../g) ?? []).map((h) => parseInt(h, 16)));
const normal = (code: string) => code.replace(/\s+/g, '').toUpperCase();

/** Runden für PBKDF2-HMAC-SHA-256 (Empfehlung von OWASP); beim Prüfen höchstens das Doppelte. */
export const CODE_ITERATIONS = 600_000;
const MAX_CODE_ITERATIONS = 2 * CODE_ITERATIONS;

async function pbkdf2(code: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await platform.crypto.subtle.importKey('raw', new platform.TextEncoder().encode(`leyonet-pruefung:${normal(code)}`), 'PBKDF2', false, ['deriveBits']);
  return hex(new Uint8Array(await platform.crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256)));
}

/** Alter Prüfwert (SHA-256, hex) ohne Salz: nur noch zum Prüfen älterer Dateien. */
export async function legacyHashCode(code: string): Promise<string> {
  const digest = await platform.crypto.subtle.digest('SHA-256', new platform.TextEncoder().encode(`leyonet-pruefung:${normal(code)}`));
  return hex(new Uint8Array(digest));
}

/** Prüfwert des Codes (PBKDF2 mit zufälligem Salz); Gross-/Kleinschreibung und Leerzeichen egal. */
export async function hashCode(code: string, iterations = CODE_ITERATIONS): Promise<string> {
  const salt = platform.crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2-sha256$${iterations}$${hex(salt)}$${await pbkdf2(code, salt, iterations)}`;
}

/** Stimmt der Code zum Prüfwert (neues oder altes Format)? */
export async function checkCode(code: string, stored: string): Promise<boolean> {
  const m = /^pbkdf2-sha256\$(\d{1,7})\$([0-9a-f]{16,64})\$([0-9a-f]{64})$/.exec(stored);
  if (m) {
    const iterations = Number(m[1]);
    if (iterations < 1 || iterations > MAX_CODE_ITERATIONS) return false;
    return (await pbkdf2(code, fromHex(m[2]!), iterations)) === m[3];
  }
  return /^[0-9a-f]{64}$/.test(stored) && (await legacyHashCode(code)) === stored;
}

// --- Dateien ------------------------------------------------------------------------

export function serializeExamKey(key: ExamKey): string {
  return JSON.stringify({ meta: { format: EXAM_KEY_FORMAT, version: EXAM_KEY_VERSION }, key }, null, 2) + '\n';
}

export type ExamKeyResult = { ok: true; key: ExamKey } | { ok: false; error: 'invalidJson' | 'notAKey' | 'invalidStructure'; path?: string };

/** Liest einen Prüfungsschlüssel. `readTasks` kommt von aussen (vermeidet einen Ring zwischen den Modulen). */
export function parseExamKey(text: string, readTasks: (value: unknown, invalid: (path: string) => never) => TaskSet): ExamKeyResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'invalidJson' };
  }
  const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
  if (!obj(data) || !obj(data.meta) || data.meta.format !== EXAM_KEY_FORMAT || !obj(data.key)) return { ok: false, error: 'notAKey' };
  class Bad extends Error {
    constructor(readonly path: string) {
      super(path);
    }
  }
  const invalid = (path: string): never => {
    throw new Bad(path);
  };
  try {
    const k = data.key;
    const str = (v: unknown, path: string) => (typeof v === 'string' && v.length > 0 && v.length <= 200 ? v : invalid(path));
    const variants = Array.isArray(k.variants) && k.variants.length > 0 && k.variants.length <= MAX_EXAM_VARIANTS ? k.variants : invalid('key.variants');
    const minutes = k.minutes === undefined ? undefined : typeof k.minutes === 'number' && Number.isInteger(k.minutes) && k.minutes > 0 && k.minutes <= MAX_EXAM_MINUTES ? k.minutes : invalid('key.minutes');
    const seal = k.seal === undefined ? undefined : typeof k.seal === 'string' && /^[0-9a-f]{64,8192}$/.test(k.seal) && k.seal.length % 2 === 0 ? k.seal : invalid('key.seal');
    const key: ExamKey = {
      id: str(k.id, 'key.id'),
      title: str(k.title, 'key.title'),
      code: str(k.code, 'key.code'),
      ...(minutes ? { minutes } : {}),
      ...(seal ? { seal } : {}),
      variants: variants.map((raw, i) => {
        const v = obj(raw) ? raw : invalid(`key.variants[${i}]`);
        const notes = v.notes === undefined ? undefined : Array.isArray(v.notes) ? v.notes.map((n, j) => str(n, `key.variants[${i}].notes[${j}]`)) : invalid(`key.variants[${i}].notes`);
        return {
          id: str(v.id, `key.variants[${i}].id`),
          tasks: readTasks(v.tasks, (path) => invalid(`key.variants[${i}].${path}`)),
          ...(v.prebuilt === true ? { prebuilt: true } : {}),
          ...(notes?.length ? { notes } : {}),
        };
      }),
    };
    return { ok: true, key };
  } catch (e) {
    if (e instanceof Bad) return { ok: false, error: 'invalidStructure', path: e.path };
    throw e;
  }
}

/** Liest `tasks.exam` einer Projektdatei (Aufruf aus readTasks). */
export function readExamInfo(
  value: unknown,
  invalid: (path: string) => never,
  readGoals: (list: unknown[], base: string) => Goal[],
  readTopology?: (raw: unknown, path: string) => Topology,
): ExamInfo {
  const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
  const e = obj(value) ? value : invalid('tasks.exam');
  const str = (v: unknown, path: string, max = 200) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : invalid(path));
  const raster = (v: unknown, path: string): RasterRow[] =>
    Array.isArray(v) && v.length <= 40
      ? v.map((r, i) =>
          obj(r) && typeof r.points === 'number' && r.points >= 0 && r.points <= 10_000 ? { label: str(r.label, `${path}[${i}].label`, 80), points: r.points } : invalid(`${path}[${i}]`),
        )
      : invalid(path);
  const minutes = e.minutes === undefined ? undefined : typeof e.minutes === 'number' && Number.isInteger(e.minutes) && e.minutes > 0 && e.minutes <= MAX_EXAM_MINUTES ? e.minutes : invalid('tasks.exam.minutes');
  const unlock = e.unlock === undefined ? undefined : typeof e.unlock === 'string' && /^([0-9a-f]{64}|pbkdf2-sha256\$\d{1,7}\$[0-9a-f]{16,64}\$[0-9a-f]{64})$/.test(e.unlock) ? e.unlock : invalid('tasks.exam.unlock');
  const seal = e.seal === undefined ? undefined : typeof e.seal === 'string' && /^[0-9a-f]{64,8192}$/.test(e.seal) && e.seal.length % 2 === 0 ? e.seal : invalid('tasks.exam.seal');
  const variants =
    e.variants === undefined
      ? undefined
      : Array.isArray(e.variants) && e.variants.length > 0 && e.variants.length <= MAX_EXAM_VARIANTS
        ? e.variants.map((raw, i): ExamVariant => {
            const p = `tasks.exam.variants[${i}]`;
            const v = obj(raw) ? raw : invalid(p);
            return {
              id: str(v.id, `${p}.id`, 20),
              title: str(v.title, `${p}.title`),
              ...(v.description !== undefined ? { description: typeof v.description === 'string' ? v.description : invalid(`${p}.description`) } : {}),
              ...(v.goals !== undefined ? { goals: Array.isArray(v.goals) ? readGoals(v.goals, `${p}.goals`) : invalid(`${p}.goals`) } : {}),
              ...(v.topology !== undefined ? { topology: readTopology ? readTopology(v.topology, `${p}.topology`) : invalid(`${p}.topology`) } : {}),
              ...(v.raster !== undefined ? { raster: raster(v.raster, `${p}.raster`) } : {}),
            };
          })
        : invalid('tasks.exam.variants');
  if (variants && new Set(variants.map((v) => v.id)).size !== variants.length) invalid('tasks.exam.variants');
  return {
    id: str(e.id, 'tasks.exam.id', 40),
    ...(e.variant !== undefined ? { variant: str(e.variant, 'tasks.exam.variant', 20) } : {}),
    ...(variants ? { variants } : {}),
    ...(unlock ? { unlock } : {}),
    ...(minutes ? { minutes } : {}),
    ...(e.raster !== undefined ? { raster: raster(e.raster, 'tasks.exam.raster') } : {}),
    ...(seal ? { seal } : {}),
  };
}
