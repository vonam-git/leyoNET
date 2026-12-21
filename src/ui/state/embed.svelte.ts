import { parseProject, serializeProject } from '../../core';
import { LOCALES, setLocale, t, type Locale } from '../../i18n';
import { PROFILE_LEVELS, type ProfileLevel } from '../features';
import { editor } from './editor.svelte';
import { ui } from './ui.svelte';

/**
 * Einbett-Modus («?einbetten»): leyoNET läuft in einem <iframe> einer fremden Seite
 * (Lernplattform, Schul-Website, externe Prüfung). Die nutzende Person arbeitet wie
 * gewohnt; nur gespeichert wird nicht im Browser, sondern per postMessage an die
 * Gastgeber-Seite gereicht (iframe-Speicher ist in modernen Browsern pro Seite getrennt
 * und nicht verlässlich). Alles ist über die Adresse steuerbar:
 *
 *   https://embedded.leyonet.ch/?einbetten&profil=3&bearbeiten=1&speichern=1&sprache=de
 *
 * - profil     Funktionsprofil 1–5 (Vorgabe: 2)
 * - bearbeiten 1 = darf das Netz ändern (Vorgabe), 0 = nur ansehen
 * - speichern  1 = Stand wird an die Gastgeber-Seite gemeldet (Vorgabe), 0 = nichts
 * - sprache    de oder en (ohne Angabe: Browsersprache)
 *
 * Schnittstelle zur Gastgeber-Seite (window.postMessage). Jede Nachricht trägt den
 * Schlüssel «leyonet» mit der Aktion:
 *   leyoNET → Gastgeber:  { leyonet: 'bereit', version }        beim Start
 *                         { leyonet: 'projekt', projekt }       bei jeder Änderung (projekt = JSON-Text)
 *   Gastgeber → leyoNET:  { leyonet: 'laden',  projekt }        Netz vorgeben (projekt = JSON-Text oder Objekt)
 *                         { leyonet: 'anfordern' }              aktuellen Stand sofort schicken
 *
 * Datenschutz/Herkunft: Es geht nur das vom Nutzer gebaute Netz (keine Personendaten,
 * keine Cookies). Das Einbetten ist an keine Origin gebunden – der Rahmenschutz des
 * Prüfungsservers bleibt getrennt, weil die Einbett-Variante statisch ausgeliefert wird.
 */
export interface EmbedOptions {
  profile: ProfileLevel;
  edit: boolean;
  save: boolean;
  /** Schlanke Oberfläche für Prüfungen (`?schlank=1`): Menüs, Datei-Befehle usw. ausgeblendet/gesperrt. */
  lean: boolean;
  locale?: Locale;
}

const DEFAULT_PROFILE: ProfileLevel = 2;

/** Ein «0/1/ja/nein/true/false»-Wert, Vorgabe wenn er fehlt. */
function flag(value: string | null, fallback: boolean): boolean {
  if (value === null) return fallback;
  const v = value.trim().toLowerCase();
  if (v === '' ) return true; // «?bearbeiten» ohne Wert = eingeschaltet
  if (['1', 'ja', 'yes', 'true', 'ein', 'on'].includes(v)) return true;
  if (['0', 'nein', 'no', 'false', 'aus', 'off'].includes(v)) return false;
  return fallback;
}

/** Optionen aus der Adresse lesen, oder null, wenn «?einbetten» fehlt. */
export function parseEmbedOptions(href = typeof location === 'undefined' ? '' : location.href): EmbedOptions | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (!url.searchParams.has('einbetten')) return null;
  const n = Number(url.searchParams.get('profil'));
  const profile = (PROFILE_LEVELS as readonly number[]).includes(n) ? (n as ProfileLevel) : DEFAULT_PROFILE;
  const lang = (url.searchParams.get('sprache') ?? '').toLowerCase();
  return {
    profile,
    edit: flag(url.searchParams.get('bearbeiten'), true),
    save: flag(url.searchParams.get('speichern'), true),
    lean: flag(url.searchParams.get('schlank'), false),
    ...((LOCALES as readonly string[]).includes(lang) ? { locale: lang as Locale } : {}),
  };
}

class Embed {
  active = $state(false);
  /** Schlanke Prüfungsoberfläche (reaktiv, von der UI gelesen). */
  lean = $state(false);
  options: EmbedOptions | null = null;
  #listening = false;

  /** Optionen aus der Adresse, sonst null. */
  fromUrl(href?: string): EmbedOptions | null {
    return parseEmbedOptions(href);
  }

  /** Einbett-Modus einrichten: Sprache, Profil, Ansicht; auf Nachrichten der Gastgeber-Seite hören. */
  start(options: EmbedOptions) {
    this.active = true;
    this.options = options;
    this.lean = options.lean;
    if (options.locale) setLocale(options.locale);
    ui.setProfile(options.profile);
    editor.viewOnly = !options.edit;
    if (!this.#listening && typeof window !== 'undefined') {
      window.addEventListener('message', this.#onMessage);
      this.#listening = true;
    }
    this.post({ leyonet: 'bereit', version: __APP_VERSION__ });
    if (options.edit) editor.notify(t('embed.ready'));
  }

  /** Darf der Stand an die Gastgeber-Seite gemeldet werden? */
  get canSave(): boolean {
    return this.active && !!this.options?.save;
  }

  /** Aktuellen Stand als JSON an die Gastgeber-Seite schicken (nur wenn «speichern» an ist). */
  sendProject() {
    if (!this.canSave) return;
    this.post({ leyonet: 'projekt', projekt: serializeProject(editor.topology, editor.tasks, editor.snapshots) });
  }

  #onMessage = (event: MessageEvent) => {
    const data = event.data as { leyonet?: unknown; projekt?: unknown } | null;
    if (!data || typeof data !== 'object' || typeof data.leyonet !== 'string') return;
    if (data.leyonet === 'laden') this.#load(data.projekt);
    else if (data.leyonet === 'anfordern') this.sendProject();
  };

  /** Von der Gastgeber-Seite vorgegebenes Netz übernehmen (streng geprüft). */
  #load(project: unknown) {
    const text = typeof project === 'string' ? project : project && typeof project === 'object' ? JSON.stringify(project) : '';
    if (!text) return;
    const parsed = parseProject(text);
    if (!parsed.ok) return;
    editor.replace(parsed.topology, { undoable: false, tasks: parsed.tasks ?? null, snapshots: parsed.snapshots ?? [] });
  }

  post(message: Record<string, unknown>) {
    try {
      if (typeof window !== 'undefined' && window.parent && window.parent !== window) window.parent.postMessage(message, '*');
    } catch {
      // Keine Gastgeber-Seite erreichbar (z.B. direkt geöffnet): dann meldet leyoNET nichts.
    }
  }
}

export const embed = new Embed();
