import { describe, expect, it } from 'vitest';
import { parseProject, serializeProject } from '../io/project';
import { NetBuilder, unwrap } from '../sim/testing';
import { linkStatus } from './links';
import {
  addDevice,
  assignApGroup,
  configureHost,
  emptyTopology,
  getDevice,
  removeApGroup,
  removeWlanProfile,
  renameDevice,
  setApGroup,
  setApMode,
  setDhcpPool,
  setWifiClient,
  setWlan,
  setWlanProfile,
  setWlcConfig,
} from './topology';
import { controllerOf, profilesForAp, servedWlans } from './wlc';
import type { WlanProfile } from './types';

const BUERO: WlanProfile = { id: 1, name: 'BUERO', ssid: 'Büro', password: 'geheim123', vlan: 10, band: 'both' };
const GAESTE: WlanProfile = { id: 2, name: 'GAESTE', ssid: 'Gäste', vlan: 30, band: '2.4' };

function office() {
  const net = new NetBuilder();
  const wlc = net.add('wlc', 'WLC');
  net.apply((t) => configureHost(t, wlc, { ip: '10.0.1.5', mask: '24', gateway: '10.0.1.1' }));
  net.apply((t) => setWlcConfig(t, wlc, { profiles: [BUERO, GAESTE] }));
  const ap = net.add('accesspoint', 'AP1');
  net.apply((t) => setWlan(t, ap, { ssid: 'Alt', band: '2.4', channel: 6 }));
  net.apply((t) => setApMode(t, ap, { mode: 'managed', controller: '10.0.1.5' }));
  return { net, wlc, ap };
}

describe('WLAN-Controller im Modell', () => {
  it('legt einen Controller an (Appliance, 1–4 Anschlüsse, Rack)', () => {
    const { topology, id } = unwrap(addDevice(emptyTopology(), 'wlc', 'WLC', { x: 0, y: 0 }, { ports: 4 }));
    expect(getDevice(topology, id)?.interfaces).toHaveLength(4);
    expect(unwrap(addDevice(emptyTopology(), 'wlc', 'WLC', { x: 0, y: 0 }, { ports: 9 })).topology.devices[0]?.interfaces).toHaveLength(4);
  });

  it('prüft Profile: ID, Name, SSID, Schlüssel, VLAN und Eindeutigkeit', () => {
    const { net, wlc } = office();
    const t = net.topology;
    const err = (p: Partial<WlanProfile>) => {
      const r = setWlanProfile(t, wlc, { ...BUERO, id: 3, name: 'NEU', ssid: 'Neu', ...p });
      return r.ok ? null : r.error.code;
    };
    expect(err({})).toBeNull();
    expect(err({ id: 0 })).toBe('invalidWlanId');
    expect(err({ id: 17 })).toBe('invalidWlanId');
    expect(err({ name: 'mit Leerschlag' })).toBe('invalidProfileName');
    expect(err({ ssid: '' })).toBe('invalidSsid');
    expect(err({ password: 'kurz' })).toBe('invalidPassword');
    expect(err({ vlan: 4095 })).toBe('invalidVlan');
    expect(err({ name: 'gaeste' })).toBe('duplicateProfileName');
    expect(err({ ssid: 'Gäste' })).toBe('duplicateSsid');
    // Gleiche ID ersetzt das Profil.
    const replaced = unwrap(setWlanProfile(t, wlc, { ...BUERO, vlan: 11 }));
    expect(getDevice(replaced, wlc)?.wlc?.profiles.find((p) => p.id === 1)?.vlan).toBe(11);
  });

  it('AP-Gruppen: «default» ohne Festlegung strahlt alles aus, eigene Gruppen nur ihre Profile', () => {
    const { net, wlc, ap } = office();
    const config = () => getDevice(net.topology, wlc)!.wlc;
    expect(profilesForAp(config(), 'AP1').map((p) => p.id)).toEqual([1, 2]);
    // Funkband: Profil «Gäste» nur 2,4 GHz.
    expect(profilesForAp(config(), 'AP1', '5').map((p) => p.id)).toEqual([1]);
    net.apply((t) => setApGroup(t, wlc, { name: 'Lager', profiles: [2] }));
    net.apply((t) => assignApGroup(t, wlc, 'ap1', 'lager'));
    expect(config()?.aps).toEqual([{ ap: 'ap1', group: 'Lager' }]);
    expect(profilesForAp(config(), 'AP1').map((p) => p.id)).toEqual([2]);
    expect(servedWlans(net.topology, getDevice(net.topology, ap)!).map((w) => [w.ssid, w.vlan])).toEqual([['Gäste', 30]]);
    // Unbekannte Gruppe wird abgelehnt; Profil löschen entfernt es aus der Gruppe.
    expect(assignApGroup(net.topology, wlc, 'AP2', 'Fehlt')).toMatchObject({ ok: false, error: { code: 'unknownApGroup' } });
    net.apply((t) => removeWlanProfile(t, wlc, 2));
    expect(config()?.groups).toEqual([{ name: 'Lager', profiles: [] }]);
    net.apply((t) => removeApGroup(t, wlc, 'Lager'));
    expect(config()?.groups).toBeUndefined();
    expect(config()?.aps).toBeUndefined();
  });

  it('benennt die Zuordnung mit, wenn der Access Point umbenannt wird', () => {
    const { net, wlc, ap } = office();
    net.apply((t) => setApGroup(t, wlc, { name: 'Lager', profiles: [2] }));
    net.apply((t) => assignApGroup(t, wlc, 'AP1', 'Lager'));
    net.apply((t) => renameDevice(t, ap, 'AP-Lager'));
    expect(getDevice(net.topology, wlc)?.wlc?.aps).toEqual([{ ap: 'AP-Lager', group: 'Lager' }]);
  });

  it('Betriebsart: verwaltet behält Funkband und Kanal, zurück zu eigenständig ohne SSID schaltet das Funknetz aus', () => {
    const { net, ap } = office();
    expect(getDevice(net.topology, ap)?.wlan).toEqual({ ssid: 'Alt', band: '2.4', channel: 6, mode: 'managed', controller: '10.0.1.5' });
    expect(setApMode(net.topology, ap, { mode: 'managed', ip: '10.0.1.20' })).toMatchObject({ ok: false, error: { code: 'maskRequired' } });
    expect(setApMode(net.topology, ap, { mode: 'managed', controller: 'x' })).toMatchObject({ ok: false, error: { code: 'invalidIp' } });
    // Funkeinstellungen ändern lässt Betriebsart und Controller stehen.
    net.apply((t) => setWlan(t, ap, { ssid: '', band: '5', channel: 36 }));
    expect(getDevice(net.topology, ap)?.wlan).toMatchObject({ band: '5', mode: 'managed', controller: '10.0.1.5' });
    net.apply((t) => setApMode(t, ap, { mode: 'standalone' }));
    expect(getDevice(net.topology, ap)?.wlan).toBeUndefined();
  });

  it('findet den Controller fest eingetragen oder über DHCP-Option 43', () => {
    const { net, ap } = office();
    const apDevice = () => getDevice(net.topology, ap)!;
    expect(controllerOf(net.topology, apDevice())?.name).toBe('WLC');
    net.apply((t) => setApMode(t, ap, { mode: 'managed' }));
    expect(controllerOf(net.topology, apDevice())).toBeUndefined();
    const router = net.add('router', 'R1');
    net.apply((t) => setDhcpPool(t, router, 'AP', { name: 'AP', network: '10.0.1.0', mask: '255.255.255.0', gateway: '10.0.1.1', wlc: '10.0.1.5' }));
    expect(controllerOf(net.topology, apDevice())?.name).toBe('WLC');
    expect(setDhcpPool(net.topology, router, 'AP', { name: 'AP', wlc: 'kein' })).toMatchObject({ ok: false, error: { code: 'invalidIp' } });
  });

  it('Funkverbindung zum verwalteten AP: SSID und Schlüssel aus dem Profil des Controllers', () => {
    const { net, ap } = office();
    const nb = net.add('notebook', 'NB');
    net.apply((t) => setWifiClient(t, nb, { ssid: 'Büro', password: 'geheim123' }));
    const cable = net.link(nb, ap, 'wireless');
    const status = () => linkStatus(net.topology, net.topology.cables.find((c) => c.id === cable)!);
    expect(status().up).toBe(true);
    net.apply((t) => setWifiClient(t, nb, { ssid: 'Büro', password: 'falsch123' }));
    expect(status()).toMatchObject({ up: false, reason: 'wrongPassword' });
    net.apply((t) => setWifiClient(t, nb, { ssid: 'Alt' }));
    expect(status()).toMatchObject({ up: false, reason: 'ssidMismatch' });
  });

  it('Projektdatei: Controller, Betriebsart und Option 43 bleiben erhalten; alte Dateien ohne Betriebsart laufen unverändert', () => {
    const { net, wlc } = office();
    net.apply((t) => setApGroup(t, wlc, { name: 'Lager', profiles: [2] }));
    net.apply((t) => assignApGroup(t, wlc, 'AP1', 'Lager'));
    const router = net.add('router', 'R1');
    net.apply((t) => setDhcpPool(t, router, 'AP', { name: 'AP', network: '10.0.1.0', mask: '255.255.255.0', wlc: '10.0.1.5' }));
    const parsed = parseProject(serializeProject(net.topology));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.topology).toEqual(net.topology);

    const old = new NetBuilder();
    const ap = old.add('accesspoint', 'AP');
    old.apply((t) => setWlan(t, ap, { ssid: 'Schule', band: '5', channel: 36 }));
    const reparsed = parseProject(serializeProject(old.topology));
    expect(reparsed.ok && getDevice(reparsed.topology, ap)?.wlan).toEqual({ ssid: 'Schule', band: '5', channel: 36 });
  });

  it('weist manipulierte Dateien ab (falsche Betriebsart, Profil mit ungültigem VLAN, Controller-Daten am falschen Gerät)', () => {
    const { net, wlc, ap } = office();
    const data = JSON.parse(serializeProject(net.topology));
    const device = (id: string) => data.topology.devices.find((d: { id: string }) => d.id === id);
    const variants: ((d: typeof data) => void)[] = [
      () => (device(ap).wlan.mode = 'zentral'),
      () => (device(wlc).wlc.profiles[0].vlan = 5000),
      () => (device(wlc).wlc.profiles[0].ssid = 'x'.repeat(40)),
      () => (device(ap).wlc = { profiles: [] }),
      () => (device(wlc).wlc.groups = [{ name: 'A', profiles: [9] }]),
    ];
    for (const change of variants) {
      const copy = JSON.parse(JSON.stringify(data));
      const saved = data.topology;
      data.topology = copy.topology;
      change(data);
      expect(parseProject(JSON.stringify(data)).ok).toBe(false);
      data.topology = saved;
    }
  });
});
