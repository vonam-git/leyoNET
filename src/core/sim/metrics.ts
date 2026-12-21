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
import { buildResponse, parseRequest } from '../net/http';
import { formatOpenMetrics, METRICS_PATH, METRICS_PORT, OPENMETRICS_CONTENT_TYPE, type MetricFamily, type MetricSample } from '../net/metrics';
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
