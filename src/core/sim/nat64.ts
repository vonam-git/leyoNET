import { formatIp, parseIp } from '../net/ipv4';
import { formatIp6, nat64Embedded, parseIp6, synthesizeNat64 } from '../net/ipv6';
import type { IcmpMessage, Icmpv6Message, Ipv4Packet, Ipv6Packet } from './frames';
import type { NodeContext } from './simulation';

export const NAT64_PORT_START = 40_000;
export const NAT64_TIMEOUT = 300_000;

/** Eine zustandsbehaftete NAT64-Zuordnung (RFC 6146). */
export interface Nat64Entry {
  protocol: 'tcp' | 'udp' | 'icmp';
  /** Ursprünglicher IPv6-Client. */
  v6src: string;
  /** Ursprünglicher Quellport (bzw. ICMP-Kennung). */
  v6port: number;
  /** Eingebettete IPv4-Adresse des Ziels (aus 64:ff9b::/96). */
  v4dst: string;
  /** Auf der IPv4-Seite vergebener Port bzw. ICMP-Kennung. */
  outPort: number;
  expires: number;
}

/**
 * NAT64 (RFC 6146): zustandsbehaftete Übersetzung zwischen einem IPv6-only-Client und
 * einem IPv4-Dienst. Der Client schickt an 64:ff9b::v4; der Übersetzer ersetzt die Quelle
 * durch seine IPv4-Adresse (mit eigenem Port) und merkt sich die Zuordnung, um die Antwort
 * wieder nach IPv6 zu übersetzen. TCP, UDP und ICMP-Echo; stark vereinfacht (keine
 * Fragmentierung, keine Prüfsummen auf der Leitung).
 */
export class Nat64Table {
  #byInside = new Map<string, Nat64Entry>();
  #byOutside = new Map<string, Nat64Entry>();
  #nextPort = NAT64_PORT_START;

  constructor(private readonly ctx: NodeContext) {}

  entries(): Nat64Entry[] {
    const now = this.ctx.now;
    return [...this.#byOutside.values()].filter((e) => e.expires > now);
  }

  #gc() {
    const now = this.ctx.now;
    for (const [k, e] of this.#byOutside) if (e.expires <= now) this.#byOutside.delete(k);
    for (const [k, e] of this.#byInside) if (e.expires <= now) this.#byInside.delete(k);
  }

  #remember(protocol: Nat64Entry['protocol'], v6src: string, v6port: number, v4dst: string): Nat64Entry {
    const insideKey = `${protocol} ${v6src} ${v6port} ${v4dst}`;
    let entry = this.#byInside.get(insideKey);
    if (!entry || entry.expires <= this.ctx.now) {
      entry = { protocol, v6src, v6port, v4dst, outPort: this.#nextPort++, expires: 0 };
      if (this.#nextPort > 60_000) this.#nextPort = NAT64_PORT_START;
      this.#byInside.set(insideKey, entry);
      this.#byOutside.set(`${protocol} ${entry.outPort}`, entry);
      this.ctx.print('nat64.new', { protocol: protocol.toUpperCase(), client: `${v6src}#${v6port}`, target: v4dst });
    }
    entry.expires = this.ctx.now + NAT64_TIMEOUT;
    return entry;
  }

  /** IPv6-Paket an 64:ff9b::v4 in ein IPv4-Paket übersetzen; null, wenn nicht übersetzbar. */
  translateOut(packet: Ipv6Packet, poolV4: string): Ipv4Packet | null {
    this.#gc();
    const dst6 = parseIp6(packet.dst);
    if (dst6 === null) return null;
    const embedded = nat64Embedded(dst6);
    if (embedded === null) return null;
    const v4dst = formatIp(embedded);
    const p = packet.payload;
    if (p.kind === 'udp' || p.kind === 'tcp') {
      const entry = this.#remember(p.kind, packet.src, p.srcPort, v4dst);
      return { kind: 'ipv4', src: poolV4, dst: v4dst, ttl: packet.hopLimit, id: 0, payload: { ...p, srcPort: entry.outPort } };
    }
    if (p.kind === 'icmpv6' && p.type === 'echoRequest') {
      const entry = this.#remember('icmp', packet.src, p.id, v4dst);
      const icmp: IcmpMessage = { kind: 'icmp', type: 'echoRequest', id: entry.outPort, seq: p.seq, size: p.size };
      return { kind: 'ipv4', src: poolV4, dst: v4dst, ttl: packet.hopLimit, id: 0, payload: icmp };
    }
    return null;
  }

  /** Antwort-IPv4-Paket zurück in ein IPv6-Paket übersetzen; null, wenn keine Zuordnung passt. */
  translateIn(packet: Ipv4Packet): Ipv6Packet | null {
    this.#gc();
    const p = packet.payload;
    let outPort: number;
    if (p.kind === 'udp' || p.kind === 'tcp') outPort = p.dstPort;
    else if (p.kind === 'icmp' && p.type === 'echoReply') outPort = p.id;
    else return null;
    const protocol = p.kind === 'icmp' ? 'icmp' : p.kind;
    const entry = this.#byOutside.get(`${protocol} ${outPort}`);
    if (!entry || entry.expires <= this.ctx.now) return null;
    const src4 = parseIp(packet.src);
    if (src4 === null) return null;
    entry.expires = this.ctx.now + NAT64_TIMEOUT;
    const src6 = formatIp6(synthesizeNat64(src4));
    if (p.kind === 'udp' || p.kind === 'tcp') {
      return { kind: 'ipv6', src: src6, dst: entry.v6src, hopLimit: packet.ttl, payload: { ...p, dstPort: entry.v6port } };
    }
    const icmp6: Icmpv6Message = { kind: 'icmpv6', type: 'echoReply', id: entry.v6port, seq: p.seq, size: p.size };
    return { kind: 'ipv6', src: src6, dst: entry.v6src, hopLimit: packet.ttl, payload: icmp6 };
  }
}
