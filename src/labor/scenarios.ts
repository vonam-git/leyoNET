/**
 * Szenarien des Labors auf leyonet.ch: ausgewählte Demo-Netze aus docs/beispiele/ (dieselben
 * Dateien wie in der App) mit Knöpfen für typische Befehle und drei kleinen Aufgaben zur
 * Fehlersuche. Die Aufgaben bauen einen Fehler in ein funktionierendes Netz ein; «Prüfen» lässt
 * eine zweite, unsichtbare Simulation laufen und schaut, ob der Ping ankommt.
 */
import { getDevice, parseProject, type Device, type Topology } from '../core';
import pingNet from '../../docs/beispiele/zwei-subnetze.json?raw';
import dhcpNet from '../../docs/beispiele/dhcp.json?raw';
import webNet from '../../docs/beispiele/web.json?raw';
import vlanNet from '../../docs/beispiele/router-on-a-stick.json?raw';
import ospfNet from '../../docs/beispiele/ospf.json?raw';
import natNet from '../../docs/beispiele/heimnetz-nat.json?raw';
import coreNet from '../../docs/beispiele/layer3-switch.json?raw';
import wlcNet from '../../docs/beispiele/wlan-controller.json?raw';

/** Ein Knopf: Befehl in der Konsole eines Endgeräts, Befehlszeile eines Routers/Switches oder Browser. */
export type LabAction =
  | { device: string; command: string }
  | { device: string; cli: string[] }
  | { device: string; browse: string };

/** Ziel einer Aufgabe: Dieser Ping muss ankommen. */
export interface LabGoal {
  device: string;
  target: string;
}

export interface Scenario {
  id: string;
  /** Demo in der App (Texte `demo.<id>.title/text`, Link «?schaufenster=<id>»). */
  demo: string;
  project: string;
  /** Gerät, das beim Öffnen gewählt ist. */
  focus: string;
  actions: LabAction[];
  /** Aufgabe: Fehler einbauen, Ziel prüfen. */
  challenge?: { breaks: (t: Topology) => Topology; goal: LabGoal };
  /** Beim Laden so viele ms ohne Animation vorrechnen (OSPF konvergiert, Access Points treten bei). */
  warmup?: number;
  /** Kabel lassen sich per Klick trennen (Umleitung bei OSPF). */
  cut?: boolean;
  /** Neu in dieser Version (Kennzeichnung im Menü). */
  fresh?: boolean;
}

/** Gerät ändern (unveränderliche Topologie: neues Objekt). */
const updateDevice = (t: Topology, id: string, change: (d: Device) => Device): Topology => ({ ...t, devices: t.devices.map((d) => (d.id === id ? change(d) : d)) });

const byName = (t: Topology, name: string) => {
  const d = t.devices.find((x) => x.name === name);
  if (!d) throw new Error(`Labor: Gerät «${name}» fehlt`);
  return d;
};

/** Gateway eines Endgeräts entfernen. */
function dropGateway(name: string) {
  return (t: Topology) => updateDevice(t, byName(t, name).id, ({ gateway: _g, ...rest }) => rest);
}

/** Anschluss eines Routers abschalten («shutdown»). */
function shutdown(name: string, index: number) {
  return (t: Topology) =>
    updateDevice(t, byName(t, name).id, (d) => ({ ...d, interfaces: d.interfaces.map((i) => (i.index === index ? { ...i, shutdown: true } : i)) }));
}

/** Switch-Port in ein anderes VLAN legen. */
function wrongVlan(name: string, index: number, vlan: number) {
  return (t: Topology) => updateDevice(t, byName(t, name).id, (d) => ({ ...d, interfaces: d.interfaces.map((i) => (i.index === index ? { ...i, vlan } : i)) }));
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'ping',
    demo: 'gateway',
    project: pingNet,
    focus: 'PC 1',
    actions: [
      { device: 'PC 1', command: 'ping 192.168.2.10' },
      { device: 'PC 1', command: 'tracert 192.168.2.11' },
      { device: 'PC 1', command: 'arp -a' },
      { device: 'Router 1', cli: ['enable', 'show ip route'] },
    ],
  },
  {
    id: 'dhcp',
    demo: 'dhcp',
    project: dhcpNet,
    focus: 'Notebook 1',
    actions: [
      { device: 'Notebook 1', command: 'ipconfig /all' },
      { device: 'PC 1', command: 'ping 192.168.10.2' },
    ],
  },
  {
    id: 'web',
    demo: 'web',
    project: webNet,
    focus: 'Notebook 1',
    actions: [
      { device: 'Notebook 1', browse: 'http://www.schule.example/stundenplan.html' },
      { device: 'Notebook 1', command: 'nslookup www.schule.example' },
    ],
  },
  {
    id: 'vlan',
    demo: 'routerOnAStick',
    project: vlanNet,
    focus: 'PC Verwaltung',
    actions: [
      { device: 'PC Verwaltung', command: 'ping 192.168.20.11' },
      { device: 'Switch', cli: ['enable', 'show vlan brief'] },
      { device: 'Router', cli: ['enable', 'show ip interface brief'] },
    ],
  },
  {
    id: 'ospf',
    demo: 'ospf',
    project: ospfNet,
    focus: 'R1',
    warmup: 9000,
    cut: true,
    actions: [
      { device: 'PC 1', command: 'tracert 192.168.2.10' },
      { device: 'R1', cli: ['enable', 'show ip ospf neighbor'] },
      { device: 'R1', cli: ['enable', 'show ip route'] },
    ],
  },
  {
    id: 'nat',
    demo: 'nat',
    project: natNet,
    focus: 'Heimrouter',
    actions: [
      { device: 'PC', browse: 'http://198.51.100.10/' },
      { device: 'Heimrouter', cli: ['enable', 'show ip nat translations'] },
    ],
  },
  {
    // Wie Level 7 in leyoNET DC: ein Core-Switch routet zwischen VLANs.
    id: 'core',
    demo: 'l3switch',
    project: coreNet,
    focus: 'Core',
    warmup: 5000,
    actions: [
      { device: 'Notebook 1', command: 'ping 10.99.0.10' },
      { device: 'Core', cli: ['enable', 'show ip route'] },
      { device: 'Core', cli: ['enable', 'show vlan brief'] },
      { device: 'Notebook 2', command: 'ipconfig' },
    ],
  },
  {
    id: 'wlc',
    demo: 'wlc',
    project: wlcNet,
    focus: 'WLC',
    warmup: 9000,
    fresh: true,
    actions: [
      { device: 'WLC', cli: ['enable', 'show ap summary'] },
      { device: 'WLC', cli: ['enable', 'show wlan summary'] },
      { device: 'WLC', cli: ['enable', 'show client summary'] },
      { device: 'Notebook Büro', command: 'ping 10.0.10.50' },
    ],
  },
  // --- Aufgaben: Fehler finden und beheben --------------------------------------------
  {
    id: 'task-gateway',
    demo: 'gateway',
    project: pingNet,
    focus: 'PC 1',
    actions: [
      { device: 'PC 1', command: 'ping 192.168.2.10' },
      { device: 'PC 1', command: 'ipconfig' },
    ],
    challenge: { breaks: dropGateway('PC 1'), goal: { device: 'PC 1', target: '192.168.2.10' } },
  },
  {
    id: 'task-shutdown',
    demo: 'gateway',
    project: pingNet,
    focus: 'Router 1',
    actions: [
      { device: 'PC 1', command: 'ping 192.168.2.10' },
      { device: 'Router 1', cli: ['enable', 'show ip interface brief'] },
    ],
    challenge: { breaks: shutdown('Router 1', 1), goal: { device: 'PC 1', target: '192.168.2.10' } },
  },
  {
    id: 'task-vlan',
    demo: 'routerOnAStick',
    project: vlanNet,
    focus: 'Switch',
    actions: [
      { device: 'PC Lehrer', command: 'ping 192.168.10.1' },
      { device: 'Switch', cli: ['enable', 'show vlan brief'] },
    ],
    challenge: { breaks: wrongVlan('Switch', 2, 20), goal: { device: 'PC Lehrer', target: '192.168.10.1' } },
  },
];

/** Topologie eines Szenarios (mit eingebautem Fehler bei Aufgaben). */
export function scenarioTopology(scenario: Scenario): Topology {
  const parsed = parseProject(scenario.project);
  if (!parsed.ok) throw new Error(`Labor: ${scenario.id}: ${parsed.error.code}`);
  return scenario.challenge ? scenario.challenge.breaks(parsed.topology) : parsed.topology;
}

/** Gerät eines Szenarios nach Namen (für Knöpfe und Ziele). */
export function deviceId(t: Topology, name: string): string | undefined {
  const d = t.devices.find((x) => x.name === name);
  return d && getDevice(t, d.id) ? d.id : undefined;
}
