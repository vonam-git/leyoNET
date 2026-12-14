import { describe, expect, it } from 'vitest';
import { configureHost, setPbx, setPoe, setPortRate, setSipServer, setVoip } from '../model/topology';
import { parseProject, serializeProject } from '../io/project';
import type { Codec } from '../net/emodel';
import type { PbxConfig } from '../model/types';
import { dissect, sipText } from '../wire/encode';
import { Simulation } from './simulation';
import { NetBuilder } from './testing';

/** Telefonanlage 192.168.10.5, Telefone 201–203 an einem PoE-Switch, je mit eigener Codec-Liste. */
function office(codecs: Partial<Record<'201' | '202' | '203', Codec[]>> = {}, pbx: PbxConfig = {}, rate202?: number) {
  const net = new NetBuilder();
  const sw = net.add('switch', 'SW');
  const server = net.host('PBX', '192.168.10.5');
  net.apply((t) => setSipServer(t, server, true));
  net.apply((t) => setPbx(t, server, pbx));
  net.link(sw, server);
  const ids: Record<string, string> = {};
  for (const n of ['201', '202', '203'] as const) {
    const id = net.add('ipphone', `Tel ${n}`);
    net.apply((t) => configureHost(t, id, { ip: `192.168.10.${Number(n.slice(1))}`, mask: '24' }));
    net.apply((t) => setVoip(t, id, { number: n, server: '192.168.10.5', ...(codecs[n] ? { codecs: codecs[n] } : {}) }));
    net.link(sw, id);
    ids[n] = id;
  }
  net.apply((t) => setPoe(t, sw, { standard: 'at', budget: 100 }));
  if (rate202) {
    const cable = net.topology.cables.find((c) => (c.a.device === sw && c.b.device === ids['202']) || (c.b.device === sw && c.a.device === ids['202']))!;
    const index = cable.a.device === sw ? cable.a.iface : cable.b.iface;
    net.apply((t) => setPortRate(t, sw, index, rate202));
  }
  const sim = new Simulation(net.topology);
  sim.runUntil(4000);
  return { net, sim, ids, server };
}

const sips = (sim: Simulation) =>
  sim.getPacketLog().flatMap((e) => {
    const ip = e.frame.payload;
    return ip.kind === 'ipv4' && ip.payload.kind === 'udp' && ip.payload.payload.kind === 'sip' ? [ip.payload.payload] : [];
  });
const rtps = (sim: Simulation) =>
  sim.getPacketLog().flatMap((e) => {
    const ip = e.frame.payload;
    return ip.kind === 'ipv4' && ip.payload.kind === 'udp' && ip.payload.payload.kind === 'rtp' ? [e] : [];
  });

describe('Codecs und MOS (E-Modell)', () => {
  it('ohne Einstellung: alle Codecs angeboten, G.711 µ-law gewählt, MOS über 4.3', () => {
    const { sim, ids } = office();
    sim.call(ids['201']!, '202', 3);
    sim.runUntil(sim.now + 5000);
    const invite = sips(sim).find((m) => m.method === 'INVITE' && m.sdp)!;
    const text = sipText(invite);
    expect(text).toContain('m=audio 4000 RTP/AVP 0 8 18');
    expect(text).toContain('a=rtpmap:18 G729/8000');
    expect(text).toContain('a=fmtp:18 annexb=no');
    const ok = sips(sim).find((m) => m.status === 200 && m.sdp)!;
    expect(ok.sdp!.codecs).toEqual(['pcmu']);
    const stats = sim.getDeviceState(ids['201']!).voip!.call!.stats;
    expect(stats.codec).toBe('pcmu');
    expect(stats.kbps).toBe(80);
    expect(stats.mos).toBeGreaterThan(4.3);
    expect(stats.r).toBeGreaterThan(90);
  });

  it('nur G.729 beim Angerufenen: G.729 ausgehandelt, kleine Pakete mit Nutzlasttyp 18', () => {
    const { sim, ids } = office({ '202': ['g729'] });
    sim.call(ids['201']!, '202', 3);
    sim.runUntil(sim.now + 5000);
    const stats = sim.getDeviceState(ids['201']!).voip!.call!.stats;
    expect(stats.codec).toBe('g729');
    expect(stats.kbps).toBe(24);
    expect(stats.mos).toBeGreaterThan(3.9);
    expect(stats.mos).toBeLessThan(4.2);
    const packet = rtps(sim)[0]!;
    const rtpLayer = dissect(packet.frame).layers.find((l) => l.protocol === 'RTP')!;
    expect(rtpLayer.fields.find((f) => f.key === 'rtp.payloadType')?.value).toContain('G729');
    expect(rtpLayer.fields.find((f) => f.key === 'rtp.payload')?.value).toBe('20 Bytes');
    const end = sim.getDeviceState(ids['201']!).console.find((l) => l.code.startsWith('voip.ended'));
    expect(end?.params?.codec).toBe('G.729');
  });

  it('kein gemeinsamer Codec: 488 Not Acceptable Here', () => {
    const { sim, ids } = office({ '201': ['pcma'], '202': ['g729'] });
    sim.call(ids['201']!, '202', 3);
    sim.runUntil(sim.now + 3000);
    const call = sim.getDeviceState(ids['201']!).voip!.call!;
    expect(call.phase).toBe('failed');
    expect(call.reason).toBe('488');
    expect(sim.getDeviceState(ids['202']!).console.some((l) => l.code === 'voip.noCodec')).toBe(true);
    expect(sipText(sips(sim).find((m) => m.status === 488)!)).toContain('SIP/2.0 488 Not Acceptable Here');
  });

  it('schmale Leitung (64 kbit/s): G.711 bricht ein, G.729 passt', () => {
    const narrow = office({}, {}, 64);
    narrow.sim.call(narrow.ids['201']!, '202', 4);
    narrow.sim.runUntil(narrow.sim.now + 6000);
    const g711 = narrow.sim.getDeviceState(narrow.ids['202']!).voip!.call!.stats;
    expect(g711.codec).toBe('pcmu');
    expect(g711.mos!).toBeLessThan(3);

    const fixed = office({ '201': ['g729', 'pcmu'], '202': ['g729', 'pcmu'] }, {}, 64);
    fixed.sim.call(fixed.ids['201']!, '202', 4);
    fixed.sim.runUntil(fixed.sim.now + 6000);
    const g729 = fixed.sim.getDeviceState(fixed.ids['202']!).voip!.call!.stats;
    expect(g729.codec).toBe('g729');
    expect(g729.mos!).toBeGreaterThan(3.9);
  });

  it('prüft die Codec-Liste und speichert sie im Projekt', () => {
    const { net, ids } = office({ '201': ['g729', 'pcmu'] });
    expect(setVoip(net.topology, ids['202']!, { number: '202', codecs: [] }).ok).toBe(false);
    expect(setVoip(net.topology, ids['202']!, { number: '202', codecs: ['g729', 'g729'] }).ok).toBe(false);
    expect(setVoip(net.topology, ids['202']!, { number: '202', codecs: ['opus' as never] }).ok).toBe(false);
    const back = parseProject(serializeProject(net.topology));
    expect(back.ok && back.topology.devices.find((d) => d.id === ids['201'])?.voip?.codecs).toEqual(['g729', 'pcmu']);
    const raw = JSON.parse(serializeProject(net.topology));
    raw.topology.devices.find((d: { id: string }) => d.id === ids['201']).voip.codecs = ['pcmu', 'x'];
    expect(parseProject(JSON.stringify(raw)).ok).toBe(false);
  });
});

describe('Anrufliste der Anlage (CDR)', () => {
  it('beantwortet, besetzt, gesperrt und Combox', () => {
    const { sim, ids, server } = office({}, { dialPlan: [{ pattern: '09XX.', action: 'block' }], voicemail: { number: '800', boxes: ['203'] }, forwards: [{ from: '203', when: 'always', to: '800' }] });
    sim.call(ids['201']!, '202', 3);
    sim.runUntil(sim.now + 6000);
    sim.call(ids['201']!, '0901234567', 3);
    sim.runUntil(sim.now + 2000);
    sim.call(ids['202']!, '203', 2);
    sim.runUntil(sim.now + 5000);
    sim.call(ids['201']!, '209', 2);
    sim.runUntil(sim.now + 2000);
    const cdr = sim.getDeviceState(server).cdr!;
    expect(cdr.map((e) => [e.from, e.to, e.route, e.result])).toEqual([
      ['201', '202', 'internal', 'answered'],
      ['201', '0901234567', 'internal', 'blocked'],
      ['202', '203', 'voicemail', 'answered'],
      ['201', '209', 'internal', 'failed'],
    ]);
    expect(cdr[0]!.answeredBy).toBe('202');
    expect(cdr[0]!.codec).toBe('pcmu');
    expect(cdr[0]!.seconds).toBeGreaterThan(2.5);
    expect(cdr[0]!.seconds).toBeLessThan(4);
    expect(cdr[1]!.status).toBe(403);
    expect(cdr[2]!.answeredBy).toBe('203');
    expect(cdr[3]!.status).toBe(404);
  });
});

describe('Anrufliste als CSV', () => {
  it('setzt Felder in Anführungszeichen und entschärft Formeln', async () => {
    const { cdrCsv } = await import('./voip');
    const csv = cdrCsv([
      { at: 1500, from: '=HYPERLINK("x")', to: '202', route: 'internal', result: 'answered', seconds: 3, codec: 'g729', answeredBy: '202' },
      { at: 2000, from: '201', to: '0901234567', route: 'internal', result: 'blocked', status: 403, seconds: 0 },
    ]);
    const lines = csv.trimEnd().split('\r\n');
    expect(lines[0]).toBe('start_s,from,to,answered_by,cli,route,result,status,seconds,codec');
    expect(lines[1]).toBe('"1.5","\'=HYPERLINK(""x"")","202","202","","internal","answered","","3","G.729"');
    expect(lines[2]).toContain('"blocked","403"');
  });
});
