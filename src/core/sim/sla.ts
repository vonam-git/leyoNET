/**
 * Verfügbarkeit messen mit synthetischen Proben (angelehnt an «IP SLA»): Ein Gerät schickt
 * regelmässig einen ICMP-Echo (RFC 792) an ein Ziel und merkt sich je Probe, ob geantwortet
 * wurde und wie lange es dauerte (RTT). Daraus ergeben sich Verfügbarkeit (%), Verlust und
 * Schwankung (Jitter) über die Zeit – die Grundlage, um einen Ausfall früh zu sehen.
 *
 * «IP SLA» ist eine Hersteller-Funktion ohne eigene Norm; die Messung selbst ist ein normaler
 * ICMP-Echo. In leyoNET: eine Probe je Ziel, nur ICMP-Echo (kein UDP-/TCP-Jitter-Betrieb).
 */
import type { IcmpHost } from './apps';
import { PING_SIZE } from './apps';
import type { Ipv4Packet } from './frames';

/** ICMP-IDs der SLA-Proben liegen über denen von Ping/Traceroute (0x4000). */
const SLA_ID_BASE = 0x5000;
/** Nach so vielen ms ohne Antwort gilt eine Probe als verloren. */
export const SLA_TIMEOUT = 2000;
/** Erlaubtes Messintervall je Probe (Sekunden). */
export const SLA_FREQUENCY = { min: 1, max: 300, default: 10 } as const;
/** Höchstzahl Proben je Gerät. */
export const MAX_SLA = 8;
/** Länge des gespeicherten Verlaufs je Probe (Anzahl Messungen). */
export const MAX_SLA_HISTORY = 60;

/** Eine Messung: Zeitpunkt, erreichbar, und (falls erreichbar) die Laufzeit in ms. */
export interface SlaSample {
  when: number;
  up: boolean;
  rtt?: number;
}

/** Ausgewerteter Stand einer Probe für die Anzeige. */
export interface SlaResult {
  id: number;
  target: string;
  /** War die letzte Messung erfolgreich? */
  up: boolean;
  /** Laufzeit der letzten erfolgreichen Messung (ms). */
  lastRtt?: number;
  /** Mittlere Laufzeit über den Verlauf (ms). */
  avgRtt?: number;
  /** Mittlere Schwankung aufeinanderfolgender Laufzeiten (Jitter, ms). */
  jitter?: number;
  /** Anteil verlorener Messungen im Verlauf (0–1). */
  loss: number;
  /** Zahl der Messungen im Verlauf. */
  samples: number;
  history: SlaSample[];
}

interface ProbeState {
  lastSent: number;
  seq: number;
  outstanding: Map<number, number>;
  history: SlaSample[];
}

/** Was der SLA-Agent vom Gerät braucht: periodisch senden kann und die Konfiguration kennt. */
export interface SlaHost extends IcmpHost {}

export class SlaAgent {
  #states = new Map<number, ProbeState>();
  #booted = false;

  constructor(private readonly host: SlaHost) {}

  boot(): void {
    if (this.#booted) return;
    this.#booted = true;
    this.host.ctx.schedule(1000, () => this.#tick());
  }

  #tick(): void {
    this.host.ctx.schedule(1000, () => this.#tick());
    const probes = this.host.ctx.device()?.slaProbes ?? [];
    const now = this.host.ctx.now;
    // Zustände entfernter Proben aufräumen.
    const ids = new Set(probes.map((p) => p.id));
    for (const id of [...this.#states.keys()]) if (!ids.has(id)) this.#states.delete(id);
    for (const probe of probes) {
      const st = this.#ensure(probe.id);
      // Offene Messungen, die zu lange ohne Antwort sind: als Verlust werten.
      for (const [seq, sentAt] of [...st.outstanding]) {
        if (now - sentAt >= SLA_TIMEOUT) {
          st.outstanding.delete(seq);
          this.#record(st, { when: now, up: false });
        }
      }
      const interval = Math.max(SLA_FREQUENCY.min, Math.min(SLA_FREQUENCY.max, probe.interval)) * 1000;
      if (now - st.lastSent >= interval) {
        st.lastSent = now;
        const seq = ++st.seq;
        st.outstanding.set(seq, now);
        this.host.sendIp(
          probe.target,
          { kind: 'icmp', type: 'echoRequest', id: SLA_ID_BASE + probe.id, seq, size: PING_SIZE },
          {},
          () => {
            // Kein Weg zum Ziel / kein ARP: sofort als Verlust werten.
            if (st.outstanding.delete(seq)) this.#record(st, { when: this.host.ctx.now, up: false });
          },
        );
      }
    }
  }

  /** Eingehendes ICMP: gehört es zu einer Probe, die Laufzeit festhalten. */
  onIcmp(packet: Ipv4Packet): void {
    const icmp = packet.payload;
    if (icmp.kind !== 'icmp') return;
    if (icmp.type === 'echoReply') {
      const probeId = icmp.id - SLA_ID_BASE;
      const st = this.#states.get(probeId);
      if (!st) return;
      const sentAt = st.outstanding.get(icmp.seq);
      if (sentAt === undefined) return;
      st.outstanding.delete(icmp.seq);
      this.#record(st, { when: this.host.ctx.now, up: true, rtt: this.host.ctx.now - sentAt });
      return;
    }
    // Zustellung unmöglich (Router meldet): als Verlust werten.
    const original = icmp.original;
    if (!original) return;
    const probeId = original.id - SLA_ID_BASE;
    const st = this.#states.get(probeId);
    if (st && st.outstanding.delete(original.seq)) this.#record(st, { when: this.host.ctx.now, up: false });
  }

  #ensure(id: number): ProbeState {
    let st = this.#states.get(id);
    if (!st) {
      st = { lastSent: -Infinity, seq: 0, outstanding: new Map(), history: [] };
      this.#states.set(id, st);
    }
    return st;
  }

  #record(st: ProbeState, sample: SlaSample): void {
    st.history.push(sample);
    if (st.history.length > MAX_SLA_HISTORY) st.history.shift();
  }

  results(): SlaResult[] {
    const probes = this.host.ctx.device()?.slaProbes ?? [];
    return probes.map((probe) => {
      const history = this.#states.get(probe.id)?.history ?? [];
      const rtts = history.filter((s) => s.up && s.rtt !== undefined).map((s) => s.rtt!);
      const up = history.length ? history[history.length - 1]!.up : false;
      const lost = history.filter((s) => !s.up).length;
      const avgRtt = rtts.length ? rtts.reduce((a, b) => a + b, 0) / rtts.length : undefined;
      let jitter: number | undefined;
      if (rtts.length >= 2) {
        let sum = 0;
        for (let i = 1; i < rtts.length; i++) sum += Math.abs(rtts[i]! - rtts[i - 1]!);
        jitter = sum / (rtts.length - 1);
      }
      return {
        id: probe.id,
        target: probe.target,
        up,
        ...(rtts.length ? { lastRtt: rtts[rtts.length - 1] } : {}),
        ...(avgRtt !== undefined ? { avgRtt } : {}),
        ...(jitter !== undefined ? { jitter } : {}),
        loss: history.length ? lost / history.length : 0,
        samples: history.length,
        history,
      };
    });
  }
}
