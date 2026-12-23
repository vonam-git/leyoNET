import { parseProject, serializeProject, setDeviceLocked, TAG_COLORS, type TagColor, type Topology } from '../../core';
import { LOCALES, setLocale, t, type Locale } from '../../i18n';
import { PROFILE_LEVELS, type ProfileLevel } from '../features';
import { errorText } from '../labels';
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
 *   leyoNET → Gastgeber:  { leyonet: 'bereit', version, faehigkeiten }   beim Start
 *                         { leyonet: 'projekt', projekt, version }       bei jeder Änderung (projekt = JSON-Text)
 *                         { leyonet: 'fehler', fehler, text, version }    wenn ein vorgegebenes Netz nicht geladen werden konnte
 *   Gastgeber → leyoNET:  { leyonet: 'laden',  projekt, ansicht? }       Netz vorgeben (projekt = JSON-Text oder Objekt)
 *                         { leyonet: 'anfordern' }                       aktuellen Stand sofort schicken
 *                         { leyonet: 'markieren', ids, farbe? }          Geräte auswählen und zentrieren
 *                         { leyonet: 'nurLesen', wert }                  Nur-Lesen ein-/ausschalten
 *
 * «faehigkeiten» ist die Liste der unterstützten Aktionen/Optionen (EMBED_CAPABILITIES),
 * damit die Gastgeber-Seite weiss, was diese Version kann. «ansicht: 'alles'» passt nach dem
 * Laden das ganze Netz in die Ansicht ein.
 *
 * Datenschutz/Herkunft: Es geht nur das vom Nutzer gebaute Netz (keine Personendaten,
 * keine Cookies). Das Einbetten ist an keine Origin gebunden – der Rahmenschutz des
 * Prüfungsservers bleibt getrennt, weil die Einbett-Variante statisch ausgeliefert wird.
 */

/** Was diese Version über postMessage versteht – zur Erkennung durch die Gastgeber-Seite. */
export const EMBED_CAPABILITIES = ['laden', 'anfordern', 'projekt', 'fehler', 'markieren', 'nurLesen', 'ansicht', 'schlank', 'version'] as const;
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
    this.post({ leyonet: 'bereit', version: __APP_VERSION__, faehigkeiten: [...EMBED_CAPABILITIES] });
    if (options.edit) editor.notify(t('embed.ready'));
  }

  /** Darf der Stand an die Gastgeber-Seite gemeldet werden? */
  get canSave(): boolean {
    return this.active && !!this.options?.save;
  }

  /** Aktuellen Stand als JSON an die Gastgeber-Seite schicken (nur wenn «speichern» an ist). */
  sendProject() {
    if (!this.canSave) return;
    this.post({ leyonet: 'projekt', projekt: serializeProject(editor.topology, editor.tasks, editor.snapshots), version: __APP_VERSION__ });
  }

  #onMessage = (event: MessageEvent) => {
    const data = event.data as { leyonet?: unknown; projekt?: unknown; ansicht?: unknown; ids?: unknown; wert?: unknown; farbe?: unknown; gesperrt?: unknown; locked?: unknown } | null;
    if (!data || typeof data !== 'object' || typeof data.leyonet !== 'string') return;
    if (data.leyonet === 'laden') this.#load(data.projekt, data.ansicht, data.gesperrt ?? data.locked);
    else if (data.leyonet === 'anfordern') this.sendProject();
    else if (data.leyonet === 'markieren') this.#mark(data.ids, data.farbe);
    else if (data.leyonet === 'nurLesen') editor.viewOnly = this.#truthy(data.wert);
  };

  /** Von der Gastgeber-Seite vorgegebenes Netz übernehmen (streng geprüft). */
  #load(project: unknown, view?: unknown, locked?: unknown) {
    const text = typeof project === 'string' ? project : project && typeof project === 'object' ? JSON.stringify(project) : '';
    if (!text) return this.#loadFailed({ code: 'emptyProject' });
    const parsed = parseProject(text);
    // Früher wurde ein ungültiges Netz still verworfen: leyoNET blieb ohne Meldung leer.
    // Jetzt sagt leyoNET warum – sichtbar und zugleich als Nachricht an die Gastgeber-Seite.
    if (!parsed.ok) return this.#loadFailed(parsed.error);
    const topology = this.#lock(parsed.topology, locked);
    editor.replace(topology, { undoable: false, tasks: parsed.tasks ?? null, snapshots: parsed.snapshots ?? [] });
    if (view === 'alles') editor.fit();
  }

  /** Laden gescheitert: Grund anzeigen und an die Gastgeber-Seite melden. */
  #loadFailed(error: { code: string; params?: Record<string, string | number> }) {
    const text = errorText(error);
    editor.notify(t('embed.loadFailed', { reason: text }), 'error');
    this.post({ leyonet: 'fehler', fehler: error.code, text, version: __APP_VERSION__ });
  }

  /** Startnetz-Geräte sperren: «locked: true» = alle, oder «gesperrt: [ids]» = genannte. */
  #lock(topology: Topology, locked: unknown): Topology {
    let ids: string[] = [];
    if (locked === true) ids = topology.devices.map((d) => d.id);
    else if (Array.isArray(locked)) ids = locked.filter((id): id is string => typeof id === 'string');
    let next = topology;
    for (const id of ids) {
      const r = setDeviceLocked(next, id, true);
      if (r.ok) next = r.value;
    }
    return next;
  }

  /** Von der Gastgeber-Seite genannte Geräte auswählen, ins Bild rücken und optional färben. */
  #mark(ids: unknown, color: unknown) {
    const wanted = Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
    const known = new Set(editor.topology.devices.map((d) => d.id));
    const devices = wanted.filter((id) => known.has(id));
    if (typeof color === 'string' && (TAG_COLORS as readonly string[]).includes(color)) {
      for (const id of devices) editor.setDeviceColor(id, color as TagColor);
    }
    editor.selection = devices.length ? { kind: 'group', devices, areas: [] } : null;
    if (devices.length) editor.centerSelection();
  }

  /** «0/1/true/false/ja/nein» tolerant zu einem Wahrheitswert. */
  #truthy(value: unknown): boolean {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;
    if (typeof value === 'string') return !['0', 'false', 'nein', 'no', 'aus', 'off', ''].includes(value.trim().toLowerCase());
    return false;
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
