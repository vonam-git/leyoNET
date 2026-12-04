---
titel: Fehlersuche: Vorgehen und Werkzeuge
kurz: Systematisch statt raten: von unten nach oben durch die Schichten, die wichtigsten Befehle auf PC und Router und typische Fehlerbilder mit ihrer Ursache.
reihenfolge: 9
hilfe: [hostConsole, cli, sniffer, filter]
demos: [gateway, arpPing, duplicateMac]
uebungen: [duplicate-ip, verbund-fehlersuche, ipv6-gk-3, m129-lab-a1]
normen: [RFC 792, RFC 4443, RFC 826, RFC 1812]
verwandt: [osi-modell, icmp, routing-grundlagen, dns, pc-notebook]
stichworte: [Fehlersuche, Troubleshooting, Diagnose, ping, tracert, traceroute, ipconfig, nslookup, arp -a, netstat, show ip route, show ip interface brief, Bottom-up, Top-down, Divide and Conquer, Fehlerbild, Störung, keine Verbindung]
---
## Systematisch vorgehen

Raten kostet Zeit. Bewährt hat sich, das [[osi-modell]] **von unten nach oben** abzuarbeiten (Bottom-up): Eine Schicht kann nur funktionieren, wenn die darunter funktioniert.

| Schicht | Frage | Werkzeug |
|---|---|---|
| 1 Bitübertragung | Steckt das Kabel, ist der Port aktiv? | Link-LED, `show ip interface brief`, `show interfaces status` |
| 2 Sicherung | Richtiges VLAN, lernt der Switch die MAC? | `show vlan brief`, `show mac address-table`, `arp -a` |
| 3 Vermittlung | Adresse, Maske, Gateway stimmen? Gibt es eine Route hin **und** zurück? | `ipconfig`, `ping`, `tracert`, `show ip route` |
| 4 Transport | Ist der Port offen, lässt die Firewall ihn durch? | `netstat`, `nmap`, `show firewall`, `show access-lists` |
| 7 Anwendung | Läuft der Dienst, stimmt der Name? | `nslookup`, Browser, Paketliste |

Zwei weitere Strategien: **Top-down** (beim Fehlerbild der Benutzerin beginnen, z.B. «Webseite lädt nicht») und **Teilen** (Divide and Conquer: mit `ping` die Mitte des Weges testen und so die Hälfte ausschliessen). Wichtig ist nur, dass man **eine Sache nach der anderen** ändert und nach jeder Änderung neu prüft.

## Die Werkzeuge auf dem PC

| Befehl | Zeigt | Achte auf |
|---|---|---|
| `ipconfig` (`/all`) | Adresse, Maske, Gateway, DNS | `169.254.x.x` heisst: kein DHCP-Server erreicht (siehe [[adressbereiche]]) |
| `ping <Ziel>` | Erreichbarkeit mit ICMP Echo (RFC 792, RFC 4443) | «Zeitüberschreitung» heisst nur: keine Antwort. Ob Hin- oder Rückweg fehlt, zeigt erst die Paketliste |
| `tracert <Ziel>` | jeden Router auf dem Weg | wo die Liste aufhört, endet das Wissen: Der nächste Router kennt den Weg nicht oder die Antwort kommt nicht zurück |
| `arp -a` | ARP-Cache (IP zu MAC) | fehlt das Gateway, ist schon Schicht 2 gestört |
| `nslookup <Name>` | Namensauflösung über DNS | geht `ping 192.0.2.10`, aber nicht `ping www.firma.example`, liegt es am DNS |
| `netstat` | offene Verbindungen und Ports | lauscht der Dienst überhaupt? |

## Die Werkzeuge auf Router und Switch

- `show ip interface brief`: Adressen und Zustand aller Anschlüsse (`up/up` ist gut, `down` heisst Kabel oder `shutdown`).
- `show ip route`: Gibt es eine Route zum Ziel? Welche gewinnt (siehe [[routenwahl]])?
- `show ip ospf neighbor`, `show ip protocols`: Sprechen die Router miteinander?
- `show vlan brief`, `show interfaces trunk`: Liegt der Port im richtigen VLAN, läuft das VLAN über den Trunk?
- `show running-config`: Die ganze Konfiguration auf einen Blick, gut zum Vergleichen.
- `show logging`: Meldungen des Geräts (z.B. Port-Sicherheit, OSPF-Nachbar verloren).

## Typische Fehlerbilder

| Fehlerbild | Häufige Ursache |
|---|---|
| Ping im eigenen Netz geht, ins andere Netz nicht | Gateway fehlt oder ist falsch; Router-Anschluss ohne Adresse |
| Ping geht bis zum Router, dahinter nicht | Route fehlt, häufig die **Rückroute** auf dem anderen Router ([[statisches-routing]]) |
| Zwei PCs im selben Netz erreichen sich nicht | verschiedene VLANs, falsche Maske, doppelte IP-Adresse |
| Ping per Adresse geht, per Name nicht | DNS-Server falsch eingetragen oder Eintrag fehlt |
| Ping geht, Webseite nicht | Dienst läuft nicht, Firewall sperrt Port 80/443, falsche Portweiterleitung |
| Nur manchmal erreichbar | doppelte IP- oder MAC-Adresse, Schleife ohne Spanning Tree |
| PC hat `169.254.x.x` (in leyoNET: «Noch keine Adresse vom DHCP-Server erhalten») | DHCP-Server nicht erreichbar, Relay fehlt, Vorrat leer |

## Dokumentieren

Notiere Fehlerbild, Ursache und Lösung kurz, am besten mit der Ausgabe des entscheidenden Befehls. So geht es beim nächsten Mal schneller, und die Fehlersuche lässt sich bewerten. Wie man ein Netz festhält, steht unter [[dokumentieren]].

## In leyoNET

- Jedes Endgerät hat eine Eingabeaufforderung (Taste **T** oder Doppelklick in der Simulation); Router und Switches haben eine Befehlszeile.
- Die **Paketliste** zeigt, wo ein Paket verloren geht. Filter wie `icmp`, `arp` oder `lost` helfen; ein Klick zeigt jeden Rahmen Schicht für Schicht.
- **Schritt zurück** und **Einzelschritt** verlangsamen die Simulation, bis man jeden Rahmen sieht.
- Übungen dazu: «Wer hat die Adresse doppelt?», «IPv6 GK 3» (fehlende Rückroute) und im Klassen-Verbund die Fehlersuche je Standort.
