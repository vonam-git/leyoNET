import { formatIp, networkOf, parseIp, parseMask } from '../net/ipv4';
import { formatCidr6, formatIp6, networkOf6, parseIp6 } from '../net/ipv6';
import type { TopologyError } from './topology';
import type { FileShare, FileShareConfig, ProxyRule, ReverseProxyConfig } from './types';

/**
 * Firewall und VPN im Modell. Die Firewall ist ein Paketfilter mit Regeln,
 * die der Reihe nach geprüft werden (die erste passende gilt), und einer
 * Standardregel. Zustandsbehaftet: Antworten auf erlaubte Verbindungen
 * kommen automatisch zurück. Das VPN verbindet zwei Standorte über einen
 * IPsec-Tunnel (IKEv2 und ESP) mit gemeinsamem Schlüssel.
 */

export type FirewallAction = 'allow' | 'deny';
export type FirewallProtocol = 'any' | 'tcp' | 'udp' | 'icmp';
export const FIREWALL_PROTOCOLS: readonly FirewallProtocol[] = ['any', 'tcp', 'udp', 'icmp'];

export interface FirewallRule {
  action: FirewallAction;
  protocol: FirewallProtocol;
  /** Quelle: «any» oder Adresse/Netz, z.B. «192.168.1.0/24» (eine Adresse ohne Präfix gilt als /32). */
  src: string;
  dst: string;
  /** Zielport bei TCP/UDP; fehlt = alle Ports. */
  port?: number;
  /**
   * Nur Pakete, die an diesem Anschluss hereinkommen (Router); fehlt = alle.
   * `TUNNEL_IFACE` (-1): Pakete, die aus einem Tunnel kommen (entschlüsseltes
   * IPsec, DS-Lite), wie die Schnittstelle «IPsec»/«enc0» bei pfSense/OPNsense.
   */
  iface?: number;
}

/** Eingang «VPN-Tunnel» einer Firewall-Regel: entschlüsselte Pakete aus einem Tunnel. */
export const TUNNEL_IFACE = -1;

export interface FirewallConfig {
  rules: FirewallRule[];
  /** Gilt, wenn keine Regel passt. */
  defaultAction: FirewallAction;
  /** false = zustandslos: Auch Antworten brauchen eine eigene Regel. Fehlt = zustandsbehaftet. */
  stateful?: boolean;
}

export interface VpnTunnel {
  /** Name, z.B. «Zürich – Bern». */
  name: string;
  /** Öffentliche Adresse des Routers am anderen Standort. */
  peer: string;
  /** Eigenes Netz, das durch den Tunnel darf (CIDR). */
  local: string;
  /** Netz am anderen Standort (CIDR). */
  remote: string;
  /** Gemeinsamer Schlüssel (Pre-Shared Key); nur für die Simulation, im Klartext gespeichert. */
  key: string;
}

/** Ein Benutzer für die Einwahl (Remote-Access-VPN, IKEv2/EAP). */
export interface VpnUser {
  user: string;
  pass: string;
}

/**
 * Remote-Access-VPN am Gateway (Router): einzelne Geräte wählen sich über das Internet ein
 * (IKEv2/EAP, RFC 7296). Der Gateway prüft Benutzer und Passwort, weist aus dem Adressbereich
 * eine Adresse zu (Configuration Payload, RFC 7296) und lässt den Client das geschützte Netz erreichen.
 */
export interface RemoteVpnServer {
  /** Name der Einwahl, z.B. «Mitarbeiter». */
  name: string;
  /** Adressbereich, aus dem eingewählte Clients eine Adresse bekommen (CIDR). */
  pool: string;
  /** Netz, das die Clients durch den Tunnel erreichen dürfen (CIDR). */
  network: string;
  /** Erlaubte Benutzer (EAP-Identität und Passwort). */
  users: VpnUser[];
}

/** Remote-Access-VPN-Client auf einem Endgerät: wählt sich beim Gateway ein (IKEv2/EAP). */
export interface VpnClient {
  /** Name der Verbindung. */
  name: string;
  /** Öffentliche Adresse des VPN-Gateways. */
  gateway: string;
  /** Benutzer und Passwort für die Einwahl. */
  user: string;
  pass: string;
}

export const MAX_VPN_USERS = 16;

/** Ein erlaubter WireGuard-Client am Gateway: sein öffentlicher Schlüssel und seine Tunneladresse. */
export interface WgPeer {
  /** Öffentlicher Schlüssel des Clients. */
  publicKey: string;
  /** Tunneladresse dieses Clients (AllowedIP, als Host). */
  address: string;
}

/**
 * WireGuard-Gateway auf einem Router. WireGuard ist eine eigene (RFC-freie) Spezifikation:
 * Authentifizierung über öffentliche Schlüssel (kein Benutzer/Passwort), statische Tunneladressen,
 * Datenverkehr über UDP 51820. Hier stark vereinfacht, ohne echte Kryptografie.
 */
export interface WireguardServer {
  /** Name, z.B. «Mitarbeiter». */
  name: string;
  /** Privater Schlüssel des Gateways (die Clients tragen den daraus abgeleiteten öffentlichen Schlüssel ein). */
  privateKey: string;
  /** Netz, das die Clients durch den Tunnel erreichen dürfen (CIDR). */
  network: string;
  /** Erlaubte Clients (öffentlicher Schlüssel und Tunneladresse). */
  peers: WgPeer[];
}

/** WireGuard-Client auf einem Endgerät. */
export interface WireguardClient {
  name: string;
  /** Öffentliche Adresse des Gateways (Endpoint). */
  gateway: string;
  /** Eigener privater Schlüssel. */
  privateKey: string;
  /** Öffentlicher Schlüssel des Gateways (Peer). */
  peerKey: string;
  /** Eigene Tunneladresse. */
  address: string;
  /** Netz, das durch den Tunnel erreichbar ist (AllowedIPs, CIDR). */
  allowed: string;
}

/**
 * Leitet aus einem privaten Schlüssel einen (simulierten) öffentlichen Schlüssel ab – deterministisch,
 * aber nicht umkehrbar (FNV-Hash, keine echte Kryptografie). So trägt man an der Gegenseite nie den
 * privaten Schlüssel ein, sondern nur den hier gezeigten öffentlichen.
 */
export function wgPublicKey(privateKey: string): string {
  const trimmed = privateKey.trim();
  if (!trimmed) return '';
  const a = fnv1a(`wg-pub-a|${trimmed}`);
  const b = fnv1a(`wg-pub-b|${trimmed}`);
  return `${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}`;
}

/**
 * Zugriffsliste (ACL) eines Switches oder Routers: benannte Liste von Regeln
 * wie bei der Firewall, aber zustandslos und mit implizitem «deny» am Ende.
 * Sie wirkt auf IP-Pakete an einem Anschluss, dem sie zugewiesen ist
 * (`aclIn`, am Router auch `aclOut`). ARP, Spanning Tree und IPv6 Neighbor
 * Discovery gehen immer durch, sonst fände niemand mehr seinen Nachbarn.
 */
export interface AccessList {
  /** Name, z.B. «GAESTE» (Buchstaben, Ziffern, «-» und «_»); nummerierte Listen heissen «10», «101». */
  name: string;
  /** Standard-ACL: Regeln prüfen nur die Quelle (Protokoll «ip», Ziel «any»). Fehlt = erweitert (extended). */
  standard?: true;
  /** Regeln von oben nach unten; `iface` wird nicht verwendet. */
  rules: FirewallRule[];
}

export const MAX_FIREWALL_RULES = 64;
export const MAX_ACLS = 16;
export const ACL_NAME = /^[A-Za-z0-9_-]{1,32}$/;
export const MAX_VPN_TUNNELS = 8;

type Check<T> = { ok: true; value: T } | { ok: false; error: TopologyError };
const bad = <T>(code: string, field: string, params?: Record<string, string | number>): Check<T> => ({ ok: false, error: { code: code as TopologyError['code'], field, ...(params ? { params } : {}) } });

/** «any», eine Adresse (→ /32) oder ein Netz; liefert die Normalform oder null. */
export function normalizeMatch(text: string): string | null {
  const value = text.trim().toLowerCase();
  if (value === '' || value === 'any' || value === '*') return 'any';
  const [ipText = '', prefixText] = value.split('/');
  // IPv6-Adresse oder -Netz, z.B. «2001:db8:1::/64».
  const ip6 = parseIp6(ipText);
  if (ip6 !== null) {
    const prefix6 = prefixText === undefined ? 128 : /^\d{1,3}$/.test(prefixText) ? Number(prefixText) : NaN;
    if (!(prefix6 >= 0 && prefix6 <= 128)) return null;
    return prefix6 === 128 ? formatIp6(ip6) : formatCidr6(networkOf6(ip6, prefix6), prefix6);
  }
  const ip = parseIp(ipText);
  const prefix = prefixText === undefined ? 32 : parseMask(prefixText);
  if (ip === null || prefix === null) return null;
  return prefix === 32 ? formatIp(ip) : `${formatIp(networkOf(ip, prefix))}/${prefix}`;
}

/** Liegt `ip` im Bereich (`any`, Adresse oder Netz)? */
export function matchesAddress(range: string, ip: string): boolean {
  if (range === 'any') return true;
  const value6 = parseIp6(ip);
  if (value6 !== null) {
    const [net6 = '', p6] = range.split('/');
    const n6 = parseIp6(net6);
    const prefix6 = p6 === undefined ? 128 : Number(p6);
    return n6 !== null && networkOf6(value6, prefix6) === networkOf6(n6, prefix6);
  }
  const value = parseIp(ip);
  if (value === null) return false;
  const [net = '', prefixText] = range.split('/');
  const prefix = prefixText === undefined ? 32 : Number(prefixText);
  const n = parseIp(net);
  return n !== null && networkOf(value, prefix) === networkOf(n, prefix);
}

/**
 * `ifaces`: gültige Eingangs-Anschlüsse als logische IDs (physische Ports,
 * VLAN-Subinterfaces und SVIs); `TUNNEL_IFACE` ist immer erlaubt.
 */
export function checkFirewallRule(rule: FirewallRule, ifaces: readonly number[]): Check<FirewallRule> {
  if (rule.action !== 'allow' && rule.action !== 'deny') return bad('invalidFirewallRule', 'action');
  if (!FIREWALL_PROTOCOLS.includes(rule.protocol)) return bad('invalidFirewallRule', 'protocol');
  const src = normalizeMatch(rule.src);
  if (src === null) return bad('invalidIp', 'src', { value: rule.src.trim() });
  const dst = normalizeMatch(rule.dst);
  if (dst === null) return bad('invalidIp', 'dst', { value: rule.dst.trim() });
  if (rule.port !== undefined) {
    if (rule.protocol !== 'tcp' && rule.protocol !== 'udp') return bad('firewallPortNeedsProtocol', 'port');
    if (!Number.isInteger(rule.port) || rule.port < 1 || rule.port > 65535) return bad('invalidPort', 'port');
  }
  if (rule.iface !== undefined && rule.iface !== TUNNEL_IFACE && !ifaces.includes(rule.iface)) return bad('unknownInterface', 'iface');
  return {
    ok: true,
    value: { action: rule.action, protocol: rule.protocol, src, dst, ...(rule.port !== undefined ? { port: rule.port } : {}), ...(rule.iface !== undefined ? { iface: rule.iface } : {}) },
  };
}

export function checkFirewall(config: FirewallConfig, ifaces: readonly number[]): Check<FirewallConfig> {
  if (config.defaultAction !== 'allow' && config.defaultAction !== 'deny') return bad('invalidFirewallRule', 'defaultAction');
  if (config.rules.length > MAX_FIREWALL_RULES) return bad('tooMany', 'rules', { max: MAX_FIREWALL_RULES });
  const rules: FirewallRule[] = [];
  for (const rule of config.rules) {
    const checked = checkFirewallRule(rule, ifaces);
    if (!checked.ok) return checked;
    rules.push(checked.value);
  }
  return { ok: true, value: { rules, defaultAction: config.defaultAction, ...(config.stateful === false ? { stateful: false } : {}) } };
}

export function checkAccessList(acl: AccessList): Check<AccessList> {
  if (!ACL_NAME.test(acl.name)) return bad('invalidAclName', 'name', { value: acl.name.slice(0, 40) });
  if (acl.rules.length > MAX_FIREWALL_RULES) return bad('tooMany', 'rules', { max: MAX_FIREWALL_RULES });
  const rules: FirewallRule[] = [];
  for (const rule of acl.rules) {
    const { iface: _ignored, ...rest } = rule;
    const checked = checkFirewallRule(rest, []);
    if (!checked.ok) return checked;
    // Standard-ACL: nur die Quelle zählt.
    if (acl.standard && (checked.value.protocol !== 'any' || checked.value.dst !== 'any' || checked.value.port !== undefined)) return bad('aclStandardSourceOnly', 'rules');
    rules.push(checked.value);
  }
  return { ok: true, value: { name: acl.name, ...(acl.standard ? { standard: true as const } : {}), rules } };
}

/** Nummer einer klassischen Cisco-ACL: 1–99 und 1300–1999 Standard, 100–199 und 2000–2699 erweitert; sonst null. */
export function numberedAclKind(name: string): 'standard' | 'extended' | null {
  if (!/^\d{1,4}$/.test(name)) return null;
  const n = Number(name);
  if ((n >= 1 && n <= 99) || (n >= 1300 && n <= 1999)) return 'standard';
  if ((n >= 100 && n <= 199) || (n >= 2000 && n <= 2699)) return 'extended';
  return null;
}

/** Netz in CIDR mit Netzadresse, z.B. «192.168.1.0/24». */
function network(text: string, field: string): Check<string> {
  const [ipText = '', prefixText] = text.trim().split('/');
  const ip = parseIp(ipText);
  const prefix = prefixText === undefined ? null : parseMask(prefixText);
  if (ip === null || prefix === null) return bad('invalidNetwork', field, { value: text.trim() });
  if (networkOf(ip, prefix) !== ip) return bad('networkHasHostBits', field, { value: text.trim(), suggestion: `${formatIp(networkOf(ip, prefix))}/${prefix}` });
  return { ok: true, value: `${formatIp(ip)}/${prefix}` };
}

export function checkVpnTunnel(tunnel: VpnTunnel, others: readonly VpnTunnel[]): Check<VpnTunnel> {
  const name = tunnel.name.trim();
  if (!name || name.length > 40) return bad('textTooLong', 'name', { max: 40 });
  const peer = parseIp(tunnel.peer);
  if (peer === null) return bad('invalidIp', 'peer', { value: tunnel.peer.trim() });
  const local = network(tunnel.local, 'local');
  if (!local.ok) return local;
  const remote = network(tunnel.remote, 'remote');
  if (!remote.ok) return remote;
  if (tunnel.key.length < 4 || tunnel.key.length > 64) return bad('vpnKeyLength', 'key', { min: 4, max: 64 });
  if (others.some((o) => o.remote === remote.value)) return bad('duplicateRoute', 'remote', { net: remote.value });
  return { ok: true, value: { name, peer: formatIp(peer), local: local.value, remote: remote.value, key: tunnel.key } };
}

export function checkRemoteVpnServer(server: RemoteVpnServer): Check<RemoteVpnServer> {
  const name = server.name.trim();
  if (!name || name.length > 40) return bad('textTooLong', 'name', { max: 40 });
  const pool = network(server.pool, 'pool');
  if (!pool.ok) return pool;
  const net = network(server.network, 'network');
  if (!net.ok) return net;
  if (server.users.length > MAX_VPN_USERS) return bad('tooMany', 'users', { max: MAX_VPN_USERS });
  const users: VpnUser[] = [];
  for (const u of server.users) {
    const user = u.user.trim();
    if (!user || user.length > 32) return bad('textTooLong', 'users', { max: 32 });
    if (u.pass.length < 1 || u.pass.length > 64) return bad('vpnKeyLength', 'users', { min: 1, max: 64 });
    if (users.some((o) => o.user === user)) return bad('duplicateUser', 'users', { value: user });
    users.push({ user, pass: u.pass });
  }
  return { ok: true, value: { name, pool: pool.value, network: net.value, users } };
}

export function checkVpnClient(client: VpnClient): Check<VpnClient> {
  const name = client.name.trim();
  if (!name || name.length > 40) return bad('textTooLong', 'name', { max: 40 });
  const gateway = parseIp(client.gateway);
  if (gateway === null) return bad('invalidIp', 'gateway', { value: client.gateway.trim() });
  const user = client.user.trim();
  if (!user || user.length > 32) return bad('textTooLong', 'user', { max: 32 });
  if (client.pass.length < 1 || client.pass.length > 64) return bad('vpnKeyLength', 'pass', { min: 1, max: 64 });
  return { ok: true, value: { name, gateway: formatIp(gateway), user, pass: client.pass } };
}

export function checkWireguardServer(server: WireguardServer): Check<WireguardServer> {
  const name = server.name.trim();
  if (!name || name.length > 40) return bad('textTooLong', 'name', { max: 40 });
  if (server.privateKey.trim().length < 1 || server.privateKey.length > 64) return bad('vpnKeyLength', 'privateKey', { min: 1, max: 64 });
  const net = network(server.network, 'network');
  if (!net.ok) return net;
  if (server.peers.length > MAX_VPN_USERS) return bad('tooMany', 'peers', { max: MAX_VPN_USERS });
  const peers: WgPeer[] = [];
  for (const p of server.peers) {
    const key = p.publicKey.trim();
    if (!key || key.length > 64) return bad('textTooLong', 'peers', { max: 64 });
    const address = parseIp(p.address);
    if (address === null) return bad('invalidIp', 'peers', { value: p.address.trim() });
    if (peers.some((o) => o.publicKey === key)) return bad('duplicateUser', 'peers', { value: key });
    peers.push({ publicKey: key, address: formatIp(address) });
  }
  return { ok: true, value: { name, privateKey: server.privateKey, network: net.value, peers } };
}

export function checkWireguardClient(client: WireguardClient): Check<WireguardClient> {
  const name = client.name.trim();
  if (!name || name.length > 40) return bad('textTooLong', 'name', { max: 40 });
  const gateway = parseIp(client.gateway);
  if (gateway === null) return bad('invalidIp', 'gateway', { value: client.gateway.trim() });
  if (client.privateKey.trim().length < 1 || client.privateKey.length > 64) return bad('vpnKeyLength', 'privateKey', { min: 1, max: 64 });
  const peerKey = client.peerKey.trim();
  if (!peerKey || peerKey.length > 64) return bad('textTooLong', 'peerKey', { max: 64 });
  const address = parseIp(client.address);
  if (address === null) return bad('invalidIp', 'address', { value: client.address.trim() });
  const allowed = network(client.allowed, 'allowed');
  if (!allowed.ok) return allowed;
  return { ok: true, value: { name, gateway: formatIp(gateway), privateKey: client.privateKey, peerKey, address: formatIp(address), allowed: allowed.value } };
}

export const MAX_SHARES = 16;
export const MAX_SHARE_FILES = 32;

/** Dateifreigabe eines NAS prüfen: mindestens SMB oder NFS an, Freigabenamen eindeutig, Längen/Mengen begrenzt. */
export function checkFileShare(config: FileShareConfig): Check<FileShareConfig> {
  if (!config.smb && !config.nfs) return bad('noShareProtocol', 'smb');
  if (config.shares.length > MAX_SHARES) return bad('tooMany', 'shares', { max: MAX_SHARES });
  const shares: FileShare[] = [];
  for (const s of config.shares) {
    const name = s.name.trim();
    if (!name || name.length > 40) return bad('textTooLong', 'shares', { max: 40 });
    if (shares.some((o) => o.name.toLowerCase() === name.toLowerCase())) return bad('duplicateShare', 'shares', { value: name });
    const files: string[] = [];
    for (const f of s.files ?? []) {
      const file = f.trim();
      if (!file) continue;
      if (file.length > 64) return bad('textTooLong', 'shares', { max: 64 });
      files.push(file);
    }
    if (files.length > MAX_SHARE_FILES) return bad('tooMany', 'shares', { max: MAX_SHARE_FILES });
    shares.push({ name, ...(files.length ? { files } : {}), ...(s.readOnly ? { readOnly: true } : {}) });
  }
  return { ok: true, value: { ...(config.smb ? { smb: true } : {}), ...(config.nfs ? { nfs: true } : {}), shares } };
}

export const MAX_PROXY_RULES = 16;

/** Reverse Proxy prüfen: mindestens eine Regel, jede mit Ziel; Host/Pfad/Ziel in Länge begrenzt. */
export function checkReverseProxy(config: ReverseProxyConfig): Check<ReverseProxyConfig> {
  if (config.rules.length === 0) return bad('noProxyRule', 'rules');
  if (config.rules.length > MAX_PROXY_RULES) return bad('tooMany', 'rules', { max: MAX_PROXY_RULES });
  const rules: ProxyRule[] = [];
  for (const r of config.rules) {
    const host = (r.host ?? '').trim();
    const pathPrefix = (r.pathPrefix ?? '').trim();
    const backend = r.backend.trim();
    if (host.length > 60 || pathPrefix.length > 60) return bad('textTooLong', 'rules', { max: 60 });
    if (!backend || backend.length > 60) return bad('noProxyRule', 'rules');
    if (pathPrefix && !pathPrefix.startsWith('/')) return bad('noProxyRule', 'rules');
    rules.push({ ...(host ? { host } : {}), ...(pathPrefix ? { pathPrefix } : {}), backend });
  }
  return { ok: true, value: { rules } };
}

/** Einfacher, nicht kryptografischer Hash (FNV-1a, 32 Bit) für Schlüsselbeweise und Verwürfelung in der Simulation. */
export function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}
