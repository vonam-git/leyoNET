import { describe, expect, it } from 'vitest';
import { setSvi, setPortVlan } from '../model/topology';
import { Simulation } from './simulation';
import { NetBuilder } from './testing';

const replies = (sim: Simulation, id: string) => sim.getDeviceState(id).console.filter((l) => l.code === 'ping.reply').length;

describe('Layer-2-Switch: Verwaltungsadresse (interface vlan 1)', () => {
  it('antwortet auf Ping an seine Verwaltungsadresse', () => {
    const net = new NetBuilder();
    const sw = net.add('switch', 'SW');
    const pc = net.host('PC', '192.168.1.10', '24');
    net.link(sw, pc);
    net.apply((t) => setSvi(t, sw, 1, '192.168.1.2', '24'));
    const sim = new Simulation(net.topology);
    sim.ping(pc, '192.168.1.2');
    sim.runUntil(6000);
    expect(replies(sim, pc)).toBe(4);
  });

  it('routet NICHT zwischen VLANs (reiner L2-Switch mit zwei SVIs)', () => {
    const net = new NetBuilder();
    const sw = net.add('switch', 'SW');
    const a = net.host('A', '192.168.10.10', '24', '192.168.10.1');
    const b = net.host('B', '192.168.20.10', '24', '192.168.20.1');
    net.link(sw, a);
    net.link(sw, b);
    net.apply((t) => setPortVlan(t, sw, 0, 10));
    net.apply((t) => setPortVlan(t, sw, 1, 20));
    net.apply((t) => setSvi(t, sw, 10, '192.168.10.1', '24'));
    net.apply((t) => setSvi(t, sw, 20, '192.168.20.1', '24'));
    const sim = new Simulation(net.topology);
    sim.ping(a, '192.168.20.10', 1, undefined, { count: 3 });
    sim.runUntil(9000);
    // Der L2-Switch leitet nicht zwischen den VLANs weiter.
    expect(replies(sim, a)).toBe(0);
  });
});
