---
titel: Datensicherung
kurz: Daten an einem zweiten Ort aufbewahren und im Ernstfall zurückholen: Sicherungsjob, Aufbewahrung, Wiederherstellen und die 3-2-1-Regel.
reihenfolge: 80
schicht: 7 (Anwendung)
hilfe: [backup]
demos: [backup]
uebungen: []
normen: []
protokolle: [Datensicherung]
verwandt: [tftp, ntp, tcp]
stichworte: [Backup, Datensicherung, Wiederherstellen, Restore, 3-2-1, Aufbewahrung, Ransomware, Sicherungsserver]
---
## Wozu

Eine Festplatte fällt aus, jemand löscht die falsche Datei, ein Verschlüsselungstrojaner sperrt den Server: Dann hilft nur eine **Datensicherung**. Sie bewahrt eine Kopie der Daten an einem zweiten Ort auf.

## Begriffe

| Begriff | Bedeutung |
|---|---|
| Sicherungsjob | Was, wohin und wie oft gesichert wird |
| Vollsicherung | Alle Daten jedes Mal |
| Inkrementell | Nur was sich seit der letzten Sicherung geändert hat |
| Aufbewahrung | Wie viele Sicherungen bleiben; ältere werden gelöscht |
| Wiederherstellen | Eine Sicherung zurückholen (Restore) |

## Die 3-2-1-Regel

- **3** Kopien der Daten,
- auf **2** verschiedenen Speichern,
- **1** davon ausser Haus (oder offline).

Eine Sicherung im selben Netz kann derselbe Angriff treffen wie das Original. Und: Eine Sicherung ist erst gut, wenn das **Wiederherstellen geprüft** ist.

## In leyoNET

- **Sicherungsserver:** Rechner → Erweitert … → Dienste → Datensicherung → «Sicherungsserver».
- **Sicherungsjob:** beim Server mit Daten (DNS, Web, Mail, DHCP, Load Balancer, abgelegte Dateien): Sicherungsserver, alle wie viele Minuten, wie viele Sicherungen bleiben.
- Die erste Sicherung läuft 5 Sekunden nach dem Start, dann im eingestellten Abstand. «Jetzt sichern» und «Wiederherstellen» stehen im selben Reiter.
- Die Daten gehen über **TCP 873** mit einem einfachen Textprotokoll (`BACKUP name länge` und Inhalt, Antwort `OK`; `RESTORE name`, Antwort `DATA länge` und Inhalt). Paketliste: Filter `tcp.port == 873`.
- Der Name der Sicherung enthält die Uhrzeit des Rechners, siehe [[ntp]].

> Sicherungen enthalten alles, auch Passwörter von Postfächern. Der Sicherungsserver gehört ins Verwaltungsnetz, die Sicherungen im echten Betrieb verschlüsselt.
