import { describe as group, expect, it } from 'vitest';
import { setPortFault } from '../model/topology';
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
