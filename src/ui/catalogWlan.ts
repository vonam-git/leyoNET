/**
 * WLAN-Grundkurs (Reiter «WLAN GK»): sechs Einheiten zur ganzen WLAN-Thematik nach IEEE 802.11.
 * Zu jeder Einheit gibt es auf leyonet.ch/kurs-wlan.html Video, Theorie und Reflexionsfragen;
 * hier ist die Laborarbeit in leyoNET.
 *
 * 1 SSID und Beitritt (WPA2) · 2 Sicherheit: WPA2/WPA3 und Gäste · 3 Enterprise mit RADIUS (802.1X)
 * 4 Mehrere Access Points und Roaming · 5 Mesh über mehrere Stockwerke · 6 Laborarbeit «Mein sicheres WLAN».
 *
 * Adressen aus RFC 1918 (private Netze); Beispieldomänen nur .example (RFC 2606).
 */
import {
  configureHost,
  moveDevice,
  setRadiusServer,
  setWifiClient,
  setWlan,
  type Check,
  type Topology,
} from '../core';
import { t } from '../i18n';
import { Start, generalSheet, goal, task, unwrap, type CatalogEntry } from './catalogKit';

const FEATURES = ['medium.wireless'];

/** Auswahlfrage; die Antworten stehen in den Sprachdateien (`catalog.<key>.q<n>.<i>`), `right` ist die richtige. */
const choice = (key: string, n: number, count: number, right: number): Check => {
  const options = Array.from({ length: count }, (_, i) => t(`catalog.${key}.q${n}.${i + 1}`));
  return { type: 'answer', kind: 'choice', options, accept: [options[right - 1]!] };
};

const idOf = (tp: Topology, name: string) => tp.devices.find((d) => d.name === name)!.id;

const entry = (n: number, stars: CatalogEntry['stars'], features: string[], build: CatalogEntry['build']): CatalogEntry => ({
  id: `wlan-gk-${n}`,
  stars,
  features,
  level: 3,
  series: 'wlan',
  sheet: generalSheet(`wlan-gk-${n}`),
  build,
});

export const WLAN_GK: CatalogEntry[] = [
  // --- Einheit 1: SSID und Beitritt (WPA2) ----------------------------------------------------
  entry(1, 2, FEATURES, () => {
    const s = new Start()
      .add('pc', 'Server', -340, 0)
      .add('switch', 'Switch', -120, 0)
      .add('accesspoint', 'Access Point', 100, 0)
      .add('notebook', 'Notebook', 320, 0)
      .link('Server', 'Switch')
      .link('Access Point', 'Switch')
      .link('Notebook', 'Access Point', 'wireless')
      .host('Server', '192.168.1.10', '24')
      .apply((tp, id) => unwrap(configureHost(tp, id('Notebook'), { ip: '192.168.1.20', mask: '24' })));
    const k = 'wlanGk1';
    return {
      topology: s.topology,
      tasks: task(k, 2, [
        goal(k, 1, choice(k, 1, 4, 2)),
        goal(k, 2, { type: 'wlanSecurity', ssid: 'Schule', security: 'wpa2' }),
        goal(k, 3, { type: 'wlanJoined', device: 'Notebook', ssid: 'Schule' }),
        goal(k, 4, { type: 'ping', from: 'Notebook', to: 'Server' }),
      ]),
    };
  }),

  // --- Einheit 2: Sicherheit – WPA2/WPA3 und Gäste --------------------------------------------
  entry(2, 2, FEATURES, () => {
    const s = new Start()
      .add('pc', 'Server', -340, 0)
      .add('switch', 'Switch', -120, 0)
      .add('accesspoint', 'Access Point', 100, 0)
      .add('notebook', 'Notebook', 320, 0)
      .link('Server', 'Switch')
      .link('Access Point', 'Switch')
      .link('Notebook', 'Access Point', 'wireless')
      .host('Server', '192.168.1.10', '24')
      .apply((tp, id) => {
        // Ausgangslage: Das WLAN ist noch mit dem älteren WPA2 gesichert.
        let next = unwrap(setWlan(tp, id('Access Point'), { ssid: 'Schule', password: 'geheim123', band: '5', channel: 36 }));
        next = unwrap(setWifiClient(next, id('Notebook'), { ssid: 'Schule', password: 'geheim123' }));
        return unwrap(configureHost(next, id('Notebook'), { ip: '192.168.1.20', mask: '24' }));
      });
    const k = 'wlanGk2';
    return {
      topology: s.topology,
      tasks: task(k, 2, [
        goal(k, 1, choice(k, 1, 4, 3)),
        goal(k, 2, { type: 'wlanSecurity', ssid: 'Schule', security: 'wpa3' }),
        goal(k, 3, { type: 'wlanJoined', device: 'Notebook', ssid: 'Schule' }),
        goal(k, 4, choice(k, 4, 4, 2)),
      ]),
    };
  }),

  // --- Einheit 3: Enterprise mit RADIUS (802.1X) ----------------------------------------------
  entry(3, 3, [...FEATURES, 'net.dot1x'], () => {
    const s = new Start()
      .add('pc', 'RADIUS-Server', -340, 0)
      .add('switch', 'Switch', -120, 0)
      .add('accesspoint', 'Access Point', 100, 0)
      .add('notebook', 'Lehrer-Notebook', 320, 0)
      .link('RADIUS-Server', 'Switch')
      .link('Access Point', 'Switch')
      .link('Lehrer-Notebook', 'Access Point', 'wireless')
      .host('RADIUS-Server', '172.16.0.1', '24')
      .apply((tp, id) => {
        let next = unwrap(setRadiusServer(tp, id('RADIUS-Server'), { secret: 'funk-geheim', users: [{ user: 'lehrer', pass: 'Schule-2026' }] }));
        // Ausgangslage: nur WPA2-Personal, das Notebook kennt das Passwort nicht.
        next = unwrap(setWlan(next, id('Access Point'), { ssid: 'Schule', password: 'altes-pw', band: '5', channel: 36 }));
        next = unwrap(setWifiClient(next, id('Lehrer-Notebook'), { ssid: 'Schule' }));
        return unwrap(configureHost(next, id('Lehrer-Notebook'), { ip: '172.16.0.20', mask: '24' }));
      });
    const k = 'wlanGk3';
    return {
      topology: s.topology,
      tasks: task(k, 3, [
        goal(k, 1, choice(k, 1, 4, 1)),
        goal(k, 2, { type: 'wlanSecurity', ssid: 'Schule', security: 'wpa2-enterprise' }),
        goal(k, 3, { type: 'wlanJoined', device: 'Lehrer-Notebook', ssid: 'Schule' }),
        goal(k, 4, { type: 'ping', from: 'Lehrer-Notebook', to: 'RADIUS-Server' }),
      ]),
    };
  }),

  // --- Einheit 4: Mehrere Access Points und Roaming ------------------------------------------
  entry(4, 3, FEATURES, () => {
    const s = new Start()
      .add('pc', 'Server', -360, 0)
      .add('switch', 'Switch', -140, 0)
      .add('accesspoint', 'AP West', 100, -140)
      .add('accesspoint', 'AP Ost', 100, 140)
      .add('notebook', 'Notebook', 360, 140)
      .link('Server', 'Switch')
      .link('AP West', 'Switch')
      .link('AP Ost', 'Switch')
      .link('Notebook', 'AP Ost', 'wireless')
      .host('Server', '192.168.1.10', '24')
      .apply((tp, id) => {
        // Nur der West-AP strahlt schon das WLAN aus; der Ost-AP (beim Notebook) ist noch stumm.
        let next = unwrap(setWlan(tp, id('AP West'), { ssid: 'Schule', password: 'geheim123', band: '5', channel: 36 }));
        next = unwrap(setWifiClient(next, id('Notebook'), { ssid: 'Schule', password: 'geheim123' }));
        return unwrap(configureHost(next, id('Notebook'), { ip: '192.168.1.20', mask: '24' }));
      });
    const k = 'wlanGk4';
    return {
      topology: s.topology,
      tasks: task(k, 3, [
        goal(k, 1, choice(k, 1, 4, 2)),
        goal(k, 2, { type: 'wlanJoined', device: 'Notebook', ssid: 'Schule' }),
        goal(k, 3, { type: 'ping', from: 'Notebook', to: 'Server' }),
        goal(k, 4, choice(k, 4, 4, 3)),
      ]),
    };
  }),

  // --- Einheit 5: Mesh über mehrere Stockwerke ------------------------------------------------
  entry(5, 3, [...FEATURES, 'net.wlanMesh'], () => {
    const s = new Start()
      .add('pc', 'Server', -340, 0)
      .add('switch', 'Switch', -120, 0)
      .add('accesspoint', 'AP Erdgeschoss', 100, 0)
      .add('accesspoint', 'AP Treppe', 100, 200)
      .add('accesspoint', 'AP Dachstock', 100, 400)
      .add('notebook', 'Notebook', 320, 400)
      .link('Server', 'Switch')
      .link('AP Erdgeschoss', 'Switch')
      .link('AP Erdgeschoss', 'AP Treppe', 'wireless')
      .link('AP Treppe', 'AP Dachstock', 'wireless')
      .link('Notebook', 'AP Dachstock', 'wireless')
      .host('Server', '192.168.1.10', '24')
      .apply((tp, id) => {
        let next = tp;
        for (const name of ['AP Erdgeschoss', 'AP Treppe', 'AP Dachstock']) {
          next = unwrap(setWlan(next, id(name), { ssid: 'Schule', password: 'geheim123', band: '5', channel: 36 }));
        }
        next = unwrap(setWifiClient(next, id('Notebook'), { ssid: 'Schule', password: 'geheim123' }));
        return unwrap(configureHost(next, id('Notebook'), { ip: '192.168.1.20', mask: '24' }));
      });
    const k = 'wlanGk5';
    return {
      topology: s.topology,
      tasks: task(k, 3, [
        goal(k, 1, choice(k, 1, 4, 2)),
        goal(k, 2, { type: 'meshReach', device: 'AP Dachstock', max: 2 }),
        goal(k, 3, { type: 'ping', from: 'Notebook', to: 'Server' }),
      ]),
    };
  }),

  // --- Einheit 6: Laborarbeit «Mein sicheres WLAN» -------------------------------------------
  entry(6, 4, FEATURES, () => {
    const s = new Start()
      .add('pc', 'Server', -360, 0)
      .add('switch', 'Switch', -140, 0)
      .add('accesspoint', 'Access Point', 100, 0)
      .add('notebook', 'Notebook', 320, -120)
      .add('smartphone', 'Smartphone', 320, 120)
      .link('Server', 'Switch')
      .link('Access Point', 'Switch')
      .link('Notebook', 'Access Point', 'wireless')
      .link('Smartphone', 'Access Point', 'wireless')
      .host('Server', '192.168.1.10', '24')
      .apply((tp, id) => {
        let next = unwrap(configureHost(tp, id('Notebook'), { ip: '192.168.1.20', mask: '24' }));
        return unwrap(configureHost(next, id('Smartphone'), { ip: '192.168.1.21', mask: '24' }));
      });
    const k = 'wlanGk6';
    return {
      topology: s.topology,
      tasks: task(k, 4, [
        goal(k, 1, { type: 'wlanSecurity', ssid: 'Schulhaus', security: 'wpa3' }),
        goal(k, 2, { type: 'wlanJoined', device: 'Notebook', ssid: 'Schulhaus' }),
        goal(k, 3, { type: 'wlanJoined', device: 'Smartphone', ssid: 'Schulhaus' }),
        goal(k, 4, { type: 'ping', from: 'Notebook', to: 'Server' }),
        goal(k, 5, { type: 'ping', from: 'Smartphone', to: 'Server' }),
      ]),
    };
  }),
];

// --- Musterlösungen (Katalogtest, Arbeitsblätter) -------------------------------------------------

const join = (tp: Topology, ap: string, ssid: string, security: 'wpa2' | 'wpa3' | 'wpa2-enterprise', password: string, radius = '') =>
  unwrap(setWlan(tp, idOf(tp, ap), { ssid, security, band: '5', channel: 36, ...(password ? { password } : {}), ...(radius ? { radius } : {}) }));

export const WLAN_GK_SOLUTIONS: Record<string, (t: Topology) => Topology> = {
  'wlan-gk-1': (t) => {
    t = join(t, 'Access Point', 'Schule', 'wpa2', 'geheim123');
    return unwrap(setWifiClient(t, idOf(t, 'Notebook'), { ssid: 'Schule', password: 'geheim123' }));
  },
  'wlan-gk-2': (t) => {
    // Auf WPA3 umstellen (gleiches Passwort, SAE statt PSK).
    t = join(t, 'Access Point', 'Schule', 'wpa3', 'geheim123');
    return unwrap(setWifiClient(t, idOf(t, 'Notebook'), { ssid: 'Schule', password: 'geheim123' }));
  },
  'wlan-gk-3': (t) => {
    t = join(t, 'Access Point', 'Schule', 'wpa2-enterprise', '', '172.16.0.1');
    return unwrap(setWifiClient(t, idOf(t, 'Lehrer-Notebook'), { ssid: 'Schule', user: 'lehrer', password: 'Schule-2026' }));
  },
  'wlan-gk-4': (t) => {
    // Der Ost-AP strahlt dasselbe WLAN aus (gleiches SSID und Passwort) – so bleibt das Notebook verbunden.
    return join(t, 'AP Ost', 'Schule', 'wpa2', 'geheim123');
  },
  'wlan-gk-5': (t) => {
    for (const name of ['AP Erdgeschoss', 'AP Treppe', 'AP Dachstock']) {
      t = unwrap(setWlan(t, idOf(t, name), { ssid: 'Schule', password: 'geheim123', band: '5', channel: 36, mesh: true }));
    }
    return t;
  },
  'wlan-gk-6': (t) => {
    t = join(t, 'Access Point', 'Schulhaus', 'wpa3', 'profi-passwort');
    t = unwrap(setWifiClient(t, idOf(t, 'Notebook'), { ssid: 'Schulhaus', password: 'profi-passwort' }));
    return unwrap(setWifiClient(t, idOf(t, 'Smartphone'), { ssid: 'Schulhaus', password: 'profi-passwort' }));
  },
};
