/**
 * Austauschformat für ganze Prüfungen: eine Prüfung mit einer oder mehreren Varianten
 * (je Variante ein Startnetz und Prüfziele samt Autokorrektur) plus Eckdaten (Titel,
 * Prüfungszeit, Benotung) in einer einzigen JSON-Datei.
 *
 * Es baut auf dem Aufgaben-Format `leyonet-ki-aufgabe` auf: Jede Variante hat dieselbe
 * Gestalt wie eine einzelne KI-Aufgabe (`start`, `goals` …) und wird mit `fromAiExchange`
 * streng geprüft (fremde Eingabe). So lässt sich eine Prüfung von einer KI oder von Hand
 * schreiben, exportieren und wieder einlesen, ohne das Repository neu zu bauen. Eine
 * einzelne `leyonet-ki-aufgabe`-Datei wird ebenfalls angenommen (als Prüfung mit einer
 * Variante), damit sich einzelne Fragen zu einer Prüfung zusammenstellen lassen.
 */
import type { Topology } from '../model/types';
import { AI_FORMAT, AI_FORMAT_VERSION, type AiExchange, type AiGoal, type AiImportError, fromAiExchange, toAiExchange } from './aiExchange';
import type { TaskSet } from './tasks';

export const EXAM_FORMAT = 'leyonet-pruefung';
export const EXAM_FORMAT_VERSION = 1;
/** Grenzen fürs Einlesen: grösser ist keine Unterrichtsprüfung mehr. */
export const EXAM_EXCHANGE_LIMITS = { chars: 3_000_000, variants: 60, minutes: 600 } as const;
const VARIANT_ID = /^[A-Za-z0-9-]{1,12}$/;

/** Eine Variante im Austauschformat: wie eine einzelne KI-Aufgabe, dazu eine freie Kennung. */
export interface ExamExchangeVariant {
  id?: string;
  title?: string;
  description?: string;
  difficulty?: number;
  start: AiExchange['start'];
  goals: AiGoal[];
}

export interface ExamExchange {
  format: typeof EXAM_FORMAT;
  version: number;
  title: string;
  minutes?: number;
  grading?: boolean;
  variants: ExamExchangeVariant[];
}

export interface ParsedExamVariant {
  id: string;
  title: string;
  topology: Topology;
  tasks: TaskSet;
}

export type ExamExchangeResult =
  | { ok: true; title: string; minutes: number | null; grading: boolean; variants: ParsedExamVariant[] }
  | { ok: false; path: string; error?: AiImportError };

/** Varianten (Startnetz + Aufgabe) und Eckdaten ins Austauschformat einer ganzen Prüfung. */
export function toExamExchange(input: { title: string; minutes?: number | null; grading?: boolean; variants: { id?: string; title?: string; topology: Topology; tasks: TaskSet }[] }): ExamExchange {
  const grading = input.grading ?? input.variants.some((v) => v.tasks.grading);
  return {
    format: EXAM_FORMAT,
    version: EXAM_FORMAT_VERSION,
    title: input.title,
    ...(input.minutes ? { minutes: input.minutes } : {}),
    ...(grading ? { grading: true } : {}),
    variants: input.variants.map((v, i) => {
      // Die einzelne Aufgabe erzeugt der bewährte Weg; Format/Version/Titel kommen aus der Prüfung.
      const one = toAiExchange(v.topology, v.tasks);
      return {
        id: v.id && VARIANT_ID.test(v.id) ? v.id : String(i + 1).padStart(2, '0'),
        ...(v.title ?? one.title ? { title: v.title ?? one.title } : {}),
        ...(one.description ? { description: one.description } : {}),
        ...(one.difficulty ? { difficulty: one.difficulty } : {}),
        start: one.start,
        goals: one.goals,
      };
    }),
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Eine Prüfungsdatei lesen. Angenommen werden `leyonet-pruefung` (ganze Prüfung mit
 * mehreren Varianten) und `leyonet-ki-aufgabe` (eine Variante). Jede Variante wird über
 * `fromAiExchange` streng geprüft; der Pfad im Fehler nennt die Variante.
 */
export function fromExamExchange(text: string): ExamExchangeResult {
  if (text.length > EXAM_EXCHANGE_LIMITS.chars) return { ok: false, path: 'size' };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, path: 'json' };
  }
  if (!isObject(raw)) return { ok: false, path: 'json' };

  // Einzelne KI-Aufgabe: als Prüfung mit einer Variante annehmen.
  if (raw.format === AI_FORMAT) {
    const one = fromAiExchange(text);
    if (!one.ok) return one;
    return { ok: true, title: one.tasks.title, minutes: null, grading: !!one.tasks.grading, variants: [{ id: '01', title: one.tasks.title, topology: one.topology, tasks: one.tasks }] };
  }

  if (raw.format !== EXAM_FORMAT) return { ok: false, path: 'format' };
  if (raw.version !== EXAM_FORMAT_VERSION) return { ok: false, path: 'version' };
  const title = typeof raw.title === 'string' && raw.title.trim() && raw.title.length <= 120 ? raw.title.trim() : null;
  if (!title) return { ok: false, path: 'title' };
  const grading = raw.grading === true;
  let minutes: number | null = null;
  if (raw.minutes !== undefined) {
    if (typeof raw.minutes !== 'number' || !Number.isInteger(raw.minutes) || raw.minutes < 1 || raw.minutes > EXAM_EXCHANGE_LIMITS.minutes) return { ok: false, path: 'minutes' };
    minutes = raw.minutes;
  }
  const list = Array.isArray(raw.variants) ? raw.variants : null;
  if (!list || list.length === 0) return { ok: false, path: 'variants' };
  if (list.length > EXAM_EXCHANGE_LIMITS.variants) return { ok: false, path: 'variants', error: { code: 'aiLimit', params: { max: EXAM_EXCHANGE_LIMITS.variants } } };

  const variants: ParsedExamVariant[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < list.length; i++) {
    const v = list[i];
    if (!isObject(v)) return { ok: false, path: `variants[${i}]` };
    let id = typeof v.id === 'string' && VARIANT_ID.test(v.id) ? v.id : String(i + 1).padStart(2, '0');
    if (v.id !== undefined && !(typeof v.id === 'string' && VARIANT_ID.test(v.id))) return { ok: false, path: `variants[${i}].id` };
    if (seen.has(id)) return { ok: false, path: `variants[${i}].id`, error: { code: 'nameTaken', params: { name: id } } };
    seen.add(id);
    const vTitle = typeof v.title === 'string' && v.title.length <= 120 ? v.title.trim() : '';
    // Jede Variante als einzelne KI-Aufgabe prüfen (gleiche strenge Kontrolle wie beim KI-Import).
    const single = {
      format: AI_FORMAT,
      version: AI_FORMAT_VERSION,
      title: vTitle || title,
      ...(v.description !== undefined ? { description: v.description } : {}),
      ...(v.difficulty !== undefined ? { difficulty: v.difficulty } : {}),
      ...(grading ? { grading: true } : {}),
      start: v.start,
      goals: v.goals,
    };
    const res = fromAiExchange(JSON.stringify(single));
    if (!res.ok) return { ok: false, path: `variants[${i}].${res.path}`, ...(res.error ? { error: res.error } : {}) };
    variants.push({ id, title: res.tasks.title, topology: res.topology, tasks: res.tasks });
  }
  return { ok: true, title, minutes, grading, variants };
}
