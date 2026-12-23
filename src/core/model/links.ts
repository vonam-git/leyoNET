import { isPowered } from './poe';
import { cableAt, canBle, canBluetooth, getDevice } from './topology';
import type { Cable, Device, Endpoint, Medium, ModemKind, Topology } from './types';
import { servedWlans, wlanSecurity, isPersonalWlan, isEnterpriseWlan } from './wlc';

/**
 * Zustand einer Verbindung, wie ihn die LEDs an echten Geräten zeigen:
 * «up» nur, wenn beide Seiten eingeschaltet sind und (bei Funk) die
 * Anmeldung am Access Point klappt und das Signal reicht.
 */
export type LinkDownReason =
  | 'shutdown'
  | 'noWlan'
  | 'ssidMismatch'
  | 'wrongPassword'
  | 'radiusReject'
  | 'outOfRange'
  | 'meshDisabled'
  | 'wirelessUnsupported'
  | 'btUnsupported'
  | 'btOff'
  | 'btNotPaired'
  | 'bleUnsupported'
  | 'bleOff'
  | 'noSfp'
  | 'sfpMismatch'
  | 'wrongPort'
  | 'encapsulationMismatch'
  | 'wrongMedium'
  | 'noPower';

export interface LinkStatus {
  up: boolean;
  reason?: LinkDownReason;
  /** Nur Funk: Signalqualität 0–100 %. */
  signal?: number;
}

export const mediumOf = (cable: Cable): Medium => cable.medium ?? 'tp';

/** Pixel auf der Zeichenfläche, ab denen das Funksignal nicht mehr reicht (gleiches Stockwerk). */
export const WIFI_RANGE = 700;
/** Signalverlust in Prozentpunkten pro Stockwerk Unterschied (Decken dämpfen stark). */
export const FLOOR_PENALTY = 35;
/** Unter dieser Signalqualität kommt keine Verbindung zustande. */
export const MIN_SIGNAL = 15;
/** Reichweite von Bluetooth (Klasse 2, rund 10 m) – deutlich kürzer als WLAN. */
export const BT_RANGE = 150;

/** Access Points: Anschluss 0 ist die Kabelbuchse (LAN), alle anderen sind Funkverbindungen. */
export function isRadioPort(device: Device, iface: number): boolean {
  return device.type === 'accesspoint' && iface > 0;
}

/** Endgeräte, die sich per WLAN verbinden können (Notebook, PC, Smartphone/Tablet). */
export function canUseWifi(device: Device): boolean {
  return device.type === 'notebook' || device.type === 'pc' || device.type === 'smartphone';
}

/** Medium des WAN-Anschlusses je Zugangstechnik. */
export const WAN_MEDIUM: Record<ModemKind, Medium> = { cable: 'coax', fiber: 'fiber', mobile: 'cellular', adsl: 'dsl', vdsl: 'dsl' };

/** Anschluss 1 eines Modems ist die WAN-Seite (zum Provider), Anschluss 0 die LAN-Buchse. */
export const MODEM_WAN = 1;

/** CPE (Internet-Box): Anschluss 0 ist WAN, Anschluss 1 trägt die LAN-Adresse (Gateway), 1–4 sind LAN-Buchsen. */
export const CPE_WAN = 0;
export const CPE_LAN = 1;

/** WAN-Anschluss zum Provider: beim Modem Anschluss 1, bei der CPE Anschluss 0. */
export function isModemWan(device: Device, iface: number): boolean {
  return (device.type === 'modem' && iface === MODEM_WAN) || (device.type === 'cpe' && iface === CPE_WAN);
}

/** Geräte mit Zugangstechnik (Modem und CPE mit eingebautem Modem). */
export function hasAccessTech(device: Device): boolean {
  return (device.type === 'modem' || device.type === 'cpe') && !!device.modem;
}

/** Medium, das an diesem Anschluss passt (null = beliebig/mehrere). */
export function portMedium(device: Device, iface: number): Medium | null {
  const port = device.interfaces[iface];
  if (!port) return null;
  if (port.serial) return 'serial';
  if (port.sfpSlot) return 'fiber';
  if (device.type === 'accesspoint') return iface === 0 ? 'tp' : 'wireless';
  if (device.type === 'modem' && device.modem) return iface === MODEM_WAN ? WAN_MEDIUM[device.modem.kind] : 'tp';
  if (device.type === 'cpe') return iface === CPE_WAN ? (device.modem ? WAN_MEDIUM[device.modem.kind] : null) : 'tp';
  return null;
}

/** Provider-Seite: Das Internet nimmt jedes Zugangsmedium an (DSLAM, CMTS, OLT, Mobilfunkmast sind darin enthalten). */
const isProvider = (device: Device) => device.type === 'internet';

export function signalBetween(a: Device, b: Device): number {
  const dx = a.position.x - b.position.x;
  const dy = a.position.y - b.position.y;
  const distance = Math.hypot(dx, dy);
  const floors = Math.abs((a.floor ?? 0) - (b.floor ?? 0));
  const signal = 100 - (distance / WIFI_RANGE) * (100 - MIN_SIGNAL) - floors * FLOOR_PENALTY;
  return Math.max(0, Math.min(100, Math.round(signal)));
}

/**
 * Prüft die Enterprise-Zugangsdaten beim RADIUS-Server: Der Server ist das Gerät mit `radiusServer`,
 * dessen Adresse die im WLAN-Profil hinterlegte RADIUS-Adresse trägt. Access-Accept nur bei
 * passendem Benutzer und Passwort (RFC 2865, EAP nach RFC 3748 im EAP-Austausch der Simulation).
 */
function radiusAccepts(t: Topology, radiusIp: string | undefined, user: string, pass: string): boolean {
  if (!radiusIp) return false;
  const server = t.devices.find((d) => d.radiusServer && d.interfaces.some((i) => i.ip === radiusIp));
  return !!server?.radiusServer?.users.some((u) => u.user === user && u.pass === pass);
}

function wirelessStatus(t: Topology, a: Device, b: Device): LinkStatus {
  const apA = a.type === 'accesspoint';
  const apB = b.type === 'accesspoint';
  if (!apA && !apB) return { up: false, reason: 'wirelessUnsupported' };
  const ap = apA ? a : b;
  const other = apA ? b : a;
  if (!ap.wlan) return { up: false, reason: 'noWlan' };
  const signal = signalBetween(a, b);
  if (other.type === 'accesspoint') {
    // Mesh: beide Access Points im Mesh-Betrieb mit gleicher SSID und gleichem Passwort.
    if (!other.wlan) return { up: false, reason: 'noWlan', signal };
    if (!ap.wlan.mesh || !other.wlan.mesh) return { up: false, reason: 'meshDisabled', signal };
    if (ap.wlan.ssid !== other.wlan.ssid) return { up: false, reason: 'ssidMismatch', signal };
    if ((ap.wlan.password ?? '') !== (other.wlan.password ?? '')) return { up: false, reason: 'wrongPassword', signal };
  } else {
    if (!canUseWifi(other)) return { up: false, reason: 'wirelessUnsupported' };
    // Verwaltete Access Points strahlen die Profile ihres Controllers aus (siehe wlc.ts).
    const wifi = other.wifi;
    const net = wifi ? servedWlans(t, ap).find((w) => w.ssid === wifi.ssid) : undefined;
    if (!wifi || !net) return { up: false, reason: 'ssidMismatch', signal };
    const mode = wlanSecurity(net);
    if (isPersonalWlan(mode)) {
      if ((wifi.password ?? '') !== (net.password ?? '')) return { up: false, reason: 'wrongPassword', signal };
    } else if (isEnterpriseWlan(mode)) {
      // Enterprise (802.1X/EAP): Benutzer und Passwort werden beim RADIUS-Server geprüft (der über die
      // im Profil hinterlegte Adresse erreichbar ist). Nur bei Access-Accept kommt die Verbindung zustande.
      if (!wifi.user || !wifi.password) return { up: false, reason: 'wrongPassword', signal };
      if (!radiusAccepts(t, net.radius, wifi.user, wifi.password)) return { up: false, reason: 'radiusReject', signal };
    }
    // offen: kein Passwort nötig.
  }
  if (signal < MIN_SIGNAL) return { up: false, reason: 'outOfRange', signal };
  return { up: true, signal };
}

/** Bluetooth-Adresse (BD_ADDR) eines Geräts = seine Basis-MAC (Anschluss 0). */
export function bluetoothAddress(device: Device): string | undefined {
  return device.interfaces[0]?.mac;
}

/** Sind zwei Geräte gegenseitig gekoppelt (gebondet)? */
export function bluetoothBonded(a: Device, b: Device): boolean {
  const addrA = bluetoothAddress(a);
  const addrB = bluetoothAddress(b);
  if (!addrA || !addrB) return false;
  return !!a.bluetooth?.bonded?.includes(addrB) && !!b.bluetooth?.bonded?.includes(addrA);
}

/** Bluetooth-Signal (0–100 %), kürzere Reichweite als WLAN. */
export function bluetoothSignal(a: Device, b: Device): number {
  const distance = Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y);
  const floors = Math.abs((a.floor ?? 0) - (b.floor ?? 0));
  const signal = 100 - (distance / BT_RANGE) * (100 - MIN_SIGNAL) - floors * FLOOR_PENALTY;
  return Math.max(0, Math.min(100, Math.round(signal)));
}

function bluetoothStatus(a: Device, b: Device): LinkStatus {
  if (!canBluetooth(a.type) || !canBluetooth(b.type)) return { up: false, reason: 'btUnsupported' };
  if (!a.bluetooth?.on || !b.bluetooth?.on) return { up: false, reason: 'btOff' };
  const signal = bluetoothSignal(a, b);
  if (!bluetoothBonded(a, b)) return { up: false, reason: 'btNotPaired', signal };
  if (signal < MIN_SIGNAL) return { up: false, reason: 'outOfRange', signal };
  return { up: true, signal };
}

/** Bluetooth Low Energy: aktiv, wenn beide eingeschaltet, eine Seite Sensor ist und in Reichweite. Kein Pairing nötig. */
function bleStatus(a: Device, b: Device): LinkStatus {
  if (!canBle(a.type) || !canBle(b.type)) return { up: false, reason: 'bleUnsupported' };
  if (!a.ble?.on || !b.ble?.on) return { up: false, reason: 'bleOff' };
  const signal = bluetoothSignal(a, b);
  if (signal < MIN_SIGNAL) return { up: false, reason: 'outOfRange', signal };
  return { up: true, signal };
}

export function linkStatus(t: Topology, cable: Cable): LinkStatus {
  const a = getDevice(t, cable.a.device);
  const b = getDevice(t, cable.b.device);
  if (!a || !b) return { up: false };
  const ia = a.interfaces[cable.a.iface];
  const ib = b.interfaces[cable.b.iface];
  if (ia?.shutdown || ib?.shutdown) return { up: false, reason: 'shutdown' };
  // Gespeiste Geräte ohne Strom (kein PoE, Budget aufgebraucht) sind aus.
  if (!isPowered(t, a) || !isPowered(t, b)) return { up: false, reason: 'noPower' };
  const medium = mediumOf(cable);
  // Feste Anschlüsse (Modem-WAN, serielle Ports) verlangen ihr Medium.
  for (const [device, iface] of [[a, cable.a.iface], [b, cable.b.iface]] as const) {
    const fixed = portMedium(device, iface);
    if (fixed && fixed !== medium) return { up: false, reason: fixed === 'fiber' || medium === 'fiber' ? 'wrongPort' : 'wrongMedium' };
  }
  if (medium === 'serial') {
    if (!ia?.serial || !ib?.serial) return { up: false, reason: 'wrongPort' };
    if ((ia.encapsulation ?? 'hdlc') !== (ib.encapsulation ?? 'hdlc')) return { up: false, reason: 'encapsulationMismatch' };
    return { up: true };
  }
  if (medium === 'coax' || medium === 'dsl' || medium === 'cellular') {
    // Zugangsleitungen verbinden ein Modem passender Technik mit dem Provider.
    const modem = hasAccessTech(a) ? a : hasAccessTech(b) ? b : null;
    const other = modem === a ? b : a;
    if (!modem || !isProvider(other)) return { up: false, reason: 'wrongMedium' };
    return { up: true };
  }
  if (medium === 'fiber' && (isProvider(a) || isProvider(b))) {
    // Glasfaser zum Provider: Das ONT-Modem hat einen festen PON-Anschluss, Router brauchen ein SFP-Modul.
    const customer = isProvider(a) ? b : a;
    const port = isProvider(a) ? ib : ia;
    if (isModemWan(customer, isProvider(a) ? cable.b.iface : cable.a.iface)) return { up: true };
    if (!port?.sfpSlot) return { up: false, reason: 'wrongPort' };
    if (!port.sfp) return { up: false, reason: 'noSfp' };
    return { up: true };
  }
  if (medium === 'fiber') {
    // Glasfaser: beide Enden im SFP-Einschub, mit Modul, und zwar demselben Typ.
    if (!ia?.sfpSlot || !ib?.sfpSlot) return { up: false, reason: 'wrongPort' };
    if (!ia.sfp || !ib.sfp) return { up: false, reason: 'noSfp' };
    if (ia.sfp !== ib.sfp) return { up: false, reason: 'sfpMismatch' };
    return { up: true };
  }
  if (medium === 'bluetooth') return bluetoothStatus(a, b);
  if (medium === 'ble') return bleStatus(a, b);
  if (ia?.sfpSlot || ib?.sfpSlot) return { up: false, reason: 'wrongPort' };
  if (medium === 'wireless') return wirelessStatus(t, a, b);
  return { up: true };
}

/** Ist am Anschluss ein Kabel gesteckt und die Verbindung aktiv? */
export function linkUpAt(t: Topology, endpoint: Endpoint): boolean {
  const cable = cableAt(t, endpoint);
  return !!cable && linkStatus(t, cable).up;
}
