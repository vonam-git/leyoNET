import { scopeFor, type ResolvedScope } from '../net/dhcp';
import { formatIp, maskToText, parseIp } from '../net/ipv4';
import type { IfaceAddress } from '../net/routing';
import { DHCP_CLIENT_PORT, DHCP_SERVER_PORT, type DhcpMessage, type DhcpOp, type Ipv4Packet, type UdpDatagram } from './frames';
import type { SendOptions } from './ip';
import type { NodeContext } from './simulation';

/** Erste Wartezeit auf ein Offer; danach verdoppelt (4 s, 8 s, 16 s) wie in RFC 2131, Abschnitt 4.1. */
export const DISCOVER_TIMEOUT = 4000;
export const DISCOVER_ATTEMPTS = 3;
export const REQUEST_TIMEOUT = 2000;
/** So lange hält der Server eine angebotene Adresse für den Client frei. */
export const OFFER_HOLD = 10_000;

export interface Lease {
  ip: string;
  mask: string;
  gateway?: string;
  dns?: string;
  /** Option 43: Adresse des WLAN-Controllers. */
  wlc?: string;
  server: string;
  expires: number;
}

export interface LeaseRecord {
  mac: string;
  ip: string;
  expires: number;
}

/** Was DHCP-Client und -Server vom Endgerät brauchen. */
export interface DhcpHost {
  readonly ctx: NodeContext;
  interfaces(): IfaceAddress[];
  sendIp(dst: string, payload: UdpDatagram, options?: SendOptions): void;
  sendUnconfiguredBroadcast(index: number, payload: UdpDatagram): void;
  /** Broadcast über genau diesen Anschluss (Router mit mehreren Netzen). */
  broadcastOn?(index: number, payload: UdpDatagram, src: string): void;
}

/** Liegt die Adresse in einem ausgeschlossenen Bereich? */
function isExcluded(scope: ResolvedScope, ip: number): boolean {
  return !!scope.excluded?.some(([a, b]) => ip >= a && ip <= b);
}

const datagram = (srcPort: number, dstPort: number, payload: DhcpMessage): UdpDatagram => ({
  kind: 'udp',
  srcPort,
  dstPort,
  payload,
});

/**
 * DHCP-Client: Discover → Offer → Request → Ack ("DORA"), danach Erneuerung
 * nach der halben Lease-Dauer direkt beim Server.
 */
export class DhcpClient {
  lease: Lease | null = null;
  #state: 'idle' | 'selecting' | 'requesting' | 'bound' | 'renewing' = 'idle';
  #xid = 0;
  #transactions = 0;
  #attempt = 0;
  /** Steigt bei jedem Neustart; ältere Timer erkennen daran, dass sie nicht mehr gelten. */
  #round = 0;

  constructor(
    private readonly host: DhcpHost,
    private readonly seq: number,
    /** Anschluss, über den der Client arbeitet (Host: 0; Router: der WAN-Anschluss mit `dhcp`). */
    private readonly index = 0,
    /** Wird gerufen, wenn sich die Adresse ändert (bezogen oder verloren); der Router verwirft dann seinen Routen-Cache. */
    private readonly onChange?: () => void,
  ) {}

  get state() {
    return this.#state;
  }

  get #ctx() {
    return this.host.ctx;
  }

  get #mac(): string {
    return this.#ctx.device()?.interfaces[this.index]?.mac ?? '';
  }

  /** Transaktionsnummern sind deterministisch, damit Abläufe wiederholbar bleiben. */
  #nextXid() {
    this.#xid = this.seq * 1000 + ++this.#transactions;
    return this.#xid;
  }

  start() {
    const had = this.lease;
    this.lease = null;
    this.#round++;
    this.#attempt = 0;
    if (had) this.onChange?.();
    this.#ctx.print('dhcp.discover');
    this.#discover();
  }

  #discover() {
    const round = this.#round;
    this.#state = 'selecting';
    this.#attempt++;
    const xid = this.#nextXid();
    this.host.sendUnconfiguredBroadcast(
      this.index,
      datagram(DHCP_CLIENT_PORT, DHCP_SERVER_PORT, { kind: 'dhcp', op: 'discover', xid, clientMac: this.#mac }),
    );
    this.#ctx.schedule(DISCOVER_TIMEOUT * 2 ** (this.#attempt - 1), () => {
      if (round !== this.#round || this.#state !== 'selecting' || xid !== this.#xid) return;
      if (this.#attempt < DISCOVER_ATTEMPTS) return this.#discover();
      this.#state = 'idle';
      this.#ctx.print('dhcp.noServer');
    });
  }

  onMessage(msg: DhcpMessage) {
    if (msg.clientMac !== this.#mac || msg.xid !== this.#xid) return;
    if (msg.op === 'offer' && this.#state === 'selecting' && msg.yourIp && msg.serverIp) {
      this.#request(msg.yourIp, msg.serverIp);
    } else if (msg.op === 'ack' && (this.#state === 'requesting' || this.#state === 'renewing')) {
      this.#bind(msg);
    } else if (msg.op === 'nak') {
      this.lease = null;
      this.#state = 'idle';
      this.#round++;
      this.#ctx.print('dhcp.nak', { server: msg.serverIp ?? '?' });
      this.#ctx.schedule(1000, () => this.start());
    }
  }

  #request(ip: string, server: string) {
    const round = this.#round;
    this.#state = 'requesting';
    const xid = this.#xid;
    this.host.sendUnconfiguredBroadcast(
      this.index,
      datagram(DHCP_CLIENT_PORT, DHCP_SERVER_PORT, {
        kind: 'dhcp',
        op: 'request',
        xid,
        clientMac: this.#mac,
        requestedIp: ip,
        serverIp: server,
      }),
    );
    this.#ctx.schedule(REQUEST_TIMEOUT, () => {
      if (round === this.#round && this.#state === 'requesting' && xid === this.#xid) this.#discover();
    });
  }

  #bind(msg: DhcpMessage) {
    const leaseTime = msg.leaseTime ?? 3600;
    this.lease = {
      ip: msg.yourIp ?? '',
      mask: msg.mask ?? '255.255.255.0',
      server: msg.serverIp ?? '',
      expires: this.#ctx.now + leaseTime * 1000,
      ...(msg.gateway ? { gateway: msg.gateway } : {}),
      ...(msg.dns ? { dns: msg.dns } : {}),
      ...(msg.wlc ? { wlc: msg.wlc } : {}),
    };
    const renewing = this.#state === 'renewing';
    this.#state = 'bound';
    this.#round++;
    const round = this.#round;
    this.onChange?.();
    this.#ctx.print(renewing ? 'dhcp.renewed' : 'dhcp.bound', { ip: this.lease.ip, server: this.lease.server, lease: leaseTime });
    // Erneuern nach der halben Lease-Dauer (T1), spätestens bei Ablauf neu beginnen.
    this.#ctx.schedule((leaseTime * 1000) / 2, () => {
      if (round === this.#round && this.#state === 'bound') this.renew();
    });
    this.#ctx.schedule(leaseTime * 1000, () => {
      if (round !== this.#round || !this.lease || this.lease.expires > this.#ctx.now) return;
      this.#ctx.print('dhcp.expired', { ip: this.lease.ip });
      this.start();
    });
  }

  /** Erneuert die Lease direkt beim Server; ohne Lease beginnt die Vergabe von vorn. */
  renew() {
    const lease = this.lease;
    if (!lease || (this.#state !== 'bound' && this.#state !== 'renewing')) return this.start();
    this.#state = 'renewing';
    const xid = this.#nextXid();
    this.host.sendIp(
      lease.server,
      datagram(DHCP_CLIENT_PORT, DHCP_SERVER_PORT, {
        kind: 'dhcp',
        op: 'request',
        xid,
        clientMac: this.#mac,
        requestedIp: lease.ip,
        serverIp: lease.server,
      }),
      { src: lease.ip },
    );
    // Antwortet der Server nicht, gilt die bisherige Lease bis zu ihrem Ablauf weiter.
    this.#ctx.schedule(REQUEST_TIMEOUT, () => {
      if (this.#state === 'renewing' && xid === this.#xid) this.#state = 'bound';
    });
  }

  release() {
    const lease = this.lease;
    if (!lease) {
      this.#ctx.print('dhcp.noLease');
      return;
    }
    this.host.sendIp(
      lease.server,
      datagram(DHCP_CLIENT_PORT, DHCP_SERVER_PORT, {
        kind: 'dhcp',
        op: 'release',
        xid: this.#nextXid(),
        clientMac: this.#mac,
        serverIp: lease.server,
      }),
      { src: lease.ip },
    );
    this.#ctx.print('dhcp.released', { ip: lease.ip });
    this.lease = null;
    this.#state = 'idle';
    this.#round++;
  }
}

/** Woraus ein Server vergibt: Bereich, eigene Adresse (Absender) und Gültigkeit für eine Anfrage. */
export interface DhcpSource {
  resolve(packet: Ipv4Packet, msg: DhcpMessage, index: number): { scope: ResolvedScope; own: IfaceAddress; leaseTime: number } | null;
}

/**
 * DHCP-Server (RFC 2131). Ohne eigene Quelle: der Dienst eines Rechners, der aus
 * seinem eigenen Netz vergibt (und über Relays aus weiteren Bereichen). Router und
 * Layer-3-Switches geben eine Quelle mit, die ihre Pools («ip dhcp pool») liefert.
 */
export class DhcpServer {
  #leases = new Map<string, LeaseRecord>();
  #offers = new Map<string, LeaseRecord>();
  readonly #source: DhcpSource;

  constructor(
    private readonly host: DhcpHost,
    source?: DhcpSource,
  ) {
    this.#source = source ?? {
      resolve: (packet, msg) => {
        const device = this.#ctx.device();
        const config = device?.dhcpServer;
        const own = this.host.interfaces()[0];
        if (!config || device.dhcp || !own) return null;
        // Über ein Relay gibt giaddr das Netz des Clients an; bei der Erneuerung seine eigene Adresse.
        const scope = scopeFor(device, msg.giaddr ?? (packet.src !== '0.0.0.0' ? packet.src : undefined));
        if (!scope) {
          if (msg.giaddr) this.#ctx.print('dhcpServer.noScope', { relay: msg.giaddr });
          return null;
        }
        return { scope, own, leaseTime: config.leaseTime };
      },
    };
  }

  get #ctx() {
    return this.host.ctx;
  }

  leases(): LeaseRecord[] {
    const now = this.#ctx.now;
    return [...this.#leases.values()]
      .filter((l) => l.expires > now)
      .sort((a, b) => (parseIp(a.ip) ?? 0) - (parseIp(b.ip) ?? 0));
  }

  onMessage(packet: Ipv4Packet, msg: DhcpMessage, index = -1) {
    const resolved = this.#source.resolve(packet, msg, index);
    if (!resolved) return;
    const { scope, own, leaseTime } = resolved;
    const { start, end } = scope;
    const ownIp = formatIp(own.ip);
    const mac = msg.clientMac;

    if (msg.op === 'discover') {
      const ip = this.#pick(mac, scope, own.ip);
      if (ip === null) {
        this.#ctx.print('dhcpServer.exhausted', { mac });
        return;
      }
      this.#offers.set(mac, { mac, ip: formatIp(ip), expires: this.#ctx.now + OFFER_HOLD });
      this.#ctx.print(msg.giaddr ? 'dhcpServer.offerRelayed' : 'dhcpServer.offer', { ip: formatIp(ip), mac, relay: msg.giaddr ?? '' });
      this.#reply('offer', msg, formatIp(ip), '255.255.255.255', scope, own, leaseTime);
    } else if (msg.op === 'request') {
      // Der Client hat sich für einen anderen Server entschieden.
      if (msg.serverIp && msg.serverIp !== ownIp) {
        this.#offers.delete(mac);
        return;
      }
      const requested = msg.requestedIp ?? packet.src;
      const value = parseIp(requested);
      const known = this.#offers.get(mac)?.ip === requested || this.#leases.get(mac)?.ip === requested;
      const reserved = scope.reserved.get(mac.toUpperCase());
      const inRange = value !== null && (value === reserved || (value >= start && value <= end && !this.#reservedForOther(scope, value, mac) && !isExcluded(scope, value)));
      const valid = inRange && known && !this.#takenByOther(requested, mac);
      const replyTo = packet.src === '0.0.0.0' ? '255.255.255.255' : packet.src;
      if (!valid) {
        this.#ctx.print('dhcpServer.nak', { ip: requested, mac });
        this.#reply('nak', msg, undefined, replyTo, scope, own, leaseTime);
        return;
      }
      this.#offers.delete(mac);
      this.#leases.set(mac, { mac, ip: requested, expires: this.#ctx.now + leaseTime * 1000 });
      this.#ctx.print('dhcpServer.ack', { ip: requested, mac });
      this.#reply('ack', msg, requested, replyTo, scope, own, leaseTime);
    } else if (msg.op === 'release') {
      const lease = this.#leases.get(mac);
      if (lease && lease.ip === packet.src) {
        this.#leases.delete(mac);
        this.#ctx.print('dhcpServer.release', { ip: lease.ip, mac });
      }
    }
  }

  #takenByOther(ip: string, mac: string): boolean {
    const now = this.#ctx.now;
    const busy = (map: Map<string, LeaseRecord>) => [...map.values()].some((r) => r.ip === ip && r.mac !== mac && r.expires > now);
    return busy(this.#leases) || busy(this.#offers);
  }

  /** Ist die Adresse für ein anderes Gerät reserviert? */
  #reservedForOther(scope: ResolvedScope, ip: number, mac: string): boolean {
    for (const [other, value] of scope.reserved) if (value === ip && other !== mac.toUpperCase()) return true;
    return false;
  }

  /** Reservierte Adresse, sonst die bisherige des Clients, sonst die kleinste freie im Bereich. */
  #pick(mac: string, scope: ResolvedScope, ownIp: number): number | null {
    const { start, end } = scope;
    const reserved = scope.reserved.get(mac.toUpperCase());
    if (reserved !== undefined) return reserved;
    const now = this.#ctx.now;
    for (const previous of [this.#leases.get(mac), this.#offers.get(mac)]) {
      const ip = previous && previous.expires > now ? parseIp(previous.ip) : null;
      if (ip !== null && ip >= start && ip <= end && !this.#reservedForOther(scope, ip, mac) && !isExcluded(scope, ip)) return ip;
    }
    for (let ip = start; ip <= end; ip++) {
      if (ip !== ownIp && !isExcluded(scope, ip) && !this.#reservedForOther(scope, ip, mac) && !this.#takenByOther(formatIp(ip), mac)) return ip;
    }
    return null;
  }

  #reply(op: DhcpOp, request: DhcpMessage, yourIp: string | undefined, to: string, scope: ResolvedScope, own: IfaceAddress, leaseTime: number) {
    const message: DhcpMessage = {
      kind: 'dhcp',
      op,
      xid: request.xid,
      clientMac: request.clientMac,
      serverIp: formatIp(own.ip),
      ...(request.giaddr ? { giaddr: request.giaddr } : {}),
      ...(op === 'nak'
        ? {}
        : {
            yourIp,
            mask: maskToText(scope.prefix),
            leaseTime,
            ...(scope.gateway ? { gateway: scope.gateway } : {}),
            ...(scope.dns ? { dns: scope.dns } : {}),
            ...(scope.wlc ? { wlc: scope.wlc } : {}),
          }),
    };
    // Antworten auf weitergeleitete Anfragen gehen an das Relay (Port 67), das sie im Client-Netz verteilt.
    if (request.giaddr) this.host.sendIp(request.giaddr, datagram(DHCP_SERVER_PORT, DHCP_SERVER_PORT, message));
    else if (to === '255.255.255.255' && this.host.broadcastOn) this.host.broadcastOn(own.index, datagram(DHCP_SERVER_PORT, DHCP_CLIENT_PORT, message), formatIp(own.ip));
    else this.host.sendIp(to, datagram(DHCP_SERVER_PORT, DHCP_CLIENT_PORT, message));
  }
}
