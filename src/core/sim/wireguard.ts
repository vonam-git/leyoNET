import { matchesAddress, wgPublicKey, type WireguardClient, type WireguardServer } from '../model/security';
import { WG_PORT, type Ipv4Packet, type WireguardMessage } from './frames';
import type { RaHost } from './ravpn';

/**
 * WireGuard (eigene, RFC-freie Spezifikation; hier stark vereinfacht, ohne echte Kryptografie):
 * Ein Endgerät wählt sich bei einem Gateway ein. Authentifizierung über öffentliche Schlüssel
 * (kein Benutzer/Passwort): der Gateway kennt die öffentlichen Schlüssel seiner Peers, der Client
 * den des Gateways. Nach einem kurzen Handshake (UDP 51820) reisen die Pakete als WireGuard-Daten.
 * Adressen sind statisch (keine Zuweisung wie bei IKEv2).
 */

export type WgStatus = 'down' | 'connecting' | 'up' | 'failed';
const HS_TIMEOUT = 2000;
const HS_ATTEMPTS = 3;

export interface WgClientState {
  name: string;
  gateway: string;
  status: WgStatus;
  error?: 'noAnswer' | 'rejected';
  address?: string;
  allowed?: string;
  sent: number;
  received: number;
}

export interface WgConnectedPeer {
  publicKey: string;
  address: string;
  endpoint: string;
}

export interface WgServerState {
  name: string;
  network: string;
  publicKey: string;
  peers: WgConnectedPeer[];
}

/** WireGuard-Client auf einem Endgerät. */
export class WgClient {
  #status: WgStatus = 'down';
  #error?: WgClientState['error'];
  #sent = 0;
  #received = 0;
  #attempts = 0;
  #run = 0;
  #config = '';

  constructor(
    private readonly host: RaHost,
    private readonly deliver: (packet: Ipv4Packet) => void,
  ) {}

  get #ctx() {
    return this.host.ctx;
  }
  #cfg(): WireguardClient | undefined {
    return this.host.device()?.wgClient;
  }

  #reset(config: string) {
    this.#status = 'down';
    this.#error = undefined;
    this.#sent = 0;
    this.#received = 0;
    this.#attempts = 0;
    this.#config = config;
    this.#run++;
  }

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
    this.#ctx.print('wg.connecting', { name: cfg.name, gateway: cfg.gateway });
    this.#sendInit();
  }

  #sendInit() {
    const cfg = this.#cfg();
    if (!cfg) return;
    const run = this.#run;
    this.#send(cfg.gateway, { kind: 'wg', type: 'handshakeInit', sender: wgPublicKey(cfg.privateKey) });
    this.#ctx.schedule(HS_TIMEOUT, () => {
      if (this.#run !== run || this.#status !== 'connecting') return;
      if (this.#attempts >= HS_ATTEMPTS) {
        this.#status = 'failed';
        this.#error = 'noAnswer';
        this.#ctx.print('wg.noAnswer', { name: cfg.name, gateway: cfg.gateway });
        return;
      }
      this.#attempts++;
      this.#sendInit();
    });
  }

  #send(dst: string, message: WireguardMessage) {
    this.host.sendIp(dst, { kind: 'udp', srcPort: WG_PORT, dstPort: WG_PORT, payload: message });
  }

  onWg(packet: Ipv4Packet, m: WireguardMessage) {
    const cfg = this.#cfg();
    if (!cfg || packet.src !== cfg.gateway) return;
    if (m.type === 'handshakeResponse' && this.#status === 'connecting') {
      if (m.sender !== cfg.peerKey) return; // nicht der erwartete Gateway-Schlüssel
      this.#status = 'up';
      this.#ctx.print('wg.up', { name: cfg.name, gateway: cfg.gateway, address: cfg.address, network: cfg.allowed });
      return;
    }
    if (m.type === 'reject' && this.#status === 'connecting') {
      this.#status = 'failed';
      this.#error = 'rejected';
      this.#ctx.print('wg.rejected', { name: cfg.name, gateway: cfg.gateway });
      return;
    }
    if (m.type === 'data' && m.inner && this.#status === 'up') {
      this.#received++;
      this.deliver(m.inner);
    }
  }

  /** Eigenes Paket ins erreichbare Netz durch den Tunnel; true = erledigt. */
  route(dst: string, payload: Ipv4Packet['payload']): boolean {
    const cfg = this.#cfg();
    if (!cfg || this.#status !== 'up') return false;
    if (!matchesAddress(cfg.allowed, dst)) return false;
    this.#sent++;
    const inner: Ipv4Packet = { kind: 'ipv4', src: cfg.address, dst, ttl: 64, id: 0, payload };
    this.#send(cfg.gateway, { kind: 'wg', type: 'data', sender: wgPublicKey(cfg.privateKey), inner });
    return true;
  }

  ownsAddress(ip: string): boolean {
    return this.#status === 'up' && this.#cfg()?.address === ip;
  }

  state(): WgClientState | undefined {
    const cfg = this.#cfg();
    if (!cfg) return undefined;
    return {
      name: cfg.name,
      gateway: cfg.gateway,
      status: this.#status,
      ...(this.#error ? { error: this.#error } : {}),
      ...(this.#status === 'up' ? { address: cfg.address, allowed: cfg.allowed } : {}),
      sent: this.#sent,
      received: this.#received,
    };
  }
}

interface WgSession {
  publicKey: string;
  address: string;
  endpoint: string;
}

/** WireGuard-Gateway auf einem Router. */
export class WgServer {
  #sessions = new Map<string, WgSession>(); // nach öffentlichem Schlüssel

  constructor(
    private readonly host: RaHost,
    private readonly inject: (packet: Ipv4Packet, viaLocal: string) => void,
    private readonly localIn: (network: string) => string | undefined,
  ) {}

  get #ctx() {
    return this.host.ctx;
  }
  #cfg(): WireguardServer | undefined {
    return this.host.device()?.wgServer;
  }

  #send(dst: string, message: WireguardMessage) {
    this.host.sendIp(dst, { kind: 'udp', srcPort: WG_PORT, dstPort: WG_PORT, payload: message });
  }

  onWg(packet: Ipv4Packet, m: WireguardMessage) {
    const cfg = this.#cfg();
    if (!cfg) return;
    if (m.type === 'handshakeInit') {
      const peer = cfg.peers.find((p) => p.publicKey === m.sender);
      if (!peer) {
        this.#send(packet.src, { kind: 'wg', type: 'reject', sender: wgPublicKey(cfg.privateKey) });
        return this.#ctx.print('wg.unknownPeer', { key: m.sender, peer: packet.src });
      }
      this.#sessions.set(peer.publicKey, { publicKey: peer.publicKey, address: peer.address, endpoint: packet.src });
      this.#send(packet.src, { kind: 'wg', type: 'handshakeResponse', sender: wgPublicKey(cfg.privateKey) });
      this.#ctx.print('wg.accepted', { peer: packet.src, address: peer.address });
      return;
    }
    if (m.type === 'data' && m.inner) {
      const session = this.#sessions.get(m.sender);
      if (!session || session.endpoint !== packet.src) return;
      const via = this.localIn(cfg.network) ?? '0.0.0.0';
      this.inject(m.inner, via);
    }
  }

  /** Antwortverkehr an die Tunneladresse eines Clients zurück in den Tunnel; true = erledigt. */
  route(packet: Ipv4Packet): boolean {
    const cfg = this.#cfg();
    if (!cfg) return false;
    for (const session of this.#sessions.values()) {
      if (session.address === packet.dst) {
        this.#send(session.endpoint, { kind: 'wg', type: 'data', sender: wgPublicKey(cfg.privateKey), inner: packet });
        return true;
      }
    }
    return false;
  }

  state(): WgServerState | undefined {
    const cfg = this.#cfg();
    if (!cfg) return undefined;
    return {
      name: cfg.name,
      network: cfg.network,
      publicKey: wgPublicKey(cfg.privateKey),
      peers: [...this.#sessions.values()].map((s) => ({ publicKey: s.publicKey, address: s.address, endpoint: s.endpoint })),
    };
  }
}
