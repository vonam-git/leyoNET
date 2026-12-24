/**
 * Fertige Demo-Netze für den Unterricht: je Protokoll ein Aufbau mit
 * vollständiger Konfiguration. Lehrpersonen öffnen sie per Knopfdruck
 * («Öffnen») oder lassen sie gleich vorführen («Vorführen»): Die Simulation
 * startet, und die Demo löst die passende Aktion aus (z.B. einen Ping).
 *
 * Die Projekte liegen als Dateien in docs/beispiele/ und werden in die App
 * eingebaut. Ein Test (demos.test.ts) führt jede Demo ohne Oberfläche aus und
 * prüft, dass sie das Versprochene zeigt.
 */
import type { TftpRequest } from '../core';

const files = import.meta.glob('../../docs/beispiele/*.json', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;

export type DemoTopic = 'basics' | 'services' | 'switching' | 'routing' | 'access' | 'security';
export const DEMO_TOPICS: readonly DemoTopic[] = ['basics', 'services', 'switching', 'routing', 'access', 'security'];

/** Aktion nach `at` Millisekunden Simulationszeit auf einem Gerät (nach Namen). */
export type DemoAction =
  | { at: number; device: string; command: string }
  | { at: number; device: string; browse: string }
  | { at: number; device: string; mail: { to: string[]; subject: string; body: string } }
  | { at: number; device: string; fetchMail: true }
  /** Router oder Switch: Konfiguration per TFTP kopieren (wie «copy running-config tftp://…»). */
  | { at: number; device: string; tftp: TftpRequest };

/** Was die Demo zeigt (für den automatischen Test). */
export type DemoCheck =
  | { kind: 'ping'; device: string; min?: number }
  | { kind: 'browser'; device: string; contains: string }
  | { kind: 'dhcp'; devices: string[] }
  | { kind: 'mail'; device: string; subject: string }
  | { kind: 'storm' }
  | { kind: 'macFlap'; device: string }
  | { kind: 'trace'; device: string }
  /** Telefongespräch endet mit guter Qualität («voip.ended.good»). */
  | { kind: 'call'; device: string }
  /** Auf der Telefonanlage liegt eine Combox-Nachricht, die abgehört wurde. */
  | { kind: 'voicemail'; device: string }
  /** Der Syslog-Server hat eine Meldung mit dieser MSGID erhalten. */
  | { kind: 'syslog'; device: string; msgid: string }
  /** Das Gerät ist Master der VRRP-Gruppe. */
  | { kind: 'vrrp'; device: string; vrid: number }
  /** Der Load Balancer hat Verbindungen an mindestens `min` verschiedene Server gegeben. */
  | { kind: 'balanced'; device: string; min: number }
  /** Das Gerät hat mehrere gleich gute Routen (ECMP) ins Netz. */
  | { kind: 'ecmp'; device: string; network: string }
  /** Die Uhr des Geräts ist per NTP gestellt. */
  | { kind: 'ntp'; device: string }
  /** Der SNMP-Manager erreicht das überwachte Gerät. */
  | { kind: 'snmp'; device: string; target: string }
  /** Der Flussdaten-Collector hat mindestens einen Fluss gesammelt. */
  | { kind: 'flow'; device: string }
  | { kind: 'metrics'; device: string; target: string }
  /** Der Telemetrie-Collector `device` hat von mindestens einem Ziel Werte empfangen (gNMI-vereinfacht). */
  | { kind: 'telemetry'; device: string }
  /** Der Rechner `device` hat per NETCONF/RESTCONF eine Konfiguration erhalten (get-config). */
  | { kind: 'netconf'; device: string }
  /** Das Gerät sieht diesen Nachbarn in seiner LLDP-Tabelle (IEEE 802.1AB). */
  | { kind: 'lldp'; device: string; neighbor: string }
  /** Die aus LLDP entdeckte Netzkarte deckt sich mit dem gezeichneten Plan (keine Lücke). */
  | { kind: 'topologyMatches' }
  /** Der Analyse-Rechner schneidet am SPAN-Zielport einen Unicast von `source` an `target` mit (Port-Mirroring). */
  | { kind: 'mirror'; analyzer: string; source: string; target: string }
  /** `device` misst `target` per IP SLA als erreichbar (ICMP-Echo-Probe antwortet). */
  | { kind: 'sla'; device: string; target: string }
  /** Auf dem Gerät liegt eine Datei dieser Art (TFTP-Konfiguration, Sicherung). */
  | { kind: 'file'; device: string; file: 'config' | 'backup' }
  | { kind: 'fileshare'; device: string }
  /** Das Gerät hat per Bluetooth eine Datei verschickt (OBEX). */
  | { kind: 'btSend'; device: string }
  /** Das Gerät hat auf einem Bluetooth-Drucker gedruckt (BPP). */
  | { kind: 'btPrint'; device: string }
  | { kind: 'bleRead'; device: string }
  | { kind: 'mesh'; device: string; hops: number }
  /** Das Gerät ist Master eines Piconets mit mindestens `min` aktiven Bluetooth-Verbindungen. */
  | { kind: 'piconet'; device: string; min: number }
  /** Das Gerät hat einen Namen verschlüsselt (DoH/DoT) aufgelöst. */
  | { kind: 'securedns'; device: string }
  /** Das Gerät hat per OCSP den erwarteten Zertifikatsstatus (good/revoked/unknown) erhalten. */
  | { kind: 'ocsp'; device: string; status: 'good' | 'revoked' | 'unknown' }
  /** Das Gerät hat eine Seite über HTTPS sicher geladen (Zertifikat geprüft, Schloss). */
  | { kind: 'httpsSecure'; device: string }
  /** Am WLAN-Controller sind mindestens `aps` Access Points in Betrieb und Clients in diesen VLANs angemeldet. */
  | { kind: 'wlc'; device: string; aps: number; vlans: number[] }
  /** Das Endgerät hat sich zentral am Verzeichnisdienst angemeldet (optional mit dieser Gruppe). */
  | { kind: 'directory'; device: string; group?: string }
  | { kind: 'prefixDelegation'; device: string; prefix: string };

/**
 * Schritt einer geführten Demo. Den Text spricht der Avatar
 * (`demo.<id>.tour.<n>` in den Sprachdateien); der Schritt kann den Modus
 * wechseln, die Simulation anhalten, eine Aktion auslösen, ein Gerät
 * hervorheben oder seine erweiterten Einstellungen öffnen.
 */
export interface TourStep {
  /** true: Simulation, false: Entwurf; fehlt = unverändert. */
  sim?: boolean;
  /** Simulation anhalten (true) oder weiterlaufen lassen (false). */
  pause?: boolean;
  /** Aktion beim Betreten des Schritts (nur vorwärts). */
  action?: DemoAction;
  /** Gerät (Name), das auf der Zeichenfläche hervorgehoben wird. */
  highlight?: string;
  /** Erweiterte Einstellungen eines Geräts mit Reiter öffnen. */
  window?: { device: string; tab: string };
}

export interface Demo {
  id: string;
  file: string;
  topic: DemoTopic;
  /** OSI-Schichten, um die es geht (für die Anzeige). */
  layers: number[];
  /** Funktionen, die mindestens nötig sind (werden beim Öffnen eingeschaltet). */
  actions: DemoAction[];
  check: DemoCheck;
  /** So lange (Simulationszeit) läuft der Test. */
  until: number;
  /** Geführte Erklärung Schritt für Schritt (optional). */
  tour?: TourStep[];
}

export const DEMOS: readonly Demo[] = [
  // Grundlagen
  { id: 'arpPing', file: 'arp-ping.json', topic: 'basics', layers: [2, 3], actions: [{ at: 600, device: 'PC 1', command: 'ping 192.168.1.11' }], check: { kind: 'ping', device: 'PC 1' }, until: 8000,
    tour: [
      { sim: false },
      { highlight: 'PC 1', window: { device: 'PC 1', tab: 'addresses' } },
      { sim: true, pause: true, action: { at: 0, device: 'PC 1', command: 'ping 192.168.1.11' }, highlight: 'PC 1' },
      { highlight: 'Switch' },
      { highlight: 'PC 2' },
      { pause: false, window: { device: 'Switch', tab: 'state' } },
    ] },
  { id: 'gateway', file: 'zwei-subnetze.json', topic: 'basics', layers: [3], actions: [{ at: 600, device: 'PC 1', command: 'ping 192.168.2.10' }], check: { kind: 'ping', device: 'PC 1' }, until: 8000,
    tour: [
      { sim: false },
      { highlight: 'PC 1', window: { device: 'PC 1', tab: 'addresses' } },
      { highlight: 'Router 1', window: { device: 'Router 1', tab: 'routing' } },
      { sim: true, pause: true, action: { at: 0, device: 'PC 1', command: 'ping 192.168.2.10' }, highlight: 'Router 1' },
      { pause: false, highlight: 'PC 2' },
    ] },
  { id: 'ipv6', file: 'ipv6-slaac.json', topic: 'basics', layers: [2, 3], actions: [{ at: 3000, device: 'PC 1', command: 'ping 2001:db8:b::100' }], check: { kind: 'ping', device: 'PC 1' }, until: 10_000,
    tour: [
      { sim: false, highlight: 'Router' },
      { highlight: 'Router', window: { device: 'Router', tab: 'addresses' } },
      { sim: true, pause: true, highlight: 'PC 1' },
      { pause: false, highlight: 'PC 1', window: { device: 'PC 1', tab: 'state' } },
      { highlight: 'Notebook', window: { device: 'Notebook', tab: 'state' } },
      { pause: true, action: { at: 0, device: 'PC 1', command: 'ping 2001:db8:b::100' }, highlight: 'PC 1' },
      { pause: false, highlight: 'Router' },
    ] },
  // Dienste
  { id: 'dhcp', file: 'dhcp.json', topic: 'services', layers: [7], actions: [{ at: 4500, device: 'Notebook 1', command: 'ipconfig /all' }], check: { kind: 'dhcp', devices: ['Notebook 1', 'Notebook 2', 'PC 1'] }, until: 10_000,
    tour: [
      { sim: false, highlight: 'Server' },
      { highlight: 'Server', window: { device: 'Server', tab: 'services' } },
      { sim: true, pause: true, highlight: 'Notebook 1' },
      { highlight: 'Server' },
      { pause: false, action: { at: 0, device: 'Notebook 1', command: 'ipconfig /all' }, highlight: 'Notebook 1' },
    ] },
  { id: 'web', file: 'web.json', topic: 'services', layers: [4, 7], actions: [{ at: 2500, device: 'Notebook 1', browse: 'http://www.schule.example/stundenplan.html' }], check: { kind: 'browser', device: 'Notebook 1', contains: 'Stundenplan' }, until: 6000,
    tour: [
      { sim: false, highlight: 'Notebook 1' },
      { highlight: 'Server', window: { device: 'Server', tab: 'services' } },
      { sim: true, pause: false, highlight: 'Notebook 1' },
      { pause: true, action: { at: 0, device: 'Notebook 1', browse: 'http://www.schule.example/stundenplan.html' }, highlight: 'Server' },
      { highlight: 'Webserver' },
      { pause: false, highlight: 'Notebook 1' },
    ] },
  { id: 'containers', file: 'container-netze.json', topic: 'services', layers: [3, 7], actions: [{ at: 1500, device: 'PC', browse: 'http://192.168.1.20:8080/' }], check: { kind: 'browser', device: 'PC', contains: 'web1' }, until: 8000,
    tour: [
      { sim: false, highlight: 'Container-Host', window: { device: 'Container-Host', tab: 'services' } },
      { highlight: 'PC' },
      { sim: true, pause: false, action: { at: 0, device: 'PC', browse: 'http://192.168.1.20:8080/' }, highlight: 'Container-Host' },
    ] },
  { id: 'loadBalancer', file: 'loadbalancer.json', topic: 'services', layers: [4, 7], actions: [{ at: 600, device: 'PC 1', browse: 'http://192.168.1.80/' }, { at: 1500, device: 'PC 2', browse: 'http://192.168.1.80/' }, { at: 2500, device: 'PC 1', browse: 'http://192.168.1.80/' }], check: { kind: 'balanced', device: 'Load Balancer', min: 3 }, until: 6000,
    tour: [
      { sim: false, highlight: 'Load Balancer', window: { device: 'Load Balancer', tab: 'services' } },
      { sim: true, pause: false, action: { at: 0, device: 'PC 1', browse: 'http://192.168.1.80/' }, highlight: 'PC 1' },
      { action: { at: 0, device: 'PC 2', browse: 'http://192.168.1.80/' }, highlight: 'PC 2' },
      { highlight: 'Load Balancer', window: { device: 'Load Balancer', tab: 'services' } },
    ],
  },
  { id: 'reverseProxy', file: 'reverseproxy.json', topic: 'services', layers: [7], actions: [{ at: 1500, device: 'PC 1', browse: 'http://shop.schule.example/' }, { at: 4500, device: 'PC 1', browse: 'http://blog.schule.example/' }], check: { kind: 'browser', device: 'PC 1', contains: 'Blog' }, until: 10_000,
    tour: [
      { sim: false, highlight: 'Proxy', window: { device: 'Proxy', tab: 'services' } },
      { sim: true, pause: false, action: { at: 0, device: 'PC 1', browse: 'http://shop.schule.example/' }, highlight: 'PC 1' },
      { sim: true, pause: false, action: { at: 0, device: 'PC 1', browse: 'http://blog.schule.example/' }, highlight: 'Proxy' },
      { highlight: 'PC 1' },
    ],
  },
  { id: 'dns', file: 'dns.json', topic: 'services', layers: [7], actions: [{ at: 600, device: 'PC 1', command: 'nslookup intranet.schule.example' }, { at: 1500, device: 'PC 1', command: 'nslookup -type=MX schule.example' }, { at: 2500, device: 'PC 1', browse: 'http://www.provider.example/' }], check: { kind: 'browser', device: 'PC 1', contains: 'Provider' }, until: 8000,
    tour: [
      { sim: false, highlight: 'Schul-DNS', window: { device: 'Schul-DNS', tab: 'services' } },
      { sim: true, pause: false, action: { at: 0, device: 'PC 1', command: 'nslookup intranet.schule.example' }, highlight: 'PC 1' },
      { action: { at: 0, device: 'PC 1', command: 'nslookup -type=MX schule.example' }, highlight: 'PC 1' },
      { action: { at: 0, device: 'PC 1', command: 'nslookup 192.168.10.3' }, highlight: 'Webserver' },
      { action: { at: 0, device: 'PC 1', browse: 'http://www.provider.example/' }, highlight: 'Provider-DNS' },
      { highlight: 'Schul-DNS', window: { device: 'Schul-DNS', tab: 'state' } },
    ] },
  { id: 'ipv6Services', file: 'ipv6-dienste.json', topic: 'services', layers: [3, 4, 7], actions: [{ at: 3000, device: 'PC 1', command: 'nslookup www.schule.example' }, { at: 4000, device: 'PC 1', browse: 'http://www.schule.example/' }, { at: 6000, device: 'PC 1', mail: { to: ['ben@schule.example'], subject: 'Hallo über IPv6', body: 'Diese Mail kam ohne IPv4 an.' } }], check: { kind: 'browser', device: 'PC 1', contains: 'IPv6' }, until: 12_000,
    tour: [
      { sim: false, highlight: 'Router', window: { device: 'Router', tab: 'addresses' } },
      { highlight: 'Schul-DNS', window: { device: 'Schul-DNS', tab: 'services' } },
      { sim: true, pause: false, highlight: 'PC 1', window: { device: 'PC 1', tab: 'state' } },
      { action: { at: 0, device: 'PC 1', command: 'nslookup www.schule.example' }, highlight: 'PC 1' },
      { action: { at: 0, device: 'PC 1', browse: 'http://www.schule.example/' }, highlight: 'Web- und Mailserver' },
      { action: { at: 0, device: 'PC 1', mail: { to: ['ben@schule.example'], subject: 'Hallo über IPv6', body: 'Diese Mail kam ohne IPv4 an.' } }, highlight: 'Web- und Mailserver' },
      { highlight: 'Router' },
    ] },
  {
    id: 'mail',
    file: 'mail.json',
    topic: 'services',
    layers: [4, 7],
    actions: [
      { at: 600, device: 'Anna', mail: { to: ['ben@schule.example'], subject: 'Hallo Ben', body: 'Treffen wir uns um 10 Uhr in der Bibliothek?' } },
      { at: 3000, device: 'Ben', fetchMail: true },
    ],
    check: { kind: 'mail', device: 'Ben', subject: 'Hallo Ben' },
    until: 6000,
  },
  // Switching
  { id: 'rstp', file: 'rstp.json', topic: 'switching', layers: [2], actions: [{ at: 1000, device: 'PC 1', command: 'ping -t 192.168.1.20' }], check: { kind: 'ping', device: 'PC 1', min: 5 }, until: 10_000,
    tour: [
      { sim: false, highlight: 'Core', window: { device: 'Core', tab: 'switching' } },
      { sim: true, pause: false, highlight: 'Switch B', window: { device: 'Switch B', tab: 'state' } },
      { action: { at: 0, device: 'PC 1', command: 'ping -t 192.168.1.20' }, highlight: 'PC 1' },
      { highlight: 'Switch A' },
    ],
  },
  { id: 'vlanStp', file: 'vlan-stp.json', topic: 'switching', layers: [2], actions: [{ at: 6500, device: 'Verwaltung 1', command: 'ping 10.0.10.12' }], check: { kind: 'ping', device: 'Verwaltung 1' }, until: 15_000 },
  { id: 'duplicateMac', file: 'doppelte-mac.json', topic: 'switching', layers: [2], actions: [{ at: 600, device: 'PC 1', command: 'ping 192.168.1.11' }, { at: 900, device: 'Notebook', command: 'ping 192.168.1.10' }], check: { kind: 'macFlap', device: 'Switch' }, until: 8000,
    tour: [
      { sim: false, highlight: 'Notebook', window: { device: 'Notebook', tab: 'ports' } },
      { sim: true, pause: true, action: { at: 0, device: 'PC 1', command: 'ping 192.168.1.11' }, highlight: 'PC 1' },
      { pause: false, action: { at: 0, device: 'Notebook', command: 'ping 192.168.1.10' }, highlight: 'Notebook' },
      { highlight: 'Switch', window: { device: 'Switch', tab: 'state' } },
      { highlight: 'PC 1' },
    ] },
  { id: 'storm', file: 'broadcast-sturm.json', topic: 'switching', layers: [2], actions: [{ at: 600, device: 'PC 1', command: 'ping 192.168.1.11' }], check: { kind: 'storm' }, until: 3000 },
  { id: 'routerOnAStick', file: 'router-on-a-stick.json', topic: 'switching', layers: [2, 3], actions: [{ at: 600, device: 'PC Verwaltung', command: 'ping 192.168.20.11' }], check: { kind: 'ping', device: 'PC Verwaltung' }, until: 8000 },
  { id: 'l3switch', file: 'layer3-switch.json', topic: 'switching', layers: [2, 3], actions: [{ at: 5000, device: 'Notebook 1', command: 'ping 10.99.0.10' }], check: { kind: 'ping', device: 'Notebook 1' }, until: 15_000 },
  { id: 'l3switchIpv6', file: 'layer3-switch-ipv6.json', topic: 'switching', layers: [2, 3], actions: [{ at: 4000, device: 'Notebook 2', command: 'ping 2001:db8:10::ff:fe00:500' }, { at: 9000, device: 'Notebook 1', browse: 'http://intranet.schule.example/' }], check: { kind: 'browser', device: 'Notebook 1', contains: 'Intranet' }, until: 14_000,
    tour: [
      { sim: false, highlight: 'Core', window: { device: 'Core', tab: 'addresses' } },
      { sim: true, pause: false, highlight: 'Notebook 1', window: { device: 'Notebook 1', tab: 'state' } },
      { highlight: 'Notebook 2', window: { device: 'Notebook 2', tab: 'state' } },
      { action: { at: 0, device: 'Notebook 2', command: 'ping 2001:db8:10::ff:fe00:500' }, highlight: 'Core' },
      { action: { at: 0, device: 'Notebook 1', browse: 'http://intranet.schule.example/' }, highlight: 'Server' },
      { highlight: 'Core', window: { device: 'Core', tab: 'state' } },
    ] },
  // Routing
  { id: 'autoRouting', file: 'automatisches-routing.json', topic: 'routing', layers: [3], actions: [{ at: 600, device: 'PC A', command: 'tracert 192.168.30.10' }], check: { kind: 'trace', device: 'PC A' }, until: 10_000,
    tour: [
      { sim: false, highlight: 'Router 1' },
      { highlight: 'Router 1', window: { device: 'Router 1', tab: 'routing' } },
      { sim: true, pause: false, action: { at: 0, device: 'PC A', command: 'tracert 192.168.30.10' }, highlight: 'PC A' },
      { highlight: 'Router 2', window: { device: 'Router 2', tab: 'routing' } },
      { highlight: 'Router 1' },
    ] },
  { id: 'static', file: 'statische-routen.json', topic: 'routing', layers: [3], actions: [{ at: 600, device: 'PC A', command: 'tracert 192.168.20.10' }], check: { kind: 'trace', device: 'PC A' }, until: 10_000 },
  { id: 'ospf', file: 'ospf.json', topic: 'routing', layers: [3], actions: [{ at: 9000, device: 'PC 1', command: 'tracert 192.168.2.10' }], check: { kind: 'trace', device: 'PC 1' }, until: 20_000 },
  { id: 'ecmp', file: 'ecmp.json', topic: 'routing', layers: [3], actions: [{ at: 12_000, device: 'PC 1', command: 'tracert 10.4.0.10' }, { at: 12_500, device: 'PC 2', command: 'tracert 10.4.0.10' }], check: { kind: 'ecmp', device: 'Router 1', network: '10.4.0.0' }, until: 25_000,
    tour: [
      { sim: false, highlight: 'Router 1', window: { device: 'Router 1', tab: 'routing' } },
      { sim: true, pause: false, highlight: 'Router 2' },
      { action: { at: 0, device: 'PC 1', command: 'tracert 10.4.0.10' }, highlight: 'PC 1' },
      { action: { at: 0, device: 'PC 2', command: 'tracert 10.4.0.10' }, highlight: 'PC 2' },
    ],
  },
  { id: 'sdwan', file: 'sd-wan.json', topic: 'routing', layers: [3, 4], actions: [{ at: 1500, device: 'PC Zweigstelle', browse: 'http://203.0.113.10/' }], check: { kind: 'browser', device: 'PC Zweigstelle', contains: 'SD-WAN' }, until: 11_000,
    tour: [
      { sim: false, highlight: 'Zweig-Router', window: { device: 'Zweig-Router', tab: 'routing' } },
      { highlight: 'Rechenzentrum' },
      { sim: true, pause: false, action: { at: 0, device: 'PC Zweigstelle', browse: 'http://203.0.113.10/' }, highlight: 'Zweig-Router' },
      { highlight: 'Webserver', window: { device: 'Webserver', tab: 'state' } },
    ] },
  { id: 'vrrp', file: 'vrrp.json', topic: 'routing', layers: [3], actions: [{ at: 5000, device: 'PC 1', command: 'ping -t 10.0.0.10' }], check: { kind: 'vrrp', device: 'Router 1', vrid: 1 }, until: 12_000,
    tour: [
      { sim: false, highlight: 'Router 1', window: { device: 'Router 1', tab: 'redundancy' } },
      { highlight: 'PC 1', window: { device: 'PC 1', tab: 'addresses' } },
      { sim: true, pause: false, highlight: 'Router 2', window: { device: 'Router 2', tab: 'redundancy' } },
      { action: { at: 0, device: 'PC 1', command: 'ping -t 10.0.0.10' }, highlight: 'Router 1' },
    ],
  },
  { id: 'rip', file: 'rip.json', topic: 'routing', layers: [3, 4], actions: [{ at: 9000, device: 'PC 1', command: 'tracert 192.168.2.10' }], check: { kind: 'trace', device: 'PC 1' }, until: 20_000 },
  { id: 'ospfv3', file: 'ospfv3.json', topic: 'routing', layers: [3], actions: [{ at: 9000, device: 'PC 1', command: 'tracert 2001:db8:2::10' }], check: { kind: 'trace', device: 'PC 1' }, until: 20_000,
    tour: [
      { sim: false, highlight: 'R1', window: { device: 'R1', tab: 'routing' } },
      { sim: true, pause: false, highlight: 'R1' },
      { highlight: 'R2', window: { device: 'R2', tab: 'state' } },
      { action: { at: 0, device: 'PC 1', command: 'tracert 2001:db8:2::10' }, highlight: 'PC 1' },
      { highlight: 'R3' },
    ] },
  { id: 'ripng', file: 'ripng.json', topic: 'routing', layers: [3, 4], actions: [{ at: 12_000, device: 'PC 1', command: 'tracert 2001:db8:2::10' }], check: { kind: 'trace', device: 'PC 1' }, until: 22_000 },
  {
    id: 'vrf',
    file: 'vrf.json',
    topic: 'routing',
    layers: [3],
    actions: [
      { at: 600, device: 'PC Kunde A', browse: 'http://10.9.0.10/' },
      { at: 4000, device: 'PC Kunde B', browse: 'http://10.9.0.10/' },
    ],
    check: { kind: 'browser', device: 'PC Kunde B', contains: 'Kunde B' },
    until: 9000,
    tour: [
      { sim: false, highlight: 'Provider-Router' },
      { highlight: 'Provider-Router', window: { device: 'Provider-Router', tab: 'vrf' } },
      { sim: true, pause: false, action: { at: 0, device: 'PC Kunde A', browse: 'http://10.9.0.10/' }, highlight: 'Server Kunde A' },
      { action: { at: 0, device: 'PC Kunde B', browse: 'http://10.9.0.10/' }, highlight: 'Server Kunde B' },
      { highlight: 'Provider-Router' },
    ],
  },
  { id: 'bgp', file: 'bgp.json', topic: 'routing', layers: [4, 7], actions: [{ at: 12_000, device: 'PC AS 65001', command: 'ping 10.3.0.10' }], check: { kind: 'ping', device: 'PC AS 65001' }, until: 25_000 },
  // Zugang ins Internet
  { id: 'nat', file: 'heimnetz-nat.json', topic: 'access', layers: [3, 4], actions: [{ at: 600, device: 'PC', browse: 'http://198.51.100.10/' }], check: { kind: 'browser', device: 'PC', contains: 'Öffentlicher Webserver' }, until: 6000 },
  {
    id: 'snat',
    file: 'snat.json',
    topic: 'access',
    layers: [3, 4],
    actions: [
      { at: 600, device: 'PC 1', browse: 'http://198.51.100.10/' },
      { at: 2500, device: 'Mailserver', command: 'ping 198.51.100.10' },
    ],
    check: { kind: 'ping', device: 'Mailserver' },
    until: 10_000,
    tour: [
      { sim: false, highlight: 'Firmenrouter' },
      { highlight: 'Firmenrouter', window: { device: 'Firmenrouter', tab: 'nat' } },
      { sim: true, pause: false, action: { at: 0, device: 'PC 1', browse: 'http://198.51.100.10/' }, highlight: 'PC 1' },
      { action: { at: 0, device: 'Mailserver', command: 'ping 198.51.100.10' }, highlight: 'Mailserver' },
      { highlight: 'Firmenrouter', window: { device: 'Firmenrouter', tab: 'state' } },
      { highlight: 'Internet' },
    ],
  },
  {
    id: 'dnat',
    file: 'dnat.json',
    topic: 'access',
    layers: [3, 4],
    actions: [
      { at: 600, device: 'Aussen', browse: 'http://203.0.113.5/' },
    ],
    check: { kind: 'browser', device: 'Aussen', contains: 'Firmen-Webseite' },
    until: 6000,
    tour: [
      { sim: false, highlight: 'Webserver intern' },
      { highlight: 'Firmenrouter', window: { device: 'Firmenrouter', tab: 'nat' } },
      { sim: true, pause: false, action: { at: 0, device: 'Aussen', browse: 'http://203.0.113.5/' }, highlight: 'Aussen' },
      { highlight: 'Firmenrouter', window: { device: 'Firmenrouter', tab: 'state' } },
      { action: { at: 0, device: 'Aussen', browse: 'http://203.0.113.2:8080/' }, highlight: 'NAS' },
      { highlight: 'Aussen' },
    ],
  },
  { id: 'cpe', file: 'cpe-heimnetz.json', topic: 'access', layers: [1, 2, 3, 7], actions: [{ at: 6000, device: 'Notebook', browse: 'http://198.51.100.10/' }], check: { kind: 'browser', device: 'Notebook', contains: 'Internet-Box' }, until: 12_000,
    tour: [
      { sim: false, highlight: 'Internet-Box' },
      { highlight: 'Internet-Box', window: { device: 'Internet-Box', tab: 'addresses' } },
      { sim: true, pause: false, highlight: 'Internet-Box' },
      { highlight: 'PC' },
      { action: { at: 0, device: 'Notebook', browse: 'http://198.51.100.10/' }, highlight: 'Notebook' },
      { highlight: 'Internet-Box', window: { device: 'Internet-Box', tab: 'state' } },
    ] },
  { id: 'dsLite', file: 'ds-lite.json', topic: 'access', layers: [3, 4, 7], actions: [{ at: 3500, device: 'Notebook', browse: 'http://198.51.100.80/' }], check: { kind: 'browser', device: 'Notebook', contains: 'nur über IPv4' }, until: 9000,
    tour: [
      { sim: false, highlight: 'Internet-Box' },
      { highlight: 'Internet-Box', window: { device: 'Internet-Box', tab: 'addresses' } },
      { highlight: 'Provider', window: { device: 'Provider', tab: 'addresses' } },
      { sim: true, pause: false, highlight: 'Notebook' },
      { pause: true, action: { at: 0, device: 'Notebook', browse: 'http://198.51.100.80/' }, highlight: 'Internet-Box' },
      { pause: false, highlight: 'Provider', window: { device: 'Provider', tab: 'state' } },
      { highlight: 'Webserver' },
    ] },
  { id: 'ppp', file: 'seriell-ppp.json', topic: 'access', layers: [1, 2], actions: [{ at: 1500, device: 'PC Zürich', command: 'ping 192.168.2.10' }], check: { kind: 'ping', device: 'PC Zürich' }, until: 10_000 },
  { id: 'wlan', file: 'wlan-mesh.json', topic: 'access', layers: [1, 2], actions: [{ at: 600, device: 'Notebook OG', command: 'ping 192.168.50.5' }], check: { kind: 'ping', device: 'Notebook OG' }, until: 10_000 },
  { id: 'bluetooth', file: 'bluetooth.json', topic: 'access', layers: [1, 2], actions: [{ at: 1500, device: 'Notebook', command: 'ping 192.168.4.11' }], check: { kind: 'ping', device: 'Notebook' }, until: 9000,
    tour: [
      { sim: false, highlight: 'Notebook', window: { device: 'Notebook', tab: 'bluetooth' } },
      { sim: false, highlight: 'Smartphone', window: { device: 'Smartphone', tab: 'bluetooth' } },
    ] },
  { id: 'bluetoothFile', file: 'bluetooth.json', topic: 'access', layers: [1, 2], actions: [{ at: 2000, device: 'Notebook', command: 'bluetooth send Smartphone bericht.pdf' }], check: { kind: 'btSend', device: 'Notebook' }, until: 9000,
    tour: [
      { sim: true, pause: false, highlight: 'Notebook', window: { device: 'Notebook', tab: 'bluetooth' } },
      { highlight: 'Smartphone' },
    ] },
  { id: 'bluetoothPrint', file: 'bluetooth-druck.json', topic: 'access', layers: [1, 2], actions: [{ at: 2000, device: 'Notebook', command: 'bluetooth print Drucker rechnung.pdf' }], check: { kind: 'btPrint', device: 'Notebook' }, until: 9000,
    tour: [
      { sim: true, pause: false, highlight: 'Notebook', window: { device: 'Notebook', tab: 'bluetooth' } },
      { highlight: 'Drucker' },
    ] },
  { id: 'bluetoothPiconet', file: 'bluetooth-piconet.json', topic: 'access', layers: [1, 2], actions: [], check: { kind: 'piconet', device: 'Notebook', min: 3 }, until: 6000,
    tour: [
      { sim: true, pause: true, highlight: 'Notebook', window: { device: 'Notebook', tab: 'bluetooth' } },
      { highlight: 'Smartphone' },
      { highlight: 'Tablet' },
    ] },
  { id: 'ble', file: 'ble-sensor.json', topic: 'access', layers: [1, 2], actions: [{ at: 2000, device: 'Smartphone', command: 'ble read Sensor' }], check: { kind: 'bleRead', device: 'Smartphone' }, until: 9000,
    tour: [
      { sim: true, pause: false, highlight: 'Smartphone', window: { device: 'Smartphone', tab: 'ble' } },
      { highlight: 'Sensor' },
    ] },
  { id: 'mesh', file: 'mesh-wlan.json', topic: 'access', layers: [1, 2], actions: [{ at: 4000, device: 'Notebook', command: 'ping 192.168.1.10' }], check: { kind: 'mesh', device: 'AP Dachstock', hops: 2 }, until: 12_000,
    tour: [
      { highlight: 'AP Erdgeschoss', window: { device: 'AP Erdgeschoss', tab: 'wlan' } },
      { highlight: 'AP Dachstock', window: { device: 'AP Dachstock', tab: 'wlan' } },
      { sim: true, pause: false, highlight: 'Notebook' },
    ] },
  { id: 'wlc', file: 'wlan-controller.json', topic: 'access', layers: [2, 7], actions: [{ at: 9000, device: 'Notebook Büro', command: 'ping 10.0.10.50' }], check: { kind: 'wlc', device: 'WLC', aps: 3, vlans: [10, 30] }, until: 16_000,
    tour: [
      { sim: false, highlight: 'WLC', window: { device: 'WLC', tab: 'wlans' } },
      { highlight: 'Switch PoE', window: { device: 'Switch PoE', tab: 'switching' } },
      { highlight: 'Core', window: { device: 'Core', tab: 'relay' } },
      { sim: true, pause: false, highlight: 'AP 1' },
      { highlight: 'WLC', window: { device: 'WLC', tab: 'aps' } },
      { action: { at: 0, device: 'Notebook Büro', command: 'ping 10.0.10.50' }, highlight: 'Notebook Büro', window: { device: 'WLC', tab: 'clients' } },
    ] },
  // Sicherheit
  { id: 'firewall', file: 'firewall.json', topic: 'security', layers: [3, 4], actions: [{ at: 600, device: 'Aussen', browse: 'http://203.0.113.80/' }, { at: 3000, device: 'Aussen', command: 'ping 192.168.1.10' }], check: { kind: 'browser', device: 'Aussen', contains: 'DMZ' }, until: 9000,
    tour: [
      { sim: false, highlight: 'Firewall' },
      { highlight: 'Firewall', window: { device: 'Firewall', tab: 'firewall' } },
      { sim: true, pause: false, action: { at: 0, device: 'Aussen', browse: 'http://203.0.113.80/' }, highlight: 'Webserver' },
      { action: { at: 0, device: 'Aussen', command: 'ping 192.168.1.10' }, highlight: 'Firewall' },
      { action: { at: 0, device: 'Büro-PC', command: 'ping 198.51.100.10' }, highlight: 'Büro-PC' },
      { highlight: 'Firewall', window: { device: 'Firewall', tab: 'firewall' } },
    ] },
  { id: 'dot1x', file: 'dot1x.json', topic: 'security', layers: [2, 7], actions: [{ at: 8000, device: 'PC 1', command: 'ping 192.168.1.5' }, { at: 8500, device: 'PC 2', command: 'ping 192.168.1.5' }], check: { kind: 'ping', device: 'PC 1' }, until: 16_000,
    tour: [
      { sim: false, highlight: 'RADIUS-Server', window: { device: 'RADIUS-Server', tab: 'services' } },
      { highlight: 'Switch', window: { device: 'Switch', tab: 'security' } },
      { highlight: 'PC 1', window: { device: 'PC 1', tab: 'general' } },
      { sim: true, pause: false, action: { at: 0, device: 'PC 1', command: 'ping 192.168.1.5' }, highlight: 'PC 1' },
      { action: { at: 0, device: 'PC 2', command: 'ping 192.168.1.5' }, highlight: 'PC 2' },
      { highlight: 'Switch', window: { device: 'Switch', tab: 'security' } },
    ] },
  { id: 'directory', file: 'directory.json', topic: 'security', layers: [7], actions: [], check: { kind: 'directory', device: 'PC 1', group: 'lernende' }, until: 8000,
    tour: [
      { sim: false, highlight: 'Verzeichnis', window: { device: 'Verzeichnis', tab: 'services' } },
      { highlight: 'PC 1', window: { device: 'PC 1', tab: 'general' } },
      { highlight: 'PC 2', window: { device: 'PC 2', tab: 'general' } },
      { sim: true, pause: false, highlight: 'PC 1' },
      { highlight: 'PC 2' },
    ] },
  { id: 'dhcpv6-pd', file: 'dhcpv6-pd.json', topic: 'routing', layers: [3, 7], actions: [], check: { kind: 'prefixDelegation', device: 'Heimrouter', prefix: '2001:db8:ff00::/56' }, until: 8000,
    tour: [
      { sim: false, highlight: 'Provider', window: { device: 'Provider', tab: 'addresses' } },
      { highlight: 'Heimrouter', window: { device: 'Heimrouter', tab: 'addresses' } },
      { sim: true, pause: false, highlight: 'Heimrouter', window: { device: 'Heimrouter', tab: 'state' } },
      { highlight: 'PC', window: { device: 'PC', tab: 'state' } },
    ] },
  { id: 'nat64', file: 'nat64.json', topic: 'routing', layers: [3, 7], actions: [{ at: 4000, device: 'IPv6-Client', command: 'ping 64:ff9b::192.0.2.10' }], check: { kind: 'ping', device: 'IPv6-Client' }, until: 14_000,
    tour: [
      { sim: false, highlight: 'NAT64-Gateway', window: { device: 'NAT64-Gateway', tab: 'nat' } },
      { highlight: 'IPv6-Client', window: { device: 'IPv6-Client', tab: 'state' } },
      { highlight: 'IPv4-Server', window: { device: 'IPv4-Server', tab: 'state' } },
      { sim: true, pause: false, highlight: 'IPv6-Client' },
    ] },
  {
    id: 'vxlan',
    file: 'vxlan.json',
    topic: 'switching',
    layers: [2, 3, 4],
    actions: [{ at: 12_000, device: 'PC Zürich', command: 'ping 192.168.10.22' }],
    check: { kind: 'ping', device: 'PC Zürich' },
    until: 22_000,
    tour: [
      { sim: false, highlight: 'Spine' },
      { highlight: 'Leaf Zürich', window: { device: 'Leaf Zürich', tab: 'switching' } },
      { sim: true, pause: false, highlight: 'Spine' },
      { action: { at: 0, device: 'PC Zürich', command: 'ping 192.168.10.22' }, highlight: 'Leaf Bern' },
      { highlight: 'Leaf Zürich' },
    ],
  },
  {
    id: 'datacenter',
    file: 'rechenzentrum.json',
    topic: 'routing',
    layers: [2, 3, 4],
    actions: [
      { at: 14_000, device: 'Web 1', command: 'ping 192.168.10.12' },
      { at: 15_000, device: 'DB 1', command: 'ping 192.168.20.12' },
    ],
    check: { kind: 'ping', device: 'Web 1' },
    until: 26_000,
    tour: [
      { sim: false, highlight: 'Spine 1' },
      { highlight: 'Leaf 1', window: { device: 'Leaf 1', tab: 'routing' } },
      { highlight: 'Leaf 2', window: { device: 'Leaf 2', tab: 'switching' } },
      { sim: true, pause: false, highlight: 'Spine 2' },
      { action: { at: 0, device: 'Web 1', command: 'ping 192.168.10.12' }, highlight: 'Web 2' },
      { action: { at: 0, device: 'DB 1', command: 'ping 192.168.20.12' }, highlight: 'DB 2' },
      { highlight: 'Leaf 1', window: { device: 'Leaf 1', tab: 'state' } },
    ],
  },
  {
    id: 'voipQos',
    file: 'voip-qos.json',
    topic: 'services',
    layers: [3, 4, 7],
    actions: [
      { at: 5000, device: 'PC Zürich', command: 'iperf -c 192.168.2.10 -u -b 4M -t 20' },
      { at: 6000, device: 'Telefon 201', command: 'call 202 8' },
    ],
    check: { kind: 'call', device: 'Telefon 201' },
    until: 20_000,
    tour: [
      { sim: false, highlight: 'Telefonanlage', window: { device: 'Telefonanlage', tab: 'voip' } },
      { highlight: 'Telefon 201', window: { device: 'Telefon 201', tab: 'voip' } },
      { highlight: 'Router Zürich', window: { device: 'Router Zürich', tab: 'qos' } },
      { sim: true, pause: false, action: { at: 0, device: 'PC Zürich', command: 'iperf -c 192.168.2.10 -u -b 4M -t 20' }, highlight: 'PC Zürich' },
      { action: { at: 0, device: 'Telefon 201', command: 'call 202 8' }, highlight: 'Telefon 202' },
      { highlight: 'Telefon 201', window: { device: 'Telefon 201', tab: 'voip' } },
      { highlight: 'Router Zürich' },
    ],
  },
  {
    id: 'pbx',
    file: 'telefonanlage.json',
    topic: 'services',
    layers: [7],
    actions: [
      { at: 5000, device: 'Telefon 204', command: 'call 200 4' },
      { at: 12_000, device: 'Telefon 201', command: 'call 203 4' },
      { at: 26_000, device: 'Telefon 203', command: 'call 800 10' },
    ],
    check: { kind: 'voicemail', device: 'Telefonanlage' },
    until: 40_000,
    tour: [
      { sim: false, highlight: 'Telefonanlage', window: { device: 'Telefonanlage', tab: 'voip' } },
      { sim: true, pause: false, action: { at: 0, device: 'Telefon 204', command: 'call 200 4' }, highlight: 'Telefon 201' },
      { highlight: 'Telefon 203', window: { device: 'Telefon 203', tab: 'voip' } },
      { action: { at: 0, device: 'Telefon 201', command: 'call 203 4' }, highlight: 'Telefon 203' },
      { highlight: 'Telefonanlage', window: { device: 'Telefonanlage', tab: 'voip' } },
      { action: { at: 0, device: 'Telefon 203', command: 'call 800 10' }, highlight: 'Telefon 203' },
    ],
  },
  {
    id: 'sipCrypto',
    file: 'sip-crypto.json',
    topic: 'services',
    layers: [7],
    actions: [{ at: 6000, device: 'Telefon 201', command: 'call 202 5' }],
    check: { kind: 'call', device: 'Telefon 201' },
    until: 14_000,
    tour: [
      { sim: false, highlight: 'Telefonanlage', window: { device: 'Telefonanlage', tab: 'voip' } },
      { highlight: 'Telefon 201', window: { device: 'Telefon 201', tab: 'voip' } },
      { sim: true, pause: false, action: { at: 0, device: 'Telefon 201', command: 'call 202 5' }, highlight: 'Telefon 202' },
      { highlight: 'Telefon 201', window: { device: 'Telefon 201', tab: 'state' } },
    ],
  },
  {
    id: 'voiceVlan',
    file: 'voice-vlan.json',
    topic: 'switching',
    layers: [2, 7],
    actions: [{ at: 9000, device: 'Telefon 201', command: 'call 202 4' }],
    check: { kind: 'call', device: 'Telefon 201' },
    until: 16_000,
    tour: [
      { sim: false, highlight: 'Core', window: { device: 'Core', tab: 'switching' } },
      { sim: true, pause: false, highlight: 'Telefon 201' },
      { highlight: 'Telefon 201', window: { device: 'Telefon 201', tab: 'state' } },
      { action: { at: 0, device: 'Telefon 201', command: 'call 202 4' }, highlight: 'Telefon 202' },
    ],
  },
  {
    id: 'sipProvider',
    file: 'sip-provider.json',
    topic: 'access',
    layers: [3, 4, 7],
    actions: [{ at: 8000, device: 'Telefon Muster', command: 'call 0311234520 8' }],
    check: { kind: 'call', device: 'Telefon Muster' },
    until: 22_000,
    tour: [
      { sim: false, highlight: 'SIP-Provider' },
      { highlight: 'Telefon Muster', window: { device: 'Telefon Muster', tab: 'voip' } },
      { sim: true, pause: false, highlight: 'Internet-Box Muster' },
      { highlight: 'SIP-Provider' },
      { action: { at: 0, device: 'Telefon Muster', command: 'call 0311234520 8' }, highlight: 'Telefon Beispiel' },
      { highlight: 'SIP-Provider' },
    ],
  },
  {
    id: 'poe',
    file: 'poe-buero.json',
    topic: 'switching',
    layers: [1],
    actions: [{ at: 600, device: 'PC Empfang', command: 'ping 192.168.10.51' }],
    check: { kind: 'ping', device: 'PC Empfang' },
    until: 8000,
    tour: [
      { sim: false, highlight: 'Switch PoE' },
      { highlight: 'Switch PoE', window: { device: 'Switch PoE', tab: 'poe' } },
      { highlight: 'AP Büro', window: { device: 'AP Büro', tab: 'poe' } },
      { sim: true, pause: false, action: { at: 0, device: 'PC Empfang', command: 'ping 192.168.10.51' }, highlight: 'Kamera Eingang' },
      { highlight: 'Switch PoE' },
    ],
  },
  {
    id: 'portChannel',
    file: 'port-channel.json',
    topic: 'switching',
    layers: [2],
    actions: [{ at: 4000, device: 'PC Büro', command: 'ping 192.168.1.22' }],
    check: { kind: 'ping', device: 'PC Büro' },
    until: 12_000,
    tour: [
      { sim: false, highlight: 'Switch Stock 1' },
      { highlight: 'Switch Stock 1', window: { device: 'Switch Stock 1', tab: 'switching' } },
      { sim: true, pause: false, highlight: 'Switch Stock 2' },
      { action: { at: 0, device: 'PC Büro', command: 'ping 192.168.1.22' }, highlight: 'PC Labor' },
      { highlight: 'Switch Stock 1' },
    ],
  },
  {
    id: 'firewallZones',
    file: 'firewall-zonen.json',
    topic: 'security',
    layers: [3, 4],
    actions: [
      { at: 600, device: 'Aussen', browse: 'http://192.168.20.80/' },
      { at: 2500, device: 'Aussen', command: 'ping 192.168.10.11' },
      { at: 5000, device: 'Gast-Notebook', command: 'ping 192.168.10.11' },
      { at: 8000, device: 'Gast-Notebook', browse: 'http://192.168.20.80/' },
    ],
    check: { kind: 'browser', device: 'Gast-Notebook', contains: 'DMZ' },
    until: 12_000,
    tour: [
      { sim: false, highlight: 'Firewall' },
      { highlight: 'Firewall', window: { device: 'Firewall', tab: 'firewall' } },
      { sim: true, pause: false, action: { at: 0, device: 'Aussen', browse: 'http://192.168.20.80/' }, highlight: 'Webserver' },
      { action: { at: 0, device: 'Aussen', command: 'ping 192.168.10.11' }, highlight: 'Firewall' },
      { highlight: 'Switch LAN', window: { device: 'Switch LAN', tab: 'acl' } },
      { action: { at: 0, device: 'Gast-Notebook', command: 'ping 192.168.10.11' }, highlight: 'Switch LAN' },
      { action: { at: 0, device: 'Gast-Notebook', browse: 'http://192.168.20.80/' }, highlight: 'Webserver' },
      { action: { at: 0, device: 'Büro-PC', command: 'ping 203.0.113.10' }, highlight: 'Büro-PC' },
    ],
  },
  {
    id: 'rzVerbund',
    file: 'rz-verbund.json',
    topic: 'routing',
    layers: [1, 2, 3, 4, 7],
    // Schaufenster: läuft in einer Schleife. Jede Aktion zeigt ein anderes Thema.
    actions: [
      { at: 3000, device: 'Web ZH 1', command: 'ping 10.2.20.10' },
      { at: 5000, device: 'Telefon 401', command: 'call 402 8' },
      { at: 7000, device: 'Monitoring ZH', browse: 'http://web.basel.rz.example/' },
      { at: 9000, device: 'PC Anna', browse: 'http://web.zuerich.rz.example/' },
      { at: 11_000, device: 'Notebook Sitzung', command: 'ping 10.2.10.25' },
      { at: 13_000, device: 'PC Anna', mail: { to: ['ben@rz.example'], subject: 'Sitzung Luzern', body: 'Die Sitzung ist um 14 Uhr im Büro Luzern.' } },
      { at: 15_000, device: 'PC Ben', browse: 'http://web.zuerich.rz.example/' },
      { at: 17_000, device: 'PC Ben', fetchMail: true },
      { at: 19_000, device: 'Web BE', command: 'nslookup telefon.rz.example' },
      { at: 21_000, device: 'Monitoring BS', command: 'ping 10.1.99.10' },
    ],
    check: { kind: 'mail', device: 'PC Ben', subject: 'Sitzung Luzern' },
    until: 26_000,
    tour: [
      { sim: false, highlight: 'Provider' },
      { highlight: 'Core ZH', window: { device: 'Core ZH', tab: 'switching' } },
      { highlight: 'Access A ZH', window: { device: 'Access A ZH', tab: 'switching' } },
      { highlight: 'Edge ZH', window: { device: 'Edge ZH', tab: 'vpn' } },
      { highlight: 'Firewall LU', window: { device: 'Firewall LU', tab: 'firewall' } },
      { highlight: 'PoE-Switch LU', window: { device: 'PoE-Switch LU', tab: 'poe' } },
      { sim: true, pause: false, action: { at: 0, device: 'Web ZH 1', command: 'ping 10.2.20.10' }, highlight: 'Edge BE' },
      { action: { at: 0, device: 'Telefon 401', command: 'call 402 8' }, highlight: 'Telefonanlage ZH' },
      { action: { at: 0, device: 'PC Anna', browse: 'http://web.zuerich.rz.example/' }, highlight: 'LB ZH', window: { device: 'LB ZH', tab: 'services' } },
      { action: { at: 0, device: 'Notebook Sitzung', command: 'ping 10.2.10.25' }, highlight: 'AP Büro' },
      { action: { at: 0, device: 'PC Anna', mail: { to: ['ben@rz.example'], subject: 'Sitzung Luzern', body: 'Die Sitzung ist um 14 Uhr im Büro Luzern.' } }, highlight: 'Mail BE' },
      { highlight: 'Monitoring ZH', window: { device: 'Monitoring ZH', tab: 'services' } },
      { highlight: 'Modem LU', window: { device: 'Modem LU', tab: 'state' } },
    ],
  },
  {
    id: 'verbund',
    file: 'klassen-verbund.json',
    topic: 'routing',
    layers: [3, 4, 7],
    actions: [
      { at: 1000, device: 'Team Rot: PC', command: 'ping 198.51.100.10' },
      { at: 4000, device: 'Zentrale', browse: 'http://203.0.113.10/' },
    ],
    check: { kind: 'browser', device: 'Zentrale', contains: 'Standort 2' },
    until: 12_000,
    tour: [
      { sim: false, highlight: 'Provider' },
      { highlight: 'Team Rot: Router', window: { device: 'Team Rot: Router', tab: 'routing' } },
      { sim: true, pause: false, action: { at: 0, device: 'Team Rot: PC', command: 'ping 198.51.100.10' }, highlight: 'Zentrale' },
      { action: { at: 0, device: 'Zentrale', browse: 'http://203.0.113.10/' }, highlight: 'Team Blau: Webserver' },
      { action: { at: 0, device: 'Zentrale', command: 'ping 203.0.113.18' }, highlight: 'Team Gelb: Router' },
    ],
  },
  {
    id: 'syslog',
    file: 'syslog.json',
    topic: 'security',
    layers: [4, 7],
    actions: [{ at: 1000, device: 'PC Büro', command: 'ping 192.168.10.50' }],
    check: { kind: 'syslog', device: 'Log-Server', msgid: 'SSHFAIL' },
    until: 15_000,
    tour: [
      { sim: false, highlight: 'Log-Server', window: { device: 'Log-Server', tab: 'services' } },
      { highlight: 'Router', window: { device: 'Router', tab: 'security' } },
      { sim: true, pause: false, highlight: 'Angreifer' },
      { highlight: 'Log-Server', window: { device: 'Log-Server', tab: 'services' } },
      { highlight: 'Router' },
    ],
  },
  { id: 'vpn', file: 'vpn.json', topic: 'security', layers: [3, 4], actions: [{ at: 1000, device: 'PC Zürich', command: 'ping 192.168.2.20' }], check: { kind: 'ping', device: 'PC Zürich', min: 3 }, until: 10_000,
    tour: [
      { sim: false, highlight: 'Internet' },
      { highlight: 'Router Zürich', window: { device: 'Router Zürich', tab: 'vpn' } },
      { highlight: 'Router Bern', window: { device: 'Router Bern', tab: 'vpn' } },
      { sim: true, pause: true, action: { at: 0, device: 'PC Zürich', command: 'ping 192.168.2.20' }, highlight: 'Router Zürich' },
      { pause: false, highlight: 'Internet' },
      { highlight: 'Router Zürich', window: { device: 'Router Zürich', tab: 'vpn' } },
      { action: { at: 0, device: 'PC Zürich', browse: 'http://192.168.2.20/' }, highlight: 'Server Bern' },
    ] },
  { id: 'cloud', file: 'cloud.json', topic: 'security', layers: [3, 4], actions: [{ at: 1500, device: 'PC Firma', command: 'ping 10.0.0.20' }], check: { kind: 'ping', device: 'PC Firma', min: 3 }, until: 11_000,
    tour: [
      { sim: false, highlight: 'Cloud', window: { device: 'Cloud', tab: 'vpn' } },
      { highlight: 'Firmen-Router', window: { device: 'Firmen-Router', tab: 'vpn' } },
      { highlight: 'Server Cloud', window: { device: 'Server Cloud', tab: 'state' } },
      { sim: true, pause: false, action: { at: 0, device: 'PC Firma', command: 'ping 10.0.0.20' }, highlight: 'Cloud' },
    ] },
  { id: 'wireguard', file: 'wireguard.json', topic: 'security', layers: [3, 7], actions: [{ at: 3000, device: 'Notebook Homeoffice', command: 'ping 10.0.0.20' }], check: { kind: 'ping', device: 'Notebook Homeoffice', min: 3 }, until: 12_000,
    tour: [
      { sim: false, highlight: 'Internet' },
      { highlight: 'Firmen-Gateway', window: { device: 'Firmen-Gateway', tab: 'vpn' } },
      { highlight: 'Notebook Homeoffice', window: { device: 'Notebook Homeoffice', tab: 'vpn' } },
      { sim: true, pause: true, action: { at: 0, device: 'Notebook Homeoffice', command: 'ping 10.0.0.20' }, highlight: 'Firmen-Gateway' },
      { pause: false, highlight: 'Internet' },
      { action: { at: 0, device: 'Notebook Homeoffice', browse: 'http://10.0.0.20/' }, highlight: 'Intranet-Server' },
    ] },
  // Betrieb: Uhrzeit, Überwachung, Sicherung
  { id: 'ntp', file: 'ntp.json', topic: 'services', layers: [4, 7], actions: [], check: { kind: 'ntp', device: 'PC Labor' }, until: 12_000,
    tour: [
      { sim: false, highlight: 'Zeitserver', window: { device: 'Zeitserver', tab: 'services' } },
      { highlight: 'Router', window: { device: 'Router', tab: 'operations' } },
      { sim: true, pause: false, highlight: 'PC Labor' },
      { highlight: 'Router', window: { device: 'Router', tab: 'operations' } },
      { highlight: 'Log-Server', window: { device: 'Log-Server', tab: 'services' } },
    ] },
  { id: 'snmp', file: 'snmp.json', topic: 'services', layers: [4, 7], actions: [], check: { kind: 'snmp', device: 'Überwachung', target: '192.168.10.1' }, until: 15_000,
    tour: [
      { sim: false, highlight: 'Router', window: { device: 'Router', tab: 'operations' } },
      { highlight: 'Überwachung', window: { device: 'Überwachung', tab: 'services' } },
      { sim: true, pause: false, highlight: 'Überwachung', window: { device: 'Überwachung', tab: 'services' } },
      { highlight: 'Router' },
    ] },
  { id: 'flow', file: 'flussdaten.json', topic: 'services', layers: [4, 7], actions: [{ at: 1000, device: 'PC 1', command: 'ping 192.168.2.11' }], check: { kind: 'flow', device: 'Collector' }, until: 12_000,
    tour: [
      { sim: false, highlight: 'Router 1', window: { device: 'Router 1', tab: 'operations' } },
      { highlight: 'Collector', window: { device: 'Collector', tab: 'services' } },
      { sim: true, pause: false, action: { at: 0, device: 'PC 1', command: 'ping 192.168.2.11' }, highlight: 'Collector', window: { device: 'Collector', tab: 'services' } },
      { highlight: 'Router 1' },
    ] },
  { id: 'metrics', file: 'kennzahlen.json', topic: 'services', layers: [4, 7], actions: [], check: { kind: 'metrics', device: 'Metrik-Server', target: '192.168.10.10' }, until: 12_000,
    tour: [
      { sim: false, highlight: 'Web-Server', window: { device: 'Web-Server', tab: 'services' } },
      { highlight: 'Metrik-Server', window: { device: 'Metrik-Server', tab: 'services' } },
      { sim: true, pause: false, highlight: 'Metrik-Server', window: { device: 'Metrik-Server', tab: 'services' } },
      { highlight: 'Web-Server' },
    ] },
  { id: 'telemetry', file: 'telemetrie.json', topic: 'services', layers: [4, 7], actions: [{ at: 1000, device: 'PC 1', command: 'ping 192.168.10.30' }], check: { kind: 'telemetry', device: 'Collector' }, until: 12_000,
    tour: [
      { sim: false, highlight: 'Router', window: { device: 'Router', tab: 'operations' } },
      { highlight: 'Collector', window: { device: 'Collector', tab: 'services' } },
      { sim: true, pause: false, highlight: 'Collector', window: { device: 'Collector', tab: 'services' } },
      { highlight: 'Router', window: { device: 'Router', tab: 'operations' } },
    ] },
  { id: 'netconf', file: 'netconf.json', topic: 'services', layers: [7], actions: [{ at: 2000, device: 'PC 1', command: 'netconf 192.168.10.1 admin:secret get-config' }, { at: 4000, device: 'PC 1', command: 'netconf 192.168.10.1 admin:secret edit-config /system/config/hostname Kern-R1' }], check: { kind: 'netconf', device: 'PC 1' }, until: 9000,
    tour: [
      { sim: false, highlight: 'Router', window: { device: 'Router', tab: 'operations' } },
      { highlight: 'PC 1', window: { device: 'PC 1', tab: 'terminal' } },
      { sim: true, pause: false, highlight: 'PC 1', window: { device: 'PC 1', tab: 'terminal' } },
      { highlight: 'Router', window: { device: 'Router', tab: 'operations' } },
    ] },
  { id: 'lldp', file: 'lldp.json', topic: 'services', layers: [2], actions: [], check: { kind: 'lldp', device: 'SW-Kern', neighbor: 'Router' }, until: 8000,
    tour: [
      { sim: false, highlight: 'SW-Kern', window: { device: 'SW-Kern', tab: 'operations' } },
      { sim: true, pause: false, highlight: 'SW-Kern', window: { device: 'SW-Kern', tab: 'operations' } },
      { highlight: 'Router', window: { device: 'Router', tab: 'operations' } },
      { highlight: 'SW-Links', window: { device: 'SW-Links', tab: 'operations' } },
    ] },
  { id: 'nmsMap', file: 'nms-map.json', topic: 'services', layers: [2], actions: [], check: { kind: 'topologyMatches' }, until: 10_000,
    tour: [
      { sim: false, highlight: 'Überwachung', window: { device: 'Überwachung', tab: 'services' } },
      { sim: true, pause: false, highlight: 'Überwachung', window: { device: 'Überwachung', tab: 'services' } },
      { highlight: 'Access Point', window: { device: 'Access Point', tab: 'operations' } },
      { highlight: 'Notebook', window: { device: 'Notebook', tab: 'operations' } },
    ] },
  { id: 'span', file: 'span.json', topic: 'services', layers: [2], actions: [{ at: 1500, device: 'PC 1', command: 'ping 192.168.10.30' }], check: { kind: 'mirror', analyzer: 'Analyse', source: 'PC 1', target: 'Server' }, until: 8000,
    tour: [
      { sim: false, highlight: 'SW', window: { device: 'SW', tab: 'operations' } },
      { sim: true, pause: true, action: { at: 0, device: 'PC 1', command: 'ping 192.168.10.30' }, highlight: 'PC 1' },
      { highlight: 'Analyse', window: { device: 'Analyse', tab: 'analysis' } },
      { highlight: 'SW', window: { device: 'SW', tab: 'operations' } },
    ] },
  { id: 'sla', file: 'sla.json', topic: 'services', layers: [3], actions: [], check: { kind: 'sla', device: 'Router', target: 'Server' }, until: 14000,
    tour: [
      { sim: false, highlight: 'Router', window: { device: 'Router', tab: 'operations' } },
      { sim: true, pause: false, highlight: 'Router', window: { device: 'Router', tab: 'operations' } },
      { highlight: 'Server', window: { device: 'Router', tab: 'operations' } },
      { highlight: 'Router', window: { device: 'Router', tab: 'operations' } },
    ] },
  { id: 'tftp', file: 'tftp.json', topic: 'services', layers: [4, 7], actions: [{ at: 1000, device: 'Router', tftp: { op: 'put', server: '192.168.10.30', file: 'Router-confg' } }], check: { kind: 'file', device: 'TFTP-Server', file: 'config' }, until: 8000,
    tour: [
      { sim: false, highlight: 'TFTP-Server', window: { device: 'TFTP-Server', tab: 'services' } },
      { sim: true, pause: false, action: { at: 0, device: 'Router', tftp: { op: 'put', server: '192.168.10.30', file: 'Router-confg' } }, highlight: 'Router' },
      { highlight: 'TFTP-Server', window: { device: 'TFTP-Server', tab: 'services' } },
      { highlight: 'Router' },
    ] },
  { id: 'backup', file: 'datensicherung.json', topic: 'services', layers: [4, 7], actions: [], check: { kind: 'file', device: 'Sicherungsserver', file: 'backup' }, until: 12_000,
    tour: [
      { sim: false, highlight: 'Webserver', window: { device: 'Webserver', tab: 'services' } },
      { sim: true, pause: false, highlight: 'Sicherungsserver', window: { device: 'Sicherungsserver', tab: 'services' } },
      { highlight: 'Webserver', window: { device: 'Webserver', tab: 'services' } },
    ] },
  { id: 'fileshare', file: 'fileshare.json', topic: 'services', layers: [4, 7], actions: [{ at: 2000, device: 'PC 1', command: 'smb 192.168.10.20 projekte' }], check: { kind: 'fileshare', device: 'PC 1' }, until: 9000,
    tour: [
      { sim: false, highlight: 'NAS', window: { device: 'NAS', tab: 'services' } },
      { sim: true, pause: false, action: { at: 0, device: 'PC 1', command: 'smb 192.168.10.20 projekte' }, highlight: 'PC 1' },
      { highlight: 'NAS', window: { device: 'NAS', tab: 'services' } },
      { highlight: 'PC 1' },
    ] },
  { id: 'securedns', file: 'securedns.json', topic: 'services', layers: [7], actions: [{ at: 1500, device: 'PC 1', command: 'nslookup web.schule.example 192.168.10.53' }, { at: 4000, device: 'PC 1', command: 'doh 192.168.10.53 web.schule.example' }], check: { kind: 'securedns', device: 'PC 1' }, until: 11000,
    tour: [
      { sim: false, highlight: 'DNS', window: { device: 'DNS', tab: 'services' } },
      { sim: true, pause: false, action: { at: 0, device: 'PC 1', command: 'nslookup web.schule.example 192.168.10.53' }, highlight: 'PC 1' },
      { sim: true, pause: false, action: { at: 0, device: 'PC 1', command: 'doh 192.168.10.53 web.schule.example' }, highlight: 'PC 1' },
      { highlight: 'PC 1' },
    ] },
  { id: 'certificates', file: 'certificates.json', topic: 'security', layers: [7], actions: [{ at: 1500, device: 'PC 1', command: 'ocsp 192.168.10.9 2' }, { at: 4000, device: 'PC 1', command: 'ocsp 192.168.10.9 3' }], check: { kind: 'ocsp', device: 'PC 1', status: 'revoked' }, until: 9000,
    tour: [
      { sim: false, highlight: 'CA', window: { device: 'CA', tab: 'services' } },
      { sim: true, pause: false, action: { at: 0, device: 'PC 1', command: 'ocsp 192.168.10.9 2' }, highlight: 'PC 1' },
      { sim: true, pause: false, action: { at: 0, device: 'PC 1', command: 'ocsp 192.168.10.9 3' }, highlight: 'CA' },
      { highlight: 'PC 1' },
    ] },
  { id: 'https', file: 'https.json', topic: 'security', layers: [7], actions: [{ at: 1500, device: 'PC 1', browse: 'https://www.schule.example/' }], check: { kind: 'httpsSecure', device: 'PC 1' }, until: 9000,
    tour: [
      { sim: false, highlight: 'Webserver', window: { device: 'Webserver', tab: 'services' } },
      { highlight: 'CA', window: { device: 'CA', tab: 'services' } },
      { sim: true, pause: false, action: { at: 0, device: 'PC 1', browse: 'https://www.schule.example/' }, highlight: 'PC 1' },
      { highlight: 'PC 1' },
    ] },
  { id: 'https-proxy', file: 'https-proxy.json', topic: 'security', layers: [7], actions: [{ at: 1500, device: 'PC 1', browse: 'https://shop.schule.example/index.html' }], check: { kind: 'httpsSecure', device: 'PC 1' }, until: 9000,
    tour: [
      { sim: false, highlight: 'Proxy', window: { device: 'Proxy', tab: 'services' } },
      { highlight: 'Backend', window: { device: 'Backend', tab: 'services' } },
      { sim: true, pause: false, action: { at: 0, device: 'PC 1', browse: 'https://shop.schule.example/index.html' }, highlight: 'PC 1' },
      { highlight: 'Proxy' },
    ] },
];

/** Projektdatei einer Demo (Text, wie in docs/beispiele/). */
export function demoProject(demo: Demo): string | undefined {
  const key = Object.keys(files).find((k) => k.endsWith(`/${demo.file}`));
  return key ? files[key] : undefined;
}

/** Desktop-Anwendung, die eine Aktion zeigt. */
export function demoApp(action: DemoAction): 'terminal' | 'browser' | 'mail' | 'phone' {
  // Anruf: das Telefon selbst zeigen (Anzeige mit Gesprächsqualität).
  if ('command' in action && /^call\s/i.test(action.command)) return 'phone';
  if ('tftp' in action) return 'terminal';
  return 'browse' in action ? 'browser' : 'mail' in action || 'fetchMail' in action ? 'mail' : 'terminal';
}
