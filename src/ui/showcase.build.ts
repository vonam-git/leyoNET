/**
 * Schaufenster «Firmenverbund»: drei Rechenzentren mit unterschiedlichem Aufbau
 * (dreistufig Core/Distribution/Access, zusammengelegter Core/Distribution, Collapsed Core),
 * Racks mit farbigen Ports je VLAN, Uplinks über Glasfaser mit SFP-Modulen, Anschluss über
 * Modems (Glasfaser, Kabel, VDSL, Mobilfunk) an einen Provider und ein IPsec-Vollnetz zwischen den
 * Standorten. Dazu ein Büro in Luzern mit allem, was Mitarbeitende im Alltag nutzen: Firewall mit
 * Zonen, PoE-Switch, IP-Telefone (Telefonanlage im RZ Zürich, QoS), Kamera, WLAN, DHCP, E-Mail.
 * Zentrale Dienste: DNS und Telefonanlage in Zürich, Mail in Bern, Syslog im Monitoring Zürich,
 * Load Balancer vor zwei Webservern in Zürich.
 *
 * Erzeugt docs/beispiele/rz-verbund.json (siehe showcase.test.ts). Nicht Teil der App.
 */
import {
  addArea,
  addDevice,
  addMailbox,
  addDnsRecord,
  addStaticRoute,
  addVpnTunnel,
  configureHost,
  connect,
  createVlan,
  setVlanName,
  emptyTopology,
  getDevice,
  saveWebFile,
  setDeviceRack,
  setDnsServerEnabled,
  setInterfaceAddress,
  setInterfaceColor,
  setInterfaceDescription,
  setInterfaceNat,
  setPortTrunk,
  setPortVlan,
  setPortChannel,
  setProjectTitle,
  setSfpModule,
  setStp,
  setStpMode,
  setStpPriority,
  setLoadBalancer,
  setDhcpPool,
  setFirewall,
  TUNNEL_IFACE,
  setMailAccount,
  setMailServerEnabled,
  setPoe,
  setQos,
  setSipServer,
  setSyslog,
  setSyslogServer,
  setVoip,
  setWifiClient,
  setWlan,
  setSvi,
  setVlanDef,
  setWebServerEnabled,
  type DeviceOptions,
  type DeviceType,
  type Medium,
  type ModemKind,
  type Result,
  type TagColor,
  type Topology,
} from '../core';

function u<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(`${r.error.code} ${JSON.stringify(r.error)}`);
  return r.value;
}

/** VLAN-Plan: in allen Rechenzentren dieselben Nummern, je Standort ein eigenes 10.n.0.0/16. */
const VLANS: { id: number; name: string; color: TagColor; third: number }[] = [
  { id: 10, name: 'SERVER', color: 'blue', third: 10 },
  { id: 20, name: 'STORAGE', color: 'purple', third: 20 },
  { id: 30, name: 'BACKUP', color: 'orange', third: 30 },
  { id: 99, name: 'MGMT', color: 'gray', third: 99 },
  { id: 900, name: 'TRANSIT', color: 'yellow', third: 255 },
];
/** VLANs im Büro Luzern (eigener Plan, 10.4.0.0/16). */
const OFFICE_VLANS: { id: number; name: string; color: TagColor; third: number }[] = [
  { id: 40, name: 'BUERO', color: 'green', third: 40 },
  { id: 50, name: 'VOICE', color: 'pink', third: 50 },
  { id: 60, name: 'WLAN', color: 'teal', third: 60 },
  { id: 900, name: 'TRANSIT', color: 'yellow', third: 255 },
];
const COLOR = Object.fromEntries([...OFFICE_VLANS, ...VLANS].map((v) => [v.id, v.color])) as Record<number, TagColor>;
const TRUNK: TagColor = 'teal';
const UPLINK: TagColor = 'red';

interface Site {
  n: number;
  short: string;
  city: string;
  modem: ModemKind;
  layout: 'three-tier' | 'core-dist' | 'collapsed';
  x: number;
  color: TagColor;
  servers: { name: string; vlan: number; host: number; web?: string; lb?: number[]; sip?: boolean; mail?: boolean; syslog?: boolean }[];
}

const SITES: Site[] = [
  {
    n: 1,
    short: 'ZH',
    city: 'Zürich',
    modem: 'fiber',
    layout: 'three-tier',
    x: -1660,
    color: 'blue',
    servers: [
      // Load Balancer auf der bekannten Adresse .20, dahinter zwei Webserver (.21, .22).
      { name: 'LB ZH', vlan: 10, host: 20, lb: [21, 22] },
      { name: 'Web ZH 1', vlan: 10, host: 21, web: 'Zürich' },
      { name: 'Web ZH 2', vlan: 10, host: 22, web: 'Zürich' },
      { name: 'DNS ZH', vlan: 10, host: 53 },
      // Telefonanlage für alle Standorte (SIP), die Telefone im Büro Luzern melden sich über den Tunnel an.
      { name: 'Telefonanlage ZH', vlan: 10, host: 50, sip: true },
      { name: 'NAS ZH', vlan: 20, host: 10 },
      { name: 'Backup ZH', vlan: 30, host: 10 },
      { name: 'Monitoring ZH', vlan: 99, host: 10, web: 'Monitoring', syslog: true },
    ],
  },
  {
    n: 2,
    short: 'BE',
    city: 'Bern',
    modem: 'cable',
    layout: 'core-dist',
    x: -280,
    color: 'green',
    servers: [
      { name: 'Web BE', vlan: 10, host: 20, web: 'Bern' },
      { name: 'App BE', vlan: 10, host: 30 },
      { name: 'Mail BE', vlan: 10, host: 25, mail: true },
      { name: 'NAS BE', vlan: 20, host: 10 },
      { name: 'Backup BE', vlan: 30, host: 10 },
    ],
  },
  {
    n: 3,
    short: 'BS',
    city: 'Basel',
    modem: 'vdsl',
    layout: 'collapsed',
    x: 800,
    color: 'pink',
    servers: [
      { name: 'Web BS', vlan: 10, host: 20, web: 'Basel' },
      { name: 'Backup BS', vlan: 30, host: 10 },
      { name: 'Monitoring BS', vlan: 99, host: 10 },
    ],
  },
];

const PSK = 'Schaufenster-RZ-2026';
/** Büro Luzern: vierter Standort, Mobilfunk-Anschluss, Firewall statt Router. */
const OFFICE = { n: 4, short: 'LU', city: 'Luzern', x: 1700 };
/** Alle Standorte im IPsec-Vollnetz. */
const PEERS = [...SITES.map((s) => ({ n: s.n, city: s.city })), { n: OFFICE.n, city: OFFICE.city }];
const SYSLOG = '10.1.99.10';
const PBX = '10.1.10.50';
const MAIL_DOMAIN = 'rz.example';
const MAIL_PASSWORD = 'Schaufenster-2026';
const providerIp = (n: number) => `203.0.113.${4 * n + 1}`;
const wanIp = (n: number) => `203.0.113.${4 * n + 2}`;
const DNS = '10.1.10.53';

/** Höhe eines Racks: genug Platz für alle Geräte (die Rack-Darstellung braucht rund 75 Einheiten je Gerät), mindestens 200. */
const rackHeight = (members: number) => Math.max(200, 80 + members * 75);

class Net {
  t: Topology = emptyTopology();
  ids = new Map<string, string>();
  /** Nächster freier Anschluss je Gerät (Kupfer und SFP getrennt). */
  next = new Map<string, { tp: number; sfp: number }>();

  add(type: DeviceType, name: string, x: number, y: number, options: DeviceOptions = {}, vlans = VLANS) {
    const r = u(addDevice(this.t, type, name, { x, y }, options));
    this.t = r.topology;
    this.ids.set(name, r.id);
    // Switches: VLAN-Datenbank mit Namen wie im VLAN-Plan.
    if (type === 'switch' || type === 'l3switch') {
      // Rapid Spanning Tree überall: Die Access-Switches hängen redundant an zwei Switches; fällt ein Uplink aus, übernimmt der Reserve-Uplink sofort.
      this.t = u(setStp(this.t, r.id, true));
      this.t = u(setStpMode(this.t, r.id, 'rstp'));
      for (const v of vlans) {
        this.t = u(createVlan(this.t, r.id, v.id));
        this.t = u(setVlanName(this.t, r.id, v.id, v.name));
      }
    }
    return this;
  }
  id(name: string) {
    const id = this.ids.get(name);
    if (!id) throw new Error(`unbekannt: ${name}`);
    return id;
  }
  dev(name: string) {
    return getDevice(this.t, this.id(name))!;
  }
  /** Nächster freier Kupfer- oder SFP-Anschluss. */
  port(name: string, fiber: boolean): number {
    const d = this.dev(name);
    const used = this.next.get(name) ?? { tp: 0, sfp: 0 };
    const list = d.interfaces.filter((i) => (fiber ? i.sfpSlot : !i.sfpSlot && !i.serial));
    const iface = list[fiber ? used.sfp : used.tp];
    if (!iface) throw new Error(`kein freier Anschluss an ${name}`);
    this.next.set(name, fiber ? { ...used, sfp: used.sfp + 1 } : { ...used, tp: used.tp + 1 });
    return iface.index;
  }
  /** Kabel mit Beschreibung und Farbe an beiden Enden. */
  link(a: string, b: string, opts: { medium?: Medium; color?: TagColor; descA?: string; descB?: string; sfp?: '10G-SR' | '10G-LR' | '1G-SX' } = {}) {
    const fiber = opts.medium === 'fiber' && !!opts.sfp;
    const pa = this.port(a, fiber);
    const pb = this.port(b, fiber);
    if (fiber) {
      this.t = u(setSfpModule(this.t, this.id(a), pa, opts.sfp!));
      this.t = u(setSfpModule(this.t, this.id(b), pb, opts.sfp!));
    }
    this.t = u(connect(this.t, this.id(a), this.id(b), opts.medium ?? 'tp', { a: pa, b: pb })).topology;
    if (opts.color) {
      this.t = u(setInterfaceColor(this.t, this.id(a), pa, opts.color));
      this.t = u(setInterfaceColor(this.t, this.id(b), pb, opts.color));
    }
    this.t = u(setInterfaceDescription(this.t, this.id(a), pa, opts.descA ?? `→ ${b}`));
    this.t = u(setInterfaceDescription(this.t, this.id(b), pb, opts.descB ?? `→ ${a}`));
    return { pa, pb };
  }
  trunk(a: string, b: string, opts: { medium?: Medium; sfp?: '10G-SR' | '10G-LR' | '1G-SX'; descA?: string; descB?: string } = {}) {
    const { pa, pb } = this.link(a, b, { ...opts, color: TRUNK, descA: opts.descA ?? `Trunk ${b}`, descB: opts.descB ?? `Uplink ${a}` });
    this.t = u(setPortTrunk(this.t, this.id(a), pa, true));
    this.t = u(setPortTrunk(this.t, this.id(b), pb, true));
    return { pa, pb };
  }
  /** Zwei Trunks als Port-Channel mit LACP (beide Seiten «active»): doppelte Leitung, ein logischer Port. */
  bundle(a: string, b: string, channel: number, opts: { medium?: Medium; sfp?: '10G-SR' | '10G-LR' | '1G-SX' } = {}) {
    for (const k of [1, 2]) {
      const { pa, pb } = this.trunk(a, b, { ...opts, descA: `Po${channel} ${b} (${k}/2)`, descB: `Po${channel} Uplink ${a} (${k}/2)` });
      this.t = u(setPortChannel(this.t, this.id(a), pa, channel));
      this.t = u(setPortChannel(this.t, this.id(b), pb, channel));
    }
  }
  rack(title: string, color: TagColor, x: number, y: number, members: string[], note?: string, height = rackHeight(members.length)) {
    const r = u(addArea(this.t, { kind: 'rack', title, color, x, y, width: 280, height, ...(note ? { note } : {}) }));
    this.t = r.topology;
    for (const m of members) this.t = u(setDeviceRack(this.t, this.id(m), r.id));
  }
  area(title: string, color: TagColor, x: number, y: number, width: number, height: number, extra: { network?: string; note?: string; kind?: 'note'; public?: boolean } = {}) {
    this.t = u(addArea(this.t, { title, color, x, y, width, height, ...extra })).topology;
  }
}

function buildSite(net: Net, s: Site) {
  const { n, short } = s;
  const edge = `Edge ${short}`;
  const modem = `Modem ${short}`;
  const core = `Core ${short}`;
  const x0 = s.x;
  const y0 = -200;
  // Geräte (Position wird im Rack neu gesetzt; die Reihenfolge im Rack folgt y).
  let y = 0;
  const place = () => (y += 10);
  net.add('modem', modem, x0, place(), { modem: s.modem });
  net.add('router', edge, x0, place());
  net.add('l3switch', core, x0, place(), { ports: 8, sfpSlots: 4 });
  // Der Core ist Root-Bridge, damit STP die redundanten Access-Uplinks sinnvoll blockiert.
  net.t = u(setStpPriority(net.t, net.id(core), 4096));

  // Edge: LAN zum Core (Transit), WAN über das Modem zum Provider.
  net.t = u(setInterfaceAddress(net.t, net.id(edge), 0, `10.${n}.255.1`, '255.255.255.252'));
  net.t = u(setInterfaceAddress(net.t, net.id(edge), 1, wanIp(n), '255.255.255.252'));
  net.t = u(setInterfaceNat(net.t, net.id(edge), 1, true));
  net.t = u(addStaticRoute(net.t, net.id(edge), { network: '0.0.0.0', mask: '0.0.0.0', gateway: providerIp(n) }));
  net.t = u(addStaticRoute(net.t, net.id(edge), { network: `10.${n}.0.0`, mask: '255.255.0.0', gateway: `10.${n}.255.2` }));
  for (const other of PEERS.filter((o) => o.n !== n)) {
    net.t = u(addVpnTunnel(net.t, net.id(edge), { name: `${s.city} – ${other.city}`, peer: wanIp(other.n), local: `10.${n}.0.0/16`, remote: `10.${other.n}.0.0/16`, key: PSK }));
  }
  // Sicherheitsmeldungen (SSH, Port-Sicherheit …) an den Syslog-Server im Monitoring Zürich; Sprache priorisieren (DSCP übernehmen).
  net.t = u(setSyslog(net.t, net.id(edge), SYSLOG));
  net.t = u(setQos(net.t, net.id(edge), { trust: true }));

  // Core: SVIs je VLAN, Standardroute zur Edge.
  for (const v of VLANS) {
    const ip = v.id === 900 ? `10.${n}.255.2` : `10.${n}.${v.third}.1`;
    net.t = u(setSvi(net.t, net.id(core), v.id, ip, v.id === 900 ? '255.255.255.252' : '255.255.255.0'));
  }
  net.t = u(addStaticRoute(net.t, net.id(core), { network: '0.0.0.0', mask: '0.0.0.0', gateway: `10.${n}.255.1` }));

  // Verkabelung im Core-Rack.
  const transit = net.link(core, edge, { color: COLOR[900], descA: `Transit ${edge} (VLAN 900)`, descB: `Transit ${core}` });
  net.link(edge, modem, { color: UPLINK, descA: `WAN über ${modem}`, descB: `LAN ${edge}` });
  net.t = u(setPortVlan(net.t, net.id(core), transit.pa, 900));

  // Access-Switches und Server.
  const accessNames: string[] = [];
  const distNames: string[] = [];
  if (s.layout === 'three-tier' || s.layout === 'core-dist') {
    for (const k of [1, 2]) {
      const d = `Dist ${k} ${short}`;
      net.add('switch', d, x0, place(), { ports: 8, sfpSlots: 2 });
      distNames.push(d);
      // Core ↔ Distribution doppelt: zwei 10G-Glasfasern im Port-Channel (LACP).
      net.bundle(core, d, k, { medium: 'fiber', sfp: '10G-SR' });
    }
  }
  const groups = s.layout === 'collapsed' ? [s.servers] : [s.servers.filter((x) => x.vlan === 10), s.servers.filter((x) => x.vlan !== 10)];
  groups.forEach((group, k) => {
    const a = `Access ${String.fromCharCode(65 + k)} ${short}`;
    net.add('switch', a, x0, place(), { ports: 8, sfpSlots: 0 });
    accessNames.push(a);
    if (distNames.length) {
      // Access redundant an beide Distribution-Switches; Spanning Tree blockiert einen Uplink.
      net.trunk(distNames[k]!, a);
      net.trunk(distNames[1 - k]!, a, { descA: `Trunk ${a} (Reserve)`, descB: `Reserve-Uplink ${distNames[1 - k]}` });
    } else {
      // Collapsed Core: zwei Kupfer-Trunks im Port-Channel zum Core.
      net.bundle(core, a, 1);
    }
    for (const srv of group) {
      net.add('server', srv.name, x0, place(), { variant: srv.lb ? 'loadbalancer' : 'rack' });
      const ip = `10.${n}.${VLANS.find((v) => v.id === srv.vlan)!.third}.${srv.host}`;
      const gw = `10.${n}.${VLANS.find((v) => v.id === srv.vlan)!.third}.1`;
      net.t = u(configureHost(net.t, net.id(srv.name), { ip, mask: '255.255.255.0', gateway: gw, dns: DNS }));
      const { pa } = net.link(a, srv.name, { color: COLOR[srv.vlan], descA: `${srv.name} (VLAN ${srv.vlan})`, descB: `Uplink ${a}` });
      net.t = u(setPortVlan(net.t, net.id(a), pa, srv.vlan));
      if (srv.sip) net.t = u(setSipServer(net.t, net.id(srv.name), true));
      if (srv.syslog) net.t = u(setSyslogServer(net.t, net.id(srv.name), true));
      if (srv.mail) {
        net.t = u(setMailServerEnabled(net.t, net.id(srv.name), true, MAIL_DOMAIN));
        for (const user of ['anna', 'ben']) net.t = u(addMailbox(net.t, net.id(srv.name), { user, password: MAIL_PASSWORD }));
      }
      if (srv.lb) net.t = u(setLoadBalancer(net.t, net.id(srv.name), { port: 80, method: 'roundRobin', backends: srv.lb.map((h) => ({ ip: `10.${n}.10.${h}` })) }));
      if (srv.web) {
        net.t = u(setWebServerEnabled(net.t, net.id(srv.name), true));
        const page =
          srv.web === 'Monitoring'
            ? `<h1>Monitoring ${s.city}</h1><p>Alle drei Rechenzentren erreichbar: Zürich, Bern und Basel sind über IPsec-Tunnel verbunden.</p><ul><li>RZ Zürich: Glasfaser</li><li>RZ Bern: Kabel (DOCSIS)</li><li>RZ Basel: VDSL</li></ul>`
            : `<h1>Rechenzentrum ${s.city}</h1><p>Diese Seite liegt im VLAN 10 (SERVER) des Rechenzentrums ${s.city}, Netz 10.${n}.10.0/24.</p><p>Erreicht über den IPsec-Tunnel zwischen den Standorten.</p>${srv.name.startsWith('Web ZH ') ? `<p>Geliefert von <b>${srv.name}</b> hinter dem Load Balancer 10.${n}.10.20.</p>` : ''}`;
        net.t = u(saveWebFile(net.t, net.id(srv.name), { path: '/index.html', content: page }));
      }
    }
  });

  // Racks je nach Aufbau (unterschiedlich gross und gegliedert).
  const servers = (g: number) => groups[g]!.map((x) => x.name);
  // Alle Racks eines Standorts gleich hoch (das vollste bestimmt), VLAN-Plan darunter.
  const fullest = Math.max(3 + (s.layout === 'core-dist' ? distNames.length : 0), ...groups.map((g) => g.length + 1));
  const rh = rackHeight(fullest);
  const racks = s.layout === 'three-tier' ? 4 : s.layout === 'core-dist' ? 3 : 2;
  const width = racks * 300 + 60;
  const rx = (i: number) => x0 + 30 + i * 300;
  const ry = y0 + 60;
  if (s.layout === 'three-tier') {
    net.rack(`Rack ${short}-01 Core`, 'red', rx(0), ry, [modem, edge, core], 'Core-Schicht: Modem, Edge-Router, Layer-3-Core', rh);
    net.rack(`Rack ${short}-02 Distribution`, 'teal', rx(1), ry, distNames, 'Distribution-Schicht, 10G-Glasfaser zum Core', rh);
    net.rack(`Rack ${short}-03 Access A`, 'blue', rx(2), ry, [accessNames[0]!, ...servers(0)], 'Access-Schicht: Server', rh);
    net.rack(`Rack ${short}-04 Access B`, 'purple', rx(3), ry, [accessNames[1]!, ...servers(1)], 'Access-Schicht: Storage, Backup, Management', rh);
  } else if (s.layout === 'core-dist') {
    net.rack(`Rack ${short}-01 Core/Distribution`, 'red', rx(0), ry, [modem, edge, core, ...distNames], 'Core und Distribution in einem Rack', rh);
    net.rack(`Rack ${short}-02 Access A`, 'blue', rx(1), ry, [accessNames[0]!, ...servers(0)], undefined, rh);
    net.rack(`Rack ${short}-03 Access B`, 'purple', rx(2), ry, [accessNames[1]!, ...servers(1)], undefined, rh);
  } else {
    net.rack(`Rack ${short}-01 Collapsed Core`, 'red', rx(0), ry, [modem, edge, core], 'Collapsed Core: Core und Distribution im Layer-3-Switch', rh);
    net.rack(`Rack ${short}-02 Access`, 'blue', rx(1), ry, [accessNames[0]!, ...servers(0)], undefined, rh);
  }

  // Dokumentation: Standort-Bereich und VLAN-Plan.
  const layoutText =
    s.layout === 'three-tier'
      ? 'Dreistufig: Core → Distribution → Access. Core–Distribution doppelt im Port-Channel (LACP), jeder Access-Switch an beiden Distribution-Switches (Spanning Tree, Core ist Root)'
      : s.layout === 'core-dist'
        ? 'Zweistufig: Core/Distribution → Access, Core–Distribution im Port-Channel, Access an beiden Distribution-Switches (Spanning Tree)'
        : 'Collapsed Core: Layer-3-Core → Access über zwei Kabel im Port-Channel (LACP)';
  const planY = ry + rh + 40;
  net.area(`Rechenzentrum ${s.city}`, s.color, x0, y0 - 120, width, planY + 300 - (y0 - 120), {
    network: `10.${n}.0.0/16`,
    note: `${layoutText}. Anschluss: ${s.modem === 'fiber' ? 'Glasfaser' : s.modem === 'cable' ? 'Kabel (DOCSIS)' : 'VDSL'}, WAN ${wanIp(n)}/30.`,
  });
  const plan = VLANS.map((v) => `- **VLAN ${v.id} ${v.name}:** ${v.id === 900 ? `10.${n}.255.0/30` : `10.${n}.${v.third}.0/24`}, Gateway ${v.id === 900 ? `10.${n}.255.1` : `10.${n}.${v.third}.1`}`).join('\n');
  net.area(`VLAN-Plan ${s.city}`, 'gray', x0 + 30, planY, width - 60, 260, { kind: 'note', note: `${plan}\n\nPortfarben im Rack = VLAN, Türkis = Trunk, Rot = WAN. Redundanz: Po = Port-Channel (LACP), «Reserve» = von Rapid Spanning Tree gesperrt (Alternate).${n === 1 ? ' web.zuerich: Load Balancer 10.1.10.20 vor Web ZH 1 und 2.' : ''}` });
  return { edge, modem };
}

/**
 * Büro Luzern: was Mitarbeitende im Alltag nutzen. Mobilfunk-Modem, Firewall mit Zonen (WAN, LAN)
 * und IPsec zu allen Rechenzentren, Layer-3-Switch mit VLANs und DHCP, PoE-Switch für Telefone,
 * Kamera und Access Point, WLAN für Notebooks, Telefone an der Telefonanlage in Zürich.
 */
function buildOffice(net: Net) {
  const { n, short, city } = OFFICE;
  const x0 = OFFICE.x;
  const y0 = -200;
  const modem = `Modem ${short}`;
  const fw = `Firewall ${short}`;
  const core = `Core ${short}`;
  const access = `PoE-Switch ${short}`;
  let y = 0;
  const place = () => (y += 10);
  net.add('modem', modem, x0, place(), { modem: 'mobile' });
  net.add('firewall', fw, x0, place());
  net.add('l3switch', core, x0, place(), { ports: 8, sfpSlots: 0 }, OFFICE_VLANS);
  net.add('switch', access, x0, place(), { ports: 16, sfpSlots: 0 }, OFFICE_VLANS);
  net.t = u(setStpPriority(net.t, net.id(core), 4096));

  // Firewall: eth0 WAN über das Modem, eth1 LAN zum Core. NAT ins Internet, Tunnel zu allen Rechenzentren.
  net.link(fw, modem, { color: UPLINK, descA: `WAN über ${modem}`, descB: `LAN ${fw}` });
  const transit = net.link(core, fw, { color: COLOR[900], descA: `Transit ${fw} (VLAN 900)`, descB: `LAN ${core}` });
  net.t = u(setPortVlan(net.t, net.id(core), transit.pa, 900));
  net.t = u(setInterfaceAddress(net.t, net.id(fw), 0, wanIp(n), '255.255.255.252'));
  net.t = u(setInterfaceAddress(net.t, net.id(fw), 1, `10.${n}.255.1`, '255.255.255.252'));
  net.t = u(setInterfaceNat(net.t, net.id(fw), 0, true));
  net.t = u(addStaticRoute(net.t, net.id(fw), { network: '0.0.0.0', mask: '0.0.0.0', gateway: providerIp(n) }));
  net.t = u(addStaticRoute(net.t, net.id(fw), { network: `10.${n}.0.0`, mask: '255.255.0.0', gateway: `10.${n}.255.2` }));
  for (const other of PEERS.filter((o) => o.n !== n)) {
    net.t = u(addVpnTunnel(net.t, net.id(fw), { name: `${city} – ${other.city}`, peer: wanIp(other.n), local: `10.${n}.0.0/16`, remote: `10.${other.n}.0.0/16`, key: PSK }));
  }
  // Zonen: Vom LAN darf alles hinaus; von aussen nur, was entschlüsselt aus den Tunneln zu den
  // Rechenzentren kommt (Eingang «VPN-Tunnel», z.B. die Telefonanlage, die ein Telefon anruft).
  // Alles andere von aussen sperrt die Firewall.
  net.t = u(
    setFirewall(net.t, net.id(fw), {
      rules: [
        { action: 'allow', protocol: 'any', src: '10.0.0.0/8', dst: `10.${n}.0.0/16`, iface: TUNNEL_IFACE },
        { action: 'allow', protocol: 'any', src: 'any', dst: 'any', iface: 1 },
      ],
      defaultAction: 'deny',
    }),
  );
  net.t = u(setSyslog(net.t, net.id(fw), SYSLOG));
  net.t = u(setQos(net.t, net.id(fw), { trust: true }));

  // Core: SVIs, Standardroute zur Firewall, DHCP für Büro, Telefone und WLAN.
  for (const v of OFFICE_VLANS) {
    const ip = v.id === 900 ? `10.${n}.255.2` : `10.${n}.${v.third}.1`;
    net.t = u(setSvi(net.t, net.id(core), v.id, ip, v.id === 900 ? '255.255.255.252' : '255.255.255.0'));
    if (v.id !== 900) net.t = u(setDhcpPool(net.t, net.id(core), v.name, { name: v.name, network: `10.${n}.${v.third}.0`, mask: '255.255.255.0', gateway: `10.${n}.${v.third}.1`, dns: DNS, leaseTime: 86_400 }));
  }
  net.t = u(addStaticRoute(net.t, net.id(core), { network: '0.0.0.0', mask: '0.0.0.0', gateway: `10.${n}.255.1` }));
  net.t = u(setQos(net.t, net.id(core), { trust: true }));
  net.trunk(core, access);
  // PoE nach IEEE 802.3at (PoE+), 120 W für Telefone, Kamera und Access Point.
  net.t = u(setPoe(net.t, net.id(access), { standard: 'at', budget: 120 }));

  // Endgeräte: auf der Fläche unter dem Netzwerkschrank, nach Arbeitsplatz gruppiert.
  const ex = (i: number) => x0 + 400 + i * 170;
  const ey = y0 + 380;
  const endpoint = (type: DeviceType, name: string, x: number, yy: number, vlan: number, opts: DeviceOptions = {}) => {
    net.add(type, name, x, yy, opts);
    const { pa } = net.link(access, name, { color: COLOR[vlan], descA: `${name} (VLAN ${vlan})`, descB: `Uplink ${access}` });
    net.t = u(setPortVlan(net.t, net.id(access), pa, vlan));
    if (type !== 'accesspoint') net.t = u(configureHost(net.t, net.id(name), { ip: '', mask: '', dhcp: true }));
  };
  endpoint('pc', 'PC Anna', ex(0), ey, 40);
  endpoint('ipphone', 'Telefon 401', ex(0), ey + 130, 50);
  endpoint('pc', 'PC Ben', ex(1), ey, 40);
  endpoint('ipphone', 'Telefon 402', ex(1), ey + 130, 50);
  endpoint('camera', 'Kamera Eingang', ex(2), ey, 40);
  endpoint('accesspoint', 'AP Büro', ex(3), ey, 60);
  // Telefone: Nebenstellen 401 und 402 an der Telefonanlage in Zürich, Sprache mit DSCP EF markiert.
  net.t = u(setVoip(net.t, net.id('Telefon 401'), { number: '401', server: PBX }));
  net.t = u(setVoip(net.t, net.id('Telefon 402'), { number: '402', server: PBX }));
  // WLAN: WPA2, 5 GHz; die Notebooks verbinden sich drahtlos und holen ihre Adresse per DHCP im VLAN 60.
  net.t = u(setWlan(net.t, net.id('AP Büro'), { ssid: 'Buero-Luzern', password: 'Funk-Luzern-2026', band: '5', channel: 36 }));
  for (const [i, name] of ['Notebook Sitzung', 'Notebook Gast'].entries()) {
    net.add('notebook', name, ex(3) + (i === 0 ? -60 : 80), ey + 150);
    net.t = u(setWifiClient(net.t, net.id(name), { ssid: 'Buero-Luzern', password: 'Funk-Luzern-2026' }));
    net.t = u(connect(net.t, net.id(name), net.id('AP Büro'), 'wireless', { a: 0, b: i + 1 })).topology;
    net.t = u(configureHost(net.t, net.id(name), { ip: '', mask: '', dhcp: true }));
  }
  // E-Mail: Anna und Ben haben ein Postfach auf dem Mailserver in Bern.
  for (const user of ['anna', 'ben']) {
    net.t = u(setMailAccount(net.t, net.id(`PC ${user[0]!.toUpperCase()}${user.slice(1)}`), { address: `${user}@${MAIL_DOMAIN}`, password: MAIL_PASSWORD, smtpServer: `mail.${MAIL_DOMAIN}`, incomingServer: `mail.${MAIL_DOMAIN}`, protocol: 'imap' }));
  }

  net.rack(`Netzwerkschrank ${short}`, 'red', x0 + 30, y0 + 60, [modem, fw, core, access], 'Mobilfunk-Modem, Firewall, Layer-3-Switch, PoE-Switch');
  net.area(`Büro ${city}`, 'orange', x0, y0 - 120, 1100, 940, {
    network: `10.${n}.0.0/16`,
    note: `Büro mit Firewall statt Router: Vom LAN darf alles hinaus, von aussen nur die Rechenzentren über IPsec. Anschluss: Mobilfunk, WAN ${wanIp(n)}/30.`,
  });
  const plan = OFFICE_VLANS.map((v) => `- **VLAN ${v.id} ${v.name}:** ${v.id === 900 ? `10.${n}.255.0/30` : `10.${n}.${v.third}.0/24, DHCP am Core`}`).join('\n');
  net.area(`VLAN-Plan ${city}`, 'gray', x0 + 360, y0 + 60, 710, 240, {
    kind: 'note',
    note: `${plan}\n\nTelefone 401/402 an der Telefonanlage Zürich (${PBX}), Sprache priorisiert (DSCP EF, QoS). PoE+ für Telefone, Kamera und Access Point. WLAN «Buero-Luzern» (WPA2, 5 GHz).`,
  });
}

export function buildShowcase(): Topology {
  const net = new Net();
  net.t = u(setProjectTitle(net.t, 'Firmenverbund: Rechenzentren und Büro'));
  for (const v of [...VLANS, ...OFFICE_VLANS.filter((o) => !VLANS.some((x) => x.id === o.id))]) net.t = u(setVlanDef(net.t, { id: v.id, name: v.name, color: v.color }));
  net.add('internet', 'Provider', -100, -720, { ports: 5 });
  PEERS.forEach((s, i) => {
    net.t = u(setInterfaceAddress(net.t, net.id('Provider'), i, providerIp(s.n), '255.255.255.252'));
  });
  for (const s of SITES) {
    const { modem } = buildSite(net, s);
    net.link(modem, 'Provider', { medium: s.modem === 'fiber' ? 'fiber' : s.modem === 'cable' ? 'coax' : 'dsl', color: UPLINK, descA: `Zugang ${s.city}`, descB: `Kunde RZ ${s.city}` });
  }
  buildOffice(net);
  net.link(`Modem ${OFFICE.short}`, 'Provider', { medium: 'cellular', color: UPLINK, descA: `Zugang ${OFFICE.city}`, descB: `Kunde Büro ${OFFICE.city}` });
  // Zentrale DNS-Zone in Zürich: Namen aller Standorte.
  const dns = net.id('DNS ZH');
  net.t = u(setDnsServerEnabled(net.t, dns, true));
  for (const [name, ip] of [
    ['web.zuerich.rz.example', '10.1.10.20'],
    ['monitoring.zuerich.rz.example', '10.1.99.10'],
    ['web.bern.rz.example', '10.2.10.20'],
    ['app.bern.rz.example', '10.2.10.30'],
    ['web.basel.rz.example', '10.3.10.20'],
    ['mail.rz.example', '10.2.10.25'],
    ['telefon.rz.example', PBX],
  ] as const) {
    net.t = u(addDnsRecord(net.t, dns, { name, type: 'A', value: ip, ttl: 3600 }));
  }
  net.area('Provider (Internet)', 'yellow', -560, -900, 920, 300, { public: true, note: 'Öffentliche Transitnetze 203.0.113.0/24 (RFC 5737), je Standort ein /30. Zwischen allen Standorten laufen IPsec-Tunnel (Vollvermaschung).' });
  net.area('Über dieses Netz', 'gray', -1660, -960, 1000, 420, {
    kind: 'note',
    note: [
      '**Schaufenster leyoNET:** ein Firmenverbund mit drei Rechenzentren und einem Büro.',
      '',
      '**Standorte**',
      '- **RZ Zürich:** dreistufig (Core, Distribution, Access), Glasfaser',
      '- **RZ Bern:** Core/Distribution zusammen, Kabelmodem (DOCSIS)',
      '- **RZ Basel:** Collapsed Core, VDSL',
      '- **Büro Luzern:** Firewall, PoE-Switch, Telefone, Kamera, WLAN, Mobilfunk',
      '',
      '**Dienste:** DNS, Telefonanlage (SIP) und Syslog in Zürich, Load Balancer vor zwei Webservern in Zürich, Mailserver in Bern, DHCP im Büro.',
      '',
      '**Redundanz und Sicherheit:** Port-Channel (LACP), Rapid Spanning Tree, IPsec zwischen allen Standorten, NAT, Firewall-Zonen, QoS für Sprache.',
      '',
      'In der Simulation laufen Ping, Anrufe, Webseiten, DNS und E-Mail über die Tunnel. Racks mit Frontplatten: Ansicht → Rack-Ansicht (Taste R).',
    ].join('\n'),
  });
  return net.t;
}
