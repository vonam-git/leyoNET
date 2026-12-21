---
titel: Drucker
kurz: Netzwerkdrucker als Endgerät: feste Adresse oder per DHCP, mit Gateway aus anderen Netzen erreichbar.
symbol: printer
reihenfolge: 2.7
schicht: 7 (Anwendung)
hilfe: [device.printer]
verwandt: [dhcp, switch, dokumentieren]
---
## Wozu

Ein Netzwerkdrucker hängt wie ein Rechner direkt am Netz, damit mehrere Arbeitsplätze auf ihm drucken. Für die Netzdokumentation ist er ein gewöhnliches Endgerät: Er bekommt einen Anschluss am [[switch]], eine IP-Adresse und meist ein Standard-Gateway, damit ihn auch Geräte aus anderen Netzen erreichen.

## So setzt du ihn ein

1. Den Drucker aus dem Shop (Kategorie **Endgeräte**) auf die Fläche ziehen und mit dem Switch verbinden.
2. Eine IP-Adresse vergeben – fest (für einen Drucker sinnvoll, damit die Adresse gleich bleibt) oder per [[dhcp]], dort am besten mit fester Zuordnung.
3. In der Simulation mit `ping` prüfen, ob er erreichbar ist.

Der Drucker betreibt keine eigenen Dienste (kein Web-, kein Mailserver). Es geht darum, ihn richtig anzuschliessen, zu adressieren und im Netzplan sauber zu [[dokumentieren]].
