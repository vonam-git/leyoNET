import { describe as group, expect, it } from 'vitest';
import { issueCertificate, setCaTrust, setCertAuthority, setInterfaceAddress, setLoadBalancer, setSyslog, setSyslogServer, setSyslogTransport } from '../model/topology';
import { Simulation } from './simulation';
import { NetBuilder, unwrap as u } from './testing';
import type { Topology } from '../model/types';

/**
 * LB (Server, Load Balancer mit totem Backend → meldet LBDOWN per Syslog über TLS) — SW —
 * Syslog-Server mit Zertifikat, CA. `trust` legt fest, ob der LB der CA vertraut.
 * Der Syslog-Strom prüft das Server-Zertifikat und meldet das Ergebnis, ohne den Strom zu stoppen.
 */
function net({ trust = true }: { trust?: boolean } = {}) {
  const b = new NetBuilder();
  const lb = b.add('server', 'LB');
  b.topology = u(setInterfaceAddress(b.topology, lb, 0, '192.168.1.7', '255.255.255.0'));
  // Totes Backend (keine Adresse im Netz) → Health-Check schlägt fehl → LBDOWN.
  b.topology = u(setLoadBalancer(b.topology, lb, { port: 80, method: 'roundRobin', backends: [{ ip: '192.168.1.199' }] }));
  b.topology = u(setSyslog(b.topology, lb, '192.168.1.10'));
  b.topology = u(setSyslogTransport(b.topology, lb, 'tls'));
  const sw = b.add('switch', 'SW');
  const srv = b.add('server', 'Syslog');
  b.topology = u(setInterfaceAddress(b.topology, srv, 0, '192.168.1.10', '255.255.255.0'));
  b.topology = u(setSyslogServer(b.topology, srv, true));
  const ca = b.add('server', 'CA');
  b.topology = u(setInterfaceAddress(b.topology, ca, 0, '192.168.1.9', '255.255.255.0'));
  b.topology = u(setCertAuthority(b.topology, ca, true));
  b.topology = u(issueCertificate(b.topology, ca, 'syslog.schule.example', 365, srv));
  if (trust) b.topology = u(setCaTrust(b.topology, lb, 'CA Root CA', true));
  for (const id of [lb, srv, ca]) b.link(id, sw);
  return { t: b.topology, lb };
}

function logCodes(t: Topology, lb: string) {
  const sim = new Simulation(t);
  sim.runUntil(16000);
  return sim.getDeviceState(lb).console.map((l) => l.code);
}

group('Syslog über TLS mit Zertifikat', () => {
  it('vertraute CA: Zertifikat geprüft, Strom läuft', () => {
    const { t, lb } = net();
    const codes = logCodes(t, lb);
    // LBDOWN wird über Syslog gemeldet (sonst gäbe es gar keine TLS-Verbindung) …
    expect(codes).toContain('lb.down');
    // … und das Server-Zertifikat wird geprüft und als sicher gemeldet.
    expect(codes).toContain('syslog.secure');
  });

  it('nicht vertraute CA: Warnung, aber kein Abbruch', () => {
    const { t, lb } = net({ trust: false });
    const codes = logCodes(t, lb);
    expect(codes).toContain('lb.down');
    expect(codes).toContain('syslog.cert.untrusted');
  });
});
