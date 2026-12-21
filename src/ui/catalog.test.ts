import { describe, expect, it } from 'vitest';
import { Simulation, evaluateTasks, federate, parseProject, serializeProject, type PacketLogEntry, type Topology } from '../core';
import { setLocale } from '../i18n';
import { CATALOG, catalogEntryOf } from './catalog';
import { ANSWERS, SOLUTIONS, VERBUND_PEERS } from './catalogSolutions';
import { verbundInfra } from './verbundTemplate';

setLocale('de');

const byName = (t: Topology, name: string) => t.devices.find((d) => d.name === name)!.id;
const passed = (t: Topology, id: string, log: readonly PacketLogEntry[] = [], answers?: Record<string, string>) => {
  const entry = CATALOG.find((e) => e.id === id)!;
  const { tasks } = entry.build();
  // Verbund-Aufgaben laufen im zusammengesetzten Netz (Vorlage der Lehrperson, Platz 1).
  const net = entry.verbund ? federate(verbundInfra(), [{ seat: 1, topology: t, own: true }, ...(VERBUND_PEERS[id]?.() ?? [])]).topology : t;
  return evaluateTasks(net, answers ? { ...tasks, answers } : tasks, log);
};

/** Mitschnitt im Labornetz M129: Ping in die DMZ, DHCP des Gast-Notebooks, Webseite per Name. */
const labLog = (t: Topology) => {
  const sim = new Simulation(t);
  sim.runUntil(4000);
  sim.ping(byName(t, 'PC W11'), '10.10.1.20');
  sim.runUntil(sim.now + 6000);
  sim.browse(byName(t, 'PC W11'), 'http://web.labor.example/');
  sim.runUntil(sim.now + 6000);
  return sim.getPacketLog();
};

/** Mitschnitt einer Simulation, für Aufgaben, die gesendete Pakete prüfen. */
const LOGS: Record<string, (t: Topology) => readonly PacketLogEntry[]> = {
  'flow-export': (t) => {
    const sim = new Simulation(t);
    sim.ping(byName(t, 'PC 1'), '192.168.20.10', 1, undefined, { count: 3 });
    sim.runUntil(4000);
    sim.interrupt(byName(t, 'PC 1'));
    sim.runUntil(sim.now + 12_000);
    return sim.getPacketLog();
  },
  'm129-lab-a1': labLog,
  'm129-lab-a2': labLog,
  'm129-lab-a3': labLog,
  'm129-lab-a4': labLog,
  'ipv6-gk-3': (t) => {
    const sim = new Simulation(t);
    sim.runUntil(3000);
    sim.ping(byName(t, 'PC A'), '2001:db8:acad:2::10');
    sim.runUntil(sim.now + 6000);
    return sim.getPacketLog();
  },
  'sniff-arp': (t) => {
    const sim = new Simulation(t);
    sim.ping(byName(t, 'PC 1'), '192.168.1.20');
    sim.runUntil(10_000);
    return sim.getPacketLog();
  },
};

describe('Aufgabenkatalog', () => {
  it('hat Aufgaben von 1 bis 5 Sternen', () => {
    expect(new Set(CATALOG.map((e) => e.stars))).toEqual(new Set([1, 2, 3, 4, 5]));
  });

  it.each(CATALOG.map((e) => e.id))('%s: Startnetz ist gültig, ungelöst und hat eine funktionierende Musterlösung', (id) => {
    const entry = CATALOG.find((e) => e.id === id)!;
    const { topology, tasks } = entry.build();
    const parsed = parseProject(serializeProject(topology, tasks));
    expect(parsed.ok).toBe(true);
    expect(tasks.difficulty).toBe(entry.stars);
    expect(passed(topology, id).every((r) => r.passed)).toBe(false);
    const solved = SOLUTIONS[id]!(topology);
    // Fragen ohne eigene Musterantwort: die erste akzeptierte Antwort (Auswahlfragen in der Sprache des Tests).
    const given = Object.fromEntries(tasks.goals.flatMap((g) => (g.check.type === 'answer' && g.check.accept?.[0] ? [[g.id, g.check.accept[0]]] : [])));
    const results = passed(solved, id, LOGS[id]?.(solved), Object.keys(given).length || ANSWERS[id] ? { ...given, ...ANSWERS[id] } : undefined);
    expect(results.filter((r) => !r.passed)).toEqual([]);
  });
});

describe('Herkunft einer Aufgabe', () => {
  it('erkennt Übungen aus dem Katalog (öffentliche Musterlösung), eigene Aufgaben nicht', () => {
    const entry = CATALOG.find((e) => e.id === 'two-subnets')!;
    expect(catalogEntryOf(entry.build().tasks)).toBe('two-subnets');
    const own = entry.build().tasks;
    expect(catalogEntryOf({ ...own, goals: own.goals.slice(1) })).toBeNull();
    expect(catalogEntryOf(null)).toBeNull();
  });
});
