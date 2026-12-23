/**
 * IPv4-Grundkurs (Reiter «IPv4 GK»): sieben Einheiten zu den Grundlagen von IPv4, analog zum
 * IPv6-Grundkurs aufgebaut. Zu jeder Einheit gibt es auf leyonet.ch/kurs-ipv4.html Video, Theorie
 * und Reflexionsfragen; hier ist die Laborarbeit in leyoNET.
 *
 * 1 Adressen und Subnetze · 2 ARP · 3 ICMP und Routing · 4 Statisches Routing
 * 5 DHCP · 6 DNS · 7 NAT und Dual-Stack-Ausblick.
 *
 * Adressen aus RFC 1918 (privat) und RFC 5737 (Dokumentation, 192.0.2.0/24, 198.51.100.0/24,
 * 203.0.113.0/24); Beispieldomänen nur .example (RFC 2606).
 */
import {
  addDnsRecord,
  addStaticRoute,
  configureHost,
  setDhcpServer,
  setDnsServerEnabled,
  setInterfaceAddress,
  setInterfaceNat,
  type Check,
  type Topology,
} from '../core';
import { t } from '../i18n';
import { Start, generalSheet, goal, task, unwrap, type CatalogEntry } from './catalogKit';

/** Auswahlfrage; die Antworten stehen in den Sprachdateien (`catalog.<key>.q<n>.<i>`), `right` ist die richtige. */
const choice = (key: string, n: number, count: number, right: number): Check => {
  const options = Array.from({ length: count }, (_, i) => t(`catalog.${key}.q${n}.${i + 1}`));
  return { type: 'answer', kind: 'choice', options, accept: [options[right - 1]!] };
};
const answer = (...accept: string[]): Check => ({ type: 'answer', accept });

const idOf = (tp: Topology, name: string) => tp.devices.find((d) => d.name === name)!.id;

const entry = (n: number, stars: CatalogEntry['stars'], features: string[], build: CatalogEntry['build']): CatalogEntry => ({
  id: `ipv4-gk-${n}`,
  stars,
  features,
  level: 2,
  series: 'ipv4',
  sheet: generalSheet(`ipv4-gk-${n}`),
  build,
});

export const IPV4_GK: CatalogEntry[] = [
  // --- Einheit 1: Adressen und Subnetze -------------------------------------------------------
  entry(1, 1, [], () => {
    const s = new Start()
      .add('switch', 'Switch', 0, -100)
      .add('pc', 'PC 1', -220, 100)
      .add('pc', 'PC 2', 220, 100)
      .link('PC 1', 'Switch')
      .link('PC 2', 'Switch')
      .area('LAN 192.168.10.0/24', 'blue', -360, -190, 720, 380, '192.168.10.0/24');
    const k = 'ipv4Gk1';
    return {
      topology: s.topology,
      tasks: task(k, 1, [
        goal(k, 1, choice(k, 1, 4, 2)),
        goal(k, 2, answer('254')),
        goal(k, 3, { type: 'address', device: 'PC 1', address: '192.168.10.10/24' }),
        goal(k, 4, { type: 'address', device: 'PC 2', address: '192.168.10.11/24' }),
        goal(k, 5, { type: 'ping', from: 'PC 1', to: 'PC 2' }),
      ]),
    };
  }),

  // --- Einheit 2: ARP -------------------------------------------------------------------------
  entry(2, 2, [], () => {
    const s = new Start()
      .add('switch', 'Switch', 0, -100)
      .add('pc', 'PC 1', -220, 100)
      .add('pc', 'PC 2', 220, 100)
      .link('PC 1', 'Switch')
      .link('PC 2', 'Switch')
      .host('PC 1', '192.168.10.10', '24')
      .area('LAN 192.168.10.0/24', 'blue', -360, -190, 720, 380, '192.168.10.0/24');
    const k = 'ipv4Gk2';
    return {
      topology: s.topology,
      tasks: task(k, 2, [
        goal(k, 1, choice(k, 1, 4, 3)),
        goal(k, 2, { type: 'address', device: 'PC 2', address: '192.168.10.11/24' }),
        goal(k, 3, { type: 'ping', from: 'PC 1', to: 'PC 2' }),
        goal(k, 4, choice(k, 4, 4, 2)),
      ]),
    };
  }),

  // --- Einheit 3: ICMP und Routing (zwei Subnetze, ein Router) --------------------------------
  entry(3, 2, [], () => {
    const s = new Start()
      .add('pc', 'PC Büro', -380, 0)
      .add('router', 'Router', 0, 0)
      .add('pc', 'PC Labor', 380, 0)
      .link('PC Büro', 'Router')
      .link('Router', 'PC Labor')
      .apply((tp, id) => {
        // Der Router kennt beide Netze, sobald seine Anschlüsse Adressen haben – die fehlen noch.
        let next = unwrap(configureHost(tp, id('PC Büro'), { ip: '192.168.10.10', mask: '24', gateway: '192.168.10.1' }));
        return unwrap(configureHost(next, id('PC Labor'), { ip: '192.168.20.10', mask: '24', gateway: '192.168.20.1' }));
      })
      .area('Büro 192.168.10.0/24', 'blue', -500, -110, 420, 220, '192.168.10.0/24')
      .area('Labor 192.168.20.0/24', 'green', 80, -110, 420, 220, '192.168.20.0/24');
    const k = 'ipv4Gk3';
    return {
      topology: s.topology,
      tasks: task(k, 2, [
        goal(k, 1, choice(k, 1, 4, 2)),
        goal(k, 2, { type: 'address', device: 'Router', address: '192.168.10.1/24' }),
        goal(k, 3, { type: 'address', device: 'Router', address: '192.168.20.1/24' }),
        goal(k, 4, { type: 'ping', from: 'PC Büro', to: 'PC Labor' }),
      ]),
    };
  }),

  // --- Einheit 4: Statisches Routing (zwei Router) -------------------------------------------
  entry(4, 3, [], () => {
    const s = new Start()
      .add('pc', 'PC West', -460, 0)
      .add('router', 'Router West', -200, 0)
      .add('router', 'Router Ost', 200, 0)
      .add('pc', 'PC Ost', 460, 0)
      .link('PC West', 'Router West')
      .link('Router West', 'Router Ost')
      .link('Router Ost', 'PC Ost')
      .apply((tp, id) => {
        let next = unwrap(setInterfaceAddress(tp, id('Router West'), 0, '192.168.10.1', '255.255.255.0'));
        next = unwrap(setInterfaceAddress(next, id('Router West'), 1, '172.16.0.1', '255.255.255.252'));
        next = unwrap(setInterfaceAddress(next, id('Router Ost'), 0, '172.16.0.2', '255.255.255.252'));
        next = unwrap(setInterfaceAddress(next, id('Router Ost'), 1, '192.168.20.1', '255.255.255.0'));
        next = unwrap(configureHost(next, id('PC West'), { ip: '192.168.10.10', mask: '24', gateway: '192.168.10.1' }));
        return unwrap(configureHost(next, id('PC Ost'), { ip: '192.168.20.10', mask: '24', gateway: '192.168.20.1' }));
      })
      .area('West 192.168.10.0/24', 'blue', -560, -90, 360, 180, '192.168.10.0/24')
      .area('Ost 192.168.20.0/24', 'green', 200, -90, 360, 180, '192.168.20.0/24');
    const k = 'ipv4Gk4';
    return {
      topology: s.topology,
      tasks: task(k, 3, [
        goal(k, 1, choice(k, 1, 4, 3)),
        goal(k, 2, { type: 'ping', from: 'PC West', to: 'PC Ost' }),
        goal(k, 3, { type: 'ping', from: 'PC Ost', to: 'PC West' }),
      ]),
    };
  }),

  // --- Einheit 5: DHCP ------------------------------------------------------------------------
  entry(5, 2, ['service.dhcp'], () => {
    const s = new Start()
      .add('server', 'DHCP-Server', -300, 0)
      .add('switch', 'Switch', -60, 0)
      .add('pc', 'PC 1', 180, -120)
      .add('pc', 'PC 2', 180, 120)
      .link('DHCP-Server', 'Switch')
      .link('PC 1', 'Switch')
      .link('PC 2', 'Switch')
      .host('DHCP-Server', '192.168.10.2', '24', '192.168.10.1')
      .apply((tp, id) => {
        // PCs stehen auf «Adresse automatisch beziehen», der Server verteilt aber noch keine.
        let next = unwrap(configureHost(tp, id('PC 1'), { ip: '', mask: '', dhcp: true }));
        return unwrap(configureHost(next, id('PC 2'), { ip: '', mask: '', dhcp: true }));
      })
      .area('LAN 192.168.10.0/24', 'blue', -400, -210, 720, 420, '192.168.10.0/24');
    const k = 'ipv4Gk5';
    return {
      topology: s.topology,
      tasks: task(k, 2, [
        goal(k, 1, choice(k, 1, 4, 2)),
        goal(k, 2, { type: 'dhcpServer', device: 'DHCP-Server', start: '192.168.10.100', end: '192.168.10.150', gateway: '192.168.10.1' }),
        goal(k, 3, { type: 'dhcpLease', device: 'PC 1' }),
        goal(k, 4, { type: 'dhcpLease', device: 'PC 2' }),
      ]),
    };
  }),

  // --- Einheit 6: DNS -------------------------------------------------------------------------
  entry(6, 2, ['service.dns', 'service.web'], () => {
    const s = new Start()
      .add('pc', 'PC', -360, 0)
      .add('switch', 'Switch', -120, 0)
      .add('server', 'DNS-Server', 120, -120)
      .add('server', 'Webserver', 120, 120)
      .link('PC', 'Switch')
      .link('DNS-Server', 'Switch')
      .link('Webserver', 'Switch')
      .host('PC', '192.168.10.10', '24', '192.168.10.1', '192.168.10.2')
      .host('DNS-Server', '192.168.10.2', '24')
      .host('Webserver', '192.168.10.80', '24')
      .apply((tp, id) => unwrap(setDnsServerEnabled(tp, id('DNS-Server'), true)))
      .web('Webserver', t('catalog.ipv4Gk6.page'))
      .area('LAN 192.168.10.0/24', 'blue', -460, -210, 720, 420, '192.168.10.0/24');
    const k = 'ipv4Gk6';
    return {
      topology: s.topology,
      tasks: task(k, 2, [
        goal(k, 1, choice(k, 1, 4, 1)),
        goal(k, 2, { type: 'dnsRecord', device: 'DNS-Server', name: 'www.kurs.example', value: '192.168.10.80' }),
        goal(k, 3, { type: 'http', from: 'PC', url: 'http://www.kurs.example/' }),
      ]),
    };
  }),

  // --- Einheit 7: NAT und Dual-Stack-Ausblick -------------------------------------------------
  entry(7, 3, ['service.web'], () => {
    const s = new Start()
      .add('pc', 'PC', -420, 0)
      .add('router', 'Router', -120, 0)
      .add('server', 'Webserver Internet', 300, 0)
      .link('PC', 'Router')
      .link('Router', 'Webserver Internet')
      .apply((tp, id) => {
        let next = unwrap(setInterfaceAddress(tp, id('Router'), 0, '192.168.10.1', '255.255.255.0'));
        next = unwrap(setInterfaceAddress(next, id('Router'), 1, '203.0.113.1', '255.255.255.0'));
        next = unwrap(configureHost(next, id('PC'), { ip: '192.168.10.10', mask: '24', gateway: '192.168.10.1' }));
        return unwrap(configureHost(next, id('Webserver Internet'), { ip: '203.0.113.9', mask: '24', gateway: '203.0.113.1' }));
      })
      .web('Webserver Internet', t('catalog.ipv4Gk7.page'))
      .area('LAN privat 192.168.10.0/24', 'blue', -520, -100, 380, 200, '192.168.10.0/24')
      .area('Internet 203.0.113.0/24', 'orange', 120, -100, 360, 200, '203.0.113.0/24');
    const k = 'ipv4Gk7';
    return {
      topology: s.topology,
      tasks: task(k, 3, [
        goal(k, 1, choice(k, 1, 4, 2)),
        goal(k, 2, { type: 'seenAs', from: 'PC', to: 'Webserver Internet', address: '203.0.113.1' }),
        goal(k, 3, { type: 'http', from: 'PC', url: 'http://203.0.113.9/' }),
        goal(k, 4, choice(k, 4, 4, 3)),
      ]),
    };
  }),
];

// --- Musterlösungen (Katalogtest, Arbeitsblätter) -------------------------------------------------

export const IPV4_GK_SOLUTIONS: Record<string, (t: Topology) => Topology> = {
  'ipv4-gk-1': (t) => {
    t = unwrap(configureHost(t, idOf(t, 'PC 1'), { ip: '192.168.10.10', mask: '24' }));
    return unwrap(configureHost(t, idOf(t, 'PC 2'), { ip: '192.168.10.11', mask: '24' }));
  },
  'ipv4-gk-2': (t) => unwrap(configureHost(t, idOf(t, 'PC 2'), { ip: '192.168.10.11', mask: '24' })),
  'ipv4-gk-3': (t) => {
    t = unwrap(setInterfaceAddress(t, idOf(t, 'Router'), 0, '192.168.10.1', '255.255.255.0'));
    return unwrap(setInterfaceAddress(t, idOf(t, 'Router'), 1, '192.168.20.1', '255.255.255.0'));
  },
  'ipv4-gk-4': (t) => {
    // Jeder Router braucht eine statische Route ins ferne LAN über den anderen Router.
    t = unwrap(addStaticRoute(t, idOf(t, 'Router West'), { network: '192.168.20.0', mask: '255.255.255.0', gateway: '172.16.0.2' }));
    return unwrap(addStaticRoute(t, idOf(t, 'Router Ost'), { network: '192.168.10.0', mask: '255.255.255.0', gateway: '172.16.0.1' }));
  },
  'ipv4-gk-5': (t) =>
    unwrap(setDhcpServer(t, idOf(t, 'DHCP-Server'), { start: '192.168.10.100', end: '192.168.10.150', gateway: '192.168.10.1', dns: '192.168.10.2', leaseTime: 3600 })),
  'ipv4-gk-6': (t) => unwrap(addDnsRecord(t, idOf(t, 'DNS-Server'), { name: 'www.kurs.example', type: 'A', value: '192.168.10.80', ttl: 300 })),
  'ipv4-gk-7': (t) => unwrap(setInterfaceNat(t, idOf(t, 'Router'), 1, true)),
};
