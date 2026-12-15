import { cableAt, canFirewall, removePortForward, setCliConfig, setFirewall, setDhcpSnooping, setDhcpTrusted, setPortSecurity, setProtection, type Result } from '../model/topology';
import { isSwitchType } from '../model/devices';
import { ATTACK_KINDS, type AttackKind, type Device, type Topology } from '../model/types';
import { ownDevices, STRIDE } from '../sim/attack';
import { Simulation } from '../sim/simulation';
import { withAttacker } from './attacks';
import { seeded } from './faults';

/**
 * Abwehr-Einsatz («Lagezentrum»): Ein Angriff trifft das eigene Netz, die Lernenden reagieren in
 * drei Schritten, wie ein Incident-Response-Team:
 *   1. Erkennen: Spuren aus der Simulation lesen, Art und Herkunft des Angriffs bestimmen.
 *   2. Eindämmen: eine Massnahme wählen (wird in der Simulation geprüft) oder selbst einrichten.
 *   3. Bericht: STRIDE-Kategorie, Zeitleiste und Punkte.
 * Der Kern hier kennt keine Oberfläche; Zeit und Zustand führt die Oberfläche.
 */

/** Angriffe, die ein Training von selbst auswählt. */
export const DRILL_KINDS: readonly AttackKind[] = ['arpSpoof', 'synFlood', 'portScan', 'sshGuess', 'dhcpRogue', 'macFlood'];

/** Massnahmen zur Auswahl. Die ersten ändern das Netz wirklich, die letzten sind Irrwege. */
export const MEASURES = ['arpGuard', 'synCookies', 'dhcpSnooping', 'portSecurity', 'sshOff', 'closePorts', 'rebootSwitch', 'blockPing', 'newSubnet', 'antivirus'] as const;
export type Measure = (typeof MEASURES)[number];
/**
 * Welche Massnahme gegen welchen Angriff gedacht ist (für die Erklärung, geprüft wird in der
 * Simulation). Nur für die Angriffe des automatischen Trainings (`DRILL_KINDS`); Gebührenbetrug
 * (`sipFraud`) läuft nicht im Lagezentrum, sondern wird in einer eigenen Übung abgewehrt
 * (Nebenstellen-Passwörter).
 */
export const MEASURE_FOR: Partial<Record<AttackKind, Measure>> = {
  arpSpoof: 'arpGuard',
  synFlood: 'synCookies',
  portScan: 'closePorts',
  sshGuess: 'sshOff',
  dhcpRogue: 'dhcpSnooping',
  macFlood: 'portSecurity',
};

/** Punkte: Start, Abzug je Fehler und je Sekunde, Zuschlag fürs Selbst-Einrichten. */
export const SCORE = { start: 1000, wrongDetect: 100, wrongMeasure: 75, wrongStride: 50, perSecond: 2, selfBonus: 200, max: 1200 } as const;

export type Origin = 'inside' | 'outside';

/**
 * Ein Hinweis aus dem Netz: Konsolenzeile eines Geräts («console.<code>») oder eine Beobachtung
 * aus der Simulation («response.ev.<art>»). key ist der Übersetzungsschlüssel.
 */
export interface Evidence {
  device: string;
  time: number;
  key: string;
  params?: Record<string, string | number>;
}

export interface Drill {
  kind: AttackKind;
  origin: Origin;
  /** Vier Angriffsarten zur Auswahl (darunter die richtige). */
  options: AttackKind[];
  evidence: Evidence[];
}

const RUN_MS = 20_000;
/** Zeilen, die in jedem Netz vorkommen und nichts über den Angriff sagen. */
const NOISE = /^(ping\.|traceroute\.|http\.|dns\.|browser\.|boot|link\.|nat\.|dhcp\.client\.(discover|request|ack|offer)|stp\.)/;
/** Warnungen des Wächters, neutral beschrieben (die Warnung selbst nennt den Angriff schon). */
const ALERT_EVIDENCE: Record<string, string> = { arpChange: 'arp', arpFlood: 'arpAsk', synFlood: 'halfOpen', portScan: 'ports' };

/** Wo hängt der Angreifer? Am Internet-Gerät: aussen, sonst innen. */
function originOf(t: Topology, attacker: string): Origin {
  const internet = new Set(t.devices.filter((d) => d.type === 'internet').map((d) => d.id));
  const c = t.cables.find((x) => x.a.device === attacker || x.b.device === attacker);
  const other = c ? (c.a.device === attacker ? c.b.device : c.a.device) : '';
  return internet.has(other) ? 'outside' : 'inside';
}

/**
 * Ein Training vorbereiten: Netz mit Angreifer simulieren und die Meldungen sammeln, die es
 * ohne Angreifer nicht gibt. null, wenn der Angriff in diesem Netz kein Ziel findet.
 */
export function prepareDrill(topology: Topology, kind: AttackKind, seed: number): Drill | null {
  const clean: Topology = { ...topology, devices: topology.devices.map((d) => (d.attack ? { ...d, attack: undefined } : d)) as Device[] };
  const attacked = withAttacker(clean, kind);
  if (!attacked) return null;
  const until = kind === 'sshGuess' ? 40_000 : RUN_MS;
  const run = (t: Topology) => {
    const s = new Simulation(t);
    s.runUntil(until, 300_000);
    return s;
  };
  type State = { console: { time: number; code: string; params?: unknown }[]; arp?: { ip: string; mac: string }[]; alerts?: { time: number; kind: string; params: Record<string, string | number> }[] };
  const read = (s: Simulation, t: Topology) => ownDevices(t).map((d) => ({ d, st: s.getDeviceState(d.id) as unknown as State }));
  const before = read(run(clean), clean);
  const attackedSim = run(attacked.topology);
  const after = read(attackedSim, attacked.topology);
  const lines: Evidence[] = [];
  const usual = new Set(before.flatMap(({ d, st }) => st.console.map((l) => `${d.name}|${l.code}`)));
  for (const { d, st } of after) {
    for (const l of st.console) if (!usual.has(`${d.name}|${l.code}`) && !NOISE.test(l.code)) lines.push({ device: d.name, time: l.time, key: `console.${l.code}`, params: l.params as Evidence['params'] });
    for (const a of st.alerts ?? []) if (ALERT_EVIDENCE[a.kind]) lines.push({ device: d.name, time: a.time, key: `response.ev.${ALERT_EVIDENCE[a.kind]}`, params: a.params });
    // ARP-Tabelle: dieselbe Adresse zeigt jetzt auf eine andere MAC als ohne Angreifer.
    const old = new Map((before.find((b) => b.d.id === d.id)?.st.arp ?? []).map((e) => [e.ip, e.mac]));
    for (const e of st.arp ?? []) if (old.has(e.ip) && old.get(e.ip) !== e.mac) lines.push({ device: d.name, time: until, key: 'response.ev.arpTable', params: { ip: e.ip, mac: e.mac, was: old.get(e.ip)! } });
  }
  // Portscan: Der Router schreibt nichts ins Protokoll; die Spur ist die Liste der Anfragen an seine öffentliche Adresse.
  if (kind === 'portScan') {
    type Scan = { hosts?: { ip: string; ports: { port: number; state: string }[] }[] };
    const scan = (attackedSim.getDeviceState(attacked.attacker) as unknown as { scan?: Scan }).scan;
    const from = attacked.topology.devices.find((d) => d.id === attacked.attacker)?.interfaces[0]?.ip ?? '';
    for (const h of scan?.hosts ?? []) {
      const target = ownDevices(attacked.topology).find((d) => d.interfaces.some((i) => i.ip === h.ip));
      const open = h.ports.filter((p) => p.state === 'open').map((p) => p.port);
      if (target) lines.push({ device: target.name, time: until, key: 'response.ev.probed', params: { ip: from, ports: h.ports.length, open: open.join(', ') || '–' } });
    }
  }
  const seen = new Set<string>();
  const evidence: Evidence[] = [{ device: '', time: 0, key: `response.symptom.${kind}` }];
  for (const l of lines.sort((a, b) => a.time - b.time)) {
    const id = `${l.device}|${l.key}`;
    if (seen.has(id)) continue;
    seen.add(id);
    evidence.push(l);
    if (evidence.length >= 6) break;
  }
  const rnd = seeded(seed);
  const others = rnd.shuffle(ATTACK_KINDS.filter((k) => k !== kind)).slice(0, 3);
  return { kind, origin: originOf(attacked.topology, attacked.attacker), options: rnd.shuffle([kind, ...others]), evidence };
}

/** Angriff fürs Training: einer, der in diesem Netz ein Ziel hat (zufällig, aber wiederholbar). */
export function pickDrillKind(topology: Topology, seed: number, effective: (kind: AttackKind) => boolean): AttackKind | null {
  for (const kind of seeded(seed).shuffle([...DRILL_KINDS])) if (effective(kind)) return kind;
  return null;
}

/** STRIDE-Kategorie des Angriffs (Antwort im Bericht). */
export const strideOf = (kind: AttackKind) => STRIDE[kind];

/** Private Adressen (RFC 1918): Anschlüsse mit anderen Adressen zeigen ins Internet. */
const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

const INFRA = new Set(['switch', 'l3switch', 'router', 'firewall', 'accesspoint', 'internet', 'modem', 'cpe']);

/** Gerät am anderen Ende des Kabels an diesem Port (oder undefined bei freiem Port). */
function neighbour(t: Topology, device: string, port: number): Device | undefined {
  const c = cableAt(t, { device, iface: port });
  if (!c) return undefined;
  const id = c.a.device === device ? c.b.device : c.a.device;
  return t.devices.find((d) => d.id === id);
}

function each(t: Topology, devices: Device[], change: (t: Topology, d: Device) => Result<Topology>): Topology {
  let x = t;
  for (const d of devices) {
    const r = change(x, d);
    if (r.ok) x = r.value;
  }
  return x;
}

/** Ports eines Switches zu Endgeräten und freie Ports (dort soll höchstens ein Gerät hängen). */
const accessPorts = (t: Topology, sw: Device) => sw.interfaces.filter((i) => !INFRA.has(neighbour(t, sw.id, i.index)?.type ?? '')).map((i) => i.index);

/**
 * Massnahme anwenden. Gibt dasselbe Objekt zurück, wenn sie am Netz nichts ändert (Irrweg oder
 * nichts zu tun); ob sie hilft, prüft attackEffect in der Simulation.
 */
export function applyMeasure(topology: Topology, measure: Measure): Topology {
  const own = ownDevices(topology).filter((d) => !d.verbund && !d.verbundProvider);
  const computers = own.filter((d) => ['pc', 'notebook', 'server'].includes(d.type));
  const switches = own.filter((d) => isSwitchType(d.type));
  let t = topology;
  switch (measure) {
    case 'arpGuard':
      t = each(t, computers.filter((d) => !d.arpGuard), (x, d) => setProtection(x, d.id, 'arpGuard', true));
      break;
    case 'synCookies':
      t = each(t, own.filter((d) => d.webServer && !d.synCookies), (x, d) => setProtection(x, d.id, 'synCookies', true));
      break;
    case 'portSecurity':
      for (const sw of switches) for (const port of accessPorts(t, sw)) if (!sw.interfaces[port]?.portSecurity) t = ok(setPortSecurity(t, sw.id, port, 2), t);
      break;
    case 'dhcpSnooping':
      for (const sw of switches) {
        t = ok(setDhcpSnooping(t, sw.id, true), t);
        const access = new Set(accessPorts(t, sw));
        for (const i of sw.interfaces) {
          const n = neighbour(t, sw.id, i.index);
          // Vertrauenswürdig: Uplinks und der Port zum echten DHCP-Server.
          if (!access.has(i.index) || n?.dhcpServer) {
            if (!i.dhcpTrusted) t = ok(setDhcpTrusted(t, sw.id, i.index, true), t);
          } else if (!i.portSecurity) t = ok(setPortSecurity(t, sw.id, i.index, 2), t);
        }
      }
      break;
    case 'sshOff':
      t = each(t, own.filter((d) => d.cli?.ssh), (x, d) => setCliConfig(x, d.id, { ...d.cli, ssh: false }));
      break;
    case 'closePorts':
      for (const d of own) {
        const forwards = d.portForwards ?? [];
        for (let i = forwards.length - 1; i >= 0; i--) if (![25, 80, 443].includes(forwards[i]!.port)) t = ok(removePortForward(t, d.id, i), t);
        // Fernwartung (SSH) nur noch aus dem LAN: Firewall-Regel am Anschluss ins Internet, vor allen anderen.
        if (d.cli?.ssh && canFirewall(d.type) && d.type !== 'pc' && d.type !== 'notebook' && d.type !== 'server') {
          const fw = t.devices.find((x) => x.id === d.id)!.firewall;
          const rules = d.interfaces
            .filter((i) => i.ip && !PRIVATE.test(i.ip))
            .map((i) => ({ action: 'deny' as const, protocol: 'tcp' as const, src: 'any', dst: i.ip!, port: 22, iface: i.index }))
            .filter((r) => !fw?.rules.some((x) => x.action === 'deny' && x.port === 22 && x.iface === r.iface && x.dst === r.dst));
          if (rules.length) t = ok(setFirewall(t, d.id, { rules: [...rules, ...(fw?.rules ?? [])], defaultAction: fw?.defaultAction ?? 'allow', ...(fw && fw.stateful !== undefined ? { stateful: fw.stateful } : {}) }), t);
        }
      }
      break;
    default:
      // Irrwege: ändern nichts am Netz.
      break;
  }
  return t;
}

const ok = (r: Result<Topology>, fallback: Topology) => (r.ok ? r.value : fallback);

export interface Score {
  detectWrong: number;
  measureWrong: number;
  strideWrong: number;
  seconds: number;
  self: boolean;
}

/** Punkte für den Einsatz: Fehler und Zeit kosten, selbst eingerichteter Schutz gibt einen Zuschlag. */
export function drillScore(s: Score): number {
  const raw = SCORE.start - s.detectWrong * SCORE.wrongDetect - s.measureWrong * SCORE.wrongMeasure - s.strideWrong * SCORE.wrongStride - Math.round(s.seconds) * SCORE.perSecond + (s.self ? SCORE.selfBonus : 0);
  return Math.max(0, Math.min(SCORE.max, raw));
}

/** Sterne (1–3) zur Punktzahl. */
export const drillStars = (score: number) => (score >= 800 ? 3 : score >= 500 ? 2 : 1);

/** Dauer als «m:ss». */
export function mmss(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export interface RankEntry {
  name: string;
  score: number;
  ms: number;
}

/**
 * Rangliste der Klasse: mehr Punkte zuerst, bei Gleichstand die kürzere Dauer.
 * Gleiche Punkte und gleiche Dauer teilen sich den Rang (1, 2, 2, 4).
 */
export function rankResponses<T extends RankEntry>(entries: readonly T[]): (T & { rank: number })[] {
  const sorted = [...entries].sort((a, b) => b.score - a.score || a.ms - b.ms || a.name.localeCompare(b.name));
  return sorted.map((e, i) => {
    let first = i;
    while (first > 0 && sorted[first - 1]!.score === e.score && sorted[first - 1]!.ms === e.ms) first--;
    return { ...e, rank: first + 1 };
  });
}
