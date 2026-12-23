import { describe, expect, it } from 'vitest';
import { configureHost6, setInterfaceIpv6, setInterfacePd6Client, setInterfacePd6Lan, setInterfacePd6Len, setInterfacePd6Pool, setIpMode } from '../model/topology';
import { Simulation } from './simulation';
import { NetBuilder } from './testing';

/** Provider P — anfragender Router R — PC. R bezieht per DHCPv6-PD ein Präfix und gibt ein /64 an den PC weiter. */
function delegated() {
  const net = new NetBuilder();
  const p = net.add('router', 'P');
  const r = net.add('router', 'R');
  const pc = net.add('pc', 'PC');
  net.link(p, r); // P:0, R:0
  net.link(r, pc); // R:1, PC:0
  net.apply((t) => setIpMode(t, 'ipv6'));
  net.apply((t) => setInterfaceIpv6(t, p, 0, '2001:db8:0:1::1/64'));
  net.apply((t) => setInterfaceIpv6(t, r, 0, '2001:db8:0:1::2/64'));
  net.apply((t) => setInterfacePd6Pool(t, p, 0, '2001:db8:abcd::/48'));
  net.apply((t) => setInterfacePd6Len(t, p, 0, 56));
  net.apply((t) => setInterfacePd6Client(t, r, 0, true));
  net.apply((t) => setInterfacePd6Lan(t, r, 1, true));
  net.apply((t) => configureHost6(t, pc, { auto: true }));
  return { net, p, r, pc };
}

describe('DHCPv6-PD (RFC 9915)', () => {
  it('der anfragende Router bezieht ein Präfix und richtet seinen LAN-Anschluss ein', () => {
    const { net, r } = delegated();
    const sim = new Simulation(net.topology);
    sim.runUntil(5000);
    const state = sim.getDeviceState(r).ipv6!;
    expect(state.delegatedPrefix).toBe('2001:db8:abcd::/56');
    const lan = state.addresses.find((a) => a.origin === 'dhcpv6-pd');
    expect(lan?.address).toBe('2001:db8:abcd::1');
    expect(lan?.prefix).toBe(64);
    expect(sim.getDeviceState(r).console.some((l) => l.code === 'ipv6.pd.ok')).toBe(true);
  });

  it('der PC bildet per SLAAC eine Adresse aus dem delegierten Präfix', () => {
    const { net, pc } = delegated();
    const sim = new Simulation(net.topology);
    sim.runUntil(6000);
    const addrs = sim.getDeviceState(pc).ipv6!.addresses.map((a) => a.address);
    expect(addrs.some((a) => a.startsWith('2001:db8:abcd:'))).toBe(true);
  });

  it('der Provider kennt eine Route zum delegierten Präfix über den anfragenden Router', () => {
    const { net, p } = delegated();
    const sim = new Simulation(net.topology);
    sim.runUntil(5000);
    const routes = sim.getDeviceState(p).ipv6!.routes6;
    expect(routes.some((r) => r.prefix === 56)).toBe(true);
  });
});
