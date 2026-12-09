import { describe, expect, it } from 'vitest';
import { configureHost6, getDevice, setAccessList, setInterfaceIpv6, setIpMode, setPortAccessList, setSubinterface, setSubinterfaceAccessList } from '../model/topology';
import { parseProject, serializeProject } from '../io/project';
import { applyConfigText, runningConfig } from '../cli/cli';
import { Simulation } from './simulation';
import { NetBuilder } from './testing';

const replies = (sim: Simulation, id: string) => sim.getDeviceState(id).console.filter((l) => l.code === 'ping.reply').length;
const denied = (sim: Simulation, id: string) => sim.getDeviceState(id).console.filter((l) => l.code === 'acl.denied');

/** PC1, PC2 (LAN 192.168.1.0/24, an eth0 über einen Switch) — Router — Web (192.168.2.80 an eth1). */
function lan() {
  const net = new NetBuilder();
  const pc1 = net.host('PC1', '192.168.1.10', '24', '192.168.1.1');
  const pc2 = net.host('PC2', '192.168.1.11', '24', '192.168.1.1');
  const sw = net.add('switch', 'SW');
  const r = net.router('R', ['192.168.1.1/24', '192.168.2.1/24']);
  const web = net.host('Web', '192.168.2.80', '24', '192.168.2.1');
  net.webServer(web, { '/index.html': '<h1>Intern</h1>' });
  net.link(pc1, sw);
  net.link(pc2, sw);
  net.link(sw, r);
  net.link(r, web);
  return { net, pc1, pc2, r, web };
}

describe('Zugriffslisten (ACL) auf dem Router', () => {
  it('erweiterte ACL «in» am LAN-Anschluss: nur HTTP zum Webserver, Ping verworfen, auch an den Router selbst', () => {
    const { net, pc1, r } = lan();
    net.apply((t) => setAccessList(t, r, 'NUR-WEB', [{ action: 'allow', protocol: 'tcp', src: '192.168.1.0/24', dst: '192.168.2.80', port: 80 }]));
    net.apply((t) => setPortAccessList(t, r, 0, 'NUR-WEB', 'in'));
    const sim = new Simulation(net.topology);
    sim.ping(pc1, '192.168.2.80');
    sim.runUntil(6000);
    expect(replies(sim, pc1)).toBe(0);
    expect(denied(sim, r)[0]?.params).toMatchObject({ acl: 'NUR-WEB', port: 'eth0 in', rule: 'deny' });
    sim.browse(pc1, 'http://192.168.2.80/');
    sim.runUntil(12_000);
    expect(sim.getDeviceState(pc1).browser?.response?.body).toContain('Intern');
    sim.ping(pc1, '192.168.1.1');
    sim.runUntil(18_000);
    expect(replies(sim, pc1)).toBe(0);
    const state = sim.getDeviceState(r).acls![0]!;
    expect(state.hits[0]).toBeGreaterThan(0);
    expect(denied(sim, r).some((l) => l.params?.what === 'ICMP 192.168.1.1')).toBe(true);
    expect(state.implicitDeny).toBe(denied(sim, r).length);
  });

  it('Standard-ACL «out» am Server-Anschluss sperrt nur PC1; eigene Pakete des Routers prüft «out» nicht', () => {
    const { net, pc1, pc2, r } = lan();
    net.apply((t) => setAccessList(t, r, '10', [
      { action: 'deny', protocol: 'any', src: '192.168.1.10', dst: 'any' },
      { action: 'allow', protocol: 'any', src: 'any', dst: 'any' },
    ]));
    expect(getDevice(net.topology, r)!.acls![0]!.standard).toBe(true);
    net.apply((t) => setPortAccessList(t, r, 1, '10', 'out'));
    const sim = new Simulation(net.topology);
    sim.ping(pc1, '192.168.2.80');
    sim.runUntil(6000);
    expect(replies(sim, pc1)).toBe(0);
    sim.ping(pc2, '192.168.2.80');
    sim.runUntil(12_000);
    expect(replies(sim, pc2)).toBe(4);
    sim.ping(r, '192.168.2.80');
    sim.runUntil(18_000);
    expect(replies(sim, r)).toBe(4);
    const state = sim.getDeviceState(r).acls![0]!;
    expect(state.hits).toEqual([4, 4]);
  });

  it('Standard-ACL lässt nur die Quelle zu; fehlende Liste lässt alles durch', () => {
    const { net, pc1, r } = lan();
    expect(setAccessList(net.topology, r, 'S', [{ action: 'allow', protocol: 'tcp', src: 'any', dst: 'any' }], true)).toMatchObject({ ok: false, error: { code: 'aclStandardSourceOnly' } });
    expect(setPortAccessList(net.topology, pc1, 0, 'X')).toMatchObject({ ok: false, error: { code: 'notAclCapable' } });
    net.apply((t) => setPortAccessList(t, r, 0, 'FEHLT', 'in'));
    const sim = new Simulation(net.topology);
    sim.ping(pc1, '192.168.2.80');
    sim.runUntil(6000);
    expect(replies(sim, pc1)).toBe(4);
  });

  it('IPv6: dieselbe Liste filtert auch IPv6, Neighbor Discovery geht durch', () => {
    const net = new NetBuilder();
    const pc = net.add('pc', 'PC');
    const r = net.add('router', 'R');
    const srv = net.add('server', 'Srv');
    net.link(pc, r);
    net.link(r, srv);
    net.apply((t) => setIpMode(t, 'ipv6'));
    net.apply((t) => setInterfaceIpv6(t, r, 0, '2001:db8:a::1/64'));
    net.apply((t) => setInterfaceIpv6(t, r, 1, '2001:db8:b::1/64'));
    net.apply((t) => configureHost6(t, pc, { auto: false, address: '2001:db8:a::10/64', gateway: '2001:db8:a::1' }));
    net.apply((t) => configureHost6(t, srv, { auto: false, address: '2001:db8:b::10/64', gateway: '2001:db8:b::1' }));
    net.apply((t) => setAccessList(t, r, 'V6', [{ action: 'deny', protocol: 'icmp', src: 'any', dst: '2001:db8:b::/64' }, { action: 'allow', protocol: 'any', src: 'any', dst: 'any' }]));
    net.apply((t) => setPortAccessList(t, r, 0, 'V6', 'in'));
    const sim = new Simulation(net.topology);
    sim.ping(pc, '2001:db8:b::10');
    sim.runUntil(8000);
    expect(replies(sim, pc)).toBe(0);
    sim.ping(pc, '2001:db8:a::1');
    sim.runUntil(16_000);
    expect(replies(sim, pc)).toBe(4);
    expect(sim.getDeviceState(r).acls![0]!.hits[0]).toBeGreaterThanOrEqual(3);
    expect(denied(sim, r).every((l) => l.params?.src === '2001:db8:a::10')).toBe(true);
  });

  it('Subinterface (Router-on-a-Stick), Speichern, Laden und running-config', () => {
    const { net, r } = lan();
    net.apply((t) => setSubinterface(t, r, 0, 10, '192.168.10.1', '24'));
    net.apply((t) => setAccessList(t, r, 'GAESTE', [{ action: 'allow', protocol: 'udp', src: 'any', dst: 'any', port: 53 }]));
    net.apply((t) => setAccessList(t, r, '10', [{ action: 'allow', protocol: 'any', src: '192.168.1.0/24', dst: 'any' }]));
    net.apply((t) => setSubinterfaceAccessList(t, r, 0, 10, 'in', 'GAESTE'));
    net.apply((t) => setPortAccessList(t, r, 1, '10', 'out'));
    const parsed = parseProject(serializeProject(net.topology));
    expect(parsed.ok).toBe(true);
    const device = parsed.ok ? parsed.topology.devices.find((d) => d.id === r)! : undefined;
    expect(device).toMatchObject({ acls: [{ name: 'GAESTE' }, { name: '10', standard: true }], subinterfaces: [{ vlan: 10, aclIn: 'GAESTE' }] });
    expect(device!.interfaces[1]!.aclOut).toBe('10');
    const config = runningConfig(getDevice(net.topology, r)!).join('\n');
    expect(config).toContain('access-list 10 permit 192.168.1.0 0.0.0.255');
    expect(config).toContain('ip access-list extended GAESTE\n permit udp any any eq 53');
    expect(config).toContain('interface eth1\n ip address 192.168.2.1/24\n ip access-group 10 out');
    expect(config).toMatch(/interface eth0\.10\n encapsulation dot1q 10\n ip address 192\.168\.10\.1\/24\n ip access-group GAESTE in/);
    // Die running-config ergibt beim Einspielen wieder dieselben Listen.
    const fresh = lan();
    const applied = applyConfigText(fresh.net.topology, fresh.r, config);
    expect(applied.errors).toEqual([]);
    const again = getDevice(applied.topology, fresh.r)!;
    expect(again.acls).toEqual(getDevice(net.topology, r)!.acls);
    expect(again.subinterfaces?.[0]?.aclIn).toBe('GAESTE');
    expect(again.interfaces[1]!.aclOut).toBe('10');
  });
});
