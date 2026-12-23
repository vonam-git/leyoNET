import { describe as group, expect, it } from 'vitest';
import { getDevice, setApMode, setWifiClient, setWlan } from '../model/topology';
import type { Topology } from '../model/types';
import { NetBuilder } from '../sim/testing';
import { Simulation } from '../sim/simulation';
import { applyConfigText, execute, runningConfig, startSession, type CliSession } from './cli';
import { option43Hex, parseOption43Hex } from './wlc';

function run(topology: Topology, device: string, lines: string[], state?: () => ReturnType<Simulation['getDeviceState']>) {
  let session: CliSession = startSession(getDevice(topology, device)!).session;
  const output: string[] = [];
  for (const line of lines) {
    const result = execute(session, line, { topology, state: state?.() });
    output.push(...result.lines);
    if (result.topology) topology = result.topology;
    session = result.session;
  }
  return { topology, output, session };
}

group('Befehlszeile WLAN-Controller und Access Point', () => {
  it('richtet am Controller Adresse, WLANs und AP-Gruppen ein und schreibt sie in die Konfiguration', () => {
    const net = new NetBuilder();
    const wlc = net.add('wlc', 'WLC');
    const { topology, output, session } = run(net.topology, wlc, [
      'enable',
      'configure terminal',
      'interface eth0',
      'ip address 10.0.1.5 255.255.255.0',
      'exit',
      'ip default-gateway 10.0.1.1',
      'wlan 1 BUERO Büro',
      'security wpa2 psk geheim123',
      'vlan 10',
      'no shutdown',
      'exit',
      'wlan 2 GAESTE Gäste WLAN',
      'vlan 30',
      'band 2.4',
      'no broadcast-ssid',
      'security wpa2 psk kurz',
      'exit',
      'ap group Lager',
      'wlan GAESTE',
      'wlan 9',
      'exit',
      'ap name AP1 group Lager',
      'ap name AP2 group Fehlt',
    ]);
    expect(session.mode).toBe('config');
    expect(output).toContain('% No WLAN "9"');
    expect(output).toContain('% WPA2 password must have 8 to 63 characters');
    expect(output.some((l) => l.startsWith('%') && l.includes('Fehlt'))).toBe(true);
    const device = getDevice(topology, wlc)!;
    expect(device.interfaces[0]).toMatchObject({ ip: '10.0.1.5', mask: '255.255.255.0' });
    expect(device.gateway).toBe('10.0.1.1');
    expect(device.wlc).toEqual({
      profiles: [
        { id: 1, name: 'BUERO', ssid: 'Büro', password: 'geheim123', vlan: 10, band: 'both' },
        { id: 2, name: 'GAESTE', ssid: 'Gäste WLAN', vlan: 30, band: '2.4', hidden: true },
      ],
      groups: [{ name: 'Lager', profiles: [2] }],
      aps: [{ ap: 'AP1', group: 'Lager' }],
    });
    const config = runningConfig(device).join('\n');
    expect(config).toContain('interface eth0\n ip address 10.0.1.5/24');
    expect(config).toContain('ip default-gateway 10.0.1.1');
    expect(config).toContain('wlan 1 BUERO Büro\n vlan 10\n security wpa2 psk geheim123\n no shutdown');
    expect(config).toContain('wlan 2 GAESTE Gäste WLAN\n vlan 30\n band 2.4\n no broadcast-ssid');
    expect(config).toContain('ap group Lager\n wlan GAESTE');
    expect(config).toContain('ap name AP1 group Lager');
    // Running-Config lässt sich wieder einlesen (copy … running-config, Startkonfiguration).
    const fresh = new NetBuilder();
    const other = fresh.add('wlc', 'WLC');
    const replayed = applyConfigText(fresh.topology, other, runningConfig(device).join('\n'));
    expect(replayed.errors).toEqual([]);
    const copy = getDevice(replayed.topology, other)!;
    expect(copy.wlc).toEqual(device.wlc);
    expect(copy.gateway).toBe('10.0.1.1');
    // Show-Befehle ohne Simulation.
    const shown = run(topology, wlc, ['show wlan summary', 'show ap group', 'show ap summary']).output.join('\n');
    expect(shown).toContain('Number of WLANs: 2');
    expect(shown).toMatch(/1 +BUERO +Büro +10 +both +WPA2-PSK +yes/);
    expect(shown).toContain('AP group default: all WLANs (BUERO, GAESTE)');
    expect(shown).toContain('AP group Lager: GAESTE');
    expect(shown).toContain('only available while the simulation is running');
  });

  it('richtet WPA3, Enterprise und Gäste-Isolation ein und schreibt sie in die Konfiguration', () => {
    const net = new NetBuilder();
    const wlc = net.add('wlc', 'WLC');
    const { topology } = run(net.topology, wlc, [
      'enable',
      'configure terminal',
      'wlan 1 BUERO Büro',
      'security wpa3 sae geheim123',
      'vlan 10',
      'exit',
      'wlan 2 FIRMA Firma',
      'security wpa2 enterprise radius 192.168.1.10',
      'vlan 20',
      'exit',
      'wlan 3 GAST Gäste',
      'no security',
      'client-isolation',
      'vlan 30',
      'exit',
    ]);
    const device = getDevice(topology, wlc)!;
    expect(device.wlc?.profiles).toEqual([
      { id: 1, name: 'BUERO', ssid: 'Büro', security: 'wpa3', password: 'geheim123', vlan: 10, band: 'both' },
      { id: 2, name: 'FIRMA', ssid: 'Firma', security: 'wpa2-enterprise', radius: '192.168.1.10', vlan: 20, band: 'both' },
      { id: 3, name: 'GAST', ssid: 'Gäste', guest: true, vlan: 30, band: 'both' },
    ]);
    const config = runningConfig(device).join('\n');
    expect(config).toContain(' security wpa3 sae geheim123');
    expect(config).toContain(' security wpa2 enterprise radius 192.168.1.10');
    expect(config).toContain('wlan 3 GAST Gäste\n vlan 30\n client-isolation');
    // Running-Config wieder einlesbar.
    const fresh = new NetBuilder();
    const other = fresh.add('wlc', 'WLC');
    const replayed = applyConfigText(fresh.topology, other, config);
    expect(replayed.errors).toEqual([]);
    expect(getDevice(replayed.topology, other)!.wlc).toEqual(device.wlc);
    // Übersicht zeigt die Verfahren.
    const shown = run(topology, wlc, ['show wlan summary']).output.join('\n');
    expect(shown).toMatch(/BUERO.+WPA3-SAE/);
    expect(shown).toMatch(/FIRMA.+WPA2-Ent/);
  });

  it('entfernt WLANs und Gruppen', () => {
    const net = new NetBuilder();
    const wlc = net.add('wlc', 'WLC');
    const { topology } = run(net.topology, wlc, ['en', 'conf t', 'wlan 1 A Eins', 'exit', 'wlan 2 B Zwei', 'exit', 'ap group G', 'wlan A', 'wlan 2', 'no wlan A', 'exit', 'no wlan 1', 'no ap group G']);
    expect(getDevice(topology, wlc)?.wlc).toEqual({ profiles: [{ id: 2, name: 'B', ssid: 'Zwei', vlan: 1, band: 'both' }] });
  });

  it('Access Point: Betriebsart, Controller und feste Adresse (auch im Konfigurationsmodus, für gespeicherte Konfigurationen)', () => {
    const net = new NetBuilder();
    const ap = net.add('accesspoint', 'AP1');
    net.apply((t) => setWlan(t, ap, { ssid: 'Alt', band: '5', channel: 36 }));
    const shown = run(net.topology, ap, ['show capwap client']).output.join('\n');
    expect(shown).toContain('autonomous');
    const { topology, output } = run(net.topology, ap, ['enable', 'capwap ap controller ip address 10.0.1.5', 'capwap ap ip default-gateway 10.0.1.1', 'capwap ap ip address 10.0.1.21 255.255.255.0', 'capwap ap ip default-gateway 10.0.1.1']);
    expect(output).toEqual(['% Set a fixed address first: capwap ap ip address <ip> <mask>']);
    expect(getDevice(topology, ap)?.wlan).toEqual({ ssid: 'Alt', band: '5', channel: 36, mode: 'managed', controller: '10.0.1.5', ip: '10.0.1.21', mask: '255.255.255.0', gateway: '10.0.1.1' });
    const config = runningConfig(getDevice(topology, ap)!).join('\n');
    expect(config).toContain('capwap ap lightweight\ncapwap ap controller ip address 10.0.1.5\ncapwap ap ip address 10.0.1.21 255.255.255.0\ncapwap ap ip default-gateway 10.0.1.1');
    expect(config.match(/^interface /gm)).toHaveLength(1);
    const fresh = new NetBuilder();
    const other = fresh.add('accesspoint', 'AP1');
    const replayed = applyConfigText(fresh.topology, other, config);
    expect(replayed.errors).toEqual([]);
    expect(getDevice(replayed.topology, other)?.wlan).toMatchObject({ mode: 'managed', controller: '10.0.1.5', ip: '10.0.1.21' });
    const cleared = run(topology, ap, ['en', 'clear capwap ap ip address', 'clear capwap ap controller ip address']).topology;
    expect(getDevice(cleared, ap)?.wlan).toEqual({ ssid: 'Alt', band: '5', channel: 36, mode: 'managed' });
    const back = run(cleared, ap, ['en', 'capwap ap autonomous']).topology;
    expect(getDevice(back, ap)?.wlan).toEqual({ ssid: 'Alt', band: '5', channel: 36 });
  });

  it('DHCP-Pool mit Option 43 (als Adresse oder im Cisco-Format hex f104…)', () => {
    const net = new NetBuilder();
    const r = net.router('R1', ['10.0.1.1/24']);
    const { topology, output } = run(net.topology, r, ['en', 'conf t', 'ip dhcp pool AP', 'network 10.0.1.0 255.255.255.0', 'option 43 hex f1040a000105', 'option 43 hex 1234']);
    expect(output.some((l) => l.includes('f104'))).toBe(true);
    expect(getDevice(topology, r)?.dhcpPools?.[0]?.wlc).toBe('10.0.1.5');
    expect(runningConfig(getDevice(topology, r)!).join('\n')).toContain(' option 43 ip 10.0.1.5');
    expect(parseOption43Hex(option43Hex('192.168.10.5'))).toBe('192.168.10.5');
    expect(parseOption43Hex('f1050a000105')).toBeNull();
  });

  it('zeigt in der Simulation APs, Clients und den Zustand am AP', () => {
    const net = new NetBuilder();
    const wlc = net.add('wlc', 'WLC');
    const sw = net.add('switch', 'SW');
    const ap = net.add('accesspoint', 'AP1');
    const nb = net.dhcpClient('NB');
    net.apply((x) => setWifiClient(x, nb, { ssid: 'Büro', password: 'geheim123' }));
    let t = run(net.topology, wlc, ['en', 'conf t', 'int eth0', 'ip address 10.0.1.5/24', 'exit', 'wlan 1 BUERO Büro', 'security wpa2 psk geheim123']).topology;
    t = run(t, ap, ['en', 'capwap ap controller ip address 10.0.1.5', 'capwap ap ip address 10.0.1.21 255.255.255.0']).topology;
    net.topology = t;
    net.apply((x) => setApMode(x, ap, { mode: 'managed', controller: '10.0.1.5', ip: '10.0.1.21', mask: '255.255.255.0' }));
    net.link(wlc, sw);
    net.link(ap, sw);
    net.link(nb, ap, 'wireless');
    const sim = new Simulation(net.topology);
    sim.runUntil(10_000);
    const atWlc = run(net.topology, wlc, ['show ap summary', 'show client summary'], () => sim.getDeviceState(wlc)).output.join('\n');
    expect(atWlc).toContain('Number of APs: 1');
    expect(atWlc).toMatch(/AP1 +10\.0\.1\.21 +Run +default +5GHz +1 +1/);
    expect(atWlc).toContain('Number of Clients: 1');
    const atAp = run(net.topology, ap, ['show capwap client'], () => sim.getDeviceState(ap)).output.join('\n');
    expect(atAp).toContain('CAPWAP state          : Run');
    expect(atAp).toContain('Controller            : WLC (10.0.1.5)');
    expect(atAp).toContain('Discovery             : configured');
    expect(atAp).toMatch(/1 +Büro +VLAN 1/);
    expect(atAp).toContain('Clients: 1');
  });
});
