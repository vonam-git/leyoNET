import { describe as group, expect, it } from 'vitest';
import { hasCli } from '../cli/cli';
import { parseProject, serializeProject } from '../io/project';
import { devicePrice } from '../model/costs';
import { setPortVlan, setStp, setSvi, setSyslog, setUnmanaged, setCliConfig, setInterfaceShutdown } from '../model/topology';
import { Simulation } from './simulation';
import { NetBuilder, unwrap } from './testing';

const load = (text: string) => {
  const r = parseProject(text);
  if (!r.ok) throw new Error('parse');
  return r.topology;
};

const replies = (sim: Simulation, id: string) => sim.getDeviceState(id).console.filter((l) => l.code === 'ping.reply').length;

group('Unmanaged Switch', () => {
  it('leitet weiter wie ein Switch, lässt sich aber nicht einstellen', () => {
    const net = new NetBuilder();
    const a = net.host('A', '10.0.0.1');
    const b = net.host('B', '10.0.0.2');
    const sw = net.add('switch', 'S1');
    net.link(a, sw);
    net.link(b, sw);
    net.topology = unwrap(setUnmanaged(net.topology, sw, true));
    const sim = new Simulation(net.topology);
    sim.ping(a, '10.0.0.2');
    sim.runUntilIdle();
    expect(replies(sim, a)).toBe(4);
    expect(sim.getDeviceState(sw).macTable?.length).toBe(2);
    for (const r of [setPortVlan(net.topology, sw, 0, 10), setStp(net.topology, sw, true), setSvi(net.topology, sw, 1, '10.0.0.10', '255.255.255.0'), setSyslog(net.topology, sw, '10.0.0.1'), setCliConfig(net.topology, sw, {}), setInterfaceShutdown(net.topology, sw, 0, true)]) {
      expect(r.ok ? 'ok' : r.error.code).toBe('unmanagedSwitch');
    }
    const device = net.topology.devices.find((d) => d.id === sw)!;
    expect(hasCli(device)).toBe(false);
    expect(hasCli('switch')).toBe(true);
  });

  it('Umstellen entfernt VLANs, STP, Verwaltungsadresse und Schutz; zurück auf managed ist leer', () => {
    const net = new NetBuilder();
    const sw = net.add('switch', 'S1');
    let t = unwrap(setPortVlan(net.topology, sw, 0, 10));
    t = unwrap(setStp(t, sw, true));
    t = unwrap(setSvi(t, sw, 1, '10.0.0.10', '255.255.255.0'));
    t = unwrap(setUnmanaged(t, sw, true));
    const d = t.devices.find((x) => x.id === sw)!;
    expect(d.unmanaged).toBe(true);
    expect(d.stp).toBeUndefined();
    expect(d.svis).toBeUndefined();
    expect(d.interfaces[0]!.vlan).toBeUndefined();
    const back = unwrap(setUnmanaged(t, sw, false)).devices.find((x) => x.id === sw)!;
    expect(back.unmanaged).toBeUndefined();
    expect(back.svis).toBeUndefined();
    const router = net.add('router', 'R1');
    expect(setUnmanaged(net.topology, router, true).ok).toBe(false);
  });

  it('Projektdatei: Feld bleibt erhalten, Verwaltungs-Einstellungen einer manipulierten Datei fallen weg', () => {
    const net = new NetBuilder();
    const sw = net.add('switch', 'S1');
    const t = unwrap(setUnmanaged(net.topology, sw, true));
    const again = load(serializeProject(t));
    expect(again.devices[0]!.unmanaged).toBe(true);
    const raw = JSON.parse(serializeProject(t));
    raw.topology.devices[0].stp = true;
    raw.topology.devices[0].interfaces[0].vlan = 10;
    const loaded = load(JSON.stringify(raw)).devices[0]!;
    expect(loaded.stp).toBeUndefined();
    expect(loaded.interfaces[0]!.vlan).toBeUndefined();
    // Alte Projekte ohne Angabe bleiben managed.
    expect(load(serializeProject(net.topology)).devices[0]!.unmanaged).toBeUndefined();
  });

  it('ohne Spanning Tree: Schleife aus unmanaged Switches führt zum Broadcast-Sturm', () => {
    const net = new NetBuilder();
    const pc1 = net.host('PC1', '10.0.0.1');
    const [s1, s2] = ['S1', 'S2'].map((name) => net.add('switch', name)) as [string, string];
    net.link(pc1, s1);
    net.link(s1, s2);
    net.link(s2, s1);
    for (const s of [s1, s2]) net.topology = unwrap(setUnmanaged(net.topology, s, true));
    const sim = new Simulation(net.topology);
    sim.ping(pc1, '10.0.0.99');
    sim.runUntil(300);
    expect(sim.stormingDevices().length).toBeGreaterThan(0);
  });

  it('kostet deutlich weniger als ein managed Switch', () => {
    const ports = Array.from({ length: 8 }, (_, i) => ({ index: i, mac: '' }));
    expect(devicePrice({ type: 'switch', interfaces: ports, unmanaged: true })).toBeLessThan(devicePrice({ type: 'switch', interfaces: ports }) / 2);
  });
});
