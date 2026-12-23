import { describe as group, expect, it } from 'vitest';
import { issueCertificate, revokeCertificate, setCaTrust, setCertAuthority, setInterfaceAddress, setPkiDate } from '../model/topology';
import { verifyChain } from '../model/pki';
import { Simulation } from './simulation';
import { NetBuilder, unwrap as u } from './testing';
import type { Certificate, Topology } from '../model/types';

/** PC — SW — CA-Server (192.168.1.20). Die CA hat ein Zertifikat für www.schule.example ausgestellt. */
function net() {
  const b = new NetBuilder();
  const pc = b.host('PC', '192.168.1.10', '24');
  const sw = b.add('switch', 'SW');
  const ca = b.add('server', 'CA');
  b.topology = u(setInterfaceAddress(b.topology, ca, 0, '192.168.1.20', '255.255.255.0'));
  b.topology = u(setCertAuthority(b.topology, ca, true));
  b.topology = u(issueCertificate(b.topology, ca, 'www.schule.example', 365));
  b.link(pc, sw);
  b.link(ca, sw);
  return { t: b.topology, pc, ca };
}

const run = (t: Topology, pc: string, line: string) => {
  const sim = new Simulation(t);
  sim.runCommand(pc, line);
  sim.runUntilIdle();
  return sim.getDeviceState(pc).console.map((l) => l.code);
};

group('PKI: CA, Zertifikate und OCSP', () => {
  it('die CA stellt ein selbstsigniertes Wurzelzertifikat aus', () => {
    const { t, ca } = net();
    const dev = t.devices.find((d) => d.id === ca)!;
    expect(dev.ca?.root.ca).toBe(true);
    expect(dev.ca?.root.issuer).toBe(dev.ca?.root.subject);
    expect(dev.ca?.issued[0]?.cert.subject).toBe('www.schule.example');
    expect(dev.ca?.issued[0]?.cert.serial).toBe('2');
  });

  it('OCSP: ein gültiges Zertifikat ist «good»', () => {
    const { t, pc } = net();
    expect(run(t, pc, 'ocsp 192.168.1.20 2')).toContain('ocsp.good');
  });

  it('OCSP: ein widerrufenes Zertifikat ist «revoked»', () => {
    const base = net();
    const t = u(revokeCertificate(base.t, base.ca, '2'));
    expect(run(t, base.pc, 'ocsp 192.168.1.20 2')).toContain('ocsp.revoked');
  });

  it('OCSP: eine unbekannte Seriennummer ist «unknown»', () => {
    const { t, pc } = net();
    expect(run(t, pc, 'ocsp 192.168.1.20 99')).toContain('ocsp.unknown');
  });

  it('Kettenprüfung: nur mit vertrauter CA und passendem Namen gültig', () => {
    const base = net();
    const caDev = base.t.devices.find((d) => d.id === base.ca)!;
    const root = caDev.ca!.root;
    const cert = caDev.ca!.issued[0]!.cert;
    const today = '2025-06-01';
    // Ohne Vertrauen: untrusted.
    expect(verifyChain(cert, 'www.schule.example', today, root, [])).toBe('untrusted');
    // Mit Vertrauen: ok.
    expect(verifyChain(cert, 'www.schule.example', today, root, [root.subject])).toBe('ok');
    // Falscher Name.
    expect(verifyChain(cert, 'mail.schule.example', today, root, [root.subject])).toBe('nameMismatch');
    // Unbekannter Aussteller (keine Wurzel).
    expect(verifyChain(cert, 'www.schule.example', today, undefined, [root.subject])).toBe('issuerUnknown');
  });

  it('Gültigkeit über die Zeit: nach Ablauf expired', () => {
    const base = net();
    const caDev = base.t.devices.find((d) => d.id === base.ca)!;
    const cert = caDev.ca!.issued[0]!.cert;
    const root = caDev.ca!.root;
    // Zertifikat 365 Tage ab 2025-01-01 → am 2026-06-01 abgelaufen.
    expect(verifyChain(cert, 'www.schule.example', '2026-06-01', root, [root.subject])).toBe('expired');
  });

  it('Trust Store und Projektdatum lassen sich setzen', () => {
    const base = net();
    const t = u(setCaTrust(base.t, base.pc, 'CA Root CA', true));
    expect(t.devices.find((d) => d.id === base.pc)!.trustedCas).toContain('CA Root CA');
    expect(u(setPkiDate(t, '2030-01-01')).pkiDate).toBe('2030-01-01');
    expect(setPkiDate(t, '2030-13-40')).toMatchObject({ ok: false });
  });

  it('Modell: CA nur auf Servern, Widerruf nur bekannter Seriennummern', () => {
    const base = net();
    expect(setCertAuthority(base.t, base.pc, true)).toMatchObject({ ok: false, error: { code: 'caUnsupported' } });
    expect(revokeCertificate(base.t, base.ca, '77')).toMatchObject({ ok: false, error: { code: 'unknownSerial' } });
  });
});

/** Nur zum Typcheck: ein Zertifikat ist reine Datenstruktur. */
const _sample: Certificate = { subject: 'a', issuer: 'a', serial: '1', notBefore: '2025-01-01', notAfter: '2026-01-01', ca: true };
void _sample;
