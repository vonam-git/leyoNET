import { describe as group, expect, it } from 'vitest';
import { MAX_FILE_SIZE, getDevice, setBackupJob, setHostService, setNtp, setSnmp, setSnmpManager, setSyslog, setSyslogServer, storeFile } from '../model/topology';
import { parseProject, serializeProject } from '../io/project';
import { applyConfigText, execute, formatClock, runningConfig, startSession, type CliSession } from '../cli/cli';
import { dissect } from '../wire/encode';
import { formatSyslog } from './syslog';
import { SIM_EPOCH } from './clock';
import { OID, compareOid } from './snmp';
import { Simulation } from './simulation';
import { NetBuilder, describe, unwrap } from './testing';
import type { Topology } from '../model/types';

/** Netz: Server 192.168.1.10, PC .20, Router .1 und ein Switch dazwischen. */
function build() {
  const net = new NetBuilder();
  const server = net.host('Server', '192.168.1.10', '24', '192.168.1.1');
  const pc = net.host('PC', '192.168.1.20', '24', '192.168.1.1');
  const r = net.router('R1', ['192.168.1.1/24', '10.0.0.1/30']);
  const sw = net.add('switch', 'SW1');
  net.link(server, sw);
  net.link(pc, sw);
  net.link(r, sw);
  return { net, server, pc, r, sw };
}

const codes = (sim: Simulation, id: string) => sim.getDeviceState(id).console.map((l) => l.code);

function cli(topology: Topology, id: string, lines: string[], sim?: Simulation): { topology: Topology; output: string[]; actions: unknown[] } {
  let session: CliSession = startSession(getDevice(topology, id)!).session;
  const output: string[] = [];
  const actions: unknown[] = [];
  for (const line of lines) {
    const r = execute(session, line, { topology, ...(sim ? { state: sim.getDeviceState(id), now: sim.now } : {}) });
    if (r.topology) topology = r.topology;
    if (r.action) actions.push(r.action);
    session = r.session;
    output.push(...r.lines);
  }
  return { topology, output, actions };
}

group('NTP', () => {
  it('stellt die Uhr des Routers nach dem Zeitserver (Offset und Delay aus vier Zeitstempeln)', () => {
    const { net, server, r } = build();
    net.topology = unwrap(setHostService(net.topology, server, 'ntpServer', true));
    net.topology = cli(net.topology, r, ['enable', 'conf t', 'ntp server 192.168.1.10']).topology;
    expect(runningConfig(getDevice(net.topology, r)!)).toContain('ntp server 192.168.1.10');
    const sim = new Simulation(net.topology);
    // Vor der ersten Antwort: falsche Uhr, nicht synchronisiert.
    const before = sim.getDeviceState(r).clock!;
    expect(before.synchronized).toBe(false);
    expect(before.time).not.toBe(SIM_EPOCH);
    sim.runUntil(5000);
    const after = sim.getDeviceState(r).clock!;
    expect(after.synchronized).toBe(true);
    expect(after.stratum).toBe(2);
    // Erste Messung: Die ARP-Auflösung verlängert den Hinweg, der Rest bleibt unter einigen ms.
    expect(Math.abs(after.time - (SIM_EPOCH + sim.now))).toBeLessThan(5);
    // Nächste Abfrage nach 64 s: Hin- und Rückweg gleich lang, die Uhr stimmt genau.
    sim.runUntil(70_000);
    expect(Math.abs(sim.getDeviceState(r).clock!.time - (SIM_EPOCH + sim.now))).toBeLessThan(0.001);
    expect(after.ntp?.delay).toBeGreaterThan(0);
    expect(codes(sim, r)).toContain('ntp.synchronized');
    const log = sim.getPacketLog().map((e) => describe(sim.topology, e));
    expect(log.some((l) => l.includes('NTP mode3') && l.includes('>192.168.1.10'))).toBe(true);
    expect(log.some((l) => l.includes('NTP mode4'))).toBe(true);
    // Anzeigen auf der Befehlszeile.
    const state = sim.getDeviceState(r);
    const show = cli(sim.topology, r, ['enable', 'show ntp status', 'show ntp associations', 'show clock'], sim).output;
    expect(show.join('\n')).toMatch(/Clock is synchronized, stratum 2/);
    expect(show.join('\n')).toContain('*~192.168.1.10');
    expect(formatClock(state.clock!.time, true)).toMatch(/^\d\d:\d\d:\d\d\.\d{3} UTC Mon Mar 2 2026$/);
  });

  it('übernimmt nichts von einem Server, der selbst nicht synchronisiert ist (Stratum 16)', () => {
    const { net, server, r } = build();
    net.topology = unwrap(setHostService(net.topology, server, 'ntpServer', true));
    // Der Zeitserver selbst hängt an einem Server, den es nicht gibt.
    net.topology = unwrap(setNtp(net.topology, server, '192.168.1.99'));
    net.topology = unwrap(setNtp(net.topology, r, '192.168.1.10'));
    const sim = new Simulation(net.topology);
    sim.runUntil(5000);
    expect(sim.getDeviceState(r).clock!.synchronized).toBe(false);
    expect(codes(sim, r)).toContain('ntp.unsynchronizedServer');
  });

  it('ohne Zeitserver-Dienst: Port 123 geschlossen, keine Synchronisation', () => {
    const { net, r } = build();
    net.topology = unwrap(setNtp(net.topology, r, '192.168.1.10'));
    const sim = new Simulation(net.topology);
    sim.runUntil(5000);
    expect(sim.getDeviceState(r).clock!.synchronized).toBe(false);
    expect(codes(sim, r)).toContain('ntp.noAnswer');
  });

  it('Syslog-Meldungen tragen erst mit gestellter Uhr einen Zeitstempel', () => {
    expect(formatSyslog({ kind: 'syslog', facility: 4, severity: 4, host: 'R1', msgid: 'X', text: 't', params: {} })).toMatch(/^<36>1 - R1 /);
    expect(formatSyslog({ kind: 'syslog', facility: 4, severity: 4, host: 'R1', msgid: 'X', text: 't', params: {}, time: '2026-03-02T07:00:01.000Z' })).toMatch(/^<36>1 2026-03-02T07:00:01.000Z R1 /);
    const { net, server, pc } = build();
    net.topology = unwrap(setHostService(net.topology, server, 'ntpServer', true));
    net.topology = unwrap(setSyslogServer(net.topology, server, true));
    net.topology = unwrap(setSyslog(net.topology, pc, '192.168.1.10'));
    net.topology = unwrap(setNtp(net.topology, pc, '192.168.1.10'));
    const sim = new Simulation(net.topology);
    sim.runUntil(5000);
    expect(sim.getDeviceState(pc).clock!.synchronized).toBe(true);
  });
});

group('SNMP', () => {
  it('ordnet OIDs Stelle für Stelle (GetNext)', () => {
    expect(compareOid('1.3.6.1.2.1.2.2.1.2.10', '1.3.6.1.2.1.2.2.1.2.9')).toBeGreaterThan(0);
    expect(compareOid('1.3.6.1.2.1.1.5.0', '1.3.6.1.2.1.1.5')).toBeGreaterThan(0);
  });

  it('Manager fragt Router und Switch ab, Agent meldet Traps', () => {
    const { net, server, r, sw } = build();
    // Switch mit Verwaltungsadresse (VLAN 1).
    net.topology = cli(net.topology, sw, ['enable', 'conf t', 'interface vlan1', 'ip address 192.168.1.2/24', 'exit', 'snmp-server community schule ro', 'snmp-server location Rack 1']).topology;
    net.topology = cli(net.topology, r, ['enable', 'conf t', 'snmp-server community schule ro', 'snmp-server contact Informatik', 'snmp-server host 192.168.1.10 version 2c schule']).topology;
    expect(runningConfig(getDevice(net.topology, r)!)).toEqual(expect.arrayContaining(['snmp-server community schule ro', 'snmp-server contact Informatik', 'snmp-server host 192.168.1.10 version 2c schule']));
    net.topology = unwrap(setSnmpManager(net.topology, server, { community: 'schule', targets: ['192.168.1.1', '192.168.1.2'], interval: 10 }));
    const sim = new Simulation(net.topology);
    sim.runUntil(6000);
    const manager = sim.getDeviceState(server).snmpManager!;
    const router = manager.devices.find((d) => d.target === '192.168.1.1')!;
    expect(router).toMatchObject({ status: 'ok', name: 'R1' });
    expect(router.interfaces?.[0]).toMatchObject({ descr: 'eth0', up: true });
    expect(router.interfaces?.[0]!.in).toBeGreaterThan(0);
    expect(router.interfaces?.[1]).toMatchObject({ descr: 'eth1', up: false });
    const swState = manager.devices.find((d) => d.target === '192.168.1.2')!;
    expect(swState).toMatchObject({ status: 'ok', name: 'SW1', location: 'Rack 1' });
    // coldStart nach dem Start.
    expect(manager.traps.map((t) => t.trap)).toContain('coldStart');
    // Kabel zum PC ziehen ist kein Router-Anschluss; Router-Anschluss eth0 abschalten → linkDown.
    sim.updateTopology(cli(sim.topology, r, ['enable', 'conf t', 'interface eth0', 'shutdown']).topology);
    sim.runUntil(sim.now + 100);
    // Der Anschluss ist aus: Trap kommt nicht mehr an (kein Weg zum Manager) – aber er wurde gesendet.
    expect(sim.getDeviceState(r).snmpAgent!.traps).toBeGreaterThanOrEqual(2);
    const show = cli(sim.topology, r, ['enable', 'show snmp']).output.join('\n');
    expect(show).toContain('Community: schule');
  });

  it('falsche Community: keine Antwort, Zähler und authenticationFailure-Trap', () => {
    const { net, server, r } = build();
    net.topology = unwrap(setSnmp(net.topology, r, { community: 'geheim', trapHost: '192.168.1.10' }));
    net.topology = unwrap(setSnmpManager(net.topology, server, { community: 'public', targets: ['192.168.1.1'] }));
    const sim = new Simulation(net.topology);
    sim.runUntil(6000);
    const manager = sim.getDeviceState(server).snmpManager!;
    expect(manager.devices[0]!.status).toBe('timeout');
    expect(manager.traps.map((t) => t.trap)).toContain('authenticationFailure');
    expect(sim.getDeviceState(r).snmpAgent!.badCommunity).toBeGreaterThan(0);
  });

  it('kodiert SNMP in BER (Community im Klartext sichtbar)', () => {
    const { net, server, r } = build();
    net.topology = unwrap(setSnmp(net.topology, r, { community: 'public' }));
    net.topology = unwrap(setSnmpManager(net.topology, server, { community: 'public', targets: ['192.168.1.1'] }));
    const sim = new Simulation(net.topology);
    sim.runUntil(4000);
    const entry = sim.getPacketLog().find((e) => e.frame.payload.kind === 'ipv4' && e.frame.payload.payload.kind === 'udp' && e.frame.payload.payload.payload.kind === 'snmp');
    const wire = dissect(entry!.frame, 'tp');
    const layer = wire.layers.find((l) => l.protocol === 'SNMP')!;
    const bytes = [...wire.bytes.slice(layer.start, layer.start + layer.length)];
    expect(bytes[0]).toBe(0x30);
    expect(String.fromCharCode(...bytes)).toContain('public');
    expect(layer.fields.find((f) => f.key === 'snmp.varbind')?.value).toBe(OID.sysName);
  });
});

group('TFTP und Konfigurationssicherung', () => {
  it('copy running-config tftp:// legt die Konfiguration auf dem TFTP-Server ab; copy tftp:// running-config holt sie zurück', () => {
    const { net, server, r } = build();
    net.topology = unwrap(setHostService(net.topology, server, 'tftpServer', true));
    const put = cli(net.topology, r, ['enable', 'copy running-config tftp://192.168.1.10/R1-confg']);
    expect(put.actions[0]).toMatchObject({ kind: 'tftp', op: 'put', server: '192.168.1.10', file: 'R1-confg' });
    const sim = new Simulation(net.topology);
    const action = put.actions[0] as { op: 'put'; server: string; file: string; content: string };
    sim.tftp(r, action);
    sim.runUntil(3000);
    expect(codes(sim, r)).toContain('tftp.copied');
    const stored = getDevice(sim.topology, server)!.files!.find((f) => f.name === 'R1-confg')!;
    expect(stored.content).toContain('hostname R1');
    expect(stored.kind).toBe('config');
    // Die Oberfläche übernimmt die abgelegte Datei ins Projekt.
    const changes = sim.takePersisted();
    expect(changes).toHaveLength(1);
    expect(sim.takePersisted()).toHaveLength(0);
    expect(changes.reduce((t, c) => c(t), net.topology).devices.find((d) => d.id === server)!.files).toHaveLength(1);
    // Lange Konfiguration: mehrere Blöcke zu 512 Bytes.
    const log = sim.getPacketLog().map((e) => describe(sim.topology, e));
    expect(log.some((l) => l.includes('TFTP WRQ'))).toBe(true);
    expect(log.filter((l) => l.startsWith('R1→SW1 TFTP DATA')).length).toBe(Math.floor(stored.content.length / 512) + 1);
    // Grössere Datei: mehrere Blöcke zu 512 Bytes, der letzte kürzer.
    sim.tftp(r, { op: 'put', server: '192.168.1.10', file: 'gross', content: 'x'.repeat(1300) });
    sim.runUntil(sim.now + 3000);
    expect(getDevice(sim.topology, server)!.files!.find((f) => f.name === 'gross')!.content).toHaveLength(1300);
    const blocks = sim.getPacketLog().map((e) => describe(sim.topology, e)).filter((l) => l.startsWith('R1→SW1 TFTP DATA'));
    expect(blocks.slice(-3).map((l) => l.split(' ')[3])).toEqual(['1', '2', '3']);

    // Konfiguration ändern, dann aus der Sicherung zurückholen (zusammenführen).
    sim.updateTopology(cli(sim.topology, r, ['enable', 'conf t', 'hostname Kaputt']).topology);
    const get = cli(sim.topology, r, ['enable', 'copy tftp://192.168.1.10/R1-confg running-config']);
    sim.tftp(r, get.actions[0] as { op: 'get'; server: string; file: string; into: 'running' });
    sim.runUntil(sim.now + 3000);
    expect(getDevice(sim.topology, r)!.name).toBe('R1');
  });

  it('meldet fehlende Dateien und einen fehlenden Dienst', () => {
    const { net, server, r } = build();
    net.topology = unwrap(setHostService(net.topology, server, 'tftpServer', true));
    const sim = new Simulation(net.topology);
    sim.tftp(r, { op: 'get', server: '192.168.1.10', file: 'fehlt', into: 'running' });
    sim.tftp(r, { op: 'put', server: '192.168.1.20', file: 'x', content: 'abc' });
    sim.runUntil(10_000);
    const failed = sim.getDeviceState(r).console.filter((l) => l.code === 'tftp.failed').map((l) => l.params?.error);
    expect(failed).toEqual(expect.arrayContaining(['notFound']));
    expect(failed.length).toBe(2);
  });

  it('lehnt Dateinamen mit Pfad ab', () => {
    const { net, r } = build();
    expect(cli(net.topology, r, ['enable', 'copy running-config tftp://192.168.1.10/../etc']).output.join()).toContain('Use a TFTP URL');
  });

  it('Server weist Pfade und zu grosse Dateien ab und legt nichts ab', () => {
    const { net, server, r } = build();
    net.topology = unwrap(setHostService(net.topology, server, 'tftpServer', true));
    const sim = new Simulation(net.topology);
    sim.tftp(r, { op: 'put', server: '192.168.1.10', file: '../etc/passwd', content: 'x' });
    sim.tftp(r, { op: 'put', server: '192.168.1.10', file: 'gross', content: 'x'.repeat(MAX_FILE_SIZE + 600) });
    sim.runUntil(30_000);
    const failed = sim.getDeviceState(r).console.filter((l) => l.code === 'tftp.failed').map((l) => l.params?.error);
    expect(failed.sort()).toEqual(['accessViolation', 'diskFull']);
    const stored = sim.takePersisted().reduce((t, change) => change(t), net.topology);
    expect(getDevice(stored, server)!.files ?? []).toHaveLength(0);
  });

  it('applyConfigText führt Zeilen im Konfigurationsmodus aus und meldet Fehler', () => {
    const { net, r } = build();
    const result = applyConfigText(net.topology, r, 'hostname Neu\ninterface eth1\n ip address 10.9.9.1/24\n!\nquatsch\nend');
    expect(getDevice(result.topology, r)!.name).toBe('Neu');
    expect(getDevice(result.topology, r)!.interfaces[1]!.ip).toBe('10.9.9.1');
    expect(result.errors).toHaveLength(1);
  });
});

group('Datensicherung', () => {
  it('sichert die Daten der Dienste über TCP und stellt sie wieder her', () => {
    const { net, server, pc } = build();
    net.webServer(pc, { '/index.html': '<h1>Hallo</h1>' });
    net.topology = unwrap(setHostService(net.topology, server, 'backupServer', true));
    net.topology = unwrap(setBackupJob(net.topology, pc, { server: '192.168.1.10', interval: 1, keep: 2 }));
    const sim = new Simulation(net.topology);
    sim.runUntil(8000);
    expect(codes(sim, pc)).toContain('backup.done');
    const backups = getDevice(sim.topology, server)!.files!.filter((f) => f.kind === 'backup');
    expect(backups).toHaveLength(1);
    expect(backups[0]!.name).toMatch(/^PC_2026\d{4}-\d{6}\.bak$/);
    expect(backups[0]!.from).toBe('PC');
    const log = sim.getPacketLog().map((e) => describe(sim.topology, e));
    expect(log.some((l) => l.includes('>873'))).toBe(true);
    // Nach drei Minuten: höchstens zwei Sicherungen (aufbewahren: 2).
    sim.runUntil(8000 + 3 * 60_000);
    expect(getDevice(sim.topology, server)!.files!.filter((f) => f.kind === 'backup')).toHaveLength(2);

    // Webseite «gelöscht», dann aus der Sicherung zurückholen.
    const damaged = { ...sim.topology, devices: sim.topology.devices.map((d) => (d.id === pc ? { ...d, webServer: { files: [] } } : d)) };
    sim.updateTopology(damaged);
    const name = getDevice(sim.topology, server)!.files!.filter((f) => f.kind === 'backup').at(-1)!.name;
    sim.restoreBackup(pc, name);
    sim.runUntil(sim.now + 2000);
    expect(codes(sim, pc)).toContain('backup.restored');
    expect(getDevice(sim.topology, pc)!.webServer!.files[0]!.content).toBe('<h1>Hallo</h1>');
  });

  it('ohne Sicherungsserver schlägt die Sicherung fehl', () => {
    const { net, pc } = build();
    net.webServer(pc, { '/index.html': 'x' });
    net.topology = unwrap(setBackupJob(net.topology, pc, { server: '192.168.1.10' }));
    const sim = new Simulation(net.topology);
    sim.runUntil(10_000);
    expect(codes(sim, pc)).toContain('backup.failed');
  });

  it('Datei-Ablage begrenzt Namen und Grösse', () => {
    const { net, server } = build();
    expect(storeFile(net.topology, server, { name: '../x', kind: 'config', content: '' }).ok).toBe(false);
    expect(storeFile(net.topology, server, { name: 'a', kind: 'config', content: 'x'.repeat(300_000) }).ok).toBe(false);
  });
});

group('VPN auf der Befehlszeile', () => {
  it('richtet einen Tunnel ein, zeigt ihn in der running-config und entfernt ihn wieder', () => {
    const { net, r } = build();
    const done = cli(net.topology, r, ['enable', 'conf t', 'crypto vpn "Zürich – Bern" peer 203.0.113.2 local 192.168.1.0/24 remote 192.168.2.0/24 key "geheim 1"', 'do show crypto session']);
    const vpn = getDevice(done.topology, r)!.vpn!;
    expect(vpn).toEqual([{ name: 'Zürich – Bern', peer: '203.0.113.2', local: '192.168.1.0/24', remote: '192.168.2.0/24', key: 'geheim 1' }]);
    const line = runningConfig(getDevice(done.topology, r)!).find((l) => l.startsWith('crypto vpn'))!;
    expect(line).toBe('crypto vpn "Zürich – Bern" peer 203.0.113.2 local 192.168.1.0/24 remote 192.168.2.0/24 key "geheim 1"');
    expect(done.output.join('\n')).toContain('Tunnel: Zürich – Bern');
    // Die running-config lässt sich wieder einlesen.
    const again = applyConfigText({ ...done.topology, devices: done.topology.devices.map((d) => (d.id === r ? { ...d, vpn: undefined } : d)) }, r, line);
    expect(getDevice(again.topology, r)!.vpn).toEqual(vpn);
    const removed = cli(done.topology, r, ['enable', 'conf t', 'no crypto vpn "Zürich – Bern"']);
    expect(getDevice(removed.topology, r)!.vpn).toBeUndefined();
    expect(cli(net.topology, r, ['enable', 'conf t', 'crypto vpn X peer 1.2.3.4']).output.join()).toContain('Usage');
  });
});

group('Projektdatei', () => {
  it('speichert und liest NTP, SNMP, Dienste, Sicherungsjob und Dateien', () => {
    const { net, server, r } = build();
    let t = net.topology;
    t = unwrap(setNtp(t, r, '192.168.1.10'));
    t = unwrap(setSnmp(t, r, { community: 'public', trapHost: '192.168.1.10', location: 'Raum 1' }));
    t = unwrap(setHostService(t, server, 'tftpServer', true));
    t = unwrap(setHostService(t, server, 'backupServer', true));
    t = unwrap(setHostService(t, server, 'ntpServer', true));
    t = unwrap(setSnmpManager(t, server, { community: 'public', targets: ['192.168.1.1'] }));
    t = unwrap(setBackupJob(t, server, { server: '192.168.1.11', interval: 30 }));
    t = unwrap(storeFile(t, server, { name: 'R1-confg', kind: 'config', content: 'hostname R1', from: '192.168.1.1' }));
    const parsed = parseProject(serializeProject(t));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(getDevice(parsed.topology, server)).toEqual(getDevice(t, server));
    expect(getDevice(parsed.topology, r)).toEqual(getDevice(t, r));
    // Beschädigte Werte werden abgelehnt.
    const bad = serializeProject(t).replace('"R1-confg"', '"../R1"');
    expect(parseProject(bad).ok).toBe(false);
  });
});

group('Flussdaten-Export (NetFlow v9 / IPFIX)', () => {
  it('richtet den Export per CLI ein und zeigt ihn an', () => {
    const { net, r } = build();
    const after = cli(net.topology, r, [
      'enable',
      'configure terminal',
      'ip flow-export destination 192.168.1.10',
      'ip flow-export version 9',
      'ip flow-export active-timeout 120',
      'end',
      'show flow exporter',
    ]);
    expect(getDevice(after.topology, r)!.flowExport).toEqual({ collector: '192.168.1.10', protocol: 'netflow9', activeTimeout: 120 });
    const text = after.output.join('\n');
    expect(text).toContain('192.168.1.10 (udp 2055)');
    expect(text).toContain('NetFlow v9');
  });

  it('erscheint in der running-config und überlebt das erneute Anwenden', () => {
    const { net, r } = build();
    const set = cli(net.topology, r, ['enable', 'configure terminal', 'ip flow-export destination 198.51.100.7', 'ip flow-export version ipfix', 'end']);
    const cfg = runningConfig(getDevice(set.topology, r)!);
    expect(cfg).toContain('ip flow-export destination 198.51.100.7');
    expect(cfg).toContain('ip flow-export version ipfix');
    const reapplied = applyConfigText(net.topology, r, cfg.join('\n'));
    expect(getDevice(reapplied.topology, r)!.flowExport).toEqual({ collector: '198.51.100.7', protocol: 'ipfix' });
  });

  it('erfasst weitergeleiteten Verkehr und meldet ihn als Flüsse an den Collector', () => {
    // Zwei Subnetze mit Router dazwischen; B ist zugleich der Collector (Flussanalyse).
    const net = new NetBuilder();
    const a = net.host('A', '192.168.1.10', '24', '192.168.1.1');
    const b = net.host('B', '192.168.2.10', '24', '192.168.2.1');
    const r = net.router('R1', ['192.168.1.1/24', '192.168.2.1/24']);
    net.link(a, r);
    net.link(b, r);
    net.topology = unwrap(setHostService(net.topology, b, 'flowCollector', true));
    // Exporter mit kurzem inaktivem Timeout, damit der Fluss rasch exportiert wird.
    net.topology = cli(net.topology, r, ['enable', 'configure terminal', 'ip flow-export destination 192.168.2.10', 'ip flow-export version 9', 'ip flow-export idle-timeout 2', 'end']).topology;

    const sim = new Simulation(net.topology);
    sim.ping(a, '192.168.2.10', 1, undefined, { count: 3 }); // A -> B, über R1 geroutet
    sim.runUntil(4000); // Pakete laufen durch R1
    expect(sim.getDeviceState(r).flowExporter!.activeFlows).toBeGreaterThan(0);
    sim.interrupt(a); // Ping beenden, damit der Fluss ruhig wird
    sim.runUntil(12_000); // inaktives Timeout läuft ab -> Export an den Collector

    const collector = sim.getDeviceState(b).flowCollector!;
    expect(collector.totalFlows).toBeGreaterThan(0);
    const fromA = collector.flows.find((f) => f.src === '192.168.1.10' && f.dst === '192.168.2.10');
    expect(fromA).toBeTruthy();
    expect(fromA!.protocol).toBe(1); // ICMP
    expect(fromA!.bytes).toBeGreaterThan(0);
    expect(collector.exporters.some((e) => e.address === '192.168.2.1')).toBe(true);

    // Das Export-Paket liegt im Mitschnitt (echtes NetFlow-v9-Datagramm).
    const exported = sim.getPacketLog().some((e) => {
      const ip = e.frame.payload;
      if (ip.kind !== 'ipv4') return false;
      const udp = ip.payload;
      return udp.kind === 'udp' && udp.payload.kind === 'flow';
    });
    expect(exported).toBe(true);
  });
});
