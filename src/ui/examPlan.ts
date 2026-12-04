/**
 * Ablauf einer Server-Prüfung (Admin-Konsole): gemeinsamer Start durch die Lehrperson oder
 * Zeitfenster (die Lernenden beginnen, wann sie wollen), Gruppen (z.B. Klassen) mit Platzzahl
 * und Zeitfaktor (z.B. ×1.5 für Fachleute ICT). Hier nur Formularwerte und ihre Prüfung;
 * die Regeln setzt der Server durch (server/app.cjs).
 */

export type ExamMode = "together" | "window";

export interface GroupDraft {
  name: string;
  seats: number;
  factor: number;
}

export interface ExamPlan {
  mode: ExamMode;
  /** Zeitfenster als Wert eines Feldes «datetime-local» (Ortszeit), z.B. «2026-12-07T08:00». */
  opensAt: string;
  closesAt: string;
  /** Leer: eine Gruppe mit der Platzzahl des Formulars (wie bisher). */
  groups: GroupDraft[];
}

export const MAX_SEATS = 200;
export const MAX_GROUPS = 12;
export const MIN_FACTOR = 1;
export const MAX_FACTOR = 3;
export const MAX_WINDOW_DAYS = 60;
/** Häufige Zeitfaktoren zur Auswahl (frei eingeben geht auch). */
export const FACTORS = [1, 1.25, 1.5, 2] as const;

const pad = (n: number) => String(n).padStart(2, "0");

/** Zeitpunkt (ms) → Wert für ein Feld «datetime-local» in Ortszeit. */
export function toLocalInput(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Wert eines Feldes «datetime-local» → Zeitpunkt (ms); ungültig: null. */
export function fromLocalInput(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const d = new Date(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4]),
    Number(m[5]),
  );
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

/** Vorgabe: gemeinsamer Start, Zeitfenster ab der nächsten vollen Stunde für eine Woche. */
export function defaultPlan(now = Date.now()): ExamPlan {
  const start = new Date(now);
  start.setMinutes(0, 0, 0);
  start.setHours(start.getHours() + 1);
  return {
    mode: "together",
    opensAt: toLocalInput(start.getTime()),
    closesAt: toLocalInput(start.getTime() + 7 * 86_400_000),
    groups: [],
  };
}

/** Vorschlag für eine weitere Gruppe: gleich viele Plätze wie die letzte, Name fortgezählt. */
export function nextGroup(
  groups: readonly GroupDraft[],
  name: (n: number) => string,
  seats = 25,
): GroupDraft {
  const last = groups[groups.length - 1];
  return {
    name: name(groups.length + 1),
    seats: last?.seats ?? seats,
    factor: 1,
  };
}

export const validFactor = (f: number) =>
  Number.isFinite(f) && f >= MIN_FACTOR && f <= MAX_FACTOR;
const whole = (v: number, min: number, max: number) =>
  Number.isInteger(v) && v >= min && v <= max;

/** Plätze insgesamt: Summe der Gruppen bzw. die Zahl des Formulars. */
export function totalSeats(plan: ExamPlan, seats: number): number {
  return plan.groups.length
    ? plan.groups.reduce(
        (n, g) => n + (Number.isFinite(g.seats) ? g.seats : 0),
        0,
      )
    : seats;
}

/** Arbeitszeit in Minuten mit Faktor und Minuten Nachteilsausgleich (wie der Server rechnet). */
export function workMinutes(minutes: number, factor = 1, extra = 0): number {
  return minutes ? Math.round(minutes * factor) + extra : 0;
}

/** Erstes Problem im Formular (Schlüssel für admin.plan.missing.*), sonst null. */
export function planProblem(
  plan: ExamPlan,
  seats: number,
  minutes: number,
  now = Date.now(),
): string | null {
  if (plan.mode === "together" && !whole(minutes, 1, 600)) return "minutes";
  if (plan.mode === "window" && !whole(minutes, 0, 600)) return "minutes";
  if (plan.groups.length > MAX_GROUPS) return "groups";
  for (const g of plan.groups) {
    if (!g.name.trim()) return "groupName";
    if (!whole(g.seats, 1, MAX_SEATS)) return "seats";
    if (!validFactor(g.factor)) return "factor";
  }
  const total = totalSeats(plan, seats);
  if (!whole(total, 1, MAX_SEATS)) return "seats";
  if (plan.mode === "window") {
    const open = fromLocalInput(plan.opensAt);
    const close = fromLocalInput(plan.closesAt);
    if (open === null || close === null || close <= open) return "window";
    if (close > now + MAX_WINDOW_DAYS * 86_400_000) return "windowLong";
  }
  return null;
}

/** Felder für POST admin/exams (ergänzt label, learner, key, minutes …). */
export function planBody(
  plan: ExamPlan,
  seats: number,
): Record<string, unknown> {
  return {
    mode: plan.mode,
    ...(plan.mode === "window"
      ? {
          opensAt: fromLocalInput(plan.opensAt),
          closesAt: fromLocalInput(plan.closesAt),
        }
      : {}),
    ...(plan.groups.length
      ? {
          groups: plan.groups.map((g) => ({
            name: g.name.trim(),
            seats: g.seats,
            factor: g.factor,
          })),
        }
      : { seats }),
  };
}

/** Faktor lesbar: «×1.5»; 1 ergibt einen leeren Text. */
export function factorLabel(f: number | null | undefined): string {
  return f && f !== 1 ? `×${String(f)}` : "";
}

/** Fehlercodes des Servers mit eigenem Text (admin.exams.error.<code>). */
export const EXAM_ERRORS = [
  "notAnExam",
  "labelRequired",
  "badSeats",
  "badMinutes",
  "keyMismatch",
  "alreadyStarted",
  "notStarted",
  "unknownExam",
  "tooLarge",
  "examEnded",
  "timeOver",
  "notSubmitted",
  "badUnlockPolicy",
  "sebOff",
  "quotaExceeded",
  "badWindow",
  "badGroups",
  "badFactor",
  "seatsInUse",
  "lastGroup",
  "windowMode",
  "unknownGroup",
  "notFound",
] as const;

/**
 * Text zu einem Fehler der Prüfungsverwaltung. «notFound»: Der Server kennt die Adresse nicht,
 * meist läuft nach einem Update noch der alte Server (Node.js-App nicht neu gestartet).
 * Unbekannte Codes erscheinen mit dem Code, damit sich der Fehler finden lässt.
 */
export function examErrorText(
  error: unknown,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  const code = (error as { code?: string } | null)?.code ?? "";
  if ((EXAM_ERRORS as readonly string[]).includes(code))
    return t(`admin.exams.error.${code}`);
  const safe = /^[A-Za-z0-9_-]{1,40}$/.test(code) ? code : "";
  return safe
    ? t("admin.exams.error.otherCode", { code: safe })
    : t("admin.exams.error.other");
}
