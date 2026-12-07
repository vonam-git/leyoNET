/**
 * Entwürfe in Formularen mit dem gespeicherten Stand abgleichen, ohne angefangene Eingaben zu
 * verlieren.
 *
 * Jede Änderung am Gerät (Name, ein anderes Formular, ein anderer Reiter) liefert ein neues
 * Geräte-Objekt. Setzte ein Formular dann seinen ganzen Entwurf auf den gespeicherten Stand zurück,
 * verschwand, was gerade getippt, aber noch nicht gespeichert war (z.B. ein halbes Gateway oder ein
 * DHCP-Bereich, solange der Server noch keine Adresse hat). Darum übernimmt `DraftSync` nur Felder,
 * deren gespeicherter Wert sich seit dem letzten Abgleich geändert hat (eigenes Speichern,
 * Rückgängig, IP-Rechner); bei einem anderen Gerät gilt alles Gespeicherte.
 */

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * Feld für Feld (auch in Listen und verschachtelten Objekten): angefangene Eingabe behalten, solange
 * sich der gespeicherte Wert dieses Felds nicht geändert hat.
 */
export function mergeDraft<T>(draft: T, saved: T, previous: T | undefined): T {
  if (previous === undefined) return saved;
  if (Array.isArray(saved) && Array.isArray(draft) && Array.isArray(previous)) {
    return saved.map((value, k) => (k < draft.length && k < previous.length ? mergeDraft(draft[k], value, previous[k]) : value)) as T;
  }
  if (saved && typeof saved === 'object' && draft && typeof draft === 'object' && previous && typeof previous === 'object' && !Array.isArray(saved)) {
    const result = { ...saved } as Record<string, unknown>;
    const d = draft as Record<string, unknown>;
    const p = previous as Record<string, unknown>;
    for (const key of Object.keys(result)) if (key in d && key in p) result[key] = mergeDraft(d[key], result[key], p[key]);
    return result as T;
  }
  return same(saved, previous) ? draft : saved;
}

export class DraftSync<T> {
  #id: string | undefined;
  #previous: T | undefined;

  /**
   * Neuer Entwurf für Gerät `id`. `changed` ist wahr, wenn sich der gespeicherte Stand dieses
   * Formulars geändert hat oder ein anderes Gerät gewählt ist (dann alte Fehlermeldungen löschen).
   */
  sync(id: string, draft: T, saved: T): { draft: T; changed: boolean } {
    const fresh = id !== this.#id;
    const changed = fresh || !same(saved, this.#previous);
    const next = mergeDraft(draft, saved, fresh ? undefined : this.#previous);
    this.#id = id;
    this.#previous = saved;
    return { draft: next, changed };
  }
}
