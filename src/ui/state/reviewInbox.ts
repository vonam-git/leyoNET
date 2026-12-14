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
  /** Nach «Im Simulator ansehen» (Abgabe aus Sicherung/Archiv): zur Zeichenfläche wechseln (Admin-Konsole). */
  onopened?: () => void;
  /** Server-Prüfung: Nachkorrektur je Platz laufend auf dem Server ablegen (leer = löschen); false bei Fehler. */
  saveCorrections?: (bySeat: Record<string, import('../../core').Correction>) => Promise<boolean>;
  /** Abgabe eines Platzes ansehen und simulieren (Admin-Konsole, nur lesen); false, wenn nicht möglich. */
  inspect?: (seat: string) => boolean;
  /** Resultate für die Lernenden freigeben (Server-Prüfung): sie sehen sie mit ihrem Platz-Code. */
  release?: ResultRelease;
}

export interface ResultRelease {
  /** Bereits freigegebene Plätze (aller Gruppen). */
  released: string[];
  /** Können noch Lernende die Prüfung starten (z.B. Nachprüfung)? Dann warnt die Freigabe. */
  pending: boolean;
  /** Berichte senden; gibt die freigegebenen Plätze zurück, bei Fehler null. */
  send: (results: { seat: string; report: LearnerReport }[]) => Promise<string[] | null>;
  /** Freigabe für diese Plätze zurückziehen; gibt die übrigen freigegebenen zurück, bei Fehler null. */
  withdraw: (seats: string[]) => Promise<string[] | null>;
}

export const reviewInbox: { value: ReviewInput | null } = { value: null };
