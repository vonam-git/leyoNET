import { describe, expect, it } from 'vitest';
import { addDevice, connect, setBluetooth, pairBluetooth, unpairBluetooth, canBluetooth } from './topology';
import { linkStatus, bluetoothBonded } from './links';
import { configureHost } from './topology';
import { emptyTopology } from './topology';
import { unwrap } from '../sim/testing';

function pair() {
  let t = emptyTopology();
  t = unwrap(addDevice(t, 'notebook', 'Notebook', { x: 0, y: 0 })).topology;
  t = unwrap(addDevice(t, 'smartphone', 'Phone', { x: 80, y: 0 })).topology;
  const nb = t.devices[0]!.id;
  const ph = t.devices[1]!.id;
  return { t, nb, ph };
}

describe('Bluetooth', () => {
  it('nur Smartphone, Notebook, PC und Drucker können Bluetooth', () => {
    expect(['smartphone', 'notebook', 'pc', 'printer'].every(canBluetooth as (t: string) => boolean)).toBe(true);
    expect(['switch', 'router', 'server', 'accesspoint'].some(canBluetooth as (t: string) => boolean)).toBe(false);
  });

  it('Koppeln verlangt denselben Code und bindet die Adressen gegenseitig', () => {
    let { t, nb, ph } = pair();
    t = unwrap(setBluetooth(t, nb, { on: true, pin: '1234' }));
    t = unwrap(setBluetooth(t, ph, { on: true, pin: '1234' }));
    expect(pairBluetooth(t, nb, ph, '0000').ok).toBe(false); // falscher Code
    t = unwrap(pairBluetooth(t, nb, ph, '1234'));
    expect(bluetoothBonded(t.devices[0]!, t.devices[1]!)).toBe(true);
  });

  it('Koppeln scheitert, wenn Bluetooth aus ist', () => {
    let { t, nb, ph } = pair();
    t = unwrap(setBluetooth(t, nb, { on: true }));
    expect(pairBluetooth(t, nb, ph, '0000').ok).toBe(false);
  });

  it('die Bluetooth-Verbindung ist nur bei Kopplung und in Reichweite aktiv', () => {
    let { t, nb, ph } = pair();
    t = unwrap(connect(t, nb, ph, 'bluetooth')).topology;
    const cable = t.cables[0]!;
    expect(linkStatus(t, cable).reason).toBe('btOff');
    t = unwrap(setBluetooth(t, nb, { on: true }));
    t = unwrap(setBluetooth(t, ph, { on: true }));
    expect(linkStatus(t, cable).reason).toBe('btNotPaired');
    t = unwrap(pairBluetooth(t, nb, ph, '0000'));
    expect(linkStatus(t, cable).up).toBe(true);
    // Entkoppeln trennt wieder.
    t = unwrap(unpairBluetooth(t, nb, ph));
    expect(linkStatus(t, cable).up).toBe(false);
  });

  it('ohne Bluetooth-fähige Geräte lässt sich keine Bluetooth-Leitung ziehen', () => {
    let t = emptyTopology();
    t = unwrap(addDevice(t, 'switch', 'SW', { x: 0, y: 0 })).topology;
    t = unwrap(addDevice(t, 'notebook', 'NB', { x: 80, y: 0 })).topology;
    expect(connect(t, t.devices[0]!.id, t.devices[1]!.id, 'bluetooth').ok).toBe(false);
  });

  it('paarte Geräte in Reichweite erreichen sich (IP über Bluetooth)', () => {
    let { t, nb, ph } = pair();
    t = unwrap(configureHost(t, nb, { ip: '192.168.4.10', mask: '24' }));
    t = unwrap(configureHost(t, ph, { ip: '192.168.4.11', mask: '24' }));
    t = unwrap(setBluetooth(t, nb, { on: true }));
    t = unwrap(setBluetooth(t, ph, { on: true }));
    t = unwrap(pairBluetooth(t, nb, ph, '0000'));
    t = unwrap(connect(t, nb, ph, 'bluetooth')).topology;
    expect(linkStatus(t, t.cables[0]!).up).toBe(true);
  });
});
