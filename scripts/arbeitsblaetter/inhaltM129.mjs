// Arbeitsblätter zu den Katalog-Übungen «Modul 129» (catalogM129.ts).
// Aufbau wie inhalt.mjs: `answer` steht nur in der Musterlösung (_mL.pdf).
// Nur Zeichen aus WinAnsi verwenden (keine Pfeile).

const M129 = { module: 'Modul 129', series: 'M129' };

const subnetFields = (prefix, s) => [
  { label: 'Netzadresse mit CIDR', name: `${prefix}netz`, answer: s.net },
  { label: 'Subnetzmaske', name: `${prefix}maske`, answer: s.mask },
  { label: 'Kleinster Host', name: `${prefix}min`, answer: s.first },
  { label: 'Grösster Host', name: `${prefix}max`, answer: s.last },
  { label: 'Broadcast', name: `${prefix}bc`, answer: s.bc },
  { label: 'Router (Gateway)', name: `${prefix}router`, answer: s.router },
];

export const M129_SHEETS = [
  // --- Subnetting ---------------------------------------------------------------------
  {
    ...M129,
    file: 'M129_Subnetting',
    block: 'IP-Subnetting',
    title: 'IP-Subnetting',
    subtitle: 'Netze aufteilen, nach Bedarf planen, Fehler finden · Richtzeit 90 Minuten',
    entries: ['m129-sub-a1', 'm129-sub-a2', 'm129-sub-a3'],
    projects: ['M129_Subnetting_A1', 'M129_Subnetting_A2', 'M129_Subnetting_A3'],
    intro: [
      { p: 'Ein Unternehmen bekommt meist einen einzigen Adressblock. Mit **Subnetting** teilt man ihn in kleinere Netze auf: Jede Abteilung erhält ihr eigenes Netz, der Router verbindet sie. Dazu «leiht» man Bits aus dem Host-Teil der Adresse für den Netz-Teil.' },
      { tip: 'Hilfsmittel in leyoNET: Werkzeuge » Subnetzrechner. Rechne zuerst selbst und kontrolliere danach.' },
    ],
    sections: [
      {
        id: 'a1',
        heading: 'Auftrag 1 – Vier gleich grosse Subnetze',
        stars: 2,
        catalog: 'Subnetting – Auftrag 1: Vier gleich grosse Subnetze',
        blocks: [
          { p: 'Die Firma erhält das Netz **192.168.40.0/24** und braucht vier gleich grosse Subnetze, in dieser Reihenfolge: Verwaltung, Produktion, Verkauf, Lager. Kabel und Geräte sind im Startnetz vorbereitet.' },
          {
            list: [
              'Der Router («Router Firma») erhält in jedem Subnetz die **kleinste Host-Adresse**.',
              'Die beiden PCs einer Abteilung erhalten die Adressen **.10 und .11 im Subnetz** (Beispiel Produktion: 64 + 10 = 192.168.40.74 und .75).',
              'Gateway der PCs ist der Router-Anschluss in ihrem Subnetz.',
            ],
          },
          { h: 'Vorüberlegung' },
          {
            fields: [
              { label: 'Geliehene Bits', name: 'bits', answer: '2 (2 hoch 2 = 4 Subnetze)' },
              { label: 'Neue Präfixlänge', name: 'prefix', answer: '/26' },
              { label: 'Adressen pro Subnetz', name: 'adressen', answer: '64' },
              { label: 'Hosts pro Subnetz', name: 'hosts', answer: '62' },
            ],
          },
          { h: 'Verwaltung' },
          { fields: subnetFields('vw_', { net: '192.168.40.0/26', mask: '255.255.255.192', first: '192.168.40.1', last: '192.168.40.62', bc: '192.168.40.63', router: '192.168.40.1' }) },
          { h: 'Produktion' },
          { fields: subnetFields('pr_', { net: '192.168.40.64/26', mask: '255.255.255.192', first: '192.168.40.65', last: '192.168.40.126', bc: '192.168.40.127', router: '192.168.40.65' }) },
          { h: 'Verkauf' },
          { fields: subnetFields('vk_', { net: '192.168.40.128/26', mask: '255.255.255.192', first: '192.168.40.129', last: '192.168.40.190', bc: '192.168.40.191', router: '192.168.40.129' }) },
          { h: 'Lager' },
          { fields: subnetFields('la_', { net: '192.168.40.192/26', mask: '255.255.255.192', first: '192.168.40.193', last: '192.168.40.254', bc: '192.168.40.255', router: '192.168.40.193' }) },
          { h: 'In der Simulation' },
          {
            question: {
              name: 'gateway',
              lines: 3,
              text: 'Entferne bei einem PC kurz das Gateway und pinge einen PC in einer anderen Abteilung. Was meldet die Eingabeaufforderung, und warum?',
              answer: 'Der Ping scheitert (Ziel nicht erreichbar bzw. kein Weg). Der PC erkennt an seiner Maske, dass das Ziel in einem anderen Subnetz liegt. Ohne Gateway weiss er nicht, wohin er das Paket schicken soll.',
            },
          },
          {
            question: {
              name: 'broadcast',
              text: 'Warum darf ein PC der Produktion nicht die Adresse 192.168.40.127 erhalten?',
              answer: '192.168.40.127 ist die Broadcast-Adresse des Subnetzes 192.168.40.64/26. Sie spricht alle Geräte im Subnetz an und ist für Hosts nicht verwendbar.',
            },
          },
          { check: 12 },
        ],
      },
      {
        id: 'a2',
        heading: 'Auftrag 2 – Subnetze nach Bedarf (VLSM)',
        stars: 4,
        catalog: 'Subnetting – Auftrag 2: Subnetze nach Bedarf (VLSM)',
        blocks: [
          { p: 'Gleich grosse Subnetze verschwenden oft Adressen. Mit **VLSM** (Variable Length Subnet Mask) bekommt jedes Netz genau die Grösse, die es braucht. Aus **10.20.0.0/24** sollen entstehen:' },
          {
            table: [
              ['Netz', 'Benötigte Hosts', 'Router-Anschluss', 'PC'],
              ['Schulung', '100', 'Router A', '10.20.0.10'],
              ['Büro', '50', 'Router A', '10.20.0.138'],
              ['Labor', '20', 'Router B', '10.20.0.202'],
              ['Transfer Router A – Router B', '2', 'A: .225, B: .226', '–'],
            ],
            widths: [2, 1.2, 1.5, 1.2],
          },
          { tip: 'Vorgehen: Netze nach Grösse sortieren und lückenlos ab 10.20.0.0 vergeben, das grösste zuerst. Die Router-Anschlüsse ins LAN erhalten die kleinste Host-Adresse.' },
          { h: 'Schulung (100 Hosts)' },
          { fields: subnetFields('sch_', { net: '10.20.0.0/25', mask: '255.255.255.128', first: '10.20.0.1', last: '10.20.0.126', bc: '10.20.0.127', router: '10.20.0.1' }) },
          { h: 'Büro (50 Hosts)' },
          { fields: subnetFields('bu_', { net: '10.20.0.128/26', mask: '255.255.255.192', first: '10.20.0.129', last: '10.20.0.190', bc: '10.20.0.191', router: '10.20.0.129' }) },
          { h: 'Labor (20 Hosts)' },
          { fields: subnetFields('lab_', { net: '10.20.0.192/27', mask: '255.255.255.224', first: '10.20.0.193', last: '10.20.0.222', bc: '10.20.0.223', router: '10.20.0.193' }) },
          { h: 'Transitnetz' },
          {
            fields: [
              { label: 'Netzadresse mit CIDR', name: 'tr_netz', answer: '10.20.0.224/30' },
              { label: 'Broadcast', name: 'tr_bc', answer: '10.20.0.227' },
              { label: 'Router A', name: 'tr_a', answer: '10.20.0.225' },
              { label: 'Router B', name: 'tr_b', answer: '10.20.0.226' },
            ],
          },
          {
            question: {
              name: 'frei',
              text: 'Welcher Adressbereich ist danach noch frei? Wie viele Adressen sind das?',
              answer: '10.20.0.228 bis 10.20.0.255, also 28 Adressen (z.B. als 10.20.0.228/30, 10.20.0.232/29 und 10.20.0.240/28 nutzbar).',
            },
          },
          {
            question: {
              name: 'reihenfolge',
              lines: 3,
              text: 'Warum vergibt man die Netze von gross nach klein? Was könnte passieren, wenn man mit dem Labor beginnt?',
              answer: 'Ein Netz muss an einer Grenze beginnen, die durch seine Grösse teilbar ist (ein /25 bei .0 oder .128). Beginnt man mit kleinen Netzen, entstehen Lücken, und das /25 passt eventuell nicht mehr hinein. Gross zuerst vergeben lässt keine Lücken.',
            },
          },
          {
            question: {
              name: 'routing',
              text: 'Was braucht es, damit PC Labor den PC Schulung erreicht?',
              answer: 'Router A kennt das Labor-Netz nicht direkt, Router B die Netze Schulung und Büro nicht. Lösung: automatisches Routing oder statische Routen (Router A: 10.20.0.192/27 über 10.20.0.226; Router B: Standardroute über 10.20.0.225).',
            },
          },
          { check: 9 },
        ],
      },
      {
        id: 'a3',
        heading: 'Auftrag 3 – Fehlersuche im Firmennetz',
        stars: 3,
        catalog: 'Subnetting – Auftrag 3: Fehlersuche im Firmennetz',
        blocks: [
          { p: 'Das Netz aus Auftrag 1 ist aufgebaut, doch einige PCs erreichen sich nicht. Bei den PCs sind **vier Einstellungen falsch**; Router und Kabel stimmen. Gehe systematisch vor: Zuerst die Warnungen in leyoNET beachten, dann mit **ipconfig** die Einstellungen lesen, mit **ping** testen und die Adressen mit dem Subnetzrechner prüfen.' },
          { h: 'Gefundene Fehler' },
          {
            fields: [
              { label: 'Fehler 1: Gerät', name: 'f1_geraet', answer: 'PC Verwaltung 2', wide: true },
              { label: 'Was ist falsch?', name: 'f1_fehler', answer: 'Adresse 192.168.40.10 doppelt', wide: true },
              { label: 'Fehler 2: Gerät', name: 'f2_geraet', answer: 'PC Produktion 2', wide: true },
              { label: 'Was ist falsch?', name: 'f2_fehler', answer: 'Maske /24 statt /26', wide: true },
              { label: 'Fehler 3: Gerät', name: 'f3_geraet', answer: 'PC Verkauf 1', wide: true },
              { label: 'Was ist falsch?', name: 'f3_fehler', answer: 'Gateway 192.168.40.1 (Netz Verwaltung)', wide: true },
              { label: 'Fehler 4: Gerät', name: 'f4_geraet', answer: 'PC Lager 2', wide: true },
              { label: 'Was ist falsch?', name: 'f4_fehler', answer: 'Adresse .50 liegt im Netz Verwaltung', wide: true },
            ],
          },
          { h: 'Korrekturen' },
          {
            fields: [
              { label: 'PC Verwaltung 2', name: 'k1', answer: '192.168.40.11/26' },
              { label: 'PC Produktion 2', name: 'k2', answer: 'Maske 255.255.255.192' },
              { label: 'PC Verkauf 1', name: 'k3', answer: 'Gateway 192.168.40.129' },
              { label: 'PC Lager 2', name: 'k4', answer: '192.168.40.203/26' },
            ],
          },
          {
            question: {
              name: 'maske',
              lines: 3,
              text: 'PC Produktion 2 mit Maske /24 erreicht die anderen Abteilungen nicht, obwohl Adresse und Gateway stimmen. Erkläre warum.',
              answer: 'Mit /24 hält er das ganze Netz 192.168.40.0 bis 255 für sein eigenes. Ziele in den anderen Abteilungen spricht er darum direkt per ARP an statt über das Gateway. Diese Geräte liegen aber hinter dem Router, und ARP geht nicht durch den Router: Es kommt keine Antwort.',
            },
          },
          {
            question: {
              name: 'werkzeuge',
              text: 'Welche Werkzeuge und Hinweise haben dir bei der Suche am meisten geholfen?',
              answer: 'Z.B. die Warnung «Adresse doppelt», ipconfig (Adresse, Maske, Gateway), ping zwischen den Abteilungen, der Subnetzrechner, die Paketliste mit ARP-Anfragen ohne Antwort.',
            },
          },
          { check: 5 },
        ],
      },
    ],
  },

  // --- Statisches Routing ---------------------------------------------------------------
  {
    ...M129,
    file: 'M129_Routing',
    block: 'Statisches Routing',
    title: 'Statisches Routing mit drei Routern',
    subtitle: 'Adressen, statische Routen, NAT und Verwaltungszugang · Richtzeit 2 × 90 Minuten',
    entries: ['m129-routing-a1', 'm129-routing-a2', 'm129-routing-a3'],
    projects: ['M129_Routing_A1', 'M129_Routing_A2', 'M129_Routing_A3'],
    intro: [
      { p: 'Drei Router verbinden vier Netze und führen ins Internet. Du richtest sie in leyoNET im **Fenster des Routers** ein: Router anklicken, «Erweitert …» (Taste E). Die **Befehlszeile** ist eine freiwillige Zusatzaufgabe. Wichtig: **Router-Adressen werden immer fest eingetragen**, nie per DHCP, damit sie stets unter derselben Adresse erreichbar sind. Üblich ist die erste oder letzte Adresse des Netzes.' },
      {
        table: [
          ['Netz', 'Adressbereich', 'Router', 'Adresse'],
          ['LAN1', '192.168.1.0/24', 'Router1 eth0', '192.168.1.254/24'],
          ['LAN2 (Transit)', '192.168.2.0/30', 'Router1 eth1 / Router2 eth1', '.1 / .2'],
          ['LAN3', '192.168.3.0/24', 'Router2 eth0', '192.168.3.254/24'],
          ['LAN4 (Transit)', '172.16.12.80/28', 'Router2 eth2 / Router3 eth0', '.94 / .81'],
          ['Provider', '203.0.113.0/24', 'Router3 eth1 / Provider', '.1 / .2'],
          ['Verwaltung', '192.168.56.0/24', 'Router1/2/3', '.101 / .102 / .103'],
        ],
        widths: [1.3, 1.4, 1.9, 1.4],
      },
      { tip: 'Ein **Transitnetz** verbindet nur Router miteinander, es stehen keine PCs darin. Darum genügt ein kleines Netz wie /30 mit zwei Adressen. Der Provider steht auf 203.0.113.2, der Webserver im Internet auf 198.51.100.10 (Adressen für Dokumentation, RFC 5737).' },
      { h: 'Theorie: Routen' },
      { p: 'Ein Router kennt von sich aus nur die Netze, an denen er direkt hängt. Für jedes andere Ziel braucht er eine **Route**: «Netz X erreichst du über den Nachbarn Y (Next Hop)». Eine **Standardroute** 0.0.0.0/0 gilt für alles, wofür es keine genauere Route gibt. Und: Jedes Paket braucht auch einen **Rückweg**.' },
      { h: 'So geht es im Fenster des Routers' },
      {
        table: [
          ['Zweck', 'Wo in leyoNET'],
          ['Anschluss einrichten', 'Reiter «Adressen»: Adresse und Präfix je Anschluss (eth0, eth1 …)'],
          ['Statische Route', 'Reiter «Routing»: Zielnetz mit Präfix und Next Hop eintragen'],
          ['Standardroute', 'Reiter «Routing»: Ziel 0.0.0.0/0 und Next Hop'],
          ['NAT', 'Reiter «NAT»: Source-NAT (Masquerade) auf dem Anschluss nach aussen'],
          ['Kontrolle', 'Reiter «Zustand» (Routingtabelle), in der Simulation Ping'],
          ['Speichern', 'Reiter «Allgemein»: «Konfiguration speichern»'],
        ],
        widths: [1.6, 4],
      },
      { h: 'Zusatz (optional): die Befehlszeile eines Routers' },
      { p: 'Echte Router werden oft auf der Befehlszeile eingerichtet (Doppelklick auf den Router). Die Befehle unten zeigen den Aufbau mit **anderen Beispieladressen** (10.0.0.0/8). Hilfe gibt es mit `?` oder der Taste Tab und mit **F1** in leyoNET. Befehle lassen sich abkürzen, z.B. `conf t`, `sh ip ro`, `int e0`, `wr`.' },
      {
        table: [
          ['Zweck', 'Beispiel (nicht dein Netz)'],
          ['Konfigurieren beginnen', 'enable, configure terminal'],
          ['Anschluss einrichten', 'interface eth0, ip address 10.0.1.1/24, end'],
          ['Statische Route', 'ip route 10.0.9.0/24 10.0.255.2 (Zielnetz/Präfix, Next Hop)'],
          ['Standardroute', 'ip route 0.0.0.0/0 10.0.255.2'],
          ['Kontrolle', 'show ip interface brief, show ip route, ping 10.0.9.1'],
          ['Laufende Konfiguration', 'show running-config (gilt sofort, aber nur bis zum Neustart)'],
          ['Speichern', 'copy running-config startup-config (oder kurz: write memory)'],
          ['Gespeichertes ansehen', 'show startup-config'],
        ],
        widths: [1.6, 4],
      },
      { tip: 'Echte Router unterscheiden die **running-config** (im Arbeitsspeicher, sofort wirksam) und die **startup-config** (gespeichert, wird beim Start geladen). Wer nicht speichert, verliert nach einem Neustart alle Änderungen. In leyoNET zeigen das Fenster des Routers (Reiter «Allgemein») und die Befehlszeile an, ob die Konfiguration gespeichert ist.' },
    ],
    sections: [
      {
        id: 'a1',
        heading: 'Auftrag 1 – Drei Router statisch verbinden',
        stars: 3,
        catalog: 'Statisches Routing – Auftrag 1: Drei Router statisch verbinden',
        blocks: [
          { p: 'Richte die Anschlüsse aller drei Router und die beiden PCs (PC LAN1 192.168.1.10, PC LAN3 192.168.3.10) im Fenster der Geräte ein. Trage danach **statische Routen** ein (Reiter «Routing»), kein automatisches Routing. Speichere zum Schluss die Konfiguration jedes Routers (Reiter «Allgemein»).' },
          { h: 'Transitnetze berechnen' },
          {
            fields: [
              { label: 'LAN2: Hosts', name: 'lan2_hosts', answer: '2 (.1 und .2)' },
              { label: 'LAN2: Broadcast', name: 'lan2_bc', answer: '192.168.2.3' },
              { label: 'LAN4: Hosts', name: 'lan4_hosts', answer: '14 (.81 bis .94)' },
              { label: 'LAN4: Broadcast', name: 'lan4_bc', answer: '172.16.12.95' },
            ],
          },
          { h: 'Statische Routen planen: Welche Netze kennt der Router nicht direkt, und über wen erreicht er sie?' },
          {
            fields: [
              { label: 'Router1', name: 'r1_route', answer: '0.0.0.0/0 (Standardroute) über 192.168.2.2', wide: true },
              { label: 'Router2', name: 'r2_route1', answer: '192.168.1.0/24 über 192.168.2.1', wide: true },
              { label: 'Router2', name: 'r2_route2', answer: '0.0.0.0/0 über 172.16.12.81', wide: true },
              { label: 'Router3', name: 'r3_route', answer: '192.168.1.0/24, 192.168.2.0/30 und 192.168.3.0/24 über 172.16.12.94', wide: true },
            ],
          },
          { h: 'Zusatz (optional): dieselbe Konfiguration als Befehle' },
          {
            question: {
              name: 'cmd_r1',
              optional: true,
              lines: 4,
              text: 'Router1: Befehle für die Anschlüsse, die Route(n) und das Speichern.',
              answer: 'interface eth0, ip address 192.168.1.254/24; interface eth1, ip address 192.168.2.1/30; ip route 0.0.0.0/0 192.168.2.2; copy running-config startup-config',
            },
          },
          {
            question: {
              name: 'cmd_r2',
              optional: true,
              lines: 4,
              text: 'Router2: Befehle für die Anschlüsse, die Route(n) und das Speichern.',
              answer: 'interface eth0, ip address 192.168.3.254/24; interface eth1, ip address 192.168.2.2/30; interface eth2, ip address 172.16.12.94/28; ip route 192.168.1.0/24 192.168.2.1; ip route 0.0.0.0/0 172.16.12.81; copy running-config startup-config',
            },
          },
          {
            question: {
              name: 'cmd_r3',
              optional: true,
              lines: 4,
              text: 'Router3: Befehle für die Anschlüsse, die Route(n) und das Speichern.',
              answer: 'interface eth0, ip address 172.16.12.81/28; interface eth1, ip address 203.0.113.1/24; ip route 192.168.1.0/24 172.16.12.94; ip route 192.168.2.0/30 172.16.12.94; ip route 192.168.3.0/24 172.16.12.94; copy running-config startup-config',
            },
          },
          {
            question: {
              name: 'standard',
              lines: 3,
              text: 'Warum genügt bei Router1 eine einzige Route, während Router3 drei Routen braucht?',
              answer: 'Router1 hat nur einen Weg nach aussen: Alles, was nicht in seinen eigenen Netzen liegt, geht zu Router2 (Standardroute). Router3 dagegen hat zwei Richtungen: Die internen Netze liegen hinter Router2, alles andere im Internet. Darum braucht er für jedes interne Netz eine Route (oder eine Sammelroute) und für das Internet die Standardroute.',
            },
          },
          {
            question: {
              name: 'speichern',
              text: 'Was passiert mit deinen Routen, wenn der Router neu startet und du nicht gespeichert hast?',
              answer: 'Sie sind weg: Der Router lädt beim Start die startup-config. Nur was gespeichert wurde («Konfiguration speichern» bzw. «copy running-config startup-config»), bleibt erhalten.',
            },
          },
          { h: 'Abnahme: Pings von den Routern (Simulation: Ping vom Router aus; freiwillig auf der Befehlszeile «ping …»)' },
          {
            fields: [
              { label: 'Router1: ping 192.168.2.2', name: 'ab_r1a', answer: 'Antwort' },
              { label: 'Router1: ping 192.168.3.254', name: 'ab_r1b', answer: 'Antwort' },
              { label: 'Router1: ping 172.16.12.81', name: 'ab_r1c', answer: 'Antwort' },
              { label: 'Router2: ping 192.168.1.254', name: 'ab_r2a', answer: 'Antwort' },
              { label: 'Router3: ping 192.168.1.254', name: 'ab_r3a', answer: 'Antwort' },
              { label: 'Router3: ping 192.168.3.254', name: 'ab_r3b', answer: 'Antwort' },
            ],
          },
          { check: 14 },
        ],
      },
      {
        id: 'a2',
        heading: 'Auftrag 2 – Ins Internet mit NAT',
        stars: 4,
        catalog: 'Statisches Routing – Auftrag 2: Ins Internet mit NAT',
        blocks: [
          { p: 'Die LANs sollen ins Internet. Router3 braucht dafür eine **Standardroute zum Provider** (203.0.113.2, Reiter «Routing») und muss die privaten Absenderadressen übersetzen: **Source-NAT mit Masquerade** (Reiter «NAT»), das heisst «nimm die Adresse des ausgehenden Anschlusses».' },
          {
            fields: [
              { label: 'Router3: Ziel und Next Hop der Standardroute', name: 'nat_route', answer: '0.0.0.0/0 über 203.0.113.2', wide: true },
              { label: 'Router3: Anschluss mit NAT (Masquerade)', name: 'nat_if', answer: 'eth1 (zum Provider)', wide: true },
            ],
          },
          { h: 'Zusatz (optional): Befehlszeile' },
          {
            table: [
              ['Zweck', 'Beispiel (nicht dein Netz)'],
              ['NAT auf dem Anschluss zum Provider', 'interface eth5, ip nat outside'],
              ['Kontrolle', 'show ip route, show ip nat translations'],
            ],
            widths: [1.6, 4],
          },
          {
            question: {
              name: 'cmd_nat',
              optional: true,
              lines: 3,
              text: 'Router3: Deine Befehle für die Standardroute, NAT und das Speichern.',
              answer: 'ip route 0.0.0.0/0 203.0.113.2; interface eth1, ip nat outside; copy running-config startup-config',
            },
          },
          {
            question: {
              name: 'ohnenat',
              lines: 3,
              text: 'Setze zuerst nur die Standardroute (noch ohne NAT) und pinge von PC LAN1 den Webserver 198.51.100.10. Was passiert? Erkläre.',
              answer: 'Es kommt keine Antwort. Das Paket trägt die private Absenderadresse 192.168.1.10. Private Adressen (RFC 1918) werden im Internet nicht geroutet: Der Provider verwirft das Paket bzw. kennt keinen Weg zurück.',
            },
          },
          {
            fields: [
              { label: 'Absender, den der Webserver sieht', name: 'absender', answer: '203.0.113.1', wide: true },
            ],
          },
          {
            question: {
              name: 'masquerade',
              text: 'Wann ist «Masquerade» praktischer als eine feste Übersetzungsadresse?',
              answer: 'Wenn die öffentliche Adresse nicht fest ist, z.B. weil der Router sie vom Provider per DHCP erhält. Masquerade nimmt immer die aktuelle Adresse des ausgehenden Anschlusses.',
            },
          },
          { h: 'Abnahme: Pings ins Internet' },
          {
            fields: [
              { label: 'Router1: ping 198.51.100.10', name: 'in_r1', answer: 'Antwort' },
              { label: 'Router2: ping 198.51.100.10', name: 'in_r2', answer: 'Antwort' },
              { label: 'Router3: ping 198.51.100.10', name: 'in_r3', answer: 'Antwort' },
              { label: 'PC LAN3: http://198.51.100.10/', name: 'in_web', answer: 'Seite geladen' },
            ],
          },
          { check: 5 },
        ],
      },
      {
        id: 'a3',
        heading: 'Auftrag 3 – Verwaltungsnetz und SSH',
        stars: 3,
        catalog: 'Statisches Routing – Auftrag 3: Verwaltungsnetz und SSH',
        blocks: [
          { p: 'Router werden selten an der Konsole eingerichtet, sondern über das Netz. Dafür bekommen sie einen eigenen Anschluss in einem **Verwaltungsnetz** 192.168.56.0/24. Verbinde die neuen Anschlüsse mit dem Switch Verwaltung und trage die Adressen im Reiter «Adressen» ein (Router1 eth2 .101, Router2 eth3 .102, Router3 eth2 .103, Admin-Notebook .10/24).' },
          { h: 'Zusatz (optional): Anmeldung per SSH' },
          { p: 'Das Admin-Notebook kann sich per **SSH** auf der Befehlszeile der Router anmelden. Dafür braucht der Router einen Benutzer und eingeschaltetes SSH, beides auf der Befehlszeile.' },
          {
            table: [
              ['Zweck', 'Beispiel (nicht dein Netz)'],
              ['Benutzer anlegen', 'username chefin password …'],
              ['SSH einschalten', 'ip ssh, line vty, transport input ssh, login local'],
              ['Anmelden', 'ssh chefin@10.0.56.1'],
            ],
            widths: [1.6, 4],
          },
          {
            question: {
              name: 'cmd_ssh',
              optional: true,
              lines: 4,
              text: 'Deine Befehle für Router1: Anschluss ins Verwaltungsnetz, Benutzer admin, SSH, Speichern, und die Anmeldung vom Admin-Notebook.',
              answer: 'interface eth2, ip address 192.168.56.101/24; username admin password …; ip ssh; line vty, transport input ssh, login local; copy running-config startup-config; Admin-Notebook: ssh admin@192.168.56.101 (Router2: eth3 .102, Router3: eth2 .103)',
            },
          },
          {
            question: {
              name: 'warum',
              lines: 3,
              text: 'Nenne zwei Gründe für ein eigenes Verwaltungsnetz.',
              answer: 'Die Verwaltung funktioniert auch, wenn das Routing der Nutzdaten gestört ist; Zugang nur aus einem geschützten Netz (Sicherheit); Verwaltungsverkehr stört den Nutzverkehr nicht; Geräte sind immer unter einer festen Adresse erreichbar.',
            },
          },
          {
            question: {
              name: 'ssh',
              text: 'Warum verwendet man SSH statt Telnet?',
              answer: 'SSH verschlüsselt die Verbindung samt Passwort. Bei Telnet geht alles im Klartext über das Netz und kann mitgelesen werden.',
            },
          },
          {
            fields: [
              { label: 'Route für alle übrigen Ziele', name: 'befehl', answer: '0.0.0.0/0 (Standardroute)' },
              { label: 'Next Hop Standardroute Router1', name: 'nexthop', answer: '192.168.2.2' },
            ],
          },
          { check: 6 },
        ],
      },
    ],
  },

  // --- Dynamisches Routing ----------------------------------------------------------------
  {
    ...M129,
    file: 'M129_Dynamisches_Routing',
    block: 'Dynamisches Routing',
    title: 'Dynamisches Routing mit RIP und OSPF',
    subtitle: 'Router tauschen ihre Netze selbst aus · Richtzeit 2 × 90 Minuten',
    entries: ['m129-dyn-a1', 'm129-dyn-a2'],
    projects: ['M129_Dyn_A1', 'M129_Dyn_A2'],
    intro: [
      { p: 'Dasselbe Netz wie beim statischen Routing. Alle Adressen sind schon eingerichtet, aber **kein Router hat eine Route**. Statt jede Route von Hand einzutragen, lässt du die Router ihre Netze selbst austauschen: mit einem **Routingprotokoll**. Du richtest es im **Fenster des Routers** ein: Router anklicken, «Erweitert …» (Taste E). Die **Befehlszeile** ist eine freiwillige Zusatzaufgabe.' },
      {
        table: [
          ['Netz', 'Adressbereich', 'Router', 'Adresse'],
          ['LAN1', '192.168.1.0/24', 'Router1 eth0', '192.168.1.254/24'],
          ['LAN2 (Transit)', '192.168.2.0/30', 'Router1 eth1 / Router2 eth1', '.1 / .2'],
          ['LAN3', '192.168.3.0/24', 'Router2 eth0', '192.168.3.254/24'],
          ['LAN4 (Transit)', '172.16.12.80/28', 'Router2 eth2 / Router3 eth0', '.94 / .81'],
          ['Provider', '203.0.113.0/24', 'Router3 eth1 / Provider', '.1 / .2'],
        ],
        widths: [1.3, 1.4, 1.9, 1.4],
      },
      { h: 'Theorie: RIP und OSPF' },
      {
        table: [
          ['', 'RIP (Version 2)', 'OSPF'],
          ['Art', 'Distanzvektor: «Netz X ist n Sprünge entfernt»', 'Link-State: jeder Router kennt die ganze Karte des Netzes'],
          ['Metrik', 'Anzahl Router (Hops), höchstens 15 (16 = unerreichbar)', 'Kosten je Anschluss (Standard 10), zusammengezählt'],
          ['Administrative Distanz', '120', '110'],
          ['Updates', 'ganze Tabelle alle 30 Sekunden', 'Hello-Pakete, Änderungen sofort'],
          ['Einsatz', 'kleine, einfache Netze', 'grössere Netze, schnelle Umschaltung'],
          ['Kennzeichen in show ip route', 'R', 'O'],
        ],
        widths: [1.5, 2.3, 2.6],
      },
      { p: 'Bei beiden gibst du an, welche **eigenen, direkt angeschlossenen Netze** der Router ankündigen und auf welchen Anschlüssen er mit Nachbarn sprechen soll. Fremde Netze trägst du nicht ein: Die lernt der Router von den Nachbarn.' },
      { h: 'Theorie: Metrik und administrative Distanz' },
      { p: 'Die Routingtabelle zeigt bei jeder gelernten Route zwei Zahlen, z.B. **[120/2]**. Die erste ist die **administrative Distanz**: Wie sehr traut der Router dieser Quelle? Kleiner gewinnt (direkt 0, statisch 1, OSPF 110, RIP 120). Die zweite ist die **Metrik** des Protokolls: bei RIP die Hops, bei OSPF die Kosten. Der Router wählt nach RFC 1812: zuerst das genaueste Netz (längster Präfix), dann die kleinere Distanz, dann die kleinere Metrik.' },
      { h: 'So geht es im Fenster des Routers' },
      {
        table: [
          ['Zweck', 'Wo in leyoNET'],
          ['Routingprotokoll wählen', 'Reiter «Routing»: Routing-Art «Dynamisch (OSPF, RIP, BGP)»'],
          ['RIP einschalten', 'Reiter «Routing», Teil RIP: «RIP einschalten», dann «Eigene Netze eintragen» (Netze prüfen)'],
          ['OSPF einschalten', 'Reiter «Routing», Teil OSPF: «OSPF einschalten», Netze mit Area 0'],
          ['Standardroute weitergeben', 'Reiter «Routing», Teil OSPF: «Standardroute verteilen» (nur auf dem Router mit der Standardroute)'],
          ['Kontrolle', 'Reiter «Routing» in der Simulation: Routingtabelle mit [AD/Metrik], Reiter «Zustand» (Nachbarn)'],
          ['Speichern', 'Reiter «Allgemein»: «Konfiguration speichern»'],
        ],
        widths: [1.8, 4],
      },
      { h: 'Zusatz (optional): die Befehlszeile eines Routers' },
      { p: 'Die Befehle unten zeigen den Aufbau mit **anderen Beispieladressen** (10.0.0.0/8). Hilfe gibt es mit `?` oder Tab auf der Befehlszeile und mit **F1** in leyoNET.' },
      {
        table: [
          ['Zweck', 'Beispiel (nicht dein Netz)'],
          ['RIP einschalten', 'configure terminal, router rip, version 2'],
          ['RIP: eigenes Netz ankündigen', 'network 10.0.1.0/24 (für jedes angeschlossene Netz)'],
          ['OSPF einschalten', 'configure terminal, router ospf'],
          ['OSPF: eigenes Netz in Area 0', 'network 10.0.1.0/24 area 0'],
          ['OSPF: Standardroute weitergeben', 'default-information originate'],
          ['Kontrolle', 'show ip route, show ip protocols, show ip rip, show ip ospf neighbor'],
          ['Speichern', 'end, copy running-config startup-config'],
        ],
        widths: [1.8, 4],
      },
      { tip: 'Ein Routingprotokoll ersetzt nur die Routen, nicht die Adressen. Funktioniert etwas nicht, prüfe zuerst im Reiter «Adressen» (oder mit «show ip interface brief»), ob alle Anschlüsse eine Adresse haben, und mit einem Ping, ob der direkte Nachbar antwortet.' },
    ],
    sections: [
      {
        id: 'a1',
        heading: 'Auftrag 1 – Automatisch routen mit RIP',
        stars: 3,
        catalog: 'Dynamisches Routing – Auftrag 1: Automatisch routen mit RIP',
        blocks: [
          { p: 'Schalte auf allen drei Routern im Fenster (Reiter «Routing») **RIP** ein und kündige die eigenen Netze an. Das Provider-Netz 203.0.113.0/24 gehört nicht dazu. Prüfe danach in der Simulation die Routingtabellen und speichere die Konfiguration jedes Routers (Reiter «Allgemein»).' },
          { h: 'Planen: Welche Netze kündigt jeder Router an?' },
          {
            fields: [
              { label: 'Router1', name: 'rip_r1', answer: '192.168.1.0/24, 192.168.2.0/30', wide: true },
              { label: 'Router2', name: 'rip_r2', answer: '192.168.2.0/30, 192.168.3.0/24, 172.16.12.80/28', wide: true },
              { label: 'Router3', name: 'rip_r3', answer: '172.16.12.80/28', wide: true },
            ],
          },
          { h: 'Kontrolle in der Routingtabelle (Reiter «Routing», Simulation läuft)' },
          {
            fields: [
              { label: 'R1: Next Hop zu LAN3', name: 'rip_nh', answer: '192.168.2.2' },
              { label: 'R3: [AD/Metrik] zu LAN1', name: 'rip_hops', answer: '[120/2]: Distanz 120 (RIP), 2 Hops' },
            ],
          },
          { h: 'Zusatz (optional): dieselbe Konfiguration als Befehle' },
          {
            question: {
              name: 'rip_cmd_r1',
              optional: true,
              lines: 3,
              text: 'Router1:',
              answer: 'configure terminal; router rip; version 2; network 192.168.1.0/24; network 192.168.2.0/30; end; copy running-config startup-config',
            },
          },
          {
            question: {
              name: 'rip_cmd_r2',
              optional: true,
              lines: 3,
              text: 'Router2:',
              answer: 'configure terminal; router rip; version 2; network 192.168.2.0/30; network 192.168.3.0/24; network 172.16.12.80/28; end; copy running-config startup-config',
            },
          },
          {
            question: {
              name: 'rip_cmd_r3',
              optional: true,
              lines: 3,
              text: 'Router3:',
              answer: 'configure terminal; router rip; version 2; network 172.16.12.80/28; end; copy running-config startup-config',
            },
          },
          {
            question: {
              name: 'rip_vs_static',
              lines: 3,
              text: 'Vergleiche mit dem statischen Routing: Was musstest du hier nicht mehr eintragen, und was passiert, wenn ein neues LAN dazukommt?',
              answer: 'Keine Routen zu fremden Netzen und keine Rückwege: Die Router lernen sie voneinander. Kommt ein LAN dazu, kündigt man es nur auf seinem Router mit «network» an; alle anderen lernen es automatisch.',
            },
          },
          { check: 8 },
        ],
      },
      {
        id: 'a2',
        heading: 'Auftrag 2 – OSPF mit Standardroute',
        stars: 4,
        catalog: 'Dynamisches Routing – Auftrag 2: OSPF mit Standardroute',
        blocks: [
          { p: 'Router1 und Router2 haben wieder keine Routen. Router3 hat bereits eine **Standardroute zum Provider** (203.0.113.2) und NAT auf eth1. Richte im Fenster der Router (Reiter «Routing») **OSPF** in der Area 0 ein. Router3 soll seine Standardroute an die anderen Router weitergeben («Standardroute verteilen»), damit alle LANs ins Internet kommen. Speichere zum Schluss jede Konfiguration.' },
          { h: 'Planen: Welche Netze nimmt jeder Router in die Area 0?' },
          {
            fields: [
              { label: 'Router1', name: 'ospf_r1', answer: '192.168.1.0/24, 192.168.2.0/30', wide: true },
              { label: 'Router2', name: 'ospf_r2', answer: '192.168.2.0/30, 192.168.3.0/24, 172.16.12.80/28', wide: true },
              { label: 'Router3', name: 'ospf_r3', answer: '172.16.12.80/28, dazu «Standardroute verteilen»', wide: true },
            ],
          },
          { h: 'Zusatz (optional): dieselbe Konfiguration als Befehle' },
          {
            question: {
              name: 'ospf_cmd_r1',
              optional: true,
              lines: 3,
              text: 'Router1:',
              answer: 'configure terminal; router ospf; network 192.168.1.0/24 area 0; network 192.168.2.0/30 area 0; end; copy running-config startup-config',
            },
          },
          {
            question: {
              name: 'ospf_cmd_r2',
              optional: true,
              lines: 3,
              text: 'Router2:',
              answer: 'configure terminal; router ospf; network 192.168.2.0/30 area 0; network 192.168.3.0/24 area 0; network 172.16.12.80/28 area 0; end; copy running-config startup-config',
            },
          },
          {
            question: {
              name: 'ospf_cmd_r3',
              optional: true,
              lines: 3,
              text: 'Router3:',
              answer: 'configure terminal; router ospf; network 172.16.12.80/28 area 0; default-information originate; end; copy running-config startup-config',
            },
          },
          { h: 'Kontrolle' },
          {
            fields: [
              { label: 'Router2: OSPF-Nachbarn', name: 'ospf_nb', answer: '2 (Router1 und Router3)', wide: true },
              { label: 'Router1: Code Standardroute', name: 'ospf_def', answer: 'O (von OSPF gelernt)', wide: true },
              { label: 'Router1: [AD/Metrik] zu LAN3', name: 'ospf_metric', answer: '[110/20]: Distanz 110 (OSPF), Kosten 10 + 10', wide: true },
              { label: 'Absender am Webserver', name: 'ospf_src', answer: '203.0.113.1', wide: true },
            ],
          },
          {
            question: {
              name: 'ospf_vs_rip',
              lines: 3,
              text: 'Nenne zwei Unterschiede zwischen RIP und OSPF.',
              answer: 'RIP zählt Sprünge (höchstens 15), OSPF rechnet mit Kosten; RIP schickt periodisch die ganze Tabelle, OSPF nur Änderungen und Hellos; OSPF kennt die ganze Netzkarte (Link-State) und schaltet schneller um; OSPF bildet Nachbarschaften und Areas.',
            },
          },
          {
            question: {
              name: 'ospf_default',
              text: 'Warum ist es geschickt, die Standardroute nur auf Router3 einzutragen und per OSPF zu verteilen?',
              answer: 'Nur Router3 kennt den Provider. Wechselt der Provider oder die Adresse, ändert man nur Router3; alle anderen lernen den Weg ins Internet automatisch.',
            },
          },
          { check: 9 },
        ],
      },
    ],
  },

  // --- Protokollanalyse -------------------------------------------------------------------
  {
    ...M129,
    file: 'M129_Protokollanalyse',
    block: 'Protokollanalyse',
    title: 'Protokollanalyse',
    subtitle: 'ICMP, TTL, DHCP, ARP, DNS und HTTP untersuchen · Richtzeit 3 × 45 Minuten',
    entries: ['m129-lab-a1', 'm129-lab-a2', 'm129-lab-a3'],
    projects: ['M129_Protokollanalyse_A1', 'M129_Protokollanalyse_A2', 'M129_Protokollanalyse_A3'],
    intro: [
      { p: 'Ein **Netzwerkprotokoll** legt fest, in welchem Format und in welcher Reihenfolge Geräte Daten austauschen. Mit einem **Protokollanalysator** zeichnet man den Verkehr auf und untersucht jedes Paket Schicht für Schicht. In leyoNET ist das die **Paketliste** mit Filtern, OSI-Ansicht und Hex-Ansicht; sie zeichnet in der Simulation alles auf.' },
      { box: '**Rechtliches:** Netzwerkverkehr anderer Personen darf man nur mit deren Zustimmung mitschneiden. Wer ohne Wissen der Betroffenen aufzeichnet, verletzt ihre Persönlichkeitsrechte. In leyoNET ist das kein Problem: Alles ist simuliert.' },
      {
        table: [
          ['Gerät', 'Rolle', 'Adresse'],
          ['PC W11', 'Arbeitsplatz im Intranet', '192.168.1.11/24'],
          ['Server Intranet', 'DHCP und DNS fürs Intranet', '192.168.1.2/24'],
          ['Firewall', 'Router zwischen Intranet, DMZ und Internet (NAT)', '192.168.1.1 · 10.10.1.1 · 203.0.113.2'],
          ['Webserver DMZ', 'Webseite web.labor.example', '10.10.1.20/24'],
          ['Webserver News', 'Seite im Internet www.news.example', '198.51.100.10'],
        ],
        widths: [1.4, 2.6, 2],
      },
      { tip: 'Nur den Verkehr an einem bestimmten Gerät ansehen, z.B. an der Firewall: In der Paketliste mit «host Firewall» filtern. Jede Zeile zeigt, von welchem Gerät zu welchem das Paket gerade läuft.' },
    ],
    sections: [
      {
        id: 'a1',
        heading: 'Auftrag 1 – ICMP und TTL',
        stars: 2,
        catalog: 'Protokollanalyse – Auftrag 1: ICMP und TTL',
        blocks: [
          { p: 'Starte die Simulation. Pinge von PC W11 zuerst die Firewall (**ping 192.168.1.1**), dann den Webserver in der DMZ (**ping 10.10.1.20**). Filtere die Paketliste mit **icmp** und klicke ein Paket an.' },
          {
            question: {
              name: 'schicht',
              text: 'Auf welcher Schicht zeigt die OSI-Ansicht ICMP an? Wie ist ICMP verpackt?',
              answer: 'Auf Schicht 3 (Vermittlung). ICMP ist im Datenteil eines IPv4-Pakets verpackt (Protokollnummer 1), das wiederum in einem Ethernet-Rahmen steckt. Darum zählt man ICMP mal zu Schicht 3, mal zu Schicht 4.',
            },
          },
          {
            question: {
              name: 'protokolle',
              text: 'Welche Protokolle sind an einem Ping beteiligt? Denke auch an das, was vor dem ersten Echo Request passiert.',
              answer: 'ARP (Adresse des Nachbarn bzw. Gateways auflösen), dann ICMP Echo Request und Echo Reply in IPv4 in Ethernet.',
            },
          },
          {
            fields: [
              { label: 'EtherType im Ethernet-Kopf', name: 'ethertype', answer: '0x0800 (IPv4)' },
              { label: 'Protokoll im IPv4-Kopf', name: 'ipproto', answer: '1 (ICMP)' },
              { label: 'Grösse der Ping-Daten', name: 'daten', answer: '32 Bytes' },
              { label: 'ICMP-Nachricht gesamt', name: 'icmplen', answer: '40 Bytes (8 Kopf + 32 Daten)' },
            ],
          },
          {
            question: {
              name: 'andere',
              text: 'Welche anderen Werte kennst du im Feld «Protokoll» des IPv4-Kopfs? Entferne den Filter und schau dir andere Pakete an.',
              answer: '6 = TCP, 17 = UDP, 89 = OSPF, 50 = ESP (IPsec).',
            },
          },
          {
            question: {
              name: 'dns',
              text: 'Ist DNS ein Protokoll der Schicht 4?',
              answer: 'Nein. DNS ist ein Protokoll der Anwendungsschicht (Schicht 7). Es nutzt UDP auf Port 53 (bei grossen Antworten TCP) als Transport.',
            },
          },
          { h: 'TTL über die Firewall' },
          { p: 'Vergleiche denselben Echo Request an zwei Stellen: im Intranet (PC W11 » Switch Intranet) und in der DMZ (Firewall » Switch DMZ). Filter: **ip.dst == 10.10.1.20**' },
          {
            fields: [
              { label: 'TTL im Intranet', name: 'ttl1', answer: '64' },
              { label: 'TTL in der DMZ', name: 'ttl2', answer: '63' },
            ],
          },
          {
            question: {
              name: 'unterschied',
              lines: 3,
              text: 'Was ist an diesem Paket nach der Firewall sonst noch anders, was gleich geblieben?',
              answer: 'Anders: Quell- und Ziel-MAC-Adresse (neuer Rahmen auf dem neuen Abschnitt), TTL um 1 kleiner und darum auch die Prüfsumme im IPv4-Kopf. Gleich: Quell- und Ziel-IP-Adresse (zwischen Intranet und DMZ gibt es kein NAT) und die ICMP-Daten.',
            },
          },
          {
            question: {
              name: 'ttlzweck',
              text: 'Wozu dient die TTL? Was passiert, wenn sie 0 erreicht?',
              answer: 'Sie verhindert, dass Pakete bei einem Routing-Fehler endlos kreisen. Jeder Router zieht 1 ab; bei 0 verwirft er das Paket und meldet «Time Exceeded» an den Absender. tracert nutzt genau das.',
            },
          },
          { tip: 'Windows beginnt mit TTL 128, Linux und leyoNET mit 64. An der TTL einer Antwort lässt sich darum oft das Betriebssystem erraten.' },
          { h: 'Mit der TTL spielen' },
          { p: 'Mit **ping -i <TTL>** wählst du die TTL der Anfrage selbst (Windows-Schreibweise). Pinge von PC W11 den Webserver News im Internet: **ping -i 1 198.51.100.10**, dann -i 2, -i 3 …' },
          {
            fields: [
              { label: 'Antwort bei TTL 1 von', name: 'ttl_1', answer: '192.168.1.1 (Firewall): TTL abgelaufen' },
              { label: 'Antwort bei TTL 2 von', name: 'ttl_2', answer: '203.0.113.1 (Internet): TTL abgelaufen' },
              { label: 'Antwort bei TTL 3 von', name: 'ttl_3', answer: '198.51.100.10 (Webserver News)' },
              { label: 'Kleinste TTL mit Antwort', name: 'ttl_min', answer: '3' },
              { label: 'ICMP-Typ von «TTL abgelaufen»', name: 'ttl_typ', answer: '11 (Time Exceeded)' },
            ].map((f) => ({ ...f, wide: true })),
          },
          {
            question: {
              name: 'ttlnull',
              lines: 3,
              text: 'Siehst du in der Paketliste je ein Paket mit TTL 0? Erkläre, und vergleiche mit **ping -i 0**.',
              answer: 'Nein. Ein Router senkt die TTL, bevor er weiterleitet; wird sie dabei 0, verwirft er das Paket und sendet es gar nicht mehr. «ping -i 0» lehnt schon das Gerät ab: erlaubt sind 1 bis 255.',
            },
          },
          {
            question: {
              name: 'tracert',
              text: 'Vergleiche mit **tracert 198.51.100.10**. Was hat tracert mit deinem Versuch zu tun?',
              answer: 'tracert macht genau das automatisch: Es beginnt mit TTL 1 und erhöht sie, bis das Ziel antwortet. Jeder Router auf dem Weg verrät sich durch «TTL abgelaufen».',
            },
          },
          { h: 'Dauerping' },
          { p: 'Starte **ping -t 10.10.1.20** und schalte während des Laufs den Anschluss des Webservers ab und wieder ein. Beende mit **Strg+C**.' },
          {
            question: {
              name: 'dauerping',
              lines: 3,
              text: 'Was zeigt der Dauerping beim Abschalten, was nach dem Einschalten? Was steht in der Statistik?',
              answer: 'Beim Abschalten «Zeitüberschreitung» (rot), solange keine Antwort kommt. Nach dem Einschalten kommen die Antworten von selbst wieder (grün). Die Statistik nennt gesendete, empfangene und verlorene Pakete in Prozent.',
            },
          },
          { check: 10 },
        ],
      },
      {
        id: 'a2',
        heading: 'Auftrag 2 – DHCP',
        stars: 3,
        catalog: 'Protokollanalyse – Auftrag 2: DHCP',
        blocks: [
          { p: 'Das Notebook Gast hat noch keine Adresse. Stelle es auf **automatisch (DHCP)**, starte die Simulation und filtere die Paketliste mit **dhcp**.' },
          {
            fields: [
              { label: '1. Nachricht', name: 'd1', answer: 'Discover' },
              { label: '2. Nachricht', name: 'd2', answer: 'Offer' },
              { label: '3. Nachricht', name: 'd3', answer: 'Request' },
              { label: '4. Nachricht', name: 'd4', answer: 'Ack' },
              { label: 'Transportprotokoll', name: 'transport', answer: 'UDP' },
              { label: 'Zielport / Quellport', name: 'ports', answer: '67 / 68' },
              { label: 'Absender-IP Discover', name: 'srcip', answer: '0.0.0.0' },
              { label: 'Ziel-IP Discover', name: 'dstip', answer: '255.255.255.255' },
            ],
          },
          {
            question: {
              name: 'warum',
              lines: 3,
              text: 'Warum schickt das Notebook die erste Nachricht von 0.0.0.0 an 255.255.255.255?',
              answer: 'Es hat noch keine eigene Adresse (darum 0.0.0.0) und kennt den DHCP-Server nicht. Es schickt die Anfrage darum als Broadcast an alle im Netz; antworten wird der DHCP-Server.',
            },
          },
          {
            fields: [
              { label: 'Filter mit beiden Ports', name: 'filter1', answer: 'udp.port == 67 or udp.port == 68', wide: true },
              { label: 'Kürzerer Filter', name: 'filter2', answer: 'dhcp', wide: true },
            ],
          },
          {
            question: {
              name: 'erhalten',
              text: 'Welche Einstellungen hat das Notebook erhalten (ipconfig /all)?',
              answer: 'IP 192.168.1.100, Maske 255.255.255.0, Gateway 192.168.1.1, DNS-Server 192.168.1.2, DHCP-Server 192.168.1.2.',
            },
          },
          { check: 5 },
        ],
      },
      {
        id: 'a3',
        heading: 'Auftrag 3 – ARP, DNS und HTTP',
        stars: 4,
        catalog: 'Protokollanalyse – Auftrag 3: ARP, DNS und HTTP',
        blocks: [
          { p: 'PC W11 ruft **http://web.labor.example/** auf. Damit der ganze Ablauf sichtbar wird, löschst du vorher auf PC W11 die Caches: **arp -d** und **ipconfig /flushdns**. Danach im Browser die Adresse eingeben und laden.' },
          {
            question: {
              name: 'ablauf',
              lines: 4,
              text: 'Was muss passieren, bevor PC W11 die Seite erhält? Nenne die Schritte in der Reihenfolge der Paketliste.',
              answer: '1. ARP: MAC-Adresse des DNS-Servers 192.168.1.2 erfragen (gleiches Netz). 2. DNS: Adresse von web.labor.example erfragen, Antwort 10.10.1.20. 3. ARP: MAC des Gateways 192.168.1.1 erfragen, weil 10.10.1.20 in einem anderen Netz liegt. 4. TCP-Verbindungsaufbau (SYN, SYN/ACK, ACK) zu Port 80. 5. HTTP GET und Antwort 200 OK. 6. Verbindungsabbau.',
            },
          },
          {
            fields: [
              { label: 'Ziel-IP der 1. ARP-Anfrage', name: 'arp1', answer: '192.168.1.2 (DNS-Server)', wide: true },
              { label: 'EtherType von ARP', name: 'arptype', answer: '0x0806', wide: true },
            ],
          },
          {
            question: {
              name: 'firewall',
              text: 'Auch die Firewall schickt eine ARP-Anfrage in die DMZ. Ist sie eine Folge der ersten ARP-Anfrage von PC W11?',
              answer: 'Nein. Die Firewall muss das Paket an 10.10.1.20 weiterleiten und braucht dafür die MAC-Adresse des Webservers in der DMZ. Jeder Netzabschnitt löst seine Adressen selbst auf.',
            },
          },
          { h: 'Die DNS-Anfrage zerlegen' },
          {
            fields: [
              { label: 'DNS-Nachricht (Bytes)', name: 'dnslen', answer: '35' },
              { label: 'UDP-Kopf (Bytes)', name: 'udplen', answer: '8' },
              { label: 'IPv4-Kopf (Bytes)', name: 'iplen', answer: '20' },
              { label: 'Ethernet-Kopf (Bytes)', name: 'ethlen', answer: '14' },
              { label: 'Prüfsumme FCS am Ende (Bytes)', name: 'fcslen', answer: '4' },
              { label: 'Ganzer Rahmen (Bytes)', name: 'framelen', answer: '81 (14 + 20 + 8 + 35 + 4)' },
              { label: 'Transport / Zielport', name: 'dnsport', answer: 'UDP / 53' },
            ],
          },
          {
            question: {
              name: 'udpfelder',
              text: 'Welche Felder hat der UDP-Kopf, und wie lang ist jedes?',
              answer: 'Quellport, Zielport, Länge und Prüfsumme, je 2 Bytes (zusammen 8 Bytes).',
            },
          },
          { h: 'HTTP an zwei Stellen' },
          {
            question: {
              name: 'filter',
              text: 'Filtere mit **ip.dst == 10.10.1.20 and http**. Was zeigt die Paketliste jetzt an?',
              answer: 'Nur HTTP-Pakete an den Webserver 10.10.1.20, also die GET-Anfrage, auf jedem Abschnitt, den sie durchläuft (Intranet und DMZ).',
            },
          },
          {
            question: {
              name: 'get',
              lines: 3,
              text: 'Vergleiche die GET-Anfrage im Intranet und in der DMZ. Worin unterscheiden sich die beiden Rahmen, obwohl es dasselbe Paket ist?',
              answer: 'Andere MAC-Adressen (im Intranet von PC W11 an die Firewall, in der DMZ von der Firewall an den Webserver), TTL 64 bzw. 63 und darum eine andere IPv4-Prüfsumme. IP-Adressen, Ports und der HTTP-Inhalt sind gleich.',
            },
          },
          {
            fields: [
              { label: 'Statuszeile der HTTP-Antwort', name: 'status', answer: 'HTTP/1.1 200 OK', wide: true },
            ],
          },
          { check: 7 },
        ],
      },
    ],
  },
  // --- Netzscan ---------------------------------------------------------------------------
  {
    ...M129,
    file: 'M129_Netzscan',
    block: 'Protokollanalyse',
    title: 'Netzscan',
    subtitle: 'Geräte und offene Ports finden, Firewall von aussen prüfen · Richtzeit 2 × 45 Minuten',
    entries: ['m129-lab-a4', 'm129-lab-a5'],
    projects: ['M129_Netzscan_A4', 'M129_Netzscan_A5'],
    intro: [
      { p: 'Wer ein Netz schützen will, muss wissen, was darin läuft. Ein **Netzscanner** findet Geräte und prüft, welche TCP-Ports erreichbar sind. Er schickt an jeden Port ein **SYN** und deutet die Antwort.' },
      {
        table: [
          ['Antwort auf SYN', 'Zustand', 'Bedeutung'],
          ['SYN/ACK', 'offen', 'Ein Dienst nimmt Verbindungen an.'],
          ['RST', 'geschlossen', 'Das Gerät ist da, aber kein Dienst hört auf diesen Port.'],
          ['keine', 'gefiltert', 'Etwas verwirft das Paket, meist eine Firewall.'],
        ],
        widths: [1.2, 1.2, 3],
      },
      { box: '**Rechtliches:** Fremde Netze darf man nur mit ausdrücklicher Erlaubnis scannen. In leyoNET ist alles simuliert.' },
      { tip: 'Grafisch: Desktop » Netzscanner. Befehlszeile: nmap 192.168.1.0/24 (Geräte und Ports), nmap -sn … (nur Geräte), nmap -Pn … (ohne Suche), nmap -p 22,80 … (bestimmte Ports).' },
    ],
    sections: [
      {
        id: 'a4',
        heading: 'Auftrag 4 – Netzscan',
        stars: 3,
        catalog: 'Protokollanalyse – Auftrag 4: Netzscan',
        blocks: [
          { p: 'Suche von PC W11 alle Geräte im Intranet **192.168.1.0/24** und prüfe ihre Ports.' },
          {
            fields: [
              { label: 'Anzahl Geräte (mit PC W11)', name: 'anzahl', answer: '4' },
              { label: 'Unerwarteter Webserver', name: 'unerwartet', answer: '192.168.1.100 (Testgerät)' },
              { label: 'Offene Ports auf 10.10.1.20', name: 'offen', answer: '25, 80, 110, 143' },
              { label: 'Router bis 10.10.1.20 (aus TTL)', name: 'hops', answer: '1 (TTL 63)' },
            ],
          },
          {
            question: {
              name: 'arp',
              lines: 3,
              text: 'Filtere die Paketliste mit **arp**. Wie findet der Scanner Geräte im eigenen Netz, und warum geht das nicht für Geräte in der DMZ?',
              answer: 'Er fragt jede Adresse per ARP-Broadcast; wer da ist, antwortet mit seiner MAC-Adresse. Broadcasts bleiben im eigenen Netz, der Router leitet sie nicht weiter. Geräte in der DMZ findet er per ICMP-Echo (Ping).',
            },
          },
          {
            question: {
              name: 'syn',
              lines: 3,
              text: 'Filtere mit **tcp**. Zeichne den Ablauf für einen offenen und einen geschlossenen Port auf (Flags der Pakete).',
              answer: 'Offen: SYN, SYN/ACK, dann bricht der Scanner mit RST ab (halb offene Verbindung). Geschlossen: SYN, RST/ACK.',
            },
          },
          {
            question: {
              name: 'beheben',
              text: 'Was hast du abgeschaltet, und warum ist jeder unnötige Dienst ein Risiko?',
              answer: 'Den Webserver auf dem Testgerät und den Mailserver auf dem Webserver DMZ. Jeder Dienst kann Fehler haben und wird vielleicht nicht gepflegt; was nicht läuft, kann niemand angreifen.',
            },
          },
          { check: 8 },
        ],
      },
      {
        id: 'a5',
        heading: 'Auftrag 5 – Die Firewall von aussen prüfen',
        stars: 4,
        catalog: 'Protokollanalyse – Auftrag 5: Die Firewall von aussen prüfen',
        blocks: [
          { p: 'Scanne vom Prüfgerät im Internet die öffentliche Adresse **203.0.113.2** (Vorgehen «Ports prüfen ohne Suche» oder **nmap -Pn 203.0.113.2**).' },
          {
            fields: [
              { label: 'Offene Ports vorher', name: 'vorher', answer: '25, 80, 110, 143' },
              { label: 'Offene Ports nachher', name: 'nachher', answer: '25, 80' },
              { label: 'Zustand von Port 443', name: 'zustand', answer: 'gefiltert' },
            ].map((f) => ({ ...f, wide: true })),
          },
          {
            question: {
              name: 'nat',
              lines: 3,
              text: 'Die Dienste laufen auf 10.10.1.20. Warum sieht das Prüfgerät sie trotzdem, und unter welcher Adresse?',
              answer: 'Die Firewall leitet die Ports weiter (Portweiterleitung, DNAT). Von aussen ist nur die öffentliche Adresse 203.0.113.2 sichtbar; die private Adresse 10.10.1.20 wird im Internet nicht geroutet.',
            },
          },
          {
            question: {
              name: 'innen',
              text: 'Warum bleibt der Abruf von E-Mail aus dem Intranet möglich, obwohl 110 und 143 von aussen zu sind?',
              answer: 'Entfernt wurde nur die Weiterleitung an der WAN-Adresse. Aus dem Intranet spricht man den Server direkt unter 10.10.1.20 an; der Mailserver selbst läuft weiter.',
            },
          },
          { check: 7 },
        ],
      },
    ],
  },
];

// --- Fallbeispiele (Subnetting und Routing) ----------------------------------------------
// Daten wie in src/ui/catalogM129Cases.ts (CASE_1, CASE_2).
const CASES = [
  {
    n: 1, id: 'm129-case-a1', firm: 'Alpenblick AG', block: '10.10.0.0/24', edge: 'Zürich', wan: '203.0.113.2', provider: '203.0.113.1', stars: 4, chain: false,
    sites: [
      { name: 'Zürich', pcs: 120, net: '10.10.0.0/25', mask: '255.255.255.128', gw: '10.10.0.1', first: '10.10.0.2', last: '10.10.0.126', bc: '10.10.0.127' },
      { name: 'Bern', pcs: 60, net: '10.10.0.128/26', mask: '255.255.255.192', gw: '10.10.0.129', first: '10.10.0.130', last: '10.10.0.190', bc: '10.10.0.191' },
      { name: 'Basel', pcs: 25, net: '10.10.0.192/27', mask: '255.255.255.224', gw: '10.10.0.193', first: '10.10.0.194', last: '10.10.0.222', bc: '10.10.0.223' },
      { name: 'Luzern', pcs: 10, net: '10.10.0.224/28', mask: '255.255.255.240', gw: '10.10.0.225', first: '10.10.0.226', last: '10.10.0.238', bc: '10.10.0.239' },
    ],
    transits: [
      { a: 'Zürich', b: 'Bern', net: '10.10.0.240/30', ipA: '10.10.0.241', ipB: '10.10.0.242' },
      { a: 'Zürich', b: 'Basel', net: '10.10.0.244/30', ipA: '10.10.0.245', ipB: '10.10.0.246' },
      { a: 'Zürich', b: 'Luzern', net: '10.10.0.248/30', ipA: '10.10.0.249', ipB: '10.10.0.250' },
    ],
    routes: [
      ['R-Zürich', '0.0.0.0/0 über 203.0.113.1; 10.10.0.128/26 über 10.10.0.242; 10.10.0.192/27 über 10.10.0.246; 10.10.0.224/28 über 10.10.0.250; NAT am WAN'],
      ['R-Bern', '0.0.0.0/0 über 10.10.0.241'],
      ['R-Basel', '0.0.0.0/0 über 10.10.0.245'],
      ['R-Luzern', '0.0.0.0/0 über 10.10.0.249'],
    ],
    goals: 16,
  },
  {
    n: 2, id: 'm129-case-a2', firm: 'Bodensee AG', block: '172.20.0.0/22', edge: 'Hauptsitz', wan: '203.0.113.6', provider: '203.0.113.5', stars: 5, chain: true,
    sites: [
      { name: 'Hauptsitz', pcs: 500, net: '172.20.0.0/23', mask: '255.255.254.0', gw: '172.20.0.1', first: '172.20.0.2', last: '172.20.1.254', bc: '172.20.1.255' },
      { name: 'Produktion', pcs: 200, net: '172.20.2.0/24', mask: '255.255.255.0', gw: '172.20.2.1', first: '172.20.2.2', last: '172.20.2.254', bc: '172.20.2.255' },
      { name: 'Lager', pcs: 100, net: '172.20.3.0/25', mask: '255.255.255.128', gw: '172.20.3.1', first: '172.20.3.2', last: '172.20.3.126', bc: '172.20.3.127' },
      { name: 'Verkauf', pcs: 50, net: '172.20.3.128/26', mask: '255.255.255.192', gw: '172.20.3.129', first: '172.20.3.130', last: '172.20.3.190', bc: '172.20.3.191' },
    ],
    transits: [
      { a: 'Hauptsitz', b: 'Produktion', net: '172.20.3.192/30', ipA: '172.20.3.193', ipB: '172.20.3.194' },
      { a: 'Produktion', b: 'Lager', net: '172.20.3.196/30', ipA: '172.20.3.197', ipB: '172.20.3.198' },
      { a: 'Lager', b: 'Verkauf', net: '172.20.3.200/30', ipA: '172.20.3.201', ipB: '172.20.3.202' },
    ],
    routes: [
      ['R-Hauptsitz', '0.0.0.0/0 über 203.0.113.5; 172.20.2.0/24, 172.20.3.0/25, 172.20.3.128/26, 172.20.3.196/30, 172.20.3.200/30 über 172.20.3.194; NAT am WAN'],
      ['R-Produktion', '0.0.0.0/0 über 172.20.3.193; 172.20.3.0/25, 172.20.3.128/26, 172.20.3.200/30 über 172.20.3.198'],
      ['R-Lager', '0.0.0.0/0 über 172.20.3.197; 172.20.3.128/26 über 172.20.3.202'],
      ['R-Verkauf', '0.0.0.0/0 über 172.20.3.201'],
    ],
    goals: 16,
  },
];

const caseSheet = (c) => ({
  ...M129,
  file: `M129_Fallbeispiel_${c.n}`,
  block: 'Fallbeispiele',
  title: `Fallbeispiel ${c.n} (Subnetting und Routing): ${c.firm}`,
  subtitle: `Block ${c.block}, VLSM, vier Router, statisches Routing · Richtzeit 2 × 90 Minuten`,
  entries: [c.id],
  projects: [`M129_Fallbeispiel_${c.n}`],
  intro: [
    { p: `Die **${c.firm}** hat vier Standorte und bekommt vom Provider den Adressblock **${c.block}**. In leyoNET stehen je Standort ein Switch und zwei Notebooks; Internet und Webserver (198.51.100.10) sind vorbereitet. **Die vier Router baust du selbst.**` },
    { table: [['Standort', 'Anzahl PCs', 'Router', 'Notebooks'], ...c.sites.map((s) => [s.name, String(s.pcs), `R-${s.name}`, `${s.name}_first, ${s.name}_last`])], widths: [1.4, 1, 1.4, 2.6] },
    { h: 'Regeln' },
    {
      list: [
        'Netze nach **VLSM** vergeben: das grösste zuerst, lückenlos ab dem Anfang des Blocks.',
        `Danach die **Transitnetze** (/30) in dieser Reihenfolge: ${c.transits.map((t) => `R-${t.a} - R-${t.b}`).join(', ')}. Der zuerst genannte Router bekommt die kleinere Adresse.`,
        '**Gateway** = kleinste Hostadresse des Netzes (eth0 des Routers).',
        '**Standort_first** = kleinste freie Hostadresse (Gateway + 1), **Standort_last** = letzte Hostadresse (Broadcast - 1).',
        `Internet: R-${c.edge} mit ${c.wan}/30, Provider ${c.provider}. Private Adressen brauchen **NAT** am WAN von R-${c.edge}.`,
        c.chain ? `Routing **statisch**, die Router stehen in einer Kette ab R-${c.edge}. Jedes Netz muss jedes andere erreichen.` : `Routing **statisch**, R-${c.edge} steht in der Mitte (Sternform). Jedes Netz muss jedes andere erreichen.`,
      ],
    },
    { tip: 'Reihenfolge beim Rechnen: Hosts je Standort -> nötige Hostbits -> Präfix -> Netzadresse, Gateway, first, last, Broadcast. Der IP-Rechner in leyoNET (Werkzeuge) hilft beim Kontrollieren.' },
  ],
  sections: [
    {
      id: 'teil1',
      heading: 'Teil 1 – Planen: den Adressblock aufteilen',
      blocks: [
        ...c.sites.flatMap((s, i) => [
          { h: `${s.name} (${s.pcs} PCs)` },
          {
            fields: [
              ...subnetFields(`s${i}_`, { net: s.net, mask: s.mask, first: s.gw, last: s.last, bc: s.bc, router: s.gw }),
              { label: `${s.name}_first`, name: `s${i}_nbf`, answer: s.first },
              { label: `${s.name}_last`, name: `s${i}_nbl`, answer: s.last },
            ],
          },
        ]),
        { h: 'Transitnetze' },
        {
          fields: c.transits.flatMap((t, i) => [
            { label: `R-${t.a} - R-${t.b}: Netz`, name: `t${i}_net`, answer: t.net },
            { label: `R-${t.a} / R-${t.b}`, name: `t${i}_ips`, answer: `${t.ipA} / ${t.ipB}` },
          ]),
        },
        { question: { name: 'rest', lines: 2, text: `Wie viele Adressen des Blocks ${c.block} bleiben frei? Wo beginnt der freie Bereich?`, answer: c.n === 1 ? '4 Adressen: 10.10.0.252/30 (bis 10.10.0.255).' : '52 Adressen: ab 172.20.3.204 bis 172.20.3.255.' } },
      ],
    },
    {
      id: 'teil2',
      heading: 'Teil 2 – Aufbauen: vier Router und Routing',
      stars: c.stars,
      catalog: `Fallbeispiel ${c.n} (Subnetting und Routing): ${c.firm}`,
      blocks: [
        { p: `Ziehe vier Router auf die Fläche, benenne sie (R-Standort), verkabele sie mit den Switches, untereinander${c.n === 1 ? ' sternförmig' : ' in einer Kette'} und R-${c.edge} mit dem Provider. Trage die Adressen aus Teil 1 ein, auch bei den Notebooks (mit Gateway). Zu wenige Anschlüsse? Router -> Erweitert -> Anschlüsse.` },
        { h: 'Statische Routen planen: Welche Netze kennt der Router nicht direkt, und über wen erreicht er sie?' },
        { fields: c.routes.map(([r, a], i) => ({ label: r, name: `route${i}`, answer: a, wide: true })) },
        { question: { name: 'rueckweg', lines: 3, text: c.chain ? 'Warum braucht R-Verkauf nur eine Route, R-Hauptsitz aber sechs?' : 'Warum genügt den Aussenstandorten eine einzige Route?', answer: c.chain ? 'R-Verkauf liegt am Ende der Kette: Alles Fremde geht zum Nachbarn (Standardroute). R-Hauptsitz liegt am Anfang: Für das Internet hat er die Standardroute, jedes Netz weiter hinten in der Kette braucht eine eigene Route (oder eine Sammelroute 172.20.2.0/23). Jedes Paket braucht ausserdem einen Rückweg.' : 'Alles, was nicht im eigenen Netz liegt, geht zu R-' + c.edge + ' (Standardroute). Erst R-' + c.edge + ' muss die einzelnen Standortnetze kennen.' } },
        { h: 'Abnahme' },
        {
          fields: [
            { label: `${c.sites[3].name}_last: ping ${c.sites[0].first}`, name: 'ab1', answer: 'Antwort' },
            { label: `${c.sites[1].name}_first: ping 198.51.100.10`, name: 'ab2', answer: 'Antwort' },
            { label: `${c.sites[3].name}_last: http://198.51.100.10/`, name: 'ab3', answer: 'Seite «Internet»' },
          ],
        },
        { check: c.goals },
      ],
    },
  ],
});

export const M129_CASE_SHEETS = CASES.map(caseSheet);
