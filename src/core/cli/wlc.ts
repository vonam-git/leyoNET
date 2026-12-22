import type { Device, WlanProfile } from '../model/types';
import { DEFAULT_AP_GROUP, isManagedAp, wlanSecurity } from '../model/wlc';
import type { DeviceState } from '../sim/simulation';

/**
 * Befehlszeile des WLAN-Controllers und der verwalteten Access Points: Anzeigen und
 * Running-Config. Die Befehle selbst stehen in der Befehlstabelle (cli.ts).
 *
 * Syntax angelehnt an Cisco (Controller: «wlan», «ap group», «show ap summary»;
 * Access Point: «capwap ap controller ip address», «show capwap client»), vereinfacht.
 */

const pad = (text: string | number, width: number) => String(text).padEnd(width).slice(0, Math.max(width, String(text).length));
const PHASE: Record<string, string> = { idle: 'Idle', discovery: 'Discovery', join: 'Join', configure: 'Configure', run: 'Run', down: 'Down' };

const SECURITY_LABEL: Record<string, string> = {
  open: 'Open',
  wpa2: 'WPA2-PSK',
  wpa3: 'WPA3-SAE',
  'wpa2-enterprise': 'WPA2-Ent',
  'wpa3-enterprise': 'WPA3-Ent',
};

function security(p: WlanProfile): string {
  return SECURITY_LABEL[wlanSecurity(p)] ?? 'Open';
}

export function showWlanSummary(device: Device): string[] {
  const profiles = device.wlc?.profiles ?? [];
  const lines = [`Number of WLANs: ${profiles.length}`, ''];
  if (!profiles.length) return lines;
  lines.push(`${pad('ID', 4)} ${pad('Profile Name', 16)} ${pad('SSID', 20)} ${pad('VLAN', 5)} ${pad('Band', 5)} ${pad('Security', 9)} Broadcast`);
  lines.push(`${'-'.repeat(4)} ${'-'.repeat(16)} ${'-'.repeat(20)} ${'-'.repeat(5)} ${'-'.repeat(5)} ${'-'.repeat(9)} ---------`);
  for (const p of profiles) lines.push(`${pad(p.id, 4)} ${pad(p.name, 16)} ${pad(p.ssid, 20)} ${pad(p.vlan, 5)} ${pad(p.band, 5)} ${pad(security(p), 9)} ${p.hidden ? 'no' : 'yes'}`);
  return lines;
}

export function showApGroups(device: Device): string[] {
  const config = device.wlc;
  const name = (id: number) => config?.profiles.find((p) => p.id === id)?.name ?? String(id);
  const groups = [...(config?.groups ?? [])];
  const lines: string[] = [];
  if (!groups.some((g) => g.name.toLowerCase() === DEFAULT_AP_GROUP)) {
    lines.push(`AP group ${DEFAULT_AP_GROUP}: all WLANs${config?.profiles.length ? ` (${config.profiles.map((p) => p.name).join(', ')})` : ''}`);
  }
  for (const g of groups) lines.push(`AP group ${g.name}: ${g.profiles.length ? g.profiles.map(name).join(', ') : 'no WLANs'}`);
  const aps = config?.aps ?? [];
  if (aps.length) lines.push('', ...aps.map((a) => `AP ${a.ap} -> group ${a.group}`));
  return lines;
}

/** Ohne laufende Simulation gibt es keinen Zustand der Access Points. */
const NO_SIM = '% Status is only available while the simulation is running.';

export function showApSummary(device: Device, state: DeviceState | undefined): string[] {
  const aps = state?.wlc?.aps;
  if (!aps) return [NO_SIM];
  const active = aps.filter((a) => a.phase !== 'down');
  const lines = [`Number of APs: ${active.length}`, ''];
  if (!aps.length) return lines;
  lines.push(`${pad('AP Name', 16)} ${pad('IP Address', 15)} ${pad('State', 10)} ${pad('AP Group', 12)} ${pad('Radio', 6)} ${pad('WLANs', 5)} Clients`);
  lines.push(`${'-'.repeat(16)} ${'-'.repeat(15)} ${'-'.repeat(10)} ${'-'.repeat(12)} ${'-'.repeat(6)} ${'-'.repeat(5)} -------`);
  const clients = state?.wlc?.clients ?? [];
  for (const a of aps) {
    const radio = a.band === '2.4' ? '2.4GHz' : a.band === '5' ? '5GHz' : '-';
    lines.push(`${pad(a.name, 16)} ${pad(a.ip, 15)} ${pad(PHASE[a.phase] ?? a.phase, 10)} ${pad(a.group, 12)} ${pad(radio, 6)} ${pad(a.wlans.length, 5)} ${clients.filter((c) => c.ap === a.name).length}`);
  }
  // Zugeordnete, aber nicht beigetretene Access Points nennen (häufige Fehlerquelle).
  const missing = (device.wlc?.aps ?? []).filter((x) => !aps.some((a) => a.name.toLowerCase() === x.ap.toLowerCase()));
  if (missing.length) lines.push('', `Not joined: ${missing.map((m) => m.ap).join(', ')}`);
  return lines;
}

export function showClientSummary(state: DeviceState | undefined): string[] {
  const clients = state?.wlc?.clients;
  if (!clients) return [NO_SIM];
  const lines = [`Number of Clients: ${clients.length}`, ''];
  if (!clients.length) return lines;
  lines.push(`${pad('MAC Address', 17)} ${pad('AP Name', 16)} ${pad('WLAN', 4)} ${pad('SSID', 20)} VLAN`);
  lines.push(`${'-'.repeat(17)} ${'-'.repeat(16)} ${'-'.repeat(4)} ${'-'.repeat(20)} ----`);
  for (const c of clients) lines.push(`${pad(c.mac, 17)} ${pad(c.ap, 16)} ${pad(c.wlanId, 4)} ${pad(c.ssid, 20)} ${c.vlan}`);
  return lines;
}

export function showCapwapClient(device: Device, state: DeviceState | undefined): string[] {
  const w = device.wlan;
  if (!isManagedAp(device)) return ['% This access point is autonomous (standalone): no CAPWAP.', `% SSID: ${w?.ssid || '-'}`, '% Use "capwap ap lightweight" to let a WLAN controller manage it.'];
  const configured = [
    `Configured controller : ${w?.controller ?? '(DHCP option 43 or broadcast)'}`,
    `Configured address    : ${w?.ip ? `${w.ip} ${w.mask ?? ''}${w.gateway ? `, gateway ${w.gateway}` : ''}` : 'DHCP'}`,
  ];
  const c = state?.capwap;
  if (!c) return [...configured, '', NO_SIM];
  const how = { static: 'configured', dhcp: 'DHCP option 43', broadcast: 'broadcast' } as const;
  return [
    `CAPWAP state          : ${PHASE[c.phase] ?? c.phase}${c.connected ? '' : c.wlans.length ? ' (not connected, keeping last configuration)' : ''}`,
    `Controller            : ${c.controller ? `${c.acName ?? '?'} (${c.controller})` : '-'}`,
    `Discovery             : ${c.discovery ? how[c.discovery] : '-'}`,
    `AP address            : ${c.ip ?? '-'}`,
    `AP group              : ${c.group ?? '-'}`,
    ...configured,
    '',
    `WLANs: ${c.wlans.length}`,
    ...c.wlans.map((x) => `  ${pad(x.id, 3)} ${pad(x.ssid, 20)} VLAN ${x.vlan}${x.hidden ? ' (hidden)' : ''}`),
    `Clients: ${c.clients.length}`,
    ...c.clients.map((x) => `  ${pad(x.mac, 17)} ${pad(x.ssid, 20)} VLAN ${x.vlan}`),
  ];
}

/** Running-Config des Controllers (Teil nach den Interfaces). */
export function wlcRunningConfig(device: Device): string[] {
  const config = device.wlc;
  const lines: string[] = [];
  if (device.gateway) lines.push(`ip default-gateway ${device.gateway}`, '!');
  for (const p of config?.profiles ?? []) {
    lines.push(`wlan ${p.id} ${p.name} ${p.ssid}`, ` vlan ${p.vlan}`);
    if (p.band !== 'both') lines.push(` band ${p.band}`);
    const mode = wlanSecurity(p);
    if (mode === 'wpa2' && p.password) lines.push(` security wpa2 psk ${p.password}`);
    else if (mode === 'wpa3' && p.password) lines.push(` security wpa3 sae ${p.password}`);
    else if (mode === 'wpa2-enterprise' && p.radius) lines.push(` security wpa2 enterprise radius ${p.radius}`);
    else if (mode === 'wpa3-enterprise' && p.radius) lines.push(` security wpa3 enterprise radius ${p.radius}`);
    if (p.guest) lines.push(' client-isolation');
    if (p.hidden) lines.push(' no broadcast-ssid');
    lines.push(' no shutdown', '!');
  }
  for (const g of config?.groups ?? []) {
    lines.push(`ap group ${g.name}`);
    for (const id of g.profiles) {
      const name = config?.profiles.find((p) => p.id === id)?.name;
      if (name) lines.push(` wlan ${name}`);
    }
    lines.push('!');
  }
  for (const a of config?.aps ?? []) lines.push(`ap name ${a.ap} group ${a.group}`);
  if (config?.aps?.length) lines.push('!');
  return lines;
}

/** Running-Config eines Access Points (Betriebsart und CAPWAP). */
export function apRunningConfig(device: Device): string[] {
  const w = device.wlan;
  if (!isManagedAp(device)) return w ? [`! autonomous access point, SSID ${w.ssid} (set in the device window)`, '!'] : [];
  const lines = ['capwap ap lightweight'];
  if (w?.controller) lines.push(`capwap ap controller ip address ${w.controller}`);
  if (w?.ip && w.mask) lines.push(`capwap ap ip address ${w.ip} ${w.mask}`);
  if (w?.gateway) lines.push(`capwap ap ip default-gateway ${w.gateway}`);
  lines.push('!');
  return lines;
}

/**
 * DHCP-Option 43 im Cisco-Format «hex f104c0a80a05»: Typ 0xF1, Länge 4·n, dann die
 * Controller-Adressen. Liefert die erste Adresse oder null.
 */
export function parseOption43Hex(text: string): string | null {
  const hex = text.replace(/[.\s:]/g, '').toLowerCase();
  if (!/^f1[0-9a-f]{2}([0-9a-f]{8})+$/.test(hex)) return null;
  const length = parseInt(hex.slice(2, 4), 16);
  if (length < 4 || length % 4 !== 0 || hex.length < 4 + length * 2) return null;
  const bytes = [0, 1, 2, 3].map((i) => parseInt(hex.slice(4 + i * 2, 6 + i * 2), 16));
  return bytes.join('.');
}

/** Cisco-Format der Option 43 für eine Adresse (zum Anzeigen). */
export function option43Hex(ip: string): string {
  return `f104${ip.split('.').map((b) => Number(b).toString(16).padStart(2, '0')).join('')}`;
}

