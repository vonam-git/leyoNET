import { describe, expect, it } from 'vitest';
import { lldpMap } from './topomap';
import { Simulation } from './simulation';
import { NetBuilder } from './testing';
import { setLldp } from '../model/topology';
import { evaluateGoal } from '../tasks/tasks';

/** Nachbarn eines Geräts aus einer kurz laufenden Simulation. */
function neighborsFrom(sim: Simulation) {
  return (id: string) => sim.getDeviceState(id).lldp ?? [];
}

describe('LLDP-Netzkarte', () => {
  it('deckt sich mit dem Plan, wenn LLDP überall läuft', () => {
    const net = new NetBuilder();
    const sw = net.add('switch', 'SW');
    const r = net.router('R', ['10.0.0.1/24']);
    const pc = net.host('PC', '10.0.0.10');
    net.link(sw, r);
    net.link(sw, pc);
    for (const id of [sw, r, pc]) net.apply((t) => setLldp(t, id, true));
    const sim = new Simulation(net.topology);
    sim.runUntil(5000);
    const map = lldpMap(net.topology, neighborsFrom(sim));
    expect(map.expected).toHaveLength(2);
    expect(map.matches).toBe(true);
    expect(map.missing).toHaveLength(0);
  });

  it('meldet eine Lücke, wenn ein Gerät LLDP aus hat', () => {
    const net = new NetBuilder();
    const sw = net.add('switch', 'SW');
    const r = net.router('R', ['10.0.0.1/24']);
    const pc = net.host('PC', '10.0.0.10');
    net.link(sw, r);
    net.link(sw, pc);
    // PC ohne LLDP: die Leitung SW–PC ist für die Karte unsichtbar.
    for (const id of [sw, r]) net.apply((t) => setLldp(t, id, true));
    const sim = new Simulation(net.topology);
    sim.runUntil(5000);
    const map = lldpMap(net.topology, neighborsFrom(sim));
    expect(map.matches).toBe(false);
    expect(map.missing).toHaveLength(1);
    const names = [map.missing[0]!.a, map.missing[0]!.b].map((did) => net.topology.devices.find((d) => d.id === did)?.name).sort();
    expect(names).toEqual(['PC', 'SW']);
  });

  it('Prüfbaustein topologyMatches: besteht erst mit lückenloser LLDP-Karte', () => {
    const net = new NetBuilder();
    const sw = net.add('switch', 'SW');
    const pc = net.host('PC', '10.0.0.10');
    net.link(sw, pc);
    const goal = { id: 'z', text: '', check: { type: 'topologyMatches' as const } };
    net.apply((t) => setLldp(t, sw, true));
    expect(evaluateGoal(net.topology, goal).passed).toBe(false);
    net.apply((t) => setLldp(t, pc, true));
    expect(evaluateGoal(net.topology, goal).passed).toBe(true);
  });
});
