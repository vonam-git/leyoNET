/**
 * Streaming-Telemetrie, vereinfacht nach gNMI (OpenConfig): Ein Gerät (Ziel/Target) schickt dem
 * Collector seinen Zustand periodisch zu (Abo/Push), statt ihn abzuwarten (SNMP/Pull). Übertragen
 * wird über TCP (Port 57400), auf Wunsch TLS-verschlüsselt (ehrlich: der Mitschnitt zeigt dann
 * Chiffrat). Es werden nur echte Werte aus der Simulation gesendet (siehe `net/yang.ts`).
 *
 * Rahmenbildung wie bei Syslog über TCP (RFC 6587, Octet-Framing): «<Länge> <JSON>». So kann der
 * Collector mehrere Meldungen aus einem TCP-Strom wieder trennen.
 */

import type { MetricFamily } from './metrics';
import { OPENCONFIG_LEAVES, instancePath, perInterface, schemaPath } from './yang';

/** gNMI-Standardport (Ziel lauscht; Collector baut die Verbindung zwar auf, hier kehrt das Gerät es um und schickt aktiv). */
export const TELEMETRY_PORT = 57400;
/** Sendeintervall in Sekunden. */
export const TELEMETRY_INTERVAL = { min: 1, max: 3600, default: 10 } as const;
/** Höchstzahl abonnierter Pfade je Gerät. */
export const MAX_TELEMETRY_PATHS = 16;
/** Höchstzahl unterscheidbarer Ziele im Collector (gegen aufgeblähte Maps). */
export const MAX_TELEMETRY_TARGETS = 64;
/** Höchstzahl gespeicherter Werte je Ziel im Collector. */
export const MAX_TELEMETRY_SAMPLES = 256;

/** Ein einzelner Wert mit seinem Modellpfad. */
export interface TelemetrySample {
  path: string;
  value: number;
}

/** Eine Telemetrie-Meldung eines Ziels an den Collector. */
export interface TelemetryUpdate {
  /** Name des Ziels (Gerät), das meldet. */
  target: string;
  /** Simulationszeit in Millisekunden. */
  timestamp: number;
  samples: TelemetrySample[];
}

/**
 * Die zu sendenden Werte aus den Kennzahl-Familien des Geräts bilden, gemäss dem Datenmodell und
 * den abonnierten Pfaden (`paths` leer = alle). Schnittstellenbezogene Blätter werden je Anschluss
 * ausgegeben, mit dem Anschlussnamen im Pfad.
 */
export function telemetryUpdates(families: MetricFamily[], paths?: readonly string[]): TelemetrySample[] {
  const byName = new Map(families.map((f) => [f.name, f]));
  const wanted = paths && paths.length ? paths : null;
  const out: TelemetrySample[] = [];
  for (const leaf of OPENCONFIG_LEAVES) {
    if (wanted && !wanted.some((p) => schemaPath(leaf).startsWith(p))) continue;
    const family = byName.get(leaf.metric);
    if (!family) continue;
    for (const sample of family.samples) {
      const iface = perInterface(leaf) ? (sample.labels?.interface as string | undefined) : undefined;
      if (perInterface(leaf) && iface === undefined) continue;
      out.push({ path: instancePath(leaf, iface), value: sample.value });
    }
  }
  return out;
}

/** Eine Meldung in einen Rahmen verpacken (Octet-Framing wie RFC 6587). */
export function frameTelemetry(update: TelemetryUpdate): string {
  const line = JSON.stringify(update);
  return `${line.length} ${line}`;
}

/** Höchstlänge einer einzelnen Rahmenzeile (gegen übergrosse oder fehlerhafte Angaben). */
const MAX_FRAME = 65_536;

/**
 * Rahmen aus einem TCP-Strom trennen (Octet-Framing). Gibt die vollständigen Meldungen und den
 * noch unvollständigen Rest zurück. Fehlerhafte Rahmen werden übersprungen.
 */
export function parseTelemetryFrames(buffer: string): { updates: TelemetryUpdate[]; rest: string } {
  const updates: TelemetryUpdate[] = [];
  let rest = buffer;
  for (;;) {
    const space = rest.indexOf(' ');
    if (space < 0) break; // noch keine Längenangabe im Puffer
    if (space === 0 || space > 6) {
      rest = rest.slice(space + 1); // fehlerhafte Längenangabe: verwerfen und neu aufsetzen
      continue;
    }
    const len = Number(rest.slice(0, space));
    if (!Number.isInteger(len) || len < 0 || len > MAX_FRAME) {
      rest = rest.slice(space + 1); // unbrauchbare Länge: verwerfen und weiter
      continue;
    }
    if (rest.length < space + 1 + len) break; // Rahmen noch nicht vollständig
    const body = rest.slice(space + 1, space + 1 + len);
    rest = rest.slice(space + 1 + len);
    const parsed = parseUpdate(body);
    if (parsed) updates.push(parsed);
  }
  return { updates, rest };
}

function parseUpdate(body: string): TelemetryUpdate | null {
  try {
    const obj = JSON.parse(body) as unknown;
    if (!obj || typeof obj !== 'object') return null;
    const o = obj as Record<string, unknown>;
    if (typeof o.target !== 'string' || typeof o.timestamp !== 'number' || !Array.isArray(o.samples)) return null;
    const samples: TelemetrySample[] = [];
    for (const s of o.samples) {
      if (s && typeof s === 'object' && typeof (s as Record<string, unknown>).path === 'string' && typeof (s as Record<string, unknown>).value === 'number') {
        samples.push({ path: (s as Record<string, unknown>).path as string, value: (s as Record<string, unknown>).value as number });
      }
    }
    return { target: o.target, timestamp: o.timestamp, samples };
  } catch {
    return null;
  }
}
