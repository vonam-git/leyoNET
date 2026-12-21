import type { Currency } from '../../core';
import { FEATURES, inLevel, isElectronics, isFeature, parseFeatureFile, PROFILE_LEVELS, serializeFeatureFile, type FeatureFile, type ProfileLevel } from '../features';

/**
 * Einstellungen der Oberfläche, die nicht zum Projekt gehören:
 * Funktionsumfang (Profil), Hell/Dunkel, das angezeigte Stockwerk,
 * Anzeigen (Adressen, Kosten) und – in der Webversion – was der Admin erlaubt.
 */
export type Theme = 'auto' | 'light' | 'dark';
export type ModeName = 'design' | 'simulation';

/** Vom Admin freigegebene Funktionen (Webversion); lokal ist alles erlaubt. */
export interface Policy {
  modes: Record<ModeName, boolean>;
  /** Höchstes Profil, das Lernende wählen können. */
  maxLevel: ProfileLevel;
  /** Profil für neue Besucherinnen und Besucher. */
  defaultLevel: ProfileLevel;
  /** Einzelne Funktionen, die immer aus sind. */
  disabled: string[];
  /** Sessions werden nach so vielen Stunden gelöscht. */
  sessionHours: number;
}

export const OPEN_POLICY: Policy = { modes: { design: true, simulation: true }, maxLevel: 5, defaultLevel: 2, disabled: [], sessionHours: 24 };

/** Ältere Server senden {modes: {design, action, doc}, pro}; das wird hier übersetzt. */
export function normalizePolicy(raw: unknown): Policy {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const modes = (typeof o.modes === 'object' && o.modes !== null ? o.modes : {}) as Record<string, unknown>;
  const level = (v: unknown, fallback: ProfileLevel): ProfileLevel => ((PROFILE_LEVELS as readonly unknown[]).includes(v) ? (v as ProfileLevel) : fallback);
  const maxLevel = level(o.maxLevel, o.pro === false ? 3 : 5);
  return {
    modes: { design: modes.design !== false, simulation: (modes.simulation ?? modes.action) !== false },
    maxLevel,
    defaultLevel: Math.min(level(o.defaultLevel, 2), maxLevel) as ProfileLevel,
    disabled: Array.isArray(o.disabled) ? o.disabled.filter((x): x is string => typeof x === 'string' && isFeature(x)) : [],
    sessionHours: typeof o.sessionHours === 'number' ? o.sessionHours : 24,
  };
}

const KEYS = {
  profile: 'netzwerk-simulator.profile',
  custom: 'netzwerk-simulator.features',
  theme: 'netzwerk-simulator.theme',
  addresses: 'netzwerk-simulator.addresses',
  portLabels: 'netzwerk-simulator.portLabels',
  currency: 'netzwerk-simulator.currency',
  panels: 'netzwerk-simulator.panels',
  sizes: 'netzwerk-simulator.sizes',
  oldLevel: 'netzwerk-simulator.level',
};

function read(key: string): string | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Ohne Speicher gilt die Wahl bis zum Neuladen.
  }
}

/** Läuft die Seite auf dem Server der Webversion? Der Server setzt dieses Meta-Tag. */
function detectServer(): boolean {
  return typeof document !== 'undefined' && document.querySelector('meta[name="ns-server"]')?.getAttribute('content') === '1';
}

interface StoredProfile {
  profile: ProfileLevel | 'custom';
  base: ProfileLevel;
  features: Record<string, boolean>;
  lock: boolean;
  /** Quer liegende Ebene «Elektroniker» (Bitübertragung/Signale) zusätzlich ein. */
  elektroniker: boolean;
  title?: string;
}

function loadProfile(): StoredProfile | null {
  const stored = read(KEYS.custom);
  if (stored) {
    const file = parseFeatureFile(stored);
    if (file) return { profile: file.profile, base: file.base ?? 2, features: file.features ?? {}, lock: !!file.lock, elektroniker: !!file.elektroniker, ...(file.title ? { title: file.title } : {}) };
  }
  // Frühere Versionen kannten nur «Basis» und «Pro».
  const old = read(KEYS.oldLevel);
  if (old === 'pro') return { profile: 4, base: 4, features: {}, lock: false, elektroniker: false };
  if (old === 'basic') return { profile: 2, base: 2, features: {}, lock: false, elektroniker: false };
  return null;
}

export type PanelName = 'left' | 'right' | 'bottom';

function readPanels(): Record<PanelName, boolean> {
  const all = { left: true, right: true, bottom: true };
  try {
    const raw = JSON.parse(read('netzwerk-simulator.panels') ?? '{}') as Record<string, unknown>;
    for (const k of ['left', 'right', 'bottom'] as const) if (typeof raw[k] === 'boolean') all[k] = raw[k];
  } catch {
    // Ungültig: alle Bereiche zeigen.
  }
  return all;
}

/** Von Hand eingestellte Grössen der Bereiche in Pixeln; fehlt = Standard. */
export type SizeName = 'left' | 'right' | 'bottom' | 'details';
export const SIZE_LIMITS: Record<SizeName, [number, number]> = { left: [150, 480], right: [220, 640], bottom: [110, 900], details: [220, 1000] };

function readSizes(): Partial<Record<SizeName, number>> {
  const out: Partial<Record<SizeName, number>> = {};
  try {
    const raw = JSON.parse(read('netzwerk-simulator.sizes') ?? '{}') as Record<string, unknown>;
    for (const k of Object.keys(SIZE_LIMITS) as SizeName[]) {
      const v = raw[k];
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.min(SIZE_LIMITS[k][1], Math.max(SIZE_LIMITS[k][0], Math.round(v)));
    }
  } catch {
    // Ungültig: Standardgrössen.
  }
  return out;
}

class Ui {
  /** Webversion mit Server (Sessions, Rückmeldungen, Admin). */
  readonly online = detectServer();
  policy = $state.raw<Policy>(OPEN_POLICY);
  #profile = $state<StoredProfile>(loadProfile() ?? { profile: OPEN_POLICY.defaultLevel, base: OPEN_POLICY.defaultLevel, features: {}, lock: false, elektroniker: false });
  /**
   * Profil der laufenden Prüfung (von der Lehrperson beim Erstellen gewählt): gilt nur während
   * der Prüfung und wird nicht gespeichert; das eigene Profil bleibt erhalten.
   */
  examLevel = $state<ProfileLevel | null>(null);
  /** Wurde ein Profil gewählt (sonst gilt das Standardprofil des Admins)? */
  #chosen = loadProfile() !== null;
  theme = $state<Theme>((['light', 'dark'] as const).find((t) => t === read(KEYS.theme)) ?? 'auto');
  /** Angezeigtes Stockwerk; "all" zeigt alle übereinander. */
  floor = $state<number | 'all'>('all');
  /** IP-Adressen mit «privat/öffentlich» an den Geräten zeigen. */
  showAddresses = $state(read(KEYS.addresses) !== '0');
  /**
   * Anschluss, dessen Adresse gerade bearbeitet wird (Feld im Formular hat den Fokus oder die Maus
   * steht darauf): Die Zeichenfläche hebt Kabelende und Beschriftung hervor, damit klar ist, welcher gemeint ist.
   */
  focusPort = $state<{ device: string; iface: number } | null>(null);
  /** Schnittstellennamen (z.B. Fa0/1) an den Kabelenden zeigen. */
  showPortLabels = $state(read(KEYS.portLabels) !== '0');
  /** Seitenbereiche ein- oder ausgefahren (Shop links, Eigenschaften rechts, Paketliste unten). */
  panels = $state<Record<PanelName, boolean>>(readPanels());
  sizes = $state<Partial<Record<SizeName, number>>>(readSizes());
  currency = $state<Currency>((['EUR', 'USD'] as const).find((c) => c === read(KEYS.currency)) ?? 'CHF');

  /** Neue Regeln vom Server übernehmen; ohne eigene Wahl gilt das Standardprofil. */
  setPolicy(policy: Policy) {
    this.policy = policy;
    if (!this.#chosen) this.#profile = { ...this.#profile, profile: policy.defaultLevel, base: policy.defaultLevel };
  }

  get profile(): ProfileLevel | 'custom' {
    if (this.examLevel) return Math.min(this.examLevel, this.policy.maxLevel) as ProfileLevel;
    const p = this.#profile.profile;
    return p === 'custom' ? 'custom' : (Math.min(p, this.policy.maxLevel) as ProfileLevel);
  }

  get baseLevel(): ProfileLevel {
    if (this.examLevel) return Math.min(this.examLevel, this.policy.maxLevel) as ProfileLevel;
    const p = this.#profile;
    return Math.min(p.profile === 'custom' ? p.base : p.profile, this.policy.maxLevel) as ProfileLevel;
  }

  /** Von einer Lehrperson verteilte Auswahl, die nicht geändert werden kann. */
  get locked(): boolean {
    return this.#profile.lock;
  }

  get profileTitle(): string | undefined {
    return this.#profile.title;
  }

  /** Darf die Funktion vom Admin aus genutzt werden? */
  permitted(id: string): boolean {
    if (this.policy.disabled.includes(id)) return false;
    // Elektroniker-Funktionen liegen quer zu den Profilen 1–5 (eigene Ebene).
    return isElectronics(id) || inLevel(id, this.policy.maxLevel);
  }

  /** Ist die Funktion eingeschaltet? */
  has(id: string): boolean {
    if (!this.permitted(id)) return false;
    if (isElectronics(id)) return this.#profile.elektroniker;
    const p = this.#profile;
    if (!this.examLevel && p.profile === 'custom' && id in p.features) return p.features[id]!;
    return inLevel(id, this.baseLevel);
  }

  /** Ist die Elektroniker-Ebene (Bitübertragung/Signale) eingeschaltet? */
  get elektroniker(): boolean {
    return this.#profile.elektroniker;
  }

  setElektroniker(on: boolean) {
    if (this.locked) return;
    this.#store({ ...this.#profile, elektroniker: on });
  }

  #store(next: StoredProfile) {
    this.#profile = next;
    this.#chosen = true;
    write(KEYS.custom, serializeFeatureFile({ profile: next.profile, base: next.base, features: next.features, ...(next.lock ? { lock: true } : {}), ...(next.elektroniker ? { elektroniker: true } : {}), ...(next.title ? { title: next.title } : {}) }));
    write(KEYS.oldLevel, null);
  }

  setProfile(level: ProfileLevel) {
    if (this.locked) return;
    this.#store({ profile: Math.min(level, this.policy.maxLevel) as ProfileLevel, base: level, features: {}, lock: false, elektroniker: this.#profile.elektroniker });
  }

  setFeature(id: string, on: boolean) {
    if (this.locked || !this.permitted(id)) return;
    const base = this.baseLevel;
    const features = { ...(this.#profile.profile === 'custom' ? this.#profile.features : {}), [id]: on };
    // Was dem Profil entspricht, braucht keinen Eintrag.
    if (inLevel(id, base) === on) delete features[id];
    this.#store({ profile: Object.keys(features).length ? 'custom' : base, base, features, lock: false, elektroniker: this.#profile.elektroniker });
  }

  /**
   * Funktionen einschalten, die ein geladenes Projekt braucht.
   * Liefert die Funktionen, die der Admin sperrt (diese bleiben aus).
   */
  ensure(ids: string[]): { enabled: string[]; blocked: string[] } {
    const missing = ids.filter((id) => !this.has(id));
    const blocked = missing.filter((id) => !this.permitted(id) || this.locked);
    const enabled = missing.filter((id) => !blocked.includes(id));
    if (enabled.length) {
      const base = this.baseLevel;
      const features = { ...(this.#profile.profile === 'custom' ? this.#profile.features : {}) };
      for (const id of enabled) features[id] = true;
      this.#store({ profile: 'custom', base, features, lock: false, elektroniker: this.#profile.elektroniker });
    }
    return { enabled, blocked };
  }

  applyFile(text: string): FeatureFile | null {
    const file = parseFeatureFile(text);
    if (!file) return null;
    this.#store({ profile: file.profile, base: file.base ?? (file.profile === 'custom' ? 2 : file.profile), features: file.features ?? {}, lock: !!file.lock, elektroniker: !!file.elektroniker, ...(file.title ? { title: file.title } : {}) });
    return file;
  }

  /**
   * Gesperrte Auswahl wieder freigeben (z.B. am Ende des Kurses). Das geht nur
   * mit der Datei, die sie gesperrt hat: gleiches Profil, gleiche Abweichungen, gleicher Titel.
   */
  unlockWith(text: string): boolean {
    const file = parseFeatureFile(text);
    const p = this.#profile;
    if (!file?.lock) return false;
    const base = file.base ?? (file.profile === 'custom' ? 2 : file.profile);
    const same = (a: Record<string, boolean>, b: Record<string, boolean>) =>
      Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => b[k] === v);
    if (file.profile !== p.profile || base !== p.base || (file.title ?? undefined) !== p.title || !same(file.features ?? {}, p.features)) return false;
    this.#store({ ...p, lock: false });
    return true;
  }

  exportFile(options: { lock?: boolean; title?: string } = {}): string {
    const p = this.#profile;
    const features: Record<string, boolean> = {};
    for (const spec of FEATURES) if (!isElectronics(spec.id) && this.has(spec.id) !== inLevel(spec.id, this.baseLevel)) features[spec.id] = this.has(spec.id);
    return serializeFeatureFile({
      profile: Object.keys(features).length ? 'custom' : this.baseLevel,
      base: this.baseLevel,
      ...(Object.keys(features).length ? { features } : {}),
      ...(options.lock ? { lock: true } : {}),
      ...(p.elektroniker ? { elektroniker: true } : {}),
      ...(options.title ? { title: options.title } : p.title ? { title: p.title } : {}),
    });
  }

  /** Preise im Shop und bei den Geräten (Funktion «tool.prices», je nach Profil). */
  get showPrices(): boolean {
    return this.has('tool.prices');
  }

  setShowPrices(on: boolean) {
    this.setFeature('tool.prices', on);
  }

  /** Grösse eines Bereichs setzen (null = Standard) und merken. */
  setSize(name: SizeName, px: number | null) {
    const next = { ...this.sizes };
    if (px === null) delete next[name];
    else next[name] = Math.min(SIZE_LIMITS[name][1], Math.max(SIZE_LIMITS[name][0], Math.round(px)));
    this.sizes = next;
    write(KEYS.sizes, JSON.stringify(next));
  }

  togglePanel(name: PanelName) {
    this.panels[name] = !this.panels[name];
    write(KEYS.panels, JSON.stringify(this.panels));
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    write(KEYS.theme, theme);
  }

  setShowAddresses(on: boolean) {
    this.showAddresses = on;
    write(KEYS.addresses, on ? '1' : '0');
  }

  setShowPortLabels(on: boolean) {
    this.showPortLabels = on;
    write(KEYS.portLabels, on ? '1' : '0');
  }

  setCurrency(currency: Currency) {
    this.currency = currency;
    write(KEYS.currency, currency);
  }

  allowed(mode: ModeName): boolean {
    return this.policy.modes[mode];
  }
}

export const ui = new Ui();
