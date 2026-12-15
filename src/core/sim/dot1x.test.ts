import { describe, expect, it } from 'vitest';
import { configureHost, setDot1x, setDot1xSupplicant, setRadiusClient, setRadiusServer, setSvi } from '../model/topology';
import { parseProject, serializeProject } from '../io/project';
import { dissect } from '../wire/encode';
import { Simulation } from './simulation';
import { NetBuilder } from './testing';
import { eapResponse, RadiusServer } from './dot1x';

/**
 * PC (Supplicant «alice») an einem Switch-Port mit 802.1X. Der Switch (RADIUS-Client) fragt den
 * RADIUS-Server 192.168.1.5; PC und Server liegen im Verwaltungs-VLAN 1.
 */
function lab(pass: string) {
  const net = new NetBuilder();
  const sw = net.add('l3switch', 'SW');
  const pc = net.add('pc', 'PC');
  const server = net.add('server', 'RADIUS');
  net.link(pc, sw); // Port 0 am Switch
  net.link(server, sw); // Port 1 am Switch
  net.apply((t) => configureHost(t, pc, { ip: '192.168.1.10', mask: '24', gateway: '192.168.1.1' }));
  net.apply((t) => configureHost(t, server, { ip: '192.168.1.5', mask: '24', gateway: '192.168.1.1' }));
  net.apply((t) => setDot1xSupplicant(t, pc, { user: 'alice', pass }));
  net.apply((t) => setRadiusServer(t, server, { secret: 'r-secret', users: [{ user: 'alice', pass: 'geheim' }] }));
  net.apply((t) => setSvi(t, sw, 1, '192.168.1.1', '24'));
  net.apply((t) => setRadiusClient(t, sw, '192.168.1.5', 'r-secret'));
  net.apply((t) => setDot1x(t, sw, 0, true));
  return { net, sw, pc, server };
}

const replies = (sim: Simulation, id: string) => sim.getDeviceState(id).console.filter((l) => l.code === 'ping.reply');

describe('802.1X / RADIUS', () => {
  it('EAP-MD5-Antwort hängt an EAP-Id, Passwort und Challenge', () => {
    const a = eapResponse(5, 'geheim', 'abcd');
    expect(a).toBe(eapResponse(5, 'geheim', 'abcd'));
    expect(a).not.toBe(eapResponse(6, 'geheim', 'abcd'));
    expect(a).not.toBe(eapResponse(5, 'falsch', 'abcd'));
  });

  it('der Server stellt eine Challenge und nimmt die richtige Antwort an', () => {
    const rs = new RadiusServer();
    const config = { secret: 's', users: [{ user: 'bob', pass: 'pw' }] };
    const challenge = rs.handle(config, { kind: 'radius', code: 'accessRequest', id: 1, user: 'bob', eap: { code: 'response', id: 1, type: 'identity', identity: 'bob' } });
    expect(challenge?.code).toBe('accessChallenge');
    const eapId = challenge!.eap!.id;
    const good = rs.handle(config, { kind: 'radius', code: 'accessRequest', id: 2, state: challenge!.state, eap: { code: 'response', id: eapId, type: 'md5', response: eapResponse(eapId, 'pw', challenge!.eap!.challenge!) } });
    expect(good?.code).toBe('accessAccept');
  });

  it('richtige Anmeldung öffnet den Port: EAPOL und RADIUS laufen, danach klappt der Ping', () => {
    const { net, sw, pc } = lab('geheim');
    const sim = new Simulation(net.topology);
    sim.runUntil(8000);
    const log = sim.getPacketLog();
    const protocols = log.map((e) => e.frame.payload).filter((p) => p.kind === 'eapol');
    expect(protocols.some((p) => p.type === 'start')).toBe(true);
    expect(protocols.some((p) => p.type === 'eap' && p.eap?.code === 'success')).toBe(true);
    const radius = log.filter((e) => e.frame.payload.kind === 'ipv4' && e.frame.payload.payload.kind === 'udp' && e.frame.payload.payload.payload.kind === 'radius');
    expect(radius.length).toBeGreaterThanOrEqual(3);
    // Switch meldet den Port als angemeldet.
    const sessions = (sim.getDeviceState(sw).dot1x ?? []);
    expect(sessions).toEqual([expect.objectContaining({ port: 0, user: 'alice', authorized: true })]);
    // Byteansicht: ein RADIUS-Paket lässt sich lesen.
    const bytes = dissect(radius[0]!.frame);
    expect(bytes.layers.some((l) => l.protocol === 'RADIUS')).toBe(true);
    // Jetzt kommt der Ping durch.
    sim.ping(pc, '192.168.1.5');
    sim.runUntil(sim.now + 5000);
    expect(replies(sim, pc).length).toBeGreaterThanOrEqual(1);
  });

  it('falsches Passwort wird abgelehnt, der Port bleibt gesperrt', () => {
    const { net, sw, pc } = lab('falsch');
    const sim = new Simulation(net.topology);
    sim.runUntil(8000);
    expect(sim.getPacketLog().some((e) => e.frame.payload.kind === 'eapol' && e.frame.payload.type === 'eap' && e.frame.payload.eap?.code === 'failure')).toBe(true);
    expect(sim.getDeviceState(sw).dot1x?.some((s) => s.authorized)).toBeFalsy();
    sim.ping(pc, '192.168.1.5');
    sim.runUntil(sim.now + 5000);
    expect(replies(sim, pc)).toHaveLength(0);
  });

  it('ohne Supplicant bleibt der 802.1X-Port dicht', () => {
    const { net, pc } = lab('geheim');
    net.apply((t) => setDot1xSupplicant(t, pc, null));
    const sim = new Simulation(net.topology);
    sim.runUntil(8000);
    sim.ping(pc, '192.168.1.5');
    sim.runUntil(sim.now + 5000);
    expect(replies(sim, pc)).toHaveLength(0);
  });

  it('die 802.1X-Einstellungen bleiben beim Speichern und Laden erhalten', () => {
    const { net } = lab('geheim');
    const parsed = parseProject(serializeProject(net.topology));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const devices = parsed.topology.devices;
    expect(devices.find((d) => d.name === 'SW')?.radius).toEqual({ server: '192.168.1.5', secret: 'r-secret' });
    expect(devices.find((d) => d.name === 'SW')?.interfaces[0]?.dot1x).toBe(true);
    expect(devices.find((d) => d.name === 'RADIUS')?.radiusServer).toEqual({ secret: 'r-secret', users: [{ user: 'alice', pass: 'geheim' }] });
    expect(devices.find((d) => d.name === 'PC')?.dot1x).toEqual({ user: 'alice', pass: 'geheim' });
  });
});
