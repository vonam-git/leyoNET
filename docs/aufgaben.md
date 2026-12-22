# Aufgaben erstellen

Eine **Aufgabendatei** ist eine normale Projektdatei (`.json`) mit einem zusätzlichen Block `tasks`. Er enthält Lernziele, die der Simulator auf Knopfdruck automatisch prüft. Lernende öffnen die Datei, bauen und konfigurieren das Netz und klicken im Bereich **Aufgabe** auf **Prüfen**.

## So entsteht eine Aufgabe

1. Startnetz aufbauen, z.B. zwei PCs und einen Router, noch ohne Kabel und Adressen.
2. **Werkzeuge → Aufgabe erstellen …** wählen. Tipp: Lösung zuerst bauen und «Ziele aus diesem Netz vorschlagen» klicken; leyoNET schlägt Ziele mit Punkten vor. Es öffnet sich ein Formular mit einer Vorlage: Pro Lernziel einen Prüfbaustein aus der Liste wählen und seine Felder ausfüllen (Gerätenamen werden vorgeschlagen). Ohne eigenen Lernziel-Text übernimmt der Simulator einen Vorschlag. Wer lieber direkt schreibt, wechselt oben rechts auf **JSON**.
3. Titel, Beschreibung und Lernziele anpassen (Bausteine siehe unten), mit **Übernehmen** bestätigen.
4. Mit **Speichern** (Strg+S) als Datei herunterladen und an die Klasse verteilen, z.B. über den Schul-Share.
5. Optional eine **Lösungsdatei** erstellen: dieselbe Aufgabe mit fertig gebautem Netz. Damit lässt sich prüfen, dass alle Ziele erreichbar sind.

Ein vollständiges Beispiel liegt in [aufgaben/zwei-subnetze.json](aufgaben/zwei-subnetze.json) (Lösung: [aufgaben/zwei-subnetze-loesung.json](aufgaben/zwei-subnetze-loesung.json)).

> Geräte werden in den Prüfungen über ihren **Namen** angesprochen (Gross-/Kleinschreibung egal). Schreibe in die Beschreibung, dass die Lernenden die vorgegebenen Namen nicht ändern sollen.

## Lernziele weitergeben

Unten im Aufgabeneditor erzeugt **Lernziele kopieren** aus den Zielen eine Liste «Was du können musst» (Markdown in der Zwischenablage, sonst als `.md`-Datei), nach Teilen (`section`) gegliedert, mit Punkten – zum Weitergeben an die Lernenden fürs Vorbereiten. Übernommen wird nur der Ziel-`text`, **nicht** der Prüfbaustein, der Tipp oder erwartete Werte; die Liste verrät also keine Lösung und lässt sich auch vor einer Prüfung verteilen.

## Aufbau

```json
{
  "title": "Netz mit zwei Subnetzen aufbauen",
  "description": "Was die Lernenden tun sollen.",
  "goals": [
    {
      "id": "ping",
      "text": "PC 1 erreicht PC 2 per Ping.",
      "check": { "type": "ping", "from": "PC 1", "to": "PC 2" },
      "hint": "Zeigen die Gateways der PCs auf den Router?"
    }
  ]
}
```

| Feld | Bedeutung |
|---|---|
| `id` | Eindeutige Kennung des Ziels (frei wählbar, z.B. `ping`). |
| `text` | Lernziel, wie es die Lernenden sehen. |
| `check` | Prüfbaustein (siehe unten). |
| `hint` | Optionaler Tipp, der erscheint, solange das Ziel nicht erfüllt ist. |
| `points` | Punkte für das Ziel (ganze Zahl, höchstens 100); fehlt = 1. |
| `section` | Teil der Prüfung für das Punkteraster, z.B. «Standort Bern». |

### Text gestalten

In `description` (und im Text der Ziele) gilt eine einfache Auszeichnung, ohne HTML: Leerzeile = neuer Absatz, Zeilen mit `- ` bzw. `1. ` werden zu Listen, `**fett**`, `` `Befehl` `` als Code, Anschlüsse wie `eth0` werden wie Adressen hervorgehoben, eine Zeile `[[page]]` ist ein Seitenumbruch auf gedruckten Blättern, `[[color:blue]]` als Farbmarke (Farbfeld mit Farbname; erlaubt sind red, orange, yellow, green, teal, blue, purple, pink, gray, alles andere bleibt Text). IP-Adressen (IPv4 und IPv6, auch mit Präfix), URLs (`http://…`) und DNS-Namen mit den Endungen `.example`, `.test`, `.invalid`, `.localhost`, `.local`, `.lan`, `.internal` und `.arpa` werden automatisch hervorgehoben, lange Absätze in Sätze geteilt. HTML in Aufgabendateien wird nie ausgeführt, sondern als Text gezeigt. Aufträge mit mehr als 280 Zeichen oder mehr als acht Zielen öffnen sich beim Laden zusätzlich im grossen Aufgabenfenster.

Auf oberster Ebene gibt es zusätzlich `difficulty` (1–5 Sterne), `grading: true` (Note nach Schweizer Skala: 5 × Punkte / Maximum + 1, auf Zehntel gerundet) und `noSelfCheck: true` (der Knopf «Prüfen» ist für Lernende ausgeblendet, z.B. an Prüfungen). Im Aufgabeneditor sind das die Felder «Schwierigkeit», «Note berechnen» und «Lernende prüfen nicht selbst».

## Prüfbausteine

Statische Prüfungen schauen nur auf das gebaute Netz. **Dynamische** Prüfungen (in der Tabelle «(sim.)», im Aufgaben-Formular «(simuliert)») starten im Hintergrund eine eigene Simulation des aktuellen Netzes, warten 10 s virtuelle Zeit (z.B. für DHCP) und führen dann die Aktion aus. Sie sind deshalb unabhängig davon, was die Lernenden in der Simulation getan haben.

| `type` | Felder | Erfüllt, wenn … |
|---|---|---|
| `deviceCount` | `deviceType`? (`notebook`, `pc`, `server`, `clientgroup`, `switch`, `l3switch`, `router`, `accesspoint`, `modem`, `internet`), `min`?, `max`? | die Anzahl Geräte (des Typs) im Bereich liegt |
| `connected` | `a`, `b` | die beiden Geräte direkt verkabelt sind |
| `inNetwork` | `device`, `network` (z.B. `"192.168.1.0/24"`) | das Gerät eine statische Adresse in diesem Netz hat |
| `sameNetwork` | `devices` (Liste) | alle Geräte im selben Netz liegen |
| `differentNetworks` | `devices` (Liste) | alle Geräte in verschiedenen Netzen liegen |
| `gateway` | `device`, `gateway`? | ein Standardgateway eingetragen ist (optional: genau dieses; `@router` = ein Router im eigenen Netz, damit Folgefehler nur einmal zählen) |
| `ping` (sim.) | `from`, `to` (Gerätename, IP oder DNS-Name) | mindestens eine Echo-Antwort ankommt |
| `http` (sim.) | `from`, `url`, `status`? (Standard 200) | der Webbrowser die Seite mit diesem Status erhält |
| `dhcpLease` (sim.) | `device`, `ip`?, `dns`? | das Gerät per DHCP eine Adresse erhält (optional genau diese, z.B. bei einer festen Zuweisung, und optional mit diesem DNS-Server) |
| `mail` (sim.) | `from` (Gerät mit E-Mail-Konto), `to` (Adresse) | der Mailserver eine Nachricht an diese Adresse annimmt |
| `noPing` (sim.) | `from`, `to` | **keine** Echo-Antwort ankommt (Netze getrennt) |
| `faultFixed` (sim.) | `from`, `to` | `to` von `from` wieder erreichbar ist **und** keine eingebaute Störung mehr wirkt: kein defektes Kabel (`loss`, durch Tausch behoben) und kein defekter Anschluss (`fault`) mehr in Benutzung (Umstecken auf einen heilen Port zählt als behoben) – für Fehlersuche-Übungen |
| `routeLearned` (sim.) | `device`, `network` (z.B. `"10.2.0.0/16"`), `protocol`? (`ospf`, `rip`, `bgp`) | der Router nach 25 s virtueller Zeit (Zeit für das Routingprotokoll) eine Route in dieses Netz kennt (optional: gelernt über dieses Protokoll) |
| `configSaved` | `device` | die Konfiguration des Routers gespeichert ist und der laufenden entspricht (`copy running-config startup-config` bzw. `write memory`, danach keine Änderung mehr) |
| `neighbors` (sim.) | `device`, `protocol` (`ospf` oder `bgp`), `min`? (Standard 1) | nach 25 s mindestens so viele OSPF-Nachbarn im Zustand *Full* bzw. BGP-Sitzungen *Established* bestehen |
| `noStorm` (sim.) | – | kurz nach dem Start kein Switch einen Broadcast-Sturm meldet |
| `noDuplicateIp` (sim.) | – | keine IP-Adresse im selben Netz doppelt vergeben ist (auch per DHCP bezogene) |
| `seenAs` (sim.) | `from`, `to`, `address` | ein Ping von `from` bei `to` mit der Absenderadresse `address` ankommt (prüft NAT: PAT, SNAT, 1:1) |
| `modemOnline` (sim.) | `device` | das Modem seine Zugangsleitung aufgebaut hat |
| `call` (sim.) | `from` (IP-Telefon), `to` (Telefon, Rufnummer oder IP), `loadFrom`?, `loadTo`?, `loadKbps`?, `maxLoss`? (Standard 5) | ein Gespräch zustande kommt und höchstens `maxLoss` % Sprachpakete verliert, auf Wunsch während `loadFrom` mit `loadKbps` kbit/s an `loadTo` sendet (iperf) |
| `poePowered` | `device` | das Gerät (IP-Telefon, Kamera, Access Point) per PoE Strom bekommt: PoE am Switch eingeschaltet, Klasse passt zum Typ, Budget reicht |
| `apJoined` (sim.) | `device` | der Access Point im Betrieb «Controller» per CAPWAP beim WLAN-Controller beigetreten ist (Zustand Run) |
| `dot1x` (sim.) | `device` | sich das Endgerät per 802.1X am Switch-Port angemeldet hat (EAP über RADIUS) und der Port freigeschaltet ist |
| `lldpNeighbor` (sim.) | `device`, `neighbor` | `device` (mit LLDP) `neighbor` als LLDP-Nachbarn in seiner Tabelle sieht (IEEE 802.1AB) |
| `ssidVlan` | `ssid`, `vlan` | ein Controller-Funknetz mit der SSID `ssid` die Clients ins VLAN `vlan` schaltet (lokales Switching) |
| `wlanSecurity` | `ssid`, `security` | das Funknetz `ssid` das Sicherheitsverfahren `security` nutzt (`open`, `wpa2`, `wpa3`, `wpa2-enterprise`, `wpa3-enterprise`; IEEE 802.11-2020) |
| `wlanJoined` | `device`, `ssid` | das Endgerät `device` dem Funknetz `ssid` beigetreten ist (Funk-Link steht: Reichweite, Passwort und Verfahren passen) |
| `mirror` (sim.) | `device` (Switch), `source`, `analyzer` | der Analyse-Rechner `analyzer` am SPAN-Zielport von `device` die Rahmen von `source` mitschneidet (Port-Mirroring): `source` pingt ein drittes Gerät, der Unicast erscheint beim `analyzer` |
| `slaOk` (sim.) | `device` (Router/Firewall), `target` | `device` per IP SLA eine ICMP-Echo-Probe auf die Adresse von `target` eingerichtet hat und das Ziel als erreichbar misst |
| `telemetrySubscribed` (sim.) | `device` (Router/Firewall), `collector` | `device` Streaming-Telemetrie (gNMI-vereinfacht) sendet, die beim `collector` (Dienst «Telemetrie-Collector») ankommt |
| `netconfEnabled` (sim.) | `device` (Router/Firewall) | `device` modellbasierte Konfiguration per API bietet (NETCONF oder RESTCONF eingeschaltet) |
| `groupLeases` (sim.) | `device` (Client-Gruppe), `min`? (Standard: alle) | so viele Mitglieder der Gruppe eine Adresse per DHCP haben |
| `budget` | `max` (CHF) | die Richtpreise aller Geräte, Kabel und Module zusammen höchstens `max` ergeben |
| `failover` (sim.) | `from`, `to`, `a`, `b`, `within`? (ms, Standard 5000), `url`? | der Ping (mit `url`: die Webseite) klappt, dann alle Kabel zwischen `a` und `b` ausfallen und es nach `within` ms wieder klappt (STP, RSTP, VRRP, ECMP, Load Balancer) |
| `rstp` | `devices` | diese Switches Spanning Tree in der Variante RSTP haben |
| `vrrp` (sim.) | `device`, `ip` (virtuelle Adresse), `state`? (`master` Standard, `backup`) | das Gerät nach dem Start für diese virtuelle Adresse Master (bzw. Backup) ist |
| `ecmp` (sim.) | `device`, `network`, `min`? (Standard 2) | nach 25 s mindestens so viele gleich gute Routen ins Netz bestehen |
| `balanced` (sim.) | `from`, `to` (Load Balancer), `min`? (Standard 2) | mehrere Aufrufe von `from` beim Load Balancer auf mindestens so viele Server verteilt werden |
| `linkUp` | `a`, `b`, `medium`? (`tp`, `fiber`, `wireless`, `serial`, `coax`, `dsl`, `cellular`) | die beiden Geräte direkt verbunden sind, die Verbindung aktiv ist (keine abgeschalteten Ports, passende Kapselung …) und optional die Art stimmt |
| `vlanDocumented` | `vlan` (Nummer) | das VLAN unter **Werkzeuge → VLANs** einen Namen und eine Farbe hat |
| `hostVlan` | `device`, `vlan` | das Endgerät an einem Access-Port in diesem VLAN hängt (VLAN auf dem Switch angelegt) |
| `trunk` | `a`, `b`, optional `vlans` (Liste) | die Verbindung zwischen zwei Switches auf beiden Seiten ein Trunk ist und diese VLANs überträgt (bei einem Router: Subinterfaces mit diesen VLANs) |
| `device` | `names` (Liste), `deviceType`? | Geräte mit diesen Namen vorhanden sind (optional alle vom Typ) |
| `address` | `device`, `address` (z.B. `"10.33.0.1/22"` oder `"2001:db8:acad:1::10/64"`), `origin`? (`manual`, `slaac`, `dhcpv6`) | ein Anschluss des Geräts genau diese Adresse mit diesem Präfix hat. Bei IPv6 zählt die Schreibweise nicht (RFC 5952). Mit `origin` `slaac` oder `dhcpv6` (sim.) genügt das Netz (z.B. `"2001:db8:acad:10::/64"`): Das Gerät muss dort eine Adresse auf diesem Weg bezogen haben |
| `dhcpServer` | `device`, `start`, `end`, `gateway`?, `dns`? | der DHCP-Server mit diesem Bereich (und optional diesen Optionen) eingerichtet ist |
| `dnsRecord` | `device`, `name`, `value` | der DNS-Server einen A-Eintrag Name → Adresse hat |
| `portForward` | `device`, `port`, `to` | der Router den TCP-Port an die interne Adresse weiterleitet (Konfiguration) |
| `defaultRoute` | `device`, `gateway` | der Router eine Standardroute 0.0.0.0/0 über das Gateway hat (Konfiguration) |
| `area` | `title`, `color`?, `network`? | ein Bereich auf der Zeichenfläche existiert, dessen Titel den Text enthält (optional mit Farbe und Netz) |
| `pings` (sim.) | `pairs` (Liste von Paaren `["PC 1", "PC 2"]`) | alle Pings ankommen; Teilpunkte je erfolgreichem Paar |
| `areaNote` | `title`, `values` (Liste) | die Notiz eines Bereichs (Titel enthält den Text) alle Werte enthält, z.B. Netz, Maske, Broadcast; Teilpunkte je Wert |
| `answer` | `kind`? (`"choice"`), `options`? (Auswahl), `accept`? (richtige Antworten) | die Antwort der Lernenden (`tasks.answers`) einer der richtigen entspricht; ohne `accept` (Prüfungsdatei) wertet erst der Schlüssel aus |
| `manual` | – | nie automatisch: Die Lehrperson vergibt die Punkte bei der Nachkorrektur |
| `port` (sim.) | `from`, `to` (Gerätename oder IP), `port`, `state`? (`open` Standard, `closed`, `filtered`, `blocked` = nicht offen) | der TCP-Port, von `from` aus gesehen, in diesem Zustand ist (SYN-Scan: SYN/ACK, RST oder keine Antwort) |
| `resist` (sim.) | `attack` (`arpSpoof`, `synFlood`, `portScan`, `sshGuess`, `dhcpRogue`, `macFlood`) | ein virtueller Angreifer, der nur für die Prüfung angeschlossen wird, keinen Schaden anrichtet; der angegriffene Dienst muss laufen (siehe [verbund.md](verbund.md#sicherheits-szenarien)) |
| `logged` (sim.) | `attack` (wie bei `resist`) | derselbe virtuelle Angreifer erscheint beim Syslog-Server im Netz (Meldung von Wächter, Switch oder Router, RFC 5424) |
| `restored` (sim.) | `devices`, `from`? | nach einem Vorfall: Die Geräte sind da, verkabelt und haben eine Adresse (fest oder per DHCP; Switches und Access Points ohne Adresse genügt verkabelt); mit `from` sind sie von dort per Ping erreichbar |
| `verbundWeb` (sim.) | `from` | im Klassen-Verbund: `from` ruft die Webseite eines anderen Standorts über dessen WAN-Adresse ab |
| `verbundVpn` (sim.) | `from` | im Klassen-Verbund: Der Anschluss-Router hat einen IPsec-Tunnel zur WAN-Adresse eines anderen Standorts, und `from` erreicht ein Gerät im privaten Netz dahinter |
| `packetSeen` | `protocol` (z.B. `"DNS"`, `"ICMP"`, `"HTTP"`), `from`?, `to`? | in der Simulation bereits ein solches Paket gesendet wurde |

`packetSeen` ist die einzige Prüfung, die auf das Handeln der Lernenden schaut. Beispiel: «Du hast selbst eine DNS-Anfrage ausgelöst» → `{ "type": "packetSeen", "protocol": "DNS" }`.

## Prüfungen

Prüfungsdatei ohne Prüfbausteine, Schlüssel für die Lehrperson, Platzwahl, Fehlersuche, Prüfungsmodus, Nachkorrektur und Berichte: siehe [pruefungen.md](pruefungen.md).

Aufgaben mit einer KI schreiben lassen (Anleitung exportieren, Antwort importieren): siehe [pruefungen.md](pruefungen.md#aufgaben-und-prüfungen-mit-ki).

## Sicherheit

Aufgabendateien enthalten nur Daten. Unbekannte Prüfbausteine werden beim Öffnen abgelehnt, ausführbarer Code ist nicht möglich. Seiten von simulierten Webservern laufen ohne Skripte.

## Abgaben auswerten

Im Aufgabenbereich öffnet **«Abgaben auswerten …»** einen Dialog für Lehrpersonen: Dort wählt man alle `.json`-Dateien der Klasse auf einmal. Der Simulator prüft jede Datei gegen die geladene Aufgabe (ist keine geladen, gegen die Aufgabe in der Datei) und zeigt eine Tabelle Datei × Ziel mit Punktzahl. Fährt man mit der Maus über ein ✗, erscheint der Grund. «Als CSV speichern» erzeugt eine Tabelle für Excel (Semikolon-getrennt, 1 = erfüllt, 0 = nicht erfüllt, – = nicht prüfbar). Haben Ziele Punkte, stehen statt 1/0 die erreichten Punkte da, dazu das Total und bei `grading` die Note.

Ziele vom Typ `packetSeen` hängen davon ab, was die Lernenden in der Simulation selbst ausgelöst haben. Das steht nicht in der Datei, darum werden sie bei der Auswertung übersprungen und zählen nicht zur Punktzahl. Alle Dateien bleiben auf dem Gerät der Lehrperson.
