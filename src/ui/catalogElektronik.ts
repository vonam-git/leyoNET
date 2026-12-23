/**
 * Elektronik-Grundkurs (Reiter «Elektronik GK»): sechs Einheiten zu Signalen und Leitungscodes,
 * geübt mit dem Oszilloskop leyoSCOPE (Rechtsklick auf ein Kabel → leyoSCOPE). Analog zum
 * IPv6-Grundkurs aufgebaut; zu jeder Einheit gibt es auf leyonet.ch/kurs-elektronik.html Video,
 * Theorie und Reflexionsfragen.
 *
 * 1 Signalgrundlagen · 2 Leitungscodes · 3 Kodierung und Selbsttaktung
 * 4 Augendiagramm und Signalqualität · 5 Kabel, Länge und Reflexion · 6 Laborarbeit.
 *
 * In leyoSCOPE wählt man den Leitungscode selbst; die Kabel sind darum durchwegs Twisted-Pair.
 * Für das Augendiagramm und die Reflexion stellt man Dämpfung und Länge am Kabel ein.
 */
import { cablesOf, setCableLength, setCableLoss, type Check, type Topology } from '../core';
import { Start, generalSheet, goal, task, unwrap, type CatalogEntry } from './catalogKit';
import { t } from '../i18n';

const choice = (key: string, n: number, count: number, right: number): Check => {
  const options = Array.from({ length: count }, (_, i) => t(`catalog.${key}.q${n}.${i + 1}`));
  return { type: 'answer', kind: 'choice', options, accept: [options[right - 1]!] };
};

const idOf = (tp: Topology, name: string) => tp.devices.find((d) => d.name === name)!.id;
const cableOf = (tp: Topology, name: string) => cablesOf(tp, idOf(tp, name))[0]!.id;

const entry = (n: number, stars: CatalogEntry['stars'], build: CatalogEntry['build']): CatalogEntry => ({
  id: `elektronik-gk-${n}`,
  stars,
  features: ['tool.signal'],
  level: 2,
  series: 'elektronik',
  sheet: generalSheet(`elektronik-gk-${n}`),
  build,
});

/** Zwei Rechner an einem Twisted-Pair-Kabel – die Strecke, die leyoSCOPE anzeigt. */
const link = (title: string) =>
  new Start()
    .add('pc', 'PC A', -220, 0)
    .add('pc', 'PC B', 220, 0)
    .link('PC A', 'PC B')
    .host('PC A', '192.168.0.1', '24')
    .host('PC B', '192.168.0.2', '24')
    .area(title, 'blue', -340, -120, 680, 240);

export const ELEKTRONIK_GK: CatalogEntry[] = [
  // --- Einheit 1: Signalgrundlagen -----------------------------------------------------------
  entry(1, 1, () => {
    const k = 'elektronikGk1';
    return {
      topology: link(t('catalog.elektronikGk1.area')).topology,
      tasks: task(k, 1, [
        goal(k, 1, choice(k, 1, 4, 2)),
        goal(k, 2, choice(k, 2, 4, 2)),
        goal(k, 3, choice(k, 3, 4, 2)),
      ]),
    };
  }),

  // --- Einheit 2: Leitungscodes --------------------------------------------------------------
  entry(2, 2, () => {
    const k = 'elektronikGk2';
    return {
      topology: link(t('catalog.elektronikGk2.area')).topology,
      tasks: task(k, 2, [
        goal(k, 1, choice(k, 1, 4, 2)),
        goal(k, 2, choice(k, 2, 4, 2)),
        goal(k, 3, choice(k, 3, 4, 1)),
      ]),
    };
  }),

  // --- Einheit 3: Kodierung und Selbsttaktung ------------------------------------------------
  entry(3, 3, () => {
    const k = 'elektronikGk3';
    return {
      topology: link(t('catalog.elektronikGk3.area')).topology,
      tasks: task(k, 3, [
        goal(k, 1, choice(k, 1, 4, 2)),
        goal(k, 2, choice(k, 2, 4, 2)),
        goal(k, 3, choice(k, 3, 4, 2)),
      ]),
    };
  }),

  // --- Einheit 4: Augendiagramm und Signalqualität -------------------------------------------
  entry(4, 3, () => {
    const k = 'elektronikGk4';
    return {
      topology: link(t('catalog.elektronikGk4.area')).topology,
      tasks: task(k, 3, [
        goal(k, 1, { type: 'cable', a: 'PC A', b: 'PC B', loss: 40 }),
        goal(k, 2, choice(k, 2, 4, 2)),
        goal(k, 3, choice(k, 3, 4, 2)),
      ]),
    };
  }),

  // --- Einheit 5: Kabel, Länge und Reflexion -------------------------------------------------
  entry(5, 3, () => {
    const k = 'elektronikGk5';
    return {
      topology: link(t('catalog.elektronikGk5.area')).topology,
      tasks: task(k, 3, [
        goal(k, 1, { type: 'cable', a: 'PC A', b: 'PC B', length: 100 }),
        goal(k, 2, choice(k, 2, 4, 2)),
        goal(k, 3, choice(k, 3, 4, 2)),
      ]),
    };
  }),

  // --- Einheit 6: Laborarbeit ----------------------------------------------------------------
  entry(6, 4, () => {
    const k = 'elektronikGk6';
    return {
      topology: link(t('catalog.elektronikGk6.area')).topology,
      tasks: task(k, 4, [
        goal(k, 1, { type: 'cable', a: 'PC A', b: 'PC B', length: 200 }),
        goal(k, 2, { type: 'cable', a: 'PC A', b: 'PC B', loss: 50 }),
        goal(k, 3, choice(k, 3, 4, 2)),
      ]),
    };
  }),
];

// --- Musterlösungen (Katalogtest, Arbeitsblätter) -------------------------------------------------

export const ELEKTRONIK_GK_SOLUTIONS: Record<string, (t: Topology) => Topology> = {
  // Die Einheiten 1–3 sind reine Beobachtungs- und Quizaufgaben am leyoSCOPE: keine Änderung am Netz.
  'elektronik-gk-1': (t) => t,
  'elektronik-gk-2': (t) => t,
  'elektronik-gk-3': (t) => t,
  'elektronik-gk-4': (t) => unwrap(setCableLoss(t, cableOf(t, 'PC A'), 40)),
  'elektronik-gk-5': (t) => unwrap(setCableLength(t, cableOf(t, 'PC A'), 100)),
  'elektronik-gk-6': (t) => {
    t = unwrap(setCableLength(t, cableOf(t, 'PC A'), 200));
    return unwrap(setCableLoss(t, cableOf(t, 'PC A'), 50));
  },
};
