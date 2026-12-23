/**
 * Musterlösungen zu allen Katalog-Übungen: vom Katalogtest geprüft (jede Übung ist lösbar)
 * und von den Arbeitsblättern genutzt (Konfiguration in der Musterlösung). Nicht Teil der App.
 */
import {
  Simulation,
  addDevice,
  addDnsRecord,
  setWlcConfig,
  setApMode,
  setPoe,
  setPowerSource,
  setQos,
  addStaticNat,
  addVpnTunnel,
  setFirewall,
  addPortForward,
  setDefaultGateway,
  addStaticRoute,
  setBgp,
  setEncapsulation,
  setOspf,
  setPortSerial,
  setRip,
  setRoutingMode,
  setInterfaceIpv6,
  setDsLite,
  setVerbund,
  applyVerbundAddresses,
  setAftr,
  setInterfaceShutdown,
  setStp,
  setStpMode,
  setVrrpGroup,
  setOspfCost,
  setLoadBalancer,
  setVlanDef,
  type PacketLogEntry,
  configureHost,
  connect,
  evaluateTasks,
  getDevice,
  insertSfpModule,
  parseProject,
  serializeProject,
  setDhcpPool,
  setDhcpServer,
  setFlowExport,
  setDnsEncrypted,
  setFileShare,
  setReverseProxy,
  setCertAuthority,
  issueCertificate,
  setCaTrust,
  setLldp,
  setMonitorSource,
  setMonitorDestination,
  setSlaProbe,
  cablesOf,
  setCableLoss,
  otherEnd,
  setHostService,
  setTelemetry,
  setMgmtApi,
  setInterfaceAddress,
  setInterfaceNat,
  setInterfaceRelay,
  setPortTrunk,
  setPortVlan,
  setSubinterface,
  setSvi,
  setWifiClient,
  setWlan,
  setBluetooth,
  setBle,
  pairBluetooth,
  setSipServer,
  setVoip,
  setInterfaceCount,
  type Result,
  type Topology,
  type VerbundSite,
  verbundAddresses,
} from '../core';
import { CATALOG } from './catalog';
import { CASE_1, CASE_2, firstOf, lastOf, routerOf, type CaseStudy } from './catalogM129Cases';
import { LAB_ANSWERS, solveLab2, solveLab4, solveLab5, solveOspf, solveRip, solveRouting1Saved, solveRouting2, solveRouting3, solveSub1, solveSub2, solveSub3 } from './catalogM129';
import { ADVANCED_ANSWERS, solveDatacenter, solveGuest, solveLoopback, solveRouterAcl, solveVrf } from './catalogAdvanced';
import { LINKS_ANSWERS, solveLacpUplink, solveVxlan } from './catalogLinks';
import { M145_ANSWERS, solveFaults, solveLag, solveMgmt, solveUe02, solveUe03, solveUe04, solveUe06, solveUe07, solveUe07b, solveUe08, solveUe09, solveUe10, solveUe11 } from './catalogM145';
import { readdressUe03, solveHolzer, solveUe03a1, solveUe04a1, solveUe04a2, solveUe05, solveWatch1, solveWatch2 } from './catalogM117';
import { SECURITY_ANSWERS, SECURITY_SOLUTIONS } from './catalogSecurity';
import { IPV6_GK_SOLUTIONS } from './catalogIpv6';
import { WLAN_GK_SOLUTIONS } from './catalogWlan';
import { IPV4_GK_SOLUTIONS } from './catalogIpv4';
import { ELEKTRONIK_GK_SOLUTIONS } from './catalogElektronik';
import { TELEPHONY_ANSWERS, TELEPHONY_SOLUTIONS } from './catalogTelephony';
import { verbundFaultSite } from './catalogVerbundFaults';


function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
}

const byName = (t: Topology, name: string) => t.devices.find((d) => d.name === name)!.id;

/** Antworten auf Fragen (Ziel «answer») in den Musterlösungen. */
export const ANSWERS: Record<string, Record<string, string>> = { ...LAB_ANSWERS, ...M145_ANSWERS, ...ADVANCED_ANSWERS, ...LINKS_ANSWERS, ...SECURITY_ANSWERS, ...TELEPHONY_ANSWERS, 'm129-routing-a3': { 'ziel-5': '0.0.0.0/0', 'ziel-6': '192.168.2.2' } };

/** Musterlösungen: Jede Aufgabe muss lösbar sein. */
/**
 * Fallbeispiele M129: vier Router anlegen und verkabeln, Adressen nach VLSM, Notebooks first/last,
 * Routing statisch, in Sternform oder als Kette.
 */
function solveCase(c: CaseStudy): (t: Topology) => Topology {
  return (t) => {
    const id = (n: string) => byName(t, n);
    const prefixMask = (p: number) => ['255.255.255.252', '255.255.255.248', '255.255.255.240', '255.255.255.224', '255.255.255.192', '255.255.255.128', '255.255.255.0', '255.255.254.0', '255.255.252.0'][30 - p]!;
    const site = (n: string) => c.sites.find((s) => s.name === n)!;
    const ports = new Map<string, number>();
    const nextPort = (router: string) => {
      const p = ports.get(router) ?? 0;
      ports.set(router, p + 1);
      return p;
    };
    c.sites.forEach((s, i) => {
      t = unwrap(addDevice(t, 'router', routerOf(s.name), { x: -800 + i * 580, y: -60 })).topology;
      const count = 1 + c.transits.filter((tr) => tr.a === s.name || tr.b === s.name).length + (s.name === c.edge ? 1 : 0);
      if (count > 2) t = unwrap(setInterfaceCount(t, id(routerOf(s.name)), count));
    });
    const cable = (router: string, other: string, ip: string, prefix: number) => {
      const p = nextPort(router);
      t = unwrap(connect(t, id(router), id(other), 'tp', { a: p })).topology;
      t = unwrap(setInterfaceAddress(t, id(router), p, ip, String(prefix)));
    };
    for (const s of c.sites) {
      cable(routerOf(s.name), `Switch ${s.name}`, s.gateway, s.prefix);
      t = unwrap(configureHost(t, id(firstOf(s.name)), { ip: s.first, mask: String(s.prefix), gateway: s.gateway }));
      t = unwrap(configureHost(t, id(lastOf(s.name)), { ip: s.last, mask: String(s.prefix), gateway: s.gateway }));
    }
    for (const tr of c.transits) {
      const pa = nextPort(routerOf(tr.a));
      const pb = nextPort(routerOf(tr.b));
      t = unwrap(connect(t, id(routerOf(tr.a)), id(routerOf(tr.b)), 'tp', { a: pa, b: pb })).topology;
      t = unwrap(setInterfaceAddress(t, id(routerOf(tr.a)), pa, tr.ipA, '30'));
      t = unwrap(setInterfaceAddress(t, id(routerOf(tr.b)), pb, tr.ipB, '30'));
    }
    const provider = c.wan.replace(/\d+$/, (n) => String(Number(n) - 1));
    cable(routerOf(c.edge), 'Provider', c.wan, 30);
    const edge = id(routerOf(c.edge));
    t = unwrap(addStaticRoute(t, edge, { network: '0.0.0.0', mask: '0.0.0.0', gateway: provider }));
    // Private Adressen gelangen nicht ins Internet: NAT am WAN des Edge-Routers.
    t = unwrap(setInterfaceNat(t, edge, ports.get(routerOf(c.edge))! - 1, true));
    // Statische Routen: Jeder Router schickt alles Unbekannte Richtung Edge (Standardroute) und
    // kennt die Netze, die von ihm aus gesehen weiter draussen liegen.
    const order = c.shape === 'chain' ? c.sites.map((s) => s.name) : [c.edge];
    if (c.shape === 'chain') {
      c.transits.forEach((tr, k) => {
        // Router k+1 (tr.b): Standardroute zum vorherigen Router.
        t = unwrap(addStaticRoute(t, id(routerOf(tr.b)), { network: '0.0.0.0', mask: '0.0.0.0', gateway: tr.ipA }));
        // Alle Router bis k kennen die Netze hinter tr.b über die Kette.
        for (let r = 0; r <= k; r++) {
          const via = c.transits[r]!.ipB;
          const router = id(routerOf(order[r]!));
          const behind = c.sites.slice(k + 1, k + 2);
          for (const b of behind) t = unwrap(addStaticRoute(t, router, { network: b.net, mask: prefixMask(b.prefix), gateway: via }));
          // Transitnetze weiter draussen (für Pings auf Router-Adressen).
          const next = c.transits[k + 1];
          if (next) t = unwrap(addStaticRoute(t, router, { network: next.net, mask: '255.255.255.252', gateway: via }));
        }
      });
    } else {
      // Sternform: Aussenstandorte schicken alles zum Edge, der Edge kennt jedes Standortnetz.
      for (const tr of c.transits) {
        const branch = tr.a === c.edge ? tr.b : tr.a;
        const branchIp = tr.a === c.edge ? tr.ipB : tr.ipA;
        const edgeIp = tr.a === c.edge ? tr.ipA : tr.ipB;
        const b = site(branch);
        t = unwrap(addStaticRoute(t, id(routerOf(branch)), { network: '0.0.0.0', mask: '0.0.0.0', gateway: edgeIp }));
        t = unwrap(addStaticRoute(t, edge, { network: b.net, mask: prefixMask(b.prefix), gateway: branchIp }));
      }
    }
    return t;
  };
}

export const SOLUTIONS: Record<string, (t: Topology) => Topology> = {
  ...SECURITY_SOLUTIONS,
  ...IPV6_GK_SOLUTIONS,
  ...WLAN_GK_SOLUTIONS,
  ...IPV4_GK_SOLUTIONS,
  ...ELEKTRONIK_GK_SOLUTIONS,
  ...TELEPHONY_SOLUTIONS,
  'm117-ue03-a1': solveUe03a1,
  'm117-ue03-a2': (t) => readdressUe03(t, '24', ['PC03', 'PC05', 'PC06']),
  'm117-ue03-a3': (t) => readdressUe03(t, '25'),
  'm117-ue03-a4': (t) => readdressUe03(t, '26'),
  'm117-ue04-a1': solveUe04a1,
  'm117-ue04-a2': solveUe04a2,
  'm117-ue05': solveUe05,
  'm117-m07a': solveWatch1,
  'm117-m07b': solveWatch2,
  'm117-m07c': () => solveHolzer(),
  'm129-sub-a1': solveSub1,
  'm129-sub-a2': solveSub2,
  'm129-sub-a3': solveSub3,
  'm129-routing-a1': solveRouting1Saved,
  'm129-case-a1': solveCase(CASE_1),
  'm129-case-a2': solveCase(CASE_2),
  'm129-dyn-a1': solveRip,
  'm129-dyn-a2': solveOspf,
  'm129-routing-a2': solveRouting2,
  'm129-routing-a3': solveRouting3,
  'm129-lab-a1': (t) => t,
  'm129-lab-a2': solveLab2,
  'm129-lab-a3': (t) => t,
  'm129-lab-a4': solveLab4,
  'm129-lab-a5': solveLab5,
  'loopback-ospf': solveLoopback,
  'acl-guest': solveGuest,
  'acl-router': solveRouterAcl,
  'vrf-customers': solveVrf,
  datacenter: solveDatacenter,
  'm145-ue02': solveUe02,
  'm145-ue03': solveUe03,
  'm145-ue04': solveUe04,
  'm145-ue05': (t) => t,
  'm145-ue06': solveUe06,
  'm145-ue07': solveUe07,
  'm145-ue07b': solveUe07b,
  'm145-ue08': solveUe08,
  'm145-ue09': solveUe09,
  'm145-ue10': solveUe10,
  'm145-ue11': solveUe11,
  'm145-x1': solveFaults,
  'm145-x2': solveMgmt,
  'm145-x3': solveLag,
  'sniff-arp': (t) => t,
  'budget-office': (t) => {
    const added = unwrap(addDevice(t, 'switch', 'Switch', { x: 0, y: 0 }, { ports: 8, sfpSlots: 0 }));
    t = added.topology;
    for (const n of ['PC 1', 'PC 2', 'PC 3', 'PC 4']) t = unwrap(connect(t, byName(t, n), added.id)).topology;
    return t;
  },
  'server-group': (t) => {
    t = unwrap(connect(t, byName(t, 'Schulzimmer'), byName(t, 'Switch'))).topology;
    return unwrap(setDhcpServer(t, byName(t, 'Server'), { start: '192.168.10.100', end: '192.168.10.199', leaseTime: 3600 }));
  },
  'vlan-colors': (t) => {
    t = unwrap(setVlanDef(t, { id: 10, name: 'Büro', color: 'blue' }));
    return unwrap(setVlanDef(t, { id: 20, name: 'Labor', color: 'orange' }));
  },
  'rstp-fast': (t) => {
    for (const n of ['Switch A', 'Switch B', 'Switch C']) t = unwrap(setStpMode(t, byName(t, n), 'rstp'));
    return t;
  },
  'vrrp-gateway': (t) => {
    t = unwrap(setVrrpGroup(t, byName(t, 'R1'), { iface: 0, vrid: 1, ip: '192.168.1.1', priority: 110, track: { iface: 1, decrement: 20 } }));
    t = unwrap(setVrrpGroup(t, byName(t, 'R2'), { iface: 0, vrid: 1, ip: '192.168.1.1' }));
    for (const [pc, ip] of [['PC 1', '192.168.1.10'], ['PC 2', '192.168.1.11']] as const) t = unwrap(configureHost(t, byName(t, pc), { ip, mask: '255.255.255.0', gateway: '192.168.1.1' }));
    return t;
  },
  'lacp-uplink': solveLacpUplink,
  'vxlan-sites': solveVxlan,
  'ecmp-ospf': (t) => unwrap(setOspfCost(t, byName(t, 'R1'), 2, null)),
  'lb-webfarm': (t) => unwrap(setLoadBalancer(t, byName(t, 'Load Balancer'), { port: 80, method: 'roundRobin', backends: [{ ip: '192.168.1.81' }, { ip: '192.168.1.82' }] })),
  'stp-loop': (t) => {
    for (const n of ['Switch A', 'Switch B', 'Switch C']) t = unwrap(setStp(t, byName(t, n), true));
    return t;
  },
  'internet-nat': (t) => {
    const r = byName(t, 'Heimrouter');
    t = unwrap(setInterfaceNat(t, r, 1, true));
    return unwrap(addStaticRoute(t, r, { network: '0.0.0.0', mask: '0.0.0.0', gateway: '203.0.113.1' }));
  },
  'modem-vdsl': (t) => unwrap(connect(t, byName(t, 'Modem'), byName(t, 'Provider'), 'dsl')).topology,
  'serial-wan': (t) => {
    const zh = byName(t, 'R Zürich');
    const be = byName(t, 'R Bern');
    for (const [r, ip] of [[zh, '10.0.0.1'], [be, '10.0.0.2']] as const) {
      t = unwrap(setPortSerial(t, r, 1, true));
      t = unwrap(setEncapsulation(t, r, 1, 'ppp'));
      t = unwrap(setInterfaceAddress(t, r, 1, ip, '30'));
    }
    t = unwrap(connect(t, zh, be, 'serial')).topology;
    t = unwrap(addStaticRoute(t, zh, { network: '10.2.0.0', mask: '255.255.255.0', gateway: '10.0.0.2' }));
    return unwrap(addStaticRoute(t, be, { network: '10.1.0.0', mask: '255.255.255.0', gateway: '10.0.0.1' }));
  },
  'ospf-triangle': (t) => {
    for (const n of ['R1', 'R2', 'R3']) t = unwrap(setOspf(t, byName(t, n), { networks: [{ network: '0.0.0.0', mask: '0.0.0.0', area: 0 }] }));
    return t;
  },
  'port-shutdown': (t) => {
    const gast = byName(t, 'Gast');
    const cable = t.cables.find((c) => c.a.device === gast || c.b.device === gast)!;
    const end = cable.a.device === gast ? cable.b : cable.a;
    return unwrap(setInterfaceShutdown(t, end.device, end.iface, true));
  },
  'subnetting-vlsm': (t) => {
    const r = byName(t, 'Router');
    const plan = [
      ['Verwaltung', '192.168.10.1', '192.168.10.10', '25'],
      ['Labor', '192.168.10.129', '192.168.10.130', '26'],
      ['Gäste', '192.168.10.193', '192.168.10.194', '27'],
    ] as const;
    for (const [name, gw, ip, prefix] of plan) {
      const pc = byName(t, name);
      const cable = t.cables.find((c) => c.a.device === pc || c.b.device === pc)!;
      const port = cable.a.device === r ? cable.a.iface : cable.b.iface;
      t = unwrap(setInterfaceAddress(t, r, port, gw, prefix));
      t = unwrap(configureHost(t, pc, { ip, mask: prefix, gateway: gw }));
    }
    return t;
  },
  'fiber-ont': (t) => unwrap(connect(t, byName(t, 'ONT'), byName(t, 'Provider'), 'fiber')).topology,
  'rip-chain': (t) => {
    for (const n of ['R1', 'R2', 'R3']) t = unwrap(setRip(t, byName(t, n), { networks: [{ network: '0.0.0.0', mask: '0.0.0.0' }] }));
    return t;
  },
  'duplicate-ip': (t) => unwrap(configureHost(t, byName(t, 'Notebook'), { ip: '10.0.0.3', mask: '24' })),
  'auto-routing': (t) => {
    for (const name of ['Router 1', 'Router 2', 'Router 3']) t = unwrap(setRoutingMode(t, byName(t, name), 'auto'));
    return t;
  },
  'ipv6-router': (t) => {
    t = unwrap(setInterfaceIpv6(t, byName(t, 'Router'), 0, '2001:db8:1::1/64'));
    return unwrap(setInterfaceIpv6(t, byName(t, 'Router'), 1, '2001:db8:2::1/64'));
  },
  'ds-lite': (t) => {
    t = unwrap(setDsLite(t, byName(t, 'Internet-Box'), '2001:db8:ffff::1'));
    return unwrap(setAftr(t, byName(t, 'Provider'), true));
  },
  'static-routes': (t) => {
    t = unwrap(addStaticRoute(t, byName(t, 'Router 1'), { network: '192.168.20.0', mask: '24', gateway: '10.0.0.2' }));
    return unwrap(addStaticRoute(t, byName(t, 'Router 2'), { network: '192.168.10.0', mask: '24', gateway: '10.0.0.1' }));
  },
  'cpe-home': (t) => {
    t = unwrap(setInterfaceAddress(t, byName(t, 'Internet-Box'), 0, '203.0.113.2', '30'));
    return unwrap(setDefaultGateway(t, byName(t, 'Internet-Box'), '203.0.113.1'));
  },
  // Verbund: Musterlösung für Platz 1 (Adressen hängen vom Platz ab).
  'verbund-anschluss': (t) => {
    const r = byName(t, 'Standort-Router');
    t = unwrap(setVerbund(t, r, 1));
    return unwrap(applyVerbundAddresses(t, r, 1));
  },
  'verbund-webserver': (t) => {
    const r = byName(t, 'Standort-Router');
    t = unwrap(applyVerbundAddresses(t, r, 1));
    return unwrap(addPortForward(t, r, { protocol: 'tcp', port: 80, to: '192.168.50.80', toPort: 80 }));
  },
  'verbund-dhcp-dns': (t) => {
    const r = byName(t, 'Standort-Router');
    t = unwrap(setVerbund(t, r, 1));
    t = unwrap(applyVerbundAddresses(t, r, 1));
    return unwrap(setDhcpPool(t, r, 'LAN', { name: 'LAN', network: '192.168.50.0', mask: '255.255.255.0', gateway: '192.168.50.1', dns: '198.51.100.10' }));
  },
  'verbund-nachbar-web': (t) => {
    const r = byName(t, 'Standort-Router');
    t = unwrap(applyVerbundAddresses(t, r, 1));
    return unwrap(addPortForward(t, r, { protocol: 'tcp', port: 80, to: '192.168.50.80', toPort: 80 }));
  },
  'verbund-vpn': (t) => vpnSite(t, 1, 2),
  // Musterlösung: der Standort ohne eingebaute Fehler (Platz 1 wie im Test).
  'verbund-fehlersuche': () => verbundFaultSite(1),
  'port-forward': (t) => unwrap(addPortForward(t, byName(t, 'Heimrouter'), { protocol: 'tcp', port: 8080, to: '192.168.1.20', toPort: 80 })),
  'snat-mail': (t) => unwrap(addStaticNat(t, byName(t, 'Firmenrouter'), { inside: '192.168.0.25', outside: '203.0.113.5', kind: 'snat' })),
  'firewall-dmz': (t) =>
    unwrap(
      setFirewall(t, byName(t, 'Firewall'), {
        defaultAction: 'deny',
        rules: [
          { action: 'allow', protocol: 'tcp', src: 'any', dst: '203.0.113.80', port: 80 },
          { action: 'allow', protocol: 'any', src: '192.168.1.0/24', dst: 'any' },
        ],
      }),
    ),
  'vpn-sites': (t) => {
    t = unwrap(addVpnTunnel(t, byName(t, 'Router Zürich'), { name: 'Bern', peer: '203.0.113.1', local: '192.168.1.0/24', remote: '192.168.2.0/24', key: 'Schulnetz' }));
    return unwrap(addVpnTunnel(t, byName(t, 'Router Bern'), { name: 'Zürich', peer: '198.51.100.1', local: '192.168.2.0/24', remote: '192.168.1.0/24', key: 'Schulnetz' }));
  },
  'dnat-web': (t) => unwrap(addStaticNat(t, byName(t, 'Firmenrouter'), { inside: '192.168.0.80', outside: '203.0.113.6', kind: 'dnat' })),
  'static-nat-dmz': (t) => unwrap(addStaticNat(t, byName(t, 'Firmenrouter'), { inside: '192.168.0.80', outside: '203.0.113.5' })),
  'bgp-two-as': (t) => {
    t = unwrap(setBgp(t, byName(t, 'R Firma'), { asn: 65001, neighbors: [{ ip: '172.16.12.2', remoteAs: 65002 }], networks: [{ network: '10.1.0.0', mask: '255.255.0.0' }] }));
    return unwrap(setBgp(t, byName(t, 'R Provider'), { asn: 65002, neighbors: [{ ip: '172.16.12.1', remoteAs: 65001 }], networks: [{ network: '10.2.0.0', mask: '255.255.0.0' }] }));
  },
  'two-pcs': (t) => {
    t = unwrap(connect(t, byName(t, 'PC 1'), byName(t, 'PC 2'))).topology;
    t = unwrap(configureHost(t, byName(t, 'PC 1'), { ip: '192.168.1.1', mask: '24' }));
    return unwrap(configureHost(t, byName(t, 'PC 2'), { ip: '192.168.1.2', mask: '24' }));
  },
  'switch-lan': (t) => {
    for (const [n, ip] of [['PC 1', '10.0.0.1'], ['PC 2', '10.0.0.2'], ['Notebook', '10.0.0.3']] as const) {
      t = unwrap(connect(t, byName(t, n), byName(t, 'Switch'))).topology;
      t = unwrap(configureHost(t, byName(t, n), { ip, mask: '24' }));
    }
    return t;
  },
  'two-subnets': (t) => {
    t = unwrap(connect(t, byName(t, 'PC 1'), byName(t, 'Router'))).topology;
    t = unwrap(connect(t, byName(t, 'Router'), byName(t, 'PC 2'))).topology;
    t = unwrap(setInterfaceAddress(t, byName(t, 'Router'), 0, '192.168.1.1', '24'));
    t = unwrap(setInterfaceAddress(t, byName(t, 'Router'), 1, '192.168.2.1', '24'));
    t = unwrap(configureHost(t, byName(t, 'PC 1'), { ip: '192.168.1.10', mask: '24', gateway: '192.168.1.1' }));
    return unwrap(configureHost(t, byName(t, 'PC 2'), { ip: '192.168.2.10', mask: '24', gateway: '192.168.2.1' }));
  },
  'flow-export': (t) => unwrap(setFlowExport(t, byName(t, 'Router'), { collector: '192.168.10.30', protocol: 'ipfix', idleTimeout: 5 })),
  'metrics-exporter': (t) => unwrap(setHostService(t, byName(t, 'Server'), 'metricsExporter', true)),
  'file-share': (t) => unwrap(setFileShare(t, byName(t, 'NAS'), { smb: true, shares: [{ name: 'projekte', files: ['konzept.txt', 'plan.pdf'] }] })),
  'secure-dns': (t) => unwrap(setDnsEncrypted(t, byName(t, 'DNS'), 'doh', true)),
  'reverse-proxy': (t) => unwrap(setReverseProxy(t, byName(t, 'Proxy'), { rules: [{ host: 'shop.schule.example', backend: '192.168.10.101' }] })),
  certificate: (t) => {
    const ca = byName(t, 'CA');
    return unwrap(issueCertificate(unwrap(setCertAuthority(t, ca, true)), ca, 'www.schule.example', 365));
  },
  https: (t) => {
    const ca = byName(t, 'CA');
    // Zertifikat für den Webserver ausstellen und dort installieren, dann der CA auf PC 1 vertrauen.
    const issued = unwrap(issueCertificate(t, ca, 'www.schule.example', 365, byName(t, 'Webserver')));
    return unwrap(setCaTrust(issued, byName(issued, 'PC 1'), 'CA Root CA', true));
  },
  'https-proxy': (t) => {
    const ca = byName(t, 'CA');
    // Zertifikat für den Proxy-Namen ausstellen und auf dem Proxy installieren, dann der CA vertrauen.
    const issued = unwrap(issueCertificate(t, ca, 'shop.schule.example', 365, byName(t, 'Proxy')));
    return unwrap(setCaTrust(issued, byName(issued, 'PC 1'), 'CA Root CA', true));
  },
  'lldp-map': (t) => ['SW Büro', 'SW Kern', 'Router'].reduce((acc, n) => unwrap(setLldp(acc, byName(acc, n), true)), t),
  'nms-map': (t) => ['Server', 'Switch', 'Router', 'Notebook', 'Access Point'].reduce((acc, n) => unwrap(setLldp(acc, byName(acc, n), true)), t),
  'span-mirror': (t) => {
    const sw = byName(t, 'SW');
    const swPort = (name: string) => {
      const target = byName(t, name);
      const cable = cablesOf(t, sw).find((c) => otherEnd(c, sw).device === target)!;
      return otherEnd(cable, target).iface;
    };
    let out = unwrap(setMonitorSource(t, sw, 1, swPort('PC 1'), 'both'));
    out = unwrap(setMonitorDestination(out, sw, 1, swPort('Analyse')));
    return out;
  },
  'sla-ping': (t) => unwrap(setSlaProbe(t, byName(t, 'Router'), { id: 1, target: '192.168.10.30', interval: 5 })),
  'telemetry-stream': (t) => unwrap(setTelemetry(t, byName(t, 'Router'), { collector: '192.168.10.30', interval: 5 })),
  'netconf-api': (t) => unwrap(setMgmtApi(t, byName(t, 'Router'), 'netconf', true)),
  // Fehlersuche: das defekte Kabel zum Server ersetzen (Störung entfernen).
  'fault-cable': (t) => unwrap(setCableLoss(t, cablesOf(t, byName(t, 'Server'))[0]!.id, 0)),
  // Fehlersuche: Spanning Tree auf allen Switches einschalten, damit die Schleife unterbrochen wird.
  'fault-loop': (t) => {
    for (const n of ['SW1', 'SW2', 'SW3']) t = unwrap(setStp(t, byName(t, n), true));
    return t;
  },
  // Fehlersuche: falsches Standard-Gateway bei PC 1 korrigieren.
  'fault-gateway': (t) => unwrap(configureHost(t, byName(t, 'PC 1'), { ip: '192.168.10.11', mask: '255.255.255.0', gateway: '192.168.10.1' })),
  // Fehlersuche: DHCP-Bereich vergrössern, damit alle Geräte eine Adresse erhalten.
  'fault-dhcp': (t) => unwrap(setDhcpServer(t, byName(t, 'Server'), { start: '192.168.10.100', end: '192.168.10.199', leaseTime: 3600 })),
  // Fehlersuche: den Port von PC 2 ins richtige VLAN 10 setzen.
  'fault-vlan': (t) => unwrap(setPortVlan(t, byName(t, 'Switch'), 1, 10)),
  dhcp: (t) => {
    t = unwrap(setDhcpServer(t, byName(t, 'Server'), { start: '192.168.50.100', end: '192.168.50.120', leaseTime: 3600 }));
    for (const n of ['Notebook 1', 'Notebook 2', 'Notebook 3']) t = unwrap(configureHost(t, byName(t, n), { ip: '', mask: '', dhcp: true }));
    return t;
  },
  'web-dns': (t) => {
    t = unwrap(addDnsRecord(t, byName(t, 'DNS-Server'), { name: 'www.schule.example', type: 'A', value: '10.1.1.80', ttl: 60 }));
    return unwrap(configureHost(t, byName(t, 'Notebook'), { ip: '10.1.1.10', mask: '24', dns: '10.1.1.53' }));
  },
  'voip-qos': (t) => {
    for (const r of ['Router Zürich', 'Router Bern']) t = unwrap(setQos(t, byName(t, r), {}));
    return t;
  },
  poe: (t) => {
    const sw = byName(t, 'Switch');
    for (const n of ['Telefon 1', 'Telefon 2', 'Kamera', 'Access Point']) t = unwrap(connect(t, sw, byName(t, n))).topology;
    t = unwrap(setPowerSource(t, byName(t, 'Access Point'), 'poe'));
    // 2 × 7 W + 2 × 30 W = 74 W; PoE+ (Typ 2) wegen Klasse 4.
    return unwrap(setPoe(t, sw, { standard: 'at', budget: 120 }));
  },
  wlan: (t) => {
    t = unwrap(setWlan(t, byName(t, 'Access Point'), { ssid: 'Klasse', password: 'geheim123', band: '5', channel: 36 }));
    for (const [n, ip] of [['Notebook 1', '172.16.0.21'], ['Notebook 2', '172.16.0.22']] as const) {
      t = unwrap(setWifiClient(t, byName(t, n), { ssid: 'Klasse', password: 'geheim123' }));
      t = unwrap(configureHost(t, byName(t, n), { ip, mask: '24' }));
      t = unwrap(connect(t, byName(t, n), byName(t, 'Access Point'), 'wireless')).topology;
    }
    return t;
  },
  'wlan-enterprise': (t) => {
    // WLAN auf WPA2-Enterprise umstellen und auf den RADIUS-Server zeigen.
    t = unwrap(setWlan(t, byName(t, 'Access Point'), { ssid: 'Schule', security: 'wpa2-enterprise', radius: '172.16.0.1', band: '5', channel: 36 }));
    // Das Notebook meldet sich mit der 802.1X-Kennung an, die der RADIUS-Server kennt.
    return unwrap(setWifiClient(t, byName(t, 'Lehrer-Notebook'), { ssid: 'Schule', user: 'lehrer', password: 'Schule-2026' }));
  },
  'bluetooth-pair': (t) => {
    // Bluetooth an beiden Geräten einschalten und sie mit demselben Code koppeln.
    t = unwrap(setBluetooth(t, byName(t, 'Notebook'), { on: true }));
    t = unwrap(setBluetooth(t, byName(t, 'Smartphone'), { on: true }));
    return unwrap(pairBluetooth(t, byName(t, 'Notebook'), byName(t, 'Smartphone'), '0000'));
  },
  'wlan-mesh': (t) => {
    // An allen drei Access Points den Mesh-Betrieb einschalten (gleiches WLAN behalten).
    for (const name of ['AP Erdgeschoss', 'AP Treppe', 'AP Dachstock']) {
      t = unwrap(setWlan(t, byName(t, name), { ssid: 'Schule', password: 'geheim123', band: '5', channel: 36, mesh: true }));
    }
    return t;
  },
  'bluetooth-datei': (t) => {
    // Gleiche Vorbereitung wie beim Koppeln: einschalten und koppeln, dann kann die Datei fliessen.
    t = unwrap(setBluetooth(t, byName(t, 'Notebook'), { on: true }));
    t = unwrap(setBluetooth(t, byName(t, 'Smartphone'), { on: true }));
    return unwrap(pairBluetooth(t, byName(t, 'Notebook'), byName(t, 'Smartphone'), '0000'));
  },
  'bluetooth-druck': (t) => {
    // Bluetooth am Notebook und am Drucker einschalten und koppeln, dann kann gedruckt werden.
    t = unwrap(setBluetooth(t, byName(t, 'Notebook'), { on: true }));
    t = unwrap(setBluetooth(t, byName(t, 'Drucker'), { on: true }));
    return unwrap(pairBluetooth(t, byName(t, 'Notebook'), byName(t, 'Drucker'), '0000'));
  },
  'bluetooth-piconet': (t) => {
    // Bluetooth überall einschalten und das Notebook (Master) mit jedem Slave koppeln.
    for (const name of ['Notebook', 'Smartphone', 'Drucker', 'Tablet']) t = unwrap(setBluetooth(t, byName(t, name), { on: true }));
    for (const slave of ['Smartphone', 'Drucker', 'Tablet']) t = unwrap(pairBluetooth(t, byName(t, 'Notebook'), byName(t, slave), '0000'));
    return t;
  },
  'ble-sensor': (t) => {
    // Bluetooth LE am Sensor und am Smartphone einschalten – ohne Pairing. Dann kann die Zentrale lesen.
    t = unwrap(setBle(t, byName(t, 'Sensor'), { on: true }));
    return unwrap(setBle(t, byName(t, 'Smartphone'), { on: true }));
  },
  vlans: (t) => {
    const sw = byName(t, 'Switch');
    for (const p of [0, 1]) t = unwrap(setPortVlan(t, sw, p, 10));
    for (const p of [2, 3]) t = unwrap(setPortVlan(t, sw, p, 20));
    return t;
  },
  'router-on-a-stick': (t) => {
    const sw = byName(t, 'Switch');
    const r = byName(t, 'Router');
    t = unwrap(connect(t, r, sw)).topology;
    t = unwrap(setPortVlan(t, sw, 0, 10));
    t = unwrap(setPortVlan(t, sw, 1, 20));
    t = unwrap(setPortTrunk(t, sw, 2, true));
    t = unwrap(setSubinterface(t, r, 0, 10, '192.168.10.1', '24'));
    return unwrap(setSubinterface(t, r, 0, 20, '192.168.20.1', '24'));
  },
  'wlan-controller': (t) => {
    const id = (n: string) => byName(t, n);
    const pool = t.devices.find((d) => d.name === 'Core')!.dhcpPools!.find((p) => p.name === 'MGMT')!;
    t = unwrap(setDhcpPool(t, id('Core'), 'MGMT', { ...pool, wlc: '10.0.1.5' }));
    t = unwrap(
      setWlcConfig(t, id('WLC'), {
        profiles: [
          { id: 1, name: 'BUERO', ssid: 'Büro', password: 'Buero-2026', vlan: 10, band: 'both' },
          { id: 2, name: 'GAESTE', ssid: 'Gäste', password: 'Willkommen', vlan: 30, band: 'both' },
        ],
      }),
    );
    for (const [ap, port] of [['AP 1', 1], ['AP 2', 2]] as const) {
      t = unwrap(setApMode(t, id(ap), { mode: 'managed' }));
      t = unwrap(setPortTrunk(t, id('Switch PoE'), port, true));
    }
    t = unwrap(connect(t, id('Notebook Büro'), id('AP 1'), 'wireless')).topology;
    return unwrap(connect(t, id('Gast-Notebook'), id('AP 2'), 'wireless')).topology;
  },
  'buero-einrichten': (t) => {
    const id = (n: string) => byName(t, n);
    const end = (dev: string, other: string) => {
      const c = t.cables.find((x) => (x.a.device === id(dev) && x.b.device === id(other)) || (x.b.device === id(dev) && x.a.device === id(other)))!;
      return c.a.device === id(dev) ? c.a.iface : c.b.iface;
    };
    const fw = id('Firewall');
    const core = id('Core');
    const sw = id('PoE-Switch');
    // Firewall: WAN mit NAT und Standardroute, LAN zum Core, Gast-WLAN an der DMZ mit DHCP.
    t = unwrap(setInterfaceAddress(t, fw, end('Firewall', 'Provider'), '203.0.113.2', '30'));
    t = unwrap(setInterfaceNat(t, fw, end('Firewall', 'Provider'), true));
    t = unwrap(setInterfaceAddress(t, fw, end('Firewall', 'Core'), '10.10.255.1', '30'));
    t = unwrap(setInterfaceAddress(t, fw, end('Firewall', 'Access Point'), '10.10.30.1', '24'));
    t = unwrap(addStaticRoute(t, fw, { network: '0.0.0.0', mask: '0.0.0.0', gateway: '203.0.113.1' }));
    t = unwrap(addStaticRoute(t, fw, { network: '10.10.0.0', mask: '255.255.0.0', gateway: '10.10.255.2' }));
    t = unwrap(setDhcpPool(t, fw, 'GAST', { name: 'GAST', network: '10.10.30.0', mask: '255.255.255.0', gateway: '10.10.30.1', dns: '10.10.30.1' }));
    // Gäste: ins Internet ja, ins Büro nein (Regel vor der Erlaubnis für die DMZ).
    t = unwrap(
      setFirewall(t, fw, {
        rules: [
          { action: 'deny', protocol: 'any', src: '10.10.30.0/24', dst: '10.10.0.0/16' },
          { action: 'allow', protocol: 'any', src: 'any', dst: 'any', iface: end('Firewall', 'Core') },
          { action: 'allow', protocol: 'any', src: 'any', dst: 'any', iface: end('Firewall', 'Access Point') },
        ],
        defaultAction: 'deny',
      }),
    );
    // Core: Transit im VLAN 900, SVIs für Büro und Telefone, DHCP, Standardroute zur Firewall.
    t = unwrap(setPortVlan(t, core, end('Core', 'Firewall'), 900));
    t = unwrap(setPortTrunk(t, core, end('Core', 'PoE-Switch'), true));
    t = unwrap(setSvi(t, core, 900, '10.10.255.2', '30'));
    t = unwrap(setSvi(t, core, 10, '10.10.10.1', '24'));
    t = unwrap(setSvi(t, core, 20, '10.10.20.1', '24'));
    t = unwrap(addStaticRoute(t, core, { network: '0.0.0.0', mask: '0.0.0.0', gateway: '10.10.255.1' }));
    t = unwrap(setDhcpPool(t, core, 'BUERO', { name: 'BUERO', network: '10.10.10.0', mask: '255.255.255.0', gateway: '10.10.10.1', dns: '10.10.10.1' }));
    t = unwrap(setDhcpPool(t, core, 'VOICE', { name: 'VOICE', network: '10.10.20.0', mask: '255.255.255.0', gateway: '10.10.20.1', dns: '10.10.20.1' }));
    // PoE-Switch: Trunk zum Core, Ports je VLAN, PoE für die Telefone.
    t = unwrap(setPortTrunk(t, sw, end('PoE-Switch', 'Core'), true));
    for (const n of ['PC 1', 'PC 2']) t = unwrap(setPortVlan(t, sw, end('PoE-Switch', n), 10));
    for (const n of ['Telefon 101', 'Telefon 102', 'Telefonanlage']) t = unwrap(setPortVlan(t, sw, end('PoE-Switch', n), 20));
    t = unwrap(setPoe(t, sw, { standard: 'af', budget: 60 }));
    // Endgeräte per DHCP, Telefone an der Telefonanlage.
    for (const n of ['PC 1', 'PC 2', 'Telefon 101', 'Telefon 102']) t = unwrap(configureHost(t, id(n), { ip: '', mask: '', dhcp: true }));
    t = unwrap(setSipServer(t, id('Telefonanlage'), true));
    t = unwrap(setVoip(t, id('Telefon 101'), { number: '101', server: '10.10.20.10' }));
    t = unwrap(setVoip(t, id('Telefon 102'), { number: '102', server: '10.10.20.10' }));
    // Gast-WLAN.
    t = unwrap(setWlan(t, id('Access Point'), { ssid: 'Gast', password: 'Willkommen-2026', band: '5', channel: 36 }));
    t = unwrap(setWifiClient(t, id('Gast-Notebook'), { ssid: 'Gast', password: 'Willkommen-2026' }));
    t = unwrap(connect(t, id('Gast-Notebook'), id('Access Point'), 'wireless')).topology;
    return unwrap(configureHost(t, id('Gast-Notebook'), { ip: '', mask: '', dhcp: true }));
  },
  'l3-campus': (t) => {
    const core = byName(t, 'Core');
    const a = byName(t, 'Gebäude A');
    const b = byName(t, 'Gebäude B');
    // Uplinks über Glasfaser mit SFP-Modulen.
    for (const id of [core, core, a, b]) t = unwrap(insertSfpModule(t, id, '10G-SR')).topology;
    t = unwrap(connect(t, core, a, 'fiber')).topology;
    t = unwrap(connect(t, core, b, 'fiber')).topology;
    const port = (dev: string, other: string) => t.cables.find((c) => (c.a.device === dev && c.b.device === other) || (c.b.device === dev && c.a.device === other))!;
    const end = (dev: string, other: string) => {
      const c = port(dev, other);
      return c.a.device === dev ? c.a.iface : c.b.iface;
    };
    t = unwrap(setPortVlan(t, core, 0, 99));
    for (const [dev, other] of [[core, a], [core, b], [a, core], [b, core]] as const) t = unwrap(setPortTrunk(t, dev, end(dev, other), true));
    t = unwrap(setPortVlan(t, a, 0, 10));
    t = unwrap(setPortVlan(t, b, 0, 20));
    t = unwrap(setSvi(t, core, 10, '10.10.0.1', '24'));
    t = unwrap(setSvi(t, core, 20, '10.20.0.1', '24'));
    t = unwrap(setSvi(t, core, 99, '10.99.0.1', '24'));
    t = unwrap(setInterfaceRelay(t, core, 100010, '10.99.0.10'));
    t = unwrap(setInterfaceRelay(t, core, 100020, '10.99.0.10'));
    const server = byName(t, 'DHCP-Server');
    t = unwrap(
      setDhcpServer(t, server, {
        ...getDevice(t, server)!.dhcpServer!,
        scopes: [
          { start: '10.10.0.100', end: '10.10.0.150', mask: '255.255.255.0', gateway: '10.10.0.1' },
          { start: '10.20.0.100', end: '10.20.0.150', mask: '255.255.255.0', gateway: '10.20.0.1' },
        ],
      }),
    );
    return t;
  },
};


/** VPN-Standort auf Platz `seat` mit Tunnel zum Partner auf Platz `partner` (Schlüssel «verbund-geheim»). */
function vpnSite(t: Topology, seat: number, partner: number): Topology {
  const r = byName(t, 'Standort-Router');
  t = unwrap(applyVerbundAddresses(t, r, seat));
  return unwrap(addVpnTunnel(t, r, { name: `Platz ${partner}`, peer: verbundAddresses(partner).site, local: `10.10.${seat}.0/24`, remote: `10.10.${partner}.0/24`, key: 'verbund-geheim' }));
}

const CATALOG_BY_ID = (id: string, seat = 1): Topology => CATALOG.find((e) => e.id === id)!.build({ seat }).topology;

/** Andere Standorte für die Musterlösungen der Verbund-Übungen (im Test neben Platz 1). */
export const VERBUND_PEERS: Record<string, () => VerbundSite[]> = {
  'verbund-nachbar-web': () => {
    let t = CATALOG_BY_ID('verbund-webserver');
    const r = byName(t, 'Standort-Router');
    t = unwrap(applyVerbundAddresses(t, r, 2));
    return [{ seat: 2, label: 'Nachbar', topology: unwrap(addPortForward(t, r, { protocol: 'tcp', port: 80, to: '192.168.50.80', toPort: 80 })) }];
  },
  'verbund-vpn': () => {
    const partner = CATALOG_BY_ID('verbund-vpn', 2);
    return [{ seat: 2, label: 'Partner', topology: vpnSite(partner, 2, 1) }];
  },
};
