import { connect, removeDevice } from '../model/topology';
import type { Device, Topology } from '../model/types';
import type { STRIDE } from '../sim/attack';
import type { IncidentKind } from './incidents';

/**
 * Wiederherstellen nach einem physischen Vorfall (Abwehr-Einsatz «Vorfall»): Welche Geräte sind wieder
 * da wie vorher, und das Zurückspielen eines Backups (Snapshot von vor dem Vorfall).
 *
 * «Wie vorher» heisst: ein Gerät mit gleichem Namen und Typ, an dieselben Nachbarn angeschlossen (Ports
 * egal), mit denselben Adressen bzw. DHCP wie vorher. Mehr verlangt der Vergleich bewusst nicht: Wer ein
 * Gerät von Hand neu einrichtet, soll nicht an Kleinigkeiten (Position, Beschreibung) scheitern.
 */

/** Schutzziel bzw. STRIDE-Kategorie je Vorfall: Ausfall (Verfügbarkeit), Diebstahl (Daten), Bad USB (Manipulation). */
export const INCIDENT_STRIDE: Record<IncidentKind, (typeof STRIDE)[keyof typeof STRIDE]> = { fire: 'D', surge: 'D', theft: 'I', badUsb: 'T' };

const byName = (t: Topology, name: string) => t.devices.find((d) => d.name === name);

/** Namen der Nachbarn eines Geräts (über Kabel). */
function neighbours(t: Topology, id: string): string[] {
  const names: string[] = [];
  for (const c of t.cables) {
    const other = c.a.device === id ? c.b.device : c.b.device === id ? c.a.device : null;
    const d = other ? t.devices.find((x) => x.id === other) : undefined;
    if (d) names.push(d.name);
  }
  return names;
}

/** Adressen der Anschlüsse und Gateway bzw. DHCP: das, was man beim Neu-Einrichten wieder eintragen muss. */
function addressing(d: Device): string {
  const ifaces = d.interfaces.map((i) => (i.ip ? `${i.ip}/${i.mask ?? ''}` : '')).join(',');
  const svis = (d.svis ?? []).map((s) => (s.ip ? `${s.vlan}:${s.ip}/${s.mask ?? ''}` : '')).join(',');
  return `${ifaces}|${svis}|${d.dhcp ? 'dhcp' : (d.gateway ?? '')}`;
}

/** Ist das Gerät `name` in `now` wieder so da wie in `before`? */
export function deviceRestored(before: Topology, now: Topology, name: string): boolean {
  const old = byName(before, name);
  const cur = byName(now, name);
  if (!old || !cur || old.type !== cur.type) return false;
  if (addressing(old) !== addressing(cur)) return false;
  // Jeder frühere Nachbar, den es noch (oder wieder) gibt, hängt wieder am Gerät.
  const linked = new Set(neighbours(now, cur.id));
  return neighbours(before, old.id).every((n) => !byName(now, n) || linked.has(n));
}

export interface RecoveryStatus {
  done: string[];
  open: string[];
}

/** Stand der Wiederherstellung je betroffenem Gerät. */
export function recoveryStatus(before: Topology, now: Topology, victims: readonly string[]): RecoveryStatus {
  const done: string[] = [];
  const open: string[] = [];
  for (const name of victims) (deviceRestored(before, now, name) ? done : open).push(name);
  return { done, open };
}

/** Enthält das Backup alle betroffenen Geräte (gleicher Name und Typ wie vor dem Vorfall)? */
export function backupCovers(backup: Topology, before: Topology, victims: readonly string[]): boolean {
  return victims.every((name) => {
    const b = byName(backup, name);
    const o = byName(before, name);
    return !!b && !!o && b.type === o.type;
  });
}

/**
 * Backup zurückspielen: Die betroffenen Geräte kommen mit ihrer Konfiguration aus dem Backup zurück
 * (ein schon hingestelltes Ersatzgerät gleichen Namens wird ersetzt), dazu ihre Kabel zu Geräten, die es
 * noch gibt und deren Port frei ist. Alles andere im Netz bleibt, wie es jetzt ist. Gibt `now` zurück,
 * wenn nichts zurückzuspielen ist.
 */
export function restoreBackup(now: Topology, backup: Topology, victims: readonly string[]): Topology {
  let t = now;
  const restored: Device[] = [];
  for (const name of victims) {
    const saved = byName(backup, name);
    if (!saved) continue;
    const present = byName(t, name);
    if (present) {
      const removed = removeDevice(t, present.id);
      if (!removed.ok) continue;
      t = removed.value;
    }
    // Die Kennung bestimmt die MAC-Adressen; ist sie inzwischen vergeben, bleibt das Gerät weg.
    if (t.devices.some((d) => d.id === saved.id)) continue;
    t = { ...t, devices: [...t.devices, saved], nextId: Math.max(t.nextId, Number(saved.id.slice(1)) + 1 || t.nextId) };
    restored.push(saved);
  }
  if (!restored.length) return now;
  const ids = new Set(restored.map((d) => d.id));
  for (const c of backup.cables) {
    if (!ids.has(c.a.device) && !ids.has(c.b.device)) continue;
    const end = (id: string) => {
      if (ids.has(id)) return id;
      const name = backup.devices.find((d) => d.id === id)?.name;
      return name ? byName(t, name)?.id : undefined;
    };
    const a = end(c.a.device);
    const b = end(c.b.device);
    if (!a || !b) continue;
    const linked = connect(t, a, b, c.medium ?? 'tp', { a: c.a.iface, b: c.b.iface });
    if (linked.ok) t = linked.value.topology;
  }
  return t;
}

/**
 * Wahlmöglichkeiten beim Wiederherstellen: nur das Backup bringt die Geräte samt Konfiguration zurück.
 * Ein Ersatzgerät ohne Konfiguration ist der naheliegende Irrweg, die übrigen helfen gar nicht (Passwörter
 * ändern ist nach einem Diebstahl sinnvoll, ersetzt aber nichts).
 */
export const RECOVERY_MEASURES = ['restoreBackup', 'replaceOnly', 'rebootAll', 'antivirus', 'changePasswords', 'newSubnet'] as const;
export type RecoveryMeasure = (typeof RECOVERY_MEASURES)[number];
