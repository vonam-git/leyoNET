import { describe, expect, it } from 'vitest';
import { LldpAgent } from './lldp';
import { Simulation } from './simulation';
import { NetBuilder } from './testing';
import { setLldp } from '../model/topology';
import type { LldpPdu } from './frames';

const pdu = (system: string, ttl = 120): LldpPdu => ({ kind: 'lldp', chassis: '02:00:00:00:00:01', port: 'Port 1', ttl, system, mgmt: '10.0.0.1', caps: ['router'] });

describe('LldpAgent', () => {
  it('merkt sich je Anschluss einen Nachbarn und lässt abgelaufene fallen', () => {
    const a = new LldpAgent();
    a.receive(0, pdu('R1'), 1000);
    expect(a.neighbors(1000).map((n) => n.system)).toEqual(['R1']);
    // Noch gültig (TTL 120 s), neuer Nachbar an Port 1.
    a.receive(1, pdu('SW2'), 2000);
    expect(a.neighbors(2000).map((n) => n.localPort)).toEqual([0, 1]);
    // Nach Ablauf der TTL verschwindet R1 (an Port 0).
    expect(a.neighbors(121_001).map((n) => n.system)).toEqual(['SW2']);
  });

  it('entfernt einen Eintrag bei TTL 0 (Shutdown) und auf Wunsch', () => {
    const a = new LldpAgent();
    a.receive(0, pdu('R1'), 0);
    a.receive(0, { ...pdu('R1'), ttl: 0 }, 10);
    expect(a.neighbors(10)).toEqual([]);
    a.receive(2, pdu('R2'), 10);
    a.reset(2);
    expect(a.neighbors(10)).toEqual([]);
  });
});

describe('LLDP in der Simulation (IEEE 802.1AB)', () => {
  it('Switches und Router sehen sich gegenseitig, erst mit «lldp run»', () => {
    const net = new NetBuilder();
    const sw1 = net.add('switch', 'SW1');
    const sw2 = net.add('switch', 'SW2');
    const r1 = net.router('R1', ['10.0.0.1/24']);
    net.link(sw1, sw2);
    net.link(sw2, r1);

    // Ohne LLDP: keine Nachbartabelle.
    const off = new Simulation(net.topology);
    off.runUntil(5000);
    expect(off.getDeviceState(sw1).lldp).toBeUndefined();

    // LLDP überall einschalten.
    net.apply((t) => setLldp(t, sw1, true));
    net.apply((t) => setLldp(t, sw2, true));
    net.apply((t) => setLldp(t, r1, true));
    const sim = new Simulation(net.topology);
    sim.runUntil(5000);

    const sw1n = sim.getDeviceState(sw1).lldp ?? [];
    expect(sw1n.map((n) => n.system)).toEqual(['SW2']);

    const sw2n = sim.getDeviceState(sw2).lldp ?? [];
    expect(sw2n.map((n) => n.system).sort()).toEqual(['R1', 'SW1']);

    const r1n = sim.getDeviceState(r1).lldp ?? [];
    expect(r1n.map((n) => n.system)).toEqual(['SW2']);
    // Der Switch meldet die Fähigkeit «Bridge», der Router «Router».
    expect(r1n[0]?.caps).toEqual(['bridge']);
    expect(sw2n.find((n) => n.system === 'R1')?.caps).toEqual(['router']);
  });

  it('Endgeräte (Station) und Access Points (Bridge/WLAN) nehmen an LLDP teil', () => {
    const net = new NetBuilder();
    const sw = net.add('switch', 'SW');
    const pc = net.host('PC', '10.0.0.10');
    const ap = net.add('accesspoint', 'AP');
    net.link(sw, pc);
    net.link(sw, ap);
    for (const id of [sw, pc, ap]) net.apply((t) => setLldp(t, id, true));
    const sim = new Simulation(net.topology);
    sim.runUntil(5000);

    // Der Switch sieht beide Nachbarn mit den richtigen Fähigkeiten.
    const swn = sim.getDeviceState(sw).lldp ?? [];
    expect(swn.map((n) => n.system).sort()).toEqual(['AP', 'PC']);
    expect(swn.find((n) => n.system === 'PC')?.caps).toEqual(['station']);
    expect(swn.find((n) => n.system === 'AP')?.caps).toEqual(['bridge', 'wlan']);

    // Endgerät und Access Point sehen den Switch.
    expect((sim.getDeviceState(pc).lldp ?? []).map((n) => n.system)).toEqual(['SW']);
    expect((sim.getDeviceState(ap).lldp ?? []).map((n) => n.system)).toEqual(['SW']);
  });

  it('einseitig: wer LLDP aus hat, sammelt keine Nachbarn', () => {
    const net = new NetBuilder();
    const sw1 = net.add('switch', 'SW1');
    const sw2 = net.add('switch', 'SW2');
    net.link(sw1, sw2);
    net.apply((t) => setLldp(t, sw1, true)); // nur SW1
    const sim = new Simulation(net.topology);
    sim.runUntil(5000);
    expect((sim.getDeviceState(sw1).lldp ?? []).length).toBe(0); // SW2 sendet nicht
    expect(sim.getDeviceState(sw2).lldp).toBeUndefined();
  });
});
