/**
 * Fluss-Zwischenspeicher für den Flussdaten-Export (NetFlow v9 RFC 3954, IPFIX RFC 7011).
 * Reine Logik ohne Paketpfad: Pakete mit gleichem Schlüssel (Quelle, Ziel, Quell-/Zielport,
 * Protokoll, Eingangs-Anschluss) werden zu einem Fluss zusammengefasst. Zwei Timeouts steuern,
 * wann ein Fluss exportiert wird:
 *  - aktives Timeout: ein laufender Fluss wird spätestens so oft exportiert (Zähler danach zurück
 *    auf 0, der Fluss läuft weiter);
 *  - inaktives Timeout: ein Fluss ohne neue Pakete gilt als beendet, wird exportiert und entfernt.
 * Alle Zeiten in Millisekunden (wie die Simulationszeit). Deterministisch: keine Uhr, kein Zufall.
 */

import type { Device, FlowExportConfig, FlowProtocol } from '../model/types';
import { FLOW_ACTIVE_TIMEOUT, FLOW_IDLE_TIMEOUT, FLOW_PORT } from '../net/flow';
import type { FlowExportMessage, Ipv4Packet, UdpDatagram } from './frames';
import type { SendError } from './ip';
import type { NodeContext } from './simulation';

/** Schlüssel eines Flusses (5-Tupel plus Eingangs-Anschluss). */
export interface FlowKey {
  src: string;
  dst: string;
  srcPort: number;
  dstPort: number;
  /** IP-Protokollnummer (6 TCP, 17 UDP, 1 ICMP …). */
  protocol: number;
  /** Index des Eingangs-Anschlusses. */
  ingress: number;
}

/** Ein zusammengefasster Fluss mit Zählern und Zeiten (ms). */
export interface FlowRecord extends FlowKey {
  bytes: number;
  packets: number;
  start: number;
  last: number;
}

/** Eindeutige Kennung eines Fluss-Schlüssels (für die interne Map). */
export function flowKeyId(k: FlowKey): string {
  return `${k.src}|${k.dst}|${k.srcPort}|${k.dstPort}|${k.protocol}|${k.ingress}`;
}

/** Höchstzahl gleichzeitiger Flüsse je Exporter (gegen unbegrenztes Wachstum). */
export const MAX_FLOWS = 4096;

export class FlowCache {
  #flows = new Map<string, FlowRecord>();

  /** @param activeMs aktives Timeout, @param idleMs inaktives Timeout (beide in Millisekunden). */
  constructor(
    private readonly activeMs: number,
    private readonly idleMs: number,
  ) {}

  get size(): number {
    return this.#flows.size;
  }

  /** Ein Paket einordnen: zum passenden Fluss zählen oder einen neuen anlegen. */
  observe(key: FlowKey, bytes: number, now: number): void {
    const id = flowKeyId(key);
    const existing = this.#flows.get(id);
    if (existing) {
      existing.bytes += bytes;
      existing.packets += 1;
      existing.last = now;
      return;
    }
    if (this.#flows.size >= MAX_FLOWS) return; // voll: neue Flüsse verwerfen, laufende bleiben
    this.#flows.set(id, { ...key, bytes, packets: 1, start: now, last: now });
  }

  /**
   * Flüsse, die laut Timeouts jetzt zu exportieren sind. Inaktive (idle) werden entfernt,
   * aktive (lang laufend) exportiert und mit zurückgesetzten Zählern weitergeführt.
   */
  due(now: number): FlowRecord[] {
    const out: FlowRecord[] = [];
    for (const [id, flow] of this.#flows) {
      if (now - flow.last >= this.idleMs) {
        out.push({ ...flow });
        this.#flows.delete(id);
      } else if (now - flow.start >= this.activeMs) {
        out.push({ ...flow });
        flow.start = now;
        flow.bytes = 0;
        flow.packets = 0;
      }
    }
    return out;
  }

  /** Alle verbliebenen Flüsse ausgeben und den Speicher leeren (z.B. beim Zurücksetzen). */
  flush(): FlowRecord[] {
    const out = [...this.#flows.values()].map((f) => ({ ...f }));
    this.#flows.clear();
    return out;
  }
}

/** 5-Tupel-Teil (Ports und IP-Protokollnummer) aus einem IPv4-Paket. */
function tuple(packet: Ipv4Packet): { srcPort: number; dstPort: number; protocol: number } {
  const p = packet.payload;
  if (p.kind === 'udp') return { srcPort: p.srcPort, dstPort: p.dstPort, protocol: 17 };
  if (p.kind === 'tcp') return { srcPort: p.srcPort, dstPort: p.dstPort, protocol: 6 };
  if (p.kind === 'icmp') return { srcPort: 0, dstPort: 0, protocol: 1 };
  if (p.kind === 'esp') return { srcPort: 0, dstPort: 0, protocol: 50 };
  if (p.kind === 'ospf') return { srcPort: 0, dstPort: 0, protocol: 89 };
  if (p.kind === 'vrrp') return { srcPort: 0, dstPort: 0, protocol: 112 };
  return { srcPort: 0, dstPort: 0, protocol: 0 };
}

/** Was der Exporter von der Simulation braucht (wie der SNMP-Agent). */
export interface FlowExporterHost {
  readonly ctx: NodeContext;
  device(): Device | undefined;
  sendIp(dst: string, payload: UdpDatagram, options?: { src?: string }, onError?: (e: SendError) => void): void;
  ready(): boolean;
}

const EPHEMERAL_PORT = 49_152;
/** Höchstens so viele Flüsse in einem Export-Paket (gegen übergrosse Datagramme). */
const MAX_RECORDS_PER_PACKET = 30;

/** Zustand des Exporters für die Anzeige. */
export interface FlowExporterState {
  collector: string;
  protocol: FlowProtocol;
  activeFlows: number;
  exportedFlows: number;
  exportedBytes: number;
}

/**
 * Flussdaten-Exporter eines weiterleitenden Geräts: beobachtet weitergeleitete Pakete, fasst sie
 * im FlowCache zusammen und schickt fällige Flüsse (aktives/inaktives Timeout) als NetFlow v9
 * bzw. IPFIX an den Collector. Prüft die Konfiguration bei jedem Takt neu (geänderte Timeouts
 * setzen den Zwischenspeicher zurück).
 */
export class FlowExporter {
  #cache?: FlowCache;
  #signature = '';
  #seq = 0;
  #exportedFlows = 0;
  #exportedBytes = 0;
  #booted = false;

  constructor(private readonly host: FlowExporterHost) {}

  boot(): void {
    if (this.#booted) return;
    this.#booted = true;
    this.#tick();
  }

  #cfg(): FlowExportConfig | undefined {
    return this.host.device()?.flowExport;
  }

  #ensure(cfg: FlowExportConfig): FlowCache {
    const active = (cfg.activeTimeout ?? FLOW_ACTIVE_TIMEOUT.default) * 1000;
    const idle = (cfg.idleTimeout ?? FLOW_IDLE_TIMEOUT.default) * 1000;
    const signature = `${cfg.collector}|${cfg.protocol}|${active}|${idle}`;
    if (!this.#cache || this.#signature !== signature) {
      this.#cache = new FlowCache(active, idle);
      this.#signature = signature;
    }
    return this.#cache;
  }

  /** Ein weitergeleitetes IPv4-Paket einordnen (Eingangs-Anschluss, 5-Tupel, Layer-3-Bytes). */
  observe(ingress: number, packet: Ipv4Packet, bytes: number): void {
    const cfg = this.#cfg();
    if (!cfg) return;
    const t = tuple(packet);
    this.#ensure(cfg).observe({ src: packet.src, dst: packet.dst, srcPort: t.srcPort, dstPort: t.dstPort, protocol: t.protocol, ingress }, bytes, this.host.ctx.now);
  }

  #tick(): void {
    this.host.ctx.schedule(1000, () => this.#tick());
    const cfg = this.#cfg();
    if (!cfg || !this.#cache) return;
    const due = this.#cache.due(this.host.ctx.now);
    for (let i = 0; i < due.length; i += MAX_RECORDS_PER_PACKET) this.#send(cfg, due.slice(i, i + MAX_RECORDS_PER_PACKET));
  }

  #send(cfg: FlowExportConfig, records: FlowRecord[]): void {
    if (!records.length || !this.host.ready()) return;
    this.#seq += 1;
    this.#exportedFlows += records.length;
    for (const r of records) this.#exportedBytes += r.bytes;
    const message: FlowExportMessage = {
      kind: 'flow',
      version: cfg.protocol === 'ipfix' ? 10 : 9,
      seq: this.#seq,
      records: records.map((r) => ({ src: r.src, dst: r.dst, srcPort: r.srcPort, dstPort: r.dstPort, protocol: r.protocol, packets: r.packets, bytes: r.bytes })),
    };
    this.host.sendIp(cfg.collector, { kind: 'udp', srcPort: EPHEMERAL_PORT, dstPort: FLOW_PORT[cfg.protocol], payload: message });
  }

  state(): FlowExporterState {
    const cfg = this.#cfg();
    return { collector: cfg?.collector ?? '', protocol: cfg?.protocol ?? 'ipfix', activeFlows: this.#cache?.size ?? 0, exportedFlows: this.#exportedFlows, exportedBytes: this.#exportedBytes };
  }
}

/** Höchstzahl gespeicherter Flüsse im Collector; nur die stärksten (Top-Talker) werden angezeigt. */
const MAX_COLLECTOR_FLOWS = 512;
/** Höchstzahl unterscheidbarer Exporter (gegen gefälschte Quelladressen, die die Map aufblähen). */
const MAX_EXPORTERS = 64;
const TOP_TALKERS = 50;

/** Ein vom Collector gesammelter Fluss (über Export-Pakete hinweg zusammengezählt). */
export interface CollectorFlow {
  src: string;
  dst: string;
  srcPort: number;
  dstPort: number;
  protocol: number;
  packets: number;
  bytes: number;
  exporter: string;
}

/** Zustand des Collectors für die Anzeige. */
export interface FlowCollectorState {
  flows: CollectorFlow[];
  exporters: { address: string; flows: number }[];
  totalFlows: number;
  totalBytes: number;
}

/**
 * Flussdaten-Collector (Flussanalyse-Dienst auf einem Rechner): nimmt Export-Pakete entgegen und
 * zählt die Flüsse je 5-Tupel und Exporter zusammen, für eine Top-Talker-Auswertung.
 */
export class FlowCollector {
  #flows = new Map<string, CollectorFlow>();
  #exporters = new Map<string, number>();
  #totalFlows = 0;
  #totalBytes = 0;

  receive(from: string, msg: FlowExportMessage): void {
    if (this.#exporters.has(from) || this.#exporters.size < MAX_EXPORTERS) this.#exporters.set(from, (this.#exporters.get(from) ?? 0) + msg.records.length);
    for (const r of msg.records) {
      this.#totalFlows += 1;
      this.#totalBytes += r.bytes;
      const id = `${from}|${r.src}|${r.dst}|${r.srcPort}|${r.dstPort}|${r.protocol}`;
      const cur = this.#flows.get(id);
      if (cur) {
        cur.packets += r.packets;
        cur.bytes += r.bytes;
      } else if (this.#flows.size < MAX_COLLECTOR_FLOWS) {
        this.#flows.set(id, { src: r.src, dst: r.dst, srcPort: r.srcPort, dstPort: r.dstPort, protocol: r.protocol, packets: r.packets, bytes: r.bytes, exporter: from });
      }
    }
  }

  state(): FlowCollectorState {
    const flows = [...this.#flows.values()].sort((a, b) => b.bytes - a.bytes).slice(0, TOP_TALKERS).map((f) => ({ ...f }));
    const exporters = [...this.#exporters].map(([address, flows]) => ({ address, flows })).sort((a, b) => b.flows - a.flows);
    return { flows, exporters, totalFlows: this.#totalFlows, totalBytes: this.#totalBytes };
  }
}
