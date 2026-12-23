import { describe as group, expect, it } from 'vitest';
import { addDnsRecord, issueCertificate, revokeCertificate, setCaTrust, setCertAuthority, setDnsServerEnabled, setInterfaceAddress, setPkiDate, setReverseProxy, setWebServerEnabled, saveWebFile } from '../model/topology';
import { Simulation } from './simulation';
import { NetBuilder, unwrap as u } from './testing';
import type { Topology } from '../model/types';

/**
 * PC — SW — DNS (www.schule.example → Web), CA, Web (HTTPS mit Zertifikat von der CA).
 * `trust` legt fest, ob der PC der CA vertraut; `subject` ist der Name im Zertifikat.
 */
function net({ trust = true, subject = 'www.schule.example' }: { trust?: boolean; subject?: string } = {}) {
  const b = new NetBuilder();
  const pc = b.host('PC', '192.168.10.10', '24');
  b.setDns(pc, '192.168.10.53');
  const sw = b.add('switch', 'SW');
  const dns = b.add('server', 'DNS');
  b.topology = u(setInterfaceAddress(b.topology, dns, 0, '192.168.10.53', '255.255.255.0'));
  b.topology = u(setDnsServerEnabled(b.topology, dns, true));
  b.topology = u(addDnsRecord(b.topology, dns, { name: 'www.schule.example', type: 'A', value: '192.168.10.20', ttl: 300 }));
  const ca = b.add('server', 'CA');
  b.topology = u(setInterfaceAddress(b.topology, ca, 0, '192.168.10.9', '255.255.255.0'));
  b.topology = u(setCertAuthority(b.topology, ca, true));
  const web = b.add('server', 'Web');
  b.topology = u(setInterfaceAddress(b.topology, web, 0, '192.168.10.20', '255.255.255.0'));
  b.topology = u(setWebServerEnabled(b.topology, web, true));
  b.topology = u(saveWebFile(b.topology, web, { path: '/index.html', content: '<h1>Secure</h1>' }));
  b.topology = u(issueCertificate(b.topology, ca, subject, 365, web));
  if (trust) b.topology = u(setCaTrust(b.topology, pc, 'CA Root CA', true));
  for (const id of [pc, dns, ca, web]) b.link(id, sw);
  return { t: b.topology, pc, ca };
}

function browse({ t, pc }: { t: Topology; pc: string }, url: string) {
  const sim = new Simulation(t);
  sim.browse(pc, url);
  while (sim.now < 15000 && sim.runUntil(15000) > 0);
  const st = sim.getDeviceState(pc).browser;
  return { status: st?.status, secure: st?.secure, body: st?.response?.body ?? '', steps: st?.steps.map((s) => s.code) ?? [] };
}

group('HTTPS mit Zertifikaten', () => {
  it('vertraute, gültige CA: Seite lädt sicher (Schloss)', () => {
    const r = browse(net(), 'https://www.schule.example/');
    expect(r.status).toBe('done');
    expect(r.secure).toBe(true);
    expect(r.body).toContain('Secure');
    expect(r.steps).toContain('browser.secure');
  });

  it('nicht vertraute CA: Warnung, keine Seite', () => {
    const r = browse(net({ trust: false }), 'https://www.schule.example/');
    expect(r.status).toBe('error');
    expect(r.secure).toBeFalsy();
    expect(r.steps).toContain('browser.cert.untrusted');
  });

  it('widerrufenes Zertifikat: OCSP meldet revoked, Warnung', () => {
    const base = net();
    const t = u(revokeCertificate(base.t, base.ca, '2'));
    const r = browse({ t, pc: base.pc }, 'https://www.schule.example/');
    expect(r.status).toBe('error');
    expect(r.steps).toContain('browser.cert.revoked');
  });

  it('abgelaufenes Zertifikat: Warnung', () => {
    const base = net();
    const t = u(setPkiDate(base.t, '2027-01-01'));
    const r = browse({ t, pc: base.pc }, 'https://www.schule.example/');
    expect(r.status).toBe('error');
    expect(r.steps).toContain('browser.cert.expired');
  });

  it('falscher Name im Zertifikat: Warnung', () => {
    const r = browse(net({ subject: 'anders.schule.example' }), 'https://www.schule.example/');
    expect(r.status).toBe('error');
    expect(r.steps).toContain('browser.cert.nameMismatch');
  });

  it('Server ohne HTTPS: Verbindung abgewiesen', () => {
    // CA-Server hat keinen Webserver/kein 443 → refused.
    const r = browse(net(), 'https://192.168.10.9/');
    expect(r.status).toBe('error');
    expect(r.steps.some((c) => c.startsWith('browser.tcp.'))).toBe(true);
  });
});

group('HTTPS-Terminierung am Reverse Proxy', () => {
  // PC — SW — Proxy (443, Zertifikat shop.schule.example) — Backend (80), DNS, CA.
  function proxyNet() {
    const b = new NetBuilder();
    const pc = b.host('PC', '10.1.1.10', '24');
    b.setDns(pc, '10.1.1.53');
    const sw = b.add('switch', 'SW');
    const dns = b.add('server', 'DNS');
    b.topology = u(setInterfaceAddress(b.topology, dns, 0, '10.1.1.53', '255.255.255.0'));
    b.topology = u(setDnsServerEnabled(b.topology, dns, true));
    b.topology = u(addDnsRecord(b.topology, dns, { name: 'shop.schule.example', type: 'A', value: '10.1.1.7', ttl: 300 }));
    const ca = b.add('server', 'CA');
    b.topology = u(setInterfaceAddress(b.topology, ca, 0, '10.1.1.9', '255.255.255.0'));
    b.topology = u(setCertAuthority(b.topology, ca, true));
    const proxy = b.add('server', 'Proxy');
    b.topology = u(setInterfaceAddress(b.topology, proxy, 0, '10.1.1.7', '255.255.255.0'));
    b.topology = u(setReverseProxy(b.topology, proxy, { rules: [{ host: 'shop.schule.example', backend: '10.1.1.80' }] }));
    b.topology = u(issueCertificate(b.topology, ca, 'shop.schule.example', 365, proxy));
    const web = b.add('server', 'Backend');
    b.topology = u(setInterfaceAddress(b.topology, web, 0, '10.1.1.80', '255.255.255.0'));
    b.topology = u(setWebServerEnabled(b.topology, web, true));
    b.topology = u(saveWebFile(b.topology, web, { path: '/index.html', content: '<h1>Shop</h1>' }));
    b.topology = u(setCaTrust(b.topology, pc, 'CA Root CA', true));
    for (const id of [pc, dns, ca, proxy, web]) b.link(id, sw);
    return { t: b.topology, pc };
  }

  it('Browser lädt sicher über den Proxy; Backend bekommt die Anfrage', () => {
    const r = browse(proxyNet(), 'https://shop.schule.example/index.html');
    expect(r.status).toBe('done');
    expect(r.secure).toBe(true);
    expect(r.body).toContain('Shop');
  });
});
