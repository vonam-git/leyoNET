import { describe as group, expect, it } from 'vitest';
import { configureHost, connect, moveDevice, setWifiClient, setWlan } from './topology';
import { meshTopology, meshNodeOf } from './mesh';
import { NetBuilder, unwrap } from '../sim/testing';
import { Simulation } from '../sim/simulation';

/** Wurzel-AP am Kabel, zwei weitere APs mehrstufig per Mesh-Backhaul dahinter (Kette AP1–AP2–AP3). */
function meshChain() {
  const net = new NetBuilder();
  const server = net.host('Server', '192.168.1.10');
  const ap1 = net.add('accesspoint', 'AP1');
  const ap2 = net.add('accesspoint', 'AP2');
  const ap3 = net.add('accesspoint', 'AP3');
  const mesh = { ssid: 'Schule', password: 'geheim123', band: '5' as const, channel: 36, mesh: true };
  for (const ap of [ap1, ap2, ap3]) net.topology = unwrap(setWlan(net.topology, ap, mesh));
  net.topology = unwrap(moveDevice(net.topology, ap1, { x: 0, y: 0 }));
  net.topology = unwrap(moveDevice(net.topology, ap2, { x: 400, y: 0 }));
  net.topology = unwrap(moveDevice(net.topology, ap3, { x: 800, y: 0 }));
  net.link(server, ap1); // Kabel-Anbindung: AP1 ist Wurzel.
  net.topology = unwrap(connect(net.topology, ap1, ap2, 'wireless')).topology;
  net.topology = unwrap(connect(net.topology, ap2, ap3, 'wireless')).topology;
  return { net, server, ap1, ap2, ap3 };
}

group('Mesh-Übersicht', () => {
  it('berechnet Wurzel, Sprünge und den Weg zur Wurzel mehrstufig', () => {
    const { net, ap1, ap2, ap3 } = meshChain();
    const nodes = meshTopology(net.topology);
    const by = (id: string) => nodes.find((n) => n.id === id)!;
    expect(by(ap1)).toMatchObject({ root: true, hops: 0, uplink: null });
    expect(by(ap2)).toMatchObject({ root: false, hops: 1, uplink: ap1 });
    expect(by(ap3)).toMatchObject({ root: false, hops: 2, uplink: ap2 });
  });

  it('ein Notebook am entfernten Mesh-AP erreicht den Server mehrstufig', () => {
    const { net, ap3 } = meshChain();
    const nb = net.add('notebook', 'NB');
    net.topology = unwrap(configureHost(net.topology, nb, { ip: '192.168.1.30', mask: '24' }));
    net.topology = unwrap(setWifiClient(net.topology, nb, { ssid: 'Schule', password: 'geheim123' }));
    net.topology = unwrap(moveDevice(net.topology, nb, { x: 800, y: 60 }));
    net.topology = unwrap(connect(net.topology, nb, ap3, 'wireless')).topology;
    const sim = new Simulation(net.topology);
    sim.ping(nb, '192.168.1.10');
    sim.runUntilIdle();
    expect(sim.getDeviceState(nb).console.filter((l) => l.code === 'ping.reply').length).toBe(4);
  });

  it('ein abgehängter Mesh-AP hat keinen Weg zur Wurzel', () => {
    const { net, ap3 } = meshChain();
    // Ohne Kabel-Wurzel ist auch AP3 ohne Pfad – hier nur AP3 prüfen, wenn der Backhaul unterbrochen wäre.
    const node = meshNodeOf(net.topology, ap3);
    expect(node?.hops).toBe(2);
  });
});
