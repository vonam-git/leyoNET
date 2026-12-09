import { describe as group, expect, it } from 'vitest';
import {
  applyRoaming,
  configureHost,
  createVlan,
  moveDevice,
  roamingTarget,
  setApMode,
  setDhcpExcluded,
  setDhcpPool,
  setInterfaceShutdown,
  setPoe,
  setPortTrunk,
  setPortVlan,
  setPowerSource,
  setSvi,
  setWifiClient,
  setWlcConfig,
} from '../model/topology';
import { Simulation } from './simulation';
import { NetBuilder, describe, unwrap } from './testing';
import { dissect } from '../wire/encode';

/**
 * Büro: Layer-3-Switch «Core» mit VLAN 1 (Verwaltung), 10 (Büro), 30 (Gäste) und DHCP-Pools;
 * WLAN-Controller in VLAN 1, zwei verwaltete Access Points an Trunks, ein Server in VLAN 10.
 */
function office(options: { option43?: boolean } = {}) {
  const net = new NetBuilder();
  const core = net.add('l3switch', 'Core');
  const wlc = net.add('wlc', 'WLC');
  const ap1 = net.add('accesspoint', 'AP1');
  const ap2 = net.add('accesspoint', 'AP2');
  const server = net.host('Server', '10.0.10.50', '24', '10.0.10.1');
  for (const vlan of [10, 30]) net.apply((t) => createVlan(t, core, vlan));
  net.apply((t) => setSvi(t, core, 1, '10.0.1.1', '255.255.255.0'));
  net.apply((t) => setSvi(t, core, 10, '10.0.10.1', '255.255.255.0'));
  net.apply((t) => setSvi(t, core, 30, '10.0.30.1', '255.255.255.0'));
  net.apply((t) => setDhcpPool(t, core, 'MGMT', { name: 'MGMT', network: '10.0.1.0', mask: '255.255.255.0', gateway: '10.0.1.1', ...(options.option43 === false ? {} : { wlc: '10.0.1.5' }) }));
  net.apply((t) => setDhcpPool(t, core, 'BUERO', { name: 'BUERO', network: '10.0.10.0', mask: '255.255.255.0', gateway: '10.0.10.1' }));
  net.apply((t) => setDhcpPool(t, core, 'GAESTE', { name: 'GAESTE', network: '10.0.30.0', mask: '255.255.255.0', gateway: '10.0.30.1' }));
  net.apply((t) => setDhcpExcluded(t, core, '10.0.1.1', '10.0.1.9'));
  net.apply((t) => setDhcpExcluded(t, core, '10.0.10.1', '10.0.10.99'));
  net.apply((t) => configureHost(t, wlc, { ip: '10.0.1.5', mask: '24', gateway: '10.0.1.1' }));
  net.apply((t) =>
    setWlcConfig(t, wlc, {
      profiles: [
        { id: 1, name: 'BUERO', ssid: 'Büro', password: 'geheim123', vlan: 10, band: 'both' },
        { id: 2, name: 'GAESTE', ssid: 'Gäste', vlan: 30, band: 'both' },
      ],
    }),
  );
  for (const ap of [ap1, ap2]) net.apply((t) => setApMode(t, ap, { mode: 'managed' }));
  net.link(wlc, core); // Core 0
  net.link(ap1, core); // Core 1
  net.link(ap2, core); // Core 2
  net.link(server, core); // Core 3
  net.apply((t) => setPortTrunk(t, core, 1, true));
  net.apply((t) => setPortTrunk(t, core, 2, true));
  net.apply((t) => setPortVlan(t, core, 3, 10));
  net.apply((t) => moveDevice(t, ap1, { x: 0, y: 0 }));
  net.apply((t) => moveDevice(t, ap2, { x: 1000, y: 0 }));
  const client = (name: string, ssid: string, password?: string, x = 100) => {
    const id = net.dhcpClient(name);
    net.apply((t) => setWifiClient(t, id, { ssid, ...(password ? { password } : {}) }));
    net.apply((t) => moveDevice(t, id, { x, y: 0 }));
    net.link(id, ap1, 'wireless');
    return id;
  };
  const nb = client('NB', 'Büro', 'geheim123');
  const guest = client('Gast', 'Gäste', undefined, 150);
  return { net, core, wlc, ap1, ap2, server, nb, guest };
}

const log = (net: NetBuilder, sim: Simulation) => sim.getPacketLog().map((e) => describe(net.topology, e));
const capwapOf = (sim: Simulation, id: string) => sim.getDeviceState(id).capwap;
const pings = (sim: Simulation, id: string) => sim.getDeviceState(id).console.filter((l) => l.code === 'ping.reply').length;

group('WLAN-Controller (CAPWAP)', () => {
  it('Beitritt per DHCP-Option 43 in den Schritten nach RFC 5415, danach WLANs vom Controller', () => {
    const { net, sim, ap1, wlc } = (() => {
      const o = office();
      return { ...o, sim: new Simulation(o.net.topology) };
    })();
    sim.runUntil(15_000);
    const lines = log(net, sim).filter((l) => l.startsWith('AP1→Core CAPWAP') || l.startsWith('Core→AP1 CAPWAP')).map((l) => l.replace(/ \d+\.\d+\.\d+\.\d+>\d+\.\d+\.\d+\.\d+$/, ''));
    expect(lines).toEqual([
      'AP1→Core CAPWAP Discovery Request',
      'Core→AP1 CAPWAP Discovery Response',
      'AP1→Core CAPWAP Join Request',
      'Core→AP1 CAPWAP Join Response',
      'AP1→Core CAPWAP Configuration Status Request',
      'Core→AP1 CAPWAP Configuration Status Response',
      'AP1→Core CAPWAP Change State Event Request',
      'Core→AP1 CAPWAP Change State Event Response',
      'Core→AP1 CAPWAP WLAN Configuration Request Büro',
      'Core→AP1 CAPWAP WLAN Configuration Request Gäste',
      'AP1→Core CAPWAP WLAN Configuration Response',
      'AP1→Core CAPWAP WLAN Configuration Response',
      'AP1→Core CAPWAP WTP Event Request',
      'Core→AP1 CAPWAP WTP Event Response',
      'AP1→Core CAPWAP WTP Event Request',
      'Core→AP1 CAPWAP WTP Event Response',
    ]);
    expect(capwapOf(sim, ap1)).toMatchObject({ phase: 'run', connected: true, controller: '10.0.1.5', acName: 'WLC', discovery: 'dhcp', group: 'default' });
    expect(capwapOf(sim, ap1)?.wlans.map((w) => [w.ssid, w.vlan])).toEqual([['Büro', 10], ['Gäste', 30]]);
    const wlcState = sim.getDeviceState(wlc).wlc!;
    expect(wlcState.aps.map((a) => [a.name, a.phase, a.wlans])).toEqual([['AP1', 'run', [1, 2]], ['AP2', 'run', [1, 2]]]);
  });

  it('kodiert die Nachrichten als CAPWAP über UDP 5246 (Kopf, Nachrichtentyp, Elemente)', () => {
    const { net } = office();
    const sim = new Simulation(net.topology);
    sim.runUntil(15_000);
    const add = sim.getPacketLog().find((e) => e.frame.payload.kind === 'ipv4' && e.frame.payload.payload.kind === 'udp' && e.frame.payload.payload.payload.kind === 'capwap' && e.frame.payload.payload.payload.type === 'WLAN Configuration Request')!;
    const d = dissect(add.frame);
    const layer = d.layers.find((l) => l.protocol === 'CAPWAP')!;
    const bytes = [...d.bytes.slice(layer.start, layer.start + layer.length)];
    // Preamble 0, HLEN 2/WBID 1, Nachrichtentyp 3398913 (IEEE 802.11 WLAN Configuration Request).
    expect(bytes.slice(0, 4)).toEqual([0x00, 0x10, 0x02, 0x00]);
    expect((bytes[8]! << 24) | (bytes[9]! << 16) | (bytes[10]! << 8) | bytes[11]!).toBe(3398913);
    // Msg Element Length = Länge der Elemente + 3.
    expect((bytes[13]! << 8) | bytes[14]!).toBe(bytes.length - 16 + 3);
    // Erstes Element: Add WLAN (1024).
    expect((bytes[16]! << 8) | bytes[17]!).toBe(1024);
    const udp = d.layers.find((l) => l.protocol === 'UDP')!;
    expect(udp.fields.find((f) => f.key === 'udp.dstPort')?.value).toBe('5246 (CAPWAP Control)');
  });

  it('Controller fest eingetragen oder ohne Angabe per Broadcast im eigenen Netz', () => {
    const fixed = office({ option43: false });
    fixed.net.apply((t) => setApMode(t, fixed.ap1, { mode: 'managed', controller: '10.0.1.5' }));
    const sim = new Simulation(fixed.net.topology);
    sim.runUntil(15_000);
    expect(capwapOf(sim, fixed.ap1)).toMatchObject({ phase: 'run', discovery: 'static' });
    // AP2 kennt keinen Controller: Broadcast-Discovery, der Controller im selben Netz antwortet.
    expect(capwapOf(sim, fixed.ap2)).toMatchObject({ phase: 'run', discovery: 'broadcast' });
    expect(log(fixed.net, sim)).toContain('AP2→Core CAPWAP Discovery Request 10.0.1.11>255.255.255.255');
  });

  it('feste Verwaltungsadresse am AP: tritt ohne DHCP bei', () => {
    const { net, ap1 } = office({ option43: false });
    net.apply((t) => setApMode(t, ap1, { mode: 'managed', controller: '10.0.1.5', ip: '10.0.1.21', mask: '255.255.255.0', gateway: '10.0.1.1' }));
    const sim = new Simulation(net.topology);
    sim.runUntil(5_000);
    expect(capwapOf(sim, ap1)).toMatchObject({ phase: 'run', ip: '10.0.1.21' });
    expect(sim.getDeviceState(ap1).console.some((l) => l.code === 'dhcp.bound')).toBe(false);
  });

  it('jede SSID landet in ihrem VLAN: Adressen aus dem passenden Pool, Uplink als 802.1Q-Trunk', () => {
    const { net, nb, guest, server, wlc, ap1, core } = office();
    const sim = new Simulation(net.topology);
    sim.runUntil(30_000);
    expect(sim.getDeviceState(nb).address?.ip).toMatch(/^10\.0\.10\./);
    expect(sim.getDeviceState(guest).address?.ip).toMatch(/^10\.0\.30\./);
    const lines = log(net, sim);
    const tagged = new Set(sim.getPacketLog().filter((e) => e.from.device === ap1 && e.to.device === core).map((e) => e.frame.vlan));
    expect([...tagged].sort()).toEqual([10, 30, undefined]);
    // Verwaltung (Native VLAN) ungetaggt.
    expect(lines).toContain('AP1→Core CAPWAP Join Request 10.0.1.10>10.0.1.5');
    sim.ping(nb, '10.0.10.50');
    sim.runUntil(40_000);
    expect(pings(sim, nb)).toBe(4);
    expect(sim.getDeviceState(server).arp?.length).toBeGreaterThan(0);
    // Der Controller kennt die Clients mit SSID und VLAN.
    const clients = sim.getDeviceState(wlc).wlc!.clients;
    expect(clients.map((c) => [c.ap, c.ssid, c.vlan]).sort()).toEqual([['AP1', 'Büro', 10], ['AP1', 'Gäste', 30]]);
  });

  it('Controller fällt aus: AP behält die Funknetze, Clients bleiben erreichbar; danach tritt er wieder bei', () => {
    const { net, wlc, ap1, nb } = office();
    const sim = new Simulation(net.topology);
    sim.runUntil(30_000);
    net.apply((t) => setInterfaceShutdown(t, wlc, 0, true));
    sim.updateTopology(net.topology);
    sim.runUntil(120_000);
    const state = capwapOf(sim, ap1)!;
    expect(state.connected).toBe(false);
    expect(state.phase).toBe('discovery');
    expect(state.wlans.map((w) => w.ssid)).toEqual(['Büro', 'Gäste']);
    expect(sim.getDeviceState(ap1).console.some((l) => l.code === 'capwap.lost')).toBe(true);
    // Lokales Switching: Der Client erreicht sein Gateway weiterhin.
    sim.ping(nb, '10.0.10.1');
    sim.runUntil(130_000);
    expect(pings(sim, nb)).toBe(4);
    net.apply((t) => setInterfaceShutdown(t, wlc, 0, false));
    sim.updateTopology(net.topology);
    sim.runUntil(200_000);
    expect(capwapOf(sim, ap1)).toMatchObject({ phase: 'run', connected: true });
    expect(sim.getDeviceState(wlc).wlc!.aps.find((a) => a.name === 'AP1')?.phase).toBe('run');
  });

  it('Controller sieht einen verschwundenen AP nach dem Echo-Zeitlimit als getrennt', () => {
    const { net, core, wlc } = office();
    const sim = new Simulation(net.topology);
    sim.runUntil(30_000);
    net.apply((t) => setInterfaceShutdown(t, core, 2, true));
    sim.updateTopology(net.topology);
    sim.runUntil(150_000);
    const aps = sim.getDeviceState(wlc).wlc!.aps;
    expect(aps.find((a) => a.name === 'AP2')?.phase).toBe('down');
    expect(aps.find((a) => a.name === 'AP1')?.phase).toBe('run');
  });

  it('Roaming zwischen zwei verwalteten APs: gleiches VLAN, Controller führt den Client nach', () => {
    const { net, nb, wlc, ap2 } = office();
    const sim = new Simulation(net.topology);
    sim.runUntil(30_000);
    const ip = sim.getDeviceState(nb).address?.ip;
    net.apply((t) => moveDevice(t, nb, { x: 900, y: 0 }));
    const decision = roamingTarget(net.topology, nb)!;
    expect(decision).toMatchObject({ to: ap2 });
    net.apply((t) => applyRoaming(t, decision));
    sim.updateTopology(net.topology);
    sim.reassociate(nb);
    sim.runUntil(32_000);
    expect(log(net, sim)).toContain('NB→AP2 WLAN Reassociation Request');
    expect(sim.getDeviceState(nb).address?.ip).toBe(ip);
    sim.ping(nb, '10.0.10.50');
    sim.runUntil(40_000);
    expect(pings(sim, nb)).toBe(4);
    const clients = sim.getDeviceState(wlc).wlc!.clients;
    expect(clients.find((c) => c.ssid === 'Büro')).toMatchObject({ ap: 'AP2', vlan: 10 });
  });

  it('Profil geändert: Controller richtet das WLAN neu ein (neues VLAN), entferntes Profil verschwindet', () => {
    const { net, wlc, ap1 } = office();
    const sim = new Simulation(net.topology);
    sim.runUntil(20_000);
    net.apply((t) => setWlcConfig(t, wlc, { profiles: [{ id: 1, name: 'BUERO', ssid: 'Büro', password: 'geheim123', vlan: 30, band: 'both' }] }));
    sim.updateTopology(net.topology);
    sim.runUntil(22_000);
    expect(capwapOf(sim, ap1)?.wlans).toEqual([{ id: 1, ssid: 'Büro', vlan: 30 }]);
    // Der Gast-Client verliert sein Netz.
    expect(capwapOf(sim, ap1)?.clients.map((c) => [c.ssid, c.vlan])).toEqual([['Büro', 30]]);
  });

  it('PoE: Access Point ohne Strom tritt nicht bei, mit PoE am Switch schon', () => {
    const { net, core, wlc, ap1 } = office();
    net.apply((t) => setPowerSource(t, ap1, 'poe'));
    let sim = new Simulation(net.topology);
    sim.runUntil(20_000);
    expect(capwapOf(sim, ap1)?.phase ?? 'idle').toBe('idle');
    expect(sim.getDeviceState(wlc).wlc!.aps.map((a) => a.name)).toEqual(['AP2']);
    net.apply((t) => setPoe(t, core, { standard: 'at', budget: 120 }));
    sim = new Simulation(net.topology);
    sim.runUntil(20_000);
    expect(capwapOf(sim, ap1)).toMatchObject({ phase: 'run' });
  });

  it('eigenständige Access Points verhalten sich wie bisher (kein CAPWAP, kein Trunk)', () => {
    const { net, ap1, ap2 } = office();
    for (const ap of [ap1, ap2]) net.apply((t) => setApMode(t, ap, { mode: 'standalone' }));
    const sim = new Simulation(net.topology);
    sim.runUntil(20_000);
    expect(log(net, sim).some((l) => l.includes('CAPWAP'))).toBe(false);
    expect(capwapOf(sim, ap1)).toBeUndefined();
  });
});

group('wlcReport (für eigene Controller-Oberflächen)', () => {
  it('fasst Controller, Access Points und Clients zusammen; zugeordnete, nicht beigetretene APs erscheinen auch', async () => {
    const { wlcReport } = await import('./wlc-report');
    const { net, wlc, ap1, ap2, nb } = office();
    net.apply((t) => setPowerSource(t, ap2, 'poe'));
    const sim = new Simulation(net.topology);
    sim.runUntil(30_000);
    const report = wlcReport(net.topology, sim)!;
    expect(report).toMatchObject({ id: wlc, name: 'WLC', ip: '10.0.1.5' });
    expect(report.profiles.map((p) => [p.ssid, p.vlan, p.secured])).toEqual([['Büro', 10, true], ['Gäste', 30, false]]);
    expect(JSON.stringify(report)).not.toContain('geheim123');
    expect(report.aps.map((a) => [a.id, a.phase, a.ssids.length, a.clients])).toEqual([[ap1, 'run', 2, 2], [ap2, 'idle', 0, 0]]);
    expect(report.clients.find((c) => c.id === nb)).toMatchObject({ name: 'NB', ap: 'AP1', apId: ap1, ssid: 'Büro', vlan: 10, ip: expect.stringMatching(/^10\.0\.10\./) });
    expect(wlcReport(net.topology, sim, ap1)).toBeNull();
  });
});
