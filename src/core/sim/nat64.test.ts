import { describe, expect, it } from 'vitest';
import { configureHost, configureHost6, setDnsDns64, setInterfaceAddress, setInterfaceIpv6, setIpMode, setNat64 } from '../model/topology';
import { Simulation } from './simulation';
import { NetBuilder } from './testing';

/** v6-Client — NAT64-Gateway — v4-Server. Der Client erreicht den IPv4-Server über 64:ff9b::v4. */
function nat64() {
  const net = new NetBuilder();
  const client = net.add('pc', 'Client');
  const gw = net.add('router', 'Gateway');
  const server = net.add('pc', 'Server');
  net.link(client, gw); // gw:0 (v6)
  net.link(gw, server); // gw:1 (v4)
  net.apply((t) => setIpMode(t, 'dual'));
  net.apply((t) => setInterfaceIpv6(t, gw, 0, '2001:db8:64::1/64'));
  net.apply((t) => setInterfaceAddress(t, gw, 1, '192.0.2.1', '24'));
  net.apply((t) => setNat64(t, gw, true));
  net.apply((t) => configureHost6(t, client, { auto: true }));
  net.apply((t) => configureHost(t, server, { ip: '192.0.2.10', mask: '24', gateway: '192.0.2.1' }));
  return { net, client, gw, server };
}

describe('NAT64 (RFC 6146)', () => {
  it('ein IPv6-Client pingt einen IPv4-Server über 64:ff9b::v4', () => {
    const { net, client, gw } = nat64();
    const sim = new Simulation(net.topology);
    sim.runUntil(3000);
    sim.ping(client, '64:ff9b::192.0.2.10');
    sim.runUntil(12_000);
    expect(sim.getDeviceState(client).console.filter((l) => l.code === 'ping.reply').length).toBeGreaterThanOrEqual(1);
    expect(sim.getDeviceState(gw).console.some((l) => l.code === 'nat64.new')).toBe(true);
  });
});

describe('DNS64 (RFC 6147)', () => {
  it('synthetisiert eine AAAA aus dem A-Eintrag', () => {
    const net = new NetBuilder();
    const client = net.host('Client', '192.0.2.10', '24', '192.0.2.1');
    net.setDns(client, '192.0.2.2');
    const dns = net.host('DNS', '192.0.2.2', '24', '192.0.2.1');
    const sw = net.add('switch', 'S');
    for (const id of [client, dns]) net.link(id, sw);
    net.dnsRecord(dns, 'web.example', 'A', '203.0.113.9');
    net.apply((t) => setDnsDns64(t, dns, true));
    const sim = new Simulation(net.topology);
    sim.runUntil(500);
    sim.runCommand(client, 'nslookup -type=AAAA web.example');
    sim.runUntil(4000);
    const answer = sim.getDeviceState(client).console.find((l) => l.code === 'nslookup.answer');
    expect(answer?.params?.ip).toMatch(/^64:ff9b:/);
    expect(sim.getDeviceState(dns).console.some((l) => l.code === 'dnsServer.dns64')).toBe(true);
  });
});
