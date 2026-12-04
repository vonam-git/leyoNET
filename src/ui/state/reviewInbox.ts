/**
 * Übergabe an die Auswertung: Die Admin-Konsole legt die Abgaben einer
 * Server-Prüfung (samt Schlüssel) hier ab und öffnet den Auswertungsdialog,
 * der sie sofort automatisch auswertet. Nur im Arbeitsspeicher.
 */
import type { ParsedBundle } from '../../core';

export interface ReviewInput {
  title: string;
  key: string | null;
  files: { name: string; text: string }[];
  /** Ganze Sammeldatei bzw. Sicherung: Korrektur übernehmen und mit Ergebnissen wieder sichern. */
  bundle?: ParsedBundle;
  /** Abgabe eines Platzes ansehen und simulieren (Admin-Konsole, nur lesen); false, wenn nicht möglich. */
  inspect?: (seat: string) => boolean;
}

export const reviewInbox: { value: ReviewInput | null } = { value: null };
