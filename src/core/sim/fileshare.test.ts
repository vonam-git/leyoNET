import { describe as group, expect, it } from 'vitest';
import { setFileShare, setInterfaceAddress } from '../model/topology';
import { Simulation } from './simulation';
import { NetBuilder, unwrap as u } from './testing';
import type { Topology } from '../model/types';

/**
 * PC — SW — NAS (Dateifreigabe «daten» mit zwei Dateien, SMB + NFS).
 * Ein optionaler Server bekommt dieselbe Freigabe, um «auch auf dem Server» zu prüfen.
 */
function net(server = false) {
  const b = new NetBuilder();
  const pc = b.host('PC', '192.168.1.10', '24', '192.168.1.1');
  const sw = b.add('switch', 'SW');
  const nas = b.add('nas', 'NAS');
  b.topology = u(setInterfaceAddress(b.topology, nas, 0, '192.168.1.20', '255.255.255.0'));
  b.topology = u(setFileShare(b.topology, nas, { smb: true, nfs: true, shares: [{ name: 'daten', files: ['bericht.txt', 'bild.png'] }] }));
  b.link(pc, sw);
  b.link(nas, sw);
  let srv = '';
  if (server) {
    srv = b.add('server', 'SRV');
    b.topology = u(setInterfaceAddress(b.topology, srv, 0, '192.168.1.30', '255.255.255.0'));
    b.topology = u(setFileShare(b.topology, srv, { smb: true, shares: [{ name: 'archiv', files: ['alt.zip'] }] }));
    b.link(srv, sw);
  }
  return { t: b.topology, pc, nas, srv };
}

const run = (t: Topology, pc: string, line: string) => {
  const sim = new Simulation(t);
  sim.runCommand(pc, line);
  sim.runUntilIdle();
  return sim.getDeviceState(pc).console.map((l) => l.code);
};

group('Dateifreigabe (NAS, SMB/NFS)', () => {
  it('SMB: vorhandene Freigabe wird mit Dateiliste verbunden', () => {
    const { t, pc } = net();
    expect(run(t, pc, 'smb 192.168.1.20 daten')).toContain('smb.listing');
  });

  it('NFS: vorhandene Freigabe wird eingehängt', () => {
    const { t, pc } = net();
    expect(run(t, pc, 'nfs 192.168.1.20 daten')).toContain('nfs.listing');
  });

  it('unbekannte Freigabe: Absage', () => {
    const { t, pc } = net();
    expect(run(t, pc, 'smb 192.168.1.20 fehlt')).toContain('smb.noShare');
  });

  it('NFS nicht eingeschaltet: Absage', () => {
    // Freigabe nur mit SMB; nfs-Zugriff findet keine NFS-Freigabe.
    const { t, pc } = net(true);
    expect(run(t, pc, 'nfs 192.168.1.30 archiv')).toContain('nfs.noShare');
  });

  it('Dateifreigabe auch auf einem Server', () => {
    const { t, pc } = net(true);
    expect(run(t, pc, 'smb 192.168.1.30 archiv')).toContain('smb.listing');
  });

  it('Modell: mindestens ein Protokoll nötig, Freigabenamen eindeutig', () => {
    const { t, nas } = net();
    expect(setFileShare(t, nas, { shares: [{ name: 'x' }] })).toMatchObject({ ok: false, error: { code: 'noShareProtocol' } });
    expect(setFileShare(t, nas, { smb: true, shares: [{ name: 'a' }, { name: 'A' }] })).toMatchObject({ ok: false, error: { code: 'duplicateShare' } });
  });
});
