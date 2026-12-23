import { parseIp, parseMask } from '../net/ipv4';
import type { ApGroup, Device, Topology, WlanBand, WlanProfile, WlanProfileBand, WlanSecurity, WlcConfig } from './types';

/**
 * WLAN-Controller (WLC) und verwaltete Access Points.
 *
 * Der Controller hält WLAN-Profile (SSID, Schlüssel, VLAN, Band) und AP-Gruppen. Ein
 * Access Point im Betrieb «managed» tritt per CAPWAP (RFC 5415) dem Controller bei und
 * strahlt die Profile seiner Gruppe aus (Bindung an IEEE 802.11 nach RFC 5416). Den
 * Verkehr der Clients schaltet er selbst ins VLAN des Profils (lokales Switching).
 *
 * Hier stehen nur die Regeln des Modells; den Ablauf in der Simulation regelt `sim/capwap.ts`.
 */

export const MAX_WLAN_PROFILES = 16;
export const MAX_AP_GROUPS = 16;
export const MAX_AP_ASSIGNMENTS = 200;
/** Gruppe der Access Points ohne eigene Zuordnung. */
export const DEFAULT_AP_GROUP = 'default';
export const WLC_NAME = /^[A-Za-z0-9_.-]{1,32}$/;
export const WLAN_PROFILE_BANDS: readonly WlanProfileBand[] = ['2.4', '5', 'both'];

export interface WlcIssue {
  code: string;
  field: string;
  params?: Record<string, string | number>;
}

export const isWlc = (d: Device | undefined): d is Device => d?.type === 'wlc';

/** Vom Controller verwalteter Access Point. */
export function isManagedAp(d: Device | undefined): boolean {
  return d?.type === 'accesspoint' && d.wlan?.mode === 'managed';
}

/** Verwaltungsadresse des Controllers (Anschluss 0). */
export function wlcAddress(d: Device): string | undefined {
  return d.type === 'wlc' ? d.interfaces[0]?.ip : undefined;
}

export const WLAN_SECURITY_MODES: readonly WlanSecurity[] = ['open', 'wpa2', 'wpa3', 'wpa2-enterprise', 'wpa3-enterprise'];

/** Verfahren eines Netzes; abwärtskompatibel aus dem Passwort abgeleitet, wenn nicht gesetzt. */
export function wlanSecurity(net: { security?: WlanSecurity; password?: string }): WlanSecurity {
  if (net.security) return net.security;
  return net.password ? 'wpa2' : 'open';
}

/** Enterprise (802.1X/EAP mit RADIUS)? */
export const isEnterpriseWlan = (s: WlanSecurity): boolean => s === 'wpa2-enterprise' || s === 'wpa3-enterprise';
/** Personal (gemeinsames Passwort, WPA2-PSK bzw. WPA3-SAE)? */
export const isPersonalWlan = (s: WlanSecurity): boolean => s === 'wpa2' || s === 'wpa3';

/**
 * Sicherheit eines Funknetzes prüfen (Profil oder eigenständiger AP):
 * Personal braucht ein Passwort (8–63 Zeichen), Enterprise einen RADIUS-Server (IPv4),
 * offen keines von beidem. Fehlt `security`, gilt die abgeleitete Voreinstellung.
 */
export function checkWlanSecurity(net: { security?: WlanSecurity; password?: string; radius?: string }): WlcIssue | null {
  if (net.security !== undefined && !WLAN_SECURITY_MODES.includes(net.security)) return { code: 'invalidSecurity', field: 'security' };
  const mode = wlanSecurity(net);
  if (isPersonalWlan(mode)) {
    if (!net.password || net.password.length < 8 || net.password.length > 63) return { code: 'invalidPassword', field: 'password' };
    if (net.radius) return { code: 'invalidRadius', field: 'radius' };
  } else if (isEnterpriseWlan(mode)) {
    if (!net.radius || parseIp(net.radius) === null) return { code: 'invalidRadius', field: 'radius' };
    if (net.password) return { code: 'invalidPassword', field: 'password' };
  } else {
    if (net.password) return { code: 'invalidPassword', field: 'password' };
    if (net.radius) return { code: 'invalidRadius', field: 'radius' };
  }
  return null;
}

export function checkWlanProfile(p: WlanProfile): WlcIssue | null {
  if (!Number.isInteger(p.id) || p.id < 1 || p.id > MAX_WLAN_PROFILES) return { code: 'invalidWlanId', field: 'id', params: { max: MAX_WLAN_PROFILES } };
  if (!WLC_NAME.test(p.name)) return { code: 'invalidProfileName', field: 'name', params: { value: p.name.slice(0, 40) } };
  const ssid = p.ssid.trim();
  if (ssid.length < 1 || ssid.length > 32) return { code: 'invalidSsid', field: 'ssid' };
  const security = checkWlanSecurity(p);
  if (security) return security;
  if (!Number.isInteger(p.vlan) || p.vlan < 1 || p.vlan > 4094) return { code: 'invalidVlan', field: 'vlan' };
  if (!WLAN_PROFILE_BANDS.includes(p.band)) return { code: 'invalidChannel', field: 'band' };
  return null;
}

/** Ganze Controller-Konfiguration prüfen: Grenzen, eindeutige IDs, Namen und SSIDs, bekannte Gruppen. */
export function checkWlcConfig(config: WlcConfig): WlcIssue | null {
  if (config.profiles.length > MAX_WLAN_PROFILES) return { code: 'tooMany', field: 'profiles', params: { max: MAX_WLAN_PROFILES } };
  const ids = new Set<number>();
  const names = new Set<string>();
  const ssids = new Set<string>();
  for (const p of config.profiles) {
    const issue = checkWlanProfile(p);
    if (issue) return issue;
    if (ids.has(p.id)) return { code: 'duplicateWlanId', field: 'id', params: { id: p.id } };
    if (names.has(p.name.toLowerCase())) return { code: 'duplicateProfileName', field: 'name', params: { name: p.name } };
    if (ssids.has(p.ssid.trim())) return { code: 'duplicateSsid', field: 'ssid', params: { ssid: p.ssid.trim() } };
    ids.add(p.id);
    names.add(p.name.toLowerCase());
    ssids.add(p.ssid.trim());
  }
  const groups = config.groups ?? [];
  if (groups.length > MAX_AP_GROUPS) return { code: 'tooMany', field: 'groups', params: { max: MAX_AP_GROUPS } };
  const groupNames = new Set<string>();
  for (const g of groups) {
    if (!WLC_NAME.test(g.name)) return { code: 'invalidGroupName', field: 'group', params: { value: g.name.slice(0, 40) } };
    if (groupNames.has(g.name.toLowerCase())) return { code: 'duplicateGroup', field: 'group', params: { name: g.name } };
    groupNames.add(g.name.toLowerCase());
    if (g.profiles.length > MAX_WLAN_PROFILES) return { code: 'tooMany', field: 'group', params: { max: MAX_WLAN_PROFILES } };
    for (const id of g.profiles) if (!ids.has(id)) return { code: 'unknownWlan', field: 'group', params: { id } };
  }
  const aps = config.aps ?? [];
  if (aps.length > MAX_AP_ASSIGNMENTS) return { code: 'tooMany', field: 'aps', params: { max: MAX_AP_ASSIGNMENTS } };
  const apNames = new Set<string>();
  for (const a of aps) {
    const name = a.ap.trim();
    if (!name || name.length > 32) return { code: 'nameEmpty', field: 'aps' };
    if (apNames.has(name.toLowerCase())) return { code: 'duplicateGroup', field: 'aps', params: { name } };
    apNames.add(name.toLowerCase());
    if (a.group !== DEFAULT_AP_GROUP && !groupNames.has(a.group.toLowerCase())) return { code: 'unknownApGroup', field: 'aps', params: { name: a.group } };
  }
  return null;
}

/** Normalform: Profile nach ID, ohne leere Felder; Gruppenlisten ohne Doppelte. */
export function normalizeWlc(config: WlcConfig): WlcConfig {
  const profiles = [...config.profiles]
    .sort((a, b) => a.id - b.id)
    .map((p) => ({
      id: p.id,
      name: p.name,
      ssid: p.ssid.trim(),
      ...(p.password ? { password: p.password } : {}),
      ...(p.security ? { security: p.security } : {}),
      ...(p.radius ? { radius: p.radius } : {}),
      ...(p.guest ? { guest: true } : {}),
      vlan: p.vlan,
      band: p.band,
      ...(p.hidden ? { hidden: true } : {}),
    }));
  const result: WlcConfig = { profiles };
  if (config.groups?.length) result.groups = config.groups.map((g) => ({ name: g.name, profiles: [...new Set(g.profiles)].sort((a, b) => a - b) }));
  if (config.aps?.length) result.aps = config.aps.map((a) => ({ ap: a.ap.trim(), group: a.group }));
  return result;
}

/** AP-Gruppe eines Access Points (nach Gerätename, wie bei echten Controllern nach AP-Namen). */
export function apGroupOf(config: WlcConfig | undefined, apName: string): string {
  const name = apName.toLowerCase();
  return config?.aps?.find((a) => a.ap.toLowerCase() === name)?.group ?? DEFAULT_AP_GROUP;
}

function groupNamed(config: WlcConfig, name: string): ApGroup | undefined {
  return config.groups?.find((g) => g.name.toLowerCase() === name.toLowerCase());
}

/**
 * Profile, die ein Access Point ausstrahlt: die seiner Gruppe; die Gruppe «default» ohne
 * eigene Festlegung umfasst alle Profile. Nur Profile für das Band seines Funkmoduls.
 */
export function profilesForAp(config: WlcConfig | undefined, apName: string, band?: WlanBand): WlanProfile[] {
  if (!config) return [];
  const group = groupNamed(config, apGroupOf(config, apName));
  const ids = group ? new Set(group.profiles) : null;
  return config.profiles.filter((p) => (!ids || ids.has(p.id)) && (!band || p.band === 'both' || p.band === band));
}

/** Alle Controller-Adressen, die DHCP-Server und -Pools im Netz als Option 43 verteilen. */
export function dhcpWlcAddresses(t: Topology): string[] {
  const found = new Set<string>();
  for (const d of t.devices) {
    if (d.dhcpServer?.wlc) found.add(d.dhcpServer.wlc);
    for (const s of d.dhcpServer?.scopes ?? []) if (s.wlc) found.add(s.wlc);
    for (const p of d.dhcpPools ?? []) if (p.wlc) found.add(p.wlc);
  }
  return [...found];
}

/**
 * Controller eines verwalteten Access Points, wie ihn der Netzplan ergibt: die fest
 * eingetragene Adresse, sonst die per DHCP-Option 43 verteilte. Die Simulation stellt
 * den Beitritt tatsächlich her; dies dient der Anzeige und dem Zustand der Funkverbindungen.
 */
export function controllerOf(t: Topology, ap: Device): Device | undefined {
  if (!isManagedAp(ap)) return undefined;
  const byAddress = (address: string) => t.devices.find((d) => d.type === 'wlc' && d.interfaces[0]?.ip === address);
  if (ap.wlan?.controller) return byAddress(ap.wlan.controller);
  for (const address of dhcpWlcAddresses(t)) {
    const wlc = byAddress(address);
    if (wlc) return wlc;
  }
  return undefined;
}

/** Ein Funknetz, wie es ein Access Point ausstrahlt. */
export interface ServedWlan {
  ssid: string;
  password?: string;
  security?: WlanSecurity;
  radius?: string;
  guest?: boolean;
  /** Nur verwaltete Access Points: VLAN des Profils. */
  vlan?: number;
  hidden?: boolean;
}

/** Funknetze eines Access Points laut Netzplan (eigenständig: die eigene SSID; verwaltet: die Profile vom Controller). */
export function servedWlans(t: Topology, ap: Device): ServedWlan[] {
  if (ap.type !== 'accesspoint' || !ap.wlan) return [];
  if (!isManagedAp(ap)) {
    const w = ap.wlan;
    return [{ ssid: w.ssid, ...(w.password ? { password: w.password } : {}), ...(w.security ? { security: w.security } : {}), ...(w.radius ? { radius: w.radius } : {}), ...(w.guest ? { guest: true } : {}) }];
  }
  const wlc = controllerOf(t, ap);
  return profilesForAp(wlc?.wlc, ap.name, ap.wlan.band).map(toServed);
}

export function toServed(p: WlanProfile): ServedWlan {
  return { ssid: p.ssid, ...(p.password ? { password: p.password } : {}), ...(p.security ? { security: p.security } : {}), ...(p.radius ? { radius: p.radius } : {}), ...(p.guest ? { guest: true } : {}), vlan: p.vlan, ...(p.hidden ? { hidden: true } : {}) };
}

export interface ApModeInput {
  mode: 'standalone' | 'managed';
  controller?: string;
  ip?: string;
  mask?: string;
  gateway?: string;
}

/** Betriebsart prüfen: Adressen lesbar, feste Adresse nur mit Maske, Gateway nur mit Adresse. */
export function checkApMode(input: ApModeInput): WlcIssue | null {
  if (input.mode !== 'standalone' && input.mode !== 'managed') return { code: 'invalidChannel', field: 'mode' };
  for (const field of ['controller', 'ip', 'gateway'] as const) {
    const v = input[field]?.trim();
    if (v && parseIp(v) === null) return { code: 'invalidIp', field, params: { value: v } };
  }
  const mask = input.mask?.trim();
  if (mask && parseMask(mask) === null) return { code: 'invalidMask', field: 'mask', params: { value: mask } };
  if (input.ip?.trim() && !mask) return { code: 'maskRequired', field: 'mask' };
  if (input.gateway?.trim() && !input.ip?.trim()) return { code: 'gatewayWithoutAddress', field: 'gateway' };
  return null;
}
