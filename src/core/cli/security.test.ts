import { describe, expect, it } from 'vitest';
import { getDevice } from '../model/topology';
import type { Topology } from '../model/types';
import { Simulation } from '../sim/simulation';
import { NetBuilder } from '../sim/testing';
import { execute, prompt, runningConfig, startSession, type CliSession } from './cli';
import { formatAclRule, parseRule, wildcardPrefix } from './rules';

function run(topology: Topology, device: string, lines: string[], state?: () => ReturnType<Simulation['getDeviceState']>) {
  let session: CliSession = startSession(getDevice(topology, device)!).session;
  const output: string[] = [];
  const prompts: string[] = [];
  for (const line of lines) {
    const result = execute(session, line, { topology, state: state?.() });
    output.push(...result.lines);
    if (result.topology) topology = result.topology;
    session = result.session;
    prompts.push(prompt(topology, session));
  }
  return { topology, session, output, prompts };
}

describe('Regeln lesen und schreiben', () => {
  it('versteht Cisco-Schreibweise und die kurze Form', () => {
    expect(parseRule('permit tcp 192.168.10.0 0.0.0.255 host 192.168.10.80 eq 80'.split(' '))).toEqual({
      ok: true,
      rule: { action: 'allow', protocol: 'tcp', src: '192.168.10.0/24', dst: '192.168.10.80', port: 80 },
    });
    expect(parseRule('deny ip any 10.0.0.0/8'.split(' '))).toEqual({ ok: true, rule: { action: 'deny', protocol: 'any', src: 'any', dst: '10.0.0.0/8' } });
    expect(parseRule('permit icmp host 2001:db8::1 2001:db8:1::/64'.split(' '))).toMatchObject({ ok: true, rule: { src: '2001:db8::1', dst: '2001:db8:1::/64' } });
    expect(parseRule('allow tcp any any port 22 in wan'.split(' '), (n) => (n === 'wan' ? 0 : null))).toMatchObject({ ok: true, rule: { port: 22, iface: 0 } });
    expect(parseRule('permit icmp any any eq 80'.split(' ')).ok).toBe(false);
    expect(parseRule('permit tcp any'.split(' ')).ok).toBe(false);
    expect(parseRule('permit tcp any any in eth0'.split(' ')).ok).toBe(false);
    expect(parseRule('permit tcp any any eq 70000'.split(' ')).ok).toBe(false);
    expect(wildcardPrefix('0.0.0.255')).toBe(24);
    expect(wildcardPrefix('0.0.1.255')).toBe(23);
    expect(wildcardPrefix('0.0.0.254')).toBeNull();
    expect(formatAclRule({ action: 'allow', protocol: 'tcp', src: '192.168.10.0/24', dst: '192.168.10.80', port: 80 })).toBe('permit tcp 192.168.10.0 0.0.0.255 host 192.168.10.80 eq 80');
  });
});

describe('CLI: Zugriffslisten auf dem Switch', () => {
  it('ACL anlegen, Regeln ergänzen und löschen, Port zuweisen, running-config', () => {
    const net = new NetBuilder();
    const sw = net.add('switch', 'SW1');
    const { topology, output, prompts } = run(net.topology, sw, [
      'enable',
      'conf t',
      'ip access-list extended GAESTE',
      'remark nur Web',
      'permit tcp 192.168.10.0 0.0.0.255 host 192.168.10.80 eq 80',
      'permit udp any any eq 53',
      'deny icmp any any',
      'no 30',
      'exit',
      'interface port1',
      'ip access-group GAESTE in',
      'end',
    ]);
    expect(output).toEqual([]);
    expect(prompts[2]).toBe('SW1(config-ext-nacl)#');
    const device = getDevice(topology, sw)!;
    expect(device.acls).toEqual([
      {
        name: 'GAESTE',
        rules: [
          { action: 'allow', protocol: 'tcp', src: '192.168.10.0/24', dst: '192.168.10.80', port: 80 },
          { action: 'allow', protocol: 'udp', src: 'any', dst: 'any', port: 53 },
        ],
      },
    ]);
    expect(device.interfaces[0]!.aclIn).toBe('GAESTE');
    const config = runningConfig(device).join('\n');
    expect(config).toContain('ip access-list extended GAESTE\n permit tcp 192.168.10.0 0.0.0.255 host 192.168.10.80 eq 80\n permit udp any any eq 53');
    expect(config).toContain('interface port1\n ip access-group GAESTE in');
    const show = run(topology, sw, ['show access-lists']).output.join('\n');
    expect(show).toContain('Extended IP access list GAESTE  (port1 in)');
    expect(show).toContain('    20 permit udp any any eq 53');
  });

  it('Fehler werden gemeldet; das Firewall-Gerät kennt keine ACL', () => {
    const net = new NetBuilder();
    const sw = net.add('switch', 'SW1');
    const r = net.add('firewall', 'FW1');
    expect(run(net.topology, sw, ['en', 'conf t', 'ip access-list extended A', 'permit tcp any'] ).output[0]).toMatch(/Invalid destination/);
    expect(run(net.topology, sw, ['en', 'conf t', 'ip access-list extended A', 'no 50']).output[0]).toMatch(/No entry/);
    expect(run(net.topology, sw, ['en', 'conf t', 'ip access-list extended b@d']).output[0]).toMatch(/^% Invalid access list name/);
    expect(run(net.topology, r, ['en', 'conf t', 'ip access-list extended A']).output.join('\n')).toMatch(/% Invalid input/);
  });

  it('Zähler aus der Simulation in «show access-lists»', () => {
    const net = new NetBuilder();
    const sw = net.add('switch', 'SW1');
    const pc1 = net.host('PC1', '192.168.10.11');
    const pc2 = net.host('PC2', '192.168.10.12');
    net.link(pc1, sw);
    net.link(pc2, sw);
    const configured = run(net.topology, sw, ['en', 'conf t', 'ip access-list extended KEIN-PING', 'deny icmp any any', 'permit ip any any', 'exit', 'int port1', 'ip access-group KEIN-PING in']).topology;
    const sim = new Simulation(configured);
    sim.ping(pc1, '192.168.10.12');
    sim.runUntil(6000);
    const show = run(configured, sw, ['show access-lists'], () => sim.getDeviceState(sw)).output.join('\n');
    expect(Number(/10 deny icmp any any \((\d+) matches\)/.exec(show)?.[1])).toBeGreaterThan(0);
    expect(show).toContain('20 permit ip any any (0 matches)');
  });
});

describe('CLI: Firewall auf Router und Firewall', () => {
  it('Regeln anlegen, einfügen, löschen; Zonen als Anschlussname; running-config', () => {
    const net = new NetBuilder();
    const fw = net.add('firewall', 'FW');
    const { topology, output } = run(net.topology, fw, [
      'en',
      'conf t',
      'firewall rule 1 allow tcp any host 192.168.2.80 port 80 in wan',
      'firewall rule deny icmp any any in dmz',
      'firewall rule allow any 10.2.0.0/24 any in vpn',
      'no firewall rule 3',
      'no firewall stateful',
      'end',
    ]);
    expect(output).toEqual([]);
    const device = getDevice(topology, fw)!;
    expect(device.firewall).toEqual({
      defaultAction: 'deny',
      stateful: false,
      rules: [
        { action: 'allow', protocol: 'tcp', src: 'any', dst: '192.168.2.80', port: 80, iface: 0 },
        { action: 'allow', protocol: 'any', src: 'any', dst: 'any', iface: 1 },
        { action: 'allow', protocol: 'any', src: 'any', dst: 'any', iface: 3 },
        { action: 'deny', protocol: 'icmp', src: 'any', dst: 'any', iface: 2 },
        { action: 'allow', protocol: 'any', src: '10.2.0.0/24', dst: 'any', iface: -1 },
      ],
    });
    const config = runningConfig(device).join('\n');
    expect(config).toContain('firewall default deny\nno firewall stateful\nfirewall rule allow tcp any 192.168.2.80 port 80 in eth0');
    const show = run(topology, fw, ['show firewall']).output.join('\n');
    expect(show).toContain('Firewall: stateless, default deny');
    expect(show).toContain('eth0 (WAN)');
    expect(config).toContain('firewall rule allow any 10.2.0.0/24 any in vpn');
  });

  it('Router: Firewall per Befehlszeile einschalten und wieder entfernen', () => {
    const net = new NetBuilder();
    const r = net.add('router', 'R1');
    const step1 = run(net.topology, r, ['en', 'conf t', 'firewall default deny', 'firewall rule allow icmp any any']);
    expect(step1.output).toEqual([]);
    expect(getDevice(step1.topology, r)!.firewall).toEqual({ defaultAction: 'deny', rules: [{ action: 'allow', protocol: 'icmp', src: 'any', dst: 'any' }] });
    expect(run(step1.topology, r, ['en', 'conf t', 'firewall default maybe']).output[0]).toMatch(/allow or deny/);
    const step2 = run(step1.topology, r, ['en', 'conf t', 'no firewall']);
    expect(getDevice(step2.topology, r)!.firewall).toBeUndefined();
    expect(run(step2.topology, r, ['show firewall']).output[0]).toMatch(/off/);
  });
});

describe('CLI: IP Source Guard', () => {
  it('am Port ein- und ausschalten, running-config und show', () => {
    const net = new NetBuilder();
    const sw = net.add('switch', 'SW1');
    const { topology, output } = run(net.topology, sw, ['enable', 'conf t', 'ip dhcp snooping', 'interface port2', 'ip verify source', 'end']);
    expect(output).toEqual([]);
    const device = getDevice(topology, sw)!;
    expect(device.interfaces[1]!.ipSourceGuard).toBe(true);
    expect(runningConfig(device).join('\n')).toContain('interface port2\n ip verify source');
    const shown = run(topology, sw, ['show ip verify source', 'show ip dhcp snooping binding'], () => ({ bindings: [{ mac: '02:00:00:00:00:01', ip: '192.168.1.100', port: 1, vlan: 1 }] }) as never).output.join('\n');
    expect(shown).toContain('192.168.1.100');
    expect(shown).toContain('Total number of bindings: 1');
    const off = run(topology, sw, ['enable', 'conf t', 'interface port2', 'no ip verify source', 'end']).topology;
    expect(getDevice(off, sw)!.interfaces[1]!.ipSourceGuard).toBeUndefined();
  });
});

describe('CLI: Zugriffslisten auf dem Router', () => {
  it('benannte Standard-Liste, nummerierte Listen, in und out an Anschluss und Subinterface', () => {
    const net = new NetBuilder();
    const r = net.router('R1', ['192.168.1.1/24', '192.168.2.1/24']);
    const { topology, output, prompts } = run(net.topology, r, [
      'enable',
      'conf t',
      'ip access-list standard VERWALTUNG',
      'permit host 192.168.1.5',
      'deny 192.168.1.0 0.0.0.255',
      'permit any',
      'exit',
      'access-list 101 deny tcp any host 192.168.2.80 eq 23',
      'access-list 101 permit ip any any',
      'access-list 10 permit 192.168.1.0 0.0.0.255',
      'interface eth0',
      'ip access-group 101 in',
      'interface eth1',
      'ip access-group VERWALTUNG out',
      'interface eth0.20',
      'encapsulation dot1q 20',
      'ip address 192.168.20.1/24',
      'ip access-group 10 in',
      'ip access-group 10 out',
      'end',
    ]);
    expect(output).toEqual([]);
    expect(prompts[2]).toBe('R1(config-std-nacl)#');
    const device = getDevice(topology, r)!;
    expect(device.acls).toEqual([
      {
        name: 'VERWALTUNG',
        standard: true,
        rules: [
          { action: 'allow', protocol: 'any', src: '192.168.1.5', dst: 'any' },
          { action: 'deny', protocol: 'any', src: '192.168.1.0/24', dst: 'any' },
          { action: 'allow', protocol: 'any', src: 'any', dst: 'any' },
        ],
      },
      {
        name: '101',
        rules: [
          { action: 'deny', protocol: 'tcp', src: 'any', dst: '192.168.2.80', port: 23 },
          { action: 'allow', protocol: 'any', src: 'any', dst: 'any' },
        ],
      },
      { name: '10', standard: true, rules: [{ action: 'allow', protocol: 'any', src: '192.168.1.0/24', dst: 'any' }] },
    ]);
    expect(device.interfaces[0]!.aclIn).toBe('101');
    expect(device.interfaces[1]!.aclOut).toBe('VERWALTUNG');
    expect(device.subinterfaces?.[0]).toMatchObject({ aclIn: '10', aclOut: '10' });
    const show = run(topology, r, ['show access-lists']).output.join('\n');
    expect(show).toContain('Standard IP access list VERWALTUNG  (eth1 out)');
    expect(show).toContain('    10 permit host 192.168.1.5');
    expect(show).toContain('Extended IP access list 101  (eth0 in)');
    expect(show).toContain('Standard IP access list 10  (eth0.20 in, eth0.20 out)');
    expect(show).toContain('(implicit deny any)');
    const config = runningConfig(device).join('\n');
    expect(config).toContain('ip access-list standard VERWALTUNG\n permit host 192.168.1.5\n deny 192.168.1.0 0.0.0.255\n permit any');
    expect(config).toContain('access-list 101 deny tcp any host 192.168.2.80 eq 23');
    // Zuweisung wieder entfernen.
    const removed = run(topology, r, ['en', 'conf t', 'int eth0.20', 'no ip access-group']).topology;
    expect(getDevice(removed, r)!.subinterfaces?.[0]?.aclIn).toBeUndefined();
    expect(getDevice(removed, r)!.subinterfaces?.[0]?.aclOut).toBeUndefined();
  });

  it('802.1X/RADIUS auf der Befehlszeile: einrichten, in running-config, show authentication sessions', () => {
    const net = new NetBuilder();
    const sw = net.add('l3switch', 'SW1');
    const topology = run(net.topology, sw, ['en', 'conf t', 'radius-server host 192.168.1.5 key r-geheim', 'dot1x system-auth-control', 'int port1', 'dot1x port-control auto']).topology;
    const dev = getDevice(topology, sw)!;
    expect(dev.radius).toEqual({ server: '192.168.1.5', secret: 'r-geheim' });
    expect(dev.interfaces[0]?.dot1x).toBe(true);
    const config = runningConfig(dev).join('\n');
    expect(config).toContain('radius-server host 192.168.1.5 key r-geheim');
    expect(config).toContain('dot1x system-auth-control');
    expect(config).toContain(' dot1x port-control auto');
    // Sitzungsanzeige mit einem angemeldeten Port.
    const sessions = run(topology, sw, ['en', 'show authentication sessions'], () => ({ dot1x: [{ port: 0, mac: '02:00:00:00:01:00', user: 'alice', authorized: true }] }) as ReturnType<Simulation['getDeviceState']>).output.join('\n');
    expect(sessions).toContain('alice');
    expect(sessions).toContain('Authorized');
    // Wieder entfernen.
    const off = run(topology, sw, ['en', 'conf t', 'no radius-server', 'int port1', 'no dot1x port-control']).topology;
    expect(getDevice(off, sw)!.radius).toBeUndefined();
    expect(getDevice(off, sw)!.interfaces[0]?.dot1x).toBeFalsy();
  });

  it('Fehler: falsche Nummer, falscher Typ, Ziel in einer Standard-Liste, out am Switch-Port', () => {
    const net = new NetBuilder();
    const r = net.router('R1', ['192.168.1.1/24', '192.168.2.1/24']);
    const sw = net.add('switch', 'SW1');
    expect(run(net.topology, r, ['en', 'conf t', 'access-list 500 permit any']).output[0]).toMatch(/Invalid access list number/);
    expect(run(net.topology, r, ['en', 'conf t', 'ip access-list extended 10']).output[0]).toMatch(/reserved for standard/);
    expect(run(net.topology, r, ['en', 'conf t', 'ip access-list standard A', 'exit', 'ip access-list extended A']).output[0]).toMatch(/is standard/);
    expect(run(net.topology, r, ['en', 'conf t', 'access-list 10 permit tcp any any']).output[0]).toMatch(/Invalid source/);
    expect(run(net.topology, r, ['en', 'conf t', 'ip access-list standard A']).output).toEqual([]);
    expect(run(net.topology, sw, ['en', 'conf t', 'int port1', 'ip access-group A out']).output[0]).toMatch(/only on VLAN interfaces/);
  });
});
