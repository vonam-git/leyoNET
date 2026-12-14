/**
 * Reihe «Telefonie» (Reiter «Telefonie»): eine Firmen-Telefonanlage Schritt für Schritt.
 *
 * Stufe A – Anlage im Haus: Rufgruppe, Umleitungen und Combox, Wählplan mit Notrufen und
 * Sperren, Halten und Weiterverbinden (SIP, RFC 3261; REFER, RFC 3515; Halten, RFC 3264).
 *
 * Stufe B – Anlage am Netz: SIP-Trunk mit Digest (RFC 8760) und Durchwahlen, SIP-ALG als
 * Fehlerquelle, Voice-VLAN per LLDP-MED (IEEE 802.1AB, ANSI/TIA-1057).
 *
 * Adressen aus RFC 1918 und RFC 5737, Rufnummern frei erfunden (Nebenstellen 2xx).
 */
import { configureHost, setDhcpExcluded, setDhcpPool, setPbx, setPoe, setPortVlan, setPowerSource, setSipAlg, setSipServer, setSvi, setVoiceVlan, setVoip, type Check, type PbxConfig, type Topology } from '../core';
import { Start, generalSheet, goal, task, unwrap, type CatalogEntry } from './catalogKit';

const FEATURES = ['service.voip', 'net.poe'];
export const PBX_IP = '192.168.20.5';
const PHONES = ['201', '202', '203', '204'] as const;

/** Startnetz: Telefonanlage und vier Telefone an einem PoE-Switch, alle angemeldet. */
export function telephonyOffice(): Start {
  const s = new Start()
    .area('Firma Muster AG', 'orange', -560, -320, 1120, 640)
    .add('switch', 'PoE-Switch', 0, -120, { ports: 8 })
    .add('server', 'Telefonanlage', 0, -260);
  PHONES.forEach((n, i) => s.add('ipphone', `Telefon ${n}`, -390 + i * 260, 120));
  s.link('Telefonanlage', 'PoE-Switch');
  for (const n of PHONES) s.link(`Telefon ${n}`, 'PoE-Switch');
  return s
    .host('Telefonanlage', PBX_IP, '24')
    .apply((topo, id) => {
      let t = unwrap(setSipServer(topo, id('Telefonanlage'), true));
      t = unwrap(setPoe(t, id('PoE-Switch'), { standard: 'at', budget: 60 }));
      for (const n of PHONES) {
        t = unwrap(configureHost(t, id(`Telefon ${n}`), { ip: `192.168.20.${Number(n.slice(1))}`, mask: '24' }));
        t = unwrap(setVoip(t, id(`Telefon ${n}`), { number: n, server: PBX_IP }));
      }
      return t;
    });
}

/** Provider-Daten der Stufe B (im Auftrag genannt). */
export const PROVIDER_IP = '198.51.100.50';
export const TRUNK = { provider: PROVIDER_IP, user: 'muster-ag', password: 'Velo-Bern-77', ddi: '0441234', main: '201' } as const;

/**
 * Startnetz Stufe B: das Büro wie oben, dazu ein Router (192.168.20.254, aussen 203.0.113.2 mit NAT), das Internet und
 * der SIP-Provider 198.51.100.50 mit dem Konto der Firma und einem Kundentelefon 0315550100.
 */
export function telephonyWithProvider(): Start {
  return telephonyOffice()
    .area('SIP-Provider', 'blue', 760, -320, 520, 640)
    .router('Router', 560, -260, ['192.168.20.254/24', '203.0.113.2/30'])
    .router('Internet', 760, -260, ['203.0.113.1/30', '198.51.100.1/24'], 'internet')
    .add('switch', 'Provider-Switch', 1000, -120, { ports: 8 })
    .add('server', 'Provider', 1000, -260)
    .add('ipphone', 'Kunde', 1000, 120)
    .link('Router', 'PoE-Switch')
    .link('Router', 'Internet')
    .link('Internet', 'Provider-Switch')
    .link('Provider', 'Provider-Switch')
    .link('Kunde', 'Provider-Switch')
    .nat('Router', 1)
    .route('Router', '0.0.0.0', '0.0.0.0', '203.0.113.1')
    .host('Provider', PROVIDER_IP, '24', '198.51.100.1')
    .apply((topo, id) => {
      let t = unwrap(setSipServer(topo, id('Provider'), true));
      t = unwrap(setPbx(t, id('Provider'), { accounts: [{ user: TRUNK.user, password: TRUNK.password, ddi: TRUNK.ddi }] }));
      t = unwrap(configureHost(t, id('Kunde'), { ip: '198.51.100.60', mask: '24', gateway: '198.51.100.1' }));
      t = unwrap(setVoip(t, id('Kunde'), { number: '0315550100', server: PROVIDER_IP }));
      t = unwrap(setPowerSource(t, id('Kunde'), 'local'));
      // Die Telefone brauchen jetzt ein Gateway: Die Sprache nach aussen geht über den Router.
      for (const n of PHONES) t = unwrap(configureHost(t, id(`Telefon ${n}`), { ip: `192.168.20.${Number(n.slice(1))}`, mask: '24', gateway: '192.168.20.254' }));
      return unwrap(configureHost(t, id('Telefonanlage'), { ip: PBX_IP, mask: '24', gateway: '192.168.20.254' }));
    });
}

/** Trunk der Musterlösung B1 (Start für B2). */
const trunkConfig: PbxConfig = { trunk: { ...TRUNK }, dialPlan: [{ pattern: '0.', action: 'trunk' }] };

/**
 * Startnetz Voice-VLAN: Layer-3-Switch mit Daten-VLAN 10 und Voice-VLAN 20 (DHCP-Pools), ein
 * Büro-PC und zwei Telefone mit DHCP im VLAN 10, die Anlage im VLAN 20.
 */
export function voiceVlanOffice(): Start {
  return new Start()
    .area('Firma Muster AG', 'orange', -560, -320, 1120, 640)
    .add('l3switch', 'Core', 0, -100, { ports: 8 })
    .add('server', 'Telefonanlage', 300, -260)
    .add('pc', 'Büro-PC', -360, 140)
    .add('ipphone', 'Telefon 201', -60, 140)
    .add('ipphone', 'Telefon 202', 240, 140)
    .link('Büro-PC', 'Core')
    .link('Telefon 201', 'Core')
    .link('Telefon 202', 'Core')
    .link('Telefonanlage', 'Core')
    .host('Telefonanlage', PBX_IP, '24', '192.168.20.1')
    .apply((topo, id) => {
      const core = id('Core');
      let t = unwrap(setSipServer(topo, id('Telefonanlage'), true));
      for (const name of ['Büro-PC', 'Telefon 201', 'Telefon 202']) t = unwrap(configureHost(t, id(name), { ip: '', mask: '', dhcp: true }));
      for (const n of ['201', '202']) {
        t = unwrap(setVoip(t, id(`Telefon ${n}`), { number: n, server: PBX_IP }));
        t = unwrap(setPowerSource(t, id(`Telefon ${n}`), 'local'));
      }
      for (const port of [0, 1, 2]) t = unwrap(setPortVlan(t, core, port, 10));
      t = unwrap(setPortVlan(t, core, 3, 20));
      t = unwrap(setSvi(t, core, 10, '192.168.10.1', '24'));
      t = unwrap(setSvi(t, core, 20, '192.168.20.1', '24'));
      t = unwrap(setDhcpPool(t, core, 'DATEN', { name: 'DATEN', network: '192.168.10.0', mask: '255.255.255.0', gateway: '192.168.10.1' }));
      t = unwrap(setDhcpPool(t, core, 'VOICE', { name: 'VOICE', network: '192.168.20.0', mask: '255.255.255.0', gateway: '192.168.20.1' }));
      return unwrap(setDhcpExcluded(t, core, '192.168.20.1', '192.168.20.9'));
    });
}

const dial = (from: string, number: string, expect: string, extra: { away?: string[]; busy?: string[] } = {}): Check => ({ type: 'dial', from, number, expect, ...extra });
const answer = (...accept: string[]): Check => ({ type: 'answer', accept });

const entry = (id: string, stars: CatalogEntry['stars'], build: CatalogEntry['build'], features: string[] = FEATURES): CatalogEntry => ({
  id,
  stars,
  features,
  level: 3,
  series: 'telefonie',
  sheet: generalSheet(id),
  build,
});

export const TELEPHONY: CatalogEntry[] = [
  // --- A1: Rufgruppe ---------------------------------------------------------------------------
  entry('tel-a1-gruppe', 2, () => ({
    topology: telephonyOffice().topology,
    tasks: task('telA1', 2, [
      goal('telA1', 1, dial('Telefon 204', '200', 'Telefon 201', { away: ['Telefon 202'] })),
      goal('telA1', 2, dial('Telefon 204', '200', 'Telefon 202', { away: ['Telefon 201'] })),
      goal('telA1', 3, dial('Telefon 203', '200', 'Telefon 202', { busy: ['Telefon 201'] })),
    ]),
  })),
  // --- A2: Umleitungen und Combox --------------------------------------------------------------
  entry('tel-a2-combox', 3, () => ({
    topology: telephonyOffice().topology,
    tasks: task('telA2', 3, [
      goal('telA2', 1, dial('Telefon 201', '203', 'voicemail', { away: ['Telefon 203'] })),
      goal('telA2', 2, dial('Telefon 201', '203', 'Telefon 202', { busy: ['Telefon 203'] })),
      goal('telA2', 3, dial('Telefon 202', '204', 'Telefon 201')),
      goal('telA2', 4, dial('Telefon 201', '203', 'Telefon 203')),
    ]),
  })),
  // --- A3: Wählplan ----------------------------------------------------------------------------
  entry('tel-a3-waehlplan', 3, () => ({
    topology: telephonyOffice().topology,
    tasks: task('telA3', 3, [
      goal('telA3', 1, dial('Telefon 201', '112', 'outside')),
      goal('telA3', 2, dial('Telefon 201', '144', 'outside')),
      goal('telA3', 3, dial('Telefon 201', '0441234567', 'outside')),
      goal('telA3', 4, dial('Telefon 201', '0900123456', 'blocked')),
      goal('telA3', 5, dial('Telefon 201', '0049301234567', 'blocked')),
      goal('telA3', 6, dial('Telefon 201', '202', 'Telefon 202')),
    ]),
  })),
  // --- A4: Halten und Weiterverbinden beobachten ----------------------------------------------
  entry('tel-a4-halten', 2, () => ({
    topology: telephonyOffice().topology,
    tasks: task('telA4', 2, [
      goal('telA4', 1, answer('INVITE', 're-INVITE', 'reinvite')),
      goal('telA4', 2, answer('sendonly', 'a=sendonly')),
      goal('telA4', 3, answer('REFER')),
      goal('telA4', 4, answer('202', '202 Accepted')),
      goal('telA4', 5, answer('CANCEL')),
    ]),
  })),
  // --- B1: SIP-Trunk mit Durchwahlen ------------------------------------------------------------
  entry('tel-b1-trunk', 3, () => ({
    topology: telephonyWithProvider().topology,
    tasks: task('telB1', 3, [
      goal('telB1', 1, dial('Telefon 202', '0315550100', 'Kunde')),
      goal('telB1', 2, dial('Kunde', '0441234203', 'Telefon 203')),
      goal('telB1', 3, dial('Kunde', '0441234000', 'Telefon 201')),
      goal('telB1', 4, dial('Telefon 201', '204', 'Telefon 204')),
    ]),
  }), [...FEATURES, 'net.nat']),
  // --- B2: Fehlersuche einseitiger Ton (SIP-ALG) ------------------------------------------------
  entry('tel-b2-alg', 3, () => ({
    topology: telephonyWithProvider()
      .apply((t, id) => unwrap(setSipAlg(unwrap(setPbx(t, id('Telefonanlage'), trunkConfig)), id('Router'), true)))
      .topology,
    tasks: task('telB2', 3, [
      goal('telB2', 1, dial('Telefon 202', '0315550100', 'Kunde')),
      goal('telB2', 2, dial('Telefon 204', '0315550100', 'Kunde')),
      goal('telB2', 3, answer('SIP-ALG', 'SIP ALG', 'ALG')),
    ]),
  }), [...FEATURES, 'net.nat']),
  // --- B3: Voice-VLAN mit LLDP-MED --------------------------------------------------------------
  entry('tel-b3-voicevlan', 4, () => ({
    topology: voiceVlanOffice().topology,
    tasks: task('telB3', 4, [
      goal('telB3', 1, { type: 'inNetwork', device: 'Telefon 201', network: '192.168.20.0/24' }),
      goal('telB3', 2, { type: 'inNetwork', device: 'Telefon 202', network: '192.168.20.0/24' }),
      goal('telB3', 3, { type: 'inNetwork', device: 'Büro-PC', network: '192.168.10.0/24' }),
      goal('telB3', 4, dial('Telefon 201', '202', 'Telefon 202')),
    ]),
  }), ['service.voip', 'net.vlan', 'service.dhcp']),
];

const pbxOf = (t: Topology) => t.devices.find((d) => d.name === 'Telefonanlage')!.id;
const withPbx = (config: PbxConfig) => (t: Topology) => unwrap(setPbx(t, pbxOf(t), config));

/** Musterlösungen (für den Test und die Lehrperson). */
export const TELEPHONY_SOLUTIONS: Record<string, (t: Topology) => Topology> = {
  'tel-a1-gruppe': withPbx({ groups: [{ number: '200', name: 'Empfang', members: ['201', '202'] }] }),
  'tel-a2-combox': withPbx({
    voicemail: { number: '800', boxes: ['203'] },
    forwards: [
      { from: '203', when: 'noAnswer', to: '800' },
      { from: '203', when: 'busy', to: '202' },
      { from: '204', when: 'always', to: '201' },
    ],
  }),
  'tel-a3-waehlplan': withPbx({
    dialPlan: [
      { pattern: '112', action: 'trunk' },
      { pattern: '117', action: 'trunk' },
      { pattern: '118', action: 'trunk' },
      { pattern: '144', action: 'trunk' },
      { pattern: '0900.', action: 'block' },
      { pattern: '00.', action: 'block' },
      { pattern: '0.', action: 'trunk' },
    ],
  }),
  'tel-a4-halten': (t) => t,
  'tel-b1-trunk': withPbx(trunkConfig),
  'tel-b2-alg': (t) => unwrap(setSipAlg(t, t.devices.find((d) => d.name === 'Router')!.id, false)),
  'tel-b3-voicevlan': (t) => {
    const core = t.devices.find((d) => d.name === 'Core')!.id;
    return unwrap(setVoiceVlan(unwrap(setVoiceVlan(t, core, 1, 20)), core, 2, 20));
  },
};

/** Antworten der Fragen (Ziel → Antwort). */
export const TELEPHONY_ANSWERS: Record<string, Record<string, string>> = {
  'tel-b2-alg': { 'ziel-3': 'SIP-ALG' },
  'tel-a4-halten': { 'ziel-1': 'INVITE', 'ziel-2': 'sendonly', 'ziel-3': 'REFER', 'ziel-4': '202', 'ziel-5': 'CANCEL' },
};
