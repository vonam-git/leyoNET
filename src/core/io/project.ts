import { ATTACK_KINDS, type AttackKind, type VrrpGroup, type LoadBalancerConfig, type FileShareConfig, type ReverseProxyConfig, type LbMethod, type WlcConfig, type WlanSecurity, type FlowProtocol, type AlertRule, type AlertOp, type AlertSeverity, type MonitorSession, type SlaProbe, type Certificate, type CaConfig } from '../model/types';
import { DEFAULT_PKI_DATE, isValidDate } from '../model/pki';
import { WLAN_SECURITY_MODES, checkWlanSecurity } from '../model/wlc';
import { MAX_RATE, MIN_RATE } from '../net/qos';
import { MAX_POE_BUDGET, POE_STANDARDS, canBePowered, canSupplyPoe } from '../model/poe';
import { DEVICE_SPECS, canAutoRoute, canHostServices, isDeviceType, isRouterLike, isSwitchType } from '../model/devices';
import { MAX_LOOPBACK, MAX_VRFS, VRF_NAME } from '../net/routing';
import { maskToText, parseIp, parseMask } from '../net/ipv4';
import { MAX_DHCP_EXCLUDED, MAX_DHCP_POOLS, canDhcpPool, checkDhcpPool, normalizePool } from '../net/dhcp';
import { MAC_PATTERN } from '../model/mac';
import { cleanPbx, checkContainerHost, checkSnmpAgent, checkSnmpManager, checkMetricsServer, checkFlowExport, canFlowExport, checkTelemetry, canTelemetry, canLldp, checkBackupJob, checkStoredFile, canManage, stripManaged, BACKUP_FIELDS, MAX_FILES, MAX_FILES_TOTAL, MAX_CABLE_LENGTH, MAX_MONITOR_SESSIONS, canSla, MAX_SLA_PROBES } from '../model/topology';
import { MAX_NAME_LENGTH, MAX_TITLE_LENGTH, MAX_WEB_FILE, PHONE_NUMBER, MAX_STARTUP_CONFIG, MAX_PORT_MACS, canInstall, isAttacker, canQos, canFirewall, canAccessList, checkStaticRoute6, deviceSeq, setVrrpGroup, setLoadBalancer, setApMode, setWlcConfig, validCodecs, validSipPassword, canProtect, setFileShare, setReverseProxy, canCa, MAX_ISSUED_CERTS, MAX_TRUSTED_CAS } from '../model/topology';
import type { Codec } from '../net/emodel';
import { ACL_NAME, MAX_ACLS, checkAccessList, checkFirewall, checkRemoteVpnServer, checkVpnClient, checkVpnTunnel, checkWireguardServer, checkWireguardClient, type AccessList, type FirewallConfig, type FirewallRule, type VpnTunnel, type VpnUser } from '../model/security';
import { MAX_GROUP_SIZE } from '../model/devices';
import { checkBgp, checkOspf, checkOspf6, checkRip, checkRipng, normalizeBgp, normalizeOspf, normalizeOspf6, normalizeRip, normalizeRipng } from '../net/dynamic';
import { logicalInterfaces, sviId, vrfOfIface } from '../net/routing';
import type {
  SdwanPolicy,
  Container,
  ContainerHostConfig,
  DhcpPool,
  PoeStandard,
  Cable,
  Device,
  DhcpServerConfig,
  DnsRecord,
  Endpoint,
  MailAccount,
  Mailbox,
  DocArea,
  Floor,
  NetInterface,
  RadiusUser,
  DirectoryUser,
  DirectoryServerConfig,
  DirectoryClientConfig,
  SfpModule,
  StaticRoute,
  SubInterface,
  TagColor,
  Topology,
  WebFile,
  Medium,
  ModemKind,
  RedistributeSource,
  RoutedNetwork,
  VlanDef,
} from '../model/types';
import { CHANNEL_MODES, DNS_TYPES, IP_MODES, MAX_CHANNEL, MAX_VNI, MEDIA, MODEM_KINDS, ROUTING_MODES, SFP_MODULES, type ChannelMode, type DnsType, type IpMode, type Svi, type RoutingMode } from '../model/types';
import { formatCidr6, formatIp6, isLinkLocal6, isMulticast6, parseCidr6, parseIp6 } from '../net/ipv6';
import { checkDnsRecord, isValidName, normalizeName, normalizeRecord } from '../net/dns';
import { normalizeMac } from '../model/mac';
import { isValidPath } from '../net/http';
import { checkMailAccount } from '../net/mail';
import { readTasks, type TaskSet } from '../tasks/tasks';

export const FORMAT_ID = 'netzwerk-simulator';
export const FORMAT_VERSION = 1;

export interface ProjectFile {
  meta: { format: typeof FORMAT_ID; version: number };
  topology: Topology;
  /** Geräteübergreifende Einstellungen; Gerätebezogenes liegt direkt beim Gerät. */
  configuration: Record<string, unknown>;
  /** Nur in Aufgabendateien: Lernziele mit automatischer Prüfung. */
  tasks?: TaskSet;
  /** Gespeicherte Zwischenstände (Snapshots), neueste zuletzt. */
  snapshots?: Snapshot[];
}

/** Zwischenstand der Topologie mit Namen und Zeitpunkt. */
export interface Snapshot {
  id: string;
  name: string;
  /** ISO-Zeitpunkt der Aufnahme. */
  created: string;
  /** Automatisch angelegt (z.B. beim Wechsel in den Simulation). */
  auto?: boolean;
  topology: Topology;
}

export const MAX_SNAPSHOTS = 50;

export type ParseErrorCode = 'invalidJson' | 'notAProject' | 'unsupportedVersion' | 'invalidStructure' | 'switchLoop';

export interface ParseError {
  code: ParseErrorCode;
  params?: Record<string, string | number>;
}

export type ParseResult = { ok: true; topology: Topology; tasks?: TaskSet; snapshots?: Snapshot[] } | { ok: false; error: ParseError };

export function serializeProject(topology: Topology, tasks?: TaskSet | null, snapshots?: Snapshot[] | null): string {
  const file: ProjectFile = {
    meta: { format: FORMAT_ID, version: FORMAT_VERSION },
    topology,
    configuration: {},
    ...(tasks ? { tasks } : {}),
    ...(snapshots?.length ? { snapshots } : {}),
  };
  return JSON.stringify(file, null, 2) + '\n';
}

/**
 * Liest eine Projektdatei und prüft sie vollständig. Übernommen werden nur
 * bekannte Felder, damit eine fremde oder beschädigte Datei keinen
 * inkonsistenten Zustand erzeugen kann.
 */
export function parseProject(text: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return failure('invalidJson');
  }
  if (!isObject(data) || !isObject(data.meta) || data.meta.format !== FORMAT_ID) return failure('notAProject');
  const version = data.meta.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return failure('invalidStructure', { path: 'meta.version' });
  }
  if (version > FORMAT_VERSION) return failure('unsupportedVersion', { version, supported: FORMAT_VERSION });
  let topology: Topology;
  let tasks: TaskSet | undefined;
  let snapshots: Snapshot[] | undefined;
  try {
    const current = migrate(data, version);
    topology = readTopology(current.topology);
    if (current.snapshots !== undefined) snapshots = readSnapshots(current.snapshots);
    if (current.tasks !== undefined) {
      tasks = readTasks(
        current.tasks,
        (path) => {
          throw new Invalid(path);
        },
        // Startnetze der Prüfungsvarianten: dieselbe Prüfung wie die Haupttopologie.
        (raw) => readTopology(raw),
      );
    }
  } catch (e) {
    if (e instanceof Invalid) return failure('invalidStructure', { path: e.path });
    throw e;
  }
  // Schleifen zwischen Switches ohne Spanning Tree sind erlaubt: Die Simulation zeigt dann den Broadcast-Sturm.
  return { ok: true, topology, ...(tasks ? { tasks } : {}), ...(snapshots?.length ? { snapshots } : {}) };
}

function readSnapshots(v: unknown): Snapshot[] {
  const ids = new Set<string>();
  return arr(v, 'snapshots')
    .slice(-MAX_SNAPSHOTS)
    .map((raw, i): Snapshot => {
      const path = `snapshots[${i}]`;
      const o = obj(raw, path);
      const id = text(o.id, `${path}.id`, 40);
      if (ids.has(id)) throw new Invalid(`${path}.id`);
      ids.add(id);
      const created = text(o.created, `${path}.created`, 40);
      if (Number.isNaN(Date.parse(created))) throw new Invalid(`${path}.created`);
      let topology: Topology;
      try {
        topology = readTopology(o.topology);
      } catch (e) {
        if (e instanceof Invalid) throw new Invalid(`${path}.${e.path}`);
        throw e;
      }
      return { id, name: text(o.name, `${path}.name`, 80), created, ...(o.auto === true ? { auto: true } : {}), topology };
    });
}

/** Liste von VLAN-Nummern 1–4094, ohne Doppelte, sortiert. */
function vlanList(v: unknown, path: string): number[] {
  const list = arr(v, path);
  if (list.length > 4094) throw new Invalid(path);
  const set = new Set(list.map((x, i) => int(x, `${path}[${i}]`)));
  for (const vlan of set) if (vlan < 1 || vlan > 4094) throw new Invalid(path);
  return [...set].sort((a, b) => a - b);
}

/** Hebt ältere Formatversionen schrittweise auf die aktuelle an. */
function migrate(data: Record<string, unknown>, _version: number): Record<string, unknown> {
  return data;
}

function failure(code: ParseErrorCode, params?: ParseError['params']): ParseResult {
  return { ok: false, error: { code, params } };
}

class Invalid extends Error {
  constructor(readonly path: string) {
    super(path);
  }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function obj(v: unknown, path: string): Record<string, unknown> {
  if (!isObject(v)) throw new Invalid(path);
  return v;
}

function arr(v: unknown, path: string): unknown[] {
  if (!Array.isArray(v)) throw new Invalid(path);
  return v;
}

function str(v: unknown, path: string): string {
  if (typeof v !== 'string') throw new Invalid(path);
  return v;
}

function num(v: unknown, path: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Invalid(path);
  return v;
}

function int(v: unknown, path: string): number {
  const n = num(v, path);
  if (!Number.isInteger(n)) throw new Invalid(path);
  return n;
}

export const TAG_COLORS: readonly TagColor[] = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'gray'];

function bool(v: unknown, path: string): boolean {
  if (typeof v !== 'boolean') throw new Invalid(path);
  return v;
}

/** Ein Zertifikat aus der Projektdatei prüfen (Namen ≤ 60 Zeichen, gültige Datumsangaben). */
function readCertificate(v: unknown, path: string): Certificate {
  const c = obj(v, path);
  const name = (field: string) => {
    const s = str(c[field], `${path}.${field}`).trim();
    if (!s || s.length > 60) throw new Invalid(`${path}.${field}`);
    return s;
  };
  const day = (field: string) => {
    const s = str(c[field], `${path}.${field}`);
    if (!isValidDate(s)) throw new Invalid(`${path}.${field}`);
    return s;
  };
  return {
    subject: name('subject'),
    issuer: name('issuer'),
    serial: name('serial'),
    notBefore: day('notBefore'),
    notAfter: day('notAfter'),
    ...(c.ca === true ? { ca: true as const } : {}),
    ...(c.ocsp !== undefined ? { ocsp: name('ocsp') } : {}),
  };
}

function color(v: unknown, path: string): TagColor {
  if (!(TAG_COLORS as readonly unknown[]).includes(v)) throw new Invalid(path);
  return v as TagColor;
}

function vlanNumber(v: unknown, path: string): number {
  const n = int(v, path);
  if (n < 1 || n > 4094) throw new Invalid(path);
  return n;
}

/** IPv6-Adresse ohne Präfix (Unicast), in Normalform nach RFC 5952. */
function ip6(v: unknown, path: string): string {
  const value = parseIp6(str(v, path));
  if (value === null || isMulticast6(value) || value === 0n) throw new Invalid(path);
  return formatIp6(value);
}

function text(v: unknown, path: string, max: number): string {
  const value = str(v, path);
  if (value.length > max) throw new Invalid(path);
  return value;
}

function readTopology(v: unknown): Topology {
  const t = obj(v, 'topology');

  const devices = repairDefaultNames(arr(t.devices, 'topology.devices').map((d, i) => readDevice(d, `topology.devices[${i}]`)));
  const ids = new Set<string>();
  const names = new Set<string>();
  devices.forEach((d, i) => {
    if (ids.has(d.id)) throw new Invalid(`topology.devices[${i}].id`);
    if (names.has(d.name.toLowerCase())) throw new Invalid(`topology.devices[${i}].name`);
    ids.add(d.id);
    names.add(d.name.toLowerCase());
  });

  const byId = new Map(devices.map((d) => [d.id, d]));
  const usedEndpoints = new Set<string>();
  const cableIds = new Set<string>();
  const cables = arr(t.cables, 'topology.cables').map((c, i): Cable => {
    const path = `topology.cables[${i}]`;
    const o = obj(c, path);
    const id = str(o.id, `${path}.id`);
    if (!/^c\d+$/.test(id) || cableIds.has(id)) throw new Invalid(`${path}.id`);
    cableIds.add(id);
    const a = readEndpoint(o.a, `${path}.a`, byId, usedEndpoints);
    const b = readEndpoint(o.b, `${path}.b`, byId, usedEndpoints);
    if (a.device === b.device) throw new Invalid(`${path}.b`);
    const cable: Cable = { id, a, b };
    if (o.loss !== undefined) {
      const loss = int(o.loss, `${path}.loss`);
      if (loss < 0 || loss > 100) throw new Invalid(`${path}.loss`);
      if (loss > 0) cable.loss = loss;
    }
    if (o.medium !== undefined) {
      if (!(MEDIA as readonly unknown[]).includes(o.medium)) throw new Invalid(`${path}.medium`);
      if (o.medium !== 'tp') cable.medium = o.medium as Medium;
    }
    if (o.length !== undefined) {
      const length = num(o.length, `${path}.length`);
      if (length < 0 || length > MAX_CABLE_LENGTH) throw new Invalid(`${path}.length`);
      if (length > 0) cable.length = Math.round(length);
    }
    return cable;
  });

  const areaIds = new Set<string>();
  const areas = t.areas === undefined ? [] : arr(t.areas, 'topology.areas').map((raw, i): DocArea => {
    const path = `topology.areas[${i}]`;
    const o = obj(raw, path);
    const id = str(o.id, `${path}.id`);
    if (!/^a\d+$/.test(id) || areaIds.has(id)) throw new Invalid(`${path}.id`);
    areaIds.add(id);
    if (o.kind !== undefined && o.kind !== 'rack' && o.kind !== 'note') throw new Invalid(`${path}.kind`);
    const area: DocArea = {
      id,
      ...(o.kind === 'rack' || o.kind === 'note' ? { kind: o.kind } : {}),
      title: text(o.title, `${path}.title`, 80),
      color: color(o.color, `${path}.color`),
      x: num(o.x, `${path}.x`),
      y: num(o.y, `${path}.y`),
      width: num(o.width, `${path}.width`),
      height: num(o.height, `${path}.height`),
    };
    if (area.width <= 0 || area.height <= 0) throw new Invalid(`${path}.width`);
    if (o.network !== undefined) area.network = text(o.network, `${path}.network`, 40).trim();
    if (o.vlan !== undefined) area.vlan = vlanNumber(o.vlan, `${path}.vlan`);
    if (o.note !== undefined) area.note = text(o.note, `${path}.note`, 4000);
    if (o.floor !== undefined) area.floor = int(o.floor, `${path}.floor`);
    if (o.public !== undefined && bool(o.public, `${path}.public`)) area.public = true;
    if (o.locked !== undefined && bool(o.locked, `${path}.locked`)) { if (area.kind !== 'rack') throw new Invalid(`${path}.locked`); area.locked = true; }
    return area;
  });
  const floors = t.floors === undefined ? [] : arr(t.floors, 'topology.floors').map((raw, i): Floor => ({
    name: text(obj(raw, `topology.floors[${i}]`).name, `topology.floors[${i}].name`, 40),
  }));

  const vlanIds = new Set<number>();
  const vlans = t.vlans === undefined ? [] : arr(t.vlans, 'topology.vlans').map((raw, i): VlanDef => {
    const path = `topology.vlans[${i}]`;
    const o = obj(raw, path);
    const id = vlanNumber(o.id, `${path}.id`);
    if (vlanIds.has(id)) throw new Invalid(`${path}.id`);
    vlanIds.add(id);
    return { id, color: color(o.color, `${path}.color`), ...(o.name !== undefined ? { name: text(o.name, `${path}.name`, 32) } : {}) };
  });

  const highest = Math.max(0, ...devices.map((d) => deviceSeq(d.id)), ...cables.map((c) => deviceSeq(c.id)));
  // Geräte verweisen nur auf vorhandene Racks.
  for (const [i, d] of devices.entries()) {
    if (d.rack && !areas.some((a) => a.id === d.rack && a.kind === 'rack')) throw new Invalid(`topology.devices[${i}].rack`);
  }
  const highestAll = Math.max(highest, ...areas.map((a) => deviceSeq(a.id)));
  const nextId = typeof t.nextId === 'number' && Number.isInteger(t.nextId) && t.nextId > highestAll ? t.nextId : highestAll + 1;
  if (t.ipMode !== undefined && !IP_MODES.includes(t.ipMode as IpMode)) throw new Invalid('topology.ipMode');
  const ipMode = t.ipMode as IpMode | undefined;
  if (t.pkiDate !== undefined && (typeof t.pkiDate !== 'string' || !isValidDate(t.pkiDate))) throw new Invalid('topology.pkiDate');
  const pkiDate = t.pkiDate !== undefined && t.pkiDate !== DEFAULT_PKI_DATE ? (t.pkiDate as string) : undefined;
  const title = t.title !== undefined ? text(t.title, 'topology.title', MAX_TITLE_LENGTH).trim() : '';
  return {
    ...(title ? { title } : {}),
    ...(ipMode && ipMode !== 'ipv4' ? { ipMode } : {}),
    ...(pkiDate ? { pkiDate } : {}),
    devices,
    cables,
    nextId,
    ...(areas.length ? { areas } : {}),
    ...(floors.length ? { floors } : {}),
    ...(vlans.length ? { vlans: vlans.sort((a, b) => a.id - b.id) } : {}),
  };
}

function readDevice(v: unknown, path: string): Device {
  const o = obj(v, path);
  const id = str(o.id, `${path}.id`);
  if (!/^d\d+$/.test(id)) throw new Invalid(`${path}.id`);
  if (!isDeviceType(o.type)) throw new Invalid(`${path}.type`);
  const type = o.type;
  const name = str(o.name, `${path}.name`).trim();
  if (!name || name.length > MAX_NAME_LENGTH) throw new Invalid(`${path}.name`);
  const pos = obj(o.position, `${path}.position`);
  const position = { x: num(pos.x, `${path}.position.x`), y: num(pos.y, `${path}.position.y`) };

  const spec = DEVICE_SPECS[type];
  const rawIfaces = arr(o.interfaces, `${path}.interfaces`);
  // Die Grenzen gelten für RJ45-Anschlüsse; dazu höchstens 8 SFP-Einschübe.
  const slotCount = rawIfaces.filter((raw) => isObject(raw) && raw.sfpSlot === true).length;
  const copperCount = rawIfaces.length - slotCount;
  if (copperCount < spec.minInterfaces || copperCount > spec.maxInterfaces || slotCount > 8) {
    throw new Invalid(`${path}.interfaces`);
  }
  const interfaces = rawIfaces.map((raw, i): NetInterface => {
    const p = `${path}.interfaces[${i}]`;
    const io = obj(raw, p);
    if (int(io.index, `${p}.index`) !== i) throw new Invalid(`${p}.index`);
    const mac = str(io.mac, `${p}.mac`).toUpperCase();
    if (!MAC_PATTERN.test(mac)) throw new Invalid(`${p}.mac`);
    const iface: NetInterface = { index: i, mac };
    if (io.ip !== undefined) iface.ip = ip(io.ip, `${p}.ip`);
    if (io.vrf !== undefined) {
      const name = str(io.vrf, `${p}.vrf`);
      if (!VRF_NAME.test(name)) throw new Invalid(`${p}.vrf`);
      iface.vrf = name;
    }
    if (io.mask !== undefined) {
      const prefix = parseMask(str(io.mask, `${p}.mask`));
      if (prefix === null) throw new Invalid(`${p}.mask`);
      iface.mask = maskToText(prefix);
    }
    if (io.dhcpRelay !== undefined) iface.dhcpRelay = ip(io.dhcpRelay, `${p}.dhcpRelay`);
    if (io.dhcp !== undefined && bool(io.dhcp, `${p}.dhcp`)) iface.dhcp = true;
    if (io.nat !== undefined) {
      if (typeof io.nat !== 'boolean') throw new Invalid(`${p}.nat`);
      if (io.nat) iface.nat = true;
    }
    if (io.vlan !== undefined) {
      const vlan = int(io.vlan, `${p}.vlan`);
      if (vlan < 1 || vlan > 4094) throw new Invalid(`${p}.vlan`);
      if (vlan !== 1) iface.vlan = vlan;
    }
    if (io.trunk !== undefined) {
      if (typeof io.trunk !== 'boolean') throw new Invalid(`${p}.trunk`);
      if (io.trunk) iface.trunk = true;
    }
    if (io.channel !== undefined) {
      const channel = int(io.channel, `${p}.channel`);
      if (channel < 1 || channel > MAX_CHANNEL) throw new Invalid(`${p}.channel`);
      iface.channel = channel;
    }
    if (io.channelMode !== undefined) {
      const mode = str(io.channelMode, `${p}.channelMode`) as ChannelMode;
      if (!CHANNEL_MODES.includes(mode) || iface.channel === undefined) throw new Invalid(`${p}.channelMode`);
      if (mode !== 'active') iface.channelMode = mode;
    }
    if (io.allowedVlans !== undefined) iface.allowedVlans = vlanList(io.allowedVlans, `${p}.allowedVlans`);
    if (io.voiceVlan !== undefined) {
      const vlan = int(io.voiceVlan, `${p}.voiceVlan`);
      if (vlan < 1 || vlan > 4094) throw new Invalid(`${p}.voiceVlan`);
      iface.voiceVlan = vlan;
    }
    if (io.nativeVlan !== undefined) {
      const vlan = int(io.nativeVlan, `${p}.nativeVlan`);
      if (vlan < 2 || vlan > 4094) throw new Invalid(`${p}.nativeVlan`);
      iface.nativeVlan = vlan;
    }
    for (const key of ['aclIn', 'aclOut'] as const) {
      if (io[key] === undefined) continue;
      const name = str(io[key], `${p}.${key}`);
      if (!ACL_NAME.test(name)) throw new Invalid(`${p}.${key}`);
      iface[key] = name;
    }
    if (io.dhcpTrusted !== undefined && bool(io.dhcpTrusted, `${p}.dhcpTrusted`)) iface.dhcpTrusted = true;
    if (io.ipSourceGuard !== undefined && bool(io.ipSourceGuard, `${p}.ipSourceGuard`)) iface.ipSourceGuard = true;
    if (io.bpduGuard !== undefined && bool(io.bpduGuard, `${p}.bpduGuard`)) iface.bpduGuard = true;
    if (io.portSecurity !== undefined) {
      const max = int(io.portSecurity, `${p}.portSecurity`);
      if (max < 1 || max > MAX_PORT_MACS) throw new Invalid(`${p}.portSecurity`);
      iface.portSecurity = max;
    }
    if (io.dot1x !== undefined && bool(io.dot1x, `${p}.dot1x`)) iface.dot1x = true;
    if (io.shutdown !== undefined && bool(io.shutdown, `${p}.shutdown`)) iface.shutdown = true;
    if (io.fault !== undefined) {
      if (io.fault !== 'crc' && io.fault !== 'duplex' && io.fault !== 'flap') throw new Invalid(`${p}.fault`);
      iface.fault = io.fault;
    }
    if (io.duplex !== undefined && io.duplex !== 'auto') {
      if (io.duplex !== 'full' && io.duplex !== 'half') throw new Invalid(`${p}.duplex`);
      iface.duplex = io.duplex;
    }
    if (io.poeOff !== undefined && bool(io.poeOff, `${p}.poeOff`)) iface.poeOff = true;
    if (io.rate !== undefined) {
      const rate = int(io.rate, `${p}.rate`);
      if (rate < MIN_RATE || rate > MAX_RATE) throw new Invalid(`${p}.rate`);
      iface.rate = rate;
    }
    if (io.color !== undefined) iface.color = color(io.color, `${p}.color`);
    if (io.description !== undefined) iface.description = text(io.description, `${p}.description`, 80);
    if (io.sfpSlot !== undefined && bool(io.sfpSlot, `${p}.sfpSlot`)) iface.sfpSlot = true;
    if (io.sfp !== undefined) {
      if (!iface.sfpSlot || !(SFP_MODULES as readonly unknown[]).includes(io.sfp)) throw new Invalid(`${p}.sfp`);
      iface.sfp = io.sfp as SfpModule;
    }
    if (io.serial !== undefined && bool(io.serial, `${p}.serial`)) {
      if (type !== 'router' || iface.sfpSlot) throw new Invalid(`${p}.serial`);
      iface.serial = true;
    }
    if (io.encapsulation !== undefined) {
      if (!iface.serial || (io.encapsulation !== 'hdlc' && io.encapsulation !== 'ppp')) throw new Invalid(`${p}.encapsulation`);
      if (io.encapsulation === 'ppp') iface.encapsulation = 'ppp';
    }
    if (io.ospfCost !== undefined) {
      const cost = int(io.ospfCost, `${p}.ospfCost`);
      if (cost < 1 || cost > 65535) throw new Invalid(`${p}.ospfCost`);
      if (cost !== 10) iface.ospfCost = cost;
    }
    if (io.cgnat !== undefined && bool(io.cgnat, `${p}.cgnat`)) {
      if (type !== 'internet') throw new Invalid(`${p}.cgnat`);
      iface.cgnat = true;
    }
    if (io.ipv6 !== undefined) {
      const c = parseCidr6(str(io.ipv6, `${p}.ipv6`));
      if (!c || isMulticast6(c.address) || isLinkLocal6(c.address) || c.address === 0n) throw new Invalid(`${p}.ipv6`);
      iface.ipv6 = formatCidr6(c.address, c.prefix);
    }
    if (io.dhcp6 !== undefined && bool(io.dhcp6, `${p}.dhcp6`)) iface.dhcp6 = true;
    if (io.dns6 !== undefined) iface.dns6 = ip6(io.dns6, `${p}.dns6`);
    if (io.pd6Pool !== undefined) {
      const c = parseCidr6(str(io.pd6Pool, `${p}.pd6Pool`));
      if (!c || isMulticast6(c.address) || isLinkLocal6(c.address) || c.address === 0n) throw new Invalid(`${p}.pd6Pool`);
      iface.pd6Pool = formatCidr6(c.address, c.prefix);
    }
    if (io.pd6Len !== undefined) {
      const n = int(io.pd6Len, `${p}.pd6Len`);
      if (n < 1 || n > 64) throw new Invalid(`${p}.pd6Len`);
      iface.pd6Len = n;
    }
    if (io.pd6Client !== undefined && bool(io.pd6Client, `${p}.pd6Client`)) iface.pd6Client = true;
    if (io.pd6Lan !== undefined && bool(io.pd6Lan, `${p}.pd6Lan`)) iface.pd6Lan = true;
    return iface;
  });

  const device: Device = { id, type, name, position, interfaces };
  if (o.color !== undefined) device.color = color(o.color, `${path}.color`);
  if (o.locked !== undefined) {
    if (o.locked !== true) throw new Invalid(`${path}.locked`);
    device.locked = true;
  }
  if (o.gateway !== undefined) device.gateway = ip(o.gateway, `${path}.gateway`);
  if (o.dns !== undefined) device.dns = ip(o.dns, `${path}.dns`);
  if (o.dnsForwarder !== undefined) device.dnsForwarder = ip(o.dnsForwarder, `${path}.dnsForwarder`);
  if (o.dhcp !== undefined) {
    if (typeof o.dhcp !== 'boolean') throw new Invalid(`${path}.dhcp`);
    if (o.dhcp) device.dhcp = true;
  }
  if (o.dhcpPools !== undefined) {
    if (!canDhcpPool(device.type)) throw new Invalid(`${path}.dhcpPools`);
    const list = arr(o.dhcpPools, `${path}.dhcpPools`);
    if (list.length > MAX_DHCP_POOLS) throw new Invalid(`${path}.dhcpPools`);
    const names = new Set<string>();
    device.dhcpPools = list.map((raw, i) => {
      const p = `${path}.dhcpPools[${i}]`;
      const po = obj(raw, p);
      const pool: DhcpPool = { name: str(po.name, `${p}.name`) };
      if (po.network !== undefined) pool.network = str(po.network, `${p}.network`);
      if (po.mask !== undefined) pool.mask = str(po.mask, `${p}.mask`);
      if (po.gateway !== undefined) pool.gateway = str(po.gateway, `${p}.gateway`);
      if (po.dns !== undefined) pool.dns = str(po.dns, `${p}.dns`);
      if (po.wlc !== undefined) pool.wlc = str(po.wlc, `${p}.wlc`);
      if (po.leaseTime !== undefined) pool.leaseTime = int(po.leaseTime, `${p}.leaseTime`);
      if (checkDhcpPool(pool) || names.has(pool.name) || (pool.network === undefined) !== (pool.mask === undefined)) throw new Invalid(p);
      names.add(pool.name);
      return normalizePool(pool);
    });
  }
  if (o.dhcpExcluded !== undefined) {
    if (!canDhcpPool(device.type)) throw new Invalid(`${path}.dhcpExcluded`);
    const list = arr(o.dhcpExcluded, `${path}.dhcpExcluded`);
    if (list.length > MAX_DHCP_EXCLUDED) throw new Invalid(`${path}.dhcpExcluded`);
    device.dhcpExcluded = list.map((raw, i) => {
      const p = `${path}.dhcpExcluded[${i}]`;
      const e = obj(raw, p);
      const start = ip(e.start, `${p}.start`);
      return { start, ...(e.end !== undefined ? { end: ip(e.end, `${p}.end`) } : {}) };
    });
  }
  if (o.dhcpServer !== undefined) {
    const p = `${path}.dhcpServer`;
    const s = obj(o.dhcpServer, p);
    const leaseTime = int(s.leaseTime, `${p}.leaseTime`);
    if (leaseTime < 1) throw new Invalid(`${p}.leaseTime`);
    const server: DhcpServerConfig = { start: ip(s.start, `${p}.start`), end: ip(s.end, `${p}.end`), leaseTime };
    if (s.gateway !== undefined) server.gateway = ip(s.gateway, `${p}.gateway`);
    if (s.dns !== undefined) server.dns = ip(s.dns, `${p}.dns`);
    if (s.wlc !== undefined) server.wlc = ip(s.wlc, `${p}.wlc`);
    if (s.scopes !== undefined) {
      server.scopes = arr(s.scopes, `${p}.scopes`).map((raw, i) => {
        const sp = `${p}.scopes[${i}]`;
        const sc = obj(raw, sp);
        const prefix = parseMask(str(sc.mask, `${sp}.mask`));
        if (prefix === null) throw new Invalid(`${sp}.mask`);
        return {
          start: ip(sc.start, `${sp}.start`),
          end: ip(sc.end, `${sp}.end`),
          mask: maskToText(prefix),
          ...(sc.gateway !== undefined ? { gateway: ip(sc.gateway, `${sp}.gateway`) } : {}),
          ...(sc.dns !== undefined ? { dns: ip(sc.dns, `${sp}.dns`) } : {}),
          ...(sc.wlc !== undefined ? { wlc: ip(sc.wlc, `${sp}.wlc`) } : {}),
        };
      });
    }
    if (s.reservations !== undefined) {
      server.reservations = arr(s.reservations, `${p}.reservations`).map((raw, i) => {
        const rp = `${p}.reservations[${i}]`;
        const r = obj(raw, rp);
        const mac = normalizeMac(str(r.mac, `${rp}.mac`));
        if (mac === null) throw new Invalid(`${rp}.mac`);
        return { mac, ip: ip(r.ip, `${rp}.ip`) };
      });
    }
    device.dhcpServer = server;
  }
  if (o.dnsServer !== undefined) {
    const p = `${path}.dnsServer`;
    const dns = obj(o.dnsServer, p);
    const records: DnsRecord[] = [];
    arr(dns.records, `${p}.records`).forEach((raw, i) => {
      const rp = `${p}.records[${i}]`;
      const r = obj(raw, rp);
      const type = r.type;
      if (typeof type !== 'string' || !(DNS_TYPES as readonly string[]).includes(type)) throw new Invalid(`${rp}.type`);
      const record: DnsRecord = {
        name: str(r.name, `${rp}.name`),
        type: type as DnsType,
        value: str(r.value, `${rp}.value`),
        ttl: int(r.ttl, `${rp}.ttl`),
        ...(r.priority !== undefined ? { priority: int(r.priority, `${rp}.priority`) } : {}),
      };
      // Dieselben Regeln wie beim Eintragen (Typen, Namen, CNAME allein am Namen).
      const issue = checkDnsRecord({ records }, record);
      if (issue) throw new Invalid(`${rp}.${issue.field}`);
      records.push(normalizeRecord(record));
    });
    device.dnsServer = { records };
    if (dns.forwarder !== undefined) {
      const forwarder = str(dns.forwarder, `${p}.forwarder`).trim();
      if (parseIp(forwarder) === null && parseIp6(forwarder) === null) throw new Invalid(`${p}.forwarder`);
      device.dnsServer.forwarder = forwarder;
    }
    if (dns.doh !== undefined && bool(dns.doh, `${p}.doh`)) device.dnsServer.doh = true;
    if (dns.dot !== undefined && bool(dns.dot, `${p}.dot`)) device.dnsServer.dot = true;
    if (dns.dns64 !== undefined && bool(dns.dns64, `${p}.dns64`)) device.dnsServer.dns64 = true;
  }
  for (const key of ['arpGuard', 'synCookies'] as const) {
    if (o[key] === undefined) continue;
    if (typeof o[key] !== 'boolean') throw new Invalid(`${path}.${key}`);
    if (o[key] && canInstall(device.type)) device[key] = true;
  }
  if (o.attack !== undefined) {
    const a = obj(o.attack, `${path}.attack`);
    if (!isAttacker({ type: device.type, ...(o.variant === 'attacker' ? { variant: 'attacker' } : {}) }) || !(ATTACK_KINDS as readonly unknown[]).includes(a.kind)) throw new Invalid(`${path}.attack`);
    const target = a.target === undefined ? '' : text(a.target, `${path}.attack.target`, 60);
    if (a.delay !== undefined && (!Number.isInteger(a.delay) || (a.delay as number) < 0 || (a.delay as number) > 600)) throw new Invalid(`${path}.attack.delay`);
    device.attack = { kind: a.kind as AttackKind, ...(target ? { target } : {}), ...(a.delay !== undefined ? { delay: a.delay as number } : {}) };
  }
  if (o.scanner !== undefined) {
    if (typeof o.scanner !== 'boolean') throw new Invalid(`${path}.scanner`);
    if (o.scanner && canInstall(device.type)) device.scanner = true;
  }
  if (o.webServer !== undefined) {
    const p = `${path}.webServer`;
    const files = arr(obj(o.webServer, p).files, `${p}.files`).map((raw, i): WebFile => {
      const fp = `${p}.files[${i}]`;
      const f = obj(raw, fp);
      const filePath = str(f.path, `${fp}.path`);
      if (!isValidPath(filePath)) throw new Invalid(`${fp}.path`);
      return { path: filePath, content: text(f.content, `${fp}.content`, MAX_WEB_FILE) };
    });
    device.webServer = { files };
  }
  if (o.containerHost !== undefined) {
    if (type !== 'server') throw new Invalid(`${path}.containerHost`);
    const cp = `${path}.containerHost`;
    const v = obj(o.containerHost, cp);
    const containers: Container[] = arr(v.containers, `${cp}.containers`).map((raw, i) => {
      const p2 = `${cp}.containers[${i}]`;
      const c = obj(raw, p2);
      const web = c.web === undefined ? undefined : arr(c.web, `${p2}.web`).map((raw2, j): WebFile => {
        const fp = `${p2}.web[${j}]`;
        const f = obj(raw2, fp);
        const filePath = str(f.path, `${fp}.path`);
        if (!isValidPath(filePath)) throw new Invalid(`${fp}.path`);
        return { path: filePath, content: text(f.content, `${fp}.content`, MAX_WEB_FILE) };
      });
      const publish = c.publish === undefined ? undefined : arr(c.publish, `${p2}.publish`).map((raw3, k) => {
        const pp = `${p2}.publish[${k}]`;
        const e = obj(raw3, pp);
        return { hostPort: int(e.hostPort, `${pp}.hostPort`), containerPort: int(e.containerPort, `${pp}.containerPort`) };
      });
      return {
        name: str(c.name, `${p2}.name`).slice(0, 40),
        ...(c.image !== undefined ? { image: str(c.image, `${p2}.image`).slice(0, 40) } : {}),
        ip: str(c.ip, `${p2}.ip`),
        ...(publish ? { publish } : {}),
        ...(web ? { web } : {}),
      };
    });
    const config: ContainerHostConfig = { subnet: str(v.subnet, `${cp}.subnet`), gateway: str(v.gateway, `${cp}.gateway`), containers };
    if (checkContainerHost(config) !== null) throw new Invalid(cp);
    device.containerHost = config;
  }
  if (o.stp !== undefined) {
    if (typeof o.stp !== 'boolean') throw new Invalid(`${path}.stp`);
    if (o.stp) device.stp = true;
  }
  if (o.dhcpSnooping !== undefined) {
    if (typeof o.dhcpSnooping !== 'boolean') throw new Invalid(`${path}.dhcpSnooping`);
    if (o.dhcpSnooping && isSwitchType(device.type)) device.dhcpSnooping = true;
  }
  if (o.syslog !== undefined) {
    const target = str(o.syslog, `${path}.syslog`).trim();
    if (parseIp(target) === null) throw new Invalid(`${path}.syslog`);
    device.syslog = target;
  }
  if (o.syslogTransport !== undefined) {
    if (o.syslogTransport !== 'tcp' && o.syslogTransport !== 'tls') throw new Invalid(`${path}.syslogTransport`);
    if (device.syslog) device.syslogTransport = o.syslogTransport;
  }
  if (o.syslogServer !== undefined) {
    if (typeof o.syslogServer !== 'boolean') throw new Invalid(`${path}.syslogServer`);
    if (o.syslogServer && canInstall(device.type)) device.syslogServer = true;
  }
  if (o.lldp !== undefined) {
    if (typeof o.lldp !== 'boolean') throw new Invalid(`${path}.lldp`);
    if (o.lldp && canLldp(device.type)) device.lldp = true;
  }
  if (o.monitors !== undefined) {
    if (!isSwitchType(device.type)) throw new Invalid(`${path}.monitors`);
    const has = (idx: number) => device.interfaces.some((f) => f.index === idx);
    const list = arr(o.monitors, `${path}.monitors`).map((raw, i): MonitorSession => {
      const m = obj(raw, `${path}.monitors[${i}]`);
      const sid = int(m.id, `${path}.monitors[${i}].id`);
      if (sid < 1 || sid > 66) throw new Invalid(`${path}.monitors[${i}].id`);
      const source = m.source === undefined ? undefined : int(m.source, `${path}.monitors[${i}].source`);
      const destination = m.destination === undefined ? undefined : int(m.destination, `${path}.monitors[${i}].destination`);
      if (source !== undefined && destination !== undefined && source === destination) throw new Invalid(`${path}.monitors[${i}].destination`);
      if ((source !== undefined && !has(source)) || (destination !== undefined && !has(destination))) throw new Invalid(`${path}.monitors[${i}]`);
      if (m.direction !== 'rx' && m.direction !== 'tx' && m.direction !== 'both') throw new Invalid(`${path}.monitors[${i}].direction`);
      return { id: sid, ...(source !== undefined ? { source } : {}), direction: m.direction, ...(destination !== undefined ? { destination } : {}) };
    });
    if (list.length) device.monitors = list.slice(0, MAX_MONITOR_SESSIONS);
  }
  if (o.slaProbes !== undefined) {
    if (!canSla(device.type)) throw new Invalid(`${path}.slaProbes`);
    const probes = arr(o.slaProbes, `${path}.slaProbes`).map((raw, i): SlaProbe => {
      const p = obj(raw, `${path}.slaProbes[${i}]`);
      const pid = int(p.id, `${path}.slaProbes[${i}].id`);
      if (pid < 1) throw new Invalid(`${path}.slaProbes[${i}].id`);
      const target = text(p.target, `${path}.slaProbes[${i}].target`, 45);
      if (parseIp(target) === null) throw new Invalid(`${path}.slaProbes[${i}].target`);
      const interval = int(p.interval, `${path}.slaProbes[${i}].interval`);
      if (interval < 1 || interval > 300) throw new Invalid(`${path}.slaProbes[${i}].interval`);
      return { id: pid, target, interval };
    });
    if (probes.length) device.slaProbes = probes.slice(0, MAX_SLA_PROBES);
  }
  readOperations(o, device, path);
  if (o.stpMode !== undefined) {
    if (o.stpMode !== 'rstp' && o.stpMode !== 'stp') throw new Invalid(`${path}.stpMode`);
    if (o.stpMode === 'rstp' && isSwitchType(device.type)) device.stpMode = 'rstp';
  }
  if (o.stpPriority !== undefined) {
    const priority = int(o.stpPriority, `${path}.stpPriority`);
    if (priority < 0 || priority > 61440) throw new Invalid(`${path}.stpPriority`);
    device.stpPriority = priority;
  }
  if (o.poe !== undefined) {
    const poe = obj(o.poe, `${path}.poe`);
    if (!canSupplyPoe(device.type) || typeof poe.standard !== 'string' || !(poe.standard in POE_STANDARDS)) throw new Invalid(`${path}.poe`);
    const budget = num(poe.budget, `${path}.poe.budget`);
    if (budget <= 0 || budget > MAX_POE_BUDGET) throw new Invalid(`${path}.poe.budget`);
    device.poe = { standard: poe.standard as PoeStandard, budget };
  }
  if (o.power !== undefined) {
    if (!canBePowered(device.type) || (o.power !== 'poe' && o.power !== 'local')) throw new Invalid(`${path}.power`);
    device.power = o.power;
  }
  if (o.poeClass !== undefined) {
    const poeClass = int(o.poeClass, `${path}.poeClass`);
    if (!canBePowered(device.type) || poeClass < 0 || poeClass > 8) throw new Invalid(`${path}.poeClass`);
    device.poeClass = poeClass;
  }
  if (o.startupConfig !== undefined) {
    if (typeof o.startupConfig !== 'string' || o.startupConfig.length > MAX_STARTUP_CONFIG) throw new Invalid(`${path}.startupConfig`);
    device.startupConfig = o.startupConfig;
  }
  if (o.voip !== undefined) {
    const v = obj(o.voip, `${path}.voip`);
    const number = text(v.number, `${path}.voip.number`, 15);
    if (device.type !== 'ipphone' || !PHONE_NUMBER.test(number)) throw new Invalid(`${path}.voip`);
    const server = v.server === undefined ? undefined : text(v.server, `${path}.voip.server`, 15);
    if (server !== undefined && parseIp(server) === null) throw new Invalid(`${path}.voip.server`);
    if (v.marking !== undefined && typeof v.marking !== 'boolean') throw new Invalid(`${path}.voip.marking`);
    if (v.autoAnswer !== undefined && v.autoAnswer !== false) throw new Invalid(`${path}.voip.autoAnswer`);
    if (v.dnd !== undefined && v.dnd !== true) throw new Invalid(`${path}.voip.dnd`);
    if (v.codecs !== undefined && !validCodecs(v.codecs)) throw new Invalid(`${path}.voip.codecs`);
    if (v.password !== undefined && !validSipPassword(v.password)) throw new Invalid(`${path}.voip.password`);
    if (v.encrypt !== undefined && v.encrypt !== true) throw new Invalid(`${path}.voip.encrypt`);
    device.voip = { number, ...(server ? { server } : {}), ...(v.marking === false ? { marking: false } : {}), ...(v.autoAnswer === false ? { autoAnswer: false } : {}), ...(v.dnd ? { dnd: true } : {}), ...(v.codecs ? { codecs: [...(v.codecs as Codec[])] } : {}), ...(v.password ? { password: v.password as string } : {}), ...(v.encrypt ? { encrypt: true } : {}) };
  }
  if (o.sipServer !== undefined) {
    if (o.sipServer !== true || !canHostServices(device.type)) throw new Invalid(`${path}.sipServer`);
    device.sipServer = true;
  }
  for (const measure of ['usbLocked', 'surgeProtection', 'diskEncrypted'] as const) {
    if (o[measure] === undefined) continue;
    if (o[measure] !== true || !canProtect(device.type, measure)) throw new Invalid(`${path}.${measure}`);
    device[measure] = true;
  }
  if (o.radiusServer !== undefined) {
    if (!canHostServices(device.type)) throw new Invalid(`${path}.radiusServer`);
    const r = obj(o.radiusServer, `${path}.radiusServer`);
    const secret = str(r.secret, `${path}.radiusServer.secret`).trim();
    if (!secret || secret.length > 64) throw new Invalid(`${path}.radiusServer.secret`);
    const users = arr(r.users, `${path}.radiusServer.users`).map((raw, i): RadiusUser => {
      const up = `${path}.radiusServer.users[${i}]`;
      const u = obj(raw, up);
      const user = str(u.user, `${up}.user`).trim();
      const pass = str(u.pass, `${up}.pass`);
      if (!user || user.length > 64 || pass.length > 64) throw new Invalid(up);
      const entry: RadiusUser = { user, pass };
      if (u.vlan !== undefined) {
        const vlan = int(u.vlan, `${up}.vlan`);
        if (vlan < 1 || vlan > 4094) throw new Invalid(`${up}.vlan`);
        entry.vlan = vlan;
      }
      return entry;
    });
    device.radiusServer = { secret, users };
  }
  if (o.radius !== undefined) {
    if (!isSwitchType(device.type)) throw new Invalid(`${path}.radius`);
    const r = obj(o.radius, `${path}.radius`);
    const server = str(r.server, `${path}.radius.server`).trim();
    const secret = str(r.secret, `${path}.radius.secret`).trim();
    if (parseIp(server) === null || !secret || secret.length > 64) throw new Invalid(`${path}.radius`);
    device.radius = { server, secret };
  }
  if (o.directoryServer !== undefined) {
    if (!canHostServices(device.type)) throw new Invalid(`${path}.directoryServer`);
    const r = obj(o.directoryServer, `${path}.directoryServer`);
    const realm = str(r.realm, `${path}.directoryServer.realm`).trim();
    const secret = str(r.secret, `${path}.directoryServer.secret`).trim();
    if (!realm || realm.length > 64 || !secret || secret.length > 64) throw new Invalid(`${path}.directoryServer`);
    const users = arr(r.users, `${path}.directoryServer.users`).map((raw, i): DirectoryUser => {
      const up = `${path}.directoryServer.users[${i}]`;
      const u = obj(raw, up);
      const user = str(u.user, `${up}.user`).trim();
      const pass = str(u.pass, `${up}.pass`);
      if (!user || user.length > 64 || pass.length > 64) throw new Invalid(up);
      const entry: DirectoryUser = { user, pass };
      if (u.groups !== undefined) {
        const groups = arr(u.groups, `${up}.groups`).map((g, j) => {
          const gg = str(g, `${up}.groups[${j}]`).trim();
          if (!gg || gg.length > 64) throw new Invalid(`${up}.groups[${j}]`);
          return gg;
        });
        if (groups.length) entry.groups = groups;
      }
      return entry;
    });
    if (!users.length) throw new Invalid(`${path}.directoryServer.users`);
    const cfg: DirectoryServerConfig = { realm, secret, users };
    if (r.ldap !== undefined && bool(r.ldap, `${path}.directoryServer.ldap`) === false) cfg.ldap = false;
    if (r.kerberos !== undefined && bool(r.kerberos, `${path}.directoryServer.kerberos`) === false) cfg.kerberos = false;
    device.directoryServer = cfg;
  }
  if (o.directory !== undefined) {
    const r = obj(o.directory, `${path}.directory`);
    const server = str(r.server, `${path}.directory.server`).trim();
    const realm = str(r.realm, `${path}.directory.realm`).trim();
    const user = str(r.user, `${path}.directory.user`).trim();
    const pass = str(r.pass, `${path}.directory.pass`);
    if (parseIp(server) === null || !realm || realm.length > 64 || !user || user.length > 64 || pass.length > 64) throw new Invalid(`${path}.directory`);
    const cfg: DirectoryClientConfig = { server, realm, user, pass };
    if (r.method !== undefined) {
      const m = str(r.method, `${path}.directory.method`);
      if (m !== 'ldap' && m !== 'kerberos') throw new Invalid(`${path}.directory.method`);
      if (m === 'kerberos') cfg.method = 'kerberos';
    }
    device.directory = cfg;
  }
  if (o.dot1x !== undefined) {
    if (!canInstall(device.type)) throw new Invalid(`${path}.dot1x`);
    const d = obj(o.dot1x, `${path}.dot1x`);
    const user = str(d.user, `${path}.dot1x.user`).trim();
    const pass = str(d.pass, `${path}.dot1x.pass`);
    if (!user || user.length > 64 || pass.length > 64) throw new Invalid(`${path}.dot1x`);
    device.dot1x = { user, pass };
  }
  if (o.pbx !== undefined) {
    // Gleiche Prüfung wie im Editor; Felder mit falschem Typ fallen als Fehler auf.
    if (!device.sipServer) throw new Invalid(`${path}.pbx`);
    const raw = obj(o.pbx, `${path}.pbx`);
    const list = (v: unknown, p: string) => (v === undefined ? undefined : Array.isArray(v) ? v : (() => { throw new Invalid(p); })());
    const clean = cleanPbx({
      ...(raw.groups !== undefined ? { groups: list(raw.groups, `${path}.pbx.groups`) as never } : {}),
      ...(raw.forwards !== undefined ? { forwards: list(raw.forwards, `${path}.pbx.forwards`) as never } : {}),
      ...(raw.voicemail !== undefined ? { voicemail: obj(raw.voicemail, `${path}.pbx.voicemail`) as never } : {}),
      ...(raw.dialPlan !== undefined ? { dialPlan: list(raw.dialPlan, `${path}.pbx.dialPlan`) as never } : {}),
      ...(raw.ringSeconds !== undefined ? { ringSeconds: raw.ringSeconds as number } : {}),
      ...(raw.trunk !== undefined ? { trunk: raw.trunk as never } : {}),
      ...(raw.accounts !== undefined ? { accounts: raw.accounts as never } : {}),
      ...(raw.extensions !== undefined ? { extensions: raw.extensions as never } : {}),
      ...(raw.encrypt !== undefined ? { encrypt: raw.encrypt as never } : {}),
    });
    if (!clean.ok) throw new Invalid(`${path}.pbx.${clean.error.field ?? ''}`);
    if (Object.keys(clean.value).length) device.pbx = clean.value;
  }
  if (o.qos !== undefined) {
    const q = obj(o.qos, `${path}.qos`);
    if (!canQos(device.type) || (q.trust !== undefined && typeof q.trust !== 'boolean')) throw new Invalid(`${path}.qos`);
    device.qos = q.trust === false ? { trust: false } : {};
  }
  if (o.portForwards !== undefined) {
    device.portForwards = arr(o.portForwards, `${path}.portForwards`).map((raw, i) => {
      const fp = `${path}.portForwards[${i}]`;
      const f = obj(raw, fp);
      if (f.protocol !== 'tcp' && f.protocol !== 'udp') throw new Invalid(`${fp}.protocol`);
      const port = int(f.port, `${fp}.port`);
      const toPort = int(f.toPort, `${fp}.toPort`);
      if (port < 1 || port > 65535) throw new Invalid(`${fp}.port`);
      if (toPort < 1 || toPort > 65535) throw new Invalid(`${fp}.toPort`);
      return { protocol: f.protocol, port, to: ip(f.to, `${fp}.to`), toPort };
    });
  }
  if (o.mailServer !== undefined) {
    const p = `${path}.mailServer`;
    const m = obj(o.mailServer, p);
    const domain = normalizeName(str(m.domain, `${p}.domain`));
    if (!isValidName(domain)) throw new Invalid(`${p}.domain`);
    const mailboxes = arr(m.mailboxes, `${p}.mailboxes`).map((raw, i): Mailbox => {
      const bp = `${p}.mailboxes[${i}]`;
      const b = obj(raw, bp);
      const user = str(b.user, `${bp}.user`).toLowerCase();
      if (!/^[a-z0-9._-]{1,32}$/.test(user)) throw new Invalid(`${bp}.user`);
      return { user, password: str(b.password, `${bp}.password`) };
    });
    device.mailServer = { domain, mailboxes };
  }
  if (o.mailAccount !== undefined) {
    const p = `${path}.mailAccount`;
    const a = obj(o.mailAccount, p);
    const protocol = a.protocol;
    if (protocol !== 'pop3' && protocol !== 'imap') throw new Invalid(`${p}.protocol`);
    const account: MailAccount = {
      address: str(a.address, `${p}.address`).toLowerCase(),
      password: str(a.password, `${p}.password`),
      smtpServer: str(a.smtpServer, `${p}.smtpServer`).toLowerCase(),
      incomingServer: str(a.incomingServer, `${p}.incomingServer`).toLowerCase(),
      protocol,
    };
    const issue = checkMailAccount(account);
    if (issue) throw new Invalid(`${p}.${issue.field}`);
    device.mailAccount = account;
  }
  const readRoutes = (v: unknown, base: string) =>
    arr(v, base).map((raw, i): StaticRoute => {
      const p = `${base}[${i}]`;
      const r = obj(raw, p);
      const prefix = parseMask(str(r.mask, `${p}.mask`));
      if (prefix === null) throw new Invalid(`${p}.mask`);
      const route: StaticRoute = { network: ip(r.network, `${p}.network`), mask: maskToText(prefix) };
      if (r.gateway !== undefined) route.gateway = ip(r.gateway, `${p}.gateway`);
      if (r.iface !== undefined) {
        const iface = int(r.iface, `${p}.iface`);
        route.iface = iface;
      }
      if (r.distance !== undefined) {
        const distance = int(r.distance, `${p}.distance`);
        if (distance < 1 || distance > 255) throw new Invalid(`${p}.distance`);
        if (distance !== 1) route.distance = distance;
      }
      return route;
    });
  if (o.routes !== undefined) device.routes = readRoutes(o.routes, `${path}.routes`);
  if (o.vxlan !== undefined) {
    if (type !== 'l3switch') throw new Invalid(`${path}.vxlan`);
    const p = `${path}.vxlan`;
    const x = obj(o.vxlan, p);
    const list = arr(x.vnis, `${p}.vnis`);
    if (list.length > 32) throw new Invalid(`${p}.vnis`);
    const seenVni = new Set<number>();
    const seenVlan = new Set<number>();
    const vnis = list.map((raw, i) => {
      const vp = `${p}.vnis[${i}]`;
      const v = obj(raw, vp);
      const vni = int(v.vni, `${vp}.vni`);
      if (vni < 1 || vni > MAX_VNI || seenVni.has(vni)) throw new Invalid(`${vp}.vni`);
      seenVni.add(vni);
      const peers = arr(v.peers, `${vp}.peers`).map((pr, j) => ip(pr, `${vp}.peers[${j}]`));
      if (peers.length > 16) throw new Invalid(`${vp}.peers`);
      const entry: { vni: number; vlan?: number; peers: string[] } = { vni, peers };
      if (v.vlan !== undefined) {
        const vlan = vlanNumber(v.vlan, `${vp}.vlan`);
        if (seenVlan.has(vlan)) throw new Invalid(`${vp}.vlan`);
        seenVlan.add(vlan);
        entry.vlan = vlan;
      }
      return entry;
    });
    device.vxlan = { vnis, ...(x.source !== undefined ? { source: int(x.source, `${p}.source`) } : {}) };
  }
  if (o.vrfs !== undefined) {
    if (!isRouterLike(type) && type !== 'l3switch') throw new Invalid(`${path}.vrfs`);
    const list = arr(o.vrfs, `${path}.vrfs`);
    if (list.length > MAX_VRFS) throw new Invalid(`${path}.vrfs`);
    const names = new Set<string>();
    device.vrfs = list.map((raw, i) => {
      const p = `${path}.vrfs[${i}]`;
      const v = obj(raw, p);
      const name = str(v.name, `${p}.name`);
      if (!VRF_NAME.test(name) || names.has(name)) throw new Invalid(`${p}.name`);
      names.add(name);
      return { name, ...(v.routes !== undefined ? { routes: readRoutes(v.routes, `${p}.routes`) } : {}) };
    });
  }
  if (o.subinterfaces !== undefined) {
    const seen = new Set<string>();
    device.subinterfaces = arr(o.subinterfaces, `${path}.subinterfaces`).map((raw, i) => {
      const p = `${path}.subinterfaces[${i}]`;
      const si = obj(raw, p);
      const parent = int(si.parent, `${p}.parent`);
      if (parent < 0 || parent >= interfaces.length) throw new Invalid(`${p}.parent`);
      const vlan = vlanNumber(si.vlan, `${p}.vlan`);
      if (seen.has(`${parent}.${vlan}`)) throw new Invalid(`${p}.vlan`);
      seen.add(`${parent}.${vlan}`);
      const sub: SubInterface = { parent, vlan, ...readAddress(si, p) };
      for (const key of ['aclIn', 'aclOut'] as const) {
        if (si[key] === undefined) continue;
        const name = str(si[key], `${p}.${key}`);
        if (!ACL_NAME.test(name)) throw new Invalid(`${p}.${key}`);
        sub[key] = name;
      }
      return sub;
    });
  }
  if (o.loopbacks !== undefined) {
    if (!isRouterLike(type) && type !== 'l3switch') throw new Invalid(`${path}.loopbacks`);
    const seen = new Set<number>();
    device.loopbacks = arr(o.loopbacks, `${path}.loopbacks`).map((raw, i) => {
      const p = `${path}.loopbacks[${i}]`;
      const lo = obj(raw, p);
      const id = int(lo.id, `${p}.id`);
      if (id < 0 || id > MAX_LOOPBACK || seen.has(id)) throw new Invalid(`${p}.id`);
      seen.add(id);
      return { id, ...readAddress(lo, p) };
    });
  }
  if (o.svis !== undefined) {
    const seen = new Set<number>();
    device.svis = arr(o.svis, `${path}.svis`).map((raw, i) => {
      const p = `${path}.svis[${i}]`;
      const si = obj(raw, p);
      const vlan = vlanNumber(si.vlan, `${p}.vlan`);
      if (seen.has(vlan)) throw new Invalid(`${p}.vlan`);
      seen.add(vlan);
      const svi: Svi = { vlan, ...readAddress(si, p) };
      if (si.ipv6 !== undefined) {
        const c = parseCidr6(str(si.ipv6, `${p}.ipv6`));
        if (!c || isMulticast6(c.address) || isLinkLocal6(c.address) || c.address === 0n) throw new Invalid(`${p}.ipv6`);
        svi.ipv6 = formatCidr6(c.address, c.prefix);
      }
      if (si.dhcp6 !== undefined && bool(si.dhcp6, `${p}.dhcp6`)) svi.dhcp6 = true;
      if (si.dns6 !== undefined) svi.dns6 = ip6(si.dns6, `${p}.dns6`);
      for (const key of ['aclIn', 'aclOut'] as const) {
        if (si[key] === undefined) continue;
        const name = str(si[key], `${p}.${key}`);
        if (!ACL_NAME.test(name)) throw new Invalid(`${p}.${key}`);
        svi[key] = name;
      }
      return svi;
    });
  }
  if (o.ipRouting !== undefined && !bool(o.ipRouting, `${path}.ipRouting`)) device.ipRouting = false;
  if (o.routingMode !== undefined) {
    if (!ROUTING_MODES.includes(o.routingMode as RoutingMode) || !canAutoRoute(device.type)) throw new Invalid(`${path}.routingMode`);
    device.routingMode = o.routingMode as RoutingMode;
  }
  if (o.wlan !== undefined) {
    const p = `${path}.wlan`;
    const w = obj(o.wlan, p);
    if (w.band !== '2.4' && w.band !== '5') throw new Invalid(`${p}.band`);
    const channel = int(w.channel, `${p}.channel`);
    if (channel < 1 || channel > 165) throw new Invalid(`${p}.channel`);
    device.wlan = { ssid: text(w.ssid, `${p}.ssid`, 32), band: w.band, channel };
    if (w.password !== undefined) device.wlan.password = text(w.password, `${p}.password`, 63);
    if (w.mesh !== undefined && bool(w.mesh, `${p}.mesh`)) device.wlan.mesh = true;
    if (w.mode !== 'managed') {
      if (w.security !== undefined) {
        if (typeof w.security !== 'string' || !WLAN_SECURITY_MODES.includes(w.security as WlanSecurity)) throw new Invalid(`${p}.security`);
        device.wlan.security = w.security as WlanSecurity;
      }
      if (w.radius !== undefined) device.wlan.radius = str(w.radius, `${p}.radius`);
      if (w.guest !== undefined && bool(w.guest, `${p}.guest`)) device.wlan.guest = true;
      const secIssue = checkWlanSecurity(device.wlan);
      if (secIssue) throw new Invalid(`${p}.${secIssue.field}`);
    }
    if (w.mode !== undefined) {
      if (w.mode !== 'standalone' && w.mode !== 'managed') throw new Invalid(`${p}.mode`);
      if (w.mode === 'managed') {
        if (type !== 'accesspoint') throw new Invalid(`${p}.mode`);
        const input = {
          mode: 'managed' as const,
          ...(w.controller !== undefined ? { controller: str(w.controller, `${p}.controller`) } : {}),
          ...(w.ip !== undefined ? { ip: str(w.ip, `${p}.ip`) } : {}),
          ...(w.mask !== undefined ? { mask: str(w.mask, `${p}.mask`) } : {}),
          ...(w.gateway !== undefined ? { gateway: str(w.gateway, `${p}.gateway`) } : {}),
        };
        const r = setApMode({ devices: [device], cables: [], nextId: 0 }, device.id, input);
        if (!r.ok || !r.value.devices[0]?.wlan) throw new Invalid(p);
        device.wlan = r.value.devices[0].wlan;
      }
    }
  }
  if (o.wifi !== undefined) {
    const p = `${path}.wifi`;
    const w = obj(o.wifi, p);
    device.wifi = { ssid: text(w.ssid, `${p}.ssid`, 32) };
    if (w.password !== undefined) device.wifi.password = text(w.password, `${p}.password`, 63);
    if (w.user !== undefined) device.wifi.user = text(w.user, `${p}.user`, 32);
  }
  if (o.bluetooth !== undefined) {
    const p = `${path}.bluetooth`;
    const w = obj(o.bluetooth, p);
    device.bluetooth = {};
    if (w.on !== undefined && bool(w.on, `${p}.on`)) device.bluetooth.on = true;
    if (w.name !== undefined) device.bluetooth.name = text(w.name, `${p}.name`, 40);
    if (w.pin !== undefined) device.bluetooth.pin = text(w.pin, `${p}.pin`, 16);
    if (w.bonded !== undefined) device.bluetooth.bonded = arr(w.bonded, `${p}.bonded`).map((x, i) => str(x, `${p}.bonded[${i}]`));
  }
  if (o.ble !== undefined) {
    const p = `${path}.ble`;
    const w = obj(o.ble, p);
    device.ble = {};
    if (w.on !== undefined && bool(w.on, `${p}.on`)) device.ble.on = true;
    if (w.name !== undefined) device.ble.name = text(w.name, `${p}.name`, 40);
  }
  if (o.floor !== undefined) {
    device.floor = int(o.floor, `${path}.floor`);
    if (device.floor < 0) throw new Invalid(`${path}.floor`);
  }
  if (o.cli !== undefined) {
    const p = `${path}.cli`;
    const c = obj(o.cli, p);
    device.cli = {};
    if (c.ssh !== undefined && bool(c.ssh, `${p}.ssh`)) device.cli.ssh = true;
    if (c.enableSecret !== undefined) device.cli.enableSecret = text(c.enableSecret, `${p}.enableSecret`, 64);
    if (c.banner !== undefined) device.cli.banner = text(c.banner, `${p}.banner`, 500);
    if (c.users !== undefined) {
      device.cli.users = arr(c.users, `${p}.users`).map((raw, i) => {
        const u = obj(raw, `${p}.users[${i}]`);
        const name = text(u.name, `${p}.users[${i}].name`, 32);
        if (!/^[A-Za-z0-9._-]+$/.test(name)) throw new Invalid(`${p}.users[${i}].name`);
        return { name, password: text(u.password, `${p}.users[${i}].password`, 64) };
      });
    }
  }
  if (o.vlanDb !== undefined) {
    if (!isSwitchType(type)) throw new Invalid(`${path}.vlanDb`);
    device.vlanDb = vlanList(o.vlanDb, `${path}.vlanDb`).filter((v) => v !== 1);
  }
  if (o.vlanNames !== undefined) {
    const seen = new Set<number>();
    device.vlanNames = arr(o.vlanNames, `${path}.vlanNames`).map((raw, i) => {
      const p = `${path}.vlanNames[${i}]`;
      const v = obj(raw, p);
      const vlan = vlanNumber(v.vlan, `${p}.vlan`);
      if (seen.has(vlan)) throw new Invalid(`${p}.vlan`);
      seen.add(vlan);
      return { vlan, name: text(v.name, `${p}.name`, 32) };
    });
  }
  if (o.rack !== undefined) {
    const rack = str(o.rack, `${path}.rack`);
    if (!/^a\d+$/.test(rack)) throw new Invalid(`${path}.rack`);
    device.rack = rack;
  }
  if (o.groupSize !== undefined) {
    const size = int(o.groupSize, `${path}.groupSize`);
    if (type !== 'clientgroup' || size < 2 || size > MAX_GROUP_SIZE) throw new Invalid(`${path}.groupSize`);
    device.groupSize = size;
  }
  if (type === 'clientgroup') {
    device.dhcp = true;
    device.groupSize ??= 20;
  }
  if (o.modem !== undefined) {
    const m = obj(o.modem, `${path}.modem`);
    if ((type !== 'modem' && type !== 'cpe') || !(MODEM_KINDS as readonly unknown[]).includes(m.kind)) throw new Invalid(`${path}.modem`);
    device.modem = { kind: m.kind as ModemKind };
  }
  if (o.variant !== undefined) {
    const variant = text(o.variant, `${path}.variant`, 24);
    if (!/^[a-z0-9-]+$/.test(variant)) throw new Invalid(`${path}.variant`);
    device.variant = variant;
  }
  if (o.sipAlg !== undefined) {
    if (o.sipAlg !== true || (type !== 'router' && type !== 'firewall' && type !== 'cpe')) throw new Invalid(`${path}.sipAlg`);
    device.sipAlg = true;
  }
  if (o.staticNat !== undefined) {
    if (type !== 'router' && type !== 'firewall' && type !== 'cpe') throw new Invalid(`${path}.staticNat`);
    device.staticNat = arr(o.staticNat, `${path}.staticNat`).map((raw, i) => {
      const r = obj(raw, `${path}.staticNat[${i}]`);
      if (r.kind !== undefined && r.kind !== 'snat' && r.kind !== 'dnat') throw new Invalid(`${path}.staticNat[${i}].kind`);
      return { inside: ip(r.inside, `${path}.staticNat[${i}].inside`), outside: ip(r.outside, `${path}.staticNat[${i}].outside`), ...(r.kind ? { kind: r.kind as 'snat' | 'dnat' } : {}) };
    });
  }
  if (o.cgnatAddress !== undefined) {
    if (type !== 'internet') throw new Invalid(`${path}.cgnatAddress`);
    device.cgnatAddress = ip(o.cgnatAddress, `${path}.cgnatAddress`);
  }
  if (o.firewall !== undefined) {
    const p = `${path}.firewall`;
    const f = obj(o.firewall, p);
    const config: FirewallConfig = {
      defaultAction: f.defaultAction === 'deny' ? 'deny' : f.defaultAction === 'allow' ? 'allow' : (() => { throw new Invalid(`${p}.defaultAction`); })(),
      rules: arr(f.rules, `${p}.rules`).map((raw, i) => {
        const r = obj(raw, `${p}.rules[${i}]`);
        return {
          action: str(r.action, `${p}.rules[${i}].action`) as FirewallConfig['defaultAction'],
          protocol: str(r.protocol, `${p}.rules[${i}].protocol`) as FirewallRule['protocol'],
          src: str(r.src, `${p}.rules[${i}].src`),
          dst: str(r.dst, `${p}.rules[${i}].dst`),
          ...(r.port !== undefined ? { port: int(r.port, `${p}.rules[${i}].port`) } : {}),
          ...(r.iface !== undefined ? { iface: int(r.iface, `${p}.rules[${i}].iface`) } : {}),
        };
      }),
      ...(f.stateful === false ? { stateful: false } : {}),
    };
    if (!canFirewall(type)) throw new Invalid(p);
    const checked = checkFirewall(config, logicalInterfaces(device));
    if (!checked.ok) throw new Invalid(`${p}.${checked.error.field ?? 'rules'}`);
    device.firewall = checked.value;
  }
  if (o.acls !== undefined) {
    if (!canAccessList(type)) throw new Invalid(`${path}.acls`);
    const list = arr(o.acls, `${path}.acls`);
    if (list.length > MAX_ACLS) throw new Invalid(`${path}.acls`);
    const names = new Set<string>();
    device.acls = list.map((raw, n) => {
      const p = `${path}.acls[${n}]`;
      const a = obj(raw, p);
      const acl: AccessList = {
        name: str(a.name, `${p}.name`),
        ...(a.standard !== undefined && bool(a.standard, `${p}.standard`) ? { standard: true as const } : {}),
        rules: arr(a.rules, `${p}.rules`).map((rr, i) => {
          const r = obj(rr, `${p}.rules[${i}]`);
          return {
            action: str(r.action, `${p}.rules[${i}].action`) as FirewallRule['action'],
            protocol: str(r.protocol, `${p}.rules[${i}].protocol`) as FirewallRule['protocol'],
            src: str(r.src, `${p}.rules[${i}].src`),
            dst: str(r.dst, `${p}.rules[${i}].dst`),
            ...(r.port !== undefined ? { port: int(r.port, `${p}.rules[${i}].port`) } : {}),
          };
        }),
      };
      const checked = checkAccessList(acl);
      if (!checked.ok || names.has(acl.name)) throw new Invalid(`${p}.${checked.ok ? 'name' : (checked.error.field ?? 'rules')}`);
      names.add(acl.name);
      return checked.value;
    });
  }
  if (o.vpn !== undefined) {
    if (!isRouterLike(type)) throw new Invalid(`${path}.vpn`);
    const tunnels: VpnTunnel[] = [];
    arr(o.vpn, `${path}.vpn`).forEach((raw, i) => {
      const p = `${path}.vpn[${i}]`;
      const v = obj(raw, p);
      const checked = checkVpnTunnel({ name: str(v.name, `${p}.name`), peer: str(v.peer, `${p}.peer`), local: str(v.local, `${p}.local`), remote: str(v.remote, `${p}.remote`), key: str(v.key, `${p}.key`) }, tunnels);
      if (!checked.ok) throw new Invalid(`${p}.${checked.error.field ?? ''}`);
      tunnels.push(checked.value);
    });
    if (tunnels.length) device.vpn = tunnels;
  }
  if (o.sdwan !== undefined) {
    if (!isRouterLike(type)) throw new Invalid(`${path}.sdwan`);
    const policies: SdwanPolicy[] = arr(o.sdwan, `${path}.sdwan`).map((raw, i) => {
      const p = `${path}.sdwan[${i}]`;
      const v = obj(raw, p);
      const proto = v.proto === undefined ? undefined : str(v.proto, `${p}.proto`);
      if (proto !== undefined && proto !== 'tcp' && proto !== 'udp' && proto !== 'icmp') throw new Invalid(`${p}.proto`);
      const prefer = arr(v.prefer, `${p}.prefer`).map((n, j) => int(n, `${p}.prefer[${j}]`));
      if (!prefer.length) throw new Invalid(`${p}.prefer`);
      if (prefer.some((idx) => !interfaces.some((f) => f.index === idx))) throw new Invalid(`${p}.prefer`);
      return {
        name: str(v.name, `${p}.name`).slice(0, 40),
        ...(proto ? { proto: proto as 'tcp' | 'udp' | 'icmp' } : {}),
        ...(v.dstPort !== undefined ? { dstPort: int(v.dstPort, `${p}.dstPort`) } : {}),
        ...(v.dscp !== undefined ? { dscp: int(v.dscp, `${p}.dscp`) } : {}),
        prefer,
      };
    });
    if (policies.length) device.sdwan = policies;
  }
  if (o.vpnServer !== undefined) {
    if (!isRouterLike(type)) throw new Invalid(`${path}.vpnServer`);
    const p = `${path}.vpnServer`;
    const v = obj(o.vpnServer, p);
    const users: VpnUser[] = arr(v.users ?? [], `${p}.users`).map((raw, i) => {
      const u = obj(raw, `${p}.users[${i}]`);
      return { user: str(u.user, `${p}.users[${i}].user`), pass: str(u.pass, `${p}.users[${i}].pass`) };
    });
    const checked = checkRemoteVpnServer({ name: str(v.name, `${p}.name`), pool: str(v.pool, `${p}.pool`), network: str(v.network, `${p}.network`), users });
    if (!checked.ok) throw new Invalid(`${p}.${checked.error.field ?? ''}`);
    device.vpnServer = checked.value;
  }
  if (o.vpnClient !== undefined) {
    const p = `${path}.vpnClient`;
    const v = obj(o.vpnClient, p);
    const checked = checkVpnClient({ name: str(v.name, `${p}.name`), gateway: str(v.gateway, `${p}.gateway`), user: str(v.user, `${p}.user`), pass: str(v.pass, `${p}.pass`) });
    if (!checked.ok) throw new Invalid(`${p}.${checked.error.field ?? ''}`);
    device.vpnClient = checked.value;
  }
  if (o.wgServer !== undefined) {
    if (!isRouterLike(type)) throw new Invalid(`${path}.wgServer`);
    const p = `${path}.wgServer`;
    const v = obj(o.wgServer, p);
    const peers = arr(v.peers ?? [], `${p}.peers`).map((raw, i) => {
      const pr = obj(raw, `${p}.peers[${i}]`);
      return { publicKey: str(pr.publicKey, `${p}.peers[${i}].publicKey`), address: str(pr.address, `${p}.peers[${i}].address`) };
    });
    const checked = checkWireguardServer({ name: str(v.name, `${p}.name`), privateKey: str(v.privateKey, `${p}.privateKey`), network: str(v.network, `${p}.network`), peers });
    if (!checked.ok) throw new Invalid(`${p}.${checked.error.field ?? ''}`);
    device.wgServer = checked.value;
  }
  if (o.wgClient !== undefined) {
    const p = `${path}.wgClient`;
    const v = obj(o.wgClient, p);
    const checked = checkWireguardClient({ name: str(v.name, `${p}.name`), gateway: str(v.gateway, `${p}.gateway`), privateKey: str(v.privateKey, `${p}.privateKey`), peerKey: str(v.peerKey, `${p}.peerKey`), address: str(v.address, `${p}.address`), allowed: str(v.allowed, `${p}.allowed`) });
    if (!checked.ok) throw new Invalid(`${p}.${checked.error.field ?? ''}`);
    device.wgClient = checked.value;
  }
  if (o.ipv6Auto !== undefined && bool(o.ipv6Auto, `${path}.ipv6Auto`)) device.ipv6Auto = true;
  if (o.gateway6 !== undefined) device.gateway6 = ip6(o.gateway6, `${path}.gateway6`);
  if (o.dns6 !== undefined) device.dns6 = ip6(o.dns6, `${path}.dns6`);
  if (o.routes6 !== undefined) {
    device.routes6 = arr(o.routes6, `${path}.routes6`).map((raw, i) => {
      const r = obj(raw, `${path}.routes6[${i}]`);
      const route = {
        network: str(r.network, `${path}.routes6[${i}].network`),
        ...(r.gateway !== undefined ? { gateway: str(r.gateway, `${path}.routes6[${i}].gateway`) } : {}),
        ...(r.iface !== undefined ? { iface: int(r.iface, `${path}.routes6[${i}].iface`) } : {}),
      };
      const checked = checkStaticRoute6({ ...device, routes6: [] }, route);
      if (!checked.ok) throw new Invalid(`${path}.routes6[${i}]`);
      return checked.value;
    });
  }
  if (o.dsLite !== undefined) {
    if (type !== 'cpe') throw new Invalid(`${path}.dsLite`);
    device.dsLite = { aftr: ip6(obj(o.dsLite, `${path}.dsLite`).aftr, `${path}.dsLite.aftr`) };
  }
  if (o.verbund !== undefined) {
    if (!['modem', 'cpe', 'router', 'firewall'].includes(type)) throw new Invalid(`${path}.verbund`);
    const iface = int(obj(o.verbund, `${path}.verbund`).iface, `${path}.verbund.iface`);
    if (iface < 0 || iface >= device.interfaces.length) throw new Invalid(`${path}.verbund.iface`);
    device.verbund = { iface };
  }
  if (o.verbundProvider !== undefined && bool(o.verbundProvider, `${path}.verbundProvider`)) {
    if (type !== 'internet') throw new Invalid(`${path}.verbundProvider`);
    device.verbundProvider = true;
  }
  if (o.aftr !== undefined && bool(o.aftr, `${path}.aftr`)) {
    if (type !== 'internet') throw new Invalid(`${path}.aftr`);
    device.aftr = true;
  }
  if (o.nat64 !== undefined && bool(o.nat64, `${path}.nat64`)) {
    if (!isRouterLike(type)) throw new Invalid(`${path}.nat64`);
    device.nat64 = true;
  }
  if (o.ospf !== undefined) {
    const p = `${path}.ospf`;
    const c = obj(o.ospf, p);
    const config = {
      ...(c.routerId !== undefined ? { routerId: ip(c.routerId, `${p}.routerId`) } : {}),
      networks: arr(c.networks, `${p}.networks`).map((raw, i) => ({ ...readNetwork(raw, `${p}.networks[${i}]`), area: int(obj(raw, `${p}.networks[${i}]`).area, `${p}.networks[${i}].area`) })),
      ...(c.passive !== undefined ? { passive: arr(c.passive, `${p}.passive`).map((v, i) => int(v, `${p}.passive[${i}]`)) } : {}),
      ...(c.defaultOriginate !== undefined && bool(c.defaultOriginate, `${p}.defaultOriginate`) ? { defaultOriginate: true } : {}),
      ...(c.redistribute !== undefined ? { redistribute: readRedistribute(c.redistribute, `${p}.redistribute`) } : {}),
    };
    if (checkOspf(config)) throw new Invalid(p);
    device.ospf = normalizeOspf(config);
  }
  if (o.bgp !== undefined) {
    const p = `${path}.bgp`;
    const c = obj(o.bgp, p);
    const config = {
      asn: int(c.asn, `${p}.asn`),
      ...(c.routerId !== undefined ? { routerId: ip(c.routerId, `${p}.routerId`) } : {}),
      neighbors: arr(c.neighbors, `${p}.neighbors`).map((raw, i) => {
        const n = obj(raw, `${p}.neighbors[${i}]`);
        return { ip: ip(n.ip, `${p}.neighbors[${i}].ip`), remoteAs: int(n.remoteAs, `${p}.neighbors[${i}].remoteAs`) };
      }),
      networks: arr(c.networks, `${p}.networks`).map((raw, i) => readNetwork(raw, `${p}.networks[${i}]`)),
      ...(c.redistribute !== undefined ? { redistribute: readRedistribute(c.redistribute, `${p}.redistribute`) } : {}),
    };
    if (checkBgp(config)) throw new Invalid(p);
    device.bgp = normalizeBgp(config);
  }
  if (o.rip !== undefined) {
    const p = `${path}.rip`;
    const c = obj(o.rip, p);
    const config = {
      networks: arr(c.networks, `${p}.networks`).map((raw, i) => readNetwork(raw, `${p}.networks[${i}]`)),
      ...(c.passive !== undefined ? { passive: arr(c.passive, `${p}.passive`).map((v, i) => int(v, `${p}.passive[${i}]`)) } : {}),
      ...(c.defaultOriginate !== undefined && bool(c.defaultOriginate, `${p}.defaultOriginate`) ? { defaultOriginate: true } : {}),
      ...(c.redistribute !== undefined ? { redistribute: readRedistribute(c.redistribute, `${p}.redistribute`) } : {}),
    };
    if (checkRip(config)) throw new Invalid(p);
    device.rip = normalizeRip(config);
  }
  // IPv6: Ports oder (Layer-3-Switch) VLAN-Interfaces.
  const link6 = (index: number) => (device.type === 'l3switch' ? !!device.svis?.some((sv) => sviId(sv.vlan) === index) : !!device.interfaces[index]);
  const ifaceList = (v: unknown, p: string) => arr(v, p).map((x, i) => int(x, `${p}[${i}]`));
  if (o.ospf6 !== undefined) {
    const p = `${path}.ospf6`;
    const c = obj(o.ospf6, p);
    const config = {
      ...(c.routerId !== undefined ? { routerId: ip(c.routerId, `${p}.routerId`) } : {}),
      interfaces: arr(c.interfaces, `${p}.interfaces`).map((raw, i) => {
        const e = obj(raw, `${p}.interfaces[${i}]`);
        return { iface: int(e.iface, `${p}.interfaces[${i}].iface`), area: int(e.area, `${p}.interfaces[${i}].area`) };
      }),
      ...(c.passive !== undefined ? { passive: ifaceList(c.passive, `${p}.passive`) } : {}),
      ...(c.defaultOriginate !== undefined && bool(c.defaultOriginate, `${p}.defaultOriginate`) ? { defaultOriginate: true } : {}),
      ...(c.redistribute !== undefined ? { redistribute: readRedistribute(c.redistribute, `${p}.redistribute`) } : {}),
    };
    if (checkOspf6(config, link6)) throw new Invalid(p);
    device.ospf6 = normalizeOspf6(config);
  }
  if (o.ripng !== undefined) {
    const p = `${path}.ripng`;
    const c = obj(o.ripng, p);
    const config = {
      interfaces: ifaceList(c.interfaces, `${p}.interfaces`),
      ...(c.passive !== undefined ? { passive: ifaceList(c.passive, `${p}.passive`) } : {}),
      ...(c.defaultOriginate !== undefined && bool(c.defaultOriginate, `${p}.defaultOriginate`) ? { defaultOriginate: true } : {}),
      ...(c.redistribute !== undefined ? { redistribute: readRedistribute(c.redistribute, `${p}.redistribute`) } : {}),
    };
    if (checkRipng(config, link6)) throw new Invalid(p);
    device.ripng = normalizeRipng(config);
  }
  // Routen dürfen auch auf Subinterfaces und SVIs zeigen.
  if (device.routes) {
    const valid = logicalInterfaces(device);
    device.routes.forEach((r, i) => {
      if (r.iface !== undefined && !valid.includes(r.iface)) throw new Invalid(`${path}.routes[${i}].iface`);
    });
  }
  if (device.vxlan?.source !== undefined && !logicalInterfaces(device).includes(device.vxlan.source)) throw new Invalid(`${path}.vxlan.source`);
  // VRF-Zuordnungen müssen auf vorhandene VRFs zeigen.
  const vrfNames = new Set((device.vrfs ?? []).map((v) => v.name));
  for (const id of logicalInterfaces(device)) {
    const vrf = vrfOfIface(device, id);
    if (vrf !== undefined && !vrfNames.has(vrf)) throw new Invalid(`${path}.vrf`);
  }
  for (const [n, v] of (device.vrfs ?? []).entries()) {
    const valid = logicalInterfaces(device);
    (v.routes ?? []).forEach((r, i) => {
      if (r.iface !== undefined && !valid.includes(r.iface)) throw new Invalid(`${path}.vrfs[${n}].routes[${i}].iface`);
    });
  }
  // VRRP und Load Balancer: dieselben Prüfungen wie beim Einrichten (am fertig gelesenen Gerät).
  if (o.vrrp !== undefined) {
    let single: Topology = { devices: [device], cables: [], nextId: 0 };
    arr(o.vrrp, `${path}.vrrp`).forEach((raw, i) => {
      const g = obj(raw, `${path}.vrrp[${i}]`);
      const track = g.track === undefined ? undefined : obj(g.track, `${path}.vrrp[${i}].track`);
      const group: VrrpGroup = {
        iface: int(g.iface, `${path}.vrrp[${i}].iface`),
        vrid: int(g.vrid, `${path}.vrrp[${i}].vrid`),
        ip: str(g.ip, `${path}.vrrp[${i}].ip`),
        ...(g.priority !== undefined ? { priority: int(g.priority, `${path}.vrrp[${i}].priority`) } : {}),
        ...(g.preempt === false ? { preempt: false as const } : {}),
        ...(g.accept !== undefined && bool(g.accept, `${path}.vrrp[${i}].accept`) ? { accept: true } : {}),
        ...(track ? { track: { iface: int(track.iface, `${path}.vrrp[${i}].track.iface`), decrement: int(track.decrement, `${path}.vrrp[${i}].track.decrement`) } } : {}),
      };
      const r = setVrrpGroup(single, device.id, group);
      if (!r.ok) throw new Invalid(`${path}.vrrp[${i}]`);
      single = r.value;
    });
    if (single.devices[0]?.vrrp) device.vrrp = single.devices[0].vrrp;
  }
  if (o.wlc !== undefined) {
    const p = `${path}.wlc`;
    if (type !== 'wlc') throw new Invalid(p);
    const w = obj(o.wlc, p);
    const config: WlcConfig = {
      profiles: arr(w.profiles, `${p}.profiles`).map((raw, i) => {
        const pp = `${p}.profiles[${i}]`;
        const pr = obj(raw, pp);
        const band = str(pr.band, `${pp}.band`);
        if (band !== '2.4' && band !== '5' && band !== 'both') throw new Invalid(`${pp}.band`);
        return {
          id: int(pr.id, `${pp}.id`),
          name: text(pr.name, `${pp}.name`, 32),
          ssid: text(pr.ssid, `${pp}.ssid`, 32),
          ...(pr.password !== undefined ? { password: text(pr.password, `${pp}.password`, 63) } : {}),
          ...(pr.security !== undefined ? { security: str(pr.security, `${pp}.security`) as WlanSecurity } : {}),
          ...(pr.radius !== undefined ? { radius: str(pr.radius, `${pp}.radius`) } : {}),
          ...(pr.guest !== undefined && bool(pr.guest, `${pp}.guest`) ? { guest: true } : {}),
          vlan: vlanNumber(pr.vlan, `${pp}.vlan`),
          band,
          ...(pr.hidden !== undefined && bool(pr.hidden, `${pp}.hidden`) ? { hidden: true } : {}),
        };
      }),
    };
    if (w.groups !== undefined) {
      config.groups = arr(w.groups, `${p}.groups`).map((raw, i) => {
        const g = obj(raw, `${p}.groups[${i}]`);
        return { name: text(g.name, `${p}.groups[${i}].name`, 32), profiles: arr(g.profiles, `${p}.groups[${i}].profiles`).map((id, j) => int(id, `${p}.groups[${i}].profiles[${j}]`)) };
      });
    }
    if (w.aps !== undefined) {
      config.aps = arr(w.aps, `${p}.aps`).map((raw, i) => {
        const a = obj(raw, `${p}.aps[${i}]`);
        return { ap: text(a.ap, `${p}.aps[${i}].ap`, 32), group: text(a.group, `${p}.aps[${i}].group`, 32) };
      });
    }
    const r = setWlcConfig({ devices: [device], cables: [], nextId: 0 }, device.id, config);
    if (!r.ok || !r.value.devices[0]?.wlc) throw new Invalid(p);
    device.wlc = r.value.devices[0].wlc;
  }
  if (o.loadBalancer !== undefined) {
    const lb = obj(o.loadBalancer, `${path}.loadBalancer`);
    const config: LoadBalancerConfig = {
      port: int(lb.port, `${path}.loadBalancer.port`),
      method: str(lb.method, `${path}.loadBalancer.method`) as LbMethod,
      backends: arr(lb.backends, `${path}.loadBalancer.backends`).map((raw, i) => {
        const b = obj(raw, `${path}.loadBalancer.backends[${i}]`);
        return {
          ip: str(b.ip, `${path}.loadBalancer.backends[${i}].ip`),
          ...(b.port !== undefined ? { port: int(b.port, `${path}.loadBalancer.backends[${i}].port`) } : {}),
          ...(b.weight !== undefined ? { weight: int(b.weight, `${path}.loadBalancer.backends[${i}].weight`) } : {}),
        };
      }),
      ...(lb.healthCheck === false ? { healthCheck: false as const } : {}),
    };
    const r = setLoadBalancer({ devices: [device], cables: [], nextId: 0 }, device.id, config);
    if (!r.ok || !r.value.devices[0]?.loadBalancer) throw new Invalid(`${path}.loadBalancer`);
    device.loadBalancer = r.value.devices[0].loadBalancer;
  }
  if (o.fileShare !== undefined) {
    const fs = obj(o.fileShare, `${path}.fileShare`);
    const config: FileShareConfig = {
      ...(fs.smb === true ? { smb: true } : {}),
      ...(fs.nfs === true ? { nfs: true } : {}),
      shares: arr(fs.shares, `${path}.fileShare.shares`).map((raw, i) => {
        const s = obj(raw, `${path}.fileShare.shares[${i}]`);
        return {
          name: str(s.name, `${path}.fileShare.shares[${i}].name`),
          ...(s.files !== undefined ? { files: arr(s.files, `${path}.fileShare.shares[${i}].files`).map((f, j) => str(f, `${path}.fileShare.shares[${i}].files[${j}]`)) } : {}),
          ...(s.readOnly === true ? { readOnly: true } : {}),
        };
      }),
    };
    const r = setFileShare({ devices: [device], cables: [], nextId: 0 }, device.id, config);
    if (!r.ok || !r.value.devices[0]?.fileShare) throw new Invalid(`${path}.fileShare`);
    device.fileShare = r.value.devices[0].fileShare;
  }
  if (o.reverseProxy !== undefined) {
    const rp = obj(o.reverseProxy, `${path}.reverseProxy`);
    const config: ReverseProxyConfig = {
      rules: arr(rp.rules, `${path}.reverseProxy.rules`).map((raw, i) => {
        const r = obj(raw, `${path}.reverseProxy.rules[${i}]`);
        return {
          ...(r.host !== undefined ? { host: str(r.host, `${path}.reverseProxy.rules[${i}].host`) } : {}),
          ...(r.pathPrefix !== undefined ? { pathPrefix: str(r.pathPrefix, `${path}.reverseProxy.rules[${i}].pathPrefix`) } : {}),
          backend: str(r.backend, `${path}.reverseProxy.rules[${i}].backend`),
        };
      }),
    };
    const r = setReverseProxy({ devices: [device], cables: [], nextId: 0 }, device.id, config);
    if (!r.ok || !r.value.devices[0]?.reverseProxy) throw new Invalid(`${path}.reverseProxy`);
    device.reverseProxy = r.value.devices[0].reverseProxy;
  }
  // Zertifizierungsstelle (CA): Wurzel, laufende Seriennummer und ausgestellte Zertifikate.
  if (o.ca !== undefined) {
    if (!canCa(device.type)) throw new Invalid(`${path}.ca`);
    const c = obj(o.ca, `${path}.ca`);
    const issued = arr(c.issued, `${path}.ca.issued`);
    if (issued.length > MAX_ISSUED_CERTS) throw new Invalid(`${path}.ca.issued`);
    const nextSerial = num(c.nextSerial, `${path}.ca.nextSerial`);
    if (!Number.isInteger(nextSerial) || nextSerial < 1) throw new Invalid(`${path}.ca.nextSerial`);
    const config: CaConfig = {
      root: readCertificate(c.root, `${path}.ca.root`),
      nextSerial,
      issued: issued.map((raw, i) => {
        const e = obj(raw, `${path}.ca.issued[${i}]`);
        return { cert: readCertificate(e.cert, `${path}.ca.issued[${i}].cert`), ...(e.revoked === true ? { revoked: true as const } : {}) };
      }),
    };
    device.ca = config;
  }
  // Installiertes Server-Zertifikat für TLS-Dienste.
  if (o.serverCert !== undefined) {
    if (!canInstall(device.type)) throw new Invalid(`${path}.serverCert`);
    device.serverCert = readCertificate(o.serverCert, `${path}.serverCert`);
  }
  // Trust Store: Namen der vertrauten CAs.
  if (o.trustedCas !== undefined) {
    const list = arr(o.trustedCas, `${path}.trustedCas`).map((v, i) => str(v, `${path}.trustedCas[${i}]`).trim()).filter(Boolean);
    if (list.length > MAX_TRUSTED_CAS) throw new Invalid(`${path}.trustedCas`);
    if (list.length) device.trustedCas = [...new Set(list)];
  }
  // Unmanaged Switch: nur beim Layer-2-Switch; Verwaltungs-Einstellungen aus der Datei fallen weg.
  if (o.unmanaged !== undefined) {
    if (typeof o.unmanaged !== 'boolean') throw new Invalid(`${path}.unmanaged`);
    if (o.unmanaged && device.type === 'switch') return stripManaged(device);
  }
  return device;
}

function readNetwork(v: unknown, path: string): RoutedNetwork {
  const o = obj(v, path);
  const prefix = parseMask(str(o.mask, `${path}.mask`));
  if (prefix === null) throw new Invalid(`${path}.mask`);
  return { network: ip(o.network, `${path}.network`), mask: maskToText(prefix) };
}

function readRedistribute(v: unknown, path: string): RedistributeSource[] {
  return arr(v, path).map((raw, i) => {
    if (raw !== 'connected' && raw !== 'static' && raw !== 'ospf' && raw !== 'bgp' && raw !== 'rip') throw new Invalid(`${path}[${i}]`);
    return raw;
  });
}

function readAddress(o: Record<string, unknown>, path: string): { ip?: string; mask?: string; dhcpRelay?: string; vrf?: string } {
  const result: { ip?: string; mask?: string; dhcpRelay?: string; vrf?: string } = {};
  if (o.vrf !== undefined) {
    const name = str(o.vrf, `${path}.vrf`);
    if (!VRF_NAME.test(name)) throw new Invalid(`${path}.vrf`);
    result.vrf = name;
  }
  if (o.ip !== undefined) result.ip = ip(o.ip, `${path}.ip`);
  if (o.mask !== undefined) {
    const prefix = parseMask(str(o.mask, `${path}.mask`));
    if (prefix === null) throw new Invalid(`${path}.mask`);
    result.mask = maskToText(prefix);
  }
  if (o.dhcpRelay !== undefined) result.dhcpRelay = ip(o.dhcpRelay, `${path}.dhcpRelay`);
  return result;
}

/** Nur syntaktisch geprüft: Fehlkonfigurationen für Übungen sind erlaubt. */
function ip(v: unknown, path: string): string {
  const text = str(v, path).trim();
  if (parseIp(text) === null) throw new Invalid(path);
  return text;
}

/**
 * Bis 1.2.0 fehlte der Standardname für Server und Internet-Box: neue Geräte hiessen
 * «defaultName.server 1». Beim Laden still in «Server 1» bzw. «Internet-Box 1» ändern,
 * sofern der Name frei ist.
 */
const LOST_NAMES: Record<string, string> = { server: 'Server', cpe: 'Internet-Box' };
function repairDefaultNames(devices: Device[]): Device[] {
  const used = new Set(devices.map((d) => d.name.toLowerCase()));
  return devices.map((d) => {
    const m = /^defaultName\.(server|cpe)(\s.*)?$/.exec(d.name);
    if (!m) return d;
    const name = `${LOST_NAMES[m[1]!]}${m[2] ?? ''}`;
    if (used.has(name.toLowerCase())) return d;
    used.add(name.toLowerCase());
    return { ...d, name };
  });
}

function readEndpoint(v: unknown, path: string, devices: Map<string, Device>, used: Set<string>): Endpoint {
  const o = obj(v, path);
  const device = devices.get(str(o.device, `${path}.device`));
  if (!device) throw new Invalid(`${path}.device`);
  const iface = int(o.iface, `${path}.iface`);
  if (iface < 0 || iface >= device.interfaces.length) throw new Invalid(`${path}.iface`);
  const key = `${device.id}:${iface}`;
  if (used.has(key)) throw new Invalid(`${path}.iface`);
  used.add(key);
  return { device: device.id, iface };
}

/** Betrieb: NTP, SNMP, TFTP-Server, Datensicherung und abgelegte Dateien. */
function readOperations(o: Record<string, unknown>, device: Device, path: string) {
  const computer = canInstall(device.type) && !isAttacker({ type: device.type, ...(o.variant === 'attacker' ? { variant: 'attacker' } : {}) });
  if (o.ntp !== undefined) {
    const target = str(o.ntp, `${path}.ntp`).trim();
    if (parseIp(target) === null) throw new Invalid(`${path}.ntp`);
    if (canManage(device.type)) device.ntp = target;
  }
  for (const key of ['ntpServer', 'tftpServer', 'backupServer'] as const) {
    if (o[key] === undefined) continue;
    if (typeof o[key] !== 'boolean') throw new Invalid(`${path}.${key}`);
    if (o[key] && computer) device[key] = true;
  }
  if (o.snmp !== undefined) {
    const s = obj(o.snmp, `${path}.snmp`);
    const checked = checkSnmpAgent({
      community: str(s.community, `${path}.snmp.community`),
      ...(s.trapHost !== undefined ? { trapHost: str(s.trapHost, `${path}.snmp.trapHost`) } : {}),
      ...(s.location !== undefined ? { location: str(s.location, `${path}.snmp.location`) } : {}),
      ...(s.contact !== undefined ? { contact: str(s.contact, `${path}.snmp.contact`) } : {}),
    });
    if (!checked.ok) throw new Invalid(`${path}.snmp`);
    if (canManage(device.type)) device.snmp = checked.value;
  }
  if (o.snmpManager !== undefined) {
    const m = obj(o.snmpManager, `${path}.snmpManager`);
    const checked = checkSnmpManager({
      community: str(m.community, `${path}.snmpManager.community`),
      targets: arr(m.targets, `${path}.snmpManager.targets`).map((v, i) => str(v, `${path}.snmpManager.targets[${i}]`)),
      ...(m.interval !== undefined ? { interval: int(m.interval, `${path}.snmpManager.interval`) } : {}),
    });
    if (!checked.ok) throw new Invalid(`${path}.snmpManager`);
    if (computer) device.snmpManager = checked.value;
  }
  if (o.flowExport !== undefined) {
    const f = obj(o.flowExport, `${path}.flowExport`);
    const checked = checkFlowExport({
      collector: str(f.collector, `${path}.flowExport.collector`),
      protocol: str(f.protocol, `${path}.flowExport.protocol`) as FlowProtocol,
      ...(f.activeTimeout !== undefined ? { activeTimeout: int(f.activeTimeout, `${path}.flowExport.activeTimeout`) } : {}),
      ...(f.idleTimeout !== undefined ? { idleTimeout: int(f.idleTimeout, `${path}.flowExport.idleTimeout`) } : {}),
    });
    if (!checked.ok) throw new Invalid(`${path}.flowExport`);
    if (canFlowExport(device.type)) device.flowExport = checked.value;
  }
  if (o.flowCollector !== undefined) {
    if (typeof o.flowCollector !== 'boolean') throw new Invalid(`${path}.flowCollector`);
    if (o.flowCollector && computer) device.flowCollector = true;
  }
  if (o.metricsExporter !== undefined) {
    if (typeof o.metricsExporter !== 'boolean') throw new Invalid(`${path}.metricsExporter`);
    if (o.metricsExporter && computer) device.metricsExporter = true;
  }
  if (o.metricsServer !== undefined) {
    const m = obj(o.metricsServer, `${path}.metricsServer`);
    const checked = checkMetricsServer({
      targets: arr(m.targets, `${path}.metricsServer.targets`).map((v, i) => str(v, `${path}.metricsServer.targets[${i}]`)),
      ...(m.interval !== undefined ? { interval: int(m.interval, `${path}.metricsServer.interval`) } : {}),
      ...(m.rules !== undefined
        ? {
            rules: arr(m.rules, `${path}.metricsServer.rules`).map((raw, i): AlertRule => {
              const r = obj(raw, `${path}.metricsServer.rules[${i}]`);
              return {
                name: str(r.name, `${path}.metricsServer.rules[${i}].name`),
                metric: str(r.metric, `${path}.metricsServer.rules[${i}].metric`),
                op: str(r.op, `${path}.metricsServer.rules[${i}].op`) as AlertOp,
                threshold: num(r.threshold, `${path}.metricsServer.rules[${i}].threshold`),
                ...(r.for !== undefined ? { for: int(r.for, `${path}.metricsServer.rules[${i}].for`) } : {}),
                ...(r.severity !== undefined ? { severity: str(r.severity, `${path}.metricsServer.rules[${i}].severity`) as AlertSeverity } : {}),
              };
            }),
          }
        : {}),
    });
    if (!checked.ok) throw new Invalid(`${path}.metricsServer`);
    if (computer) device.metricsServer = checked.value;
  }
  if (o.telemetry !== undefined) {
    const te = obj(o.telemetry, `${path}.telemetry`);
    const checked = checkTelemetry({
      collector: str(te.collector, `${path}.telemetry.collector`),
      ...(te.interval !== undefined ? { interval: int(te.interval, `${path}.telemetry.interval`) } : {}),
      ...(te.transport !== undefined ? { transport: str(te.transport, `${path}.telemetry.transport`) as 'tcp' | 'tls' } : {}),
      ...(te.paths !== undefined ? { paths: arr(te.paths, `${path}.telemetry.paths`).map((v, i) => str(v, `${path}.telemetry.paths[${i}]`)) } : {}),
    });
    if (!checked.ok) throw new Invalid(`${path}.telemetry`);
    if (canTelemetry(device.type)) device.telemetry = checked.value;
  }
  if (o.telemetryCollector !== undefined) {
    if (typeof o.telemetryCollector !== 'boolean') throw new Invalid(`${path}.telemetryCollector`);
    if (o.telemetryCollector && computer) device.telemetryCollector = true;
  }
  if (o.netconf !== undefined) {
    if (typeof o.netconf !== 'boolean') throw new Invalid(`${path}.netconf`);
    if (o.netconf && canTelemetry(device.type)) device.netconf = true;
  }
  if (o.restconf !== undefined) {
    if (typeof o.restconf !== 'boolean') throw new Invalid(`${path}.restconf`);
    if (o.restconf && canTelemetry(device.type)) device.restconf = true;
  }
  if (o.backupJob !== undefined) {
    const b = obj(o.backupJob, `${path}.backupJob`);
    const checked = checkBackupJob({
      server: str(b.server, `${path}.backupJob.server`),
      ...(b.interval !== undefined ? { interval: int(b.interval, `${path}.backupJob.interval`) } : {}),
      ...(b.keep !== undefined ? { keep: int(b.keep, `${path}.backupJob.keep`) } : {}),
    });
    if (!checked.ok) throw new Invalid(`${path}.backupJob`);
    if (computer) device.backupJob = checked.value;
  }
  if (o.files !== undefined) {
    const raw = arr(o.files, `${path}.files`);
    if (raw.length > MAX_FILES) throw new Invalid(`${path}.files`);
    const names = new Set<string>();
    let total = 0;
    const files = raw.map((v, i) => {
      const fp = `${path}.files[${i}]`;
      const f = obj(v, fp);
      const checked = checkStoredFile({
        name: str(f.name, `${fp}.name`),
        kind: f.kind === 'backup' ? 'backup' : f.kind === 'config' ? 'config' : (undefined as never),
        content: str(f.content, `${fp}.content`),
        ...(f.from !== undefined ? { from: str(f.from, `${fp}.from`) } : {}),
        ...(f.time !== undefined ? { time: str(f.time, `${fp}.time`) } : {}),
      });
      if (!checked.ok || names.has(checked.value.name)) throw new Invalid(fp);
      names.add(checked.value.name);
      total += checked.value.content.length;
      return checked.value;
    });
    if (total > MAX_FILES_TOTAL) throw new Invalid(`${path}.files`);
    if (computer && files.length) device.files = files;
  }
}

/**
 * Sicherung zurückspielen: Die Daten der Dienste kommen aus der Sicherung (was dort fehlt, wird
 * entfernt). Geprüft wird wie beim Öffnen einer Projektdatei, denn der Inhalt kam über das Netz.
 * Liefert null bei einer unbrauchbaren Sicherung.
 */
export function restoreBackupData(device: Device, text: string): Device | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(parsed) || parsed.format !== 'leyonet-backup' || !isObject(parsed.data)) return null;
  const data = parsed.data;
  const raw: Record<string, unknown> = JSON.parse(JSON.stringify(device));
  for (const key of BACKUP_FIELDS) {
    if (data[key] !== undefined) raw[key] = data[key];
    else delete raw[key];
  }
  // Abgelegte Konfigurationen kommen zurück, eigene Sicherungen auf diesem Rechner bleiben.
  const backups = (device.files ?? []).filter((f) => f.kind === 'backup');
  const configs = Array.isArray(data.files) ? data.files.filter((f) => isObject(f) && f.kind === 'config') : [];
  if (configs.length + backups.length) raw.files = [...configs, ...backups];
  else delete raw.files;
  try {
    return readDevice(raw, 'backup');
  } catch {
    return null;
  }
}
