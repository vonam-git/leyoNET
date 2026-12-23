// Vereinfachte Public-Key-Infrastruktur (PKI) für den Unterricht: Zertifikate (RFC 5280) ohne echte
// Schlüssel oder Signaturen. Ein Zertifikat bindet einen Namen an eine ausstellende CA und eine
// Gültigkeit; die Prüfung folgt der Kette bis zu einer vertrauten Wurzel. Der Widerruf (revoked) wird
// nicht hier, sondern über OCSP (sim/pki.ts, Abfrage an die CA über das Netz) geklärt.

import type { Certificate } from './types';

/** Standard-«heute», wenn das Projekt kein eigenes Datum gesetzt hat. */
export const DEFAULT_PKI_DATE = '2025-01-01';

/** Prüft ein Datum im Format JJJJ-MM-TT (grob, mit gültigem Kalendertag). */
export function isValidDate(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Tag «heute» + n Tage als JJJJ-MM-TT (für die Gültigkeit beim Ausstellen). */
export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

/** Selbstsigniertes Wurzelzertifikat einer CA mit Namen `name`, 10 Jahre gültig ab `today`. */
export function makeRoot(name: string, today: string, serial = '1'): Certificate {
  return { subject: name, issuer: name, serial, notBefore: today, notAfter: addDays(today, 3650), ca: true };
}

/** Von einer CA ausgestelltes Zertifikat für `subject`, `validDays` Tage gültig ab `today`. */
export function issue(caName: string, subject: string, serial: string, today: string, validDays: number, ocsp?: string): Certificate {
  return { subject, issuer: caName, serial, notBefore: today, notAfter: addDays(today, validDays), ...(ocsp ? { ocsp } : {}) };
}

/** Gültigkeit eines Zertifikats bezogen auf das simulierte Datum (ohne Widerruf). */
export function dateStatus(cert: Certificate, today: string): 'valid' | 'notYet' | 'expired' {
  if (today < cert.notBefore) return 'notYet';
  if (today > cert.notAfter) return 'expired';
  return 'valid';
}

/** Passt der Name des Zertifikats zum verlangten Host? Platzhalter «*.domain» deckt eine Ebene ab (RFC 6125). */
export function nameMatches(subject: string, host: string): boolean {
  const s = subject.toLowerCase();
  const h = host.toLowerCase();
  if (s === h) return true;
  if (s.startsWith('*.')) {
    const rest = s.slice(2);
    const dot = h.indexOf('.');
    return dot > 0 && h.slice(dot + 1) === rest;
  }
  return false;
}

export type ChainVerdict = 'ok' | 'untrusted' | 'expired' | 'notYet' | 'nameMismatch' | 'issuerUnknown';

export type PresentedVerdict = 'ok' | 'untrusted' | 'expired' | 'notYet' | 'nameMismatch';

/**
 * Prüfung eines vom Server vorgezeigten Zertifikats durch einen Client (Browser), ohne Widerruf
 * (der kommt danach über OCSP). Vertraut wird nach dem **Namen** der ausstellenden CA im Trust Store –
 * echte Browser prüfen hier die Signatur gegen den gespeicherten Wurzelschlüssel.
 */
export function verifyPresented(cert: Certificate, host: string | null, today: string, trusted: readonly string[]): PresentedVerdict {
  // host === null: Verbindung per IP (z.B. DoT), die Namensprüfung entfällt – Vertrauen/Gültigkeit bleiben.
  if (host !== null && !nameMatches(cert.subject, host)) return 'nameMismatch';
  const status = dateStatus(cert, today);
  if (status !== 'valid') return status;
  if (!trusted.includes(cert.issuer)) return 'untrusted';
  return 'ok';
}

/**
 * Statische Prüfung der Zertifikatskette (ohne Widerruf, der kommt über OCSP):
 * - der Name muss zum Host passen,
 * - das Zertifikat muss zeitlich gültig sein,
 * - der Aussteller muss als CA existieren (rootIssuer = Wurzelzertifikat der ausstellenden CA),
 * - diese CA muss im Trust Store des Clients stehen.
 */
export function verifyChain(
  cert: Certificate,
  host: string,
  today: string,
  rootOfIssuer: Certificate | undefined,
  trusted: readonly string[],
): ChainVerdict {
  if (!nameMatches(cert.subject, host)) return 'nameMismatch';
  const status = dateStatus(cert, today);
  if (status !== 'valid') return status;
  if (!rootOfIssuer || !rootOfIssuer.ca) return 'issuerUnknown';
  if (dateStatus(rootOfIssuer, today) !== 'valid') return 'expired';
  if (!trusted.includes(cert.issuer)) return 'untrusted';
  return 'ok';
}
