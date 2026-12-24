import { describe, expect, it } from 'vitest';
import { addStaticRoute, setSdwan } from '../model/topology';
import type { Route } from '../net/routing';
import type { Ipv4Packet } from './frames';
import { sdwanSteer } from './sdwan';
import { Simulation } from './simulation';
import { NetBuilder } from './testing';

const def = (iface: number): Route => ({ network: 0, prefix: 0, iface, via: 10, kind: 'static', distance: 1, metric: 0 });
const tcp = (dstPort: number): Ipv4Packet => ({ version: 4, src: '192.168.1.10', dst: '203.0.113.10', ttl: 64, payload: { kind: 'tcp', srcPort: 50000, dstPort, seq: 1, ack: 0, flags: ['SYN'], window: 1, length: 0 } } as unknown as Ipv4Packet);

describe('SD-WAN (Pfadwahl)', () => {
  it('lenkt eine passende Verkehrsart über den bevorzugten Uplink', () => {
    const routes = [def(1), def(2)];
    const r = sdwanSteer([{ name: 'Web', proto: 'tcp', dstPort: 80, prefer: [2, 1] }], routes, tcp(80), () => true);
    expect(r?.iface).toBe(2);
  });

  it('greift nicht ein, wenn keine Richtlinie passt', () => {
    const routes = [def(1), def(2)];
    expect(sdwanSteer([{ name: 'Web', proto: 'tcp', dstPort: 80, prefer: [2] }], routes, tcp(443), () => true)).toBeNull();
  });

  it('weicht auf den nächsten bevorzugten Uplink aus, wenn der erste unten ist', () => {
    const routes = [def(1), def(2)];
    const r = sdwanSteer([{ name: 'Web', proto: 'tcp', dstPort: 80, prefer: [2, 1] }], routes, tcp(80), (i) => i === 1);
    expect(r?.iface).toBe(1);
  });

  it('greift nur bei Standard-gebundenem Verkehr (Präfix 0)', () => {
    const specific: Route = { network: 0xcb007100, prefix: 24, iface: 2, via: 10, kind: 'static', distance: 1, metric: 0 };
    expect(sdwanSteer([{ name: 'Web', proto: 'tcp', dstPort: 80, prefer: [2] }], [specific], tcp(80), () => true)).toBeNull();
  });

  it('schickt gelenkten Verkehr im echten Netz über den gewählten Uplink', () => {
    const net = new NetBuilder();
    const pc = net.host('PC', '192.168.1.10', '24', '192.168.1.1');
    const r = net.router('R', ['192.168.1.1/24', '10.0.1.1/30', '10.0.2.1/30']);
    const ispA = net.router('ISP-A', ['10.0.1.2/30']);
    const ispB = net.router('ISP-B', ['10.0.2.2/30']);
    net.link(pc, r);
    net.link(r, ispA); // r:1
    net.link(r, ispB); // r:2
    net.apply((t) => addStaticRoute(t, r, { network: '0.0.0.0', mask: '0.0.0.0', gateway: '10.0.1.2' }));
    net.apply((t) => addStaticRoute(t, r, { network: '0.0.0.0', mask: '0.0.0.0', gateway: '10.0.2.2' }));
    net.apply((t) => setSdwan(t, r, [{ name: 'Alles-ueber-B', proto: 'icmp', prefer: [2] }]));
    const sim = new Simulation(net.topology);
    sim.ping(pc, '203.0.113.10');
    sim.runUntil(4000);
    const egress = new Set(
      sim.getPacketLog()
        .filter((e) => e.from.device === r && e.frame.payload.kind === 'ipv4' && (e.frame.payload as { dst: string }).dst === '203.0.113.10')
        .map((e) => net.topology.devices.find((d) => d.id === e.to.device)?.name),
    );
    expect(egress).toEqual(new Set(['ISP-B']));
  });
});
