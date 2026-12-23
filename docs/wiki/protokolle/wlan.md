---
titel: WLAN
kurz: Funknetze nach 802.11: SSID, Anmeldung mit Authentication, Association und 4-Way-Handshake, Signalstärke, Roaming und Mesh.
reihenfolge: 5
schicht: 1 und 2
hilfe: [wlan, roaming]
demos: [wlan, mesh]
uebungen: [wlan, wlan-enterprise, wlan-mesh]
normen: [IEEE 802.11, IEEE 802.11i, IEEE 802.1X]
protokolle: [802.11 Management, EAPOL]
verwandt: [access-point, wlan-controller, ethernet-mac, rahmen-und-pakete]
stichworte: [WLAN, WiFi, 802.11, SSID, WPA2, WPA3, Personal, Enterprise, PSK, SAE, EAPOL, RADIUS, Gäste-Isolation, Roaming, Kanal, CSMA/CA, Access Point]
---
## Wie ein Gerät ins WLAN kommt

Ein Access Point sendet regelmässig **Beacons** mit seiner SSID. Ein Client, der das WLAN kennt, meldet sich in vier Schritten an:

1. **Authentication:** Bei WPA2-Personal eine Formalität (Open System). Bei **WPA3-Personal** läuft hier schon **SAE** (Simultaneous Authentication of Equals): Client und Access Point weisen einander den Besitz des Passworts nach, ohne dass ein Lauscher es später per Wörterbuchangriff aus dem Mitschnitt knacken kann.
2. **Association:** Der Client bittet um Aufnahme, der Access Point bestätigt.
3. **4-Way-Handshake** (EAPOL, IEEE 802.11i): Beide leiten aus dem gemeinsamen Geheimnis und Zufallszahlen den eigentlichen Sitzungsschlüssel ab, ohne ihn zu senden. Das gemeinsame Geheimnis stammt bei **Personal** aus dem WLAN-Passwort (PSK) bzw. aus SAE, bei **Enterprise** aus der 802.1X/EAP-Anmeldung. Stimmen die Zugangsdaten nicht, scheitert dieser Schritt.
4. Danach fliessen Daten, z.B. die DHCP-Anfrage.

## Der WLAN-Rahmen

Der Kopf nach IEEE 802.11 hat bis zu vier Adressen und endet wie Ethernet mit einer FCS (CRC-32). Werte aus einer Verwaltungsnachricht der Simulation.

{{format wlan}}

## Signal, Roaming und Mesh

Die Signalqualität hängt in leyoNET vom Abstand und von Stockwerken ab. Wird ein Client in der Simulation verschoben, sucht er einen stärkeren Access Point mit derselben SSID und meldet sich dort per **Reassociation** an. Ein Gratuitous ARP sagt den Switches, wo der Client jetzt ist ([[arp]]).

Im **Mesh** verbinden sich Access Points per Funk untereinander; nur einer braucht ein Kabel. Dieser **Wurzel-AP** (Root) ist ans übrige Netz angebunden, die anderen erreichen ihn **mehrstufig** über drahtlose Backhaul-Strecken – jeder Sprung über einen Nachbar-AP. Der Mesh-Betrieb muss auf allen beteiligten APs eingeschaltet sein (gleiches SSID und Passwort); sonst bleibt die Backhaul-Strecke unten («Mesh aus»). Der WLAN-Reiter eines Mesh-AP zeigt eine **Mesh-Übersicht**: ob er Wurzel ist, wie viele Sprünge er bis zur Wurzel braucht und über welchen Nachbar-AP. So lässt sich ein Mesh über mehrere Stockwerke aufbauen, in dem ein Gerät am entferntesten AP den Server trotzdem erreicht.

| Band | Eigenschaften |
|---|---|
| 2,4 GHz | grössere Reichweite, wenige überlappungsfreie Kanäle (1, 6, 11) |
| 5 GHz | mehr Kanäle und Tempo, geringere Reichweite |

## Sicherheit: Personal, Enterprise und Gastnetz

| Verfahren | Schlüssel | Anmeldung |
|---|---|---|
| Offen | keiner | keine (jeder kommt rein) |
| WPA2-Personal | ein gemeinsames Passwort (PSK) | 4-Way-Handshake |
| WPA3-Personal | ein gemeinsames Passwort | SAE, dann 4-Way-Handshake |
| WPA2/WPA3-Enterprise | je Person eigener Schlüssel | 802.1X/EAP über RADIUS |

Beim **Personal**-Betrieb teilen sich alle dasselbe WLAN-Passwort; **WPA3-Personal** schützt es zusätzlich mit SAE gegen Offline-Wörterbuchangriffe. Beim **Enterprise**-Betrieb (802.1X/EAP) meldet sich jeder mit eigenem Benutzernamen und Passwort an; diese prüft ein **RADIUS-Server** (RFC 2865, siehe [[portzugang-802-1x]]). In leyoNET kommt der Funk-Link nur zustande, wenn die Zugangsdaten stimmen – bei Enterprise, wenn der im Profil hinterlegte RADIUS-Server die Anmeldung annimmt (Access-Accept); andernfalls bleibt die Verbindung aus. Die Übung «WLAN mit RADIUS absichern» führt das Schritt für Schritt vor.

Ist **Gäste-Isolation** eingeschaltet, erreichen Funk-Clients im selben Netz einander nicht mehr; offen bleibt nur der Weg zum Uplink (dem Netz hinter dem Access Point). So kommen Gäste ins Internet, sehen sich aber nicht gegenseitig.
