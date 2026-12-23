import { mediumOf } from './links';
import { copperPorts } from './topology';
import type { Device, Medium, ModemKind, PoeStandard, SfpModule, Topology } from './types';

/**
 * Richtpreise in CHF (Schweizer Fachhandel 2026, gerundet, ohne Installation).
 * Sie dienen dem Lernspiel «wer baut am günstigsten?» und zeigen
 * Grössenordnungen – keine Offerte.
 */
export const PRICES = {
  notebook: 950,
  pc: 1100,
  server: 2800,
  serverRack: 4500,
  loadBalancer: 4900,
  /** NAS (Netzwerkspeicher): Grundgerät, dazu je zusätzlichem Anschluss (für Teaming/Multihoming). */
  nas: 1600,
  nasPort: 70,
  groupMember: 900,
  switchBase: 120,
  switchPort: 20,
  switchSfp: 25,
  /** Unmanaged Switch (Desktop, ohne Verwaltung): Grundpreis und je Port. */
  unmanagedBase: 15,
  unmanagedPort: 6,
  l3Base: 900,
  l3Port: 50,
  l3Sfp: 40,
  routerBase: 300,
  routerEth: 60,
  routerSerial: 250,
  routerSfp: 50,
  /** Firewall-Appliance für KMU/Schule (Grundpreis, ohne Lizenzabo), dazu je Ethernet-Port. */
  firewallBase: 650,
  firewallPort: 40,
  accesspoint: 320,
  /** WLAN-Controller-Appliance für KMU/Schule (bis rund 50 Access Points, ohne Lizenzabo). */
  wlc: 3900,
  /** IP-Tischtelefon (SIP, PoE) und IP-Kamera (Dome, PoE). */
  ipphone: 180,
  camera: 260,
  /** Weitere Endgeräte: Netzwerkdrucker, Smartphone/Tablet, Display/Fernseher. */
  printer: 350,
  smartphone: 700,
  display: 650,
  sensor: 35,
  /** Zuschlag je Kupferport für PoE (Typ 1/2, Typ 3/4). */
  poePort: { af: 8, at: 12, bt3: 25, bt4: 35 } as Record<PoeStandard, number>,
  rack: 900,
  modem: { cable: 180, fiber: 120, mobile: 280, adsl: 60, vdsl: 110 } as Record<ModemKind, number>,
  legacyModem: 100,
  /** CPE (Internet-Box): Grundpreis, Zugangstechnik als Zuschlag (eingebautes Modem). */
  cpe: 160,
  cable: { tp: 8, fiber: 25, wireless: 0, serial: 90, coax: 15, dsl: 5, cellular: 0, bluetooth: 0, ble: 0 } as Record<Medium, number>,
  sfp: { '1G-SX': 35, '1G-LX': 60, '10G-SR': 80, '10G-LR': 150 } as Record<SfpModule, number>,
} as const;

export type Currency = 'CHF' | 'EUR' | 'USD';
/** Ungefähre Umrechnung von CHF (Stand 2026, fest, damit Vergleiche stabil bleiben). */
export const CURRENCY_RATES: Record<Currency, number> = { CHF: 1, EUR: 1.05, USD: 1.2 };

export function convert(chf: number, currency: Currency): number {
  return Math.round(chf * CURRENCY_RATES[currency]);
}

/** Preis eines Geräts ohne eingesteckte Module. */
export function devicePrice(device: Pick<Device, 'type' | 'interfaces' | 'variant' | 'groupSize' | 'modem' | 'poe' | 'unmanaged'>): number {
  const slots = device.interfaces.filter((i) => i.sfpSlot).length;
  const serial = device.interfaces.filter((i) => i.serial).length;
  const copper = copperPorts(device as Device).length - serial;
  switch (device.type) {
    case 'notebook':
      return PRICES.notebook;
    case 'pc':
      return PRICES.pc;
    case 'ipphone':
      return PRICES.ipphone;
    case 'camera':
      return PRICES.camera;
    case 'printer':
      return PRICES.printer;
    case 'smartphone':
      return PRICES.smartphone;
    case 'display':
      return PRICES.display;
    case 'sensor':
      return PRICES.sensor;
    case 'server':
      return device.variant === 'rack' ? PRICES.serverRack : device.variant === 'loadbalancer' ? PRICES.loadBalancer : PRICES.server;
    case 'nas':
      return PRICES.nas + Math.max(0, device.interfaces.length - 1) * PRICES.nasPort;
    case 'clientgroup':
      return (device.groupSize ?? 0) * PRICES.groupMember;
    case 'switch':
      if (device.unmanaged) return PRICES.unmanagedBase + copper * (PRICES.unmanagedPort + (device.poe ? PRICES.poePort[device.poe.standard] : 0)) + slots * PRICES.switchSfp;
      return PRICES.switchBase + copper * (PRICES.switchPort + (device.poe ? PRICES.poePort[device.poe.standard] : 0)) + slots * PRICES.switchSfp;
    case 'l3switch':
      return PRICES.l3Base + copper * (PRICES.l3Port + (device.poe ? PRICES.poePort[device.poe.standard] : 0)) + slots * PRICES.l3Sfp;
    case 'router':
      return PRICES.routerBase + copper * PRICES.routerEth + serial * PRICES.routerSerial + slots * PRICES.routerSfp;
    case 'firewall':
      return PRICES.firewallBase + copper * PRICES.firewallPort;
    case 'accesspoint':
      return PRICES.accesspoint;
    case 'wlc':
      return PRICES.wlc;
    case 'modem':
      return device.modem ? PRICES.modem[device.modem.kind] : PRICES.legacyModem;
    case 'cpe':
      return PRICES.cpe + (device.modem ? PRICES.modem[device.modem.kind] : 0);
    case 'cloud':
      return 0;
    case 'internet':
      return 0;
  }
}

export interface CostLine {
  /** Art der Position: Gerätetyp, «cable:<medium>», «sfp:<modul>» oder «rack». */
  key: string;
  count: number;
  /** Summe in CHF. */
  total: number;
}

export interface CostSummary {
  total: number;
  lines: CostLine[];
}

/** Gesamtkosten der Topologie in CHF, gruppiert nach Positionen. */
export function costOf(t: Topology): CostSummary {
  const lines = new Map<string, CostLine>();
  const add = (key: string, price: number, count = 1) => {
    if (price === 0) return;
    const line = lines.get(key) ?? { key, count: 0, total: 0 };
    line.count += count;
    line.total += price;
    lines.set(key, line);
  };
  for (const d of t.devices) {
    add(d.type === 'clientgroup' ? 'clientgroup' : d.type, devicePrice(d), d.type === 'clientgroup' ? (d.groupSize ?? 0) : 1);
    for (const i of d.interfaces) if (i.sfp) add(`sfp:${i.sfp}`, PRICES.sfp[i.sfp]);
  }
  for (const c of t.cables) add(`cable:${mediumOf(c)}`, PRICES.cable[mediumOf(c)]);
  for (const a of t.areas ?? []) if (a.kind === 'rack') add('rack', PRICES.rack);
  const list = [...lines.values()].sort((a, b) => b.total - a.total);
  return { total: list.reduce((sum, l) => sum + l.total, 0), lines: list };
}
