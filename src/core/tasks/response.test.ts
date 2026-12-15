import { describe, expect, it } from 'vitest';
import { addDevice, addPortForward, addStaticRoute, configureHost, connect, emptyTopology, setCliConfig, setDhcpServer, setInterfaceAddress, setInterfaceNat, setWebServerEnabled } from '../model/topology';
import type { Result } from '../model/topology';
import type { AttackKind, DeviceType, Topology } from '../model/types';
import { attackEffect } from './attacks';
import { applyMeasure, drillScore, mmss, rankResponses, SCORE, drillStars, MEASURE_FOR, MEASURES, pickDrillKind, prepareDrill, strideOf } from './response';

const u = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
};

/** Firma: zwei PCs (fest) und ein Webserver am Switch, Router mit NAT und schwachem SSH-Passwort ins Internet. */
function firm(dhcp = false) {
  let t: Topology = emptyTopology();
  const id: Record<string, string> = {};
  const add = (type: DeviceType, name: string) => {
    const r = u(addDevice(t, type, name, { x: 0, y: 0 }));
    t = r.topology;
    id[name] = r.id;
  };
  for (const [type, name] of [['pc', 'PC 1'], ['pc', 'PC 2'], ['server', 'Web'], ['switch', 'Switch'], ['router', 'Router'], ['router', 'Internet']] as const) add(type, name);
  t = u(configureHost(t, id['PC 1']!, { ip: '192.168.1.11', mask: '24', gateway: '192.168.1.1' }));
  t = u(configureHost(t, id['PC 2']!, { ip: '192.168.1.12', mask: '24', gateway: '192.168.1.1' }));
  t = u(configureHost(t, id['Web']!, { ip: '192.168.1.80', mask: '24', gateway: '192.168.1.1' }));
  t = u(setWebServerEnabled(t, id['Web']!, true, [{ path: '/index.html', content: 'Firma' }]));
  t = u(setInterfaceAddress(t, id['Router']!, 0, '192.168.1.1', '24'));
  t = u(setInterfaceAddress(t, id['Router']!, 1, '203.0.113.2', '30'));
  t = u(setInterfaceNat(t, id['Router']!, 1, true));
  t = u(addStaticRoute(t, id['Router']!, { network: '0.0.0.0', mask: '0', gateway: '203.0.113.1' }));
  t = u(addPortForward(t, id['Router']!, { protocol: 'tcp', port: 80, to: '192.168.1.80', toPort: 80 }));
  t = u(setCliConfig(t, id['Router']!, { ssh: true, users: [{ name: 'admin', password: 'cisco' }] }));
  // «Internet» als Router-Gerät mit Typ internet ersetzen.
  t = { ...t, devices: t.devices.map((d) => (d.id === id['Internet'] ? { ...d, type: 'internet' as DeviceType } : d)) };
  t = u(setInterfaceAddress(t, id['Internet']!, 0, '203.0.113.1', '30'));
  if (dhcp) {
    t = u(setDhcpServer(t, id['Web']!, { start: '192.168.1.100', end: '192.168.1.140', gateway: '192.168.1.1', dns: '192.168.1.80', leaseTime: 3600 }));
    t = u(configureHost(t, id['PC 2']!, { ip: '', mask: '', dhcp: true }));
  }
  for (const n of ['PC 1', 'PC 2', 'Web']) t = u(connect(t, id[n]!, id['Switch']!)).topology;
  t = u(connect(t, id['Router']!, id['Switch']!, 'tp', { a: 0 })).topology;
  t = u(connect(t, id['Router']!, id['Internet']!, 'tp', { a: 1, b: 0 })).topology;
  return { t, id };
}

describe('Abwehr-Einsatz', () => {
  it.each(['arpSpoof', 'synFlood', 'portScan', 'sshGuess', 'dhcpRogue', 'macFlood'] as AttackKind[])('%s: Die passende Massnahme wehrt ab, Irrwege ändern nichts', (kind) => {
    const { t } = firm(kind === 'dhcpRogue');
    expect(attackEffect(t, kind)).toBe('effective');
    const fixed = applyMeasure(t, MEASURE_FOR[kind]!);
    expect(fixed).not.toBe(t);
    // SSH aus: Der Angreifer findet kein Ziel mehr («noTarget»), das gilt auch als abgewehrt.
    expect(attackEffect(fixed, kind)).not.toBe('effective');
    for (const m of ['rebootSwitch', 'blockPing', 'newSubnet', 'antivirus'] as const) expect(applyMeasure(t, m)).toBe(t);
  });

  it('bereitet ein Training vor: Herkunft, vier Antworten, Spuren aus der Simulation', () => {
    const { t } = firm();
    const arp = prepareDrill(t, 'arpSpoof', 7)!;
    expect(arp.origin).toBe('inside');
    expect(arp.options).toHaveLength(4);
    expect(arp.options).toContain('arpSpoof');
    const syn = prepareDrill(t, 'synFlood', 7)!;
    expect(syn.origin).toBe('outside');
    const ssh = prepareDrill(t, 'sshGuess', 7)!;
    expect(ssh.evidence.map((e) => e.key).join(' ')).toMatch(/ssh/i);
    expect(arp.evidence[0]!.key).toBe('response.symptom.arpSpoof');
    expect(arp.evidence.map((e) => e.key).join(' ')).toMatch(/response\.ev\.arp/);
    expect(prepareDrill(t, 'synFlood', 7)!.options).toEqual(syn.options);
    expect(MEASURES).toContain(MEASURE_FOR.macFlood);
    // Portscan: Spur aus der Liste der Anfragen; SSH (22) hat geantwortet.
    const scan = prepareDrill(t, 'portScan', 7)!;
    const probed = scan.evidence.find((e) => e.key === 'response.ev.probed')!;
    expect(probed.device).toBe('Router');
    expect(String(probed.params!.open)).toMatch(/22/);
    expect(strideOf('macFlood')).toBe('I');
  });

  it('wählt einen Angriff mit Ziel und rechnet Punkte', () => {
    const { t } = firm();
    expect(pickDrillKind(t, 3, (k) => k === 'macFlood')).toBe('macFlood');
    expect(pickDrillKind(t, 3, () => false)).toBeNull();
    expect(drillScore({ detectWrong: 0, measureWrong: 0, strideWrong: 0, seconds: 60, self: false })).toBe(880);
    expect(drillScore({ detectWrong: 1, measureWrong: 2, strideWrong: 1, seconds: 100, self: true })).toBe(700);
    expect(drillScore({ detectWrong: 9, measureWrong: 9, strideWrong: 9, seconds: 999, self: false })).toBe(0);
    expect([drillStars(900), drillStars(600), drillStars(100)]).toEqual([3, 2, 1]);
    // Der Server nimmt höchstens diese Punktzahl an (MAX_RESPONSE_SCORE in server/app.cjs).
    expect(SCORE.max).toBe(1200);
  });

  it('Rangliste: Punkte, dann Dauer; Gleichstand teilt den Rang', () => {
    const r = rankResponses([
      { name: 'B', score: 880, ms: 60_000 },
      { name: 'A', score: 900, ms: 90_000 },
      { name: 'C', score: 880, ms: 50_000 },
      { name: 'D', score: 880, ms: 60_000 },
    ]);
    expect(r.map((e) => `${e.rank}${e.name}`)).toEqual(['1A', '2C', '3B', '3D']);
    expect(rankResponses([])).toEqual([]);
    expect([mmss(0), mmss(61_400), mmss(600_000)]).toEqual(['0:00', '1:01', '10:00']);
  });
});
