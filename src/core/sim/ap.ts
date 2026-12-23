import { isManagedAp, wlanSecurity } from '../model/wlc';
import type { Device } from '../model/types';
import type { WlanOffer } from './wlan';
import { CapwapController, CapwapWtp, type CapwapApState, type WlcState } from './capwap';
import { HostNode } from './host';
import type { NodeContext } from './simulation';
import { SwitchNode } from './switch';
import type { LldpCapability } from './frames';

/** Native VLAN des Uplinks: Verwaltungsverkehr des Access Points geht ungetaggt. */
const MGMT_VLAN = 1;
/** Funkplatz ohne angemeldeten Client: in keinem VLAN (nimmt nichts an, bekommt nichts). */
const NO_VLAN = 0;

function withDevice(outer: NodeContext, device: () => Device | undefined, own: Partial<Pick<NodeContext, 'print' | 'transmit' | 'isConnected' | 'persist'>> = {}): NodeContext {
  return {
    get now() {
      return outer.now;
    },
    device,
    topology: () => outer.topology(),
    schedule: (delay, run) => outer.schedule(delay, run),
    transmit: own.transmit ?? ((iface, frame) => outer.transmit(iface, frame)),
    isConnected: own.isConnected ?? ((iface) => outer.isConnected(iface)),
    print: own.print ?? ((code, params) => outer.print(code, params)),
    clearConsole: () => outer.clearConsole(),
    octets: (iface) => outer.octets(iface),
    persist: own.persist ?? ((change) => outer.persist(change)),
  };
}

interface Association {
  mac: string;
  wlanId: number;
  ssid: string;
  vlan: number;
}

/**
 * Access Point. Eigenständig wie bisher ein kleiner Switch (Anschluss 0 Kabel, die übrigen
 * Funkplätze). Verwaltet («managed») zusätzlich:
 * - ein eingebauter Verwaltungs-Host im Native VLAN des Uplinks (DHCP, CAPWAP zum Controller),
 * - Funknetze vom Controller; jeder Client landet im VLAN seines Funknetzes, der Uplink ist ein
 *   802.1Q-Trunk (lokales Switching, «FlexConnect»: kein Datentunnel zum Controller),
 * - Funkplätze ohne angemeldeten Client nehmen nichts an.
 */
export class ApNode extends SwitchNode {
  readonly #outer: NodeContext;
  readonly #mgmt: HostNode;
  readonly wtp: CapwapWtp;
  /** Angemeldete Clients je Funkplatz. */
  readonly #assoc = new Map<number, Association>();
  /** SSID aus dem Probe Request je Client (die folgenden Schritte nennen sie nicht mehr). */
  readonly #requested = new Map<string, string>();
  #managed = false;

  constructor(outer: NodeContext) {
    const self: { node?: ApNode } = {};
    super(withDevice(outer, () => self.node?.effective() ?? outer.device()));
    self.node = this;
    this.#outer = outer;
    this.#managed = isManagedAp(outer.device());
    this.#mgmt = new HostNode(
      withDevice(outer, () => this.#mgmtDevice(), {
        print: (code, params) => {
          outer.print(code, params);
          if (code === 'dhcp.bound' || code === 'dhcp.renewed') outer.schedule(0, () => this.wtp.start());
        },
        // Der Verwaltungs-Host hängt am Switch-Teil (Native VLAN), nicht direkt an der Buchse.
        transmit: (_iface, frame) => {
          this.injectLocal(MGMT_VLAN, frame);
          return true;
        },
        isConnected: () => outer.isConnected(0),
        // Der Verwaltungs-Host hat keine eigene Konfiguration im Projekt.
        persist: () => {},
      }),
    );
    this.#mgmt.capwapHandler = (packet, msg) => this.wtp.receive(packet, msg);
    this.wtp = new CapwapWtp({
      ctx: outer,
      ip: () => this.#mgmt.address().ip,
      dhcpController: () => this.#mgmt.dhcpClient.lease?.wlc,
      send: (dst, payload) => this.#mgmt.sendIp(dst, payload),
      wlansChanged: () => this.#wlansChanged(),
    });
    this.local = {
      get mac() {
        return outer.device()?.interfaces[0]?.mac ?? '';
      },
      has: (vlan) => this.#managed && vlan === MGMT_VLAN,
      deliver: (_vlan, frame) => this.#mgmt.receive(0, frame),
    };
  }

  /** Gerät, wie es der Switch-Teil sieht: verwaltet mit Trunk am Uplink und VLAN je Funkplatz. */
  effective(): Device | undefined {
    const d = this.#outer.device();
    if (!d || !isManagedAp(d)) return d;
    return {
      ...d,
      interfaces: d.interfaces.map((i) => (i.index === 0 ? { ...i, trunk: true } : { ...i, vlan: this.#assoc.get(i.index)?.vlan ?? NO_VLAN })),
    };
  }

  /** Verwaltungs-Host: Adresse von Anschluss 0, fest oder per DHCP. */
  #mgmtDevice(): Device | undefined {
    const d = this.#outer.device();
    if (!d || !isManagedAp(d) || !d.wlan) return undefined;
    const w = d.wlan;
    const port = d.interfaces[0];
    if (!port) return undefined;
    return {
      id: d.id,
      type: 'pc',
      name: d.name,
      position: d.position,
      interfaces: [{ index: 0, mac: port.mac, ...(w.ip ? { ip: w.ip, ...(w.mask ? { mask: w.mask } : {}) } : {}) }],
      ...(w.ip ? (w.gateway ? { gateway: w.gateway } : {}) : { dhcp: true }),
    };
  }

  override boot() {
    super.boot();
    this.#sync();
  }

  topologyChanged() {
    this.#sync();
  }

  /** Betriebsart, Strom und Funkverbindungen mit dem Netzplan abgleichen. */
  #sync() {
    const device = this.#outer.device();
    const managed = isManagedAp(device);
    if (managed !== this.#managed) {
      this.#managed = managed;
      this.wtp.reset();
      this.#assoc.clear();
    }
    // Abgemeldete Clients (Funkverbindung weg, z.B. beim Roaming zu einem anderen AP).
    for (const [port, a] of [...this.#assoc]) {
      if (this.#outer.isConnected(port)) continue;
      this.#assoc.delete(port);
      this.wtp.station(a.mac, a.wlanId, 'delete');
    }
    if (!managed) return;
    // Ohne Strom oder ohne Uplink kein Beitritt; der Verwaltungs-Host fragt per DHCP, sobald die Leitung steht.
    if (!this.#outer.isConnected(0)) return;
    if (device?.wlan?.ip) this.wtp.start();
    else this.#mgmt.ensureDhcp();
  }

  protected override radioAdmits(port: number): boolean {
    return port === 0 || !this.#managed || this.#assoc.has(port);
  }

  /** LLDP: Ein Access Point meldet sich als Bridge und WLAN-Zugangspunkt (IEEE 802.1AB). */
  protected override lldpCaps(): LldpCapability[] {
    return ['bridge', 'wlan'];
  }

  /** Funkplatz in einem Gastnetz? (Anschluss 0 ist der Uplink, kein Funkplatz.) */
  #isGuestPort(port: number): boolean {
    if (port === 0) return false;
    if (!this.#managed) return !!this.#outer.device()?.wlan?.guest;
    const a = this.#assoc.get(port);
    if (!a) return false;
    return !![...this.wtp.wlans.values()].find((w) => w.id === a.wlanId)?.guest;
  }

  protected override isolates(inPort: number, outPort: number): boolean {
    // Gäste-Isolation: ein Client im Gastnetz erreicht nur den Uplink (Anschluss 0), keine anderen
    // Funk-Clients. So sehen sich Gäste untereinander nicht, kommen aber ins Netz dahinter.
    if (outPort === 0) return false;
    return this.#isGuestPort(inPort);
  }

  protected override wlanFor(port: number, requested: string | undefined, client: string): WlanOffer | null {
    if (!this.#managed) return super.wlanFor(port, requested, client);
    if (requested) this.#requested.set(client, requested);
    const ssid = requested ?? this.#requested.get(client);
    const wlan = [...this.wtp.wlans.values()].find((w) => w.ssid === ssid);
    if (!wlan) return null;
    return { ssid: wlan.ssid, security: wlanSecurity({ security: wlan.security, password: wlan.key }), ...(wlan.key ? { key: wlan.key } : {}), ...(wlan.radius ? { radius: wlan.radius } : {}), ...(wlan.guest ? { guest: true } : {}) };
  }

  protected override associated(port: number, client: string, ssid: string) {
    if (!this.#managed) return;
    const wlan = [...this.wtp.wlans.values()].find((w) => w.ssid === ssid);
    if (!wlan) return;
    const before = this.#assoc.get(port);
    if (before && before.mac !== client) this.wtp.station(before.mac, before.wlanId, 'delete');
    this.#assoc.set(port, { mac: client, wlanId: wlan.id, ssid: wlan.ssid, vlan: wlan.vlan });
    this.wtp.station(client, wlan.id, 'add');
  }

  /** Funknetze geändert: Clients eines entfernten Netzes abmelden, VLAN geänderter Netze nachführen. */
  #wlansChanged() {
    for (const [port, a] of [...this.#assoc]) {
      const wlan = this.wtp.wlans.get(a.wlanId);
      if (!wlan || wlan.ssid !== a.ssid) {
        this.#assoc.delete(port);
        continue;
      }
      a.vlan = wlan.vlan;
    }
  }

  override state(): object {
    const base = super.state();
    if (!this.#managed) return base;
    const clients = [...this.#assoc.entries()].sort((a, b) => a[0] - b[0]).map(([port, a]) => ({ port, mac: a.mac, ssid: a.ssid, vlan: a.vlan }));
    const capwap: CapwapApState = this.wtp.state(this.#mgmt.address().ip, clients);
    return { ...base, capwap, arp: this.#mgmt.arpEntries() };
  }

  /** Für Ping und Befehlszeile: der Verwaltungs-Host. */
  get management(): HostNode {
    return this.#mgmt;
  }
}

/** WLAN-Controller: Endgerät (Verwaltungsadresse an Anschluss 0) mit CAPWAP-Dienst. */
export class WlcNode extends HostNode {
  readonly controller: CapwapController;

  constructor(ctx: NodeContext) {
    super(ctx);
    this.controller = new CapwapController({ ctx, send: (dst, payload) => this.sendIp(dst, payload) });
    this.capwapHandler = (packet, msg) => this.controller.receive(packet, msg);
  }

  override topologyChanged() {
    super.topologyChanged();
    this.controller.topologyChanged();
  }

  override state() {
    const wlc: WlcState = this.controller.state();
    return { ...super.state(), wlc };
  }
}
