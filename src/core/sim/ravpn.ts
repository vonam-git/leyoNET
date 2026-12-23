import { fnv1a, matchesAddress, type RemoteVpnServer, type VpnClient } from '../model/security';
import type { Device } from '../model/types';
import { broadcastOf, formatIp, networkOf, parseIp, parseMask } from '../net/ipv4';
import { IKE_PORT, type EspPacket, type IkeMessage, type Ipv4Packet } from './frames';
import { keyProof } from './vpn';
import type { NodeContext } from './simulation';

/**
 * Remote-Access-VPN (IKEv2/EAP, RFC 7296): Einzelne Geräte wählen sich über das
 * Internet bei einem Gateway (Router) ein. Ablauf wie beim Site-to-Site-VPN
 * ([[vpn.ts]]), aber:
 *   - der Client beweist sich mit Benutzer und Passwort (EAP, RFC 3748) statt mit
 *     einem Standort-Schlüssel,
 *   - der Gateway weist ihm aus einem Adressbereich eine Adresse zu (Configuration
 *     Payload, RFC 7296) und nennt das erreichbare Netz,
 *   - danach fliessen die Pakete verschlüsselt in ESP (RFC 4303).
 *
 * Vereinfacht wie beim Site-to-Site-VPN: keine echte Kryptografie, kein Rekeying,
 * kein NAT-T. Der Schlüsselbeweis ist ein Prüfwert über Benutzer und Passwort.
 */

export type RaStatus = 'down' | 'connecting' | 'up' | 'failed';

const IKE_TIMEOUT = 2000;
const IKE_ATTEMPTS = 3;

/** Was Client und Gateway vom Gerät brauchen. */
export interface RaHost {
  readonly ctx: NodeContext;
  device(): Device | undefined;
  sendIp(dst: string, payload: Ipv4Packet['payload'], options?: { src?: string }): void;
}

export interface RaClientState {
  name: string;
  gateway: string;
  status: RaStatus;
  error?: 'noAnswer' | 'authFailed';
  /** Zugewiesene Adresse im entfernten Netz. */
  address?: string;
  /** Netz, das durch den Tunnel erreichbar ist. */
  network?: string;
  sent: number;
  received: number;
}

export interface RaConnectedClient {
  user: string;
  address: string;
  peer: string;
}

export interface RaServerState {
  name: string;
  pool: string;
  network: string;
  clients: RaConnectedClient[];
}

function key(client: VpnClient): string {
  return `${client.user}:${client.pass}`;
}

/** Remote-Access-VPN-Client auf einem Endgerät: wählt sich beim Gateway ein. */
export class RaVpnClient {
  #status: RaStatus = 'down';
  #error?: RaClientState['error'];
  #localSpi = 0;
  #remoteSpi?: number;
  #address?: string;
  #network?: string;
  #seq = 0;
  #sent = 0;
  #received = 0;
  #attempts = 0;
  #run = 0;
  #config = '';

  constructor(
    private readonly host: RaHost,
    private readonly seq: number,
    /** Ausgepacktes Paket aus dem Tunnel an den eigenen Stack zustellen. */
    private readonly deliver: (packet: Ipv4Packet) => void,
  ) {}

  get #ctx() {
    return this.host.ctx;
  }
  #cfg(): VpnClient | undefined {
    return this.host.device()?.vpnClient;
  }

  #reset(config: string) {
    this.#status = 'down';
    this.#error = undefined;
    this.#remoteSpi = undefined;
    this.#address = undefined;
    this.#network = undefined;
    this.#seq = 0;
    this.#sent = 0;
    this.#received = 0;
    this.#attempts = 0;
    this.#config = config;
    this.#run++;
    this.#localSpi = (0x20000000 + this.seq * 0x100 + (this.#run % 251) * 7 + 1) >>> 0;
  }

  /** Beim Start und nach jeder Konfigänderung: einwählen. */
  start() {
    const cfg = this.#cfg();
    const config = JSON.stringify(cfg ?? null);
    if (config !== this.#config) this.#reset(config);
    if (cfg && (this.#status === 'down' || this.#status === 'failed')) this.#connect();
  }

  #connect() {
    const cfg = this.#cfg();
    if (!cfg) return;
    this.#status = 'connecting';
    this.#error = undefined;
    this.#attempts = 1;
    this.#ctx.print('ravpn.connecting', { name: cfg.name, gateway: cfg.gateway });
    this.#sendInit();
  }

  #sendInit() {
    const cfg = this.#cfg();
    if (!cfg) return;
    const run = this.#run;
    this.#sendIke(cfg.gateway, { kind: 'ike', exchange: 'IKE_SA_INIT', response: false, ispi: this.#localSpi, rspi: 0, msgId: 0 });
    this.#ctx.schedule(IKE_TIMEOUT, () => {
      if (this.#run !== run || this.#status !== 'connecting' || this.#remoteSpi !== undefined) return;
      if (this.#attempts >= IKE_ATTEMPTS) {
        this.#status = 'failed';
        this.#error = 'noAnswer';
        this.#ctx.print('ravpn.noAnswer', { name: cfg.name, gateway: cfg.gateway });
        return;
      }
      this.#attempts++;
      this.#sendInit();
    });
  }

  #sendIke(dst: string, message: IkeMessage) {
    this.host.sendIp(dst, { kind: 'udp', srcPort: IKE_PORT, dstPort: IKE_PORT, payload: message });
  }

  onIke(packet: Ipv4Packet, m: IkeMessage) {
    const cfg = this.#cfg();
    if (!cfg || packet.src !== cfg.gateway || !m.response) return;
    if (m.exchange === 'IKE_SA_INIT') {
      if (this.#status !== 'connecting' || m.ispi !== this.#localSpi || this.#remoteSpi !== undefined) return;
      this.#remoteSpi = m.rspi;
      this.#sendIke(cfg.gateway, {
        kind: 'ike',
        exchange: 'IKE_AUTH',
        response: false,
        ispi: this.#localSpi,
        rspi: m.rspi,
        msgId: 1,
        eapUser: cfg.user,
        proof: keyProof(key(cfg), this.#localSpi, m.rspi, 'i'),
      });
      return;
    }
    if (m.exchange === 'IKE_AUTH') {
      if (this.#status !== 'connecting' || m.ispi !== this.#localSpi) return;
      if (m.notify || !m.assignedIp) {
        this.#status = 'failed';
        this.#error = 'authFailed';
        this.#ctx.print('ravpn.authFailed', { name: cfg.name, gateway: cfg.gateway });
        return;
      }
      this.#address = m.assignedIp;
      this.#network = m.tsr;
      this.#status = 'up';
      this.#ctx.print('ravpn.up', { name: cfg.name, gateway: cfg.gateway, address: m.assignedIp, network: m.tsr ?? '' });
    }
  }

  /** Gehört ein eigenes Paket in den Tunnel (Ziel im erreichbaren Netz)? Dann verschlüsselt senden; true = erledigt. */
  route(dst: string, payload: Ipv4Packet['payload']): boolean {
    if (this.#status !== 'up' || this.#address === undefined || this.#remoteSpi === undefined) return false;
    if (!this.#network || !matchesAddress(this.#network, dst)) return false;
    const cfg = this.#cfg();
    if (!cfg) return false;
    this.#seq++;
    this.#sent++;
    const inner: Ipv4Packet = { kind: 'ipv4', src: this.#address, dst, ttl: 64, id: 0, payload };
    const esp: EspPacket = { kind: 'esp', spi: this.#remoteSpi, seq: this.#seq, inner, keyHash: fnv1a(key(cfg)) };
    this.host.sendIp(cfg.gateway, esp);
    return true;
  }

  /** ESP vom Gateway: entschlüsseln und an den eigenen Stack geben. true = angenommen. */
  onEsp(packet: Ipv4Packet, esp: EspPacket): boolean {
    const cfg = this.#cfg();
    if (!cfg || packet.src !== cfg.gateway || this.#status !== 'up' || esp.spi !== this.#localSpi) return false;
    if (esp.keyHash !== fnv1a(key(cfg))) return true; // falscher Schlüssel: verwerfen
    this.#received++;
    this.deliver(esp.inner);
    return true;
  }

  /** Zählt die Adresse zu diesem Gerät (die Gegenstelle antwortet an die zugewiesene Adresse)? */
  ownsAddress(ip: string): boolean {
    return this.#status === 'up' && this.#address === ip;
  }

  state(): RaClientState | undefined {
    const cfg = this.#cfg();
    if (!cfg) return undefined;
    return {
      name: cfg.name,
      gateway: cfg.gateway,
      status: this.#status,
      ...(this.#error ? { error: this.#error } : {}),
      ...(this.#address ? { address: this.#address } : {}),
      ...(this.#network ? { network: this.#network } : {}),
      sent: this.#sent,
      received: this.#received,
    };
  }
}

interface Session {
  peer: string;
  user: string;
  address: string;
  serverSpi: number;
  clientSpi: number;
  seq: number;
}

/** Remote-Access-VPN-Gateway auf einem Router: nimmt Einwahlen an, weist Adressen zu, leitet weiter. */
export class RaVpnServer {
  /** Laufende Sitzungen je Client-Adresse (öffentliche Quelle). */
  #sessions = new Map<string, Session>();
  #nextSpi = 0;

  constructor(
    private readonly host: RaHost,
    private readonly seq: number,
    /** Ausgepacktes Paket ins geschützte Netz weiterleiten (via Gateway-Adresse im Netz). */
    private readonly inject: (packet: Ipv4Packet, viaLocal: string) => void,
    /** Eigene Adresse im geschützten Netz (als Absender der ausgepackten Pakete). */
    private readonly localIn: (network: string) => string | undefined,
  ) {
    this.#nextSpi = (0x30000000 + seq * 0x1000) >>> 0;
  }

  get #ctx() {
    return this.host.ctx;
  }
  #cfg(): RemoteVpnServer | undefined {
    return this.host.device()?.vpnServer;
  }

  /** Freie Adresse aus dem Bereich (ohne Netz- und Broadcast-Adresse, nicht bereits vergeben). */
  #allocate(pool: string): string | undefined {
    const [ipText = '', prefixText] = pool.split('/');
    const base = parseIp(ipText);
    const prefix = prefixText === undefined ? null : parseMask(prefixText);
    if (base === null || prefix === null) return undefined;
    const net = networkOf(base, prefix);
    const broadcast = broadcastOf(net, prefix);
    const used = new Set([...this.#sessions.values()].map((s) => s.address));
    for (let ip = net + 1; ip < broadcast; ip++) {
      const text = formatIp(ip);
      if (!used.has(text)) return text;
    }
    return undefined;
  }

  onIke(packet: Ipv4Packet, m: IkeMessage) {
    const cfg = this.#cfg();
    if (!cfg || m.response) return;
    if (m.exchange === 'IKE_SA_INIT') {
      // Jede Einwahl bekommt eine eigene Server-SPI; eine frühere Sitzung des Clients wird ersetzt.
      const serverSpi = (this.#nextSpi++) >>> 0;
      this.#sessions.set(packet.src, { peer: packet.src, user: '', address: '', serverSpi, clientSpi: m.ispi, seq: 0 });
      this.host.sendIp(packet.src, { kind: 'udp', srcPort: IKE_PORT, dstPort: IKE_PORT, payload: { kind: 'ike', exchange: 'IKE_SA_INIT', response: true, ispi: m.ispi, rspi: serverSpi, msgId: m.msgId } });
      return;
    }
    if (m.exchange === 'IKE_AUTH') {
      const session = this.#sessions.get(packet.src);
      if (!session || session.clientSpi !== m.ispi) return;
      const base = { kind: 'ike' as const, exchange: 'IKE_AUTH' as const, response: true, ispi: m.ispi, rspi: session.serverSpi, msgId: m.msgId };
      const user = cfg.users.find((u) => u.user === m.eapUser);
      if (!user || m.proof !== keyProof(`${user.user}:${user.pass}`, m.ispi, session.serverSpi, 'i')) {
        this.#sessions.delete(packet.src);
        this.host.sendIp(packet.src, { kind: 'udp', srcPort: IKE_PORT, dstPort: IKE_PORT, payload: { ...base, notify: 'AUTHENTICATION_FAILED' } });
        return this.#ctx.print('ravpn.rejected', { user: m.eapUser ?? '', peer: packet.src });
      }
      const address = session.address || this.#allocate(cfg.pool);
      if (!address) {
        this.#sessions.delete(packet.src);
        this.host.sendIp(packet.src, { kind: 'udp', srcPort: IKE_PORT, dstPort: IKE_PORT, payload: { ...base, notify: 'TS_UNACCEPTABLE' } });
        return this.#ctx.print('ravpn.poolFull', { name: cfg.name, peer: packet.src });
      }
      session.user = user.user;
      session.address = address;
      this.host.sendIp(packet.src, { kind: 'udp', srcPort: IKE_PORT, dstPort: IKE_PORT, payload: { ...base, assignedIp: address, tsr: cfg.network } });
      this.#ctx.print('ravpn.accepted', { user: user.user, peer: packet.src, address });
    }
  }

  /** ESP vom Client: Sitzung finden, auspacken, ins geschützte Netz geben. true = angenommen. */
  onEsp(packet: Ipv4Packet, esp: EspPacket): boolean {
    const cfg = this.#cfg();
    if (!cfg) return false;
    const session = this.#sessions.get(packet.src);
    if (!session || session.serverSpi !== esp.spi || !session.address) return false;
    const user = cfg.users.find((u) => u.user === session.user);
    if (!user || esp.keyHash !== fnv1a(`${user.user}:${user.pass}`)) return true; // falscher Schlüssel: verwerfen
    const via = this.localIn(cfg.network) ?? '0.0.0.0';
    this.inject(esp.inner, via);
    return true;
  }

  /** Antwortverkehr: Paket ans Ziel eines eingewählten Clients? Dann verschlüsselt zurück. true = erledigt. */
  route(packet: Ipv4Packet): boolean {
    for (const session of this.#sessions.values()) {
      if (session.address && session.address === packet.dst) {
        session.seq++;
        this.host.sendIp(session.peer, { kind: 'esp', spi: session.clientSpi, seq: session.seq, inner: packet, keyHash: this.#clientKeyHash(session) });
        return true;
      }
    }
    return false;
  }

  #clientKeyHash(session: Session): number {
    const user = this.#cfg()?.users.find((u) => u.user === session.user);
    return user ? fnv1a(`${user.user}:${user.pass}`) : 0;
  }

  state(): RaServerState | undefined {
    const cfg = this.#cfg();
    if (!cfg) return undefined;
    const clients = [...this.#sessions.values()].filter((s) => s.address).map((s) => ({ user: s.user, address: s.address, peer: s.peer }));
    return { name: cfg.name, pool: cfg.pool, network: cfg.network, clients };
  }
}
