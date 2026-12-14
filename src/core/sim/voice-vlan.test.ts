import { describe, expect, it } from 'vitest';
import { configureHost, setDhcpExcluded, setDhcpPool, setPortVlan, setPowerSource, setSipServer, setSvi, setVoiceVlan, setVoip } from '../model/topology';
import { parseProject, serializeProject } from '../io/project';
import { dissect } from '../wire/encode';
import { execute, runningConfig, startSession, type CliSession } from '../cli/cli';
import { getDevice } from '../model/topology';
import { Simulation } from './simulation';
import { NetBuilder } from './testing';

/**
 * Layer-3-Switch mit Daten-VLAN 10 und Voice-VLAN 20 (DHCP-Pools für beide). Zwei Telefone mit
 * DHCP an Access-Ports im VLAN 10; die Anlage 192.168.20.5 im VLAN 20.
 */
function office(voice: boolean) {
  const net = new NetBuilder();
  const sw = net.add('l3switch', 'Core');
  const phones: string[] = [];
  for (const n of ['201', '202']) {
    const id = net.dhcpClient(`Tel ${n}`, 'ipphone');
    net.apply((t) => setPowerSource(t, id, 'local'));
    net.apply((t) => setVoip(t, id, { number: n, server: '192.168.20.5' }));
    net.link(id, sw);
    phones.push(id);
  }
  const pbx = net.add('pc', 'Anlage');
  net.apply((t) => configureHost(t, pbx, { ip: '192.168.20.5', mask: '24', gateway: '192.168.20.1' }));
  net.apply((t) => setSipServer(t, pbx, true));
  net.link(pbx, sw);
  for (const port of [0, 1]) {
    net.apply((t) => setPortVlan(t, sw, port, 10));
    if (voice) net.apply((t) => setVoiceVlan(t, sw, port, 20));
  }
  net.apply((t) => setPortVlan(t, sw, 2, 20));
  net.apply((t) => setSvi(t, sw, 10, '192.168.10.1', '24'));
  net.apply((t) => setSvi(t, sw, 20, '192.168.20.1', '24'));
  net.apply((t) => setDhcpPool(t, sw, 'DATEN', { name: 'DATEN', network: '192.168.10.0', mask: '/24', gateway: '192.168.10.1' }));
  net.apply((t) => setDhcpPool(t, sw, 'VOICE', { name: 'VOICE', network: '192.168.20.0', mask: '/24', gateway: '192.168.20.1' }));
  net.apply((t) => setDhcpExcluded(t, sw, '192.168.20.1', '192.168.20.9'));
  return { net, sw, phones, pbx };
}

describe('Voice-VLAN mit LLDP-MED', () => {
  it('das Telefon lernt per LLDP-MED das Voice-VLAN, holt dort eine Adresse und sendet mit Tag', () => {
    const { net, phones } = office(true);
    const sim = new Simulation(net.topology);
    sim.runUntil(10_000);
    const a = sim.getDeviceState(phones[0]!);
    expect(a.address?.ip).toMatch(/^192\.168\.20\./);
    expect(a.console.some((l) => l.code === 'lldp.voiceVlan')).toBe(true);
    const lldp = sim.getPacketLog().find((e) => e.frame.payload.kind === 'lldp')!;
    const bytes = dissect(lldp.frame);
    expect(bytes.layers.some((l) => l.protocol === 'LLDP')).toBe(true);
    // Network Policy: Anwendung 1 (Voice), dann U=0, T=1, VLAN 20, Priorität 5, DSCP 46.
    const policy = (1 << 22) | (20 << 9) | (5 << 6) | 46;
    const hex = [...bytes.bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
    expect(hex).toContain('0012bb0201' + policy.toString(16).padStart(6, '0'));
    const tagged = sim.getPacketLog().some((e) => e.from.device === phones[0] && e.frame.vlan === 20 && e.frame.pcp === 5);
    expect(tagged).toBe(true);
    // Gespräch über die Anlage im Voice-VLAN.
    sim.call(phones[0]!, '202', 2);
    sim.runUntil(sim.now + 5000);
    expect(sim.getDeviceState(phones[0]!).voip?.call?.stats.received).toBeGreaterThan(50);
  });

  it('ohne Voice-VLAN bleibt das Telefon im Daten-VLAN und sendet ohne Tag', () => {
    const { net, phones } = office(false);
    const sim = new Simulation(net.topology);
    sim.runUntil(10_000);
    expect(sim.getDeviceState(phones[0]!).address?.ip).toMatch(/^192\.168\.10\./);
    expect(sim.getPacketLog().some((e) => e.frame.payload.kind === 'lldp')).toBe(false);
  });

  it('prüft das Voice-VLAN und speichert es in der Projektdatei', () => {
    const { net, sw } = office(true);
    expect(setVoiceVlan(net.topology, sw, 0, 10).ok).toBe(false);
    expect(setVoiceVlan(net.topology, sw, 0, 5000).ok).toBe(false);
    const back = parseProject(serializeProject(net.topology));
    expect(back.ok && back.topology.devices.find((d) => d.id === sw)?.interfaces[0]?.voiceVlan).toBe(20);
  });
});

describe('Voice-VLAN auf der Befehlszeile', () => {
  it('«switchport voice vlan 20» setzt das Voice-VLAN und steht in der laufenden Konfiguration', () => {
    const { net, sw } = office(false);
    let topology = net.topology;
    let session: CliSession = startSession(getDevice(topology, sw)!).session;
    for (const line of ['en', 'conf t', 'interface port1', 'switchport voice vlan 20', 'interface port2', 'switchport voice vlan 10', 'end']) {
      const r = execute(session, line, { topology });
      if (r.topology) topology = r.topology;
      session = r.session;
    }
    expect(getDevice(topology, sw)?.interfaces[0]?.voiceVlan).toBe(20);
    expect(getDevice(topology, sw)?.interfaces[1]?.voiceVlan).toBeUndefined();
    expect(runningConfig(getDevice(topology, sw)!).join('\n')).toContain(' switchport voice vlan 20');
  });
});
