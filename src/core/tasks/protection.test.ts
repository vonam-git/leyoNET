import { describe, expect, it } from 'vitest';
import { addArea, addDevice, emptyTopology, setDeviceRack, setPhysicalProtection, updateArea } from '../model/topology';
import type { Topology } from '../model/types';
import { parseProject, serializeProject } from '../io/project';
import { applyIncident, incidentVictims, isProtected } from './incidents';

function unwrap<T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.value;
}

/** Netz mit zwei PCs, einem Server und einem Switch; der Server steht in einem Rack. */
function net(): { t: Topology; ids: Record<string, string>; rack: string } {
  let t = emptyTopology();
  const ids: Record<string, string> = {};
  for (const [type, name, x] of [['pc', 'PC1', 0], ['pc', 'PC2', 200], ['server', 'Server', 400], ['switch', 'SW', 600]] as const) {
    const r = unwrap(addDevice(t, type, name, { x, y: 0 }));
    t = r.topology;
    ids[name] = r.id;
  }
  const rack = unwrap(addArea(t, { kind: 'rack', title: 'Rack', color: 'gray', x: 300, y: 300, width: 200, height: 300 }));
  t = rack.topology;
  t = unwrap(setDeviceRack(t, ids['Server']!, rack.id));
  return { t, ids, rack: rack.id };
}

describe('Physische Schutzmassnahmen', () => {
  it('setzt USB-Sperre, Überspannungsschutz und Verschlüsselung nur auf passenden Geräten', () => {
    const { t, ids } = net();
    expect(setPhysicalProtection(t, ids['PC1']!, 'usbLocked', true).ok).toBe(true);
    expect(setPhysicalProtection(t, ids['SW']!, 'usbLocked', true).ok).toBe(false);
    expect(setPhysicalProtection(t, ids['SW']!, 'diskEncrypted', true).ok).toBe(false);
    // Überspannungsschutz auch auf Infrastruktur.
    expect(setPhysicalProtection(t, ids['SW']!, 'surgeProtection', true).ok).toBe(true);
    const off = unwrap(setPhysicalProtection(unwrap(setPhysicalProtection(t, ids['PC1']!, 'usbLocked', true)), ids['PC1']!, 'usbLocked', false));
    expect(off.devices.find((d) => d.id === ids['PC1'])?.usbLocked).toBeUndefined();
  });

  it('USB-Sperre schützt gegen Bad USB', () => {
    const { t, ids } = net();
    expect(incidentVictims(t, 'badUsb', 3, 1).map((d) => d.name).sort()).toEqual(['PC1', 'PC2', 'Server']);
    const locked = unwrap(setPhysicalProtection(t, ids['PC1']!, 'usbLocked', true));
    const victims = incidentVictims(locked, 'badUsb', 3, 1).map((d) => d.name);
    expect(victims).not.toContain('PC1');
    expect(isProtected(locked, locked.devices.find((d) => d.id === ids['PC1'])!, 'badUsb')).toBe(true);
    // Der Vorfall setzt PC1 nicht zurück.
    const after = applyIncident(locked, 'badUsb', 3, 1);
    expect(after.victims).not.toContain('PC1');
  });

  it('Überspannungsschutz schützt gegen Überspannung', () => {
    const { t, ids } = net();
    let next = t;
    for (const name of ['Server', 'SW']) next = unwrap(setPhysicalProtection(next, ids[name]!, 'surgeProtection', true));
    const victims = incidentVictims(next, 'surge', 5, 2).map((d) => d.name);
    expect(victims).not.toContain('Server');
    expect(victims).not.toContain('SW');
  });

  it('abschliessbares Rack schützt eingebaute Geräte vor Diebstahl', () => {
    const { t, ids, rack } = net();
    // Server steht im Rack; ohne Schloss wird er (als Server) geklaut, wenn kein Notebook da ist.
    const open = applyIncident(t, 'theft', 5, 3);
    expect(open.victims).toContain('Server');
    const locked = unwrap(updateArea(t, rack, { locked: true }));
    const victims = incidentVictims(locked, 'theft', 5, 3).map((d) => d.name);
    expect(victims).not.toContain('Server');
  });

  it('bleibt beim Speichern und Laden erhalten; nur rack kann abgeschlossen sein', () => {
    const { t, ids, rack } = net();
    let next = unwrap(setPhysicalProtection(t, ids['PC1']!, 'usbLocked', true));
    next = unwrap(setPhysicalProtection(next, ids['Server']!, 'diskEncrypted', true));
    next = unwrap(updateArea(next, rack, { locked: true }));
    const back = parseProject(serializeProject(next));
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.topology.devices.find((d) => d.id === ids['PC1'])?.usbLocked).toBe(true);
    expect(back.topology.devices.find((d) => d.id === ids['Server'])?.diskEncrypted).toBe(true);
    expect(back.topology.areas?.find((a) => a.id === rack)?.locked).toBe(true);
    // Ein «locked» auf einem Nicht-Rack-Bereich ist ungültig.
    const raw = JSON.parse(serializeProject(next));
    const area = raw.topology.areas.find((a: { id: string }) => a.id === rack);
    area.kind = undefined;
    expect(parseProject(JSON.stringify(raw)).ok).toBe(false);
  });
});
