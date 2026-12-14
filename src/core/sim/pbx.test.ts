import { describe, expect, it } from 'vitest';
import { cleanPbx, configureHost, matchesDialPattern, setPbx, setPoe, setSipServer, setVoip } from '../model/topology';
import { parseProject, serializeProject } from '../io/project';
import type { PbxConfig } from '../model/types';
import { sipText } from '../wire/encode';
import { Simulation } from './simulation';
import { NetBuilder } from './testing';

/** Telefonanlage 192.168.10.5 und Telefone 201–204 an einem PoE-Switch. */
function office(pbxConfig: PbxConfig = {}, phones: Record<string, { autoAnswer?: false; dnd?: true }> = {}) {
  const net = new NetBuilder();
  const sw = net.add('switch', 'SW');
  const pbx = net.host('PBX', '192.168.10.5');
  net.apply((t) => setSipServer(t, pbx, true));
  net.apply((t) => setPbx(t, pbx, pbxConfig));
  net.link(sw, pbx);
  const ids: Record<string, string> = {};
  for (const n of ['201', '202', '203', '204']) {
    const id = net.add('ipphone', `Tel ${n}`);
    net.apply((t) => configureHost(t, id, { ip: `192.168.10.${Number(n.slice(1))}`, mask: '24' }));
    net.apply((t) => setVoip(t, id, { number: n, server: '192.168.10.5', ...(phones[n] ?? {}) }));
    net.link(sw, id);
    ids[n] = id;
  }
  net.apply((t) => setPoe(t, sw, { standard: 'at', budget: 100 }));
  const sim = new Simulation(net.topology);
  sim.runUntil(4000);
  return { net, sim, pbx, ids };
}

const phase = (sim: Simulation, id: string) => sim.getDeviceState(id).voip?.call?.phase;
const sipLog = (sim: Simulation) =>
  sim.getPacketLog().flatMap((e) => {
    const ip = e.frame.payload;
    if (ip.kind !== 'ipv4' || ip.payload.kind !== 'udp' || ip.payload.payload.kind !== 'sip') return [];
    const m = ip.payload.payload;
    return [m.method ?? String(m.status)];
  });

describe('Telefonanlage: Wählplan, Rufgruppen, Umleitungen', () => {
  it('Wählplan-Muster: Ziffern, X und «.»', () => {
    expect(matchesDialPattern('112', '112')).toBe(true);
    expect(matchesDialPattern('112', '1120')).toBe(false);
    expect(matchesDialPattern('0.', '0441234567')).toBe(true);
    expect(matchesDialPattern('0.', '0')).toBe(true);
    expect(matchesDialPattern('09XX.', '0900123456')).toBe(true);
    expect(matchesDialPattern('09XX.', '0800123456')).toBe(false);
    expect(matchesDialPattern('2XX', '201')).toBe(true);
  });

  it('prüft die Einstellungen der Anlage', () => {
    expect(cleanPbx({ groups: [{ number: '200', members: [] }] }).ok).toBe(false);
    expect(cleanPbx({ groups: [{ number: '200', members: ['201', '200'] }] }).ok).toBe(false);
    expect(cleanPbx({ forwards: [{ from: '201', when: 'always', to: '201' }] }).ok).toBe(false);
    expect(cleanPbx({ forwards: [{ from: '201', when: 'later' as never, to: '202' }] }).ok).toBe(false);
    expect(cleanPbx({ dialPlan: [{ pattern: '0*', action: 'trunk' }] }).ok).toBe(false);
    expect(cleanPbx({ ringSeconds: 2 }).ok).toBe(false);
    expect(cleanPbx({ groups: 'x' as never }).ok).toBe(false);
    expect(cleanPbx({ groups: [null as never] }).ok).toBe(false);
    expect(cleanPbx({ voicemail: { number: '800', boxes: '201' as never } }).ok).toBe(false);
    const r = cleanPbx({ voicemail: { number: '800', boxes: ['201', '201'] }, dialPlan: [{ pattern: '09xx.', action: 'block' }], ringSeconds: 10 });
    expect(r.ok && r.value).toEqual({ voicemail: { number: '800', boxes: ['201'] }, dialPlan: [{ pattern: '09XX.', action: 'block' }] });
  });

  it('Rufgruppe gleichzeitig: alle klingeln, einer nimmt ab, die anderen hören auf (CANCEL)', () => {
    const { sim, ids } = office({ groups: [{ number: '200', name: 'Empfang', members: ['202', '203'] }] }, { '202': { autoAnswer: false } });
    sim.call(ids['201']!, '200', 3);
    sim.runUntil(sim.now + 400);
    expect(phase(sim, ids['202']!)).toBe('ringing');
    expect(phase(sim, ids['203']!)).toBe('ringing');
    sim.runUntil(sim.now + 1500);
    // 203 nimmt von selbst ab, 202 klingelt nicht mehr.
    expect(phase(sim, ids['203']!)).toBe('active');
    expect(sim.getDeviceState(ids['202']!).voip?.call).toMatchObject({ phase: 'ended', reason: 'missed' });
    sim.runUntil(sim.now + 5000);
    expect(sim.getDeviceState(ids['201']!).voip?.call?.stats.received).toBeGreaterThan(90);
    expect(sipLog(sim)).toEqual(expect.arrayContaining(['CANCEL', '487']));
  });

  it('Rufgruppe der Reihe nach: nach der Klingeldauer das nächste Mitglied', () => {
    const { sim, ids } = office({ groups: [{ number: '200', members: ['202', '203'], mode: 'sequential' }], ringSeconds: 3 }, { '202': { autoAnswer: false } });
    sim.call(ids['201']!, '200', 2);
    sim.runUntil(sim.now + 2000);
    expect(phase(sim, ids['202']!)).toBe('ringing');
    expect(sim.getDeviceState(ids['203']!).voip?.call).toBeUndefined();
    sim.runUntil(sim.now + 3000);
    expect(phase(sim, ids['202']!)).toBe('ended');
    expect(phase(sim, ids['203']!)).toBe('active');
  });

  it('Umleitung immer und bei besetzt', () => {
    let { sim, ids } = office({ forwards: [{ from: '202', when: 'always', to: '204' }] });
    sim.call(ids['201']!, '202', 2);
    sim.runUntil(sim.now + 2000);
    expect(phase(sim, ids['204']!)).toBe('active');
    expect(sim.getDeviceState(ids['202']!).voip?.call).toBeUndefined();
    ({ sim, ids } = office({ forwards: [{ from: '202', when: 'busy', to: '203' }] }, { '202': { dnd: true } }));
    sim.call(ids['201']!, '202', 2);
    sim.runUntil(sim.now + 2000);
    expect(phase(sim, ids['203']!)).toBe('active');
    expect(sim.getDeviceState(ids['202']!).voip?.dnd).toBe(true);
  });

  it('Umleitungsschleife endet mit 480', () => {
    const { sim, ids } = office({
      forwards: [
        { from: '202', when: 'always', to: '203' },
        { from: '203', when: 'always', to: '202' },
      ],
    });
    sim.call(ids['201']!, '202', 2);
    sim.runUntil(sim.now + 2000);
    expect(sim.getDeviceState(ids['201']!).voip?.call).toMatchObject({ phase: 'failed', reason: '480' });
  });

  it('Wählplan: gesperrte Nummern (403), nach aussen ohne Trunk (503), unbekannt (404)', () => {
    const { sim, ids } = office({ dialPlan: [{ pattern: '0900.', action: 'block' }, { pattern: '0.', action: 'trunk' }] });
    const tryNumber = (n: string) => {
      sim.call(ids['201']!, n, 1);
      sim.runUntil(sim.now + 1500);
      return sim.getDeviceState(ids['201']!).voip?.call?.reason;
    };
    expect(tryNumber('0900123456')).toBe('403');
    expect(tryNumber('0441234567')).toBe('503');
    expect(tryNumber('999')).toBe('404');
  });
});

describe('Combox, Halten, Weiterverbinden', () => {
  it('keine Antwort → Combox; Nachrichtenanzeige; abhören löscht die Anzeige', () => {
    const { sim, pbx, ids } = office({ voicemail: { number: '800', boxes: ['202'] }, forwards: [{ from: '202', when: 'noAnswer', to: '800' }], ringSeconds: 3 }, { '202': { autoAnswer: false } });
    sim.call(ids['201']!, '202', 4);
    sim.runUntil(sim.now + 10_000);
    const vm = sim.getDeviceState(pbx).voicemails!;
    expect(vm).toHaveLength(1);
    expect(vm[0]).toMatchObject({ box: '202', from: '201', heard: false });
    expect(vm[0]!.seconds).toBeGreaterThan(3);
    expect(sim.getDeviceState(ids['202']!).voip?.messages).toBe(1);
    // 202 ruft die Combox an und hört die Nachricht ab.
    sim.call(ids['202']!, '800', 30);
    sim.runUntil(sim.now + 8000);
    const call = sim.getDeviceState(ids['202']!).voip!.call!;
    expect(call.phase).toBe('ended');
    expect(call.stats.received).toBeGreaterThan(150);
    expect(sim.getDeviceState(pbx).voicemails![0]!.heard).toBe(true);
    expect(sim.getDeviceState(ids['202']!).voip?.messages).toBeUndefined();
    // NOTIFY mit message-summary nach RFC 3842.
    const notify = sim.getPacketLog().find((e) => e.frame.payload.kind === 'ipv4' && e.frame.payload.payload.kind === 'udp' && e.frame.payload.payload.payload.kind === 'sip' && e.frame.payload.payload.payload.event === 'message-summary')!;
    const msg = notify.frame.payload.kind === 'ipv4' && notify.frame.payload.payload.kind === 'udp' && notify.frame.payload.payload.payload.kind === 'sip' ? notify.frame.payload.payload.payload : null;
    expect(sipText(msg!)).toMatch(/Event: message-summary\r\nContent-Type: application\/simple-message-summary[\s\S]*Messages-Waiting: yes\r\nVoice-Message: 1\/0/);
  });

  it('ohne Combox: Anrufer bekommt 480', () => {
    const { sim, ids } = office({ voicemail: { number: '800', boxes: ['203'] }, forwards: [{ from: '202', when: 'noAnswer', to: '800' }], ringSeconds: 3 }, { '202': { autoAnswer: false } });
    sim.call(ids['201']!, '202', 2);
    sim.runUntil(sim.now + 5000);
    expect(sim.getDeviceState(ids['201']!).voip?.call?.reason).toBe('480');
  });

  it('Halten (a=sendonly) stoppt die Sprache, zurückholen startet sie wieder', () => {
    const { sim, ids } = office();
    sim.call(ids['201']!, '202', 20);
    sim.runUntil(sim.now + 3000);
    sim.hold(ids['201']!, true);
    sim.runUntil(sim.now + 500);
    expect(sim.getDeviceState(ids['202']!).voip?.call?.remoteHold).toBe(true);
    const before = sim.getDeviceState(ids['202']!).voip!.call!.stats.received;
    sim.runUntil(sim.now + 2000);
    expect(sim.getDeviceState(ids['202']!).voip!.call!.stats.received).toBe(before);
    sim.hold(ids['201']!, false);
    sim.runUntil(sim.now + 2000);
    const after = sim.getDeviceState(ids['202']!).voip!.call!;
    expect(after.remoteHold).toBeUndefined();
    expect(after.stats.received).toBeGreaterThan(before + 80);
    // Halten ist kein Verlust.
    expect(after.stats.loss).toBe(0);
    const reinvite = sim.getPacketLog().flatMap((e) => (e.frame.payload.kind === 'ipv4' && e.frame.payload.payload.kind === 'udp' && e.frame.payload.payload.payload.kind === 'sip' && e.frame.payload.payload.payload.sdp?.direction === 'sendonly' ? [sipText(e.frame.payload.payload.payload)] : []))[0];
    expect(reinvite).toMatch(/a=sendonly/);
  });

  it('Weiterverbinden (REFER): 201 verbindet 202 mit 203', () => {
    const { sim, ids } = office();
    sim.call(ids['201']!, '202', 30);
    sim.runUntil(sim.now + 3000);
    sim.transfer(ids['201']!, '203');
    sim.runUntil(sim.now + 3000);
    expect(sim.getDeviceState(ids['201']!).voip?.call).toMatchObject({ phase: 'ended', transferredTo: '203' });
    expect(phase(sim, ids['203']!)).toBe('active');
    expect(sim.getDeviceState(ids['203']!).voip?.call?.peer).toBe('202');
    expect(sipLog(sim)).toEqual(expect.arrayContaining(['REFER', '202', 'NOTIFY']));
  });

  it('Annehmen und Ablehnen von Hand; Abbrechen während es klingelt', () => {
    const { sim, ids } = office({}, { '202': { autoAnswer: false } });
    sim.call(ids['201']!, '202', 2);
    sim.runUntil(sim.now + 3000);
    expect(phase(sim, ids['202']!)).toBe('ringing');
    sim.answer(ids['202']!);
    sim.runUntil(sim.now + 500);
    expect(phase(sim, ids['201']!)).toBe('active');
    sim.runUntil(sim.now + 3000);
    sim.call(ids['201']!, '202', 2);
    sim.runUntil(sim.now + 1000);
    sim.reject(ids['202']!);
    sim.runUntil(sim.now + 500);
    expect(sim.getDeviceState(ids['201']!).voip?.call?.reason).toBe('603');
    sim.call(ids['201']!, '202', 2);
    sim.runUntil(sim.now + 1000);
    sim.hangup(ids['201']!);
    sim.runUntil(sim.now + 500);
    expect(sim.getDeviceState(ids['202']!).voip?.call).toMatchObject({ phase: 'ended', reason: 'missed' });
  });

  it('Projektdatei: Anlage und Telefon-Einstellungen bleiben erhalten, falsche Werte fallen auf', () => {
    const { net, pbx, ids } = office({ groups: [{ number: '200', members: ['202', '203'], mode: 'sequential' }], voicemail: { number: '800', boxes: ['202'] }, forwards: [{ from: '202', when: 'noAnswer', to: '800' }], dialPlan: [{ pattern: '0.', action: 'trunk' }], ringSeconds: 15 }, { '202': { autoAnswer: false, dnd: true } });
    const text = serializeProject(net.topology);
    const back = parseProject(text);
    expect(back.ok && back.topology.devices.find((d) => d.id === pbx)?.pbx).toEqual(net.topology.devices.find((d) => d.id === pbx)?.pbx);
    expect(back.ok && back.topology.devices.find((d) => d.id === ids['202'])?.voip).toMatchObject({ autoAnswer: false, dnd: true });
    const bad = JSON.parse(text);
    bad.topology.devices.find((d: { id: string }) => d.id === pbx).pbx.groups = [{ number: '200', members: 'x' }];
    expect(parseProject(JSON.stringify(bad)).ok).toBe(false);
  });
});

describe('Telefonanlage ohne NAT', () => {
  it('die Sprache geht direkt von Telefon zu Telefon (kein Media-Relay)', () => {
    const { sim, pbx, ids } = office({ groups: [{ number: '200', members: ['202'] }] });
    sim.call(ids['201']!, '200', 2);
    sim.runUntil(sim.now + 4000);
    const viaPbx = sim.getPacketLog().some((e) => e.frame.payload.kind === 'ipv4' && e.frame.payload.payload.kind === 'udp' && e.frame.payload.payload.payload.kind === 'rtp' && e.from.device === pbx);
    expect(viaPbx).toBe(false);
    expect(sim.getDeviceState(ids['201']!).voip?.call?.stats.received).toBeGreaterThan(40);
  });
});
