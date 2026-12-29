import { duplicateMacs, type DeviceType, type Medium, type Topology } from '../core';

/**
 * Funktionsumfang: Jede Funktion des Simulators lässt sich ausblenden, damit
 * Lernende im ersten Lehrjahr nur sehen, was sie brauchen, und Studierende
 * alles einschalten können.
 *
 * Profile 1–5 schalten Funktionen stufenweise frei; «custom» erlaubt eine
 * eigene Auswahl. Was der Admin (Webversion) sperrt, bleibt immer aus.
 * Lehrpersonen können eine Auswahl als Datei speichern und verteilen.
 */
export type ProfileLevel = 1 | 2 | 3 | 4 | 5;
export const PROFILE_LEVELS: readonly ProfileLevel[] = [1, 2, 3, 4, 5];

export type FeatureGroup = 'devices' | 'media' | 'services' | 'network' | 'routing' | 'tools' | 'electronics';

export interface FeatureSpec {
  id: string;
  group: FeatureGroup;
  /** Ab diesem Profil eingeschaltet (bei Elektroniker-Funktionen ohne Bedeutung). */
  level: ProfileLevel;
  /**
   * Elektroniker-Funktion (Bitübertragung/Signale): nicht Teil der Netzwerk-Profile 1–5,
   * sondern über die quer liegende Ebene «Elektroniker» schaltbar.
   */
  electronics?: boolean;
}

const f = (id: string, group: FeatureGroup, level: ProfileLevel): FeatureSpec => ({ id, group, level });
/** Elektroniker-Funktion (quer liegende Ebene, unabhängig von den Profilen 1–5). */
const fe = (id: string): FeatureSpec => ({ id, group: 'electronics', level: 5, electronics: true });

export const FEATURES: readonly FeatureSpec[] = [
  // Geräte
  f('device.notebook', 'devices', 1),
  f('device.pc', 'devices', 1),
  f('device.switch', 'devices', 1),
  f('device.router', 'devices', 1),
  f('device.firewall', 'devices', 3),
  f('device.server', 'devices', 1),
  f('device.nas', 'devices', 2),
  f('device.ipphone', 'devices', 3),
  f('device.camera', 'devices', 3),
  f('device.printer', 'devices', 2),
  f('device.smartphone', 'devices', 2),
  f('device.display', 'devices', 3),
  f('device.sensor', 'devices', 3),
  f('device.accesspoint', 'devices', 2),
  f('device.internet', 'devices', 2),
  f('device.clientgroup', 'devices', 3),
  f('device.modem', 'devices', 3),
  f('device.cpe', 'devices', 2),
  f('device.cloud', 'devices', 4),
  f('device.l3switch', 'devices', 4),
  f('device.wlc', 'devices', 4),
  // Verbindungen
  f('medium.fiber', 'media', 2),
  f('medium.wireless', 'media', 2),
  f('medium.access', 'media', 3),
  f('medium.serial', 'media', 4),
  f('medium.bluetooth', 'media', 3),
  f('medium.ble', 'media', 3),
  // Dienste
  f('service.dhcp', 'services', 1),
  f('service.dns', 'services', 2),
  f('service.encdns', 'services', 4),
  f('service.web', 'services', 2),
  f('service.mail', 'services', 3),
  f('service.voip', 'services', 3),
  f('service.loadbalancer', 'services', 4),
  f('service.reverseproxy', 'services', 4),
  f('service.certs', 'services', 4),
  f('service.fileshare', 'services', 2),
  f('service.backup', 'services', 3),
  f('service.tftp', 'services', 4),
  // Netzwerk
  f('net.portShutdown', 'network', 2),
  f('net.recable', 'network', 3),
  f('net.macEdit', 'network', 3),
  f('net.cableDamage', 'network', 3),
  f('net.vlan', 'network', 3),
  f('net.stp', 'network', 3),
  f('net.vrrp', 'network', 4),
  f('net.poe', 'network', 3),
  f('net.qos', 'network', 4),
  f('net.wlanMesh', 'network', 3),
  f('net.dhcpRelay', 'network', 3),
  f('net.nat', 'network', 3),
  f('net.subinterfaces', 'network', 4),
  f('net.staticNat', 'network', 4),
  f('net.cgnat', 'network', 4),
  f('net.firewall', 'network', 3),
  f('net.acl', 'network', 4),
  f('net.l2security', 'network', 4),
  f('net.dot1x', 'network', 4),
  f('net.directory', 'network', 5),
  f('net.syslog', 'network', 4),
  f('net.ntp', 'network', 3),
  f('net.snmp', 'network', 4),
  f('net.flow', 'network', 4),
  f('net.metrics', 'network', 4),
  f('net.lldp', 'network', 4),
  f('net.span', 'network', 4),
  f('net.sla', 'network', 4),
  f('net.telemetry', 'network', 4),
  f('net.monitoring', 'network', 4),
  f('net.netconf', 'network', 4),
  f('net.loopback', 'network', 3),
  f('net.lag', 'network', 4),
  f('net.vrf', 'network', 5),
  f('net.vxlan', 'network', 5),
  f('net.containers', 'network', 5),
  f('net.vpn', 'network', 4),
  f('net.sdwan', 'network', 4),
  f('net.verbund', 'network', 2),
  f('net.ipv6', 'network', 4),
  f('net.dhcpv6pd', 'network', 4),
  f('net.nat64', 'network', 4),
  f('net.dsLite', 'network', 4),
  f('net.cli', 'network', 3),
  f('net.ssh', 'network', 4),
  // Routing
  f('routing.auto', 'routing', 1),
  f('routing.static', 'routing', 2),
  f('routing.rip', 'routing', 4),
  f('routing.ospf', 'routing', 4),
  f('routing.bgp', 'routing', 5),
  // Werkzeuge und Ansichten
  f('tool.sniffer', 'tools', 1),
  f('tool.osi', 'tools', 1),
  f('tool.hex', 'tools', 4),
  f('tool.frame', 'tools', 2),
  f('tool.pcap', 'tools', 4),
  f('tool.scanner', 'tools', 3),
  f('tool.security', 'tools', 3),
  f('tool.response', 'tools', 3),
  f('tool.physical', 'tools', 3),
  f('tool.ipCalculator', 'tools', 1),
  f('tool.areas', 'tools', 1),
  f('tool.snapshots', 'tools', 1),
  f('tool.addressBadges', 'tools', 2),
  f('tool.floors', 'tools', 2),
  f('tool.mark', 'tools', 5),
  f('tool.costs', 'tools', 2),
  f('tool.prices', 'tools', 3),
  f('tool.racks', 'tools', 3),
  f('tool.taskEditor', 'tools', 1),
  // Elektroniker (Bitübertragung/Signale) – quer liegende Ebene, nicht Profil 1–5
  fe('tool.signal'),
];

export type FeatureId = (typeof FEATURES)[number]['id'];
export const FEATURE_GROUPS: readonly FeatureGroup[] = ['devices', 'media', 'services', 'network', 'routing', 'tools', 'electronics'];

const byId = new Map(FEATURES.map((spec) => [spec.id, spec]));

/** Ist die Funktion eine Elektroniker-Funktion (Ebene «Elektroniker»)? */
export function isElectronics(id: string): boolean {
  return !!byId.get(id)?.electronics;
}

/** Alle Elektroniker-Funktionen. */
export const ELECTRONICS_FEATURES: readonly string[] = FEATURES.filter((s) => s.electronics).map((s) => s.id);

export function isFeature(id: string): boolean {
  return byId.has(id);
}

/** Ist die Funktion im Profil enthalten (ohne Admin-Sperren und eigene Auswahl)? */
export function inLevel(id: string, level: ProfileLevel): boolean {
  const spec = byId.get(id);
  return !!spec && !spec.electronics && spec.level <= level;
}

/** Welche Funktion braucht ein Gerätetyp? */
export function deviceFeature(type: DeviceType): string {
  return `device.${type}`;
}

/** Welche Funktion braucht ein Medium? (TP-Kabel braucht nichts.) */
export function mediumFeature(medium: Medium): string | null {
  if (medium === 'tp') return null;
  if (medium === 'coax' || medium === 'dsl' || medium === 'cellular') return 'medium.access';
  return `medium.${medium}`;
}

/** Funktionen, die ein Projekt verwendet: Beim Laden werden sie eingeschaltet, damit nichts verborgen wirkt. */
export function usedFeatures(t: Topology): string[] {
  const used = new Set<string>();
  if (duplicateMacs(t).size) used.add('net.macEdit');
  if (t.ipMode && t.ipMode !== 'ipv4') used.add('net.ipv6');
  for (const d of t.devices) {
    used.add(deviceFeature(d.type));
    if (d.dhcpServer) used.add('service.dhcp');
    if (d.dnsServer) used.add('service.dns');
    if (d.dnsServer?.doh || d.dnsServer?.dot) used.add('service.encdns');
    if (d.dnsServer?.dns64) (used.add('net.ipv6'), used.add('net.nat64'));
    if (d.webServer) used.add('service.web');
    if (d.scanner) used.add('tool.scanner');
    if (d.attack || d.arpGuard || d.synCookies || d.variant === 'attacker') used.add('tool.security');
    if (d.usbLocked || d.surgeProtection || d.diskEncrypted) used.add('tool.physical');
    if (d.radiusServer || d.radius || d.dot1x || d.interfaces.some((i) => i.dot1x)) used.add('net.dot1x');
    if (d.lldp) used.add('net.lldp');
    if (d.bluetooth) used.add('medium.bluetooth');
    if (d.ble) used.add('medium.ble');
    if (d.monitors?.length) used.add('net.span');
    if (d.slaProbes?.length) used.add('net.sla');
    if (d.telemetry || d.telemetryCollector) used.add('net.telemetry');
    if (d.netconf || d.restconf) used.add('net.netconf');
    if (d.mailServer || d.mailAccount) used.add('service.mail');
    if (d.stp) used.add('net.stp');
    if (d.vrrp?.length) used.add('net.vrrp');
    if (d.loadBalancer || d.variant === 'loadbalancer') used.add('service.loadbalancer');
    if (d.reverseProxy) used.add('service.reverseproxy');
    if (d.ca || d.serverCert || d.trustedCas?.length) used.add('service.certs');
    if (d.fileShare) used.add('service.fileshare');
    if (d.poe || d.power === 'poe') used.add('net.poe');
    if (d.qos || d.interfaces.some((i) => i.rate)) used.add('net.qos');
    if (d.voip || d.sipServer) used.add('service.voip');
    if (d.verbund || d.verbundProvider) used.add('net.verbund');
    if (d.subinterfaces?.length) used.add('net.subinterfaces');
    if (d.portForwards?.length) used.add('net.nat');
    if (d.dnsForwarder || d.interfaces.some((i) => i.dhcp)) used.add('net.nat');
    if (d.staticNat?.length) used.add('net.staticNat');
    if (d.cgnatAddress) used.add('net.cgnat');
    if (d.ospf || d.ospf6) used.add('routing.ospf');
    if (d.rip || d.ripng) used.add('routing.rip');
    if (d.bgp) used.add('routing.bgp');
    if (d.routes?.length) used.add('routing.static');
    if (d.routingMode === 'auto') used.add('routing.auto');
    if (d.ipv6Auto || d.gateway6 || d.routes6?.length) used.add('net.ipv6');
    if (d.dsLite || d.aftr) used.add('net.dsLite');
    if (d.nat64) (used.add('net.ipv6'), used.add('net.nat64'));
    if (d.firewall && d.type !== 'firewall') used.add('net.firewall');
    if (d.acls?.length) used.add('net.acl');
    if (d.dhcpSnooping || d.interfaces.some((i) => i.portSecurity || i.dhcpTrusted || i.bpduGuard)) used.add('net.l2security');
    if (d.syslog || d.syslogServer) used.add('net.syslog');
    if (d.ntp || d.ntpServer) used.add('net.ntp');
    if (d.snmp || d.snmpManager) used.add('net.snmp');
    if (d.tftpServer || d.files?.some((f) => f.kind === 'config')) used.add('service.tftp');
    if (d.backupServer || d.backupJob) used.add('service.backup');
    if (d.loopbacks?.length) used.add('net.loopback');
    if (d.vrfs?.length) used.add('net.vrf');
    if (d.vxlan) used.add('net.vxlan');
    if (d.containerHost) used.add('net.containers');
    if (d.vpn?.length) used.add('net.vpn');
    if (d.sdwan?.length) used.add('net.sdwan');
    if (d.vlanNames?.length) used.add('net.vlan');
    if (d.wlan?.mesh) used.add('net.wlanMesh');
    if (d.cli?.ssh) used.add('net.ssh');
    if (d.dhcpPools?.length) used.add('service.dhcp');
    if (d.svis?.some((v) => v.dhcpRelay)) used.add('net.dhcpRelay');
    if (d.svis?.some((v) => v.aclIn || v.aclOut) || d.subinterfaces?.some((v) => v.aclIn || v.aclOut)) used.add('net.acl');
    for (const i of d.interfaces) {
      // Von Hand gesetzte MAC (ab Werk immer 02:00:…).
      if (!i.mac.startsWith('02:00:')) used.add('net.macEdit');
      if (i.trunk || (i.vlan && i.vlan !== 1)) used.add('net.vlan');
      if (i.nat) used.add('net.nat');
      if (i.dhcpRelay) used.add('net.dhcpRelay');
      if (i.aclIn || i.aclOut) used.add('net.acl');
      if (i.channel) used.add('net.lag');
      if (i.serial) used.add('medium.serial');
      if (i.cgnat) used.add('net.cgnat');
      if (i.sfp) used.add('medium.fiber');
      if (i.ipv6) used.add('net.ipv6');
      if (i.pd6Pool || i.pd6Client || i.pd6Lan) (used.add('net.ipv6'), used.add('net.dhcpv6pd'));
    }
  }
  for (const c of t.cables) {
    const feature = mediumFeature(c.medium ?? 'tp');
    if (feature) used.add(feature);
    if (c.loss) used.add('net.cableDamage');
  }
  if ((t.floors?.length ?? 0) > 1) used.add('tool.floors');
  if (t.areas?.some((a) => a.kind === 'rack')) used.add('tool.racks');
  if (t.areas?.some((a) => a.locked)) used.add('tool.physical');
  return [...used].filter(isFeature);
}

/**
 * Kleinstes Profil, das alle Funktionen eines Netzes einschaltet (z.B. für eine Prüfung: das
 * Profil, mit dem sich die Musterlösung bauen lässt). Ohne Funktionen: Profil 1.
 */
export function levelFor(t: Topology): ProfileLevel {
  let level: ProfileLevel = 1;
  for (const id of usedFeatures(t)) {
    const spec = FEATURES.find((x) => x.id === id);
    if (spec && spec.level > level) level = spec.level;
  }
  return level;
}

// --- Datei zum Verteilen -------------------------------------------------------

export const FEATURE_FILE_FORMAT = 'netzwerk-simulator-features';

export interface FeatureFile {
  format: typeof FEATURE_FILE_FORMAT;
  version: 1;
  /** Profil 1–5 oder eigene Auswahl. */
  profile: ProfileLevel | 'custom';
  /** Bei «custom»: Abweichungen vom Profil `base`. */
  base?: ProfileLevel;
  features?: Record<string, boolean>;
  /** Auswahl sperren: Lernende können sie in der Oberfläche nicht ändern. */
  lock?: boolean;
  /** Elektroniker-Ebene (Bitübertragung/Signale) zusätzlich einschalten. */
  elektroniker?: boolean;
  /** Freitext für die Lehrperson, z.B. «Modul 117, 1. Lehrjahr». */
  title?: string;
}

export function serializeFeatureFile(file: Omit<FeatureFile, 'format' | 'version'>): string {
  return JSON.stringify({ format: FEATURE_FILE_FORMAT, version: 1, ...file }, null, 2) + '\n';
}

export function parseFeatureFile(text: string): FeatureFile | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const o = data as Record<string, unknown>;
  if (o.format !== FEATURE_FILE_FORMAT || o.version !== 1) return null;
  const level = (v: unknown): v is ProfileLevel => typeof v === 'number' && (PROFILE_LEVELS as readonly number[]).includes(v);
  if (o.profile !== 'custom' && !level(o.profile)) return null;
  const features: Record<string, boolean> = {};
  if (o.features !== undefined) {
    if (typeof o.features !== 'object' || o.features === null) return null;
    for (const [k, v] of Object.entries(o.features as Record<string, unknown>)) if (isFeature(k) && typeof v === 'boolean') features[k] = v;
  }
  return {
    format: FEATURE_FILE_FORMAT,
    version: 1,
    profile: o.profile as ProfileLevel | 'custom',
    ...(level(o.base) ? { base: o.base } : {}),
    ...(Object.keys(features).length ? { features } : {}),
    ...(o.lock === true ? { lock: true } : {}),
    ...(o.elektroniker === true ? { elektroniker: true } : {}),
    ...(typeof o.title === 'string' ? { title: o.title.slice(0, 80) } : {}),
  };
}
