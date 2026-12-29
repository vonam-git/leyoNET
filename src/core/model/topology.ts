import { MAX_DHCP_EXCLUDED, MAX_DHCP_POOLS, canDhcpPool, checkDhcpPool, checkDhcpScope, checkDhcpServer, normalizeDhcpServer, normalizePool, normalizeScope } from '../net/dhcp';
import { checkDnsRecord, isValidName, normalizeName, normalizeRecord } from '../net/dns';
import { isValidPath } from '../net/http';
import { checkMailAccount, checkMailbox } from '../net/mail';
import { checkHostConfig, formatIp, maskToText, networkOf, parseIp, parseMask, sameSubnet, type HostConfigInput } from '../net/ipv4';
import { MAX_LOOPBACK, MAX_VRFS, VRF_NAME, checkStaticRoute, decodeIface, interfaceAddresses, logicalInterfaces, loopbackId, normalizeRoute, subifId, sviId, vrfOfIface } from '../net/routing';
import { cliIfaceName } from '../cli/names';
import { DEFAULT_GROUP_SIZE, DEVICE_SPECS, MAX_GROUP_SIZE, isRouterLike, canAutoRoute, canHostServices, canRouteDynamically, hasRoutingTable, isRackable, isSwitchType, isWifiCapable } from './devices';
import { MIN_SIGNAL, portMedium, signalBetween } from './links';
import { macFor, normalizeMac } from './mac';
import { CODEC_IDS, type Codec } from '../net/emodel';
import { MAX_RATE, MIN_RATE } from '../net/qos';
import { MAX_POE_BUDGET, POE_STANDARDS, canBePowered, canSupplyPoe } from './poe';
import { ACL_NAME, MAX_ACLS, MAX_VPN_TUNNELS, checkAccessList, checkFileShare, checkReverseProxy, checkFirewall, checkRemoteVpnServer, checkVpnClient, checkVpnTunnel, checkWireguardServer, checkWireguardClient, numberedAclKind, type AccessList, type FirewallConfig, type RemoteVpnServer, type VpnClient, type VpnTunnel, type WireguardServer, type WireguardClient } from './security';
import { formatCidr6, formatIp6, isLinkLocal6, isLoopback6, isMulticast6, isUnspecified6, networkOf6, parseCidr6, parseIp6 } from '../net/ipv6';
import type {
  SdwanPolicy,
  ContainerHostConfig,
  DhcpExcluded,
  DhcpPool,
  Cable,
  Device,
  DeviceType,
  DocArea,
  Duplex,
  Medium,
  ModemKind,
  PortFault,
  SfpModule,
  TagColor,
  CliConfig,
  WifiClient,
  WlanConfig,
  BluetoothConfig,
  BleConfig,
  DhcpScope,
  DhcpReservation,
  DhcpServerConfig,
  DnsRecord,
  Endpoint,
  MailAccount,
  Mailbox,
  NetInterface,
  Point,
  PoeConfig,
  QosConfig,
  VoipConfig,
  PbxConfig,
  PortForward,
  PowerSource,
  StaticRoute,
  SubInterface,
  ChannelMode,
  VxlanConfig,
  Loopback,
  Svi,
  Topology,
  WebFile,
  BgpConfig,
  OspfConfig,
  Ospf6Config,
  RipngConfig,
  RipConfig,
  RoutingMode,
  IpMode,
  AttackConfig,
  StaticRoute6,
  SerialEncapsulation,
  StaticNat,
  VlanDef,
  VrrpGroup,
  FileShareConfig,
  ReverseProxyConfig,
  LoadBalancerConfig,
  LbBackend,
  SnmpAgentConfig,
  SnmpManagerConfig,
  BackupJob,
  StoredFile,
  ApGroup,
  WlanProfile,
  WlcConfig,
  RadiusServerConfig,
  DirectoryServerConfig,
  DirectoryClientConfig,
  Dot1xSupplicant,
  MonitorSession,
  MonitorDirection,
  SlaProbe,
  FlowExportConfig,
  TelemetryConfig,
  MetricsServerConfig,
  AlertRule,
  Certificate,
} from './types';
import { DEFAULT_PKI_DATE, addDays, isValidDate, issue, makeRoot } from './pki';
import { FLOW_ACTIVE_TIMEOUT, FLOW_IDLE_TIMEOUT, FLOW_PROTOCOLS } from '../net/flow';
import { MAX_TELEMETRY_PATHS, TELEMETRY_INTERVAL } from '../net/telemetry';
import { TELEMETRY_ROOTS } from '../net/yang';
import { ALERT_FOR, ALERT_OPS, ALERT_SEVERITIES, MAX_ALERT_RULES, MAX_METRICS_TARGETS, METRIC_NAME_PATTERN, SCRAPE_INTERVAL } from '../net/metrics';
import { DEFAULT_AP_GROUP, checkApMode, checkWlanSecurity, checkWlcConfig, normalizeWlc, servedWlans, type ApModeInput } from './wlc';
import { ATTACK_KINDS, LB_METHODS } from './types';
import { CHANNEL_MODES, MAX_CHANNEL, MAX_VNI } from './types';
import { checkBgp, checkOspf, checkOspf6, checkRip, checkRipng, normalizeBgp, normalizeOspf, normalizeOspf6, normalizeRip, normalizeRipng } from '../net/dynamic';

export const MAX_NAME_LENGTH = 32;
/** Grösse einer Webserver-Datei in Zeichen (Bilder als data:-URL, also etwa 4/3 der Bytes). */
export const MAX_WEB_FILE = 160_000;
export const MAX_WEB_TOTAL = 300_000;

export type ErrorCode =
  | 'notEditable'
  | 'unknownDevice'
  | 'unknownCable'
  | 'sameDevice'
  | 'noFreeInterface'
  | 'alreadyConnected'
  | 'nameEmpty'
  | 'nameTooLong'
  | 'nameTaken'
  | 'interfaceCountOutOfRange'
  | 'interfaceConnected'
  | 'interfaceInUse'
  | 'invalidLoss'
  | 'invalidLength'
  | 'invalidPort'
  | 'invalidDscp'
  | 'sdwanNoUplink'
  | 'duplicateForward'
  | 'notASwitch'
  | 'unmanagedSwitch'
  | 'invalidVlan'
  | 'invalidChannel'
  | 'invalidVrfName'
  | 'notAVtep'
  | 'invalidVni'
  | 'unknownVni'
  | 'vlanHasVni'
  | 'unknownVrf'
  | 'defaultVlan'
  | 'stpNeededForLoop'
  | 'invalidPriority'
  | 'notAnEndpoint'
  | 'unknownInterface'
  | 'invalidSession'
  | 'tooManyMonitors'
  | 'sameMonitorPort'
  | 'invalidIp'
  | 'invalidMask'
  | 'overlapsInterface'
  | 'verbundNotSupported'
  | 'maskRequired'
  | 'gatewayWithoutAddress'
  | 'switchLoop'
  | 'notARouter'
  | 'invalidIp6'
  | 'invalidFirewallRule'
  | 'firewallPortNeedsProtocol'
  | 'invalidNetwork'
  | 'tooMany'
  | 'invalidPoolName'
  | 'unknownPool'
  | 'notDhcpPoolCapable'
  | 'vpnKeyLength'
  | 'notFirewallCapable'
  | 'invalidAclName'
  | 'notAclCapable'
  | 'unknownAcl'
  | 'aclStandardSourceOnly'
  | 'ipv6Link'
  | 'unknownRoute'
  | 'networkHasHostBits'
  | 'routeNeedsTarget'
  | 'duplicateRoute'
  | 'duplicateUser'
  | 'noShareProtocol'
  | 'duplicateShare'
  | 'fileShareUnsupported'
  | 'noProxyRule'
  | 'reverseProxyUnsupported'
  | 'caUnsupported'
  | 'noCa'
  | 'certSubjectInvalid'
  | 'certValidityInvalid'
  | 'tooManyCerts'
  | 'unknownSerial'
  | 'invalidPkiDate'
  | 'tooManyTrusted'
  | 'invalidDistance'
  | 'dhcpServerNeedsStatic'
  | 'notAServer'
  | 'directoryNoRealm'
  | 'directoryNoSecret'
  | 'directoryNoUsers'
  | 'directoryNoLogin'
  | 'notApplicable'
  | 'radiusNoSecret'
  | 'notAComputer'
  | 'invalidPortSecurity'
  | 'notSyslogCapable'
  | 'notAnAttacker'
  | 'badAttack'
  | 'notPoeCapable'
  | 'notQosCapable'
  | 'invalidRate'
  | 'notAPhone'
  | 'invalidPhoneNumber'
  | 'invalidCodecs'
  | 'duplicatePhoneNumber'
  | 'invalidPbx'
  | 'notPowerable'
  | 'invalidPoeBudget'
  | 'invalidPoeClass'
  | 'dhcpServerNeedsAddress'
  | 'dhcpRangeOutsideSubnet'
  | 'dhcpRangeOrder'
  | 'dhcpRangeReserved'
  | 'invalidMac'
  | 'dhcpReservationIsServer'
  | 'dhcpReservationDuplicateMac'
  | 'dhcpReservationDuplicateIp'
  | 'dhcpLeaseTime'
  | 'invalidDnsName'
  | 'dnsTtl'
  | 'duplicateRecord'
  | 'unknownRecord'
  | 'invalidPath'
  | 'duplicatePath'
  | 'unknownFile'
  | 'serviceDisabled'
  | 'invalidMailUser'
  | 'passwordRequired'
  | 'duplicateMailbox'
  | 'unknownMailbox'
  | 'invalidMailAddress'
  | 'invalidHost'
  | 'duplicateSubinterface'
  | 'unknownSubinterface'
  | 'wirelessNeedsAccessPoint'
  | 'radioPortNeedsWireless'
  | 'bluetoothUnsupported'
  | 'bluetoothOff'
  | 'bluetoothPinMismatch'
  | 'bluetoothSameDevice'
  | 'bleUnsupported'
  | 'bleNeedsPeripheral'
  | 'invalidSsid'
  | 'invalidChannel'
  | 'invalidPassword'
  | 'invalidSecurity'
  | 'invalidRadius'
  | 'unknownArea'
  | 'unknownFloor'
  | 'lastFloor'
  | 'invalidUser'
  | 'textTooLong'
  | 'invalidMac'
  | 'macGroup'
  | 'macZero'
  | 'dnsForwarderSelf'
  | 'invalidAaaa'
  | 'dnsTxt'
  | 'dnsPriority'
  | 'dnsType'
  | 'cnameConflict'
  | 'cnameLoop'
  | 'noSfpModule'
  | 'invalidFault'
  | 'invalidDuplex'
  | 'duplexNotSerial'
  | 'notAnSfpSlot'
  | 'noFreeSfpSlot'
  | 'fiberNeedsSfp'
  | 'copperNeedsRj45'
  | 'notRackable'
  | 'notARack'
  | 'mediumNotSupported'
  | 'accessLineNeedsModem'
  | 'notSerialCapable'
  | 'invalidGroupSize'
  | 'notAModem'
  | 'invalidAsn'
  | 'duplicateNeighbor'
  | 'duplicateNetwork'
  | 'invalidArea'
  | 'invalidCost'
  | 'duplicateNat'
  | 'fileTooLarge'
  | 'invalidVlanColor'
  | 'notVrrpCapable'
  | 'invalidVrid'
  | 'vrrpNoAddress'
  | 'vrrpOutsideSubnet'
  | 'invalidVrrpPriority'
  | 'invalidVrrpTrack'
  | 'vrrpDuplicate'
  | 'tooManyVrrp'
  | 'unknownVrrp'
  | 'tooManyBackends'
  | 'duplicateBackend'
  | 'invalidLbWeight'
  | 'backendIsSelf'
  | 'invalidLbMethod'
  | 'notManageable'
  | 'invalidCommunity'
  | 'invalidInterval'
  | 'invalidAlertRule'
  | 'invalidFileName'
  | 'storageFull'
  | 'notAWlc'
  | 'invalidWlanId'
  | 'invalidProfileName'
  | 'duplicateWlanId'
  | 'duplicateProfileName'
  | 'duplicateSsid'
  | 'unknownWlan'
  | 'unknownApGroup'
  | 'invalidGroupName'
  | 'duplicateGroup'
  | 'deviceLocked'
  | 'notAFlowExporter'
  | 'notATelemetrySource'
  | 'invalidTelemetryPath'
  | 'notAMgmtApi'
  | 'unknownConfigPath'
  | 'invalidConfigValue'
  | 'invalidTimeout';

/** Fehler tragen nur Code und Parameter; die Oberfläche übersetzt sie. */
export interface TopologyError {
  code: ErrorCode;
  params?: Record<string, string | number>;
  /** Betroffenes Eingabefeld, damit die Oberfläche den Fehler dort anzeigen kann. */
  field?: string;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: TopologyError };

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T>(code: ErrorCode, params?: TopologyError['params']): Result<T> => ({
  ok: false,
  error: { code, params },
});

export const MAX_TITLE_LENGTH = 80;

/** Projektname setzen; leer = ohne Namen. */
export function setProjectTitle(t: Topology, title: string): Result<Topology> {
  const clean = title.trim().replace(/\s+/g, ' ');
  if (clean.length > MAX_TITLE_LENGTH) return fail('textTooLong', { max: MAX_TITLE_LENGTH });
  if ((t.title ?? '') === clean) return ok(t);
  const { title: _old, ...rest } = t;
  return ok(clean ? { title: clean, ...rest } : rest);
}

export function emptyTopology(): Topology {
  return { devices: [], cables: [], nextId: 1 };
}

export function getDevice(t: Topology, id: string): Device | undefined {
  return t.devices.find((d) => d.id === id);
}

export function getCable(t: Topology, id: string): Cable | undefined {
  return t.cables.find((c) => c.id === id);
}

export function cablesOf(t: Topology, deviceId: string): Cable[] {
  return t.cables.filter((c) => c.a.device === deviceId || c.b.device === deviceId);
}

export function cableAt(t: Topology, endpoint: Endpoint): Cable | undefined {
  const same = (e: Endpoint) => e.device === endpoint.device && e.iface === endpoint.iface;
  return t.cables.find((c) => same(c.a) || same(c.b));
}

/** Die Gegenseite eines Kabels aus Sicht von `deviceId`. */
export function otherEnd(cable: Cable, deviceId: string): Endpoint {
  return cable.a.device === deviceId ? cable.b : cable.a;
}

/** Erster freier RJ45-Anschluss (SFP-Einschübe sind für Glasfaser reserviert). */
export function freeInterface(t: Topology, device: Device): NetInterface | undefined {
  return device.interfaces.find((i) => !i.sfpSlot && !cableAt(t, { device: device.id, iface: i.index }));
}

/** RJ45-Anschlüsse eines Geräts (ohne SFP-Einschübe). */
export function copperPorts(device: Device): NetInterface[] {
  return device.interfaces.filter((i) => !i.sfpSlot);
}

export function deviceSeq(id: string): number {
  return Number(id.slice(1));
}

/** Kleinster freier Name der Form "<base> <n>". */
export function suggestName(t: Topology, base: string): string {
  const taken = new Set(t.devices.map((d) => d.name.toLowerCase()));
  let n = 1;
  while (taken.has(`${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
}

function checkName(t: Topology, name: string, selfId?: string): Result<string> {
  const trimmed = name.trim();
  if (!trimmed) return fail('nameEmpty');
  if (trimmed.length > MAX_NAME_LENGTH) return fail('nameTooLong', { max: MAX_NAME_LENGTH });
  const clash = t.devices.find((d) => d.id !== selfId && d.name.toLowerCase() === trimmed.toLowerCase());
  if (clash) return fail('nameTaken', { name: trimmed });
  return ok(trimmed);
}

function makeInterfaces(seq: number, from: number, to: number): NetInterface[] {
  const list: NetInterface[] = [];
  for (let i = from; i < to; i++) list.push({ index: i, mac: macFor(seq, i) });
  return list;
}

/**
 * Ändert ein Gerät. Gesperrte Geräte (`locked`) werden **nicht** verändert – das schützt ein
 * vorgegebenes Startnetz (z.B. in einer Prüfung) zentral vor Umbau. Nur `force` (für das Setzen
 * von Farbe und Sperre selbst) hebt das auf. Weil fast alle Geräteänderungen hierüber laufen,
 * gilt der Schutz überall, auch serverseitig.
 */
function updateDevice(t: Topology, id: string, change: (d: Device) => Device, opts?: { force?: boolean }): Topology {
  return {
    ...t,
    devices: t.devices.map((d) => {
      if (d.id !== id) return d;
      if (d.locked && !opts?.force) return d;
      return change(d);
    }),
  };
}

/** Ausstattung eines neuen Geräts, wie sie im Shop gewählt wird. */
export interface DeviceOptions {
  /** Anzahl RJ45-Anschlüsse statt des Standards. */
  ports?: number;
  /** Zusätzliche serielle Anschlüsse (nur Router). */
  serialPorts?: number;
  /** SFP-Einschübe statt des Standards. */
  sfpSlots?: number;
  modem?: ModemKind;
  groupSize?: number;
  variant?: string;
}

/** Router und CPE können Adressen übersetzen (NAT, Portweiterleitung). */
export function natCapable(device: Device): boolean {
  return isRouterLike(device.type) || device.type === 'cpe';
}

/**
 * Werkseinstellung einer CPE (Internet-Box), wie bei echten Geräten:
 * LAN 192.168.1.1/24, DHCP-Server für .100–.199, NAT am WAN-Anschluss.
 * Die WAN-Adresse und das Gateway des Providers trägt man selbst ein.
 */
function cpeDefaults(device: Device): Partial<Device> {
  return {
    interfaces: device.interfaces.map((i) => (i.index === 0 ? { ...i, nat: true } : i.index === 1 ? { ...i, ip: '192.168.1.1', mask: '255.255.255.0' } : i)),
    dhcpServer: { start: '192.168.1.100', end: '192.168.1.199', gateway: '192.168.1.1', dns: '192.168.1.1', leaseTime: 3600 },
  };
}

/**
 * Firewall ab Werk: zustandsbehaftet, von innen (LAN, DMZ, OPT) nach aussen
 * erlaubt, alles andere gesperrt. Antworten kommen dank Zustand zurück; neue
 * Verbindungen vom WAN brauchen eine eigene Regel.
 */
export function firewallDefaults(device: Pick<Device, 'interfaces'>): FirewallConfig {
  const inside = device.interfaces.filter((i) => i.index > 0 && !i.sfpSlot && !i.serial);
  return { rules: inside.map((i) => ({ action: 'allow', protocol: 'any', src: 'any', dst: 'any', iface: i.index })), defaultAction: 'deny' };
}

/** Zone eines Firewall-Anschlusses: 0 WAN, 1 LAN, 2 DMZ, weitere OPT1, OPT2 … */
export function firewallZone(index: number): string {
  return index === 0 ? 'WAN' : index === 1 ? 'LAN' : index === 2 ? 'DMZ' : `OPT${index - 2}`;
}

/**
 * Standardgateway eines Vermittlungsgeräts (z.B. das Gateway des Providers an
 * der CPE): ersetzt die Route 0.0.0.0/0; leer entfernt sie.
 */
export function setDefaultGateway(t: Topology, id: string, gateway: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.unmanaged) return fail('unmanagedSwitch');
  if (DEVICE_SPECS[device.type].role === 'endpoint' || device.type === 'accesspoint' || device.type === 'modem') return fail('notARouter');
  const value = gateway.trim();
  if (value && parseIp(value) === null) return { ok: false, error: { code: 'invalidIp', params: { value }, field: 'gateway' } };
  const others = (device.routes ?? []).filter((r) => parseMask(r.mask) !== 0);
  const routes = value ? [...others, { network: '0.0.0.0', mask: '0.0.0.0', gateway: value }] : others;
  return ok(updateDevice(t, id, (d) => (routes.length ? { ...d, routes } : without(d, 'routes'))));
}

export function addDevice(
  t: Topology,
  type: DeviceType,
  name: string,
  position: Point,
  options: DeviceOptions = {},
): Result<{ topology: Topology; id: string }> {
  const checked = checkName(t, name);
  if (!checked.ok) return checked;
  const spec = DEVICE_SPECS[type];
  const seq = t.nextId;
  const copperCount = Math.min(spec.maxInterfaces, Math.max(spec.minInterfaces, options.ports ?? spec.defaultInterfaces));
  const serialCount = type === 'router' ? Math.max(0, Math.min(4, spec.maxInterfaces - copperCount, options.serialPorts ?? 0)) : 0;
  const slotCount = Math.max(0, Math.min(8, options.sfpSlots ?? spec.sfpSlots ?? 0));
  // Reihenfolge: Ethernet-Buchsen, serielle Anschlüsse, SFP-Einschübe.
  const ethernet = makeInterfaces(seq, 0, copperCount);
  const serial = makeInterfaces(seq, copperCount, copperCount + serialCount).map((i) => ({ ...i, serial: true }));
  const slots = makeInterfaces(seq, copperCount + serialCount, copperCount + serialCount + slotCount).map((i) => ({ ...i, sfpSlot: true }));
  const device: Device = {
    id: `d${seq}`,
    type,
    name: checked.value,
    position: { ...position },
    interfaces: [...ethernet, ...serial, ...slots],
    ...(options.variant ? { variant: options.variant } : {}),
  };
  if (type === 'clientgroup') {
    device.dhcp = true;
    device.groupSize = Math.min(MAX_GROUP_SIZE, Math.max(2, options.groupSize ?? DEFAULT_GROUP_SIZE));
  }
  if ((type === 'modem' || type === 'cpe') && options.modem) device.modem = { kind: options.modem };
  if (type === 'cpe') Object.assign(device, cpeDefaults(device));
  if (type === 'firewall') device.firewall = firewallDefaults(device);
  // Neue Switches führen eine VLAN-Datenbank: Weitergeleitet wird nur, was angelegt ist.
  if (isSwitchType(type)) device.vlanDb = [];
  return ok({ topology: { ...t, devices: [...t.devices, device], nextId: seq + 1 }, id: device.id });
}

export function moveDevice(t: Topology, id: string, position: Point): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.position.x === position.x && device.position.y === position.y) return ok(t);
  return ok(updateDevice(t, id, (d) => ({ ...d, position: { ...position } })));
}

/** Farbmarkierung (Tag) eines Geräts setzen oder entfernen. Wirkt auch bei gesperrten Geräten. */
export function setDeviceColor(t: Topology, id: string, color: TagColor | null): Result<Topology> {
  if (!getDevice(t, id)) return fail('unknownDevice');
  return ok(
    updateDevice(
      t,
      id,
      (d) => {
        const next = { ...d };
        if (color) next.color = color;
        else delete next.color;
        return next;
      },
      { force: true },
    ),
  );
}

/** Gerät sperren (kein Verschieben/Löschen/Ändern) oder entsperren. */
export function setDeviceLocked(t: Topology, id: string, locked: boolean): Result<Topology> {
  if (!getDevice(t, id)) return fail('unknownDevice');
  return ok(
    updateDevice(
      t,
      id,
      (d) => {
        const next = { ...d };
        if (locked) next.locked = true;
        else delete next.locked;
        return next;
      },
      { force: true },
    ),
  );
}

export function renameDevice(t: Topology, id: string, name: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  const checked = checkName(t, name, id);
  if (!checked.ok) return checked;
  if (checked.value === device.name) return ok(t);
  const renamed = updateDevice(t, id, (d) => ({ ...d, name: checked.value }));
  if (device.type !== 'accesspoint') return ok(renamed);
  // Zuordnungen zu AP-Gruppen auf Controllern gelten nach AP-Namen: mit umbenennen.
  const old = device.name.toLowerCase();
  return ok({
    ...renamed,
    devices: renamed.devices.map((d) =>
      d.wlc?.aps?.some((a) => a.ap.toLowerCase() === old) ? { ...d, wlc: { ...d.wlc, aps: d.wlc.aps.map((a) => (a.ap.toLowerCase() === old ? { ...a, ap: checked.value } : a)) } } : d,
    ),
  });
}

export function removeDevice(t: Topology, id: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.locked) return fail('deviceLocked');
  return ok({
    ...t,
    devices: t.devices.filter((d) => d.id !== id),
    cables: t.cables.filter((c) => c.a.device !== id && c.b.device !== id),
  });
}

/**
 * Passt ein Medium an einen Anschluss? Feste Anschlüsse (SFP-Einschub, serieller
 * Port, Funkplatz des Access Points, WAN des Modems) verlangen ihr Medium;
 * normale Buchsen nehmen TP-Kabel. Das Internet (Provider) nimmt jede Zugangsleitung.
 */
export function portAccepts(device: Device, iface: number, medium: Medium): boolean {
  const port = device.interfaces[iface];
  if (!port) return false;
  const fixed = portMedium(device, iface);
  if (fixed) return fixed === medium && (!port.sfpSlot || !!port.sfp);
  if (device.type === 'internet') return medium !== 'wireless' && medium !== 'bluetooth' && medium !== 'ble';
  // BLE-Sensor: nur Bluetooth Low Energy, kein Kabel.
  if (device.type === 'sensor') return medium === 'ble';
  return medium === 'tp' || (medium === 'wireless' && isWifiCapable(device.type)) || (medium === 'bluetooth' && canBluetooth(device.type)) || (medium === 'ble' && canBle(device.type));
}

/** Passender freier Anschluss für ein Medium. */
export function freeInterfaceFor(t: Topology, device: Device, medium: Medium): NetInterface | undefined {
  return device.interfaces.find((i) => !cableAt(t, { device: device.id, iface: i.index }) && portAccepts(device, i.index, medium));
}

/** Warum kein Anschluss frei ist: Medium passt nirgends, SFP-Modul fehlt oder alles belegt. */
export function noPortError(t: Topology, device: Device, medium: Medium): ErrorCode {
  if (medium === 'fiber' && (device.interfaces.some((i) => i.sfpSlot && !i.sfp) || canHaveSfp(device.type))) return 'noSfpModule';
  const anyPort = device.interfaces.some((i) => {
    if (portAccepts(device, i.index, medium)) return true;
    return medium === 'fiber' && !!i.sfpSlot;
  });
  return anyPort ? 'noFreeInterface' : 'mediumNotSupported';
}

function checkMedium(a: Device, b: Device, medium: Medium): ErrorCode | null {
  if (medium === 'wireless') {
    const wifiCapable = (d: Device) => d.type === 'accesspoint' || isWifiCapable(d.type);
    if (!(a.type === 'accesspoint' || b.type === 'accesspoint') || !wifiCapable(a) || !wifiCapable(b)) return 'wirelessNeedsAccessPoint';
  }
  if (medium === 'coax' || medium === 'dsl' || medium === 'cellular') {
    const modem = a.type === 'modem' || a.type === 'cpe' ? a : b.type === 'modem' || b.type === 'cpe' ? b : null;
    const other = modem === a ? b : a;
    if (!modem || other.type !== 'internet') return 'accessLineNeedsModem';
  }
  if (medium === 'bluetooth' && (!canBluetooth(a.type) || !canBluetooth(b.type))) return 'bluetoothUnsupported';
  if (medium === 'ble') {
    if (!canBle(a.type) || !canBle(b.type)) return 'bleUnsupported';
    // Genau eine Seite ist das Peripheriegerät (Sensor); zwei Zentralen oder zwei Sensoren gehen nicht.
    if ((a.type === 'sensor') === (b.type === 'sensor')) return 'bleNeedsPeripheral';
  }
  return null;
}

/** Verbindet zwei Geräte über deren jeweils ersten freien (zum Medium passenden) Anschluss. */
/** CPE: zum Provider (Internet, Modem) der WAN-Anschluss, sonst zuerst die LAN-Buchsen. */
function freeCpePort(t: Topology, device: Device, medium: Medium, peer: Device): NetInterface | undefined {
  const free = freeInterfacesFor(t, device, medium);
  const towardsProvider = peer.type === 'internet' || peer.type === 'modem';
  return free.find((i) => (i.index === 0) === towardsProvider) ?? free[0];
}

/** Freie Anschlüsse eines Geräts, die das Medium annehmen (für die Auswahl beim Verbinden). */
export function freeInterfacesFor(t: Topology, device: Device, medium: Medium): NetInterface[] {
  return device.interfaces.filter((i) => !cableAt(t, { device: device.id, iface: i.index }) && portAccepts(device, i.index, medium));
}

/**
 * Verbindet zwei Geräte. Ohne `ports` nimmt es je den ersten freien passenden
 * Anschluss; mit `ports` die gewählten (müssen frei sein und passen).
 */
export function connect(t: Topology, aId: string, bId: string, medium: Medium = 'tp', ports: { a?: number; b?: number } = {}): Result<{ topology: Topology; id: string }> {
  const a = getDevice(t, aId);
  const b = getDevice(t, bId);
  if (!a || !b) return fail('unknownDevice');
  if (a.id === b.id) return fail('sameDevice');
  // Mehrere Kabel zwischen denselben Geräten sind erlaubt: Port-Channel (Link Aggregation) oder Schleifen.
  const mediumIssue = checkMedium(a, b, medium);
  if (mediumIssue) return fail(mediumIssue);
  // Schleifen zwischen Switches sind erlaubt: Ohne Spanning Tree zeigt die Simulation den Broadcast-Sturm.
  const pick = (d: Device, wanted: number | undefined, peer: Device): Result<NetInterface> => {
    if (wanted === undefined) {
      const free = d.type === 'cpe' ? freeCpePort(t, d, medium, peer) : freeInterfaceFor(t, d, medium);
      return free ? ok(free) : fail(noPortError(t, d, medium), { device: d.name });
    }
    const port = d.interfaces[wanted];
    if (!port) return fail('unknownInterface');
    if (cableAt(t, { device: d.id, iface: wanted })) return fail('interfaceInUse', { device: d.name, index: wanted });
    if (!portAccepts(d, wanted, medium)) return fail('mediumNotSupported', { device: d.name });
    return ok(port);
  };
  const pa = pick(a, ports.a, b);
  if (!pa.ok) return pa;
  const pb = pick(b, ports.b, a);
  if (!pb.ok) return pb;
  const ia = pa.value;
  const ib = pb.value;
  const cable: Cable = {
    id: `c${t.nextId}`,
    a: { device: a.id, iface: ia.index },
    b: { device: b.id, iface: ib.index },
    ...(medium !== 'tp' ? { medium } : {}),
  };
  return ok({ topology: { ...t, cables: [...t.cables, cable], nextId: t.nextId + 1 }, id: cable.id });
}

/** Würde eine Verbindung eine Schleife zwischen Switches ohne Spanning Tree schliessen? (für Warnungen) */
export function wouldLoopWithoutStp(t: Topology, aId: string, bId: string): boolean {
  const a = getDevice(t, aId);
  const b = getDevice(t, bId);
  return !!a && !!b && isBridge(a) && isBridge(b) && bridged(t, a.id, b.id) && !stpProtects(t, a.id);
}

/** Medium einer bestehenden Verbindung ändern, sofern beide Anschlüsse es annehmen. */
export function setCableMedium(t: Topology, id: string, medium: Medium): Result<Topology> {
  const cable = getCable(t, id);
  if (!cable) return fail('unknownCable');
  const a = getDevice(t, cable.a.device);
  const b = getDevice(t, cable.b.device);
  if (!a || !b) return fail('unknownDevice');
  const issue = checkMedium(a, b, medium);
  if (issue) return fail(issue);
  for (const [d, iface] of [[a, cable.a.iface], [b, cable.b.iface]] as const) {
    const port = d.interfaces[iface];
    if (portAccepts(d, iface, medium)) continue;
    if (medium === 'fiber' && !port?.sfpSlot && d.type !== 'internet') return fail('fiberNeedsSfp', { device: d.name });
    if (medium === 'fiber' && port?.sfpSlot && !port.sfp) return fail('noSfpModule', { device: d.name });
    if (medium !== 'fiber' && port?.sfpSlot) return fail('copperNeedsRj45', { device: d.name });
    if (d.type === 'accesspoint') return fail('radioPortNeedsWireless');
    return fail('mediumNotSupported', { device: d.name });
  }
  return ok({
    ...t,
    cables: t.cables.map((c) => {
      if (c.id !== id) return c;
      const { medium: _m, ...rest } = c;
      return medium === 'tp' ? rest : { ...rest, medium };
    }),
  });
}

/**
 * Switches und Modems leiten Broadcasts an alle Ports weiter. Ohne Spanning
 * Tree würde eine Schleife zwischen ihnen einen endlosen Broadcast-Sturm
 * auslösen, darum erlaubt der Editor Schleifen nur, wenn alle beteiligten
 * Switches Spanning Tree aktiv haben.
 */
export function isBridge(device: Device): boolean {
  return isSwitchType(device.type) || device.type === 'modem' || device.type === 'accesspoint';
}

/** Alle Switches und Modems, die über Switch-/Modem-Verbindungen mit `from` zusammenhängen. */
function bridgeComponent(t: Topology, from: string): Device[] {
  const seen = new Set([from]);
  const queue = [from];
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    for (const cable of cablesOf(t, id)) {
      const next = otherEnd(cable, id).device;
      const device = getDevice(t, next);
      if (device && isBridge(device) && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return [...seen].flatMap((id) => getDevice(t, id) ?? []);
}

/** Schleifen sind sicher, wenn jeder Switch im Verbund Spanning Tree spricht (Modems können das nicht). */
function stpProtects(t: Topology, from: string): boolean {
  return bridgeComponent(t, from).every((d) => isSwitchType(d.type) && d.stp);
}

function bridged(t: Topology, from: string, to: string): boolean {
  const seen = new Set([from]);
  const queue = [from];
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    if (id === to) return true;
    for (const cable of cablesOf(t, id)) {
      const next = otherEnd(cable, id).device;
      const device = getDevice(t, next);
      if (device && isBridge(device) && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return false;
}

/** Erstes Kabel, das eine Schleife zwischen Switches/Modems schliesst (für geladene Dateien). */
export function findSwitchLoop(t: Topology): Cable | undefined {
  const parent = new Map<string, string>();
  const root = (id: string): string => {
    let r = id;
    while (parent.get(r) && parent.get(r) !== r) r = parent.get(r)!;
    return r;
  };
  for (const cable of t.cables) {
    const a = getDevice(t, cable.a.device);
    const b = getDevice(t, cable.b.device);
    if (!a || !b || !isBridge(a) || !isBridge(b)) continue;
    const ra = root(a.id);
    const rb = root(b.id);
    if (ra === rb) {
      if (stpProtects(t, a.id)) continue;
      return cable;
    }
    parent.set(ra, rb);
  }
  return undefined;
}

// --- VLAN und Spanning Tree --------------------------------------------------

function switchDevice(t: Topology, id: string): Result<Device> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!isSwitchType(device.type)) return fail('notASwitch');
  if (device.unmanaged) return fail('unmanagedSwitch');
  return ok(device);
}

/** Switch mit Verwaltung (Konsole, VLANs, STP, Verwaltungsadresse)? Alle anderen Geräte gelten als verwaltbar. */
export const isManaged = (device: Pick<Device, 'unmanaged'>): boolean => !device.unmanaged;

/** Geräte-Einstellungen, die ein unmanaged Switch nicht hat (werden beim Umstellen entfernt). */
const MANAGED_DEVICE_FIELDS = ['routes', 'stp', 'stpPriority', 'stpMode', 'dhcpSnooping', 'syslog', 'ntp', 'snmp', 'snmpManager', 'svis', 'vlanDb', 'vlanNames', 'cli', 'startupConfig', 'acls', 'qos'] as const;
/** Port-Einstellungen, die ein unmanaged Switch nicht hat. */
const MANAGED_PORT_FIELDS = ['vlan', 'trunk', 'allowedVlans', 'nativeVlan', 'channel', 'channelMode', 'aclIn', 'aclOut', 'dhcpTrusted', 'portSecurity', 'ipSourceGuard', 'bpduGuard', 'shutdown', 'poeOff', 'rate', 'description'] as const;

/** Unmanaged machen: alle Verwaltungs-Einstellungen entfernen (VLANs, STP, Adresse, Schutz, Konsole). */
export function stripManaged(device: Device): Device {
  const next: Record<string, unknown> = { ...device, unmanaged: true };
  for (const k of MANAGED_DEVICE_FIELDS) delete next[k];
  next.interfaces = device.interfaces.map((i) => {
    const port: Record<string, unknown> = { ...i };
    for (const k of MANAGED_PORT_FIELDS) delete port[k];
    return port;
  });
  return next as unknown as Device;
}

/**
 * Switch auf unmanaged oder managed umstellen. Nur Layer-2-Switches; beim Umstellen auf
 * unmanaged gehen VLANs, Spanning Tree, Verwaltungsadresse, Schutz und Konsole verloren.
 */
export function setUnmanaged(t: Topology, id: string, unmanaged: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'switch') return fail('notASwitch');
  return ok(updateDevice(t, id, (d) => (unmanaged ? stripManaged(d) : without(d, 'unmanaged'))));
}

function updatePort(t: Topology, id: string, index: number, change: (i: NetInterface) => NetInterface): Topology {
  return updateDevice(t, id, (d) => ({ ...d, interfaces: d.interfaces.map((i) => (i.index === index ? change(i) : i)) }));
}

// --- VLAN-Datenbank ----------------------------------------------------------------

/** Kennt der Switch das VLAN? VLAN 1 immer; ohne Datenbank (ältere Dateien) jedes. */
export function vlanExists(device: Pick<Device, 'vlanDb'>, vlan: number): boolean {
  return vlan === 1 || !device.vlanDb || device.vlanDb.includes(vlan);
}

/** VLANs, die ein Switch verwendet (Ports, Trunks, SVIs, Namen) – Grundlage für die Datenbank älterer Dateien. */
export function usedVlans(device: Device): number[] {
  const set = new Set<number>();
  for (const p of device.interfaces) {
    if (!p.trunk && p.vlan) set.add(p.vlan);
    for (const v of p.allowedVlans ?? []) set.add(v);
    if (p.nativeVlan) set.add(p.nativeVlan);
  }
  for (const s of device.svis ?? []) set.add(s.vlan);
  for (const n of device.vlanNames ?? []) set.add(n.vlan);
  set.delete(1);
  return [...set].sort((a, b) => a - b);
}

const validVlanId = (vlan: number) => Number.isInteger(vlan) && vlan >= 1 && vlan <= 4094;

/** Datenbank mit diesen VLANs ergänzen; eine ältere Datei ohne Datenbank bekommt dabei alle verwendeten. */
function withVlans(device: Device, add: number[]): Device {
  const base = device.vlanDb ?? usedVlans(device);
  const next = [...new Set([...base, ...add.filter((v) => v !== 1)])].sort((a, b) => a - b);
  return { ...device, vlanDb: next };
}

/** VLAN anlegen («vlan 20»). */
export function createVlan(t: Topology, id: string, vlan: number): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  if (!validVlanId(vlan)) return fail('invalidVlan');
  return ok(updateDevice(t, id, (d) => withVlans(d, [vlan])));
}

/**
 * VLAN löschen («no vlan 20»): Name und Eintrag verschwinden. Ports bleiben im
 * VLAN, sind aber inaktiv, bis es wieder angelegt wird (wie bei Cisco).
 */
export function deleteVlan(t: Topology, id: string, vlan: number): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  if (vlan === 1) return fail('defaultVlan');
  if (!validVlanId(vlan)) return fail('invalidVlan');
  return ok(
    updateDevice(t, id, (d) => {
      const names = (d.vlanNames ?? []).filter((n) => n.vlan !== vlan);
      const { vlanNames: _n, ...rest } = withVlans(d, []);
      return { ...rest, vlanDb: (rest.vlanDb ?? []).filter((v) => v !== vlan), ...(names.length ? { vlanNames: names } : {}) };
    }),
  );
}

/** VLAN eines Access-Ports (1–4094); VLAN 1 wird nicht gespeichert. Ein unbekanntes VLAN wird angelegt (wie Cisco). */
export function setPortVlan(t: Topology, id: string, index: number, vlan: number): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  if (!device.value.interfaces[index]) return fail('unknownInterface');
  if (!validVlanId(vlan)) return fail('invalidVlan');
  const next = updatePort(t, id, index, (i) => {
    const { vlan: _v, ...base } = i;
    return vlan === 1 ? base : { ...base, vlan };
  });
  return ok(vlanExists(device.value, vlan) ? next : updateDevice(next, id, (d) => withVlans(d, [vlan])));
}

/** Voice-VLAN eines Access-Ports (null = keines). Muss sich vom Daten-VLAN unterscheiden; unbekannt → angelegt. */
export function setVoiceVlan(t: Topology, id: string, index: number, vlan: number | null): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  const iface = device.value.interfaces[index];
  if (!iface) return fail('unknownInterface');
  if (vlan !== null && (!validVlanId(vlan) || vlan === (iface.vlan ?? 1) || iface.trunk)) return fail('invalidVlan');
  const next = updatePort(t, id, index, (i) => {
    const { voiceVlan: _v, ...base } = i;
    return vlan === null ? base : { ...base, voiceVlan: vlan };
  });
  return ok(vlan === null || vlanExists(device.value, vlan) ? next : updateDevice(next, id, (d) => withVlans(d, [vlan])));
}

/** Erlaubte VLANs eines Trunks; null = alle. */
export function setTrunkAllowed(t: Topology, id: string, index: number, vlans: number[] | null): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  if (!device.value.interfaces[index]) return fail('unknownInterface');
  if (vlans && !vlans.every(validVlanId)) return fail('invalidVlan');
  const list = vlans ? [...new Set(vlans)].sort((a, b) => a - b) : null;
  return ok(updatePort(t, id, index, (i) => (list === null ? without(i, 'allowedVlans') : { ...i, allowedVlans: list })));
}

/** VLAN ohne Tag auf einem Trunk (Native VLAN); 1 = Standard. */
export function setTrunkNative(t: Topology, id: string, index: number, vlan: number): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  if (!device.value.interfaces[index]) return fail('unknownInterface');
  if (!validVlanId(vlan)) return fail('invalidVlan');
  return ok(updatePort(t, id, index, (i) => (vlan === 1 ? without(i, 'nativeVlan') : { ...i, nativeVlan: vlan })));
}

/**
 * Port einem Port-Channel zuweisen («channel-group 1 mode active») oder ihn
 * herauslösen (null). Alle Ports eines Channels sollten gleich eingestellt sein
 * (VLAN bzw. Trunk); sonst stellt die Simulation abweichende Ports aus.
 */
export function setPortChannel(t: Topology, id: string, index: number, channel: number | null, mode: ChannelMode = 'active'): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  if (device.value.type === 'accesspoint') return fail('notASwitch');
  if (!device.value.interfaces[index]) return fail('unknownInterface');
  if (channel !== null && (!Number.isInteger(channel) || channel < 1 || channel > MAX_CHANNEL)) return fail('invalidChannel', { max: MAX_CHANNEL });
  if (!CHANNEL_MODES.includes(mode)) return fail('invalidChannel', { max: MAX_CHANNEL });
  return ok(
    updatePort(t, id, index, (i) => {
      const { channel: _c, channelMode: _m, ...base } = i;
      return channel === null ? base : { ...base, channel, ...(mode !== 'active' ? { channelMode: mode } : {}) };
    }),
  );
}

/**
 * NAS: alle Anschlüsse zu einem LACP-Team bündeln (Channel 1, eine gemeinsame Adresse) oder das
 * Team auflösen (Anschlüsse wieder einzeln adressierbar). Die Gegenseite (Switch) braucht eine
 * passende channel-group. Nur für den NAS.
 */
export function setNasTeam(t: Topology, id: string, on: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'nas') return fail('notAnEndpoint');
  return ok(
    updateDevice(t, id, (d) => ({
      ...d,
      interfaces: d.interfaces.map((i) => {
        const { channel: _c, channelMode: _m, ...base } = i;
        return on ? { ...base, channel: 1 } : base;
      }),
    })),
  );
}

/** Ist der NAS als LACP-Team gebündelt (mindestens ein Anschluss in einem Channel)? */
export function isNasTeam(device: Device): boolean {
  return device.type === 'nas' && device.interfaces.some((i) => i.channel);
}

/** Ports eines Port-Channels (Index aufsteigend). */
export function channelMembers(device: Device, channel: number): number[] {
  return device.interfaces.filter((i) => i.channel === channel).map((i) => i.index);
}

/** Darf ein Trunk dieses VLAN übertragen? */
export function trunkAllows(iface: Pick<NetInterface, 'allowedVlans'>, vlan: number): boolean {
  return !iface.allowedVlans || iface.allowedVlans.includes(vlan);
}

export function setPortTrunk(t: Topology, id: string, index: number, trunk: boolean): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  if (!device.value.interfaces[index]) return fail('unknownInterface');
  return ok(
    updatePort(t, id, index, (i) => {
      const { trunk: _t, ...base } = i;
      return trunk ? { ...base, trunk: true } : base;
    }),
  );
}

/** Spanning Tree ein- oder ausschalten; ausschalten nur, wenn dadurch keine ungeschützte Schleife entsteht. */
export function setStp(t: Topology, id: string, enabled: boolean): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  const next = updateDevice(t, id, (d) => {
    const { stp: _s, ...rest } = d;
    return enabled ? { ...rest, stp: true } : rest;
  });
  // Ohne STP bleibt eine Schleife erlaubt; die Simulation zeigt dann den Broadcast-Sturm.
  return ok(next);
}

/** Spanning-Tree-Variante: klassisches STP oder Rapid Spanning Tree (RSTP). */
export function setStpMode(t: Topology, id: string, mode: 'stp' | 'rstp'): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  return ok(updateDevice(t, id, (d) => (mode === 'rstp' ? { ...d, stpMode: 'rstp' as const } : without(d, 'stpMode'))));
}

/** Höchstzahl MAC-Adressen bei der Port-Sicherheit. */
export const MAX_PORT_MACS = 64;

/** DHCP-Snooping am Switch ein- oder ausschalten. */
export function setDhcpSnooping(t: Topology, id: string, enabled: boolean): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  return ok(updateDevice(t, id, (d) => (enabled ? { ...d, dhcpSnooping: true } : without(d, 'dhcpSnooping'))));
}

/** Port als vertrauenswürdig für DHCP-Snooping markieren (dort hängt der DHCP-Server oder der Uplink). */
export function setDhcpTrusted(t: Topology, id: string, iface: number, trusted: boolean): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  if (!device.value.interfaces.some((i) => i.index === iface)) return fail('unknownInterface');
  return ok(updateDevice(t, id, (d) => ({ ...d, interfaces: d.interfaces.map((i) => (i.index !== iface ? i : trusted ? { ...i, dhcpTrusted: true } : without(i, 'dhcpTrusted'))) })));
}

/** Port-Sicherheit: höchstens `max` MAC-Adressen am Port; null schaltet sie aus. */
export function setPortSecurity(t: Topology, id: string, iface: number, max: number | null): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  if (!device.value.interfaces.some((i) => i.index === iface)) return fail('unknownInterface');
  if (max !== null && (!Number.isInteger(max) || max < 1 || max > MAX_PORT_MACS)) return fail('invalidPortSecurity', { max: MAX_PORT_MACS });
  return ok(updateDevice(t, id, (d) => ({ ...d, interfaces: d.interfaces.map((i) => (i.index !== iface ? i : max === null ? without(i, 'portSecurity') : { ...i, portSecurity: max })) })));
}

/** IP Source Guard am Port ein- oder ausschalten (wirkt nur mit DHCP-Snooping). */
export function setIpSourceGuard(t: Topology, id: string, iface: number, on: boolean): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  if (!device.value.interfaces.some((i) => i.index === iface)) return fail('unknownInterface');
  return ok(updateDevice(t, id, (d) => ({ ...d, interfaces: d.interfaces.map((i) => (i.index !== iface ? i : on ? { ...i, ipSourceGuard: true } : without(i, 'ipSourceGuard'))) })));
}

/** BPDU Guard an einem Switch-Zugangsport ein- oder ausschalten: empfängt der Port ein STP-BPDU, wird er stillgelegt (err-disabled). */
export function setBpduGuard(t: Topology, id: string, iface: number, on: boolean): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  if (!device.value.interfaces.some((i) => i.index === iface)) return fail('unknownInterface');
  return ok(updateDevice(t, id, (d) => ({ ...d, interfaces: d.interfaces.map((i) => (i.index !== iface ? i : on ? { ...i, bpduGuard: true } : without(i, 'bpduGuard'))) })));
}

/** 802.1X-Portkontrolle an einem Switch-Zugangsport ein- oder ausschalten (IEEE 802.1X). */
export function setDot1x(t: Topology, id: string, iface: number, on: boolean): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  if (!device.value.interfaces.some((i) => i.index === iface)) return fail('unknownInterface');
  return ok(updateDevice(t, id, (d) => ({ ...d, interfaces: d.interfaces.map((i) => (i.index !== iface ? i : on ? { ...i, dot1x: true } : without(i, 'dot1x'))) })));
}

/** Geräte, die LLDP sprechen (IEEE 802.1AB): Switches, Router/Firewalls, Access Points und Endgeräte (Stationen). */
export function canLldp(type: DeviceType): boolean {
  return (
    type === 'switch' ||
    type === 'l3switch' ||
    type === 'router' ||
    type === 'firewall' ||
    type === 'accesspoint' ||
    type === 'pc' ||
    type === 'notebook' ||
    type === 'server' ||
    type === 'nas' ||
    type === 'smartphone'
  );
}

/** Geräte mit Bluetooth (Nahbereichsfunk, IEEE 802.15.1 «klassisch»): Smartphone, Notebook, PC, Drucker. */
export function canBluetooth(type: DeviceType): boolean {
  return type === 'smartphone' || type === 'notebook' || type === 'pc' || type === 'printer';
}

/** Geräte mit Bluetooth Low Energy: Sensor (Peripheriegerät) und die Zentralen Smartphone, Notebook, PC. */
export function canBle(type: DeviceType): boolean {
  return type === 'sensor' || type === 'smartphone' || type === 'notebook' || type === 'pc';
}

/** LLDP (IEEE 802.1AB) am Switch/Router ein- oder ausschalten: stellt sich am Port vor und sammelt Nachbarn. */
export function setLldp(t: Topology, id: string, on: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canLldp(device.type)) return fail('notASwitch');
  return ok(updateDevice(t, id, (d) => (on ? { ...d, lldp: true } : without(d, 'lldp'))));
}

/** Höchstzahl SPAN-Sitzungen je Switch. */
export const MAX_MONITOR_SESSIONS = 4;

function validSessionId(session: number): boolean {
  return Number.isInteger(session) && session >= 1 && session <= 66;
}

/** Eine SPAN-Sitzung ändern (anlegen, falls neu) und die Liste sauber zusammensetzen. */
function putMonitor(t: Topology, id: string, d: Device, session: number, patch: Partial<MonitorSession>): Result<Topology> {
  const others = (d.monitors ?? []).filter((m) => m.id !== session);
  if (!d.monitors?.some((m) => m.id === session) && others.length >= MAX_MONITOR_SESSIONS) return fail('tooManyMonitors');
  const prev = d.monitors?.find((m) => m.id === session);
  const next: MonitorSession = { id: session, direction: 'both', ...prev, ...patch };
  if (next.source !== undefined && next.source === next.destination) return fail('sameMonitorPort');
  const monitors = [...others, next].sort((a, b) => a.id - b.id);
  return ok(updateDevice(t, id, (dev) => ({ ...dev, monitors })));
}

/** SPAN-Quelle setzen: Welcher Port (und welche Richtung) überwacht wird. */
export function setMonitorSource(t: Topology, id: string, session: number, source: number, direction: MonitorDirection): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  if (!validSessionId(session)) return fail('invalidSession');
  if (!device.value.interfaces.some((i) => i.index === source)) return fail('unknownInterface');
  if (direction !== 'rx' && direction !== 'tx' && direction !== 'both') return fail('invalidSession');
  return putMonitor(t, id, device.value, session, { source, direction });
}

/** SPAN-Ziel setzen: An welchem Port der Analyse-Rechner mitschneidet. */
export function setMonitorDestination(t: Topology, id: string, session: number, destination: number): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  if (!validSessionId(session)) return fail('invalidSession');
  if (!device.value.interfaces.some((i) => i.index === destination)) return fail('unknownInterface');
  return putMonitor(t, id, device.value, session, { destination });
}

/** Eine SPAN-Sitzung entfernen. */
export function removeMonitorSession(t: Topology, id: string, session: number): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  const monitors = (device.value.monitors ?? []).filter((m) => m.id !== session);
  return ok(updateDevice(t, id, (dev) => (monitors.length ? { ...dev, monitors } : without(dev, 'monitors'))));
}

/** Höchstzahl IP-SLA-Proben je Gerät. */
export const MAX_SLA_PROBES = 8;

/** Geräte, die Verfügbarkeit messen können (IP SLA): Router und Firewall. */
export function canSla(type: DeviceType): boolean {
  return isRouterLike(type);
}

/** Verfügbarkeitsmessung (IP SLA) setzen: ICMP-Echo-Probe an ein Ziel mit Messintervall. */
export function setSlaProbe(t: Topology, id: string, probe: SlaProbe): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canSla(device.type)) return fail('notARouter');
  if (!Number.isInteger(probe.id) || probe.id < 1 || probe.id > 2147483647) return fail('invalidSession');
  if (parseIp(probe.target) === null) return fail('invalidIp', { value: probe.target });
  if (!Number.isFinite(probe.interval) || probe.interval < 1 || probe.interval > 300) return fail('invalidNetwork');
  const others = (device.slaProbes ?? []).filter((p) => p.id !== probe.id);
  if (!device.slaProbes?.some((p) => p.id === probe.id) && others.length >= MAX_SLA_PROBES) return fail('tooManyMonitors');
  const slaProbes = [...others, { id: probe.id, target: probe.target, interval: probe.interval }].sort((a, b) => a.id - b.id);
  return ok(updateDevice(t, id, (d) => ({ ...d, slaProbes })));
}

/** Eine IP-SLA-Probe entfernen. */
export function removeSlaProbe(t: Topology, id: string, probe: number): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  const slaProbes = (device.slaProbes ?? []).filter((p) => p.id !== probe);
  return ok(updateDevice(t, id, (d) => (slaProbes.length ? { ...d, slaProbes } : without(d, 'slaProbes'))));
}

/** RADIUS-Client (Authenticator) am Switch: Serveradresse und Geheimnis; leere Adresse schaltet aus. */
export function setRadiusClient(t: Topology, id: string, server: string, secret: string): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  const addr = server.trim();
  if (!addr) return ok(updateDevice(t, id, (d) => without(d, 'radius')));
  if (parseIp(addr) === null) return fail('invalidIp', { value: addr });
  if (!secret.trim()) return fail('radiusNoSecret');
  return ok(updateDevice(t, id, (d) => ({ ...d, radius: { server: addr, secret: secret.trim() } })));
}

/** RADIUS-Server-Dienst auf einem Rechner setzen (Geheimnis und Benutzerliste); null schaltet ihn aus. */
export function setRadiusServer(t: Topology, id: string, config: RadiusServerConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (config && !canHostServices(device.type)) return fail('notAServer');
  if (config && !config.secret.trim()) return fail('radiusNoSecret');
  return ok(updateDevice(t, id, (d) => (config ? { ...d, radiusServer: { secret: config.secret.trim(), users: config.users.map((u) => ({ user: u.user, pass: u.pass, ...(u.vlan ? { vlan: u.vlan } : {}) })) } } : without(d, 'radiusServer'))));
}

/** Verzeichnisdienst (LDAP + Kerberos-KDC) auf einem Rechner setzen (Realm, Geheimnis, Benutzer); null schaltet ihn aus. */
export function setDirectoryServer(t: Topology, id: string, config: DirectoryServerConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!config) return ok(updateDevice(t, id, (d) => without(d, 'directoryServer')));
  if (!canHostServices(device.type)) return fail('notAServer');
  const realm = config.realm.trim().toUpperCase();
  if (!realm) return fail('directoryNoRealm');
  if (!config.secret.trim()) return fail('directoryNoSecret');
  if (!config.users.length) return fail('directoryNoUsers');
  const users = config.users.map((u) => ({ user: u.user.trim(), pass: u.pass, ...(u.groups && u.groups.length ? { groups: u.groups.map((g) => g.trim()).filter(Boolean) } : {}) }));
  if (users.some((u) => !u.user)) return fail('directoryNoUsers');
  return ok(updateDevice(t, id, (d) => ({ ...d, directoryServer: { realm, secret: config.secret.trim(), users, ...(config.ldap === false ? { ldap: false } : {}), ...(config.kerberos === false ? { kerberos: false } : {}) } })));
}

/** Zentrale Anmeldung (Verzeichnis-Client) auf einem Endgerät setzen; null entfernt sie. */
export function setDirectoryClient(t: Topology, id: string, config: DirectoryClientConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!config) return ok(updateDevice(t, id, (d) => without(d, 'directory')));
  const server = config.server.trim();
  if (parseIp(server) === null) return fail('invalidIp', { value: server });
  const realm = config.realm.trim().toUpperCase();
  if (!realm) return fail('directoryNoRealm');
  if (!config.user.trim() || !config.pass) return fail('directoryNoLogin');
  return ok(updateDevice(t, id, (d) => ({ ...d, directory: { server, realm, user: config.user.trim(), pass: config.pass, ...(config.method === 'kerberos' ? { method: 'kerberos' as const } : {}) } })));
}

/** 802.1X-Supplicant (Anmeldedaten) auf einem Endgerät setzen; null entfernt ihn. */
export function setDot1xSupplicant(t: Topology, id: string, supplicant: Dot1xSupplicant | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (supplicant && !canInstall(device.type)) return fail('notApplicable');
  return ok(updateDevice(t, id, (d) => (supplicant ? { ...d, dot1x: { user: supplicant.user, pass: supplicant.pass } } : without(d, 'dot1x'))));
}

/** Syslog-Server, an den das Gerät seine Meldungen schickt; leer schaltet es aus. */
export function setSyslog(t: Topology, id: string, target: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canLog(device.type)) return fail('notSyslogCapable');
  if (device.unmanaged) return fail('unmanagedSwitch');
  const value = target.trim();
  if (!value) return ok(updateDevice(t, id, (d) => without(d, 'syslog')));
  if (parseIp(value) === null) return fail('invalidIp', { value });
  return ok(updateDevice(t, id, (d) => ({ ...d, syslog: value })));
}

/** Transport der Syslog-Meldungen: «udp» (Standard), «tcp» (RFC 6587) oder «tls» (RFC 5425, Port 6514). */
export function setSyslogTransport(t: Topology, id: string, transport: 'udp' | 'tcp' | 'tls'): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canLog(device.type)) return fail('notSyslogCapable');
  if (device.unmanaged) return fail('unmanagedSwitch');
  // Standard UDP ohne Eintrag halten, damit bestehende Dateien unverändert bleiben.
  if (transport === 'udp') return ok(updateDevice(t, id, (d) => without(d, 'syslogTransport')));
  return ok(updateDevice(t, id, (d) => ({ ...d, syslogTransport: transport })));
}

/** Geräte mit VRRP (redundantes Gateway): Router, Firewall, Layer-3-Switch. */
export function canVrrp(type: DeviceType): boolean {
  return isRouterLike(type) || type === 'l3switch';
}

export const MAX_VRRP_GROUPS = 16;

/**
 * VRRP-Gruppe anlegen oder ändern (gleiche VRID am selben Interface wird ersetzt). Die virtuelle
 * Adresse muss im Netz des Interfaces liegen; ist sie die eigene Interface-Adresse, ist das Gerät
 * ihr Besitzer (Priorität 255).
 */
export function setVrrpGroup(t: Topology, id: string, group: VrrpGroup): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canVrrp(device.type)) return fail('notVrrpCapable');
  const own = interfaceAddresses(device).find((i) => i.index === group.iface && decodeIface(i.index).kind !== 'loopback');
  if (!logicalInterfaces(device).includes(group.iface) || decodeIface(group.iface).kind === 'loopback') return fail('unknownInterface');
  if (!own) return fail('vrrpNoAddress', { iface: cliIfaceName(device, group.iface) });
  if (!Number.isInteger(group.vrid) || group.vrid < 1 || group.vrid > 255) return fail('invalidVrid');
  const ip = parseIp(group.ip.trim());
  if (ip === null) return { ok: false, error: { code: 'invalidIp', params: { value: group.ip }, field: 'ip' } };
  if (networkOf(ip, own.prefix) !== networkOf(own.ip, own.prefix) || ip === networkOf(own.ip, own.prefix)) return fail('vrrpOutsideSubnet', { ip: group.ip, iface: cliIfaceName(device, group.iface) });
  if (group.priority !== undefined && (!Number.isInteger(group.priority) || group.priority < 1 || group.priority > 254)) return fail('invalidVrrpPriority');
  if (group.track && (!logicalInterfaces(device).includes(group.track.iface) && !device.interfaces.some((i) => i.index === group.track!.iface) || !Number.isInteger(group.track.decrement) || group.track.decrement < 1 || group.track.decrement > 253)) return fail('invalidVrrpTrack');
  const others = (device.vrrp ?? []).filter((g) => !(g.iface === group.iface && g.vrid === group.vrid));
  if (others.some((g) => g.iface === group.iface && parseIp(g.ip) === ip)) return fail('vrrpDuplicate', { ip: group.ip });
  if (others.length >= MAX_VRRP_GROUPS) return fail('tooManyVrrp', { max: MAX_VRRP_GROUPS });
  const clean: VrrpGroup = {
    iface: group.iface,
    vrid: group.vrid,
    ip: formatIp(ip),
    ...(group.priority !== undefined && group.priority !== 100 ? { priority: group.priority } : {}),
    ...(group.preempt === false ? { preempt: false as const } : {}),
    ...(group.accept ? { accept: true } : {}),
    ...(group.track ? { track: { iface: group.track.iface, decrement: group.track.decrement } } : {}),
  };
  const list = [...others, clean].sort((a, b) => a.iface - b.iface || a.vrid - b.vrid);
  return ok(updateDevice(t, id, (d) => ({ ...d, vrrp: list })));
}

export function removeVrrpGroup(t: Topology, id: string, iface: number, vrid: number): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!device.vrrp?.some((g) => g.iface === iface && g.vrid === vrid)) return fail('unknownVrrp', { vrid });
  const list = device.vrrp.filter((g) => !(g.iface === iface && g.vrid === vrid));
  return ok(updateDevice(t, id, (d) => (list.length ? { ...d, vrrp: list } : without(d, 'vrrp'))));
}

export const MAX_LB_BACKENDS = 16;
export const MAX_LB_WEIGHT = 100;

/** Load Balancer auf einem Server einrichten (null schaltet ihn aus). */
export function setLoadBalancer(t: Topology, id: string, config: LoadBalancerConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'server') return fail('notAServer');
  if (!config) return ok(updateDevice(t, id, (d) => without(d, 'loadBalancer')));
  const validPort = (p: number) => Number.isInteger(p) && p >= 1 && p <= 65535;
  if (!validPort(config.port)) return { ok: false, error: { code: 'invalidPort', field: 'port' } };
  if (!LB_METHODS.includes(config.method)) return fail('invalidLbMethod');
  if (config.backends.length > MAX_LB_BACKENDS) return fail('tooManyBackends', { max: MAX_LB_BACKENDS });
  const own = device.interfaces.map((i) => i.ip).filter(Boolean);
  const seen = new Set<string>();
  const backends: LbBackend[] = [];
  for (const b of config.backends) {
    const text = b.ip.trim();
    const ip = parseIp(text) !== null ? formatIp(parseIp(text)!) : parseIp6(text) !== null ? formatIp6(parseIp6(text)!) : null;
    if (ip === null) return { ok: false, error: { code: 'invalidIp', params: { value: b.ip }, field: 'backend' } };
    if (b.port !== undefined && !validPort(b.port)) return { ok: false, error: { code: 'invalidPort', field: 'backend' } };
    if (b.weight !== undefined && !(Number.isInteger(b.weight) && b.weight >= 1 && b.weight <= MAX_LB_WEIGHT)) return { ok: false, error: { code: 'invalidLbWeight', params: { max: MAX_LB_WEIGHT }, field: 'weight' } };
    const port = b.port ?? config.port;
    if (own.includes(ip) && port === config.port) return fail('backendIsSelf', { ip });
    const key = `${ip}|${port}`;
    if (seen.has(key)) return fail('duplicateBackend', { ip, port });
    seen.add(key);
    backends.push({ ip, ...(b.port !== undefined && b.port !== config.port ? { port: b.port } : {}), ...(b.weight !== undefined && b.weight !== 1 ? { weight: b.weight } : {}) });
  }
  const clean: LoadBalancerConfig = { port: config.port, method: config.method, backends, ...(config.healthCheck === false ? { healthCheck: false as const } : {}) };
  return ok(updateDevice(t, id, (d) => ({ ...d, loadBalancer: clean })));
}

/** Geräte, die eine Dateifreigabe (SMB/NFS) anbieten können: NAS und Server. */
export function canFileShare(type: Device['type']): boolean {
  return type === 'nas' || type === 'server';
}

/** Dateifreigabe (SMB/NFS) eines NAS oder Servers einrichten oder entfernen. */
export function setFileShare(t: Topology, id: string, config: FileShareConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canFileShare(device.type)) return fail('fileShareUnsupported');
  if (!config) return ok(updateDevice(t, id, (d) => without(d, 'fileShare')));
  const checked = checkFileShare(config);
  if (!checked.ok) return { ok: false, error: checked.error };
  return ok(updateDevice(t, id, (d) => ({ ...d, fileShare: checked.value })));
}

/** Nur Server können als Reverse Proxy vor andere Webserver gestellt werden. */
export function canReverseProxy(type: Device['type']): boolean {
  return type === 'server';
}

/** Reverse Proxy (Schicht 7) auf einem Server einrichten oder entfernen. */
export function setReverseProxy(t: Topology, id: string, config: ReverseProxyConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canReverseProxy(device.type)) return fail('reverseProxyUnsupported');
  if (!config) return ok(updateDevice(t, id, (d) => without(d, 'reverseProxy')));
  const checked = checkReverseProxy(config);
  if (!checked.ok) return { ok: false, error: checked.error };
  return ok(updateDevice(t, id, (d) => ({ ...d, reverseProxy: checked.value })));
}

export const MAX_ISSUED_CERTS = 32;
export const MAX_TRUSTED_CAS = 16;
const MAX_CERT_SUBJECT = 60;

/** Das simulierte «heute» des Projekts (für die Gültigkeit von Zertifikaten). */
export function pkiToday(t: Topology): string {
  return t.pkiDate ?? DEFAULT_PKI_DATE;
}

/** Geräte, die eine Zertifizierungsstelle (CA) betreiben können. */
export function canCa(type: Device['type']): boolean {
  return type === 'server';
}

/** Zertifizierungsstelle auf einem Server ein- oder ausschalten; beim Einschalten entsteht die selbstsignierte Wurzel. */
export function setCertAuthority(t: Topology, id: string, on: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canCa(device.type)) return fail('caUnsupported');
  if (!on) return ok(updateDevice(t, id, (d) => without(d, 'ca')));
  if (device.ca) return ok(t);
  const root = makeRoot(`${device.name} Root CA`, pkiToday(t));
  return ok(updateDevice(t, id, (d) => ({ ...d, ca: { root, nextSerial: 2, issued: [] } })));
}

/** Die CA stellt ein Zertifikat für `subject` aus (optional gleich auf einem Gerät installiert). */
export function issueCertificate(
  t: Topology,
  caId: string,
  subject: string,
  validDays: number,
  installOn?: string,
): Result<Topology> {
  const ca = getDevice(t, caId);
  if (!ca) return fail('unknownDevice');
  if (!ca.ca) return fail('noCa');
  const name = subject.trim();
  if (!name || name.length > MAX_CERT_SUBJECT) return fail('certSubjectInvalid', { value: name });
  if (!Number.isInteger(validDays) || validDays < 1 || validDays > 3650) return fail('certValidityInvalid');
  if (ca.ca.issued.length >= MAX_ISSUED_CERTS) return fail('tooManyCerts');
  const serial = String(ca.ca.nextSerial);
  const ocspAddr = ca.interfaces.find((i) => i.ip)?.ip?.split('/')[0];
  const cert = issue(ca.ca.root.subject, name, serial, pkiToday(t), validDays, ocspAddr);
  let next = updateDevice(t, caId, (d) => ({
    ...d,
    ca: { ...d.ca!, nextSerial: d.ca!.nextSerial + 1, issued: [...d.ca!.issued, { cert }] },
  }));
  if (installOn) {
    const target = getDevice(next, installOn);
    if (!target) return fail('unknownDevice');
    if (!canInstall(target.type)) return fail('notAComputer');
    next = updateDevice(next, installOn, (d) => ({ ...d, serverCert: cert }));
  }
  return ok(next);
}

/** Ein ausgestelltes Zertifikat widerrufen (die CA meldet es fortan per OCSP/CRL als «revoked»). */
export function revokeCertificate(t: Topology, caId: string, serial: string, revoked = true): Result<Topology> {
  const ca = getDevice(t, caId);
  if (!ca) return fail('unknownDevice');
  if (!ca.ca) return fail('noCa');
  if (!ca.ca.issued.some((i) => i.cert.serial === serial)) return fail('unknownSerial', { value: serial });
  return ok(
    updateDevice(t, caId, (d) => ({
      ...d,
      ca: { ...d.ca!, issued: d.ca!.issued.map((i) => (i.cert.serial === serial ? (revoked ? { ...i, revoked: true as const } : { cert: i.cert }) : i)) },
    })),
  );
}

/** Ein Server-Zertifikat auf einem Rechner installieren (für TLS-Dienste) oder entfernen. */
export function installServerCert(t: Topology, id: string, cert: Certificate | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canInstall(device.type)) return fail('notAComputer');
  return ok(updateDevice(t, id, (d) => (cert ? { ...d, serverCert: cert } : without(d, 'serverCert'))));
}

/** Die Wurzel einer CA im Trust Store eines Geräts eintragen oder entfernen. */
export function setCaTrust(t: Topology, id: string, caName: string, trust: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  const name = caName.trim();
  if (!name) return fail('certSubjectInvalid', { value: name });
  const current = device.trustedCas ?? [];
  if (trust && current.length >= MAX_TRUSTED_CAS && !current.includes(name)) return fail('tooManyTrusted');
  const nextList = trust ? [...new Set([...current, name])] : current.filter((c) => c !== name);
  return ok(updateDevice(t, id, (d) => (nextList.length ? { ...d, trustedCas: nextList } : without(d, 'trustedCas'))));
}

/** Das simulierte «heute» für die Zertifikatsgültigkeit setzen. */
export function setPkiDate(t: Topology, day: string): Result<Topology> {
  const value = day.trim();
  if (!isValidDate(value)) return fail('invalidPkiDate', { value });
  if (value === DEFAULT_PKI_DATE) return ok(without(t, 'pkiDate'));
  return ok({ ...t, pkiDate: value });
}

/** Syslog-Server-Dienst auf einem Rechner ein- oder ausschalten. */
export function setSyslogServer(t: Topology, id: string, on: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canInstall(device.type) || isAttacker(device)) return fail('notAComputer');
  return ok(updateDevice(t, id, (d) => (on ? { ...d, syslogServer: true } : without(d, 'syslogServer'))));
}

/** Geräte, die Syslog-Meldungen senden können. */
export function canLog(type: DeviceType): boolean {
  return canInstall(type) || ['router', 'firewall', 'l3switch', 'switch'].includes(type);
}

/** STP-Priorität in Schritten von 4096 (0–61440); die kleinste wird Root-Bridge. */
export function setStpPriority(t: Topology, id: string, priority: number): Result<Topology> {
  const device = switchDevice(t, id);
  if (!device.ok) return device;
  if (!Number.isInteger(priority) || priority < 0 || priority > 61440 || priority % 4096 !== 0) return fail('invalidPriority');
  return ok(
    updateDevice(t, id, (d) => {
      const { stpPriority: _p, ...rest } = d;
      return priority === 32768 ? rest : { ...rest, stpPriority: priority };
    }),
  );
}

/** Beschädigung eines Kabels in Prozent verlorener Rahmen (0 = intakt). */
export function setCableLoss(t: Topology, id: string, percent: number): Result<Topology> {
  if (!getCable(t, id)) return fail('unknownCable');
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) return fail('invalidLoss');
  return ok({
    ...t,
    cables: t.cables.map((c) => {
      if (c.id !== id) return c;
      const { loss: _l, ...rest } = c;
      return percent > 0 ? { ...rest, loss: percent } : rest;
    }),
  });
}

/** Grösste erlaubte Kabellänge in Metern. */
export const MAX_CABLE_LENGTH = 100_000;

/** Setzt die Kabellänge in Metern (0 = keine Angabe). Beeinflusst Laufzeit und Oszilloskop. */
export function setCableLength(t: Topology, id: string, metres: number): Result<Topology> {
  if (!getCable(t, id)) return fail('unknownCable');
  if (!Number.isFinite(metres) || metres < 0 || metres > MAX_CABLE_LENGTH) return fail('invalidLength');
  const length = Math.round(metres);
  return ok({
    ...t,
    cables: t.cables.map((c) => {
      if (c.id !== id) return c;
      const { length: _len, ...rest } = c;
      return length > 0 ? { ...rest, length } : rest;
    }),
  });
}

/** Steckt ein Kabelende am selben Gerät auf einen anderen, freien Anschluss um. */
export function replugCable(t: Topology, id: string, end: 'a' | 'b', iface: number): Result<Topology> {
  const cable = getCable(t, id);
  if (!cable) return fail('unknownCable');
  const device = getDevice(t, cable[end].device);
  if (!device) return fail('unknownDevice');
  if (!device.interfaces[iface]) return fail('unknownInterface');
  if (cable[end].iface === iface) return ok(t);
  // Access Point: Funk nur an Funk-Ports, Kabel nur an der LAN-Buchse.
  if (device.type === 'accesspoint' && (iface > 0) !== (cable.medium === 'wireless')) return fail('radioPortNeedsWireless');
  // Glasfaser gehört in einen SFP-Einschub, Kupfer in eine RJ45-Buchse.
  const slot = !!device.interfaces[iface]?.sfpSlot;
  if (cable.medium === 'fiber' && !slot) return fail('fiberNeedsSfp', { device: device.name });
  if (cable.medium !== 'fiber' && slot) return fail('copperNeedsRj45', { device: device.name });
  const occupied = cableAt(t, { device: device.id, iface });
  if (occupied) return fail('interfaceInUse', { device: device.name, index: iface });
  return ok({
    ...t,
    cables: t.cables.map((c) => (c.id === id ? { ...c, [end]: { device: device.id, iface } } : c)),
  });
}

export function removeCable(t: Topology, id: string): Result<Topology> {
  if (!getCable(t, id)) return fail('unknownCable');
  return ok({ ...t, cables: t.cables.filter((c) => c.id !== id) });
}

/**
 * Ändert die Anzahl RJ45-Ports; entfernt werden immer die höchsten, und nur
 * wenn sie frei sind. SFP-Einschübe bleiben erhalten und rücken ans Ende;
 * Kabel, Subinterfaces und Routen auf ihnen ziehen mit.
 */
export function setInterfaceCount(t: Topology, id: string, count: number): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  const spec = DEVICE_SPECS[device.type];
  if (!Number.isInteger(count) || count < spec.minInterfaces || count > spec.maxInterfaces) {
    return fail('interfaceCountOutOfRange', { min: spec.minInterfaces, max: spec.maxInterfaces });
  }
  const copper = copperPorts(device);
  const slots = device.interfaces.filter((i) => i.sfpSlot);
  if (count === copper.length) return ok(t);
  if (count < copper.length) {
    const busy = copper.slice(count).find((i) => cableAt(t, { device: id, iface: i.index }));
    if (busy) return fail('interfaceConnected', { device: device.name, index: busy.index });
  }
  // Neue Ports erhalten MAC-Adressen, die das Gerät noch nicht verwendet.
  const used = new Set(device.interfaces.map((i) => i.mac));
  const seq = deviceSeq(id);
  let next = 0;
  const fresh = () => {
    while (used.has(macFor(seq, next))) next++;
    const mac = macFor(seq, next);
    used.add(mac);
    return mac;
  };
  const keptCopper = copper.slice(0, count);
  const addedCopper = Array.from({ length: Math.max(0, count - copper.length) }, () => ({ mac: fresh() }));
  const ordered: Omit<NetInterface, 'index'>[] = [...keptCopper, ...addedCopper, ...slots];
  const mapping = new Map<number, number>();
  const interfaces = ordered.map((iface, index) => {
    if ('index' in iface && typeof iface.index === 'number') mapping.set(iface.index, index);
    return { ...iface, index } as NetInterface;
  });
  return ok(remapPorts({ ...t }, id, interfaces, mapping));
}

/** Setzt neue Anschlüsse und passt alle Verweise (Kabel, Subinterfaces, Routen) an. */
function remapPorts(t: Topology, id: string, interfaces: NetInterface[], mapping: Map<number, number>): Topology {
  const map = (index: number) => mapping.get(index) ?? index;
  return {
    ...t,
    devices: t.devices.map((d) => {
      if (d.id !== id) return d;
      const next: Device = { ...d, interfaces };
      if (d.subinterfaces) next.subinterfaces = d.subinterfaces.map((si) => ({ ...si, parent: map(si.parent) }));
      if (d.routes) next.routes = d.routes.map((r) => (r.iface !== undefined && decodeIface(r.iface).kind === 'port' ? { ...r, iface: map(r.iface) } : r));
      // Firewall-Regeln für einen Anschluss folgen ihm; fällt er weg, fällt auch die Regel weg.
      if (d.firewall) {
        const rules = d.firewall.rules.filter((r) => r.iface === undefined || mapping.has(r.iface)).map((r) => (r.iface === undefined ? r : { ...r, iface: map(r.iface) }));
        next.firewall = { ...d.firewall, rules };
      }
      return next;
    }),
    cables: t.cables.map((c) => ({
      ...c,
      a: c.a.device === id ? { ...c.a, iface: map(c.a.iface) } : c.a,
      b: c.b.device === id ? { ...c.b, iface: map(c.b.iface) } : c.b,
    })),
  };
}

/** Leere Felder entfernen den Eintrag; Masken werden in Punktschreibweise gespeichert. */
function normalized(ip: string, mask: string): Pick<NetInterface, 'ip' | 'mask'> {
  const prefix = mask.trim() ? parseMask(mask) : null;
  // Adresse in die kanonische Form bringen: «192.168.20.01» → «192.168.20.1». Sonst schreiben
  // Geräte die führende Null weiter (z.B. ins SDP), und Gegenstellen deuten sie falsch.
  const trimmed = ip.trim();
  const value = trimmed ? parseIp(trimmed) : null;
  return {
    ...(trimmed ? { ip: value !== null ? formatIp(value) : trimmed } : {}),
    ...(prefix !== null ? { mask: maskToText(prefix) } : {}),
  };
}

/**
 * Setzt IP, Maske, Gateway und DNS eines Endgeräts in einem Schritt.
 * Nur unlesbare Eingaben werden abgelehnt; fachliche Warnungen liefert
 * `checkHostConfig` getrennt.
 */
export function configureHost(t: Topology, id: string, input: HostConfigInput): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (DEVICE_SPECS[device.type].role !== 'endpoint') return fail('notAnEndpoint');
  if (input.dhcp && device.dhcpServer) return fail('dhcpServerNeedsStatic');
  const { errors } = checkHostConfig(input);
  const first = errors[0];
  if (first) return { ok: false, error: { code: first.code as ErrorCode, params: first.params, field: first.field } };

  // Per DHCP kommen Adresse, Maske, Gateway und DNS vom Server: statische Werte entfallen.
  const gateway = input.dhcp ? '' : (input.gateway?.trim() ?? '');
  const dns = input.dhcp ? '' : (input.dns?.trim() ?? '');
  return ok(
    updateDevice(t, id, (d) => {
      const { gateway: _g, dns: _d, dhcp: _dhcp, ...rest } = d;
      return {
        ...rest,
        interfaces: d.interfaces.map((i, n) => {
          if (n !== 0) return i;
          const { ip: _ip, mask: _mask, ...base } = i;
          return input.dhcp ? base : { ...base, ...normalized(input.ip, input.mask) };
        }),
        ...(gateway ? { gateway } : {}),
        ...(dns ? { dns } : {}),
        ...(input.dhcp ? { dhcp: true } : {}),
      };
    }),
  );
}

/** DHCP-Pool anlegen oder ändern (gleicher Name ersetzt); null als Pool entfernt den Pool mit diesem Namen. */
export function setDhcpPool(t: Topology, id: string, name: string, pool: DhcpPool | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canDhcpPool(device.type)) return fail('notDhcpPoolCapable');
  const list = device.dhcpPools ?? [];
  const exists = list.some((p) => p.name === name);
  if (pool === null) {
    if (!exists) return fail('unknownPool', { name });
    const rest = list.filter((p) => p.name !== name);
    return ok(updateDevice(t, id, (d) => (rest.length ? { ...d, dhcpPools: rest } : without(d, 'dhcpPools'))));
  }
  const issue = checkDhcpPool(pool);
  if (issue) return { ok: false, error: { code: issue.code as ErrorCode, params: issue.params, field: issue.field } };
  if (!exists && list.length >= MAX_DHCP_POOLS) return fail('tooMany', { max: MAX_DHCP_POOLS });
  const next = normalizePool(pool);
  const pools = exists ? list.map((p) => (p.name === name ? next : p)) : [...list, next];
  return ok(updateDevice(t, id, (d) => ({ ...d, dhcpPools: pools })));
}

/** Ausgeschlossene Adressen der DHCP-Pools ergänzen («ip dhcp excluded-address A [B]») oder entfernen (`remove`). */
export function setDhcpExcluded(t: Topology, id: string, start: string, end: string | undefined, remove = false): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canDhcpPool(device.type)) return fail('notDhcpPoolCapable');
  const a = parseIp(start.trim());
  if (a === null) return { ok: false, error: { code: 'invalidIp', params: { value: start.trim() }, field: 'start' } };
  const endText = end?.trim() || undefined;
  const b = endText !== undefined ? parseIp(endText) : a;
  if (b === null) return { ok: false, error: { code: 'invalidIp', params: { value: endText ?? '' }, field: 'end' } };
  if (b < a) return { ok: false, error: { code: 'dhcpRangeOrder', field: 'end' } };
  const entry: DhcpExcluded = { start: formatIp(a), ...(b !== a ? { end: formatIp(b) } : {}) };
  const list = device.dhcpExcluded ?? [];
  const same = (e: DhcpExcluded) => e.start === entry.start && (e.end ?? e.start) === (entry.end ?? entry.start);
  if (remove) {
    const rest = list.filter((e) => !same(e));
    return ok(updateDevice(t, id, (d) => (rest.length ? { ...d, dhcpExcluded: rest } : without(d, 'dhcpExcluded'))));
  }
  if (list.some(same)) return ok(t);
  if (list.length >= MAX_DHCP_EXCLUDED) return fail('tooMany', { max: MAX_DHCP_EXCLUDED });
  return ok(updateDevice(t, id, (d) => ({ ...d, dhcpExcluded: [...list, entry] })));
}

/** Richtet den DHCP-Server-Dienst eines Rechners ein oder entfernt ihn (`null`). */
export function setDhcpServer(t: Topology, id: string, config: DhcpServerConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (config) {
    const issue = checkDhcpServer(device, config);
    if (issue) return { ok: false, error: { code: issue.code as ErrorCode, params: issue.params, field: issue.field } };
  }
  return ok(
    updateDevice(t, id, (d) => {
      const { dhcpServer: existing, ...rest } = d;
      // Zusätzliche Bereiche und Reservierungen bleiben erhalten, wenn nur der Hauptbereich geändert wird.
      const scopes = config?.scopes ?? existing?.scopes;
      const reservations = config?.reservations ?? existing?.reservations;
      return config ? { ...rest, dhcpServer: normalizeDhcpServer({ ...config, ...(scopes ? { scopes } : {}), ...(reservations ? { reservations } : {}) }) } : rest;
    }),
  );
}

/** Feste Zuweisung im DHCP-Server: Das Gerät mit dieser MAC bekommt immer diese Adresse. */
export function addDhcpReservation(t: Topology, id: string, reservation: DhcpReservation): Result<Topology> {
  const device = getDevice(t, id);
  const config = device?.dhcpServer;
  if (!device || !config) return fail('serviceDisabled');
  const next = { ...config, reservations: [...(config.reservations ?? []), reservation] };
  const issue = checkDhcpServer(device, next);
  if (issue) return { ok: false, error: { code: issue.code as ErrorCode, params: issue.params, field: issue.field } };
  return ok(updateDevice(t, id, (d) => ({ ...d, dhcpServer: normalizeDhcpServer(next) })));
}

export function removeDhcpReservation(t: Topology, id: string, index: number): Result<Topology> {
  const config = getDevice(t, id)?.dhcpServer;
  if (!config?.reservations?.[index]) return fail('unknownRoute');
  const reservations = config.reservations.filter((_, i) => i !== index);
  return ok(
    updateDevice(t, id, (d) => {
      const { reservations: _r, ...rest } = config;
      return { ...d, dhcpServer: reservations.length ? { ...rest, reservations } : rest };
    }),
  );
}

export function addDhcpScope(t: Topology, id: string, scope: DhcpScope): Result<Topology> {
  const config = getDevice(t, id)?.dhcpServer;
  if (!config) return fail('serviceDisabled');
  const issue = checkDhcpScope(scope);
  if (issue) return { ok: false, error: { code: issue.code as ErrorCode, params: issue.params, field: issue.field } };
  const scopes = [...(config.scopes ?? []), normalizeScope(scope)];
  return ok(updateDevice(t, id, (d) => ({ ...d, dhcpServer: { ...config, scopes } })));
}

export function removeDhcpScope(t: Topology, id: string, index: number): Result<Topology> {
  const config = getDevice(t, id)?.dhcpServer;
  if (!config?.scopes?.[index]) return fail('unknownRoute');
  const scopes = config.scopes.filter((_, i) => i !== index);
  return ok(
    updateDevice(t, id, (d) => {
      const { scopes: _s, ...rest } = config;
      return { ...d, dhcpServer: scopes.length ? { ...rest, scopes } : rest };
    }),
  );
}

/** DHCP-Relay eines Router-Interfaces (auch Subinterface oder SVI) setzen (Server-IP) oder entfernen (""). */
/** DNS-Weiterleiter (Proxy) an einem Router/Internet-Box setzen (leerer Wert = aus): Anfragen an das Gerät gehen an diesen DNS-Server. */
export function setDnsProxy(t: Topology, id: string, server: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!hasRoutingTable(device.type)) return fail('notARouter');
  const value = server.trim();
  if (value && parseIp(value) === null) return { ok: false, error: { code: 'invalidIp', params: { value }, field: 'forwarder' } };
  return ok(
    updateDevice(t, id, (d) => {
      const { dnsForwarder: _f, ...base } = d;
      return value ? { ...base, dnsForwarder: value } : base;
    }),
  );
}

export function setInterfaceRelay(t: Topology, id: string, index: number, server: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!hasRoutingTable(device.type)) return fail('notARouter');
  const value = server.trim();
  if (value && parseIp(value) === null) return { ok: false, error: { code: 'invalidIp', params: { value }, field: 'relay' } };
  const withRelay = <T extends { dhcpRelay?: string }>(item: T): T => {
    const { dhcpRelay: _r, ...base } = item;
    return (value ? { ...base, dhcpRelay: value } : base) as T;
  };
  const ref = decodeIface(index);
  if (ref.kind === 'sub') {
    if (!device.subinterfaces?.some((s) => s.parent === ref.port && s.vlan === ref.vlan)) return fail('unknownSubinterface');
    return ok(
      updateDevice(t, id, (d) => ({
        ...d,
        subinterfaces: (d.subinterfaces ?? []).map((s) => (s.parent === ref.port && s.vlan === ref.vlan ? withRelay(s) : s)),
      })),
    );
  }
  if (ref.kind === 'svi') {
    if (!device.svis?.some((s) => s.vlan === ref.vlan)) return fail('unknownSubinterface');
    return ok(updateDevice(t, id, (d) => ({ ...d, svis: (d.svis ?? []).map((s) => (s.vlan === ref.vlan ? withRelay(s) : s)) })));
  }
  if (!device.interfaces[index]) return fail('unknownInterface');
  return ok(updateDevice(t, id, (d) => ({ ...d, interfaces: d.interfaces.map((i) => (i.index === index ? withRelay(i) : i)) })));
}

// --- Router-on-a-Stick und Layer-3-Switch --------------------------------------

function checkAddress(ip: string, mask: string): TopologyError | null {
  if (ip.trim() && parseIp(ip) === null) return { code: 'invalidIp', params: { value: ip.trim() }, field: 'ip' };
  if (mask.trim() && parseMask(mask) === null) return { code: 'invalidMask', params: { value: mask.trim() }, field: 'mask' };
  if (ip.trim() && !mask.trim()) return { code: 'maskRequired', field: 'mask' };
  return null;
}

const validVlan = (vlan: number) => Number.isInteger(vlan) && vlan >= 1 && vlan <= 4094;

/**
 * Wie auf echten Routern («% 192.168.1.0 overlaps with GigabitEthernet0/0»): Zwei Interfaces
 * desselben Geräts dürfen in derselben Routingtabelle (VRF) nicht im selben Netz liegen, sonst
 * wüsste der Router nicht, über welches er das Netz erreicht. In verschiedenen VRFs ist es erlaubt.
 */
function overlapIssue(device: Device, self: number, ip: string, mask: string, vrf: string | undefined): TopologyError | null {
  if (!isRouterLike(device.type) && device.type !== 'l3switch') return null;
  const a = ip.trim() ? parseIp(ip) : null;
  const prefix = mask.trim() ? parseMask(mask) : null;
  if (a === null || prefix === null) return null;
  for (const other of interfaceAddresses(device)) {
    if (other.index === self || vrfOfIface(device, other.index) !== vrf) continue;
    const common = Math.min(prefix, other.prefix);
    if (!sameSubnet(a, other.ip, common)) continue;
    return { code: 'overlapsInterface', params: { net: `${formatIp(networkOf(a, prefix))}/${prefix}`, iface: cliIfaceName(device, other.index), other: `${formatIp(other.ip)}/${other.prefix}` }, field: 'ip' };
  }
  return null;
}

/** Subinterface eines Router-Anschlusses anlegen oder seine Adresse ändern (z.B. eth0.10). */
export function setSubinterface(t: Topology, id: string, parent: number, vlan: number, ip: string, mask: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!isRouterLike(device.type)) return fail('notARouter');
  if (!device.interfaces[parent]) return fail('unknownInterface');
  if (!validVlan(vlan)) return { ok: false, error: { code: 'invalidVlan', field: 'vlan' } };
  const issue = checkAddress(ip, mask);
  if (issue) return { ok: false, error: issue };
  const existing = device.subinterfaces ?? [];
  const old = existing.find((s) => s.parent === parent && s.vlan === vlan);
  const overlap = overlapIssue(device, subifId(parent, vlan), ip, mask, old?.vrf);
  if (overlap) return { ok: false, error: overlap };
  const { ip: _ip, mask: _mask, ...rest } = old ?? { parent, vlan };
  const next: SubInterface = { ...rest, ...normalized(ip, mask) };
  const list = old
    ? existing.map((s) => (s === old ? next : s))
    : [...existing, next].sort((a, b) => a.parent - b.parent || a.vlan - b.vlan);
  return ok(updateDevice(t, id, (d) => ({ ...d, subinterfaces: list })));
}

// --- VXLAN ------------------------------------------------------------------------

export const MAX_VNIS = 32;
export const MAX_VTEP_PEERS = 16;

function vtepDevice(t: Topology, id: string): Result<Device> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'l3switch') return fail('notAVtep');
  return ok(device);
}

const validVni = (vni: number) => Number.isInteger(vni) && vni >= 1 && vni <= MAX_VNI;

function withVxlan(d: Device, change: (c: VxlanConfig) => VxlanConfig): Device {
  const next = change(d.vxlan ?? { vnis: [] });
  const vnis = next.vnis.filter((v) => v.vlan !== undefined || v.peers.length).sort((a, b) => a.vni - b.vni);
  return vnis.length || next.source !== undefined ? { ...d, vxlan: { ...next, vnis } } : without(d, 'vxlan');
}

/** Absender der Tunnel («source-interface loopback0»); null entfernt. */
export function setVxlanSource(t: Topology, id: string, iface: number | null): Result<Topology> {
  const device = vtepDevice(t, id);
  if (!device.ok) return device;
  if (iface !== null && !logicalInterfaces(device.value).includes(iface)) return fail('unknownInterface');
  return ok(updateDevice(t, id, (d) => withVxlan(d, (c) => (iface === null ? without(c, 'source') : { ...c, source: iface }))));
}

/** VLAN einer VNI zuordnen («vn-segment 10010» im VLAN); null löst die Zuordnung. */
export function setVniVlan(t: Topology, id: string, vni: number, vlan: number | null): Result<Topology> {
  const device = vtepDevice(t, id);
  if (!device.ok) return device;
  if (!validVni(vni)) return fail('invalidVni', { max: MAX_VNI });
  if (vlan !== null && !validVlanId(vlan)) return fail('invalidVlan');
  const vnis = device.value.vxlan?.vnis ?? [];
  if (vlan !== null && vnis.some((v) => v.vlan === vlan && v.vni !== vni)) return fail('vlanHasVni', { vlan });
  if (!vnis.some((v) => v.vni === vni) && vnis.length >= MAX_VNIS) return fail('tooMany', { max: MAX_VNIS });
  return ok(
    updateDevice(t, id, (d) =>
      withVxlan(d, (c) => {
        const existing = c.vnis.find((v) => v.vni === vni) ?? { vni, peers: [] };
        const next = vlan === null ? without(existing, 'vlan') : { ...existing, vlan };
        return { ...c, vnis: [...c.vnis.filter((v) => v.vni !== vni), next] };
      }),
    ),
  );
}

/** Anderen VTEP für eine VNI eintragen («member vni 10010» / «peer-ip 10.255.0.2»). */
export function addVniPeer(t: Topology, id: string, vni: number, peer: string): Result<Topology> {
  const device = vtepDevice(t, id);
  if (!device.ok) return device;
  if (!validVni(vni)) return fail('invalidVni', { max: MAX_VNI });
  const ip = parseIp(peer.trim());
  if (ip === null) return { ok: false, error: { code: 'invalidIp', params: { value: peer }, field: 'peer' } };
  const vnis = device.value.vxlan?.vnis ?? [];
  const existing = vnis.find((v) => v.vni === vni);
  if (!existing && vnis.length >= MAX_VNIS) return fail('tooMany', { max: MAX_VNIS });
  if (existing?.peers.includes(formatIp(ip))) return ok(t);
  if ((existing?.peers.length ?? 0) >= MAX_VTEP_PEERS) return fail('tooMany', { max: MAX_VTEP_PEERS });
  return ok(
    updateDevice(t, id, (d) =>
      withVxlan(d, (c) => {
        const base = c.vnis.find((v) => v.vni === vni) ?? { vni, peers: [] };
        return { ...c, vnis: [...c.vnis.filter((v) => v.vni !== vni), { ...base, peers: [...base.peers, formatIp(ip)] }] };
      }),
    ),
  );
}

/** VTEP aus einer VNI entfernen; ohne Adresse alle («no member vni 10010»). */
export function removeVniPeer(t: Topology, id: string, vni: number, peer?: string): Result<Topology> {
  const device = vtepDevice(t, id);
  if (!device.ok) return device;
  const existing = device.value.vxlan?.vnis.find((v) => v.vni === vni);
  if (!existing) return fail('unknownVni', { vni });
  return ok(
    updateDevice(t, id, (d) =>
      withVxlan(d, (c) => ({ ...c, vnis: c.vnis.map((v) => (v.vni === vni ? { ...v, peers: peer === undefined ? [] : v.peers.filter((p) => p !== peer) } : v)) })),
    ),
  );
}

// --- VRF ----------------------------------------------------------------------------

/** Geräte mit VRFs (eigenen Routingtabellen). */
export function canVrf(type: DeviceType): boolean {
  return isRouterLike(type) || type === 'l3switch';
}

function vrfDevice(t: Topology, id: string): Result<Device> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canVrf(device.type)) return fail('notARouter');
  return ok(device);
}

/** VRF anlegen («vrf definition KUNDE-A»); vorhandene bleibt unverändert. */
export function addVrf(t: Topology, id: string, name: string): Result<Topology> {
  const device = vrfDevice(t, id);
  if (!device.ok) return device;
  if (!VRF_NAME.test(name)) return fail('invalidVrfName', { value: name.slice(0, 40) });
  if (device.value.vrfs?.some((v) => v.name === name)) return ok(t);
  if ((device.value.vrfs?.length ?? 0) >= MAX_VRFS) return fail('tooMany', { max: MAX_VRFS });
  return ok(updateDevice(t, id, (d) => ({ ...d, vrfs: [...(d.vrfs ?? []), { name }] })));
}

/** VRF löschen: Ihre Anschlüsse fallen in die globale Tabelle zurück, ihre Routen verschwinden. */
export function removeVrf(t: Topology, id: string, name: string): Result<Topology> {
  const device = vrfDevice(t, id);
  if (!device.ok) return device;
  if (!device.value.vrfs?.some((v) => v.name === name)) return fail('unknownVrf', { name });
  const strip = <T extends { vrf?: string }>(x: T): T => (x.vrf === name ? (without(x, 'vrf') as T) : x);
  return ok(
    updateDevice(t, id, (d) => {
      const vrfs = (d.vrfs ?? []).filter((v) => v.name !== name);
      const next: Device = {
        ...d,
        interfaces: d.interfaces.map(strip),
        ...(d.subinterfaces ? { subinterfaces: d.subinterfaces.map(strip) } : {}),
        ...(d.svis ? { svis: d.svis.map(strip) } : {}),
        ...(d.loopbacks ? { loopbacks: d.loopbacks.map(strip) } : {}),
      };
      return vrfs.length ? { ...next, vrfs } : without(next, 'vrfs');
    }),
  );
}

/** Logisches Interface einer VRF zuordnen («vrf forwarding KUNDE-A»); null = globale Tabelle. */
export function setInterfaceVrf(t: Topology, id: string, index: number, name: string | null): Result<Topology> {
  const device = vrfDevice(t, id);
  if (!device.ok) return device;
  if (name !== null && !device.value.vrfs?.some((v) => v.name === name)) return fail('unknownVrf', { name });
  const ref = decodeIface(index);
  const apply = <T extends { vrf?: string }>(x: T): T => (name === null ? (without(x, 'vrf') as T) : { ...x, vrf: name });
  if (ref.kind === 'port') {
    if (!device.value.interfaces[ref.port]) return fail('unknownInterface');
    return ok(updateDevice(t, id, (d) => ({ ...d, interfaces: d.interfaces.map((i) => (i.index === ref.port ? apply(i) : i)) })));
  }
  if (ref.kind === 'sub') {
    if (!device.value.subinterfaces?.some((s) => s.parent === ref.port && s.vlan === ref.vlan)) return fail('unknownInterface');
    return ok(updateDevice(t, id, (d) => ({ ...d, subinterfaces: d.subinterfaces!.map((s) => (s.parent === ref.port && s.vlan === ref.vlan ? apply(s) : s)) })));
  }
  if (ref.kind === 'svi') {
    if (!device.value.svis?.some((s) => s.vlan === ref.vlan)) return fail('unknownInterface');
    return ok(updateDevice(t, id, (d) => ({ ...d, svis: d.svis!.map((s) => (s.vlan === ref.vlan ? apply(s) : s)) })));
  }
  if (!device.value.loopbacks?.some((l) => l.id === ref.id)) return fail('unknownInterface');
  return ok(updateDevice(t, id, (d) => ({ ...d, loopbacks: d.loopbacks!.map((l) => (l.id === ref.id ? apply(l) : l)) })));
}

/** Statische Route in einer VRF («ip route vrf KUNDE-A 0.0.0.0/0 10.1.1.2»). */
export function addVrfRoute(t: Topology, id: string, name: string, route: StaticRoute): Result<Topology> {
  const device = vrfDevice(t, id);
  if (!device.ok) return device;
  if (!device.value.vrfs?.some((v) => v.name === name)) return fail('unknownVrf', { name });
  const issue = checkStaticRoute(device.value, route, name);
  if (issue) return { ok: false, error: { code: issue.code as ErrorCode, params: issue.params, field: issue.field } };
  return ok(updateDevice(t, id, (d) => ({ ...d, vrfs: d.vrfs!.map((v) => (v.name === name ? { ...v, routes: [...(v.routes ?? []), normalizeRoute(route)] } : v)) })));
}

export function removeVrfRoute(t: Topology, id: string, name: string, index: number): Result<Topology> {
  const device = vrfDevice(t, id);
  if (!device.ok) return device;
  const vrf = device.value.vrfs?.find((v) => v.name === name);
  if (!vrf) return fail('unknownVrf', { name });
  if (!vrf.routes?.[index]) return fail('unknownRoute');
  return ok(
    updateDevice(t, id, (d) => ({
      ...d,
      vrfs: d.vrfs!.map((v) => {
        if (v.name !== name) return v;
        const routes = (v.routes ?? []).filter((_, i) => i !== index);
        return routes.length ? { ...v, routes } : without(v, 'routes');
      }),
    })),
  );
}

/** Geräte mit Loopback-Interfaces. */
export function canLoopback(type: DeviceType): boolean {
  return isRouterLike(type) || type === 'l3switch';
}

/** Loopback anlegen oder seine Adresse ändern («interface loopback0», «ip address 10.255.0.1/32»). */
export function setLoopback(t: Topology, id: string, n: number, ip: string, mask: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canLoopback(device.type)) return fail('notARouter');
  if (!Number.isInteger(n) || n < 0 || n > MAX_LOOPBACK) return fail('unknownInterface');
  const issue = checkAddress(ip, mask);
  if (issue) return { ok: false, error: issue };
  const existing = device.loopbacks ?? [];
  const old = existing.find((l) => l.id === n);
  const overlap = overlapIssue(device, loopbackId(n), ip, mask, old?.vrf);
  if (overlap) return { ok: false, error: overlap };
  const { ip: _ip, mask: _mask, ...rest } = old ?? { id: n };
  const next: Loopback = { ...rest, ...normalized(ip, mask) };
  const list = old ? existing.map((l) => (l === old ? next : l)) : [...existing, next].sort((a, b) => a.id - b.id);
  return ok(updateDevice(t, id, (d) => ({ ...d, loopbacks: list })));
}

export function removeLoopback(t: Topology, id: string, n: number): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!device.loopbacks?.some((l) => l.id === n)) return fail('unknownInterface');
  const list = device.loopbacks.filter((l) => l.id !== n);
  return ok(updateDevice(t, id, (d) => (list.length ? { ...d, loopbacks: list } : without(d, 'loopbacks'))));
}

export function removeSubinterface(t: Topology, id: string, parent: number, vlan: number): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!device.subinterfaces?.some((s) => s.parent === parent && s.vlan === vlan)) return fail('unknownSubinterface');
  const list = device.subinterfaces.filter((s) => !(s.parent === parent && s.vlan === vlan));
  return ok(
    updateDevice(t, id, (d) => {
      const { subinterfaces: _s, ...rest } = d;
      return list.length ? { ...rest, subinterfaces: list } : rest;
    }),
  );
}

/**
 * VLAN-Interface anlegen oder seine Adresse ändern («interface vlan 10»): am
 * Layer-3-Switch als Gateway der VLANs, am Layer-2-Switch als Verwaltungsadresse (ohne Routing).
 */
export function setSvi(t: Topology, id: string, vlan: number, ip: string, mask: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'l3switch' && device.type !== 'switch') return fail('notASwitch');
  if (device.unmanaged) return fail('unmanagedSwitch');
  if (!validVlan(vlan)) return { ok: false, error: { code: 'invalidVlan', field: 'vlan' } };
  const issue = checkAddress(ip, mask);
  if (issue) return { ok: false, error: issue };
  const existing = device.svis ?? [];
  const old = existing.find((s) => s.vlan === vlan);
  const overlap = overlapIssue(device, sviId(vlan), ip, mask, old?.vrf);
  if (overlap) return { ok: false, error: overlap };
  const { ip: _ip, mask: _mask, ...rest } = old ?? { vlan };
  const next: Svi = { ...rest, ...normalized(ip, mask) };
  const list = old ? existing.map((s) => (s === old ? next : s)) : [...existing, next].sort((a, b) => a.vlan - b.vlan);
  // Eine SVI legt ihr VLAN mit an, sonst bliebe sie stumm.
  return ok(updateDevice(t, id, (d) => ({ ...(vlanExists(d, vlan) ? d : withVlans(d, [vlan])), svis: list })));
}

export function removeSvi(t: Topology, id: string, vlan: number): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!device.svis?.some((s) => s.vlan === vlan)) return fail('unknownSubinterface');
  const list = device.svis.filter((s) => s.vlan !== vlan);
  return ok(
    updateDevice(t, id, (d) => {
      const { svis: _s, ...rest } = d;
      return list.length ? { ...rest, svis: list } : rest;
    }),
  );
}

/** Routing zwischen VLANs am Layer-3-Switch ein- oder ausschalten. */
/** Routing-Art eines Routers oder Layer-3-Switches setzen (auto, statisch, dynamisch). */
export function setRoutingMode(t: Topology, id: string, mode: RoutingMode): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canAutoRoute(device.type)) return fail('notARouter');
  if (device.routingMode === mode) return ok(t);
  return ok(updateDevice(t, id, (d) => ({ ...d, routingMode: mode })));
}

export function setIpRouting(t: Topology, id: string, enabled: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'l3switch') return fail('notASwitch');
  return ok(
    updateDevice(t, id, (d) => {
      const { ipRouting: _r, ...rest } = d;
      return enabled ? rest : { ...rest, ipRouting: false };
    }),
  );
}

// --- NAT ---------------------------------------------------------------------

/** Markiert ein Router-Interface als Internet-Seite: Ausgehendes erhält dessen Adresse (NAT). */
/** SIP-ALG am NAT-Gerät ein- oder ausschalten (Fehlerquelle für einseitigen Ton). */
export function setSipAlg(t: Topology, id: string, on: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!natCapable(device)) return fail('notARouter');
  return ok(updateDevice(t, id, (d) => (on ? { ...d, sipAlg: true as const } : without(d, 'sipAlg'))));
}

export function setInterfaceNat(t: Topology, id: string, index: number, nat: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!natCapable(device)) return fail('notARouter');
  if (!device.interfaces[index]) return fail('unknownInterface');
  return ok(
    updateDevice(t, id, (d) => ({
      ...d,
      interfaces: d.interfaces.map((i) => {
        if (i.index !== index) return i;
        const { nat: _n, ...base } = i;
        return nat ? { ...base, nat: true } : base;
      }),
    })),
  );
}

/** DHCP-Client an einem Router-Anschluss ein- oder ausschalten: der Anschluss bezieht seine Adresse per DHCP (statische ip/mask entfallen). */
export function setInterfaceDhcp(t: Topology, id: string, index: number, on: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!natCapable(device)) return fail('notARouter');
  if (!device.interfaces[index]) return fail('unknownInterface');
  return ok(
    updateDevice(t, id, (d) => ({
      ...d,
      interfaces: d.interfaces.map((i) => {
        if (i.index !== index) return i;
        const { dhcp: _d, ip: _ip, mask: _m, ...base } = i;
        return on ? { ...base, dhcp: true } : base;
      }),
    })),
  );
}

export function addPortForward(t: Topology, id: string, forward: PortForward): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!natCapable(device)) return fail('notARouter');
  const validPort = (p: number) => Number.isInteger(p) && p >= 1 && p <= 65535;
  if (!validPort(forward.port)) return { ok: false, error: { code: 'invalidPort', field: 'port' } };
  if (!validPort(forward.toPort)) return { ok: false, error: { code: 'invalidPort', field: 'toPort' } };
  if (parseIp(forward.to.trim()) === null) return { ok: false, error: { code: 'invalidIp', params: { value: forward.to }, field: 'to' } };
  const existing = device.portForwards ?? [];
  if (existing.some((f) => f.protocol === forward.protocol && f.port === forward.port)) {
    return { ok: false, error: { code: 'duplicateForward', params: { port: forward.port }, field: 'port' } };
  }
  const entry: PortForward = { protocol: forward.protocol, port: forward.port, to: forward.to.trim(), toPort: forward.toPort };
  return ok(updateDevice(t, id, (d) => ({ ...d, portForwards: [...existing, entry] })));
}

export function removePortForward(t: Topology, id: string, index: number): Result<Topology> {
  const device = getDevice(t, id);
  if (!device?.portForwards?.[index]) return fail('unknownRoute');
  const forwards = device.portForwards.filter((_, i) => i !== index);
  return ok(
    updateDevice(t, id, (d) => {
      const { portForwards: _p, ...rest } = d;
      return forwards.length ? { ...rest, portForwards: forwards } : rest;
    }),
  );
}

// --- DNS- und Webserver ------------------------------------------------------

function serverDevice(t: Topology, id: string): Result<Device> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canHostServices(device.type)) return fail('notAServer');
  return ok(device);
}

export function setDnsServerEnabled(t: Topology, id: string, enabled: boolean): Result<Topology> {
  const device = serverDevice(t, id);
  if (!device.ok) return device;
  if (enabled === !!device.value.dnsServer) return ok(t);
  return ok(
    updateDevice(t, id, (d) => {
      const { dnsServer: _s, ...rest } = d;
      return enabled ? { ...rest, dnsServer: { records: [] } } : rest;
    }),
  );
}

export function addDnsRecord(t: Topology, id: string, record: DnsRecord): Result<Topology> {
  const device = serverDevice(t, id);
  if (!device.ok) return device;
  const config = device.value.dnsServer;
  if (!config) return fail('serviceDisabled');
  const issue = checkDnsRecord(config, record);
  if (issue) return { ok: false, error: { code: issue.code as ErrorCode, params: issue.params, field: issue.field } };
  return ok(updateDevice(t, id, (d) => ({ ...d, dnsServer: { ...config, records: [...config.records, normalizeRecord(record)] } })));
}

export function removeDnsRecord(t: Topology, id: string, index: number): Result<Topology> {
  const device = getDevice(t, id);
  if (!device?.dnsServer?.records[index]) return fail('unknownRecord');
  const records = device.dnsServer.records.filter((_, i) => i !== index);
  return ok(updateDevice(t, id, (d) => ({ ...d, dnsServer: { ...device.dnsServer!, records } })));
}

/** Weiterleitung für Namen ausserhalb der eigenen Zone (leer = keine). */
export function setDnsForwarder(t: Topology, id: string, address: string): Result<Topology> {
  const device = serverDevice(t, id);
  if (!device.ok) return device;
  const config = device.value.dnsServer;
  if (!config) return fail('serviceDisabled');
  const value = address.trim();
  if (value && parseIp(value) === null && parseIp6(value) === null) return { ok: false, error: { code: 'invalidIp', params: { value }, field: 'forwarder' } };
  const own = device.value.interfaces.some((i) => i.ip === value) || device.value.interfaces.some((i) => i.ipv6?.split('/')[0] === value);
  if (value && own) return { ok: false, error: { code: 'dnsForwarderSelf', field: 'forwarder' } };
  return ok(
    updateDevice(t, id, (d) => {
      const { forwarder: _f, ...rest } = config;
      return { ...d, dnsServer: value ? { ...rest, forwarder: value } : rest };
    }),
  );
}

/** Verschlüsseltes DNS (DoH/DoT) am DNS-Server ein- oder ausschalten. */
export function setDnsEncrypted(t: Topology, id: string, which: 'doh' | 'dot', on: boolean): Result<Topology> {
  const device = serverDevice(t, id);
  if (!device.ok) return device;
  const config = device.value.dnsServer;
  if (!config) return fail('serviceDisabled');
  return ok(
    updateDevice(t, id, (d) => {
      const next = { ...config };
      if (on) next[which] = true;
      else delete next[which];
      return { ...d, dnsServer: next };
    }),
  );
}

/** DNS64 (RFC 6147) am DNS-Server ein- oder ausschalten. */
export function setDnsDns64(t: Topology, id: string, on: boolean): Result<Topology> {
  const device = serverDevice(t, id);
  if (!device.ok) return device;
  const config = device.value.dnsServer;
  if (!config) return fail('serviceDisabled');
  return ok(
    updateDevice(t, id, (d) => {
      const next = { ...config };
      if (on) next.dns64 = true;
      else delete next.dns64;
      return { ...d, dnsServer: next };
    }),
  );
}

/** Geräte, auf denen sich Programme wie der Netzscanner installieren lassen. */
export const canInstall = (type: DeviceType): boolean => type === 'pc' || type === 'notebook' || type === 'server';

/** Gehört das Gerät zu den Angreifern aus dem Shop? */
export const isAttacker = (d: Pick<Device, 'type' | 'variant'>): boolean => d.type === 'notebook' && d.variant === 'attacker';

/** Angriff des Angreifers wählen (Art, Ziel, Beginn); null = kein Angriff. */
export function setAttack(t: Topology, id: string, attack: AttackConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!isAttacker(device)) return fail('notAnAttacker');
  if (!attack) return ok(updateDevice(t, id, (d) => without(d, 'attack')));
  const delay = attack.delay ?? 2;
  if (!ATTACK_KINDS.includes(attack.kind) || !Number.isInteger(delay) || delay < 0 || delay > 600 || (attack.target ?? '').length > 60) return fail('badAttack');
  const target = attack.target?.trim();
  return ok(updateDevice(t, id, (d) => ({ ...d, attack: { kind: attack.kind, ...(target ? { target } : {}), ...(delay !== 2 ? { delay } : {}) } })));
}

/** Schutz auf PC, Notebook oder Server ein- oder ausschalten. */
export function setProtection(t: Topology, id: string, key: 'arpGuard' | 'synCookies', on: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canInstall(device.type) || isAttacker(device)) return fail('notAComputer');
  return ok(updateDevice(t, id, (d) => (on ? { ...d, [key]: true } : without(d, key))));
}

/** Netzscanner installieren oder entfernen. */
export function setScanner(t: Topology, id: string, on: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canInstall(device.type)) return fail('notAComputer');
  return ok(updateDevice(t, id, (d) => (on ? { ...d, scanner: true } : without(d, 'scanner'))));
}

/** Beim Einschalten erhält der Webserver eine Startseite, damit sofort etwas abrufbar ist. */
export function setWebServerEnabled(t: Topology, id: string, enabled: boolean, initial: WebFile[] = []): Result<Topology> {
  const device = serverDevice(t, id);
  if (!device.ok) return device;
  if (enabled === !!device.value.webServer) return ok(t);
  return ok(
    updateDevice(t, id, (d) => {
      const { webServer: _w, ...rest } = d;
      return enabled ? { ...rest, webServer: { files: initial.map((f) => ({ ...f })) } } : rest;
    }),
  );
}

/** Legt eine Seite an oder ersetzt sie; `previousPath` erlaubt das Umbenennen. */
export function saveWebFile(t: Topology, id: string, file: WebFile, previousPath?: string): Result<Topology> {
  const device = serverDevice(t, id);
  if (!device.ok) return device;
  const config = device.value.webServer;
  if (!config) return fail('serviceDisabled');
  const path = file.path.trim();
  if (!isValidPath(path)) return { ok: false, error: { code: 'invalidPath', params: { path }, field: 'path' } };
  if (path !== previousPath && config.files.some((f) => f.path === path)) {
    return { ok: false, error: { code: 'duplicatePath', params: { path }, field: 'path' } };
  }
  const others = config.files.filter((f) => f.path !== (previousPath ?? path));
  // Projektdateien bleiben klein: pro Datei und pro Webserver gibt es eine Obergrenze.
  const total = others.reduce((sum, f) => sum + f.content.length, 0) + file.content.length;
  if (file.content.length > MAX_WEB_FILE || total > MAX_WEB_TOTAL) {
    return { ok: false, error: { code: 'fileTooLarge', params: { max: Math.round(MAX_WEB_FILE / 1000) }, field: 'content' } };
  }
  const files = [...others, { path, content: file.content }].sort((a, b) => a.path.localeCompare(b.path));
  return ok(updateDevice(t, id, (d) => ({ ...d, webServer: { files } })));
}

export function removeWebFile(t: Topology, id: string, path: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device?.webServer?.files.some((f) => f.path === path)) return fail('unknownFile');
  const files = device.webServer.files.filter((f) => f.path !== path);
  return ok(updateDevice(t, id, (d) => ({ ...d, webServer: { files } })));
}

// --- E-Mail ------------------------------------------------------------------

export function setMailServerEnabled(t: Topology, id: string, enabled: boolean, domain = 'schule.example'): Result<Topology> {
  const device = serverDevice(t, id);
  if (!device.ok) return device;
  if (enabled === !!device.value.mailServer) return ok(t);
  return ok(
    updateDevice(t, id, (d) => {
      const { mailServer: _m, ...rest } = d;
      return enabled ? { ...rest, mailServer: { domain: normalizeName(domain), mailboxes: [] } } : rest;
    }),
  );
}

export function setMailDomain(t: Topology, id: string, domain: string): Result<Topology> {
  const device = getDevice(t, id);
  const config = device?.mailServer;
  if (!config) return fail('serviceDisabled');
  if (!isValidName(domain)) return { ok: false, error: { code: 'invalidDnsName', params: { value: domain }, field: 'domain' } };
  return ok(updateDevice(t, id, (d) => ({ ...d, mailServer: { ...config, domain: normalizeName(domain) } })));
}

export function addMailbox(t: Topology, id: string, mailbox: Mailbox): Result<Topology> {
  const config = getDevice(t, id)?.mailServer;
  if (!config) return fail('serviceDisabled');
  const issue = checkMailbox(config, mailbox);
  if (issue) return { ok: false, error: { code: issue.code as ErrorCode, params: issue.params, field: issue.field } };
  const entry = { user: mailbox.user.trim().toLowerCase(), password: mailbox.password };
  return ok(updateDevice(t, id, (d) => ({ ...d, mailServer: { ...config, mailboxes: [...config.mailboxes, entry] } })));
}

export function removeMailbox(t: Topology, id: string, user: string): Result<Topology> {
  const config = getDevice(t, id)?.mailServer;
  if (!config?.mailboxes.some((m) => m.user === user)) return fail('unknownMailbox');
  const mailboxes = config.mailboxes.filter((m) => m.user !== user);
  return ok(updateDevice(t, id, (d) => ({ ...d, mailServer: { ...config, mailboxes } })));
}

/** E-Mail-Konto eines Endgeräts einrichten oder entfernen (`null`). */
export function setMailAccount(t: Topology, id: string, account: MailAccount | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (DEVICE_SPECS[device.type].role !== 'endpoint') return fail('notAnEndpoint');
  if (account) {
    const issue = checkMailAccount(account);
    if (issue) return { ok: false, error: { code: issue.code as ErrorCode, params: issue.params, field: issue.field } };
  }
  return ok(
    updateDevice(t, id, (d) => {
      const { mailAccount: _a, ...rest } = d;
      if (!account) return rest;
      return {
        ...rest,
        mailAccount: {
          ...account,
          address: account.address.trim().toLowerCase(),
          smtpServer: account.smtpServer.trim().toLowerCase(),
          incomingServer: account.incomingServer.trim().toLowerCase(),
        },
      };
    }),
  );
}

export function addStaticRoute(t: Topology, id: string, route: StaticRoute): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!hasRoutingTable(device.type)) return fail('notARouter');
  const issue = checkStaticRoute(device, route);
  if (issue) return { ok: false, error: { code: issue.code as ErrorCode, params: issue.params, field: issue.field } };
  return ok(updateDevice(t, id, (d) => ({ ...d, routes: [...(d.routes ?? []), normalizeRoute(route)] })));
}

/** Statische Route an ihrer Stelle ersetzen (Bearbeiten). Geprüft wie eine neue Route, ohne die alte. */
export function replaceStaticRoute(t: Topology, id: string, index: number, route: StaticRoute): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!hasRoutingTable(device.type)) return fail('notARouter');
  if (!device.routes?.[index]) return fail('unknownRoute');
  const others = { ...device, routes: device.routes.filter((_, i) => i !== index) };
  const issue = checkStaticRoute(others, route);
  if (issue) return { ok: false, error: { code: issue.code as ErrorCode, params: issue.params, field: issue.field } };
  return ok(updateDevice(t, id, (d) => ({ ...d, routes: (d.routes ?? []).map((r, i) => (i === index ? normalizeRoute(route) : r)) })));
}

export function removeStaticRoute(t: Topology, id: string, index: number): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!device.routes?.[index]) return fail('unknownRoute');
  return ok(
    updateDevice(t, id, (d) => {
      const routes = (d.routes ?? []).filter((_, i) => i !== index);
      const { routes: _r, ...rest } = d;
      return routes.length ? { ...rest, routes } : rest;
    }),
  );
}

/** IP und Maske eines einzelnen Anschlusses, z.B. eines Router-Interfaces. */
export function setInterfaceAddress(t: Topology, id: string, index: number, ip: string, mask: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!device.interfaces[index]) return fail('unknownInterface');
  if (ip.trim() && parseIp(ip) === null) return { ok: false, error: { code: 'invalidIp', params: { value: ip.trim() }, field: 'ip' } };
  if (mask.trim() && parseMask(mask) === null) {
    return { ok: false, error: { code: 'invalidMask', params: { value: mask.trim() }, field: 'mask' } };
  }
  if (ip.trim() && !mask.trim()) return { ok: false, error: { code: 'maskRequired', field: 'mask' } };
  const overlap = overlapIssue(device, index, ip, mask, device.interfaces[index].vrf);
  if (overlap) return { ok: false, error: overlap };
  return ok(
    updateDevice(t, id, (d) => ({
      ...d,
      interfaces: d.interfaces.map((i) => {
        if (i.index !== index) return i;
        const { ip: _ip, mask: _mask, ...base } = i;
        return { ...base, ...normalized(ip, mask) };
      }),
    })),
  );
}

// --- Anschlüsse: Abschalten, Farbe, Beschreibung -------------------------------

export function setInterfaceShutdown(t: Topology, id: string, index: number, shutdown: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.unmanaged) return fail('unmanagedSwitch');
  if (!device.interfaces[index]) return fail('unknownInterface');
  return ok(
    updatePort(t, id, index, (i) => {
      const { shutdown: _s, ...base } = i;
      return shutdown ? { ...base, shutdown: true } : base;
    }),
  );
}

/** Eingebaute Hardware-Störung an einem Anschluss setzen oder entfernen (Fehlersuche-Übungen). */
export function setPortFault(t: Topology, id: string, index: number, fault: PortFault | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!device.interfaces[index]) return fail('unknownInterface');
  if (fault !== null && fault !== 'crc' && fault !== 'duplex' && fault !== 'flap') return fail('invalidFault');
  return ok(
    updatePort(t, id, index, (i) => {
      const { fault: _f, ...base } = i;
      return fault ? { ...base, fault } : base;
    }),
  );
}

/** Duplex-Modus eines Ethernet-Anschlusses setzen (auto/full/half); «auto» ist die Vorgabe und wird nicht gespeichert. */
export function setInterfaceDuplex(t: Topology, id: string, index: number, duplex: Duplex): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.unmanaged) return fail('unmanagedSwitch');
  const iface = device.interfaces[index];
  if (!iface) return fail('unknownInterface');
  if (duplex !== 'auto' && duplex !== 'full' && duplex !== 'half') return fail('invalidDuplex');
  if (iface.serial) return fail('duplexNotSerial');
  return ok(
    updatePort(t, id, index, (i) => {
      const { duplex: _d, ...base } = i;
      return duplex === 'auto' ? base : { ...base, duplex };
    }),
  );
}

export function setInterfaceColor(t: Topology, id: string, index: number, color: TagColor | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!device.interfaces[index]) return fail('unknownInterface');
  return ok(
    updatePort(t, id, index, (i) => {
      const { color: _c, ...base } = i;
      return color ? { ...base, color } : base;
    }),
  );
}

export function setInterfaceDescription(t: Topology, id: string, index: number, description: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.unmanaged) return fail('unmanagedSwitch');
  if (!device.interfaces[index]) return fail('unknownInterface');
  const value = description.trim();
  if (value.length > 80) return fail('textTooLong', { max: 80 });
  return ok(
    updatePort(t, id, index, (i) => {
      const { description: _d, ...base } = i;
      return value ? { ...base, description: value } : base;
    }),
  );
}

/**
 * MAC-Adresse eines Anschlusses von Hand setzen (z.B. um eine doppelte MAC
 * vorzuführen). Leer = wieder die ab Werk vergebene Adresse. Gruppenadressen
 * (Multicast, Broadcast) und 00:00:00:00:00:00 sind als Absender ungültig.
 */
export function setInterfaceMac(t: Topology, id: string, index: number, raw: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!device.interfaces[index]) return fail('unknownInterface');
  const mac = raw.trim() ? normalizeMac(raw) : macFor(deviceSeq(id), index);
  if (!mac) return fail('invalidMac', { value: raw.trim() });
  if (mac === '00:00:00:00:00:00') return fail('macZero');
  if (parseInt(mac.slice(0, 2), 16) & 1) return fail('macGroup', { value: mac });
  return ok(updatePort(t, id, index, (i) => ({ ...i, mac })));
}

// --- WLAN ----------------------------------------------------------------------

export const CHANNELS: Record<'2.4' | '5', number[]> = {
  '2.4': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
  '5': [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140],
};

function checkSsid(ssid: string): ErrorCode | null {
  const value = ssid.trim();
  return value.length < 1 || value.length > 32 ? 'invalidSsid' : null;
}

/** WPA2: leer (offen) oder 8–63 Zeichen. */
function checkWifiPassword(password: string | undefined): ErrorCode | null {
  if (!password) return null;
  return password.length < 8 || password.length > 63 ? 'invalidPassword' : null;
}

/** Funknetz eines Access Points einrichten oder ausschalten (`null`). */
export function setWlan(t: Topology, id: string, config: WlanConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'accesspoint') return fail('wirelessNeedsAccessPoint');
  // Verwaltet: Betriebsart und Controller bleiben, wenn nur Funkeinstellungen geändert werden.
  const managed = config && (config.mode ?? device.wlan?.mode) === 'managed';
  if (config) {
    const ssid = managed && !config.ssid.trim() ? null : checkSsid(config.ssid);
    if (ssid) return { ok: false, error: { code: ssid, field: 'ssid' } };
    const pw = checkWifiPassword(config.password);
    if (pw) return { ok: false, error: { code: pw, field: 'password' } };
    if (!CHANNELS[config.band]?.includes(config.channel)) return { ok: false, error: { code: 'invalidChannel', field: 'channel' } };
    // Eigenständig: Sicherheitsverfahren (offen/Personal/Enterprise) auf Stimmigkeit prüfen.
    if (!managed) {
      const sec = checkWlanSecurity(config);
      if (sec) return { ok: false, error: { code: sec.code as ErrorCode, field: sec.field } };
    }
  }
  return ok(
    updateDevice(t, id, (d) => {
      const { wlan: _w, ...rest } = d;
      if (!config) return rest;
      const wlan: WlanConfig = { ssid: config.ssid.trim(), band: config.band, channel: config.channel };
      if (config.password) wlan.password = config.password;
      if (!managed) {
        if (config.security) wlan.security = config.security;
        if (config.radius) wlan.radius = config.radius;
        if (config.guest) wlan.guest = true;
      }
      if (config.mesh) wlan.mesh = true;
      if (managed) {
        const previous = d.wlan;
        wlan.mode = 'managed';
        for (const key of ['controller', 'ip', 'mask', 'gateway'] as const) {
          const value = key in config ? config[key] : previous?.[key];
          if (value) wlan[key] = value;
        }
      }
      return { ...rest, wlan };
    }),
  );
}

/**
 * Betriebsart eines Access Points: «standalone» (eigene SSID) oder «managed» (vom WLAN-Controller
 * verwaltet). Funkband und Kanal bleiben; ohne Funkeinstellungen gelten 5 GHz, Kanal 36.
 */
export function setApMode(t: Topology, id: string, input: ApModeInput): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'accesspoint') return fail('wirelessNeedsAccessPoint');
  const issue = checkApMode(input);
  if (issue) return { ok: false, error: { code: issue.code as ErrorCode, params: issue.params, field: issue.field } };
  const base: WlanConfig = device.wlan ? { ...device.wlan } : { ssid: '', band: '5', channel: 36 };
  delete base.mode;
  delete base.controller;
  delete base.ip;
  delete base.mask;
  delete base.gateway;
  if (input.mode === 'standalone') {
    // Zurück zum eigenständigen Betrieb: ohne SSID ist das Funknetz aus.
    return ok(updateDevice(t, id, (d) => (base.ssid ? { ...d, wlan: base } : without(d, 'wlan'))));
  }
  const wlan: WlanConfig = { ...base, mode: 'managed' };
  if (input.controller?.trim()) wlan.controller = input.controller.trim();
  if (input.ip?.trim()) {
    wlan.ip = input.ip.trim();
    wlan.mask = maskToText(parseMask(input.mask!.trim())!);
    if (input.gateway?.trim()) wlan.gateway = input.gateway.trim();
  }
  return ok(updateDevice(t, id, (d) => ({ ...d, wlan })));
}

/** Ganze Konfiguration eines WLAN-Controllers setzen (`null` entfernt sie). */
export function setWlcConfig(t: Topology, id: string, config: WlcConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'wlc') return fail('notAWlc');
  if (!config) return ok(updateDevice(t, id, (d) => without(d, 'wlc')));
  const issue = checkWlcConfig(config);
  if (issue) return { ok: false, error: { code: issue.code as ErrorCode, params: issue.params, field: issue.field } };
  const next = normalizeWlc(config);
  return ok(updateDevice(t, id, (d) => ({ ...d, wlc: next })));
}

const wlcOf = (d: Device): WlcConfig => d.wlc ?? { profiles: [] };

/** WLAN-Profil anlegen oder ändern (gleiche WLAN-ID ersetzt). */
export function setWlanProfile(t: Topology, id: string, profile: WlanProfile): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'wlc') return fail('notAWlc');
  const config = wlcOf(device);
  const profiles = config.profiles.some((p) => p.id === profile.id) ? config.profiles.map((p) => (p.id === profile.id ? profile : p)) : [...config.profiles, profile];
  return setWlcConfig(t, id, { ...config, profiles });
}

/** WLAN-Profil entfernen; es verschwindet auch aus den AP-Gruppen. */
export function removeWlanProfile(t: Topology, id: string, wlanId: number): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'wlc') return fail('notAWlc');
  const config = wlcOf(device);
  if (!config.profiles.some((p) => p.id === wlanId)) return fail('unknownWlan', { id: wlanId });
  const groups = config.groups?.map((g) => ({ ...g, profiles: g.profiles.filter((p) => p !== wlanId) }));
  return setWlcConfig(t, id, { ...config, profiles: config.profiles.filter((p) => p.id !== wlanId), ...(groups ? { groups } : {}) });
}

/** AP-Gruppe anlegen oder ändern (gleicher Name ersetzt). */
export function setApGroup(t: Topology, id: string, group: ApGroup): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'wlc') return fail('notAWlc');
  const config = wlcOf(device);
  const list = config.groups ?? [];
  const same = (g: ApGroup) => g.name.toLowerCase() === group.name.toLowerCase();
  const groups = list.some(same) ? list.map((g) => (same(g) ? group : g)) : [...list, group];
  return setWlcConfig(t, id, { ...config, groups });
}

/** AP-Gruppe entfernen; ihre Access Points fallen in die Gruppe «default» zurück. */
export function removeApGroup(t: Topology, id: string, name: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'wlc') return fail('notAWlc');
  const config = wlcOf(device);
  const key = name.toLowerCase();
  if (!config.groups?.some((g) => g.name.toLowerCase() === key)) return fail('unknownApGroup', { name });
  const groups = config.groups.filter((g) => g.name.toLowerCase() !== key);
  const aps = (config.aps ?? []).filter((a) => a.group.toLowerCase() !== key);
  const { groups: _g, aps: _a, ...rest } = config;
  return setWlcConfig(t, id, { ...rest, ...(groups.length ? { groups } : {}), ...(aps.length ? { aps } : {}) });
}

/** Access Point (nach Name) einer AP-Gruppe zuordnen; `null` oder «default» hebt die Zuordnung auf. */
export function assignApGroup(t: Topology, id: string, apName: string, group: string | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'wlc') return fail('notAWlc');
  const config = wlcOf(device);
  const name = apName.trim();
  if (!name) return fail('nameEmpty');
  const rest = (config.aps ?? []).filter((a) => a.ap.toLowerCase() !== name.toLowerCase());
  const target = group === null || group.toLowerCase() === DEFAULT_AP_GROUP ? null : (config.groups?.find((g) => g.name.toLowerCase() === group.toLowerCase())?.name ?? group);
  const aps = target ? [...rest, { ap: name, group: target }] : rest;
  const { aps: _a, ...base } = config;
  return setWlcConfig(t, id, { ...base, ...(aps.length ? { aps } : {}) });
}

/** WLAN-Profil eines Endgeräts (SSID und Passwort) setzen oder entfernen. */
export function setWifiClient(t: Topology, id: string, client: WifiClient | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (DEVICE_SPECS[device.type].role !== 'endpoint') return fail('notAnEndpoint');
  if (client) {
    const ssid = checkSsid(client.ssid);
    if (ssid) return { ok: false, error: { code: ssid, field: 'ssid' } };
  }
  return ok(
    updateDevice(t, id, (d) => {
      const { wifi: _w, ...rest } = d;
      if (!client) return rest;
      return { ...rest, wifi: { ssid: client.ssid.trim(), ...(client.password ? { password: client.password } : {}), ...(client.user ? { user: client.user.trim() } : {}) } };
    }),
  );
}

// --- Bluetooth ---------------------------------------------------------------

/** Kopplungscode eines Geräts (fehlt = «0000»). */
export function bluetoothPin(device: Device): string {
  return device.bluetooth?.pin?.trim() || '0000';
}

/** Bluetooth eines Geräts einstellen (ein/aus, Name, PIN) oder entfernen (null). Kopplungen bleiben erhalten. */
export function setBluetooth(t: Topology, id: string, config: BluetoothConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canBluetooth(device.type)) return fail('bluetoothUnsupported');
  if (config?.name && config.name.length > 40) return { ok: false, error: { code: 'nameTooLong', field: 'name' } };
  return ok(
    updateDevice(t, id, (d) => {
      const { bluetooth: _b, ...rest } = d;
      if (!config) return rest;
      const bluetooth: BluetoothConfig = {};
      if (config.on) bluetooth.on = true;
      if (config.name?.trim()) bluetooth.name = config.name.trim();
      if (config.pin?.trim()) bluetooth.pin = config.pin.trim();
      // Bestehende Kopplungen bewahren, sofern nicht ausdrücklich übergeben.
      const bonded = config.bonded ?? d.bluetooth?.bonded;
      if (bonded?.length) bluetooth.bonded = [...bonded];
      return { ...rest, bluetooth };
    }),
  );
}

/** Bluetooth Low Energy eines Geräts einstellen (ein/aus, Name) oder entfernen (null). */
export function setBle(t: Topology, id: string, config: BleConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canBle(device.type)) return fail('bleUnsupported');
  if (config?.name && config.name.length > 40) return { ok: false, error: { code: 'nameTooLong', field: 'name' } };
  return ok(
    updateDevice(t, id, (d) => {
      const { ble: _b, ...rest } = d;
      if (!config) return rest;
      const ble: BleConfig = {};
      if (config.on) ble.on = true;
      if (config.name?.trim()) ble.name = config.name.trim();
      return { ...rest, ble };
    }),
  );
}

/**
 * Zwei Geräte koppeln (Pairing): beide müssen Bluetooth können und eingeschaltet haben, und der
 * Kopplungscode muss auf beiden Seiten gleich sein. Danach stehen die Adressen gegenseitig in `bonded`.
 */
export function pairBluetooth(t: Topology, idA: string, idB: string, pin: string): Result<Topology> {
  const a = getDevice(t, idA);
  const b = getDevice(t, idB);
  if (!a || !b) return fail('unknownDevice');
  if (idA === idB) return fail('bluetoothSameDevice');
  if (!canBluetooth(a.type) || !canBluetooth(b.type)) return fail('bluetoothUnsupported');
  if (!a.bluetooth?.on || !b.bluetooth?.on) return fail('bluetoothOff');
  const entered = pin.trim() || '0000';
  if (entered !== bluetoothPin(a) || entered !== bluetoothPin(b)) return fail('bluetoothPinMismatch');
  const addrA = a.interfaces[0]?.mac;
  const addrB = b.interfaces[0]?.mac;
  if (!addrA || !addrB) return fail('bluetoothUnsupported');
  const add = (d: Device, addr: string) => ({
    ...d,
    bluetooth: { ...d.bluetooth, on: true, bonded: [...new Set([...(d.bluetooth?.bonded ?? []), addr])] },
  });
  return ok(updateDevice(updateDevice(t, idA, (d) => add(d, addrB)), idB, (d) => add(d, addrA)));
}

/** Kopplung zweier Geräte wieder lösen. */
export function unpairBluetooth(t: Topology, idA: string, idB: string): Result<Topology> {
  const a = getDevice(t, idA);
  const b = getDevice(t, idB);
  if (!a || !b) return fail('unknownDevice');
  const addrA = a.interfaces[0]?.mac;
  const addrB = b.interfaces[0]?.mac;
  const drop = (d: Device, addr?: string) => ({
    ...d,
    bluetooth: { ...d.bluetooth, bonded: (d.bluetooth?.bonded ?? []).filter((x) => x !== addr) },
  });
  return ok(updateDevice(updateDevice(t, idA, (d) => drop(d, addrB)), idB, (d) => drop(d, addrA)));
}

// --- Stockwerke --------------------------------------------------------------

export function floorsOf(t: Topology): { name: string }[] {
  return t.floors?.length ? t.floors : [{ name: '' }];
}

export function addFloor(t: Topology, name: string): Result<Topology> {
  const value = name.trim();
  if (!value) return fail('nameEmpty');
  if (value.length > 40) return fail('nameTooLong', { max: 40 });
  const existing = t.floors?.length ? t.floors : [{ name: value === 'EG' ? 'UG' : 'EG' }];
  return ok({ ...t, floors: [...existing, { name: value }] });
}

export function renameFloor(t: Topology, index: number, name: string): Result<Topology> {
  const floors = floorsOf(t);
  if (!floors[index]) return fail('unknownFloor');
  const value = name.trim();
  if (!value) return fail('nameEmpty');
  if (value.length > 40) return fail('nameTooLong', { max: 40 });
  return ok({ ...t, floors: floors.map((f, i) => (i === index ? { name: value } : f)) });
}

/** Entfernt ein Stockwerk; Geräte und Bereiche darauf rutschen ins darunterliegende. */
export function removeFloor(t: Topology, index: number): Result<Topology> {
  const floors = floorsOf(t);
  if (!floors[index]) return fail('unknownFloor');
  if (floors.length <= 1) return fail('lastFloor');
  const shift = (floor: number | undefined) => {
    const f = floor ?? 0;
    return f > index ? f - 1 : f === index ? Math.max(0, index - 1) : f;
  };
  const rest = floors.filter((_, i) => i !== index);
  return ok({
    ...t,
    floors: rest,
    devices: t.devices.map((d) => {
      const { floor: _f, ...base } = d;
      const f = shift(d.floor);
      return f ? { ...base, floor: f } : base;
    }),
    areas: t.areas?.map((a) => (a.floor === undefined ? a : { ...a, floor: shift(a.floor) })),
  });
}

export function setDeviceFloor(t: Topology, id: string, floor: number): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!floorsOf(t)[floor]) return fail('unknownFloor');
  return ok(
    updateDevice(t, id, (d) => {
      const { floor: _f, ...rest } = d;
      return floor ? { ...rest, floor } : rest;
    }),
  );
}

// --- Dokumentationsmodus: Bereiche ---------------------------------------------

/** Höchstlänge des Texts eines Bereichs bzw. Textfelds. */
export const MAX_NOTE = 4000;

export function addArea(t: Topology, area: Omit<DocArea, 'id'>): Result<{ topology: Topology; id: string }> {
  const id = `a${t.nextId}`;
  const checked = checkArea({ ...area, id });
  if (!checked.ok) return checked;
  return ok({ topology: { ...t, areas: [...(t.areas ?? []), checked.value], nextId: t.nextId + 1 }, id });
}

function checkArea(area: DocArea): Result<DocArea> {
  if (area.title.length > 80) return fail('textTooLong', { max: 80 });
  if ((area.note ?? '').length > MAX_NOTE) return fail('textTooLong', { max: MAX_NOTE });
  if (area.vlan !== undefined && (!Number.isInteger(area.vlan) || area.vlan < 1 || area.vlan > 4094)) return fail('invalidVlan');
  const clean: DocArea = {
    id: area.id,
    ...(area.kind === 'rack' || area.kind === 'note' ? { kind: area.kind } : {}),
    title: area.title,
    color: area.color,
    x: Math.round(area.x),
    y: Math.round(area.y),
    width: Math.max(40, Math.round(area.width)),
    height: Math.max(40, Math.round(area.height)),
  };
  if (area.network?.trim()) clean.network = area.network.trim();
  if (area.vlan !== undefined) clean.vlan = area.vlan;
  if (area.note?.trim()) clean.note = area.note;
  if (area.floor !== undefined) clean.floor = area.floor;
  if (area.public) clean.public = true;
  if (area.locked && clean.kind === 'rack') clean.locked = true;
  return ok(clean);
}

export function updateArea(t: Topology, id: string, change: Partial<Omit<DocArea, 'id'>>): Result<Topology> {
  const area = t.areas?.find((a) => a.id === id);
  if (!area) return fail('unknownArea');
  const merged: DocArea = { ...area, ...change, id };
  for (const key of Object.keys(change) as (keyof DocArea)[]) {
    if (change[key as keyof typeof change] === undefined) delete merged[key];
  }
  const checked = checkArea(merged);
  if (!checked.ok) return checked;
  const next = { ...t, areas: t.areas!.map((a) => (a.id === id ? checked.value : a)) };
  // Ein verschobenes Rack nimmt seine Geräte mit.
  return ok(area.kind === 'rack' ? arrangeRack(next, id) : next);
}

export function removeArea(t: Topology, id: string): Result<Topology> {
  if (!t.areas?.some((a) => a.id === id)) return fail('unknownArea');
  const areas = t.areas.filter((a) => a.id !== id);
  const { areas: _a, ...rest } = t;
  // Geräte eines entfernten Racks bleiben an ihrem Platz, sind aber nicht mehr eingebaut.
  const devices = t.devices.map((d) => {
    if (d.rack !== id) return d;
    const { rack: _r, ...base } = d;
    return base;
  });
  return ok(areas.length ? { ...rest, devices, areas } : { ...rest, devices });
}

// --- Befehlszeile ---------------------------------------------------------------

export function setCliConfig(t: Topology, id: string, cli: CliConfig): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.unmanaged) return fail('unmanagedSwitch');
  for (const user of cli.users ?? []) {
    if (!/^[A-Za-z0-9._-]{1,32}$/.test(user.name)) return fail('invalidUser', { name: user.name });
    if (!user.password || user.password.length > 64) return fail('passwordRequired');
  }
  if ((cli.banner ?? '').length > 500) return fail('textTooLong', { max: 500 });
  const clean: CliConfig = {};
  if (cli.ssh) clean.ssh = true;
  if (cli.users?.length) clean.users = cli.users.map((u) => ({ name: u.name, password: u.password }));
  if (cli.enableSecret) clean.enableSecret = cli.enableSecret;
  if (cli.banner) clean.banner = cli.banner;
  return ok(
    updateDevice(t, id, (d) => {
      const { cli: _c, ...rest } = d;
      return Object.keys(clean).length ? { ...rest, cli: clean } : rest;
    }),
  );
}

/** Name eines VLANs am Switch setzen oder entfernen (""). */
export function setVlanName(t: Topology, id: string, vlan: number, name: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.unmanaged) return fail('unmanagedSwitch');
  if (!isSwitchType(device.type)) return fail('notASwitch');
  if (!Number.isInteger(vlan) || vlan < 1 || vlan > 4094) return fail('invalidVlan');
  const value = name.trim();
  if (value.length > 32) return fail('textTooLong', { max: 32 });
  const list = (device.vlanNames ?? []).filter((v) => v.vlan !== vlan);
  if (value) list.push({ vlan, name: value });
  list.sort((a, b) => a.vlan - b.vlan);
  return ok(
    updateDevice(t, id, (d) => {
      const { vlanNames: _v, ...rest } = value && !vlanExists(d, vlan) ? withVlans(d, [vlan]) : d;
      return list.length ? { ...rest, vlanNames: list } : rest;
    }),
  );
}

// --- SFP-Module ------------------------------------------------------------------

/** Modul in einen bestimmten SFP-Einschub stecken oder entfernen (`null`). */
export function setSfpModule(t: Topology, id: string, index: number, module: SfpModule | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  const iface = device.interfaces[index];
  if (!iface) return fail('unknownInterface');
  if (!iface.sfpSlot) return fail('notAnSfpSlot');
  return ok(
    updatePort(t, id, index, (i) => {
      const { sfp: _s, ...base } = i;
      return module ? { ...base, sfp: module } : base;
    }),
  );
}

export const MAX_SFP_SLOTS = 8;

/** Geräte, die SFP-Einschübe haben können (Switches, Router, Firewall). */
export function canHaveSfp(type: DeviceType): boolean {
  return type === 'switch' || type === 'l3switch' || type === 'router' || type === 'firewall';
}

/**
 * Anzahl SFP-Einschübe ändern (0 bis 8). Neue Einschübe kommen hinten dazu;
 * entfernt werden nur leere, nicht verkabelte Einschübe von hinten.
 */
export function setSfpSlotCount(t: Topology, id: string, count: number): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canHaveSfp(device.type)) return fail('notAnSfpSlot');
  if (!Number.isInteger(count) || count < 0 || count > MAX_SFP_SLOTS) return fail('interfaceCountOutOfRange', { min: 0, max: MAX_SFP_SLOTS });
  const slots = device.interfaces.filter((i) => i.sfpSlot);
  if (count === slots.length) return ok(t);
  if (count > slots.length) {
    const used = new Set(device.interfaces.map((i) => i.mac));
    const seq = deviceSeq(id);
    let n = 0;
    const added: NetInterface[] = [];
    for (let k = slots.length; k < count; k++) {
      while (used.has(macFor(seq, n))) n++;
      used.add(macFor(seq, n));
      added.push({ index: device.interfaces.length + added.length, mac: macFor(seq, n), sfpSlot: true });
    }
    return ok(updateDevice(t, id, (d) => ({ ...d, interfaces: [...d.interfaces, ...added] })));
  }
  // Nur von hinten entfernen, damit die Nummern der anderen Anschlüsse bleiben.
  const last = device.interfaces.length - 1;
  const remove = slots.slice(count);
  const trailing = remove.every((s, k) => s.index === last - (remove.length - 1 - k));
  const busy = remove.find((s) => s.sfp || cableAt(t, { device: id, iface: s.index }));
  if (busy || !trailing) return fail('interfaceConnected', { device: device.name, index: (busy ?? remove[0]!).index });
  const gone = new Set(remove.map((s) => s.index));
  return ok(updateDevice(t, id, (d) => ({ ...d, interfaces: d.interfaces.filter((i) => !gone.has(i.index)) })));
}

/** Modul in den ersten leeren SFP-Einschub stecken (aus der Palette); fehlt einer, wird ein Einschub ergänzt. */
export function insertSfpModule(t: Topology, id: string, module: SfpModule): Result<{ topology: Topology; index: number }> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  let slot = device.interfaces.find((i) => i.sfpSlot && !i.sfp);
  if (!slot && canHaveSfp(device.type)) {
    const grown = setSfpSlotCount(t, id, device.interfaces.filter((i) => i.sfpSlot).length + 1);
    if (grown.ok) {
      t = grown.value;
      slot = getDevice(t, id)!.interfaces.find((i) => i.sfpSlot && !i.sfp);
    }
  }
  if (!slot) return fail('noFreeSfpSlot', { device: device.name });
  const next = setSfpModule(t, id, slot.index, module);
  return next.ok ? ok({ topology: next.value, index: slot.index }) : next;
}

// --- Racks -----------------------------------------------------------------------

/** Höhe einer Höheneinheit auf der Zeichenfläche und Kopfzeile des Racks. */
export const RACK_UNIT = 74;
export const RACK_HEADER = 44;

/** Geräte eines Racks von oben nach unten anordnen; das Rack wächst bei Bedarf mit. */
export function arrangeRack(t: Topology, rackId: string): Topology {
  const rack = t.areas?.find((a) => a.id === rackId && a.kind === 'rack');
  if (!rack) return t;
  const members = t.devices.filter((d) => d.rack === rackId).sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);
  const height = Math.max(rack.height, RACK_HEADER + members.length * RACK_UNIT + 20);
  const slot = new Map(members.map((d, i) => [d.id, i]));
  return {
    ...t,
    areas: t.areas!.map((a) => (a.id === rackId ? { ...a, height } : a)),
    devices: t.devices.map((d) => {
      const i = slot.get(d.id);
      if (i === undefined) return d;
      const position = { x: Math.round(rack.x + rack.width / 2), y: Math.round(rack.y + RACK_HEADER + i * RACK_UNIT + RACK_UNIT / 2) };
      return { ...d, position, ...(rack.floor !== undefined && rack.floor > 0 ? { floor: rack.floor } : {}) };
    }),
  };
}

/**
 * Gerät in ein Rack einbauen oder ausbauen (`null`). Ohne `keepOrder` kommt es
 * zuunterst; mit `keepOrder` (beim Ablegen per Maus) zählt seine Höhe.
 */
export function setDeviceRack(t: Topology, id: string, rackId: string | null, keepOrder = false): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (rackId === null) {
    if (!device.rack) return ok(t);
    const previous = device.rack;
    const without = updateDevice(t, id, (d) => {
      const { rack: _r, ...rest } = d;
      return rest;
    });
    return ok(arrangeRack(without, previous));
  }
  if (!isRackable(device.type)) return fail('notRackable');
  const rack = t.areas?.find((a) => a.id === rackId);
  if (!rack || rack.kind !== 'rack') return fail('notARack');
  const bottom = { x: device.position.x, y: rack.y + rack.height + 10_000 };
  let next = updateDevice(t, id, (d) => ({ ...d, rack: rackId, ...(keepOrder || d.rack === rackId ? {} : { position: bottom }) }));
  if (device.rack && device.rack !== rackId) next = arrangeRack(next, device.rack);
  return ok(arrangeRack(next, rackId));
}

/** Rack, dessen Fläche den Punkt enthält (für Ziehen und Ablegen). */
export function rackAt(t: Topology, x: number, y: number, floor?: number): DocArea | undefined {
  return t.areas?.find(
    (a) =>
      a.kind === 'rack' &&
      (floor === undefined || a.floor === undefined || a.floor === floor) &&
      x >= a.x && x <= a.x + a.width && y >= a.y && y <= a.y + a.height,
  );
}

// --- Neue Gerätefunktionen (v0.4) ----------------------------------------------

function changePort(t: Topology, id: string, index: number, change: (i: NetInterface) => NetInterface): Topology {
  return updateDevice(t, id, (d) => ({ ...d, interfaces: d.interfaces.map((i) => (i.index === index ? change(i) : i)) }));
}

// --- IPv6 ------------------------------------------------------------------------

/** IP-Version des Projekts (nur IPv4, beides, nur IPv6). */
export function setIpMode(t: Topology, mode: IpMode): Result<Topology> {
  if ((t.ipMode ?? 'ipv4') === mode) return ok(t);
  if (mode === 'ipv4') return ok(without(t, 'ipMode'));
  return ok({ ...t, ipMode: mode });
}

/** Unicast-Adresse, die man einem Anschluss geben darf (nicht ::, ::1, Multicast, Link-Local). */
function checkUnicast6(text: string, field: string): Result<{ address: bigint; prefix: number }> {
  const parsed = parseCidr6(text);
  const bad = { ok: false as const, error: { code: 'invalidIp6' as ErrorCode, params: { value: text.trim() }, field } };
  if (!parsed) return bad;
  const { address } = parsed;
  if (isUnspecified6(address) || isLoopback6(address) || isMulticast6(address) || isLinkLocal6(address)) return bad;
  return ok(parsed);
}

/** IPv6-Adresse eines Anschlusses («2001:db8:1::1/64»); leer = keine. */
export function setInterfaceIpv6(t: Topology, id: string, index: number, text: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!hasLink6(device, index)) return fail('unknownInterface');
  let value = '';
  if (text.trim()) {
    const checked = checkUnicast6(text, 'ipv6');
    if (!checked.ok) return checked;
    value = formatCidr6(checked.value.address, checked.value.prefix);
  }
  return ok(updateLink6(t, id, index, 'ipv6', value || undefined));
}

/** Gibt es diesen IPv6-Anschluss? Physischer Port oder (Layer-3-Switch) VLAN-Interface. */
function hasLink6(device: Device, index: number): boolean {
  const ref = decodeIface(index);
  if (ref.kind === 'svi') return device.type === 'l3switch' && !!device.svis?.some((s) => s.vlan === ref.vlan);
  return ref.kind === 'port' && !!device.interfaces[index];
}

/** Ein IPv6-Feld eines Ports oder SVIs setzen (undefined = entfernen). */
function updateLink6<K extends 'ipv6' | 'dhcp6' | 'dns6' | 'pd6Pool' | 'pd6Len' | 'pd6Client' | 'pd6Lan'>(t: Topology, id: string, index: number, key: K, value: (K extends 'dhcp6' | 'pd6Client' | 'pd6Lan' ? true : K extends 'pd6Len' ? number : string) | undefined): Topology {
  const ref = decodeIface(index);
  const apply = <T extends Partial<Record<'ipv6' | 'dhcp6' | 'dns6' | 'pd6Pool' | 'pd6Len' | 'pd6Client' | 'pd6Lan', unknown>>>(item: T): T => (value === undefined ? (without(item, key) as T) : { ...item, [key]: value });
  return updateDevice(t, id, (d) =>
    ref.kind === 'svi' ? { ...d, svis: (d.svis ?? []).map((s) => (s.vlan === ref.vlan ? apply(s) : s)) } : { ...d, interfaces: d.interfaces.map((i) => (i.index === index ? apply(i) : i)) },
  );
}

/** Router/Internet-Box: in diesem Netz IPv6-Adressen per DHCPv6 vergeben. */
export function setInterfaceDhcp6(t: Topology, id: string, index: number, enabled: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!hasRoutingTable(device.type)) return fail('notARouter');
  if (!hasLink6(device, index)) return fail('unknownInterface');
  return ok(updateLink6(t, id, index, 'dhcp6', enabled ? true : undefined));
}

export interface Host6Input {
  /** Automatisch (SLAAC oder DHCPv6). */
  auto: boolean;
  address?: string;
  gateway?: string;
  /** DNS-Server über IPv6 (nur bei fester Adresse; automatisch kommt er vom Router). */
  dns?: string;
}

/** Unicast-Adresse eines DNS-Servers (IPv6), vereinheitlicht; null bei leerer Eingabe. */
function checkDns6(text: string | undefined, field: string): Result<string | null> {
  if (!text?.trim()) return ok(null);
  const value = parseIp6(text);
  if (value === null || isMulticast6(value) || isUnspecified6(value)) return { ok: false, error: { code: 'invalidIp6', params: { value: text.trim() }, field } };
  return ok(formatIp6(value));
}

/** Router: IPv6-DNS-Server, den ein Netz im Router Advertisement (RDNSS) und per DHCPv6 erhält. */
export function setInterfaceDns6(t: Topology, id: string, index: number, dns: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!hasRoutingTable(device.type)) return fail('notARouter');
  if (!hasLink6(device, index)) return fail('unknownInterface');
  const checked = checkDns6(dns, 'dns6');
  if (!checked.ok) return checked;
  return ok(updateLink6(t, id, index, 'dns6', checked.value ?? undefined));
}

/** Präfix-Delegation, Server (RFC 9915): aus diesem Präfix delegiert der Anschluss Teilpräfixe. */
export function setInterfacePd6Pool(t: Topology, id: string, index: number, text: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!hasRoutingTable(device.type)) return fail('notARouter');
  if (!hasLink6(device, index)) return fail('unknownInterface');
  if (!text?.trim()) return ok(updateLink6(t, id, index, 'pd6Pool', undefined));
  const parsed = parseCidr6(text);
  if (!parsed || isMulticast6(parsed.address) || isLinkLocal6(parsed.address) || parsed.address === 0n) return { ok: false, error: { code: 'invalidIp6', params: { value: text.trim() }, field: 'pd6Pool' } };
  return ok(updateLink6(t, id, index, 'pd6Pool', formatCidr6(parsed.address, parsed.prefix)));
}

/** Präfix-Delegation, Server: Länge der delegierten Teilpräfixe (z.B. 56). */
export function setInterfacePd6Len(t: Topology, id: string, index: number, len: number | undefined): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!hasRoutingTable(device.type)) return fail('notARouter');
  if (!hasLink6(device, index)) return fail('unknownInterface');
  const value = len && len >= 1 && len <= 64 ? Math.floor(len) : undefined;
  return ok(updateLink6(t, id, index, 'pd6Len', value));
}

/** Präfix-Delegation, Client: dieser Anschluss fordert ein Präfix an. */
export function setInterfacePd6Client(t: Topology, id: string, index: number, enabled: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!hasRoutingTable(device.type)) return fail('notARouter');
  if (!hasLink6(device, index)) return fail('unknownInterface');
  return ok(updateLink6(t, id, index, 'pd6Client', enabled ? true : undefined));
}

/** Präfix-Delegation, Client: dieser Anschluss erhält ein /64 aus dem delegierten Präfix. */
export function setInterfacePd6Lan(t: Topology, id: string, index: number, enabled: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!hasRoutingTable(device.type)) return fail('notARouter');
  if (!hasLink6(device, index)) return fail('unknownInterface');
  return ok(updateLink6(t, id, index, 'pd6Lan', enabled ? true : undefined));
}

/** IPv6 eines Endgeräts: automatisch oder feste Adresse mit Standardgateway. */
export function configureHost6(t: Topology, id: string, input: Host6Input): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (DEVICE_SPECS[device.type].role !== 'endpoint') return fail('notAnEndpoint');
  let address = '';
  let gateway = '';
  let dns = '';
  if (!input.auto) {
    const checkedDns = checkDns6(input.dns, 'dns6');
    if (!checkedDns.ok) return checkedDns;
    dns = checkedDns.value ?? '';
    if (input.address?.trim()) {
      const checked = checkUnicast6(input.address, 'ipv6');
      if (!checked.ok) return checked;
      address = formatCidr6(checked.value.address, checked.value.prefix);
    }
    if (input.gateway?.trim()) {
      const g = parseIp6(input.gateway);
      if (g === null || isMulticast6(g) || isUnspecified6(g)) return { ok: false, error: { code: 'invalidIp6', params: { value: input.gateway.trim() }, field: 'gateway6' } };
      gateway = formatIp6(g);
    }
  }
  return ok(
    updateDevice(t, id, (d) => {
      const { ipv6Auto: _a, gateway6: _g, dns6: _d, ...rest } = d;
      return {
        ...rest,
        interfaces: d.interfaces.map((i, n) => (n !== 0 ? i : address ? { ...i, ipv6: address } : without(i, 'ipv6'))),
        ...(input.auto ? { ipv6Auto: true } : {}),
        ...(gateway ? { gateway6: gateway } : {}),
        ...(dns ? { dns6: dns } : {}),
      };
    }),
  );
}

/** Prüft eine statische IPv6-Route und bringt sie in die Normalform. */
export function checkStaticRoute6(device: Device, route: StaticRoute6): Result<StaticRoute6> {
  const net = parseCidr6(route.network);
  if (!net || isMulticast6(net.address)) return { ok: false, error: { code: 'invalidIp6', params: { value: route.network.trim() }, field: 'network' } };
  if (networkOf6(net.address, net.prefix) !== net.address) return { ok: false, error: { code: 'networkHasHostBits', params: { value: formatCidr6(net.address, net.prefix), suggestion: formatCidr6(networkOf6(net.address, net.prefix), net.prefix) }, field: 'network' } };
  let gateway: string | undefined;
  if (route.gateway?.trim()) {
    const g = parseIp6(route.gateway);
    if (g === null || isMulticast6(g) || isUnspecified6(g)) return { ok: false, error: { code: 'invalidIp6', params: { value: route.gateway.trim() }, field: 'gateway' } };
    if (isLinkLocal6(g) && route.iface === undefined) return { ok: false, error: { code: 'ipv6Link', field: 'iface' } };
    gateway = formatIp6(g);
  }
  if (!gateway && route.iface === undefined) return { ok: false, error: { code: 'routeNeedsTarget', field: 'gateway' } };
  if (route.iface !== undefined && !hasLink6(device, route.iface)) return fail('unknownInterface');
  const network = formatCidr6(net.address, net.prefix);
  if ((device.routes6 ?? []).some((r) => r.network === network)) return { ok: false, error: { code: 'duplicateRoute', params: { net: network }, field: 'network' } };
  return ok({ network, ...(gateway ? { gateway } : {}), ...(route.iface !== undefined ? { iface: route.iface } : {}) });
}

export function addStaticRoute6(t: Topology, id: string, route: StaticRoute6): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!hasRoutingTable(device.type)) return fail('notARouter');
  const checked = checkStaticRoute6(device, route);
  if (!checked.ok) return checked;
  return ok(updateDevice(t, id, (d) => ({ ...d, routes6: [...(d.routes6 ?? []), checked.value] })));
}

/** Statische IPv6-Route an ihrer Stelle ersetzen (Bearbeiten). Geprüft wie eine neue Route, ohne die alte. */
export function replaceStaticRoute6(t: Topology, id: string, index: number, route: StaticRoute6): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!hasRoutingTable(device.type)) return fail('notARouter');
  if (!device.routes6?.[index]) return fail('unknownRoute');
  const checked = checkStaticRoute6({ ...device, routes6: device.routes6.filter((_, i) => i !== index) }, route);
  if (!checked.ok) return checked;
  return ok(updateDevice(t, id, (d) => ({ ...d, routes6: (d.routes6 ?? []).map((r, i) => (i === index ? checked.value : r)) })));
}

export function removeStaticRoute6(t: Topology, id: string, index: number): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!device.routes6?.[index]) return fail('unknownRoute');
  return ok(
    updateDevice(t, id, (d) => {
      const routes6 = (d.routes6 ?? []).filter((_, i) => i !== index);
      return routes6.length ? { ...d, routes6 } : without(d, 'routes6');
    }),
  );
}

/** Internet-Box: DS-Lite mit der IPv6-Adresse des AFTR beim Provider; null = aus. */
export function setDsLite(t: Topology, id: string, aftr: string | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'cpe') return fail('notARouter');
  if (aftr === null) return ok(updateDevice(t, id, (d) => without(d, 'dsLite')));
  const a = parseIp6(aftr);
  if (a === null || isMulticast6(a) || isLinkLocal6(a) || isUnspecified6(a)) return { ok: false, error: { code: 'invalidIp6', params: { value: aftr.trim() }, field: 'aftr' } };
  return ok(updateDevice(t, id, (d) => ({ ...d, dsLite: { aftr: formatIp6(a) } })));
}

/** Internet (Provider): als AFTR für DS-Lite arbeiten. */
export function setAftr(t: Topology, id: string, enabled: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'internet') return fail('notARouter');
  return ok(updateDevice(t, id, (d) => (enabled ? { ...d, aftr: true } : without(d, 'aftr'))));
}

/** Router: als NAT64-Übersetzer arbeiten (RFC 6146). */
export function setNat64(t: Topology, id: string, enabled: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!isRouterLike(device.type)) return fail('notARouter');
  return ok(updateDevice(t, id, (d) => (enabled ? { ...d, nat64: true } : without(d, 'nat64'))));
}

// --- Firewall und VPN -------------------------------------------------------------

/** Geräte mit Firewall: Router, Internet-Box und Endgeräte (ausser Client-Gruppen). */
export function canFirewall(type: DeviceType): boolean {
  // IP-Telefon und Kamera: Spezialgeräte ohne eigene Firewall (wie im Handel).
  return isRouterLike(type) || type === 'cpe' || (DEVICE_SPECS[type].role === 'endpoint' && type !== 'clientgroup' && type !== 'ipphone' && type !== 'camera');
}

/** Firewall eines Geräts setzen (ganze Konfiguration); null = keine Firewall. */
export function setFirewall(t: Topology, id: string, config: FirewallConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canFirewall(device.type)) return fail('notFirewallCapable');
  if (config === null) return ok(updateDevice(t, id, (d) => without(d, 'firewall')));
  const checked = checkFirewall(config, logicalInterfaces(device));
  if (!checked.ok) return { ok: false, error: checked.error };
  return ok(updateDevice(t, id, (d) => ({ ...d, firewall: checked.value })));
}

/** Geräte mit Zugriffslisten (ACL): Switches (an Ports und VLAN-Interfaces) und Router (an Anschlüssen und Subinterfaces, in und out). */
export function canAccessList(type: DeviceType): boolean {
  return isSwitchType(type) || type === 'router';
}

/**
 * Zugriffsliste anlegen oder ersetzen (gleicher Name); `rules: null` löscht sie. Zuweisungen an Ports bleiben stehen.
 * `standard`: Standard-ACL (nur Quelle); fehlt = wie bisher, bei einer neuen Liste nach der Nummer (1–99 Standard).
 */
export function setAccessList(t: Topology, id: string, name: string, rules: AccessList['rules'] | null, standard?: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.unmanaged) return fail('unmanagedSwitch');
  if (!canAccessList(device.type)) return fail('notAclCapable');
  const existing = device.acls?.find((a) => a.name === name);
  const others = (device.acls ?? []).filter((a) => a.name !== name);
  if (rules === null) {
    if (!existing) return fail('unknownAcl', { name });
    return ok(updateDevice(t, id, (d) => (others.length ? { ...d, acls: others } : without(d, 'acls'))));
  }
  const isStandard = standard ?? (existing ? !!existing.standard : numberedAclKind(name) === 'standard');
  const checked = checkAccessList({ name, rules, ...(isStandard ? { standard: true as const } : {}) });
  if (!checked.ok) return { ok: false, error: checked.error };
  if (!existing && others.length >= MAX_ACLS) return fail('tooMany', { max: MAX_ACLS });
  const acls = existing ? (device.acls ?? []).map((a) => (a.name === name ? checked.value : a)) : [...others, checked.value];
  return ok(updateDevice(t, id, (d) => ({ ...d, acls })));
}

const aclNameError = (name: string): Result<Topology> => ({ ok: false, error: { code: 'invalidAclName', field: 'name', params: { value: name.slice(0, 40) } } });

/**
 * Zugriffsliste einem Anschluss zuweisen; null entfernt die Zuweisung.
 * Switch: nur «in» (Pakete, die am Port hereinkommen). Router: «in» und «out».
 */
export function setPortAccessList(t: Topology, id: string, iface: number, name: string | null, direction: 'in' | 'out' = 'in'): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.unmanaged) return fail('unmanagedSwitch');
  if (!canAccessList(device.type) || (direction === 'out' && device.type !== 'router')) return fail('notAclCapable');
  if (!device.interfaces[iface]) return fail('unknownInterface');
  if (name !== null && !ACL_NAME.test(name)) return aclNameError(name);
  const key = direction === 'in' ? 'aclIn' : 'aclOut';
  return ok(
    updateDevice(t, id, (d) => ({
      ...d,
      interfaces: d.interfaces.map((i) => (i.index !== iface ? i : name === null ? without(i, key) : { ...i, [key]: name })),
    })),
  );
}

/** Router: Zugriffsliste an ein Subinterface («interface eth0.10») binden; null entfernt. */
export function setSubinterfaceAccessList(t: Topology, id: string, parent: number, vlan: number, direction: 'in' | 'out', name: string | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'router') return fail('notAclCapable');
  if (!device.subinterfaces?.some((s) => s.parent === parent && s.vlan === vlan)) return fail('unknownSubinterface');
  if (name !== null && !ACL_NAME.test(name)) return aclNameError(name);
  const key = direction === 'in' ? 'aclIn' : 'aclOut';
  return ok(
    updateDevice(t, id, (d) => ({
      ...d,
      subinterfaces: (d.subinterfaces ?? []).map((s) => (s.parent !== parent || s.vlan !== vlan ? s : name === null ? without(s, key) : { ...s, [key]: name })),
    })),
  );
}

/** Zugriffsliste an ein VLAN-Interface (SVI) binden: «in» = aus dem VLAN, «out» = ins VLAN; null entfernt. */
export function setSviAccessList(t: Topology, id: string, vlan: number, direction: 'in' | 'out', name: string | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.unmanaged) return fail('unmanagedSwitch');
  if (!canAccessList(device.type)) return fail('notAclCapable');
  if (!isSwitchType(device.type)) return fail('notAclCapable');
  if (!device.svis?.some((s) => s.vlan === vlan)) return fail('unknownSubinterface');
  if (name !== null && !ACL_NAME.test(name)) return aclNameError(name);
  const key = direction === 'in' ? 'aclIn' : 'aclOut';
  return ok(
    updateDevice(t, id, (d) => ({
      ...d,
      svis: (d.svis ?? []).map((s) => (s.vlan !== vlan ? s : name === null ? without(s, key) : { ...s, [key]: name })),
    })),
  );
}

export function addVpnTunnel(t: Topology, id: string, tunnel: VpnTunnel): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!isRouterLike(device.type)) return fail('notARouter');
  if ((device.vpn?.length ?? 0) >= MAX_VPN_TUNNELS) return fail('tooMany', { max: MAX_VPN_TUNNELS });
  const checked = checkVpnTunnel(tunnel, device.vpn ?? []);
  if (!checked.ok) return { ok: false, error: checked.error };
  return ok(updateDevice(t, id, (d) => ({ ...d, vpn: [...(d.vpn ?? []), checked.value] })));
}

/** Geräte, die sich per Remote-Access-VPN einwählen können: echte Endgeräte (keine Client-Gruppe, kein IP-Telefon/Kamera). */
export function canVpnClient(type: DeviceType): boolean {
  return DEVICE_SPECS[type].role === 'endpoint' && type !== 'clientgroup' && type !== 'ipphone' && type !== 'camera';
}

export const MAX_CONTAINERS = 20;

/** Prüft einen Container-Host (ohne Gerätebezug); gibt den Fehlercode zurück oder null. */
export function checkContainerHost(config: ContainerHostConfig): ErrorCode | null {
  const subnet = parseIp(config.subnet.split('/')[0] ?? '');
  const prefix = config.subnet.includes('/') ? Number(config.subnet.split('/')[1]) : NaN;
  if (subnet === null || !Number.isInteger(prefix) || prefix < 1 || prefix > 30) return 'invalidNetwork';
  const gw = parseIp(config.gateway);
  if (gw === null || networkOf(gw, prefix) !== networkOf(subnet, prefix)) return 'invalidIp';
  if (config.containers.length > MAX_CONTAINERS) return 'tooMany';
  const names = new Set<string>();
  const hostPorts = new Set<number>();
  for (const c of config.containers) {
    if (!c.name.trim() || c.name.length > 40) return 'nameTooLong';
    if (names.has(c.name)) return 'duplicateForward';
    names.add(c.name);
    const ip = parseIp(c.ip);
    if (ip === null || networkOf(ip, prefix) !== networkOf(subnet, prefix) || ip === gw) return 'invalidIp';
    for (const p of c.publish ?? []) {
      if (!Number.isInteger(p.hostPort) || p.hostPort < 1 || p.hostPort > 65535) return 'invalidPort';
      if (!Number.isInteger(p.containerPort) || p.containerPort < 1 || p.containerPort > 65535) return 'invalidPort';
      if (hostPorts.has(p.hostPort)) return 'duplicateForward';
      hostPorts.add(p.hostPort);
    }
  }
  return null;
}

/** Container-Host auf einem Server setzen (oder mit null entfernen). */
export function setContainerHost(t: Topology, id: string, config: ContainerHostConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'server') return fail('notManageable');
  if (!config) return ok(updateDevice(t, id, (d) => without(d, 'containerHost')));
  const issue = checkContainerHost(config);
  if (issue) return fail(issue, issue === 'tooMany' ? { max: MAX_CONTAINERS } : issue === 'nameTooLong' ? { max: 40 } : {});
  return ok(updateDevice(t, id, (d) => ({ ...d, containerHost: config })));
}

/** SD-WAN-Richtlinien am Router setzen (oder mit leerer Liste entfernen). */
export function setSdwan(t: Topology, id: string, policies: SdwanPolicy[]): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!isRouterLike(device.type)) return fail('notARouter');
  for (const p of policies) {
    if (p.name.length > 40) return fail('nameTooLong', { max: 40 });
    if (!p.prefer.length) return fail('sdwanNoUplink');
    if (p.dstPort !== undefined && (!Number.isInteger(p.dstPort) || p.dstPort < 0 || p.dstPort > 65535)) return fail('invalidPort');
    if (p.dscp !== undefined && (!Number.isInteger(p.dscp) || p.dscp < 0 || p.dscp > 63)) return fail('invalidDscp');
    if (p.prefer.some((i) => !device.interfaces.some((f) => f.index === i))) return fail('unknownInterface');
  }
  if (!policies.length) return ok(updateDevice(t, id, (d) => without(d, 'sdwan')));
  return ok(updateDevice(t, id, (d) => ({ ...d, sdwan: policies })));
}

/** Remote-Access-VPN-Gateway am Router setzen (oder mit null entfernen). */
export function setVpnServer(t: Topology, id: string, server: RemoteVpnServer | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!isRouterLike(device.type)) return fail('notARouter');
  if (!server) return ok(updateDevice(t, id, (d) => without(d, 'vpnServer')));
  const checked = checkRemoteVpnServer(server);
  if (!checked.ok) return { ok: false, error: checked.error };
  return ok(updateDevice(t, id, (d) => ({ ...d, vpnServer: checked.value })));
}

/** Remote-Access-VPN-Client am Endgerät setzen (oder mit null entfernen). */
export function setVpnClient(t: Topology, id: string, client: VpnClient | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canVpnClient(device.type)) return fail('notAnEndpoint');
  if (!client) return ok(updateDevice(t, id, (d) => without(d, 'vpnClient')));
  const checked = checkVpnClient(client);
  if (!checked.ok) return { ok: false, error: checked.error };
  return ok(updateDevice(t, id, (d) => ({ ...d, vpnClient: checked.value })));
}

/** WireGuard-Gateway am Router setzen (oder mit null entfernen). */
export function setWireguardServer(t: Topology, id: string, server: WireguardServer | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!isRouterLike(device.type)) return fail('notARouter');
  if (!server) return ok(updateDevice(t, id, (d) => without(d, 'wgServer')));
  const checked = checkWireguardServer(server);
  if (!checked.ok) return { ok: false, error: checked.error };
  return ok(updateDevice(t, id, (d) => ({ ...d, wgServer: checked.value })));
}

/** WireGuard-Client am Endgerät setzen (oder mit null entfernen). */
export function setWireguardClient(t: Topology, id: string, client: WireguardClient | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canVpnClient(device.type)) return fail('notAnEndpoint');
  if (!client) return ok(updateDevice(t, id, (d) => without(d, 'wgClient')));
  const checked = checkWireguardClient(client);
  if (!checked.ok) return { ok: false, error: checked.error };
  return ok(updateDevice(t, id, (d) => ({ ...d, wgClient: checked.value })));
}

export function removeVpnTunnel(t: Topology, id: string, index: number): Result<Topology> {
  const device = getDevice(t, id);
  if (!device?.vpn?.[index]) return fail('unknownDevice');
  return ok(
    updateDevice(t, id, (d) => {
      const vpn = (d.vpn ?? []).filter((_, i) => i !== index);
      return vpn.length ? { ...d, vpn } : without(d, 'vpn');
    }),
  );
}

function without<T extends object, K extends keyof T>(value: T, key: K): Omit<T, K> {
  const { [key]: _removed, ...rest } = value;
  return rest;
}

/** Router: Anschluss zwischen Ethernet und seriell umstellen (nur ohne Kabel). */
export function setPortSerial(t: Topology, id: string, index: number, serial: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'router') return fail('notSerialCapable');
  const port = device.interfaces[index];
  if (!port) return fail('unknownInterface');
  if (port.sfpSlot) return fail('notSerialCapable');
  if (!!port.serial === serial) return ok(t);
  if (cableAt(t, { device: id, iface: index })) return fail('interfaceConnected', { device: device.name, index });
  return ok(
    changePort(t, id, index, (i) => {
      const base = without(without(i, 'serial'), 'encapsulation');
      // Serielle Leitungen kennen kein NAT-Flag für Ethernet-Heimrouter nicht – Adresse bleibt erhalten.
      return serial ? { ...base, serial: true } : base;
    }),
  );
}

export function setEncapsulation(t: Topology, id: string, index: number, encapsulation: SerialEncapsulation): Result<Topology> {
  const device = getDevice(t, id);
  const port = device?.interfaces[index];
  if (!device || !port) return fail('unknownInterface');
  if (!port.serial) return fail('notSerialCapable');
  return ok(changePort(t, id, index, (i) => (encapsulation === 'hdlc' ? without(i, 'encapsulation') : { ...i, encapsulation })));
}

export function setOspfCost(t: Topology, id: string, index: number, cost: number | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device?.interfaces[index]) return fail('unknownInterface');
  if (cost !== null && (!Number.isInteger(cost) || cost < 1 || cost > 65535)) return fail('invalidCost');
  return ok(changePort(t, id, index, (i) => (cost === null || cost === 10 ? without(i, 'ospfCost') : { ...i, ospfCost: cost })));
}

export function setGroupSize(t: Topology, id: string, size: number): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'clientgroup') return fail('invalidGroupSize');
  if (!Number.isInteger(size) || size < 2 || size > MAX_GROUP_SIZE) return fail('invalidGroupSize', { max: MAX_GROUP_SIZE });
  return ok(updateDevice(t, id, (d) => ({ ...d, groupSize: size })));
}

export function setModemKind(t: Topology, id: string, kind: ModemKind | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'modem' && device.type !== 'cpe') return fail('notAModem');
  return ok(updateDevice(t, id, (d) => (kind ? { ...d, modem: { kind } } : without(d, 'modem'))));
}

export function addStaticNat(t: Topology, id: string, rule: StaticNat): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!natCapable(device)) return fail('notARouter');
  const inside = rule.inside.trim();
  const outside = rule.outside.trim();
  if (parseIp(inside) === null) return { ok: false, error: { code: 'invalidIp', params: { value: inside }, field: 'inside' } };
  if (parseIp(outside) === null) return { ok: false, error: { code: 'invalidIp', params: { value: outside }, field: 'outside' } };
  const list = device.staticNat ?? [];
  // Eine innere Adresse hat höchstens eine Quell-Übersetzung, eine äussere höchstens ein Ziel.
  const snat = (r: StaticNat) => r.kind !== 'dnat';
  const dnat = (r: StaticNat) => r.kind !== 'snat';
  const clash = list.some((r) => (snat(r) && snat(rule) && r.inside === inside) || (dnat(r) && dnat(rule) && r.outside === outside) || (r.inside === inside && r.outside === outside));
  if (clash) return { ok: false, error: { code: 'duplicateNat', field: 'inside' } };
  return ok(updateDevice(t, id, (d) => ({ ...d, staticNat: [...list, { inside, outside, ...(rule.kind ? { kind: rule.kind } : {}) }] })));
}

export function removeStaticNat(t: Topology, id: string, index: number): Result<Topology> {
  const device = getDevice(t, id);
  if (!device?.staticNat?.[index]) return fail('unknownRoute');
  const list = device.staticNat.filter((_, i) => i !== index);
  return ok(updateDevice(t, id, (d) => (list.length ? { ...d, staticNat: list } : without(d, 'staticNat'))));
}

/** Provider: CGNAT pro Kundenanschluss und die öffentliche Adresse dafür. */
export function setCgnat(t: Topology, id: string, index: number, enabled: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'internet') return fail('notARouter');
  if (!device.interfaces[index]) return fail('unknownInterface');
  return ok(changePort(t, id, index, (i) => (enabled ? { ...i, cgnat: true } : without(i, 'cgnat'))));
}

export function setCgnatAddress(t: Topology, id: string, address: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'internet') return fail('notARouter');
  const value = address.trim();
  if (value && parseIp(value) === null) return { ok: false, error: { code: 'invalidIp', params: { value }, field: 'cgnatAddress' } };
  return ok(updateDevice(t, id, (d) => (value ? { ...d, cgnatAddress: value } : without(d, 'cgnatAddress'))));
}

function routingDevice(t: Topology, id: string): Result<Device> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canRouteDynamically(device.type)) return fail('notARouter');
  return ok(device);
}

export function setOspf(t: Topology, id: string, config: OspfConfig | null): Result<Topology> {
  const device = routingDevice(t, id);
  if (!device.ok) return device;
  if (config) {
    const issue = checkOspf(config);
    if (issue) return { ok: false, error: issue };
  }
  return ok(updateDevice(t, id, (d) => (config ? { ...d, ospf: normalizeOspf(config) } : without(d, 'ospf'))));
}

export function setBgp(t: Topology, id: string, config: BgpConfig | null): Result<Topology> {
  const device = routingDevice(t, id);
  if (!device.ok) return device;
  if (config) {
    const issue = checkBgp(config);
    if (issue) return { ok: false, error: issue };
  }
  return ok(updateDevice(t, id, (d) => (config ? { ...d, bgp: normalizeBgp(config) } : without(d, 'bgp'))));
}

export function setRip(t: Topology, id: string, config: RipConfig | null): Result<Topology> {
  const device = routingDevice(t, id);
  if (!device.ok) return device;
  if (config) {
    const issue = checkRip(config);
    if (issue) return { ok: false, error: issue };
  }
  return ok(updateDevice(t, id, (d) => (config ? { ...d, rip: normalizeRip(config) } : without(d, 'rip'))));
}

/** OSPFv3 einrichten (null = aus). Anschlüsse: Ports oder, beim Layer-3-Switch, VLAN-Interfaces. */
export function setOspf6(t: Topology, id: string, config: Ospf6Config | null): Result<Topology> {
  const device = routingDevice(t, id);
  if (!device.ok) return device;
  if (config) {
    const issue = checkOspf6(config, (index) => hasLink6(device.value, index));
    if (issue) return { ok: false, error: issue };
  }
  return ok(updateDevice(t, id, (d) => (config ? { ...d, ospf6: normalizeOspf6(config) } : without(d, 'ospf6'))));
}

export function setRipng(t: Topology, id: string, config: RipngConfig | null): Result<Topology> {
  const device = routingDevice(t, id);
  if (!device.ok) return device;
  if (config) {
    const issue = checkRipng(config, (index) => hasLink6(device.value, index));
    if (issue) return { ok: false, error: issue };
  }
  return ok(updateDevice(t, id, (d) => (config ? { ...d, ripng: normalizeRipng(config) } : without(d, 'ripng'))));
}

/** Dokumentiertes VLAN mit Farbe anlegen oder ändern; die Farbe erscheint an allen Switch-Ports dieses VLANs. */
export function setVlanDef(t: Topology, vlan: VlanDef): Result<Topology> {
  if (!Number.isInteger(vlan.id) || vlan.id < 1 || vlan.id > 4094) return fail('invalidVlan');
  const name = vlan.name?.trim().slice(0, 32);
  const entry: VlanDef = { id: vlan.id, color: vlan.color, ...(name ? { name } : {}) };
  const list = (t.vlans ?? []).filter((v) => v.id !== vlan.id);
  return ok({ ...t, vlans: [...list, entry].sort((a, b) => a.id - b.id) });
}

export function removeVlanDef(t: Topology, id: number): Result<Topology> {
  const list = (t.vlans ?? []).filter((v) => v.id !== id);
  if (list.length === (t.vlans ?? []).length) return ok(t);
  const { vlans: _v, ...rest } = t;
  return ok(list.length ? { ...t, vlans: list } : rest);
}

/** Farbe eines VLANs: aus der VLAN-Liste, sonst vom Dokumentationsbereich mit dieser VLAN-Nummer. */
export function vlanColor(t: Topology, vlan: number): TagColor | undefined {
  return t.vlans?.find((v) => v.id === vlan)?.color ?? t.areas?.find((a) => a.vlan === vlan && a.kind !== 'rack')?.color;
}

/** Name eines VLANs aus der Dokumentation (VLAN-Liste oder Bereichstitel). */
export function vlanLabel(t: Topology, vlan: number): string | undefined {
  return t.vlans?.find((v) => v.id === vlan)?.name ?? t.areas?.find((a) => a.vlan === vlan && a.kind !== 'rack')?.title;
}

// --- WLAN-Roaming --------------------------------------------------------------

/** Signal muss um so viele Prozentpunkte besser sein, bevor ein Client wechselt (Hysterese, verhindert Hin und Her). */
export const ROAMING_MARGIN = 10;

export interface RoamingDecision {
  cable: string;
  from: string;
  to: string;
  iface: number;
  signal: number;
}

/**
 * Würde ein WLAN-Client zu einem anderen Access Point wechseln? Kandidaten
 * strahlen dieselbe SSID mit demselben Passwort aus, haben einen freien
 * Funkplatz und ein deutlich besseres Signal als der aktuelle.
 */
export function roamingTarget(t: Topology, clientId: string): RoamingDecision | null {
  const client = getDevice(t, clientId);
  if (!client?.wifi || !isWifiCapable(client.type)) return null;
  const cable = cablesOf(t, clientId).find((c) => c.medium === 'wireless');
  if (!cable) return null;
  const currentAp = getDevice(t, otherEnd(cable, clientId).device);
  if (!currentAp || currentAp.type !== 'accesspoint') return null;
  const current = signalBetween(client, currentAp);
  let best: RoamingDecision | null = null;
  for (const ap of t.devices) {
    if (ap.type !== 'accesspoint' || ap.id === currentAp.id || !ap.wlan) continue;
    const wifi = client.wifi;
    if (!servedWlans(t, ap).some((w) => w.ssid === wifi.ssid && (w.password ?? '') === (wifi.password ?? ''))) continue;
    const signal = signalBetween(client, ap);
    if (signal < MIN_SIGNAL || signal < current + ROAMING_MARGIN) continue;
    const free = ap.interfaces.find((i) => i.index > 0 && !i.shutdown && !cableAt(t, { device: ap.id, iface: i.index }));
    if (!free) continue;
    if (!best || signal > best.signal) best = { cable: cable.id, from: currentAp.id, to: ap.id, iface: free.index, signal };
  }
  return best;
}

/** Funkverbindung des Clients auf den neuen Access Point umhängen. */
export function applyRoaming(t: Topology, decision: RoamingDecision): Result<Topology> {
  const cable = getCable(t, decision.cable);
  if (!cable) return fail('unknownCable');
  const end: 'a' | 'b' = cable.a.device === decision.from ? 'a' : 'b';
  if (cableAt(t, { device: decision.to, iface: decision.iface })) return fail('interfaceInUse', { device: decision.to, index: decision.iface });
  return ok({ ...t, cables: t.cables.map((c) => (c.id === cable.id ? { ...c, [end]: { device: decision.to, iface: decision.iface } } : c)) });
}

// --- Gerät duplizieren ---------------------------------------------------------

/**
 * Kopie eines Geräts neben dem Original: gleiche Ausstattung und Einstellungen,
 * aber neue MAC-Adressen und ohne IP-Adressen (sonst gäbe es Konflikte) und ohne Kabel.
 */
export function duplicateDevice(t: Topology, id: string, name: string, offset = 80): Result<{ topology: Topology; id: string }> {
  const original = getDevice(t, id);
  if (!original) return fail('unknownDevice');
  const checked = checkName(t, name);
  if (!checked.ok) return checked;
  const seq = t.nextId;
  const interfaces = original.interfaces.map((i) => {
    const { ip: _ip, mask: _mask, ...rest } = i;
    return { ...rest, mac: macFor(seq, i.index) };
  });
  const { rack: _rack, ...rest } = original;
  const copy: Device = {
    ...structuredCloneSafe(rest),
    id: `d${seq}`,
    name: checked.value,
    position: { x: original.position.x + offset, y: original.position.y + offset },
    interfaces,
  };
  // Dienste mit fester Adresse (DHCP-Server) brauchen eine eigene Adresse; ohne Adresse wird daraus nichts.
  if (copy.dhcpServer) delete copy.dhcpServer;
  if (copy.svis) copy.svis = copy.svis.map(({ ip: _i, mask: _m, ...s }) => s);
  if (copy.subinterfaces) copy.subinterfaces = copy.subinterfaces.map(({ ip: _i, mask: _m, ...s }) => s);
  return ok({ topology: { ...t, devices: [...t.devices, copy], nextId: seq + 1 }, id: copy.id });
}

function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

// --- Klassen-Verbund ------------------------------------------------------------------------

/** Anschluss des Standorts an die Klassen-Infrastruktur setzen (null = nicht verbunden). */
export function setVerbund(t: Topology, id: string, iface: number | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return { ok: false, error: { code: 'unknownDevice' } };
  if (iface === null) return ok(updateDevice(t, id, (d) => without(d, 'verbund')));
  if (!['modem', 'cpe', 'router', 'firewall'].includes(device.type)) return { ok: false, error: { code: 'verbundNotSupported' } };
  if (!Number.isInteger(iface) || iface < 0 || iface >= device.interfaces.length) return { ok: false, error: { code: 'unknownInterface' } };
  // Nur ein Anschluss je Standort.
  const cleared = { ...t, devices: t.devices.map((d) => (d.id !== id && d.verbund ? without(d, 'verbund') : d)) };
  return ok(updateDevice(cleared, id, (d) => ({ ...d, verbund: { iface } })));
}

/** Internet-Gerät als Provider der Klassen-Infrastruktur markieren. */
export function setVerbundProvider(t: Topology, id: string, on: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return { ok: false, error: { code: 'unknownDevice' } };
  if (device.type !== 'internet') return { ok: false, error: { code: 'verbundNotSupported' } };
  const cleared = { ...t, devices: t.devices.map((d) => (d.verbundProvider ? without(d, 'verbundProvider') : d)) };
  return ok(on ? updateDevice(cleared, id, (d) => ({ ...d, verbundProvider: true })) : cleared);
}

// --- Power over Ethernet ----------------------------------------------------------

/** PoE eines Switches einschalten (Typ und Budget in Watt) oder mit null ausschalten. */
export function setPoe(t: Topology, id: string, config: PoeConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canSupplyPoe(device.type)) return fail('notPoeCapable');
  if (config === null) return ok(updateDevice(t, id, (d) => without(d, 'poe')));
  if (!(config.standard in POE_STANDARDS)) return fail('invalidPoeBudget', { value: String(config.standard) });
  const budget = Math.round(config.budget * 10) / 10;
  if (!Number.isFinite(budget) || budget <= 0 || budget > MAX_POE_BUDGET) return fail('invalidPoeBudget', { value: String(config.budget) });
  return ok(updateDevice(t, id, (d) => ({ ...d, poe: { standard: config.standard, budget } })));
}

/** PoE an einem Port abschalten («power inline never») oder wieder erlauben. */
export function setPortPoe(t: Topology, id: string, index: number, enabled: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.unmanaged) return fail('unmanagedSwitch');
  if (!canSupplyPoe(device.type)) return fail('notPoeCapable');
  if (!device.interfaces[index]) return fail('unknownInterface');
  return ok(updatePort(t, id, index, (i) => (enabled ? without(i, 'poeOff') : { ...i, poeOff: true })));
}

/** Stromversorgung eines gespeisten Geräts: PoE oder Netzteil. */
export function setPowerSource(t: Topology, id: string, power: PowerSource): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canBePowered(device.type)) return fail('notPowerable');
  return ok(updateDevice(t, id, (d) => ({ ...d, power })));
}

/** PoE-Klasse 0–8 eines gespeisten Geräts; null = Standard des Geräts. */
export function setPoeClass(t: Topology, id: string, poeClass: number | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canBePowered(device.type)) return fail('notPowerable');
  if (poeClass === null) return ok(updateDevice(t, id, (d) => without(d, 'poeClass')));
  if (!Number.isInteger(poeClass) || poeClass < 0 || poeClass > 8) return fail('invalidPoeClass', { value: String(poeClass) });
  return ok(updateDevice(t, id, (d) => ({ ...d, poeClass })));
}

// --- QoS und Telefonie ------------------------------------------------------------

/** Geräte mit Prioritäts-Warteschlangen. */
export const canQos = (type: DeviceType) => type === 'switch' || type === 'l3switch' || type === 'router' || type === 'firewall';

/** QoS einschalten (mit Vertrauen in DSCP) oder mit null ausschalten. */
export function setQos(t: Topology, id: string, config: QosConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.unmanaged) return fail('unmanagedSwitch');
  if (!canQos(device.type)) return fail('notQosCapable');
  if (config === null) return ok(updateDevice(t, id, (d) => without(d, 'qos')));
  return ok(updateDevice(t, id, (d) => ({ ...d, qos: config.trust === false ? { trust: false } : {} })));
}

/** Bandbreite eines Ports in kbit/s (Engpass); null = unbegrenzt. */
export function setPortRate(t: Topology, id: string, index: number, rate: number | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.unmanaged) return fail('unmanagedSwitch');
  if (!canQos(device.type)) return fail('notQosCapable');
  if (!device.interfaces[index]) return fail('unknownInterface');
  if (rate === null) return ok(updatePort(t, id, index, (i) => without(i, 'rate')));
  if (!Number.isInteger(rate) || rate < MIN_RATE || rate > MAX_RATE) return fail('invalidRate', { value: String(rate) });
  return ok(updatePort(t, id, index, (i) => ({ ...i, rate })));
}

/** SIP-Passwort: 1–64 Zeichen ohne Steuerzeichen, «"» und «\» (es landet im Header-Text). */
export function validSipPassword(v: unknown): v is string {
  return typeof v === 'string' && v.length >= 1 && v.length <= 64 && !/[\u0000-\u001f"\\]/.test(v);
}

/** Codec-Liste eines Telefons: 1–3 verschiedene bekannte Codecs. */
export function validCodecs(list: unknown): list is Codec[] {
  return Array.isArray(list) && list.length >= 1 && list.length <= CODEC_IDS.length && new Set(list).size === list.length && list.every((c) => (CODEC_IDS as readonly unknown[]).includes(c));
}

/** Rufnummer: 2–15 Ziffern (Nebenstelle bis Nummer im E.164-Umfang, ITU-T E.164). */
export const PHONE_NUMBER = /^[0-9]{2,15}$/;

/** IP-Telefon: Rufnummer, Telefonanlage und Markierung; null entfernt die Einstellung. */
export function setVoip(t: Topology, id: string, config: VoipConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.type !== 'ipphone') return fail('notAPhone');
  if (config === null) return ok(updateDevice(t, id, (d) => without(d, 'voip')));
  const number = config.number.trim();
  if (!PHONE_NUMBER.test(number)) return fail('invalidPhoneNumber', { value: number });
  if (t.devices.some((d) => d.id !== id && d.voip?.number === number)) return fail('duplicatePhoneNumber', { value: number });
  const server = config.server?.trim() ?? '';
  if (server && parseIp(server) === null) return { ok: false, error: { code: 'invalidIp', params: { value: server }, field: 'server' } };
  const codecs = config.codecs;
  if (codecs !== undefined && !validCodecs(codecs)) return fail('invalidCodecs');
  const password = config.password;
  if (password !== undefined && !validSipPassword(password)) return { ok: false, error: { code: 'invalidPassword', field: 'password' } };
  const encrypt = config.encrypt === true;
  return ok(updateDevice(t, id, (d) => ({ ...d, voip: { number, ...(server ? { server } : {}), ...(config.marking === false ? { marking: false } : {}), ...(config.autoAnswer === false ? { autoAnswer: false } : {}), ...(config.dnd ? { dnd: true } : {}), ...(codecs ? { codecs: [...codecs] } : {}), ...(password ? { password } : {}), ...(encrypt ? { encrypt: true } : {}) } })));
}

/** Grenzen der Telefonanlage (Rufgruppen, Mitglieder, Umleitungen, Comboxen, Wählplan-Regeln). */
export const PBX_LIMITS = { groups: 20, members: 20, forwards: 50, boxes: 100, rules: 30, accounts: 20, extensions: 100 } as const;
/** Benutzername eines SIP-Kontos und Durchwahl-Präfix. */
export const SIP_USER = /^[A-Za-z0-9._-]{1,32}$/;
export const DDI_PREFIX = /^[0-9]{2,13}$/;
/** Muster im Wählplan: Ziffern, X für eine beliebige Ziffer, «.» am Ende für beliebig viele weitere. */
export const DIAL_PATTERN = /^[0-9X]{1,15}\.?$/;

/** Passt eine gewählte Nummer auf ein Muster des Wählplans? */
export function matchesDialPattern(pattern: string, number: string): boolean {
  const open = pattern.endsWith('.');
  const body = open ? pattern.slice(0, -1) : pattern;
  if (open ? number.length < body.length : number.length !== body.length) return false;
  for (let i = 0; i < body.length; i++) if (body[i] !== 'X' && body[i] !== number[i]) return false;
  return true;
}

/**
 * Prüft und bereinigt die Einstellungen einer Telefonanlage. Liefert eine Fehlermeldung mit dem
 * betroffenen Feld oder die bereinigte Konfiguration.
 */
export function cleanPbx(config: PbxConfig): Result<PbxConfig> {
  const bad = (field: string, value = '') => ({ ok: false as const, error: { code: 'invalidPbx' as const, params: { field, value }, field } });
  const num = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const out: PbxConfig = {};
  const used = new Set<string>();
  const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  const arr = (v: unknown): unknown[] | null => (v === undefined ? [] : Array.isArray(v) ? v : null);
  if (config.voicemail !== undefined && !isObj(config.voicemail)) return bad('voicemail');
  if (config.voicemail) {
    const number = num(config.voicemail.number);
    if (!PHONE_NUMBER.test(number)) return bad('voicemail', number);
    const rawBoxes = arr(config.voicemail.boxes);
    if (!rawBoxes) return bad('boxes');
    const boxes = [...new Set(rawBoxes.map(num))];
    if (boxes.length > PBX_LIMITS.boxes) return bad('boxes', String(boxes.length));
    for (const b of boxes) if (!PHONE_NUMBER.test(b) || b === number) return bad('boxes', b);
    out.voicemail = { number, boxes };
    used.add(number);
  }
  if (config.groups !== undefined && !Array.isArray(config.groups)) return bad('groups');
  if (config.forwards !== undefined && !Array.isArray(config.forwards)) return bad('forwards');
  if (config.dialPlan !== undefined && !Array.isArray(config.dialPlan)) return bad('dialPlan');
  if (config.groups?.length) {
    if (config.groups.length > PBX_LIMITS.groups) return bad('groups', String(config.groups.length));
    out.groups = [];
    for (const g of config.groups) {
      if (!isObj(g)) return bad('group');
      const number = num(g.number);
      if (!PHONE_NUMBER.test(number) || used.has(number)) return bad('group', number);
      used.add(number);
      const rawMembers = arr(g.members);
      if (!rawMembers) return bad('members', number);
      const members = [...new Set(rawMembers.map(num))];
      if (members.length === 0 || members.length > PBX_LIMITS.members) return bad('members', number);
      for (const m of members) if (!PHONE_NUMBER.test(m) || m === number) return bad('members', m);
      const name = typeof g.name === 'string' ? g.name.trim().slice(0, 40) : '';
      out.groups.push({ number, ...(name ? { name } : {}), members, ...(g.mode === 'sequential' ? { mode: 'sequential' as const } : {}) });
    }
  }
  if (config.forwards?.length) {
    if (config.forwards.length > PBX_LIMITS.forwards) return bad('forwards', String(config.forwards.length));
    out.forwards = [];
    const seen = new Set<string>();
    for (const f of config.forwards) {
      if (!isObj(f)) return bad('forwardFrom');
      const from = num(f.from);
      const to = num(f.to);
      if (!PHONE_NUMBER.test(from)) return bad('forwardFrom', from);
      if (!PHONE_NUMBER.test(to) || to === from) return bad('forwardTo', to);
      if (f.when !== 'always' && f.when !== 'busy' && f.when !== 'noAnswer') return bad('forwardWhen', String(f.when));
      if (seen.has(`${from}/${f.when}`)) return bad('forwardFrom', from);
      seen.add(`${from}/${f.when}`);
      out.forwards.push({ from, when: f.when, to });
    }
  }
  if (config.dialPlan?.length) {
    if (config.dialPlan.length > PBX_LIMITS.rules) return bad('dialPlan', String(config.dialPlan.length));
    out.dialPlan = [];
    for (const r of config.dialPlan) {
      if (!isObj(r)) return bad('pattern');
      const pattern = num(r.pattern).toUpperCase();
      if (!DIAL_PATTERN.test(pattern)) return bad('pattern', pattern);
      if (r.action !== 'trunk' && r.action !== 'block') return bad('action', String(r.action));
      out.dialPlan.push({ pattern, action: r.action });
    }
  }
  const password = (v: unknown) => (validSipPassword(v) ? v : null);
  if (config.trunk !== undefined) {
    const tr = config.trunk;
    if (!isObj(tr)) return bad('trunk');
    const provider = num(tr.provider);
    if (parseIp(provider) === null) return bad('provider', provider);
    const user = num(tr.user);
    if (!SIP_USER.test(user)) return bad('user', user);
    const pw = password(tr.password);
    if (pw === null) return bad('password');
    const ddi = num(tr.ddi);
    if (!DDI_PREFIX.test(ddi)) return bad('ddi', ddi);
    const main = num(tr.main);
    if (main && !PHONE_NUMBER.test(main)) return bad('main', main);
    out.trunk = { provider, user, password: pw, ddi, ...(main ? { main } : {}) };
  }
  if (config.accounts !== undefined) {
    if (!Array.isArray(config.accounts) || config.accounts.length > PBX_LIMITS.accounts) return bad('accounts');
    const users = new Set<string>();
    const accounts = [];
    for (const a of config.accounts) {
      if (!isObj(a)) return bad('accounts');
      const user = num(a.user);
      if (!SIP_USER.test(user) || users.has(user)) return bad('user', user);
      users.add(user);
      const pw = password(a.password);
      if (pw === null) return bad('password');
      const ddi = num(a.ddi);
      if (!DDI_PREFIX.test(ddi)) return bad('ddi', ddi);
      accounts.push({ user, password: pw, ddi });
    }
    if (accounts.length) out.accounts = accounts;
  }
  if (config.extensions !== undefined) {
    if (!Array.isArray(config.extensions) || config.extensions.length > PBX_LIMITS.extensions) return bad('extensions');
    const numbers = new Set<string>();
    const extensions = [];
    for (const e of config.extensions) {
      if (!isObj(e)) return bad('extensions');
      const number = num(e.number);
      if (!PHONE_NUMBER.test(number) || numbers.has(number)) return bad('extension', number);
      numbers.add(number);
      const pw = password(e.password);
      if (pw === null) return bad('password', number);
      extensions.push({ number, password: pw });
    }
    if (extensions.length) out.extensions = extensions;
  }
  if (config.encrypt !== undefined && config.encrypt !== true) return bad('encrypt');
  if (config.encrypt) out.encrypt = true;
  if (config.ringSeconds !== undefined) {
    if (!Number.isInteger(config.ringSeconds) || config.ringSeconds < 3 || config.ringSeconds > 60) return bad('ringSeconds', String(config.ringSeconds));
    if (config.ringSeconds !== 10) out.ringSeconds = config.ringSeconds;
  }
  return ok(out);
}

/** Telefonanlage einrichten (Rufgruppen, Umleitungen, Combox, Wählplan); null = alles löschen. */
export function setPbx(t: Topology, id: string, config: PbxConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!device.sipServer) return fail('notAServer');
  if (config === null) return ok(updateDevice(t, id, (d) => without(d, 'pbx')));
  const clean = cleanPbx(config);
  if (!clean.ok) return clean;
  const empty = Object.keys(clean.value).length === 0;
  return ok(updateDevice(t, id, (d) => (empty ? without(d, 'pbx') : { ...d, pbx: clean.value })));
}

/** Server: Telefonanlage (SIP) ein- oder ausschalten. */
/** Physische Schutzmassnahmen eines Geräts (Reiter «Schutz»). */
export const PROTECTIONS = ['usbLocked', 'surgeProtection', 'diskEncrypted'] as const;
export type Protection = (typeof PROTECTIONS)[number];

/** Welche Geräte eine Schutzmassnahme haben können. */
export function canProtect(type: DeviceType, measure: Protection): boolean {
  if (measure === 'surgeProtection') return type !== 'internet';
  // USB-Sperre und Festplattenverschlüsselung nur auf Rechnern (PC, Notebook, Server).
  return canInstall(type);
}

/** Physische Schutzmassnahme ein- oder ausschalten. */
export function setPhysicalProtection(t: Topology, id: string, measure: Protection, on: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (isAttacker(device) || !canProtect(device.type, measure)) return fail('notApplicable');
  return ok(updateDevice(t, id, (d) => (on ? { ...d, [measure]: true } : without(d, measure))));
}

export function setSipServer(t: Topology, id: string, enabled: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canHostServices(device.type)) return fail('notAServer');
  return ok(updateDevice(t, id, (d) => (enabled ? { ...d, sipServer: true } : without(without(d, 'sipServer'), 'pbx'))));
}

/** Grösse der gespeicherten Konfiguration (Text) höchstens. */
export const MAX_STARTUP_CONFIG = 200_000;

/** Konfiguration speichern («startup-config») oder mit null löschen («erase startup-config»). */
export function setStartupConfig(t: Topology, id: string, text: string | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.unmanaged) return fail('unmanagedSwitch');
  if (text === null) return ok(updateDevice(t, id, (d) => without(d, 'startupConfig')));
  if (text.length > MAX_STARTUP_CONFIG) return fail('tooMany', { max: MAX_STARTUP_CONFIG });
  return ok(updateDevice(t, id, (d) => ({ ...d, startupConfig: text })));
}

// --- Betrieb: Zeit (NTP), Überwachung (SNMP), Ablage (TFTP), Datensicherung -------------

/** Höchstens so viele Dateien auf einem Rechner (TFTP-Server und Sicherungsserver zusammen). */
export const MAX_FILES = 50;
/** Grösste Datei in Zeichen (Konfiguration oder Sicherung). */
export const MAX_FILE_SIZE = 200_000;
/** Alle Dateien eines Rechners zusammen. */
export const MAX_FILES_TOTAL = 1_000_000;
/** Dateinamen: Buchstaben, Ziffern, «.», «-», «_» (kein Pfad, damit niemand ausserhalb der Ablage schreibt). */
export const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/** Community: druckbares ASCII ohne Leerzeichen, 1–32 Zeichen. */
export const COMMUNITY = /^[\x21-\x7e]{1,32}$/;
export const MAX_SNMP_TARGETS = 16;
export const SNMP_INTERVALS = { min: 5, max: 3600 } as const;
export const BACKUP_INTERVALS = { min: 1, max: 1440 } as const;
export const MAX_BACKUP_KEEP = 10;
/** Felder eines Rechners, die eine Sicherung enthält: die Daten seiner Dienste. */
export const BACKUP_FIELDS = ['dhcpServer', 'dnsServer', 'webServer', 'mailServer', 'loadBalancer'] as const;

/** Geräte mit eigener Uhr und SNMP-Agent: dieselben wie bei Syslog (Rechner und Netzgeräte mit Adresse). */
export const canManage = (type: DeviceType): boolean => canLog(type);

/** Zeitserver des Geräts (leer schaltet NTP aus). */
export function setNtp(t: Topology, id: string, target: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canManage(device.type)) return fail('notManageable');
  if (device.unmanaged) return fail('unmanagedSwitch');
  const value = target.trim();
  if (!value) return ok(updateDevice(t, id, (d) => without(d, 'ntp')));
  const ip = parseIp(value);
  if (ip === null) return fail('invalidIp', { value });
  return ok(updateDevice(t, id, (d) => ({ ...d, ntp: formatIp(ip) })));
}

/** Rechner-Dienst ein- oder ausschalten: Zeitserver, TFTP-Server oder Sicherungsserver. */
export function setHostService(t: Topology, id: string, service: 'ntpServer' | 'tftpServer' | 'backupServer' | 'flowCollector' | 'metricsExporter' | 'telemetryCollector', on: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canInstall(device.type) || isAttacker(device)) return fail('notAComputer');
  return ok(updateDevice(t, id, (d) => (on ? { ...d, [service]: true } : without(d, service))));
}

/** SNMP-Agent einrichten (null schaltet ihn aus). */
export function setSnmp(t: Topology, id: string, config: SnmpAgentConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canManage(device.type)) return fail('notManageable');
  if (device.unmanaged) return fail('unmanagedSwitch');
  if (!config) return ok(updateDevice(t, id, (d) => without(d, 'snmp')));
  const checked = checkSnmpAgent(config);
  if (!checked.ok) return checked;
  return ok(updateDevice(t, id, (d) => ({ ...d, snmp: checked.value })));
}

export function checkSnmpAgent(config: SnmpAgentConfig): Result<SnmpAgentConfig> {
  const community = config.community.trim();
  if (!COMMUNITY.test(community)) return { ok: false, error: { code: 'invalidCommunity', field: 'community' } };
  const trap = config.trapHost?.trim() ?? '';
  if (trap && parseIp(trap) === null) return { ok: false, error: { code: 'invalidIp', params: { value: trap }, field: 'trapHost' } };
  const location = config.location?.trim() ?? '';
  const contact = config.contact?.trim() ?? '';
  if (location.length > 64 || contact.length > 64) return { ok: false, error: { code: 'textTooLong', params: { max: 64 }, field: location.length > 64 ? 'location' : 'contact' } };
  return ok({ community, ...(trap ? { trapHost: formatIp(parseIp(trap)!) } : {}), ...(location ? { location } : {}), ...(contact ? { contact } : {}) });
}

/** SNMP-Manager auf einem Rechner (null schaltet ihn aus). */
export function setSnmpManager(t: Topology, id: string, config: SnmpManagerConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canInstall(device.type) || isAttacker(device)) return fail('notAComputer');
  if (!config) return ok(updateDevice(t, id, (d) => without(d, 'snmpManager')));
  const checked = checkSnmpManager(config);
  if (!checked.ok) return checked;
  return ok(updateDevice(t, id, (d) => ({ ...d, snmpManager: checked.value })));
}

export function checkSnmpManager(config: SnmpManagerConfig): Result<SnmpManagerConfig> {
  const community = config.community.trim();
  if (!COMMUNITY.test(community)) return { ok: false, error: { code: 'invalidCommunity', field: 'community' } };
  if (config.targets.length > MAX_SNMP_TARGETS) return fail('tooMany', { max: MAX_SNMP_TARGETS });
  const targets: string[] = [];
  for (const raw of config.targets) {
    const ip = parseIp(raw.trim());
    if (ip === null) return { ok: false, error: { code: 'invalidIp', params: { value: raw.trim() }, field: 'targets' } };
    if (!targets.includes(formatIp(ip))) targets.push(formatIp(ip));
  }
  const interval = config.interval;
  if (interval !== undefined && !(Number.isInteger(interval) && interval >= SNMP_INTERVALS.min && interval <= SNMP_INTERVALS.max)) return { ok: false, error: { code: 'invalidInterval', params: SNMP_INTERVALS, field: 'interval' } };
  return ok({ community, targets, ...(interval !== undefined && interval !== 30 ? { interval } : {}) });
}

/** Geräte, die Flussdaten exportieren können (sehen IP-Flüsse): Router, Firewall, L3-Switch. */
export const canFlowExport = (type: DeviceType): boolean => isRouterLike(type) || type === 'l3switch';

/** Flussdaten-Export prüfen (Collector-Adresse, Protokoll, Timeouts). */
/** Metrik-Server einrichten (null schaltet ihn aus). */
export function setMetricsServer(t: Topology, id: string, config: MetricsServerConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canInstall(device.type) || isAttacker(device)) return fail('notAComputer');
  if (!config) return ok(updateDevice(t, id, (d) => without(d, 'metricsServer')));
  const checked = checkMetricsServer(config);
  if (!checked.ok) return checked;
  return ok(updateDevice(t, id, (d) => ({ ...d, metricsServer: checked.value })));
}

export function checkMetricsServer(config: MetricsServerConfig): Result<MetricsServerConfig> {
  if (config.targets.length > MAX_METRICS_TARGETS) return fail('tooMany', { max: MAX_METRICS_TARGETS });
  const targets: string[] = [];
  for (const raw of config.targets) {
    const ip = parseIp(raw.trim());
    if (ip === null) return { ok: false, error: { code: 'invalidIp', params: { value: raw.trim() }, field: 'targets' } };
    if (!targets.includes(formatIp(ip))) targets.push(formatIp(ip));
  }
  const interval = config.interval;
  if (interval !== undefined && !(Number.isInteger(interval) && interval >= SCRAPE_INTERVAL.min && interval <= SCRAPE_INTERVAL.max)) return { ok: false, error: { code: 'invalidInterval', params: { min: SCRAPE_INTERVAL.min, max: SCRAPE_INTERVAL.max }, field: 'interval' } };
  const rawRules = config.rules ?? [];
  if (rawRules.length > MAX_ALERT_RULES) return fail('tooMany', { max: MAX_ALERT_RULES });
  const rules: AlertRule[] = [];
  for (const rule of rawRules) {
    const name = rule.name.trim();
    const metric = rule.metric.trim();
    const badRule = (): Result<MetricsServerConfig> => ({ ok: false, error: { code: 'invalidAlertRule', params: { name: name || metric || '?' }, field: 'rules' } });
    if (!name || name.length > 40 || !METRIC_NAME_PATTERN.test(metric)) return badRule();
    if (!(ALERT_OPS as readonly string[]).includes(rule.op)) return badRule();
    if (!Number.isFinite(rule.threshold)) return badRule();
    if (rule.severity !== undefined && !(ALERT_SEVERITIES as readonly string[]).includes(rule.severity)) return badRule();
    if (rule.for !== undefined && !(Number.isInteger(rule.for) && rule.for >= ALERT_FOR.min && rule.for <= ALERT_FOR.max)) return badRule();
    rules.push({
      name,
      metric,
      op: rule.op,
      threshold: rule.threshold,
      ...(rule.for !== undefined && rule.for !== ALERT_FOR.default ? { for: rule.for } : {}),
      ...(rule.severity !== undefined && rule.severity !== 'warning' ? { severity: rule.severity } : {}),
    });
  }
  return ok({ targets, ...(interval !== undefined && interval !== SCRAPE_INTERVAL.default ? { interval } : {}), ...(rules.length ? { rules } : {}) });
}

export function checkFlowExport(config: FlowExportConfig): Result<FlowExportConfig> {
  const raw = (config.collector ?? '').trim();
  const ip = parseIp(raw);
  if (ip === null) return { ok: false, error: { code: 'invalidIp', params: { value: raw }, field: 'collector' } };
  if (!FLOW_PROTOCOLS.includes(config.protocol)) return fail('notAFlowExporter');
  const a = config.activeTimeout;
  if (a !== undefined && !(Number.isInteger(a) && a >= FLOW_ACTIVE_TIMEOUT.min && a <= FLOW_ACTIVE_TIMEOUT.max))
    return { ok: false, error: { code: 'invalidTimeout', params: { min: FLOW_ACTIVE_TIMEOUT.min, max: FLOW_ACTIVE_TIMEOUT.max }, field: 'activeTimeout' } };
  const i = config.idleTimeout;
  if (i !== undefined && !(Number.isInteger(i) && i >= FLOW_IDLE_TIMEOUT.min && i <= FLOW_IDLE_TIMEOUT.max))
    return { ok: false, error: { code: 'invalidTimeout', params: { min: FLOW_IDLE_TIMEOUT.min, max: FLOW_IDLE_TIMEOUT.max }, field: 'idleTimeout' } };
  return ok({
    collector: formatIp(ip),
    protocol: config.protocol,
    ...(a !== undefined && a !== FLOW_ACTIVE_TIMEOUT.default ? { activeTimeout: a } : {}),
    ...(i !== undefined && i !== FLOW_IDLE_TIMEOUT.default ? { idleTimeout: i } : {}),
  });
}

/** Flussdaten-Export einrichten (null schaltet ihn aus). */
export function setFlowExport(t: Topology, id: string, config: FlowExportConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canFlowExport(device.type)) return fail('notAFlowExporter');
  if (!config) return ok(updateDevice(t, id, (d) => without(d, 'flowExport')));
  const checked = checkFlowExport(config);
  if (!checked.ok) return checked;
  return ok(updateDevice(t, id, (d) => ({ ...d, flowExport: checked.value })));
}

/** Geräte, die Streaming-Telemetrie senden können (Router/Firewall). */
export const canTelemetry = (type: DeviceType): boolean => isRouterLike(type);

/** Prüft und normalisiert eine Telemetrie-Konfiguration. */
export function checkTelemetry(config: TelemetryConfig): Result<TelemetryConfig> {
  const raw = (config.collector ?? '').trim();
  const ip = parseIp(raw);
  if (ip === null) return { ok: false, error: { code: 'invalidIp', params: { value: raw }, field: 'collector' } };
  const n = config.interval;
  if (n !== undefined && !(Number.isInteger(n) && n >= TELEMETRY_INTERVAL.min && n <= TELEMETRY_INTERVAL.max))
    return { ok: false, error: { code: 'invalidTimeout', params: { min: TELEMETRY_INTERVAL.min, max: TELEMETRY_INTERVAL.max }, field: 'interval' } };
  const transport = config.transport === 'tls' ? 'tls' : 'tcp';
  let paths: string[] | undefined;
  if (config.paths && config.paths.length) {
    const cleaned = config.paths.map((p) => p.trim()).filter((p) => p.length);
    if (cleaned.length > MAX_TELEMETRY_PATHS) return fail('invalidTelemetryPath');
    for (const p of cleaned) if (!TELEMETRY_ROOTS.some((root) => p === root || p.startsWith(`${root}/`))) return { ok: false, error: { code: 'invalidTelemetryPath', params: { value: p }, field: 'paths' } };
    if (cleaned.length) paths = [...new Set(cleaned)];
  }
  return ok({
    collector: formatIp(ip),
    ...(n !== undefined && n !== TELEMETRY_INTERVAL.default ? { interval: n } : {}),
    ...(transport === 'tls' ? { transport } : {}),
    ...(paths ? { paths } : {}),
  });
}

/** Streaming-Telemetrie einrichten (null schaltet sie aus). */
export function setTelemetry(t: Topology, id: string, config: TelemetryConfig | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canTelemetry(device.type)) return fail('notATelemetrySource');
  if (!config) return ok(updateDevice(t, id, (d) => without(d, 'telemetry')));
  const checked = checkTelemetry(config);
  if (!checked.ok) return checked;
  return ok(updateDevice(t, id, (d) => ({ ...d, telemetry: checked.value })));
}

/** NETCONF/RESTCONF kann, wer auch Telemetrie kann (Router/Firewall). */
export const canMgmtApi = canTelemetry;

/** NETCONF- bzw. RESTCONF-Dienst (modellbasierte Konfiguration per API) ein- oder ausschalten. */
export function setMgmtApi(t: Topology, id: string, which: 'netconf' | 'restconf', on: boolean): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canMgmtApi(device.type)) return fail('notAMgmtApi');
  return ok(updateDevice(t, id, (d) => (on ? { ...d, [which]: true } : without(d, which))));
}

/** Sicherungsjob einrichten (null schaltet ihn aus). */
export function setBackupJob(t: Topology, id: string, job: BackupJob | null): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (device.unmanaged) return fail('unmanagedSwitch');
  if (!canInstall(device.type) || isAttacker(device)) return fail('notAComputer');
  if (!job) return ok(updateDevice(t, id, (d) => without(d, 'backupJob')));
  const checked = checkBackupJob(job);
  if (!checked.ok) return checked;
  return ok(updateDevice(t, id, (d) => ({ ...d, backupJob: checked.value })));
}

export function checkBackupJob(job: BackupJob): Result<BackupJob> {
  const ip = parseIp(job.server.trim());
  if (ip === null) return { ok: false, error: { code: 'invalidIp', params: { value: job.server.trim() }, field: 'server' } };
  const interval = job.interval;
  if (interval !== undefined && !(Number.isInteger(interval) && interval >= BACKUP_INTERVALS.min && interval <= BACKUP_INTERVALS.max)) return { ok: false, error: { code: 'invalidInterval', params: BACKUP_INTERVALS, field: 'interval' } };
  const keep = job.keep;
  if (keep !== undefined && !(Number.isInteger(keep) && keep >= 1 && keep <= MAX_BACKUP_KEEP)) return { ok: false, error: { code: 'tooMany', params: { max: MAX_BACKUP_KEEP }, field: 'keep' } };
  return ok({ server: formatIp(ip), ...(interval !== undefined && interval !== 60 ? { interval } : {}), ...(keep !== undefined && keep !== 5 ? { keep } : {}) });
}

/** Prüft eine Datei für die Ablage eines Rechners. */
export function checkStoredFile(file: StoredFile): Result<StoredFile> {
  if (!FILE_NAME.test(file.name)) return { ok: false, error: { code: 'invalidFileName', params: { value: file.name.slice(0, 64) }, field: 'name' } };
  if (file.kind !== 'config' && file.kind !== 'backup') return fail('invalidFileName', { value: file.name });
  if (file.content.length > MAX_FILE_SIZE) return fail('fileTooLarge', { max: Math.round(MAX_FILE_SIZE / 1000) });
  const from = file.from?.slice(0, MAX_NAME_LENGTH);
  const time = file.time && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(file.time) ? file.time : undefined;
  return ok({ name: file.name, kind: file.kind, content: file.content, ...(from ? { from } : {}), ...(time ? { time } : {}) });
}

/**
 * Datei ablegen (gleicher Name wird überschrieben). Bei Sicherungen behält der Server von jedem Gerät
 * höchstens `keep` Stück (die ältesten fallen weg, wie bei einer Aufbewahrungsregel).
 */
export function storeFile(t: Topology, id: string, file: StoredFile, keep?: number): Result<Topology> {
  const device = getDevice(t, id);
  if (!device) return fail('unknownDevice');
  if (!canInstall(device.type)) return fail('notAComputer');
  const checked = checkStoredFile(file);
  if (!checked.ok) return checked;
  let files = [...(device.files ?? []).filter((f) => f.name !== file.name), checked.value];
  if (file.kind === 'backup' && keep !== undefined) {
    const mine = files.filter((f) => f.kind === 'backup' && f.from === file.from);
    const drop = new Set(mine.slice(0, Math.max(0, mine.length - keep)));
    files = files.filter((f) => !drop.has(f));
  }
  const total = files.reduce((sum, f) => sum + f.content.length, 0);
  if (files.length > MAX_FILES || total > MAX_FILES_TOTAL) return fail('storageFull', { max: MAX_FILES });
  return ok(updateDevice(t, id, (d) => ({ ...d, files })));
}

export function removeFile(t: Topology, id: string, name: string): Result<Topology> {
  const device = getDevice(t, id);
  if (!device?.files?.some((f) => f.name === name)) return fail('unknownFile');
  const files = device.files.filter((f) => f.name !== name);
  return ok(updateDevice(t, id, (d) => (files.length ? { ...d, files } : without(d, 'files'))));
}

/** Daten der Dienste eines Rechners für eine Sicherung (JSON); null, wenn es nichts zu sichern gibt. */
export function backupData(device: Device): string | null {
  const data: Record<string, unknown> = {};
  for (const key of BACKUP_FIELDS) if (device[key] !== undefined) data[key] = device[key];
  const configs = (device.files ?? []).filter((f) => f.kind === 'config');
  if (configs.length) data.files = configs;
  return Object.keys(data).length ? JSON.stringify({ format: 'leyonet-backup', version: 1, device: device.name, data }) : null;
}
