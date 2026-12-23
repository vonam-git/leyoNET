import { describe as group, expect, it } from 'vitest';
import { setBluetooth, pairBluetooth } from '../model/topology';
import { Simulation } from './simulation';
import { NetBuilder, describe } from './testing';

group('Bluetooth im Mitschnitt', () => {
  function paired() {
    const net = new NetBuilder();
    const nb = net.add('notebook', 'NB');
    const ph = net.add('smartphone', 'Phone');
    net.apply((t) => setBluetooth(t, nb, { on: true }));
    net.apply((t) => setBluetooth(t, ph, { on: true }));
    net.apply((t) => pairBluetooth(t, nb, ph, '0000'));
    net.link(nb, ph, 'bluetooth');
    return net;
  }

  it('der Verbindungsaufbau erscheint als Bluetooth-Steuermeldungen', () => {
    const net = paired();
    const sim = new Simulation(net.topology);
    sim.runUntil(100);
    const log = sim.getPacketLog().map((e) => describe(net.topology, e));
    expect(log.some((l) => l.includes('BLUETOOTH Paging'))).toBe(true);
    expect(log.some((l) => l.includes('BLUETOOTH Connection Complete'))).toBe(true);
    // Nur der Initiator (kleinere Nummer, NB) baut auf – keine doppelten Paging-Meldungen.
    expect(log.filter((l) => l.includes('BLUETOOTH Paging')).length).toBe(1);
  });

  it('ohne Kopplung kein Verbindungsaufbau', () => {
    const net = new NetBuilder();
    const nb = net.add('notebook', 'NB');
    const ph = net.add('smartphone', 'Phone');
    net.apply((t) => setBluetooth(t, nb, { on: true }));
    net.apply((t) => setBluetooth(t, ph, { on: true }));
    net.link(nb, ph, 'bluetooth');
    const sim = new Simulation(net.topology);
    sim.runUntil(100);
    const log = sim.getPacketLog().map((e) => describe(net.topology, e));
    expect(log.some((l) => l.includes('BLUETOOTH'))).toBe(false);
  });
});
