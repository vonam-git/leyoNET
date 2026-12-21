import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Simulation } from '../sim/simulation';
import { parseProject, serializeProject } from './project';

/**
 * Abwärtskompatibilität: Eine eingefrorene Projektdatei im Format von 1.20.0 muss sich in
 * neueren Versionen weiterhin laden lassen, über einen Speicher-/Ladezyklus unverändert
 * überstehen und simulierbar bleiben. So brechen neue Gerätetypen oder Felder bestehende
 * Dateien (z.B. aus einer früheren Prüfung) nicht.
 */
const text = readFileSync(join(__dirname, 'fixtures', 'projekt-1.20.0.json'), 'utf8');

describe('Abwärtskompatibilität des Projektformats', () => {
  it('lädt eine Datei aus 1.20.0', () => {
    const result = parseProject(text);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.topology.devices.map((d) => d.type).sort()).toEqual(['camera', 'ipphone', 'pc', 'pc', 'switch']);
  });

  it('übersteht Speichern und erneutes Laden unverändert', () => {
    const first = parseProject(text);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const again = parseProject(serializeProject(first.topology, null, []));
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.topology.devices.length).toBe(first.topology.devices.length);
    expect(again.topology.cables.length).toBe(first.topology.cables.length);
  });

  it('bleibt simulierbar: PC 1 erreicht PC 2 per Ping', () => {
    const result = parseProject(text);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const sim = new Simulation(result.topology);
    sim.ping('d1', '192.168.1.40');
    sim.runUntilIdle();
    const replies = sim.getDeviceState('d1').console.filter((l) => l.code === 'ping.reply');
    expect(replies.length).toBe(4);
  });
});
