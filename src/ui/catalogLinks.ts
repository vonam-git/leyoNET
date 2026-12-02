/**
 * Übungen zu Verbindungen zwischen Switches: Port-Channel mit LACP (IEEE 802.1AX) und
 * VXLAN (RFC 7348), das ein VLAN über ein geroutetes Netz verlängert. Beide haben eine Demo;
 * hier wird selbst eingerichtet.
 */
import {
  addVniPeer,
  connect,
  createVlan,
  loopbackId,
  setLoopback,
  setOspf,
  setPortChannel,
  setPortVlan,
  setRoutingMode,
  setStp,
  setSvi,
  setVlanDef,
  setVniVlan,
  setVxlanSource,
  type Topology,
} from '../core';
import { Start, goal, task, unwrap, type CatalogEntry } from './catalogKit';

const id = (t: Topology, name: string) => t.devices.find((d) => d.name === name)!.id;

/**
 * Zwei Stockwerk-Switches mit zwei Kabeln; Spanning Tree sperrt eines. Switch Stock 1 hat seine
 * beiden Ports schon im Port-Channel 1, aber nur «passiv»: Er wartet, dass die Gegenseite anfängt.
 */
function lagStart(): Topology {
  return new Start()
    .area('LAN 10.30.0.0/24', 'blue', -560, -220, 1120, 440, '10.30.0.0/24')
    .add('switch', 'Switch Stock 1', -200, 0)
    .add('switch', 'Switch Stock 2', 200, 0)
    .add('pc', 'PC Büro', -440, 0)
    .add('pc', 'PC Labor', 440, 0)
    .host('PC Büro', '10.30.0.10', '24')
    .host('PC Labor', '10.30.0.20', '24')
    .apply((t, n) => unwrap(connect(t, n('PC Büro'), n('Switch Stock 1'), 'tp', { b: 0 })).topology)
    .apply((t, n) => unwrap(connect(t, n('PC Labor'), n('Switch Stock 2'), 'tp', { b: 0 })).topology)
    .apply((t, n) => unwrap(connect(t, n('Switch Stock 1'), n('Switch Stock 2'), 'tp', { a: 6, b: 6 })).topology)
    .apply((t, n) => unwrap(connect(t, n('Switch Stock 1'), n('Switch Stock 2'), 'tp', { a: 7, b: 7 })).topology)
    .apply((t, n) => {
      for (const s of ['Switch Stock 1', 'Switch Stock 2']) t = unwrap(setStp(t, n(s), true));
      for (const port of [6, 7]) t = unwrap(setPortChannel(t, n('Switch Stock 1'), port, 1, 'passive'));
      return t;
    }).topology;
}

export function solveLacpUplink(topology: Topology): Topology {
  let t = topology;
  for (const port of [6, 7]) t = unwrap(setPortChannel(t, id(t, 'Switch Stock 2'), port, 1, 'active'));
  return t;
}

/**
 * Zwei Standorte, dazwischen ein geroutetes Netz (OSPF, Loopbacks als VTEP-Adressen).
 * Leaf Zürich ist fertig eingerichtet; Leaf Bern fehlt das VXLAN.
 */
function vxlanStart(): Topology {
  let t = new Start()
    .area('Standort Zürich', 'blue', -620, 40, 440, 300)
    .area('Standort Bern', 'green', 180, 40, 440, 300)
    .add('l3switch', 'Leaf Zürich', -400, 120)
    .add('l3switch', 'Leaf Bern', 400, 120)
    .router('Spine', 0, -120, ['10.0.1.2/30', '10.0.2.2/30'])
    .add('pc', 'PC Zürich', -540, 260)
    .add('pc', 'PC Bern', 540, 260)
    .host('PC Zürich', '192.168.10.11', '24')
    .host('PC Bern', '192.168.10.22', '24')
    .apply((t, n) => unwrap(connect(t, n('PC Zürich'), n('Leaf Zürich'), 'tp', { b: 0 })).topology)
    .apply((t, n) => unwrap(connect(t, n('PC Bern'), n('Leaf Bern'), 'tp', { b: 0 })).topology)
    .apply((t, n) => unwrap(connect(t, n('Leaf Zürich'), n('Spine'), 'tp', { a: 1, b: 0 })).topology)
    .apply((t, n) => unwrap(connect(t, n('Leaf Bern'), n('Spine'), 'tp', { a: 1, b: 1 })).topology).topology;
  const ospf = { networks: [{ network: '10.0.0.0', mask: '255.0.0.0', area: 0 }] };
  for (const [leaf, svi, loopback] of [
    ['Leaf Zürich', '10.0.1.1', '10.255.0.1'],
    ['Leaf Bern', '10.0.2.1', '10.255.0.2'],
  ] as const) {
    const d = id(t, leaf);
    for (const vlan of [10, 100]) t = unwrap(createVlan(t, d, vlan));
    t = unwrap(setPortVlan(t, d, 0, 10));
    t = unwrap(setPortVlan(t, d, 1, 100));
    t = unwrap(setSvi(t, d, 100, svi, '30'));
    t = unwrap(setLoopback(t, d, 0, loopback, '32'));
    t = unwrap(setRoutingMode(t, d, 'dynamic'));
    t = unwrap(setOspf(t, d, ospf));
  }
  t = unwrap(setRoutingMode(t, id(t, 'Spine'), 'dynamic'));
  t = unwrap(setOspf(t, id(t, 'Spine'), ospf));
  t = unwrap(setVlanDef(t, { id: 10, name: 'BUERO', color: 'blue' }));
  return vtep(t, 'Leaf Zürich', '10.255.0.2');
}

function vtep(topology: Topology, leaf: string, peer: string): Topology {
  let t = unwrap(setVxlanSource(topology, id(topology, leaf), loopbackId(0)));
  t = unwrap(setVniVlan(t, id(t, leaf), 10010, 10));
  return unwrap(addVniPeer(t, id(t, leaf), 10010, peer));
}

export const solveVxlan = (t: Topology) => vtep(t, 'Leaf Bern', '10.255.0.1');

export const LINKS_ANSWERS: Record<string, Record<string, string>> = {
  'vxlan-sites': { 'ziel-3': '50 Byte' },
};

export const LINKS: CatalogEntry[] = [
  {
    id: 'lacp-uplink',
    stars: 3,
    features: ['net.lag', 'net.stp'],
    level: 4,
    build: () => ({
      topology: lagStart(),
      tasks: task('lacpUplink', 3, [
        goal('lacpUplink', 1, { type: 'lag', a: 'Switch Stock 1', b: 'Switch Stock 2', min: 2 }),
        goal('lacpUplink', 2, { type: 'ping', from: 'PC Büro', to: 'PC Labor' }),
        goal('lacpUplink', 3, { type: 'noStorm' }),
      ]),
    }),
  },
  {
    id: 'vxlan-sites',
    stars: 4,
    features: ['device.l3switch', 'routing.ospf', 'net.loopback', 'net.vxlan'],
    level: 5,
    build: () => ({
      topology: vxlanStart(),
      tasks: task('vxlanSites', 4, [
        goal('vxlanSites', 1, { type: 'vxlan', device: 'Leaf Bern', vni: 10010, vlan: 10, peer: '10.255.0.1' }),
        goal('vxlanSites', 2, { type: 'ping', from: 'PC Bern', to: 'PC Zürich' }),
        goal('vxlanSites', 3, { type: 'answer', kind: 'choice', options: ['50 Byte', '8 Byte', '0 Byte', '1500 Byte'], accept: ['50 Byte'] }),
      ]),
    }),
  },
];
