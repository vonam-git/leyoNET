/**
 * Einladung in eine Klasse: «https://app.leyonet.ch/?klasse=WXYZ-6789» öffnet den Dialog «Session»
 * mit eingetragenem Klassencode. Beigetreten wird erst mit «Beitreten» (der Link allein ändert nichts).
 */
export const INVITE_PARAM = 'klasse';

/** Nur Zeichen, die in einem Klassencode vorkommen (Buchstaben, Ziffern, Bindestrich), höchstens 14. */
const CLASS_CODE = /^[A-Za-z0-9-]{4,14}$/;

/** «?klasse=…» lesen und aus der Adresszeile entfernen (beim Neuladen nicht noch einmal). */
export function takeInvite(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = new URL(window.location.href);
    const code = url.searchParams.get(INVITE_PARAM);
    if (code === null) return null;
    url.searchParams.delete(INVITE_PARAM);
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    return CLASS_CODE.test(code) ? code.toUpperCase() : null;
  } catch {
    return null;
  }
}

/** Link und Einladungstext für eine Klasse (Admin-Konsole, zum Kopieren). */
export function inviteLink(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, '')}/?${INVITE_PARAM}=${encodeURIComponent(code)}`;
}

/**
 * Link zur Prüfung für die ganze Klasse (z.B. in Teams): «https://app.leyonet.ch/?pruefung» öffnet
 * «Prüfung beitreten». Der Platz-Code steht nie im Link, nur auf dem persönlichen Prüfungsblatt.
 */
export const EXAM_PARAM = 'pruefung';

/** «?pruefung» lesen und aus der Adresszeile entfernen. */
export function takeExamLink(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(EXAM_PARAM)) return false;
    url.searchParams.delete(EXAM_PARAM);
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    return true;
  } catch {
    return false;
  }
}

/** Link, der «Prüfung beitreten» öffnet. */
export function examLink(origin: string): string {
  return `${origin.replace(/\/+$/, '')}/?${EXAM_PARAM}`;
}

/**
 * Direktlink zu einer Übung aus dem Katalog, z.B. vom IPv6-Grundkurs auf leyonet.ch:
 * «https://app.leyonet.ch/?uebung=ipv6-gk-1» öffnet den Katalog und startet die Übung (mit der
 * üblichen Rückfrage, wenn schon ein Netz offen ist). Angenommen werden nur Kennungen aus dem
 * Katalog; der Link kann sonst nichts auslösen.
 */
export const EXERCISE_PARAM = 'uebung';

/** «?uebung=…» lesen und aus der Adresszeile entfernen; nur Kennungen, die `known` kennt. */
export function takeExerciseLink(known: (id: string) => boolean): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = new URL(window.location.href);
    const id = url.searchParams.get(EXERCISE_PARAM);
    if (id === null) return null;
    url.searchParams.delete(EXERCISE_PARAM);
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    return /^[a-z0-9-]{1,60}$/.test(id) && known(id) ? id : null;
  } catch {
    return null;
  }
}

/** Link, der eine Übung aus dem Katalog startet. */
export function exerciseLink(origin: string, id: string): string {
  return `${origin.replace(/\/+$/, '')}/?${EXERCISE_PARAM}=${encodeURIComponent(id)}`;
}
