/**
 * Befehlszeile für Router und Switches, angelehnt an die Syntax von
 * FRRouting (vtysh) mit den aus dem Unterricht bekannten Modi
 * (user → enable → configure terminal → interface …).
 *
 * Eigene, vereinfachte Nachbildung: Die Befehle ändern die Topologie über
 * dieselben Operationen wie die Formulare der Oberfläche. Ausgaben sind
 * englisch wie auf echten Geräten. Befehle dürfen abgekürzt werden
 * («conf t», «sh ip ro»), «?» zeigt Hilfe, «do» führt im
 * Konfigurationsmodus Anzeigebefehle aus.
 */
import { linkUpAt } from '../model/links';
import { POE_STANDARDS, poeReport } from '../model/poe';
import {
  addStaticRoute,
  getDevice,
  removeStaticRoute,
  renameDevice,
  setCliConfig,
  setDnsProxy,
  setInterfaceAddress,
  setInterfaceDhcp,
  setInterfaceDescription,
  setInterfaceNat,
  setInterfaceRelay,
  setInterfaceShutdown,
  setInterfaceDuplex,
  setPortPoe,
  setIpRouting,
  setPortTrunk,
  setPortVlan,
  setVoiceVlan,
  setStartupConfig,
  setStp,
  setDhcpSnooping,
  setDhcpTrusted,
  setIpSourceGuard,
  setPortSecurity,
  setBpduGuard,
  setDot1x,
  setLldp,
  setMonitorSource,
  setMonitorDestination,
  removeMonitorSession,
  setSlaProbe,
  removeSlaProbe,
  setRadiusClient,
  setSyslog,
  setSyslogTransport,
  setStpPriority,
  setStpMode,
  setSubinterface,
  removeSubinterface,
  setSvi,
  removeSvi,
  setVlanName,
  createVlan,
  deleteVlan,
  setTrunkAllowed,
  setTrunkNative,
  trunkAllows,
  usedVlans,
  vlanExists,
  setDefaultGateway,
  setVniVlan,
  setVxlanSource,
  addVniPeer,
  removeVniPeer,
  addVrf,
  removeVrf,
  setInterfaceVrf,
  addVrfRoute,
  removeVrfRoute,
  setPortChannel,
  channelMembers,
  setLoopback,
  removeLoopback,
  addStaticNat,
  removeStaticNat,
  setBgp,
  setEncapsulation,
  setOspf,
  setOspfCost,
  setRip,
  type Result,
  type TopologyError,
  addStaticRoute6,
  removeStaticRoute6,
  setInterfaceDhcp6,
  setInterfaceDns6,
  setInterfaceIpv6,
  setOspf6,
  setRipng,
  setAccessList,
  setPortAccessList,
  setSubinterfaceAccessList,
  setSviAccessList,
  setDhcpPool,
  setDhcpExcluded,
  setFirewall,
  firewallZone,
  setVrrpGroup,
  removeVrrpGroup,
  addVpnTunnel,
  removeVpnTunnel,
  setNtp,
  setSnmp,
  setFlowExport,
} from '../model/topology';
import { FLOW_PORT, FLOW_ACTIVE_TIMEOUT, FLOW_IDLE_TIMEOUT } from '../net/flow';
import type { FlowExportConfig, MonitorDirection } from '../model/types';
import { vrrpMac } from '../sim/frames';
import { formatAclRule, formatFirewallRule, parseRule } from './rules';
import { TUNNEL_IFACE, numberedAclKind, type FirewallConfig } from '../model/security';
import { ipv6Links } from '../sim/ip6';
import { PING_MAX_COUNT } from '../sim/apps';
import { SLA_FREQUENCY, type SlaResult } from '../sim/sla';
import { apRunningConfig, parseOption43Hex, showApGroups, showApSummary, showCapwapClient, showClientSummary, showWlanSummary, wlcRunningConfig } from './wlc';
import { assignApGroup, configureHost, removeApGroup, removeWlanProfile, setApGroup, setApMode, setWlanProfile } from '../model/topology';
import type { WlanProfile, WlanProfileBand } from '../model/types';
import type { BgpConfig, CliConfig, Device, DhcpPool, DeviceType, Duplex, Ospf6Config, RipngConfig, OspfConfig, RedistributeSource, RipConfig, RoutedNetwork, StaticRoute, Topology, VrrpGroup } from '../model/types';
import { formatIp, maskToText, networkOf, parseIp, parseMask } from '../net/ipv4';
import { formatCidr6, formatIp6, parseCidr6, parseIp6 } from '../net/ipv6';
import { betterRoute, buildRoutes, decodeIface, equalCost, logicalInterfaces, lookupRoutes, subifId, sviId, vrfOfIface, type Route } from '../net/routing';
import type { DeviceState, TftpRequest } from '../sim/simulation';
import { cliIfaceName, ifaceIdOf, parseIfaceName, usesPortNames } from './names';

export type CliMode = 'user' | 'enable' | 'config' | 'if' | 'vlan' | 'line' | 'router-ospf' | 'router-rip' | 'router-bgp' | 'router-ospf6' | 'router-ripng' | 'acl' | 'nve' | 'dhcp' | 'wlan' | 'apgroup';

export interface CliSession {
  device: string;
  mode: CliMode;
  /** Ziele im Interface-Modus (logische Interfaces); bei «interface range» mehrere. */
  targets?: number[];
  /** VLAN im VLAN-Modus. */
  vlan?: number;
  /** Name der Zugriffsliste im ACL-Modus. */
  acl?: string;
  /** Name des DHCP-Pools im DHCP-Modus. */
  pool?: string;
  /** WLAN-Controller: WLAN-ID im WLAN-Modus, Name der AP-Gruppe im Gruppenmodus. */
  wlanId?: number;
  apGroup?: string;
  /** Nächste Eingabe ist ein Passwort (verdeckt eingeben). */
  awaiting?: 'enable-password';
  /** Über SSH angemeldet (sonst Konsole). */
  remote?: boolean;
}

export interface CliEnv {
  topology: Topology;
  /** Zustand aus der laufenden Simulation (ARP, MAC-Tabelle …); fehlt im Entwurfsmodus. */
  state?: DeviceState;
  /** Virtuelle Zeit der Simulation (für Timer in Anzeigen). */
  now?: number;
}

export interface CliOutput {
  session: CliSession;
  lines: string[];
  /** Geänderte Topologie, falls der Befehl die Konfiguration verändert hat. */
  topology?: Topology;
  /** Sitzung beendet («exit» im obersten Modus). */
  close?: boolean;
  /** Etwas, das die Simulation ausführen soll (z.B. ping). */
  action?: { kind: 'ping' | 'traceroute'; target: string; vrf?: string; count?: number; source?: string } | ({ kind: 'tftp' } & TftpRequest);
}

/** Gerätetypen mit Befehlszeile; mit Gerät zusätzlich: kein unmanaged Switch (der hat keine Konsole). */
export function hasCli(of: DeviceType | Pick<Device, 'type' | 'unmanaged'>): boolean {
  if (typeof of !== 'string' && of.unmanaged) return false;
  const type = typeof of === 'string' ? of : of.type;
  return type === 'router' || type === 'firewall' || type === 'switch' || type === 'l3switch' || type === 'wlc' || type === 'accesspoint';
}

export function startSession(device: Device, remote = false): { session: CliSession; lines: string[] } {
  const lines = [] as string[];
  if (device.cli?.banner) lines.push(...device.cli.banner.split('\n'), '');
  return { session: { device: device.id, mode: 'user', ...(remote ? { remote: true } : {}) }, lines };
}

export function hostname(device: Device): string {
  return device.name.replace(/\s+/g, '-');
}

export function prompt(topology: Topology, session: CliSession): string {
  const device = getDevice(topology, session.device);
  const name = device ? hostname(device) : '?';
  if (session.awaiting) return 'Password: ';
  switch (session.mode) {
    case 'user':
      return `${name}>`;
    case 'enable':
      return `${name}#`;
    case 'config':
      return `${name}(config)#`;
    case 'if':
      return (session.targets?.length ?? 0) > 1 ? `${name}(config-if-range)#` : `${name}(config-if)#`;
    case 'vlan':
      return `${name}(config-vlan)#`;
    case 'line':
      return `${name}(config-line)#`;
    case 'router-ospf':
    case 'router-rip':
    case 'router-bgp':
      return `${name}(config-router)#`;
    case 'router-ospf6':
      return `${name}(config-ospf6)#`;
    case 'router-ripng':
      return `${name}(config-router)#`;
    case 'acl':
      return device?.acls?.find((a) => a.name === session.acl)?.standard ? `${name}(config-std-nacl)#` : `${name}(config-ext-nacl)#`;
    case 'nve':
      return `${name}(config-if-nve)#`;
    case 'dhcp':
      return `${name}(dhcp-config)#`;
    case 'wlan':
      return `${name}(config-wlan)#`;
    case 'apgroup':
      return `${name}(config-apgroup)#`;
  }
}

// --- Befehlstabelle -------------------------------------------------------------

type Param = 'ip' | 'cidr' | 'mask' | 'iface' | 'vlan' | 'num' | 'word' | 'text' | 'ip6' | 'cidr6';

interface Call {
  args: string[];
  device: Device;
  session: CliSession;
  env: CliEnv;
}

type Handler = (call: Call) => Partial<CliOutput> | string[] | void;

interface Command {
  modes: CliMode[];
  /** Gerätetypen; fehlt = alle mit Befehlszeile. */
  types?: DeviceType[];
  syntax: string;
  help: string;
  run: Handler;
}

const ROUTERS: DeviceType[] = ['router', 'firewall'];
/** IPv6-Befehle: Router und Layer-3-Switch (dort auf den VLAN-Interfaces). */
const ROUTERS6: DeviceType[] = ['router', 'firewall', 'l3switch'];
const SWITCHES: DeviceType[] = ['switch', 'l3switch'];
/** Zugriffslisten (ACL): Switches und Router. */
const ACL_TYPES: DeviceType[] = [...SWITCHES, 'router'];
const L3: DeviceType[] = ['router', 'firewall', 'l3switch'];
/** Geräte, die LLDP sprechen (IEEE 802.1AB). */
const LLDP_TYPES: DeviceType[] = ['switch', 'l3switch', 'router', 'firewall'];
const L3_AND_SWITCH: DeviceType[] = [...L3, 'switch'];
const EXEC: CliMode[] = ['user', 'enable'];
const ROUTER_MODES: CliMode[] = ['router-ospf', 'router-rip', 'router-bgp', 'router-ospf6', 'router-ripng'];
const CONFIG_ALL: CliMode[] = ['config', 'if', 'vlan', 'line', 'acl', 'nve', 'dhcp', 'wlan', 'apgroup', ...ROUTER_MODES];
const WLC: DeviceType[] = ['wlc'];
const AP: DeviceType[] = ['accesspoint'];

/** Kurze Erklärungen für Schlüsselwörter mitten in einem Befehl (für «?»). */
const KEYWORD_HELP: Record<string, string> = {
  show: 'Show running system information',
  ip: 'IP information',
  route: 'IP routing table / static route',
  interface: 'Interface information / configuration',
  brief: 'Brief summary',
  arp: 'ARP table',
  'running-config': 'Current operating configuration',
  mac: 'MAC address information',
  'address-table': 'MAC forwarding table',
  vlan: 'VLAN information / configuration',
  'spanning-tree': 'Spanning tree information / configuration',
  power: 'Power over Ethernet',
  inline: 'Inline power (PoE) on ports',
  interfaces: 'Interface status',
  status: 'Port status',
  nat: 'NAT information / configuration',
  translations: 'Active NAT translations',
  no: 'Negate a command or set its defaults',
  switchport: 'Layer 2 port configuration',
  mode: 'Port mode',
  access: 'Access port / access VLAN',
  trunk: 'Trunk port (802.1Q)',
  address: 'Set the IP address',
  'helper-address': 'Forward DHCP requests to this server (DHCP relay)',
  inside: 'Inside (local) network',
  outside: 'Outside network (translated to this address)',
  encapsulation: 'Encapsulation type',
  dot1q: 'IEEE 802.1Q VLAN tag',
  range: 'Configure several ports at once',
  priority: 'Bridge priority',
  configure: 'Enter configuration mode',
  terminal: 'Configure from the terminal',
  write: 'Save the configuration',
  memory: 'Save to startup configuration',
  copy: 'Copy configuration',
  'startup-config': 'Startup configuration',
  transport: 'Allowed connection protocols',
  input: 'Incoming connections',
  ssh: 'Secure Shell',
  none: 'No incoming connections',
  login: 'Login settings',
  local: 'Use the local user database',
  enable: 'Privileged mode / password',
  secret: 'Password for privileged mode',
  username: 'Local user account',
  password: 'Password',
  banner: 'Login banner',
  motd: 'Message of the day',
  routing: 'Routing between VLANs',
  version: 'Software version',
  name: 'Name',
  vty: 'Remote (SSH) lines',
  ospf: 'Open Shortest Path First (OSPFv2)',
  rip: 'Routing Information Protocol (RIPv2)',
  bgp: 'Border Gateway Protocol (BGP-4)',
  router: 'Enable a routing process',
  network: 'Network to include / announce',
  area: 'OSPF area',
  neighbor: 'Neighbour / peer',
  'remote-as': 'AS number of the neighbour',
  'router-id': 'Router ID',
  'passive-interface': 'Do not send updates on this interface',
  'default-information': 'Distribute a default route',
  originate: 'Announce 0.0.0.0/0',
  redistribute: 'Import routes from another source',
  cost: 'Interface cost',
  summary: 'Summary of neighbours',
  database: 'Link-state database',
  source: 'Source address translation',
  static: 'Static (1:1) translation',
  ppp: 'Point-to-Point Protocol (RFC 1661)',
  hdlc: 'Cisco HDLC',
  'address-family': 'Address family configuration',
  'exit-address-family': 'Leave the address family',
  'access-list': 'Access list (ACL)',
  'access-lists': 'Access lists (ACL) with hit counters',
  'access-group': 'Apply an access list to this interface',
  extended: 'Extended access list (protocol, source, destination, port)',
  standard: 'Standard access list (source address only)',
  permit: 'Let matching packets through',
  deny: 'Drop matching packets',
  remark: 'Comment',
  firewall: 'Packet filter (firewall)',
  rule: 'Firewall rule',
  default: 'Action when no rule matches',
  stateful: 'Let replies to allowed connections back in',
  snooping: 'DHCP snooping (RFC 7513)',
  trust: 'Trusted port: DHCP servers may answer here',
  'port-security': 'Limit the MAC addresses on this port',
  maximum: 'Maximum number of MAC addresses',
  logging: 'Syslog (RFC 5424)',
  host: 'Syslog server / SNMP trap receiver',
  crypto: 'Encryption: site-to-site VPN (IPsec, IKEv2)',
  session: 'State of the VPN tunnels',
  ntp: 'Network Time Protocol (RFC 5905)',
  server: 'Time server',
  associations: 'Time servers and their state',
  clock: 'Clock of this device',
  'snmp-server': 'SNMP agent (SNMPv2c)',
  community: 'Community (read access)',
  ro: 'Read only',
  location: 'sysLocation (where the device is)',
  contact: 'sysContact (who is responsible)',
  traps: 'Send traps',
  snmp: 'SNMP agent: settings and counters',
};

/** «ping <ziel> [repeat n] [source adresse]» wie bei Cisco IOS. */
function pingCli(target: string, repeat?: string, source?: string, device?: Device): Partial<CliOutput> {
  const count = repeat === undefined ? 4 : Number(repeat);
  if (!Number.isInteger(count) || count < 1 || count > PING_MAX_COUNT) return ok([`% Invalid repeat count (1-${PING_MAX_COUNT})`]);
  if (source !== undefined && device) {
    const own = [...device.interfaces.map((i) => i.ip), ...(device.loopbacks ?? []).map((l) => l.ip), ...(device.svis ?? []).map((s) => s.ip), ...(device.subinterfaces ?? []).map((s) => s.ip)];
    if (!own.includes(source)) return ok([`% Invalid source address ${source} (not an address of this device)`]);
  }
  return {
    lines: [`Sending ${count}, 100-byte ICMP Echos to ${target}${source ? `, source ${source}` : ''}:`],
    action: { kind: 'ping', target, ...(repeat !== undefined ? { count } : {}), ...(source ? { source } : {}) },
  };
}

function ok(lines: string[] = []): Partial<CliOutput> {
  return { lines };
}

/** Englische Fehlermeldung wie auf echten Geräten. */
function errorLine(error: TopologyError): string {
  const p = error.params ?? {};
  switch (error.code) {
    case 'invalidIp':
      return `% Invalid IP address: ${p.value ?? ''}`;
    case 'invalidMask':
      return `% Invalid netmask: ${p.value ?? ''}`;
    case 'maskRequired':
      return '% Netmask or prefix length required';
    case 'invalidVlan':
      return '% VLAN must be between 1 and 4094';
    case 'nameTaken':
      return `% Hostname already used by another device: ${p.name ?? ''}`;
    case 'nameTooLong':
      return `% Name too long (max. ${p.max ?? ''} characters)`;
    case 'nameEmpty':
      return '% Name must not be empty';
    case 'stpNeededForLoop':
      return '% Spanning tree cannot be disabled: the switches form a loop';
    case 'invalidPriority':
      return '% Priority must be a multiple of 4096 between 0 and 61440';
    case 'duplicateRoute':
      return `% Route already exists: ${p.net ?? ''}`;
    case 'networkHasHostBits':
      return `% Network address has host bits set (did you mean ${p.suggestion ?? ''}?)`;
    case 'unknownInterface':
      return '% Unknown interface';
    case 'overlapsInterface':
      return `% ${p.net ?? ''} overlaps with ${p.iface ?? ''} (${p.other ?? ''})`;
    case 'invalidUser':
      return `% Invalid user name: ${p.name ?? ''}`;
    case 'passwordRequired':
      return '% Password required';
    case 'invalidAclName':
      return `% Invalid access list name: ${p.value ?? ''} (letters, digits, - and _)`;
    case 'unknownAcl':
      return `% Access list ${p.name ?? ''} not found`;
    case 'aclStandardSourceOnly':
      return '% A standard access list checks only the source address';
    case 'tooMany':
      return `% Too many entries (max. ${p.max ?? ''})`;
    case 'unknownVrrp':
      return `% VRRP group ${p.vrid ?? ''} not configured here: first "vrrp ${p.vrid ?? 'N'} ip A.B.C.D"`;
    case 'vrrpNoAddress':
      return '% Configure an IP address on this interface first';
    case 'vrrpOutsideSubnet':
      return `% Virtual address ${p.ip ?? ''} is not in the subnet of ${p.iface ?? 'this interface'}`;
    case 'invalidVrid':
      return '% VRRP group number must be between 1 and 255';
    case 'invalidVrrpPriority':
      return '% VRRP priority must be between 1 and 254 (255 = address owner, automatic)';
    case 'invalidVrrpTrack':
      return '% Invalid tracking: unknown interface or decrement not between 1 and 253';
    case 'vrrpDuplicate':
      return `% Virtual address ${p.ip ?? ''} already used by another VRRP group on this interface`;
    case 'invalidSsid':
      return '% SSID must have 1 to 32 characters';
    case 'invalidPassword':
      return '% WPA2 password must have 8 to 63 characters';
    case 'invalidWlanId':
      return `% WLAN ID must be 1 to ${p.max ?? 16}`;
    case 'invalidProfileName':
    case 'invalidGroupName':
      return `% Invalid name "${p.value ?? ''}" (letters, digits, . _ -, at most 32 characters)`;
    case 'duplicateProfileName':
      return `% Profile name ${p.name ?? ''} is already used by another WLAN`;
    case 'duplicateSsid':
      return `% SSID ${p.ssid ?? ''} is already used by another WLAN`;
    case 'unknownWlan':
      return `% WLAN ${p.id ?? ''} does not exist`;
    case 'unknownApGroup':
      return `% AP group ${p.name ?? ''} does not exist: first "ap group ${p.name ?? 'NAME'}"`;
    default:
      return `% Error: ${error.code}`;
  }
}

function apply(result: Result<Topology>, lines: string[] = []): Partial<CliOutput> {
  return result.ok ? { topology: result.value, lines } : { lines: [errorLine(result.error)] };
}

/** Änderungen nacheinander anwenden (z.B. für «interface range»); beim ersten Fehler abbrechen. */
function applyAll(topology: Topology, steps: ((t: Topology) => Result<Topology>)[]): Partial<CliOutput> {
  let current = topology;
  for (const step of steps) {
    const result = step(current);
    if (!result.ok) return { lines: [errorLine(result.error)], ...(current !== topology ? { topology: current } : {}) };
    current = result.value;
  }
  return { topology: current, lines: [] };
}

function parseAddress(a: string, b?: string): { ip: string; mask: string } | null {
  if (b !== undefined) return parseIp(a) !== null && parseMask(b) !== null ? { ip: a, mask: b } : null;
  const [ip, prefix] = a.split('/');
  if (!ip || prefix === undefined || parseIp(ip) === null || parseMask(prefix) === null) return null;
  return { ip, mask: prefix };
}

function updateCli(call: Call, change: (cli: CliConfig) => CliConfig): Partial<CliOutput> {
  return apply(setCliConfig(call.env.topology, call.device.id, change({ ...(call.device.cli ?? {}) })));
}

const isPortTarget = (id: number) => decodeIface(id).kind === 'port';

function addressOn(call: Call, ip: string, mask: string): Partial<CliOutput> {
  const { topology } = call.env;
  return applyAll(
    topology,
    (call.session.targets ?? []).map((id) => (t: Topology) => {
      const ref = decodeIface(id);
      if (ref.kind === 'sub') return setSubinterface(t, call.device.id, ref.port, ref.vlan, ip, mask);
      if (ref.kind === 'svi') return setSvi(t, call.device.id, ref.vlan, ip, mask);
      if (ref.kind === 'loopback') return setLoopback(t, call.device.id, ref.id, ip, mask);
      if (usesPortNames(call.device)) return { ok: false, error: { code: 'unknownInterface' } };
      return setInterfaceAddress(t, call.device.id, ref.port, ip, mask);
    }),
  );
}

/** Alle gewählten logischen Interfaces (Ports, Subinterfaces, SVIs, Loopbacks). */
function forLogical(call: Call, step: (t: Topology, id: number) => Result<Topology>): Partial<CliOutput> {
  return applyAll(
    call.env.topology,
    (call.session.targets ?? []).map((id) => (t: Topology) => step(t, id)),
  );
}

function addVrfRouteCli(call: Call, vrf: string, prefixText: string, via: string): Partial<CliOutput> {
  const { device, env } = call;
  const [network, prefix] = splitCidr(prefixText);
  if (parseIp(via) !== null) return apply(addVrfRoute(env.topology, device.id, vrf, { network, mask: prefix, gateway: via }));
  const ref = parseIfaceName(device, via);
  if (!ref) return ok([`% Invalid next hop: ${via}`]);
  return apply(addVrfRoute(env.topology, device.id, vrf, { network, mask: prefix, iface: ifaceIdOf(ref) }));
}

function removeVrfRouteCli(call: Call, vrf: string, prefixText: string): Partial<CliOutput> {
  const { device, env } = call;
  const [network, prefix] = splitCidr(prefixText);
  const routes = device.vrfs?.find((v) => v.name === vrf)?.routes ?? [];
  const index = routes.findIndex((r) => r.network === network && parseMask(r.mask) === parseMask(prefix));
  if (index < 0) return ok(['% No such route']);
  return apply(removeVrfRoute(env.topology, device.id, vrf, index));
}

function showVrf(device: Device): string[] {
  const vrfs = device.vrfs ?? [];
  if (!vrfs.length) return ['(no VRFs)'];
  const rows = vrfs.map((v) => [v.name, logicalInterfaces(device).filter((id) => vrfOfIface(device, id) === v.name).map((id) => cliIfaceName(device, id)).join(', ') || '–']);
  return table(['Name', 'Interfaces'], rows);
}

/** Nur VLAN-Interfaces gewählt? («no shutdown» auf «interface vlan 1» ist dann ohne Wirkung, aber kein Fehler.) */
function onlySvis(call: Call): boolean {
  const targets = call.session.targets ?? [];
  return targets.length > 0 && targets.every((id) => decodeIface(id).kind === 'svi');
}

/** «ip access-group»: Switch-Ports nur «in»; VLAN-Interfaces, Router-Anschlüsse und Subinterfaces «in» und «out». */
function accessGroup(call: Call, direction: 'in' | 'out' | 'both', name: string | null): Partial<CliOutput> {
  const targets = call.session.targets ?? [];
  const router = call.device.type === 'router';
  const both = (set: (t: Topology, dir: 'in' | 'out', value: string | null) => Result<Topology>) => (t: Topology): Result<Topology> => {
    if (direction !== 'both') return set(t, direction, name);
    const first = set(t, 'in', null);
    return first.ok ? set(first.value, 'out', null) : first;
  };
  const steps = targets.map((id) => {
    const ref = decodeIface(id);
    if (ref.kind === 'svi') return both((t, dir, value) => setSviAccessList(t, call.device.id, ref.vlan, dir, value));
    if (ref.kind === 'sub') return both((t, dir, value) => setSubinterfaceAccessList(t, call.device.id, ref.port, ref.vlan, dir, value));
    if (ref.kind === 'port') return router ? both((t, dir, value) => setPortAccessList(t, call.device.id, ref.port, value, dir)) : (t: Topology) => setPortAccessList(t, call.device.id, ref.port, name);
    return (): Result<Topology> => ({ ok: false, error: { code: 'notAclCapable' } });
  });
  if (!router && direction === 'out' && targets.some((id) => decodeIface(id).kind !== 'svi')) return ok(['% Outgoing access lists only on VLAN interfaces (interface vlan N)']);
  return applyAll(call.env.topology, steps);
}

function forPorts(call: Call, step: (t: Topology, port: number) => Result<Topology>): Partial<CliOutput> {
  const targets = call.session.targets ?? [];
  if (!targets.every(isPortTarget)) return ok(['% Not supported on this interface']);
  return applyAll(
    call.env.topology,
    targets.map((id) => (t: Topology) => step(t, decodeIface(id).kind === 'port' ? id : 0)),
  );
}

/** IPv6 auf Ports (Router) und VLAN-Interfaces (Layer-3-Switch); Subinterfaces sprechen nur IPv4. */
function forLinks6(call: Call, step: (t: Topology, id: number) => Result<Topology>): Partial<CliOutput> {
  const targets = call.session.targets ?? [];
  if (targets.some((id) => decodeIface(id).kind === 'sub')) return ok(['% IPv6 is not supported on subinterfaces']);
  return applyAll(
    call.env.topology,
    targets.map((id) => (t: Topology) => step(t, id)),
  );
}

function exitMode(session: CliSession): Partial<CliOutput> {
  switch (session.mode) {
    case 'if':
    case 'vlan':
    case 'line':
    case 'router-ospf':
    case 'router-rip':
    case 'router-bgp':
    case 'router-ospf6':
    case 'router-ripng':
    case 'acl':
    case 'nve':
    case 'dhcp':
    case 'wlan':
    case 'apgroup':
      return { session: { device: session.device, mode: 'config', ...(session.remote ? { remote: true } : {}) } };
    case 'config':
      return { session: { device: session.device, mode: 'enable', ...(session.remote ? { remote: true } : {}) } };
    default:
      return { close: true, lines: session.remote ? ['Connection closed.'] : [] };
  }
}

const COMMANDS: Command[] = [
  // --- Ausführen (user / enable) -------------------------------------------
  {
    modes: ['user'],
    syntax: 'enable',
    help: 'Turn on privileged commands',
    run: ({ device, session }) => {
      if (device.cli?.enableSecret) return { session: { ...session, awaiting: 'enable-password' } };
      return { session: { ...session, mode: 'enable' } };
    },
  },
  { modes: ['enable'], syntax: 'disable', help: 'Turn off privileged commands', run: ({ session }) => ({ session: { ...session, mode: 'user' } }) },
  { modes: ['enable'], syntax: 'configure terminal', help: 'Enter configuration mode', run: ({ session }) => ({ session: { ...session, mode: 'config' } }) },
  { modes: ['enable'], syntax: 'configure', help: 'Enter configuration mode', run: ({ session }) => ({ session: { ...session, mode: 'config' } }) },
  { modes: [...EXEC, ...CONFIG_ALL], syntax: 'exit', help: 'Exit current mode / close the session', run: ({ session }) => exitMode(session) },
  { modes: EXEC, syntax: 'logout', help: 'Close the session', run: ({ session }) => ({ close: true, lines: session.remote ? ['Connection closed.'] : [] }) },
  { modes: CONFIG_ALL, syntax: 'end', help: 'Return to privileged mode', run: ({ session }) => ({ session: { device: session.device, mode: 'enable', ...(session.remote ? { remote: true } : {}) } }) },
  { modes: ['enable'], syntax: 'write memory', help: 'Save the running configuration', run: (call) => saveConfig(call) },
  { modes: ['enable'], syntax: 'write', help: 'Save the running configuration', run: (call) => saveConfig(call) },
  { modes: ['enable'], syntax: 'copy running-config startup-config', help: 'Save the running configuration', run: (call) => saveConfig(call, true) },
  { modes: ['enable'], syntax: 'show startup-config', help: 'Saved configuration (used after a restart)', run: ({ device }) => ok(device.startupConfig ? device.startupConfig.split('\n') : ['startup-config is not present']) },
  { modes: ['enable'], syntax: 'erase startup-config', help: 'Delete the saved configuration', run: ({ device, env }) => apply(setStartupConfig(env.topology, device.id, null), ['Erasing the nvram filesystem will remove all configuration files! Continue? [confirm]', '[OK]', 'Erase of nvram: complete']) },
  { modes: ['enable'], syntax: 'write erase', help: 'Delete the saved configuration', run: ({ device, env }) => apply(setStartupConfig(env.topology, device.id, null), ['Erasing the nvram filesystem will remove all configuration files! Continue? [confirm]', '[OK]', 'Erase of nvram: complete']) },
  {
    modes: ['enable'],
    syntax: 'reload',
    help: 'Restart the device (warns about unsaved changes)',
    run: ({ device }) =>
      ok(
        configSaved(device)
          ? ['Proceed with reload? [confirm]', '% leyoNET: the device keeps running; the saved configuration matches the running configuration.']
          : ['System configuration has been modified. Save? [yes/no]: no', '% leyoNET: on a real device the changes since the last save would now be lost.', '% Save first with: copy running-config startup-config'],
      ),
  },
  {
    modes: EXEC,
    types: L3,
    syntax: 'ping <ip>',
    help: 'Send ICMP echo requests',
    run: ({ args }) => pingCli(args[0]!),
  },
  { modes: EXEC, types: L3, syntax: 'ping <ip> repeat <num>', help: 'Send this many echo requests (1-1000)', run: ({ args }) => pingCli(args[0]!, args[1]) },
  { modes: EXEC, types: L3, syntax: 'ping <ip> source <ip>', help: 'Send from this own address', run: ({ args, device }) => pingCli(args[0]!, undefined, args[1], device) },
  { modes: EXEC, types: L3, syntax: 'ping <ip> repeat <num> source <ip>', help: 'Repeat count and source address', run: ({ args, device }) => pingCli(args[0]!, args[1], args[2], device) },
  { modes: EXEC, types: L3, syntax: 'ping <ip> source <ip> repeat <num>', help: 'Source address and repeat count', run: ({ args, device }) => pingCli(args[0]!, args[2], args[1], device) },
  {
    modes: EXEC,
    types: L3,
    syntax: 'traceroute <ip>',
    help: 'Show the routers on the way (TTL 1, 2, 3 …)',
    run: ({ args }) => ({ lines: ['Type escape sequence to abort.', `Tracing the route to ${args[0]}`, ''], action: { kind: 'traceroute', target: args[0]! } }),
  },
  {
    modes: EXEC,
    types: L3,
    syntax: 'traceroute vrf <word> <ip>',
    help: 'Traceroute using the routing table of a VRF',
    run: ({ args, device }) =>
      device.vrfs?.some((v) => v.name === args[0]) ? { lines: ['Type escape sequence to abort.', `Tracing the route to ${args[1]} (VRF ${args[0]})`, ''], action: { kind: 'traceroute', target: args[1]!, vrf: args[0]! } } : ok([`% VRF ${args[0]} does not exist`]),
  },
  { modes: EXEC, syntax: 'show version', help: 'Software version', run: ({ device }) => ok(showVersion(device)) },
  { modes: ['enable'], syntax: 'show running-config', help: 'Current operating configuration', run: ({ device }) => ok(runningConfig(device)) },
  { modes: EXEC, types: L3, syntax: 'show ip route', help: 'IP routing table', run: ({ device, env }) => ok(showIpRoute(device, env)) },
  { modes: EXEC, types: L3, syntax: 'show ip dhcp pool', help: 'DHCP pools of this device', run: ({ device }) => ok(showDhcpPools(device)) },
  { modes: EXEC, types: L3, syntax: 'show ip dhcp binding', help: 'Addresses handed out by the DHCP pools', run: ({ env }) => ok(showDhcpBinding(env)) },
  {
    modes: EXEC,
    types: L3,
    syntax: 'show ip route vrf <word>',
    help: 'Routing table of a VRF',
    run: ({ device, env, args }) => (device.vrfs?.some((v) => v.name === args[0]) ? ok(showIpRoute(device, env, args[0])) : ok([`% VRF ${args[0]} does not exist`])),
  },
  { modes: EXEC, types: L3, syntax: 'show vrf', help: 'VRFs and their interfaces', run: ({ device }) => ok(showVrf(device)) },
  {
    modes: EXEC,
    types: L3,
    syntax: 'ping vrf <word> <ip>',
    help: 'Ping using the routing table of a VRF',
    run: ({ args, device }) =>
      device.vrfs?.some((v) => v.name === args[0])
        ? { lines: [`Sending 4 ICMP echos to ${args[1]} (VRF ${args[0]}):`], action: { kind: 'ping', target: args[1]!, vrf: args[0]! } }
        : ok([`% VRF ${args[0]} does not exist`]),
  },
  { modes: ['config'], types: L3, syntax: 'vrf definition <word>', help: 'Create a VRF (own routing table)', run: ({ device, env, args }) => apply(addVrf(env.topology, device.id, args[0]!)) },
  { modes: ['config'], types: L3, syntax: 'ip vrf <word>', help: 'Create a VRF (older syntax)', run: ({ device, env, args }) => apply(addVrf(env.topology, device.id, args[0]!)) },
  { modes: ['config'], types: L3, syntax: 'no vrf definition <word>', help: 'Delete a VRF; its interfaces return to the global table', run: ({ device, env, args }) => apply(removeVrf(env.topology, device.id, args[0]!)) },
  { modes: ['config'], types: L3, syntax: 'ip route vrf <word> <cidr> <word>', help: 'Static route in a VRF', run: (call) => addVrfRouteCli(call, call.args[0]!, call.args[1]!, call.args[2]!) },
  { modes: ['config'], types: L3, syntax: 'ip route vrf <word> <ip> <mask> <word>', help: 'Static route in a VRF', run: (call) => addVrfRouteCli(call, call.args[0]!, `${call.args[1]}/${call.args[2]}`, call.args[3]!) },
  { modes: ['config'], types: L3, syntax: 'no ip route vrf <word> <cidr>', help: 'Remove a static route of a VRF', run: (call) => removeVrfRouteCli(call, call.args[0]!, call.args[1]!) },
  { modes: ['if'], types: L3, syntax: 'vrf forwarding <word>', help: 'Put this interface into a VRF', run: (call) => forLogical(call, (t, id) => setInterfaceVrf(t, call.device.id, id, call.args[0]!)) },
  { modes: ['if'], types: L3, syntax: 'ip vrf forwarding <word>', help: 'Put this interface into a VRF (older syntax)', run: (call) => forLogical(call, (t, id) => setInterfaceVrf(t, call.device.id, id, call.args[0]!)) },
  { modes: ['if'], types: L3, syntax: 'no vrf forwarding', help: 'Back to the global routing table', run: (call) => forLogical(call, (t, id) => setInterfaceVrf(t, call.device.id, id, null)) },
  { modes: EXEC, types: ROUTERS6, syntax: 'show ipv6 route', help: 'IPv6 routing table', run: ({ device, env }) => ok(showIpv6Route(device, env)) },
  { modes: EXEC, types: ROUTERS6, syntax: 'show ipv6 neighbors', help: 'IPv6 neighbour cache (Neighbor Discovery)', run: ({ device, env }) => ok(showIpv6Neighbors(device, env)) },
  { modes: EXEC, types: ROUTERS6, syntax: 'show ipv6 interface brief', help: 'IPv6 addresses per interface', run: ({ device, env }) => ok(showIpv6Brief(device, env)) },
  { modes: EXEC, types: L3, syntax: 'show ip ospf neighbor', help: 'OSPF neighbours', run: ({ device, env }) => ok(showOspfNeighbors(device, env)) },
  { modes: EXEC, types: L3, syntax: 'show ip ospf database', help: 'OSPF link-state database', run: ({ device, env }) => ok(showOspfDatabase(device, env)) },
  { modes: EXEC, types: L3, syntax: 'show ip bgp summary', help: 'BGP neighbours', run: ({ device, env }) => ok(showBgpSummary(device, env)) },
  { modes: EXEC, types: L3, syntax: 'show ip bgp', help: 'BGP routes', run: ({ device, env }) => ok(showBgpRoutes(device, env)) },
  { modes: EXEC, types: L3, syntax: 'show ip rip', help: 'RIP routes', run: ({ device, env }) => ok(showProtocolRoutes(device, env, 'rip')) },
  { modes: EXEC, types: L3, syntax: 'show ipv6 ospf6 neighbor', help: 'OSPFv3 neighbours', run: ({ device, env }) => ok(showOspf6Neighbors(device, env)) },
  { modes: EXEC, types: L3, syntax: 'show ipv6 ospf6 database', help: 'OSPFv3 link-state database', run: ({ device, env }) => ok(showOspf6Database(device, env)) },
  { modes: EXEC, types: L3, syntax: 'show ipv6 ripng', help: 'RIPng routes', run: ({ device, env }) => ok(showRipng(device, env)) },
  { modes: EXEC, types: L3, syntax: 'show ip protocols', help: 'Active routing protocols', run: ({ device }) => ok(showProtocols(device)) },
  { modes: EXEC, types: L3, syntax: 'show ip interface brief', help: 'Interface addresses and status', run: ({ device, env }) => ok(showIpInterfaceBrief(device, env)) },
  { modes: EXEC, syntax: 'show interfaces', help: 'Interface status summary', run: ({ device, env }) => ok(usesPortNames(device) ? showInterfacesStatus(device, env) : showIpInterfaceBrief(device, env)) },
  { modes: EXEC, syntax: 'show interface brief', help: 'Interface status summary', run: ({ device, env }) => ok(usesPortNames(device) ? showInterfacesStatus(device, env) : showIpInterfaceBrief(device, env)) },
  { modes: EXEC, types: L3, syntax: 'show ip arp', help: 'ARP table', run: ({ device, env }) => ok(showArp(device, env)) },
  { modes: EXEC, types: L3, syntax: 'show arp', help: 'ARP table', run: ({ device, env }) => ok(showArp(device, env)) },
  { modes: EXEC, types: ROUTERS, syntax: 'show ip nat translations', help: 'Active NAT translations', run: ({ env }) => ok(showNat(env)) },
  { modes: EXEC, types: SWITCHES, syntax: 'show mac address-table', help: 'MAC forwarding table', run: ({ device, env }) => ok(showMacTable(device, env)) },
  { modes: EXEC, types: SWITCHES, syntax: 'show vlan brief', help: 'VLAN summary', run: ({ device }) => ok(showVlanBrief(device)) },
  { modes: EXEC, types: SWITCHES, syntax: 'show vlan', help: 'VLAN summary', run: ({ device }) => ok(showVlanBrief(device)) },
  { modes: EXEC, types: ['switch', 'l3switch'], syntax: 'show etherchannel summary', help: 'Port-channels with the state of their ports', run: ({ device, env }) => ok(showEtherchannel(device, env)) },
  { modes: EXEC, types: ['l3switch'], syntax: 'show nve vni', help: 'VXLAN segments (VNI, VLAN, VTEPs)', run: ({ device }) => ok(showNveVni(device)) },
  { modes: EXEC, types: ['l3switch'], syntax: 'show nve peers', help: 'Other VTEPs and the MAC addresses learned behind them', run: ({ device, env }) => ok(showNvePeers(device, env)) },
  { modes: EXEC, types: SWITCHES, syntax: 'show interfaces trunk', help: 'Trunk ports with allowed and native VLANs', run: ({ device, env }) => ok(showTrunks(device, env)) },
  { modes: EXEC, types: SWITCHES, syntax: 'show interfaces status', help: 'Port status', run: ({ device, env }) => ok(showInterfacesStatus(device, env)) },
  { modes: EXEC, types: SWITCHES, syntax: 'show spanning-tree', help: 'Spanning tree state', run: ({ device, env }) => ok(showSpanningTree(device, env)) },
  { modes: EXEC, types: SWITCHES, syntax: 'show power inline', help: 'PoE budget and powered devices per port', run: ({ device, env }) => ok(showPowerInline(device, env)) },

  // --- Konfiguration (global) ------------------------------------------------
  {
    modes: ['config'],
    syntax: 'hostname <word>',
    help: 'Set the device name',
    run: ({ args, device, env }) => apply(renameDevice(env.topology, device.id, args[0]!)),
  },
  {
    modes: ['config'],
    syntax: 'interface <iface>',
    help: 'Select an interface to configure',
    run: (call) => enterInterface(call, call.args[0]!),
  },
  {
    modes: ['config'],
    types: SWITCHES,
    syntax: 'interface vlan <vlan>',
    help: 'Select or create a VLAN interface (SVI; on a layer-2 switch the management address)',
    run: (call) => enterInterface(call, `vlan${call.args[0]}`),
  },
  { modes: ['config'], types: ['switch', 'l3switch'], syntax: 'interface port-channel <num>', help: 'Configure all ports of a port-channel', run: (call) => enterChannel(call, Number(call.args[0])) },
  {
    modes: ['config'],
    types: SWITCHES,
    syntax: 'interface range <word>',
    help: 'Configure several ports at once, e.g. port1-4',
    run: (call) => enterRange(call, call.args[0]!),
  },
  {
    modes: ['config'],
    types: L3,
    syntax: 'no interface <iface>',
    help: 'Delete a subinterface or loopback',
    run: ({ args, device, env }) => {
      const ref = parseIfaceName(device, args[0]!);
      if (ref?.kind === 'loopback') return apply(removeLoopback(env.topology, device.id, ref.id));
      if (ref?.kind !== 'sub') return ok(['% Only subinterfaces (e.g. eth0.10) and loopbacks can be deleted']);
      return apply(removeSubinterface(env.topology, device.id, ref.port, ref.vlan));
    },
  },
  {
    modes: ['config'],
    types: ['switch'],
    syntax: 'ip default-gateway <ip>',
    help: 'Gateway for the management address',
    run: ({ args, device, env }) => apply(setDefaultGateway(env.topology, device.id, args[0]!)),
  },
  { modes: ['config'], types: ['switch'], syntax: 'no ip default-gateway', help: 'Remove the gateway', run: ({ device, env }) => apply(setDefaultGateway(env.topology, device.id, '')) },
  {
    modes: ['config'],
    types: SWITCHES,
    syntax: 'no interface vlan <vlan>',
    help: 'Delete a VLAN interface',
    run: ({ args, device, env }) => apply(removeSvi(env.topology, device.id, Number(args[0]))),
  },
  { modes: ['config'], types: ROUTERS6, syntax: 'ipv6 route <cidr6> <word>', help: 'Static IPv6 route: prefix, next hop or interface', run: (call) => addRoute6(call, call.args[0]!, call.args[1]!) },
  { modes: ['config'], types: ROUTERS6, syntax: 'ipv6 route <cidr6> <ip6> <iface>', help: 'Static IPv6 route via a link-local next hop', run: (call) => addRoute6(call, call.args[0]!, call.args[1]!, call.args[2]) },
  { modes: ['config'], types: ROUTERS6, syntax: 'no ipv6 route <cidr6>', help: 'Remove a static IPv6 route', run: (call) => removeRoute6(call, call.args[0]!) },
  { modes: ['config'], types: L3, syntax: 'ip route <cidr> <word>', help: 'Static route: prefix, next hop or interface', run: (call) => addRoute(call, call.args[0]!, call.args[1]!) },
  { modes: ['config'], types: L3, syntax: 'ip route <ip> <mask> <word>', help: 'Static route: network, mask, next hop or interface', run: (call) => addRoute(call, `${call.args[0]}/${call.args[1]}`, call.args[2]!) },
  { modes: ['config'], types: L3, syntax: 'ip route <cidr> <word> <num>', help: 'Static route with administrative distance (1-255; larger = backup route)', run: (call) => addRoute(call, call.args[0]!, call.args[1]!, Number(call.args[2])) },
  { modes: ['config'], types: L3, syntax: 'ip route <ip> <mask> <word> <num>', help: 'Static route with administrative distance (1-255; larger = backup route)', run: (call) => addRoute(call, `${call.args[0]}/${call.args[1]}`, call.args[2]!, Number(call.args[3])) },
  { modes: ['config'], types: L3, syntax: 'no ip route <cidr> <word>', help: 'Remove a static route', run: (call) => removeRoute(call, call.args[0]!, call.args[1]) },
  { modes: ['config'], types: L3, syntax: 'no ip route <ip> <mask> <word>', help: 'Remove a static route', run: (call) => removeRoute(call, `${call.args[0]}/${call.args[1]}`, call.args[2]) },
  { modes: ['config'], types: L3, syntax: 'no ip route <cidr> <word> <num>', help: 'Remove a static route', run: (call) => removeRoute(call, call.args[0]!, call.args[1]) },
  { modes: ['config'], types: L3, syntax: 'no ip route <cidr>', help: 'Remove a static route', run: (call) => removeRoute(call, call.args[0]!) },
  { modes: ['config'], types: ROUTERS6, syntax: 'ip dns forwarder <ip>', help: 'Forward DNS queries sent to this device to an upstream DNS server (DNS proxy)', run: ({ device, env, args }) => apply(setDnsProxy(env.topology, device.id, args[0]!)) },
  { modes: ['config'], types: ROUTERS6, syntax: 'no ip dns forwarder', help: 'Stop forwarding DNS', run: ({ device, env }) => apply(setDnsProxy(env.topology, device.id, '')) },
  { modes: ['config'], types: ['l3switch'], syntax: 'ip routing', help: 'Route between VLANs', run: ({ device, env }) => apply(setIpRouting(env.topology, device.id, true)) },
  { modes: ['config'], types: ['l3switch'], syntax: 'no ip routing', help: 'Stop routing between VLANs', run: ({ device, env }) => apply(setIpRouting(env.topology, device.id, false)) },
  { modes: ['config'], types: SWITCHES, syntax: 'spanning-tree', help: 'Enable spanning tree', run: ({ device, env }) => apply(setStp(env.topology, device.id, true)) },
  { modes: ['config'], types: SWITCHES, syntax: 'no spanning-tree', help: 'Disable spanning tree', run: ({ device, env }) => apply(setStp(env.topology, device.id, false)) },
  {
    modes: ['config'],
    types: SWITCHES,
    syntax: 'spanning-tree mode <word>',
    help: 'Spanning tree variant: rstp (Rapid STP, also "rapid-pvst") or stp ("pvst")',
    run: ({ args, device, env }) => {
      const mode = { rstp: 'rstp', 'rapid-pvst': 'rstp', stp: 'stp', pvst: 'stp' }[args[0]!.toLowerCase()] as 'stp' | 'rstp' | undefined;
      if (!mode) return ok(['% Invalid mode: use "rstp" (rapid-pvst) or "stp" (pvst)']);
      return apply(setStpMode(env.topology, device.id, mode));
    },
  },
  {
    modes: ['config'],
    types: SWITCHES,
    syntax: 'spanning-tree priority <num>',
    help: 'Bridge priority (0–61440, steps of 4096)',
    run: ({ args, device, env }) => apply(setStpPriority(env.topology, device.id, Number(args[0]))),
  },
  {
    modes: ['config'],
    types: SWITCHES,
    syntax: 'vlan <word>',
    help: 'Create or select a VLAN (several at once: 10,20,30-35)',
    run: ({ args, device, env, session }) => {
      const list = parseVlanList(args[0]!);
      if (!list) return ok([`% Invalid VLAN list: ${args[0]}`]);
      if (list.length > 1) return applyAll(env.topology, list.map((v) => (t: Topology) => createVlan(t, device.id, v)));
      const vlan = list[0]!;
      const next: CliSession = { device: session.device, mode: 'vlan', vlan, ...(session.remote ? { remote: true } : {}) };
      if (vlanExists(device, vlan) && device.vlanDb) return { session: next };
      const created = createVlan(env.topology, device.id, vlan);
      return created.ok ? { topology: created.value, session: next } : { lines: [errorLine(created.error)] };
    },
  },
  {
    modes: ['config'],
    types: SWITCHES,
    syntax: 'no vlan <vlan>',
    help: 'Delete the VLAN (its ports become inactive)',
    run: ({ args, device, env }) => apply(deleteVlan(env.topology, device.id, Number(args[0]))),
  },
  {
    modes: ['config'],
    syntax: 'username <word> password <word>',
    help: 'Create a local user for SSH logins',
    run: (call) => updateCli(call, (cli) => ({ ...cli, users: [...(cli.users ?? []).filter((u) => u.name !== call.args[0]), { name: call.args[0]!, password: call.args[1]! }] })),
  },
  {
    modes: ['config'],
    syntax: 'no username <word>',
    help: 'Delete a local user',
    run: (call) => updateCli(call, (cli) => ({ ...cli, users: (cli.users ?? []).filter((u) => u.name !== call.args[0]) })),
  },
  {
    modes: ['config'],
    syntax: 'enable secret <word>',
    help: 'Password for privileged mode',
    run: (call) => updateCli(call, (cli) => ({ ...cli, enableSecret: call.args[0]! })),
  },
  {
    modes: ['config'],
    syntax: 'no enable secret',
    help: 'Remove the enable password',
    run: (call) => updateCli(call, ({ enableSecret: _e, ...cli }) => cli),
  },
  { modes: ['config'], syntax: 'banner motd <text>', help: 'Text shown at login', run: (call) => updateCli(call, (cli) => ({ ...cli, banner: call.args[0]! })) },
  { modes: ['config'], syntax: 'no banner motd', help: 'Remove the login banner', run: (call) => updateCli(call, ({ banner: _b, ...cli }) => cli) },
  { modes: ['config'], types: L3, syntax: 'ip ssh', help: 'Enable the SSH server', run: (call) => updateCli(call, (cli) => ({ ...cli, ssh: true })) },
  { modes: ['config'], types: L3, syntax: 'no ip ssh', help: 'Disable the SSH server', run: (call) => updateCli(call, ({ ssh: _s, ...cli }) => cli) },
  { modes: ['config'], syntax: 'line vty', help: 'Configure remote (SSH) access', run: ({ session }) => ({ session: { ...session, mode: 'line' } }) },
  { modes: ['config'], syntax: 'line vty <num> <num>', help: 'Configure remote (SSH) access', run: ({ session }) => ({ session: { ...session, mode: 'line' } }) },

  // --- Dynamisches Routing und NAT ----------------------------------------------
  { modes: ['config'], types: L3, syntax: 'router ospf', help: 'Enable OSPF', run: (call) => routerMode(call, 'router-ospf') },
  { modes: ['config'], types: L3, syntax: 'no router ospf', help: 'Disable OSPF', run: ({ device, env }) => apply(setOspf(env.topology, device.id, null)) },
  { modes: ['config'], types: L3, syntax: 'router rip', help: 'Enable RIP', run: (call) => routerMode(call, 'router-rip') },
  { modes: ['config'], types: L3, syntax: 'no router rip', help: 'Disable RIP', run: ({ device, env }) => apply(setRip(env.topology, device.id, null)) },
  { modes: ['config'], types: L3, syntax: 'router ospf6', help: 'Enable OSPFv3 (IPv6)', run: (call) => routerMode6(call, 'router-ospf6') },
  { modes: ['config'], types: L3, syntax: 'no router ospf6', help: 'Disable OSPFv3', run: ({ device, env }) => apply(setOspf6(env.topology, device.id, null)) },
  { modes: ['config'], types: L3, syntax: 'router ripng', help: 'Enable RIPng (IPv6)', run: (call) => routerMode6(call, 'router-ripng') },
  { modes: ['config'], types: L3, syntax: 'no router ripng', help: 'Disable RIPng', run: ({ device, env }) => apply(setRipng(env.topology, device.id, null)) },
  { modes: ['config'], types: L3, syntax: 'router bgp <num>', help: 'Enable BGP with this AS number', run: (call) => routerMode(call, 'router-bgp', Number(call.args[0])) },
  { modes: ['config'], types: L3, syntax: 'no router bgp', help: 'Disable BGP', run: ({ device, env }) => apply(setBgp(env.topology, device.id, null)) },
  { modes: ['config'], types: L3, syntax: 'no router bgp <num>', help: 'Disable BGP', run: ({ device, env }) => apply(setBgp(env.topology, device.id, null)) },
  {
    modes: ['config'],
    types: ROUTERS,
    syntax: 'ip nat inside source static <ip> <ip>',
    help: 'Static NAT: inside address, outside address',
    run: ({ args, device, env }) => apply(addStaticNat(env.topology, device.id, { inside: args[0]!, outside: args[1]! })),
  },
  {
    modes: ['config'],
    types: ROUTERS,
    syntax: 'no ip nat inside source static <ip> <ip>',
    help: 'Remove a static NAT entry',
    run: ({ args, device, env }) => {
      const index = (device.staticNat ?? []).findIndex((r) => r.inside === args[0] && r.outside === args[1]);
      return index < 0 ? ok(['% No such translation']) : apply(removeStaticNat(env.topology, device.id, index));
    },
  },

  // --- router ospf / rip / bgp ----------------------------------------------
  { modes: ['router-ospf'], syntax: 'ospf router-id <ip>', help: 'Router ID', run: (call) => editOspf(call, (c) => ({ ...c, routerId: call.args[0]! })) },
  { modes: ['router-ospf'], syntax: 'router-id <ip>', help: 'Router ID', run: (call) => editOspf(call, (c) => ({ ...c, routerId: call.args[0]! })) },
  { modes: ['router-ospf'], syntax: 'no ospf router-id', help: 'Router ID from the highest address', run: (call) => editOspf(call, ({ routerId: _r, ...c }) => c) },
  {
    modes: ['router-ospf'],
    syntax: 'network <cidr> area <num>',
    help: 'Interfaces in this network take part, e.g. 10.0.0.0/24 area 0',
    run: (call) => editOspf(call, (c) => ({ ...c, networks: [...c.networks.filter((n) => !sameNet(n, call.args[0]!)), { ...netOf(call.args[0]!), area: Number(call.args[1]) }] })),
  },
  {
    modes: ['router-ospf'],
    syntax: 'network <ip> <ip> area <num>',
    help: 'Network with wildcard mask (Cisco style), e.g. 10.0.0.0 0.0.0.255 area 0',
    run: (call) => {
      const cidr = fromWildcard(call.args[0]!, call.args[1]!);
      if (!cidr) return ok(['% Invalid wildcard mask']);
      return editOspf(call, (c) => ({ ...c, networks: [...c.networks.filter((n) => !sameNet(n, cidr)), { ...netOf(cidr), area: Number(call.args[2]) }] }));
    },
  },
  { modes: ['router-ospf'], syntax: 'no network <cidr> area <num>', help: 'Remove a network', run: (call) => editOspf(call, (c) => ({ ...c, networks: c.networks.filter((n) => !sameNet(n, call.args[0]!)) })) },
  { modes: ['router-ospf'], syntax: 'passive-interface <iface>', help: 'No hellos on this interface', run: (call) => passive(call, true, 'ospf') },
  { modes: ['router-ospf'], syntax: 'no passive-interface <iface>', help: 'Send hellos again', run: (call) => passive(call, false, 'ospf') },
  { modes: ['router-ospf'], syntax: 'default-information originate', help: 'Announce a default route', run: (call) => editOspf(call, (c) => ({ ...c, defaultOriginate: true })) },
  { modes: ['router-ospf'], syntax: 'no default-information originate', help: 'Stop announcing a default route', run: (call) => editOspf(call, ({ defaultOriginate: _d, ...c }) => c) },
  { modes: ['router-ospf'], syntax: 'redistribute <word>', help: 'connected | static | rip | bgp', run: (call) => redistribute(call, 'ospf', true) },
  { modes: ['router-ospf'], syntax: 'no redistribute <word>', help: 'Stop importing routes', run: (call) => redistribute(call, 'ospf', false) },

  { modes: ['router-rip'], syntax: 'version 2', help: 'RIP version 2 (the only one simulated)', run: () => ok() },
  { modes: ['router-rip'], syntax: 'network <cidr>', help: 'Interfaces in this network take part', run: (call) => editRip(call, (c) => ({ ...c, networks: [...c.networks.filter((n) => !sameNet(n, call.args[0]!)), netOf(call.args[0]!)] })) },
  { modes: ['router-rip'], syntax: 'no network <cidr>', help: 'Remove a network', run: (call) => editRip(call, (c) => ({ ...c, networks: c.networks.filter((n) => !sameNet(n, call.args[0]!)) })) },
  { modes: ['router-rip'], syntax: 'passive-interface <iface>', help: 'No updates on this interface', run: (call) => passive(call, true, 'rip') },
  { modes: ['router-rip'], syntax: 'no passive-interface <iface>', help: 'Send updates again', run: (call) => passive(call, false, 'rip') },
  { modes: ['router-rip'], syntax: 'default-information originate', help: 'Announce a default route', run: (call) => editRip(call, (c) => ({ ...c, defaultOriginate: true })) },
  { modes: ['router-rip'], syntax: 'no default-information originate', help: 'Stop announcing a default route', run: (call) => editRip(call, ({ defaultOriginate: _d, ...c }) => c) },
  { modes: ['router-rip'], syntax: 'redistribute <word>', help: 'connected | static | ospf | bgp', run: (call) => redistribute(call, 'rip', true) },
  { modes: ['router-rip'], syntax: 'no redistribute <word>', help: 'Stop importing routes', run: (call) => redistribute(call, 'rip', false) },
  { modes: ['router-ospf6'], syntax: 'ospf6 router-id <ip>', help: 'Router ID (32 bits, written like an IPv4 address)', run: (call) => editOspf6(call, (c) => ({ ...c, routerId: call.args[0]! })) },
  { modes: ['router-ospf6'], syntax: 'router-id <ip>', help: 'Router ID', run: (call) => editOspf6(call, (c) => ({ ...c, routerId: call.args[0]! })) },
  { modes: ['router-ospf6'], syntax: 'no ospf6 router-id', help: 'Router ID from the highest IPv4 address or the MAC', run: (call) => editOspf6(call, ({ routerId: _r, ...c }) => c) },
  { modes: ['router-ospf6'], syntax: 'interface <iface> area <num>', help: 'This interface takes part in area …', run: (call) => ospf6Interface(call, call.args[0]!, Number(call.args[1])) },
  { modes: ['router-ospf6'], syntax: 'no interface <iface>', help: 'Interface no longer takes part', run: (call) => ospf6Interface(call, call.args[0]!, null) },
  { modes: ['router-ospf6'], syntax: 'passive-interface <iface>', help: 'No hellos on this interface', run: (call) => passive6(call, true, 'ospf6') },
  { modes: ['router-ospf6'], syntax: 'no passive-interface <iface>', help: 'Send hellos again', run: (call) => passive6(call, false, 'ospf6') },
  { modes: ['router-ospf6'], syntax: 'default-information originate', help: 'Announce a default route', run: (call) => editOspf6(call, (c) => ({ ...c, defaultOriginate: true })) },
  { modes: ['router-ospf6'], syntax: 'no default-information originate', help: 'Stop announcing a default route', run: (call) => editOspf6(call, ({ defaultOriginate: _d, ...c }) => c) },
  { modes: ['router-ospf6'], syntax: 'redistribute <word>', help: 'connected | static | ripng', run: (call) => redistribute6(call, 'ospf6', true) },
  { modes: ['router-ospf6'], syntax: 'no redistribute <word>', help: 'Stop importing routes', run: (call) => redistribute6(call, 'ospf6', false) },
  { modes: ['router-ripng'], syntax: 'network <iface>', help: 'RIPng on this interface', run: (call) => ripngInterface(call, call.args[0]!, true) },
  { modes: ['router-ripng'], syntax: 'no network <iface>', help: 'No RIPng on this interface', run: (call) => ripngInterface(call, call.args[0]!, false) },
  { modes: ['router-ripng'], syntax: 'passive-interface <iface>', help: 'No updates on this interface', run: (call) => passive6(call, true, 'ripng') },
  { modes: ['router-ripng'], syntax: 'no passive-interface <iface>', help: 'Send updates again', run: (call) => passive6(call, false, 'ripng') },
  { modes: ['router-ripng'], syntax: 'default-information originate', help: 'Announce a default route', run: (call) => editRipng(call, (c) => ({ ...c, defaultOriginate: true })) },
  { modes: ['router-ripng'], syntax: 'no default-information originate', help: 'Stop announcing a default route', run: (call) => editRipng(call, ({ defaultOriginate: _d, ...c }) => c) },
  { modes: ['router-ripng'], syntax: 'redistribute <word>', help: 'connected | static | ospf6', run: (call) => redistribute6(call, 'ripng', true) },
  { modes: ['router-ripng'], syntax: 'no redistribute <word>', help: 'Stop importing routes', run: (call) => redistribute6(call, 'ripng', false) },
  { modes: ['if'], types: L3, syntax: 'ipv6 ospf6 area <num>', help: 'OSPFv3 on this interface (FRRouting)', run: (call) => forLinks6Edit(call, (c, id) => ospf6Interface(c, id, Number(call.args[0]))) },
  { modes: ['if'], types: L3, syntax: 'no ipv6 ospf6 area', help: 'No OSPFv3 on this interface', run: (call) => forLinks6Edit(call, (c, id) => ospf6Interface(c, id, null)) },

  { modes: ['router-bgp'], syntax: 'bgp router-id <ip>', help: 'Router ID', run: (call) => editBgp(call, (c) => ({ ...c, routerId: call.args[0]! })) },
  {
    modes: ['router-bgp'],
    syntax: 'neighbor <ip> remote-as <num>',
    help: 'Peer address and its AS number',
    run: (call) => editBgp(call, (c) => ({ ...c, neighbors: [...c.neighbors.filter((n) => n.ip !== call.args[0]), { ip: call.args[0]!, remoteAs: Number(call.args[1]) }] })),
  },
  { modes: ['router-bgp'], syntax: 'no neighbor <ip>', help: 'Remove a peer', run: (call) => editBgp(call, (c) => ({ ...c, neighbors: c.neighbors.filter((n) => n.ip !== call.args[0]) })) },
  { modes: ['router-bgp'], syntax: 'network <cidr>', help: 'Announce this network (must be in the routing table)', run: (call) => editBgp(call, (c) => ({ ...c, networks: [...c.networks.filter((n) => !sameNet(n, call.args[0]!)), netOf(call.args[0]!)] })) },
  {
    modes: ['router-bgp'],
    syntax: 'network <ip> mask <mask>',
    help: 'Announce this network (Cisco style)',
    run: (call) => {
      const cidr = `${call.args[0]}/${parseMask(call.args[1]!)}`;
      return editBgp(call, (c) => ({ ...c, networks: [...c.networks.filter((n) => !sameNet(n, cidr)), netOf(cidr)] }));
    },
  },
  { modes: ['router-bgp'], syntax: 'no network <cidr>', help: 'Stop announcing', run: (call) => editBgp(call, (c) => ({ ...c, networks: c.networks.filter((n) => !sameNet(n, call.args[0]!)) })) },
  { modes: ['router-bgp'], syntax: 'redistribute <word>', help: 'connected | static | ospf | rip', run: (call) => redistribute(call, 'bgp', true) },
  { modes: ['router-bgp'], syntax: 'no redistribute <word>', help: 'Stop importing routes', run: (call) => redistribute(call, 'bgp', false) },
  { modes: ['router-bgp'], syntax: 'address-family ipv4 unicast', help: 'IPv4 settings (the only family simulated)', run: () => ok() },
  { modes: ['router-bgp'], syntax: 'exit-address-family', help: 'Leave the address family', run: () => ok() },

  // --- line vty ------------------------------------------------------------
  { modes: ['line'], types: L3, syntax: 'transport input ssh', help: 'Allow SSH logins', run: (call) => updateCli(call, (cli) => ({ ...cli, ssh: true })) },
  { modes: ['line'], syntax: 'transport input none', help: 'Allow no remote logins', run: (call) => updateCli(call, ({ ssh: _s, ...cli }) => cli) },
  {
    modes: ['line'],
    syntax: 'login local',
    help: 'Check logins against the local users',
    run: ({ device }) => ok(device.cli?.users?.length ? [] : ['% Warning: no local users yet – add one with "username NAME password PASSWORD"']),
  },

  // --- vlan ------------------------------------------------------------------
  {
    modes: ['vlan'],
    types: ['l3switch'],
    syntax: 'vn-segment <num>',
    help: 'Extend this VLAN over VXLAN with this VNI',
    run: ({ args, device, env, session }) => apply(setVniVlan(env.topology, device.id, Number(args[0]), session.vlan ?? 1)),
  },
  {
    modes: ['vlan'],
    types: ['l3switch'],
    syntax: 'no vn-segment',
    help: 'Stop extending this VLAN over VXLAN',
    run: ({ device, env, session }) => {
      const vni = device.vxlan?.vnis.find((v) => v.vlan === (session.vlan ?? 1));
      return vni ? apply(setVniVlan(env.topology, device.id, vni.vni, null)) : ok();
    },
  },
  { modes: ['config'], types: ['l3switch'], syntax: 'interface nve1', help: 'VXLAN tunnel endpoint (VTEP)', run: ({ session }) => ({ session: { device: session.device, mode: 'nve', ...(session.remote ? { remote: true } : {}) } }) },
  { modes: ['config'], types: ['l3switch'], syntax: 'no interface nve1', help: 'Remove the VXLAN configuration', run: ({ device, env }) => apply(clearVxlan(env.topology, device.id)) },
  {
    modes: ['nve'],
    syntax: 'source-interface <iface>',
    help: 'Source address of the tunnels, usually a loopback',
    run: ({ args, device, env }) => {
      const ref = parseIfaceName(device, args[0]!);
      return ref ? apply(setVxlanSource(env.topology, device.id, ifaceIdOf(ref))) : ok([`% Unknown interface: ${args[0]}`]);
    },
  },
  { modes: ['nve'], syntax: 'no source-interface', help: 'Remove the source interface', run: ({ device, env }) => apply(setVxlanSource(env.topology, device.id, null)) },
  { modes: ['nve'], syntax: 'member vni <num> peer-ip <ip>', help: 'Another VTEP for this VNI (static ingress replication)', run: ({ args, device, env }) => apply(addVniPeer(env.topology, device.id, Number(args[0]), args[1]!)) },
  { modes: ['nve'], syntax: 'no member vni <num> peer-ip <ip>', help: 'Remove a VTEP from this VNI', run: ({ args, device, env }) => apply(removeVniPeer(env.topology, device.id, Number(args[0]), args[1]!)) },
  { modes: ['nve'], syntax: 'no member vni <num>', help: 'Remove all VTEPs of this VNI', run: ({ args, device, env }) => apply(removeVniPeer(env.topology, device.id, Number(args[0]))) },
  {
    modes: ['vlan'],
    syntax: 'name <word>',
    help: 'Name of the VLAN',
    run: ({ args, device, env, session }) => apply(setVlanName(env.topology, device.id, session.vlan ?? 1, args[0]!)),
  },

  // --- interface -------------------------------------------------------------
  { modes: ['if'], types: ROUTERS6, syntax: 'ipv6 address <cidr6>', help: 'IPv6 address with prefix, e.g. 2001:db8:1::1/64', run: (call) => forLinks6(call, (t, id) => setInterfaceIpv6(t, call.device.id, id, call.args[0]!)) },
  { modes: ['if'], types: ROUTERS6, syntax: 'no ipv6 address', help: 'Remove the IPv6 address', run: (call) => forLinks6(call, (t, id) => setInterfaceIpv6(t, call.device.id, id, '')) },
  { modes: ['if'], types: ROUTERS6, syntax: 'ipv6 nd managed-config-flag', help: 'Hand out addresses by DHCPv6 (M flag in router advertisements)', run: (call) => forLinks6(call, (t, id) => setInterfaceDhcp6(t, call.device.id, id, true)) },
  { modes: ['if'], types: ROUTERS6, syntax: 'no ipv6 nd managed-config-flag', help: 'Addresses by SLAAC (no M flag)', run: (call) => forLinks6(call, (t, id) => setInterfaceDhcp6(t, call.device.id, id, false)) },
  { modes: ['if'], types: ROUTERS6, syntax: 'ipv6 nd ra dns server <ip6>', help: 'DNS server in router advertisements (RDNSS) and DHCPv6', run: (call) => forLinks6(call, (t, id) => setInterfaceDns6(t, call.device.id, id, call.args[0]!)) },
  { modes: ['if'], types: ROUTERS6, syntax: 'no ipv6 nd ra dns server', help: 'No DNS server in router advertisements', run: (call) => forLinks6(call, (t, id) => setInterfaceDns6(t, call.device.id, id, '')) },
  { modes: ['if'], types: L3_AND_SWITCH, syntax: 'ip address <cidr>', help: 'Address with prefix length, e.g. 192.168.1.1/24', run: (call) => addressOn(call, ...splitCidr(call.args[0]!)) },
  { modes: ['if'], types: L3_AND_SWITCH, syntax: 'ip address <ip> <mask>', help: 'Address and netmask', run: (call) => addressOn(call, call.args[0]!, call.args[1]!) },
  { modes: ['if'], types: L3_AND_SWITCH, syntax: 'no ip address', help: 'Remove the IP address', run: (call) => addressOn(call, '', '') },
  { modes: ['if'], types: ROUTERS6, syntax: 'ip address dhcp', help: 'Obtain the address via DHCP (e.g. the WAN port at the provider)', run: (call) => forPorts(call, (t, p) => setInterfaceDhcp(t, call.device.id, p, true)) },
  { modes: ['if'], types: ROUTERS6, syntax: 'no ip address dhcp', help: 'Stop obtaining the address via DHCP', run: (call) => forPorts(call, (t, p) => setInterfaceDhcp(t, call.device.id, p, false)) },
  {
    modes: ['if'],
    types: L3,
    syntax: 'ip helper-address <ip>',
    help: 'Forward DHCP requests to this server (DHCP relay)',
    run: (call) => applyAll(call.env.topology, (call.session.targets ?? []).map((id) => (t: Topology) => setInterfaceRelay(t, call.device.id, id, call.args[0]!))),
  },
  {
    modes: ['if'],
    types: L3,
    syntax: 'no ip helper-address',
    help: 'Remove the DHCP relay',
    run: (call) => applyAll(call.env.topology, (call.session.targets ?? []).map((id) => (t: Topology) => setInterfaceRelay(t, call.device.id, id, ''))),
  },
  { modes: ['if'], types: ROUTERS, syntax: 'ip nat outside', help: 'Translate outgoing traffic to this address', run: (call) => forPorts(call, (t, p) => setInterfaceNat(t, call.device.id, p, true)) },
  { modes: ['if'], types: ROUTERS, syntax: 'no ip nat outside', help: 'No address translation', run: (call) => forPorts(call, (t, p) => setInterfaceNat(t, call.device.id, p, false)) },
  { modes: ['if'], types: ROUTERS, syntax: 'ip nat inside', help: 'Inside network (nothing to configure)', run: () => ok() },
  {
    modes: ['if'],
    types: ROUTERS,
    syntax: 'encapsulation dot1q <vlan>',
    help: '802.1Q tag of this subinterface',
    run: ({ args, session }) => {
      const ref = decodeIface(session.targets?.[0] ?? 0);
      if (ref.kind !== 'sub') return ok(['% Use a subinterface, e.g. "interface eth0.10"']);
      if (ref.vlan !== Number(args[0])) return ok([`% The VLAN is given by the name: eth${ref.port}.${ref.vlan} uses VLAN ${ref.vlan}`]);
      return ok();
    },
  },
  {
    modes: ['if'],
    types: ROUTERS,
    syntax: 'encapsulation ppp',
    help: 'PPP on a serial line (RFC 1661)',
    run: (call) => forPorts(call, (t, p) => setEncapsulation(t, call.device.id, p, 'ppp')),
  },
  {
    modes: ['if'],
    types: ROUTERS,
    syntax: 'encapsulation hdlc',
    help: 'Cisco HDLC on a serial line',
    run: (call) => forPorts(call, (t, p) => setEncapsulation(t, call.device.id, p, 'hdlc')),
  },
  ...vrrpCommands(),
  { modes: ['if'], types: L3, syntax: 'ip ospf cost <num>', help: 'OSPF cost of this interface (1–65535)', run: (call) => forPorts(call, (t, p) => setOspfCost(t, call.device.id, p, Number(call.args[0]))) },
  { modes: ['if'], types: L3, syntax: 'no ip ospf cost', help: 'Default OSPF cost (10)', run: (call) => forPorts(call, (t, p) => setOspfCost(t, call.device.id, p, null)) },
  { modes: ['if'], syntax: 'shutdown', help: 'Disable the interface', run: (call) => (onlySvis(call) ? ok(['% VLAN interfaces stay up here']) : forPorts(call, (t, p) => setInterfaceShutdown(t, call.device.id, p, true))) },
  { modes: ['if'], types: SWITCHES, syntax: 'power inline never', help: 'No PoE on this port', run: (call) => forPorts(call, (t, p) => setPortPoe(t, call.device.id, p, false)) },
  { modes: ['if'], types: SWITCHES, syntax: 'power inline auto', help: 'PoE on this port when a powered device is detected (default)', run: (call) => forPorts(call, (t, p) => setPortPoe(t, call.device.id, p, true)) },
  { modes: ['if'], syntax: 'no shutdown', help: 'Enable the interface', run: (call) => (onlySvis(call) ? ok() : forPorts(call, (t, p) => setInterfaceShutdown(t, call.device.id, p, false))) },
  { modes: ['if'], syntax: 'description <text>', help: 'Interface description', run: (call) => forPorts(call, (t, p) => setInterfaceDescription(t, call.device.id, p, call.args[0]!)) },
  { modes: ['if'], syntax: 'no description', help: 'Remove the description', run: (call) => forPorts(call, (t, p) => setInterfaceDescription(t, call.device.id, p, '')) },
  { modes: ['if'], syntax: 'duplex <word>', help: 'Duplex mode: auto, full or half', run: (call) => forPorts(call, (t, p) => setInterfaceDuplex(t, call.device.id, p, call.args[0] as Duplex)) },
  { modes: ['if'], syntax: 'no duplex', help: 'Back to auto-negotiation', run: (call) => forPorts(call, (t, p) => setInterfaceDuplex(t, call.device.id, p, 'auto')) },
  { modes: ['if'], types: SWITCHES, syntax: 'switchport mode access', help: 'Access port (one VLAN, untagged)', run: (call) => forPorts(call, (t, p) => setPortTrunk(t, call.device.id, p, false)) },
  { modes: ['if'], types: SWITCHES, syntax: 'switchport mode trunk', help: 'Trunk port (all VLANs, 802.1Q)', run: (call) => forPorts(call, (t, p) => setPortTrunk(t, call.device.id, p, true)) },
  {
    modes: ['if'],
    types: SWITCHES,
    syntax: 'switchport access vlan <vlan>',
    help: 'VLAN of this access port',
    run: (call) => {
      const vlan = Number(call.args[0]);
      const out = forPorts(call, (t, p) => setPortVlan(t, call.device.id, p, vlan));
      // Wie Cisco: Ein unbekanntes VLAN wird beim Zuweisen angelegt.
      return !vlanExists(call.device, vlan) && out.topology ? { ...out, lines: [`% Access VLAN does not exist. Creating vlan ${vlan}`, ...(out.lines ?? [])] } : out;
    },
  },
  {
    modes: ['if'],
    types: SWITCHES,
    syntax: 'switchport trunk allowed vlan <text>',
    help: 'VLANs on this trunk: list (10,20,30-35), add …, remove …, except …, all, none',
    run: (call) => forPorts(call, (t, p) => {
      const current = getDevice(t, call.device.id)?.interfaces[p]?.allowedVlans ?? null;
      const next = allowedVlans(call.args[0]!, current);
      return next === undefined ? { ok: false, error: { code: 'invalidVlan' } } : setTrunkAllowed(t, call.device.id, p, next);
    }),
  },
  {
    modes: ['if'],
    types: ['switch', 'l3switch'],
    syntax: 'channel-group <num> mode <word>',
    help: 'Bundle this port: mode active | passive (LACP) or on (without LACP)',
    run: (call) => {
      const mode = call.args[1]!.toLowerCase();
      if (mode !== 'active' && mode !== 'passive' && mode !== 'on') return ok(['% Mode must be active, passive or on']);
      return forPorts(call, (t, p) => setPortChannel(t, call.device.id, p, Number(call.args[0]), mode));
    },
  },
  { modes: ['if'], types: ['switch', 'l3switch'], syntax: 'no channel-group', help: 'Remove the port from its port-channel', run: (call) => forPorts(call, (t, p) => setPortChannel(t, call.device.id, p, null)) },
  { modes: ['if'], types: SWITCHES, syntax: 'no switchport trunk allowed vlan', help: 'All VLANs on this trunk', run: (call) => forPorts(call, (t, p) => setTrunkAllowed(t, call.device.id, p, null)) },
  { modes: ['if'], types: SWITCHES, syntax: 'switchport trunk native vlan <vlan>', help: 'VLAN sent without a tag on this trunk', run: (call) => forPorts(call, (t, p) => setTrunkNative(t, call.device.id, p, Number(call.args[0]))) },
  { modes: ['if'], types: SWITCHES, syntax: 'no switchport trunk native vlan', help: 'Native VLAN 1', run: (call) => forPorts(call, (t, p) => setTrunkNative(t, call.device.id, p, 1)) },
  { modes: ['if'], types: SWITCHES, syntax: 'switchport voice vlan <vlan>', help: 'Voice VLAN for IP phones (LLDP-MED, tagged)', run: (call) => forPorts(call, (t, p) => setVoiceVlan(t, call.device.id, p, Number(call.args[0]))) },
  { modes: ['if'], types: SWITCHES, syntax: 'no switchport voice vlan', help: 'No voice VLAN', run: (call) => forPorts(call, (t, p) => setVoiceVlan(t, call.device.id, p, null)) },
  { modes: ['if'], types: SWITCHES, syntax: 'no switchport access vlan', help: 'Back to VLAN 1', run: (call) => forPorts(call, (t, p) => setPortVlan(t, call.device.id, p, 1)) },
  { modes: ['if'], types: SWITCHES, syntax: 'spanning-tree portfast', help: 'Ports with end devices forward at once (always on here)', run: () => ok() },
  { modes: ['if'], types: SWITCHES, syntax: 'spanning-tree bpduguard enable', help: 'BPDU Guard: shut the port if it ever receives a BPDU', run: (call) => forPorts(call, (t, p) => setBpduGuard(t, call.device.id, p, true)) },
  { modes: ['if'], types: SWITCHES, syntax: 'no spanning-tree bpduguard enable', help: 'Disable BPDU Guard', run: (call) => forPorts(call, (t, p) => setBpduGuard(t, call.device.id, p, false)) },
  // --- DHCP-Snooping und Port-Sicherheit (Switches) ----------------------------
  { modes: ['config'], types: SWITCHES, syntax: 'ip dhcp snooping', help: 'Only trusted ports may answer as DHCP server', run: ({ device, env }) => apply(setDhcpSnooping(env.topology, device.id, true)) },
  { modes: ['config'], types: SWITCHES, syntax: 'no ip dhcp snooping', help: 'Disable DHCP snooping', run: ({ device, env }) => apply(setDhcpSnooping(env.topology, device.id, false)) },
  { modes: ['if'], types: SWITCHES, syntax: 'ip dhcp snooping trust', help: 'DHCP server (or the way to it) on this port', run: (call) => forPorts(call, (t, p) => setDhcpTrusted(t, call.device.id, p, true)) },
  { modes: ['if'], types: SWITCHES, syntax: 'no ip dhcp snooping trust', help: 'Port not trusted', run: (call) => forPorts(call, (t, p) => setDhcpTrusted(t, call.device.id, p, false)) },
  {
    modes: ['if'],
    types: SWITCHES,
    syntax: 'switchport port-security',
    help: 'Port security (1 MAC address unless a maximum is set)',
    run: (call) => forPorts(call, (t, p) => setPortSecurity(t, call.device.id, p, t.devices.find((d) => d.id === call.device.id)?.interfaces[p]?.portSecurity ?? 1)),
  },
  { modes: ['if'], types: SWITCHES, syntax: 'switchport port-security maximum <num>', help: 'At most this many MAC addresses', run: (call) => forPorts(call, (t, p) => setPortSecurity(t, call.device.id, p, Number(call.args[0]))) },
  { modes: ['if'], types: SWITCHES, syntax: 'no switchport port-security', help: 'Disable port security', run: (call) => forPorts(call, (t, p) => setPortSecurity(t, call.device.id, p, null)) },
  { modes: ['if'], types: SWITCHES, syntax: 'ip verify source', help: 'IP Source Guard: only addresses the DHCP server assigned (needs DHCP snooping)', run: (call) => forPorts(call, (t, p) => setIpSourceGuard(t, call.device.id, p, true)) },
  { modes: ['if'], types: SWITCHES, syntax: 'no ip verify source', help: 'Disable IP Source Guard', run: (call) => forPorts(call, (t, p) => setIpSourceGuard(t, call.device.id, p, false)) },
  { modes: EXEC, types: SWITCHES, syntax: 'show ip dhcp snooping', help: 'DHCP snooping and trusted ports', run: ({ device, env }) => ok(showSnooping(device, env)) },
  { modes: EXEC, types: SWITCHES, syntax: 'show ip dhcp snooping binding', help: 'Addresses the DHCP server assigned, per port', run: ({ device, env }) => ok(showBindings(device, env)) },
  { modes: EXEC, types: SWITCHES, syntax: 'show ip verify source', help: 'IP Source Guard per port', run: ({ device, env }) => ok(showSourceGuard(device, env)) },
  { modes: EXEC, types: SWITCHES, syntax: 'show port-security', help: 'Port security per port', run: ({ device, env }) => ok(showPortSecurity(device, env)) },
  // --- 802.1X / RADIUS (IEEE 802.1X, RFC 2865) -----------------------------
  { modes: ['config'], types: SWITCHES, syntax: 'radius-server host <ip> key <text>', help: 'RADIUS server and shared secret for 802.1X', run: ({ device, env, args }) => apply(setRadiusClient(env.topology, device.id, args[0]!, args[1]!)) },
  { modes: ['config'], types: SWITCHES, syntax: 'no radius-server', help: 'Remove the RADIUS server', run: ({ device, env }) => apply(setRadiusClient(env.topology, device.id, '', '')) },
  { modes: ['config'], types: SWITCHES, syntax: 'dot1x system-auth-control', help: 'Enable 802.1X on this switch (ports need dot1x port-control)', run: () => ok([]) },
  { modes: ['config'], types: SWITCHES, syntax: 'no dot1x system-auth-control', help: 'Disable 802.1X on this switch', run: () => ok([]) },
  { modes: ['if'], types: SWITCHES, syntax: 'dot1x port-control auto', help: 'Port opens only after an 802.1X login', run: (call) => forPorts(call, (t, p) => setDot1x(t, call.device.id, p, true)) },
  { modes: ['if'], types: SWITCHES, syntax: 'dot1x port-control force-authorized', help: 'Port always open (no 802.1X)', run: (call) => forPorts(call, (t, p) => setDot1x(t, call.device.id, p, false)) },
  { modes: ['if'], types: SWITCHES, syntax: 'no dot1x port-control', help: 'No 802.1X on this port', run: (call) => forPorts(call, (t, p) => setDot1x(t, call.device.id, p, false)) },
  { modes: EXEC, types: SWITCHES, syntax: 'show authentication sessions', help: '802.1X sessions per port', run: ({ device, env }) => ok(showAuthSessions(device, env)) },
  // --- LLDP (IEEE 802.1AB) --------------------------------------------------
  { modes: ['config'], types: LLDP_TYPES, syntax: 'lldp run', help: 'Enable LLDP (IEEE 802.1AB)', run: ({ device, env }) => apply(setLldp(env.topology, device.id, true)) },
  { modes: ['config'], types: LLDP_TYPES, syntax: 'no lldp run', help: 'Disable LLDP', run: ({ device, env }) => apply(setLldp(env.topology, device.id, false)) },
  { modes: EXEC, types: LLDP_TYPES, syntax: 'show lldp neighbors', help: 'LLDP neighbours (device, port, capabilities)', run: ({ device, env }) => ok(showLldpNeighbors(device, env)) },
  // --- Port-Mirroring (SPAN) -----------------------------------------------
  { modes: ['config'], types: SWITCHES, syntax: 'monitor session <num> source interface <iface>', help: 'SPAN source port (copy both directions)', run: ({ device, env, args }) => monitorSource(env, device, args, 'both') },
  { modes: ['config'], types: SWITCHES, syntax: 'monitor session <num> source interface <iface> rx', help: 'SPAN source, received frames only', run: ({ device, env, args }) => monitorSource(env, device, args, 'rx') },
  { modes: ['config'], types: SWITCHES, syntax: 'monitor session <num> source interface <iface> tx', help: 'SPAN source, sent frames only', run: ({ device, env, args }) => monitorSource(env, device, args, 'tx') },
  { modes: ['config'], types: SWITCHES, syntax: 'monitor session <num> source interface <iface> both', help: 'SPAN source, both directions', run: ({ device, env, args }) => monitorSource(env, device, args, 'both') },
  { modes: ['config'], types: SWITCHES, syntax: 'monitor session <num> destination interface <iface>', help: 'SPAN destination port (analyser)', run: ({ device, env, args }) => monitorDest(env, device, args) },
  { modes: ['config'], types: SWITCHES, syntax: 'no monitor session <num>', help: 'Remove a SPAN session', run: ({ device, env, args }) => apply(removeMonitorSession(env.topology, device.id, Number(args[0]))) },
  { modes: EXEC, types: SWITCHES, syntax: 'show monitor', help: 'Port-mirroring (SPAN) sessions', run: ({ device }) => ok(showMonitor(device)) },
  // --- Verfügbarkeit messen (IP SLA) ---------------------------------------
  { modes: ['config'], types: ROUTERS, syntax: 'ip sla <num> icmp-echo <ip>', help: 'Availability probe: ping a target regularly', run: ({ device, env, args }) => apply(setSlaProbe(env.topology, device.id, { id: Number(args[0]), target: args[1]!, interval: device.slaProbes?.find((p) => p.id === Number(args[0]))?.interval ?? SLA_FREQUENCY.default })) },
  { modes: ['config'], types: ROUTERS, syntax: 'ip sla <num> frequency <num>', help: 'Measurement interval of a probe (seconds)', run: ({ device, env, args }) => slaFrequency(env, device, args) },
  { modes: ['config'], types: ROUTERS, syntax: 'no ip sla <num>', help: 'Remove an availability probe', run: ({ device, env, args }) => apply(removeSlaProbe(env.topology, device.id, Number(args[0]))) },
  { modes: EXEC, types: ROUTERS, syntax: 'show ip sla', help: 'Availability probes (reachable, round-trip time, loss)', run: ({ device, env }) => ok(showSla(device, env)) },
  // --- Syslog --------------------------------------------------------------
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'logging host <ip>', help: 'Send events to this syslog server (UDP 514)', run: ({ device, env, args }) => apply(setSyslog(env.topology, device.id, args[0]!)) },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'no logging host', help: 'Stop sending syslog messages', run: ({ device, env }) => apply(setSyslog(env.topology, device.id, '')) },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'logging transport udp', help: 'Send syslog over UDP 514 (RFC 5426, default)', run: ({ device, env }) => apply(setSyslogTransport(env.topology, device.id, 'udp')) },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'logging transport tcp', help: 'Send syslog over TCP 514 (RFC 6587)', run: ({ device, env }) => apply(setSyslogTransport(env.topology, device.id, 'tcp')) },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'logging transport tls', help: 'Send syslog over TLS 6514 (RFC 5425)', run: ({ device, env }) => apply(setSyslogTransport(env.topology, device.id, 'tls')) },
  // --- NTP (RFC 5905) ---------------------------------------------------------
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'ntp server <ip>', help: 'Set the clock from this time server (UDP 123)', run: ({ device, env, args }) => apply(setNtp(env.topology, device.id, args[0]!)) },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'no ntp server', help: 'Stop using a time server', run: ({ device, env }) => apply(setNtp(env.topology, device.id, '')) },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'no ntp server <ip>', help: 'Stop using this time server', run: ({ device, env }) => apply(setNtp(env.topology, device.id, '')) },
  { modes: EXEC, types: L3_AND_SWITCH, syntax: 'show clock', help: 'Clock of this device', run: ({ env }) => ok(showClock(env)) },
  { modes: EXEC, types: L3_AND_SWITCH, syntax: 'show ntp status', help: 'Is the clock synchronized?', run: ({ device, env }) => ok(showNtpStatus(device, env)) },
  { modes: EXEC, types: L3_AND_SWITCH, syntax: 'show ntp associations', help: 'Time server, reachability, offset and delay', run: ({ device, env }) => ok(showNtpAssociations(device, env)) },
  // --- SNMP (SNMPv2c, RFC 3416) ------------------------------------------------
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'snmp-server community <word>', help: 'Enable the SNMP agent with this community (read only)', run: (call) => snmpCommunity(call, call.args[0]!) },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'snmp-server community <word> ro', help: 'Enable the SNMP agent with this community (read only)', run: (call) => snmpCommunity(call, call.args[0]!) },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'snmp-server community <word> rw', help: 'Read-write access (not supported)', run: () => ok(['% leyoNET supports read-only SNMP only (use: ro)']) },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'no snmp-server community', help: 'Disable the SNMP agent', run: ({ device, env }) => apply(setSnmp(env.topology, device.id, null)) },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'no snmp-server community <word>', help: 'Disable the SNMP agent', run: ({ device, env }) => apply(setSnmp(env.topology, device.id, null)) },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'no snmp-server', help: 'Disable the SNMP agent', run: ({ device, env }) => apply(setSnmp(env.topology, device.id, null)) },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'snmp-server host <ip> <word>', help: 'Send traps to this manager (UDP 162) with this community', run: (call) => snmpChange(call, { trapHost: call.args[0]! }, call.args[1]) },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'snmp-server host <ip> version 2c <word>', help: 'Send SNMPv2c traps to this manager (UDP 162)', run: (call) => snmpChange(call, { trapHost: call.args[0]! }, call.args[1]) },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'no snmp-server host', help: 'Stop sending traps', run: (call) => snmpChange(call, { trapHost: '' }) },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'no snmp-server host <ip>', help: 'Stop sending traps', run: (call) => snmpChange(call, { trapHost: '' }) },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'snmp-server enable traps', help: 'Send traps (coldStart, linkDown, linkUp, authenticationFailure)', run: () => ok() },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'snmp-server location <text>', help: 'Where the device is (sysLocation)', run: (call) => snmpChange(call, { location: call.args[0]! }) },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'no snmp-server location', help: 'Remove sysLocation', run: (call) => snmpChange(call, { location: '' }) },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'snmp-server contact <text>', help: 'Who is responsible (sysContact)', run: (call) => snmpChange(call, { contact: call.args[0]! }) },
  { modes: ['config'], types: L3_AND_SWITCH, syntax: 'no snmp-server contact', help: 'Remove sysContact', run: (call) => snmpChange(call, { contact: '' }) },
  { modes: EXEC, types: L3_AND_SWITCH, syntax: 'show snmp', help: 'SNMP agent: settings and counters', run: ({ device, env }) => ok(showSnmp(device, env)) },
  // --- Flussdaten-Export (NetFlow v9 RFC 3954, IPFIX RFC 7011) ------------------
  { modes: ['config'], types: L3, syntax: 'ip flow-export destination <ip>', help: 'Export flow data to this collector', run: (call) => flowChange(call, { collector: call.args[0]! }) },
  { modes: ['config'], types: L3, syntax: 'ip flow-export version 9', help: 'Use NetFlow v9 (udp 2055)', run: (call) => flowChange(call, { protocol: 'netflow9' }) },
  { modes: ['config'], types: L3, syntax: 'ip flow-export version ipfix', help: 'Use IPFIX (udp 4739)', run: (call) => flowChange(call, { protocol: 'ipfix' }) },
  { modes: ['config'], types: L3, syntax: 'ip flow-export active-timeout <num>', help: 'Export running flows at least this often (1-1800 seconds)', run: (call) => flowChange(call, { activeTimeout: Number(call.args[0]) }) },
  { modes: ['config'], types: L3, syntax: 'ip flow-export idle-timeout <num>', help: 'Idle flows count as finished after this (1-600 seconds)', run: (call) => flowChange(call, { idleTimeout: Number(call.args[0]) }) },
  { modes: ['config'], types: L3, syntax: 'no ip flow-export', help: 'Turn off flow export', run: ({ device, env }) => apply(setFlowExport(env.topology, device.id, null)) },
  { modes: EXEC, types: L3, syntax: 'show flow exporter', help: 'Flow export settings', run: ({ device }) => ok(showFlowExporter(device)) },
  // --- Konfiguration per TFTP sichern und holen (RFC 1350) -----------------------
  { modes: ['enable'], types: L3_AND_SWITCH, syntax: 'copy running-config <word>', help: 'Copy the running configuration to tftp://server/file', run: (call) => tftpPut(call, runningConfig(call.device).join('\n'), call.args[0]!) },
  { modes: ['enable'], types: L3_AND_SWITCH, syntax: 'copy startup-config <word>', help: 'Copy the saved configuration to tftp://server/file', run: (call) => (call.device.startupConfig ? tftpPut(call, call.device.startupConfig, call.args[0]!) : ok(['%Error opening nvram:/startup-config (No such file or directory)'])) },
  { modes: ['enable'], types: L3_AND_SWITCH, syntax: 'copy <word> running-config', help: 'Load a configuration from tftp://server/file and merge it', run: (call) => tftpGet(call, call.args[0]!, 'running') },
  { modes: ['enable'], types: L3_AND_SWITCH, syntax: 'copy <word> startup-config', help: 'Store a configuration from tftp://server/file as startup-config', run: (call) => tftpGet(call, call.args[0]!, 'startup') },
  {
    modes: ['enable'],
    syntax: 'copy startup-config running-config',
    help: 'Merge the saved configuration into the running one',
    run: ({ device, env }) => {
      if (!device.startupConfig) return ok(['%Error opening nvram:/startup-config (No such file or directory)']);
      const result = applyConfigText(env.topology, device.id, device.startupConfig);
      return { topology: result.topology, lines: [`[OK - ${device.startupConfig.length} bytes]`, ...result.errors] };
    },
  },
  { modes: EXEC, types: L3_AND_SWITCH, syntax: 'show logging', help: 'Syslog settings', run: ({ device }) => ok([device.syslog ? `Syslog logging: enabled\n    Logging to ${device.syslog} (${device.syslogTransport === 'tcp' ? 'tcp port 514, RFC 6587' : device.syslogTransport === 'tls' ? 'tls port 6514, RFC 5425' : 'udp port 514, RFC 5426'}, RFC 5424)` : 'Syslog logging: disabled (logging host <ip>)']) },
  // --- Zugriffslisten (Switches) ---------------------------------------------
  { modes: EXEC, types: ACL_TYPES, syntax: 'show access-lists', help: 'Access lists with hit counters', run: ({ device, env }) => ok(showAccessLists(device, env)) },
  { modes: EXEC, types: ACL_TYPES, syntax: 'show ip access-lists', help: 'Access lists with hit counters', run: ({ device, env }) => ok(showAccessLists(device, env)) },
  // --- DHCP-Pools (Router, Layer-3-Switch) ----------------------------------
  { modes: ['config', 'dhcp'], types: L3, syntax: 'ip dhcp pool <word>', help: 'Create or edit a DHCP pool', run: (call) => enterPool(call, call.args[0]!) },
  { modes: ['config'], types: L3, syntax: 'no ip dhcp pool <word>', help: 'Delete a DHCP pool', run: ({ device, env, args }) => apply(setDhcpPool(env.topology, device.id, args[0]!, null)) },
  { modes: ['config'], types: L3, syntax: 'ip dhcp excluded-address <ip> <ip>', help: 'Never hand out these addresses (from to)', run: ({ device, env, args }) => apply(setDhcpExcluded(env.topology, device.id, args[0]!, args[1]!)) },
  { modes: ['config'], types: L3, syntax: 'ip dhcp excluded-address <ip>', help: 'Never hand out this address', run: ({ device, env, args }) => apply(setDhcpExcluded(env.topology, device.id, args[0]!, undefined)) },
  { modes: ['config'], types: L3, syntax: 'no ip dhcp excluded-address <ip> <ip>', help: 'Remove an excluded range', run: ({ device, env, args }) => apply(setDhcpExcluded(env.topology, device.id, args[0]!, args[1]!, true)) },
  { modes: ['config'], types: L3, syntax: 'no ip dhcp excluded-address <ip>', help: 'Remove an excluded address', run: ({ device, env, args }) => apply(setDhcpExcluded(env.topology, device.id, args[0]!, undefined, true)) },
  { modes: ['dhcp'], types: L3, syntax: 'network <ip> <mask>', help: 'Network of this pool (e.g. network 192.168.10.0 255.255.255.0)', run: (call) => poolChange(call, { network: call.args[0]!, mask: call.args[1]! }) },
  { modes: ['dhcp'], types: L3, syntax: 'network <cidr>', help: 'Network of this pool (e.g. network 192.168.10.0/24)', run: (call) => { const [n = '', m = ''] = call.args[0]!.split('/'); return poolChange(call, { network: n, mask: m }); } },
  { modes: ['dhcp'], types: L3, syntax: 'default-router <ip>', help: 'Gateway handed out to clients', run: (call) => poolChange(call, { gateway: call.args[0]! }) },
  { modes: ['dhcp'], types: L3, syntax: 'no default-router', help: 'Hand out no gateway', run: (call) => poolChange(call, { gateway: undefined }) },
  { modes: ['dhcp'], types: L3, syntax: 'dns-server <ip>', help: 'DNS server handed out to clients', run: (call) => poolChange(call, { dns: call.args[0]! }) },
  { modes: ['dhcp'], types: L3, syntax: 'no dns-server', help: 'Hand out no DNS server', run: (call) => poolChange(call, { dns: undefined }) },
  { modes: ['dhcp'], types: L3, syntax: 'option 43 ip <ip>', help: 'WLAN controller address for access points (DHCP option 43)', run: (call) => poolChange(call, { wlc: call.args[0]! }) },
  {
    modes: ['dhcp'],
    types: L3,
    syntax: 'option 43 hex <word>',
    help: 'Option 43 in Cisco format: f104 followed by the controller address in hex',
    run: (call) => {
      const ip = parseOption43Hex(call.args[0]!);
      return ip ? poolChange(call, { wlc: ip }) : ok(['% Expected f104 and 4 bytes, e.g. f104c0a80a05 for 192.168.10.5']);
    },
  },
  { modes: ['dhcp'], types: L3, syntax: 'no option 43', help: 'Hand out no WLAN controller address', run: (call) => poolChange(call, { wlc: undefined }) },
  { modes: ['dhcp'], types: L3, syntax: 'lease <num>', help: 'Lease time in days', run: (call) => poolChange(call, { leaseTime: Number(call.args[0]) * 24 * 3600 }) },
  { modes: ['dhcp'], types: L3, syntax: 'lease <num> <num>', help: 'Lease time in days and hours', run: (call) => poolChange(call, { leaseTime: (Number(call.args[0]) * 24 + Number(call.args[1])) * 3600 }) },
  { modes: ['config', 'acl'], types: ACL_TYPES, syntax: 'ip access-list extended <word>', help: 'Create or edit a named access list', run: (call) => enterAcl(call, call.args[0]!, false) },
  { modes: ['config', 'acl'], types: ACL_TYPES, syntax: 'ip access-list standard <word>', help: 'Create or edit a standard access list (source only)', run: (call) => enterAcl(call, call.args[0]!, true) },
  {
    modes: ['config'],
    types: ACL_TYPES,
    syntax: 'no ip access-list extended <word>',
    help: 'Delete an access list',
    run: ({ device, env, args }) => apply(setAccessList(env.topology, device.id, args[0]!, null)),
  },
  {
    modes: ['config'],
    types: ACL_TYPES,
    syntax: 'no ip access-list standard <word>',
    help: 'Delete an access list',
    run: ({ device, env, args }) => apply(setAccessList(env.topology, device.id, args[0]!, null)),
  },
  { modes: ['config'], types: ACL_TYPES, syntax: 'access-list <num> permit <text>', help: 'Numbered access list: 1-99 standard, 100-199 extended', run: (call) => numberedAcl(call, `permit ${call.args[1]!}`) },
  { modes: ['config'], types: ACL_TYPES, syntax: 'access-list <num> deny <text>', help: 'Numbered access list: 1-99 standard, 100-199 extended', run: (call) => numberedAcl(call, `deny ${call.args[1]!}`) },
  { modes: ['config'], types: ACL_TYPES, syntax: 'access-list <num> remark <text>', help: 'Comment (not stored)', run: () => ok() },
  { modes: ['config'], types: ACL_TYPES, syntax: 'no access-list <num>', help: 'Delete a numbered access list', run: ({ device, env, args }) => apply(setAccessList(env.topology, device.id, args[0]!, null)) },
  { modes: ['acl'], syntax: 'permit <text>', help: 'permit <ip|tcp|udp|icmp> <src> <dst> [eq <port>]; standard list: permit <src>', run: (call) => aclRule(call, `permit ${call.args[0]!}`) },
  { modes: ['acl'], syntax: 'deny <text>', help: 'deny <ip|tcp|udp|icmp> <src> <dst> [eq <port>]; standard list: deny <src>', run: (call) => aclRule(call, `deny ${call.args[0]!}`) },
  { modes: ['acl'], syntax: 'no <num>', help: 'Remove the entry with this sequence number', run: (call) => removeAclRule(call, Number(call.args[0])) },
  { modes: ['acl'], syntax: 'remark <text>', help: 'Comment (not stored)', run: () => ok() },
  { modes: ['if'], types: ACL_TYPES, syntax: 'ip access-group <word> in', help: 'Filter incoming packets (port, router interface, or traffic from the VLAN on an SVI)', run: (call) => accessGroup(call, 'in', call.args[0]!) },
  { modes: ['if'], types: ACL_TYPES, syntax: 'ip access-group <word> out', help: 'Filter outgoing packets (router interface, or packets routed into the VLAN on an SVI)', run: (call) => accessGroup(call, 'out', call.args[0]!) },
  { modes: ['if'], types: ACL_TYPES, syntax: 'no ip access-group <word> in', help: 'Remove the incoming access list', run: (call) => accessGroup(call, 'in', null) },
  { modes: ['if'], types: ACL_TYPES, syntax: 'no ip access-group <word> out', help: 'Remove the outgoing access list', run: (call) => accessGroup(call, 'out', null) },
  { modes: ['if'], types: ACL_TYPES, syntax: 'no ip access-group', help: 'Remove all access lists here', run: (call) => accessGroup(call, 'both', null) },
  // --- Firewall (Router und Firewall) -----------------------------------------
  { modes: EXEC, types: ROUTERS, syntax: 'show firewall', help: 'Firewall rules with hit counters', run: ({ device, env }) => ok(showFirewall(device, env)) },
  // --- Site-to-Site-VPN (IPsec mit IKEv2, RFC 4301, RFC 7296) --------------------
  { modes: ['config'], types: ROUTERS, syntax: 'crypto vpn <text>', help: 'VPN tunnel: <name> peer <ip> local <net/len> remote <net/len> key <psk>', run: (call) => cryptoVpn(call, call.args[0]!) },
  { modes: ['config'], types: ROUTERS, syntax: 'no crypto vpn <text>', help: 'Remove this VPN tunnel', run: (call) => noCryptoVpn(call, call.args[0]!) },
  { modes: EXEC, types: ROUTERS, syntax: 'show crypto session', help: 'VPN tunnels and their state', run: ({ device, env }) => ok(showCryptoSession(device, env)) },
  { modes: ['config'], types: ROUTERS, syntax: 'firewall default <word>', help: 'allow | deny when no rule matches', run: (call) => firewallDefault(call, call.args[0]!) },
  { modes: ['config'], types: ROUTERS, syntax: 'firewall stateful', help: 'Replies to allowed connections come back by themselves', run: (call) => editFirewall(call, ({ stateful: _s, ...c }) => c) },
  { modes: ['config'], types: ROUTERS, syntax: 'no firewall stateful', help: 'Stateless: replies need their own rule', run: (call) => editFirewall(call, (c) => ({ ...c, stateful: false })) },
  {
    modes: ['config'],
    types: ROUTERS,
    syntax: 'firewall rule <text>',
    help: 'firewall rule [<pos>] allow|deny <ip|tcp|udp|icmp> <src> <dst> [port <n>] [in <iface>]',
    run: (call) => firewallRule(call, call.args[0]!),
  },
  { modes: ['config'], types: ROUTERS, syntax: 'no firewall rule <num>', help: 'Remove rule number …', run: (call) => removeFirewallRule(call, Number(call.args[0])) },
  { modes: ['config'], types: ROUTERS, syntax: 'no firewall', help: 'Remove the firewall (let everything through)', run: ({ device, env }) => apply(setFirewall(env.topology, device.id, null)) },
  // --- WLAN-Controller ----------------------------------------------------------
  { modes: ['if'], types: WLC, syntax: 'ip address <cidr>', help: 'Management address with prefix length (only eth0)', run: (call) => wlcAddressCli(call, ...splitCidr(call.args[0]!)) },
  { modes: ['if'], types: WLC, syntax: 'ip address <ip> <mask>', help: 'Management address and netmask (only eth0)', run: (call) => wlcAddressCli(call, call.args[0]!, call.args[1]!) },
  { modes: ['if'], types: WLC, syntax: 'no ip address', help: 'Remove the management address', run: (call) => wlcAddressCli(call, '', '') },
  { modes: ['config'], types: WLC, syntax: 'ip default-gateway <ip>', help: 'Gateway for the management address', run: (call) => wlcGatewayCli(call, call.args[0]!) },
  { modes: ['config'], types: WLC, syntax: 'no ip default-gateway', help: 'Remove the gateway', run: (call) => wlcGatewayCli(call, '') },
  { modes: ['config'], types: WLC, syntax: 'wlan <num> <word> <text>', help: 'Create or change a WLAN: ID (1-16), profile name, SSID', run: (call) => enterWlan(call, Number(call.args[0]), call.args[1]!, call.args[2]!) },
  { modes: ['config'], types: WLC, syntax: 'wlan <num>', help: 'Change an existing WLAN', run: (call) => enterWlan(call, Number(call.args[0])) },
  { modes: ['config'], types: WLC, syntax: 'no wlan <num>', help: 'Delete a WLAN', run: ({ args, device, env }) => apply(removeWlanProfile(env.topology, device.id, Number(args[0]))) },
  { modes: ['wlan'], types: WLC, syntax: 'security wpa2 psk <word>', help: 'WPA2-Personal with a pre-shared key (8-63 characters)', run: (call) => wlanChange(call, { security: undefined, password: call.args[0]!, radius: undefined }) },
  { modes: ['wlan'], types: WLC, syntax: 'security wpa psk set-key ascii 0 <word>', help: 'WPA2-Personal pre-shared key (Cisco syntax)', run: (call) => wlanChange(call, { security: undefined, password: call.args[0]!, radius: undefined }) },
  { modes: ['wlan'], types: WLC, syntax: 'security wpa3 sae <word>', help: 'WPA3-Personal (SAE) with a password (8-63 characters)', run: (call) => wlanChange(call, { security: 'wpa3', password: call.args[0]!, radius: undefined }) },
  { modes: ['wlan'], types: WLC, syntax: 'security wpa2 enterprise radius <ip>', help: 'WPA2-Enterprise (802.1X) via a RADIUS server', run: (call) => wlanChange(call, { security: 'wpa2-enterprise', radius: call.args[0]!, password: undefined }) },
  { modes: ['wlan'], types: WLC, syntax: 'security wpa3 enterprise radius <ip>', help: 'WPA3-Enterprise (802.1X) via a RADIUS server', run: (call) => wlanChange(call, { security: 'wpa3-enterprise', radius: call.args[0]!, password: undefined }) },
  { modes: ['wlan'], types: WLC, syntax: 'no security wpa', help: 'Open network (no key)', run: (call) => wlanChange(call, { security: undefined, password: undefined, radius: undefined }) },
  { modes: ['wlan'], types: WLC, syntax: 'no security', help: 'Open network (no key)', run: (call) => wlanChange(call, { security: undefined, password: undefined, radius: undefined }) },
  { modes: ['wlan'], types: WLC, syntax: 'client-isolation', help: 'Guest isolation: clients may not reach each other', run: (call) => wlanChange(call, { guest: true }) },
  { modes: ['wlan'], types: WLC, syntax: 'no client-isolation', help: 'Allow clients to reach each other', run: (call) => wlanChange(call, { guest: undefined }) },
  { modes: ['wlan'], types: WLC, syntax: 'vlan <vlan>', help: 'VLAN for the clients of this WLAN (local switching at the AP)', run: (call) => wlanChange(call, { vlan: Number(call.args[0]) }) },
  { modes: ['wlan'], types: WLC, syntax: 'ssid <text>', help: 'Change the SSID', run: (call) => wlanChange(call, { ssid: call.args[0]! }) },
  {
    modes: ['wlan'],
    types: WLC,
    syntax: 'band <word>',
    help: 'Frequency band: 2.4, 5 or both',
    run: (call) => (['2.4', '5', 'both'].includes(call.args[0]!) ? wlanChange(call, { band: call.args[0] as WlanProfileBand }) : ok(['% Band is 2.4, 5 or both'])),
  },
  { modes: ['wlan'], types: WLC, syntax: 'radio dot11a', help: 'Only 5 GHz', run: (call) => wlanChange(call, { band: '5' }) },
  { modes: ['wlan'], types: WLC, syntax: 'radio dot11bg', help: 'Only 2.4 GHz', run: (call) => wlanChange(call, { band: '2.4' }) },
  { modes: ['wlan'], types: WLC, syntax: 'radio all', help: '2.4 and 5 GHz', run: (call) => wlanChange(call, { band: 'both' }) },
  { modes: ['wlan'], types: WLC, syntax: 'broadcast-ssid', help: 'Announce the SSID in beacons', run: (call) => wlanChange(call, { hidden: undefined }) },
  { modes: ['wlan'], types: WLC, syntax: 'no broadcast-ssid', help: 'Hidden SSID (clients must know it)', run: (call) => wlanChange(call, { hidden: true }) },
  { modes: ['wlan'], types: WLC, syntax: 'no shutdown', help: 'Enable the WLAN (always enabled in leyoNET)', run: () => ok() },
  { modes: ['wlan'], types: WLC, syntax: 'shutdown', help: 'Disable the WLAN', run: ({ session }) => ok([`% leyoNET: WLANs are always enabled; remove it with "no wlan ${session.wlanId ?? ''}"`]) },
  { modes: ['config'], types: WLC, syntax: 'ap group <word>', help: 'Create or edit an AP group', run: (call) => enterApGroup(call, call.args[0]!) },
  { modes: ['config'], types: WLC, syntax: 'no ap group <word>', help: 'Delete an AP group (its APs fall back to "default")', run: ({ args, device, env }) => apply(removeApGroup(env.topology, device.id, args[0]!)) },
  { modes: ['apgroup'], types: WLC, syntax: 'wlan <word>', help: 'Add a WLAN to this group (profile name or ID)', run: (call) => apGroupWlan(call, call.args[0]!, true) },
  { modes: ['apgroup'], types: WLC, syntax: 'no wlan <word>', help: 'Remove a WLAN from this group', run: (call) => apGroupWlan(call, call.args[0]!, false) },
  { modes: ['config'], types: WLC, syntax: 'ap name <word> group <word>', help: 'Put an access point (by name) into an AP group', run: ({ args, device, env }) => apply(assignApGroup(env.topology, device.id, args[0]!, args[1]!)) },
  { modes: ['config'], types: WLC, syntax: 'no ap name <word> group', help: 'Access point back to the group "default"', run: ({ args, device, env }) => apply(assignApGroup(env.topology, device.id, args[0]!, null)) },
  { modes: EXEC, types: WLC, syntax: 'show wlan summary', help: 'WLANs (profiles) of this controller', run: ({ device }) => ok(showWlanSummary(device)) },
  { modes: EXEC, types: WLC, syntax: 'show ap summary', help: 'Joined access points', run: ({ device, env }) => ok(showApSummary(device, env.state)) },
  { modes: EXEC, types: WLC, syntax: 'show client summary', help: 'Wireless clients', run: ({ env }) => ok(showClientSummary(env.state)) },
  { modes: EXEC, types: WLC, syntax: 'show ap group', help: 'AP groups and their WLANs', run: ({ device }) => ok(showApGroups(device)) },
  // --- Access Point (CAPWAP) ------------------------------------------------------
  { modes: EXEC, types: AP, syntax: 'show capwap client', help: 'Join state, controller, WLANs and clients', run: ({ device, env }) => ok(showCapwapClient(device, env.state)) },
  { modes: ['enable', 'config'], types: AP, syntax: 'capwap ap lightweight', help: 'Let a WLAN controller manage this access point', run: (call) => apModeCli(call, {}) },
  { modes: ['enable', 'config'], types: AP, syntax: 'capwap ap autonomous', help: 'Standalone access point with its own SSID', run: ({ device, env }) => apply(setApMode(env.topology, device.id, { mode: 'standalone' })) },
  { modes: ['enable', 'config'], types: AP, syntax: 'capwap ap controller ip address <ip>', help: 'Fixed controller address (otherwise DHCP option 43 or broadcast)', run: (call) => apModeCli(call, { controller: call.args[0]! }) },
  { modes: ['enable', 'config'], types: AP, syntax: 'clear capwap ap controller ip address', help: 'Find the controller by DHCP option 43 or broadcast', run: (call) => apModeCli(call, { controller: undefined }) },
  { modes: ['enable', 'config'], types: AP, syntax: 'capwap ap ip address <ip> <mask>', help: 'Fixed management address (otherwise DHCP)', run: (call) => apModeCli(call, { ip: call.args[0]!, mask: call.args[1]! }) },
  { modes: ['enable', 'config'], types: AP, syntax: 'capwap ap ip default-gateway <ip>', help: 'Gateway for the fixed management address', run: (call) => apModeCli(call, { gateway: call.args[0]! }) },
  { modes: ['enable', 'config'], types: AP, syntax: 'clear capwap ap ip address', help: 'Management address by DHCP again', run: (call) => apModeCli(call, { ip: undefined, mask: undefined, gateway: undefined }) },
];

// --- Zugriffslisten und Firewall ---------------------------------------------------

function enterPool(call: Call, name: string): Partial<CliOutput> {
  const { device, env, session } = call;
  const next: CliSession = { device: session.device, mode: 'dhcp', pool: name, ...(session.remote ? { remote: true } : {}) };
  if (device.dhcpPools?.some((p) => p.name === name)) return { session: next };
  const created = setDhcpPool(env.topology, device.id, name, { name });
  return created.ok ? { topology: created.value, session: next } : { lines: [errorLine(created.error)] };
}

function poolChange(call: Call, change: Partial<DhcpPool>): Partial<CliOutput> {
  const { device, env, session } = call;
  const pool = device.dhcpPools?.find((p) => p.name === session.pool);
  if (!pool) return ok(['% DHCP pool no longer exists']);
  const next = { ...pool, ...change } as DhcpPool;
  for (const key of Object.keys(change) as (keyof DhcpPool)[]) if (change[key] === undefined) delete next[key];
  return apply(setDhcpPool(env.topology, device.id, pool.name, next));
}

function showDhcpPools(device: Device): string[] {
  const pools = device.dhcpPools ?? [];
  if (!pools.length) return ['(no DHCP pools)'];
  const lines: string[] = [];
  for (const p of pools) {
    lines.push(`Pool ${p.name} :`, `  Network        : ${p.network ? `${p.network}/${parseMask(p.mask ?? '')}` : '(not set)'}`, `  Default router : ${p.gateway ?? '-'}`, `  DNS server     : ${p.dns ?? '-'}`, `  Lease          : ${Math.round((p.leaseTime ?? 86400) / 3600)} h`);
  }
  const excluded = device.dhcpExcluded ?? [];
  if (excluded.length) lines.push('Excluded addresses:', ...excluded.map((e) => `  ${e.start}${e.end ? ` - ${e.end}` : ''}`));
  return lines;
}

function showDhcpBinding(env: CliEnv): string[] {
  const leases = (env.state as { dhcpLeases?: { ip: string; mac: string; expires: number }[] } | undefined)?.dhcpLeases;
  if (!env.state) return ['% Bindings are only known while the simulation is running'];
  if (!leases?.length) return ['(no bindings)'];
  const now = env.now ?? 0;
  return table(['IP address', 'Hardware address', 'Expires in'], leases.map((l) => [l.ip, l.mac, `${Math.max(0, Math.round((l.expires - now) / 1000))} s`]));
}

function enterAcl(call: Call, name: string, standard: boolean): Partial<CliOutput> {
  const { device, env, session } = call;
  const next: CliSession = { device: session.device, mode: 'acl', acl: name, ...(session.remote ? { remote: true } : {}) };
  const existing = device.acls?.find((a) => a.name === name);
  if (existing) return !!existing.standard === standard ? { session: next } : ok([`% Access list ${name} is ${existing.standard ? 'standard' : 'extended'}; delete it first to change the type`]);
  const kind = numberedAclKind(name);
  if (kind && (kind === 'standard') !== standard) return ok([`% Access list number ${name} is reserved for ${kind} lists`]);
  const created = setAccessList(env.topology, device.id, name, [], standard);
  return created.ok ? { topology: created.value, session: next } : { lines: [errorLine(created.error)] };
}

/** Regel einer Standard- oder erweiterten Liste lesen: Standard nur «permit|deny <Quelle>». */
function parseAclRule(text: string, standard: boolean) {
  const tokens = tokenize(text);
  if (!standard) return parseRule(tokens);
  if (tokens.length < 2) return { ok: false as const, error: '% Expected a source: any, host A or A wildcard' };
  return parseRule([tokens[0]!, 'ip', ...tokens.slice(1), 'any']);
}

function aclRule(call: Call, text: string): Partial<CliOutput> {
  const { device, env, session } = call;
  const acl = device.acls?.find((a) => a.name === session.acl);
  if (!acl) return ok(['% Access list no longer exists']);
  const parsed = parseAclRule(text, !!acl.standard);
  if (!parsed.ok) return ok([parsed.error]);
  return apply(setAccessList(env.topology, device.id, acl.name, [...acl.rules, parsed.rule]));
}

/** «access-list 10 permit 192.168.1.0 0.0.0.255», «access-list 101 deny tcp any any eq 23»: nummerierte Liste ergänzen. */
function numberedAcl(call: Call, text: string): Partial<CliOutput> {
  const { device, env, args } = call;
  const name = args[0]!;
  const kind = numberedAclKind(name);
  if (!kind) return ok([`% Invalid access list number: ${name} (1-99 and 1300-1999 standard, 100-199 and 2000-2699 extended)`]);
  const parsed = parseAclRule(text, kind === 'standard');
  if (!parsed.ok) return ok([parsed.error]);
  const existing = device.acls?.find((a) => a.name === name);
  return apply(setAccessList(env.topology, device.id, name, [...(existing?.rules ?? []), parsed.rule], kind === 'standard'));
}

function removeAclRule(call: Call, sequence: number): Partial<CliOutput> {
  const { device, env, session } = call;
  const acl = device.acls?.find((a) => a.name === session.acl);
  if (!acl) return ok(['% Access list no longer exists']);
  const index = sequence / 10 - 1;
  if (!Number.isInteger(index) || !acl.rules[index]) return ok([`% No entry with sequence number ${sequence}`]);
  return apply(setAccessList(env.topology, device.id, acl.name, acl.rules.filter((_, i) => i !== index)));
}

type Violations = { port: number; portSecurity: number; dhcp: number; ipsg?: number }[];
type Bindings = { mac: string; ip: string; port: number; vlan: number }[];

function showBindings(device: Device, env: CliEnv): string[] {
  const bindings = (env.state as { bindings?: Bindings } | undefined)?.bindings ?? [];
  if (!device.dhcpSnooping) return ['% DHCP snooping is disabled'];
  return ['MacAddress          IpAddress        VLAN  Interface', ...bindings.map((b) => `${b.mac.padEnd(20)}${b.ip.padEnd(17)}${String(b.vlan).padEnd(6)}${cliIfaceName(device, b.port)}`), `Total number of bindings: ${bindings.length}`];
}

function showSourceGuard(device: Device, env: CliEnv): string[] {
  const live = (env.state as { violations?: Violations; bindings?: Bindings } | undefined) ?? {};
  const guarded = device.interfaces.filter((p) => p.ipSourceGuard);
  if (!guarded.length) return ['(no IP source guard configured)'];
  const lines = ['Interface      Filter  IP-address       Dropped'];
  for (const p of guarded) {
    const ips = (live.bindings ?? []).filter((b) => b.port === p.index).map((b) => b.ip);
    lines.push(`${cliIfaceName(device, p.index).padEnd(15)}${(device.dhcpSnooping ? 'ip' : 'off').padEnd(8)}${(ips.join(',') || 'deny-all').padEnd(17)}${live.violations?.find((v) => v.port === p.index)?.ipsg ?? 0}`);
  }
  if (!device.dhcpSnooping) lines.push('% IP source guard needs DHCP snooping («ip dhcp snooping»)');
  return lines;
}

function showSnooping(device: Device, env: CliEnv): string[] {
  const live = (env.state as { violations?: Violations } | undefined)?.violations;
  const lines = [`Switch DHCP snooping is ${device.dhcpSnooping ? 'enabled' : 'disabled'}`, 'Verification of hwaddr field is enabled', 'Interface                  Trusted    Dropped'];
  for (const p of device.interfaces) {
    const dropped = live?.find((v) => v.port === p.index)?.dhcp ?? 0;
    if (p.dhcpTrusted || dropped) lines.push(`${cliIfaceName(device, p.index).padEnd(27)}${(p.dhcpTrusted ? 'yes' : 'no').padEnd(11)}${dropped}`);
  }
  return lines;
}

function showPortSecurity(device: Device, env: CliEnv): string[] {
  const live = (env.state as { violations?: Violations } | undefined)?.violations;
  const secured = device.interfaces.filter((p) => p.portSecurity);
  if (!secured.length) return ['(no port security configured)'];
  return [
    'Secure Port   MaxSecureAddr  SecurityViolation  Action',
    ...secured.map((p) => `${cliIfaceName(device, p.index).padEnd(14)}${String(p.portSecurity).padEnd(15)}${String(live?.find((v) => v.port === p.index)?.portSecurity ?? 0).padEnd(19)}Restrict`),
  ];
}

function showAuthSessions(device: Device, env: CliEnv): string[] {
  const live = (env.state as { dot1x?: { port: number; mac: string; user?: string; authorized: boolean; vlan?: number }[] } | undefined)?.dot1x;
  const ports = device.interfaces.filter((p) => p.dot1x);
  if (!ports.length) return ['(no 802.1X ports configured)'];
  return [
    'Interface      MAC Address       User            Status',
    ...ports.map((p) => {
      const s = live?.find((x) => x.port === p.index);
      const status = !s ? 'Unauthorized' : s.authorized ? `Authorized${s.vlan ? ` (VLAN ${s.vlan})` : ''}` : 'Rejected';
      return `${cliIfaceName(device, p.index).padEnd(15)}${(s?.mac ?? '-').padEnd(18)}${(s?.user ?? '-').padEnd(16)}${status}`;
    }),
  ];
}

/** Kürzel der LLDP-Fähigkeiten (IEEE 802.1AB): B Bridge, R Router, W WLAN, S Station, T Telefon. */
const LLDP_CAP_LETTER: Record<string, string> = { bridge: 'B', router: 'R', wlan: 'W', station: 'S', phone: 'T' };

/** Physischen Port aus einem Anschlussnamen für SPAN auflösen (keine SVIs/Loopbacks). */
function spanPort(device: Device, raw: string): number | null {
  const ref = parseIfaceName(device, raw);
  return ref && ref.kind === 'port' ? ref.port : null;
}

function monitorSource(env: CliEnv, device: Device, args: string[], direction: MonitorDirection): Partial<CliOutput> {
  const port = spanPort(device, args[1]!);
  if (port === null) return ok([`% Unknown interface: ${args[1]}`]);
  return apply(setMonitorSource(env.topology, device.id, Number(args[0]), port, direction));
}

function monitorDest(env: CliEnv, device: Device, args: string[]): Partial<CliOutput> {
  const port = spanPort(device, args[1]!);
  if (port === null) return ok([`% Unknown interface: ${args[1]}`]);
  return apply(setMonitorDestination(env.topology, device.id, Number(args[0]), port));
}

function showMonitor(device: Device): string[] {
  const sessions = device.monitors ?? [];
  if (!sessions.length) return ['% No monitor sessions configured'];
  const dir: Record<MonitorDirection, string> = { rx: 'Rx Only', tx: 'Tx Only', both: 'Both' };
  const out: string[] = [];
  for (const s of sessions) {
    out.push(
      `Session ${s.id}`,
      '---------',
      `Source Ports     : ${s.source === undefined ? '–' : `${cliIfaceName(device, s.source)} (${dir[s.direction]})`}`,
      `Destination Port : ${s.destination === undefined ? '–' : cliIfaceName(device, s.destination)}`,
      '',
    );
  }
  return out;
}

function slaFrequency(env: CliEnv, device: Device, args: string[]): Partial<CliOutput> {
  const probe = device.slaProbes?.find((p) => p.id === Number(args[0]));
  if (!probe) return ok([`% IP SLA ${args[0]} is not configured (use "ip sla <n> icmp-echo <ip>")`]);
  return apply(setSlaProbe(env.topology, device.id, { id: probe.id, target: probe.target, interval: Number(args[1]) }));
}

function showSla(device: Device, env: CliEnv): string[] {
  const probes = device.slaProbes ?? [];
  if (!probes.length) return ['% No IP SLA operations configured'];
  const live = (env.state as { sla?: SlaResult[] } | undefined)?.sla ?? [];
  const out: string[] = [];
  for (const probe of probes) {
    const r = live.find((x) => x.id === probe.id);
    out.push(
      `IP SLA ${probe.id} (icmp-echo ${probe.target}, every ${probe.interval}s)`,
      `  Reachable        : ${r ? (r.up ? 'yes' : 'no') : '–'}`,
      `  Latest RTT (ms)  : ${r?.lastRtt !== undefined ? Math.round(r.lastRtt) : '–'}`,
      `  Average RTT (ms) : ${r?.avgRtt !== undefined ? Math.round(r.avgRtt) : '–'}`,
      `  Jitter (ms)      : ${r?.jitter !== undefined ? Math.round(r.jitter) : '–'}`,
      `  Loss             : ${r ? `${Math.round(r.loss * 100)}%` : '–'}`,
      `  Measurements     : ${r?.samples ?? 0}`,
    );
  }
  return out;
}

function showLldpNeighbors(device: Device, env: CliEnv): string[] {
  if (!device.lldp) return ['% LLDP is not enabled (use "lldp run")'];
  const live = (env.state as { lldp?: { localPort: number; chassis: string; port: string; system: string; mgmt?: string; caps?: string[]; expires: number }[] } | undefined)?.lldp ?? [];
  const now = env.now ?? 0;
  const head = 'Device ID           Local Intf      Hold-time  Capability   Port ID';
  if (!live.length) return [head, '', 'Total entries displayed: 0'];
  return [
    head,
    ...live.map((n) => {
      const hold = Math.max(0, Math.round((n.expires - now) / 1000));
      const caps = (n.caps ?? []).map((c) => LLDP_CAP_LETTER[c] ?? '').join('');
      return `${n.system.slice(0, 19).padEnd(20)}${cliIfaceName(device, n.localPort).padEnd(16)}${String(hold).padEnd(11)}${caps.padEnd(13)}${n.port}`;
    }),
    '',
    `Total entries displayed: ${live.length}`,
  ];
}

/** Alle Stellen, an denen eine Zugriffsliste hängt: «port1 in», «eth0.10 out», «vlan10 in». */
function aclBindings(device: Device): { name: string; where: string }[] {
  const out: { name: string; where: string }[] = [];
  const add = (name: string | undefined, where: string) => name && out.push({ name, where });
  for (const i of device.interfaces) {
    add(i.aclIn, `${cliIfaceName(device, i.index)} in`);
    add(i.aclOut, `${cliIfaceName(device, i.index)} out`);
  }
  for (const s of device.subinterfaces ?? []) {
    add(s.aclIn, `${cliIfaceName(device, subifId(s.parent, s.vlan))} in`);
    add(s.aclOut, `${cliIfaceName(device, subifId(s.parent, s.vlan))} out`);
  }
  for (const v of device.svis ?? []) {
    add(v.aclIn, `vlan${v.vlan} in`);
    add(v.aclOut, `vlan${v.vlan} out`);
  }
  return out;
}

function showAccessLists(device: Device, env: CliEnv): string[] {
  const acls = device.acls ?? [];
  if (acls.length === 0) return ['(no access lists)'];
  const lines: string[] = [];
  const bindings = aclBindings(device);
  for (const acl of acls) {
    const live = env.state?.acls?.find((a) => a.name === acl.name);
    const ports = bindings.filter((b) => b.name === acl.name).map((b) => b.where);
    lines.push(`${acl.standard ? 'Standard' : 'Extended'} IP access list ${acl.name}${ports.length ? `  (${ports.join(', ')})` : ''}`);
    acl.rules.forEach((rule, i) => lines.push(`    ${(i + 1) * 10} ${formatAclRule(rule, acl.standard)}${live ? ` (${live.hits[i] ?? 0} matches)` : ''}`));
    lines.push(`    (implicit deny${acl.standard ? ' any' : ' ip any any'}${live ? `, ${live.implicitDeny} matches` : ''})`);
  }
  const dangling = [...new Set(bindings.map((b) => b.name).filter((n) => !acls.some((a) => a.name === n)))];
  for (const name of dangling) lines.push(`% Access list ${name} is applied but does not exist (everything passes)`);
  return lines;
}

/** Name nach «in»: Anschlussname (eth0, port1) oder bei der Firewall auch die Zone (wan, lan, dmz, opt1). */
function ruleIface(device: Device) {
  return (name: string): number | null => {
    if (/^(vpn|tunnel|ipsec)$/i.test(name)) return TUNNEL_IFACE;
    if (device.type === 'firewall') {
      const zone = device.interfaces.find((i) => !i.sfpSlot && firewallZone(i.index).toLowerCase() === name.toLowerCase());
      if (zone) return zone.index;
    }
    const ref = parseIfaceName(device, name);
    // Physischer Port, VLAN-Subinterface (eth0.10) oder SVI als Eingang.
    return ref ? ifaceIdOf(ref) : null;
  };
}

function editFirewall(call: Call, change: (config: FirewallConfig) => FirewallConfig): Partial<CliOutput> {
  const current = call.device.firewall ?? { rules: [], defaultAction: 'allow' as const };
  return apply(setFirewall(call.env.topology, call.device.id, change(current)));
}

function firewallDefault(call: Call, word: string): Partial<CliOutput> {
  const action = word.toLowerCase();
  if (action !== 'allow' && action !== 'deny' && action !== 'permit') return ok(['% Expected allow or deny']);
  return editFirewall(call, (c) => ({ ...c, defaultAction: action === 'deny' ? 'deny' : 'allow' }));
}

function firewallRule(call: Call, text: string): Partial<CliOutput> {
  const tokens = tokenize(text);
  // Optional zuerst die Position, an der die Regel eingefügt wird (1 = zuoberst).
  const position = /^\d+$/.test(tokens[0] ?? '') ? Number(tokens.shift()) : null;
  const parsed = parseRule(tokens, ruleIface(call.device));
  if (!parsed.ok) return ok([parsed.error]);
  return editFirewall(call, (c) => {
    const at = position === null ? c.rules.length : Math.max(0, Math.min(c.rules.length, position - 1));
    return { ...c, rules: [...c.rules.slice(0, at), parsed.rule, ...c.rules.slice(at)] };
  });
}

function removeFirewallRule(call: Call, number: number): Partial<CliOutput> {
  const rules = call.device.firewall?.rules ?? [];
  if (!rules[number - 1]) return ok([`% No firewall rule ${number}`]);
  return editFirewall(call, (c) => ({ ...c, rules: c.rules.filter((_, i) => i !== number - 1) }));
}

function firewallIfaceName(device: Device) {
  return (index: number) => (index === TUNNEL_IFACE ? 'vpn' : device.type === 'firewall' ? `${cliIfaceName(device, index)} (${firewallZone(index)})` : cliIfaceName(device, index));
}

function showFirewall(device: Device, env: CliEnv): string[] {
  const fw = device.firewall;
  if (!fw) return ['Firewall: off (everything passes)'];
  const live = env.state?.firewall;
  const lines = [`Firewall: ${fw.stateful === false ? 'stateless' : 'stateful'}, default ${fw.defaultAction}`];
  const name = firewallIfaceName(device);
  lines.push(
    ...table(
      ['No', 'Action', 'Proto', 'Source', 'Destination', 'Port', 'In', ...(live ? ['Hits'] : [])],
      fw.rules.map((r, i) => [String(i + 1), r.action, r.protocol, r.src, r.dst, r.port !== undefined ? String(r.port) : '-', r.iface !== undefined ? name(r.iface) : 'any', ...(live ? [String(live.hits[i] ?? 0)] : [])]),
    ),
  );
  if (live) lines.push(`Default hits: ${live.defaultHits}  Blocked: ${live.blocked}  Connections: ${live.connections}`);
  return lines;
}

// --- Hilfen für Routingprotokolle ------------------------------------------------

function netOf(cidr: string): RoutedNetwork {
  const [network = '', prefix = '0'] = cidr.split('/');
  const ip = parseIp(network) ?? 0;
  const len = parseMask(prefix) ?? 0;
  return { network: formatIp(networkOf(ip, len)), mask: maskToText(len) };
}

function sameNet(n: RoutedNetwork, cidr: string): boolean {
  const other = netOf(cidr);
  return n.network === other.network && n.mask === other.mask;
}

/** Cisco-Wildcard (0.0.0.255) in Präfix umrechnen. */
function fromWildcard(ip: string, wildcard: string): string | null {
  const w = parseIp(wildcard);
  if (w === null) return null;
  const prefix = parseMask(formatIp(~w >>> 0));
  return prefix === null ? null : `${ip}/${prefix}`;
}

function routerMode(call: Call, mode: 'router-ospf' | 'router-rip' | 'router-bgp', asn?: number): Partial<CliOutput> {
  const { device, env, session } = call;
  const next = { ...session, mode };
  if (mode === 'router-ospf' && !device.ospf) return { ...apply(setOspf(env.topology, device.id, { networks: [] })), session: next };
  if (mode === 'router-rip' && !device.rip) return { ...apply(setRip(env.topology, device.id, { networks: [] })), session: next };
  if (mode === 'router-bgp') {
    if (device.bgp && device.bgp.asn !== asn) return ok([`% BGP is already running; AS is ${device.bgp.asn}`]);
    if (!device.bgp) {
      const result = apply(setBgp(env.topology, device.id, { asn: asn ?? 0, neighbors: [], networks: [] }));
      return result.topology ? { ...result, session: next } : result;
    }
  }
  return { session: next };
}

function routerMode6(call: Call, mode: 'router-ospf6' | 'router-ripng'): Partial<CliOutput> {
  const { device, env, session } = call;
  const next = { ...session, mode };
  if (mode === 'router-ospf6' && !device.ospf6) return { ...apply(setOspf6(env.topology, device.id, { interfaces: [] })), session: next };
  if (mode === 'router-ripng' && !device.ripng) return { ...apply(setRipng(env.topology, device.id, { interfaces: [] })), session: next };
  return { session: next };
}

function editOspf6(call: Call, change: (c: Ospf6Config) => Ospf6Config): Partial<CliOutput> {
  return apply(setOspf6(call.env.topology, call.device.id, change(call.device.ospf6 ?? { interfaces: [] })));
}

function editRipng(call: Call, change: (c: RipngConfig) => RipngConfig): Partial<CliOutput> {
  return apply(setRipng(call.env.topology, call.device.id, change(call.device.ripng ?? { interfaces: [] })));
}

/** Anschluss als Name (eth0, vlan10) oder schon als Kennung (aus dem Interface-Modus). */
function ifaceArg(device: Device, name: string | number): number | null {
  if (typeof name === 'number') return name;
  const ref = parseIfaceName(device, name);
  return ref ? ifaceIdOf(ref) : null;
}

function ospf6Interface(call: Call, name: string | number, area: number | null): Partial<CliOutput> {
  const id = ifaceArg(call.device, name);
  if (id === null) return ok(['% Unknown interface']);
  if (area !== null && (!Number.isInteger(area) || area < 0)) return ok(['% Invalid area']);
  return editOspf6(call, (c) => ({ ...c, interfaces: [...c.interfaces.filter((e) => e.iface !== id), ...(area === null ? [] : [{ iface: id, area }])] }));
}

function ripngInterface(call: Call, name: string, on: boolean): Partial<CliOutput> {
  const id = ifaceArg(call.device, name);
  if (id === null) return ok(['% Unknown interface']);
  return editRipng(call, (c) => ({ ...c, interfaces: on ? [...c.interfaces.filter((i) => i !== id), id] : c.interfaces.filter((i) => i !== id) }));
}

/** Im Interface-Modus: für jedes gewählte Interface (Ports, VLAN-Interfaces) nacheinander. */
function forLinks6Edit(call: Call, step: (call: Call, id: number) => Partial<CliOutput>): Partial<CliOutput> {
  let current = call;
  let changed = false;
  for (const id of call.session.targets ?? []) {
    const result = step(current, id);
    if (!result.topology) return result;
    changed = true;
    current = { ...current, env: { ...current.env, topology: result.topology }, device: getDevice(result.topology, call.device.id)! };
  }
  return changed ? { topology: current.env.topology } : {};
}

function passive6(call: Call, on: boolean, protocol: 'ospf6' | 'ripng'): Partial<CliOutput> {
  const id = ifaceArg(call.device, call.args[0]!);
  if (id === null) return ok(['% Unknown interface']);
  const update = <T extends { passive?: number[] }>(c: T): T => {
    const list = new Set(c.passive ?? []);
    if (on) list.add(id);
    else list.delete(id);
    return { ...c, passive: [...list] };
  };
  return protocol === 'ospf6' ? editOspf6(call, update) : editRipng(call, update);
}

/** IPv6: «ospf6» und «ripng» heissen im Modell «ospf» und «rip». */
function redistribute6(call: Call, protocol: 'ospf6' | 'ripng', on: boolean): Partial<CliOutput> {
  const word = call.args[0]!.toLowerCase();
  const source = ({ connected: 'connected', static: 'static', ospf6: 'ospf', ripng: 'rip' } as Record<string, RedistributeSource>)[word];
  if (!source || (protocol === 'ospf6' && source === 'ospf') || (protocol === 'ripng' && source === 'rip')) return ok([`% Use connected, static or ${protocol === 'ospf6' ? 'ripng' : 'ospf6'}`]);
  const update = <T extends { redistribute?: RedistributeSource[] }>(c: T): T => {
    const list = new Set(c.redistribute ?? []);
    if (on) list.add(source);
    else list.delete(source);
    return { ...c, redistribute: [...list] };
  };
  return protocol === 'ospf6' ? editOspf6(call, update) : editRipng(call, update);
}

function editOspf(call: Call, change: (c: OspfConfig) => OspfConfig): Partial<CliOutput> {
  return apply(setOspf(call.env.topology, call.device.id, change(call.device.ospf ?? { networks: [] })));
}

function editRip(call: Call, change: (c: RipConfig) => RipConfig): Partial<CliOutput> {
  return apply(setRip(call.env.topology, call.device.id, change(call.device.rip ?? { networks: [] })));
}

function editBgp(call: Call, change: (c: BgpConfig) => BgpConfig): Partial<CliOutput> {
  if (!call.device.bgp) return ok(['% BGP is not running']);
  return apply(setBgp(call.env.topology, call.device.id, change(call.device.bgp)));
}

function passive(call: Call, on: boolean, protocol: 'ospf' | 'rip'): Partial<CliOutput> {
  const ref = parseIfaceName(call.device, call.args[0]!);
  if (!ref) return ok(['% Unknown interface']);
  const id = ifaceIdOf(ref);
  const update = <T extends { passive?: number[] }>(c: T): T => {
    const list = new Set(c.passive ?? []);
    if (on) list.add(id);
    else list.delete(id);
    return { ...c, passive: [...list] };
  };
  return protocol === 'ospf' ? editOspf(call, update) : editRip(call, update);
}

function redistribute(call: Call, protocol: 'ospf' | 'rip' | 'bgp', on: boolean): Partial<CliOutput> {
  const source = call.args[0]!.toLowerCase() as RedistributeSource;
  if (!['connected', 'static', 'ospf', 'rip', 'bgp'].includes(source) || source === protocol) return ok(['% Use connected, static, ospf, rip or bgp']);
  const update = <T extends { redistribute?: RedistributeSource[] }>(c: T): T => {
    const list = new Set(c.redistribute ?? []);
    if (on) list.add(source);
    else list.delete(source);
    return { ...c, redistribute: [...list] };
  };
  if (protocol === 'ospf') return editOspf(call, update);
  if (protocol === 'rip') return editRip(call, update);
  return editBgp(call, update);
}

function splitCidr(cidr: string): [string, string] {
  const [ip = '', prefix = ''] = cidr.split('/');
  return [ip, prefix];
}

function enterInterface(call: Call, name: string): Partial<CliOutput> {
  const { device, env, session } = call;
  // «interface port-channel1» (auch po1): alle Ports des Channels auf einmal.
  const po = /^(?:port-channel|po)\s*(\d+)$/i.exec(name.trim());
  if (po && (device.type === 'switch' || device.type === 'l3switch')) return enterChannel(call, Number(po[1]));
  const ref = parseIfaceName(device, name);
  if (!ref) return ok([`% Unknown interface: ${name}`]);
  let topology: Topology | undefined;
  // Subinterfaces und SVIs entstehen beim ersten Aufruf, wie auf echten Geräten.
  if (ref.kind === 'sub' && !device.subinterfaces?.some((s) => s.parent === ref.port && s.vlan === ref.vlan)) {
    const created = setSubinterface(env.topology, device.id, ref.port, ref.vlan, '', '');
    if (!created.ok) return ok([errorLine(created.error)]);
    topology = created.value;
  }
  if (ref.kind === 'loopback' && !device.loopbacks?.some((l) => l.id === ref.id)) {
    const created = setLoopback(env.topology, device.id, ref.id, '', '');
    if (!created.ok) return ok([errorLine(created.error)]);
    topology = created.value;
  }
  if (ref.kind === 'svi' && !device.svis?.some((s) => s.vlan === ref.vlan)) {
    const created = setSvi(env.topology, device.id, ref.vlan, '', '');
    if (!created.ok) return ok([errorLine(created.error)]);
    topology = created.value;
  }
  return { session: { ...session, mode: 'if', targets: [ifaceIdOf(ref)] }, ...(topology ? { topology } : {}) };
}

/** Port-Channel: Befehle gelten für alle seine Ports (wie bei Cisco das logische Interface). */
function enterChannel(call: Call, channel: number): Partial<CliOutput> {
  const members = channelMembers(call.device, channel);
  if (!members.length) return ok([`% Port-channel ${channel} has no ports. Use "channel-group ${channel} mode active" on the ports first.`]);
  return { session: { ...call.session, mode: 'if', targets: members } };
}

/** «interface range port1-4» oder «port1-4,port7». */
function enterRange(call: Call, spec: string): Partial<CliOutput> {
  const targets: number[] = [];
  for (const part of spec.split(',')) {
    const m = /^(.*?)(\d+)(?:-(\d+))?$/.exec(part.trim());
    if (!m) return ok([`% Invalid range: ${part}`]);
    const [, prefix = 'port', fromText, toText] = m;
    const from = Number(fromText);
    const to = toText === undefined ? from : Number(toText);
    if (to < from) return ok([`% Invalid range: ${part}`]);
    for (let n = from; n <= to; n++) {
      const ref = parseIfaceName(call.device, `${prefix || 'port'}${n}`);
      if (ref?.kind !== 'port') return ok([`% Unknown interface: ${prefix}${n}`]);
      targets.push(ref.port);
    }
  }
  return { session: { ...call.session, mode: 'if', targets: [...new Set(targets)] } };
}

/** Nächster Hop: IP-Adresse oder Interface-Name. */
function addRoute(call: Call, prefixText: string, via: string, distance?: number): Partial<CliOutput> {
  const { device, env } = call;
  const [network, prefix] = splitCidr(prefixText);
  const ad = distance !== undefined && distance !== 1 ? { distance } : {};
  if (parseIp(via) !== null) return apply(addStaticRoute(env.topology, device.id, { network, mask: prefix, gateway: via, ...ad }));
  const ref = parseIfaceName(device, via);
  if (!ref) return ok([`% Invalid next hop: ${via}`]);
  return apply(addStaticRoute(env.topology, device.id, { network, mask: prefix, iface: ifaceIdOf(ref), ...ad }));
}

function addRoute6(call: Call, prefixText: string, via: string, ifaceName?: string): Partial<CliOutput> {
  const { device, env } = call;
  const iface = ifaceName ? parseIfaceName(device, ifaceName) : null;
  if (ifaceName && !iface) return ok([`% Invalid interface: ${ifaceName}`]);
  if (parseIp6(via) !== null) return apply(addStaticRoute6(env.topology, device.id, { network: prefixText, gateway: via, ...(iface ? { iface: ifaceIdOf(iface) } : {}) }));
  const ref = parseIfaceName(device, via);
  if (!ref) return ok([`% Invalid next hop: ${via}`]);
  return apply(addStaticRoute6(env.topology, device.id, { network: prefixText, iface: ifaceIdOf(ref) }));
}

function removeRoute6(call: Call, prefixText: string): Partial<CliOutput> {
  const { device, env } = call;
  const c = parseCidr6(prefixText);
  const index = c ? (device.routes6 ?? []).findIndex((r) => r.network === formatCidr6(c.address, c.prefix)) : -1;
  if (index < 0) return ok(['% No such route']);
  return apply(removeStaticRoute6(env.topology, device.id, index));
}

function showIpv6Route(device: Device, env: CliEnv): string[] {
  const routes = env.state?.ipv6?.routes6;
  if (!routes) return [env.topology.ipMode === 'dual' || env.topology.ipMode === 'ipv6' ? '% IPv6 routes appear while the simulation runs' : '% IPv6 is off in this project (IP version: IPv4 only)'];
  const codes: Record<string, string> = { connected: 'C', static: 'S', default: 'S', auto: 'A', ospf: 'O', rip: 'R' };
  const lines = ['Codes: C - connected, S - static, O - OSPFv3, R - RIPng, A - automatic (leyoNET)', ''];
  for (const r of [...routes].sort((a, b) => (a.network < b.network ? -1 : a.network > b.network ? 1 : a.prefix - b.prefix))) {
    const net = `${formatIp6(r.network)}/${r.prefix}`;
    const name = cliIfaceName(device, r.iface);
    lines.push(r.via === null ? `C>* ${net} is directly connected, ${name}` : `${codes[r.kind] ?? 'S'}>* ${net} [${r.distance ?? 1}/${r.metric ?? 0}] via ${formatIp6(r.via)}, ${name}`);
  }
  if (routes.length === 0) lines.push('(no routes)');
  return lines;
}

function showIpv6Neighbors(device: Device, env: CliEnv): string[] {
  const neighbors = env.state?.ipv6?.neighbors;
  if (!neighbors) return ['% The neighbour cache is only available while the simulation runs'];
  if (neighbors.length === 0) return ['(no IPv6 neighbours)'];
  return table(['IPv6 Address', 'Hardware Addr', 'Interface', 'Router'], neighbors.map((n) => [n.ip, n.mac.toLowerCase(), cliIfaceName(device, n.iface), n.router ? 'yes' : '']));
}

function showIpv6Brief(device: Device, env: CliEnv): string[] {
  const live = env.state?.ipv6?.addresses;
  const rows = live
    ? live.map((a) => [cliIfaceName(device, a.iface), `${a.address}/${a.prefix}`, a.origin])
    : ipv6Links(device)
        .filter((i) => i.ipv6)
        .map((i) => [cliIfaceName(device, i.index), i.ipv6!, 'manual']);
  if (rows.length === 0) return ['(no IPv6 addresses)'];
  return table(['Interface', 'IPv6-Address', 'Origin'], rows);
}

function removeRoute(call: Call, prefixText: string, via?: string): Partial<CliOutput> {
  const { device, env } = call;
  const [network, prefixRaw] = splitCidr(prefixText);
  const prefix = parseMask(prefixRaw);
  // Mit Ziel (Gateway oder Anschluss) genau diese Route, sonst die erste zum Netz (Reserve-Routen haben dasselbe Netz).
  const ref = via !== undefined && parseIp(via) === null ? parseIfaceName(device, via) : null;
  const sameVia = (r: StaticRoute) => via === undefined || r.gateway === via || (ref !== null && r.iface === ifaceIdOf(ref));
  const index = (device.routes ?? []).findIndex((r) => r.network === network && parseMask(r.mask) === prefix && sameVia(r));
  if (index < 0) return ok(['% No such route']);
  return apply(removeStaticRoute(env.topology, device.id, index));
}

// --- Ausführen ------------------------------------------------------------------

const PARAM_PATTERN = /^<(\w+)>$/;

function paramOk(param: Param, token: string): boolean {
  switch (param) {
    case 'ip':
      return parseIp(token) !== null;
    case 'cidr':
      return /^\d+\.\d+\.\d+\.\d+\/\d{1,2}$/.test(token) && parseAddress(token) !== null;
    case 'ip6':
      return parseIp6(token) !== null;
    case 'cidr6':
      return token.includes('/') && parseCidr6(token) !== null;
    case 'mask':
      return parseMask(token) !== null;
    case 'vlan':
      return /^\d+$/.test(token) && Number(token) >= 1 && Number(token) <= 4094;
    case 'num':
      return /^\d+$/.test(token);
    default:
      return token.length > 0;
  }
}

interface Match {
  command: Command;
  args: string[];
  exact: number;
  keywords: string;
}

function available(device: Device, mode: CliMode): Command[] {
  return COMMANDS.filter((c) => c.modes.includes(mode) && (!c.types || c.types.includes(device.type)));
}

/** Passt `tokens` vollständig auf den Befehl? Sonst die Position des ersten Fehlers. */
function matchCommand(command: Command, tokens: string[], raw: string): { match?: Match; failedAt: number; incomplete: boolean } {
  const parts = command.syntax.split(' ');
  const args: string[] = [];
  const keywords: string[] = [];
  let exact = 0;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    const token = tokens[i];
    if (token === undefined) return { failedAt: i, incomplete: true };
    const param = PARAM_PATTERN.exec(part)?.[1] as Param | undefined;
    if (param === 'text') {
      // Rest der Zeile im Original (Gross-/Kleinschreibung, Leerzeichen bleiben).
      args.push(restOfLine(raw, i));
      return { match: { command, args, exact, keywords: keywords.join(' ') }, failedAt: -1, incomplete: false };
    }
    if (param) {
      if (!paramOk(param, token)) return { failedAt: i, incomplete: false };
      args.push(token);
      keywords.push(`<${param}>`);
      continue;
    }
    const lower = token.toLowerCase();
    if (!part.startsWith(lower)) return { failedAt: i, incomplete: false };
    if (part === lower) exact++;
    keywords.push(part);
  }
  if (tokens.length > parts.length) return { failedAt: parts.length, incomplete: false };
  return { match: { command, args, exact, keywords: keywords.join(' ') }, failedAt: -1, incomplete: false };
}

function restOfLine(raw: string, skip: number): string {
  let rest = raw.trim();
  for (let i = 0; i < skip; i++) rest = rest.replace(/^\S+\s*/, '');
  return rest;
}

/**
 * Anschlussname mit Leerzeichen wie «int eth 0» oder «no interface gi 0/1» zusammenfassen,
 * nur direkt nach dem Befehlswort «interface» (abgekürzt ab «in») am Anfang der Zeile, einmal,
 * ohne Rest der Zeile anzufassen (z.B. eine Beschreibung bleibt, wie sie ist).
 */
const IFACE_SPLIT = /^((?:no\s+|default\s+)?in(?:t(?:e(?:r(?:f(?:a(?:c(?:e)?)?)?)?)?)?)?\s+)(eth|ethernet|e|gigabitethernet|gi|g|fastethernet|fa|f|port|p|vlan|vl|loopback|lo|serial|se|sfp|te)\s+(\d+(?:\/\d+)*(?:\.\d+)?)(?=\s|$)/i;
function mergeIfaceName(line: string): string {
  return line.replace(IFACE_SPLIT, '$1$2$3');
}

function tokenize(line: string): string[] {
  return line.trim().split(/\s+/).filter(Boolean);
}

/** Spalte, an der das Token `index` beginnt (für das «^» unter dem Fehler). */
function columnOf(line: string, index: number): number {
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  let n = 0;
  while ((m = re.exec(line))) {
    if (n === index) return m.index;
    n++;
  }
  return line.length;
}

export function execute(session: CliSession, line: string, env: CliEnv): CliOutput {
  const device = getDevice(env.topology, session.device);
  if (!device) return { session, lines: ['% Device no longer exists'], close: true };

  if (session.awaiting === 'enable-password') {
    const { awaiting: _a, ...rest } = session;
    if (line === device.cli?.enableSecret) return { session: { ...rest, mode: 'enable' }, lines: [] };
    return { session: rest, lines: ['% Access denied'] };
  }

  // Kommentare: ganze Zeile mit «!» oder angehängt mit « ! …» (wie in Konfigurationsdateien).
  const trimmed = line.replace(/\s+!\s.*$/, '').trim();
  if (!trimmed || trimmed.startsWith('!')) return { session, lines: [] };
  if (trimmed.endsWith('?')) return { session, lines: help(device, session, trimmed.slice(0, -1), line.slice(0, line.lastIndexOf('?'))) };

  const merged = mergeIfaceName(trimmed);
  if (merged !== trimmed) return execute(session, merged, env);
  const tokens = tokenize(trimmed);
  // «do show …» im Konfigurationsmodus.
  if (CONFIG_ALL.includes(session.mode) && tokens[0]?.toLowerCase() === 'do' && tokens.length > 1) {
    const inner = execute({ ...session, mode: 'enable' }, trimmed.replace(/^\S+\s+/, ''), env);
    return { ...inner, session, close: false };
  }

  const candidates = available(device, session.mode);
  const results = candidates.map((c) => matchCommand(c, tokens, trimmed));
  const matches = results.flatMap((r) => (r.match ? [r.match] : []));
  // Wie bei Cisco: Ein globaler Befehl in einem Untermodus (z.B. «vlan 20» im VLAN-Modus,
  // «interface port2» im Interface-Modus) verlässt den Untermodus und wird global ausgeführt.
  if (matches.length === 0 && CONFIG_ALL.includes(session.mode) && session.mode !== 'config') {
    const global: CliSession = { device: session.device, mode: 'config', ...(session.remote ? { remote: true } : {}) };
    if (available(device, 'config').some((c) => matchCommand(c, tokens, trimmed).match)) return execute(global, line, env);
  }
  if (matches.length === 0) {
    const promptText = prompt(env.topology, session);
    if (results.some((r) => r.incomplete && r.failedAt === tokens.length)) return { session, lines: ['% Incomplete command.'] };
    const furthest = Math.max(0, ...results.map((r) => r.failedAt));
    const col = columnOf(trimmed, furthest);
    return { session, lines: [`${' '.repeat(promptText.length + col)}^`, "% Invalid input detected at '^' marker."] };
  }
  const best = Math.max(...matches.map((m) => m.exact));
  const top = matches.filter((m) => m.exact === best);
  const distinct = new Set(top.map((m) => m.keywords));
  if (distinct.size > 1) return { session, lines: [`% Ambiguous command: "${trimmed}"`] };
  const chosen = top[0]!;
  const out = chosen.command.run({ args: chosen.args, device, session, env });
  const result: Partial<CliOutput> = Array.isArray(out) ? { lines: out } : (out ?? {});
  return {
    session: result.session ?? session,
    lines: result.lines ?? [],
    ...(result.topology ? { topology: result.topology } : {}),
    ...(result.close ? { close: true } : {}),
    ...(result.action ? { action: result.action } : {}),
  };
}

/** Antwort auf «?»: mögliche nächste Wörter mit kurzer Erklärung. */
function help(device: Device, session: CliSession, before: string, raw: string): string[] {
  const endsWithSpace = /\s$/.test(raw) || raw.trim() === '';
  const tokens = tokenize(before);
  const partial = endsWithSpace ? '' : (tokens.pop() ?? '');
  const options = new Map<string, string>();
  const commands = available(device, session.mode);
  if (CONFIG_ALL.includes(session.mode) && tokens.length === 0) options.set('do', 'Run a show/exec command');
  for (const command of commands) {
    const parts = command.syntax.split(' ');
    if (tokens.length >= parts.length) {
      if (tokens.length === parts.length && endsWithSpace && matchCommand(command, tokens, before).match) options.set('<cr>', '');
      continue;
    }
    const prefix = matchCommand({ ...command, syntax: parts.slice(0, tokens.length).join(' ') || '' }, tokens, before);
    if (tokens.length > 0 && !prefix.match) continue;
    const next = parts[tokens.length]!;
    const isParam = PARAM_PATTERN.test(next);
    if (!isParam && !next.startsWith(partial.toLowerCase())) continue;
    const last = tokens.length === parts.length - 1;
    const text = isParam || last ? command.help : (KEYWORD_HELP[next] ?? command.help);
    if (!options.has(next)) options.set(next, text);
  }
  if (options.size === 0) return ['% Unrecognized command'];
  const width = Math.max(...[...options.keys()].map((k) => k.length)) + 2;
  return [...options.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `  ${k.padEnd(width)}${v}`);
}

/** Tab-Ergänzung des letzten Worts; null, wenn nicht eindeutig. */
export function complete(session: CliSession, line: string, env: CliEnv): string | null {
  const device = getDevice(env.topology, session.device);
  if (!device || /\s$/.test(line)) return null;
  const tokens = tokenize(line);
  const partial = tokens.pop();
  if (partial === undefined) return null;
  const words = new Set<string>();
  for (const command of available(device, session.mode)) {
    const parts = command.syntax.split(' ');
    if (tokens.length >= parts.length) continue;
    const head = { ...command, syntax: parts.slice(0, tokens.length).join(' ') };
    if (tokens.length > 0 && !matchCommand(head, tokens, line).match) continue;
    const next = parts[tokens.length]!;
    if (!PARAM_PATTERN.test(next) && next.startsWith(partial.toLowerCase())) words.add(next);
  }
  if (words.size !== 1) return null;
  const word = [...words][0]!;
  return line.slice(0, line.length - partial.length) + word + ' ';
}


// --- VPN, NTP, SNMP, TFTP -------------------------------------------------------

/** Wort für die Konfiguration: mit Leerzeichen oder Anführungszeichen in "…" (innen " als \"). */
function quoteWord(text: string): string {
  return /^[^\s"]+$/.test(text) ? text : `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/** Liest Wörter, auch in "…" mit Leerzeichen (\" und \\ innen erlaubt). */
export function splitQuoted(text: string): string[] | null {
  const words: string[] = [];
  const re = /\s*(?:"((?:[^"\\]|\\.)*)"|(\S+))/gy;
  let m: RegExpExecArray | null;
  let end = 0;
  while ((m = re.exec(text))) {
    if (m[0].trim() === '') break;
    words.push(m[1] !== undefined ? m[1].replace(/\\(.)/g, '$1') : m[2]!);
    end = re.lastIndex;
  }
  return text.slice(end).trim() === '' ? words : null;
}

const VPN_USAGE = '% Usage: crypto vpn <name> peer <ip> local <network/len> remote <network/len> key <pre-shared key>';

function cryptoVpn(call: Call, text: string): Partial<CliOutput> {
  const words = splitQuoted(text);
  if (!words || words.length !== 9) return ok([VPN_USAGE]);
  const [name, ...rest] = words as [string, ...string[]];
  const fields: Record<string, string> = {};
  for (let i = 0; i < rest.length; i += 2) fields[rest[i]!.toLowerCase()] = rest[i + 1]!;
  if (!fields.peer || !fields.local || !fields.remote || !fields.key) return ok([VPN_USAGE]);
  const tunnel = { name, peer: fields.peer, local: fields.local, remote: fields.remote, key: fields.key };
  // Gleicher Name: Tunnel ersetzen (wie das Ändern einer crypto map).
  let topology = call.env.topology;
  const index = call.device.vpn?.findIndex((v) => v.name === name) ?? -1;
  if (index >= 0) {
    const removed = removeVpnTunnel(topology, call.device.id, index);
    if (removed.ok) topology = removed.value;
  }
  return apply(addVpnTunnel(topology, call.device.id, tunnel));
}

function noCryptoVpn(call: Call, text: string): Partial<CliOutput> {
  const words = splitQuoted(text);
  const name = words?.[0];
  const index = call.device.vpn?.findIndex((v) => v.name === name) ?? -1;
  if (!name || index < 0) return ok([`% VPN tunnel ${name ?? ''} does not exist`]);
  return apply(removeVpnTunnel(call.env.topology, call.device.id, index));
}

function showCryptoSession(device: Device, env: CliEnv): string[] {
  const tunnels = device.vpn ?? [];
  if (!tunnels.length) return ['% No VPN tunnels configured (crypto vpn …)'];
  const states = env.state?.vpn ?? [];
  const lines = ['Crypto session current status', ''];
  tunnels.forEach((t, i) => {
    const state = states[i];
    const status = !state ? 'DOWN (simulation not running)' : state.status === 'up' ? 'UP-ACTIVE' : state.status === 'connecting' ? 'UP-NEGOTIATING' : state.status === 'failed' ? `DOWN (${state.error ?? 'failed'})` : 'DOWN';
    lines.push(`Tunnel: ${t.name}`, `  Peer ${t.peer} port 500`, `  Session status: ${status}`, `  IPSEC FLOW: permit ip ${t.local} ${t.remote}`);
    if (state) {
      lines.push(`        #pkts encaps: ${state.sent}, #pkts decaps: ${state.received}`);
      lines.push(`        local SPI: 0x${state.localSpi.toString(16).padStart(8, '0').toUpperCase()}${state.remoteSpi !== undefined ? `, remote SPI: 0x${state.remoteSpi.toString(16).padStart(8, '0').toUpperCase()}` : ''}`);
    }
    lines.push('');
  });
  return lines;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Uhrzeit wie auf Cisco-Geräten: «*07:03:12.345 UTC Mon Mar 2 2026»; «*» = nicht verlässlich (kein NTP). */
export function formatClock(ms: number, synchronized: boolean): string {
  const d = new Date(ms);
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${synchronized ? '' : '*'}${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}.${pad(d.getUTCMilliseconds(), 3)} UTC ${WEEKDAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()} ${d.getUTCFullYear()}`;
}

function showClock(env: CliEnv): string[] {
  const clock = env.state?.clock;
  if (!clock) return needsSim(env) ?? [];
  return [formatClock(clock.time, clock.synchronized)];
}

function showNtpStatus(device: Device, env: CliEnv): string[] {
  if (!device.ntp) return ['%NTP is not enabled (ntp server <ip>)'];
  const clock = env.state?.clock;
  if (!clock) return needsSim(env) ?? [];
  const ntp = clock.ntp;
  if (!clock.synchronized || !ntp) return ['Clock is unsynchronized, stratum 16, no reference clock', `Time server ${device.ntp}: ${ntp?.polls ? 'no valid answer yet' : 'not asked yet'}`];
  return [
    `Clock is synchronized, stratum ${clock.stratum}, reference is ${ntp.server}`,
    `clock offset is ${(ntp.offset ?? 0).toFixed(3)} msec, root delay is ${(ntp.delay ?? 0).toFixed(3)} msec`,
    `reference time is ${formatClock(clock.time, true)}`,
  ];
}

function showNtpAssociations(device: Device, env: CliEnv): string[] {
  if (!device.ntp) return ['%NTP is not enabled (ntp server <ip>)'];
  const ntp = env.state?.clock?.ntp;
  if (!ntp) return needsSim(env) ?? [];
  const when = ntp.lastAnswer === undefined ? '-' : String(Math.round(((env.now ?? 0) - ntp.lastAnswer) / 1000));
  const mark = ntp.status === 'synchronized' ? '*' : ' ';
  return [
    ...table(
      ['  address', 'ref clock', 'st', 'when', 'poll', 'reach', 'delay', 'offset'],
      [[`${mark}~${ntp.server}`, ntp.refId || '.INIT.', String(ntp.serverStratum ?? 16), when, '64', ntp.reach.toString(8), ntp.delay !== undefined ? ntp.delay.toFixed(1) : '0.0', ntp.offset !== undefined ? ntp.offset.toFixed(1) : '0.0']],
    ),
    ' * sys.peer (synchronized), ~ configured',
  ];
}

function snmpCommunity(call: Call, community: string): Partial<CliOutput> {
  return apply(setSnmp(call.env.topology, call.device.id, { ...(call.device.snmp ?? {}), community }));
}

function snmpChange(call: Call, change: { trapHost?: string; location?: string; contact?: string }, community?: string): Partial<CliOutput> {
  const current = call.device.snmp ?? (community ? { community } : null);
  if (!current) return ok(['% Enable the SNMP agent first: snmp-server community <name> ro']);
  const next = { ...current, ...change };
  for (const key of ['trapHost', 'location', 'contact'] as const) if (next[key] === '') delete next[key];
  return apply(setSnmp(call.env.topology, call.device.id, next));
}

function showSnmp(device: Device, env: CliEnv): string[] {
  const snmp = device.snmp;
  if (!snmp) return ['%SNMP agent not enabled (snmp-server community <name> ro)'];
  const lines = [`Chassis: ${device.name}`, `Contact: ${snmp.contact ?? ''}`, `Location: ${snmp.location ?? ''}`, `Community: ${snmp.community} (read only, SNMPv2c)`];
  const c = env.state?.snmpAgent;
  if (c) {
    lines.push(`${c.inPkts} SNMP packets input`, `    ${c.badCommunity} Bad SNMP community names`, `    ${c.getRequests} Get-request PDUs`, `    ${c.getNexts} Get-next PDUs`, `${c.outPkts} SNMP packets output`, `    ${c.traps} Trap PDUs`);
  }
  lines.push(snmp.trapHost ? `SNMP traps: to ${snmp.trapHost} (udp port 162)` : 'SNMP traps: none (snmp-server host <ip> version 2c <community>)');
  return lines;
}

function flowChange(call: Call, change: Partial<FlowExportConfig>): Partial<CliOutput> {
  const next: FlowExportConfig = { collector: '', protocol: 'ipfix', ...(call.device.flowExport ?? {}), ...change };
  if (!next.collector) return ok(['% Set a destination first: ip flow-export destination <ip>']);
  if (!next.activeTimeout) delete next.activeTimeout;
  if (!next.idleTimeout) delete next.idleTimeout;
  return apply(setFlowExport(call.env.topology, call.device.id, next));
}

function showFlowExporter(device: Device): string[] {
  const f = device.flowExport;
  if (!f) return ['Flow export: disabled (ip flow-export destination <ip>)'];
  return [
    'Flow exporter',
    `  Destination: ${f.collector} (udp ${FLOW_PORT[f.protocol]})`,
    `  Version: ${f.protocol === 'ipfix' ? 'IPFIX (RFC 7011)' : 'NetFlow v9 (RFC 3954)'}`,
    `  Active timeout: ${f.activeTimeout ?? FLOW_ACTIVE_TIMEOUT.default} s`,
    `  Idle timeout: ${f.idleTimeout ?? FLOW_IDLE_TIMEOUT.default} s`,
  ];
}

/** «tftp://10.0.0.5/R1-confg» → Server und Dateiname. */
export function parseTftpUrl(url: string): { server: string; file: string } | null {
  const m = /^tftp:\/\/([^/\s]+)\/([^/\s]+)$/i.exec(url);
  if (!m) return null;
  const ip = parseIp(m[1]!);
  if (ip === null || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(m[2]!)) return null;
  return { server: formatIp(ip), file: m[2]! };
}

const TFTP_USAGE = '% Use a TFTP URL: tftp://<server address>/<file name> (letters, digits, . - _)';

function tftpPut(call: Call, content: string, url: string): Partial<CliOutput> {
  const target = parseTftpUrl(url);
  if (!target) return ok([TFTP_USAGE]);
  return {
    lines: [`Address or name of remote host [${target.server}]? `, `Destination filename [${target.file}]? `],
    action: { kind: 'tftp', op: 'put', server: target.server, file: target.file, content },
  };
}

function tftpGet(call: Call, url: string, into: 'running' | 'startup'): Partial<CliOutput> {
  const source = parseTftpUrl(url);
  if (!source) return ok([TFTP_USAGE]);
  return {
    lines: [`Destination filename [${into}-config]? `, `Accessing ${url}...`],
    action: { kind: 'tftp', op: 'get', server: source.server, file: source.file, into },
  };
}

/**
 * Konfigurationstext Zeile für Zeile im Konfigurationsmodus ausführen und mit der laufenden
 * zusammenführen (wie «copy tftp: running-config» oder «copy startup-config running-config»).
 */
export function applyConfigText(topology: Topology, deviceId: string, text: string): { topology: Topology; errors: string[] } {
  const errors: string[] = [];
  let session: CliSession = { device: deviceId, mode: 'config' };
  let current = topology;
  for (const raw of text.split(/\r?\n/).slice(0, 5000)) {
    const line = raw.replace(/\s+$/, '');
    const word = line.trim().toLowerCase();
    if (!word || word.startsWith('!') || word === 'end' || word === 'enable' || /^conf(igure)?( t(erminal)?)?$/.test(word)) continue;
    const r = execute(session, line, { topology: current });
    if (r.topology) current = r.topology;
    if (r.lines.some((l) => l.startsWith('%'))) errors.push(`% Line "${line.trim().slice(0, 60)}": ${r.lines.find((l) => l.startsWith('%'))}`);
    session = r.close || r.session.mode === 'user' || r.session.mode === 'enable' ? { device: deviceId, mode: 'config' } : r.session;
    if (!getDevice(current, deviceId)) break;
  }
  return { topology: current, errors: errors.slice(0, 20) };
}

// --- WLAN-Controller und Access Point ---------------------------------------------

function wlcAddressCli(call: Call, ip: string, mask: string): Partial<CliOutput> {
  const { device, env, session } = call;
  if ((session.targets ?? []).some((id) => id !== 0)) return ok(['% Only eth0 carries the management address']);
  return apply(configureHost(env.topology, device.id, { ip, mask, gateway: ip ? (device.gateway ?? '') : '' }));
}

function wlcGatewayCli(call: Call, gateway: string): Partial<CliOutput> {
  const { device, env } = call;
  const port = device.interfaces[0];
  if (gateway && !port?.ip) return ok(['% Set the management address first (interface eth0, ip address)']);
  return apply(configureHost(env.topology, device.id, { ip: port?.ip ?? '', mask: port?.mask ?? '', gateway }));
}

function enterWlan(call: Call, id: number, name?: string, ssid?: string): Partial<CliOutput> {
  const { device, env, session } = call;
  const existing = device.wlc?.profiles.find((p) => p.id === id);
  const next: Partial<CliOutput> = { session: { ...session, mode: 'wlan', wlanId: id } };
  if (name === undefined) return existing ? next : ok([`% WLAN ${id} does not exist; create it with: wlan ${id} <profile> <ssid>`]);
  const profile: WlanProfile = existing ? { ...existing, name, ssid: ssid!.trim() } : { id, name, ssid: ssid!.trim(), vlan: 1, band: 'both' };
  const result = setWlanProfile(env.topology, device.id, profile);
  return result.ok ? { ...apply(result), ...next } : apply(result);
}

function wlanChange(call: Call, change: Partial<WlanProfile>): Partial<CliOutput> {
  const { device, env, session } = call;
  const existing = device.wlc?.profiles.find((p) => p.id === session.wlanId);
  if (!existing) return ok(['% WLAN no longer exists']);
  const next = { ...existing, ...change };
  for (const key of Object.keys(change) as (keyof WlanProfile)[]) if (change[key] === undefined) delete next[key];
  return apply(setWlanProfile(env.topology, device.id, next));
}

function enterApGroup(call: Call, name: string): Partial<CliOutput> {
  const { device, env, session } = call;
  const existing = device.wlc?.groups?.find((g) => g.name.toLowerCase() === name.toLowerCase());
  const next: Partial<CliOutput> = { session: { ...session, mode: 'apgroup', apGroup: existing?.name ?? name } };
  if (existing) return next;
  const result = setApGroup(env.topology, device.id, { name, profiles: [] });
  return result.ok ? { ...apply(result), ...next } : apply(result);
}

function apGroupWlan(call: Call, ref: string, add: boolean): Partial<CliOutput> {
  const { device, env, session } = call;
  const config = device.wlc;
  const group = config?.groups?.find((g) => g.name === session.apGroup);
  if (!group) return ok(['% AP group no longer exists']);
  const profile = config?.profiles.find((p) => p.name.toLowerCase() === ref.toLowerCase() || String(p.id) === ref);
  if (!profile) return ok([`% No WLAN "${ref}"`]);
  const profiles = add ? [...new Set([...group.profiles, profile.id])] : group.profiles.filter((id) => id !== profile.id);
  return apply(setApGroup(env.topology, device.id, { ...group, profiles }));
}

/** Betriebsart «verwaltet» mit geänderten Angaben (undefined entfernt eine Angabe). */
function apModeCli(call: Call, change: { controller?: string; ip?: string; mask?: string; gateway?: string }): Partial<CliOutput> {
  const { device, env } = call;
  const w = device.wlan;
  const current = { controller: w?.mode === 'managed' ? w.controller : undefined, ip: w?.mode === 'managed' ? w.ip : undefined, mask: w?.mode === 'managed' ? w.mask : undefined, gateway: w?.mode === 'managed' ? w.gateway : undefined };
  const next = { ...current, ...change };
  if (next.gateway && !next.ip) return ok(['% Set a fixed address first: capwap ap ip address <ip> <mask>']);
  return apply(setApMode(env.topology, device.id, { mode: 'managed', ...Object.fromEntries(Object.entries(next).filter(([, v]) => v)) }));
}

// --- Anzeigen ----------------------------------------------------------------

function showVersion(device: Device): string[] {
  return [
    'leyoNET – simulated network operating system',
    'Command syntax modelled on FRRouting (vtysh); not FRRouting software.',
    `Device: ${device.name} (${device.type}), ${device.interfaces.length} ports`,
  ];
}

const prefixText = (ip: number, prefix: number) => `${formatIp(networkOf(ip, prefix))}/${prefix}`;

const ROUTE_CODES: Record<Route['kind'], string> = { connected: 'C', static: 'S', default: 'S', ospf: 'O', rip: 'R', bgp: 'B', auto: 'A' };

/** Routingtabelle; in der Simulation inklusive dynamisch gelernter Routen. */
export function showIpRoute(device: Device, env?: CliEnv, vrf?: string): string[] {
  // VRF-Tabellen haben nur direkte und statische Routen; sie lassen sich ohne Simulation berechnen.
  const routes = vrf ? buildRoutes(device, vrf).routes : (env?.state?.routes ?? buildRoutes(device).routes);
  const lines = [...(vrf ? [`Routing Table: VRF ${vrf}`] : []), 'Codes: C - connected, S - static, O - OSPF, R - RIP, B - BGP, A - automatic (leyoNET)', '       > - selected route, * - FIB route', ''];
  const sorted = [...routes].sort((a, b) => (a.network >>> 0) - (b.network >>> 0) || a.prefix - b.prefix || (a.distance ?? 0) - (b.distance ?? 0));
  // Beste Route je Ziel; gleich gute Wege (ECMP) sind ebenfalls aktiv.
  const chosen = new Map<string, Route>();
  for (const r of sorted) {
    const net = `${formatIp(r.network)}/${r.prefix}`;
    const current = chosen.get(net);
    if (!current || betterRoute(r, current)) chosen.set(net, r);
  }
  for (const r of sorted) {
    const name = cliIfaceName(device, r.iface);
    const net = `${formatIp(r.network)}/${r.prefix}`;
    const winner = chosen.get(net)!;
    const best = r === winner || (equalCost(r, winner) && lookupRoutes(sorted.filter((x) => x.network === r.network && x.prefix === r.prefix), r.network).includes(r));
    const mark = best ? '>*' : '  ';
    if (r.kind === 'connected') lines.push(`C${mark} ${net} is directly connected, ${name}`);
    else {
      const metric = `[${r.distance ?? 1}/${r.metric ?? 0}]`;
      lines.push(`${ROUTE_CODES[r.kind]}${mark} ${net} ${metric} ${r.via !== null ? `via ${formatIp(r.via)}, ${name}` : `is directly connected, ${name}`}`);
    }
  }
  if (sorted.length === 0) lines.push('(no routes)');
  if (!env?.state && device.routingMode === 'auto') lines.push('', '% Automatic routing: routes appear while the simulation runs');
  else if (!env?.state && (device.ospf || device.rip || device.bgp)) lines.push('', '% Dynamic routes appear while the simulation runs');
  return lines;
}

function needsSim(env: CliEnv): string[] | null {
  return env.state ? null : ['% Only available while the simulation runs'];
}

function showOspfNeighbors(device: Device, env: CliEnv): string[] {
  if (!device.ospf) return ['% OSPF is not enabled ("router ospf")'];
  const ospf = env.state?.ospf;
  if (!ospf) return needsSim(env) ?? [];
  const now = env.now ?? 0;
  return table(
    ['Neighbor ID', 'State', 'Dead Time', 'Address', 'Interface'],
    ospf.neighbors.map((n) => [n.routerId, { init: 'Init', '2way': '2-Way', exchange: 'Exchange', full: 'Full' }[n.state], `${Math.max(0, Math.round((n.lastHello + 8000 - now) / 1000))}s`, n.ip, cliIfaceName(device, n.iface)]),
  );
}

function showOspf6Neighbors(device: Device, env: CliEnv): string[] {
  if (!device.ospf6) return ['% OSPFv3 is not enabled ("router ospf6")'];
  const ospf = env.state?.ospf6;
  if (!ospf) return needsSim(env) ?? [];
  const now = env.now ?? 0;
  return table(
    ['Neighbor ID', 'State', 'Dead Time', 'Address', 'Interface'],
    ospf.neighbors.map((n) => [n.routerId, { init: 'Init', '2way': '2-Way', exchange: 'Exchange', full: 'Full' }[n.state], `${Math.max(0, Math.round((n.lastHello + 8000 - now) / 1000))}s`, n.ip, cliIfaceName(device, n.iface)]),
  );
}

function showOspf6Database(device: Device, env: CliEnv): string[] {
  if (!device.ospf6) return ['% OSPFv3 is not enabled ("router ospf6")'];
  const ospf = env.state?.ospf6;
  if (!ospf) return needsSim(env) ?? [];
  const names = { router: 'Router', intraAreaPrefix: 'Intra-Prefix', external: 'AS-External' };
  return [`OSPFv3 Router with ID (${ospf.routerId})`, '', ...table(['Type', 'Adv Router', 'Seq#', 'Entries'], ospf.lsdb.map((l) => [names[l.type], l.advertisingRouter, `0x${(l.seq >>> 0).toString(16)}`, String(l.links)]))];
}

function showRipng(device: Device, env: CliEnv): string[] {
  if (!device.ripng) return ['% RIPng is not enabled ("router ripng")'];
  const routes = env.state?.ipv6?.routes6;
  if (!routes) return needsSim(env) ?? [];
  const own = routes.filter((r) => r.kind === 'rip');
  if (!own.length) return ['(no routes learned yet)'];
  return table(
    ['Network', 'Next Hop', 'Metric', 'Interface'],
    own.map((r) => [`${formatIp6(r.network)}/${r.prefix}`, r.via !== null ? formatIp6(r.via) : '::', String(r.metric ?? 0), cliIfaceName(device, r.iface)]),
  );
}

function showOspfDatabase(device: Device, env: CliEnv): string[] {
  if (!device.ospf) return ['% OSPF is not enabled ("router ospf")'];
  const ospf = env.state?.ospf;
  if (!ospf) return needsSim(env) ?? [];
  return [
    `OSPF Router with ID (${ospf.routerId})`,
    '',
    ...table(
      ['Type', 'Link ID', 'ADV Router', 'Seq#', 'Links'],
      ospf.lsdb.map((l) => [l.type === 'router' ? 'Router' : 'AS-External', l.advertisingRouter, l.advertisingRouter, `0x${(l.seq >>> 0).toString(16)}`, String(l.links)]),
    ),
  ];
}

function showBgpSummary(device: Device, env: CliEnv): string[] {
  if (!device.bgp) return ['% BGP is not running ("router bgp ASN")'];
  const peers = env.state?.bgp;
  if (!peers) return needsSim(env) ?? [];
  return [
    `BGP router identifier, local AS number ${device.bgp.asn}`,
    '',
    ...table(
      ['Neighbor', 'V', 'AS', 'State/PfxRcd'],
      peers.map((p) => [p.ip, '4', String(p.remoteAs), p.state === 'established' ? String(p.received) : { idle: 'Idle', connect: 'Connect', openSent: 'OpenSent', openConfirm: 'OpenConfirm', established: '' }[p.state]]),
    ),
  ];
}

function showBgpRoutes(device: Device, env: CliEnv): string[] {
  if (!device.bgp) return ['% BGP is not running ("router bgp ASN")'];
  return showProtocolRoutes(device, env, 'bgp');
}

function showProtocolRoutes(device: Device, env: CliEnv, kind: 'bgp' | 'rip'): string[] {
  if (kind === 'rip' && !device.rip) return ['% RIP is not enabled ("router rip")'];
  const routes = env.state?.routes;
  if (!routes) return needsSim(env) ?? [];
  const own = routes.filter((r) => r.kind === kind);
  if (!own.length) return ['(no routes learned yet)'];
  return table(
    ['Network', 'Next Hop', 'Metric', 'Interface'],
    own.map((r) => [`${formatIp(r.network)}/${r.prefix}`, r.via !== null ? formatIp(r.via) : '0.0.0.0', String(r.metric ?? 0), cliIfaceName(device, r.iface)]),
  );
}

function showProtocols(device: Device): string[] {
  const lines: string[] = [];
  if (device.ospf) lines.push(`Routing Protocol is "ospf"`, ...device.ospf.networks.map((n) => `  network ${n.network}/${parseMask(n.mask)} area ${n.area}`));
  if (device.rip) lines.push(`Routing Protocol is "rip" (version 2)`, ...device.rip.networks.map((n) => `  network ${n.network}/${parseMask(n.mask)}`));
  if (device.bgp) lines.push(`Routing Protocol is "bgp ${device.bgp.asn}"`, ...device.bgp.neighbors.map((n) => `  neighbor ${n.ip} remote-as ${n.remoteAs}`));
  if (device.ospf6) lines.push('Routing Protocol is "ospf6" (IPv6)', ...device.ospf6.interfaces.map((e) => `  interface ${cliIfaceName(device, e.iface)} area ${e.area}`));
  if (device.ripng) lines.push('Routing Protocol is "ripng" (IPv6)', ...device.ripng.interfaces.map((i) => `  network ${cliIfaceName(device, i)}`));
  return lines.length ? lines : ['(no dynamic routing protocol is running)'];
}

interface IfaceRow {
  id: number;
  name: string;
  address: string;
  status: string;
  protocol: string;
}

function ifaceRows(device: Device, env: CliEnv): IfaceRow[] {
  return logicalInterfaces(device).map((id) => {
    const ref = decodeIface(id);
    const port = ref.kind === 'svi' || ref.kind === 'loopback' ? undefined : device.interfaces[ref.port];
    const config =
      ref.kind === 'port'
        ? port
        : ref.kind === 'sub'
          ? device.subinterfaces?.find((s) => s.parent === ref.port && s.vlan === ref.vlan)
          : ref.kind === 'loopback'
            ? device.loopbacks?.find((l) => l.id === ref.id)
            : device.svis?.find((s) => s.vlan === ref.vlan);
    const prefix = config?.mask ? parseMask(config.mask) : null;
    const address = config?.ip && prefix !== null ? `${config.ip}/${prefix}` : 'unassigned';
    const down = port?.shutdown;
    const up = ref.kind === 'svi' || ref.kind === 'loopback' ? true : linkUpAt(env.topology, { device: device.id, iface: ref.port });
    return {
      id,
      name: cliIfaceName(device, id),
      address,
      status: down ? 'admin down' : up ? 'up' : 'down',
      protocol: down || !up ? 'down' : 'up',
    };
  });
}

function table(header: string[], rows: string[][]): string[] {
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? '').length)) + 2);
  const fmt = (cells: string[]) => cells.map((c, i) => (i === cells.length - 1 ? c : c.padEnd(widths[i]!))).join('').trimEnd();
  return [fmt(header), ...rows.map(fmt)];
}

export function showIpInterfaceBrief(device: Device, env: CliEnv): string[] {
  return table(
    ['Interface', 'IP-Address', 'Status', 'Protocol'],
    ifaceRows(device, env).map((r) => [r.name, r.address, r.status, r.protocol]),
  );
}

function showArp(device: Device, env: CliEnv): string[] {
  const arp = env.state?.arp;
  if (!arp) return ['% ARP table is only available while the simulation runs (action mode)'];
  if (arp.length === 0) return ['(ARP table is empty)'];
  return table(
    ['Address', 'Hardware Addr', 'Interface'],
    arp.map((e) => [e.ip, e.mac.toLowerCase(), cliIfaceName(device, e.iface)]),
  );
}

function showNat(env: CliEnv): string[] {
  const nat = env.state?.nat;
  if (!nat) return ['% NAT table is only available while the simulation runs (action mode)'];
  if (nat.length === 0) return ['(no active translations)'];
  return table(
    ['Pro', 'Inside local', 'Inside global', 'Type'],
    nat.map((e) => [e.protocol, `${e.inside}:${e.insidePort}`, `${e.outside}:${e.outsidePort}`, e.forwarded ? 'static' : 'dynamic']),
  );
}

function showMacTable(device: Device, env: CliEnv): string[] {
  const table_ = env.state?.macTable;
  if (!table_) return ['% MAC table is only available while the simulation runs (action mode)'];
  const rows = table_.map((e) => [String(e.vlan), e.mac.toLowerCase(), 'DYNAMIC', e.port === -1 ? `nve1 (${e.vtep ?? '?'})` : cliIfaceName(device, e.port)]);
  return [...table(['Vlan', 'Mac Address', 'Type', 'Ports'], rows), `Total Mac Addresses: ${rows.length}`];
}

/** Angelegte VLANs (Datenbank; bei älteren Dateien alle verwendeten). */
export function vlansOf(device: Device): number[] {
  return [1, ...(device.vlanDb ?? usedVlans(device))];
}

/** «10,20,30-35» → [10, 20, 30, …, 35]; null bei Fehlern. */
export function parseVlanList(text: string): number[] | null {
  const result: number[] = [];
  for (const part of text.split(',')) {
    const m = /^\s*(\d{1,4})(?:\s*-\s*(\d{1,4}))?\s*$/.exec(part);
    if (!m) return null;
    const from = Number(m[1]);
    const to = m[2] === undefined ? from : Number(m[2]);
    if (from < 1 || to > 4094 || to < from) return null;
    for (let v = from; v <= to; v++) result.push(v);
  }
  return [...new Set(result)].sort((a, b) => a - b);
}

/** «switchport trunk allowed vlan …»: Liste, add, remove, except, all, none. undefined = ungültig, null = alle. */
export function allowedVlans(spec: string, current: number[] | null): number[] | null | undefined {
  const [word = '', ...rest] = spec.trim().toLowerCase().split(/\s+/);
  const listText = rest.join('');
  if (word === 'all') return null;
  if (word === 'none') return [];
  const all = () => Array.from({ length: 4094 }, (_, i) => i + 1);
  if (word === 'add' || word === 'remove' || word === 'except') {
    const list = parseVlanList(listText);
    if (!list) return undefined;
    if (word === 'except') return all().filter((v) => !list.includes(v));
    const base = current ?? all();
    const next = word === 'add' ? [...new Set([...base, ...list])] : base.filter((v) => !list.includes(v));
    return next.length === 4094 ? null : next.sort((a, b) => a - b);
  }
  return parseVlanList([word, ...rest].join('')) ?? undefined;
}

/** Kurze Schreibweise einer VLAN-Liste: 10,20,30-35. */
export function formatVlanList(list: number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < list.length; ) {
    let j = i;
    while (j + 1 < list.length && list[j + 1] === list[j]! + 1) j++;
    parts.push(j > i ? `${list[i]}-${list[j]}` : String(list[i]));
    i = j + 1;
  }
  return parts.join(',') || 'none';
}

function showEtherchannel(device: Device, env: CliEnv): string[] {
  const channels = [...new Set(device.interfaces.flatMap((i) => (i.channel ? [i.channel] : [])))].sort((a, b) => a - b);
  if (!channels.length) return ['(no port-channels)'];
  const live = env.state?.channels;
  const flag = (port: number) => {
    const s = live?.flatMap((c) => c.ports).find((p) => p.port === port);
    if (!s) return 'D';
    return s.status === 'bundled' ? 'P' : s.status === 'suspended' ? 's' : 'D';
  };
  const rows = channels.map((channel) => {
    const members = channelMembers(device, channel);
    const mode = device.interfaces[members[0]!]?.channelMode ?? 'active';
    const up = members.some((m) => flag(m) === 'P');
    return [String(channel), `Po${channel}(${live ? (up ? 'SU' : 'SD') : '-'})`, mode === 'on' ? '-' : 'LACP', members.map((m) => `${cliIfaceName(device, m)}(${live ? flag(m) : mode})`).join(' ')];
  });
  return [
    'Flags:  D - down   P - bundled in port-channel   s - suspended',
    '        S - layer 2   U - in use',
    ...(live ? [] : ['(state only while the simulation runs; showing the configured mode)']),
    '',
    ...table(['Group', 'Port-channel', 'Protocol', 'Ports'], rows),
  ];
}

function clearVxlan(t: Topology, id: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return { ok: false, error: { code: 'unknownDevice' } };
  return { ok: true, value: { ...t, devices: t.devices.map((d) => (d.id === id ? (({ vxlan: _x, ...rest }) => rest)(d) : d)) } };
}

function showNveVni(device: Device): string[] {
  const x = device.vxlan;
  if (!x?.vnis.length) return ['(no VNIs; "vn-segment" in a VLAN and "member vni" under "interface nve1")'];
  const source = x.source !== undefined ? cliIfaceName(device, x.source) : '(no source-interface)';
  return [`Interface nve1, source ${source}`, '', ...table(['VNI', 'VLAN', 'Peers (ingress replication)'], x.vnis.map((v) => [String(v.vni), v.vlan !== undefined ? String(v.vlan) : '-', v.peers.join(', ') || '-']))];
}

function showNvePeers(device: Device, env: CliEnv): string[] {
  const peers = [...new Set((device.vxlan?.vnis ?? []).flatMap((v) => v.peers))];
  if (!peers.length) return ['(no VTEP peers)'];
  const macs = env.state?.macTable?.filter((e) => e.port === -1) ?? [];
  return table(['Peer', 'VNIs', 'Learned MACs'], peers.map((p) => [p, (device.vxlan?.vnis ?? []).filter((v) => v.peers.includes(p)).map((v) => v.vni).join(', '), env.state ? String(macs.filter((m) => m.vtep === p).length) : '-']));
}

function showTrunks(device: Device, env: CliEnv): string[] {
  const trunks = device.interfaces.filter((p) => p.trunk);
  if (!trunks.length) return ['(no trunk ports)'];
  const rows = trunks.map((p) => {
    const up = linkUpAt(env.topology, { device: device.id, iface: p.index });
    const allowed = p.allowedVlans ? formatVlanList(p.allowedVlans) : '1-4094';
    const active = vlansOf(device).filter((v) => trunkAllows(p, v));
    return [cliIfaceName(device, p.index), up && !p.shutdown ? 'trunking' : 'not-connected', String(p.nativeVlan ?? 1), allowed, formatVlanList(active)];
  });
  return table(['Port', 'Status', 'Native', 'Allowed', 'Allowed and active'], rows);
}

function vlanName(device: Device, vlan: number): string {
  return device.vlanNames?.find((v) => v.vlan === vlan)?.name ?? (vlan === 1 ? 'default' : `VLAN${String(vlan).padStart(4, '0')}`);
}

function showVlanBrief(device: Device): string[] {
  const rows = vlansOf(device).map((vlan) => [
    String(vlan),
    vlanName(device, vlan),
    'active',
    device.interfaces
      .filter((p) => !p.trunk && (p.vlan ?? 1) === vlan)
      .map((p) => cliIfaceName(device, p.index))
      .join(', '),
  ]);
  // Ports in einem VLAN, das nicht angelegt ist, sind inaktiv.
  const missing = [...new Set(device.interfaces.filter((p) => !p.trunk && !vlanExists(device, p.vlan ?? 1)).map((p) => p.vlan!))];
  const lines = table(['VLAN', 'Name', 'Status', 'Ports'], rows);
  for (const v of missing) {
    const ports = device.interfaces.filter((p) => !p.trunk && p.vlan === v).map((p) => cliIfaceName(device, p.index));
    lines.push(`% VLAN ${v} does not exist: ${ports.join(', ')} inactive`);
  }
  const trunks = device.interfaces.filter((p) => p.trunk).map((p) => cliIfaceName(device, p.index));
  if (trunks.length) lines.push('', `Trunk ports: ${trunks.join(', ')} (show interfaces trunk)`);
  return lines;
}

function showInterfacesStatus(device: Device, env: CliEnv): string[] {
  const rows = device.interfaces.map((p) => {
    const up = linkUpAt(env.topology, { device: device.id, iface: p.index });
    const status = p.shutdown ? 'disabled' : up ? 'connected' : 'notconnect';
    return [cliIfaceName(device, p.index), p.description ?? '', status, p.trunk ? 'trunk' : String(p.vlan ?? 1)];
  });
  return table(['Port', 'Name', 'Status', 'Vlan'], rows);
}

/** VRRP (RFC 9568) im Interface-Modus, Schreibweise wie Cisco IOS («vrrp 1 ip 192.168.1.1»). */
function vrrpCommands(): Command[] {
  type Change = (group: VrrpGroup | undefined, iface: number, args: string[], device: Device) => VrrpGroup | null | TopologyError;
  const edit = (change: Change) => (call: Call) =>
    applyAll(
      call.env.topology,
      (call.session.targets ?? []).map((iface) => (t: Topology): Result<Topology> => {
        const device = getDevice(t, call.device.id)!;
        const vrid = Number(call.args[0]);
        const group = device.vrrp?.find((g) => g.iface === iface && g.vrid === vrid);
        const next = change(group, iface, call.args, device);
        if (next === null) return group ? removeVrrpGroup(t, device.id, iface, vrid) : { ok: true, value: t };
        if ('code' in next) return { ok: false, error: next };
        return setVrrpGroup(t, device.id, next);
      }),
    );
  const existing = (change: (g: VrrpGroup, args: string[], device: Device) => VrrpGroup | TopologyError): Change => (g, _iface, args, device) => (g ? change(g, args, device) : { code: 'unknownVrrp', params: { vrid: args[0]! } });
  return [
    { modes: ['if'], types: L3, syntax: 'vrrp <num> ip <ip>', help: 'VRRP group with this virtual gateway address (RFC 9568)', run: edit((g, iface, args) => ({ ...(g ?? { iface, vrid: Number(args[0]) }), ip: args[1]! })) },
    { modes: ['if'], types: L3, syntax: 'vrrp <num> priority <num>', help: 'VRRP priority 1-254 (default 100, higher = master)', run: edit(existing((g, args) => ({ ...g, priority: Number(args[1]) }))) },
    { modes: ['if'], types: L3, syntax: 'vrrp <num> preempt', help: 'Take over from a master with lower priority (default)', run: edit(existing(({ preempt: _p, ...g }) => g)) },
    { modes: ['if'], types: L3, syntax: 'no vrrp <num> preempt', help: 'Do not take over from a running master', run: edit(existing((g) => ({ ...g, preempt: false }))) },
    { modes: ['if'], types: L3, syntax: 'vrrp <num> accept-mode', help: 'Master also accepts packets to the virtual address (e.g. ping)', run: edit(existing((g) => ({ ...g, accept: true }))) },
    { modes: ['if'], types: L3, syntax: 'no vrrp <num> accept-mode', help: 'Packets to the virtual address are dropped (default, RFC 9568)', run: edit(existing(({ accept: _a, ...g }) => g)) },
    {
      modes: ['if'],
      types: L3,
      syntax: 'vrrp <num> track <word> decrement <num>',
      help: 'Lower the priority when this interface goes down',
      run: edit(
        existing((g, args, device) => {
          const ref = parseIfaceName(device, args[1]!);
          return ref ? { ...g, track: { iface: ifaceIdOf(ref), decrement: Number(args[2]) } } : { code: 'unknownInterface' };
        }),
      ),
    },
    { modes: ['if'], types: L3, syntax: 'no vrrp <num> track', help: 'No interface tracking', run: edit(existing(({ track: _t, ...g }) => g)) },
    { modes: ['if'], types: L3, syntax: 'no vrrp <num>', help: 'Remove the VRRP group', run: edit(() => null) },
    { modes: EXEC, types: L3, syntax: 'show vrrp brief', help: 'VRRP groups in short form', run: ({ device, env }) => ok(showVrrp(device, env, true)) },
    { modes: EXEC, types: L3, syntax: 'show vrrp', help: 'VRRP groups with state and master', run: ({ device, env }) => ok(showVrrp(device, env, false)) },
  ];
}

/** VRRP-Zeilen eines Interfaces für «show running-config». */
function vrrpConfig(device: Device, iface: number): string[] {
  return (device.vrrp ?? [])
    .filter((g) => g.iface === iface)
    .flatMap((g) => [
      ` vrrp ${g.vrid} ip ${g.ip}`,
      ...(g.priority !== undefined ? [` vrrp ${g.vrid} priority ${g.priority}`] : []),
      ...(g.preempt === false ? [` no vrrp ${g.vrid} preempt`] : []),
      ...(g.accept ? [` vrrp ${g.vrid} accept-mode`] : []),
      ...(g.track ? [` vrrp ${g.vrid} track ${cliIfaceName(device, g.track.iface)} decrement ${g.track.decrement}`] : []),
    ]);
}

function showVrrp(device: Device, env: CliEnv, brief: boolean): string[] {
  const groups = device.vrrp ?? [];
  if (!groups.length) return ['% No VRRP groups configured ("vrrp N ip A.B.C.D" in interface mode)'];
  const live = env.state?.vrrp;
  const stateOf = (g: VrrpGroup) => live?.find((l) => l.iface === g.iface && l.vrid === g.vrid);
  const name = (s?: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : 'Init');
  if (brief) {
    return table(
      ['Interface', 'Grp', 'Pri', 'Own', 'Pre', 'State', 'Master addr', 'Group addr'],
      groups.map((g) => {
        const l = stateOf(g);
        return [cliIfaceName(device, g.iface), String(g.vrid), String(l?.priority ?? g.priority ?? 100), l?.priority === 255 ? 'Y' : 'N', g.preempt === false ? 'N' : 'Y', name(l?.state), l?.master ?? '-', g.ip];
      }),
    );
  }
  const lines: string[] = [];
  for (const g of groups) {
    const l = stateOf(g);
    lines.push(
      `${cliIfaceName(device, g.iface)} - Group ${g.vrid} (VRRPv3, RFC 9568)`,
      `  State is ${name(l?.state)}`,
      `  Virtual IP address is ${g.ip}`,
      `  Virtual MAC address is ${vrrpMac(g.vrid).toLowerCase()}`,
      '  Advertisement interval is 1.000 sec',
      `  Preemption ${g.preempt === false ? 'disabled' : 'enabled'}, accept mode ${g.accept ? 'enabled' : 'disabled'}`,
      `  Priority is ${l?.priority ?? g.priority ?? 100}${g.track ? `, track ${cliIfaceName(device, g.track.iface)} decrement ${g.track.decrement}` : ''}`,
      `  Master Router is ${l?.master ?? 'unknown'}${l?.state === 'master' ? ' (local)' : ''}`,
      '',
    );
  }
  if (!live) lines.push('% State is only available while the simulation runs');
  return lines;
}

function showSpanningTree(device: Device, env: CliEnv): string[] {
  if (!device.stp) return ['Spanning tree is disabled. Enable it with "spanning-tree" in configuration mode.'];
  const stp = env.state?.stp;
  if (!stp) return ['% Spanning tree state is only available while the simulation runs (action mode)'];
  const isRoot = stp.rootId === stp.bridgeId;
  return [
    `Spanning tree enabled protocol ${stp.mode === 'rstp' ? 'rstp (IEEE 802.1Q, Rapid Spanning Tree)' : 'ieee (IEEE 802.1D)'}`,
    `Root ID     ${stp.rootId}${isRoot ? '  (this bridge is the root)' : ''}`,
    `Root cost   ${stp.rootCost}`,
    `Root port   ${stp.rootPort === null ? '-' : cliIfaceName(device, stp.rootPort)}`,
    `Bridge ID   ${stp.bridgeId}`,
    '',
    ...table(
      ['Interface', 'Role', 'State'],
      stp.ports.map((p) => [cliIfaceName(device, p.port), p.role, p.state]),
    ),
  ];
}

function showPowerInline(device: Device, env: CliEnv): string[] {
  const supply = poeReport(env.topology).supplies.get(device.id);
  if (!device.poe || !supply) return ['% This switch has no PoE (enable it in the device settings, tab PoE)'];
  const byPort = new Map(supply.ports.map((p) => [p.iface, p]));
  const name = (id: string) => env.topology.devices.find((d) => d.id === id)?.name ?? '';
  const rows = device.interfaces
    .filter((i) => !i.serial && !i.sfpSlot)
    .map((i) => {
      const p = byPort.get(i.index);
      const oper = i.poeOff ? 'off' : !p ? 'off' : p.reason ? 'faulty' : 'on';
      return [cliIfaceName(device, i.index), i.poeOff ? 'off' : 'auto', oper, p?.watts ? p.watts.toFixed(1) : '0.0', p ? name(p.device) : 'n/a', p ? String(p.poeClass) : 'n/a'];
    });
  const r = (n: number) => n.toFixed(1);
  return [
    `Type ${POE_STANDARDS[device.poe.standard].type} (IEEE ${POE_STANDARDS[device.poe.standard].legacy})`,
    `Available:${r(supply.budget)}(w)  Used:${r(supply.used)}(w)  Remaining:${r(supply.budget - supply.used)}(w)`,
    '',
    ...table(['Interface', 'Admin', 'Oper', 'Power(W)', 'Device', 'Class'], rows),
  ];
}

// --- Konfiguration speichern ------------------------------------------------------

/** Ist die laufende Konfiguration gespeichert (startup-config gleich running-config)? */
export function configSaved(device: Device): boolean {
  return device.startupConfig === runningConfig(device).join('\n');
}

function saveConfig(call: Call, ask = false): Partial<CliOutput> {
  const text = runningConfig(call.device).join('\n');
  return apply(setStartupConfig(call.env.topology, call.device.id, text), [...(ask ? ['Destination filename [startup-config]? '] : []), 'Building configuration...', '[OK]']);
}

// --- running-config ------------------------------------------------------------

export function runningConfig(device: Device): string[] {
  const lines = ['!', '! leyoNET – running configuration', '!', `hostname ${hostname(device)}`];
  const cli = device.cli;
  for (const u of cli?.users ?? []) lines.push(`username ${u.name} password ${u.password}`);
  if (cli?.enableSecret) lines.push(`enable secret ${cli.enableSecret}`);
  if (cli?.banner) lines.push(`banner motd ${cli.banner}`);
  if (device.type === 'l3switch') lines.push(device.ipRouting === false ? 'no ip routing' : 'ip routing');
  if (device.dnsForwarder) lines.push(`ip dns forwarder ${device.dnsForwarder}`);
  for (const v of device.vrfs ?? []) lines.push(`vrf definition ${v.name}`);
  if (device.type === 'switch' || device.type === 'l3switch') {
    if (device.stp) {
      lines.push('spanning-tree');
      if (device.stpMode === 'rstp') lines.push('spanning-tree mode rstp');
      if (device.stpPriority !== undefined) lines.push(`spanning-tree priority ${device.stpPriority}`);
    }
    for (const v of vlansOf(device).slice(1)) {
      const name = device.vlanNames?.find((n) => n.vlan === v)?.name;
      const vni = device.vxlan?.vnis.find((x) => x.vlan === v)?.vni;
      lines.push('!', `vlan ${v}`, ...(name ? [` name ${name}`] : []), ...(vni ? [` vn-segment ${vni}`] : []));
    }
    if (device.dhcpSnooping) lines.push('ip dhcp snooping');
    if (device.radius) lines.push(`radius-server host ${device.radius.server} key ${device.radius.secret}`);
    if (device.interfaces.some((i) => i.dot1x)) lines.push('dot1x system-auth-control');
  }
  for (const acl of device.acls ?? []) {
    // Nummerierte Listen wie bei Cisco als «access-list 10 …», benannte als Block.
    if (numberedAclKind(acl.name)) lines.push('!', ...acl.rules.map((r) => `access-list ${acl.name} ${formatAclRule(r, acl.standard)}`));
    else lines.push('!', `ip access-list ${acl.standard ? 'standard' : 'extended'} ${acl.name}`, ...acl.rules.map((r) => ` ${formatAclRule(r, acl.standard)}`));
  }
  if (device.syslog) lines.push(`logging host ${device.syslog}`);
  if (device.syslog && device.syslogTransport) lines.push(`logging transport ${device.syslogTransport}`);
  if (device.ntp) lines.push(`ntp server ${device.ntp}`);
  if (device.snmp) {
    lines.push(`snmp-server community ${device.snmp.community} ro`);
    if (device.snmp.location) lines.push(`snmp-server location ${device.snmp.location}`);
    if (device.snmp.contact) lines.push(`snmp-server contact ${device.snmp.contact}`);
    if (device.snmp.trapHost) lines.push('snmp-server enable traps', `snmp-server host ${device.snmp.trapHost} version 2c ${device.snmp.community}`);
  }
  if (device.flowExport) {
    lines.push(`ip flow-export destination ${device.flowExport.collector}`, `ip flow-export version ${device.flowExport.protocol === 'ipfix' ? 'ipfix' : '9'}`);
    if (device.flowExport.activeTimeout) lines.push(`ip flow-export active-timeout ${device.flowExport.activeTimeout}`);
    if (device.flowExport.idleTimeout) lines.push(`ip flow-export idle-timeout ${device.flowExport.idleTimeout}`);
  }
  if (device.vpn?.length && (device.type === 'router' || device.type === 'firewall')) {
    for (const v of device.vpn) lines.push(`crypto vpn ${quoteWord(v.name)} peer ${v.peer} local ${v.local} remote ${v.remote} key ${quoteWord(v.key)}`);
    lines.push('!');
  }
  for (const e of device.dhcpExcluded ?? []) lines.push(`ip dhcp excluded-address ${e.start}${e.end ? ` ${e.end}` : ''}`);
  for (const p of device.dhcpPools ?? []) {
    lines.push('!', `ip dhcp pool ${p.name}`);
    if (p.network && p.mask) lines.push(` network ${p.network} ${p.mask}`);
    if (p.gateway) lines.push(` default-router ${p.gateway}`);
    if (p.dns) lines.push(` dns-server ${p.dns}`);
    if (p.wlc) lines.push(` option 43 ip ${p.wlc}`);
    if (p.leaseTime !== undefined && p.leaseTime !== 86400) lines.push(` lease ${Math.floor(p.leaseTime / 86400)} ${Math.floor((p.leaseTime % 86400) / 3600)}`);
  }
  lines.push('!');
  if (device.type === 'accesspoint') lines.push(...apRunningConfig(device));
  // Access Point: nur die Kabelbuchse; die Funkplätze haben keine Einstellungen.
  for (const p of device.type === 'accesspoint' ? device.interfaces.slice(0, 1) : device.interfaces) {
    lines.push(`interface ${cliIfaceName(device, p.index)}`);
    if (p.description) lines.push(` description ${p.description}`);
    if (p.vrf) lines.push(` vrf forwarding ${p.vrf}`);
    if (usesPortNames(device)) {
      if (p.trunk) {
        lines.push(' switchport mode trunk');
        if (p.nativeVlan) lines.push(` switchport trunk native vlan ${p.nativeVlan}`);
        if (p.allowedVlans) lines.push(` switchport trunk allowed vlan ${formatVlanList(p.allowedVlans)}`);
      }
      else if (p.vlan && p.vlan !== 1) lines.push(' switchport mode access', ` switchport access vlan ${p.vlan}`);
      if (p.voiceVlan && !p.trunk) lines.push(` switchport voice vlan ${p.voiceVlan}`);
      if (p.channel) lines.push(` channel-group ${p.channel} mode ${p.channelMode ?? 'active'}`);
      if (p.aclIn) lines.push(` ip access-group ${p.aclIn} in`);
      if (p.dhcpTrusted) lines.push(' ip dhcp snooping trust');
      if (p.ipSourceGuard) lines.push(' ip verify source');
      if (p.bpduGuard) lines.push(' spanning-tree bpduguard enable');
      if (p.portSecurity) lines.push(' switchport port-security', ...(p.portSecurity > 1 ? [` switchport port-security maximum ${p.portSecurity}`] : []));
      if (p.dot1x) lines.push(' dot1x port-control auto');
    } else {
      if (p.dhcp) lines.push(' ip address dhcp');
      else if (p.ip && p.mask) lines.push(` ip address ${p.ip}/${parseMask(p.mask)}`);
      if (p.dhcpRelay) lines.push(` ip helper-address ${p.dhcpRelay}`);
      if (p.serial) lines.push(` encapsulation ${p.encapsulation ?? 'hdlc'}`);
      if (p.nat) lines.push(' ip nat outside');
      if (p.aclIn) lines.push(` ip access-group ${p.aclIn} in`);
      if (p.aclOut) lines.push(` ip access-group ${p.aclOut} out`);
      if (p.ospfCost) lines.push(` ip ospf cost ${p.ospfCost}`);
      if (p.ipv6) lines.push(` ipv6 address ${p.ipv6}`);
      if (p.dhcp6) lines.push(' ipv6 nd managed-config-flag');
      if (p.dns6) lines.push(` ipv6 nd ra dns server ${p.dns6}`);
      lines.push(...vrrpConfig(device, p.index));
    }
    if (p.duplex) lines.push(` duplex ${p.duplex}`);
    if (p.poeOff) lines.push(' power inline never');
    if (p.shutdown) lines.push(' shutdown');
    lines.push('!');
  }
  for (const s of device.subinterfaces ?? []) {
    lines.push(`interface eth${s.parent}.${s.vlan}`, ` encapsulation dot1q ${s.vlan}`);
    if (s.vrf) lines.push(` vrf forwarding ${s.vrf}`);
    if (s.ip && s.mask) lines.push(` ip address ${s.ip}/${parseMask(s.mask)}`);
    if (s.dhcpRelay) lines.push(` ip helper-address ${s.dhcpRelay}`);
    if (s.aclIn) lines.push(` ip access-group ${s.aclIn} in`);
    if (s.aclOut) lines.push(` ip access-group ${s.aclOut} out`);
    lines.push(...vrrpConfig(device, subifId(s.parent, s.vlan)));
    lines.push('!');
  }
  for (const l of device.loopbacks ?? []) {
    lines.push(`interface loopback${l.id}`);
    if (l.vrf) lines.push(` vrf forwarding ${l.vrf}`);
    if (l.ip && l.mask) lines.push(` ip address ${l.ip}/${parseMask(l.mask)}`);
    lines.push('!');
  }
  if (device.vxlan) {
    lines.push('interface nve1');
    if (device.vxlan.source !== undefined) lines.push(` source-interface ${cliIfaceName(device, device.vxlan.source)}`);
    for (const v of device.vxlan.vnis) for (const p of v.peers) lines.push(` member vni ${v.vni} peer-ip ${p}`);
    lines.push('!');
  }
  for (const s of device.svis ?? []) {
    lines.push(`interface vlan${s.vlan}`);
    if (s.vrf) lines.push(` vrf forwarding ${s.vrf}`);
    if (s.ip && s.mask) lines.push(` ip address ${s.ip}/${parseMask(s.mask)}`);
    if (s.dhcpRelay) lines.push(` ip helper-address ${s.dhcpRelay}`);
    if (s.aclIn) lines.push(` ip access-group ${s.aclIn} in`);
    if (s.aclOut) lines.push(` ip access-group ${s.aclOut} out`);
    if (s.ipv6) lines.push(` ipv6 address ${s.ipv6}`);
    if (s.dhcp6) lines.push(' ipv6 nd managed-config-flag');
    if (s.dns6) lines.push(` ipv6 nd ra dns server ${s.dns6}`);
    lines.push(...vrrpConfig(device, sviId(s.vlan)));
    lines.push('!');
  }
  if (device.type === 'switch') {
    const gw = device.routes?.find((r) => parseMask(r.mask) === 0)?.gateway;
    if (gw) lines.push(`ip default-gateway ${gw}`, '!');
  }
  if (device.type === 'wlc') lines.push(...wlcRunningConfig(device));
  for (const r of device.type === 'switch' ? [] : (device.routes ?? [])) {
    const prefix = parseMask(r.mask);
    const via = r.gateway ?? (r.iface !== undefined ? cliIfaceName(device, r.iface) : '');
    lines.push(`ip route ${r.network}/${prefix} ${via}${r.distance !== undefined && r.distance !== 1 ? ` ${r.distance}` : ''}`);
  }
  if (device.routes?.length) lines.push('!');
  for (const v of device.vrfs ?? []) {
    for (const r of v.routes ?? []) lines.push(`ip route vrf ${v.name} ${r.network}/${parseMask(r.mask)} ${r.gateway ?? (r.iface !== undefined ? cliIfaceName(device, r.iface) : '')}`);
  }
  for (const r of device.routes6 ?? []) {
    const via = [r.gateway, r.iface !== undefined ? cliIfaceName(device, r.iface) : undefined].filter(Boolean).join(' ');
    lines.push(`ipv6 route ${r.network} ${via}`);
  }
  if (device.routes6?.length) lines.push('!');
  // Nur 1:1-NAT hat eine Entsprechung in der Befehlszeile; reines SNAT/DNAT wird im Formular eingestellt.
  for (const r of device.staticNat ?? []) lines.push(r.kind ? `! ${r.kind.toUpperCase()} ${r.inside} <-> ${r.outside} (Formular)` : `ip nat inside source static ${r.inside} ${r.outside}`);
  if (device.staticNat?.length) lines.push('!');
  if (device.firewall && (device.type === 'router' || device.type === 'firewall')) {
    lines.push(`firewall default ${device.firewall.defaultAction}`);
    if (device.firewall.stateful === false) lines.push('no firewall stateful');
    const name = (index: number) => (index === TUNNEL_IFACE ? 'vpn' : cliIfaceName(device, index));
    lines.push(...device.firewall.rules.map((r) => `firewall rule ${formatFirewallRule(r, name)}`), '!');
  }
  const prefixOf = (n: RoutedNetwork) => `${n.network}/${parseMask(n.mask)}`;
  const common = (c: { passive?: number[]; defaultOriginate?: boolean; redistribute?: RedistributeSource[] }) => [
    ...(c.passive ?? []).map((i) => ` passive-interface ${cliIfaceName(device, i)}`),
    ...(c.defaultOriginate ? [' default-information originate'] : []),
    ...(c.redistribute ?? []).map((r) => ` redistribute ${r}`),
  ];
  if (device.ospf) {
    lines.push('router ospf');
    if (device.ospf.routerId) lines.push(` ospf router-id ${device.ospf.routerId}`);
    lines.push(...device.ospf.networks.map((n) => ` network ${prefixOf(n)} area ${n.area}`), ...common(device.ospf), '!');
  }
  if (device.rip) lines.push('router rip', ' version 2', ...device.rip.networks.map((n) => ` network ${prefixOf(n)}`), ...common(device.rip), '!');
  const six = (c: { passive?: number[]; defaultOriginate?: boolean; redistribute?: RedistributeSource[] }) =>
    common(c).map((l) => l.replace(/^ redistribute ospf$/, ' redistribute ospf6').replace(/^ redistribute rip$/, ' redistribute ripng'));
  if (device.ospf6) {
    lines.push('router ospf6');
    if (device.ospf6.routerId) lines.push(` ospf6 router-id ${device.ospf6.routerId}`);
    lines.push(...device.ospf6.interfaces.map((e) => ` interface ${cliIfaceName(device, e.iface)} area ${e.area}`), ...six(device.ospf6), '!');
  }
  if (device.ripng) lines.push('router ripng', ...device.ripng.interfaces.map((i) => ` network ${cliIfaceName(device, i)}`), ...six(device.ripng), '!');
  if (device.bgp) {
    lines.push(`router bgp ${device.bgp.asn}`);
    if (device.bgp.routerId) lines.push(` bgp router-id ${device.bgp.routerId}`);
    lines.push(...device.bgp.neighbors.map((n) => ` neighbor ${n.ip} remote-as ${n.remoteAs}`), ...device.bgp.networks.map((n) => ` network ${prefixOf(n)}`), ...common(device.bgp), '!');
  }
  lines.push('line vty', cli?.ssh ? ' transport input ssh' : ' transport input none');
  if (cli?.users?.length) lines.push(' login local');
  lines.push('!', 'end');
  return lines;
}

/** Netzinfo für Bereiche im Dokumentationsmodus: Netz, Broadcast, nutzbare Hosts. */
export function networkInfo(cidr: string): { network: string; broadcast: string; first: string; last: string; hosts: number; mask: string } | null {
  const parsed = parseAddress(cidr);
  if (!parsed) return null;
  const ip = parseIp(parsed.ip)!;
  const prefix = parseMask(parsed.mask)!;
  const net = networkOf(ip, prefix);
  const size = 2 ** (32 - prefix);
  const broadcast = (net + size - 1) >>> 0;
  const hosts = prefix >= 31 ? size : size - 2;
  return {
    network: prefixText(ip, prefix),
    broadcast: formatIp(broadcast),
    first: formatIp(prefix >= 31 ? net : net + 1),
    last: formatIp(prefix >= 31 ? broadcast : broadcast - 1),
    hosts,
    mask: maskToText(prefix),
  };
}
