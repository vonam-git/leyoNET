/**
 * Übergabe an die Auswertung: Die Admin-Konsole legt die Abgaben einer
 * Server-Prüfung (samt Schlüssel) hier ab und öffnet den Auswertungsdialog,
 * der sie sofort automatisch auswertet. Nur im Arbeitsspeicher.
 */
import type { ParsedBundle } from '../../core';
import type { LearnerReport } from '../reviewDiff';

export interface ReviewInput {
  title: string;
  key: string | null;
  files: { name: string; text: string }[];
  /** Ganze Sammeldatei bzw. Sicherung: Korrektur übernehmen und mit Ergebnissen wieder sichern. */
  bundle?: ParsedBundle;
  /** Abgabe eines Platzes ansehen und simulieren (Admin-Konsole, nur lesen); false, wenn nicht möglich. */
  inspect?: (seat: string) => boolean;
  /** Resultate für die Lernenden freigeben (Server-Prüfung): sie sehen sie mit ihrem Platz-Code. */
  release?: ResultRelease;
}

export interface ResultRelease {
  /** Bereits freigegebene Plätze (aller Gruppen). */
  count: number;
  /** Berichte senden; gibt die neue Zahl freigegebener Plätze zurück, bei Fehler null. */
  send: (results: { seat: string; report: LearnerReport }[]) => Promise<number | null>;
  /** Freigabe zurückziehen (alle Plätze); true bei Erfolg. */
  withdraw: () => Promise<boolean>;
}

export const reviewInbox: { value: ReviewInput | null } = { value: null };
