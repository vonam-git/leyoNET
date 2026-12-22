import { describe as group, expect, it } from 'vitest';
import { configureHost, getDevice, setCliConfig, setInterfaceDescription, setMgmtApi } from '../model/topology';
import { Simulation } from './simulation';
import { NetBuilder, unwrap as u } from './testing';
import { evaluateGoal } from '../tasks/tasks';
import { applyConfigPath, configModel } from '../net/netconf';
import type { Topology } from '../model/types';

/** PC — SW — Router R1 (NETCONF + RESTCONF, Benutzer admin:secret). */
function net(restconf = false) {
  const b = new NetBuilder();
  const r1 = b.router('R1', ['192.168.1.1/24']);
  b.topology = u(setCliConfig(b.topology, r1, { ssh: true, users: [{ name: 'admin', password: 'secret' }] }));
  b.topology = u(setMgmtApi(b.topology, r1, 'netconf', true));
  if (restconf) b.topology = u(setMgmtApi(b.topology, r1, 'restconf', true));
  const pc = b.host('PC', '192.168.1.10', '24', '192.168.1.1');
  const sw = b.add('switch', 'SW');
  b.link(r1, sw);
  b.link(pc, sw);
  return { t: b.topology, r1, pc };
}

const run = (t: Topology, pc: string, line: string) => {
  const sim = new Simulation(t);
  sim.runCommand(pc, line);
  sim.runUntilIdle();
  return { sim, codes: sim.getDeviceState(pc).console.map((l) => l.code), lines: sim.getDeviceState(pc).console };
};

group('Konfig-Modell (reine Logik)', () => {
  it('get-config liefert Hostname und Anschluss-Blätter', () => {
    const { t, r1 } = net();
    const items = configModel(getDevice(t, r1)!);
    expect(items).toContainEqual({ path: '/system/config/hostname', value: 'R1' });
    expect(items.some((i) => i.path === '/interfaces/interface[name=eth0]/config/description')).toBe(true);
    expect(items.some((i) => i.path === '/interfaces/interface[name=eth0]/config/enabled' && i.value === 'true')).toBe(true);
  });

  it('edit-config bildet Pfade auf Operationen ab', () => {
    const { t, r1 } = net();
    const name = applyConfigPath(t, r1, '/system/config/hostname', 'Core');
    expect(name.ok && getDevice(name.value, r1)!.name).toBe('Core');
    const desc = applyConfigPath(t, r1, '/interfaces/interface[name=eth0]/config/description', 'Uplink');
    expect(desc.ok && getDevice(desc.value, r1)!.interfaces[0]!.description).toBe('Uplink');
    const down = applyConfigPath(t, r1, '/interfaces/interface[name=eth0]/config/enabled', 'false');
    expect(down.ok && getDevice(down.value, r1)!.interfaces[0]!.shutdown).toBe(true);
  });

  it('weist unbekannte Pfade und falsche Werte ab', () => {
    const { t, r1 } = net();
    expect(applyConfigPath(t, r1, '/system/config/unknown', 'x')).toMatchObject({ ok: false, error: { code: 'unknownConfigPath' } });
    expect(applyConfigPath(t, r1, '/interfaces/interface[name=eth0]/config/enabled', 'vielleicht')).toMatchObject({ ok: false, error: { code: 'invalidConfigValue' } });
  });
});

group('NETCONF über SSH (Port 830), end to end', () => {
  it('get-config zeigt die Konfiguration des Routers', () => {
    const { t, pc } = net();
    const { codes } = run(t, pc, 'netconf 192.168.1.1 admin:secret get-config');
    expect(codes).toContain('netconf.config');
    expect(codes).toContain('netconf.item');
  });

  it('edit-config ändert den Hostnamen bleibend', () => {
    const { t, pc, r1 } = net();
    const { sim, codes } = run(t, pc, 'netconf 192.168.1.1 admin:secret edit-config /system/config/hostname R2');
    expect(codes).toContain('netconf.editOk');
    const changed = sim.takePersisted().reduce((acc, change) => change(acc), t);
    expect(getDevice(changed, r1)!.name).toBe('R2');
  });

  it('falsches Passwort wird abgelehnt', () => {
    const { t, pc } = net();
    const { codes } = run(t, pc, 'netconf 192.168.1.1 admin:falsch get-config');
    expect(codes).toContain('netconf.denied');
    expect(codes).not.toContain('netconf.config');
  });

  it('ohne eingeschalteten Dienst wird die Verbindung abgelehnt', () => {
    const b = new NetBuilder();
    const r1 = b.router('R1', ['192.168.1.1/24']);
    b.topology = u(setCliConfig(b.topology, r1, { ssh: true, users: [{ name: 'admin', password: 'secret' }] }));
    const pc = b.host('PC', '192.168.1.10', '24', '192.168.1.1');
    const sw = b.add('switch', 'SW');
    b.link(r1, sw);
    b.link(pc, sw);
    const { codes } = run(b.topology, pc, 'netconf 192.168.1.1 admin:secret get-config');
    expect(codes).toContain('netconf.refused');
  });
});

group('RESTCONF über HTTPS (Port 443), end to end', () => {
  it('get-config über RESTCONF zeigt die Konfiguration', () => {
    const { t, pc } = net(true);
    const { codes } = run(t, pc, 'restconf 192.168.1.1 admin:secret get-config');
    expect(codes).toContain('netconf.config');
  });

  it('edit-config über RESTCONF setzt eine Anschluss-Beschreibung', () => {
    const { t, pc, r1 } = net(true);
    const { sim, codes } = run(t, pc, 'restconf 192.168.1.1 admin:secret edit-config /interfaces/interface[name=eth0]/config/description WAN');
    expect(codes).toContain('netconf.editOk');
    const changed = sim.takePersisted().reduce((acc, change) => change(acc), t);
    expect(getDevice(changed, r1)!.interfaces[0]!.description).toBe('WAN');
  });
});

group('Prüfbaustein netconfEnabled', () => {
  it('klappt, wenn NETCONF oder RESTCONF eingeschaltet ist', () => {
    const { t } = net();
    expect(evaluateGoal(t, { id: 'z', text: '', check: { type: 'netconfEnabled', device: 'R1' } }).passed).toBe(true);
  });

  it('scheitert ohne API-Konfiguration', () => {
    const b = new NetBuilder();
    b.router('R1', ['192.168.1.1/24']);
    const goal = evaluateGoal(b.topology, { id: 'z', text: '', check: { type: 'netconfEnabled', device: 'R1' } });
    expect(goal.passed).toBe(false);
    expect(goal.reason).toEqual({ code: 'noMgmtApi', params: { name: 'R1' } });
    void setInterfaceDescription;
  });
});
