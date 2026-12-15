---
titel: IT-Sicherheit: Angriffe und Abwehr
kurz: Bedrohungen nach STRIDE ordnen und typische Angriffe in der Simulation erkennen und abwehren: ARP-Spoofing, falscher DHCP-Server, SYN-Flood, Portscan, Passwörter raten; Nachweis mit Syslog.
reihenfolge: 9.5
schicht: 2 bis 7
hilfe: [attacks, response, l2security, syslog]
normen: [RFC 826, RFC 4987, RFC 7513, RFC 5424, RFC 5426]
uebungen: [sec-arp-spoof, sec-syn-flood, sec-ssh, sec-dhcp, sec-syslog, sec-build, verbund-angriff]
verwandt: [arp, tcp, ports-dienste, paketfilter, ssh, switch-sicherheit]
stichworte: [Schutzziele, CIA, Vertraulichkeit, Integrität, Verfügbarkeit, STRIDE, Angriff, Bedrohung, Backup, Spoofing, Denial of Service]
---
## Die drei Schutzziele

Informationssicherheit schützt drei Dinge, kurz **CIA** (Confidentiality, Integrity, Availability):

| Schutzziel | Bedeutung | Beispiel für einen Angriff | Gegenmassnahme |
|---|---|---|---|
| **Vertraulichkeit** | nur Berechtigte lesen mit | MAC-Flooding, Mitlesen im WLAN | Verschlüsselung (VPN, WPA, SSH), Port-Sicherheit |
| **Integrität** | Daten werden nicht unbemerkt verändert | falscher DHCP-Server, ARP-Spoofing | DHCP-Snooping, ARP-Schutz, Prüfsummen und Signaturen |
| **Verfügbarkeit** | Dienste sind erreichbar, wenn man sie braucht | SYN-Flood, Brand im Serverraum | SYN-Cookies, Redundanz ([[vrrp]]), Backup |

Oft kommen **Authentizität** (ist der Absender echt?) und **Nachvollziehbarkeit** (wer hat was getan? siehe Syslog weiter unten) dazu. STRIDE ordnet die Angriffe genau diesen Zielen zu.

## Bedrohungen ordnen: STRIDE

| Buchstabe | Bedrohung | Frage |
|---|---|---|
| S | Spoofing | Gibt sich jemand als jemand anderes aus? |
| T | Tampering | Verändert jemand Daten? |
| R | Repudiation | Kann jemand abstreiten, etwas getan zu haben? |
| I | Information Disclosure | Sieht jemand, was er nicht sehen darf? |
| D | Denial of Service | Legt jemand einen Dienst lahm? |
| E | Elevation of Privilege | Verschafft sich jemand mehr Rechte? |

## Sechs Angriffe in leyoNET

Alles läuft nur in der Simulation, es entsteht nie ein echtes Paket.

| Angriff | STRIDE | Was passiert | Abwehr |
|---|---|---|---|
| ARP-Spoofing | S | ARP kennt keine Echtheit (RFC 826): Der Angreifer behauptet, das Gateway zu sein | ARP-Schutz auf den Endgeräten |
| Falscher DHCP-Server | T | Mit erfundenen MAC-Adressen braucht er alle Adressen des echten Servers auf («DHCP Starvation») und verteilt dann selbst Adressen mit sich als Gateway und DNS | DHCP-Snooping (RFC 7513) und Port-Sicherheit am Switch |
| SYN-Flood | D | Viele halb offene Verbindungen füllen die Warteschlange (RFC 4987) | SYN-Cookies, Firewall-Regel |
| Portscan | I | offene Ports werden gesucht | nur nötige Dienste veröffentlichen, SSH am Router nur aus dem LAN |
| MAC-Flooding | I | Erfundene Absender füllen die MAC-Tabelle des Switches; er schickt fremden Verkehr an alle Ports, der Angreifer liest mit | Port-Sicherheit am Switch |
| SSH-Passwort raten | E | häufige Passwörter werden probiert | starkes Passwort, SSH von aussen sperren |

## Nachweis statt Abstreiten: Syslog

Gegen **Repudiation** hilft ein Protokoll an einem Ort, den der Angreifer nicht erreicht. Mit **Syslog** (Format nach RFC 5424, Versand über UDP 514 nach RFC 5426) melden Router, Switches, Firewalls und der Wächter der Rechner ihre Ereignisse an einen Syslog-Server: SSH-Anmeldungen, Verstösse gegen Port-Sicherheit und DHCP-Snooping, ARP-Spoofing, SYN-Flood und Portscans. Jede Meldung hat einen Schweregrad (0 Notfall bis 7 Debug), den Gerätenamen und eine Kennung wie `SSHFAIL`. Die Demo «Syslog: Wer war das?» zeigt es.

## Physische Vorfälle und Backup

Nicht jede Bedrohung kommt übers Netz. Ein **Brand** oder eine **Überspannung** zerstört Geräte (Verfügbarkeit, STRIDE: Denial of Service), ein **Diebstahl** nimmt Geräte samt Daten mit (Information Disclosure), ein **Bad-USB**-Stick gibt sich als Tastatur aus und setzt Rechner zurück (Tampering). Dagegen hilft **Vorbeugen**: In leyoNET lassen sich Geräte schützen, und ein geschütztes Gerät bleibt bei einem Vorfall verschont. Die Schutzmassnahmen stehen im Reiter «Allgemein» eines Geräts bzw. am Rack:

| Massnahme | Wo | Hilft gegen |
|---|---|---|
| **USB-Anschlüsse sperren** | PC, Notebook, Server | Bad USB |
| **Überspannungsschutz / USV** | alle Netzgeräte und Rechner | Überspannung (USV auch gegen Stromausfall) |
| **Festplatte verschlüsseln** | PC, Notebook, Server | schützt bei Diebstahl die Daten (das Gerät ist trotzdem weg) |
| **Abschliessbares Rack** | Rack auswählen → «Rack abschliessbar» | Diebstahl eingebauter Geräte |

Dazu gehören ein **zweiter Standort** für wichtige Dienste ([[klassen-verbund]]) und vor allem ein **Backup**: In leyoNET ist das ein Snapshot. Nach einem Vorfall findet man zuerst heraus, welche Geräte betroffen sind, dann spielt man das Backup zurück oder richtet die Geräte von Hand neu ein: gleicher Name, gleiche Adressen, gleiche Kabel. Wer kein Backup hat, merkt jetzt, wie viel Arbeit darin steckt. Die Übung **«Serverraum sichern»** lässt dich alle Schutzmassnahmen einmal einrichten.

## Selbst ausprobieren

Den **Angreifer** gibt es im Shop unter Endgeräte (Funktion «Sicherheits-Szenarien», ab Profil 3). Verkabeln, Adresse geben, rechts den Angriff wählen. Auf PC, Notebook und Server zeigt **Desktop → Sicherheit** den Wächter und die Schutzschalter. Offene Ports findet der Netzscanner ([[ports-dienste]]).

**Abwehr-Training** (Werkzeuge): Ein Angriff trifft das eigene Netz, eine Karte mit Zeitmesser führt durch Erkennen, Eindämmen und Bericht wie in einem Incident-Response-Team. Die Spuren stammen aus der Simulation, die Massnahme wird darin geprüft, am Schluss gibt es Zeitleiste und Punkte. **Physischen Vorfall üben …** lässt ein Gerät ausfallen (Brand, Überspannung, Diebstahl, Bad USB): Die Karte führt durch Erkennen (welche Geräte?), Wiederherstellen (Backup zurückspielen oder von Hand) und Bericht. Ein Snapshot vorher ist das Backup. Die Übung «Nach dem Brand: Backup zurückspielen» bringt eines mit.

In der Webversion startet die Lehrperson einen Angriff oder einen physischen Vorfall für die ganze Klasse ([[webversion]]); die Karte öffnet sich dann von selbst, Punkte und Dauer gehen an die Lehrperson.

> In echten Netzen sind solche Angriffe verboten. Wer ein Netz prüft, braucht den ausdrücklichen Auftrag der Betreiberin oder des Betreibers.
