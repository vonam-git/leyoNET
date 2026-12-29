import { describe as group, expect, it } from 'vitest';
import { setDnsProxy } from '../model/topology';
import { parseProject, serializeProject } from '../io/project';
import { Simulation } from './simulation';
import { NetBuilder, unwrap } from './testing';

const consoleOf = (sim: Simulation, id: string, prefix: string) => sim.getDeviceState(id).console.filter((l) => l.code.startsWith(prefix));

/** Client -- Router (DNS-Weiterleiter) -- Upstream-DNS. Client fragt den Router, der leitet weiter. */
function proxy() {
  const net = new NetBuilder();
  const upstream = net.host('DNS', '203.0.113.53', '24');
  net.dnsServer(upstream, [['www.example.com', '203.0.113.80']]);
  const r = net.router('R', ['203.0.113.1/24', '192.168.1.1/24']);
  net.topology = unwrap(setDnsProxy(net.topology, r, '203.0.113.53'));
  const pc = net.host('PC', '192.168.1.10', '24', '192.168.1.1');
  net.setDns(pc, '192.168.1.1');
  net.link(upstream, r); // Upstream <-> R Anschluss 0 (WAN)
  net.link(pc, r); // PC <-> R Anschluss 1 (LAN)
  return { net, r, pc, upstream };
}

group('DNS-Weiterleiter am Router', () => {
  it('beantwortet eine Anfrage an den Router, indem er sie an den Upstream weiterreicht', () => {
    const { net, r, pc, upstream } = proxy();
    const sim = new Simulation(net.topology);
    sim.runCommand(pc, 'nslookup www.example.com');
    sim.runUntilIdle();
    expect(consoleOf(sim, pc, 'nslookup.answer')[0]?.params).toMatchObject({ name: 'www.example.com', ip: '203.0.113.80' });
    // Der Router hat weitergeleitet, der Upstream autorisierend geantwortet.
    expect(consoleOf(sim, r, 'dnsServer.forward')).toHaveLength(1);
    expect(consoleOf(sim, upstream, 'dnsServer.answer').length).toBeGreaterThanOrEqual(1);
  });

  it('ohne dnsForwarder antwortet der Router nicht als DNS (Port nicht erreichbar)', () => {
    const { net, pc } = proxy();
    // Weiterleiter wieder entfernen.
    net.topology = unwrap(setDnsProxy(net.topology, net.topology.devices.find((d) => d.name === 'R')!.id, ''));
    const sim = new Simulation(net.topology);
    sim.runCommand(pc, 'nslookup www.example.com');
    sim.runUntilIdle();
    expect(consoleOf(sim, pc, 'nslookup.answer')).toHaveLength(0);
  });

  it('bleibt beim Speichern und Laden erhalten', () => {
    const { net } = proxy();
    const back = parseProject(serializeProject(net.topology));
    expect(back.ok).toBe(true);
    const r = back.ok ? back.topology.devices.find((d) => d.name === 'R') : undefined;
    expect(r?.dnsForwarder).toBe('203.0.113.53');
  });
});
