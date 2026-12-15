/**
 * Prüfung direkt in der Admin-Konsole erstellen (Cockpit): Vorlagen «Aufbauen (M117)» und
 * «Fehlersuche». Ergebnis sind Prüfungsdatei (Lernende, ohne Prüfbausteine) und Schlüssel,
 * so wie sie der Prüfungsgenerator als Dateien speichert. Läuft im Browser der Lehrperson.
 */
import { FAULT_KINDS, MAX_EXAM_VARIANTS, emptyTopology, randomExamId, serializeExamKey, serializeProject, type ExamBuildVariant, type FaultKind } from '../core';
import { t } from '../i18n';
import { buildExamSolution, buildExamTasks, randomExam, type ExamSeed } from './exam';
import { levelFor, type ProfileLevel } from './features';
import { faultVariants, prepareExam } from './examFiles';

export type CockpitTemplate = 'build' | 'faults';

/** Fehlerarten, die im Firmennetz der M117-Prüfung vorkommen (ohne VLAN und dynamisches Routing). */
export const COCKPIT_FAULT_KINDS: readonly FaultKind[] = FAULT_KINDS.filter((k) => !['accessVlan', 'trunkVlan', 'routing'].includes(k));

export interface CockpitInput {
  template: CockpitTemplate;
  title: string;
  seats: number;
  minutes: number;
  code: string;
  /** Zahl (wiederholbar) oder 128 Bit echter Zufall (siehe ExamSeed). */
  seed: ExamSeed;
  /** Fehlersuche: Fehler pro Platz, erlaubte Arten, Ziele ohne Hinweis auf den Fehler. */
  count?: number;
  kinds?: readonly FaultKind[];
  hideHints?: boolean;
  /** Alle dieselbe Aufgabe (eine Variante) statt je Platz eine eigene. */
  same?: boolean;
}

export type CockpitResult = { ok: true; learner: unknown; key: unknown; variants: ExamBuildVariant[]; profile: ProfileLevel } | { ok: false; error: 'fewFaults'; found: number; wanted: number };

const seatId = (i: number) => String(i + 1).padStart(2, '0');

/** Startwert der Variante i: bei einer Zahl wie bisher, bei 128 Bit mit i im ersten Wort gemischt. */
function variantSeed(seed: ExamSeed, i: number): ExamSeed {
  if (typeof seed === 'number') return (seed + i * 104_729) % 1e9;
  return [(seed[0]! ^ Math.imul(i + 1, 0x9e3779b9)) >>> 0, ...seed.slice(1)];
}
const specSeed = (seed: ExamSeed): ExamSeed => (typeof seed === 'number' ? seed % 1e9 : seed);
/** Startwert für die Fehler (32 Bit genügen: ohne das fehlerfreie Netz verraten sie nichts). */
const faultSeed = (seed: ExamSeed) => (typeof seed === 'number' ? seed : (seed[1] ?? 0) >>> 0);

/**
 * Anzahl Varianten: je Platz eine, höchstens MAX_EXAM_VARIANTS (60). Bei mehr Plätzen (z.B. drei
 * Klassen zu 25) verteilt der Server die Varianten reihum über alle Plätze; innerhalb einer Gruppe
 * bis 60 Plätze hat so jeder Platz eine andere.
 */
export const variantCount = (seats: number) => Math.max(1, Math.min(seats, MAX_EXAM_VARIANTS));

export function cockpitVariants(input: CockpitInput): { variants: ExamBuildVariant[]; description: string; short?: { found: number; wanted: number } } {
  const n = input.same ? 1 : variantCount(input.seats);
  if (input.template === 'build') {
    const variants = Array.from({ length: n }, (_, i) => {
      const spec = randomExam(variantSeed(input.seed, i), seatId(i));
      return { id: seatId(i), tasks: buildExamTasks(spec), topology: emptyTopology() };
    });
    return { variants, description: t('exam.chooseSeatText') };
  }
  // Ein fertiges Firmennetz, darin je Platz andere Fehler (Startwert pro Platz).
  const count = input.count ?? 5;
  const description = t('admin.build.faultsDescription', { n: count });
  const spec = randomExam(specSeed(input.seed), '1');
  const base = { title: input.title, description, goals: [], grading: true };
  let variants = faultVariants(buildExamSolution(spec), base, { seats: n, count, seed: faultSeed(input.seed), kinds: input.kinds ?? COCKPIT_FAULT_KINDS });
  const short = variants.find((v) => (v.notes?.length ?? 0) < count);
  if (input.hideHints) {
    variants = variants.map((v) => ({ ...v, tasks: { ...v.tasks, goals: v.tasks.goals.map((g, k) => ({ ...g, text: t('fault.goal.generic', { n: k + 1, total: v.tasks.goals.length }) })) } }));
  }
  return { variants, description, ...(short ? { short: { found: short.notes?.length ?? 0, wanted: count } } : {}) };
}

/**
 * Passendes Funktionsprofil: das kleinste, mit dem sich die Musterlösung bauen lässt (alle
 * Varianten haben denselben Aufbau, darum genügt eine).
 */
export function cockpitProfile(input: Pick<CockpitInput, 'seed'>): ProfileLevel {
  return levelFor(buildExamSolution(randomExam(specSeed(input.seed), '1')));
}

/** Prüfungsdatei und Schlüssel als Objekte (wie die gespeicherten Dateien), bereit für den Server. */
export async function cockpitExam(input: CockpitInput): Promise<CockpitResult> {
  const { variants, description, short } = cockpitVariants(input);
  if (short) return { ok: false, error: 'fewFaults', ...short };
  const built = await prepareExam({ id: randomExamId(), title: input.title, description, minutes: input.minutes, code: input.code, variants });
  return { ok: true, learner: JSON.parse(serializeProject(built.learner.topology, built.learner.tasks)), key: JSON.parse(serializeExamKey(built.key)), variants, profile: cockpitProfile(input) };
}
