/**
 * Streaming-Telemetrie (gNMI-vereinfacht): Der Agent auf einem Router/einer Firewall schickt den
 * Gerätezustand (Modellpfade, siehe `net/yang.ts`) periodisch an den Collector (Push), über eine
 * stehende TCP-Verbindung (Port 57400), auf Wunsch TLS-verschlüsselt. Der Collector sammelt die
 * zuletzt gemeldeten Werte je Ziel. Nur echte Werte aus der Simulation, deterministisch.
 */

import type { Device } from '../model/types';
import type { MetricFamily } from '../net/metrics';
import {
  frameTelemetry,
  MAX_TELEMETRY_SAMPLES,
  MAX_TELEMETRY_TARGETS,
  parseTelemetryFrames,
  TELEMETRY_INTERVAL,
  TELEMETRY_PORT,
  telemetryUpdates,
  type TelemetryUpdate,
} from '../net/telemetry';
import { verifyServerCert } from './pki';
import type { NodeContext } from './simulation';
import type { TcpConnection, TcpStack } from './tcp';

/** Was der Telemetrie-Agent von der Simulation braucht. */
export interface TelemetryHost {
  readonly ctx: NodeContext;
  readonly tcp: TcpStack;
  device(): Device | undefined;
  /** Kennzahl-Familien des Geräts (aus `deviceMetricFamilies`). */
  families(): MetricFamily[];
}

/** Zustand des Agenten für die Anzeige. */
export interface TelemetryAgentState {
  collector: string;
  transport: 'tcp' | 'tls';
  interval: number;
  paths: string[];
  sent: number;
}

/**
 * Telemetrie-Agent eines Geräts: sendet in festem Takt eine Momentaufnahme der abonnierten Pfade
 * an den Collector. Eine stehende Verbindung je Collector/Transport; bricht sie ab, wird beim
 * nächsten Takt neu verbunden.
 */
export class TelemetryAgent {
  #conn: TcpConnection | undefined;
  #key = '';
  #lastSent = -Infinity;
  #sent = 0;
  #booted = false;
  #certChecked = false;
  #certBuffer = '';

  constructor(private readonly host: TelemetryHost) {}

  boot(): void {
    if (this.#booted) return;
    this.#booted = true;
    this.#tick();
  }

  #tick(): void {
    this.host.ctx.schedule(1000, () => this.#tick());
    const cfg = this.host.device()?.telemetry;
    if (!cfg) {
      this.#drop();
      return;
    }
    const interval = (cfg.interval ?? TELEMETRY_INTERVAL.default) * 1000;
    if (this.host.ctx.now - this.#lastSent < interval) return;
    this.#lastSent = this.host.ctx.now;
    this.#send();
  }

  #send(): void {
    const device = this.host.device();
    const cfg = device?.telemetry;
    if (!device || !cfg) return;
    const samples = telemetryUpdates(this.host.families(), cfg.paths);
    if (!samples.length) return;
    const transport = cfg.transport === 'tls' ? 'tls' : 'tcp';
    const key = `${cfg.collector}:${transport}`;
    if (!this.#conn || this.#key !== key) {
      this.#conn?.close();
      this.#key = key;
      this.#certChecked = false;
      this.#certBuffer = '';
      // Über TLS prüft der Agent ein vorgezeigtes Collector-Zertifikat und meldet das Ergebnis
      // (der Strom läuft opportunistisch weiter – Telemetrie ist einseitig).
      const onData = transport === 'tls' ? (_c: TcpConnection, data: string) => this.#checkCert(cfg.collector, data) : undefined;
      this.#conn = this.host.tcp.connect(cfg.collector, TELEMETRY_PORT, { onData, onError: () => this.#drop(), onClose: () => this.#drop(), onEnd: () => this.#drop() }, transport === 'tls') ?? undefined;
    }
    const update: TelemetryUpdate = { target: device.name, timestamp: Math.floor(this.host.ctx.now), samples };
    this.#conn?.write(frameTelemetry(update));
    this.#sent += 1;
  }

  /** Erste Zeile der TLS-Verbindung auf ein Collector-Zertifikat prüfen und das Ergebnis melden. */
  #checkCert(collector: string, data: string): void {
    if (this.#certChecked) return;
    this.#certBuffer += data;
    const nl = this.#certBuffer.indexOf('\n');
    if (nl < 0) return;
    const firstLine = this.#certBuffer.slice(0, nl);
    this.#certBuffer = '';
    this.#certChecked = true;
    if (!firstLine.startsWith('CERT ')) return;
    const certHost = { ctx: this.host.ctx, tcp: this.host.tcp, resolver: { resolveAddress: (_n: string, cb: (r: { ok: boolean; ip?: string }) => void) => cb({ ok: false }) } };
    verifyServerCert(certHost, firstLine, null, (result) => {
      if (result.ok) this.host.ctx.print('telemetry.secure', { server: collector, subject: result.cert.subject });
      else this.host.ctx.print(`telemetry.cert.${result.reason}`, { server: collector });
    });
  }

  #drop(): void {
    this.#conn = undefined;
    this.#key = '';
  }

  state(): TelemetryAgentState {
    const cfg = this.host.device()?.telemetry;
    return {
      collector: cfg?.collector ?? '',
      transport: cfg?.transport === 'tls' ? 'tls' : 'tcp',
      interval: cfg?.interval ?? TELEMETRY_INTERVAL.default,
      paths: cfg?.paths ?? [],
      sent: this.#sent,
    };
  }
}

/** Was der Collector je Ziel speichert. */
export interface CollectorTarget {
  target: string;
  from: string;
  lastSeen: number;
  samples: { path: string; value: number }[];
}

/** Zustand des Collectors für die Anzeige. */
export interface TelemetryCollectorState {
  targets: CollectorTarget[];
  totalUpdates: number;
}

/**
 * Telemetrie-Collector (Dienst auf einem Rechner): nimmt die Meldungen der Ziele entgegen und hält
 * je Ziel die zuletzt gemeldeten Werte. Begrenzte Zahl Ziele und Werte gegen unbegrenztes Wachstum.
 */
export class TelemetryCollector {
  #byTarget = new Map<string, { from: string; lastSeen: number; samples: Map<string, number> }>();
  #totalUpdates = 0;

  receive(from: string, update: TelemetryUpdate, now: number): void {
    const name = update.target || from;
    let entry = this.#byTarget.get(name);
    if (!entry) {
      if (this.#byTarget.size >= MAX_TELEMETRY_TARGETS) return; // voll: neue Ziele verwerfen
      entry = { from, lastSeen: now, samples: new Map() };
      this.#byTarget.set(name, entry);
    }
    entry.from = from;
    entry.lastSeen = now;
    this.#totalUpdates += 1;
    for (const s of update.samples) {
      if (!entry.samples.has(s.path) && entry.samples.size >= MAX_TELEMETRY_SAMPLES) continue;
      entry.samples.set(s.path, s.value);
    }
  }

  /** Hat der Collector je Telemetrie von diesem Ziel (Name) empfangen? */
  hasTarget(name: string): boolean {
    return this.#byTarget.has(name);
  }

  state(): TelemetryCollectorState {
    const targets: CollectorTarget[] = [...this.#byTarget.entries()].map(([target, e]) => ({
      target,
      from: e.from,
      lastSeen: e.lastSeen,
      samples: [...e.samples.entries()].map(([path, value]) => ({ path, value })).sort((a, b) => a.path.localeCompare(b.path)),
    }));
    targets.sort((a, b) => a.target.localeCompare(b.target));
    return { targets, totalUpdates: this.#totalUpdates };
  }
}

/** Puffert einen TCP-Strom und gibt die enthaltenen Meldungen an den Collector weiter. */
export function feedTelemetry(collector: TelemetryCollector, buffer: string, from: string, now: number): string {
  const { updates, rest } = parseTelemetryFrames(buffer);
  for (const u of updates) collector.receive(from, u, now);
  return rest;
}
