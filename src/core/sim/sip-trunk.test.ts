import { describe, expect, it } from 'vitest';
import { cleanPbx, configureHost, setPbx, setPowerSource, setSipAlg, setSipServer, setVoip } from '../model/topology';
import { parseProject, serializeProject } from '../io/project';
import type { PbxConfig, PbxTrunk } from '../model/types';
import { sipText } from '../wire/encode';
import { Simulation } from './simulation';
import { NetBuilder } from './testing';

/**
 * Firma 192.168.20.0/24 (Anlage .5, Telefone 201/202) hinter einem NAT-Router (203.0.113.2/30)
 * – Internet – SIP-Provider 198.51.100.50 mit dem Konto «muster» (Block 0441234) und einem
 * Telefon «Kunde» 0315550100, das direkt beim Provider angemeldet ist.
 */
function trunked(trunk: Partial<PbxTrunk> = {}, pbx: PbxConfig = {}, alg = false) {
  const net = new NetBuilder();
  const sw = net.add('switch', 'SW');
  const anlage = net.host('Anlage', '192.168.20.5', '24', '192.168.20.1');
  net.apply((t) => setSipServer(t, anlage, true));
  net.apply((t) => setPbx(t, anlage, { dialPlan: [{ pattern: '0.', action: 'trunk' }], trunk: { provider: '198.51.100.50', user: 'muster', password: 'geheim', ddi: '0441234', main: '201', ...trunk }, ...pbx }));
  net.link(sw, anlage);
  const ids: Record<string, string> = {};
  for (const n of ['201', '202']) {
    const id = net.add('ipphone', `Tel ${n}`);
    net.apply((t) => configureHost(t, id, { ip: `192.168.20.${Number(n.slice(1))}`, mask: '24', gateway: '192.168.20.1' }));
    net.apply((t) => setVoip(t, id, { number: n, server: '192.168.20.5' }));
    net.apply((t) => setPowerSource(t, id, 'local'));
    net.link(sw, id);
    ids[n] = id;
  }
  const router = net.router('Router', ['192.168.20.254/24', '203.0.113.2/30']);
  net.apply((t) => configureHost(t, anlage, { ip: '192.168.20.5', mask: '24', gateway: '192.168.20.254' }));
  for (const n of ['201', '202']) net.apply((t) => configureHost(t, ids[n]!, { ip: `192.168.20.${Number(n.slice(1))}`, mask: '24', gateway: '192.168.20.254' }));
  net.nat(router, 1);
  if (alg) net.apply((t) => setSipAlg(t, router, true));
  net.route(router, '0.0.0.0', '0', '203.0.113.1');
  net.link(sw, router);
  const internet = net.internet('Internet', ['203.0.113.1/30', '198.51.100.1/24']);
  net.link(router, internet);
  const sw2 = net.add('switch', 'SW2');
  net.link(internet, sw2);
  const provider = net.host('Provider', '198.51.100.50', '24', '198.51.100.1');
  net.apply((t) => setSipServer(t, provider, true));
  net.apply((t) => setPbx(t, provider, { accounts: [{ user: 'muster', password: 'geheim', ddi: '0441234' }] }));
  net.link(provider, sw2);
  const kunde = net.add('ipphone', 'Kunde');
  net.apply((t) => configureHost(t, kunde, { ip: '198.51.100.60', mask: '24', gateway: '198.51.100.1' }));
  net.apply((t) => setVoip(t, kunde, { number: '0315550100', server: '198.51.100.50' }));
  net.apply((t) => setPowerSource(t, kunde, 'local'));
  net.link(kunde, sw2);
  const sim = new Simulation(net.topology);
  sim.runUntil(8000);
  return { net, sim, anlage, provider, kunde, ids, router };
}

const sipLines = (sim: Simulation) =>
  sim.getPacketLog().flatMap((e) => {
    const ip = e.frame.payload;
    if (ip.kind !== 'ipv4' || ip.payload.kind !== 'udp' || ip.payload.payload.kind !== 'sip') return [];
    return [sipText(ip.payload.payload)];
  });

describe('SIP-Trunk mit Digest und Durchwahlen', () => {
  it('meldet den Trunk mit Digest an: 401 mit Nonce, dann 200; das Passwort geht nie über die Leitung', () => {
    const { sim, anlage, provider } = trunked();
    expect(sim.getDeviceState(anlage).sipTrunk).toBe('registered');
    expect(sim.getDeviceState(provider).sipTrunks).toMatchObject([{ user: 'muster', ddi: '0441234' }]);
    const text = sipLines(sim).join('\n');
    expect(text).toContain('SIP/2.0 401 Unauthorized');
    expect(text).toMatch(/WWW-Authenticate: Digest realm="leyonet", nonce="[0-9a-f]{16}", algorithm=SHA-256/);
    expect(text).toMatch(/Authorization: Digest username="muster".*response="[0-9a-f]{64}"/);
    expect(text).not.toContain('geheim');
  });

  it('falsches Passwort: 403, der Trunk bleibt abgemeldet, Anrufe nach aussen gehen nicht (503)', () => {
    const { sim, anlage, provider, ids } = trunked({ password: 'falsch' });
    expect(sim.getDeviceState(anlage).sipTrunk).toBe('failed');
    expect(sim.getDeviceState(provider).sipTrunks).toEqual([]);
    expect(sim.getDeviceState(provider).console.some((l) => l.code === 'sip.authFailed')).toBe(true);
    sim.call(ids['201']!, '0315550100', 2);
    sim.runUntil(sim.now + 4000);
    expect(sim.getDeviceState(ids['201']!).voip?.call?.reason).toBe('503');
  });

  it('nach aussen: Absender ist die Durchwahl, Sprache fliesst in beide Richtungen trotz NAT', () => {
    const { sim, kunde, ids } = trunked();
    sim.call(ids['202']!, '0315550100', 3);
    sim.runUntil(sim.now + 7000);
    const a = sim.getDeviceState(ids['202']!).voip!.call!;
    const b = sim.getDeviceState(kunde).voip!.call!;
    expect(a.phase).toBe('ended');
    expect(b.peer).toBe('0441234202');
    expect(a.stats.received).toBeGreaterThan(80);
    expect(b.stats.received).toBeGreaterThan(80);
  });

  it('von aussen: Durchwahl 0441234202 klingelt bei 202, die Hauptnummer 0441234000 bei 201', () => {
    const { sim, kunde, ids } = trunked();
    sim.call(kunde, '0441234202', 2);
    sim.runUntil(sim.now + 6000);
    expect(sim.getDeviceState(ids['202']!).voip?.call?.peer).toBe('0315550100');
    expect(sim.getDeviceState(kunde).voip!.call!.stats.received).toBeGreaterThan(50);
    sim.call(kunde, '0441234000', 1);
    sim.runUntil(sim.now + 5000);
    expect(sim.getDeviceState(ids['201']!).voip?.call?.peer).toBe('0315550100');
  });
});

describe('Trunk-Einstellungen prüfen (cleanPbx)', () => {
  const ok = { provider: '198.51.100.50', user: 'muster', password: 'geheim', ddi: '0441234' };
  it('nimmt gültige Werte an und verwirft falsche Typen, Steuerzeichen und doppelte Konten', () => {
    expect(cleanPbx({ trunk: ok })).toMatchObject({ ok: true, value: { trunk: ok } });
    for (const bad of [{ ...ok, provider: 'provider.example' }, { ...ok, user: 'a b' }, { ...ok, password: '' }, { ...ok, password: 'x"y' }, { ...ok, password: 'a\nb' }, { ...ok, password: 'x'.repeat(65) }, { ...ok, ddi: '1' }, { ...ok, ddi: '04412345678901' }, { ...ok, main: 'abc' }, 'trunk', null])
      expect(cleanPbx({ trunk: bad } as never).ok).toBe(false);
    expect(cleanPbx({ accounts: [{ user: 'a', password: 'p', ddi: '031' }, { user: 'a', password: 'q', ddi: '032' }] }).ok).toBe(false);
    expect(cleanPbx({ accounts: Array.from({ length: 21 }, (_, i) => ({ user: `u${i}`, password: 'p', ddi: '031' })) }).ok).toBe(false);
  });

  it('Trunk und Konten bleiben beim Speichern und Laden erhalten', () => {
    const { net, anlage, provider } = trunked();
    const back = parseProject(serializeProject(net.topology));
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.topology.devices.find((d) => d.id === anlage)?.pbx?.trunk).toMatchObject({ user: 'muster', ddi: '0441234', main: '201' });
    expect(back.topology.devices.find((d) => d.id === provider)?.pbx?.accounts).toHaveLength(1);
  });
});

describe('SIP-ALG als Fehlerquelle', () => {
  it('mit SIP-ALG: Anmeldung und Klingeln gehen, aber der Ton kommt nur in eine Richtung', () => {
    const { sim, kunde, ids, router } = trunked({}, {}, true);
    sim.call(ids['202']!, '0315550100', 3);
    sim.runUntil(sim.now + 7000);
    const a = sim.getDeviceState(ids['202']!).voip!.call!;
    const b = sim.getDeviceState(kunde).voip!.call!;
    expect(a.phase).toBe('ended');
    expect(b.stats.received).toBeGreaterThan(80);
    expect(a.stats.received).toBe(0);
    expect(sim.getDeviceState(ids['202']!).console.some((l) => l.code === 'voip.oneWay')).toBe(true);
    expect(sim.getDeviceState(router).console.some((l) => l.code === 'nat.sipAlg')).toBe(true);
  });
});
