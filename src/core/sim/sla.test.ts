import { describe, expect, it } from 'vitest';
import { Simulation } from './simulation';
import { addDevice, connect, emptyTopology, setInterfaceAddress, setSlaProbe } from '../model/topology';
import type { Topology } from '../model/types';
import type { SlaResult } from './sla';

function u<T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error(JSON.stringify((r as { error: unknown }).error));
  return r.value;
}

/** Router mit einer Probe auf ein Ziel im selben Netz. */
function net(target: string): Topology {
  let t: Topology = emptyTopology();
  const r = u(addDevice(t, 'router', 'R', { x: 0, y: 0 })); t = r.topology;
  const pc = u(addDevice(t, 'pc', 'PC', { x: 200, y: 0 })); t = pc.topology;
  t = u(setInterfaceAddress(t, r.id, 0, '192.168.1.1', '255.255.255.0'));
  t = u(setInterfaceAddress(t, pc.id, 0, '192.168.1.10', '255.255.255.0'));
  t = u(connect(t, r.id, pc.id, 'tp', { a: 0, b: 0 })).topology;
  t = u(setSlaProbe(t, r.id, { id: 1, target, interval: 2 }));
  return t;
}

function slaOf(sim: Simulation, name: string): SlaResult[] {
  const id = sim.topology.devices.find((d) => d.name === name)!.id;
  return (sim.getDeviceState(id) as { sla?: SlaResult[] }).sla ?? [];
}

describe('IP SLA (Verfügbarkeitsmessung)', () => {
  it('erreichbares Ziel: up, Laufzeit gemessen, kein Verlust', () => {
    const sim = new Simulation(net('192.168.1.10'));
    sim.runUntil(30000);
    const [probe] = slaOf(sim, 'R');
    expect(probe?.up).toBe(true);
    expect(probe?.samples).toBeGreaterThan(1);
    expect(probe?.lastRtt).toBeGreaterThan(0);
    expect(probe?.loss).toBe(0);
  });

  it('unerreichbares Ziel: nicht up, Verlust über 0', () => {
    const sim = new Simulation(net('192.168.1.200'));
    sim.runUntil(30000);
    const [probe] = slaOf(sim, 'R');
    expect(probe?.up).toBe(false);
    expect(probe?.loss).toBeGreaterThan(0);
  });
});
