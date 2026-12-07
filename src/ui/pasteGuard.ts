/**
 * Einfügen in Eingabefelder absichern.
 *
 * Der Safe Exam Browser (Windows, Zwischenablage «nur SEB») fängt das Einfügen ab und schreibt den
 * Text selbst ins Feld. Dabei gilt `maxlength` nicht und es kommt kein «input»-Ereignis: Formulare
 * merken die Änderung nicht, und ein zu langer Text (z.B. ein ganzer Absatz der Aufgabenstellung
 * in einem Bereichsnamen) blockiert das Feld. Nach jedem Einfügen darum kürzen und, falls der
 * Browser es nicht selbst getan hat, «input» und «change» nachreichen.
 */

type Field = HTMLInputElement | HTMLTextAreaElement;

const isField = (el: EventTarget | null): el is Field => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;

/** Text auf die erlaubte Länge kürzen; einzeilige Felder ohne Zeilenumbrüche. */
export function fitPasted(value: string, maxLength: number, multiline: boolean): string {
  const text = multiline ? value : value.replace(/\s*[\r\n]+\s*/g, ' ');
  return maxLength > 0 && text.length > maxLength ? text.slice(0, maxLength) : text;
}

/** Nach dem Einfügen prüfen (nach dem Browser und nach SEB); gibt die Aufräumfunktion zurück. */
export function installPasteGuard(target: Window = window): () => void {
  function onpaste(event: Event) {
    const field = event.target;
    if (!isField(field) || field.readOnly || field.disabled) return;
    const before = field.value;
    let sawInput = false;
    const oninput = () => (sawInput = true);
    field.addEventListener('input', oninput, { once: true });
    setTimeout(() => {
      field.removeEventListener('input', oninput);
      const fitted = fitPasted(field.value, field.maxLength, field instanceof HTMLTextAreaElement);
      const trimmed = fitted !== field.value;
      if (trimmed) field.value = fitted;
      if (field.value === before) return;
      if (!sawInput || trimmed) field.dispatchEvent(new Event('input', { bubbles: true }));
      // Ohne eigenes «input» hat der Browser die Änderung nicht registriert: «change» kommt sonst nie.
      if (!sawInput) field.dispatchEvent(new Event('change', { bubbles: true }));
    }, 0);
  }
  target.addEventListener('paste', onpaste, true);
  return () => target.removeEventListener('paste', onpaste, true);
}
