/**
 * Reihe «Telefonie» (Reiter «Telefonie»): eine Firmen-Telefonanlage Schritt für Schritt.
 *
 * Stufe A – Anlage im Haus: Rufgruppe, Umleitungen und Combox, Wählplan mit Notrufen und
 * Sperren, Halten und Weiterverbinden (SIP, RFC 3261; REFER, RFC 3515; Halten, RFC 3264).
 *
 * Adressen aus RFC 1918, Rufnummern frei erfunden (Nebenstellen 2xx).
 */
import { configureHost, setPbx, setPoe, setSipServer, setVoip, type Check, type PbxConfig, type Topology } from '../core';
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

const dial = (from: string, number: string, expect: string, extra: { away?: string[]; busy?: string[] } = {}): Check => ({ type: 'dial', from, number, expect, ...extra });
const answer = (...accept: string[]): Check => ({ type: 'answer', accept });

const entry = (id: string, stars: CatalogEntry['stars'], build: CatalogEntry['build']): CatalogEntry => ({
  id,
  stars,
  features: FEATURES,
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
};

/** Antworten der Fragen (Ziel → Antwort). */
export const TELEPHONY_ANSWERS: Record<string, Record<string, string>> = {
  'tel-a4-halten': { 'ziel-1': 'INVITE', 'ziel-2': 'sendonly', 'ziel-3': 'REFER', 'ziel-4': '202', 'ziel-5': 'CANCEL' },
};
