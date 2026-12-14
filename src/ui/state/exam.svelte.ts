import { checkCode, type TaskSet } from '../../core';
import type { ProfileLevel } from '../features';
import { ui } from './ui.svelte';

/**
 * Prüfungsmodus: Sobald eine Prüfungsdatei geöffnet ist, sperrt leyoNET
 * Katalog, Demos, Aufgabeneditor, Prüfungsgenerator, Auswertung, Funktionsumfang,
 * «Neu» und das Öffnen anderer Dateien. Der Modus bleibt über ein Neuladen
 * hinaus bestehen (Browser-Speicher) und endet nur mit dem Code der Lehrperson.
 *
 * Das ist eine Hürde für den Unterricht, kein Schutz gegen Absicht: Wer die
 * Browserdaten löscht oder eine andere Kopie von leyoNET nutzt, umgeht ihn.
 * Darum gehören Prüfungsrechner bzw. ein abgesicherter Browser dazu (docs/pruefungen.md).
 */
export interface ActiveExam {
  id: string;
  title: string;
  variant?: string;
  /** Prüfwert des Codes zum Beenden; fehlt = ohne Code beendbar. */
  unlock?: string;
  minutes?: number;
  /** Beginn (ms seit 1970). */
  started: number;
  /** Funktionsprofil der Prüfung (1–5), von der Lehrperson gewählt; fehlt = eigenes Profil. */
  profile?: ProfileLevel;
  /** Prüfung über den Server (Webversion): Platz-Code, Ende des Platzes, Zustand. */
  server?: { seatCode: string; until: number | null; offset: number; state: SeatStatus['state']; submitted?: number | null; sebQuit?: boolean; unlock?: SeatStatus['unlock'] };
}

/** Zustand eines Prüfungsplatzes laut Server. */
export interface SeatStatus {
  /** ready: Gruppe freigegeben, die Person startet selbst («Prüfung starten»). */
  state: 'waiting' | 'ready' | 'open' | 'closed';
  until: number | null;
  /** Arbeitszeit des Platzes in Minuten (Anzeige vor dem Start; 0 = ohne Grenze). */
  minutes?: number;
  /** Abgegeben um (ms seit 1970), sonst fehlt der Wert bzw. null. */
  submitted?: number | null;
  /** Server-Zeit, um die Uhr abzugleichen. */
  now: number;
  title: string;
  seat: string;
  /** Zeitfenster: öffnet bzw. schliesst um (ms seit 1970); die Arbeitszeit beginnt beim Beitreten. Freigegebene Gruppe: starten bis. */
  opensAt?: number;
  closesAt?: number;
  /** SEB-Datei mit Beenden-Link: nach der Abgabe «Safe Exam Browser beenden» zeigen. */
  sebQuit?: boolean;
  /** Funktionsprofil während der Prüfung (1–5). */
  profile?: number;
  /** Code zum Beenden: noch erlaubte Versuche; gesperrt bis (0 = nicht gesperrt, -1 = bis zur Freigabe). */
  unlock?: { left: number; lockedUntil: number };
}

/** Funktionsprofil aus dem Server-Stand (nur 1–5). */
const profileOf = (status: SeatStatus): { profile?: ProfileLevel } =>
  Number.isInteger(status.profile) && status.profile! >= 1 && status.profile! <= 5 ? { profile: status.profile as ProfileLevel } : {};

/** Teil des Server-Stands, den der Prüfungsmodus sich merkt. */
const serverPart = (status: SeatStatus) => ({
  until: status.until,
  offset: status.now - Date.now(),
  state: status.state,
  submitted: status.submitted ?? null,
  ...(status.sebQuit ? { sebQuit: true } : {}),
  ...(status.unlock ? { unlock: status.unlock } : {}),
});

const KEY = 'netzwerk-simulator.exam';

/** Gesperrte Dialoge und Befehle während einer Prüfung. */
export const EXAM_BLOCKED_DIALOGS = new Set(['examJoin', 'catalog', 'demos', 'taskEditor', 'exam', 'examExport', 'examAi', 'review', 'features', 'admin', 'session']);
export const EXAM_BLOCKED_COMMANDS = new Set([
  'file.new',
  'help.support',
  'file.demos',
  'file.session',
  'file.examJoin',
  'tool.catalog',
  'tool.drill',
  'tool.incidentDrill',
  'tool.taskEditor',
  'tool.exam',
  'tool.examExport',
  'tool.examAi',
  'tool.review',
  'tool.features',
  'tool.loadFeatures',
  'tool.admin',
]);

function load(): ActiveExam | null {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<ActiveExam>;
    return typeof v.id === 'string' && typeof v.title === 'string' && typeof v.started === 'number' ? (v as ActiveExam) : null;
  } catch {
    return null;
  }
}

class ExamMode {
  active = $state<ActiveExam | null>(load());
  /** Für die Zeitanzeige, einmal pro Sekunde erneuert. */
  now = $state(Date.now());

  constructor() {
    ui.examLevel = this.active?.profile ?? null;
    if (typeof window !== 'undefined') setInterval(() => (this.now = Date.now()), 1000);
  }

  #store(value: ActiveExam | null) {
    this.active = value;
    ui.examLevel = value?.profile ?? null;
    try {
      if (value) localStorage.setItem(KEY, JSON.stringify(value));
      else localStorage.removeItem(KEY);
    } catch {
      // Ohne Browser-Speicher gilt der Modus bis zum Neuladen.
    }
  }

  /** Prüfung beginnen bzw. fortsetzen (Datei mit gewählter Variante). */
  enter(tasks: TaskSet) {
    const exam = tasks.exam;
    if (!exam || exam.variants) return;
    if (this.active?.id === exam.id) return;
    this.#store({
      id: exam.id,
      title: tasks.title,
      ...(exam.variant ? { variant: exam.variant } : {}),
      ...(exam.unlock ? { unlock: exam.unlock } : {}),
      ...(exam.minutes ? { minutes: exam.minutes } : {}),
      started: Date.now(),
    });
  }

  /** Prüfung über den Server beginnen bzw. fortsetzen. */
  enterServer(tasks: TaskSet, seatCode: string, status: SeatStatus) {
    const exam = tasks.exam;
    if (!exam) return;
    this.#store({
      id: exam.id,
      title: tasks.title,
      variant: status.seat,
      ...(exam.unlock ? { unlock: exam.unlock } : {}),
      started: this.active?.id === exam.id ? this.active.started : Date.now(),
      ...profileOf(status),
      server: { seatCode, ...serverPart(status) },
    });
  }

  /** Neuer Stand vom Server: Verlängerung (Nachteilsausgleich), Ende. */
  updateServer(status: SeatStatus) {
    const a = this.active;
    if (!a?.server) return;
    // Profil kann die Lehrperson nachträglich ändern: immer den Stand des Servers übernehmen.
    const { profile: _p, ...rest } = a;
    this.#store({ ...rest, ...profileOf(status), server: { seatCode: a.server.seatCode, ...serverPart(status) } });
  }

  /** Nach der Abgabe (Server meldet «abgegeben») ohne Code verlassen. */
  leaveClosed() {
    if (this.active?.server?.state === 'closed') this.#store(null);
  }

  /** Darf diese Datei während der Prüfung geöffnet werden? Nur dieselbe Prüfung. */
  allows(tasks: TaskSet | undefined): boolean {
    return !this.active || tasks?.exam?.id === this.active.id;
  }

  blocksDialog(name: string): boolean {
    return !!this.active && EXAM_BLOCKED_DIALOGS.has(name);
  }

  /**
   * Mit dem Code der Lehrperson beenden; true = beendet. Bei einer Prüfung über den Server prüft
   * der Server den Code (`verify`), mit begrenzten Versuchen pro Platz.
   */
  async end(code: string, verify?: (code: string) => Promise<boolean>): Promise<boolean> {
    const active = this.active;
    if (!active) return true;
    if (active.server) {
      // Prüfung über den Server: Nur der Server kennt den Prüfwert des Codes.
      if (!verify || !(await verify(code))) return false;
    } else if (active.unlock && !(await checkCode(code, active.unlock))) return false;
    this.#store(null);
    return true;
  }

  /** Verbleibende bzw. vergangene Zeit in Minuten:Sekunden. */
  get clock(): { text: string; over: boolean } {
    const a = this.active;
    if (!a) return { text: '', over: false };
    const elapsed = Math.max(0, Math.floor((this.now - a.started) / 1000));
    const serverLeft = a.server?.until ? Math.floor((a.server.until - (this.now + a.server.offset)) / 1000) : null;
    const left = serverLeft ?? (a.minutes ? a.minutes * 60 - elapsed : null);
    const s = Math.abs(left ?? elapsed);
    const text = `${left !== null && left < 0 ? '+' : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    return { text, over: left !== null && left < 0 };
  }
}

export const examMode = new ExamMode();
