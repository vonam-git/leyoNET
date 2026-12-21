/**
 * System-Exporter: stellt Kennzahlen eines Rechners im OpenMetrics-Textformat unter /metrics
 * bereit (Pull-Modell). Ein Metrik-Server oder der simulierte Browser holt sie per HTTP ab.
 *
 * Es werden nur Kennzahlen ausgegeben, die wirklich aus der Simulation stammen (Betriebszeit,
 * Bytes je Anschluss, Verbindungszustand) - keine erfundenen Werte. Das Format ist OpenMetrics
 * (offene Spezifikation); die normierte Alarmgrundlage liegt bei SNMP (RMON RFC 2819, Alarm-MIB
 * RFC 3877).
 */

import { cliIfaceName } from '../cli/names';
import type { Device } from '../model/types';
import { buildResponse, parseRequest, parseResponse } from '../net/http';
import type { AlertSeverity } from '../model/types';
import { compareAlert, formatOpenMetrics, labelKey, METRICS_PATH, METRICS_PORT, OPENMETRICS_CONTENT_TYPE, parseOpenMetrics, SCRAPE_INTERVAL, type MetricFamily, type MetricSample, type ParsedSample } from '../net/metrics';
import type { NodeContext } from './simulation';
import type { TcpStack } from './tcp';

/** Kennzahl-Familien eines Rechners aus dem Simulationszustand (deterministisch). */
export function deviceMetricFamilies(device: Device, ctx: NodeContext): MetricFamily[] {
  const rx: MetricSample[] = [];
  const tx: MetricSample[] = [];
  const up: MetricSample[] = [];
  for (const iface of device.interfaces) {
    const labels = { device: device.name, interface: cliIfaceName(device, iface.index) };
    const octets = ctx.octets(iface.index);
    rx.push({ labels, value: octets.in });
    tx.push({ labels, value: octets.out });
    up.push({ labels, value: ctx.isConnected(iface.index) ? 1 : 0 });
  }
  return [
    { name: 'node_up', type: 'gauge', help: 'Exporter erreichbar (immer 1)', samples: [{ value: 1 }] },
    { name: 'node_time_seconds', type: 'gauge', help: 'Simulationszeit in Sekunden', unit: 'seconds', samples: [{ value: Math.floor(ctx.now) / 1000 }] },
    { name: 'node_network_receive_bytes', type: 'counter', help: 'Empfangene Bytes je Anschluss', unit: 'bytes', samples: rx },
    { name: 'node_network_transmit_bytes', type: 'counter', help: 'Gesendete Bytes je Anschluss', unit: 'bytes', samples: tx },
    { name: 'node_interface_up', type: 'gauge', help: 'Anschluss verbunden (1) oder nicht (0)', samples: up },
  ];
}

/** OpenMetrics-Ausgabe eines Rechners als Text (für den Metrik-Server und Tests). */
export function metricsText(device: Device, ctx: NodeContext): string {
  return formatOpenMetrics(deviceMetricFamilies(device, ctx));
}

/** Was der Exporter von der Simulation braucht. */
export interface MetricsHost {
  readonly ctx: NodeContext;
  readonly tcp: TcpStack;
}

/** TCP-Dienst auf dem Metrik-Port; beantwortet GET /metrics mit der OpenMetrics-Ausgabe. */
export class MetricsServer {
  constructor(private readonly host: MetricsHost) {
    host.tcp.listen(METRICS_PORT, () => {
      if (!this.host.ctx.device()?.metricsExporter) return null; // Dienst aus: Port geschlossen
      let buffer = '';
      let answered = false;
      return {
        onData: (conn, data) => {
          buffer += data;
          const request = parseRequest(buffer);
          if (!request || answered) return;
          answered = true;
          const device = this.host.ctx.device();
          if (request.path === METRICS_PATH && device?.metricsExporter) {
            conn.write(buildResponse(200, metricsText(device, this.host.ctx), OPENMETRICS_CONTENT_TYPE));
          } else {
            conn.write(buildResponse(404, 'not found\n', 'text/plain; charset=utf-8'));
          }
          conn.close();
        },
        onEnd: (conn) => conn.close(),
      };
    });
  }
}

/** Ein Punkt im Verlauf eines Ziels (eine Abfrage). */
export interface HistoryPoint {
  /** Zeitpunkt der Abfrage (ms). */
  when: number;
  /** War das Ziel erreichbar? */
  up: boolean;
  /** Empfangene Bytes gesamt (Summe über Anschlüsse). */
  rx: number;
  /** Gesendete Bytes gesamt (Summe über Anschlüsse). */
  tx: number;
}

/** Ergebnis einer Abfrage eines Ziels durch den Metrik-Server. */
export interface ScrapedTarget {
  address: string;
  /** Antwortete das Ziel mit HTTP 200? */
  up: boolean;
  /** Zeitpunkt der letzten Abfrage (Simulationszeit, ms); 0 = noch nie. */
  when: number;
  /** Zuletzt gelesene Proben. */
  samples: ParsedSample[];
  /** Kurzer Verlauf der letzten Abfragen (für die Verfügbarkeits-Zeitleiste). */
  history: HistoryPoint[];
}

/** Ein ausgelöster oder anstehender Alarm. */
export interface ActiveAlert {
  /** Name der Regel. */
  rule: string;
  severity: AlertSeverity;
  /** Ziel, auf das der Alarm zutrifft. */
  target: string;
  /** Labels der betroffenen Probe (z.B. Anschluss). */
  labels: Record<string, string>;
  metric: string;
  /** Zuletzt gemessener Wert. */
  value: number;
  /** pending: Bedingung gilt, Haltezeit noch nicht erreicht; firing: Alarm ausgelöst. */
  state: 'pending' | 'firing';
  /** Zeitpunkt, seit dem die Bedingung ununterbrochen gilt (ms). */
  since: number;
}

/** Zustand des Metrik-Servers für die Anzeige. */
export interface MetricsServerState {
  targets: ScrapedTarget[];
  alerts: ActiveAlert[];
}

/** Was der Metrik-Server von der Simulation braucht. */
export interface MetricsScraperHost {
  readonly ctx: NodeContext;
  readonly tcp: TcpStack;
}

/**
 * Metrik-Server (Pull): holt periodisch /metrics von den eingetragenen Zielen per HTTP, liest die
 * OpenMetrics-Ausgabe ein und merkt sich je Ziel den letzten Stand (erreichbar, Proben).
 */
/** Länge des gespeicherten Verlaufs je Ziel (Anzahl Abfragen). */
export const MAX_HISTORY = 60;

/** Summe aller Proben mit einem bestimmten Namen (über alle Labels). */
function sumSamples(samples: ParsedSample[], name: string): number {
  return samples.reduce((total, sample) => (sample.name === name ? total + sample.value : total), 0);
}

export class MetricsScraper {
  #results = new Map<string, ScrapedTarget>();
  #history = new Map<string, HistoryPoint[]>();
  #alerts = new Map<string, ActiveAlert>();
  #booted = false;

  constructor(private readonly host: MetricsScraperHost) {}

  boot(): void {
    if (this.#booted) return;
    this.#booted = true;
    this.host.ctx.schedule(2000, () => this.#tick());
  }

  #tick(): void {
    const config = this.host.ctx.device()?.metricsServer;
    this.host.ctx.schedule((config?.interval ?? SCRAPE_INTERVAL.default) * 1000, () => this.#tick());
    if (!config) return;
    for (const key of [...this.#results.keys()]) if (!config.targets.includes(key)) this.#results.delete(key);
    for (const key of [...this.#history.keys()]) if (!config.targets.includes(key)) this.#history.delete(key);
    this.#evaluate(); // Regeln auf dem Stand der letzten Runde auswerten
    for (const target of config.targets) this.#scrape(target);
  }

  /** Alarmregeln gegen die zuletzt eingelesenen Proben prüfen (je Ziel und Labelmenge). */
  #evaluate(): void {
    const config = this.host.ctx.device()?.metricsServer;
    const rules = config?.rules ?? [];
    const now = this.host.ctx.now;
    const active = new Set<string>();
    for (const rule of rules) {
      for (const target of config!.targets) {
        const result = this.#results.get(target);
        if (!result || result.when === 0) continue; // noch nie abgefragt
        // Synthetische Probe «up» (erreichbar) wie bei echten Metrik-Servern.
        const samples: ParsedSample[] = [...result.samples, { name: 'up', labels: {}, value: result.up ? 1 : 0 }];
        for (const sample of samples) {
          if (sample.name !== rule.metric || !compareAlert(sample.value, rule.op, rule.threshold)) continue;
          const key = `${rule.name}\u0000${target}\u0000${labelKey(sample.labels)}`;
          active.add(key);
          const since = this.#alerts.get(key)?.since ?? now;
          this.#alerts.set(key, {
            rule: rule.name,
            severity: rule.severity ?? 'warning',
            target,
            labels: sample.labels,
            metric: rule.metric,
            value: sample.value,
            state: now - since >= (rule.for ?? 0) * 1000 ? 'firing' : 'pending',
            since,
          });
        }
      }
    }
    for (const key of [...this.#alerts.keys()]) if (!active.has(key)) this.#alerts.delete(key); // aufgelöst
  }

  #scrape(target: string): void {
    let buffer = '';
    let done = false;
    const finish = (up: boolean, samples: ParsedSample[]) => {
      if (done) return;
      done = true;
      const point: HistoryPoint = { when: this.host.ctx.now, up, rx: sumSamples(samples, 'node_network_receive_bytes_total'), tx: sumSamples(samples, 'node_network_transmit_bytes_total') };
      const history = [...(this.#history.get(target) ?? []), point].slice(-MAX_HISTORY);
      this.#history.set(target, history);
      this.#results.set(target, { address: target, up, when: this.host.ctx.now, samples, history });
    };
    const conn = this.host.tcp.connect(target, METRICS_PORT, {
      onOpen: (c) => c.write(`GET ${METRICS_PATH} HTTP/1.1\r\nHost: ${target}\r\nConnection: close\r\n\r\n`),
      onData: (_c, data) => {
        buffer += data;
      },
      onEnd: (c) => {
        const response = parseResponse(buffer, true);
        finish(!!response && response.status === 200, response && response.status === 200 ? parseOpenMetrics(response.body) : []);
        c.close();
      },
      onError: () => finish(false, []),
    });
    if (!conn) finish(false, []);
  }

  state(): MetricsServerState {
    const targets = this.host.ctx.device()?.metricsServer?.targets ?? [];
    const severity = { critical: 0, warning: 1, info: 2 };
    const alerts = [...this.#alerts.values()].sort((a, b) => (a.state === b.state ? severity[a.severity] - severity[b.severity] : a.state === 'firing' ? -1 : 1));
    return {
      targets: targets.map((address) => this.#results.get(address) ?? { address, up: false, when: 0, samples: [], history: [] }),
      alerts,
    };
  }
}
