import type { FlowProtocol } from '../model/types';

/**
 * Flussdaten (NetFlow v9 nach RFC 3954, IPFIX nach RFC 7011/7012). Hier die Grundwerte;
 * die Zusammenfassung von Paketen zu Flüssen und der Export laufen in der Simulation.
 */

export const FLOW_PROTOCOLS: readonly FlowProtocol[] = ['ipfix', 'netflow9'];

/**
 * Übliche Ziel-Ports: IPFIX ist von der IANA auf UDP 4739 registriert, NetFlow v9 nutzt de
 * facto UDP 2055 (kein offizieller IANA-Dienst).
 */
export const FLOW_PORT: Record<FlowProtocol, number> = { ipfix: 4739, netflow9: 2055 };

/** Aktives Timeout (Sekunden): laufende Flüsse werden spätestens so oft exportiert. */
export const FLOW_ACTIVE_TIMEOUT = { min: 1, max: 1800, default: 60 } as const;

/** Inaktives Timeout (Sekunden): ruhende Flüsse gelten als beendet. */
export const FLOW_IDLE_TIMEOUT = { min: 1, max: 600, default: 15 } as const;
