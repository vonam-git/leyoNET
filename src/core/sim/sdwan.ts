/**
 * SD-WAN: richtlinienbasierte Pfadwahl über mehrere WAN-Verbindungen.
 *
 * Ein Zweigstellen-Router hat mehrere Uplinks ins Internet (je eine statische
 * Standardroute 0.0.0.0/0 über einen eigenen Anbieter). Lastverteilung je
 * Datenfluss (ECMP) und Ausfallsicherung (eine ausgefallene Verbindung fällt
 * aus der Routentabelle) ergeben sich bereits aus dem bestehenden Routing.
 *
 * SD-WAN ergänzt die **Steuerung**: bestimmte Verkehrsarten (nach Protokoll,
 * Zielport oder DSCP) sollen bevorzugt über eine bestimmte Verbindung laufen –
 * z.B. Telefonie über die schnelle Leitung, der Rest über die günstige. Die
 * Richtlinien geben je Art eine geordnete Liste bevorzugter Anschlüsse an; der
 * erste bevorzugte, der oben ist, wird gewählt. Ist keiner oben, greift wieder
 * die normale Wegwahl (ECMP mit Ausfallsicherung).
 */
import type { Ipv4Packet } from './frames';
import type { Route } from '../net/routing';
import type { SdwanPolicy } from '../model/types';

export type { SdwanPolicy };

function protoOf(packet: Ipv4Packet): 'tcp' | 'udp' | 'icmp' | 'other' {
  const p = packet.payload;
  if (p.kind === 'tcp' || p.kind === 'udp') return p.kind;
  if (p.kind === 'icmp') return 'icmp';
  return 'other';
}

function matches(policy: SdwanPolicy, packet: Ipv4Packet): boolean {
  if (policy.proto && policy.proto !== protoOf(packet)) return false;
  if (policy.dstPort !== undefined) {
    const p = packet.payload;
    if ((p.kind !== 'tcp' && p.kind !== 'udp') || p.dstPort !== policy.dstPort) return false;
  }
  if (policy.dscp !== undefined && (packet.dscp ?? 0) !== policy.dscp) return false;
  return true;
}

/**
 * Wählt nach den Richtlinien einen Uplink für ein weiterzuleitendes Paket.
 * Nur für Standard-gebundenen Verkehr (längstes Präfix ist 0.0.0.0/0); für
 * spezifischere Ziele greift SD-WAN nicht ein. Gibt `null` zurück, wenn keine
 * Richtlinie passt oder kein bevorzugter Uplink oben ist – dann gilt die
 * normale Wegwahl.
 */
export function sdwanSteer(
  policies: readonly SdwanPolicy[],
  matchingRoutes: readonly Route[],
  packet: Ipv4Packet,
  isUp: (iface: number) => boolean,
): Route | null {
  if (!policies.length || !matchingRoutes.length || matchingRoutes[0].prefix !== 0) return null;
  const policy = policies.find((p) => matches(p, packet));
  if (!policy) return null;
  for (const iface of policy.prefer) {
    const route = matchingRoutes.find((r) => r.iface === iface);
    if (route && isUp(iface)) return route;
  }
  return null;
}
