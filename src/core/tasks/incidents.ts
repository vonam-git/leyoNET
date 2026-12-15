import { addDevice, removeDevice } from '../model/topology';
import type { Device, DeviceType, Topology } from '../model/types';
import { ownDevices } from '../sim/attack';
import { seeded } from './faults';

/**
 * Physische Vorfälle (Sicherheits-Szenario der Lehrperson): Anders als die Angriffe im Netz
 * verändern sie das Projekt der Lernenden wirklich. Brand, Überspannung und Diebstahl
 * entfernen Geräte samt Kabeln; Bad USB setzt Rechner auf den Auslieferungszustand zurück.
 * Die Lernenden ersetzen die Geräte und richten sie neu ein (oder holen ein Backup: Snapshot).
 *
 * Vorbeugen (Reiter «Schutz» bzw. abschliessbares Rack): Ein geschütztes Gerät bleibt verschont –
 * USB-Sperre gegen Bad USB, Überspannungsschutz/USV gegen Überspannung, abschliessbares Rack gegen
 * Diebstahl eingebauter Geräte. Festplattenverschlüsselung verhindert den Diebstahl nicht, schützt
 * aber die Daten (für die Besprechung, keine Auswirkung auf das Netz).
 */
export const INCIDENT_KINDS = ['fire', 'surge', 'theft', 'badUsb'] as const;
export type IncidentKind = (typeof INCIDENT_KINDS)[number];
export const MAX_INCIDENT_COUNT = 10;
/** Symbol je Art (Auswahl, Stand in der Liste und in der Ansicht). */
/** Name des Symbols in der Oberfläche (Icon.svelte), keine Emojis. */
export const INCIDENT_ICONS: Record<IncidentKind, string> = { fire: 'flame', surge: 'bolt', theft: 'theft', badUsb: 'usb' };

export function isIncidentKind(value: unknown): value is IncidentKind {
  return typeof value === 'string' && (INCIDENT_KINDS as readonly string[]).includes(value);
}

/** Welche Geräte ein Vorfall treffen kann (in dieser Reihenfolge bevorzugt). */
const TARGETS: Record<IncidentKind, readonly DeviceType[][]> = {
  // Feuer kennt keine Vorlieben.
  fire: [],
  // Überspannung: Netzteile der Netzgeräte, die rund um die Uhr laufen.
  surge: [['switch', 'l3switch', 'router', 'firewall', 'accesspoint', 'modem', 'cpe', 'server']],
  // Diebstahl: was sich einstecken lässt, sonst andere Endgeräte.
  theft: [['notebook'], ['pc', 'ipphone', 'camera', 'server']],
  // Bad USB: braucht einen Rechner mit USB-Anschluss.
  badUsb: [['pc', 'notebook', 'server']],
};

/** Geräte, die physisch in diesem Netz stehen (kein Internet, kein Verbund, kein Angreifer, keine fremden Standorte). */
function physical(t: Topology): Device[] {
  return ownDevices(t).filter((d) => d.type !== 'internet' && !d.verbund && !d.verbundProvider && d.variant !== 'attacker');
}

/** Ist dieses Gerät gegen diese Art Vorfall geschützt (Reiter «Schutz» bzw. abschliessbares Rack)? */
export function isProtected(t: Topology, d: Device, kind: IncidentKind): boolean {
  if (kind === 'badUsb') return !!d.usbLocked;
  if (kind === 'surge') return !!d.surgeProtection;
  if (kind === 'theft') return !!d.rack && !!t.areas?.some((a) => a.id === d.rack && a.kind === 'rack' && a.locked);
  return false;
}

const distance = (a: Device, b: Device) => Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y) + ((a.floor ?? 0) === (b.floor ?? 0) ? 0 : 100_000);

/** Betroffene Geräte, wiederholbar über den Startwert. */
export function incidentVictims(t: Topology, kind: IncidentKind, count: number, seed: number): Device[] {
  const n = Math.max(1, Math.min(MAX_INCIDENT_COUNT, Math.floor(count)));
  const rng = seeded(seed);
  // Kleine Startwerte liefern sonst zuerst sehr ähnliche Zahlen.
  for (let i = 0; i < 8; i++) rng.next();
  const all = physical(t).filter((d) => !isProtected(t, d, kind));
  if (kind === 'fire') {
    // Ein Brand bricht bei einem Gerät aus und greift auf die nächsten daneben über (gleicher Raum bzw. Stockwerk).
    const start = rng.shuffle(all)[0];
    if (!start) return [];
    return [...all].sort((a, b) => distance(start, a) - distance(start, b)).slice(0, n);
  }
  const out: Device[] = [];
  for (const types of TARGETS[kind]) {
    if (out.length >= n) break;
    out.push(...rng.shuffle(all.filter((d) => types.includes(d.type))).slice(0, n - out.length));
  }
  return out;
}

/** Rechner nach Bad USB: neu aufgesetzt, nur Name, Platz, Anschlüsse (MAC) und WLAN-Profil bleiben. */
function wiped(t: Topology, d: Device): Device | null {
  const fresh = addDevice({ ...t, devices: [], cables: [] }, d.type, d.name, d.position);
  if (!fresh.ok) return null;
  const base = fresh.value.topology.devices[0]!;
  return {
    ...base,
    id: d.id,
    interfaces: base.interfaces.map((i, k) => ({ ...i, mac: d.interfaces[k]?.mac ?? i.mac })),
    ...(d.floor !== undefined ? { floor: d.floor } : {}),
    ...(d.rack !== undefined ? { rack: d.rack } : {}),
    ...(d.wifi !== undefined ? { wifi: d.wifi } : {}),
    ...(d.groupSize !== undefined ? { groupSize: d.groupSize } : {}),
  };
}

export interface IncidentResult {
  topology: Topology;
  /** Namen der betroffenen Geräte. */
  victims: string[];
}

/** Vorfall auf das Netz anwenden. Ohne passendes Gerät bleibt das Netz, wie es ist. */
export function applyIncident(t: Topology, kind: IncidentKind, count: number, seed: number): IncidentResult {
  const victims = incidentVictims(t, kind, count, seed);
  let next = t;
  const hit: string[] = [];
  for (const v of victims) {
    if (kind === 'badUsb') {
      const clean = wiped(next, v);
      if (!clean) continue;
      next = { ...next, devices: next.devices.map((d) => (d.id === v.id ? clean : d)) };
    } else {
      const removed = removeDevice(next, v.id);
      if (!removed.ok) continue;
      next = removed.value;
    }
    hit.push(v.name);
  }
  return { topology: next, victims: hit };
}
