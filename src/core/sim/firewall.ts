import { matchesAddress, type AccessList, type FirewallConfig, type FirewallRule } from '../model/security';
import type { EthernetFrame, Ipv4Packet } from './frames';
import type { NodeContext } from './simulation';

/**
 * Paketfilter eines Geräts. Regeln werden von oben nach unten geprüft, die
 * erste passende entscheidet; passt keine, gilt die Standardregel.
 *
 * Zustandsbehaftet (Stateful Inspection): Jede erlaubte Verbindung wird
 * gemerkt (Protokoll, Adressen, Ports bzw. ICMP-Kennung). Antworten darauf
 * und zugehörige ICMP-Fehlermeldungen kommen ohne eigene Regel zurück. Ohne
 * diese Einstellung braucht auch die Rückrichtung eine Regel – so sieht man,
 * warum es zustandsbehaftete Firewalls gibt.
 *
 * Router filtern weitergeleitete Pakete (nach einer Adressübersetzung DNAT,
 * vor SNAT, wie die FORWARD-Kette unter Linux), Endgeräte eingehende Pakete
 * an sich selbst. Pakete an den Router selbst prüft nur eine Regel, die
 * ausdrücklich eine seiner Adressen als Ziel nennt (z.B. «SSH aus dem Internet
 * sperren», wie die INPUT-Kette); so bleiben bestehende Regelwerke unverändert. Gesendet wird immer; erlaubt wird beim Empfang bzw. Weiterleiten.
 */

export const CONNECTION_TIMEOUT = 300_000;

export interface FirewallState {
  /** Treffer je Regel (gleiche Reihenfolge wie die Regeln). */
  hits: number[];
  defaultHits: number;
  blocked: number;
  /** Gemerkte Verbindungen (zustandsbehaftet). */
  connections: number;
}

interface Flow {
  protocol: 'tcp' | 'udp' | 'icmp' | 'other';
  src: string;
  dst: string;
  srcPort: number;
  dstPort: number;
}

function flowOf(packet: Ipv4Packet): Flow {
  const p = packet.payload;
  if (p.kind === 'tcp' || p.kind === 'udp') return { protocol: p.kind, src: packet.src, dst: packet.dst, srcPort: p.srcPort, dstPort: p.dstPort };
  if (p.kind === 'icmp') return { protocol: 'icmp', src: packet.src, dst: packet.dst, srcPort: p.id, dstPort: p.id };
  return { protocol: 'other', src: packet.src, dst: packet.dst, srcPort: 0, dstPort: 0 };
}

const key = (f: Flow) => `${f.protocol}|${f.src}|${f.srcPort}|${f.dst}|${f.dstPort}`;
const reverseKey = (f: Flow) => `${f.protocol}|${f.dst}|${f.dstPort}|${f.src}|${f.srcPort}`;

function ruleMatches(rule: FirewallRule, flow: Flow, inIface: number): boolean {
  if (rule.protocol !== 'any' && rule.protocol !== flow.protocol) return false;
  if (rule.iface !== undefined && rule.iface !== inIface) return false;
  if (rule.port !== undefined && flow.dstPort !== rule.port) return false;
  return matchesAddress(rule.src, flow.src) && matchesAddress(rule.dst, flow.dst);
}

/** Nennt die Regel genau diese eine Adresse (ohne Präfix, /32 bzw. /128)? */
function hostRule(dst: string, ip: string): boolean {
  if (dst === 'any') return false;
  const prefix = dst.split('/')[1];
  if (prefix !== undefined && prefix !== '32' && prefix !== '128') return false;
  return matchesAddress(dst, ip);
}

export class Firewall {
  #connections = new Map<string, number>();
  #hits: number[] = [];
  #defaultHits = 0;
  #blocked = 0;
  #configured: FirewallConfig | undefined;

  constructor(
    private readonly ctx: NodeContext,
    private readonly config: () => FirewallConfig | undefined,
  ) {}

  #current(): FirewallConfig | undefined {
    const config = this.config();
    // Neue Regeln: Zähler zurücksetzen.
    if (config !== this.#configured) {
      this.#configured = config;
      this.#hits = config ? config.rules.map(() => 0) : [];
      this.#defaultHits = 0;
    }
    return config;
  }

  /** Ausgehende Verbindung des Geräts selbst merken, damit die Antworten herein dürfen. */
  track(packet: Ipv4Packet) {
    const config = this.#current();
    if (!config || config.stateful === false) return;
    this.#connections.set(key(flowOf(packet)), this.ctx.now + CONNECTION_TIMEOUT);
  }

  /** Darf das Paket passieren? `inIface`: Anschluss, an dem es hereinkam (-1 = aus einem Tunnel). */
  allows(packet: Ipv4Packet, inIface: number): boolean {
    const config = this.#current();
    if (!config) return true;
    const flow = flowOf(packet);
    const now = this.ctx.now;
    if (config.stateful !== false) {
      // Ein Echo Request ist nie die Antwort auf eine Verbindung (gleiche ICMP-Kennung in Gegenrichtung).
      const request = packet.payload.kind === 'icmp' && packet.payload.type === 'echoRequest';
      const reply = request ? undefined : this.#connections.get(reverseKey(flow));
      if (reply !== undefined && reply > now) {
        this.#connections.set(reverseKey(flow), now + CONNECTION_TIMEOUT);
        return true;
      }
      const known = this.#connections.get(key(flow));
      if (known !== undefined && known > now) {
        this.#connections.set(key(flow), now + CONNECTION_TIMEOUT);
        return true;
      }
      // ICMP-Fehler zu einer bekannten Verbindung (z.B. «TTL abgelaufen» für Traceroute).
      const p = packet.payload;
      if (p.kind === 'icmp' && p.original && (p.type === 'timeExceeded' || p.type === 'destUnreachable')) {
        const original = `icmp|${p.original.src}|${p.original.id}|${p.original.dst}|${p.original.id}`;
        const entry = this.#connections.get(original);
        if (entry !== undefined && entry > now) return true;
      }
    }
    const index = config.rules.findIndex((rule) => ruleMatches(rule, flow, inIface));
    const action = index >= 0 ? config.rules[index]!.action : config.defaultAction;
    if (index >= 0) this.#hits[index] = (this.#hits[index] ?? 0) + 1;
    else this.#defaultHits++;
    if (action === 'allow') {
      if (config.stateful !== false) this.#connections.set(key(flow), now + CONNECTION_TIMEOUT);
      return true;
    }
    this.#blocked++;
    const what = flow.protocol === 'tcp' || flow.protocol === 'udp' ? `${flow.protocol.toUpperCase()} ${flow.dst}:${flow.dstPort}` : `${flow.protocol.toUpperCase()} ${flow.dst}`;
    this.ctx.print('firewall.blocked', { what, src: flow.src, rule: index >= 0 ? String(index + 1) : '–' });
    return false;
  }

  /**
   * Router: neue Verbindung an den Router selbst. Nur Regeln mit genau dieser Zieladresse
   * (ohne Präfix, /32 bzw. bei IPv6 /128) zählen; passt keine, ist das Paket erlaubt. Antworten
   * (TCP mit ACK, ICMP ausser Echo Request) gehen immer durch. IPv6-Pakete kommen als IPv4-Sicht
   * (`asIpv4View`), ein ICMPv6 Echo Request als ICMP Echo Request.
   */
  allowsLocal(packet: Ipv4Packet, inIface: number): boolean {
    const config = this.#current();
    if (!config) return true;
    const p = packet.payload;
    if (p.kind === 'tcp' && p.flags.includes('ACK')) return true;
    if (p.kind === 'icmp' && p.type !== 'echoRequest') return true;
    const flow = flowOf(packet);
    const index = config.rules.findIndex((rule) => ruleMatches(rule, flow, inIface));
    const rule = index >= 0 ? config.rules[index]! : undefined;
    if (!rule || !hostRule(rule.dst, packet.dst)) return true;
    this.#hits[index] = (this.#hits[index] ?? 0) + 1;
    if (rule.action === 'allow') return true;
    this.#blocked++;
    const what = flow.protocol === 'tcp' || flow.protocol === 'udp' ? `${flow.protocol.toUpperCase()} ${flow.dst}:${flow.dstPort}` : `${flow.protocol.toUpperCase()} ${flow.dst}`;
    this.ctx.print('firewall.blocked', { what, src: flow.src, rule: String(index + 1) });
    return false;
  }

  state(): FirewallState | undefined {
    const config = this.#current();
    if (!config) return undefined;
    const now = this.ctx.now;
    return { hits: [...this.#hits], defaultHits: this.#defaultHits, blocked: this.#blocked, connections: [...this.#connections.values()].filter((e) => e > now).length };
  }
}

/**
 * Zugriffsliste (ACL) eines Switch-Ports: zustandslos, erste passende Regel
 * gilt, sonst implizites «deny». Liefert null, wenn der Rahmen nicht der ACL
 * unterliegt (kein IP, ARP, Spanning Tree, IPv6 Neighbor Discovery, RA, DHCPv6-Steuerung
 * über ICMPv6), sonst die Nummer der passenden Regel (-1 = implizites deny) und das Ergebnis.
 */
export function aclVerdict(acl: AccessList, p: EthernetFrame['payload']): { allowed: boolean; rule: number; what: string; src: string } | null {
  let flow: Flow;
  if (p.kind === 'ipv4') flow = flowOf(p);
  else if (p.kind === 'ipv6') {
    const q = p.payload;
    if (q.kind === 'icmpv6') {
      if (q.type !== 'echoRequest' && q.type !== 'echoReply' && q.type !== 'destUnreachable' && q.type !== 'timeExceeded') return null;
      flow = { protocol: 'icmp', src: p.src, dst: p.dst, srcPort: q.id, dstPort: q.id };
    } else if (q.kind === 'tcp' || q.kind === 'udp') flow = { protocol: q.kind, src: p.src, dst: p.dst, srcPort: q.srcPort, dstPort: q.dstPort };
    else flow = { protocol: 'other', src: p.src, dst: p.dst, srcPort: 0, dstPort: 0 };
  } else return null;
  const rule = acl.rules.findIndex((r) => ruleMatches(r, flow, -1));
  const allowed = rule >= 0 && acl.rules[rule]!.action === 'allow';
  const what = flow.protocol === 'tcp' || flow.protocol === 'udp' ? `${flow.protocol.toUpperCase()} ${flow.dst}:${flow.dstPort}` : `${flow.protocol.toUpperCase()} ${flow.dst}`;
  return { allowed, rule, what, src: flow.src };
}

/** Zähler einer Zugriffsliste: Treffer je Regel, implizites deny. */
export interface AclState {
  name: string;
  hits: number[];
  implicitDeny: number;
}

/**
 * Zugriffslisten eines Geräts prüfen und Treffer zählen (Switch und Router).
 * Ändern sich die Regeln einer Liste, beginnen ihre Zähler wieder bei 0.
 */
export class AclCounters {
  #hits = new Map<string, { rules: object; hits: number[]; implicitDeny: number }>();

  constructor(
    private readonly ctx: () => NodeContext,
    private readonly acls: () => readonly AccessList[] | undefined,
  ) {}

  /**
   * Paket gegen die benannte Liste prüfen, Treffer zählen und Verworfenes melden.
   * `where` ist der Anschluss mit Richtung (für die Meldung). Fehlt die Liste, geht alles durch.
   */
  check(name: string, payload: EthernetFrame['payload'], where: string): boolean {
    const acl = this.acls()?.find((a) => a.name === name);
    if (!acl) return true;
    const verdict = aclVerdict(acl, payload);
    if (!verdict) return true;
    let counter = this.#hits.get(name);
    if (!counter || counter.rules !== acl.rules) {
      // Zähler gelöschter Listen wegräumen (höchstens so viele Einträge wie Listen).
      for (const known of this.#hits.keys()) if (!this.acls()?.some((a) => a.name === known)) this.#hits.delete(known);
      counter = { rules: acl.rules, hits: acl.rules.map(() => 0), implicitDeny: 0 };
      this.#hits.set(name, counter);
    }
    if (verdict.rule >= 0) counter.hits[verdict.rule] = (counter.hits[verdict.rule] ?? 0) + 1;
    else counter.implicitDeny++;
    if (!verdict.allowed) this.ctx().print('acl.denied', { acl: name, port: where, what: verdict.what, src: verdict.src, rule: verdict.rule >= 0 ? String(verdict.rule + 1) : 'deny' });
    return verdict.allowed;
  }

  state(): AclState[] {
    return (this.acls() ?? []).map((acl) => {
      const c = this.#hits.get(acl.name);
      const fresh = c && c.rules === acl.rules;
      return { name: acl.name, hits: fresh ? [...c.hits] : acl.rules.map(() => 0), implicitDeny: fresh ? c.implicitDeny : 0 };
    });
  }
}
