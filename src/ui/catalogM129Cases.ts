/**
 * Modul 129, Fallbeispiele (Subnetting und Routing): Eine Firma mit vier Standorten bekommt einen
 * Adressblock. Die Lernenden teilen ihn nach VLSM auf (grösstes Netz zuerst), planen die Transitnetze
 * und bauen die vier Router selbst. Je Standort stehen zwei Notebooks: «<Standort>_first» bekommt die
 * kleinste freie Hostadresse (Gateway + 1), «<Standort>_last» die letzte Hostadresse. Internet und
 * Webserver sind vorgebaut; private Adressen gelangen nur mit NAT am Edge-Router ins Internet.
 */
import type { Check } from '../core';
import { Start, goal, task, unwrap, type CatalogEntry } from './catalogKit';
import { connect } from '../core';

export interface CaseSite {
  /** Name des Standorts, so heissen auch Router und Notebooks (z.B. «Zürich»). */
  name: string;
  pcs: number;
  net: string;
  prefix: number;
  mask: string;
  gateway: string;
  first: string;
  last: string;
  broadcast: string;
}

export interface CaseTransit {
  /** Die beiden Standorte (Router) an diesem Transitnetz. */
  a: string;
  b: string;
  net: string;
  /** Adresse auf Seite a bzw. b (/30). */
  ipA: string;
  ipB: string;
}

export interface CaseStudy {
  id: string;
  key: string;
  sheet: string;
  stars: CatalogEntry['stars'];
  block: string;
  /** Standort mit dem Anschluss ans Internet. */
  edge: string;
  /** WAN des Edge-Routers (Provider ist .1 im /30). */
  wan: string;
  sites: CaseSite[];
  transits: CaseTransit[];
  ospf: boolean;
}

/** Router- und Notebook-Namen. */
export const routerOf = (site: string) => `R-${site}`;
export const firstOf = (site: string) => `${site}_first`;
export const lastOf = (site: string) => `${site}_last`;

/** Fallbeispiel 1: Sternform, statisches Routing, Block 10.10.0.0/24 (VLSM füllt ihn fast ganz). */
export const CASE_1: CaseStudy = {
  id: 'm129-case-a1',
  key: 'm129casea1',
  sheet: 'M129_Fallbeispiel_1',
  stars: 4,
  block: '10.10.0.0/24',
  edge: 'Zürich',
  wan: '203.0.113.2',
  sites: [
    { name: 'Zürich', pcs: 120, net: '10.10.0.0', prefix: 25, mask: '255.255.255.128', gateway: '10.10.0.1', first: '10.10.0.2', last: '10.10.0.126', broadcast: '10.10.0.127' },
    { name: 'Bern', pcs: 60, net: '10.10.0.128', prefix: 26, mask: '255.255.255.192', gateway: '10.10.0.129', first: '10.10.0.130', last: '10.10.0.190', broadcast: '10.10.0.191' },
    { name: 'Basel', pcs: 25, net: '10.10.0.192', prefix: 27, mask: '255.255.255.224', gateway: '10.10.0.193', first: '10.10.0.194', last: '10.10.0.222', broadcast: '10.10.0.223' },
    { name: 'Luzern', pcs: 10, net: '10.10.0.224', prefix: 28, mask: '255.255.255.240', gateway: '10.10.0.225', first: '10.10.0.226', last: '10.10.0.238', broadcast: '10.10.0.239' },
  ],
  transits: [
    { a: 'Zürich', b: 'Bern', net: '10.10.0.240', ipA: '10.10.0.241', ipB: '10.10.0.242' },
    { a: 'Zürich', b: 'Basel', net: '10.10.0.244', ipA: '10.10.0.245', ipB: '10.10.0.246' },
    { a: 'Zürich', b: 'Luzern', net: '10.10.0.248', ipA: '10.10.0.249', ipB: '10.10.0.250' },
  ],
  ospf: false,
};

/** Fallbeispiel 2: Kette, dynamisches Routing (OSPF), Block 172.20.0.0/22. */
export const CASE_2: CaseStudy = {
  id: 'm129-case-a2',
  key: 'm129casea2',
  sheet: 'M129_Fallbeispiel_2',
  stars: 5,
  block: '172.20.0.0/22',
  edge: 'Hauptsitz',
  wan: '203.0.113.6',
  sites: [
    { name: 'Hauptsitz', pcs: 500, net: '172.20.0.0', prefix: 23, mask: '255.255.254.0', gateway: '172.20.0.1', first: '172.20.0.2', last: '172.20.1.254', broadcast: '172.20.1.255' },
    { name: 'Produktion', pcs: 200, net: '172.20.2.0', prefix: 24, mask: '255.255.255.0', gateway: '172.20.2.1', first: '172.20.2.2', last: '172.20.2.254', broadcast: '172.20.2.255' },
    { name: 'Lager', pcs: 100, net: '172.20.3.0', prefix: 25, mask: '255.255.255.128', gateway: '172.20.3.1', first: '172.20.3.2', last: '172.20.3.126', broadcast: '172.20.3.127' },
    { name: 'Verkauf', pcs: 50, net: '172.20.3.128', prefix: 26, mask: '255.255.255.192', gateway: '172.20.3.129', first: '172.20.3.130', last: '172.20.3.190', broadcast: '172.20.3.191' },
  ],
  transits: [
    { a: 'Hauptsitz', b: 'Produktion', net: '172.20.3.192', ipA: '172.20.3.193', ipB: '172.20.3.194' },
    { a: 'Produktion', b: 'Lager', net: '172.20.3.196', ipA: '172.20.3.197', ipB: '172.20.3.198' },
    { a: 'Lager', b: 'Verkauf', net: '172.20.3.200', ipA: '172.20.3.201', ipB: '172.20.3.202' },
  ],
  ospf: true,
};

const PROVIDER_IP = (c: CaseStudy) => c.wan.replace(/\d+$/, (n) => String(Number(n) - 1));

/** Startnetz: je Standort Switch und zwei Notebooks (noch ohne Adressen), Internet mit Webserver. Die Router fehlen. */
function caseStart(c: CaseStudy): Start {
  const s = new Start();
  const xs = [-1000, -420, 160, 740];
  c.sites.forEach((site, i) => {
    const x = xs[i]!;
    // Bereich ohne Netz: Das Netz rechnen die Lernenden selbst aus.
    s.area(`Standort ${site.name} (${site.pcs} PCs)`, (['blue', 'green', 'purple', 'pink'] as const)[i]!, x - 40, 60, 480, 420);
    s.add('switch', `Switch ${site.name}`, x + 200, 200);
    s.add('notebook', firstOf(site.name), x + 80, 380);
    s.add('notebook', lastOf(site.name), x + 320, 380);
    s.link(firstOf(site.name), `Switch ${site.name}`);
    s.link(lastOf(site.name), `Switch ${site.name}`);
  });
  s.area('Internet', 'yellow', -1040, -460, 720, 280);
  s.router('Provider', -900, -340, [`${PROVIDER_IP(c)}/30`, '198.51.100.1/24'], 'internet');
  s.add('server', 'Webserver', -500, -340);
  // Webserver an eth1 des Providers (198.51.100.1); eth0 bleibt frei für den Edge-Router der Firma.
  s.apply((t, id) => unwrap(connect(t, id('Webserver'), id('Provider'), 'tp', { a: 0, b: 1 })).topology);
  s.host('Webserver', '198.51.100.10', '24', '198.51.100.1');
  s.web('Webserver', '<h1>Internet</h1><p>Webserver 198.51.100.10 – erreichbar von allen Standorten.</p>');
  return s;
}

function caseGoals(c: CaseStudy): Check[] {
  const checks: Check[] = [{ type: 'deviceCount', deviceType: 'router', min: 4 }];
  for (const site of c.sites) {
    checks.push({ type: 'address', device: firstOf(site.name), address: `${site.first}/${site.prefix}` });
    checks.push({ type: 'address', device: lastOf(site.name), address: `${site.last}/${site.prefix}` });
  }
  for (const tr of c.transits) checks.push({ type: 'address', device: routerOf(tr.b), address: `${tr.ipB}/30` });
  checks.push({ type: 'address', device: routerOf(c.edge), address: `${c.wan}/30` });
  // Alle Standorte erreichen einander und das Internet.
  const pairs: [string, string][] = [];
  for (let i = 0; i < c.sites.length; i++) for (let j = i + 1; j < c.sites.length; j++) pairs.push([lastOf(c.sites[i]!.name), firstOf(c.sites[j]!.name)]);
  checks.push({ type: 'pings', pairs });
  checks.push({ type: 'pings', pairs: c.sites.map((s) => [firstOf(s.name), 'Webserver'] as [string, string]) });
  checks.push({ type: 'http', from: lastOf(c.sites.at(-1)!.name), url: 'http://198.51.100.10/' });
  if (c.ospf) {
    const far = c.sites.at(-1)!;
    const home = c.sites[0]!;
    checks.push({ type: 'routeLearned', device: routerOf(far.name), network: `${home.net}/${home.prefix}`, protocol: 'ospf' });
  }
  return checks;
}

function caseEntry(c: CaseStudy): CaseEntry {
  return {
    id: c.id,
    features: c.ospf ? ['routing.static', 'routing.ospf', 'tool.ipCalculator'] : ['routing.static', 'tool.ipCalculator'],
    stars: c.stars,
    level: 3,
    series: 'm129',
    sheet: c.sheet,
    build: () => ({
      topology: caseStart(c).topology,
      tasks: task(c.key, c.stars, caseGoals(c).map((check, i) => goal(c.key, i + 1, check))),
    }),
  };
}
type CaseEntry = CatalogEntry;

export const M129_CASES: CatalogEntry[] = [caseEntry(CASE_1), caseEntry(CASE_2)];
