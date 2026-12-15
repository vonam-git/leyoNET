import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Simulation, configureHost, moveDevice, parseProject, serializeProject, setDot1x, setDot1xSupplicant, setRadiusClient, setRadiusServer, setSvi, type Topology } from '../core';
import { NetBuilder } from '../core/sim/testing';

const FILE = 'docs/beispiele/dot1x.json';

/**
 * 802.1X am Zugangs-Switch: PC 1 hat einen Supplicant mit gültigen Daten und wird freigegeben,
 * PC 2 hat keinen – sein Port bleibt gesperrt. Der RADIUS-Server prüft die Anmeldungen.
 */
function buildDot1xDemo(): Topology {
  const net = new NetBuilder();
  const sw = net.add('l3switch', 'Switch');
  const pc1 = net.add('pc', 'PC 1');
  const pc2 = net.add('pc', 'PC 2');
  const server = net.add('server', 'RADIUS-Server');
  net.link(pc1, sw); // Port 0
  net.link(pc2, sw); // Port 1
  net.link(server, sw); // Port 2
  net.apply((t) => moveDevice(t, sw, { x: 420, y: 240 }));
  net.apply((t) => moveDevice(t, pc1, { x: 120, y: 120 }));
  net.apply((t) => moveDevice(t, pc2, { x: 120, y: 360 }));
  net.apply((t) => moveDevice(t, server, { x: 720, y: 240 }));
  net.apply((t) => configureHost(t, pc1, { ip: '192.168.1.10', mask: '24', gateway: '192.168.1.1' }));
  net.apply((t) => configureHost(t, pc2, { ip: '192.168.1.11', mask: '24', gateway: '192.168.1.1' }));
  net.apply((t) => configureHost(t, server, { ip: '192.168.1.5', mask: '24', gateway: '192.168.1.1' }));
  net.apply((t) => setSvi(t, sw, 1, '192.168.1.1', '24'));
  net.apply((t) => setRadiusServer(t, server, { secret: 'r-geheim', users: [{ user: 'alice', pass: 'geheim' }] }));
  net.apply((t) => setRadiusClient(t, sw, '192.168.1.5', 'r-geheim'));
  net.apply((t) => setDot1x(t, sw, 0, true));
  net.apply((t) => setDot1x(t, sw, 1, true));
  net.apply((t) => setDot1xSupplicant(t, pc1, { user: 'alice', pass: 'geheim' }));
  return net.topology;
}

describe('Demo 802.1X / RADIUS', () => {
  const topology = buildDot1xDemo();
  const json = serializeProject(topology) + '\n';

  it('Projektdatei ist aktuell (neu schreiben: DOT1X_DEMO=1 npx vitest run src/ui/dot1xDemo.test.ts)', () => {
    if (process.env.DOT1X_DEMO === '1' || !existsSync(FILE)) writeFileSync(FILE, json);
    expect(readFileSync(FILE, 'utf8')).toBe(json);
    expect(parseProject(json).ok).toBe(true);
  });

  it('PC 1 meldet sich an und darf, PC 2 ohne Supplicant bleibt gesperrt', () => {
    const sim = new Simulation(topology);
    const id = (name: string) => topology.devices.find((d) => d.name === name)!.id;
    sim.runUntil(8000);
    sim.ping(id('PC 1'), '192.168.1.5');
    sim.ping(id('PC 2'), '192.168.1.5');
    sim.runUntil(sim.now + 6000);
    const replies = (name: string) => sim.getDeviceState(id(name)).console.filter((l) => l.code === 'ping.reply').length;
    expect(replies('PC 1')).toBeGreaterThan(0);
    expect(replies('PC 2')).toBe(0);
    const sessions = sim.getDeviceState(id('Switch')).dot1x ?? [];
    expect(sessions.some((s) => s.port === 0 && s.authorized && s.user === 'alice')).toBe(true);
  });
});
