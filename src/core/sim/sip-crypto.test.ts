import { describe, expect, it } from 'vitest';
import { configureHost, setPbx, setPoe, setSipServer, setVoip } from '../model/topology';
import { parseProject, serializeProject } from '../io/project';
import { dissect, sipText } from '../wire/encode';
import { protocolOf } from './protocol';
import { Simulation } from './simulation';
import { NetBuilder } from './testing';

/** Büro mit verschlüsselnder Anlage; je Telefon lässt sich TLS/SRTP ein- oder ausschalten. */
function office(enc: Record<'201' | '202', boolean>, pbxEncrypt = true) {
  const net = new NetBuilder();
  const sw = net.add('switch', 'SW');
  const server = net.host('PBX', '192.168.10.5');
  net.apply((t) => setSipServer(t, server, true));
  net.apply((t) => setPbx(t, server, pbxEncrypt ? { encrypt: true } : {}));
  net.link(sw, server);
  const ids: Record<string, string> = {};
  for (const n of ['201', '202'] as const) {
    const id = net.add('ipphone', `Tel ${n}`);
    net.apply((t) => configureHost(t, id, { ip: `192.168.10.${Number(n.slice(1))}`, mask: '24' }));
    net.apply((t) => setVoip(t, id, { number: n, server: '192.168.10.5', ...(enc[n] ? { encrypt: true } : {}) }));
    net.link(sw, id);
    ids[n] = id;
  }
  net.apply((t) => setPoe(t, sw, { standard: 'at', budget: 100 }));
  const sim = new Simulation(net.topology);
  sim.runUntil(4000);
  return { net, sim, ids, server };
}

const packets = (sim: Simulation) =>
  sim.getPacketLog().map((e) => e.frame).filter((f) => {
    const ip = f.payload;
    return ip.kind === 'ipv4' && ip.payload.kind === 'udp' && (ip.payload.payload.kind === 'sip' || ip.payload.payload.kind === 'rtp');
  });

describe('Verschlüsselte Telefonie (TLS/SRTP)', () => {
  it('beide verschlüsseln: SIP läuft über TLS, Sprache als SRTP, nichts ist lesbar', () => {
    const { sim, ids } = office({ '201': true, '202': true });
    sim.call(ids['201']!, '202', 3);
    sim.runUntil(sim.now + 5000);
    const call = sim.getDeviceState(ids['201']!).voip!.call!;
    expect(['active', 'ended']).toContain(call.phase);
    expect(call.stats.received).toBeGreaterThan(50);
    // Jede SIP- und RTP-Nachricht ist als TLS bzw. SRTP markiert.
    const frames = packets(sim);
    expect(frames.length).toBeGreaterThan(5);
    for (const f of frames) {
      const udp = (f.payload as { payload: { payload: { kind: string; tls?: true; srtp?: true } } }).payload.payload;
      if (udp.kind === 'sip') expect(udp.tls).toBe(true);
      if (udp.kind === 'rtp') expect(udp.srtp).toBe(true);
      expect(['TLS', 'SRTP']).toContain(protocolOf(f));
    }
    // Im dekodierten Mitschnitt steht kein Klartext der Signalisierung mehr (keine Rufnummer im SIP).
    const sipFrame = frames.find((f) => (f.payload as { payload: { payload: { kind: string } } }).payload.payload.kind === 'sip')!;
    const layers = dissect(sipFrame).layers;
    expect(layers.some((l) => l.protocol === 'TLS')).toBe(true);
    expect(layers.some((l) => l.protocol === 'SIP')).toBe(false);
    expect(layers.find((l) => l.protocol === 'TLS')?.text).toBeUndefined();
  });

  it('nur eine Seite verschlüsselt: das Gespräch läuft, aber unverschlüsselt', () => {
    const { sim, ids } = office({ '201': true, '202': false });
    sim.call(ids['201']!, '202', 3);
    sim.runUntil(sim.now + 5000);
    const call = sim.getDeviceState(ids['201']!).voip!.call!;
    expect(['active', 'ended']).toContain(call.phase);
    expect(call.stats.received).toBeGreaterThan(50);
    // 202 kann kein SRTP: die Sprache bleibt RTP (Klartext).
    const rtp = packets(sim).filter((f) => (f.payload as { payload: { payload: { kind: string } } }).payload.payload.kind === 'rtp');
    expect(rtp.some((f) => (f.payload as { payload: { payload: { srtp?: true } } }).payload.payload.srtp)).toBe(false);
    expect(rtp.every((f) => protocolOf(f) === 'RTP')).toBe(true);
  });

  it('SDP: verschlüsselt ergibt RTP/SAVP mit a=crypto, sonst RTP/AVP', () => {
    const { sim, ids } = office({ '201': true, '202': true });
    sim.call(ids['201']!, '202', 2);
    sim.runUntil(sim.now + 3000);
    const invite = sim.getPacketLog().map((e) => e.frame).map((f) => (f.payload as { payload?: { payload?: { kind?: string; sdp?: unknown; method?: string } } }).payload?.payload).find((m) => m?.kind === 'sip' && m.method === 'INVITE' && m.sdp)!;
    const text = sipText(invite as never);
    expect(text).toContain('RTP/SAVP');
    expect(text).toContain('a=crypto:1 AES_CM_128_HMAC_SHA1_80');
  });

  it('prüft die Einstellungen und das Projekt', () => {
    const { net, ids, server } = office({ '201': true, '202': false });
    const back = parseProject(serializeProject(net.topology));
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.topology.devices.find((d) => d.id === ids['201'])?.voip?.encrypt).toBe(true);
    expect(back.topology.devices.find((d) => d.id === server)?.pbx?.encrypt).toBe(true);
    const raw = JSON.parse(serializeProject(net.topology));
    raw.topology.devices.find((d: { id: string }) => d.id === ids['201']).voip.encrypt = 'yes';
    expect(parseProject(JSON.stringify(raw)).ok).toBe(false);
  });
});
