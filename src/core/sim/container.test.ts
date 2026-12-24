import { describe, expect, it } from 'vitest';
import { configureHost, setContainerHost } from '../model/topology';
import { Simulation } from './simulation';
import { NetBuilder } from './testing';

function serverHost(net: NetBuilder, name: string, ip: string): string {
  const id = net.add('server', name);
  net.apply((t) => configureHost(t, id, { ip, mask: '255.255.255.0', gateway: '192.168.1.1' }));
  return id;
}

describe('Container-Host', () => {
  it('ein veröffentlichter Port erreicht die Webseite des Containers', () => {
    const net = new NetBuilder();
    const pc = net.host('PC', '192.168.1.10', '24', '192.168.1.1');
    const host = serverHost(net, 'Container-Host', '192.168.1.20');
    const sw = net.add('switch', 'Switch');
    net.link(pc, sw);
    net.link(host, sw);
    net.apply((t) => setContainerHost(t, host, {
      subnet: '172.17.0.0/16',
      gateway: '172.17.0.1',
      containers: [
        { name: 'web1', image: 'webserver', ip: '172.17.0.2', publish: [{ hostPort: 8080, containerPort: 80 }], web: [{ path: '/index.html', content: '<h1>Container web1</h1>' }] },
        { name: 'web2', image: 'webserver', ip: '172.17.0.3', publish: [{ hostPort: 8081, containerPort: 80 }], web: [{ path: '/index.html', content: '<h1>Container web2</h1>' }] },
      ],
    }));
    const sim = new Simulation(net.topology);
    sim.browse(pc, 'http://192.168.1.20:8080/');
    sim.runUntil(6000);
    expect(sim.getDeviceState(pc).browser?.response?.body ?? '').toContain('web1');

    const sim2 = new Simulation(net.topology);
    sim2.browse(pc, 'http://192.168.1.20:8081/');
    sim2.runUntil(6000);
    expect(sim2.getDeviceState(pc).browser?.response?.body ?? '').toContain('web2');
  });

  it('lehnt eine Container-Adresse ausserhalb des Bridge-Netzes ab', () => {
    const net = new NetBuilder();
    const host = serverHost(net, 'Container-Host', '192.168.1.20');
    const bad = setContainerHost(net.topology, host, { subnet: '172.17.0.0/16', gateway: '172.17.0.1', containers: [{ name: 'x', ip: '10.0.0.5' }] });
    expect(bad.ok).toBe(false);
  });
});
