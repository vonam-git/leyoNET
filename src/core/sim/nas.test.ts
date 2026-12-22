import { describe as group, expect, it } from 'vitest';
import { setInterfaceAddress, setInterfaceCount } from '../model/topology';
import { Simulation } from './simulation';
import { NetBuilder } from './testing';

const replies = (sim: Simulation, id: string) => sim.getDeviceState(id).console.filter((l) => l.code === 'ping.reply');

/**
 * NAS mit zwei Anschlüssen, je in einem eigenen Netz (Multihoming). Jeder Anschluss ist unter
 * seiner eigenen Adresse erreichbar. Nutzt den vorhandenen L3-Stack (IpNode) für mehrere Anschlüsse.
 */
group('NAS', () => {
  it('ist über jeden einzeln adressierten Anschluss erreichbar (Multihoming)', () => {
    const net = new NetBuilder();
    const nas = net.add('nas', 'NAS');
    net.apply((t) => setInterfaceCount(t, nas, 2));
    net.apply((t) => setInterfaceAddress(t, nas, 0, '192.168.1.20', '24'));
    net.apply((t) => setInterfaceAddress(t, nas, 1, '192.168.2.20', '24'));

    const pc1 = net.host('PC1', '192.168.1.10', '24', '192.168.1.20');
    const pc2 = net.host('PC2', '192.168.2.10', '24', '192.168.2.20');
    const s1 = net.add('switch', 'S1');
    const s2 = net.add('switch', 'S2');
    net.link(nas, s1); // Anschluss 0 → Netz 1
    net.link(nas, s2); // Anschluss 1 → Netz 2
    net.link(pc1, s1);
    net.link(pc2, s2);

    const sim = new Simulation(net.topology);
    sim.ping(pc1, '192.168.1.20');
    sim.ping(pc2, '192.168.2.20');
    sim.runUntilIdle();

    expect(replies(sim, pc1)).toHaveLength(4);
    expect(replies(sim, pc2)).toHaveLength(4);
  });

  it('kann wie ein Server Dienste anbieten (Webserver)', () => {
    const net = new NetBuilder();
    const nas = net.add('nas', 'NAS');
    net.apply((t) => setInterfaceAddress(t, nas, 0, '192.168.1.20', '24'));
    net.webServer(nas, { '/index.html': 'Dateiablage' });
    const pc = net.host('PC', '192.168.1.10', '24', '192.168.1.20');
    const sw = net.add('switch', 'S1');
    net.link(nas, sw);
    net.link(pc, sw);

    const sim = new Simulation(net.topology);
    sim.browse(pc, 'http://192.168.1.20/index.html');
    sim.runUntilIdle();
    expect(sim.getDeviceState(pc).browser?.response?.body).toContain('Dateiablage');
  });
});
