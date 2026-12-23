import { cablesOf, getDevice, otherEnd } from './topology';
import { linkStatus, mediumOf } from './links';
import type { Device, Topology } from './types';

/**
 * Mesh-WLAN: Mehrere Access Points im Mesh-Betrieb (`wlan.mesh`) bilden über drahtlose
 * Backhaul-Strecken (AP↔AP) ein Funk-Netz mit einem gemeinsamen SSID. Ein **Wurzel-AP**
 * (Root) hat eine kabelgebundene Anbindung ans übrige Netz; die anderen erreichen ihn
 * mehrstufig über das Mesh (jeder Sprung über einen Nachbar-AP). Diese Datei berechnet
 * rein aus der Topologie, welcher AP Wurzel ist und wie viele Sprünge jeder AP bis dorthin
 * braucht – für Anzeige (Mesh-Übersicht) und Aufgabenprüfung. Keine Simulation.
 */
export interface MeshNode {
  /** Geräte-Id des Mesh-Access-Points. */
  id: string;
  /** Wurzel-AP: hat eine aktive kabelgebundene Anbindung ans übrige Netz. */
  root: boolean;
  /** Sprünge bis zur Wurzel über das Mesh (0 = Wurzel selbst); null = nicht angebunden. */
  hops: number | null;
  /** Nächster AP Richtung Wurzel (ein Sprung näher); null bei der Wurzel oder wenn nicht angebunden. */
  uplink: string | null;
  /** Benachbarte Mesh-APs mit aktiver Backhaul-Strecke (Geräte-Ids). */
  peers: string[];
}

/** Ist ein Access Point im Mesh-Betrieb? */
export function isMeshAp(device: Device): boolean {
  return device.type === 'accesspoint' && !!device.wlan?.mesh;
}

/** Hat der Access Point eine aktive, nicht-drahtlose Anbindung (Kabel zum übrigen Netz)? Dann ist er Wurzel. */
function hasWiredUplink(t: Topology, ap: Device): boolean {
  return cablesOf(t, ap.id).some((c) => mediumOf(c) !== 'wireless' && linkStatus(t, c).up);
}

/** Aktive Mesh-Backhaul-Nachbarn eines Access Points (andere Mesh-APs über eine drahtlose Strecke). */
function meshPeers(t: Topology, ap: Device): string[] {
  const peers: string[] = [];
  for (const c of cablesOf(t, ap.id)) {
    if (mediumOf(c) !== 'wireless' || !linkStatus(t, c).up) continue;
    const other = getDevice(t, otherEnd(c, ap.id).device);
    if (other && isMeshAp(other)) peers.push(other.id);
  }
  return peers;
}

/**
 * Mesh-Übersicht: für jeden Mesh-Access-Point die Sprünge bis zur Wurzel (Breitensuche über
 * die aktiven Backhaul-Strecken) und der nächste AP Richtung Wurzel. APs ohne Pfad zur Wurzel
 * haben `hops: null`.
 */
export function meshTopology(t: Topology): MeshNode[] {
  const aps = t.devices.filter(isMeshAp);
  const peersOf = new Map(aps.map((ap) => [ap.id, meshPeers(t, ap)]));
  const hops = new Map<string, number>();
  const uplink = new Map<string, string>();
  // Wurzel-APs sind Startpunkte (0 Sprünge).
  const queue: string[] = [];
  for (const ap of aps) {
    if (hasWiredUplink(t, ap)) {
      hops.set(ap.id, 0);
      queue.push(ap.id);
    }
  }
  // Breitensuche: jeder Nachbar ist einen Sprung weiter von der Wurzel entfernt.
  while (queue.length) {
    const here = queue.shift()!;
    const d = hops.get(here)!;
    for (const peer of peersOf.get(here) ?? []) {
      if (hops.has(peer)) continue;
      hops.set(peer, d + 1);
      uplink.set(peer, here);
      queue.push(peer);
    }
  }
  return aps.map((ap) => ({
    id: ap.id,
    root: hops.get(ap.id) === 0,
    hops: hops.has(ap.id) ? hops.get(ap.id)! : null,
    uplink: uplink.get(ap.id) ?? null,
    peers: peersOf.get(ap.id) ?? [],
  }));
}

/** Mesh-Knoten eines bestimmten Access Points (oder null, wenn es keiner ist). */
export function meshNodeOf(t: Topology, apId: string): MeshNode | null {
  return meshTopology(t).find((n) => n.id === apId) ?? null;
}
