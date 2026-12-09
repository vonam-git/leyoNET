import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Simulation, configureHost, execute, startSession, type Topology } from '../core';
import de from '../i18n/de.json';
import en from '../i18n/en.json';
import { DEMOS } from '../ui/demos';
import { goalReached } from './check';
import { SCENARIOS, deviceId, scenarioTopology, type Scenario } from './scenarios';
import { TASKS, TASK_TITLES, TEXTS } from './texts';

/** Labor auf leyonet.ch: Szenarien, Aufgaben und das gebaute Skript. */
const root = join(__dirname, '..', '..');
const byId = (id: string) => SCENARIOS.find((s) => s.id === id)!;

/** Zeilen in der Befehlszeile eines Geräts ausführen, wie im Labor. */
function cli(t: Topology, name: string, lines: string[]): { topology: Topology; output: string[] } {
  const id = deviceId(t, name)!;
  let { session } = startSession(t.devices.find((d) => d.id === id)!);
  const output: string[] = [];
  for (const line of lines) {
    const r = execute(session, line, { topology: t });
    output.push(...r.lines);
    if (r.topology) t = r.topology;
    session = r.session;
  }
  return { topology: t, output };
}

describe('Labor', () => {
  it.each(SCENARIOS.map((s) => [s.id, s] as const))('%s: Netz, Geräte und Texte vorhanden', (_id, sc: Scenario) => {
    const t = scenarioTopology(sc);
    expect(deviceId(t, sc.focus), sc.focus).toBeTruthy();
    for (const a of sc.actions) expect(deviceId(t, a.device), a.device).toBeTruthy();
    if (sc.challenge) expect(deviceId(t, sc.challenge.goal.device)).toBeTruthy();
    expect(DEMOS.some((d) => d.id === sc.demo), sc.demo).toBe(true);
    for (const lang of [de, en] as Record<string, string>[]) for (const k of ['title', 'text']) expect(lang[`demo.${sc.demo}.${k}`], `${sc.demo}.${k}`).toBeTruthy();
  });

  it('Texte de und en vollständig, jede Aufgabe mit Auftrag, Tipp und Titel', () => {
    expect(Object.keys(TEXTS.en).sort()).toEqual(Object.keys(TEXTS.de).sort());
    const tasks = SCENARIOS.filter((s) => s.challenge).map((s) => s.id).sort();
    for (const lang of ['de', 'en'] as const) {
      expect(Object.keys(TASKS[lang]).sort()).toEqual(tasks);
      expect(Object.keys(TASK_TITLES[lang]).sort()).toEqual(tasks);
    }
  });

  it('Knöpfe: Befehle der Befehlszeile gibt es, Endgeräte kennen ihre Befehle', () => {
    for (const sc of SCENARIOS) {
      const t = scenarioTopology(sc);
      const sim = new Simulation(t);
      sim.runUntil(500);
      for (const a of sc.actions) {
        if ('cli' in a) expect(cli(t, a.device, a.cli).output.join('\n'), `${sc.id}: ${a.cli.join('; ')}`).not.toMatch(/% (Invalid|Incomplete|Ambiguous|Unrecognized)/);
        if ('command' in a) {
          const id = deviceId(t, a.device)!;
          sim.runCommand(id, a.command);
          expect(sim.getDeviceState(id).console.map((l) => l.code), `${sc.id}: ${a.command}`).not.toContain('cmd.unknown');
        }
      }
    }
  });

  it('Ping-Netz: der Ping kommt an, die Konsole zeigt Antworten', () => {
    const t = scenarioTopology(byId('ping'));
    expect(goalReached(t, { device: 'PC 1', target: '192.168.2.10' })).toBe(true);
  });

  it('Aufgabe «Kein Weg nach draussen»: kaputt, mit Gateway gelöst', () => {
    const sc = byId('task-gateway');
    const t = scenarioTopology(sc);
    expect(goalReached(t, sc.challenge!.goal)).toBe(false);
    const fixed = configureHost(t, deviceId(t, 'PC 1')!, { ip: '192.168.1.10', mask: '255.255.255.0', gateway: '192.168.1.1', dns: '' });
    expect(fixed.ok).toBe(true);
    if (fixed.ok) expect(goalReached(fixed.value, sc.challenge!.goal)).toBe(true);
  });

  it('Aufgabe «Netz weg»: kaputt, mit no shutdown gelöst', () => {
    const sc = byId('task-shutdown');
    const t = scenarioTopology(sc);
    expect(goalReached(t, sc.challenge!.goal)).toBe(false);
    const { topology, output } = cli(t, 'Router 1', ['enable', 'show ip interface brief', 'configure terminal', 'interface eth1', 'no shutdown', 'end']);
    expect(output.join('\n')).toMatch(/eth1.*down/i);
    expect(goalReached(topology, sc.challenge!.goal)).toBe(true);
  });

  it('Aufgabe «Falscher Port»: kaputt, mit switchport access vlan gelöst', () => {
    const sc = byId('task-vlan');
    const t = scenarioTopology(sc);
    expect(goalReached(t, sc.challenge!.goal)).toBe(false);
    const { topology } = cli(t, 'Switch', ['enable', 'configure terminal', 'interface port3', 'switchport access vlan 10', 'end']);
    expect(goalReached(topology, sc.challenge!.goal)).toBe(true);
  });

  it('OSPF: Kabel R1–R2 trennen, der Traceroute läuft über R3', () => {
    let t = scenarioTopology(byId('ospf'));
    const sim = new Simulation(t);
    sim.runUntil(9000);
    const r1 = deviceId(t, 'R1')!;
    const r2 = deviceId(t, 'R2')!;
    const direct = t.cables.find((c) => [c.a.device, c.b.device].sort().join() === [r1, r2].sort().join())!;
    t = { ...t, cables: t.cables.filter((c) => c.id !== direct.id) };
    sim.updateTopology(t);
    sim.runUntil(60_000);
    const pc = deviceId(t, 'PC 1')!;
    sim.traceroute(pc, '192.168.2.10');
    sim.runUntil(75_000);
    const lines = sim.getDeviceState(pc).console;
    expect(lines.map((l) => l.code)).toContain('tracert.done');
    expect(JSON.stringify(lines)).toContain('10.0.13.3');
  });

  it('gebautes Skript: aktuell, ohne Speicher, ohne Verbindungen, ohne HTML aus Daten', () => {
    const js = readFileSync(join(root, 'website/httpdocs/js/labor.js'), 'utf8');
    expect(js.startsWith('/* leyoNET Labor – AGPL-3.0-or-later')).toBe(true);
    expect(js).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|innerHTML|insertAdjacentHTML|outerHTML|XMLHttpRequest|WebSocket|EventSource|sendBeacon|(?<![.\w}#])fetch\(|\beval\(|new Function/);
    // Nur Links (Simulator, Quellcode); http://… sind Adressen im simulierten Netz.
    expect([...new Set([...js.matchAll(/https:\/\/[a-z0-9.-]+/g)].map((m) => m[0]))].sort()).toEqual(['https://app.leyonet.ch', 'https://github.com']);
    // Nur die gebrauchten Texte (kein Katalog, keine Admin-Konsole).
    expect(js).not.toMatch(/"(catalog|admin|exam)\./);
    // Aktuell: jedes Szenario ist eingebaut («npm run build» baut das Skript neu).
    for (const sc of SCENARIOS) expect(js, sc.id).toMatch(new RegExp(`["'\`]${sc.id}["'\`]`));
  });
});
