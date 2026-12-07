import { cliIfaceName } from '../cli/names';
import type { Device } from '../model/types';
import { SNMP_PORT, SNMP_TRAP_PORT, type Ipv4Packet, type SnmpMessage, type SnmpVarbind, type UdpDatagram } from './frames';
import type { SendError } from './ip';
import type { NodeContext } from './simulation';

/**
 * SNMP (Simple Network Management Protocol), Version 2c: Operationen nach RFC 3416, Transport über
 * UDP nach RFC 3417 (Agent auf Port 161, Traps an Port 162), Community-Verfahren nach RFC 1901.
 *
 * Der **Agent** auf einem Gerät beantwortet Get und GetNext für einen kleinen Ausschnitt der MIB:
 * System-Gruppe (RFC 3418) und Interface-Tabelle (RFC 2863) mit Zustand und Byte-Zählern. Er
 * meldet Ereignisse als Trap an den eingetragenen Manager: Neustart (coldStart), Anschluss
 * aus/ein (linkDown/linkUp) und eine Abfrage mit falscher Community (authenticationFailure).
 *
 * Der **Manager** auf einem Rechner fragt seine Geräte regelmässig ab und sammelt Traps.
 *
 * Vereinfacht: nur Lesen (keine Set-Operation), kein GetBulk, keine Version 3 (Benutzer,
 * Verschlüsselung). Die Community geht wie bei v2c im Klartext über die Leitung.
 */

export const OID = {
  sysDescr: '1.3.6.1.2.1.1.1.0',
  sysObjectID: '1.3.6.1.2.1.1.2.0',
  sysUpTime: '1.3.6.1.2.1.1.3.0',
  sysContact: '1.3.6.1.2.1.1.4.0',
  sysName: '1.3.6.1.2.1.1.5.0',
  sysLocation: '1.3.6.1.2.1.1.6.0',
  ifNumber: '1.3.6.1.2.1.2.1.0',
  ifIndex: '1.3.6.1.2.1.2.2.1.1',
  ifDescr: '1.3.6.1.2.1.2.2.1.2',
  ifAdminStatus: '1.3.6.1.2.1.2.2.1.7',
  ifOperStatus: '1.3.6.1.2.1.2.2.1.8',
  ifInOctets: '1.3.6.1.2.1.2.2.1.10',
  ifOutOctets: '1.3.6.1.2.1.2.2.1.16',
  snmpTrapOID: '1.3.6.1.6.3.1.1.4.1.0',
} as const;

/** Standard-Traps (RFC 3418 und RFC 2863). */
export const TRAP_OID = {
  coldStart: '1.3.6.1.6.3.1.1.5.1',
  linkDown: '1.3.6.1.6.3.1.1.5.3',
  linkUp: '1.3.6.1.6.3.1.1.5.4',
  authenticationFailure: '1.3.6.1.6.3.1.1.5.5',
} as const;
export type TrapKind = keyof typeof TRAP_OID;

/** Unternehmensnummer für Dokumentation und Beispiele (RFC 5612), als sysObjectID. */
const ENTERPRISE = '1.3.6.1.4.1.32473';
/** Höchstens so viele Werte in einer Anfrage (Schutz vor übergrossen Paketen). */
export const MAX_VARBINDS = 64;
/** Fehlercodes in der Antwort (RFC 3416): tooBig 1, genErr 5. */
const TOO_BIG = 1;
const MAX_TRAPS = 100;
const MANAGER_TIMEOUT = 2000;
/** Höchstens so viele Anschlüsse fragt der Manager je Gerät ab. */
const MANAGER_IFACES = 16;

/** Vergleicht zwei OIDs Stelle für Stelle (für GetNext, lexikografisch nach Zahlen). */
export function compareOid(a: string, b: string): number {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
  return x.length - y.length;
}

export const OID_PATTERN = /^\d+(\.\d+){1,40}$/;

export interface SnmpAgentState {
  inPkts: number;
  outPkts: number;
  badCommunity: number;
  getRequests: number;
  getNexts: number;
  traps: number;
}

/** Was SNMP vom Gerät braucht. */
export interface SnmpHost {
  readonly ctx: NodeContext;
  device(): Device | undefined;
  sendIp(dst: string, payload: UdpDatagram, options?: { src?: string }, onError?: (e: SendError) => void): void;
  ready(): boolean;
}

/** Werte der MIB, sortiert nach OID. */
function mib(device: Device, ctx: NodeContext): SnmpVarbind[] {
  const list: SnmpVarbind[] = [
    { oid: OID.sysDescr, type: 'string', value: `leyoNET ${device.type}` },
    { oid: OID.sysObjectID, type: 'oid', value: `${ENTERPRISE}.1` },
    { oid: OID.sysUpTime, type: 'timeticks', value: Math.floor(ctx.now / 10) },
    { oid: OID.sysContact, type: 'string', value: device.snmp?.contact ?? '' },
    { oid: OID.sysName, type: 'string', value: device.name },
    { oid: OID.sysLocation, type: 'string', value: device.snmp?.location ?? '' },
    { oid: OID.ifNumber, type: 'integer', value: device.interfaces.length },
  ];
  const columns: [string, SnmpVarbind['type'], (i: number) => string | number][] = [
    [OID.ifIndex, 'integer', (i) => i + 1],
    [OID.ifDescr, 'string', (i) => cliIfaceName(device, i)],
    [OID.ifAdminStatus, 'integer', (i) => (device.interfaces[i]?.shutdown ? 2 : 1)],
    [OID.ifOperStatus, 'integer', (i) => (ctx.isConnected(i) ? 1 : 2)],
    [OID.ifInOctets, 'counter32', (i) => ctx.octets(i).in],
    [OID.ifOutOctets, 'counter32', (i) => ctx.octets(i).out],
  ];
  for (const [base, type, value] of columns) for (const iface of device.interfaces) list.push({ oid: `${base}.${iface.index + 1}`, type, value: value(iface.index) });
  return list.sort((a, b) => compareOid(a.oid, b.oid));
}

/** SNMP-Agent eines Geräts. */
export class SnmpAgent {
  #state: SnmpAgentState = { inPkts: 0, outPkts: 0, badCommunity: 0, getRequests: 0, getNexts: 0, traps: 0 };
  #links = new Map<number, boolean>();
  #booted = false;
  #trapId = 0;

  constructor(private readonly host: SnmpHost) {}

  boot() {
    this.#remember();
    if (this.#booted) return;
    this.#booted = true;
    // Kurz nach dem Start: «coldStart» an den Manager (sobald eine Adresse da ist).
    this.host.ctx.schedule(1500, () => this.trap('coldStart'));
  }

  #remember() {
    const device = this.host.device();
    if (!device) return;
    this.#links = new Map(device.interfaces.map((i) => [i.index, this.host.ctx.isConnected(i.index)]));
  }

  /** Netz geändert: Anschlüsse, die aus- oder eingeschaltet wurden, als linkDown/linkUp melden. */
  topologyChanged() {
    const device = this.host.device();
    if (!device?.snmp) return this.#remember();
    for (const iface of device.interfaces) {
      const up = this.host.ctx.isConnected(iface.index);
      const before = this.#links.get(iface.index);
      if (before !== undefined && before !== up) this.trap(up ? 'linkUp' : 'linkDown', iface.index);
    }
    this.#remember();
  }

  /** Trap an den Manager (SNMPv2-Trap-PDU mit sysUpTime, snmpTrapOID und bei Anschlüssen deren Zustand). */
  trap(kind: TrapKind, iface?: number) {
    const device = this.host.device();
    const target = device?.snmp?.trapHost;
    if (!device?.snmp || !target || !this.host.ready()) return;
    const varbinds: SnmpVarbind[] = [
      { oid: OID.sysUpTime, type: 'timeticks', value: Math.floor(this.host.ctx.now / 10) },
      { oid: OID.snmpTrapOID, type: 'oid', value: TRAP_OID[kind] },
    ];
    if (iface !== undefined) {
      varbinds.push(
        { oid: `${OID.ifIndex}.${iface + 1}`, type: 'integer', value: iface + 1 },
        { oid: `${OID.ifDescr}.${iface + 1}`, type: 'string', value: cliIfaceName(device, iface) },
        { oid: `${OID.ifOperStatus}.${iface + 1}`, type: 'integer', value: kind === 'linkUp' ? 1 : 2 },
      );
    }
    this.#state.traps++;
    this.#state.outPkts++;
    const message: SnmpMessage = { kind: 'snmp', community: device.snmp.community, pdu: 'trap', requestId: ++this.#trapId, varbinds };
    this.host.sendIp(target, { kind: 'udp', srcPort: SNMP_PORT, dstPort: SNMP_TRAP_PORT, payload: message });
  }

  /** Anfrage an UDP 161; false = kein Agent (Port geschlossen). */
  receive(packet: Ipv4Packet, datagram: UdpDatagram): boolean {
    const device = this.host.device();
    const msg = datagram.payload;
    if (!device?.snmp || msg.kind !== 'snmp' || datagram.dstPort !== SNMP_PORT) return false;
    if (msg.pdu !== 'get' && msg.pdu !== 'getNext') return true;
    this.#state.inPkts++;
    // Falsche Community: keine Antwort (wie SNMPv1/v2c-Agenten, RFC 3416), Zähler und Trap.
    if (msg.community !== device.snmp.community) {
      this.#state.badCommunity++;
      this.host.ctx.print('snmp.badCommunity', { from: packet.src });
      this.trap('authenticationFailure');
      return true;
    }
    if (msg.pdu === 'get') this.#state.getRequests++;
    else this.#state.getNexts++;
    const table = mib(device, this.host.ctx);
    const tooBig = msg.varbinds.length > MAX_VARBINDS;
    const varbinds: SnmpVarbind[] = tooBig
      ? []
      : msg.varbinds.map((v): SnmpVarbind => {
          if (msg.pdu === 'get') return table.find((e) => e.oid === v.oid) ?? { oid: v.oid, type: 'noSuchObject' };
          return table.find((e) => compareOid(e.oid, v.oid) > 0) ?? { oid: v.oid, type: 'endOfMibView' };
        });
    const reply: SnmpMessage = { kind: 'snmp', community: msg.community, pdu: 'response', requestId: msg.requestId, ...(tooBig ? { errorStatus: TOO_BIG, errorIndex: 0 } : {}), varbinds };
    this.#state.outPkts++;
    this.host.sendIp(packet.src, { kind: 'udp', srcPort: SNMP_PORT, dstPort: datagram.srcPort, payload: reply }, { src: packet.dst });
    return true;
  }

  state(): SnmpAgentState {
    return { ...this.#state };
  }
}

export interface MonitoredInterface {
  index: number;
  descr: string;
  up: boolean;
  in: number;
  out: number;
}

export interface MonitoredDevice {
  target: string;
  status: 'waiting' | 'ok' | 'timeout' | 'unreachable';
  name?: string;
  uptime?: number;
  location?: string;
  interfaces?: MonitoredInterface[];
  /** Simulationszeit der letzten Antwort. */
  polled?: number;
}

export interface ReceivedTrap {
  time: number;
  from: string;
  trap: TrapKind | 'other';
  iface?: string;
  community: string;
}

export interface SnmpManagerState {
  devices: MonitoredDevice[];
  traps: ReceivedTrap[];
}

/** SNMP-Manager (Überwachung) auf einem Rechner. */
export class SnmpManager {
  #devices = new Map<string, MonitoredDevice>();
  #traps: ReceivedTrap[] = [];
  #pending = new Map<number, { target: string; step: 'system' | 'interfaces'; count?: number }>();
  #requestId = 0;
  #run = 0;
  #config = '';
  #port: number;

  constructor(
    private readonly host: SnmpHost,
    seq: number,
  ) {
    this.#port = 40000 + ((seq * 131) % 5000);
  }

  boot() {
    const config = this.host.device()?.snmpManager;
    const key = config ? JSON.stringify(config) : '';
    if (key === this.#config) return;
    this.#config = key;
    const run = ++this.#run;
    this.#pending.clear();
    if (!config) return;
    for (const target of [...this.#devices.keys()]) if (!config.targets.includes(target)) this.#devices.delete(target);
    this.host.ctx.schedule(2000, () => this.#poll(run));
  }

  #poll(run: number) {
    const config = this.host.device()?.snmpManager;
    if (run !== this.#run || !config) return;
    for (const target of config.targets) {
      const known = this.#devices.get(target);
      this.#devices.set(target, known ?? { target, status: 'waiting' });
      this.#request(target, 'get', [OID.sysName, OID.sysUpTime, OID.sysLocation, OID.ifNumber], { target, step: 'system' });
    }
    this.host.ctx.schedule((config.interval ?? 30) * 1000, () => this.#poll(run));
  }

  #request(target: string, pdu: 'get', oids: string[], pending: { target: string; step: 'system' | 'interfaces'; count?: number }) {
    const config = this.host.device()?.snmpManager;
    if (!config || !this.host.ready()) return;
    const requestId = ++this.#requestId;
    this.#pending.set(requestId, pending);
    const message: SnmpMessage = { kind: 'snmp', community: config.community, pdu, requestId, varbinds: oids.map((oid) => ({ oid, type: 'null' })) };
    const fail = (status: MonitoredDevice['status']) => {
      if (!this.#pending.delete(requestId)) return;
      const entry = this.#devices.get(target);
      if (entry) this.#devices.set(target, { ...entry, status });
    };
    this.host.sendIp(target, { kind: 'udp', srcPort: this.#port, dstPort: SNMP_PORT, payload: message }, {}, () => fail('unreachable'));
    this.host.ctx.schedule(MANAGER_TIMEOUT, () => fail('timeout'));
  }

  /** Antwort eines Agenten oder Trap; false = nicht für den Manager. */
  receive(packet: Ipv4Packet, datagram: UdpDatagram): boolean {
    const msg = datagram.payload;
    const config = this.host.device()?.snmpManager;
    if (msg.kind !== 'snmp' || !config) return false;
    if (msg.pdu === 'trap' && datagram.dstPort === SNMP_TRAP_PORT) {
      this.#trap(packet.src, msg);
      return true;
    }
    if (msg.pdu !== 'response' || datagram.dstPort !== this.#port) return false;
    const pending = this.#pending.get(msg.requestId);
    if (!pending || pending.target !== packet.src) return true;
    this.#pending.delete(msg.requestId);
    const value = (oid: string) => msg.varbinds.find((v) => v.oid === oid)?.value;
    const entry = this.#devices.get(pending.target) ?? { target: pending.target, status: 'waiting' };
    if (pending.step === 'system') {
      const count = Math.min(MANAGER_IFACES, Number(value(OID.ifNumber) ?? 0));
      this.#devices.set(pending.target, {
        ...entry,
        status: 'ok',
        name: String(value(OID.sysName) ?? ''),
        uptime: Number(value(OID.sysUpTime) ?? 0),
        location: String(value(OID.sysLocation) ?? ''),
        polled: this.host.ctx.now,
      });
      if (count > 0) {
        const oids: string[] = [];
        for (let i = 1; i <= count; i++) oids.push(`${OID.ifDescr}.${i}`, `${OID.ifOperStatus}.${i}`, `${OID.ifInOctets}.${i}`, `${OID.ifOutOctets}.${i}`);
        this.#request(pending.target, 'get', oids, { target: pending.target, step: 'interfaces', count });
      }
      return true;
    }
    const interfaces: MonitoredInterface[] = [];
    for (let i = 1; i <= (pending.count ?? 0); i++) {
      const descr = value(`${OID.ifDescr}.${i}`);
      if (descr === undefined) continue;
      interfaces.push({ index: i, descr: String(descr), up: value(`${OID.ifOperStatus}.${i}`) === 1, in: Number(value(`${OID.ifInOctets}.${i}`) ?? 0), out: Number(value(`${OID.ifOutOctets}.${i}`) ?? 0) });
    }
    this.#devices.set(pending.target, { ...entry, interfaces, polled: this.host.ctx.now });
    return true;
  }

  #trap(from: string, msg: SnmpMessage) {
    const oid = msg.varbinds.find((v) => v.oid === OID.snmpTrapOID)?.value;
    const kind: ReceivedTrap['trap'] = (Object.keys(TRAP_OID) as TrapKind[]).find((k) => TRAP_OID[k] === oid) ?? 'other';
    const iface = msg.varbinds.find((v) => v.oid.startsWith(`${OID.ifDescr}.`))?.value;
    this.#traps = [...this.#traps, { time: this.host.ctx.now, from, trap: kind, community: msg.community, ...(iface !== undefined ? { iface: String(iface) } : {}) }].slice(-MAX_TRAPS);
    this.host.ctx.print('snmp.trap', { from, trap: kind, ...(iface !== undefined ? { iface: String(iface) } : {}) });
  }

  state(): SnmpManagerState {
    const order = this.host.device()?.snmpManager?.targets ?? [];
    return { devices: order.map((t) => this.#devices.get(t) ?? { target: t, status: 'waiting' }), traps: [...this.#traps] };
  }
}
