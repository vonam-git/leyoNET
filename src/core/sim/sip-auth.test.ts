import { describe, expect, it } from 'vitest';
import { cleanPbx, configureHost, setPbx, setPoe, setSipServer, setSyslog, setSyslogServer, setVoip } from '../model/topology';
import { parseProject, serializeProject } from '../io/project';
import type { PbxConfig } from '../model/types';
import { Simulation } from './simulation';
import { NetBuilder } from './testing';

/**
 * Telefonanlage mit Nebenstellen-Passwörtern: 201 und 202 kennen ihr Passwort, 203 nicht.
 * Ein weiteres Gerät «Fremd» hängt am selben Switch und kann die Anlage erreichen.
 */
function office(pbx: PbxConfig, passwords: Record<string, string | undefined>) {
  const net = new NetBuilder();
  const sw = net.add('switch', 'SW');
  const server = net.host('PBX', '192.168.10.5');
  net.apply((t) => setSipServer(t, server, true));
  net.apply((t) => setPbx(t, server, pbx));
  net.link(sw, server);
  const ids: Record<string, string> = {};
  for (const n of ['201', '202', '203']) {
    const id = net.add('ipphone', `Tel ${n}`);
    net.apply((t) => configureHost(t, id, { ip: `192.168.10.${Number(n.slice(1))}`, mask: '24' }));
    net.apply((t) => setVoip(t, id, { number: n, server: '192.168.10.5', ...(passwords[n] ? { password: passwords[n] } : {}) }));
    net.link(sw, id);
    ids[n] = id;
  }
  net.apply((t) => setPoe(t, sw, { standard: 'at', budget: 100 }));
  const sim = new Simulation(net.topology);
  sim.runUntil(6000);
  return { net, sim, ids, server };
}

const EXT: PbxConfig = { extensions: [{ number: '201', password: 'Tel-201-ok' }, { number: '202', password: 'Tel-202-ok' }] };
const regs = (sim: Simulation, server: string) => sim.getDeviceState(server).sipRegistrations?.map((r) => r.number) ?? [];

describe('Nebenstellen-Passwörter (Digest)', () => {
  it('nur Nebenstellen mit richtigem Passwort melden sich an', () => {
    const { sim, server, ids } = office(EXT, { '201': 'Tel-201-ok', '202': 'Tel-202-ok', '203': undefined });
    expect(regs(sim, server).sort()).toEqual(['201', '202']);
    // 203 hat kein Passwort und meldet, dass die Anlage eines verlangt.
    expect(sim.getDeviceState(ids['203']!).console.some((l) => l.code === 'voip.authRequired')).toBe(true);
  });

  it('falsches Passwort wird abgewiesen (403), das Passwort steht in keiner Nachricht', () => {
    const { sim, server } = office(EXT, { '201': 'falsch', '202': 'Tel-202-ok' });
    expect(regs(sim, server)).toEqual(['202']);
    const sips = sim.getPacketLog().flatMap((e) => {
      const ip = e.frame.payload;
      return ip.kind === 'ipv4' && ip.payload.kind === 'udp' && ip.payload.payload.kind === 'sip' ? [JSON.stringify(ip.payload.payload)] : [];
    });
    expect(sips.some((s) => s.includes('Tel-201-ok'))).toBe(false);
    expect(sim.getDeviceState(server).console.some((l) => l.code === 'sip.authFailed')).toBe(true);
  });

  it('ohne Passwörter meldet sich jede Nummer an (wie bisher)', () => {
    const { sim, server } = office({}, { '201': undefined, '202': undefined, '203': undefined });
    expect(regs(sim, server).sort()).toEqual(['201', '202', '203']);
  });

  it('ein Anruf einer nicht angemeldeten Adresse wird mit 403 abgewiesen', () => {
    const { net, sim, server, ids } = office(EXT, { '201': 'Tel-201-ok', '202': 'Tel-202-ok' });
    // 203 ist nicht angemeldet (kein Passwort) und versucht, 201 anzurufen.
    sim.call(ids['203']!, '201', 3);
    sim.runUntil(sim.now + 3000);
    const call = sim.getDeviceState(ids['203']!).voip?.call;
    expect(call?.phase).toBe('failed');
    expect(call?.reason).toBe('403');
    expect(sim.getDeviceState(server).console.some((l) => l.code === 'sip.unauthorized')).toBe(true);
  });

  it('prüft die Einstellungen und das Projekt', () => {
    expect(cleanPbx({ extensions: [{ number: '20X' as never, password: 'x' }] }).ok).toBe(false);
    expect(cleanPbx({ extensions: [{ number: '201', password: '' }] }).ok).toBe(false);
    expect(cleanPbx({ extensions: [{ number: '201', password: 'a"b' }] }).ok).toBe(false);
    expect(cleanPbx({ extensions: [{ number: '201', password: 'x' }, { number: '201', password: 'y' }] }).ok).toBe(false);
    const r = cleanPbx({ extensions: [{ number: '201', password: 'geheim' }] });
    expect(r.ok && r.value).toEqual({ extensions: [{ number: '201', password: 'geheim' }] });
    const { net } = office(EXT, { '201': 'Tel-201-ok' });
    const back = parseProject(serializeProject(net.topology));
    expect(back.ok && back.topology.devices.find((d) => d.id === net.topology.devices.find((x) => x.name === 'PBX')!.id)?.pbx?.extensions).toHaveLength(2);
  });
});

