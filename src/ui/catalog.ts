/**
 * Vordefinierte Aufgaben, nach Schwierigkeit (1–5 Sterne) geordnet.
 * Jede Aufgabe baut ihr Startnetz mit denselben Operationen wie der Editor
 * und bringt Lernziele mit automatischer Prüfung mit. Texte kommen aus den
 * Sprachdateien, damit der Katalog auf Deutsch und Englisch funktioniert.
 */
import {
  addDevice,
  addStaticRoute,
  cableAt,
  configureHost,
  connect,
  emptyTopology,
  setCableLoss,
  setDhcpServer,
  setStp,
  setPoe,
  setPortRate,
  setSipServer,
  setVoip,
  addDnsRecord,
  setCertAuthority,
  setReverseProxy,
  setDnsServerEnabled,
  setHostService,
  setCliConfig,
  setInterfaceAddress,
  setInterfaceCount,
  setInterfaceNat,
  setPortVlan,
  setWlan,
  setWifiClient,
  setRadiusServer,
  setWebServerEnabled,
  saveWebFile,
  type Check,
  type DeviceOptions,
  type DeviceType,
  type Medium,
  type Goal,
  type Result,
  type TaskSet,
  type Topology,
  configureHost6,
  setCgnatAddress,
  setInterfaceIpv6,
  setIpMode,
  setDefaultGateway,
  setVerbund,
  verbundAddresses,
} from '../core';
import { t } from '../i18n';
import { Start, generalSheet, goal, task, unwrap, type CatalogEntry } from './catalogKit';
import { M117 } from './catalogM117';
import { M129 } from './catalogM129';
import { M145 } from './catalogM145';
import { ADVANCED } from './catalogAdvanced';
import { SECURITY } from './catalogSecurity';
import { REDUNDANCY } from './catalogRedundancy';
import { LINKS } from './catalogLinks';
import { OFFICE } from './catalogOffice';
import { M129_CASES } from './catalogM129Cases';
import { IPV6_GK } from './catalogIpv6';
import { WLAN_GK } from './catalogWlan';
import { IPV4_GK } from './catalogIpv4';
import { ELEKTRONIK_GK } from './catalogElektronik';
import { TELEPHONY } from './catalogTelephony';
import { VERBUND_HUB_IP, VERBUND_HUB_NAME } from './verbundTemplate';
import { VERBUND_FAULT_ENTRIES } from './catalogVerbundFaults';

export type { CatalogContext, CatalogEntry } from './catalogKit';

const ENTRIES: CatalogEntry[] = [
  {
    id: 'two-pcs',
    stars: 1,
    build() {
      const s = new Start().add('pc', 'PC 1', -200, 0).add('pc', 'PC 2', 200, 0);
      return {
        topology: s.topology,
        tasks: task('twoPcs', 1, [
          goal('twoPcs', 1, { type: 'connected', a: 'PC 1', b: 'PC 2' }),
          goal('twoPcs', 2, { type: 'sameNetwork', devices: ['PC 1', 'PC 2'] }),
          goal('twoPcs', 3, { type: 'ping', from: 'PC 1', to: 'PC 2' }),
        ]),
      };
    },
  },
  {
    id: 'switch-lan',
    stars: 2,
    build() {
      const s = new Start().add('switch', 'Switch', 0, -120).add('pc', 'PC 1', -260, 120).add('pc', 'PC 2', 0, 120).add('notebook', 'Notebook', 260, 120);
      return {
        topology: s.topology,
        tasks: task('switchLan', 2, [
          goal('switchLan', 1, { type: 'connected', a: 'PC 1', b: 'Switch' }),
          goal('switchLan', 2, { type: 'connected', a: 'Notebook', b: 'Switch' }),
          goal('switchLan', 3, { type: 'sameNetwork', devices: ['PC 1', 'PC 2', 'Notebook'] }),
          goal('switchLan', 4, { type: 'ping', from: 'Notebook', to: 'PC 1' }),
        ]),
      };
    },
  },
  {
    id: 'two-subnets',
    stars: 2,
    build() {
      const s = new Start().add('pc', 'PC 1', -280, 0).add('router', 'Router', 0, 0).add('pc', 'PC 2', 280, 0);
      return {
        topology: s.topology,
        tasks: task('twoSubnets', 2, [
          goal('twoSubnets', 1, { type: 'differentNetworks', devices: ['PC 1', 'PC 2'] }),
          goal('twoSubnets', 2, { type: 'gateway', device: 'PC 1' }),
          goal('twoSubnets', 3, { type: 'gateway', device: 'PC 2' }),
          goal('twoSubnets', 4, { type: 'ping', from: 'PC 1', to: 'PC 2' }),
        ]),
      };
    },
  },
  {
    id: 'dhcp',
    stars: 3,
    build() {
      const s = new Start()
        .add('pc', 'Server', -300, -100)
        .add('switch', 'Switch', 0, -100)
        .add('notebook', 'Notebook 1', -200, 120)
        .add('notebook', 'Notebook 2', 0, 120)
        .add('notebook', 'Notebook 3', 200, 120)
        .link('Server', 'Switch')
        .link('Notebook 1', 'Switch')
        .link('Notebook 2', 'Switch')
        .link('Notebook 3', 'Switch')
        .host('Server', '192.168.50.2', '24');
      return {
        topology: s.topology,
        tasks: task('dhcp', 3, [
          goal('dhcp', 1, { type: 'dhcpLease', device: 'Notebook 1' }),
          goal('dhcp', 2, { type: 'dhcpLease', device: 'Notebook 2' }),
          goal('dhcp', 3, { type: 'dhcpLease', device: 'Notebook 3' }),
          goal('dhcp', 4, { type: 'ping', from: 'Notebook 3', to: 'Server' }),
        ]),
      };
    },
  },
  {
    id: 'web-dns',
    stars: 3,
    build() {
      const s = new Start()
        .add('notebook', 'Notebook', -300, 0)
        .add('switch', 'Switch', 0, 0)
        .add('pc', 'Webserver', 250, -120)
        .add('pc', 'DNS-Server', 250, 120)
        .link('Notebook', 'Switch')
        .link('Webserver', 'Switch')
        .link('DNS-Server', 'Switch')
        .host('Webserver', '10.1.1.80', '24')
        .host('DNS-Server', '10.1.1.53', '24')
        .host('Notebook', '10.1.1.10', '24')
        .apply((topology, id) => {
          let next = unwrap(setWebServerEnabled(topology, id('Webserver'), true));
          next = unwrap(saveWebFile(next, id('Webserver'), { path: '/index.html', content: t('catalog.webDns.page') }));
          return unwrap(setDnsServerEnabled(next, id('DNS-Server'), true));
        });
      return {
        topology: s.topology,
        tasks: task('webDns', 3, [
          goal('webDns', 1, { type: 'ping', from: 'Notebook', to: 'Webserver' }),
          goal('webDns', 2, { type: 'http', from: 'Notebook', url: 'http://10.1.1.80/index.html' }),
          goal('webDns', 3, { type: 'http', from: 'Notebook', url: 'http://www.schule.example/index.html' }),
        ]),
      };
    },
  },
  {
    id: 'flow-export',
    stars: 2,
    features: ['net.flow'],
    build() {
      const s = new Start()
        .add('pc', 'PC 1', -340, -90)
        .add('pc', 'Collector', -340, 90)
        .add('switch', 'Switch', -140, 0)
        .router('Router', 60, 0, ['192.168.10.1/24', '192.168.20.1/24'])
        .add('pc', 'Server', 300, 0)
        .link('PC 1', 'Switch')
        .link('Collector', 'Switch')
        .link('Switch', 'Router')
        .link('Router', 'Server')
        .host('PC 1', '192.168.10.10', '24', '192.168.10.1')
        .host('Collector', '192.168.10.30', '24', '192.168.10.1')
        .host('Server', '192.168.20.10', '24', '192.168.20.1')
        .apply((topology, id) => unwrap(setHostService(topology, id('Collector'), 'flowCollector', true)));
      return {
        topology: s.topology,
        tasks: task('flowExport', 2, [goal('flowExport', 1, { type: 'packetSeen', protocol: 'flow', to: 'Collector' })]),
      };
    },
  },
  {
    id: 'metrics-exporter',
    stars: 2,
    features: ['net.metrics'],
    build() {
      const s = new Start()
        .add('pc', 'PC 1', -200, 0)
        .add('switch', 'Switch', 0, 0)
        .add('server', 'Server', 200, 0)
        .link('PC 1', 'Switch')
        .link('Server', 'Switch')
        .host('PC 1', '192.168.10.10', '24')
        .host('Server', '192.168.10.20', '24');
      return {
        topology: s.topology,
        tasks: task('metricsExporter', 2, [goal('metricsExporter', 1, { type: 'http', from: 'PC 1', url: 'http://192.168.10.20:9100/metrics' })]),
      };
    },
  },
  {
    id: 'file-share',
    stars: 2,
    features: ['service.fileshare'],
    build() {
      const s = new Start()
        .add('pc', 'PC 1', -200, 0)
        .add('switch', 'Switch', 0, 0)
        .add('nas', 'NAS', 200, 0)
        .link('PC 1', 'Switch')
        .link('NAS', 'Switch')
        .host('PC 1', '192.168.10.10', '24')
        .host('NAS', '192.168.10.20', '24');
      return {
        topology: s.topology,
        tasks: task('fileShare', 2, [goal('fileShare', 1, { type: 'shareMounted', from: 'PC 1', to: 'NAS', share: 'projekte' })]),
      };
    },
  },
  {
    id: 'secure-dns',
    stars: 3,
    features: ['service.encdns'],
    build() {
      const s = new Start()
        .add('pc', 'PC 1', -200, 0)
        .add('switch', 'Switch', 0, 0)
        .add('server', 'DNS', 200, 0)
        .link('PC 1', 'Switch')
        .link('DNS', 'Switch')
        .host('PC 1', '192.168.10.10', '24')
        .host('DNS', '192.168.10.53', '24')
        .apply((topology, id) => {
          const next = unwrap(setDnsServerEnabled(topology, id('DNS'), true));
          return unwrap(addDnsRecord(next, id('DNS'), { name: 'web.schule.example', type: 'A', value: '192.168.10.80', ttl: 300 }));
        });
      return {
        topology: s.topology,
        tasks: task('secureDns', 3, [goal('secureDns', 1, { type: 'secureDns', from: 'PC 1', server: 'DNS', name: 'web.schule.example', protocol: 'doh' })]),
      };
    },
  },
  {
    id: 'reverse-proxy',
    stars: 3,
    features: ['service.reverseproxy'],
    build() {
      const s = new Start()
        .add('pc', 'PC 1', -260, 0)
        .add('switch', 'Switch', -80, 0)
        .add('server', 'DNS', 120, -140)
        .add('server', 'Proxy', 120, 0)
        .add('server', 'Shop', 320, 120)
        .link('PC 1', 'Switch')
        .link('DNS', 'Switch')
        .link('Proxy', 'Switch')
        .link('Shop', 'Switch')
        .host('PC 1', '192.168.10.10', '24', undefined, '192.168.10.53')
        .host('DNS', '192.168.10.53', '24')
        .host('Proxy', '192.168.10.80', '24')
        .host('Shop', '192.168.10.101', '24')
        .apply((topology, id) => {
          let next = unwrap(setDnsServerEnabled(topology, id('DNS'), true));
          next = unwrap(addDnsRecord(next, id('DNS'), { name: 'shop.schule.example', type: 'A', value: '192.168.10.80', ttl: 300 }));
          next = unwrap(setWebServerEnabled(next, id('Shop'), true));
          return unwrap(saveWebFile(next, id('Shop'), { path: '/index.html', content: t('catalog.reverseProxy.page') }));
        });
      return {
        topology: s.topology,
        tasks: task('reverseProxy', 3, [goal('reverseProxy', 1, { type: 'http', from: 'PC 1', url: 'http://shop.schule.example/index.html' })]),
      };
    },
  },
  {
    id: 'certificate',
    stars: 3,
    features: ['service.certs'],
    build() {
      const s = new Start()
        .add('pc', 'PC 1', -160, 0)
        .add('switch', 'Switch', 0, 0)
        .add('server', 'CA', 160, 0)
        .link('PC 1', 'Switch')
        .link('CA', 'Switch')
        .host('PC 1', '192.168.10.10', '24')
        .host('CA', '192.168.10.9', '24');
      return {
        topology: s.topology,
        tasks: task('certificate', 3, [goal('certificate', 1, { type: 'certIssued', ca: 'CA', subject: 'www.schule.example' })]),
      };
    },
  },
  {
    id: 'https',
    stars: 3,
    features: ['service.certs'],
    build() {
      const s = new Start()
        .add('pc', 'PC 1', -300, 0)
        .add('switch', 'Switch', -80, 0)
        .add('server', 'Webserver', 160, -140)
        .add('server', 'DNS', 160, 0)
        .add('server', 'CA', 160, 140)
        .link('PC 1', 'Switch')
        .link('Webserver', 'Switch')
        .link('DNS', 'Switch')
        .link('CA', 'Switch')
        .host('PC 1', '10.1.1.10', '24', undefined, '10.1.1.53')
        .host('Webserver', '10.1.1.80', '24')
        .host('DNS', '10.1.1.53', '24')
        .host('CA', '10.1.1.9', '24')
        .apply((topology, id) => {
          let next = unwrap(setWebServerEnabled(topology, id('Webserver'), true));
          next = unwrap(saveWebFile(next, id('Webserver'), { path: '/index.html', content: t('catalog.https.page') }));
          next = unwrap(setDnsServerEnabled(next, id('DNS'), true));
          next = unwrap(addDnsRecord(next, id('DNS'), { name: 'www.schule.example', type: 'A', value: '10.1.1.80', ttl: 300 }));
          return unwrap(setCertAuthority(next, id('CA'), true));
        });
      return {
        topology: s.topology,
        tasks: task('https', 3, [goal('https', 1, { type: 'http', from: 'PC 1', url: 'https://www.schule.example/index.html' })]),
      };
    },
  },
  {
    id: 'https-proxy',
    stars: 4,
    features: ['service.certs', 'service.reverseproxy'],
    build() {
      const s = new Start()
        .add('pc', 'PC 1', -320, 0)
        .add('switch', 'Switch', -100, 0)
        .add('server', 'Proxy', 140, -150)
        .add('server', 'Backend', 320, -150)
        .add('server', 'DNS', 140, 0)
        .add('server', 'CA', 140, 150)
        .link('PC 1', 'Switch')
        .link('Proxy', 'Switch')
        .link('Backend', 'Switch')
        .link('DNS', 'Switch')
        .link('CA', 'Switch')
        .host('PC 1', '10.1.1.10', '24', undefined, '10.1.1.53')
        .host('Proxy', '10.1.1.7', '24')
        .host('Backend', '10.1.1.80', '24')
        .host('DNS', '10.1.1.53', '24')
        .host('CA', '10.1.1.9', '24')
        .apply((topology, id) => {
          let next = unwrap(setReverseProxy(topology, id('Proxy'), { rules: [{ host: 'shop.schule.example', backend: '10.1.1.80' }] }));
          next = unwrap(setWebServerEnabled(next, id('Backend'), true));
          next = unwrap(saveWebFile(next, id('Backend'), { path: '/index.html', content: t('catalog.httpsProxy.page') }));
          next = unwrap(setDnsServerEnabled(next, id('DNS'), true));
          next = unwrap(addDnsRecord(next, id('DNS'), { name: 'shop.schule.example', type: 'A', value: '10.1.1.7', ttl: 300 }));
          return unwrap(setCertAuthority(next, id('CA'), true));
        });
      return {
        topology: s.topology,
        tasks: task('httpsProxy', 4, [goal('httpsProxy', 1, { type: 'http', from: 'PC 1', url: 'https://shop.schule.example/index.html' })]),
      };
    },
  },
  {
    id: 'lldp-map',
    stars: 2,
    features: ['net.lldp'],
    build() {
      const s = new Start()
        .add('switch', 'SW Büro', -300, 0)
        .add('l3switch', 'SW Kern', -60, 0)
        .router('Router', 180, 0, ['192.168.10.1/24'])
        .add('pc', 'PC 1', -300, 150)
        .link('SW Büro', 'SW Kern')
        .link('SW Kern', 'Router')
        .link('PC 1', 'SW Büro');
      return {
        topology: s.topology,
        tasks: task('lldpMap', 2, [
          goal('lldpMap', 1, { type: 'lldpNeighbor', device: 'SW Kern', neighbor: 'SW Büro' }),
          goal('lldpMap', 2, { type: 'lldpNeighbor', device: 'SW Kern', neighbor: 'Router' }),
          goal('lldpMap', 3, { type: 'lldpNeighbor', device: 'Router', neighbor: 'SW Kern' }),
        ]),
      };
    },
  },
  {
    id: 'nms-map',
    stars: 3,
    features: ['net.lldp'],
    build() {
      const s = new Start()
        .add('pc', 'Server', -320, 0)
        .add('switch', 'Switch', -80, 0)
        .router('Router', 160, -140, ['172.16.0.1/24'])
        .add('notebook', 'Notebook', 160, 0)
        .add('accesspoint', 'Access Point', 160, 140)
        .link('Server', 'Switch')
        .link('Router', 'Switch')
        .link('Notebook', 'Switch')
        .link('Access Point', 'Switch')
        .host('Server', '172.16.0.10', '24');
      return {
        topology: s.topology,
        tasks: task('nmsMap', 3, [goal('nmsMap', 1, { type: 'topologyMatches' })]),
      };
    },
  },
  {
    id: 'span-mirror',
    stars: 3,
    features: ['net.span'],
    build() {
      const s = new Start()
        .add('switch', 'SW', 0, 0)
        .add('pc', 'PC 1', -220, 140)
        .host('PC 1', '192.168.10.11', '255.255.255.0')
        .add('server', 'Server', 220, 140)
        .host('Server', '192.168.10.30', '255.255.255.0')
        .add('pc', 'Analyse', 0, 160)
        .host('Analyse', '192.168.10.40', '255.255.255.0')
        .link('PC 1', 'SW')
        .link('Server', 'SW')
        .link('Analyse', 'SW');
      return {
        topology: s.topology,
        tasks: task('spanMirror', 3, [goal('spanMirror', 1, { type: 'mirror', device: 'SW', source: 'PC 1', analyzer: 'Analyse' })]),
      };
    },
  },
  {
    id: 'fault-cable',
    stars: 2,
    features: ['net.recable'],
    build() {
      const s = new Start()
        .add('switch', 'SW', 0, 0)
        .add('pc', 'PC 1', -220, 140)
        .host('PC 1', '192.168.10.11', '255.255.255.0')
        .add('server', 'Server', 220, 140)
        .host('Server', '192.168.10.30', '255.255.255.0')
        .link('PC 1', 'SW')
        .link('Server', 'SW')
        // Eingebaute Störung: Das Kabel zum Server ist defekt (90 % Paketverlust).
        .apply((t, id) => unwrap(setCableLoss(t, cableAt(t, { device: id('Server'), iface: 0 })!.id, 90)));
      return {
        topology: s.topology,
        tasks: task('faultCable', 2, [goal('faultCable', 1, { type: 'faultFixed', from: 'PC 1', to: 'Server' })]),
      };
    },
  },
  {
    id: 'fault-loop',
    stars: 3,
    features: ['net.stp'],
    build() {
      const s = new Start()
        .add('switch', 'SW1', -160, -120, { ports: 8 })
        .add('switch', 'SW2', 160, -120, { ports: 8 })
        .add('switch', 'SW3', 0, 140, { ports: 8 })
        .add('pc', 'PC 1', -340, -120)
        .host('PC 1', '192.168.10.11', '255.255.255.0')
        .add('pc', 'PC 2', 340, -120)
        .host('PC 2', '192.168.10.12', '255.255.255.0')
        // Ring aus drei Switches: ohne Spanning Tree entsteht ein Broadcast-Sturm.
        .link('SW1', 'SW2')
        .link('SW2', 'SW3')
        .link('SW3', 'SW1')
        .link('PC 1', 'SW1')
        .link('PC 2', 'SW2');
      return {
        topology: s.topology,
        tasks: task('faultLoop', 3, [
          goal('faultLoop', 1, { type: 'noStorm' }),
          goal('faultLoop', 2, { type: 'ping', from: 'PC 1', to: 'PC 2' }),
        ]),
      };
    },
  },
  {
    id: 'fault-gateway',
    stars: 2,
    build() {
      const s = new Start()
        .router('Router', 0, -120, ['192.168.10.1/24', '192.168.20.1/24'])
        .add('pc', 'PC 1', -240, 120)
        .add('server', 'Server', 240, 120)
        .host('Server', '192.168.20.30', '255.255.255.0', '192.168.20.1')
        .link('Router', 'PC 1')
        .link('Router', 'Server')
        // Eingebaute Störung: PC 1 hat ein falsches Standard-Gateway eingetragen.
        .apply((t, id) => unwrap(configureHost(t, id('PC 1'), { ip: '192.168.10.11', mask: '255.255.255.0', gateway: '192.168.10.254' })));
      return {
        topology: s.topology,
        tasks: task('faultGateway', 2, [goal('faultGateway', 1, { type: 'ping', from: 'PC 1', to: 'Server' })]),
      };
    },
  },
  {
    id: 'fault-dhcp',
    stars: 2,
    features: ['device.clientgroup', 'service.dhcp'],
    build() {
      const s = new Start()
        .add('server', 'Server', -300, -100)
        .add('switch', 'Switch', 0, -100, { ports: 24, sfpSlots: 4 })
        .add('clientgroup', 'Schulzimmer', 0, 140, { groupSize: 12 })
        .link('Server', 'Switch')
        .link('Schulzimmer', 'Switch')
        .host('Server', '192.168.10.2', '24')
        // Eingebaute Störung: Der DHCP-Bereich ist zu klein (nur 3 Adressen fuer 12 Geraete).
        .apply((t, id) => unwrap(setDhcpServer(t, id('Server'), { start: '192.168.10.100', end: '192.168.10.102', leaseTime: 3600 })));
      return {
        topology: s.topology,
        tasks: task('faultDhcp', 2, [goal('faultDhcp', 1, { type: 'groupLeases', device: 'Schulzimmer' })]),
      };
    },
  },
  {
    id: 'fault-vlan',
    stars: 2,
    features: ['net.vlan'],
    build() {
      const s = new Start()
        .add('switch', 'Switch', 0, -120, { ports: 8 })
        .add('pc', 'PC 1', -200, 120)
        .host('PC 1', '192.168.10.11', '255.255.255.0')
        .add('pc', 'PC 2', 200, 120)
        .host('PC 2', '192.168.10.12', '255.255.255.0')
        .link('PC 1', 'Switch')
        .link('PC 2', 'Switch')
        // Eingebaute Störung: Beide PCs sollen im VLAN 10 sein, aber der Port von PC 2 steht auf VLAN 20.
        .apply((t, id) => {
          let next = unwrap(setPortVlan(t, id('Switch'), 0, 10));
          next = unwrap(setPortVlan(next, id('Switch'), 1, 20));
          return next;
        });
      return {
        topology: s.topology,
        tasks: task('faultVlan', 2, [goal('faultVlan', 1, { type: 'ping', from: 'PC 1', to: 'PC 2' })]),
      };
    },
  },
  {
    id: 'sla-ping',
    stars: 3,
    features: ['net.sla'],
    build() {
      const s = new Start()
        .router('Router', 0, 0, ['192.168.10.1/24', '192.168.20.1/24'])
        .add('server', 'Server', 220, 120)
        .host('Server', '192.168.10.30', '255.255.255.0', '192.168.10.1')
        .add('pc', 'PC 1', -220, 120)
        .host('PC 1', '192.168.20.10', '255.255.255.0', '192.168.20.1')
        .link('Router', 'Server')
        .link('Router', 'PC 1');
      return {
        topology: s.topology,
        tasks: task('slaPing', 3, [goal('slaPing', 1, { type: 'slaOk', device: 'Router', target: 'Server' })]),
      };
    },
  },
  {
    id: 'telemetry-stream',
    stars: 3,
    features: ['net.telemetry'],
    build() {
      const s = new Start()
        .add('switch', 'SW', 0, 0, { ports: 8 })
        .router('Router', 0, -160, ['192.168.10.1/24'])
        .add('server', 'Collector', 220, 140)
        .host('Collector', '192.168.10.30', '255.255.255.0', '192.168.10.1')
        .add('pc', 'PC 1', -220, 140)
        .host('PC 1', '192.168.10.10', '255.255.255.0', '192.168.10.1')
        .link('Router', 'SW')
        .link('Collector', 'SW')
        .link('PC 1', 'SW')
        // Der Collector-Dienst läuft schon; nur der Router muss noch streamen.
        .apply((t, id) => unwrap(setHostService(t, id('Collector'), 'telemetryCollector', true)));
      return {
        topology: s.topology,
        tasks: task('telemetryStream', 3, [goal('telemetryStream', 1, { type: 'telemetrySubscribed', device: 'Router', collector: 'Collector' })]),
      };
    },
  },
  {
    id: 'netconf-api',
    stars: 3,
    features: ['net.netconf'],
    build() {
      const s = new Start()
        .add('switch', 'SW', 0, 0, { ports: 8 })
        .router('Router', 0, -160, ['192.168.10.1/24'])
        .add('pc', 'PC 1', -220, 140)
        .host('PC 1', '192.168.10.10', '255.255.255.0', '192.168.10.1')
        .link('Router', 'SW')
        .link('PC 1', 'SW')
        // Ein Benutzer für die Anmeldung ist schon da; nur die API muss noch eingeschaltet werden.
        .apply((t, id) => unwrap(setCliConfig(t, id('Router'), { ssh: true, users: [{ name: 'admin', password: 'secret' }] })));
      return {
        topology: s.topology,
        tasks: task('netconfApi', 3, [goal('netconfApi', 1, { type: 'netconfEnabled', device: 'Router' })]),
      };
    },
  },
  {
    id: 'voip-qos',
    stars: 4,
    features: ['service.voip', 'net.qos', 'device.ipphone', 'net.poe'],
    build() {
      const s = new Start()
        .router('Router Zürich', -160, -120, ['192.168.1.1/24', '10.0.0.1/30'])
        .router('Router Bern', 160, -120, ['192.168.2.1/24', '10.0.0.2/30'])
        .route('Router Zürich', '192.168.2.0', '255.255.255.0', '10.0.0.2')
        .route('Router Bern', '192.168.1.0', '255.255.255.0', '10.0.0.1')
        .add('switch', 'Switch Zürich', -320, 20, { ports: 8 })
        .add('switch', 'Switch Bern', 320, 20, { ports: 8 })
        .add('server', 'Telefonanlage', -460, -120)
        .add('ipphone', 'Telefon 201', -440, 160)
        .add('pc', 'PC Zürich', -220, 160)
        .add('ipphone', 'Telefon 202', 220, 160)
        .add('server', 'Server Bern', 440, 160)
        .host('Telefonanlage', '192.168.1.5', '24', '192.168.1.1')
        .host('Telefon 201', '192.168.1.21', '24', '192.168.1.1')
        .host('PC Zürich', '192.168.1.10', '24', '192.168.1.1')
        .host('Telefon 202', '192.168.2.22', '24', '192.168.2.1')
        .host('Server Bern', '192.168.2.10', '24', '192.168.2.1')
        .link('Switch Zürich', 'Router Zürich')
        .link('Switch Zürich', 'Telefonanlage')
        .link('Switch Zürich', 'Telefon 201')
        .link('Switch Zürich', 'PC Zürich')
        .link('Switch Bern', 'Router Bern')
        .link('Switch Bern', 'Telefon 202')
        .link('Switch Bern', 'Server Bern')
        .link('Router Zürich', 'Router Bern')
        .apply((t, id) => {
          let next = unwrap(setSipServer(t, id('Telefonanlage'), true));
          next = unwrap(setVoip(next, id('Telefon 201'), { number: '201', server: '192.168.1.5' }));
          next = unwrap(setVoip(next, id('Telefon 202'), { number: '202', server: '192.168.1.5' }));
          for (const sw of ['Switch Zürich', 'Switch Bern']) next = unwrap(setPoe(next, id(sw), { standard: 'at', budget: 120 }));
          for (const r of ['Router Zürich', 'Router Bern']) next = unwrap(setPortRate(next, id(r), 1, 2000));
          return next;
        });
      return {
        topology: s.topology,
        tasks: task('voip-qos', 4, [
          goal('voip-qos', 1, { type: 'call', from: 'Telefon 201', to: 'Telefon 202' }),
          goal('voip-qos', 2, { type: 'call', from: 'Telefon 201', to: 'Telefon 202', loadFrom: 'PC Zürich', loadTo: 'Server Bern', loadKbps: 4000, maxLoss: 1 }),
        ]),
      };
    },
  },
  {
    id: 'poe',
    stars: 2,
    features: ['net.poe', 'device.ipphone', 'device.camera', 'device.accesspoint'],
    build() {
      const s = new Start()
        .add('switch', 'Switch', 0, 0, { ports: 8 })
        .add('ipphone', 'Telefon 1', -300, -140)
        .add('ipphone', 'Telefon 2', -300, 0)
        .add('camera', 'Kamera', 0, -200, { variant: 'ptz' })
        .add('accesspoint', 'Access Point', 300, -140)
        .add('pc', 'PC Empfang', 300, 60)
        .link('PC Empfang', 'Switch')
        .host('Kamera', '192.168.20.50', '24')
        .host('PC Empfang', '192.168.20.10', '24');
      return {
        topology: s.topology,
        tasks: task('poe', 2, [
          goal('poe', 1, { type: 'poePowered', device: 'Telefon 1' }),
          goal('poe', 2, { type: 'poePowered', device: 'Telefon 2' }),
          goal('poe', 3, { type: 'poePowered', device: 'Kamera' }),
          goal('poe', 4, { type: 'poePowered', device: 'Access Point' }),
          goal('poe', 5, { type: 'ping', from: 'PC Empfang', to: 'Kamera' }),
        ]),
      };
    },
  },
  {
    id: 'wlan',
    stars: 3,
    build() {
      const s = new Start()
        .add('pc', 'Server', -320, 0)
        .add('switch', 'Switch', -120, 0)
        .add('accesspoint', 'Access Point', 100, 0)
        .add('notebook', 'Notebook 1', 300, -120)
        .add('notebook', 'Notebook 2', 300, 120)
        .link('Server', 'Switch')
        .link('Access Point', 'Switch')
        .host('Server', '172.16.0.1', '24');
      return {
        topology: s.topology,
        tasks: task('wlan', 3, [
          goal('wlan', 1, { type: 'ping', from: 'Notebook 1', to: 'Server' }),
          goal('wlan', 2, { type: 'ping', from: 'Notebook 2', to: 'Notebook 1' }),
        ]),
      };
    },
  },
  {
    id: 'wlan-enterprise',
    stars: 4,
    features: ['medium.wireless', 'net.dot1x'],
    build() {
      const s = new Start()
        .add('pc', 'RADIUS-Server', -340, 0)
        .add('switch', 'Switch', -120, 0)
        .add('accesspoint', 'Access Point', 100, 0)
        .add('notebook', 'Lehrer-Notebook', 320, 0)
        .link('RADIUS-Server', 'Switch')
        .link('Access Point', 'Switch')
        .link('Lehrer-Notebook', 'Access Point', 'wireless')
        .host('RADIUS-Server', '172.16.0.1', '24')
        .apply((topology, id) => {
          let t = unwrap(setRadiusServer(topology, id('RADIUS-Server'), { secret: 'funk-geheim', users: [{ user: 'lehrer', pass: 'Schule-2026' }] }));
          // Ausgangslage: Das WLAN ist nur mit WPA2-Personal gesichert und das Notebook kennt das Passwort nicht.
          t = unwrap(setWlan(t, id('Access Point'), { ssid: 'Schule', password: 'altes-pw', band: '5', channel: 36 }));
          t = unwrap(setWifiClient(t, id('Lehrer-Notebook'), { ssid: 'Schule' }));
          t = unwrap(configureHost(t, id('Lehrer-Notebook'), { ip: '172.16.0.20', mask: '24' }));
          return t;
        });
      return {
        topology: s.topology,
        tasks: task('wlanEnterprise', 4, [
          goal('wlanEnterprise', 1, { type: 'wlanSecurity', ssid: 'Schule', security: 'wpa2-enterprise' }),
          goal('wlanEnterprise', 2, { type: 'wlanJoined', device: 'Lehrer-Notebook', ssid: 'Schule' }),
          goal('wlanEnterprise', 3, { type: 'ping', from: 'Lehrer-Notebook', to: 'RADIUS-Server' }),
        ]),
      };
    },
  },
  {
    id: 'wlan-mesh',
    stars: 3,
    features: ['medium.wireless', 'net.wlanMesh'],
    build() {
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
        .apply((topology, id) => {
          let t = topology;
          // Ausgangslage: Alle APs strahlen dasselbe WLAN aus, aber der Mesh-Betrieb ist noch aus.
          for (const name of ['AP Erdgeschoss', 'AP Treppe', 'AP Dachstock']) {
            t = unwrap(setWlan(t, id(name), { ssid: 'Schule', password: 'geheim123', band: '5', channel: 36 }));
          }
          t = unwrap(setWifiClient(t, id('Notebook'), { ssid: 'Schule', password: 'geheim123' }));
          return unwrap(configureHost(t, id('Notebook'), { ip: '192.168.1.20', mask: '24' }));
        });
      return {
        topology: s.topology,
        tasks: task('wlanMesh', 3, [
          goal('wlanMesh', 1, { type: 'meshReach', device: 'AP Dachstock', max: 2 }),
          goal('wlanMesh', 2, { type: 'ping', from: 'Notebook', to: 'Server' }),
        ]),
      };
    },
  },
  {
    id: 'bluetooth-pair',
    stars: 2,
    features: ['medium.bluetooth'],
    build() {
      const s = new Start()
        .add('notebook', 'Notebook', -60, 0)
        .add('smartphone', 'Smartphone', 60, 0)
        .link('Notebook', 'Smartphone', 'bluetooth')
        .apply((topology, id) => {
          // Ausgangslage: Bluetooth ist an beiden Geräten aus, sie sind nicht gekoppelt.
          let t = unwrap(configureHost(topology, id('Notebook'), { ip: '192.168.4.10', mask: '24' }));
          t = unwrap(configureHost(t, id('Smartphone'), { ip: '192.168.4.11', mask: '24' }));
          return t;
        });
      return {
        topology: s.topology,
        tasks: task('bluetoothPair', 2, [goal('bluetoothPair', 1, { type: 'ping', from: 'Notebook', to: 'Smartphone' })]),
      };
    },
  },
  {
    id: 'bluetooth-datei',
    stars: 2,
    features: ['medium.bluetooth'],
    build() {
      const s = new Start()
        .add('notebook', 'Notebook', -60, 0)
        .add('smartphone', 'Smartphone', 60, 0)
        .link('Notebook', 'Smartphone', 'bluetooth')
        .apply((topology, id) => {
          // Ausgangslage: Bluetooth ist an beiden Geräten aus, sie sind nicht gekoppelt.
          let t = unwrap(configureHost(topology, id('Notebook'), { ip: '192.168.4.10', mask: '24' }));
          t = unwrap(configureHost(t, id('Smartphone'), { ip: '192.168.4.11', mask: '24' }));
          return t;
        });
      return {
        topology: s.topology,
        tasks: task('bluetoothFile', 2, [goal('bluetoothFile', 1, { type: 'btFile', from: 'Notebook', to: 'Smartphone' })]),
      };
    },
  },
  {
    id: 'bluetooth-druck',
    stars: 2,
    features: ['medium.bluetooth'],
    build() {
      const s = new Start()
        .add('notebook', 'Notebook', -60, 0)
        .add('printer', 'Drucker', 60, 0)
        .link('Notebook', 'Drucker', 'bluetooth')
        .apply((topology, id) => {
          // Ausgangslage: Bluetooth ist an beiden Geräten aus, sie sind nicht gekoppelt.
          return unwrap(configureHost(topology, id('Notebook'), { ip: '192.168.4.10', mask: '24' }));
        });
      return {
        topology: s.topology,
        tasks: task('bluetoothPrint', 2, [goal('bluetoothPrint', 1, { type: 'btPrint', from: 'Notebook', to: 'Drucker' })]),
      };
    },
  },
  {
    id: 'bluetooth-piconet',
    stars: 3,
    features: ['medium.bluetooth'],
    build() {
      const s = new Start()
        .add('notebook', 'Notebook', 0, 0, { ports: 3 })
        .add('smartphone', 'Smartphone', -90, -40)
        .add('printer', 'Drucker', 90, -40)
        .add('smartphone', 'Tablet', 0, 70)
        .link('Notebook', 'Smartphone', 'bluetooth')
        .link('Notebook', 'Drucker', 'bluetooth')
        .link('Notebook', 'Tablet', 'bluetooth')
        .apply((topology, id) => {
          // Ausgangslage: Bluetooth überall aus, nichts gekoppelt. Das Notebook hat drei Anschlüsse.
          return unwrap(configureHost(topology, id('Notebook'), { ip: '192.168.4.10', mask: '24' }));
        });
      return {
        topology: s.topology,
        tasks: task('bluetoothPiconet', 3, [goal('bluetoothPiconet', 1, { type: 'btPiconet', device: 'Notebook', min: 3 })]),
      };
    },
  },
  {
    id: 'ble-sensor',
    stars: 2,
    features: ['medium.ble'],
    build() {
      const s = new Start()
        .add('smartphone', 'Smartphone', -60, 0)
        .add('sensor', 'Sensor', 60, 0)
        .link('Smartphone', 'Sensor', 'ble')
        .apply((topology) => {
          // Ausgangslage: Bluetooth LE ist an beiden Geräten aus.
          return topology;
        });
      return {
        topology: s.topology,
        tasks: task('bleRead', 2, [goal('bleRead', 1, { type: 'bleRead', from: 'Smartphone', to: 'Sensor' })]),
      };
    },
  },
  {
    id: 'vlans',
    stars: 3,
    features: ['net.vlan', 'net.stp', 'net.subinterfaces', 'device.l3switch'],
    build() {
      const s = new Start()
        .add('switch', 'Switch', 0, -120)
        .add('pc', 'Verwaltung 1', -330, 120)
        .add('pc', 'Verwaltung 2', -110, 120)
        .add('pc', 'Unterricht 1', 110, 120)
        .add('pc', 'Unterricht 2', 330, 120)
        .link('Verwaltung 1', 'Switch')
        .link('Verwaltung 2', 'Switch')
        .link('Unterricht 1', 'Switch')
        .link('Unterricht 2', 'Switch')
        .host('Verwaltung 1', '10.0.0.1', '24')
        .host('Verwaltung 2', '10.0.0.2', '24')
        .host('Unterricht 1', '10.0.0.3', '24')
        .host('Unterricht 2', '10.0.0.4', '24');
      return {
        topology: s.topology,
        tasks: task('vlans', 3, [
          goal('vlans', 1, { type: 'ping', from: 'Verwaltung 1', to: 'Verwaltung 2' }),
          goal('vlans', 2, { type: 'ping', from: 'Unterricht 1', to: 'Unterricht 2' }),
          goal('vlans', 3, { type: 'noPing', from: 'Verwaltung 1', to: 'Unterricht 1' }),
          goal('vlans', 4, { type: 'noPing', from: 'Unterricht 2', to: 'Verwaltung 2' }),
        ]),
      };
    },
  },
  {
    id: 'router-on-a-stick',
    stars: 3,
    features: ['net.vlan', 'net.stp', 'net.subinterfaces', 'device.l3switch'],
    build() {
      const s = new Start()
        .add('router', 'Router', 0, -230)
        .add('switch', 'Switch', 0, -60)
        .add('pc', 'PC VLAN 10', -220, 130)
        .add('pc', 'PC VLAN 20', 220, 130)
        .link('PC VLAN 10', 'Switch')
        .link('PC VLAN 20', 'Switch')
        .host('PC VLAN 10', '192.168.10.10', '24', '192.168.10.1')
        .host('PC VLAN 20', '192.168.20.10', '24', '192.168.20.1');
      return {
        topology: s.topology,
        tasks: task('roas', 3, [
          goal('roas', 1, { type: 'connected', a: 'Router', b: 'Switch' }),
          goal('roas', 2, { type: 'deviceCount', deviceType: 'router', max: 1 }),
          goal('roas', 3, { type: 'ping', from: 'PC VLAN 10', to: '192.168.10.1' }),
          goal('roas', 4, { type: 'ping', from: 'PC VLAN 10', to: 'PC VLAN 20' }),
        ]),
      };
    },
  },
  {
    id: 'l3-campus',
    stars: 4,
    features: ['net.vlan', 'net.stp', 'net.subinterfaces', 'device.l3switch'],
    build() {
      const s = new Start()
        .add('l3switch', 'Core', 0, -200)
        .add('pc', 'DHCP-Server', 0, -380)
        .add('switch', 'Gebäude A', -280, 0)
        .add('switch', 'Gebäude B', 280, 0)
        .add('notebook', 'Notebook A', -280, 180)
        .add('notebook', 'Notebook B', 280, 180)
        .link('DHCP-Server', 'Core')
        .link('Notebook A', 'Gebäude A')
        .link('Notebook B', 'Gebäude B')
        .host('DHCP-Server', '10.99.0.10', '24', '10.99.0.1')
        .apply((topology, id) => {
          let next = unwrap(configureHost(topology, id('Notebook A'), { ip: '', mask: '', dhcp: true }));
          next = unwrap(configureHost(next, id('Notebook B'), { ip: '', mask: '', dhcp: true }));
          return unwrap(setDhcpServer(next, id('DHCP-Server'), { start: '10.99.0.100', end: '10.99.0.150', gateway: '10.99.0.1', leaseTime: 3600 }));
        });
      return {
        topology: s.topology,
        tasks: task('l3', 4, [
          goal('l3', 1, { type: 'deviceCount', deviceType: 'l3switch', min: 1 }),
          goal('l3', 2, { type: 'connected', a: 'Core', b: 'Gebäude A' }),
          goal('l3', 3, { type: 'connected', a: 'Core', b: 'Gebäude B' }),
          goal('l3', 4, { type: 'dhcpLease', device: 'Notebook A' }),
          goal('l3', 5, { type: 'dhcpLease', device: 'Notebook B' }),
          goal('l3', 6, { type: 'ping', from: 'Notebook A', to: 'DHCP-Server' }),
          goal('l3', 7, { type: 'ping', from: 'Notebook A', to: 'Notebook B' }),
        ]),
      };
    },
  },

  // --- Neue Funktionen in v0.4 ---------------------------------------------------
  {
    id: 'sniff-arp',
    stars: 1,
    features: ['tool.sniffer'],
    level: 1,
    build() {
      const s = new Start()
        .add('pc', 'PC 1', -260, 120)
        .add('switch', 'Switch', 0, -60)
        .add('pc', 'PC 2', 260, 120)
        .link('PC 1', 'Switch')
        .link('PC 2', 'Switch')
        .host('PC 1', '192.168.1.10', '24')
        .host('PC 2', '192.168.1.20', '24');
      return {
        topology: s.topology,
        tasks: task('sniffArp', 1, [
          goal('sniffArp', 1, { type: 'packetSeen', protocol: 'ARP', from: 'PC 1' }),
          goal('sniffArp', 2, { type: 'packetSeen', protocol: 'ICMP', from: 'PC 2' }),
        ]),
      };
    },
  },
  {
    id: 'budget-office',
    stars: 1,
    features: ['tool.costs'],
    level: 2,
    build() {
      const s = new Start()
        .add('pc', 'PC 1', -330, 140)
        .add('pc', 'PC 2', -110, 140)
        .add('pc', 'PC 3', 110, 140)
        .add('pc', 'PC 4', 330, 140)
        .host('PC 1', '10.0.0.1', '24')
        .host('PC 2', '10.0.0.2', '24')
        .host('PC 3', '10.0.0.3', '24')
        .host('PC 4', '10.0.0.4', '24');
      return {
        topology: s.topology,
        tasks: task('budgetOffice', 1, [
          goal('budgetOffice', 1, { type: 'deviceCount', deviceType: 'switch', min: 1 }),
          goal('budgetOffice', 2, { type: 'ping', from: 'PC 1', to: 'PC 4' }),
          goal('budgetOffice', 3, { type: 'budget', max: 4800 }),
        ]),
      };
    },
  },
  {
    id: 'server-group',
    stars: 2,
    features: ['device.server', 'device.clientgroup', 'service.dhcp'],
    level: 3,
    build() {
      const s = new Start()
        .add('server', 'Server', -300, -100)
        .add('switch', 'Switch', 0, -100, { ports: 24, sfpSlots: 4 })
        .add('clientgroup', 'Schulzimmer', 0, 140, { groupSize: 25 })
        .link('Server', 'Switch')
        .host('Server', '192.168.10.2', '24');
      return {
        topology: s.topology,
        tasks: task('serverGroup', 2, [
          goal('serverGroup', 1, { type: 'connected', a: 'Schulzimmer', b: 'Switch' }),
          goal('serverGroup', 2, { type: 'groupLeases', device: 'Schulzimmer' }),
        ]),
      };
    },
  },
  {
    id: 'vlan-colors',
    stars: 2,
    features: ['net.vlan'],
    level: 3,
    build() {
      const s = new Start()
        .add('switch', 'Switch', 0, -120)
        .add('pc', 'Büro 1', -330, 120)
        .add('pc', 'Büro 2', -110, 120)
        .add('pc', 'Labor 1', 110, 120)
        .add('pc', 'Labor 2', 330, 120)
        .link('Büro 1', 'Switch')
        .link('Büro 2', 'Switch')
        .link('Labor 1', 'Switch')
        .link('Labor 2', 'Switch')
        .apply((topology, id) => {
          let next = topology;
          for (const port of [0, 1]) next = unwrap(setPortVlan(next, id('Switch'), port, 10));
          for (const port of [2, 3]) next = unwrap(setPortVlan(next, id('Switch'), port, 20));
          return next;
        });
      return {
        topology: s.topology,
        tasks: task('vlanColors', 2, [
          goal('vlanColors', 1, { type: 'vlanDocumented', vlan: 10 }),
          goal('vlanColors', 2, { type: 'vlanDocumented', vlan: 20 }),
        ]),
      };
    },
  },
  {
    id: 'stp-loop',
    stars: 3,
    features: ['net.stp'],
    level: 3,
    build() {
      const s = new Start()
        .add('switch', 'Switch A', -260, -120)
        .add('switch', 'Switch B', 260, -120)
        .add('switch', 'Switch C', 0, 120)
        .add('pc', 'PC A', -440, -120)
        .add('pc', 'PC C', 0, 300)
        .link('Switch A', 'Switch B')
        .link('Switch B', 'Switch C')
        .link('Switch C', 'Switch A')
        .link('PC A', 'Switch A')
        .link('PC C', 'Switch C')
        .host('PC A', '10.10.0.1', '24')
        .host('PC C', '10.10.0.3', '24');
      return {
        topology: s.topology,
        tasks: task('stpLoop', 3, [
          goal('stpLoop', 1, { type: 'noStorm' }),
          goal('stpLoop', 2, { type: 'ping', from: 'PC A', to: 'PC C' }),
          goal('stpLoop', 3, { type: 'deviceCount', deviceType: 'switch', min: 3 }),
        ]),
      };
    },
  },
  {
    id: 'internet-nat',
    stars: 3,
    features: ['device.internet', 'net.nat', 'routing.static'],
    level: 3,
    build() {
      const s = new Start()
        .add('pc', 'PC', -420, 0)
        .router('Heimrouter', -150, 0, ['192.168.1.1/24', '203.0.113.2/30'])
        .router('Internet', 150, 0, ['203.0.113.1/30', '198.51.100.1/24'], 'internet')
        .add('server', 'Webserver', 420, 0)
        .link('PC', 'Heimrouter')
        .link('Heimrouter', 'Internet')
        .link('Internet', 'Webserver')
        .host('PC', '192.168.1.10', '24', '192.168.1.1')
        .host('Webserver', '198.51.100.10', '24', '198.51.100.1')
        .web('Webserver', t('catalog.internetNat.page'));
      return {
        topology: s.topology,
        tasks: task('internetNat', 3, [
          goal('internetNat', 1, { type: 'ping', from: 'PC', to: '198.51.100.10' }),
          goal('internetNat', 2, { type: 'http', from: 'PC', url: 'http://198.51.100.10/' }),
        ]),
      };
    },
  },
  {
    id: 'modem-vdsl',
    stars: 3,
    features: ['device.modem', 'medium.access', 'device.internet', 'net.nat'],
    level: 3,
    build() {
      const s = new Start()
        .add('pc', 'PC', -480, 0)
        .router('Heimrouter', -240, 0, ['192.168.1.1/24', '203.0.113.2/30'])
        .add('modem', 'Modem', 0, 0, { modem: 'vdsl' })
        .router('Provider', 240, 0, ['198.51.100.1/24', '203.0.113.1/30'], 'internet')
        .add('server', 'Server', 480, 0)
        .link('PC', 'Heimrouter')
        .link('Heimrouter', 'Modem')
        .link('Provider', 'Server')
        .host('PC', '192.168.1.10', '24', '192.168.1.1')
        .host('Server', '198.51.100.10', '24', '198.51.100.1')
        .nat('Heimrouter', 1)
        .route('Heimrouter', '0.0.0.0', '0.0.0.0', '203.0.113.1');
      return {
        topology: s.topology,
        tasks: task('modemVdsl', 3, [
          goal('modemVdsl', 1, { type: 'linkUp', a: 'Modem', b: 'Provider', medium: 'dsl' }),
          goal('modemVdsl', 2, { type: 'modemOnline', device: 'Modem' }),
          goal('modemVdsl', 3, { type: 'ping', from: 'PC', to: '198.51.100.10' }),
        ]),
      };
    },
  },
  {
    id: 'serial-wan',
    stars: 4,
    features: ['medium.serial', 'routing.static'],
    level: 4,
    build() {
      const s = new Start()
        .add('pc', 'PC Zürich', -440, 0)
        .router('R Zürich', -160, 0, ['10.1.0.1/24'])
        .router('R Bern', 160, 0, ['10.2.0.1/24'])
        .add('pc', 'PC Bern', 440, 0)
        .link('PC Zürich', 'R Zürich')
        .link('PC Bern', 'R Bern')
        .host('PC Zürich', '10.1.0.10', '24', '10.1.0.1')
        .host('PC Bern', '10.2.0.10', '24', '10.2.0.1');
      return {
        topology: s.topology,
        tasks: task('serialWan', 4, [
          goal('serialWan', 1, { type: 'linkUp', a: 'R Zürich', b: 'R Bern', medium: 'serial' }),
          goal('serialWan', 2, { type: 'ping', from: 'PC Zürich', to: 'PC Bern' }),
        ]),
      };
    },
  },
  {
    id: 'ospf-triangle',
    stars: 4,
    features: ['routing.ospf'],
    level: 4,
    build() {
      const s = new Start()
        .add('pc', 'PC 1', -440, -160)
        .add('pc', 'PC 2', 440, -160)
        .router('R1', -220, -160, ['192.168.1.1/24', '10.0.12.1/30', '10.0.13.1/30'])
        .router('R2', 220, -160, ['192.168.2.1/24', '10.0.12.2/30', '10.0.23.2/30'])
        .router('R3', 0, 140, ['10.0.13.3/30', '10.0.23.3/30'])
        .link('PC 1', 'R1')
        .link('PC 2', 'R2')
        .link('R1', 'R2')
        .link('R1', 'R3')
        .link('R2', 'R3')
        .host('PC 1', '192.168.1.10', '24', '192.168.1.1')
        .host('PC 2', '192.168.2.10', '24', '192.168.2.1');
      return {
        topology: s.topology,
        tasks: task('ospfTriangle', 4, [
          goal('ospfTriangle', 1, { type: 'neighbors', device: 'R1', protocol: 'ospf', min: 2 }),
          goal('ospfTriangle', 2, { type: 'routeLearned', device: 'R1', network: '192.168.2.0/24', protocol: 'ospf' }),
          goal('ospfTriangle', 3, { type: 'ping', from: 'PC 1', to: 'PC 2' }),
        ]),
      };
    },
  },
  {
    id: 'static-nat-dmz',
    stars: 4,
    features: ['net.nat', 'net.staticNat', 'device.internet', 'service.web'],
    level: 4,
    build() {
      const s = new Start()
        .add('pc', 'PC', -420, -140)
        .add('server', 'Webserver', -420, 140)
        .add('switch', 'Switch', -220, 0)
        .router('Firmenrouter', 0, 0, ['192.168.0.1/24', '203.0.113.2/29'])
        .router('Internet', 240, 0, ['203.0.113.1/29', '198.51.100.1/24'], 'internet')
        .add('pc', 'Kunde', 460, 0)
        .link('PC', 'Switch')
        .link('Webserver', 'Switch')
        .link('Switch', 'Firmenrouter')
        .link('Firmenrouter', 'Internet')
        .link('Internet', 'Kunde')
        .host('PC', '192.168.0.10', '24', '192.168.0.1')
        .host('Webserver', '192.168.0.80', '24', '192.168.0.1')
        .host('Kunde', '198.51.100.20', '24', '198.51.100.1')
        .nat('Firmenrouter', 1)
        .route('Firmenrouter', '0.0.0.0', '0.0.0.0', '203.0.113.1')
        .web('Webserver', t('catalog.staticNat.page'));
      return {
        topology: s.topology,
        tasks: task('staticNat', 4, [
          goal('staticNat', 1, { type: 'http', from: 'Kunde', url: 'http://203.0.113.5/' }),
          goal('staticNat', 2, { type: 'ping', from: 'PC', to: '198.51.100.20' }),
        ]),
      };
    },
  },
  {
    id: 'port-shutdown',
    stars: 1,
    features: ['net.portShutdown'],
    level: 2,
    build() {
      const s = new Start()
        .add('pc', 'PC 1', -300, -120)
        .add('pc', 'PC 2', -300, 120)
        .add('notebook', 'Gast', 300, 0)
        .add('switch', 'Switch', 0, 0)
        .link('PC 1', 'Switch')
        .link('PC 2', 'Switch')
        .link('Gast', 'Switch')
        .host('PC 1', '10.0.0.1', '24')
        .host('PC 2', '10.0.0.2', '24')
        .host('Gast', '10.0.0.99', '24');
      return {
        topology: s.topology,
        tasks: task('portShutdown', 1, [
          goal('portShutdown', 1, { type: 'noPing', from: 'PC 1', to: 'Gast' }),
          goal('portShutdown', 2, { type: 'ping', from: 'PC 1', to: 'PC 2' }),
        ]),
      };
    },
  },
  {
    id: 'subnetting-vlsm',
    stars: 3,
    features: ['tool.ipCalculator'],
    level: 2,
    build() {
      const s = new Start()
        .add('pc', 'Verwaltung', -320, -160)
        .add('pc', 'Labor', -320, 160)
        .add('pc', 'Gäste', 320, 0)
        .add('router', 'Router', 0, 0, { ports: 3 })
        .link('Verwaltung', 'Router')
        .link('Labor', 'Router')
        .link('Gäste', 'Router');
      return {
        topology: s.topology,
        tasks: task('vlsm', 3, [
          goal('vlsm', 1, { type: 'inNetwork', device: 'Verwaltung', network: '192.168.10.0/25' }),
          goal('vlsm', 2, { type: 'inNetwork', device: 'Labor', network: '192.168.10.128/26' }),
          goal('vlsm', 3, { type: 'inNetwork', device: 'Gäste', network: '192.168.10.192/27' }),
          goal('vlsm', 4, { type: 'ping', from: 'Verwaltung', to: 'Gäste' }),
        ]),
      };
    },
  },
  {
    id: 'fiber-ont',
    stars: 2,
    features: ['device.modem', 'medium.access', 'medium.fiber', 'device.internet', 'net.nat'],
    level: 3,
    build() {
      const s = new Start()
        .add('pc', 'PC', -480, 0)
        .router('Heimrouter', -240, 0, ['192.168.1.1/24', '203.0.113.2/30'])
        .add('modem', 'ONT', 0, 0, { modem: 'fiber' })
        .router('Provider', 240, 0, ['198.51.100.1/24', '203.0.113.1/30'], 'internet')
        .add('server', 'Server', 480, 0)
        .link('PC', 'Heimrouter')
        .link('Heimrouter', 'ONT')
        .link('Provider', 'Server')
        .host('PC', '192.168.1.10', '24', '192.168.1.1')
        .host('Server', '198.51.100.10', '24', '198.51.100.1')
        .nat('Heimrouter', 1)
        .route('Heimrouter', '0.0.0.0', '0.0.0.0', '203.0.113.1');
      return {
        topology: s.topology,
        tasks: task('fiberOnt', 2, [
          goal('fiberOnt', 1, { type: 'linkUp', a: 'ONT', b: 'Provider', medium: 'fiber' }),
          goal('fiberOnt', 2, { type: 'modemOnline', device: 'ONT' }),
          goal('fiberOnt', 3, { type: 'ping', from: 'PC', to: '198.51.100.10' }),
        ]),
      };
    },
  },
  {
    id: 'rip-chain',
    stars: 3,
    features: ['routing.rip'],
    level: 4,
    build() {
      const s = new Start()
        .add('pc', 'PC 1', -520, 0)
        .router('R1', -260, 0, ['192.168.1.1/24', '10.0.12.1/30'])
        .router('R2', 0, 0, ['10.0.12.2/30', '10.0.23.1/30'])
        .router('R3', 260, 0, ['10.0.23.2/30', '192.168.3.1/24'])
        .add('pc', 'PC 3', 520, 0)
        .link('PC 1', 'R1')
        .link('R1', 'R2')
        .link('R2', 'R3')
        .link('R3', 'PC 3')
        .host('PC 1', '192.168.1.10', '24', '192.168.1.1')
        .host('PC 3', '192.168.3.10', '24', '192.168.3.1');
      return {
        topology: s.topology,
        tasks: task('ripChain', 3, [
          goal('ripChain', 1, { type: 'routeLearned', device: 'R1', network: '192.168.3.0/24', protocol: 'rip' }),
          goal('ripChain', 2, { type: 'ping', from: 'PC 1', to: 'PC 3' }),
        ]),
      };
    },
  },
  {
    id: 'bgp-two-as',
    stars: 5,
    features: ['routing.bgp'],
    level: 5,
    build() {
      const s = new Start()
        .add('pc', 'PC Firma', -440, 0)
        .router('R Firma', -160, 0, ['10.1.0.1/16', '172.16.12.1/30'])
        .router('R Provider', 160, 0, ['172.16.12.2/30', '10.2.0.1/16'])
        .add('pc', 'PC Provider', 440, 0)
        .link('PC Firma', 'R Firma')
        .link('R Firma', 'R Provider')
        .link('R Provider', 'PC Provider')
        .host('PC Firma', '10.1.0.10', '16', '10.1.0.1')
        .host('PC Provider', '10.2.0.10', '16', '10.2.0.1');
      return {
        topology: s.topology,
        tasks: task('bgpTwoAs', 5, [
          goal('bgpTwoAs', 1, { type: 'neighbors', device: 'R Firma', protocol: 'bgp' }),
          goal('bgpTwoAs', 2, { type: 'routeLearned', device: 'R Firma', network: '10.2.0.0/16', protocol: 'bgp' }),
          goal('bgpTwoAs', 3, { type: 'ping', from: 'PC Firma', to: 'PC Provider' }),
        ]),
      };
    },
  },
  {
    id: 'duplicate-ip',
    stars: 1,
    level: 1,
    build() {
      const s = new Start()
        .add('switch', 'Switch', 0, -140)
        .add('pc', 'PC 1', -300, 120)
        .add('pc', 'PC 2', 0, 140)
        .add('notebook', 'Notebook', 300, 120)
        .link('PC 1', 'Switch')
        .link('PC 2', 'Switch')
        .link('Notebook', 'Switch')
        .host('PC 1', '10.0.0.1', '24')
        .host('PC 2', '10.0.0.2', '24')
        .host('Notebook', '10.0.0.2', '24');
      return {
        topology: s.topology,
        tasks: task('duplicateIp', 1, [
          goal('duplicateIp', 1, { type: 'noDuplicateIp' }),
          goal('duplicateIp', 2, { type: 'ping', from: 'PC 1', to: 'PC 2' }),
          goal('duplicateIp', 3, { type: 'ping', from: 'PC 1', to: 'Notebook' }),
        ]),
      };
    },
  },
  {
    id: 'auto-routing',
    stars: 1,
    features: ['routing.auto'],
    level: 1,
    build() {
      const s = new Start()
        .add('pc', 'PC A', -520, 120)
        .router('Router 1', -260, 0, ['192.168.10.1/24', '10.0.12.1/30'])
        .router('Router 2', 0, 0, ['10.0.12.2/30', '10.0.23.1/30'])
        .router('Router 3', 260, 0, ['10.0.23.2/30', '192.168.30.1/24'])
        .add('pc', 'PC C', 520, 120)
        .link('PC A', 'Router 1')
        .link('Router 1', 'Router 2')
        .link('Router 2', 'Router 3')
        .link('Router 3', 'PC C')
        .host('PC A', '192.168.10.10', '24', '192.168.10.1')
        .host('PC C', '192.168.30.10', '24', '192.168.30.1');
      return {
        topology: s.topology,
        tasks: task('autoRouting', 1, [
          goal('autoRouting', 1, { type: 'routeLearned', device: 'Router 1', network: '192.168.30.0/24' }),
          goal('autoRouting', 2, { type: 'routeLearned', device: 'Router 3', network: '192.168.10.0/24' }),
          goal('autoRouting', 3, { type: 'ping', from: 'PC A', to: 'PC C' }),
        ]),
      };
    },
  },
  {
    id: 'static-routes',
    stars: 2,
    features: ['routing.static'],
    level: 2,
    build() {
      const s = new Start()
        .add('pc', 'PC A', -460, 0)
        .router('Router 1', -160, 0, ['192.168.10.1/24', '10.0.0.1/30'])
        .router('Router 2', 160, 0, ['10.0.0.2/30', '192.168.20.1/24'])
        .add('pc', 'PC B', 460, 0)
        .link('PC A', 'Router 1')
        .link('Router 1', 'Router 2')
        .link('Router 2', 'PC B')
        .host('PC A', '192.168.10.10', '24', '192.168.10.1')
        .host('PC B', '192.168.20.10', '24', '192.168.20.1');
      return {
        topology: s.topology,
        tasks: task('staticRoutes', 2, [
          goal('staticRoutes', 1, { type: 'routeLearned', device: 'Router 1', network: '192.168.20.0/24' }),
          goal('staticRoutes', 2, { type: 'routeLearned', device: 'Router 2', network: '192.168.10.0/24' }),
          goal('staticRoutes', 3, { type: 'ping', from: 'PC A', to: 'PC B' }),
        ]),
      };
    },
  },
  {
    id: 'cpe-home',
    stars: 2,
    features: ['device.cpe', 'device.internet', 'medium.access', 'service.web'],
    level: 2,
    build() {
      const s = new Start()
        .add('pc', 'PC', -460, -120)
        .add('notebook', 'Notebook', -460, 120)
        .add('cpe', 'Internet-Box', -200, 0, { modem: 'cable' })
        .router('Provider', 120, 0, ['203.0.113.1/30', '198.51.100.1/24'], 'internet')
        .add('server', 'Webserver', 420, 0)
        .link('PC', 'Internet-Box')
        .link('Notebook', 'Internet-Box')
        .link('Internet-Box', 'Provider', 'coax')
        .link('Provider', 'Webserver')
        .host('Webserver', '198.51.100.10', '24', '198.51.100.1')
        .web('Webserver', t('catalog.cpeHome.page'))
        .apply((t, id) => {
          for (const n of ['PC', 'Notebook']) t = unwrap(configureHost(t, id(n), { ip: '', mask: '', dhcp: true }));
          return t;
        });
      return {
        topology: s.topology,
        tasks: task('cpeHome', 2, [
          goal('cpeHome', 1, { type: 'dhcpLease', device: 'Notebook' }),
          goal('cpeHome', 2, { type: 'http', from: 'Notebook', url: 'http://198.51.100.10/' }),
        ]),
      };
    },
  },
  {
    id: 'port-forward',
    stars: 3,
    features: ['net.nat', 'device.internet', 'service.web'],
    level: 3,
    build() {
      const s = new Start()
        .add('pc', 'NAS', -440, 0)
        .router('Heimrouter', -150, 0, ['192.168.1.1/24', '203.0.113.2/30'])
        .router('Internet', 150, 0, ['203.0.113.1/30', '198.51.100.1/24'], 'internet')
        .add('notebook', 'Unterwegs', 440, 0)
        .link('NAS', 'Heimrouter')
        .link('Heimrouter', 'Internet')
        .link('Internet', 'Unterwegs')
        .host('NAS', '192.168.1.20', '24', '192.168.1.1')
        .host('Unterwegs', '198.51.100.20', '24', '198.51.100.1')
        .nat('Heimrouter', 1)
        .route('Heimrouter', '0.0.0.0', '0.0.0.0', '203.0.113.1')
        .web('NAS', t('catalog.portForward.page'));
      return {
        topology: s.topology,
        tasks: task('portForward', 3, [
          goal('portForward', 1, { type: 'http', from: 'Unterwegs', url: 'http://203.0.113.2:8080/' }),
          goal('portForward', 2, { type: 'seenAs', from: 'NAS', to: 'Unterwegs', address: '203.0.113.2' }),
        ]),
      };
    },
  },
  {
    id: 'snat-mail',
    stars: 4,
    features: ['net.nat', 'net.staticNat', 'device.internet'],
    level: 4,
    build() {
      const s = new Start()
        .add('pc', 'PC', -420, -140)
        .add('server', 'Mailserver', -420, 140)
        .add('switch', 'Switch', -220, 0)
        .router('Firmenrouter', 0, 0, ['192.168.0.1/24', '203.0.113.2/29'])
        .router('Internet', 240, 0, ['203.0.113.1/29', '198.51.100.1/24'], 'internet')
        .add('server', 'Partner', 460, 0)
        .link('PC', 'Switch')
        .link('Mailserver', 'Switch')
        .link('Switch', 'Firmenrouter')
        .link('Firmenrouter', 'Internet')
        .link('Internet', 'Partner')
        .host('PC', '192.168.0.10', '24', '192.168.0.1')
        .host('Mailserver', '192.168.0.25', '24', '192.168.0.1')
        .host('Partner', '198.51.100.25', '24', '198.51.100.1')
        .nat('Firmenrouter', 1)
        .route('Firmenrouter', '0.0.0.0', '0.0.0.0', '203.0.113.1');
      return {
        topology: s.topology,
        tasks: task('snatMail', 4, [
          goal('snatMail', 1, { type: 'seenAs', from: 'Mailserver', to: 'Partner', address: '203.0.113.5' }),
          goal('snatMail', 2, { type: 'seenAs', from: 'PC', to: 'Partner', address: '203.0.113.2' }),
          goal('snatMail', 3, { type: 'noPing', from: 'Partner', to: '203.0.113.5' }),
        ]),
      };
    },
  },
  {
    id: 'ipv6-router',
    stars: 3,
    features: ['net.ipv6'],
    level: 4,
    build() {
      const s = new Start()
        .add('pc', 'PC A', -360, 0)
        .add('router', 'Router', 0, 0)
        .add('pc', 'PC B', 360, 0)
        .link('PC A', 'Router')
        .link('Router', 'PC B')
        .apply((t, id) => {
          let next = unwrap(setIpMode(t, 'ipv6'));
          next = unwrap(configureHost6(next, id('PC A'), { auto: true }));
          return unwrap(configureHost6(next, id('PC B'), { auto: true }));
        });
      return {
        topology: s.topology,
        tasks: task('ipv6Router', 3, [
          goal('ipv6Router', 1, { type: 'ping', from: 'PC A', to: 'PC B' }),
          goal('ipv6Router', 2, { type: 'ping', from: 'PC B', to: 'PC A' }),
        ]),
      };
    },
  },
  {
    id: 'ds-lite',
    stars: 4,
    features: ['net.ipv6', 'net.dsLite', 'device.cpe', 'device.internet', 'service.web'],
    level: 4,
    build() {
      const s = new Start()
        .add('cpe', 'Internet-Box', -120, 0)
        .add('internet', 'Provider', 200, 0)
        .add('notebook', 'Notebook', -420, 0)
        .add('server', 'Webserver', 500, 0)
        .link('Internet-Box', 'Provider')
        .link('Notebook', 'Internet-Box')
        .link('Provider', 'Webserver')
        .host('Webserver', '198.51.100.80', '24', '198.51.100.1')
        .web('Webserver', '<h1>IPv4-Webseite</h1>')
        .apply((t, id) => {
          let next = unwrap(setIpMode(t, 'dual'));
          next = unwrap(configureHost(next, id('Notebook'), { ip: '', mask: '', dhcp: true }));
          next = unwrap(setInterfaceIpv6(next, id('Internet-Box'), 0, '2001:db8:ffff::2/64'));
          next = unwrap(setInterfaceIpv6(next, id('Provider'), 0, '2001:db8:ffff::1/64'));
          next = unwrap(setInterfaceAddress(next, id('Provider'), 1, '198.51.100.1', '24'));
          return unwrap(setCgnatAddress(next, id('Provider'), '203.0.113.10'));
        });
      return {
        topology: s.topology,
        tasks: task('dsLite', 4, [goal('dsLite', 1, { type: 'http', from: 'Notebook', url: 'http://198.51.100.80/' })]),
      };
    },
  },
  {
    id: 'dnat-web',
    stars: 4,
    features: ['net.nat', 'net.staticNat', 'device.internet', 'service.web'],
    level: 4,
    build() {
      const s = new Start()
        .add('server', 'Webserver', -420, 0)
        .add('switch', 'Switch', -220, 0)
        .router('Firmenrouter', 0, 0, ['192.168.0.1/24', '203.0.113.2/29'])
        .router('Internet', 240, 0, ['203.0.113.1/29', '198.51.100.1/24'], 'internet')
        .add('pc', 'Kunde', 460, 0)
        .link('Webserver', 'Switch')
        .link('Switch', 'Firmenrouter')
        .link('Firmenrouter', 'Internet')
        .link('Internet', 'Kunde')
        .host('Webserver', '192.168.0.80', '24', '192.168.0.1')
        .host('Kunde', '198.51.100.20', '24', '198.51.100.1')
        .nat('Firmenrouter', 1)
        .route('Firmenrouter', '0.0.0.0', '0.0.0.0', '203.0.113.1')
        .web('Webserver', t('catalog.dnatWeb.page'));
      return {
        topology: s.topology,
        tasks: task('dnatWeb', 4, [
          goal('dnatWeb', 1, { type: 'http', from: 'Kunde', url: 'http://203.0.113.6/' }),
          goal('dnatWeb', 2, { type: 'seenAs', from: 'Webserver', to: 'Kunde', address: '203.0.113.2' }),
        ]),
      };
    },
  },
  {
    id: 'firewall-dmz',
    stars: 3,
    features: ['net.firewall', 'service.web'],
    level: 3,
    build() {
      const s = new Start()
        .add('pc', 'Büro-PC', -360, 0)
        .router('Firewall', 0, 0, ['192.168.1.1/24', '203.0.113.1/24', '198.51.100.1/24'])
        .add('server', 'Webserver', 0, 240)
        .add('pc', 'Aussen', 360, 0)
        .link('Büro-PC', 'Firewall')
        .link('Firewall', 'Webserver')
        .link('Firewall', 'Aussen')
        .host('Büro-PC', '192.168.1.10', '24', '192.168.1.1')
        .host('Webserver', '203.0.113.80', '24', '203.0.113.1')
        .host('Aussen', '198.51.100.10', '24', '198.51.100.1')
        .web('Webserver', t('catalog.firewallDmz.page'));
      return {
        topology: s.topology,
        tasks: task('firewallDmz', 3, [
          goal('firewallDmz', 1, { type: 'http', from: 'Aussen', url: 'http://203.0.113.80/' }),
          goal('firewallDmz', 2, { type: 'noPing', from: 'Aussen', to: 'Büro-PC' }),
          goal('firewallDmz', 3, { type: 'noPing', from: 'Aussen', to: 'Webserver' }),
          goal('firewallDmz', 4, { type: 'ping', from: 'Büro-PC', to: 'Aussen' }),
        ]),
      };
    },
  },
  {
    id: 'vpn-sites',
    stars: 4,
    features: ['net.vpn', 'net.nat', 'device.internet'],
    level: 4,
    build() {
      const s = new Start()
        .add('pc', 'PC Zürich', -480, 0)
        .router('Router Zürich', -240, 0, ['192.168.1.1/24', '198.51.100.1/30'])
        .router('Internet', 0, 0, ['198.51.100.2/30', '203.0.113.2/30'], 'internet')
        .router('Router Bern', 240, 0, ['203.0.113.1/30', '192.168.2.1/24'])
        .add('pc', 'PC Bern', 480, 0)
        .link('PC Zürich', 'Router Zürich')
        .link('Router Zürich', 'Internet')
        .link('Router Bern', 'Internet')
        .link('Router Bern', 'PC Bern')
        .host('PC Zürich', '192.168.1.10', '24', '192.168.1.1')
        .host('PC Bern', '192.168.2.10', '24', '192.168.2.1')
        .nat('Router Zürich', 1)
        .nat('Router Bern', 0)
        .apply((t, id) => {
          const next = unwrap(setDefaultGateway(t, id('Router Zürich'), '198.51.100.2'));
          return unwrap(setDefaultGateway(next, id('Router Bern'), '203.0.113.2'));
        });
      return {
        topology: s.topology,
        tasks: task('vpnSites', 4, [
          goal('vpnSites', 1, { type: 'ping', from: 'PC Zürich', to: 'PC Bern' }),
          goal('vpnSites', 2, { type: 'ping', from: 'PC Bern', to: 'PC Zürich' }),
        ]),
      };
    },
  },
  // --- Klassen-Verbund: nur in einer Klasse mit freigegebenem Verbund (Webversion) ---
  {
    id: 'verbund-anschluss',
    stars: 2,
    verbund: true,
    features: ['net.verbund', 'net.nat', 'routing.static'],
    level: 3,
    build() {
      const s = new Start()
        .add('pc', 'PC Standort', -360, 0)
        .add('switch', 'Switch', -120, 0)
        .router('Standort-Router', 140, 0, ['192.168.50.1/24'])
        .link('PC Standort', 'Switch')
        .link('Switch', 'Standort-Router')
        .host('PC Standort', '192.168.50.10', '24', '192.168.50.1')
        .area('Mein Standort', 'teal', -460, -110, 720, 220, '192.168.50.0/24');
      return {
        topology: s.topology,
        tasks: task('verbundUplink', 2, [
          goal('verbundUplink', 1, { type: 'verbundSite' }),
          goal('verbundUplink', 2, { type: 'ping', from: 'PC Standort', to: '198.51.100.10' }),
          goal('verbundUplink', 3, { type: 'http', from: 'PC Standort', url: 'http://198.51.100.10/' }),
        ]),
      };
    },
  },
  {
    id: 'verbund-webserver',
    stars: 3,
    verbund: true,
    features: ['net.verbund', 'net.nat', 'routing.static', 'service.web'],
    level: 3,
    build() {
      return {
        topology: verbundWebSite(),
        tasks: task('verbundWeb', 3, [
          goal('verbundWeb', 1, { type: 'verbundSite' }),
          goal('verbundWeb', 2, { type: 'verbundSite', level: 'services' }),
          goal('verbundWeb', 3, { type: 'http', from: 'PC Standort', url: 'http://198.51.100.10/' }),
        ]),
      };
    },
  },
  {
    id: 'verbund-dhcp-dns',
    stars: 3,
    verbund: true,
    features: ['net.verbund', 'net.nat', 'routing.static', 'service.dhcp', 'service.dns'],
    level: 3,
    build() {
      const s = new Start()
        .add('pc', 'PC 1', -360, -60)
        .add('notebook', 'Notebook 1', -360, 80)
        .add('switch', 'Switch', -120, 0)
        .router('Standort-Router', 140, 0, ['192.168.50.1/24'])
        .link('PC 1', 'Switch')
        .link('Notebook 1', 'Switch')
        .link('Switch', 'Standort-Router')
        .apply((t, id) => {
          const next = unwrap(configureHost(t, id('PC 1'), { ip: '', mask: '', dhcp: true }));
          return unwrap(configureHost(next, id('Notebook 1'), { ip: '', mask: '', dhcp: true }));
        })
        .area('Mein Standort', 'teal', -460, -170, 720, 330, '192.168.50.0/24');
      return {
        topology: s.topology,
        tasks: task('verbundDhcpDns', 3, [
          goal('verbundDhcpDns', 1, { type: 'verbundSite' }),
          goal('verbundDhcpDns', 2, { type: 'dhcpLease', device: 'PC 1', dns: VERBUND_HUB_IP }),
          goal('verbundDhcpDns', 3, { type: 'dhcpLease', device: 'Notebook 1', dns: VERBUND_HUB_IP }),
          goal('verbundDhcpDns', 4, { type: 'http', from: 'Notebook 1', url: `http://${VERBUND_HUB_NAME}/` }),
        ]),
      };
    },
  },
  {
    id: 'verbund-nachbar-web',
    stars: 3,
    verbund: true,
    features: ['net.verbund', 'net.nat', 'routing.static', 'service.web'],
    level: 3,
    build() {
      return {
        topology: verbundWebSite(),
        tasks: task('verbundNeighbourWeb', 3, [
          goal('verbundNeighbourWeb', 1, { type: 'verbundSite', level: 'services' }),
          goal('verbundNeighbourWeb', 2, { type: 'verbundWeb', from: 'PC Standort' }),
        ]),
      };
    },
  },
  {
    id: 'verbund-vpn',
    stars: 4,
    verbund: true,
    features: ['net.verbund', 'net.nat', 'routing.static', 'net.vpn'],
    level: 4,
    build(ctx) {
      // Jeder Platz hat ein eigenes LAN (10.10.<Platz>.0/24): Durch einen Tunnel dürfen sich die Netze nicht überschneiden.
      const seat = ctx?.seat ?? 1;
      const s = new Start()
        .add('pc', 'PC Standort', -360, 0)
        .add('switch', 'Switch', -120, 0)
        .router('Standort-Router', 140, 0, [`10.10.${seat}.1/24`])
        .link('PC Standort', 'Switch')
        .link('Switch', 'Standort-Router')
        .host('PC Standort', `10.10.${seat}.10`, '24', `10.10.${seat}.1`)
        .apply((t, id) => unwrap(setVerbund(t, id('Standort-Router'), 1)))
        .area('Mein Standort', 'teal', -460, -110, 720, 220, `10.10.${seat}.0/24`);
      const result = task('verbundVpn', 4, [goal('verbundVpn', 1, { type: 'verbundSite' }), goal('verbundVpn', 2, { type: 'verbundVpn', from: 'PC Standort' })]);
      return { topology: s.topology, tasks: { ...result, description: t('catalog.verbundVpn.description', { seat, lan: `10.10.${seat}.0/24`, wan: verbundAddresses(seat).site }) } };
    },
  },
  ...VERBUND_FAULT_ENTRIES,
  ...ADVANCED,
  ...SECURITY,
  ...REDUNDANCY,
  ...LINKS,
  ...OFFICE,
  ...M117,
  ...M129,
  ...M129_CASES,
  ...IPV6_GK,
  ...WLAN_GK,
  ...IPV4_GK,
  ...ELEKTRONIK_GK,
  ...TELEPHONY,
  ...M145,
];

/** Alle Übungen; die ohne Modulreihe bekommen ein automatisch erzeugtes Arbeitsblatt (catalogSheets.ts). */
/** Standort mit Webserver (privat) und PC; der Router ist schon als Anschluss markiert. */
export function verbundWebSite(): Topology {
  return new Start()
    .add('server', 'Webserver', -360, -60)
    .add('pc', 'PC Standort', -360, 80)
    .add('switch', 'Switch', -120, 0)
    .router('Standort-Router', 140, 0, ['192.168.50.1/24'])
    .link('Webserver', 'Switch')
    .link('PC Standort', 'Switch')
    .link('Switch', 'Standort-Router')
    .host('Webserver', '192.168.50.80', '24', '192.168.50.1')
    .host('PC Standort', '192.168.50.10', '24', '192.168.50.1')
    .web('Webserver', t('catalog.verbundWeb.page'))
    .apply((t, id) => unwrap(setVerbund(t, id('Standort-Router'), 1)))
    .area('Mein Standort', 'teal', -460, -170, 720, 330, '192.168.50.0/24').topology;
}

export const CATALOG: CatalogEntry[] = ENTRIES.map((e) => (e.series || e.sheet ? e : { ...e, sheet: generalSheet(e.id) }));

/**
 * Stammt die Aufgabe aus dem Übungskatalog? Dann gibt es zu ihr eine öffentliche Musterlösung
 * (`catalogSolutions.ts` im Quellcode, Arbeitsblätter). «Als Prüfung speichern» warnt dann.
 * Verglichen werden die Prüfbausteine (nicht die Texte, die je nach Sprache anders sind).
 */
export function catalogEntryOf(tasks: TaskSet | null | undefined): string | null {
  if (!tasks?.goals.length) return null;
  const sig = (t: TaskSet) => JSON.stringify(t.goals.map((g) => g.check));
  const wanted = sig(tasks);
  for (const e of CATALOG) {
    try {
      if (sig(e.build().tasks) === wanted) return e.id;
    } catch {
      // Übung braucht einen Zusammenhang (z.B. Klassen-Verbund): kann nicht gemeint sein.
    }
  }
  return null;
}
