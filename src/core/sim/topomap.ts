/**
 * Netzkarte aus LLDP (IEEE 802.1AB): vergleicht die aus den Nachbartabellen entdeckte
 * Verkabelung mit dem gezeichneten Plan. Abweichungen (eine Leitung, die LLDP nicht sieht)
 * markieren eine Lücke in der Überwachung bzw. in der Dokumentation.
 *
 * Reine Auswertung ohne DOM: Die Nachbarn liefert die aufrufende Stelle (im Betrieb aus dem
 * Live-Zustand der Geräte, in der Aufgabenprüfung aus einer kurz laufenden Simulation).
 */
import type { Topology } from '../model/types';
import { canLldp } from '../model/topology';
import { linkStatus } from '../model/links';
import type { LldpNeighbor } from './lldp';

/** Eine Kante der Karte zwischen zwei Geräten (IDs, kanonisch a < b). */
export interface LldpEdge {
  a: string;
  b: string;
}

export interface LldpMap {
  /** Leitungen zwischen zwei LLDP-fähigen Geräten, deren Verbindung steht (der «Plan»). */
  expected: LldpEdge[];
  /** Kanten, die aus den LLDP-Nachbartabellen wirklich hervorgehen. */
  discovered: LldpEdge[];
  /** Im Plan, aber von LLDP nicht gesehen – meist LLDP nicht eingeschaltet (Lücke). */
  missing: LldpEdge[];
  /** Von LLDP gesehen, aber nicht im Plan erwartet (sollte im Simulator nicht vorkommen). */
  extra: LldpEdge[];
  /** Karte deckt sich vollständig mit dem Plan. */
  matches: boolean;
}

const keyOf = (a: string, b: string) => (a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`);
const edgeOf = (a: string, b: string): LldpEdge => (a < b ? { a, b } : { a: b, b: a });

/**
 * Baut die LLDP-Netzkarte und die Abweichungen zum gezeichneten Plan.
 * `neighbors(id)` gibt die Nachbartabelle des Geräts zurück (leer, wenn LLDP aus ist).
 */
export function lldpMap(topology: Topology, neighbors: (id: string) => LldpNeighbor[]): LldpMap {
  const byId = new Map(topology.devices.map((d) => [d.id, d]));
  // Zuordnung der gemeldeten Chassis-ID bzw. des System-Namens zu einem Gerät im Plan.
  const byChassis = new Map<string, string>();
  const byName = new Map<string, string>();
  for (const d of topology.devices) {
    const mac = d.interfaces[0]?.mac;
    if (mac) byChassis.set(mac, d.id);
    byName.set(d.name, d.id);
  }

  const expected = new Map<string, LldpEdge>();
  for (const c of topology.cables) {
    const da = byId.get(c.a.device);
    const db = byId.get(c.b.device);
    if (!da || !db || da.id === db.id || !canLldp(da.type) || !canLldp(db.type)) continue;
    if (!linkStatus(topology, c).up) continue;
    expected.set(keyOf(da.id, db.id), edgeOf(da.id, db.id));
  }

  const discovered = new Map<string, LldpEdge>();
  for (const d of topology.devices) {
    for (const n of neighbors(d.id)) {
      const other = byChassis.get(n.chassis) ?? byName.get(n.system);
      if (!other || other === d.id) continue;
      discovered.set(keyOf(d.id, other), edgeOf(d.id, other));
    }
  }

  const missing = [...expected].filter(([k]) => !discovered.has(k)).map(([, e]) => e);
  const extra = [...discovered].filter(([k]) => !expected.has(k)).map(([, e]) => e);
  return {
    expected: [...expected.values()],
    discovered: [...discovered.values()],
    missing,
    extra,
    matches: missing.length === 0 && extra.length === 0,
  };
}
