---
titel: TFTP
kurz: Einfachste Dateiübertragung über UDP 69: Blöcke zu 512 Bytes, jeder bestätigt. Damit sichern Router und Switches ihre Konfiguration auf einen Server.
reihenfolge: 79
schicht: 7 (Anwendung)
hilfe: [tftp]
demos: [tftp]
uebungen: []
normen: [RFC 1350]
protokolle: [TFTP]
verwandt: [datensicherung, udp, ssh]
stichworte: [TFTP, Konfiguration sichern, copy running-config, Startup-Config, Block, ACK, WRQ, RRQ, Port 69]
---
## Wozu

Stirbt ein Router, ist seine Konfiguration weg, ausser sie liegt auch anderswo. Router und Switches können ihre Konfiguration per **TFTP** auf einen Server kopieren und von dort zurückholen. TFTP ist so einfach, dass es sogar in den Startprogrammen der Geräte steckt (z.B. zum Laden eines neuen Betriebssystems).

## Ablauf

1. Der Client schickt eine **Schreibanfrage (WRQ)** oder **Leseanfrage (RRQ)** mit dem Dateinamen an UDP 69.
2. Der Server antwortet von einem **neuen Port** (Transfer-ID). Die weitere Übertragung läuft zwischen diesen beiden Ports.
3. Die Daten gehen in **Blöcken zu 512 Bytes**. Jeder Block trägt eine Nummer und wird mit **ACK** und derselben Nummer bestätigt. Erst dann folgt der nächste.
4. Ein Block mit **weniger als 512 Bytes** ist der letzte.

Kommt die Bestätigung nicht, schickt der Sender den Block nach einer Sekunde nochmals. So reicht UDP, obwohl es selbst nichts wiederholt.

```text
Router → Server   WRQ  "Router-confg" octet     (Port 69)
Server → Router   ACK  0                        (neuer Port)
Router → Server   DATA 1  (512 Bytes)
Server → Router   ACK  1
Router → Server   DATA 2  (137 Bytes)  ← letzter Block
Server → Router   ACK  2
```

## In leyoNET

- **Server:** Rechner → Erweitert … → Dienste → TFTP. Die Dateien bleiben im Projekt und lassen sich ansehen, herunterladen und löschen.
- **Sichern** (Befehlszeile in der Simulation): `copy running-config tftp://192.168.10.30/Router-confg`
- **Zurückholen:** `copy tftp://192.168.10.30/Router-confg running-config` führt die Zeilen aus und ergänzt die laufende Konfiguration; `… startup-config` legt sie als gespeicherte Konfiguration ab.
- Paketliste: Filter `tftp`.

> TFTP kennt keine Anmeldung und keine Verschlüsselung. Jeder, der den Server erreicht, kann Konfigurationen mit Passwörtern lesen oder falsche hinlegen. Den Server darum nur im Verwaltungsnetz betreiben oder SCP/SFTP verwenden.
