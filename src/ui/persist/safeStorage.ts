/**
 * Sicherer Zugriff auf localStorage/sessionStorage.
 *
 * In einem iframe ohne `allow-same-origin` (Sandbox mit Ursprung «null») wirft schon der
 * Zugriff auf `window.localStorage` einen `SecurityError`; dasselbe in manchen Browsern im
 * privaten Fenster oder mit gesperrten Website-Daten. Ohne Vorsorge stürzt leyoNET dann
 * beim Start ab, weil mehrere Module den Speicher bereits beim Import lesen.
 *
 * `installStorageFallback()` prüft beide Speicher einmal und ersetzt einen nicht benutzbaren
 * durch einen Ersatz im Arbeitsspeicher (eine `Map` hinter der normalen Storage-Schnittstelle).
 * Danach funktioniert jeder bestehende `localStorage`/`sessionStorage`-Zugriff unverändert –
 * nur eben flüchtig, bis die Seite neu geladen wird.
 *
 * Der Rückfall wird **als Seiteneffekt schon beim Import dieses Moduls** eingerichtet (am Ende
 * der Datei). `src/main.ts` importiert dieses Modul als allererstes, damit der Ersatz steht,
 * bevor andere Module (z.B. `i18n/locale`, `state/progress`) den Speicher beim Import lesen.
 */

/** Ein vollständiger Storage-Ersatz im Arbeitsspeicher. */
export function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(String(key), String(value));
    },
  };
}

/** Lässt sich der Speicher lesen und beschreiben, ohne zu werfen? */
function usable(win: Window & typeof globalThis, name: 'localStorage' | 'sessionStorage'): boolean {
  try {
    const store = win[name];
    if (!store) return false;
    const probe = '__leyonet_probe__';
    store.setItem(probe, '1');
    store.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

/**
 * Prüft localStorage und sessionStorage und ersetzt einen unbenutzbaren durch einen
 * Arbeitsspeicher-Ersatz. Mehrfach aufrufbar. `win` ist nur für Tests gedacht.
 */
export function installStorageFallback(win: (Window & typeof globalThis) | undefined = typeof window === 'undefined' ? undefined : window): void {
  if (!win) return;
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    if (usable(win, name)) continue;
    try {
      Object.defineProperty(win, name, { value: createMemoryStorage(), configurable: true });
    } catch {
      // Lässt sich die Eigenschaft nicht ersetzen, läuft leyoNET ohne Zwischenspeicher weiter,
      // sofern die einzelnen Zugriffe selbst abgesichert sind.
    }
  }
}

// Seiteneffekt: beim Import sofort absichern (nur im Browser).
installStorageFallback();
