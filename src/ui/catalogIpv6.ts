/**
 * IPv6-Grundkurs (Reiter «IPv6 GK»): sieben Einheiten nach dem Bildungskonzept «IPv6 Grundkurs»,
 * auf den heutigen Stand der Normen gebracht. Zu jeder Einheit gibt es auf leyonet.ch/kurs-ipv6.html
 * Video, Theorie, Übungen und Reflexionsfragen; hier ist die Laborarbeit in leyoNET.
 *
 * 1 Aufbau der Adresse (RFC 4291, RFC 5952) · 2 Adresstypen und Gültigkeitsbereich (RFC 4291, RFC 4193)
 * 3 ICMPv6 (RFC 4443) · 4 NDP und SLAAC (RFC 4861, RFC 4862) · 5 DHCPv6 und DNS (RFC 9915, RFC 8106)
 * 6 Laborarbeit «Meine erste IPv6-Umgebung» · 7 Dual Stack und Ausblick (RFC 6333, RFC 6146).
 *
 * Adressen nur aus dem Dokumentationsbereich 2001:db8::/32 (RFC 3849) und Unique Local (RFC 4193).
 */
import {
  addDnsRecord,
  addStaticRoute6,
  configureHost,
  configureHost6,
  setDnsServerEnabled,
  setInterfaceAddress,
  setInterfaceCount,
  setInterfaceDhcp6,
  setInterfaceDns6,
  setInterfaceIpv6,
  setIpMode,
  type Check,
  type Topology,
} from '../core';
import { t } from '../i18n';
import { Start, generalSheet, goal, task, unwrap, type CatalogEntry } from './catalogKit';

const P = '2001:db8:acad';
const FEATURES = ['net.ipv6'];

/** Auswahlfrage; die Antworten stehen in den Sprachdateien (`catalog.<key>.q<n>.<i>`), `right` ist die richtige. */
const choice = (key: string, n: number, count: number, right: number): Check => {
  const options = Array.from({ length: count }, (_, i) => t(`catalog.${key}.q${n}.${i + 1}`));
  return { type: 'answer', kind: 'choice', options, accept: [options[right - 1]!] };
};
const answer = (...accept: string[]): Check => ({ type: 'answer', accept });

const v6 = (s: Start) => s.apply((t) => unwrap(setIpMode(t, 'ipv6')));
const auto = (...names: string[]) => (t: Topology, id: (n: string) => string) => names.reduce((acc, n) => unwrap(configureHost6(acc, id(n), { auto: true })), t);
const manual = (name: string, address = '', gateway = '', dns = '') => (t: Topology, id: (n: string) => string) =>
  unwrap(configureHost6(t, id(name), { auto: false, ...(address ? { address } : {}), ...(gateway ? { gateway } : {}), ...(dns ? { dns } : {}) }));
const addr6 = (router: string, index: number, cidr: string) => (t: Topology, id: (n: string) => string) => unwrap(setInterfaceIpv6(t, id(router), index, cidr));

const entry = (n: number, stars: CatalogEntry['stars'], build: CatalogEntry['build']): CatalogEntry => ({
  id: `ipv6-gk-${n}`,
  stars,
  features: n === 7 ? [...FEATURES, 'service.web'] : n >= 5 ? [...FEATURES, 'service.web', 'service.dns'] : FEATURES,
  level: 4,
  series: 'ipv6',
  sheet: generalSheet(`ipv6-gk-${n}`),
  build,
});

export const IPV6_GK: CatalogEntry[] = [
  // --- Einheit 1: Aufbau einer IPv6-Adresse ---------------------------------------------------
  entry(1, 2, () => {
    const s = v6(new Start().add('switch', 'Switch', 0, -100).add('pc', 'PC 1', -220, 100).add('pc', 'PC 2', 220, 100))
      .link('PC 1', 'Switch')
      .link('PC 2', 'Switch')
      .apply(manual('PC 1'))
      .apply(manual('PC 2'))
      .area(`LAN ${P}:1::/64`, 'blue', -360, -190, 720, 380, `${P}:1::/64`);
    const k = 'ipv6Gk1';
    return {
      topology: s.topology,
      tasks: task(k, 2, [
        goal(k, 1, answer('2001:db8::1:0:0:ab')),
        goal(k, 2, answer('2001:0db8:acad:0000:0000:0000:0000:0001')),
        goal(k, 3, answer(`${P}:1::/64`)),
        goal(k, 4, answer('64')),
        goal(k, 5, { type: 'address', device: 'PC 1', address: `${P}:1::10/64` }),
        goal(k, 6, { type: 'address', device: 'PC 2', address: `${P}:1::11/64` }),
        goal(k, 7, { type: 'ping', from: 'PC 1', to: 'PC 2' }),
      ]),
    };
  }),

  // --- Einheit 2: Adresstypen und Gültigkeitsbereich ------------------------------------------
  entry(2, 2, () => {
    const s = v6(new Start().add('pc', 'PC Büro', -380, 0).add('router', 'Router', 0, 0).add('pc', 'PC Labor', 380, 0))
      .link('PC Büro', 'Router')
      .link('Router', 'PC Labor')
      .apply(auto('PC Büro', 'PC Labor'))
      .area('Büro (Global Unicast)', 'blue', -500, -110, 420, 220)
      .area('Labor (Unique Local)', 'green', 80, -110, 420, 220);
    const k = 'ipv6Gk2';
    return {
      topology: s.topology,
      tasks: task(k, 2, [
        goal(k, 1, { type: 'address', device: 'Router', address: `${P}:a::1/64` }),
        goal(k, 2, { type: 'address', device: 'Router', address: 'fd3c:7a91:52e0:b::1/64' }),
        goal(k, 3, { type: 'ping', from: 'PC Büro', to: 'PC Labor' }),
        goal(k, 4, choice(k, 4, 4, 2)),
        goal(k, 5, choice(k, 5, 4, 3)),
        goal(k, 6, choice(k, 6, 4, 2)),
        goal(k, 7, answer('2000::/3')),
        goal(k, 8, choice(k, 8, 3, 3)),
      ]),
    };
  }),

  // --- Einheit 3: ICMPv6 – Ping, Traceroute, Fehlermeldungen ----------------------------------
  entry(3, 3, () => {
    const s = v6(new Start().add('pc', 'PC A', -540, 0).add('router', 'R1', -180, 0).add('router', 'R2', 180, 0).add('pc', 'PC B', 540, 0))
      .link('PC A', 'R1')
      .link('R1', 'R2')
      .link('R2', 'PC B')
      .apply(manual('PC A', `${P}:1::10/64`, `${P}:1::1`))
      .apply(manual('PC B', `${P}:2::10/64`, `${P}:2::1`))
      .apply(addr6('R1', 0, `${P}:1::1/64`))
      .apply(addr6('R1', 1, `${P}:ff::1/64`))
      .apply(addr6('R2', 0, `${P}:ff::2/64`))
      .apply(addr6('R2', 1, `${P}:2::1/64`))
      .apply((t, id) => unwrap(addStaticRoute6(t, id('R1'), { network: `${P}:2::/64`, gateway: `${P}:ff::2` })));
    const k = 'ipv6Gk3';
    return {
      topology: s.topology,
      tasks: task(k, 3, [
        goal(k, 1, { type: 'ping', from: 'PC A', to: 'PC B' }),
        goal(k, 2, { type: 'packetSeen', protocol: 'ICMPv6', from: 'PC A' }),
        goal(k, 3, answer('128')),
        goal(k, 4, answer('129')),
        goal(k, 5, choice(k, 5, 4, 3)),
        goal(k, 6, choice(k, 6, 3, 2)),
      ]),
    };
  }),

  // --- Einheit 4: Neighbor Discovery und SLAAC ------------------------------------------------
  entry(4, 3, () => {
    const s = v6(new Start().add('router', 'Router', 0, -180).add('switch', 'Switch', 0, 0).add('pc', 'PC 1', -280, 170).add('pc', 'PC 2', 0, 190).add('notebook', 'Notebook', 280, 170))
      .link('Router', 'Switch')
      .link('PC 1', 'Switch')
      .link('PC 2', 'Switch')
      .link('Notebook', 'Switch')
      .apply(auto('PC 1', 'PC 2', 'Notebook'));
    const k = 'ipv6Gk4';
    return {
      topology: s.topology,
      tasks: task(k, 3, [
        goal(k, 1, { type: 'address', device: 'Router', address: `${P}:10::1/64` }),
        goal(k, 2, { type: 'address', device: 'PC 1', address: `${P}:10::/64`, origin: 'slaac' }),
        goal(k, 3, { type: 'address', device: 'Notebook', address: `${P}:10::/64`, origin: 'slaac' }),
        goal(k, 4, { type: 'ping', from: 'PC 1', to: 'Notebook' }),
        goal(k, 5, choice(k, 5, 4, 2)),
        goal(k, 6, answer('ff02::1:ff00:5a')),
        goal(k, 7, answer('21a:2bff:fe3c:4d5e', '021a:2bff:fe3c:4d5e')),
        goal(k, 8, choice(k, 8, 3, 1)),
      ]),
    };
  }),

  // --- Einheit 5: DHCPv6 und DNS --------------------------------------------------------------
  entry(5, 3, () => {
    const s = v6(
      new Start()
        .add('router', 'Router', 0, -160)
        .add('switch', 'Switch', -260, 0)
        .add('pc', 'PC 1', -460, 170)
        .add('pc', 'PC 2', -260, 190)
        .add('server', 'DNS-Server', -60, 170)
        .add('server', 'Webserver', 300, 0),
    )
      .link('Router', 'Switch')
      .link('PC 1', 'Switch')
      .link('PC 2', 'Switch')
      .link('DNS-Server', 'Switch')
      .link('Router', 'Webserver')
      .apply(auto('PC 1', 'PC 2'))
      .apply(addr6('Router', 0, `${P}:20::1/64`))
      .apply(addr6('Router', 1, `${P}:30::1/64`))
      .apply(manual('DNS-Server', `${P}:20::53/64`, `${P}:20::1`))
      .apply(manual('Webserver', `${P}:30::80/64`, `${P}:30::1`))
      .web('Webserver', t('catalog.ipv6Gk5.page'))
      .apply((t, id) => {
        const next = unwrap(setDnsServerEnabled(t, id('DNS-Server'), true));
        return unwrap(addDnsRecord(next, id('DNS-Server'), { name: 'www.kurs.example', type: 'AAAA', value: `${P}:30::80`, ttl: 300 }));
      });
    const k = 'ipv6Gk5';
    return {
      topology: s.topology,
      tasks: task(k, 3, [
        goal(k, 1, { type: 'address', device: 'PC 1', address: `${P}:20::/64`, origin: 'dhcpv6' }),
        goal(k, 2, { type: 'address', device: 'PC 2', address: `${P}:20::/64`, origin: 'dhcpv6' }),
        goal(k, 3, { type: 'http', from: 'PC 1', url: 'http://www.kurs.example/' }),
        goal(k, 4, choice(k, 4, 4, 1)),
        goal(k, 5, answer('546/547', '546 547', '546 und 547', '546, 547')),
        goal(k, 6, choice(k, 6, 4, 1)),
      ]),
    };
  }),

  // --- Einheit 6: Laborarbeit «Meine erste IPv6-Umgebung» -------------------------------------
  entry(6, 4, () => {
    const s = v6(
      new Start()
        .add('router', 'R1', -200, -120)
        .add('router', 'R2', 200, -120)
        .add('switch', 'Switch Verwaltung', -420, 80)
        .add('pc', 'PC V1', -560, 250)
        .add('pc', 'PC V2', -300, 250)
        .add('switch', 'Switch Produktion', 140, 80)
        .add('pc', 'PC P1', 140, 250)
        .add('server', 'Server', 480, 80),
    )
      .apply((t, id) => unwrap(setInterfaceCount(t, id('R2'), 3)))
      .link('R1', 'R2')
      .link('R1', 'Switch Verwaltung')
      .link('PC V1', 'Switch Verwaltung')
      .link('PC V2', 'Switch Verwaltung')
      .link('R2', 'Switch Produktion')
      .link('PC P1', 'Switch Produktion')
      .link('R2', 'Server')
      .apply(auto('PC V1', 'PC V2', 'PC P1'))
      .apply(manual('Server'))
      .web('Server', t('catalog.ipv6Gk6.page'))
      .apply((t, id) => unwrap(setDnsServerEnabled(t, id('Server'), true)))
      .area(`Verwaltung ${P}:10::/64 (SLAAC)`, 'blue', -660, 20, 480, 320, `${P}:10::/64`)
      .area(`Produktion ${P}:20::/64 (DHCPv6)`, 'green', 20, 20, 300, 320, `${P}:20::/64`)
      .area(`Server ${P}:30::/64`, 'orange', 360, 0, 260, 180, `${P}:30::/64`);
    const k = 'ipv6Gk6';
    return {
      topology: s.topology,
      tasks: task(k, 4, [
        goal(k, 1, { type: 'address', device: 'Server', address: `${P}:30::10/64` }),
        goal(k, 2, { type: 'address', device: 'PC V1', address: `${P}:10::/64`, origin: 'slaac' }),
        goal(k, 3, { type: 'address', device: 'PC P1', address: `${P}:20::/64`, origin: 'dhcpv6' }),
        goal(k, 4, { type: 'pings', pairs: [['PC V1', 'PC P1'], ['PC P1', 'PC V2'], ['PC V2', 'Server']] }),
        goal(k, 5, { type: 'http', from: 'PC V1', url: 'http://intranet.kurs.example/' }),
        goal(k, 6, { type: 'http', from: 'PC P1', url: `http://[${P}:30::10]/` }),
      ]),
    };
  }),

  // --- Einheit 7: Abschluss – Dual Stack und Ausblick -----------------------------------------
  entry(7, 3, () => {
    const s = new Start()
      .add('pc', 'PC', -400, 0)
      .add('router', 'Router', 0, 0)
      .add('server', 'Webserver', 400, 0)
      .link('PC', 'Router')
      .link('Router', 'Webserver')
      .apply((t) => unwrap(setIpMode(t, 'dual')))
      .apply((t, id) => {
        let next = unwrap(setInterfaceAddress(t, id('Router'), 0, '192.168.40.1', '24'));
        next = unwrap(setInterfaceAddress(next, id('Router'), 1, '192.168.41.1', '24'));
        next = unwrap(configureHost(next, id('PC'), { ip: '192.168.40.10', mask: '24', gateway: '192.168.40.1' }));
        next = unwrap(configureHost(next, id('Webserver'), { ip: '192.168.41.80', mask: '24', gateway: '192.168.41.1' }));
        return unwrap(configureHost6(next, id('PC'), { auto: true }));
      })
      .web('Webserver', t('catalog.ipv6Gk7.page'));
    const k = 'ipv6Gk7';
    return {
      topology: s.topology,
      tasks: task(k, 3, [
        goal(k, 1, { type: 'http', from: 'PC', url: 'http://192.168.41.80/' }),
        goal(k, 2, { type: 'address', device: 'Webserver', address: `${P}:41::80/64` }),
        goal(k, 3, { type: 'http', from: 'PC', url: `http://[${P}:41::80]/` }),
        goal(k, 4, choice(k, 4, 4, 2)),
        goal(k, 5, choice(k, 5, 4, 3)),
        goal(k, 6, choice(k, 6, 4, 1)),
      ]),
    };
  }),
];

// --- Musterlösungen (Katalogtest, Arbeitsblätter) -------------------------------------------------

const idOf = (t: Topology, name: string) => t.devices.find((d) => d.name === name)!.id;
const route6 = (t: Topology, router: string, network: string, gateway: string) => unwrap(addStaticRoute6(t, idOf(t, router), { network, gateway }));
const iface6 = (t: Topology, router: string, index: number, cidr: string) => unwrap(setInterfaceIpv6(t, idOf(t, router), index, cidr));
const host6 = (t: Topology, name: string, address: string, gateway = '') => unwrap(configureHost6(t, idOf(t, name), { auto: false, address, ...(gateway ? { gateway } : {}) }));

export const IPV6_GK_SOLUTIONS: Record<string, (t: Topology) => Topology> = {
  'ipv6-gk-1': (t) => host6(host6(t, 'PC 1', `${P}:1::10/64`), 'PC 2', `${P}:1::11/64`),
  'ipv6-gk-2': (t) => iface6(iface6(t, 'Router', 0, `${P}:a::1/64`), 'Router', 1, 'fd3c:7a91:52e0:b::1/64'),
  'ipv6-gk-3': (t) => route6(t, 'R2', `${P}:1::/64`, `${P}:ff::1`),
  'ipv6-gk-4': (t) => iface6(t, 'Router', 0, `${P}:10::1/64`),
  'ipv6-gk-5': (t) => {
    const r = idOf(t, 'Router');
    return unwrap(setInterfaceDns6(unwrap(setInterfaceDhcp6(t, r, 0, true)), r, 0, `${P}:20::53`));
  },
  'ipv6-gk-6': (t) => {
    t = iface6(t, 'R1', 0, `${P}:ff::1/64`);
    t = iface6(t, 'R1', 1, `${P}:10::1/64`);
    t = iface6(t, 'R2', 0, `${P}:ff::2/64`);
    t = iface6(t, 'R2', 1, `${P}:20::1/64`);
    t = iface6(t, 'R2', 2, `${P}:30::1/64`);
    t = unwrap(setInterfaceDhcp6(t, idOf(t, 'R2'), 1, true));
    t = unwrap(setInterfaceDns6(t, idOf(t, 'R1'), 1, `${P}:30::10`));
    t = unwrap(setInterfaceDns6(t, idOf(t, 'R2'), 1, `${P}:30::10`));
    t = route6(route6(t, 'R1', `${P}:20::/64`, `${P}:ff::2`), 'R1', `${P}:30::/64`, `${P}:ff::2`);
    t = route6(t, 'R2', `${P}:10::/64`, `${P}:ff::1`);
    t = host6(t, 'Server', `${P}:30::10/64`, `${P}:30::1`);
    return unwrap(addDnsRecord(t, idOf(t, 'Server'), { name: 'intranet.kurs.example', type: 'AAAA', value: `${P}:30::10`, ttl: 300 }));
  },
  'ipv6-gk-7': (t) => host6(iface6(iface6(t, 'Router', 0, `${P}:40::1/64`), 'Router', 1, `${P}:41::1/64`), 'Webserver', `${P}:41::80/64`, `${P}:41::1`),
};
