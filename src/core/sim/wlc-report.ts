import { getDevice } from '../model/topology';
import type { ApGroup, Topology, WlanProfile } from '../model/types';
import { apGroupOf, controllerOf, isManagedAp } from '../model/wlc';
import type { WlcApState } from './capwap';
import type { Simulation } from './simulation';

/** Access Point aus Sicht des Controllers, ergänzt um den Zustand des AP selbst. */
export interface WlcReportAp {
  /** Gerät im Netzplan (fehlt, wenn ein unbekannter AP beigetreten ist). */
  id?: string;
  name: string;
  /** Verwaltungsadresse (sobald bekannt). */
  ip?: string;
  /**
   * Zustand: «run» in Betrieb, «join»/«configure» im Beitritt, «down» war beigetreten und meldet sich
   * nicht mehr, «discovery» sucht den Controller, «idle» ohne Adresse, Strom oder Verbindung.
   */
  phase: WlcApState['phase'] | 'discovery' | 'idle';
  group: string;
  band?: '2.4' | '5';
  /** Seit dann im Zustand (Simulationszeit in ms). */
  since?: number;
  /** Funknetze, die der AP gerade ausstrahlt (laut AP; bleiben bei Ausfall des Controllers). */
  ssids: string[];
  clients: number;
}

export interface WlcReportClient {
  mac: string;
  /** Gerät im Netzplan, falls die MAC-Adresse bekannt ist. */
  id?: string;
  name?: string;
  ip?: string;
  ap: string;
  apId?: string;
  ssid: string;
  vlan: number;
  since: number;
}

export interface WlcReport {
  id: string;
  name: string;
  ip?: string;
  /** Profile ohne Schlüssel (nur ob einer gesetzt ist). */
  profiles: (Omit<WlanProfile, 'password'> & { secured: boolean })[];
  groups: ApGroup[];
  aps: WlcReportAp[];
  clients: WlcReportClient[];
}

/**
 * Zustand eines WLAN-Controllers für eine eigene Oberfläche (z.B. leyoNET DC): Profile, alle
 * Access Points, die ihm zugeordnet sind oder beigetreten sind, und die angemeldeten Clients.
 * Ohne `wlcId` der erste Controller im Netz; null, wenn es keinen gibt.
 */
export function wlcReport(topology: Topology, sim: Simulation, wlcId?: string): WlcReport | null {
  const wlc = wlcId ? getDevice(topology, wlcId) : topology.devices.find((d) => d.type === 'wlc');
  if (!wlc || wlc.type !== 'wlc') return null;
  const state = sim.getDeviceState(wlc.id).wlc ?? { aps: [], clients: [] };
  const config = wlc.wlc;
  const byName = new Map(topology.devices.filter((d) => d.type === 'accesspoint').map((d) => [d.name.toLowerCase(), d]));
  const byMac = new Map<string, { id: string; name: string }>();
  for (const d of topology.devices) for (const i of d.interfaces) byMac.set(i.mac, { id: d.id, name: d.name });

  const aps: WlcReportAp[] = [];
  const seen = new Set<string>();
  for (const record of state.aps) {
    const device = byName.get(record.name.toLowerCase());
    const own = device ? sim.getDeviceState(device.id).capwap : undefined;
    seen.add(record.name.toLowerCase());
    aps.push({
      ...(device ? { id: device.id } : {}),
      name: record.name,
      ip: record.ip,
      phase: record.phase,
      group: record.group,
      ...(record.band ? { band: record.band } : {}),
      since: record.since,
      ssids: own?.wlans.map((w) => w.ssid) ?? [],
      clients: state.clients.filter((c) => c.ap === record.name).length,
    });
  }
  // Zugeordnete Access Points, die (noch) nicht beigetreten sind.
  for (const device of topology.devices) {
    if (!isManagedAp(device) || seen.has(device.name.toLowerCase()) || controllerOf(topology, device)?.id !== wlc.id) continue;
    const own = sim.getDeviceState(device.id).capwap;
    aps.push({
      id: device.id,
      name: device.name,
      ...(own?.ip ? { ip: own.ip } : {}),
      phase: own?.phase === 'discovery' ? 'discovery' : 'idle',
      group: apGroupOf(config, device.name),
      ...(device.wlan ? { band: device.wlan.band } : {}),
      ssids: own?.wlans.map((w) => w.ssid) ?? [],
      clients: own?.clients.length ?? 0,
    });
  }
  aps.sort((a, b) => a.name.localeCompare(b.name));

  const clients: WlcReportClient[] = state.clients.map((c) => {
    const device = byMac.get(c.mac);
    const ip = device ? sim.getDeviceState(device.id).address?.ip : undefined;
    const ap = byName.get(c.ap.toLowerCase());
    return { ...c, ...(device ? { id: device.id, name: device.name } : {}), ...(ip ? { ip } : {}), ...(ap ? { apId: ap.id } : {}) };
  });

  return {
    id: wlc.id,
    name: wlc.name,
    ...(wlc.interfaces[0]?.ip ? { ip: wlc.interfaces[0].ip } : {}),
    profiles: (config?.profiles ?? []).map(({ password, ...p }) => ({ ...p, secured: !!password })),
    groups: (config?.groups ?? []).map((g) => ({ name: g.name, profiles: [...g.profiles] })),
    aps,
    clients,
  };
}
