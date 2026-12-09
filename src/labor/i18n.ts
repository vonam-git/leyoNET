/**
 * Übersetzung für das Labor auf leyonet.ch: dieselben Texte wie die App (src/i18n), aber ohne
 * Svelte und ohne Speicher. Die Sprache folgt der Seite (<html lang>). Beim Bauen ersetzt
 * vite.labor.config.ts den Import von src/i18n durch diese Datei und kürzt die Sprachdateien auf
 * die Bereiche, die das Labor braucht (LABOR_KEYS in vite.labor.config.ts).
 */
import de from '../i18n/de.json';
import en from '../i18n/en.json';

type Params = Record<string, string | number>;

const dictionaries = { de, en } as Record<string, Record<string, string>>;
let current: 'de' | 'en' = 'de';

export function setLanguage(lang: string) {
  current = lang.toLowerCase().startsWith('en') ? 'en' : 'de';
}

export function language(): 'de' | 'en' {
  return current;
}

export function t(key: string, params?: Params): string {
  const text = dictionaries[current]?.[key] ?? (de as Record<string, string>)[key] ?? key;
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
}
