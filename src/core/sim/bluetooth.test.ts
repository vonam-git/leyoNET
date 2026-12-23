import { describe as group, expect, it } from 'vitest';
import { setBluetooth, pairBluetooth, setBle } from '../model/topology';
import { Simulation } from './simulation';
import { parseRadioCommand } from './commands';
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

  it('Dateiversand erscheint als OBEX-Steuermeldungen', () => {
    const net = paired();
    const sim = new Simulation(net.topology);
    sim.runUntil(100);
    const nb = net.topology.devices.find((d) => d.name === 'NB')!;
    sim.runCommand(nb.id, 'bluetooth send Phone bericht.pdf');
    sim.runUntil(200);
    const log = sim.getPacketLog().map((e) => describe(net.topology, e));
    expect(log.some((l) => l.includes('BLUETOOTH OBEX Connect'))).toBe(true);
    expect(log.some((l) => l.includes('BLUETOOTH OBEX Put'))).toBe(true);
    expect(log.some((l) => l.includes('BLUETOOTH OBEX Success'))).toBe(true);
    const out = sim.getDeviceState(nb.id).console.map((l) => l.code);
    expect(out).toContain('bt.send.done');
  });

  it('Dateiversand an ein nicht gekoppeltes Gerät meldet einen Fehler', () => {
    const net = paired();
    const sim = new Simulation(net.topology);
    sim.runUntil(100);
    const nb = net.topology.devices.find((d) => d.name === 'NB')!;
    sim.runCommand(nb.id, 'bluetooth send Unbekannt datei.txt');
    const out = sim.getDeviceState(nb.id).console.map((l) => l.code);
    expect(out).toContain('bt.send.noPeer');
  });

  it('Drucken auf einem Bluetooth-Drucker erscheint als BPP/OBEX', () => {
    const net = new NetBuilder();
    const nb = net.add('notebook', 'NB');
    const pr = net.add('printer', 'Drucker');
    net.apply((t) => setBluetooth(t, nb, { on: true }));
    net.apply((t) => setBluetooth(t, pr, { on: true }));
    net.apply((t) => pairBluetooth(t, nb, pr, '0000'));
    net.link(nb, pr, 'bluetooth');
    const sim = new Simulation(net.topology);
    sim.runUntil(100);
    sim.runCommand(nb, 'bluetooth print Drucker rechnung.pdf');
    sim.runUntil(200);
    const log = sim.getPacketLog().map((e) => describe(net.topology, e));
    expect(log.some((l) => l.includes('BLUETOOTH Print Job'))).toBe(true);
    expect(sim.getDeviceState(nb).console.map((l) => l.code)).toContain('bt.print.done');
  });

  it('Drucken an ein Nicht-Drucker-Gerät meldet einen Fehler', () => {
    const net = paired();
    const sim = new Simulation(net.topology);
    sim.runUntil(100);
    const nb = net.topology.devices.find((d) => d.name === 'NB')!;
    sim.runCommand(nb.id, 'bluetooth print Phone x.pdf');
    expect(sim.getDeviceState(nb.id).console.map((l) => l.code)).toContain('bt.print.notPrinter');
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

  it('die Konsole erkennt Bluetooth-Konfigurationsbefehle', () => {
    expect(parseRadioCommand('bluetooth on')).toEqual({ kind: 'bluetooth', action: 'on' });
    expect(parseRadioCommand('ble off')).toEqual({ kind: 'ble', action: 'off' });
    expect(parseRadioCommand('bluetooth pair Phone 7')).toEqual({ kind: 'bluetooth', action: 'pair', peer: 'Phone 7' });
    expect(parseRadioCommand('ble pair X')).toBe(null);
    expect(parseRadioCommand('ping 10.0.0.1')).toBe(null);
  });

  it('bluetooth list zeigt gekoppelte Gegenstellen', () => {
    const net = paired();
    const sim = new Simulation(net.topology);
    sim.runUntil(100);
    const nb = net.topology.devices.find((d) => d.name === 'NB')!;
    sim.runCommand(nb.id, 'bluetooth list');
    expect(sim.getDeviceState(nb.id).console.some((l) => l.code === 'bt.list')).toBe(true);
  });
});

group('Bluetooth Low Energy', () => {
  function connected() {
    const net = new NetBuilder();
    const ph = net.add('smartphone', 'Phone');
    const se = net.add('sensor', 'Sensor');
    net.apply((t) => setBle(t, ph, { on: true }));
    net.apply((t) => setBle(t, se, { on: true }));
    net.link(ph, se, 'ble');
    return net;
  }

  it('der Sensor sendet Advertising, die Zentrale liest GATT', () => {
    const net = connected();
    const sim = new Simulation(net.topology);
    sim.runUntil(100);
    const log = sim.getPacketLog().map((e) => describe(net.topology, e));
    expect(log.some((l) => l.includes('BLE ADV_IND'))).toBe(true);
    expect(log.some((l) => l.includes('BLE ATT Read'))).toBe(true);
    const ph = net.topology.devices.find((d) => d.name === 'Phone')!;
    expect(sim.getDeviceState(ph.id).console.some((l) => l.code === 'ble.reading')).toBe(true);
  });

  it('ble read von der Zentrale liefert einen Messwert', () => {
    const net = connected();
    const sim = new Simulation(net.topology);
    sim.runUntil(100);
    const ph = net.topology.devices.find((d) => d.name === 'Phone')!;
    sim.runCommand(ph.id, 'ble read Sensor');
    sim.runUntil(200);
    expect(sim.getDeviceState(ph.id).console.some((l) => l.code === 'ble.reading')).toBe(true);
  });
});
