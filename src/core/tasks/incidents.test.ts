import { describe, expect, it } from 'vitest';
import { parseProject, serializeProject } from '../io/project';
import { addDevice, configureHost, connect, emptyTopology, setWebServerEnabled, type Result } from '../model/topology';
import type { DeviceType, Topology } from '../model/types';
import { applyIncident, incidentVictims, INCIDENT_KINDS, isIncidentKind } from './incidents';

const u = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
};

/** Büro links (PCs, Notebook, Switch), Serverraum rechts (Server, Router), dazu das Internet. */
function office() {
  let t: Topology = emptyTopology();
  const id: Record<string, string> = {};
  const add = (type: DeviceType, name: string, x: number, y = 0) => {
    const r = u(addDevice(t, type, name, { x, y }));
    t = r.topology;
    id[name] = r.id;
  };
  add('pc', 'PC 1', 0);
  add('pc', 'PC 2', 40);
  add('notebook', 'Notebook', 80);
  add('switch', 'Switch', 40, 100);
  add('server', 'Server', 1000);
  add('router', 'Router', 1040);
  add('internet', 'Internet', 2000);
  t = u(configureHost(t, id['PC 1']!, { ip: '192.168.1.11', mask: '24', gateway: '192.168.1.1' }));
  t = u(configureHost(t, id['Server']!, { ip: '192.168.1.80', mask: '24', gateway: '192.168.1.1' }));
  t = u(setWebServerEnabled(t, id['Server']!, true, [{ path: '/index.html', content: 'Firma' }]));
  for (const n of ['PC 1', 'PC 2', 'Notebook', 'Server', 'Router']) t = u(connect(t, id[n]!, id['Switch']!)).topology;
  return { t, id };
}

describe('Physische Vorfälle', () => {
  it('kennt nur die festen Arten', () => {
    expect(INCIDENT_KINDS).toEqual(['fire', 'surge', 'theft', 'badUsb']);
    expect(isIncidentKind('fire')).toBe(true);
    expect(isIncidentKind('flood')).toBe(false);
    expect(isIncidentKind(1)).toBe(false);
  });

  it('Brand: entfernt die gewünschte Anzahl nebeneinander stehender Geräte samt Kabeln, nie das Internet', () => {
    const { t } = office();
    for (let seed = 1; seed < 40; seed++) {
      const { topology, victims } = applyIncident(t, 'fire', 2, seed);
      expect(victims).toHaveLength(2);
      expect(topology.devices).toHaveLength(t.devices.length - 2);
      expect(victims).not.toContain('Internet');
      // Feuer greift aufs Nachbargerät über: nie Büro und Serverraum zugleich.
      const office = victims.filter((n) => ['PC 1', 'PC 2', 'Notebook', 'Switch'].includes(n));
      expect(office.length === 0 || office.length === 2).toBe(true);
      const ids = new Set(topology.devices.map((d) => d.id));
      expect(topology.cables.every((c) => ids.has(c.a.device) && ids.has(c.b.device))).toBe(true);
      // Das Ergebnis lässt sich speichern und wieder laden.
      expect(parseProject(serializeProject(topology, null, [])).ok).toBe(true);
    }
  });

  it('ist wiederholbar und nimmt höchstens so viele Geräte, wie es gibt', () => {
    const { t } = office();
    expect(applyIncident(t, 'fire', 3, 7).victims).toEqual(applyIncident(t, 'fire', 3, 7).victims);
    expect(applyIncident(t, 'fire', 10, 7).victims).toHaveLength(6);
    expect(applyIncident(emptyTopology(), 'fire', 2, 7).victims).toEqual([]);
  });

  it('Überspannung trifft Netzgeräte, Diebstahl zuerst das Notebook', () => {
    const { t } = office();
    for (let seed = 1; seed < 20; seed++) {
      expect(incidentVictims(t, 'surge', 2, seed).every((d) => ['switch', 'router', 'server'].includes(d.type))).toBe(true);
      expect(incidentVictims(t, 'theft', 1, seed).map((d) => d.name)).toEqual(['Notebook']);
    }
  });

  it('Bad USB setzt Rechner zurück: Gerät, Name, Kabel und MAC bleiben, Adressen und Dienste sind weg', () => {
    const { t, id } = office();
    let hit = false;
    for (let seed = 1; seed < 30 && !hit; seed++) {
      const { topology, victims } = applyIncident(t, 'badUsb', 1, seed);
      expect(victims).toHaveLength(1);
      if (victims[0] !== 'Server') continue;
      hit = true;
      const before = t.devices.find((d) => d.id === id['Server'])!;
      const after = topology.devices.find((d) => d.id === id['Server'])!;
      expect(after.name).toBe('Server');
      expect(after.position).toEqual(before.position);
      expect(after.interfaces[0]!.mac).toBe(before.interfaces[0]!.mac);
      expect(after.interfaces[0]!.ip).toBeUndefined();
      expect(after.webServer).toBeUndefined();
      expect(after.gateway).toBeUndefined();
      expect(topology.cables).toEqual(t.cables);
      expect(topology.devices).toHaveLength(t.devices.length);
    }
    expect(hit).toBe(true);
  });
});
