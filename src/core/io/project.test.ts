import { describe, expect, it } from 'vitest';
import { addDevice, connect, emptyTopology, setFlowExport, setHostService, setInterfaceDuplex, setLldp, setMetricsServer, setSlaProbe, setSyslog, setSyslogServer, setSyslogTransport, setWlan, setWifiClient, setWlanProfile, type Result } from '../model/topology';
import type { DeviceType, Topology } from '../model/types';
import { NetBuilder, unwrap as u } from '../sim/testing';
import { FORMAT_VERSION, parseProject, serializeProject } from './project';

function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
}

/** Abnahmekriterium M1: 2 Clients, 1 Switch. */
function sampleNetwork(): Topology {
  let t = emptyTopology();
  const place = (type: DeviceType, name: string, x: number, y: number) => {
    t = unwrap(addDevice(t, type, name, { x, y })).topology;
  };
  place('notebook', 'Client 1', 0, 0);
  place('notebook', 'Client 2', 200, 0);
  place('switch', 'Switch 1', 100, 150);
  t = unwrap(connect(t, 'd1', 'd3')).topology;
  t = unwrap(connect(t, 'd2', 'd3')).topology;
  return t;
}

function fileWith(change: (file: any) => void): string {
  const file = JSON.parse(serializeProject(sampleNetwork()));
  change(file);
  return JSON.stringify(file);
}

describe('Projektdatei', () => {
  it('lässt sich speichern und unverändert wieder laden', () => {
    const t = sampleNetwork();
    const text = serializeProject(t);
    expect(JSON.parse(text).meta).toEqual({ format: 'netzwerk-simulator', version: FORMAT_VERSION });
    expect(parseProject(text)).toEqual({ ok: true, topology: t });
  });

  it('bewahrt die neuen NMS-Felder beim Speichern und Laden (stabiles Format für statische Regeln)', () => {
    const net = new NetBuilder();
    const server = net.host('Log', '192.168.1.10', '24', '192.168.1.1');
    const r = net.router('R1', ['192.168.1.1/24', '10.0.0.1/30']);
    const sw = net.add('switch', 'SW1');
    net.link(server, sw);
    net.link(r, sw);
    let t = net.topology;
    // Server: Syslog-Server, Flow-Collector, Metrik-Exporter und Metrik-Server mit Alarmregel.
    t = u(setSyslogServer(t, server, true));
    t = u(setHostService(t, server, 'flowCollector', true));
    t = u(setHostService(t, server, 'metricsExporter', true));
    t = u(setMetricsServer(t, server, { targets: ['192.168.1.1'], interval: 10, rules: [{ name: 'down', metric: 'up', op: '<', threshold: 1, for: 30 }] }));
    // Router: Flussdaten-Export, LLDP, IP SLA, Syslog über TLS.
    t = u(setFlowExport(t, r, { collector: '192.168.1.10', protocol: 'ipfix', activeTimeout: 60, idleTimeout: 15 }));
    t = u(setLldp(t, r, true));
    t = u(setSlaProbe(t, r, { id: 1, target: '192.168.1.10', interval: 5 }));
    t = u(setSyslog(t, r, '192.168.1.10'));
    t = u(setSyslogTransport(t, r, 'tls'));
    // Duplex fest am Server-Anschluss (auto wird nicht gespeichert).
    t = u(setInterfaceDuplex(t, server, 0, 'full'));
    expect(parseProject(serializeProject(t))).toEqual({ ok: true, topology: t });
  });

  it('bewahrt die WLAN-Sicherheitsfelder beim Speichern und Laden (Verfahren, RADIUS, Gäste-Isolation, 802.1X-Benutzer)', () => {
    const net = new NetBuilder();
    const ap = net.add('accesspoint', 'AP1');
    const nb = net.add('notebook', 'NB1');
    const wlc = net.add('wlc', 'WLC1');
    let t = net.topology;
    // Eigenständiger AP mit WPA3-Personal und Gäste-Isolation.
    t = u(setWlan(t, ap, { ssid: 'Schule', password: 'geheim123', security: 'wpa3', guest: true, band: '5', channel: 36 }));
    // Client mit 802.1X-Anmeldung (Enterprise).
    t = u(setWifiClient(t, nb, { ssid: 'Firma', user: 'mika', password: 'geheim123' }));
    // Controller-Profil mit WPA2-Enterprise (RADIUS) und ein offenes Gästenetz.
    t = u(setWlanProfile(t, wlc, { id: 1, name: 'FIRMA', ssid: 'Firma', security: 'wpa2-enterprise', radius: '192.168.1.10', vlan: 20, band: 'both' }));
    t = u(setWlanProfile(t, wlc, { id: 2, name: 'GAST', ssid: 'Gast', security: 'open', guest: true, vlan: 30, band: 'both' }));
    expect(parseProject(serializeProject(t))).toEqual({ ok: true, topology: t });
  });

  it('repariert den fehlenden Standardnamen alter Dateien («defaultName.server 1» → «Server 1»)', () => {
    let t = emptyTopology();
    for (const name of ['defaultName.server 1', 'defaultName.cpe 2', 'Server 3', 'defaultName.server 3']) t = unwrap(addDevice(t, 'server', name, { x: 0, y: 0 })).topology;
    const parsed = parseProject(serializeProject(t));
    if (!parsed.ok) throw new Error('parse');
    // «Server 3» gibt es schon: dieser Name bleibt, damit die Namen eindeutig bleiben.
    expect(parsed.topology.devices.map((d) => d.name)).toEqual(['Server 1', 'Internet-Box 2', 'Server 3', 'defaultName.server 3']);
  });

  it('erkennt kaputtes JSON und fremde Dateien', () => {
    expect(parseProject('{nicht json')).toMatchObject({ ok: false, error: { code: 'invalidJson' } });
    expect(parseProject('{"hello": 1}')).toMatchObject({ ok: false, error: { code: 'notAProject' } });
  });

  it('lehnt Dateien aus neueren Versionen ab', () => {
    const text = fileWith((f) => (f.meta.version = FORMAT_VERSION + 1));
    expect(parseProject(text)).toMatchObject({ ok: false, error: { code: 'unsupportedVersion' } });
  });

  it('nennt die fehlerhafte Stelle', () => {
    const cases: [(f: any) => void, string][] = [
      [(f) => (f.topology.devices[1].type = 'toaster'), 'topology.devices[1].type'],
      [(f) => (f.topology.devices[1].name = 'client 1'), 'topology.devices[1].name'],
      [(f) => (f.topology.devices[0].interfaces[0].mac = 'xx'), 'topology.devices[0].interfaces[0].mac'],
      [(f) => (f.topology.devices[2].interfaces = []), 'topology.devices[2].interfaces'],
      [(f) => (f.topology.cables[0].b.device = 'd99'), 'topology.cables[0].b.device'],
      [(f) => (f.topology.cables[1].b.iface = 0), 'topology.cables[1].b.iface'],
      [(f) => (f.topology.cables[0].b = f.topology.cables[0].a), 'topology.cables[0].b.iface'],
    ];
    for (const [change, path] of cases) {
      expect(parseProject(fileWith(change))).toEqual({ ok: false, error: { code: 'invalidStructure', params: { path } } });
    }
  });

  it('lädt IP-Konfigurationen und vereinheitlicht Masken', () => {
    const text = fileWith((f) => {
      f.topology.devices[0].interfaces[0].ip = '10.0.0.1';
      f.topology.devices[0].interfaces[0].mask = '/8';
      f.topology.devices[0].gateway = '10.0.0.254';
    });
    const result = parseProject(text);
    expect(result.ok && result.topology.devices[0]).toMatchObject({
      gateway: '10.0.0.254',
      interfaces: [{ ip: '10.0.0.1', mask: '255.0.0.0' }],
    });
  });

  it('lehnt unlesbare Adressen ab', () => {
    const text = fileWith((f) => (f.topology.devices[1].dns = 'dns.example'));
    expect(parseProject(text)).toEqual({
      ok: false,
      error: { code: 'invalidStructure', params: { path: 'topology.devices[1].dns' } },
    });
  });

  it('übernimmt nur bekannte Felder', () => {
    const text = fileWith((f) => {
      f.topology.devices[0].script = 'alert(1)';
      f.extra = true;
    });
    const result = parseProject(text);
    expect(result.ok && 'script' in result.topology.devices[0]!).toBe(false);
  });

  it('stellt eine zu kleine nextId richtig', () => {
    const result = parseProject(fileWith((f) => (f.topology.nextId = 2)));
    expect(result.ok && result.topology.nextId).toBe(6);
  });
});
