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
