import { describe as group, expect, it } from 'vitest';
import { setInterfaceDuplex, setPortFault } from '../model/topology';
import { Simulation } from './simulation';
import { NetBuilder, unwrap as u } from './testing';
import { evaluateGoal } from '../tasks/tasks';
import type { Topology } from '../model/types';

/** PC .20 und Server .10 an einem Switch; Port 0 des Switches führt zum Server. */
function net() {
  const b = new NetBuilder();
  const server = b.host('Server', '192.168.1.10', '24', '192.168.1.1');
  const pc = b.host('PC', '192.168.1.20', '24', '192.168.1.1');
  const sw = b.add('switch', 'SW1');
  b.link(server, sw); // Switch-Port 0
  b.link(pc, sw); // Switch-Port 1
  return { t: b.topology, server, pc, sw };
}

const pingOk = (t: Topology, from: string, to: string) => {
  const sim = new Simulation(t);
  sim.runUntil(10_000);
  sim.ping(from, to);
  sim.runUntil(sim.now + 15_000);
  return sim.getDeviceState(from).console.some((l) => l.code === 'ping.reply');
};

group('Eingebaute Port-Störungen (Fehlersuche)', () => {
  it('CRC verwirft alle Rahmen am Anschluss; der Ping scheitert, nach dem Beheben klappt er', () => {
    const { t, server, pc, sw } = net();
    const faulty = u(setPortFault(t, sw, 0, 'crc'));
    expect(pingOk(faulty, pc, '192.168.1.10')).toBe(false);
    const fixed = u(setPortFault(faulty, sw, 0, null));
    expect(pingOk(fixed, pc, '192.168.1.10')).toBe(true);
    void server;
  });

  it('Duplex-Fehler lässt einen Teil durch (Verbindung instabil, aber nicht tot)', () => {
    const { t, pc, sw } = net();
    const faulty = u(setPortFault(t, sw, 0, 'duplex'));
    // Bei 50% Verlust je Richtung kommt über mehrere Versuche irgendwann eine Antwort.
    const sim = new Simulation(faulty);
    sim.runUntil(10_000);
    for (let i = 0; i < 20; i++) {
      sim.ping(pc, '192.168.1.10');
      sim.runUntil(sim.now + 3000);
    }
    const lines = sim.getDeviceState(pc).console;
    // Instabil: einige Antworten kommen an, einige gehen verloren (nicht alles, nicht nichts).
    expect(lines.some((l) => l.code === 'ping.reply')).toBe(true);
    expect(lines.some((l) => l.code === 'ping.timeout' || l.code === 'ping.summary')).toBe(true);
  });

  it('faultFixed: Ziel erreichbar UND keine Störung mehr', () => {
    const { t, sw } = net();
    const goal = (x: Topology) => evaluateGoal(x, { id: 'g', text: '', check: { type: 'faultFixed', from: 'PC', to: 'Server' } });
    // Mit Störung: nicht bestanden (Grund: Störung bleibt).
    const faulty = u(setPortFault(t, sw, 0, 'crc'));
    expect(goal(faulty)).toMatchObject({ passed: false, reason: { code: 'faultRemains' } });
    // Behoben: bestanden.
    expect(goal(u(setPortFault(faulty, sw, 0, null))).passed).toBe(true);
  });

  it('faultFixed: eine Störung an einem unbenutzten Port zählt nicht (Umstecken behebt sie)', () => {
    const { t, sw } = net();
    // Port 2 des Switches hat kein Kabel: eine Störung dort darf die Prüfung nicht blockieren.
    const spare = u(setPortFault(t, sw, 2, 'crc'));
    expect(evaluateGoal(spare, { id: 'g', text: '', check: { type: 'faultFixed', from: 'PC', to: 'Server' } }).passed).toBe(true);
  });
});

/** Zählt Ping-Antworten über mehrere Versuche. PC-Anschluss ist Index 0 (NetBuilder nimmt den tiefsten freien). */
function pingReplies(t: Topology, from: string, to: string, tries = 20): { replies: number; losses: number } {
  const sim = new Simulation(t);
  sim.runUntil(10_000);
  const before = sim.getDeviceState(from).console.length;
  for (let i = 0; i < tries; i++) {
    sim.ping(from, to);
    sim.runUntil(sim.now + 3000);
  }
  const lines = sim.getDeviceState(from).console.slice(before);
  return { replies: lines.filter((l) => l.code === 'ping.reply').length, losses: lines.filter((l) => l.code === 'ping.timeout').length };
}

group('Duplex als Anschluss-Einstellung', () => {
  it('auto/auto handelt Vollduplex aus: kein Verlust', () => {
    const { t, pc } = net();
    const r = pingReplies(t, pc, '192.168.1.10', 8);
    expect(r.losses).toBe(0);
    expect(r.replies).toBeGreaterThan(0);
  });

  it('eine fest eingestellte Seite gegen auto = Fehlanpassung mit Teilverlust', () => {
    const { t, pc } = net();
    // PC fest Vollduplex, Switch bleibt auto → auto fällt auf Halbduplex → Fehlanpassung.
    const mismatch = u(setInterfaceDuplex(t, pc, 0, 'full'));
    const r = pingReplies(mismatch, pc, '192.168.1.10');
    expect(r.replies).toBeGreaterThan(0); // nicht tot
    expect(r.losses).toBeGreaterThan(0); // aber instabil
  });

  it('Umstellen auf «auto» behebt die Fehlanpassung', () => {
    const { t, pc } = net();
    const mismatch = u(setInterfaceDuplex(t, pc, 0, 'full'));
    const fixed = u(setInterfaceDuplex(mismatch, pc, 0, 'auto'));
    expect(pingReplies(fixed, pc, '192.168.1.10', 8).losses).toBe(0);
  });

  it('gleiche feste Einstellung an beiden Enden passt (kein Verlust)', () => {
    const { t, pc, sw } = net();
    const both = u(setInterfaceDuplex(u(setInterfaceDuplex(t, pc, 0, 'full')), sw, 1, 'full'));
    expect(pingReplies(both, pc, '192.168.1.10', 8).losses).toBe(0);
  });

  it('ein serieller Anschluss kennt keinen Duplex-Modus', () => {
    const b = new NetBuilder();
    b.host('Server', '192.168.1.10', '24', '192.168.1.1');
    const r1 = b.router('R1', ['10.0.0.1/30']);
    b.serial(r1, 0);
    const res = setInterfaceDuplex(b.topology, r1, 0, 'full');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('duplexNotSerial');
  });
});
