import { describe, expect, it } from 'vitest';
import { Simulation, cablesOf, formatIp, linkStatus, lldpMap, mediumOf, meshNodeOf, parseProject, wlcReport, type Topology } from '../core';
import de from '../i18n/de.json';
import en from '../i18n/en.json';
import { DEMOS, demoProject, type Demo } from './demos';

/**
 * Automatische Funktionsprüfung der Demo-Netze: Jede Demo wird ohne
 * Oberfläche geladen, ihre Aktionen laufen zur vorgesehenen Zeit, und am
 * Ende muss sichtbar sein, was sie zeigen soll (Ping-Antworten, Webseite,
 * Adressen per DHCP, E-Mail, Broadcast-Sturm, Traceroute bis zum Ziel).
 */
function load(demo: Demo): Topology {
  const text = demoProject(demo);
  if (!text) throw new Error(`${demo.file} fehlt`);
  const parsed = parseProject(text);
  if (!parsed.ok) throw new Error(`${demo.file}: ${parsed.error.code}`);
  return parsed.topology;
}

function run(demo: Demo) {
  const topology = load(demo);
  const id = (name: string) => {
    const device = topology.devices.find((d) => d.name === name);
    if (!device) throw new Error(`${demo.id}: Gerät «${name}» fehlt`);
    return device.id;
  };
  const sim = new Simulation(topology);
  for (const action of [...demo.actions].sort((a, b) => a.at - b.at)) {
    sim.runUntil(action.at);
    const device = id(action.device);
    if ('command' in action) sim.runCommand(device, action.command);
    else if ('browse' in action) sim.browse(device, action.browse);
    else if ('mail' in action) sim.sendMail(device, action.mail);
    else if ('tftp' in action) sim.tftp(device, action.tftp);
    else sim.fetchMail(device);
  }
  // Viele Ereignisse (Last mit iperf): weiterlaufen, bis die Zeit wirklich erreicht ist.
  while (sim.now < demo.until && sim.runUntil(demo.until) > 0);
  // Was die Simulation ablegt (TFTP, Sicherungen), kommt wie in der App ins Projekt.
  const stored = sim.takePersisted().reduce((t, change) => change(t), topology);
  return { sim, id, stored, topology };
}

describe('Demo-Netze', () => {
  it('jede Demo hat ihre Projektdatei und gültige Gerätenamen', () => {
    for (const demo of DEMOS) {
      const topology = load(demo);
      for (const action of demo.actions) expect(topology.devices.some((d) => d.name === action.device), `${demo.id}: ${action.device}`).toBe(true);
    }
  });

  it('Texte und Geräte der geführten Demos sind vollständig', () => {
    for (const demo of DEMOS) {
      const names = new Set(load(demo).devices.map((d) => d.name));
      for (const key of ['title', 'text', 'show']) for (const lang of [de, en] as Record<string, string>[]) expect(lang[`demo.${demo.id}.${key}`], `${demo.id}.${key}`).toBeTruthy();
      (demo.tour ?? []).forEach((step, n) => {
        for (const lang of [de, en] as Record<string, string>[]) expect(lang[`demo.${demo.id}.tour.${n}`], `${demo.id}.tour.${n}`).toBeTruthy();
        for (const name of [step.highlight, step.window?.device, step.action?.device]) if (name) expect(names.has(name), `${demo.id}: ${name}`).toBe(true);
      });
      // Keine überzähligen Texte (z.B. nach dem Entfernen eines Schritts).
      expect(Object.keys(de).filter((k) => k.startsWith(`demo.${demo.id}.tour.`))).toHaveLength(demo.tour?.length ?? 0);
    }
  });

  it.each(DEMOS.map((d) => [d.id, d] as const))('%s zeigt, was versprochen ist', (_name, demo) => {
    const { sim, id, stored, topology } = run(demo);
    const check = demo.check;
    const codes = (device: string) => sim.getDeviceState(id(device)).console.map((l) => l.code);
    const macOf = (name: string) => topology.devices.find((d) => d.name === name)?.interfaces[0]?.mac;
    switch (check.kind) {
      case 'ping':
        expect(codes(check.device).filter((c) => c === 'ping.reply').length).toBeGreaterThanOrEqual(check.min ?? 3);
        break;
      case 'trace':
        expect(codes(check.device)).toContain('tracert.done');
        expect(codes(check.device)).not.toContain('tracert.timeout');
        break;
      case 'browser':
        expect(sim.getDeviceState(id(check.device)).browser?.response?.body ?? '').toContain(check.contains);
        break;
      case 'dhcp':
        for (const device of check.devices) expect(sim.getDeviceState(id(device)).address?.ip, device).toBeTruthy();
        break;
      case 'mail':
        expect(sim.getDeviceState(id(check.device)).mail?.inbox.map((m) => m.subject)).toContain(check.subject);
        break;
      case 'macFlap':
        expect(codes(check.device)).toContain('switch.macFlap');
        break;
      case 'call':
        expect(codes(check.device)).toContain('voip.ended.good');
        break;
      case 'voicemail':
        expect(sim.getDeviceState(id(check.device)).voicemails?.some((m) => m.heard)).toBe(true);
        break;
      case 'storm':
        expect(sim.stormingDevices().length).toBeGreaterThan(0);
        break;
      case 'vrrp':
        expect(sim.getDeviceState(id(check.device)).vrrp?.find((g) => g.vrid === check.vrid)?.state).toBe('master');
        break;
      case 'balanced':
        expect(sim.getDeviceState(id(check.device)).loadBalancer?.backends.filter((b) => b.total > 0).length ?? 0).toBeGreaterThanOrEqual(check.min);
        break;
      case 'ecmp':
        expect(sim.getRoutes(id(check.device)).filter((r) => formatIp(r.network) === check.network).length).toBeGreaterThanOrEqual(2);
        break;
      case 'ntp':
        expect(sim.getDeviceState(id(check.device)).clock?.synchronized).toBe(true);
        break;
      case 'snmp':
        expect(sim.getDeviceState(id(check.device)).snmpManager?.devices.find((d) => d.target === check.target)?.status).toBe('ok');
        break;
      case 'flow':
        expect(sim.getDeviceState(id(check.device)).flowCollector?.totalFlows ?? 0).toBeGreaterThan(0);
        break;
      case 'metrics':
        expect(sim.getDeviceState(id(check.device)).metricsServer?.targets.find((x) => x.address === check.target)?.up).toBe(true);
        break;
      case 'telemetry':
        expect(sim.getDeviceState(id(check.device)).telemetryCollector?.targets.length ?? 0).toBeGreaterThan(0);
        break;
      case 'netconf':
        expect(sim.getDeviceState(id(check.device)).console.some((l) => l.code === 'netconf.config')).toBe(true);
        break;
      case 'fileshare':
        expect(sim.getDeviceState(id(check.device)).console.some((l) => l.code === 'smb.listing' || l.code === 'nfs.listing')).toBe(true);
        break;
      case 'btSend':
        expect(codes(check.device)).toContain('bt.send.done');
        break;
      case 'btPrint':
        expect(codes(check.device)).toContain('bt.print.done');
        break;
      case 'bleRead':
        expect(codes(check.device)).toContain('ble.reading');
        break;
      case 'mesh': {
        const node = meshNodeOf(topology, id(check.device));
        expect(node?.hops).toBe(check.hops);
        break;
      }
      case 'piconet': {
        const up = cablesOf(topology, id(check.device)).filter((c) => mediumOf(c) === 'bluetooth' && linkStatus(topology, c).up).length;
        expect(up).toBeGreaterThanOrEqual(check.min);
        break;
      }
      case 'securedns':
        expect(sim.getDeviceState(id(check.device)).console.some((l) => l.code === 'doh.answer' || l.code === 'dot.answer')).toBe(true);
        break;
      case 'ocsp':
        expect(sim.getDeviceState(id(check.device)).console.some((l) => l.code === `ocsp.${check.status}`)).toBe(true);
        break;
      case 'httpsSecure':
        expect(sim.getDeviceState(id(check.device)).browser?.secure).toBe(true);
        break;
      case 'lldp':
        expect(sim.getDeviceState(id(check.device)).lldp?.some((n) => n.system === check.neighbor)).toBe(true);
        break;
      case 'topologyMatches': {
        const map = lldpMap(topology, (did) => sim.getDeviceState(did).lldp ?? []);
        expect(map.expected.length, 'erwartete LLDP-Kanten').toBeGreaterThan(0);
        expect(map.matches, `Abweichungen: ${map.missing.length}`).toBe(true);
        break;
      }
      case 'mirror': {
        const srcMac = macOf(check.source);
        const dstMac = macOf(check.target);
        expect(sim.getPacketLog().some((e) => e.to.device === id(check.analyzer) && e.frame.src === srcMac && e.frame.dst === dstMac), 'kopierter Unicast beim Analyse-Rechner').toBe(true);
        break;
      }
      case 'sla': {
        const targetIp = topology.devices.find((d) => d.name === check.target)?.interfaces[0]?.ip?.split('/')[0];
        const probe = sim.getDeviceState(id(check.device)).sla?.find((p) => p.target === targetIp);
        expect(probe?.up, 'IP-SLA-Probe erreichbar').toBe(true);
        break;
      }
      case 'file':
        expect(stored.devices.find((d) => d.id === id(check.device))?.files?.filter((f) => f.kind === check.file).length ?? 0).toBeGreaterThan(0);
        break;
      case 'wlc': {
        const report = wlcReport(stored, sim, id(check.device));
        expect(report?.aps.filter((a) => a.phase === 'run').length).toBeGreaterThanOrEqual(check.aps);
        for (const vlan of check.vlans) expect(report?.clients.some((c) => c.vlan === vlan && c.ip), `VLAN ${vlan}`).toBe(true);
        break;
      }
      case 'syslog':
        expect((sim.getDeviceState(id(check.device)) as { syslog?: { msgid: string }[] }).syslog?.map((m) => m.msgid)).toContain(check.msgid);
        break;
      case 'directory': {
        const login = sim.getDeviceState(id(check.device)).directory;
        expect(login?.phase).toBe('ok');
        if (check.group) expect(login?.groups ?? []).toContain(check.group);
        break;
      }
      case 'prefixDelegation': {
        expect(sim.getDeviceState(id(check.device)).ipv6?.delegatedPrefix).toBe(check.prefix);
        break;
      }
    }
  });
});
