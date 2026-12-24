import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseProject, serializeProject } from '../io/project';
import { Simulation } from '../sim/simulation';
import { NetBuilder, unwrap } from '../sim/testing';
import { cablesOf, configureHost, connect, setCableLength, setCableLoss, setDirectoryClient, setDirectoryServer, setDot1x, setDot1xSupplicant, setRadiusClient, setRadiusServer, setSvi, setWifiClient, setWlan, setWlanProfile } from '../model/topology';
import { evaluateGoal, evaluateTasks, type TaskSet } from './tasks';

const load = (name: string) => {
  const result = parseProject(readFileSync(join(__dirname, '../../../docs/aufgaben', name), 'utf8'));
  if (!result.ok || !result.tasks) throw new Error(`${name} hat keine Aufgaben`);
  return { topology: result.topology, tasks: result.tasks };
};

const passed = (results: { id: string; passed: boolean }[]) => results.filter((r) => r.passed).map((r) => r.id);

describe('Musteraufgabe "Netz mit zwei Subnetzen aufbauen" (Abnahme M6)', () => {
  it('ist im Startzustand nicht erfüllt', () => {
    const { topology, tasks } = load('zwei-subnetze.json');
    const results = evaluateTasks(topology, tasks);
    expect(passed(results)).toEqual([]);
    expect(results.find((r) => r.id === 'kabel-pc1')?.reason).toEqual({ code: 'notConnected', params: { a: 'PC 1', b: 'Router 1' } });
    expect(results.find((r) => r.id === 'netz-pc1')?.reason?.code).toBe('noAddress');
  });

  it('ist mit der Lösung erfüllt, bis auf den selbst gesendeten Ping', () => {
    const { topology, tasks } = load('zwei-subnetze-loesung.json');
    const results = evaluateTasks(topology, tasks);
    expect(passed(results)).toEqual(['kabel-pc1', 'kabel-pc2', 'netz-pc1', 'netz-pc2', 'verschieden', 'gw-pc1', 'gw-pc2', 'ping']);
    expect(results.find((r) => r.id === 'selbst-gepingt')?.reason?.code).toBe('packetNotSeen');

    // Hat die Lernende selbst gepingt, ist auch das letzte Ziel erfüllt.
    const live = new Simulation(topology);
    live.ping('d1', '192.168.2.10');
    live.runUntilIdle();
    expect(evaluateTasks(topology, tasks, live.getPacketLog()).every((r) => r.passed)).toBe(true);
  });

  it('erkennt typische Fehler: falsches Netz und fehlendes Gateway', () => {
    const { topology, tasks } = load('zwei-subnetze-loesung.json');
    const broken = {
      ...topology,
      devices: topology.devices.map((d) => {
        if (d.name === 'PC 2') {
          const { gateway: _g, ...rest } = d;
          return { ...rest, interfaces: [{ ...d.interfaces[0]!, ip: '192.168.1.20' }] };
        }
        return d;
      }),
    };
    const results = evaluateTasks(broken, tasks);
    expect(results.find((r) => r.id === 'netz-pc2')?.reason).toMatchObject({
      code: 'wrongNetwork',
      params: { actual: '192.168.1.0/24', expected: '192.168.2.0/24' },
    });
    expect(results.find((r) => r.id === 'gw-pc2')?.reason?.code).toBe('noGateway');
    expect(results.find((r) => r.id === 'verschieden')?.passed).toBe(false);
    expect(results.find((r) => r.id === 'ping')?.passed).toBe(false);
  });

  it('bleibt beim Speichern und Laden erhalten', () => {
    const { topology, tasks } = load('zwei-subnetze.json');
    expect(parseProject(serializeProject(topology, tasks))).toEqual({ ok: true, topology, tasks });
  });
});

describe('Prüfbausteine', () => {
  const goal = (check: TaskSet['goals'][number]['check']) => ({ id: 'x', text: 'x', check });

  it('findet Geräte unabhängig von Gross-/Kleinschreibung und meldet fehlende', () => {
    const net = new NetBuilder();
    net.host('Server', '10.0.0.1');
    expect(evaluateGoal(net.topology, goal({ type: 'inNetwork', device: 'server', network: '10.0.0.0/24' })).passed).toBe(true);
    expect(evaluateGoal(net.topology, goal({ type: 'gateway', device: 'Client' })).reason).toEqual({
      code: 'deviceMissing',
      params: { name: 'Client' },
    });
  });

  it('zählt Geräte', () => {
    const net = new NetBuilder();
    net.add('switch', 'S1');
    net.host('A', '10.0.0.1');
    expect(evaluateGoal(net.topology, goal({ type: 'deviceCount', deviceType: 'switch', min: 1 })).passed).toBe(true);
    expect(evaluateGoal(net.topology, goal({ type: 'deviceCount', min: 3 })).reason?.code).toBe('tooFewDevices');
  });

  it('prüft DHCP, Webseiten und E-Mail in einer eigenen Simulation', () => {
    const net = new NetBuilder();
    const server = net.host('Server', '192.168.0.2');
    net.dhcpServer(server, { start: '192.168.0.100', end: '192.168.0.110', dns: '192.168.0.2', leaseTime: 600 });
    net.dnsRecord(server, 'www', 'A', '192.168.0.2');
    net.dnsRecord(server, 'mail', 'A', '192.168.0.2');
    net.webServer(server, { '/index.html': 'hallo' });
    net.mailServer(server, 'schule.example', ['anna', 'ben']);
    const client = net.dhcpClient('Notebook');
    net.mailAccount(client, 'anna@schule.example', 'mail');
    net.link(server, client);
    const t = net.topology;
    expect(evaluateGoal(t, goal({ type: 'dhcpLease', device: 'Notebook' })).passed).toBe(true);
    expect(evaluateGoal(t, goal({ type: 'http', from: 'Notebook', url: 'http://www/' })).passed).toBe(true);
    expect(evaluateGoal(t, goal({ type: 'http', from: 'Notebook', url: 'http://www/fehlt.html', status: 404 })).passed).toBe(true);
    expect(evaluateGoal(t, goal({ type: 'mail', from: 'Notebook', to: 'ben@schule.example' })).passed).toBe(true);
    expect(evaluateGoal(t, goal({ type: 'mail', from: 'Notebook', to: 'niemand@schule.example' })).passed).toBe(false);
    expect(evaluateGoal(t, goal({ type: 'ping', from: 'Server', to: 'Notebook' })).passed).toBe(true);
  });

  it('prüft Kabel: Länge und Dämpfung (Elektronik-Kurs)', () => {
    const net = new NetBuilder();
    const a = net.host('PC A', '192.168.0.1');
    const b = net.host('PC B', '192.168.0.2');
    net.link(a, b);
    const t0 = net.topology;
    expect(evaluateGoal(t0, goal({ type: 'cable', a: 'PC A', b: 'PC B', length: 100 })).reason?.code).toBe('cableShort');
    expect(evaluateGoal(t0, goal({ type: 'cable', a: 'PC A', b: 'PC B', loss: 40 })).reason?.code).toBe('cableLoss');
    const cid = cablesOf(t0, a)[0]!.id;
    const t1 = unwrap(setCableLength(unwrap(setCableLoss(t0, cid, 50)), cid, 200));
    expect(evaluateGoal(t1, goal({ type: 'cable', a: 'PC A', b: 'PC B', length: 100 })).passed).toBe(true);
    expect(evaluateGoal(t1, goal({ type: 'cable', a: 'PC A', b: 'PC B', loss: 40 })).passed).toBe(true);
    expect(evaluateGoal(t0, goal({ type: 'cable', a: 'PC A', b: 'Fehlt' })).reason?.code).toBe('deviceMissing');
  });

  it('prüft die 802.1X-Anmeldung: Supplicant, geschützter Port, richtiges Passwort', () => {
    const net = new NetBuilder();
    const pc1 = net.host('PC 1', '192.168.1.10', '24', '192.168.1.1');
    const pc3 = net.host('PC 3', '192.168.1.12', '24', '192.168.1.1');
    const radius = net.add('server', 'RADIUS');
    net.apply((t) => configureHost(t, radius, { ip: '192.168.1.5', mask: '24', gateway: '192.168.1.1' }));
    const sw = net.add('l3switch', 'Switch');
    net.link(pc1, sw); // Switch-Port 0
    net.link(radius, sw); // Switch-Port 1
    net.link(pc3, sw); // Switch-Port 2 (ohne 802.1X)
    net.apply((t) => setSvi(t, sw, 1, '192.168.1.1', '24'));
    net.apply((t) => setDot1x(t, sw, 0, true)); // nur der Port von PC 1 ist geschützt
    net.apply((t) => setRadiusServer(t, radius, { secret: 'r-geheim', users: [{ user: 'alice', pass: 'geheim' }] }));
    net.apply((t) => setRadiusClient(t, sw, '192.168.1.5', 'r-geheim'));
    const base = net.topology;
    // Ohne Supplicant: nicht eingerichtet.
    expect(evaluateGoal(base, goal({ type: 'dot1x', device: 'PC 1' })).reason?.code).toBe('notSupplicant');
    // Supplicant auf einem nicht geschützten Port.
    const onOpen = unwrap(setDot1xSupplicant(base, pc3, { user: 'alice', pass: 'geheim' }));
    expect(evaluateGoal(onOpen, goal({ type: 'dot1x', device: 'PC 3' })).reason?.code).toBe('portNotProtected');
    // Falsches Passwort: der RADIUS-Server lehnt ab, der Port bleibt zu.
    const wrong = unwrap(setDot1xSupplicant(base, pc1, { user: 'alice', pass: 'falsch' }));
    expect(evaluateGoal(wrong, goal({ type: 'dot1x', device: 'PC 1' })).reason?.code).toBe('dot1xUnauthorized');
    // Richtige Anmeldung: der Port schaltet frei.
    const ok = unwrap(setDot1xSupplicant(base, pc1, { user: 'alice', pass: 'geheim' }));
    expect(evaluateGoal(ok, goal({ type: 'dot1x', device: 'PC 1' })).passed).toBe(true);
  });

  it('prüft die zentrale Anmeldung am Verzeichnisdienst (LDAP/Kerberos)', () => {
    const net = new NetBuilder();
    const pc = net.host('PC 1', '192.168.1.10', '24', '192.168.1.1');
    const srv = net.add('server', 'Verzeichnis');
    net.apply((t) => configureHost(t, srv, { ip: '192.168.1.5', mask: '24', gateway: '192.168.1.1' }));
    const sw = net.add('switch', 'Switch');
    net.link(pc, sw);
    net.link(srv, sw);
    net.apply((t) => setDirectoryServer(t, srv, { realm: 'EXAMPLE', secret: 'kdc-geheim', users: [{ user: 'alice', pass: 'geheim' }] }));
    const base = net.topology;
    // Ohne Client-Konfiguration: nicht eingerichtet.
    expect(evaluateGoal(base, goal({ type: 'directoryLogin', device: 'PC 1' })).reason?.code).toBe('notDirectoryClient');
    // Falsches Passwort: die Anmeldung schlägt fehl.
    const wrong = unwrap(setDirectoryClient(base, pc, { server: '192.168.1.5', realm: 'EXAMPLE', user: 'alice', pass: 'falsch', method: 'kerberos' }));
    expect(evaluateGoal(wrong, goal({ type: 'directoryLogin', device: 'PC 1' })).reason?.code).toBe('directoryNotLoggedIn');
    // Richtige Anmeldung (Kerberos).
    const ok = unwrap(setDirectoryClient(base, pc, { server: '192.168.1.5', realm: 'EXAMPLE', user: 'alice', pass: 'geheim', method: 'kerberos' }));
    expect(evaluateGoal(ok, goal({ type: 'directoryLogin', device: 'PC 1' })).passed).toBe(true);
    // Falsches Verfahren verlangt.
    expect(evaluateGoal(ok, goal({ type: 'directoryLogin', device: 'PC 1', method: 'ldap' })).reason?.code).toBe('directoryWrongMethod');
    // Falscher Benutzer verlangt.
    expect(evaluateGoal(ok, goal({ type: 'directoryLogin', device: 'PC 1', user: 'bob' })).reason?.code).toBe('directoryWrongUser');
  });

  it('prüft WLAN: SSID-VLAN, Sicherheitsverfahren und Beitritt', () => {
    const net = new NetBuilder();
    const wlc = net.add('wlc', 'WLC');
    const ap = net.add('accesspoint', 'AP1');
    const nb = net.add('notebook', 'NB1');
    let t = net.topology;
    // Controller-Profil «Firma» ins VLAN 20, WPA2-Enterprise.
    t = unwrap(setWlanProfile(t, wlc, { id: 1, name: 'FIRMA', ssid: 'Firma', security: 'wpa2-enterprise', radius: '192.168.1.10', vlan: 20, band: 'both' }));
    // Eigenständiger AP «Schule», WPA2-Personal; Notebook mit passendem Passwort, drahtlos verbunden.
    t = unwrap(setWlan(t, ap, { ssid: 'Schule', password: 'geheim123', band: '5', channel: 36 }));
    t = unwrap(setWifiClient(t, nb, { ssid: 'Schule', password: 'geheim123' }));
    t = unwrap(connect(t, nb, ap, 'wireless')).topology;

    expect(evaluateGoal(t, goal({ type: 'ssidVlan', ssid: 'Firma', vlan: 20 })).passed).toBe(true);
    expect(evaluateGoal(t, goal({ type: 'ssidVlan', ssid: 'Firma', vlan: 30 })).reason?.code).toBe('ssidWrongVlan');
    expect(evaluateGoal(t, goal({ type: 'ssidVlan', ssid: 'Gibt-es-nicht', vlan: 20 })).reason?.code).toBe('ssidUnknown');
    expect(evaluateGoal(t, goal({ type: 'wlanSecurity', ssid: 'Firma', security: 'wpa2-enterprise' })).passed).toBe(true);
    expect(evaluateGoal(t, goal({ type: 'wlanSecurity', ssid: 'Schule', security: 'wpa2' })).passed).toBe(true);
    expect(evaluateGoal(t, goal({ type: 'wlanSecurity', ssid: 'Schule', security: 'wpa3' })).reason?.code).toBe('wlanWrongSecurity');
    expect(evaluateGoal(t, goal({ type: 'wlanJoined', device: 'NB1', ssid: 'Schule' })).passed).toBe(true);
    expect(evaluateGoal(t, goal({ type: 'wlanJoined', device: 'NB1', ssid: 'Firma' })).reason?.code).toBe('wlanWrongSsid');
    // Falsches Passwort: der Funk-Link steht nicht, also kein Beitritt.
    const wrong = unwrap(setWifiClient(t, nb, { ssid: 'Schule', password: 'falsch123' }));
    expect(evaluateGoal(wrong, goal({ type: 'wlanJoined', device: 'NB1', ssid: 'Schule' })).reason?.code).toBe('wlanNotJoined');
  });

  it('lehnt Aufgabendateien mit unbekannten Prüfungen ab', () => {
    const { topology, tasks } = load('zwei-subnetze.json');
    const file = JSON.parse(serializeProject(topology, tasks));
    file.tasks.goals[0].check = { type: 'eval', code: 'alert(1)' };
    expect(parseProject(JSON.stringify(file))).toEqual({
      ok: false,
      error: { code: 'invalidStructure', params: { path: 'tasks.goals[0].check.type' } },
    });
  });
});

describe('Lernziel «Adresse» mit IPv6', async () => {
  const { addDevice, connect, configureHost6, emptyTopology, setInterfaceDhcp6, setInterfaceIpv6, setIpMode } = await import('../model/topology');
  const unwrap = <T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T => {
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    return r.value;
  };
  const net = (dhcp6: boolean) => {
    let t = unwrap(setIpMode(emptyTopology(), 'ipv6'));
    const r = unwrap(addDevice(t, 'router', 'R', { x: 0, y: 0 }));
    const pc = unwrap(addDevice(r.topology, 'pc', 'PC', { x: 200, y: 0 }));
    t = unwrap(connect(pc.topology, r.id, pc.id, 'tp')).topology;
    t = unwrap(setInterfaceIpv6(t, r.id, 0, '2001:db8:acad:10::1/64'));
    if (dhcp6) t = unwrap(setInterfaceDhcp6(t, r.id, 0, true));
    return unwrap(configureHost6(t, pc.id, { auto: true }));
  };
  const goal = (address: string, origin?: 'manual' | 'slaac' | 'dhcpv6', device = 'PC') => ({ id: 'a', text: '', check: { type: 'address' as const, device, address, ...(origin ? { origin } : {}) } });

  it('erkennt feste Adressen unabhängig von der Schreibweise', () => {
    const t = net(false);
    expect(evaluateGoal(t, goal('2001:0DB8:ACAD:0010:0000:0000:0000:0001/64', undefined, 'R')).passed).toBe(true);
    expect(evaluateGoal(t, goal('2001:db8:acad:10::1/64', 'manual', 'R')).passed).toBe(true);
    expect(evaluateGoal(t, goal('2001:db8:acad:10::1/56', undefined, 'R')).reason?.code).toBe('addressMissing');
    expect(evaluateGoal(t, goal('2001:db8:acad:10::5/64', 'manual')).reason?.code).toBe('addressMissing');
  });

  it('unterscheidet SLAAC und DHCPv6', () => {
    const slaac = net(false);
    expect(evaluateGoal(slaac, goal('2001:db8:acad:10::/64', 'slaac')).passed).toBe(true);
    expect(evaluateGoal(slaac, goal('2001:db8:acad:10::/64', 'dhcpv6')).reason).toEqual({ code: 'addressNotLearned', params: { name: 'PC', network: '2001:db8:acad:10::/64', origin: 'DHCPv6' } });
    expect(evaluateGoal(slaac, goal('2001:db8:acad:20::/64', 'slaac')).passed).toBe(false);
    const dhcp = net(true);
    expect(evaluateGoal(dhcp, goal('2001:db8:acad:10::/64', 'dhcpv6')).passed).toBe(true);
  });

  it('liest die Herkunft aus Aufgabendateien und lehnt Unbekanntes ab', () => {
    const t = net(false);
    const tasks: TaskSet = { title: 'x', goals: [goal('2001:db8:acad:10::/64', 'slaac')] };
    const back = parseProject(serializeProject(t, tasks));
    expect(back.ok && back.tasks?.goals[0]?.check).toEqual({ type: 'address', device: 'PC', address: '2001:db8:acad:10::/64', origin: 'slaac' });
    const bad = JSON.parse(serializeProject(t, tasks));
    bad.tasks.goals[0].check.origin = 'magic';
    expect(parseProject(JSON.stringify(bad)).ok).toBe(false);
  });
});

describe('Lernziel «selbst ausgelöstes Paket»', () => {
  it('erkennt Protokolle mit Kleinbuchstaben im Namen (ICMPv6, DHCPv6)', async () => {
    const { NetBuilder: Builder } = await import('../sim/testing');
    const { configureHost6, setIpMode } = await import('../model/topology');
    const net = new Builder();
    const a = net.add('pc', 'A');
    const b = net.add('pc', 'B');
    net.link(a, b);
    net.apply((t) => setIpMode(t, 'ipv6'));
    net.apply((t) => configureHost6(t, a, { auto: false, address: '2001:db8::1/64' }));
    net.apply((t) => configureHost6(t, b, { auto: false, address: '2001:db8::2/64' }));
    const sim = new Simulation(net.topology);
    sim.runUntil(2000);
    sim.ping(a, '2001:db8::2');
    sim.runUntil(sim.now + 5000);
    for (const protocol of ['ICMPv6', 'icmpv6']) {
      expect(evaluateGoal(net.topology, { id: 'p', text: '', check: { type: 'packetSeen', protocol, from: 'A' } }, sim.getPacketLog()).passed).toBe(true);
    }
  });
});
