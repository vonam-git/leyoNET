import { describe, expect, it } from 'vitest';
import { macFor } from './mac';
import {
  addDevice,
  cablesOf,
  configureHost,
  connect,
  emptyTopology,
  getDevice,
  moveDevice,
  removeCable,
  removeDevice,
  renameDevice,
  replugCable,
  setInterfaceAddress,
  setInterfaceCount,
  suggestName,
  copperPorts,
  type Result,
  insertSfpModule,
  setSfpSlotCount,
  setCableLength,
  MAX_CABLE_LENGTH,
} from './topology';
import type { DeviceType, Topology } from './types';

function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(`Unerwarteter Fehler: ${r.error.code}`);
  return r.value;
}

function add(t: Topology, type: DeviceType, name: string) {
  return unwrap(addDevice(t, type, name, { x: 0, y: 0 }));
}

describe('Kabellänge', () => {
  function withCable() {
    let t = emptyTopology();
    t = add(t, 'pc', 'PC 1').topology;
    t = add(t, 'switch', 'SW 1').topology;
    t = unwrap(connect(t, 'd1', 'd2')).topology;
    return { t, id: t.cables[0]!.id };
  }

  it('setzt und entfernt die Länge', () => {
    const { t, id } = withCable();
    const set = unwrap(setCableLength(t, id, 75));
    expect(set.cables[0]!.length).toBe(75);
    // 0 entfernt das Feld wieder.
    expect(unwrap(setCableLength(set, id, 0)).cables[0]!.length).toBeUndefined();
  });

  it('rundet auf ganze Meter und lehnt Ungültiges ab', () => {
    const { t, id } = withCable();
    expect(unwrap(setCableLength(t, id, 12.6)).cables[0]!.length).toBe(13);
    expect(setCableLength(t, id, -1)).toMatchObject({ ok: false, error: { code: 'invalidLength' } });
    expect(setCableLength(t, id, MAX_CABLE_LENGTH + 1)).toMatchObject({ ok: false, error: { code: 'invalidLength' } });
    expect(setCableLength(t, 'c999', 10)).toMatchObject({ ok: false, error: { code: 'unknownCable' } });
  });
});

describe('Geräte', () => {
  it('vergibt fortlaufende IDs und Ports gemäss Gerätetyp', () => {
    let t = emptyTopology();
    const pc = add(t, 'pc', 'PC 1');
    t = pc.topology;
    const sw = add(t, 'switch', 'Switch 1');
    t = sw.topology;

    expect(pc.id).toBe('d1');
    expect(sw.id).toBe('d2');
    expect(getDevice(t, 'd1')!.interfaces).toHaveLength(1);
    // Switch: 8 RJ45-Ports; SFP-Einschübe nur auf Wunsch.
    expect(copperPorts(getDevice(t, 'd2')!)).toHaveLength(8);
    expect(getDevice(t, 'd2')!.interfaces).toHaveLength(8);
  });

  it('erzeugt deterministische, eindeutige MAC-Adressen', () => {
    expect(macFor(1, 0)).toBe('02:00:00:00:01:00');
    expect(macFor(300, 7)).toBe('02:00:00:01:2C:07');

    let t = emptyTopology();
    t = add(t, 'switch', 'S1').topology;
    t = add(t, 'router', 'R1').topology;
    const macs = t.devices.flatMap((d) => d.interfaces.map((i) => i.mac));
    expect(new Set(macs).size).toBe(macs.length);
  });

  it('lehnt leere, zu lange und doppelte Namen ab', () => {
    const t = add(emptyTopology(), 'pc', 'Server').topology;
    expect(addDevice(t, 'pc', '  ', { x: 0, y: 0 })).toMatchObject({ ok: false, error: { code: 'nameEmpty' } });
    expect(addDevice(t, 'pc', 'x'.repeat(33), { x: 0, y: 0 })).toMatchObject({
      ok: false,
      error: { code: 'nameTooLong' },
    });
    expect(addDevice(t, 'pc', 'server', { x: 0, y: 0 })).toMatchObject({ ok: false, error: { code: 'nameTaken' } });
  });

  it('benennt um und erlaubt dabei den eigenen Namen', () => {
    const t = add(emptyTopology(), 'pc', 'PC 1').topology;
    expect(renameDevice(t, 'd1', 'PC 1')).toEqual({ ok: true, value: t });
    const renamed = unwrap(renameDevice(t, 'd1', '  Webserver '));
    expect(getDevice(renamed, 'd1')!.name).toBe('Webserver');
  });

  it('schlägt freie Namen vor', () => {
    let t = add(emptyTopology(), 'pc', 'PC 1').topology;
    t = add(t, 'pc', 'PC 3').topology;
    expect(suggestName(t, 'PC')).toBe('PC 2');
  });

  it('verschiebt ohne das Original zu verändern', () => {
    const t = add(emptyTopology(), 'pc', 'PC 1').topology;
    const moved = unwrap(moveDevice(t, 'd1', { x: 40, y: 20 }));
    expect(getDevice(moved, 'd1')!.position).toEqual({ x: 40, y: 20 });
    expect(getDevice(t, 'd1')!.position).toEqual({ x: 0, y: 0 });
  });
});

describe('Kabel', () => {
  function twoClientsOneSwitch() {
    let t = emptyTopology();
    t = add(t, 'notebook', 'Client 1').topology;
    t = add(t, 'notebook', 'Client 2').topology;
    t = add(t, 'switch', 'Switch 1').topology;
    t = unwrap(connect(t, 'd1', 'd3')).topology;
    t = unwrap(connect(t, 'd2', 'd3')).topology;
    return t;
  }

  it('belegt jeweils den ersten freien Port', () => {
    const t = twoClientsOneSwitch();
    expect(t.cables).toEqual([
      { id: 'c4', a: { device: 'd1', iface: 0 }, b: { device: 'd3', iface: 0 } },
      { id: 'c5', a: { device: 'd2', iface: 0 }, b: { device: 'd3', iface: 1 } },
    ]);
  });

  it('meldet, wenn ein Gerät keinen freien Anschluss mehr hat', () => {
    let t = twoClientsOneSwitch();
    t = add(t, 'switch', 'Switch 2').topology;
    expect(connect(t, 'd1', 'd6')).toMatchObject({
      ok: false,
      error: { code: 'noFreeInterface', params: { device: 'Client 1' } },
    });
  });

  it('verhindert Kabel zu sich selbst; mehrere Kabel zwischen denselben Geräten sind erlaubt (Port-Channel, Schleife)', () => {
    const t = twoClientsOneSwitch();
    expect(connect(t, 'd3', 'd3')).toMatchObject({ ok: false, error: { code: 'sameDevice' } });
    // Der Client hat nur einen Anschluss: kein zweites Kabel möglich.
    expect(connect(t, 'd3', 'd1')).toMatchObject({ ok: false, error: { code: 'noFreeInterface' } });
    const s2 = add(t, 'switch', 'Switch 2').topology;
    const first = unwrap(connect(s2, 'd3', 'd6'));
    expect(unwrap(connect(first.topology, 'd3', 'd6')).topology.cables.filter((c) => [c.a.device, c.b.device].sort().join() === 'd3,d6')).toHaveLength(2);
  });

  it('entfernt beim Löschen eines Geräts dessen Kabel', () => {
    const t = unwrap(removeDevice(twoClientsOneSwitch(), 'd3'));
    expect(t.devices.map((d) => d.id)).toEqual(['d1', 'd2']);
    expect(t.cables).toEqual([]);
  });

  it('steckt Kabelenden auf freie Anschlüsse um', () => {
    const t = twoClientsOneSwitch();
    const moved = unwrap(replugCable(t, 'c4', 'b', 7));
    expect(moved.cables[0]!.b).toEqual({ device: 'd3', iface: 7 });
    expect(replugCable(t, 'c4', 'b', 1)).toMatchObject({ ok: false, error: { code: 'interfaceInUse' } });
    expect(replugCable(t, 'c4', 'b', 99)).toMatchObject({ ok: false, error: { code: 'unknownInterface' } });
    expect(replugCable(t, 'c4', 'b', 0)).toEqual({ ok: true, value: t });
  });

  it('gibt nach dem Entfernen eines Kabels den Port wieder frei', () => {
    let t = unwrap(removeCable(twoClientsOneSwitch(), 'c4'));
    t = add(t, 'pc', 'PC 1').topology;
    const { topology } = unwrap(connect(t, 'd6', 'd3'));
    expect(cablesOf(topology, 'd6')[0]!.b).toEqual({ device: 'd3', iface: 0 });
  });
});

describe('IP-Konfiguration', () => {
  it('speichert Masken einheitlich und entfernt leere Felder', () => {
    let t = add(emptyTopology(), 'pc', 'PC 1').topology;
    t = unwrap(configureHost(t, 'd1', { ip: ' 192.168.0.10 ', mask: '/24', gateway: '192.168.0.1', dns: '' }));
    const device = getDevice(t, 'd1')!;
    expect(device.interfaces[0]).toMatchObject({ ip: '192.168.0.10', mask: '255.255.255.0' });
    expect(device.gateway).toBe('192.168.0.1');
    expect('dns' in device).toBe(false);

    t = unwrap(configureHost(t, 'd1', { ip: '', mask: '' }));
    expect(getDevice(t, 'd1')!.interfaces[0]).toEqual({ index: 0, mac: macFor(1, 0) });
    expect('gateway' in getDevice(t, 'd1')!).toBe(false);
  });

  it('normalisiert Adressen mit führenden Nullen (auch Router-Interfaces)', () => {
    let t = add(emptyTopology(), 'pc', 'PC 1').topology;
    t = unwrap(configureHost(t, 'd1', { ip: '192.168.20.01', mask: '255.255.255.0', gateway: '192.168.20.254' }));
    const device = getDevice(t, 'd1')!;
    expect(device.interfaces[0]!.ip).toBe('192.168.20.1');
    const r = add(t, 'router', 'R1').topology;
    const r2 = unwrap(setInterfaceAddress(r, 'd2', 0, '010.0.0.01', '/8'));
    expect(getDevice(r2, 'd2')!.interfaces[0]!.ip).toBe('10.0.0.1');
  });

  it('nennt das fehlerhafte Feld', () => {
    const t = add(emptyTopology(), 'pc', 'PC 1').topology;
    expect(configureHost(t, 'd1', { ip: '10.0.0.1', mask: '255.0.255.0' })).toMatchObject({
      ok: false,
      error: { code: 'invalidMask', field: 'mask' },
    });
  });

  it('übernimmt fachlich falsche, aber lesbare Konfigurationen (für Übungen)', () => {
    const t = add(emptyTopology(), 'pc', 'PC 1').topology;
    expect(configureHost(t, 'd1', { ip: '10.0.0.0', mask: '24', gateway: '10.9.9.9' }).ok).toBe(true);
  });

  it('setzt einzelne Interfaces, aber nur Endgeräte haben eine Host-Konfiguration', () => {
    const t = add(emptyTopology(), 'router', 'R1').topology;
    expect(configureHost(t, 'd1', { ip: '10.0.0.1', mask: '24' })).toMatchObject({
      ok: false,
      error: { code: 'notAnEndpoint' },
    });
    const r = unwrap(setInterfaceAddress(t, 'd1', 1, '10.0.1.1', '24'));
    expect(getDevice(r, 'd1')!.interfaces[1]).toMatchObject({ ip: '10.0.1.1', mask: '255.255.255.0' });
    expect(setInterfaceAddress(t, 'd1', 5, '10.0.1.1', '24')).toMatchObject({ ok: false, error: { code: 'unknownInterface' } });
  });
});

describe('SFP-Einschübe', () => {
  it('sind optional: hinzufügen, entfernen und beim Einstecken ergänzen', () => {
    let t = add(emptyTopology(), 'switch', 'S1').topology;
    expect(getDevice(t, 'd1')!.interfaces.some((i) => i.sfpSlot)).toBe(false);
    t = unwrap(setSfpSlotCount(t, 'd1', 2));
    expect(getDevice(t, 'd1')!.interfaces.filter((i) => i.sfpSlot)).toHaveLength(2);
    const macs = getDevice(t, 'd1')!.interfaces.map((i) => i.mac);
    expect(new Set(macs).size).toBe(macs.length);
    t = unwrap(setSfpSlotCount(t, 'd1', 0));
    expect(getDevice(t, 'd1')!.interfaces).toHaveLength(8);
    // Modul aus der Palette: Einschub entsteht automatisch.
    t = unwrap(insertSfpModule(t, 'd1', '10G-SR')).topology;
    expect(getDevice(t, 'd1')!.interfaces.filter((i) => i.sfpSlot && i.sfp)).toHaveLength(1);
    // Ein Einschub mit Modul wird nicht entfernt.
    expect(setSfpSlotCount(t, 'd1', 0)).toMatchObject({ ok: false });
    expect(setSfpSlotCount(t, 'd1', 9)).toMatchObject({ ok: false });
    t = add(t, 'pc', 'PC').topology;
    expect(setSfpSlotCount(t, 'd2', 1)).toMatchObject({ ok: false });
  });
});

describe('Anzahl Ports', () => {
  it('erweitert mit passenden MAC-Adressen', () => {
    const t = unwrap(setSfpSlotCount(add(emptyTopology(), 'router', 'R1').topology, 'd1', 1));
    const more = unwrap(setInterfaceCount(t, 'd1', 3));
    // Der SFP-Einschub behält seine MAC und rückt ans Ende; der neue Port erhält eine freie.
    expect(getDevice(more, 'd1')!.interfaces.map((i) => [i.index, i.mac, !!i.sfpSlot])).toEqual([
      [0, macFor(1, 0), false],
      [1, macFor(1, 1), false],
      [2, macFor(1, 3), false],
      [3, macFor(1, 2), true],
    ]);
  });

  it('entfernt keine belegten Ports und hält die Grenzen ein', () => {
    let t = add(emptyTopology(), 'switch', 'S1').topology;
    t = add(t, 'pc', 'PC 1').topology;
    t = add(t, 'pc', 'PC 2').topology;
    t = add(t, 'pc', 'PC 3').topology;
    for (const pc of ['d2', 'd3', 'd4']) t = unwrap(connect(t, pc, 'd1')).topology;

    expect(setInterfaceCount(t, 'd1', 2)).toMatchObject({ ok: false, error: { code: 'interfaceConnected' } });
    expect(setInterfaceCount(t, 'd1', 1)).toMatchObject({ ok: false, error: { code: 'interfaceCountOutOfRange' } });
    expect(copperPorts(getDevice(unwrap(setInterfaceCount(t, 'd1', 3)), 'd1')!)).toHaveLength(3);
  });
});

describe('Verbinden mit gewähltem Anschluss', () => {
  it('nimmt die gewählten Anschlüsse statt der ersten freien', () => {
    let t = emptyTopology();
    const pc = add(t, 'pc', 'PC 1');
    t = pc.topology;
    const sw = add(t, 'switch', 'Switch 1');
    t = sw.topology;
    const r = connect(t, pc.id, sw.id, 'tp', { b: 5 });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.topology.cables[0]?.b).toEqual({ device: sw.id, iface: 5 });
  });

  it('lehnt einen belegten Anschluss ab', () => {
    let t = emptyTopology();
    const a = add(t, 'pc', 'PC 1');
    t = a.topology;
    const b = add(t, 'pc', 'PC 2');
    t = b.topology;
    const sw = add(t, 'switch', 'Switch 1');
    t = sw.topology;
    t = unwrap(connect(t, a.id, sw.id, 'tp', { b: 3 })).topology;
    const r = connect(t, b.id, sw.id, 'tp', { b: 3 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('interfaceInUse');
  });
});

describe('Statische Routen bearbeiten', async () => {
  const { addStaticRoute, replaceStaticRoute, setInterfaceAddress: setAddr } = await import('./topology');
  const { lookupRoute, buildRoutes } = await import('../net/routing');
  const { parseIp } = await import('../net/ipv4');
  it('ersetzt an derselben Stelle, prüft wie neu; die Reihenfolge ändert die Routenwahl nicht', () => {
    let t = emptyTopology();
    const r = addDevice(t, 'router', 'R1', { x: 0, y: 0 });
    if (!r.ok) throw new Error();
    t = r.value.topology;
    const id = r.value.id;
    t = (setAddr(t, id, 0, '10.0.0.1', '24') as { ok: true; value: typeof t }).value;
    // Standardroute zuerst, genauere Route danach: trotzdem gewinnt die genauere (Longest Match).
    t = (addStaticRoute(t, id, { network: '0.0.0.0', mask: '/0', gateway: '10.0.0.254' }) as { ok: true; value: typeof t }).value;
    t = (addStaticRoute(t, id, { network: '172.16.0.0', mask: '/16', gateway: '10.0.0.2' }) as { ok: true; value: typeof t }).value;
    const routes = buildRoutes(t.devices.find((d) => d.id === id)!).routes;
    expect(lookupRoute(routes, parseIp('172.16.5.5')!)?.prefix).toBe(16);
    expect(lookupRoute(routes, parseIp('8.8.8.8')!)?.prefix).toBe(0);
    // Bearbeiten: zweite Route auf ein anderes Netz, Platz bleibt.
    const edited = replaceStaticRoute(t, id, 1, { network: '172.17.0.0', mask: '/16', gateway: '10.0.0.3' });
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.value.devices.find((d) => d.id === id)!.routes!.map((x) => x.network)).toEqual(['0.0.0.0', '172.17.0.0']);
    // Unverändert speichern geht (kein Duplikat mit sich selbst), Duplikat einer anderen Route nicht.
    expect(replaceStaticRoute(edited.value, id, 1, { network: '172.17.0.0', mask: '/16', gateway: '10.0.0.3' }).ok).toBe(true);
    expect(replaceStaticRoute(edited.value, id, 1, { network: '0.0.0.0', mask: '/0', gateway: '10.0.0.254' }).ok).toBe(false);
    expect(replaceStaticRoute(edited.value, id, 5, { network: '1.0.0.0', mask: '/8' })).toMatchObject({ ok: false, error: { code: 'unknownRoute' } });
  });
});

describe('Statische IPv6-Routen bearbeiten', async () => {
  const { addStaticRoute6, replaceStaticRoute6, setInterfaceIpv6 } = await import('./topology');
  it('ersetzt an derselben Stelle, prüft wie neu, erkennt Duplikate anderer Routen', () => {
    let t = emptyTopology();
    const r = addDevice(t, 'router', 'R1', { x: 0, y: 0 });
    if (!r.ok) throw new Error();
    t = r.value.topology;
    const id = r.value.id;
    const okv = <T,>(x: { ok: boolean; value?: T }) => (x as { ok: true; value: T }).value;
    t = okv(setInterfaceIpv6(t, id, 0, '2001:db8:1::1/64'));
    t = okv(addStaticRoute6(t, id, { network: '::/0', gateway: '2001:db8:1::fe' }));
    t = okv(addStaticRoute6(t, id, { network: '2001:db8:2::/64', gateway: '2001:db8:1::2' }));
    const edited = replaceStaticRoute6(t, id, 1, { network: '2001:db8:3::/64', gateway: '2001:db8:1::3' });
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.value.devices.find((d) => d.id === id)!.routes6!.map((x) => x.network)).toEqual(['::/0', '2001:db8:3::/64']);
    expect(replaceStaticRoute6(edited.value, id, 1, { network: '2001:db8:3::/64', gateway: '2001:db8:1::4' }).ok).toBe(true);
    expect(replaceStaticRoute6(edited.value, id, 1, { network: '::/0', gateway: '2001:db8:1::fe' }).ok).toBe(false);
    expect(replaceStaticRoute6(edited.value, id, 7, { network: '2001:db8:9::/64', gateway: '2001:db8:1::9' })).toMatchObject({ ok: false, error: { code: 'unknownRoute' } });
  });
});
