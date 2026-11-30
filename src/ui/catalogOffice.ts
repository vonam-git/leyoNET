/**
 * Abschlussübung «Büro einrichten»: ein ganzes kleines Firmennetz wie das Büro Luzern im Schaufenster.
 * Vorgegeben sind die verkabelten Geräte, der Provider mit einem Webserver und die Telefonanlage.
 * Die Lernenden richten Firewall (WAN, NAT, Routen, Gast-Zone), Layer-3-Switch (VLANs, Routing, DHCP),
 * PoE-Switch (VLANs, Trunk, PoE), Telefone, WLAN für Gäste und die Trennung Gast ↔ Büro ein.
 */
import { addArea } from '../core';
import { Start, goal, task, unwrap, type CatalogEntry } from './catalogKit';

/** Startnetz: alles verkabelt, nur Provider, Webserver und Telefonanlage sind eingerichtet. */
function office(): Start {
  return new Start()
    .area('Internet', 'yellow', 380, -420, 520, 280)
    .area('Büro', 'orange', -760, -420, 1100, 900)
    .router('Provider', 520, -300, ['203.0.113.1/30', '198.51.100.1/24'], 'internet')
    .add('server', 'Webserver', 760, -300)
    .add('firewall', 'Firewall', 220, -300)
    .add('l3switch', 'Core', -40, -300, { ports: 8 })
    .add('switch', 'PoE-Switch', -40, -60, { ports: 16 })
    .add('server', 'Telefonanlage', -340, -300)
    .add('pc', 'PC 1', -620, 120)
    .add('pc', 'PC 2', -440, 120)
    .add('ipphone', 'Telefon 101', -620, 300)
    .add('ipphone', 'Telefon 102', -440, 300)
    .add('accesspoint', 'Access Point', 220, 60)
    .add('notebook', 'Gast-Notebook', 220, 280)
    .link('Firewall', 'Provider')
    .link('Webserver', 'Provider')
    .link('Core', 'Firewall')
    .link('Access Point', 'Firewall')
    .link('PoE-Switch', 'Core')
    .link('Telefonanlage', 'PoE-Switch')
    .link('PC 1', 'PoE-Switch')
    .link('PC 2', 'PoE-Switch')
    .link('Telefon 101', 'PoE-Switch')
    .link('Telefon 102', 'PoE-Switch')
    .host('Webserver', '198.51.100.10', '24', '198.51.100.1')
    .host('Telefonanlage', '10.10.20.10', '24', '10.10.20.1')
    .web('Webserver', '<h1>Internet</h1><p>Diese Seite liegt im Internet (198.51.100.10).</p>')
    .apply((t) => {
      // Adressplan als Notiz: Was wohin gehört, ohne die Lösung vorzugeben.
      return unwrap(
        addArea(t, {
          kind: 'note',
          title: 'Adressplan Büro',
          color: 'gray',
          x: -760,
          y: 500,
          width: 1100,
          height: 230,
          note: [
            '- **Provider:** WAN der Firewall 203.0.113.2/30, Gateway 203.0.113.1',
            '- **Transit Firewall ↔ Core:** 10.10.255.0/30 (Firewall .1, Core .2, am Core VLAN 900)',
            '- **VLAN 10 BUERO:** 10.10.10.0/24, Gateway 10.10.10.1 (Core), DHCP',
            '- **VLAN 20 VOICE:** 10.10.20.0/24, Gateway 10.10.20.1 (Core), DHCP; Telefonanlage 10.10.20.10',
            '- **Gast-WLAN (Firewall, Anschluss DMZ):** 10.10.30.0/24, Gateway 10.10.30.1, DHCP an der Firewall',
          ].join('\n'),
        }),
      ).topology;
    });
}

export const OFFICE: CatalogEntry[] = [
  {
    id: 'buero-einrichten',
    stars: 5,
    features: ['net.firewall', 'net.vlan', 'device.l3switch', 'net.poe', 'device.ipphone', 'service.voip', 'device.accesspoint', 'service.dhcp'],
    level: 4,
    build() {
      return {
        topology: office().topology,
        tasks: task('bueroEinrichten', 5, [
          goal('bueroEinrichten', 1, { type: 'hostVlan', device: 'PC 1', vlan: 10 }),
          goal('bueroEinrichten', 2, { type: 'hostVlan', device: 'Telefon 101', vlan: 20 }),
          goal('bueroEinrichten', 3, { type: 'dhcpLease', device: 'PC 2' }),
          goal('bueroEinrichten', 4, { type: 'ping', from: 'PC 2', to: 'Telefonanlage' }),
          goal('bueroEinrichten', 5, { type: 'poePowered', device: 'Telefon 102' }),
          goal('bueroEinrichten', 6, { type: 'call', from: 'Telefon 101', to: 'Telefon 102' }),
          goal('bueroEinrichten', 7, { type: 'http', from: 'PC 1', url: 'http://198.51.100.10/' }),
          goal('bueroEinrichten', 8, { type: 'dhcpLease', device: 'Gast-Notebook' }),
          goal('bueroEinrichten', 9, { type: 'http', from: 'Gast-Notebook', url: 'http://198.51.100.10/' }),
          goal('bueroEinrichten', 10, { type: 'noPing', from: 'Gast-Notebook', to: 'PC 1' }),
        ]),
      };
    },
  },
];
