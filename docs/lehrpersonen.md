# Hinweise für Lehrpersonen

## Einsatz nach Lehrjahr

| Stufe | Profil | Typische Themen | Katalog |
|---|---|---|---|
| 1. Lehrjahr | 1 | Zwei PCs, Switch, Subnetze, Router, DHCP, erste Pakete (ARP, ICMP) | ★ – ★★ |
| 1.–2. Lehrjahr | 2 | DNS, Web, WLAN, Internet, statische Routen, Ports abschalten, VLSM, Offerten (Budget) | ★★ – ★★★ |
| 2.–3. Lehrjahr | 3 | VLANs mit Farben, STP und Broadcast-Sturm, NAT, Firewall, Modems, Client-Gruppen, CLI | ★★★ |
| 3.–4. Lehrjahr | 4 | Serielle WAN-Leitungen, OSPF, RIP, statisches NAT/DMZ, CGNAT, IPv6 (SLAAC, DHCPv6), DS-Lite, VPN, SSH, Hex und pcap | ★★★★ |
| Fachhochschule | 5 | BGP zwischen autonomen Systemen | ★★★★★ |

Profile und Funktionsdateien: [funktionsprofile.md](funktionsprofile.md).

## Einführungsvideos für Lernende

Auf [leyonet.ch/schulung.html](https://leyonet.ch/schulung.html) führen drei Videos von je rund zwei Minuten ein: «Was ist wo?», «Dein erstes Netz» und «Aufgaben lösen» (Klasse beitreten, prüfen, Hilfe holen, abgeben). Jedes hat Kapitel zum Anspringen und Untertitel auf Deutsch und Englisch. Darunter stehen alle Arbeitsblätter einzeln und als ZIP.

## Demo-Netze zum Vorführen

**Schaufenster:** [app.leyonet.ch/?schaufenster](https://app.leyonet.ch/?schaufenster) zeigt den Firmenverbund (drei Rechenzentren mit Racks und VLAN-Farben, ein Büro mit Firewall, IP-Telefonen, PoE, WLAN und DHCP, dazu DNS, Telefonanlage, Load Balancer, Mail und Syslog, alles über IPsec verbunden) schreibgeschützt in einer Schleife, z.B. für den Beamer am Infotag. Mit `?schaufenster=<Demo>` läuft jede andere Demo so, die Namen stehen im Wiki unter [Crashkurs → Alle Demo-Netze](https://leyonet.ch/wiki/crashkurs.html#alle-demo-netze).

**Crashkurs und Theorie:** Das [Wiki](https://leyonet.ch/wiki/) erklärt den Einstieg in 30 Minuten und hat zu jedem Gerät und Protokoll eine Theorieseite mit Beispiel und Norm, passend für die Lernenden.

**Datei → Demo-Netze …** (oder ▶ in der Werkzeugleiste) enthält zu jedem Protokoll ein fertig konfiguriertes Netz. **Vorführen** lädt es, startet die Simulation und löst nach kurzer Zeit die passende Aktion aus, mit geöffnetem Desktop (z.B. Ping, `tracert`, Webseite, E-Mail). So lässt sich ein Protokoll im Unterricht ohne Vorbereitung zeigen. **Öffnen** lädt das Netz nur, zum Erklären oder Verändern. Das bisherige Projekt holt «Rückgängig» zurück.

| Thema | Demo | Was die Klasse sieht |
|---|---|---|
| Grundlagen | ARP und Ping im LAN | ARP-Broadcast, Antwort, vier ICMP-Echos, MAC-Tabelle des Switches |
| Grundlagen | Standardgateway | Paket an den Router, TTL sinkt |
| Dienste | DHCP (DORA) | Discover, Offer, Request, Ack; `ipconfig /all` |
| Dienste | DNS, TCP und HTTP | DNS-Abfrage, TCP-Handshake, HTTP im Browser |
| Dienste | E-Mail | SMTP, IMAP |
| Switching | VLAN und Spanning Tree | blockierter Port, 802.1Q-Tag auf dem Trunk |
| Switching | Broadcast-Sturm | Schleife ohne STP, Sturm-Warnung |
| Switching | Port-Channel mit LACP | zwei Kabel gebündelt, LACPDUs, kein blockierter Port |
| Switching | VXLAN zwischen zwei Standorten | ARP und Ping in UDP 4789, OSPF-Underlay mit Loopbacks |
| Routing | Rechenzentrum Leaf-Spine mit BGP und VXLAN | eBGP-Underlay mit Loopbacks, zwei VNIs über drei Leafs, ARP und Ping in UDP 4789 |
| Routing | VRF: zwei Kunden, gleiche Adressen | gleiche Adresse, verschiedene Server je nach VRF |
| Switching | Router-on-a-Stick, Layer-3-Switch | Routing zwischen VLANs, DHCP-Relay |
| Routing | Statische Routen, OSPF, RIP, BGP | `tracert` über die Router, Protokollmeldungen, gelernte Routen |
| Zugang | NAT, Internet-Box (CPE), serielle Leitung mit PPP, WLAN-Mesh | NAT-Tabelle, DOCSIS-Aufbau, LCP/IPCP, Mesh |
| Sicherheit | Firewall mit DMZ; Firewall-Gerät und ACL | Webseite erlaubt, Ping blockiert, Trefferzähler je Regel; Zonen WAN/LAN/DMZ, ACL am Switch-Port verwirft Gast-Pings |
| Sicherheit | VPN zwischen zwei Standorten | IKEv2-Aushandlung, ESP-Pakete im Internet, Tunnelstatus |
| Routing | Firmenverbund: Rechenzentren und Büro (Schaufenster) | drei Bauarten (dreistufig, Core/Distribution, Collapsed Core), Racks mit VLAN-Farben, Glasfaser/Kabel/VDSL/Mobilfunk, IPsec-Vollnetz, DNS, RSTP, LACP, Load Balancer; Büro Luzern mit Firewall-Zonen, PoE, IP-Telefonen an der Telefonanlage in Zürich (QoS), Kamera, WLAN, DHCP; Mail in Bern, Syslog im Monitoring |
| Routing | Klassen-Verbund | Standorte an der Zentrale, Ping durch NAT, Webseite per Portweiterleitung |

**Schritt für Schritt** (bei ARP/Ping, Gateway, DHCP, DNS/HTTP, SNAT, DNAT, Internet-Box, DS-Lite, Firewall, Firewall-Gerät mit ACL, VPN, VXLAN, Port-Channel und Rechenzentrum): Ein Avatar als Lehrperson erklärt den Testfall in kleinen Schritten. Er hebt Geräte hervor, öffnet die passenden Einstellungen, startet Aktionen und hält die Simulation an, damit die Klasse im Einzelschritt mitgeht. Jede Person kann den Avatar selbst einstellen (Frisur, Bart, Brille, Hautton, Shirt, Headset); gespeichert wird nur das Aussehen, im eigenen Browser.

Tipp: Vorführen, dann mit **Leertaste** anhalten und mit **N** im Einzelschritt weitergehen. Jedes ankommende Paket wird dabei Schicht für Schicht ausgepackt (OSI-Farben unten eingeblendet), was die Kapselung gut sichtbar macht. Jede Demo wird bei jedem Release automatisch geprüft (`src/ui/demos.test.ts`); die Dateien liegen auch in [docs/beispiele](beispiele).

## Aufgabenkatalog

**Werkzeuge → Aufgaben-Katalog** enthält fertige Übungen mit automatischer Prüfung. Jede Übung schaltet beim Start die Funktionen ein, die sie braucht, sofern Profil und Admin das erlauben. Für jede gibt es im Code eine Musterlösung, die ein Test bei jedem Build prüft (`src/ui/catalog.test.ts`).

Die vollständige, immer aktuelle Liste aller Übungen mit Sternen, Modulreihe und passender Theorieseite steht im Wiki unter [Übungen und Arbeitsblätter](https://leyonet.ch/wiki/uebungen-einsetzen.html#alle-uebungen); sie wird bei jedem Release aus dem Katalog erzeugt.

**Abschlussübung «Büro einrichten»** (★★★★★, Profil 4): ein ganzes kleines Firmennetz wie das Büro Luzern im [Schaufenster](https://app.leyonet.ch/?schaufenster). Verkabelt ist schon alles; die Lernenden richten Firewall (NAT, Routen, Gast-Zone), Layer-3-Switch mit VLANs und DHCP, PoE-Switch, Telefone an der Telefonanlage und ein Gast-WLAN ein, das nicht ins Büro darf. Zehn Ziele, Arbeitsblatt mit Musterlösung. Gut als Abschluss nach den Übungen zu VLAN, DHCP, Firewall, PoE und Telefonie.

## Modul 117: Übungen, Arbeitsblätter und Prüfung

Im Aufgaben-Katalog gibt es den Reiter **«M117»** (Reiter oben im Katalog) mit den Übungen aus Block 6 «IP und Router» und Block 7 «Netzwerkdienste»:

| Sterne | Übung | Arbeitsblatt |
|---|---|---|
| ★ | UE03 Router01 – Auftrag 1: Ein Netz mit zwei Switches | M06C_M117_UE03_Router01 |
| ★ | UE03 Router01 – Auftrag 2: Zwei Netze an denselben Switches | M06C_M117_UE03_Router01 |
| ★★ | UE03 Router01 – Auftrag 3: Maske /25 | M06C_M117_UE03_Router01 |
| ★★ | UE03 Router01 – Auftrag 4: Maske /26 (optional) | M06C_M117_UE03_Router01 |
| ★★ | UE04 Router02 – Auftrag 1: Ein Router verbindet Sursee und Zürich | M06D_M117_UE04_Router02 |
| ★★★ | UE04 Router02 – Auftrag 2: Zwei Router mit Transitnetz | M06D_M117_UE04_Router02 |
| ★★★★ | UE05 Router03: Drei Standorte mit Transitnetzen | M06E_M117_UE05_Router03 |
| ★★★ | UE01 Netzwerkdienste: Firmennetz Watch SA mit DHCP | M07A_M117_UE01_Netzwerkdienste |
| ★★★★ | UE02 Netzwerkdienste: Webserver, DNS und feste Zuweisungen | M07B_M117_UE02_Netzwerkdienste |
| ★★★★★ | UE03 Netzwerkdienste: Firmennetz Holzer AG (Prüfungsvorbereitung mit Punkten und Note) | M07C_M117_UE03_Netzwerkdienste |

Zu jeder Übung gibt es ein **ausfüllbares Arbeitsblatt** (PDF) mit den Fragen, die sich nicht automatisch prüfen lassen (Netz-ID, Beobachtungen, Begründungen), dazu eine Version mit Musterlösung: [docs/arbeitsblaetter](arbeitsblaetter/README.md). Für den Einsatz an der Schule (Datenschutz und Informationssicherheit): [ISDS-Konzept](isds-konzept.md) und [DSFA-Abklärung](dsfa-abklaerung.md). Die Musterlösungen gibt es nicht zum Herunterladen, sondern für Lehrpersonen auf Anfrage per E-Mail (Adresse im Impressum auf [leyonet.ch](https://leyonet.ch/impressum.html)). Die Lernenden geben das ausgefüllte PDF und ihre Projektdateien über die Plattform der Klasse ab (z.B. Teams oder Moodle); ausgewertet wird mit **«Abgaben auswerten …»**.

Die praktische Prüfung (LB3) erstellt **Werkzeuge → Prüfung erstellen …**: eine gewürfelte Variante oder eine eigene je Platz, 84 Punkte, Note = 5 × Punkte / 84 + 1. Die Lernenden erhalten eine Prüfungsdatei ohne Prüfbausteine und Lösungen; du behältst den Schlüssel und wertest damit aus, mit Nachkorrektur und Berichten. Jede andere Aufgabe wird mit **Werkzeuge → Als Prüfung speichern …** zur Prüfung, auch als Fehlersuche mit zufälligen Fehlern je Platz. In der **Webversion** lädst du Prüfungsdatei und Schlüssel in der Admin-Konsole (`/admin`, eigener Tab) hoch, gibst die Prüfungszeit an, verteilst Prüfungsblätter (PDF, mit Eigenständigkeitserklärung) oder Platzkarten mit Platz-Codes, postest den fertigen Text mit dem Link in Teams, gibst je Platz Nachteilsausgleich und lässt am Ende automatisch auswerten; gespeichert wird alle 20 Sekunden. Die Lernenden geben mit «📤 Abgeben» ab (danach ist der Platz geschlossen, das Cockpit zeigt den Zeitpunkt), sonst automatisch am Ende der Zeit. Ablauf, Prüfungsmodus, «wer ist wer» und Grenzen: [pruefungen.md](pruefungen.md).

## Modul 129: Subnetting, Routing und Protokollanalyse

Der Reiter **«M129»** im Aufgaben-Katalog enthält vier Gruppen mit ausfüllbaren Arbeitsblättern. Alles läuft in leyoNET: Router, Firewall, Server und die Paketanalyse. Adressen im «Internet» stammen aus den Dokumentationsbereichen nach RFC 5737, Namen enden auf `.example`.

| Sterne | Übung | Arbeitsblatt |
|---|---|---|
| ★★ | Subnetting – Auftrag 1: Vier gleich grosse Subnetze | M129_Subnetting |
| ★★★★ | Subnetting – Auftrag 2: Subnetze nach Bedarf (VLSM) | M129_Subnetting |
| ★★★ | Subnetting – Auftrag 3: Fehlersuche im Firmennetz | M129_Subnetting |
| ★★★ | Statisches Routing – Auftrag 1: Drei Router statisch verbinden | M129_Routing |
| ★★★★ | Statisches Routing – Auftrag 2: Ins Internet mit NAT | M129_Routing |
| ★★★ | Statisches Routing – Auftrag 3: Verwaltungsnetz und SSH | M129_Routing |
| ★★★ | Dynamisches Routing – Auftrag 1: Automatisch routen mit RIP | M129_Dynamisches_Routing |
| ★★★★ | Dynamisches Routing – Auftrag 2: OSPF mit Standardroute | M129_Dynamisches_Routing |
| ★★ | Protokollanalyse – Auftrag 1: ICMP und TTL | M129_Protokollanalyse |
| ★★★ | Protokollanalyse – Auftrag 2: DHCP | M129_Protokollanalyse |
| ★★★★ | Protokollanalyse – Auftrag 3: ARP, DNS und HTTP | M129_Protokollanalyse |
| ★★★ | Protokollanalyse – Auftrag 4: Netzscan | M129_Netzscan |
| ★★★★ | Protokollanalyse – Auftrag 5: Die Firewall von aussen prüfen | M129_Netzscan |
| ★★★★ | Fallbeispiel 1 (Subnetting und Routing): Alpenblick AG | M129_Fallbeispiel_1 |
| ★★★★★ | Fallbeispiel 2 (Subnetting und Routing): Bodensee AG | M129_Fallbeispiel_2 |

**Fallbeispiele (Subnetting und Routing):** Eine Firma mit vier Standorten bekommt einen Adressblock (Alpenblick AG: 10.10.0.0/24, Sternform; Bodensee AG: 172.20.0.0/22, Kette über vier Router). Geroutet wird in beiden **statisch**, und jedes Netz muss jedes andere erreichen. Die Lernenden teilen ihn nach VLSM auf (grösstes Netz zuerst, dann die Transitnetze /30), tragen je Standort zwei Notebooks ein (`Standort_first` = Gateway + 1, `Standort_last` = letzte Hostadresse) und bauen die vier Router selbst; Internet und Webserver sind vorgebaut, NAT am Edge-Router gehört dazu. Das Arbeitsblatt hat zwei Teile: Planen (Subnetting) und Aufbauen (Routing).

Neu sind **Fragen direkt in leyoNET** (Baustein «Antwort»): z.B. der EtherType von ARP oder die TTL nach der Firewall. «Prüfen» bewertet sie zusammen mit den Netzzielen. Die Arbeitsblätter zum Routing zeigen die Theorie und Beispielbefehle mit anderen Adressen; die Befehle für das eigene Netz erarbeiten die Lernenden selbst (Musterlösung im Blatt `_mL`). Zum Schluss speichern sie auf jedem Router mit `copy running-config startup-config`, das prüft die Übung mit. Nummern und Titel der Übungen lassen sich später an die Unterlagen der Schule anpassen (`src/ui/catalogM129.ts`, Texte in `src/i18n`, Arbeitsblätter in `scripts/arbeitsblaetter/inhaltM129.mjs`).

### Modul 145: VLAN, Inter-VLAN-Routing, DHCP, Netzwerkdesign

Der Reiter **«M145»** folgt den Unterrichtseinheiten UE02 bis UE09 und ergänzt sie um Netzwerkdesign (UE10 Three-Tier, UE11 Collapsed Core) und drei Zusatzübungen. Zu jeder UE gibt es ein Arbeitsblatt in [docs/arbeitsblaetter/](arbeitsblaetter/README.md). Die Übungen bauen auf einem gemeinsamen Firmennetz auf: ENTWICKLUNG VLAN 10, VERWALTUNG VLAN 20, SALES VLAN 30, ITMGMT VLAN 40, je 192.168.<VLAN>.0/24, Gateway .1.

| Sterne | Übung | Arbeitsblatt |
|---|---|---|
| ★ | UE02 Netzwerk OldSchool: Zwei Netze mit einem Router | M145_UE02_Netzwerk_OldSchool |
| ★★ | UE03 Portbasiertes VLAN | M145_UE03_Portbasiertes_VLAN |
| ★★★ | UE04 Trunk VLAN über zwei Stockwerke | M145_UE04_Trunk_VLAN |
| ★★★ | UE05 VLAN Theorie-Check (Broadcast mit Native-VLAN-Fehlern) | M145_UE05_VLAN_Theorie_Check |
| ★★★ | UE06 Router-on-a-Stick | M145_UE06_Router_on_a_Stick |
| ★★★ | UE07 Layer-3-Switch mit SVIs | M145_UE07_Layer_3_Switch |
| ★★★★ | UE07b Layer-3-Switch mit ACL | M145_UE07b_Layer_3_Switch_mit_ACL |
| ★★★ | UE08 DHCP-Pools auf dem Layer-3-Switch | M145_UE08_DHCP |
| ★★★★ | UE09 DHCP extern mit Relay | M145_UE09_DHCP_extern |
| ★★★★★ | UE10 Three-Tier (Core, Distribution, Access, OSPF) | M145_UE10_Three_Tier |
| ★★★★ | UE11 Collapsed Core mit Spanning Tree | M145_UE11_Collapsed_Core |
| ★★★★ / ★★★ / ★★★★ | Zusatz 1–3: Fehlersuche, Management-VLAN und natives VLAN, Port-Channel | M145_Zusatzuebungen |

Neu dafür: DHCP-Pools auf Routern und Layer-3-Switches («ip dhcp pool»), Zugriffslisten an VLAN-Interfaces («ip access-group NAME in|out» auf «interface vlan N») und die Prüfbausteine `hostVlan` und `trunk`. Das Rätsel in UE05 ist eine eigene Aufgabe von leyoNET (nicht aus den Unterlagen kopiert).

Weitere Module erhalten einen eigenen Reiter, sobald ihre Übungen eine Reihe (`series`) haben, z.B. `m123`.

### Katalog durchsuchen

Oben im Katalog sucht das Suchfeld in Titel, Beschreibung, Arbeitsblatt und Themen (mehrere Wörter: alle müssen vorkommen, «ue» findet auch «ü»). Die **Themen** (VLAN, DHCP, OSPF, ACL …) leitet leyoNET aus den Funktionen und Prüfbausteinen jeder Übung ab; ein Klick filtert, mehrere Themen zeigen Übungen mit mindestens einem davon. **«Nur passend zu meinem Profil»** blendet Übungen aus, die Funktionen ausserhalb des eingestellten Funktionsprofils brauchen.


## IPv6-Grundkurs (Reiter «IPv6 GK»)

Der Reiter **«IPv6 GK»** gehört zum Online-Kurs auf [leyonet.ch/kurs-ipv6.html](https://leyonet.ch/kurs-ipv6.html) (auch englisch). Jede der sieben Einheiten folgt AVIVA: Lernziele, Quiz zum Einstieg, Video (deutsch, Untertitel de/en) und Theorie, Übungen mit einblendbaren Lösungen, Laborarbeit in leyoNET, Reflexionsfragen. Der Knopf «Labor öffnen» auf der Kursseite startet die Übung direkt (`app.leyonet.ch/?uebung=ipv6-gk-N`). Grundlage ist ein Bildungskonzept für sieben Kursabende zu zwei Lektionen; die Kursseite enthält dazu einen Ablauf für Lehrpersonen. Auf der Kursseite steht jede Einheit in einem eigenen Reiter; Lernende haken Übungen, Laborarbeit und Reflexion als «Erledigt» ab und sehen ihren Fortschritt je Einheit. Der Fortschritt bleibt nur im eigenen Browser (kein Konto, nichts auf einem Server).

| Sterne | Einheit | Arbeitsblatt |
|---|---|---|
| ★★ | 1 Aufbau einer IPv6-Adresse (RFC 4291, RFC 5952) | Uebung_ipv6-gk-1 |
| ★★ | 2 Adresstypen und Gültigkeitsbereich (Global, Link-Local, ULA nach RFC 4193) | Uebung_ipv6-gk-2 |
| ★★★ | 3 ICMPv6: Ping, Traceroute, Fehlersuche mit fehlender Rückroute (RFC 4443) | Uebung_ipv6-gk-3 |
| ★★★ | 4 Neighbor Discovery und SLAAC (RFC 4861, RFC 4862) | Uebung_ipv6-gk-4 |
| ★★★ | 5 DHCPv6 und DNS mit AAAA (RFC 9915, RFC 8106) | Uebung_ipv6-gk-5 |
| ★★★★ | 6 Laborarbeit «Meine erste IPv6-Umgebung»: drei LANs, zwei Router, SLAAC, DHCPv6, Routen, DNS | Uebung_ipv6-gk-6 |
| ★★★ | 7 Dual Stack und Ausblick (DS-Lite, NAT64/DNS64, 464XLAT) | Uebung_ipv6-gk-7 |

Gegenüber dem ursprünglichen Konzept ist der Kurs auf den heutigen Stand gebracht: ICMPv6 vor NDP/SLAAC und DHCPv6 (die Router Advertisements braucht es für beides), keine «Broadcast-Adresse» mehr (IPv6 kennt keinen Broadcast), DHCPv6 nach dem seit Januar 2026 gültigen RFC 9915, Interface-IDs nach RFC 8064/7217 und temporäre Adressen nach RFC 8981, zusätzlicher Dokumentationsbereich `3fff::/20` (RFC 9637), und das Quiz läuft direkt auf der Seite statt mit einem externen Dienst. Weitere zitierte Normen auf der Kursseite: /64-Grenze (RFC 7421), abgeschaffte Site-Local-Adressen (RFC 3879), ICMPv6-Filter (RFC 4890), NAT64 und DNS64 (RFC 6146, RFC 6147), 464XLAT (RFC 6877). Adressen nur aus `2001:db8::/32` und `fd00::/8`.
## Eigene Aufgaben

Unter **Werkzeuge → Aufgabe erstellen** entsteht eine Aufgabe aus dem aktuellen Netz und Prüfbausteinen. Gespeichert wird sie als `.json`, die Lernende öffnen. Beschreibung aller Bausteine: [aufgaben.md](aufgaben.md).

Ideen für die neuen Funktionen:

- **Offerte:** «Plane das Netz für ein Büro mit 12 Arbeitsplätzen für höchstens 20 000 CHF» → Bausteine `budget`, `ping`, `groupLeases`.
- **Fehlersuche Schleife:** Netz mit Ring ohne STP abgeben → `noStorm` und `ping`.
- **Provider wechseln:** Gleiches Heimnetz mit Kabel-, Glasfaser- und Mobilfunkmodem → `modemOnline`, `linkUp` mit `medium`.
- **Dynamisches Routing:** statische Routen durch OSPF ersetzen → `routeLearned` mit `protocol: "ospf"`, `neighbors`.
- **Firewall-Fehlersuche:** Netz mit falsch geordneten Regeln abgeben (Verbieten vor Erlauben) → `http` und `noPing`.
- **Dokumentation:** alle VLANs benennen und einfärben → `vlanDocumented`.

## Abgaben auswerten

**Werkzeuge → Aufgabe prüfen …** prüft die abgegebenen Dateien einer ganzen Klasse gegen die Aufgabe und exportiert die Punkte als CSV. Wo die Automatik unsicher ist (Gerät ähnlich benannt, Freitext weicht ab, Dokumentation anders geschrieben, Bewertung von Hand), ist die Zelle **orange**: bestätigen, Vorschlag übernehmen oder eigene Punkte eintragen ([pruefungen.md](pruefungen.md), «Auswerten»). Alle Dateien bleiben auf dem Gerät der Lehrperson.

## Webversion mit Klassen

In der Webversion eröffnet die Lehrperson in der Admin-Konsole eine Klasse mit einer Bezeichnung ohne Personenbezug (z.B. «INF22a»). **Code gross zeigen** stellt den Klassencode bildschirmfüllend für den Beamer dar, mit den Schritten zum Beitreten. Lernende wählen unter «Session» den Knopf **Klasse beitreten**; ihr eigener Code steht getrennt davon. Die Lehrperson sieht Session-Codes, aber keine Namen. Einrichtung: [plesk.md](plesk.md).

Im Reiter «Einladung» der Klasse steht eine **Einladung zum Kopieren** für Mail, Teams oder Lernplattform (oben in der Klasse auch «Einladung kopieren»), mit Direkt-Link `https://app.leyonet.ch/?klasse=CODE`: Er öffnet leyoNET mit eingetragenem Klassencode, die Lernenden klicken nur «Beitreten». Danach schliesst der Dialog, und oben steht die Klasse. **Ein Gerät tritt einer Klasse nur einmal bei:** Kommt es wieder, öffnet sich seine bisherige Session (der Browser merkt sich dafür eine zufällige Gerätekennung, siehe [datenschutz.md](datenschutz.md)). Platz und Gruppe fragt leyoNET nur, wenn beim Verbund «Lernende wählen Platz und Gruppe selbst» eingeschaltet ist; sonst vergibt der Server den nächsten freien Platz. Nicht mehr gebrauchte Sessions schliesst «Schliessen» bzw. «Inaktive schliessen» (Browser nicht offen).

Die Übersicht zeigt jede Klasse als Karte mit Klassencode (Klick kopiert ihn), Anzahl Lernende und Laufzeit. **Öffnen** führt in die Klasse: oben Name, Code und die wichtigsten Zahlen (Lernende, online, brauchen Hilfe, alles erfüllt, Angriffe abgewehrt) mit «Code gross zeigen», «Einladung kopieren» und dem Dashboard. Darunter vier Reiter: **Lernende** (die Liste), **Sicherheits-Szenarien** (Angriffe und Vorfälle für alle), **Einladung** und **Einstellungen** (Klassen-Verbund, Aufgaben ein- und ausblenden, Laufzeit verlängern, Klasse schliessen). «← Alle Klassen» oder ein Klick auf «Klassen» links führt zurück.

In der Liste der Lernenden (aktualisiert sich von selbst) stehen bei jedem Platz «Ansehen», «Öffnen» und «Erkennen»; «⋯» öffnet darunter Angriff, Vorfall und «Schliessen» nur für diesen Platz:

- **Fortschritt** und **Zustand**: erfüllte Lernziele der geladenen Aufgabe. Der Browser der Lernenden prüft das von selbst kurz nach jeder Änderung, «Abgeben» braucht es nicht. Orange heisst mindestens die Hälfte, grün alles erfüllt, magenta «braucht Hilfe» (Knopf **Hilfe anfordern** der Lernenden, quittiert mit «Hilfe erledigt»). Die Maus über «Fortschritt» erklärt die Zahl.
- **Erkennen**: Der Bildschirm dieser Session blinkt rot und zeigt den Platz. So findet man heraus, wer an welcher Session arbeitet. Die **Blinkdauer** (5–10 Sekunden, Standard 7) steht über der Liste und wird im Browser gemerkt. Der Knopf zeigt «Wird zugestellt …», bis sich der Browser der Lernenden meldet (alle 6 Sekunden), dann «Blinkt noch n s» bis zum Ende; «Nicht erreicht» nach 12 Sekunden ohne Meldung.
- **Ansehen**: nur lesen, alle 5 Sekunden neu geladen, Lernziele gleich grün oder rot geprüft (Fehlersuche am Beamer). Im Klassen-Verbund gilt dabei der Platz der angesehenen Session.
- **Sicherheits-Szenario** (Reiter «Sicherheits-Szenarien», je Platz unter «⋯»): simulierten Angriff wählen und an eine oder alle Sessions schicken; die Liste zeigt, wer ihn abgewehrt hat, und nach dem Abwehr-Einsatz Punkte und Dauer, darunter die Rangliste der Klasse (auch im Dashboard). Ablauf: [verbund.md](verbund.md#sicherheits-szenarien).
- **Physischer Vorfall** (Reiter «Sicherheits-Szenarien», je Platz unter «⋯», oben in der Ansicht eines Platzes): Brand, Überspannung, Diebstahl oder Bad USB mit wählbarer Anzahl Geräte; beim Bearbeiten sofort sichtbar; entfernt die Geräte wirklich (Bad USB setzt Rechner zurück), nicht rückgängig zu machen. Mit «Abwehr-Einsatz» stellen die Lernenden in einer Karte wieder her (Backup oder von Hand); Punkte und Rangliste wie bei Angriffen. Siehe [verbund.md](verbund.md#physische-vorfälle).
- **Öffnen**: Die Lehrperson bearbeitet die Session; die Änderungen gehen direkt an die Lernenden, die solange nur zusehen und danach mit dem neuen Stand weiterarbeiten. Nach 30 Sekunden ohne Eingabe (Klick, Taste, Maus) wird wieder nur angesehen, und die Lernenden arbeiten mit dem neuen Stand weiter. Die Liste frischt sich alle 6 Sekunden auf; solange die Maus darüber ist, rutschen keine Zeilen (neue Lernende erscheinen, sobald die Maus die Liste verlässt), damit «Öffnen» und «Ansehen» die gemeinte Session treffen.

Mit dem **Klassen-Verbund** baut jede Gruppe einen eigenen Standort und schliesst ihn an Ihre Klassen-Infrastruktur an; das **Dashboard** auf dem Beamer zeigt live, wer wirklich online ist, und Nachrichten fliegen zwischen den Standorten. Bei der Klasse blenden Sie ausserdem Übungen und ganze Module für die Klasse ein oder aus. Ablauf, Adressplan und Verbund-Übungen: [verbund.md](verbund.md).

Arbeiten mehrere Lehrpersonen auf derselben Instanz, legt der Hauptadmin **eigene Zugänge** an (Admin-Konsole → Zugänge): Jede Lehrperson sieht dann nur ihre Klassen und Prüfungen. Unter **Sicherheit** schützt jede Lehrperson ihren Zugang mit einer Authenticator-App (Zwei-Faktor); der Hauptadmin kann das für alle verlangen. **Sessions und Statistik** zeigt alle aktiven Sessions der eigenen Klassen mit Ansehen, Verlängern und Löschen.

## Schulungsvideos für Lehrpersonen

Auf [leyonet.ch/lehrmaterial.html](https://leyonet.ch/lehrmaterial.html) liegen Schulungsvideos für Lehrpersonen (Klassen führen, Prüfungen, Übungen einsetzen). Die Seite ist mit einem Zugangscode geschützt; den Code zeigt die Admin-Konsole unter **Lehrmaterial** jedem Zugang (Schule, Lehrperson, Hauptadmin), mit «Einladung kopieren» samt Link. Der Hauptadmin lädt die Videos dort hoch und kann den Code erneuern. Ohne Konto und ohne Cookie; Einzelheiten in [plesk.md](plesk.md#admin-konsole).

## Datenschutz im Unterricht

Lernende brauchen kein Konto und geben keine Namen ein. Projektdateien enthalten nur Technik (Geräte, Adressen, Konfiguration). Gerätenamen wie «PC Anna» sind möglich, aber nicht nötig. Am besten bittet man die Klasse, Geräte neutral zu benennen. Details und Vorlage für die Datenschutzerklärung: [datenschutz.md](datenschutz.md).
