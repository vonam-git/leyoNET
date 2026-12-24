// Aufgaben: Lernziele mit automatischen Prüfungen. Es gibt nur fest
// definierte Prüfbausteine (kein ausführbarer Code in Aufgabendateien).
// Dynamische Prüfungen (Ping, HTTP, DHCP, E-Mail) laufen in einer eigenen,
// frischen Simulation des aktuellen Netzes und sind deshalb wiederholbar.

import { attackEffect, attackLogged } from './attacks';
import { matchesAddress } from '../model/security';
import { ATTACK_KINDS, type AttackKind } from '../model/types';
import { DEVICE_TYPES, isRouterLike, isSwitchType } from '../model/devices';
import { cableAt, cablesOf, otherEnd, pkiToday, vlanColor, vlanExists } from '../model/topology';
import { linkStatus, mediumOf } from '../model/links';
import { meshNodeOf } from '../model/mesh';
import { costOf } from '../model/costs';
import { poeReport } from '../model/poe';
import { configSaved } from '../cli/cli';
import { duplicateAddresses } from '../model/duplicates';
import { isForeignId, isInfraId } from '../model/federation';
import { MEDIA, type Device, type DeviceType, type Medium, type TagColor, type Topology, type WlanSecurity } from '../model/types';
import { WLAN_SECURITY_MODES, wlanSecurity } from '../model/wlc';
import { CODECS } from '../net/emodel';
import { formatIp, networkOf, parseIp, parseMask } from '../net/ipv4';
import { formatCidr6, networkOf6, parseCidr6, parseIp6 } from '../net/ipv6';
import { protocolOf } from '../sim/protocol';
import { Simulation, type PacketLogEntry } from '../sim/simulation';
import { lldpMap } from '../sim/topomap';
import { readExamInfo, type ExamInfo } from './exam';

/** Herkunft einer IPv6-Adresse für das Lernziel «Adresse». */
export const ADDRESS_ORIGINS = ['manual', 'slaac', 'dhcpv6'] as const;
export type AddressCheckOrigin = (typeof ADDRESS_ORIGINS)[number];

export type Check =
  | { type: 'deviceCount'; deviceType?: DeviceType; min?: number; max?: number }
  | { type: 'connected'; a: string; b: string }
  | { type: 'inNetwork'; device: string; network: string }
  | { type: 'sameNetwork'; devices: string[] }
  | { type: 'differentNetworks'; devices: string[] }
  | { type: 'gateway'; device: string; gateway?: string }
  /** Das Kabel zwischen zwei Geräten hat mindestens diese Länge (Meter) bzw. Dämpfung (Prozent) – für den Elektronik-Kurs (leyoSCOPE). */
  | { type: 'cable'; a: string; b: string; length?: number; loss?: number }
  | { type: 'ping'; from: string; to: string }
  /** Gegenprobe: Der Ping darf NICHT ankommen (z.B. VLANs trennen). */
  | { type: 'noPing'; from: string; to: string }
  /** Störung behoben: `to` ist von `from` erreichbar UND keine eingebauten Defekte (Kabel/Anschluss) mehr. */
  | { type: 'faultFixed'; from: string; to: string }
  | { type: 'http'; from: string; url: string; status?: number }
  /** `from` verbindet die Freigabe `share` auf `to` (NAS/Server) über SMB (Standard) oder NFS. */
  | { type: 'shareMounted'; from: string; to: string; share: string; protocol?: 'smb' | 'nfs' }
  | { type: 'secureDns'; from: string; server: string; name: string; protocol?: 'doh' | 'dot' }
  | { type: 'certIssued'; ca: string; subject: string }
  /** Gerät bezieht per DHCP eine Adresse (optional genau diese, optional mit diesem DNS-Server). */
  | { type: 'dhcpLease'; device: string; ip?: string; dns?: string }
  | { type: 'mail'; from: string; to: string }
  /** `from` schickt `to` per Bluetooth eine Datei (OBEX); setzt richtige Kopplung und Reichweite voraus. */
  | { type: 'btFile'; from: string; to: string }
  /** `from` druckt auf dem gekoppelten Bluetooth-Drucker `to` (BPP). */
  | { type: 'btPrint'; from: string; to: string }
  | { type: 'bleRead'; from: string; to: string }
  | { type: 'meshReach'; device: string; max?: number }
  /** `device` ist Master eines Piconets: mindestens `min` (Standard 2) aktive Bluetooth-Verbindungen. */
  | { type: 'btPiconet'; device: string; min?: number }
  /** TCP-Port von `to`, gesehen von `from`: offen (Standard), geschlossen, gefiltert oder «blocked» (nicht offen). */
  | { type: 'port'; from: string; to: string; port: number; state?: PortCheckState }
  /** Das Netz widersteht diesem Angriff (virtueller Angreifer, siehe attacks.ts). */
  | { type: 'resist'; attack: AttackKind }
  /** Der Angriff wird beim Syslog-Server protokolliert (STRIDE: Repudiation, Nachweis). */
  | { type: 'logged'; attack: AttackKind }
  | { type: 'packetSeen'; protocol: string; from?: string; to?: string }
  /** Router hat ein Netz über ein Routingprotokoll gelernt (oder überhaupt eine Route dorthin). */
  | { type: 'routeLearned'; device: string; network: string; protocol?: 'ospf' | 'rip' | 'bgp' }
  /** So viele OSPF-Nachbarn «Full» bzw. BGP-Sitzungen «Established». */
  | { type: 'neighbors'; device: string; protocol: 'ospf' | 'bgp'; min?: number }
  /** Kein Broadcast-Sturm (Schleifen nur mit Spanning Tree). */
  | { type: 'noStorm' }
  /** Keine IP-Adresse ist im selben Netz doppelt vergeben (auch per DHCP bezogene). */
  | { type: 'noDuplicateIp' }
  /** Ping von `from` an `to`; beim Ziel kommt er mit dieser Absenderadresse an (NAT prüfen). */
  | { type: 'seenAs'; from: string; to: string; address: string }
  /** Klassen-Verbund: Der eigene Standort ist von der Zentrale aus erreichbar (Ping), bei «services» auch seine Webseite. */
  | { type: 'verbundSite'; level?: 'online' | 'services' }
  /** Klassen-Verbund: `from` ruft die Webseite eines anderen Standorts über dessen öffentliche Adresse ab. */
  | { type: 'verbundWeb'; from: string }
  /** Klassen-Verbund: `from` erreicht über einen IPsec-Tunnel ein Gerät im privaten Netz eines anderen Standorts. */
  | { type: 'verbundVpn'; from: string }
  /** Modem hat seine Zugangsleitung aufgebaut. */
  | { type: 'modemOnline'; device: string }
  /** Gerät wird per PoE gespeist (IEEE 802.3, Klausel 33/145). */
  | { type: 'poePowered'; device: string }
  /** Verwalteter Access Point ist per CAPWAP beim WLAN-Controller beigetreten (Zustand Run). */
  | { type: 'apJoined'; device: string }
  /** Endgerät hat sich per 802.1X am Switch-Port angemeldet (IEEE 802.1X, EAP über RADIUS); der Port ist freigeschaltet. */
  | { type: 'dot1x'; device: string }
  /** `device` meldet sich erfolgreich zentral am Verzeichnisdienst an (LDAP/Kerberos); optional als `user` bzw. per `method`. */
  | { type: 'directoryLogin'; device: string; user?: string; method?: 'ldap' | 'kerberos' }
  /** `device` (mit LLDP) sieht `neighbor` als LLDP-Nachbarn (IEEE 802.1AB). */
  | { type: 'lldpNeighbor'; device: string; neighbor: string }
  /** Die aus LLDP entdeckte Netzkarte deckt sich mit dem gezeichneten Plan (keine Überwachungslücke). */
  | { type: 'topologyMatches' }
  /** Ein Funknetz `ssid` (Controller-Profil) schaltet die Clients ins VLAN `vlan`. */
  | { type: 'ssidVlan'; ssid: string; vlan: number }
  /** Das Funknetz `ssid` nutzt das Sicherheitsverfahren `security` (IEEE 802.11-2020). */
  | { type: 'wlanSecurity'; ssid: string; security: WlanSecurity }
  /** Das Endgerät `device` ist dem Funknetz `ssid` beigetreten (angemeldet). */
  | { type: 'wlanJoined'; device: string; ssid: string }
  /** Der Analyse-Rechner `analyzer` schneidet am SPAN-Zielport von `device` die Rahmen von `source` mit (Port-Mirroring). */
  | { type: 'mirror'; device: string; source: string; analyzer: string }
  /** `device` (Router mit IP SLA) misst `target` als erreichbar (ICMP-Echo-Probe antwortet). */
  | { type: 'slaOk'; device: string; target: string }
  /** `device` (Router/Firewall) streamt Telemetrie, die beim `collector` ankommt (gNMI-vereinfacht). */
  | { type: 'telemetrySubscribed'; device: string; collector: string }
  /** `device` (Router/Firewall) bietet modellbasierte Konfiguration per API (NETCONF oder RESTCONF). */
  | { type: 'netconfEnabled'; device: string }
  /** Konfiguration gespeichert: startup-config gleich running-config. */
  | { type: 'configSaved'; device: string }
  /** Gerät ist gegen einen physischen Vorfall geschützt (USB-Sperre, Überspannungsschutz, Verschlüsselung oder abschliessbares Rack). */
  | { type: 'protected'; device: string; measure: 'usbLocked' | 'surgeProtection' | 'diskEncrypted' | 'rackLocked' }
  /** Telefongespräch (SIP, RTP) gelingt, optional unter Last (iperf), mit höchstens `maxLoss` % Verlust und mindestens MOS `minMos` (E-Modell). */
  | { type: 'call'; from: string; to: string; loadFrom?: string; loadTo?: string; loadKbps?: number; maxLoss?: number; minMos?: number }
  /**
   * Telefonanlage: `from` wählt `number`; abnehmen soll das Telefon `expect` (Gerätename), die
   * Combox («voicemail»), die Anlage sperrt die Nummer («blocked») oder schickt sie nach aussen
   * («outside», SIP-Trunk). `away` nehmen nicht ab,
   * `busy` haben «nicht stören» eingeschaltet (für Umleitungen bei keiner Antwort bzw. besetzt).
   */
  | { type: 'dial'; from: string; number: string; expect: string; away?: string[]; busy?: string[] }
  /** Alle (oder mindestens `min`) Rechner der Client-Gruppe haben eine Adresse. */
  | { type: 'groupLeases'; device: string; min?: number }
  /** Gesamtkosten höchstens so viele CHF. */
  | { type: 'budget'; max: number }
  /**
   * Ausfallsicherheit: Ping (oder mit `url` Webseite) von `from` nach `to` klappt; dann fallen alle Kabel
   * zwischen `a` und `b` aus, und nach `within` ms (Standard 5000) klappt es wieder.
   */
  | { type: 'failover'; from: string; to: string; a: string; b: string; within?: number; url?: string }
  /** Diese Switches haben Spanning Tree in der Variante RSTP. */
  | { type: 'rstp'; devices: string[] }
  /**
   * Nach einem Vorfall wieder in Betrieb (z.B. Backup zurückgespielt): Die Geräte sind da, verkabelt, haben
   * eine Adresse (fest oder per DHCP) und sind, wenn `from` angegeben ist, von dort per Ping erreichbar.
   */
  | { type: 'restored'; devices: string[]; from?: string }
  /** Das Gerät ist für diese virtuelle Adresse VRRP-Master (bzw. mit `state` Backup). */
  | { type: 'vrrp'; device: string; ip: string; state?: 'master' | 'backup' }
  /** Das Gerät hat mindestens `min` (Standard 2) gleich gute Routen ins Netz (ECMP). */
  | { type: 'ecmp'; device: string; network: string; min?: number }
  /** Von `from` aus verteilt der Load Balancer `to` mehrere Aufrufe auf mindestens `min` (Standard 2) Server. */
  | { type: 'balanced'; from: string; to: string; min?: number }
  /** Zwischen den Switches `a` und `b` läuft ein Port-Channel mit mindestens `min` (Standard 2) gebündelten Ports, auf beiden Seiten. */
  | { type: 'lag'; a: string; b: string; min?: number }
  /** Der Switch ist VTEP: Quelle eingestellt, VNI einem VLAN zugeordnet, mit dem anderen VTEP `peer` (optional). */
  | { type: 'vxlan'; device: string; vni: number; vlan?: number; peer?: string }
  /** Direkte Verbindung zwischen zwei Geräten ist aktiv (optional mit bestimmtem Medium). */
  | { type: 'linkUp'; a: string; b: string; medium?: Medium }
  /** VLAN ist mit Farbe dokumentiert. */
  | { type: 'vlanDocumented'; vlan: number }
  /** Endgerät hängt an einem Switch-Port, der als Access-Port in diesem VLAN läuft (VLAN existiert dort). */
  | { type: 'hostVlan'; device: string; vlan: number }
  /** Verbindung zwischen zwei Switches ist auf beiden Seiten ein Trunk, der diese VLANs überträgt. */
  | { type: 'trunk'; a: string; b: string; vlans?: number[] }
  /** Geräte mit diesen Namen (und optional diesem Typ) sind vorhanden. */
  | { type: 'device'; names: string[]; deviceType?: DeviceType }
  /**
   * Ein Anschluss des Geräts hat diese feste Adresse mit Präfix, z.B. "10.33.0.1/22" oder "2001:db8:1::1/64".
   * IPv6 mit `origin` «slaac» oder «dhcpv6»: Das Gerät bezieht in der Simulation eine Adresse auf diesem Weg,
   * im Präfix der angegebenen Adresse (z.B. "2001:db8:1::/64").
   */
  | { type: 'address'; device: string; address: string; origin?: AddressCheckOrigin }
  /** DHCP-Server ist eingerichtet: Bereich, optional Gateway und DNS-Server, die er mitgibt. */
  | { type: 'dhcpServer'; device: string; start: string; end: string; gateway?: string; dns?: string }
  /** DNS-Server hat einen A-Eintrag (Name → Adresse). */
  | { type: 'dnsRecord'; device: string; name: string; value: string }
  /** Portweiterleitung am Router: TCP-Port an die interne Adresse `to` (Konfiguration). */
  | { type: 'portForward'; device: string; port: number; to: string }
  /** Standardroute 0.0.0.0/0 über `gateway` (Konfiguration). */
  | { type: 'defaultRoute'; device: string; gateway: string }
  /** Bereich auf der Zeichenfläche: Titel enthält den Text, optional Farbe und Netz. */
  | { type: 'area'; title: string; color?: TagColor; network?: string }
  /** Mehrere Pings auf einmal; Teilpunkte je erfolgreichem Paar. */
  | { type: 'pings'; pairs: [string, string][] }
  /** Notiz eines Bereichs enthält diese Werte (z.B. Netz, Maske, Broadcast); Teilpunkte je Wert. */
  | { type: 'areaNote'; title: string; values: string[] }
  /** Frage an die Lernenden; die Antwort steht in der Datei (`answers`). Ohne `accept` (Prüfungsdatei) nicht auswertbar. */
  | { type: 'answer'; kind?: 'choice'; options?: string[]; accept?: string[] }
  /** Bewertet die Lehrperson von Hand (Nachkorrektur). */
  | { type: 'manual' };

/** Feste IPv4-Adresse eines Zielgeräts: erster Anschluss, sonst erstes VLAN-Interface (Switch), sonst irgendein Anschluss oder Subinterface. */
function staticIpv4(device: Device): string | undefined {
  return device.interfaces[0]?.ip ?? device.svis?.find((s) => s.ip)?.ip ?? device.interfaces.find((i) => i.ip)?.ip ?? device.subinterfaces?.find((s) => s.ip)?.ip;
}

const TAG_COLOR_NAMES: readonly TagColor[] = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'gray'];

export const PORT_CHECK_STATES = ['open', 'closed', 'filtered', 'blocked'] as const;
export type PortCheckState = (typeof PORT_CHECK_STATES)[number];

export const CHECK_TYPES = [
  'deviceCount',
  'connected',
  'inNetwork',
  'sameNetwork',
  'differentNetworks',
  'gateway',
  'cable',
  'ping',
  'noPing',
  'faultFixed',
  'http',
  'shareMounted',
  'secureDns',
  'certIssued',
  'dhcpLease',
  'mail',
  'btFile',
  'btPrint',
  'bleRead',
  'meshReach',
  'btPiconet',
  'port',
  'resist',
  'logged',
  'packetSeen',
  'routeLearned',
  'neighbors',
  'noStorm',
  'noDuplicateIp',
  'seenAs',
  'modemOnline',
  'poePowered',
  'apJoined',
  'dot1x',
  'directoryLogin',
  'lldpNeighbor',
  'topologyMatches',
  'ssidVlan',
  'wlanSecurity',
  'wlanJoined',
  'mirror',
  'slaOk',
  'telemetrySubscribed',
  'netconfEnabled',
  'configSaved',
  'protected',
  'call',
  'dial',
  'verbundSite',
  'verbundWeb',
  'verbundVpn',
  'groupLeases',
  'budget',
  'failover',
  'rstp',
  'restored',
  'vrrp',
  'ecmp',
  'balanced',
  'linkUp',
  'vlanDocumented',
  'hostVlan',
  'trunk',
  'device',
  'address',
  'dhcpServer',
  'dnsRecord',
  'portForward',
  'defaultRoute',
  'area',
  'pings',
  'areaNote',
  'answer',
  'manual',
] as const satisfies readonly Check['type'][];

export interface Goal {
  id: string;
  /** Lernziel in Worten, wie es die Lernenden sehen. */
  text: string;
  check: Check;
  /** Hinweis, der bei nicht erfülltem Ziel angezeigt wird. */
  hint?: string;
  /** Punkte für dieses Ziel (Prüfungen); fehlt = 1. */
  points?: number;
  /** Teil der Prüfung für das Punkteraster, z.B. «Standort Bern». */
  section?: string;
}

export interface TaskSet {
  title: string;
  description?: string;
  /** Schwierigkeit von 1 (einfach) bis 5 (anspruchsvoll) Sternen. */
  difficulty?: number;
  /** Prüfung: Note nach Schweizer Skala aus den Punkten (5 × Punkte / Maximum + 1). */
  grading?: boolean;
  /** Prüfung: «Prüfen» ist für Lernende ausgeblendet; ausgewertet wird mit «Abgaben auswerten». */
  noSelfCheck?: boolean;
  goals: Goal[];
  /** Prüfung: Kennung, gewählte Variante bzw. Varianten zur Auswahl, Sperre (src/core/tasks/exam.ts). */
  exam?: ExamInfo;
  /** Antworten der Lernenden auf Fragen (Ziel-ID → Antwort). */
  answers?: Record<string, string>;
}

export const MAX_GOAL_POINTS = 100;

/** Punkte eines Ziels (Standard 1). */
export const pointsOf = (goal: Goal) => goal.points ?? 1;

/** Note 1–6 nach Schweizer Skala, auf Zehntel gerundet. */
export function swissGrade(points: number, max: number): number {
  if (max <= 0) return 1;
  return Math.round((5 * Math.min(points, max) / max + 1) * 10) / 10;
}

/** Erreichte Punkte eines Ziels: voll, anteilig (auf halbe Punkte gerundet) oder keine. */
export function earnedPoints(goal: Goal, result: { passed: boolean; fraction?: number }): number {
  if (result.passed) return pointsOf(goal);
  if (!result.fraction) return 0;
  return Math.round(pointsOf(goal) * result.fraction * 2) / 2;
}

/** Erreichte und mögliche Punkte; übersprungene Ziele zählen nicht. `override`: Punkte der Nachkorrektur je Ziel. */
export function scoreOf(
  tasks: TaskSet,
  results: readonly { id: string; passed: boolean; fraction?: number; skipped?: boolean }[],
  override: Record<string, number | undefined> = {},
): { points: number; max: number } {
  let points = 0;
  let max = 0;
  for (const goal of tasks.goals) {
    const r = results.find((x) => x.id === goal.id);
    if (!r || r.skipped) continue;
    max += pointsOf(goal);
    const own = override[goal.id];
    points += own !== undefined ? Math.min(Math.max(own, 0), pointsOf(goal)) : earnedPoints(goal, r);
  }
  return { points: Math.round(points * 2) / 2, max };
}

export interface GoalResult {
  id: string;
  passed: boolean;
  /** Warum nicht erfüllt; die Oberfläche übersetzt den Code. */
  reason?: { code: string; params?: Record<string, string | number> };
  /** Teilweise erfüllt (0–1), z.B. 3 von 4 Pings; gibt anteilige Punkte. */
  fraction?: number;
  /** Bewertet die Lehrperson (Baustein «manual»). */
  manual?: boolean;
}

/** Wie lange eine Prüf-Simulation laufen darf (virtuelle Zeit): DHCP-Bezug, dann die Aktion. */
const BOOT_MS = 10_000;
/** Routingprotokolle brauchen etwas länger, bis sie sich gefunden haben. */
const CONVERGE_MS = 25_000;
const ACTION_MS = 15_000;

const fail = (id: string, code: string, params?: Record<string, string | number>): GoalResult => ({
  id,
  passed: false,
  reason: { code, ...(params ? { params } : {}) },
});

/** Geräte werden in Aufgaben über ihren Namen angesprochen (Gross-/Kleinschreibung egal). */
function byName(topology: Topology, name: string): Device | undefined {
  const wanted = name.trim().toLowerCase();
  return topology.devices.find((d) => d.name.toLowerCase() === wanted);
}

/** Netz eines Geräts aus seiner statischen Konfiguration, z.B. "192.168.1.0/24". */
function networkOfDevice(device: Device): string | null {
  const iface = device.interfaces[0];
  const ip = iface?.ip ? parseIp(iface.ip) : null;
  const prefix = iface?.mask ? parseMask(iface.mask) : null;
  return ip === null || prefix === null ? null : `${formatIp(networkOf(ip, prefix))}/${prefix}`;
}

/** "10.33.0.1/22" oder "10.33.0.1/255.255.252.0" → Adresse und Präfix. */
function parseCidr(text: string): { ip: number; prefix: number } | null {
  const [ipText = '', prefixText = ''] = text.trim().split('/');
  const ip = parseIp(ipText);
  const prefix = parseMask(prefixText);
  return ip === null || prefix === null ? null : { ip, prefix };
}

const sameIp = (a: string | undefined, b: string) => a !== undefined && parseIp(a) !== null && parseIp(a) === parseIp(b);

/** «@router» in einem Gateway-Feld: die Adresse eines Routers im selben Netz (Folgefehler zählen nur einmal). */
export const ROUTER_REF = '@router';
const ROUTING_TYPES = new Set(['router', 'firewall', 'l3switch', 'cpe', 'internet']);

/** Adressen von Routern im Netz der Adresse `ip`/`prefix`. */
function routerAddresses(topology: Topology, ip: number, prefix: number): string[] {
  const out: string[] = [];
  for (const d of topology.devices) {
    if (!ROUTING_TYPES.has(d.type)) continue;
    for (const iface of d.interfaces) {
      const own = iface.ip ? parseIp(iface.ip) : null;
      if (own !== null && networkOf(own, prefix) === networkOf(ip, prefix)) out.push(iface.ip!);
    }
    for (const sub of [...(d.subinterfaces ?? []), ...(d.svis ?? [])]) {
      const own = sub.ip ? parseIp(sub.ip) : null;
      if (own !== null && networkOf(own, prefix) === networkOf(ip, prefix)) out.push(sub.ip!);
    }
  }
  return out;
}

/** Erwartetes Gateway prüfen: feste Adresse oder «@router» (ein Router im Netz von `device`). */
function gatewayMatches(topology: Topology, device: Device, actual: string | undefined, expected: string): boolean {
  if (expected.trim().toLowerCase() !== ROUTER_REF) return sameIp(actual, expected);
  const ip = device.interfaces[0]?.ip ? parseIp(device.interfaces[0].ip) : null;
  const prefix = device.interfaces[0]?.mask ? parseMask(device.interfaces[0].mask) : null;
  if (ip === null || prefix === null || !actual) return false;
  return routerAddresses(topology, ip, prefix).some((r) => sameIp(actual, r));
}

/** Text vergleichbar machen: Kleinschreibung, Leerzeichen, Tausendertrennzeichen, «/24» ohne Abstand. */
function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/(\d)['’](?=\d)/g, '$1')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Kommt der Wert als eigenes Wort im Text vor? «10.0.0.1» passt nicht auf «10.0.0.10». */
function containsValue(text: string, value: string): boolean {
  const v = normalizeText(value);
  if (!v) return true;
  const escaped = v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^0-9a-z.])${escaped}(?![0-9a-z]|\\.[0-9])`).test(text);
}

/** Antwort mit einer akzeptierten Lösung vergleichen (Gross/klein, Leerzeichen, Adressen und Zahlen tolerant). */
export function answerMatches(answer: string, accepted: string): boolean {
  const a = normalizeText(answer).replace(/\.$/, '');
  const b = normalizeText(accepted).replace(/\.$/, '');
  if (a === b) return true;
  const ipA = parseCidr(a.includes('/') ? a : `${a}/32`);
  const ipB = parseCidr(b.includes('/') ? b : `${b}/32`);
  if (ipA && ipB) return ipA.ip === ipB.ip && ipA.prefix === ipB.prefix;
  const num = (x: string) => (/^-?\d+([.,]\d+)?$/.test(x) ? Number(x.replace(',', '.')) : NaN);
  return !Number.isNaN(num(a)) && num(a) === num(b);
}

/** Boot-Simulation je Topologie: Prüfungen, die nur lesen (DHCP), teilen sie sich. */
const bootCache = new WeakMap<Topology, Simulation>();
function readOnlyBoot(topology: Topology): Simulation {
  let sim = bootCache.get(topology);
  if (!sim) {
    sim = bootedSimulation(topology);
    bootCache.set(topology, sim);
  }
  return sim;
}

function bootedSimulation(topology: Topology): Simulation {
  const sim = new Simulation(topology);
  sim.runUntil(BOOT_MS);
  return sim;
}

export function evaluateGoal(topology: Topology, goal: Goal, liveLog: readonly PacketLogEntry[] = [], answers: Record<string, string> = {}): GoalResult {
  const { id, check } = goal;
  const need = (name: string) => byName(topology, name);
  const missing = (name: string) => fail(id, 'deviceMissing', { name });

  switch (check.type) {
    case 'deviceCount': {
      const count = topology.devices.filter((d) => !check.deviceType || d.type === check.deviceType).length;
      if (check.min !== undefined && count < check.min) return fail(id, 'tooFewDevices', { count, min: check.min });
      if (check.max !== undefined && count > check.max) return fail(id, 'tooManyDevices', { count, max: check.max });
      return { id, passed: true };
    }
    case 'connected': {
      const a = need(check.a);
      const b = need(check.b);
      if (!a) return missing(check.a);
      if (!b) return missing(check.b);
      const linked = cablesOf(topology, a.id).some((c) => otherEnd(c, a.id).device === b.id);
      return linked ? { id, passed: true } : fail(id, 'notConnected', { a: a.name, b: b.name });
    }
    case 'inNetwork': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      // DHCP-Client: die bezogene Adresse zählt (z.B. ein Telefon im Voice-VLAN).
      const lease = device.dhcp && !device.interfaces[0]?.ip ? readOnlyBoot(topology).getDeviceState(device.id).address : undefined;
      const actual = lease ? networkOfDevice({ ...device, interfaces: [{ ...device.interfaces[0]!, ip: lease.ip ?? '', mask: lease.mask ?? '' }] }) : networkOfDevice(device);
      const [netText = '', prefixText = ''] = check.network.split('/');
      const wantedIp = parseIp(netText);
      const prefix = parseMask(prefixText);
      if (!actual) return fail(id, 'noAddress', { name: device.name });
      const wanted = wantedIp === null || prefix === null ? check.network : `${formatIp(networkOf(wantedIp, prefix))}/${prefix}`;
      return actual === wanted ? { id, passed: true } : fail(id, 'wrongNetwork', { name: device.name, actual, expected: wanted });
    }
    case 'sameNetwork':
    case 'differentNetworks': {
      const networks: string[] = [];
      for (const name of check.devices) {
        const device = need(name);
        if (!device) return missing(name);
        const net = networkOfDevice(device);
        if (!net) return fail(id, 'noAddress', { name: device.name });
        networks.push(net);
      }
      const distinct = new Set(networks).size;
      if (check.type === 'sameNetwork') return distinct === 1 ? { id, passed: true } : fail(id, 'notSameNetwork');
      return distinct === networks.length ? { id, passed: true } : fail(id, 'notDifferentNetworks');
    }
    case 'gateway': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      if (!device.gateway) return fail(id, 'noGateway', { name: device.name });
      if (check.gateway && !gatewayMatches(topology, device, device.gateway, check.gateway)) {
        return fail(id, 'wrongGateway', { name: device.name, actual: device.gateway, expected: check.gateway });
      }
      return { id, passed: true };
    }
    case 'cable': {
      const a = need(check.a);
      if (!a) return missing(check.a);
      const b = need(check.b);
      if (!b) return missing(check.b);
      const cable = cablesOf(topology, a.id).find((c) => c.a.device === b.id || c.b.device === b.id);
      if (!cable) return fail(id, 'cableMissing', { a: a.name, b: b.name });
      if (check.length !== undefined && (cable.length ?? 0) < check.length) return fail(id, 'cableShort', { expected: check.length, actual: cable.length ?? 0 });
      if (check.loss !== undefined && (cable.loss ?? 0) < check.loss) return fail(id, 'cableLoss', { expected: check.loss, actual: cable.loss ?? 0 });
      return { id, passed: true };
    }
    case 'ping': {
      const from = need(check.from);
      if (!from) return missing(check.from);
      // Ziel als Gerätename (dann dessen Adresse), IP-Adresse oder DNS-Name.
      const targetDevice = need(check.to);
      // Projekt nur mit IPv6: Zielgerät über seine IPv6-Adresse (fest oder per SLAAC/DHCPv6 bezogen).
      const v6 = topology.ipMode === 'ipv6';
      const fixed6 = targetDevice?.interfaces[0]?.ipv6 && !targetDevice.ipv6Auto ? targetDevice.interfaces[0].ipv6.split('/')[0] : undefined;
      const target = targetDevice ? (v6 ? fixed6 : staticIpv4(targetDevice)) : check.to;
      if (targetDevice && !target && !(v6 ? targetDevice.ipv6Auto : targetDevice.dhcp)) return fail(id, 'noAddress', { name: targetDevice.name });
      const sim = bootedSimulation(topology);
      const learned6 = () => sim.getDeviceState(targetDevice!.id).ipv6?.addresses.find((a) => a.origin === 'slaac' || a.origin === 'dhcpv6')?.address;
      const address = target ?? (v6 ? learned6() : sim.getDeviceState(targetDevice!.id).address?.ip);
      if (!address) return fail(id, 'noAddress', { name: check.to });
      sim.ping(from.id, address);
      sim.runUntil(BOOT_MS + ACTION_MS);
      const lines = sim.getDeviceState(from.id).console;
      if (lines.some((l) => l.code === 'ping.reply')) return { id, passed: true };
      const last = lines.filter((l) => l.code !== 'ping.summary' && !l.code.startsWith('dhcp.')).at(-1);
      return fail(id, 'pingFailed', { from: from.name, to: check.to, detail: last?.code ?? '' });
    }
    case 'faultFixed': {
      // Störung behoben heisst: kein defektes Kabel mehr (Kabeltausch) …
      if (topology.cables.some((c) => (c.loss ?? 0) > 0)) return fail(id, 'faultRemains');
      // … und kein defekter Anschluss mehr in Benutzung (Umstecken auf einen heilen Port zählt als behoben) …
      if (topology.devices.some((d) => d.interfaces.some((i) => i.fault && cableAt(topology, { device: d.id, iface: i.index })))) return fail(id, 'faultRemains');
      // … und das Ziel ist wieder erreichbar (gleiche Prüfung wie «ping»).
      return evaluateGoal(topology, { id, text: '', check: { type: 'ping', from: check.from, to: check.to } });
    }
    case 'noPing': {
      const from = need(check.from);
      if (!from) return missing(check.from);
      const targetDevice = need(check.to);
      const sim = bootedSimulation(topology);
      const address = targetDevice ? (staticIpv4(targetDevice) ?? sim.getDeviceState(targetDevice.id).address?.ip) : check.to;
      // Ohne Adresse ist das Ziel ohnehin nicht erreichbar; das zählt aber nicht als gelöst.
      if (!address) return fail(id, 'noAddress', { name: check.to });
      sim.ping(from.id, address);
      sim.runUntil(BOOT_MS + ACTION_MS);
      const reached = sim.getDeviceState(from.id).console.some((l) => l.code === 'ping.reply');
      return reached ? fail(id, 'pingReached', { from: from.name, to: check.to }) : { id, passed: true };
    }
    case 'http': {
      const from = need(check.from);
      if (!from) return missing(check.from);
      const sim = bootedSimulation(topology);
      sim.browse(from.id, check.url);
      sim.runUntil(BOOT_MS + ACTION_MS);
      const browser = sim.getDeviceState(from.id).browser;
      const status = browser?.response?.status;
      if (browser?.status === 'done' && (check.status === undefined ? status === 200 : status === check.status)) {
        return { id, passed: true };
      }
      return fail(id, 'httpFailed', { url: check.url, detail: status ?? browser?.steps.at(-1)?.code ?? '' });
    }
    case 'shareMounted': {
      const from = need(check.from);
      if (!from) return missing(check.from);
      const to = need(check.to);
      const protocol = check.protocol ?? 'smb';
      const sim = bootedSimulation(topology);
      const address = to ? (staticIpv4(to) ?? sim.getDeviceState(to.id).address?.ip) : check.to;
      if (!address) return fail(id, 'noAddress', { name: check.to });
      sim.runCommand(from.id, `${protocol} ${address} ${check.share}`);
      sim.runUntil(BOOT_MS + ACTION_MS);
      const seen = sim.getDeviceState(from.id).console.some((l) => l.code === `${protocol}.listing`);
      return seen ? { id, passed: true } : fail(id, 'shareNotMounted', { from: from.name, share: check.share, to: check.to });
    }
    case 'secureDns': {
      const from = need(check.from);
      if (!from) return missing(check.from);
      const server = need(check.server);
      const protocol = check.protocol ?? 'doh';
      const sim = bootedSimulation(topology);
      const address = server ? (staticIpv4(server) ?? sim.getDeviceState(server.id).address?.ip) : check.server;
      if (!address) return fail(id, 'noAddress', { name: check.server });
      sim.runCommand(from.id, `${protocol} ${address} ${check.name}`);
      sim.runUntil(BOOT_MS + ACTION_MS);
      const seen = sim.getDeviceState(from.id).console.some((l) => l.code === `${protocol}.answer`);
      return seen ? { id, passed: true } : fail(id, 'dnsNotResolved', { from: from.name, name: check.name, protocol });
    }
    case 'certIssued': {
      const ca = need(check.ca);
      if (!ca) return missing(check.ca);
      const want = check.subject.trim().toLowerCase();
      const today = pkiToday(topology);
      const good = ca.ca?.issued.some((i) => !i.revoked && i.cert.subject.toLowerCase() === want && today >= i.cert.notBefore && today <= i.cert.notAfter);
      return good ? { id, passed: true } : fail(id, 'certNotIssued', { ca: ca.name, subject: check.subject });
    }
    case 'logged': {
      const result = attackLogged(topology, check.attack);
      return result === 'logged' ? { id, passed: true } : fail(id, result === 'noServer' ? 'noSyslogServer' : result === 'noTarget' ? 'attackNoTarget' : 'attackNotLogged', { attack: check.attack });
    }
    case 'resist': {
      const effect = attackEffect(topology, check.attack);
      return effect === 'blocked' ? { id, passed: true } : fail(id, effect === 'noTarget' ? 'attackNoTarget' : 'attackEffective', { attack: check.attack });
    }
    case 'port': {
      const from = need(check.from);
      if (!from) return missing(check.from);
      const targetDevice = need(check.to);
      const sim = bootedSimulation(topology);
      const address = targetDevice ? (staticIpv4(targetDevice) ?? sim.getDeviceState(targetDevice.id).address?.ip) : check.to;
      if (!address) return fail(id, 'noAddress', { name: check.to });
      if (sim.scan(from.id, { target: address, ports: [check.port], skipDiscovery: true })) return fail(id, 'portNoScan', { from: from.name, to: check.to });
      sim.runUntil(BOOT_MS + ACTION_MS);
      const state = sim.getDeviceState(from.id).scan?.hosts[0]?.ports[0]?.state ?? 'filtered';
      const wanted = check.state ?? 'open';
      if (wanted === 'blocked' ? state !== 'open' : state === wanted) return { id, passed: true };
      return fail(id, 'portState', { to: check.to, port: check.port, state, wanted });
    }
    case 'dhcpLease': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      if (!device.dhcp) return fail(id, 'notDhcp', { name: device.name });
      const address = readOnlyBoot(topology).getDeviceState(device.id).address;
      if (!address?.ip) return fail(id, 'noLease', { name: device.name });
      if (check.ip && !sameIp(address.ip, check.ip)) return fail(id, 'wrongLease', { name: device.name, actual: address.ip, expected: check.ip });
      if (check.dns && !sameIp(address.dns, check.dns)) return fail(id, 'wrongLeaseDns', { name: device.name, actual: address.dns ?? '–', expected: check.dns });
      return { id, passed: true };
    }
    case 'mail': {
      const from = need(check.from);
      if (!from) return missing(check.from);
      if (!from.mailAccount) return fail(id, 'noMailAccount', { name: from.name });
      const sim = bootedSimulation(topology);
      sim.sendMail(from.id, { to: [check.to], subject: 'Prüfung', body: 'Automatische Prüfung der Aufgabe.' });
      sim.runUntil(BOOT_MS + ACTION_MS);
      const sent = sim.getDeviceState(from.id).mail?.sent.at(-1);
      return sent?.ok ? { id, passed: true } : fail(id, 'mailFailed', { from: from.name, to: check.to });
    }
    case 'btFile': {
      const from = need(check.from);
      const to = need(check.to);
      if (!from) return missing(check.from);
      if (!to) return missing(check.to);
      const sim = bootedSimulation(topology);
      sim.runCommand(from.id, `bluetooth send ${to.name} pruefung.pdf`);
      sim.runUntil(BOOT_MS + ACTION_MS);
      const done = sim.getDeviceState(from.id).console.some((l) => l.code === 'bt.send.done');
      return done ? { id, passed: true } : fail(id, 'btFileFailed', { from: from.name, to: to.name });
    }
    case 'btPrint': {
      const from = need(check.from);
      const to = need(check.to);
      if (!from) return missing(check.from);
      if (!to) return missing(check.to);
      const sim = bootedSimulation(topology);
      sim.runCommand(from.id, `bluetooth print ${to.name} pruefung.pdf`);
      sim.runUntil(BOOT_MS + ACTION_MS);
      const done = sim.getDeviceState(from.id).console.some((l) => l.code === 'bt.print.done');
      return done ? { id, passed: true } : fail(id, 'btPrintFailed', { from: from.name, to: to.name });
    }
    case 'bleRead': {
      const from = need(check.from);
      const to = need(check.to);
      if (!from) return missing(check.from);
      if (!to) return missing(check.to);
      const sim = bootedSimulation(topology);
      sim.runCommand(from.id, `ble read ${to.name}`);
      sim.runUntil(BOOT_MS + ACTION_MS);
      const done = sim.getDeviceState(from.id).console.some((l) => l.code === 'ble.reading');
      return done ? { id, passed: true } : fail(id, 'bleReadFailed', { from: from.name, to: to.name });
    }
    case 'btPiconet': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      const min = check.min ?? 2;
      const links = cablesOf(topology, device.id).filter((c) => mediumOf(c) === 'bluetooth' && linkStatus(topology, c).up).length;
      return links >= min ? { id, passed: true } : fail(id, 'piconetTooSmall', { name: device.name, min: String(min) });
    }
    case 'meshReach': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      const node = meshNodeOf(topology, device.id);
      const ok2 = node && node.hops !== null && (check.max === undefined || node.hops <= check.max);
      return ok2 ? { id, passed: true } : fail(id, 'meshNoPath', { name: device.name });
    }
    case 'packetSeen': {
      // Prüft, was die Lernenden selbst in der Simulation ausgelöst haben.
      const from = check.from ? need(check.from) : undefined;
      const to = check.to ? need(check.to) : undefined;
      if (check.from && !from) return missing(check.from);
      if (check.to && !to) return missing(check.to);
      const seen = liveLog.some(
        (e) =>
          protocolOf(e.frame).toUpperCase() === check.protocol.toUpperCase() &&
          (!from || e.from.device === from.id) &&
          (!to || e.to.device === to.id),
      );
      return seen ? { id, passed: true } : fail(id, 'packetNotSeen', { protocol: check.protocol.toUpperCase() });
    }
    case 'routeLearned': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      const [netText = '', prefixText = ''] = check.network.split('/');
      const network = parseIp(netText);
      const prefix = parseMask(prefixText);
      if (network === null || prefix === null) return fail(id, 'noRoute', { name: device.name, network: check.network });
      const sim = new Simulation(topology);
      sim.runUntil(CONVERGE_MS);
      const route = sim.getRoutes(device.id).find((r) => r.network === networkOf(network, prefix) && r.prefix === prefix && (!check.protocol || r.kind === check.protocol));
      return route ? { id, passed: true } : fail(id, 'noRoute', { name: device.name, network: check.network });
    }
    case 'neighbors': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      const sim = new Simulation(topology);
      sim.runUntil(CONVERGE_MS);
      const state = sim.getDeviceState(device.id);
      const count =
        check.protocol === 'ospf'
          ? (state.ospf?.neighbors.filter((n) => n.state === 'full').length ?? 0)
          : (state.bgp?.filter((p) => p.state === 'established').length ?? 0);
      const min = check.min ?? 1;
      return count >= min ? { id, passed: true } : fail(id, 'tooFewNeighbors', { name: device.name, count, min, protocol: check.protocol.toUpperCase() });
    }
    case 'verbundSite': {
      // Geprüft im zusammengesetzten Netz (Infrastruktur der Lehrperson plus eigener Standort).
      const uplink = topology.devices.find((d) => d.verbund && !isForeignId(d.id));
      const hub = topology.devices.find((d) => d.type === 'server' && isInfraId(d.id));
      if (!uplink || !hub) return fail(id, 'noVerbund');
      const address = uplink.interfaces[uplink.verbund!.iface]?.ip;
      if (!address) return fail(id, 'noAddress', { name: uplink.name });
      const sim = bootedSimulation(topology);
      sim.ping(hub.id, address);
      sim.runUntil(BOOT_MS + ACTION_MS);
      if (!sim.getDeviceState(hub.id).console.some((l) => l.code === 'ping.reply')) return fail(id, 'verbundUnreachable', { address });
      if (check.level !== 'services') return { id, passed: true };
      sim.browse(hub.id, `http://${address}/`);
      sim.runUntil(sim.now + ACTION_MS);
      const browser = sim.getDeviceState(hub.id).browser;
      return browser?.status === 'done' && browser.response?.status === 200 ? { id, passed: true } : fail(id, 'verbundNoWeb', { address });
    }
    case 'verbundWeb': {
      const from = need(check.from);
      if (!from) return missing(check.from);
      const others = otherSites(topology);
      if (!others.length) return fail(id, 'verbundNoNeighbour');
      const sim = bootedSimulation(topology);
      for (const site of others) {
        sim.browse(from.id, `http://${site.address}/`);
        sim.runUntil(sim.now + ACTION_MS);
        const b = sim.getDeviceState(from.id).browser;
        if (b?.status === 'done' && b.response?.status === 200) return { id, passed: true };
      }
      return fail(id, 'verbundNoNeighbourWeb', { n: others.length });
    }
    case 'verbundVpn': {
      const from = need(check.from);
      if (!from) return missing(check.from);
      const own = topology.devices.find((d) => d.verbund && !isForeignId(d.id));
      const others = otherSites(topology);
      const tunnels = (own?.vpn ?? []).filter((v) => others.some((s) => s.address === v.peer));
      if (!tunnels.length) return fail(id, 'verbundNoTunnel');
      const sim = bootedSimulation(topology);
      for (const tunnel of tunnels) {
        // Ein Gerät mit fester Adresse im Netz hinter dem Tunnel (am anderen Standort).
        const target = topology.devices.find((d) => isForeignId(d.id) && !d.verbund && d.interfaces.some((i) => i.ip && matchesAddress(tunnel.remote, i.ip)));
        const ip = target?.interfaces.find((i) => i.ip && matchesAddress(tunnel.remote, i.ip))?.ip;
        if (!ip) continue;
        // Erster Ping baut den Tunnel auf (IKE), der zweite prüft.
        sim.ping(from.id, ip);
        sim.runUntil(sim.now + ACTION_MS);
        sim.clearConsole(from.id);
        sim.ping(from.id, ip);
        sim.runUntil(sim.now + ACTION_MS);
        if (sim.getDeviceState(from.id).console.some((l) => l.code === 'ping.reply')) return { id, passed: true };
      }
      return fail(id, 'verbundVpnFailed', { peer: tunnels.map((v) => v.peer).join(', ') });
    }
    case 'noStorm': {
      const sim = bootedSimulation(topology);
      // Broadcasts auslösen: jedes Endgerät fragt per ARP nach einer unbekannten Adresse.
      for (const d of topology.devices) if (d.type === 'pc' || d.type === 'notebook' || d.type === 'server') sim.ping(d.id, '255.255.255.254');
      sim.runUntil(BOOT_MS + 3000);
      const storming = sim.stormingDevices().map((sid) => topology.devices.find((d) => d.id === sid)?.name ?? sid);
      return storming.length ? fail(id, 'storm', { names: storming.join(', ') }) : { id, passed: true };
    }
    case 'seenAs': {
      const from = need(check.from);
      if (!from) return missing(check.from);
      const target = need(check.to);
      if (!target) return missing(check.to);
      const address = target.interfaces[0]?.ip;
      if (!address) return fail(id, 'noAddress', { name: target.name });
      const sim = bootedSimulation(topology);
      sim.ping(from.id, address);
      sim.runUntil(BOOT_MS + ACTION_MS);
      const arrived = sim.getPacketLog().filter((e) => e.to.device === target.id && e.frame.payload.kind === 'ipv4' && e.frame.payload.payload.kind === 'icmp' && e.frame.payload.payload.type === 'echoRequest');
      if (!arrived.length) return fail(id, 'pingFailedTo', { name: target.name });
      const seen = arrived[0]!.frame.payload.kind === 'ipv4' ? arrived[0]!.frame.payload.src : '';
      return seen === check.address ? { id, passed: true } : fail(id, 'seenAsOther', { name: from.name, seen, address: check.address });
    }
    case 'noDuplicateIp': {
      const sim = bootedSimulation(topology);
      const live = new Map<string, string>();
      for (const d of topology.devices) {
        const ip = d.dhcp ? sim.getDeviceState(d.id).address?.ip : undefined;
        if (ip) live.set(d.id, ip);
      }
      const keys = [...duplicateAddresses(topology, live)];
      if (!keys.length) return { id, passed: true };
      const names = [...new Set(keys.map((k) => topology.devices.find((d) => d.id === k.split('#')[0])?.name ?? k))];
      const ips = [...new Set(keys.map((k) => k.split('#')[1]))];
      return fail(id, 'duplicateIp', { names: names.join(', '), ips: ips.join(', ') });
    }
    case 'modemOnline': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      const modem = bootedSimulation(topology).getDeviceState(device.id).modem;
      return modem?.phase === 'online' ? { id, passed: true } : fail(id, 'modemOffline', { name: device.name });
    }
    case 'configSaved': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      if (!device.startupConfig) return fail(id, 'configNotSaved', { name: device.name });
      return configSaved(device) ? { id, passed: true } : fail(id, 'configChanged', { name: device.name });
    }
    case 'protected': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      const ok = check.measure === 'rackLocked'
        ? !!device.rack && !!topology.areas?.some((a) => a.id === device.rack && a.kind === 'rack' && a.locked)
        : !!device[check.measure];
      return ok ? { id, passed: true } : fail(id, 'notProtected', { name: device.name });
    }
    case 'poePowered': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      const state = poeReport(topology).devices.get(device.id);
      return state?.powered ? { id, passed: true } : fail(id, 'noPoe', { name: device.name });
    }
    case 'apJoined': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      if (device.type !== 'accesspoint' || device.wlan?.mode !== 'managed') return fail(id, 'apStandalone', { name: device.name });
      const sim = new Simulation(topology);
      sim.runUntil(BOOT_MS + ACTION_MS);
      const capwap = sim.getDeviceState(device.id).capwap;
      if (capwap?.phase === 'run' && capwap.connected) return { id, passed: true };
      return fail(id, capwap?.ip ? 'apNotJoined' : 'apNoAddress', { name: device.name });
    }
    case 'dot1x': {
      const host = need(check.device);
      if (!host) return missing(check.device);
      if (!host.dot1x) return fail(id, 'notSupplicant', { name: host.name });
      const cable = cablesOf(topology, host.id).find((c) => {
        const far = topology.devices.find((d) => d.id === otherEnd(c, host.id).device);
        return far && isSwitchType(far.type);
      });
      if (!cable) return fail(id, 'noSwitchPort', { name: host.name });
      const end = otherEnd(cable, host.id);
      const sw = topology.devices.find((d) => d.id === end.device)!;
      if (!sw.interfaces[end.iface]?.dot1x) return fail(id, 'portNotProtected', { name: host.name, switch: sw.name });
      const sim = new Simulation(topology);
      sim.runUntil(BOOT_MS + ACTION_MS);
      const session = sim.getDeviceState(sw.id).dot1x?.find((s) => s.port === end.iface && s.authorized);
      return session ? { id, passed: true } : fail(id, 'dot1xUnauthorized', { name: host.name, user: host.dot1x.user });
    }
    case 'directoryLogin': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      if (!device.directory) return fail(id, 'notDirectoryClient', { name: device.name });
      const sim = new Simulation(topology);
      sim.runUntil(BOOT_MS + ACTION_MS);
      const login = sim.getDeviceState(device.id).directory;
      if (!login || login.phase !== 'ok') return fail(id, 'directoryNotLoggedIn', { name: device.name, user: device.directory.user });
      if (check.method && login.method !== check.method) return fail(id, 'directoryWrongMethod', { name: device.name, method: check.method.toUpperCase() });
      if (check.user && login.user !== check.user) return fail(id, 'directoryWrongUser', { name: device.name, user: check.user });
      return { id, passed: true };
    }
    case 'lldpNeighbor': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      if (!device.lldp) return fail(id, 'lldpOff', { name: device.name });
      const neighbor = need(check.neighbor);
      if (!neighbor) return missing(check.neighbor);
      const sim = new Simulation(topology);
      sim.runUntil(BOOT_MS + ACTION_MS);
      const seen = sim.getDeviceState(device.id).lldp?.some((n) => n.system === neighbor.name);
      return seen ? { id, passed: true } : fail(id, 'lldpNotSeen', { name: device.name, neighbor: neighbor.name });
    }
    case 'topologyMatches': {
      const sim = bootedSimulation(topology);
      sim.runUntil(BOOT_MS + ACTION_MS);
      const map = lldpMap(topology, (did) => sim.getDeviceState(did).lldp ?? []);
      if (map.matches) return { id, passed: true };
      const gap = map.missing[0] ?? map.extra[0];
      const nameOf = (did?: string) => topology.devices.find((d) => d.id === did)?.name ?? '?';
      return fail(id, 'topologyGap', { count: map.missing.length + map.extra.length, a: nameOf(gap?.a), b: nameOf(gap?.b) });
    }
    case 'ssidVlan': {
      const profile = topology.devices.flatMap((d) => d.wlc?.profiles ?? []).find((p) => p.ssid === check.ssid);
      if (!profile) return fail(id, 'ssidUnknown', { ssid: check.ssid });
      return profile.vlan === check.vlan ? { id, passed: true } : fail(id, 'ssidWrongVlan', { ssid: check.ssid, vlan: profile.vlan });
    }
    case 'wlanSecurity': {
      const profile = topology.devices.flatMap((d) => d.wlc?.profiles ?? []).find((p) => p.ssid === check.ssid);
      const standalone = topology.devices.find((d) => d.type === 'accesspoint' && d.wlan?.mode !== 'managed' && d.wlan?.ssid === check.ssid)?.wlan;
      const net = profile ?? standalone;
      if (!net) return fail(id, 'ssidUnknown', { ssid: check.ssid });
      const mode = wlanSecurity(net);
      return mode === check.security ? { id, passed: true } : fail(id, 'wlanWrongSecurity', { ssid: check.ssid, security: mode });
    }
    case 'wlanJoined': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      if (!device.wifi) return fail(id, 'notWifiClient', { name: device.name });
      if (device.wifi.ssid !== check.ssid) return fail(id, 'wlanWrongSsid', { name: device.name, ssid: device.wifi.ssid });
      const cable = cablesOf(topology, device.id).find((c) => mediumOf(c) === 'wireless');
      const up = cable ? linkStatus(topology, cable).up : false;
      return up ? { id, passed: true } : fail(id, 'wlanNotJoined', { name: device.name, ssid: check.ssid });
    }
    case 'mirror': {
      const sw = need(check.device);
      if (!sw) return missing(check.device);
      if (!isSwitchType(sw.type)) return fail(id, 'notASwitch', { name: sw.name });
      const source = need(check.source);
      if (!source) return missing(check.source);
      const analyzer = need(check.analyzer);
      if (!analyzer) return missing(check.analyzer);
      if (!sw.monitors?.some((m) => m.source !== undefined && m.destination !== undefined)) return fail(id, 'noMirror', { name: sw.name });
      // Verkehr erzeugen, den der Analyse-Rechner normalerweise nicht sähe: ein drittes Gerät mit fester
      // IPv4 anpingen lassen (nicht den Analyse-Rechner selbst). Der Unicast wird nur per SPAN sichtbar.
      const target = topology.devices.find((d) => d.id !== source.id && d.id !== analyzer.id && !!staticIpv4(d));
      if (!target) return fail(id, 'mirrorNoTarget', { name: source.name });
      const sim = bootedSimulation(topology);
      sim.ping(source.id, staticIpv4(target)!);
      sim.runUntil(BOOT_MS + ACTION_MS);
      const srcMac = source.interfaces[0]?.mac;
      const dstMac = target.interfaces[0]?.mac;
      const seen = sim.getPacketLog().some((e) => e.to.device === analyzer.id && e.frame.src === srcMac && e.frame.dst === dstMac);
      return seen ? { id, passed: true } : fail(id, 'mirrorNotSeen', { name: analyzer.name, source: source.name });
    }
    case 'slaOk': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      if (!isRouterLike(device.type)) return fail(id, 'notARouter', { name: device.name });
      const targetDevice = need(check.target);
      if (!targetDevice) return missing(check.target);
      const address = staticIpv4(targetDevice);
      if (!address) return fail(id, 'noAddress', { name: targetDevice.name });
      if (!device.slaProbes?.some((p) => p.target === address)) return fail(id, 'noSlaProbe', { name: device.name, target: targetDevice.name });
      const sim = new Simulation(topology);
      sim.runUntil(BOOT_MS + ACTION_MS);
      const probe = sim.getDeviceState(device.id).sla?.find((p) => p.target === address);
      return probe?.up ? { id, passed: true } : fail(id, 'slaDown', { name: device.name, target: targetDevice.name });
    }
    case 'telemetrySubscribed': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      if (!isRouterLike(device.type)) return fail(id, 'notARouter', { name: device.name });
      const collector = need(check.collector);
      if (!collector) return missing(check.collector);
      if (!device.telemetry) return fail(id, 'noTelemetry', { name: device.name });
      if (!collector.telemetryCollector) return fail(id, 'notACollector', { name: collector.name });
      const sim = new Simulation(topology);
      sim.runUntil(BOOT_MS + ACTION_MS);
      const state = sim.getDeviceState(collector.id).telemetryCollector;
      return state?.targets.some((entry) => entry.target === device.name) ? { id, passed: true } : fail(id, 'noTelemetryAt', { name: device.name, collector: collector.name });
    }
    case 'netconfEnabled': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      if (!isRouterLike(device.type)) return fail(id, 'notARouter', { name: device.name });
      return device.netconf || device.restconf ? { id, passed: true } : fail(id, 'noMgmtApi', { name: device.name });
    }
    case 'call': {
      const from = need(check.from);
      if (!from) return missing(check.from);
      if (from.type !== 'ipphone') return fail(id, 'notAPhone', { name: from.name });
      const sim = bootedSimulation(topology);
      const target = need(check.to);
      const address = (d: Device) => staticIpv4(d) ?? sim.getDeviceState(d.id).address?.ip;
      const dial = target ? (target.voip?.number && from.voip?.server && target.voip.server ? target.voip.number : address(target)) : check.to;
      if (!dial) return fail(id, 'noAddress', { name: check.to });
      if (check.loadFrom && check.loadTo && check.loadKbps) {
        const source = need(check.loadFrom);
        if (!source) return missing(check.loadFrom);
        const sink = need(check.loadTo);
        const sinkIp = sink ? address(sink) : check.loadTo;
        if (sinkIp) sim.iperf(source.id, sinkIp, check.loadKbps, 10);
      }
      sim.call(from.id, dial, 5);
      const end = sim.now + 9000;
      while (sim.now < end && sim.runUntil(end) > 0);
      const call = sim.getDeviceState(from.id).voip?.call;
      if (!call || call.stats.received === 0) return fail(id, 'callFailed', { from: from.name, to: check.to, reason: call?.reason ? `(${call.reason})` : '' });
      const maxLoss = check.maxLoss ?? 5;
      // Mit Mindest-MOS zuerst den MOS melden: Der Hinweis auf den Codec passt dann besser als «QoS».
      if (check.minMos !== undefined && (call.stats.mos ?? 1) < check.minMos) return fail(id, 'callMos', { mos: (call.stats.mos ?? 1).toFixed(2), min: check.minMos.toFixed(1), codec: CODECS[call.stats.codec].label, loss: call.stats.loss });
      if (call.stats.loss > maxLoss) return fail(id, 'callQuality', { loss: call.stats.loss, max: maxLoss, jitter: call.stats.jitter, delay: call.stats.delay });
      return { id, passed: true };
    }
    case 'dial': {
      const from = need(check.from);
      if (!from) return missing(check.from);
      if (from.type !== 'ipphone') return fail(id, 'notAPhone', { name: from.name });
      for (const n of [...(check.away ?? []), ...(check.busy ?? [])]) if (!need(n)) return missing(n);
      // Abwesende Telefone nehmen nicht ab, besetzte weisen ab (nur für diese Prüfung).
      const away = new Set((check.away ?? []).map((n) => need(n)!.id));
      const busy = new Set((check.busy ?? []).map((n) => need(n)!.id));
      const changed: Topology = {
        ...topology,
        devices: topology.devices.map((d) => (d.voip && (away.has(d.id) || busy.has(d.id)) ? { ...d, voip: { ...d.voip, ...(away.has(d.id) ? { autoAnswer: false as const } : {}), ...(busy.has(d.id) ? { dnd: true as const } : {}) } } : d)),
      };
      const sim = bootedSimulation(changed);
      sim.call(from.id, check.number, 4);
      // Höchstens 60 s (Klingeldauer mal Umleitungen), früher fertig, wenn der Anruf vorbei ist.
      const end = sim.now + 60_000;
      while (sim.now < end) {
        sim.runUntil(Math.min(end, sim.now + 1000));
        const phase = sim.getDeviceState(from.id).voip?.call?.phase;
        if (phase === 'ended' || phase === 'failed') break;
      }
      const call = sim.getDeviceState(from.id).voip?.call;
      const reason = call?.reason ?? '';
      const answeredBy = topology.devices.find((d) => d.id !== from.id && d.type === 'ipphone' && (() => {
        const c = sim.getDeviceState(d.id).voip?.call;
        return !!c && c.incoming && c.stats.received > 0;
      })());
      const voicemail = topology.devices.some((d) => d.sipServer && (sim.getDeviceState(d.id).voicemails ?? []).some((m) => m.from === (from.voip?.number ?? '')));
      // «outside»: Die Anlage schickt den Anruf zum SIP-Trunk (ohne Trunk 503, mit Trunk nimmt ein Telefon draussen ab).
      // Abgenommen, aber beim Anrufer kommt nichts an: einseitiger Ton (z.B. SIP-ALG, NAT).
      if (answeredBy && answeredBy.name === need(check.expect.trim())?.name && (call?.stats.received ?? 0) === 0) return fail(id, 'dialOneWay', { from: from.name, number: check.number, peer: answeredBy.name });
      const got = answeredBy ? answeredBy.name : voicemail ? 'voicemail' : reason === '403' ? 'blocked' : reason === '503' ? 'outside' : reason ? `(${reason})` : '–';
      const want = check.expect.trim();
      const target = want === 'voicemail' || want === 'blocked' || want === 'outside' ? want : need(want)?.name;
      if (!target) return missing(want);
      return got === target ? { id, passed: true } : fail(id, 'dialWrong', { from: from.name, number: check.number, expect: target, got });
    }
    case 'groupLeases': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      const sim = new Simulation(topology);
      sim.runUntil(BOOT_MS + (device.groupSize ?? 0) * 25);
      const members = sim.getDeviceState(device.id).group ?? [];
      const withIp = members.filter((m) => m.ip).length;
      const min = check.min ?? members.length;
      return members.length > 0 && withIp >= min ? { id, passed: true } : fail(id, 'groupWithoutLease', { name: device.name, count: withIp, total: members.length });
    }
    case 'failover': {
      const from = need(check.from);
      if (!from) return missing(check.from);
      const target = need(check.to);
      if (!target) return missing(check.to);
      const a = need(check.a);
      const b = need(check.b);
      if (!a) return missing(check.a);
      if (!b) return missing(check.b);
      const address = staticIpv4(target);
      if (!address && !check.url) return fail(id, 'noAddress', { name: target.name });
      const sim = new Simulation(topology);
      sim.runUntil(BOOT_MS);
      // Erreichbar? Ping: die erste Antwort innerhalb von 1,5 s; Webseite: Status 200.
      const reaches = (at: number): boolean => {
        if (check.url) {
          sim.browse(from.id, check.url);
          sim.runUntil(at + 6000);
          const browser = sim.getDeviceState(from.id).browser;
          return browser?.status === 'done' && browser.response?.status === 200;
        }
        const before = sim.getDeviceState(from.id).console.length;
        sim.ping(from.id, address!);
        sim.runUntil(at + 1500);
        return sim.getDeviceState(from.id).console.slice(before).some((l) => l.code === 'ping.reply');
      };
      if (!reaches(BOOT_MS)) return fail(id, 'failoverBefore', { from: from.name, to: target.name });
      sim.interrupt(from.id);
      const cut = Math.max(sim.now, BOOT_MS + 6000);
      sim.runUntil(cut);
      const cables = cablesOf(topology, a.id).filter((c) => otherEnd(c, a.id).device === b.id);
      if (!cables.length) return fail(id, 'notConnected', { a: a.name, b: b.name });
      const ids = new Set(cables.map((c) => c.id));
      sim.updateTopology({ ...topology, cables: topology.cables.filter((c) => !ids.has(c.id)) });
      const within = check.within ?? 5000;
      sim.runUntil(cut + within);
      return reaches(cut + within) ? { id, passed: true } : fail(id, 'failoverAfter', { from: from.name, to: target.name, a: a.name, b: b.name, seconds: within / 1000 });
    }
    case 'rstp': {
      for (const name of check.devices) {
        const device = need(name);
        if (!device) return missing(name);
        if (!device.stp || device.stpMode !== 'rstp') return fail(id, 'notRstp', { name: device.name });
      }
      return { id, passed: true };
    }
    case 'restored': {
      const from = check.from === undefined ? undefined : need(check.from);
      if (check.from !== undefined && !from) return missing(check.from);
      const sim = readOnlyBoot(topology);
      const targets: { name: string; ip: string }[] = [];
      for (const name of check.devices) {
        const device = need(name);
        if (!device) return missing(name);
        if (!cablesOf(topology, device.id).length) return fail(id, 'notCabled', { name: device.name });
        const ip = staticIpv4(device) ?? sim.getDeviceState(device.id).address?.ip;
        // Ein Switch oder Access Point ohne eigene Adresse arbeitet trotzdem: verkabelt genügt.
        if (!ip && (isSwitchType(device.type) || device.type === 'accesspoint')) continue;
        if (!ip) return fail(id, 'noAddress', { name: device.name });
        targets.push({ name: device.name, ip });
      }
      if (from) {
        for (const target of targets) {
          if (from.name === target.name) continue;
          const probe = bootedSimulation(topology);
          probe.ping(from.id, target.ip);
          probe.runUntil(BOOT_MS + ACTION_MS);
          if (!probe.getDeviceState(from.id).console.some((l) => l.code === 'ping.reply')) return fail(id, 'pingFailed', { from: from.name, to: target.name, detail: '' });
        }
      }
      return { id, passed: true };
    }
    case 'vrrp': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      if (!device.vrrp?.some((g) => g.ip === check.ip)) return fail(id, 'noVrrp', { name: device.name, ip: check.ip });
      const sim = new Simulation(topology);
      sim.runUntil(BOOT_MS);
      const state = sim.getDeviceState(device.id).vrrp?.find((g) => g.ip === check.ip)?.state ?? 'init';
      const wanted = check.state ?? 'master';
      return state === wanted ? { id, passed: true } : fail(id, 'vrrpState', { name: device.name, ip: check.ip, state, wanted });
    }
    case 'ecmp': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      const [netText = '', prefixText = ''] = check.network.split('/');
      const network = parseIp(netText);
      const prefix = parseMask(prefixText);
      if (network === null || prefix === null) return fail(id, 'noRoute', { name: device.name, network: check.network });
      const sim = new Simulation(topology);
      sim.runUntil(CONVERGE_MS);
      const count = sim.getRoutes(device.id).filter((r) => r.network === networkOf(network, prefix) && r.prefix === prefix && r.via !== null).length;
      const min = check.min ?? 2;
      return count >= min ? { id, passed: true } : fail(id, 'noEcmp', { name: device.name, network: check.network, count, min });
    }
    case 'lag': {
      const a = need(check.a);
      if (!a) return missing(check.a);
      const b = need(check.b);
      if (!b) return missing(check.b);
      const sim = new Simulation(topology);
      sim.runUntil(BOOT_MS);
      const min = check.min ?? 2;
      // Gebündelte Ports von `self`, deren Kabel zu `other` führen.
      const bundled = (self: Device, other: Device) => {
        const toOther = new Set(cablesOf(topology, self.id).flatMap((c) => (otherEnd(c, self.id).device === other.id ? [c.a.device === self.id ? c.a.iface : c.b.iface] : [])));
        const channels = sim.getDeviceState(self.id).channels ?? [];
        return Math.max(0, ...channels.map((ch) => ch.ports.filter((p) => p.status === 'bundled' && toOther.has(p.port)).length));
      };
      for (const [self, other] of [
        [a, b],
        [b, a],
      ] as const) {
        const count = bundled(self, other);
        if (count < min) return fail(id, 'noLag', { name: self.name, other: other.name, count, min });
      }
      return { id, passed: true };
    }
    case 'vxlan': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      const vx = device.vxlan;
      if (!vx || vx.source === undefined) return fail(id, 'noVtepSource', { name: device.name });
      const vni = vx.vnis.find((v) => v.vni === check.vni);
      if (!vni || vni.vlan === undefined || (check.vlan !== undefined && vni.vlan !== check.vlan)) return fail(id, 'noVni', { name: device.name, vni: check.vni, vlan: check.vlan ?? '?' });
      if (check.peer !== undefined && !vni.peers.includes(check.peer)) return fail(id, 'noVniPeer', { name: device.name, vni: check.vni, peer: check.peer });
      return { id, passed: true };
    }
    case 'balanced': {
      const from = need(check.from);
      if (!from) return missing(check.from);
      const lb = need(check.to);
      if (!lb) return missing(check.to);
      const address = staticIpv4(lb);
      if (!lb.loadBalancer || !address) return fail(id, 'noLoadBalancer', { name: lb.name });
      const sim = new Simulation(topology);
      sim.runUntil(BOOT_MS);
      const min = check.min ?? 2;
      const rounds = Math.max(min, lb.loadBalancer.backends.length) + 1;
      for (let i = 0; i < rounds; i++) {
        sim.browse(from.id, `http://${address}:${lb.loadBalancer.port}/`);
        sim.runUntil(BOOT_MS + (i + 1) * 2000);
      }
      const used = sim.getDeviceState(lb.id).loadBalancer?.backends.filter((b) => b.total > 0).length ?? 0;
      return used >= min ? { id, passed: true } : fail(id, 'notBalanced', { name: lb.name, count: used, min });
    }
    case 'budget': {
      const total = costOf(topology).total;
      return total <= check.max ? { id, passed: true } : fail(id, 'overBudget', { total, max: check.max });
    }
    case 'linkUp': {
      const a = need(check.a);
      const b = need(check.b);
      if (!a) return missing(check.a);
      if (!b) return missing(check.b);
      const cable = cablesOf(topology, a.id).find((c) => otherEnd(c, a.id).device === b.id);
      if (!cable) return fail(id, 'notConnected', { a: a.name, b: b.name });
      if (check.medium && mediumOf(cable) !== check.medium) return fail(id, 'wrongMedium', { a: a.name, b: b.name, medium: check.medium });
      const status = linkStatus(topology, cable);
      return status.up ? { id, passed: true } : fail(id, 'linkDown', { a: a.name, b: b.name, reason: status.reason ?? '' });
    }
    case 'hostVlan': {
      const host = need(check.device);
      if (!host) return missing(check.device);
      const cable = cablesOf(topology, host.id).find((c) => {
        const far = topology.devices.find((d) => d.id === otherEnd(c, host.id).device);
        return far && isSwitchType(far.type);
      });
      if (!cable) return fail(id, 'noSwitchPort', { name: host.name });
      const end = otherEnd(cable, host.id);
      const sw = topology.devices.find((d) => d.id === end.device)!;
      const port = sw.interfaces[end.iface];
      const vlan = port?.vlan ?? 1;
      if (port?.trunk) return fail(id, 'hostOnTrunk', { name: host.name, switch: sw.name });
      if (vlan !== check.vlan || !vlanExists(sw, vlan)) return fail(id, 'wrongHostVlan', { name: host.name, vlan: check.vlan, actual: vlanExists(sw, vlan) ? vlan : '–' });
      return { id, passed: true };
    }
    case 'trunk': {
      const a = need(check.a);
      const b = need(check.b);
      if (!a) return missing(check.a);
      if (!b) return missing(check.b);
      const cables = cablesOf(topology, a.id).filter((c) => otherEnd(c, a.id).device === b.id);
      if (!cables.length) return fail(id, 'notConnected', { a: a.name, b: b.name });
      const carries = (d: Device, iface: number, vlan: number) => {
        const port = d.interfaces[iface];
        if (isSwitchType(d.type)) return !!port?.trunk && (!port.allowedVlans || port.allowedVlans.includes(vlan)) && vlanExists(d, vlan);
        // Router (Router-on-a-Stick): Subinterface mit diesem VLAN am Anschluss.
        return !!d.subinterfaces?.some((s) => s.parent === iface && s.vlan === vlan);
      };
      const ok = cables.some((c) => {
        const ea = c.a.device === a.id ? c.a : c.b;
        const eb = c.a.device === a.id ? c.b : c.a;
        const vlans = check.vlans ?? [];
        const trunkA = isSwitchType(a.type) ? !!a.interfaces[ea.iface]?.trunk : true;
        const trunkB = isSwitchType(b.type) ? !!b.interfaces[eb.iface]?.trunk : true;
        return trunkA && trunkB && vlans.every((v) => carries(a, ea.iface, v) && carries(b, eb.iface, v));
      });
      return ok ? { id, passed: true } : fail(id, 'noTrunk', { a: a.name, b: b.name, vlans: (check.vlans ?? []).join(', ') || '–' });
    }
    case 'vlanDocumented': {
      return vlanColor(topology, check.vlan) ? { id, passed: true } : fail(id, 'vlanUndocumented', { vlan: check.vlan });
    }
    case 'device': {
      // Teilpunkte: Anteil der vorhandenen Geräte mit richtigem Typ.
      let ok = 0;
      let first: GoalResult | null = null;
      for (const name of check.names) {
        const device = need(name);
        if (!device) first ??= missing(name);
        else if (check.deviceType && device.type !== check.deviceType) first ??= fail(id, 'wrongDeviceType', { name: device.name, expected: check.deviceType });
        else ok++;
      }
      if (!first) return { id, passed: true };
      return ok > 0 ? { ...first, fraction: ok / check.names.length } : first;
    }
    case 'address': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      if (check.address.includes(':')) return addressCheck6(topology, id, device, check.address, check.origin ?? 'manual');
      const wanted = parseCidr(check.address);
      if (!wanted) return fail(id, 'noAddress', { name: device.name });
      const has = device.interfaces.some((i) => {
        const ip = i.ip ? parseIp(i.ip) : null;
        const prefix = i.mask ? parseMask(i.mask) : null;
        return ip === wanted.ip && prefix === wanted.prefix;
      });
      return has ? { id, passed: true } : fail(id, 'addressMissing', { name: device.name, address: `${formatIp(wanted.ip)}/${wanted.prefix}` });
    }
    case 'dhcpServer': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      const s = device.dhcpServer;
      if (!s) return fail(id, 'noDhcpServer', { name: device.name });
      const range = `${check.start} – ${check.end}`;
      if (!sameIp(s.start, check.start) || !sameIp(s.end, check.end)) return fail(id, 'wrongDhcpRange', { name: device.name, actual: `${s.start} – ${s.end}`, expected: range });
      if (check.gateway && !gatewayMatches(topology, device, s.gateway, check.gateway)) return fail(id, 'wrongDhcpOption', { name: device.name, option: 'Gateway', expected: check.gateway });
      if (check.dns && !sameIp(s.dns, check.dns)) return fail(id, 'wrongDhcpOption', { name: device.name, option: 'DNS', expected: check.dns });
      return { id, passed: true };
    }
    case 'dnsRecord': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      if (!device.dnsServer) return fail(id, 'noDnsServer', { name: device.name });
      const name = check.name.trim().toLowerCase().replace(/\.$/, '');
      const found = device.dnsServer.records.some((r) => r.type === 'A' && r.name === name && sameIp(r.value, check.value));
      return found ? { id, passed: true } : fail(id, 'dnsRecordMissing', { name: device.name, record: `${name} → ${check.value}` });
    }
    case 'portForward': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      const found = (device.portForwards ?? []).some((f) => f.protocol === 'tcp' && f.port === check.port && sameIp(f.to, check.to));
      return found ? { id, passed: true } : fail(id, 'portForwardMissing', { name: device.name, port: check.port, to: check.to });
    }
    case 'defaultRoute': {
      const device = need(check.device);
      if (!device) return missing(check.device);
      const found = (device.routes ?? []).some((r) => sameIp(r.network, '0.0.0.0') && sameIp(r.mask, '0.0.0.0') && sameIp(r.gateway, check.gateway));
      return found ? { id, passed: true } : fail(id, 'defaultRouteMissing', { name: device.name, gateway: check.gateway });
    }
    case 'area': {
      const wanted = check.title.trim().toLowerCase();
      const areas = (topology.areas ?? []).filter((a) => a.kind !== 'rack' && a.title.toLowerCase().includes(wanted));
      if (areas.length === 0) return fail(id, 'areaMissing', { title: check.title });
      const net = check.network ? parseCidr(check.network) : null;
      // Teile: Farbe und Netz (der Titel findet den Bereich). Bester Bereich zählt; fehlt einer
      // der beiden Teile, gibt es die Hälfte (bei Zielen mit mehreren Punkten).
      const parts = (check.color ? 1 : 0) + (net ? 1 : 0);
      const score = (a: (typeof areas)[number]) => {
        let n = 0;
        if (check.color && a.color === check.color) n++;
        if (net) {
          const actual = a.network ? parseCidr(a.network) : null;
          if (actual !== null && actual.prefix === net.prefix && networkOf(actual.ip, actual.prefix) === networkOf(net.ip, net.prefix)) n++;
        }
        return n;
      };
      const best = Math.max(...areas.map(score));
      if (best === parts) return { id, passed: true };
      const r = fail(id, 'areaIncomplete', { title: check.title, color: check.color ?? '–', network: check.network ?? '–' });
      return best > 0 ? { ...r, fraction: best / parts } : r;
    }
    case 'pings': {
      const results = check.pairs.map(([from, to], i) => evaluateGoal(topology, { id: `${id}.${i}`, text: '', check: { type: 'ping', from, to } }));
      const ok = results.filter((r) => r.passed).length;
      if (ok === results.length) return { id, passed: true };
      const firstFail = results.find((r) => !r.passed)!;
      const reason = { code: 'pingsPartial', params: { ok, total: results.length, first: firstFail.reason ? `${check.pairs[results.indexOf(firstFail)]!.join(' → ')}` : '' } };
      return { id, passed: false, reason, ...(ok > 0 ? { fraction: ok / results.length } : {}) };
    }
    case 'areaNote': {
      const wanted = check.title.trim().toLowerCase();
      const areas = (topology.areas ?? []).filter((a) => a.kind !== 'rack' && a.title.toLowerCase().includes(wanted));
      if (areas.length === 0) return fail(id, 'areaMissing', { title: check.title });
      // Bester Bereich zählt (falls mehrere passen).
      let best = 0;
      let missingValues: string[] = check.values;
      for (const area of areas) {
        const text = normalizeText(area.note ?? '');
        const absent = check.values.filter((v) => !containsValue(text, v));
        if (check.values.length - absent.length > best || absent.length < missingValues.length) {
          best = check.values.length - absent.length;
          missingValues = absent;
        }
      }
      if (missingValues.length === 0) return { id, passed: true };
      const r = fail(id, 'noteIncomplete', { title: check.title, missing: missingValues.join(', ') });
      return best > 0 ? { ...r, fraction: best / check.values.length } : r;
    }
    case 'answer': {
      const given = answers[id];
      if (!check.accept?.length) return fail(id, 'answerUnchecked');
      if (!given?.trim()) return fail(id, 'answerMissing');
      return check.accept.some((a) => answerMatches(given, a)) ? { id, passed: true } : fail(id, 'answerWrong', { answer: given.trim() });
    }
    case 'manual':
      return { id, passed: false, manual: true, reason: { code: 'manual' } };
  }
}

/**
 * Lernziel «Adresse» für IPv6: fest eingetragen (Anschlüsse, VLAN-Interfaces, Endgerät) oder in der
 * Simulation per SLAAC bzw. DHCPv6 bezogen, dann im Präfix der verlangten Adresse.
 */
function addressCheck6(topology: Topology, id: string, device: Device, text: string, origin: AddressCheckOrigin): GoalResult {
  const wanted = parseCidr6(text);
  if (!wanted) return fail(id, 'noAddress', { name: device.name });
  const shown = formatCidr6(wanted.address, wanted.prefix);
  if (origin === 'manual') {
    const fixed = [...device.interfaces.map((i) => i.ipv6), ...(device.svis ?? []).map((v) => v.ipv6)];
    const has = fixed.some((value) => {
      const actual = value ? parseCidr6(value) : null;
      return actual !== null && actual.address === wanted.address && actual.prefix === wanted.prefix;
    });
    return has ? { id, passed: true } : fail(id, 'addressMissing', { name: device.name, address: shown });
  }
  const net = networkOf6(wanted.address, wanted.prefix);
  const learned = readOnlyBoot(topology)
    .getDeviceState(device.id)
    .ipv6?.addresses.some((a) => {
      const address = parseIp6(a.address);
      return a.origin === origin && address !== null && networkOf6(address, wanted.prefix) === net;
    });
  return learned ? { id, passed: true } : fail(id, 'addressNotLearned', { name: device.name, network: formatCidr6(net, wanted.prefix), origin: origin === 'slaac' ? 'SLAAC' : 'DHCPv6' });
}

export function evaluateTasks(topology: Topology, tasks: TaskSet, liveLog: readonly PacketLogEntry[] = []): GoalResult[] {
  return tasks.goals.map((goal) => evaluateGoal(topology, goal, liveLog, tasks.answers));
}

// --- Einlesen -----------------------------------------------------------------

/** Liest den `tasks`-Block einer Datei; wirft bei Fehlern den betroffenen Pfad. */
export function readTasks(value: unknown, invalid: (path: string) => never, readTopology?: (raw: unknown, path: string) => Topology): TaskSet {
  const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
  const str = (v: unknown, path: string) => (typeof v === 'string' ? v : invalid(path));
  const optStr = (v: unknown, path: string) => (v === undefined ? undefined : str(v, path));
  const names = (v: unknown, path: string) =>
    Array.isArray(v) && v.length > 0 ? v.map((n, i) => str(n, `${path}[${i}]`)) : invalid(path);
  const optNum = (v: unknown, path: string) =>
    v === undefined ? undefined : typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : invalid(path);

  if (!isObject(value)) invalid('tasks');
  const t = value as Record<string, unknown>;
  const goals = Array.isArray(t.goals) ? t.goals : invalid('tasks.goals');
  const answers = t.answers === undefined ? undefined : isObject(t.answers) ? t.answers : invalid('tasks.answers');
  if (answers && Object.keys(answers).length > 500) invalid('tasks.answers');
  const readGoals = (list: unknown[], base: string): Goal[] => {
  const ids = new Set<string>();
  return list.map((raw, i): Goal => {
      const p = `${base}[${i}]`;
      if (!isObject(raw)) invalid(p);
      const g = raw as Record<string, unknown>;
      const id = str(g.id, `${p}.id`);
      if (ids.has(id)) invalid(`${p}.id`);
      ids.add(id);
      if (!isObject(g.check)) invalid(`${p}.check`);
      const c = g.check as Record<string, unknown>;
      const cp = `${p}.check`;
      const type = c.type;
      let check: Check;
      switch (type) {
        case 'deviceCount': {
          const deviceType = c.deviceType;
          if (deviceType !== undefined && !(DEVICE_TYPES as readonly unknown[]).includes(deviceType)) invalid(`${cp}.deviceType`);
          const min = optNum(c.min, `${cp}.min`);
          const max = optNum(c.max, `${cp}.max`);
          check = { type, ...(deviceType ? { deviceType: deviceType as DeviceType } : {}), ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) };
          break;
        }
        case 'connected':
          check = { type, a: str(c.a, `${cp}.a`), b: str(c.b, `${cp}.b`) };
          break;
        case 'inNetwork':
          check = { type, device: str(c.device, `${cp}.device`), network: str(c.network, `${cp}.network`) };
          break;
        case 'sameNetwork':
        case 'differentNetworks':
          check = { type, devices: names(c.devices, `${cp}.devices`) };
          break;
        case 'gateway': {
          const gateway = optStr(c.gateway, `${cp}.gateway`);
          check = { type, device: str(c.device, `${cp}.device`), ...(gateway ? { gateway } : {}) };
          break;
        }
        case 'cable': {
          const length = optNum(c.length, `${cp}.length`);
          const loss = optNum(c.loss, `${cp}.loss`);
          check = { type, a: str(c.a, `${cp}.a`), b: str(c.b, `${cp}.b`), ...(length !== undefined ? { length } : {}), ...(loss !== undefined ? { loss } : {}) };
          break;
        }
        case 'ping':
        case 'noPing':
        case 'faultFixed':
          check = { type, from: str(c.from, `${cp}.from`), to: str(c.to, `${cp}.to`) };
          break;
        case 'http': {
          const status = optNum(c.status, `${cp}.status`);
          check = { type, from: str(c.from, `${cp}.from`), url: str(c.url, `${cp}.url`), ...(status !== undefined ? { status } : {}) };
          break;
        }
        case 'shareMounted': {
          const protocol = optStr(c.protocol, `${cp}.protocol`);
          if (protocol !== undefined && protocol !== 'smb' && protocol !== 'nfs') invalid(`${cp}.protocol`);
          check = { type, from: str(c.from, `${cp}.from`), to: str(c.to, `${cp}.to`), share: str(c.share, `${cp}.share`), ...(protocol ? { protocol } : {}) };
          break;
        }
        case 'secureDns': {
          const protocol = optStr(c.protocol, `${cp}.protocol`);
          if (protocol !== undefined && protocol !== 'doh' && protocol !== 'dot') invalid(`${cp}.protocol`);
          check = { type, from: str(c.from, `${cp}.from`), server: str(c.server, `${cp}.server`), name: str(c.name, `${cp}.name`), ...(protocol ? { protocol } : {}) };
          break;
        }
        case 'certIssued':
          check = { type, ca: str(c.ca, `${cp}.ca`), subject: str(c.subject, `${cp}.subject`) };
          break;
        case 'dhcpLease': {
          const ip = optStr(c.ip, `${cp}.ip`);
          const dns = optStr(c.dns, `${cp}.dns`);
          check = { type, device: str(c.device, `${cp}.device`), ...(ip ? { ip } : {}), ...(dns ? { dns } : {}) };
          break;
        }
        case 'resist':
        case 'logged':
          if (!(ATTACK_KINDS as readonly unknown[]).includes(c.attack)) invalid(`${cp}.attack`);
          check = { type, attack: c.attack as AttackKind };
          break;
        case 'port': {
          const state = c.state;
          if (state !== undefined && !(PORT_CHECK_STATES as readonly unknown[]).includes(state)) invalid(`${cp}.state`);
          const port = optNum(c.port, `${cp}.port`);
          if (port === undefined || !Number.isInteger(port) || port < 1 || port > 65535) invalid(`${cp}.port`);
          check = { type, from: str(c.from, `${cp}.from`), to: str(c.to, `${cp}.to`), port: port!, ...(state !== undefined ? { state: state as PortCheckState } : {}) };
          break;
        }
        case 'mail':
        case 'btFile':
        case 'btPrint':
        case 'bleRead':
          check = { type, from: str(c.from, `${cp}.from`), to: str(c.to, `${cp}.to`) };
          break;
        case 'btPiconet': {
          const min = optNum(c.min, `${cp}.min`);
          check = { type, device: str(c.device, `${cp}.device`), ...(min !== undefined ? { min } : {}) };
          break;
        }
        case 'meshReach': {
          const max = optNum(c.max, `${cp}.max`);
          check = { type, device: str(c.device, `${cp}.device`), ...(max !== undefined ? { max } : {}) };
          break;
        }
        case 'packetSeen': {
          const from = optStr(c.from, `${cp}.from`);
          const to = optStr(c.to, `${cp}.to`);
          check = { type, protocol: str(c.protocol, `${cp}.protocol`), ...(from ? { from } : {}), ...(to ? { to } : {}) };
          break;
        }
        case 'routeLearned': {
          const protocol = c.protocol;
          if (protocol !== undefined && protocol !== 'ospf' && protocol !== 'rip' && protocol !== 'bgp') invalid(`${cp}.protocol`);
          check = { type, device: str(c.device, `${cp}.device`), network: str(c.network, `${cp}.network`), ...(protocol ? { protocol: protocol as 'ospf' | 'rip' | 'bgp' } : {}) };
          break;
        }
        case 'neighbors': {
          if (c.protocol !== 'ospf' && c.protocol !== 'bgp') invalid(`${cp}.protocol`);
          const min = optNum(c.min, `${cp}.min`);
          check = { type, device: str(c.device, `${cp}.device`), protocol: c.protocol as 'ospf' | 'bgp', ...(min !== undefined ? { min } : {}) };
          break;
        }
        case 'noStorm':
        case 'noDuplicateIp':
        case 'topologyMatches':
          check = { type };
          break;
        case 'seenAs':
          check = { type, from: str(c.from, `${cp}.from`), to: str(c.to, `${cp}.to`), address: str(c.address, `${cp}.address`) };
          break;
        case 'call': {
          const optNumber = (v: unknown, path: string, max: number) => (v === undefined ? undefined : typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : invalid(path));
          const loadKbps = optNumber(c.loadKbps, `${cp}.loadKbps`, 100_000);
          const maxLoss = optNumber(c.maxLoss, `${cp}.maxLoss`, 100);
          const minMos = optNumber(c.minMos, `${cp}.minMos`, 4.5);
          check = {
            type,
            from: str(c.from, `${cp}.from`),
            to: str(c.to, `${cp}.to`),
            ...(c.loadFrom !== undefined ? { loadFrom: str(c.loadFrom, `${cp}.loadFrom`) } : {}),
            ...(c.loadTo !== undefined ? { loadTo: str(c.loadTo, `${cp}.loadTo`) } : {}),
            ...(loadKbps !== undefined ? { loadKbps } : {}),
            ...(maxLoss !== undefined ? { maxLoss } : {}),
            ...(minMos !== undefined ? { minMos } : {}),
          };
          break;
        }
        case 'modemOnline':
        case 'configSaved':
        case 'poePowered':
        case 'apJoined':
        case 'dot1x':
          check = { type, device: str(c.device, `${cp}.device`) };
          break;
        case 'directoryLogin': {
          const user = optStr(c.user, `${cp}.user`);
          const method = optStr(c.method, `${cp}.method`);
          if (method !== undefined && method !== 'ldap' && method !== 'kerberos') invalid(`${cp}.method`);
          check = { type, device: str(c.device, `${cp}.device`), ...(user ? { user } : {}), ...(method ? { method: method as 'ldap' | 'kerberos' } : {}) };
          break;
        }
        case 'lldpNeighbor':
          check = { type, device: str(c.device, `${cp}.device`), neighbor: str(c.neighbor, `${cp}.neighbor`) };
          break;
        case 'ssidVlan': {
          const vlan = optNum(c.vlan, `${cp}.vlan`);
          if (vlan === undefined || vlan < 1 || vlan > 4094) invalid(`${cp}.vlan`);
          check = { type, ssid: str(c.ssid, `${cp}.ssid`), vlan: vlan! };
          break;
        }
        case 'wlanSecurity': {
          const security = str(c.security, `${cp}.security`);
          if (!(WLAN_SECURITY_MODES as readonly string[]).includes(security)) invalid(`${cp}.security`);
          check = { type, ssid: str(c.ssid, `${cp}.ssid`), security: security as WlanSecurity };
          break;
        }
        case 'wlanJoined':
          check = { type, device: str(c.device, `${cp}.device`), ssid: str(c.ssid, `${cp}.ssid`) };
          break;
        case 'mirror':
          check = { type, device: str(c.device, `${cp}.device`), source: str(c.source, `${cp}.source`), analyzer: str(c.analyzer, `${cp}.analyzer`) };
          break;
        case 'slaOk':
          check = { type, device: str(c.device, `${cp}.device`), target: str(c.target, `${cp}.target`) };
          break;
        case 'telemetrySubscribed':
          check = { type, device: str(c.device, `${cp}.device`), collector: str(c.collector, `${cp}.collector`) };
          break;
        case 'netconfEnabled':
          check = { type, device: str(c.device, `${cp}.device`) };
          break;
        case 'protected': {
          const measures = ['usbLocked', 'surgeProtection', 'diskEncrypted', 'rackLocked'] as const;
          if (!measures.includes(c.measure as (typeof measures)[number])) invalid(`${cp}.measure`);
          check = { type, device: str(c.device, `${cp}.device`), measure: c.measure as (typeof measures)[number] };
          break;
        }
        case 'verbundSite':
          if (c.level !== undefined && c.level !== 'online' && c.level !== 'services') invalid(`${cp}.level`);
          check = { type, ...(c.level ? { level: c.level as 'online' | 'services' } : {}) };
          break;
        case 'verbundWeb':
        case 'verbundVpn':
          check = { type, from: str(c.from, `${cp}.from`) };
          break;
        case 'dial': {
          const number = str(c.number, `${cp}.number`);
          if (!/^[0-9]{2,15}$/.test(number)) invalid(`${cp}.number`);
          check = {
            type,
            from: str(c.from, `${cp}.from`),
            number,
            expect: str(c.expect, `${cp}.expect`),
            ...(c.away !== undefined ? { away: names(c.away, `${cp}.away`) } : {}),
            ...(c.busy !== undefined ? { busy: names(c.busy, `${cp}.busy`) } : {}),
          };
          break;
        }
        case 'groupLeases': {
          const min = optNum(c.min, `${cp}.min`);
          check = { type, device: str(c.device, `${cp}.device`), ...(min !== undefined ? { min } : {}) };
          break;
        }
        case 'budget':
          check = { type, max: optNum(c.max, `${cp}.max`) ?? invalid(`${cp}.max`) };
          break;
        case 'failover': {
          const within = optNum(c.within, `${cp}.within`);
          if (within !== undefined && (within < 0 || within > 30_000)) invalid(`${cp}.within`);
          const url = optStr(c.url, `${cp}.url`);
          check = { type, from: str(c.from, `${cp}.from`), to: str(c.to, `${cp}.to`), a: str(c.a, `${cp}.a`), b: str(c.b, `${cp}.b`), ...(within !== undefined ? { within } : {}), ...(url ? { url } : {}) };
          break;
        }
        case 'rstp':
          check = { type, devices: names(c.devices, `${cp}.devices`) };
          break;
        case 'restored': {
          const from = optStr(c.from, `${cp}.from`);
          check = { type, devices: names(c.devices, `${cp}.devices`), ...(from ? { from } : {}) };
          break;
        }
        case 'vrrp': {
          if (c.state !== undefined && c.state !== 'master' && c.state !== 'backup') invalid(`${cp}.state`);
          check = { type, device: str(c.device, `${cp}.device`), ip: str(c.ip, `${cp}.ip`), ...(c.state ? { state: c.state as 'master' | 'backup' } : {}) };
          break;
        }
        case 'ecmp': {
          const min = optNum(c.min, `${cp}.min`);
          if (min !== undefined && (min < 2 || min > 4)) invalid(`${cp}.min`);
          check = { type, device: str(c.device, `${cp}.device`), network: str(c.network, `${cp}.network`), ...(min !== undefined ? { min } : {}) };
          break;
        }
        case 'lag': {
          const min = optNum(c.min, `${cp}.min`);
          if (min !== undefined && (min < 1 || min > 8)) invalid(`${cp}.min`);
          check = { type, a: str(c.a, `${cp}.a`), b: str(c.b, `${cp}.b`), ...(min !== undefined ? { min } : {}) };
          break;
        }
        case 'vxlan': {
          const vni = optNum(c.vni, `${cp}.vni`);
          if (vni === undefined || vni < 1 || vni > 16_777_215) invalid(`${cp}.vni`);
          const vlan = optNum(c.vlan, `${cp}.vlan`);
          if (vlan !== undefined && (vlan < 1 || vlan > 4094)) invalid(`${cp}.vlan`);
          const peer = optStr(c.peer, `${cp}.peer`);
          check = { type, device: str(c.device, `${cp}.device`), vni: vni!, ...(vlan !== undefined ? { vlan } : {}), ...(peer ? { peer } : {}) };
          break;
        }
        case 'balanced': {
          const min = optNum(c.min, `${cp}.min`);
          if (min !== undefined && (min < 1 || min > 16)) invalid(`${cp}.min`);
          check = { type, from: str(c.from, `${cp}.from`), to: str(c.to, `${cp}.to`), ...(min !== undefined ? { min } : {}) };
          break;
        }
        case 'linkUp': {
          if (c.medium !== undefined && !(MEDIA as readonly unknown[]).includes(c.medium)) invalid(`${cp}.medium`);
          check = { type, a: str(c.a, `${cp}.a`), b: str(c.b, `${cp}.b`), ...(c.medium ? { medium: c.medium as Medium } : {}) };
          break;
        }
        case 'hostVlan': {
          const vlan = optNum(c.vlan, `${cp}.vlan`);
          if (vlan === undefined || vlan < 1 || vlan > 4094) invalid(`${cp}.vlan`);
          check = { type, device: str(c.device, `${cp}.device`), vlan: vlan! };
          break;
        }
        case 'trunk': {
          let vlans: number[] | undefined;
          if (c.vlans !== undefined) {
            if (!Array.isArray(c.vlans) || c.vlans.length > 64 || !c.vlans.every((v) => Number.isInteger(v) && v >= 1 && v <= 4094)) invalid(`${cp}.vlans`);
            vlans = c.vlans as number[];
          }
          check = { type, a: str(c.a, `${cp}.a`), b: str(c.b, `${cp}.b`), ...(vlans ? { vlans } : {}) };
          break;
        }
        case 'vlanDocumented': {
          const vlan = optNum(c.vlan, `${cp}.vlan`);
          if (vlan === undefined || vlan < 1 || vlan > 4094) invalid(`${cp}.vlan`);
          check = { type, vlan: vlan! };
          break;
        }
        case 'device': {
          const deviceType = c.deviceType;
          if (deviceType !== undefined && !(DEVICE_TYPES as readonly unknown[]).includes(deviceType)) invalid(`${cp}.deviceType`);
          check = { type, names: names(c.names, `${cp}.names`), ...(deviceType ? { deviceType: deviceType as DeviceType } : {}) };
          break;
        }
        case 'address': {
          if (c.origin !== undefined && !(ADDRESS_ORIGINS as readonly unknown[]).includes(c.origin)) invalid(`${cp}.origin`);
          check = { type, device: str(c.device, `${cp}.device`), address: str(c.address, `${cp}.address`), ...(c.origin ? { origin: c.origin as AddressCheckOrigin } : {}) };
          break;
        }
        case 'dhcpServer': {
          const gateway = optStr(c.gateway, `${cp}.gateway`);
          const dns = optStr(c.dns, `${cp}.dns`);
          check = { type, device: str(c.device, `${cp}.device`), start: str(c.start, `${cp}.start`), end: str(c.end, `${cp}.end`), ...(gateway ? { gateway } : {}), ...(dns ? { dns } : {}) };
          break;
        }
        case 'dnsRecord':
          check = { type, device: str(c.device, `${cp}.device`), name: str(c.name, `${cp}.name`), value: str(c.value, `${cp}.value`) };
          break;
        case 'portForward': {
          const port = optNum(c.port, `${cp}.port`);
          if (port === undefined || !Number.isInteger(port) || port < 1 || port > 65535) invalid(`${cp}.port`);
          check = { type, device: str(c.device, `${cp}.device`), port: port!, to: str(c.to, `${cp}.to`) };
          break;
        }
        case 'defaultRoute':
          check = { type, device: str(c.device, `${cp}.device`), gateway: str(c.gateway, `${cp}.gateway`) };
          break;
        case 'area': {
          if (c.color !== undefined && !(TAG_COLOR_NAMES as readonly unknown[]).includes(c.color)) invalid(`${cp}.color`);
          const network = optStr(c.network, `${cp}.network`);
          check = { type, title: str(c.title, `${cp}.title`), ...(c.color ? { color: c.color as TagColor } : {}), ...(network ? { network } : {}) };
          break;
        }
        case 'pings': {
          const pairs = Array.isArray(c.pairs) && c.pairs.length > 0 && c.pairs.length <= 60 ? c.pairs : invalid(`${cp}.pairs`);
          check = {
            type,
            pairs: pairs.map((pair, k): [string, string] =>
              Array.isArray(pair) && pair.length === 2 ? [str(pair[0], `${cp}.pairs[${k}]`), str(pair[1], `${cp}.pairs[${k}]`)] : invalid(`${cp}.pairs[${k}]`),
            ),
          };
          break;
        }
        case 'areaNote':
          check = { type, title: str(c.title, `${cp}.title`), values: names(c.values, `${cp}.values`) };
          break;
        case 'answer': {
          if (c.kind !== undefined && c.kind !== 'choice') invalid(`${cp}.kind`);
          const options = c.options === undefined ? undefined : names(c.options, `${cp}.options`);
          const accept = c.accept === undefined ? undefined : names(c.accept, `${cp}.accept`);
          check = { type, ...(c.kind ? { kind: 'choice' as const } : {}), ...(options ? { options } : {}), ...(accept ? { accept } : {}) };
          break;
        }
        case 'manual':
          check = { type };
          break;
        default:
          return invalid(`${cp}.type`);
      }
      const hint = optStr(g.hint, `${p}.hint`);
      const points = optNum(g.points, `${p}.points`);
      if (points !== undefined && points > MAX_GOAL_POINTS) invalid(`${p}.points`);
      const section = optStr(g.section, `${p}.section`);
      if (section !== undefined && section.length > 80) invalid(`${p}.section`);
      return { id, text: str(g.text, `${p}.text`), check, ...(hint ? { hint } : {}), ...(points !== undefined ? { points } : {}), ...(section ? { section } : {}) };
    });
  };
  return {
    title: str(t.title, 'tasks.title'),
    ...(t.description !== undefined ? { description: str(t.description, 'tasks.description') } : {}),
    ...(t.difficulty !== undefined
      ? { difficulty: typeof t.difficulty === 'number' && Number.isInteger(t.difficulty) && t.difficulty >= 1 && t.difficulty <= 5 ? t.difficulty : invalid('tasks.difficulty') }
      : {}),
    ...(t.grading !== undefined ? (typeof t.grading === 'boolean' ? (t.grading ? { grading: true } : {}) : invalid('tasks.grading')) : {}),
    ...(t.noSelfCheck !== undefined ? (typeof t.noSelfCheck === 'boolean' ? (t.noSelfCheck ? { noSelfCheck: true } : {}) : invalid('tasks.noSelfCheck')) : {}),
    goals: readGoals(goals, 'tasks.goals'),
    ...(t.exam !== undefined ? { exam: readExamInfo(t.exam, invalid, readGoals, readTopology) } : {}),
    ...(answers
      ? {
          answers: Object.fromEntries(
            Object.entries(answers).map(([k, v]) => [k, typeof v === 'string' && v.length <= 2000 ? v : invalid(`tasks.answers.${k}`)]),
          ),
        }
      : {}),
  };
}

/** Andere Standorte im zusammengesetzten Netz mit ihrer öffentlichen Adresse (Anschluss an den Provider). */
function otherSites(topology: Topology): { name: string; address: string }[] {
  return topology.devices
    .filter((d) => d.verbund && isForeignId(d.id) && !isInfraId(d.id))
    .flatMap((d) => {
      const address = d.interfaces[d.verbund!.iface]?.ip;
      return address ? [{ name: d.name, address }] : [];
    });
}
