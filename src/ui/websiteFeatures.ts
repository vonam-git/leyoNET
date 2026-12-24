// Datenquelle der Funktions-Kacheln auf der Startseite (leyonet.ch). Einzige Quelle der
// Wahrheit: `npm run website` erzeugt daraus die Liste in index.html (de) und en/index.html (en),
// der Release prüft, dass die Seiten dazu passen. Neue Funktion → hier eine Karte ergänzen.

export type FeatureCat = 'build' | 'switching' | 'routing' | 'services' | 'wireless' | 'security' | 'ops' | 'teach';

export interface FeatureCard {
  cat: FeatureCat;
  /** Ab welchem Funktionsprofil sichtbar (1–5); fehlt bei Unterrichts-Kacheln ohne Profil. */
  p?: number;
  /** Mit «neu» markieren (neueste Version); Filter «Neu» zeigt diese. */
  neu?: boolean;
  de: { title: string; body: string };
  en: { title: string; body: string };
}

/** Anzeigename der Kategorie je Sprache (= Beschriftung der Filter-Chips). */
export const FEATURE_CATS: Record<FeatureCat, { de: string; en: string }> = {
  build: { de: 'Netze bauen', en: 'Building' },
  switching: { de: 'Switching', en: 'Switching' },
  routing: { de: 'Routing', en: 'Routing' },
  services: { de: 'Dienste', en: 'Services' },
  wireless: { de: 'WLAN und Telefonie', en: 'Wireless and voice' },
  security: { de: 'Sicherheit', en: 'Security' },
  ops: { de: 'Betrieb', en: 'Operations' },
  teach: { de: 'Unterricht', en: 'Teaching' },
};

export const FEATURE_CARDS: FeatureCard[] = [
  { cat: 'build', p: 1, de: { title: '15 Gerätetypen', body: 'Notebook, PC, Server, Client-Gruppe bis 500 PCs, IP-Telefon, Kamera, Switch, Layer-3-Switch, Router, Firewall, Access Point, WLAN-Controller, Modem, Internet-Box und Provider.' }, en: { title: '15 device types', body: 'Notebook, PC, server, client group of up to 500 PCs, IP phone, camera, switch, layer 3 switch, router, firewall, access point, WLAN controller, modem, home gateway and provider.' } },
  { cat: 'build', p: 2, de: { title: 'Sieben Verbindungsarten', body: 'Twisted Pair, Glasfaser, Funk, seriell mit PPP, Koax mit DOCSIS, DSL und Mobilfunk. Jedes Kabelende mit Link-LED, Kabel lassen sich beschädigen.' }, en: { title: 'Seven link types', body: 'Twisted pair, fibre, wireless, serial with PPP, coax with DOCSIS, DSL and cellular. Every cable end has a link LED, cables can be damaged.' } },
  { cat: 'build', p: 2, de: { title: 'Stockwerke, Rack und Doku', body: 'Bereiche mit berechnetem Netz, VLAN-Farben, Stockwerke, Rack- und Frontansicht, Adressplan als CSV, Kosten in CHF, EUR oder USD.' }, en: { title: 'Floors, rack and docs', body: 'Areas with computed networks, VLAN colours, floors, rack and front views, address plan as CSV, costs in CHF, EUR or USD.' } },
  { cat: 'build', p: 1, de: { title: 'Pakete Byte für Byte', body: 'Paketliste mit Anzeigefilter wie in Wireshark, OSI-Ansicht, Aufbau nach Norm, Hex-Ansicht, Export als pcapng. Zeitlupe und Einzelschritt.' }, en: { title: 'Packets byte by byte', body: 'Packet list with Wireshark-style display filters, OSI view, header layout per standard, hex view, pcapng export. Slow motion and single step.' } },
  { cat: 'switching', p: 3, de: { title: 'VLANs und Trunks', body: 'Access- und Trunk-Ports mit 802.1Q, Router-on-a-Stick, Layer-3-Switch mit SVIs und DHCP-Relay.' }, en: { title: 'VLANs and trunks', body: 'Access and trunk ports with 802.1Q, router on a stick, layer 3 switch with SVIs and DHCP relay.' } },
  { cat: 'switching', p: 3, de: { title: 'Spanning Tree und Rapid STP', body: 'Root-Wahl per BPDU, blockierte Ports, schnelle Umschaltung. Ohne STP zeigt leyoNET den Broadcast-Sturm.' }, en: { title: 'Spanning tree and rapid STP', body: 'Root election via BPDUs, blocked ports, fast convergence. Without STP, leyoNET shows the broadcast storm.' } },
  { cat: 'switching', p: 4, de: { title: 'LACP, VXLAN und ACLs', body: 'Port-Channel mit LACP, VLANs über geroutete Netze mit VXLAN, Zugriffslisten mit Trefferzählern.' }, en: { title: 'LACP, VXLAN and ACLs', body: 'Port channels with LACP, VLANs across routed networks with VXLAN, access lists with hit counters.' } },
  { cat: 'routing', p: 2, de: { title: 'Statisch oder automatisch', body: 'Statische Routen mit Distanz und Metrik, Reserve-Routen, und für Einsteiger ein Häkchen «automatisch routen».' }, en: { title: 'Static or automatic', body: 'Static routes with distance and metric, floating routes, and for beginners a single «route automatically» checkbox.' } },
  { cat: 'routing', p: 4, de: { title: 'OSPF, RIP und BGP', body: 'OSPFv2 mit SPF nach Dijkstra, OSPFv3, RIP v2, RIPng und BGP-4 über TCP 179. Konfiguration per Formular oder Befehlszeile.' }, en: { title: 'OSPF, RIP and BGP', body: 'OSPFv2 with Dijkstra SPF, OSPFv3, RIP v2, RIPng and BGP-4 over TCP 179. Configure in a form or on the command line.' } },
  { cat: 'routing', p: 4, de: { title: 'IPv6 komplett', body: 'Dual Stack oder nur IPv6, SLAAC, DHCPv6, Neighbor Discovery, OSPFv3, DS-Lite. Dazu ein eigener Online-Kurs.' }, en: { title: 'IPv6 throughout', body: 'Dual stack or IPv6 only, SLAAC, DHCPv6, neighbour discovery, OSPFv3, DS-Lite. Plus a dedicated online course.' } },
  { cat: 'routing', p: 4, de: { title: 'VRRP, ECMP und VRF', body: 'Virtuelle Gateways mit VRRP, Lastverteilung über gleich gute Wege, getrennte Routingtabellen auf einem Router.' }, en: { title: 'VRRP, ECMP and VRF', body: 'Virtual gateways with VRRP, load sharing over equal-cost paths, separate routing tables on one router.' } },
  { cat: 'routing', p: 3, de: { title: 'NAT in allen Formen', body: 'PAT, statisches SNAT und DNAT, Portweiterleitung, 1:1-NAT, CGNAT beim Provider, NAT-Tabelle mit Art jedes Eintrags.' }, en: { title: 'NAT in every form', body: 'PAT, static SNAT and DNAT, port forwarding, 1:1 NAT, carrier-grade NAT at the provider, NAT table with the kind of every entry.' } },
  { cat: 'routing', p: 4, neu: true, de: { title: 'IPv6-Übergang: PD, NAT64/DNS64', body: 'Präfix-Delegation (DHCPv6-PD) verteilt ganze /64 ans Netz; NAT64 und DNS64 lassen IPv6-only-Geräte noch IPv4-Dienste erreichen.' }, en: { title: 'IPv6 transition: PD, NAT64/DNS64', body: 'Prefix delegation (DHCPv6-PD) hands whole /64s to the network; NAT64 and DNS64 let IPv6-only devices still reach IPv4 services.' } },
  { cat: 'routing', p: 4, neu: true, de: { title: 'SD-WAN', body: 'Mehrere Uplinks mit richtlinienbasierter Pfadwahl: Verkehr nach Protokoll, Port oder DSCP über die bevorzugte Leitung lenken – mit Lastverteilung und Ausfallsicherung.' }, en: { title: 'SD-WAN', body: 'Several uplinks with policy-based path selection: steer traffic by protocol, port or DSCP over the preferred line – with load sharing and failover.' } },
  { cat: 'services', p: 1, de: { title: 'DHCP und DNS', body: 'DHCP-Server, Reservierungen, Relay. DNS-Zonen mit A- und MX-Einträgen, Cache mit TTL, nslookup.' }, en: { title: 'DHCP and DNS', body: 'DHCP server, reservations, relay. DNS zones with A and MX records, cache with TTL, nslookup.' } },
  { cat: 'services', p: 2, de: { title: 'Web und E-Mail', body: 'HTTP/1.1 bytegenau mit eigenem Browser und editierbaren Seiten, Load Balancer, SMTP, POP3 und IMAP mit ganzem Protokolldialog.' }, en: { title: 'Web and e-mail', body: 'Byte-exact HTTP/1.1 with its own browser and editable pages, load balancer, SMTP, POP3 and IMAP with the full protocol dialogue.' } },
  { cat: 'services', p: 2, de: { title: 'TCP zum Zuschauen', body: 'Drei-Wege-Handshake, Sequenznummern, Segmentierung, Wiederholung, Abbau mit FIN. «Follow TCP Stream» in der Paketliste.' }, en: { title: 'TCP to watch', body: 'Three-way handshake, sequence numbers, segmentation, retransmission, teardown with FIN. «Follow TCP stream» in the packet list.' } },
  { cat: 'services', p: 5, neu: true, de: { title: 'Container-Netze', body: 'Ein Server betreibt Container in einem internen Bridge-Netz; über veröffentlichte Ports (DNAT) sind ihre Dienste von aussen erreichbar, nach aussen teilen sie die Host-Adresse (NAT).' }, en: { title: 'Container networks', body: 'A server runs containers on an internal bridge network; their services are reachable from outside via published ports (DNAT), and outward they share the host address (NAT).' } },
  { cat: 'wireless', p: 2, de: { title: 'WLAN mit Mesh und Roaming', body: 'SSID, WPA2, Band und Kanal; Signal nach Abstand und Stockwerk, Mesh über Funk, Roaming zwischen Access Points.' }, en: { title: 'WLAN with mesh and roaming', body: 'SSID, WPA2, band and channel; signal by distance and floor, mesh over the air, roaming between access points.' } },
  { cat: 'wireless', p: 4, de: { title: 'WLAN-Controller', body: 'Profile, AP-Gruppen und Verwaltungsadresse. Access Points treten per CAPWAP bei (DHCP Option 43 oder fest), schalten SSIDs lokal in VLANs und arbeiten weiter, wenn der Controller ausfällt.' }, en: { title: 'WLAN controller', body: 'Profiles, AP groups and management address. Access points join via CAPWAP (DHCP option 43 or static), switch SSIDs locally into VLANs and keep working when the controller fails.' } },
  { cat: 'wireless', p: 3, de: { title: 'Power over Ethernet', body: 'PoE Typ 1 bis 4 mit Budget in Watt; Telefone, Kameras und Access Points als gespeiste Geräte.' }, en: { title: 'Power over Ethernet', body: 'PoE types 1 to 4 with a power budget; phones, cameras and access points as powered devices.' } },
  { cat: 'wireless', p: 3, de: { title: 'Telefonie und QoS', body: 'SIP-Telefonanlage, RTP mit G.711, Messung von Verlust, Laufzeit und Jitter; DSCP, Warteschlangen und Engpässe.' }, en: { title: 'Voice and QoS', body: 'SIP PBX, RTP with G.711, measurement of loss, delay and jitter; DSCP, queues and bottlenecks.' } },
  { cat: 'security', p: 3, de: { title: 'Firewall und VPN', body: 'Zonen, Regeln mit Zustand, IPsec-Tunnel mit IKEv2 und ESP zwischen Standorten.' }, en: { title: 'Firewall and VPN', body: 'Zones, stateful rules, IPsec tunnels with IKEv2 and ESP between sites.' } },
  { cat: 'security', p: 3, de: { title: 'Angriffe und Abwehr-Einsatz', body: 'ARP-Spoofing, falscher DHCP-Server, Portscan, SYN-Flood und Passwort-Raten nach STRIDE; Einsatzkarte mit Zeitmesser und Rangliste.' }, en: { title: 'Attacks and incident response', body: 'ARP spoofing, rogue DHCP server, port scan, SYN flood and password guessing by STRIDE; response card with timer and leaderboard.' } },
  { cat: 'security', p: 4, de: { title: 'Switch-Schutz', body: 'DHCP-Snooping, Port-Sicherheit und IP Source Guard gegen falsche Server, MAC-Flooding und gefälschte Adressen.' }, en: { title: 'Switch protection', body: 'DHCP snooping, port security and IP source guard against rogue servers, MAC flooding and spoofed addresses.' } },
  { cat: 'security', p: 5, neu: true, de: { title: 'Verzeichnisdienst (LDAP, Kerberos)', body: 'Benutzer und Gruppen zentral auf einem Server. Geräte melden sich per LDAP (einfache Anmeldung) oder Kerberos (Single Sign-on mit Tickets) an – angebunden an Geräte-Login und 802.1X.' }, en: { title: 'Directory service (LDAP, Kerberos)', body: 'Users and groups centrally on a server. Devices sign in via LDAP (simple bind) or Kerberos (single sign-on with tickets) – tied into device login and 802.1X.' } },
  { cat: 'security', p: 4, neu: true, de: { title: 'Site-to-Cloud-VPN', body: 'Ein generischer Cloud-Standort mit eigenem Netz wird per Site-to-Site-VPN (IPsec oder WireGuard) sicher ans Firmennetz gekoppelt.' }, en: { title: 'Site-to-cloud VPN', body: 'A generic cloud site with its own network is securely linked to the company network via a site-to-site VPN (IPsec or WireGuard).' } },
  { cat: 'ops', p: 3, de: { title: 'Befehlszeile wie im Rack', body: 'Router, Switches, Firewalls, Controller und Access Points mit Befehlszeile, Tab und ?; SSH vom PC aus.' }, en: { title: 'Command line like in the rack', body: 'Routers, switches, firewalls, controllers and access points with a command line, Tab and ?; SSH from a PC.' } },
  { cat: 'ops', p: 3, de: { title: 'Syslog, NTP und SNMP', body: 'Ereignisse an den Syslog-Server, Uhren per NTP stellen, Geräte per SNMP überwachen und Traps empfangen.' }, en: { title: 'Syslog, NTP and SNMP', body: 'Events to a syslog server, clocks set by NTP, devices monitored by SNMP with traps.' } },
  { cat: 'ops', p: 3, de: { title: 'TFTP und Datensicherung', body: 'Konfigurationen per TFTP sichern und zurückholen, Sicherungsjobs auf Servern, Wiederherstellen nach dem Brand.' }, en: { title: 'TFTP and backup', body: 'Back up and restore configurations via TFTP, backup jobs on servers, restore after the fire.' } },
  { cat: 'ops', p: 4, neu: true, de: { title: 'Monitoring-Dashboard', body: 'Ein Dashboard fasst das bestehende Netzmanagement zusammen: Kennzahlen, Verfügbarkeit und Alarme aus SNMP, Flussdaten, Metriken und Telemetrie auf einen Blick.' }, en: { title: 'Monitoring dashboard', body: 'A dashboard brings the existing network management together: metrics, availability and alarms from SNMP, flow data, metrics and telemetry at a glance.' } },
  { cat: 'teach', de: { title: '110 Übungen mit Prüfung', body: 'Von einem bis fünf Sternen, mit Arbeitsblatt als PDF, Reihen für M117, M129 und M145 und Fehlersuche-Aufgaben.' }, en: { title: '110 checked exercises', body: 'From one to five stars, with a PDF worksheet, series for modules 117, 129 and 145 and troubleshooting tasks.' } },
  { cat: 'teach', de: { title: 'Fünf Profile', body: 'Vom ersten Lehrjahr bis zum Studium: Jedes Profil blendet ein, was die Klasse schon kennt.' }, en: { title: 'Five profiles', body: 'From first-year apprentices to university: each profile shows what the class already knows.' } },
  { cat: 'teach', de: { title: 'Klassen und Verbund', body: 'Live-Übersicht der Klasse, Hilferufe, gemeinsamer Verbund mit Dashboard für den Beamer.' }, en: { title: 'Classes and federation', body: 'Live overview of the class, help requests, a shared federation with a dashboard for the projector.' } },
  { cat: 'teach', de: { title: 'Prüfungen mit Note', body: 'Codes je Platz, Varianten, Nachteilsausgleich, Auswertung mit Teilpunkten und Note, Freigabe der Resultate über den Platz-Code.' }, en: { title: 'Exams with grades', body: 'Codes per seat, variants, extra time, marking with partial points and grade, results released via the seat code.' } },
  { cat: 'teach', de: { title: '81 Demo-Netze', body: 'Zu jedem Protokoll ein fertiges Netz, viele mit Führung Schritt für Schritt durch einen Avatar.' }, en: { title: '81 demo networks', body: 'A ready-made network for every protocol, many with a step-by-step guided tour by an avatar.' } },
];

/** Eine Kachel als HTML-Zeilen (Einrückung wie in index.html: Karten auf 10 Spalten). */
function renderCard(c: FeatureCard, lang: 'de' | 'en'): string {
  const abProfil = lang === 'de' ? 'ab Profil' : 'from profile';
  const neuLabel = lang === 'de' ? 'neu' : 'new';
  const tx = c[lang];
  const pBadge = c.p ? `<span class="feat-p" title="${abProfil} ${c.p}">P${c.p}</span>` : '';
  const neuBadge = c.neu ? `<span class="feat-new">${neuLabel}</span>` : '';
  return [
    `          <li class="feat" data-cat="${c.cat}"${c.neu ? ' data-new' : ''}>`,
    `            <span class="feat-meta"><span class="feat-cat">${FEATURE_CATS[c.cat][lang]}</span>${pBadge}${neuBadge}</span>`,
    `            <h3>${tx.title}</h3>`,
    `            <p>${tx.body}</p>`,
    `          </li>`,
  ].join('\n');
}

/** Die ganze Kachelliste (ohne das umschliessende <ul>) in der Sprache. */
export function renderFeatureGrid(lang: 'de' | 'en'): string {
  return FEATURE_CARDS.map((c) => renderCard(c, lang)).join('\n');
}

/** Die Funktions-Kacheln in einer Startseite durch die aus den Daten erzeugten ersetzen. */
export function syncFeatures(html: string, lang: 'de' | 'en'): string {
  return html.replace(/(<ul class="feat-grid" data-feat-grid>)[\s\S]*?<\/ul>/, `$1\n${renderFeatureGrid(lang)}\n        </ul>`);
}
