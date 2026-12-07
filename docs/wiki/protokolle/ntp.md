---
titel: NTP
kurz: Geräte stellen ihre Uhr nach einem Zeitserver: NTP über UDP 123, vier Zeitstempel ergeben Abweichung und Laufzeit. Ohne gestellte Uhren sind Protokolle wertlos.
reihenfolge: 77
schicht: 7 (Anwendung)
hilfe: [ntp]
demos: [ntp]
uebungen: []
normen: [RFC 5905, RFC 3339]
protokolle: [NTP v4]
verwandt: [syslog, snmp, udp]
stichworte: [NTP, Zeit, Uhr, Zeitserver, Stratum, Offset, Abweichung, Laufzeit, show clock, show ntp status, ntp server]
---
## Wozu eine gemeinsame Zeit?

Ein Angriff beginnt am Router, geht über die Firewall und endet auf dem Server. Um das nachzuvollziehen, legt man die Protokolle aller Geräte nebeneinander. Das geht nur, wenn alle Uhren dieselbe Zeit zeigen. Auch Zertifikate, Anmeldungen (Kerberos) und Sicherungen brauchen die richtige Zeit.

## Stratum: wie weit von der Quelle

Ganz oben steht eine **Referenzuhr** (GPS, Funkuhr, Atomuhr), Stratum 0. Ein Server, der direkt an ihr hängt, ist **Stratum 1**, wer von ihm die Zeit holt, Stratum 2, und so weiter. **Stratum 16** heisst: nicht synchronisiert. Von so einem Server übernimmt niemand die Zeit.

## Vier Zeitstempel

| Zeitstempel | Wer notiert ihn |
|---|---|
| T1 | Client: Anfrage abgeschickt |
| T2 | Server: Anfrage angekommen |
| T3 | Server: Antwort abgeschickt |
| T4 | Client: Antwort angekommen |

- **Abweichung** (Offset) = ((T2 − T1) + (T3 − T4)) / 2
- **Laufzeit** (Delay) = (T4 − T1) − (T3 − T2)

Die Rechnung nimmt an, dass Hin- und Rückweg gleich lang dauern. Ist ein Weg langsamer, bleibt ein kleiner Fehler. Darum gilt: Zeitserver möglichst nahe.

Die Zeitstempel zählen Sekunden seit dem 1. Januar 1900 (32 Bit) plus Bruchteile einer Sekunde (32 Bit). Im OSI-Fenster sieht man sie als Uhrzeit.

## In leyoNET

- **Zeitserver:** Rechner → Erweitert … → Dienste → Zeitserver. Ohne eigenen Zeitserver ist er Stratum 1.
- **Uhr stellen:** Router, Switch (mit Verwaltungsadresse), Firewall und Rechner im Reiter «Betrieb» oder mit `ntp server 192.168.10.10`.
- **Anzeigen:** `show clock` (Stern `*` = nicht synchronisiert), `show ntp status`, `show ntp associations`.
- Die Simulation beginnt am 2. März 2026 um 07:00 UTC. Jedes Gerät startet einige Sekunden daneben.
- Syslog-Meldungen tragen erst mit gestellter Uhr einen Zeitstempel (RFC 3339, z.B. `2026-03-02T07:00:05.120Z`).
- Paketliste: Filter `ntp`.

> NTP ohne Authentisierung kann gefälscht werden: Ein Angreifer im Netz stellt die Uhren falsch, und Zertifikate oder Protokolle stimmen nicht mehr. Im Betrieb nimmt man mehrere Zeitserver und schützt sie (NTS, RFC 8915).
