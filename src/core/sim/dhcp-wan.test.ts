import { describe as group, expect, it } from 'vitest';
import { formatIp } from '../net/ipv4';
import { setInterfaceDhcp } from '../model/topology';
import type { DhcpServerConfig } from '../model/types';
import { parseProject, serializeProject } from '../io/project';
import { Simulation } from './simulation';
import { NetBuilder, unwrap } from './testing';

const POOL: DhcpServerConfig = {
  start: '203.0.113.100',
  end: '203.0.113.102',
  gateway: '203.0.113.1',
  dns: '203.0.113.1',
  leaseTime: 60,
};

/** Provider (DHCP-Server) am WAN-Anschluss eines Routers R; R bezieht die Aussen-Adresse per DHCP. */
function wan() {
  const net = new NetBuilder();
  const prov = net.host('Provider', '203.0.113.1', '24');
  net.dhcpServer(prov, POOL);
  const r = net.router('R', ['', '192.168.1.1/24']); // Anschluss 0 (WAN) ohne statische Adresse
  net.topology = unwrap(setInterfaceDhcp(net.topology, r, 0, true));
  net.link(prov, r); // Provider <-> R Anschluss 0
  return { net, prov, r };
}

group('DHCP-Client am Router-WAN', () => {
  it('bezieht Adresse, Maske und Gateway per DHCP und legt eine Default-Route an', () => {
    const { net, r } = wan();
    const sim = new Simulation(net.topology);
    sim.runUntil(5000);
    const st = sim.getDeviceState(r);
    expect(st.console.map((l) => l.code)).toContain('dhcp.bound');
    const routes = st.routes ?? [];
    // Default-Route (0.0.0.0/0) über das geleaste Gateway.
    const def = routes.find((x) => x.prefix === 0);
    expect(def && formatIp(def.via!)).toBe('203.0.113.1');
    // Verbundene Route ins WAN-Netz (Adresse wurde gesetzt).
    expect(routes.some((x) => x.kind === 'connected' && formatIp(x.network) === '203.0.113.0')).toBe(true);
  });

  it('ohne dhcp-Flag keine DHCP-Discover vom Router', () => {
    const net = new NetBuilder();
    const prov = net.host('Provider', '203.0.113.1', '24');
    net.dhcpServer(prov, POOL);
    const r = net.router('R', ['203.0.113.5/24', '192.168.1.1/24']);
    net.link(prov, r);
    const sim = new Simulation(net.topology);
    sim.runUntil(5000);
    expect(sim.getDeviceState(r).console.map((l) => l.code)).not.toContain('dhcp.discover');
  });

  it('bleibt beim Speichern und Laden erhalten', () => {
    const { net } = wan();
    const back = parseProject(serializeProject(net.topology));
    expect(back.ok).toBe(true);
    const r = back.ok ? back.topology.devices.find((d) => d.name === 'R') : undefined;
    expect(r?.interfaces[0]?.dhcp).toBe(true);
    expect(r?.interfaces[0]?.ip).toBeUndefined();
  });
});
