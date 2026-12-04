import { describe, expect, it } from 'vitest';
import { addDevice, configureHost, connect, emptyTopology, removeDevice, setWebServerEnabled, type Result } from '../model/topology';
import type { DeviceType, Topology } from '../model/types';
import { Simulation } from '../sim/simulation';
import { applyIncident } from './incidents';
import { evaluateGoal, readTasks } from './tasks';
import { backupCovers, deviceRestored, INCIDENT_STRIDE, recoveryStatus, restoreBackup } from './recovery';

const u = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
};

/** PC, Server und Router am Switch. */
function office() {
  let t: Topology = emptyTopology();
  const id: Record<string, string> = {};
  const add = (type: DeviceType, name: string, x: number) => {
    const r = u(addDevice(t, type, name, { x, y: 0 }));
    t = r.topology;
    id[name] = r.id;
  };
  add('pc', 'PC 1', 0);
  add('switch', 'Switch', 100);
  add('server', 'Server', 200);
  t = u(configureHost(t, id['PC 1']!, { ip: '192.168.1.11', mask: '24', gateway: '192.168.1.1' }));
  t = u(configureHost(t, id['Server']!, { ip: '192.168.1.80', mask: '24', gateway: '192.168.1.1' }));
  t = u(setWebServerEnabled(t, id['Server']!, true, [{ path: '/index.html', content: 'Firma' }]));
  for (const n of ['PC 1', 'Server']) t = u(connect(t, id[n]!, id['Switch']!)).topology;
  return { t, id };
}

const pingOk = (t: Topology, from: string, to: string) => {
  const sim = new Simulation(t);
  sim.ping(from, to);
  sim.runUntil(8000);
  return sim.getDeviceState(from).console.some((l) => l.code === 'ping.reply');
};

describe('Wiederherstellen nach einem Vorfall', () => {
  it('Backup zurückspielen bringt Gerät, Konfiguration und Kabel zurück; das Netz geht wieder', () => {
    const { t: before, id } = office();
    const after = u(removeDevice(before, id['Server']!));
    expect(recoveryStatus(before, after, ['Server'])).toEqual({ done: [], open: ['Server'] });
    expect(backupCovers(before, before, ['Server'])).toBe(true);
    const back = restoreBackup(after, before, ['Server']);
    expect(deviceRestored(before, back, 'Server')).toBe(true);
    expect(back.devices.find((d) => d.name === 'Server')?.webServer).toBeTruthy();
    expect(pingOk(back, id['PC 1']!, '192.168.1.80')).toBe(true);
    // Nichts zurückzuspielen: gleiches Objekt.
    expect(restoreBackup(back, emptyTopology(), ['Server'])).toBe(back);
  });

  it('ein Ersatzgerät ohne Konfiguration zählt nicht; von Hand neu eingerichtet schon', () => {
    const { t: before, id } = office();
    const after = u(removeDevice(before, id['Server']!));
    // Ersatz hinstellen und verkabeln, aber noch ohne Adresse.
    const added = u(addDevice(after, 'server', 'Server', { x: 200, y: 0 }));
    const sw = after.devices.find((d) => d.name === 'Switch')!.id;
    let t = u(connect(added.topology, added.id, sw)).topology;
    expect(deviceRestored(before, t, 'Server')).toBe(false);
    t = u(configureHost(t, added.id, { ip: '192.168.1.80', mask: '24', gateway: '192.168.1.1' }));
    expect(deviceRestored(before, t, 'Server')).toBe(true);
    // Backup ersetzt das Ersatzgerät gleichen Namens (samt Webserver).
    const back = restoreBackup(t, before, ['Server']);
    expect(back.devices.filter((d) => d.name === 'Server')).toHaveLength(1);
    expect(back.devices.find((d) => d.name === 'Server')?.webServer).toBeTruthy();
  });

  it('Bad USB: zurückgesetzter Rechner ist nicht wiederhergestellt, bis die Adressen wieder stimmen', () => {
    const { t: before } = office();
    const { topology: after, victims } = applyIncident(before, 'badUsb', 2, 5);
    expect(victims.length).toBeGreaterThan(0);
    expect(recoveryStatus(before, after, victims).open).toEqual(victims);
    const back = restoreBackup(after, before, victims);
    expect(recoveryStatus(before, back, victims).done).toEqual(victims);
  });

  it('ein Backup ohne das Gerät hilft nicht; STRIDE je Vorfall', () => {
    const { t: before, id } = office();
    const old = u(removeDevice(before, id['Server']!));
    expect(backupCovers(old, before, ['Server'])).toBe(false);
    expect(INCIDENT_STRIDE).toEqual({ fire: 'D', surge: 'D', theft: 'I', badUsb: 'T' });
  });

  it('Prüfbaustein «restored»: fehlt, unverkabelt, ohne Adresse, nicht erreichbar, wiederhergestellt', () => {
    const { t: before, id } = office();
    const goal = { id: 'z', text: '', check: { type: 'restored' as const, devices: ['Server', 'Switch'], from: 'PC 1' } };
    const reason = (t: Topology) => evaluateGoal(t, goal).reason?.code;
    const gone = u(removeDevice(before, id['Server']!));
    expect(reason(gone)).toBe('deviceMissing');
    const added = u(addDevice(gone, 'server', 'Server', { x: 200, y: 0 }));
    expect(reason(added.topology)).toBe('notCabled');
    const cabled = u(connect(added.topology, added.id, id['Switch']!)).topology;
    expect(reason(cabled)).toBe('noAddress');
    const wrong = u(configureHost(cabled, added.id, { ip: '192.168.9.80', mask: '24', gateway: '192.168.9.1' }));
    expect(reason(wrong)).toBe('pingFailed');
    expect(evaluateGoal(restoreBackup(gone, before, ['Server']), goal).passed).toBe(true);
    // Aus einer Aufgabendatei lesbar, «from» freiwillig.
    const read = readTasks({ title: 'x', goals: [{ id: 'a', text: 'a', check: { type: 'restored', devices: ['Server'] } }] }, (path) => {
      throw new Error(path);
    });
    expect(read.goals[0]!.check).toEqual({ type: 'restored', devices: ['Server'] });
  });
});
