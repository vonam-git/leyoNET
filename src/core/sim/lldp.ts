/**
 * LLDP-Nachbarschaft (IEEE 802.1AB): Geräte stellen sich am Port vor und sammeln, was die
 * Gegenstelle meldet. Reiner Zustand ohne DOM – die Gerätesimulationen senden periodisch
 * (`LLDP_TX_INTERVAL`) und reichen empfangene LLDPDUs an `receive()` weiter. `neighbors()`
 * liefert die gültigen Einträge und entfernt abgelaufene (TTL aus der LLDPDU).
 *
 * Bewusst vereinfacht, aber nach Norm: Chassis-ID (Basis-MAC), Port-ID, System-Name,
 * optionale Verwaltungsadresse und Fähigkeiten (Bridge/Router/Station …).
 */
import type { LldpCapability, LldpPdu } from './frames';

/** Sendeintervall (msgTxInterval, IEEE 802.1AB, Standard 30 s). */
export const LLDP_TX_INTERVAL = 30_000;
/** Lebensdauer der eigenen Meldung (txTTL = msgTxInterval × msgTxHold(4) / 1000 = 120 s). */
export const LLDP_TTL = 120;

/** Ein Eintrag der Nachbartabelle, gesehen an einem lokalen Anschluss. */
export interface LldpNeighbor {
  /** Lokaler Anschluss (0-basiert), an dem der Nachbar gesehen wird. */
  localPort: number;
  /** Chassis-ID des Nachbarn (Basis-MAC). */
  chassis: string;
  /** Port-ID des Nachbarn (Anschlussname). */
  port: string;
  /** System-Name des Nachbarn. */
  system: string;
  /** Verwaltungsadresse des Nachbarn, falls gemeldet. */
  mgmt?: string;
  /** Fähigkeiten des Nachbarn, falls gemeldet. */
  caps?: LldpCapability[];
  /** Simulationszeit (ms), zu der der Eintrag ohne Auffrischung verfällt. */
  expires: number;
}

export class LldpAgent {
  /** Je lokalem Anschluss der zuletzt gehörte Nachbar (ein Nachbar je direkter Leitung). */
  #byPort = new Map<number, LldpNeighbor>();

  /** Eine empfangene LLDPDU verbuchen (TTL = 0 entfernt den Eintrag, «Shutdown»). */
  receive(localPort: number, pdu: LldpPdu, now: number): void {
    if (pdu.ttl <= 0) {
      this.#byPort.delete(localPort);
      return;
    }
    this.#byPort.set(localPort, {
      localPort,
      chassis: pdu.chassis,
      port: pdu.port,
      system: pdu.system,
      ...(pdu.mgmt ? { mgmt: pdu.mgmt } : {}),
      ...(pdu.caps && pdu.caps.length ? { caps: pdu.caps } : {}),
      expires: now + pdu.ttl * 1000,
    });
  }

  /** Gültige Nachbarn (abgelaufene werden entfernt), nach lokalem Anschluss sortiert. */
  neighbors(now: number): LldpNeighbor[] {
    for (const [port, n] of this.#byPort) if (n.expires <= now) this.#byPort.delete(port);
    return [...this.#byPort.values()].sort((a, b) => a.localPort - b.localPort);
  }

  /** Einen Anschluss vergessen (Leitung getrennt oder Port abgeschaltet). */
  reset(port: number): void {
    this.#byPort.delete(port);
  }
}
