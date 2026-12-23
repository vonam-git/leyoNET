import { describe as group, expect, it } from 'vitest';
import { addDnsRecord, issueCertificate, revokeCertificate, setCaTrust, setCertAuthority, setDnsEncrypted, setDnsServerEnabled, setInterfaceAddress } from '../model/topology';
import { Simulation } from './simulation';
import { protocolOf } from './protocol';
import { NetBuilder, unwrap as u } from './testing';
import type { Topology } from '../model/types';

/**
 * PC — SW — DNS-Server (Zone web.schule.example → 192.168.1.50), DoH und DoT eingeschaltet.
 */
function net({ doh = true, dot = true }: { doh?: boolean; dot?: boolean } = {}) {
  const b = new NetBuilder();
  const pc = b.host('PC', '192.168.1.10', '24', '192.168.1.1');
  const sw = b.add('switch', 'SW');
  const dns = b.add('server', 'DNS');
  b.topology = u(setInterfaceAddress(b.topology, dns, 0, '192.168.1.20', '255.255.255.0'));
  b.topology = u(setDnsServerEnabled(b.topology, dns, true));
  b.topology = u(addDnsRecord(b.topology, dns, { name: 'web.schule.example', type: 'A', value: '192.168.1.50', ttl: 300 }));
  if (doh) b.topology = u(setDnsEncrypted(b.topology, dns, 'doh', true));
  if (dot) b.topology = u(setDnsEncrypted(b.topology, dns, 'dot', true));
  b.link(pc, sw);
  b.link(dns, sw);
  return { t: b.topology, pc, dns };
}

const run = (t: Topology, pc: string, line: string) => {
  const sim = new Simulation(t);
  sim.runCommand(pc, line);
  sim.runUntilIdle();
  return sim.getDeviceState(pc).console.map((l) => l.code);
};

group('Verschlüsseltes DNS (DoH/DoT)', () => {
  it('DoH: Name wird verschlüsselt aufgelöst', () => {
    const { t, pc } = net();
    expect(run(t, pc, 'doh 192.168.1.20 web.schule.example')).toContain('doh.answer');
  });

  it('DoT: Name wird verschlüsselt aufgelöst', () => {
    const { t, pc } = net();
    expect(run(t, pc, 'dot 192.168.1.20 web.schule.example')).toContain('dot.answer');
  });

  it('DoH: unbekannter Name ergibt NXDOMAIN', () => {
    const { t, pc } = net();
    expect(run(t, pc, 'doh 192.168.1.20 fehlt.schule.example')).toContain('doh.nxdomain');
  });

  it('DoH aus: Verbindung wird abgewiesen (Dienst meldet «aus»)', () => {
    const { t, pc } = net({ doh: false });
    expect(run(t, pc, 'doh 192.168.1.20 web.schule.example')).toContain('doh.off');
  });

  it('Verschlüsselt im Mitschnitt: Datensegmente tragen TLS, kein Klartext-Name', () => {
    const { t, pc } = net();
    const sim = new Simulation(t);
    sim.runCommand(pc, 'dot 192.168.1.20 web.schule.example');
    sim.runUntilIdle();
    const frames = sim.getPacketLog().map((e) => e.frame);
    // Der Mitschnitt zeigt verschlüsselte Datensegmente (als TLS erkannt, kein lesbarer Inhalt) …
    expect(frames.some((f) => protocolOf(f) === 'TLS')).toBe(true);
    // … und der Name reist nie als klassische, lesbare DNS-Nachricht (Port 53) durchs Netz.
    const plainDns = frames.some((f) => JSON.stringify(f.payload).includes('"kind":"dns"'));
    expect(plainDns).toBe(false);
  });

  it('Modell: verschlüsseltes DNS nur bei laufendem DNS-Dienst', () => {
    const b = new NetBuilder();
    const pc = b.host('PC', '192.168.1.10', '24');
    expect(setDnsEncrypted(b.topology, pc, 'doh', true)).toMatchObject({ ok: false, error: { code: 'serviceDisabled' } });
  });
});

group('Verschlüsseltes DNS mit Zertifikat', () => {
  // PC — SW — DNS (DoT + Server-Zertifikat), CA. `trust` legt fest, ob der PC der CA vertraut.
  function certNet({ trust = true }: { trust?: boolean } = {}) {
    const b = new NetBuilder();
    const pc = b.host('PC', '192.168.1.10', '24');
    const sw = b.add('switch', 'SW');
    const dns = b.add('server', 'DNS');
    b.topology = u(setInterfaceAddress(b.topology, dns, 0, '192.168.1.20', '255.255.255.0'));
    b.topology = u(setDnsServerEnabled(b.topology, dns, true));
    b.topology = u(addDnsRecord(b.topology, dns, { name: 'web.schule.example', type: 'A', value: '192.168.1.50', ttl: 300 }));
    b.topology = u(setDnsEncrypted(b.topology, dns, 'dot', true));
    const ca = b.add('server', 'CA');
    b.topology = u(setInterfaceAddress(b.topology, ca, 0, '192.168.1.9', '255.255.255.0'));
    b.topology = u(setCertAuthority(b.topology, ca, true));
    b.topology = u(issueCertificate(b.topology, ca, 'dns.schule.example', 365, dns));
    if (trust) b.topology = u(setCaTrust(b.topology, pc, 'CA Root CA', true));
    for (const id of [pc, dns, ca]) b.link(id, sw);
    return { t: b.topology, pc, ca };
  }

  it('vertraute CA: Zertifikat geprüft, Name wird aufgelöst', () => {
    const { t, pc } = certNet();
    const out = run(t, pc, 'dot 192.168.1.20 web.schule.example');
    expect(out).toContain('encdns.secure');
    expect(out).toContain('dot.answer');
  });

  it('nicht vertraute CA: Abbruch mit Warnung, keine Antwort', () => {
    const { t, pc } = certNet({ trust: false });
    const out = run(t, pc, 'dot 192.168.1.20 web.schule.example');
    expect(out).toContain('encdns.cert.untrusted');
    expect(out).not.toContain('dot.answer');
  });

  it('widerrufenes Zertifikat: Abbruch über OCSP', () => {
    const base = certNet();
    const t = u(revokeCertificate(base.t, base.ca, '2'));
    const out = run(t, base.pc, 'dot 192.168.1.20 web.schule.example');
    expect(out).toContain('encdns.cert.revoked');
    expect(out).not.toContain('dot.answer');
  });
});
