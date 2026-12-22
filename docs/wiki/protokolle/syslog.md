---
titel: Syslog
kurz: Geräte melden Ereignisse an einen zentralen Syslog-Server: Format nach RFC 5424, Versand über UDP 514, TCP 514 oder TLS 6514. So lässt sich später nachweisen, was wann wo geschah.
reihenfolge: 76
schicht: 7 (Anwendung)
hilfe: [syslog]
demos: [syslog]
uebungen: [sec-syslog]
normen: [RFC 5424, RFC 5426, RFC 6587, RFC 5425, RFC 5612, RFC 3339]
protokolle: [Syslog]
verwandt: [it-sicherheit, udp, ssh, ntp, snmp]
stichworte: [Syslog, Schweregrad, Severity, Facility, PRI, Protokollierung, Logging, Nachweis, Repudiation, show logging]
---
## Wozu ein Protokoll?

Ein Router merkt sich nur wenig, und wer ihn angreift, kann seine Spuren dort löschen. Darum schicken Router, Switches, Firewalls und Server ihre Meldungen an einen **Syslog-Server**: eine zentrale Stelle, die alles mit Zeit und Absender sammelt. Fällt etwas auf, lässt sich nachlesen, was geschah. In STRIDE schützt das vor **Repudiation** (Abstreiten).

## Eine Meldung

```
<36>1 - Router leyonet - SSHFAIL [leyonet@32473 user="admin" from="192.168.10.66"] ssh failed login user admin from 192.168.10.66
```

| Teil | Bedeutung |
|---|---|
| `<36>` | PRI = Facility × 8 + Schweregrad: Facility 4 (Sicherheit), Schweregrad 4 (warning) |
| `1` | Version des Formats |
| `-` | Zeitstempel: leer («-»), solange die Uhr des Geräts nicht per [[ntp]] gestellt ist, sonst z.B. `2026-03-02T07:00:05.120Z` (RFC 3339) |
| `Router` | Name des Geräts |
| `leyonet` | Programm, das meldet |
| `SSHFAIL` | Kennung der Meldung (MSGID) |
| `[leyonet@32473 …]` | strukturierte Daten; 32473 ist die Nummer für Beispiele (RFC 5612) |
| Rest | Text der Meldung |

Schweregrade: 0 emergency, 1 alert, 2 critical, 3 error, 4 warning, 5 notice, 6 informational, 7 debug.

## Schweregrade

Jede Meldung hat einen **Schweregrad** (Severity) von 0 bis 7, kleiner ist dringender (RFC 5424, Abschnitt 6.2.1):

| Wert | Name | Bedeutung |
|---|---|---|
| 0 | Emergency | System unbrauchbar |
| 1 | Alert | sofort handeln |
| 2 | Critical | kritischer Zustand |
| 3 | Error | Fehler |
| 4 | Warning | Warnung, z.B. Verstoss gegen Port-Sicherheit |
| 5 | Notice | normal, aber bemerkenswert, z.B. Anschluss wieder aktiv |
| 6 | Informational | Information |
| 7 | Debug | Fehlersuche, sehr viele Meldungen |

Zusammen mit der **Facility** (Quelle, z.B. Kernel oder lokale Anwendung) ergibt er den **PRI**-Wert am Anfang jeder Meldung: Facility × 8 + Schweregrad. Ein Server kann so z.B. nur Meldungen bis «Warning» aufbewahren.

## Transport: UDP, TCP oder TLS

Das Format (RFC 5424) bleibt gleich, nur der Weg zum Server ändert sich:

| Transport | Port | Norm | Eigenschaft |
|---|---|---|---|
| UDP | 514 | RFC 5426 | einfach, aber ohne Bestätigung – ein verlorenes Paket fehlt |
| TCP | 514 | RFC 6587 | bestätigt den Empfang; Meldung mit Längenpräfix («Octet-Framing») im Datenstrom |
| TLS | 6514 | RFC 5425 | wie TCP, zusätzlich verschlüsselt – der Mitschnitt zeigt nur Chiffrat |

Einstellen im Reiter «Schutz» bzw. unter Dienste → Syslog («Transport»), oder mit `logging transport udp|tcp|tls`.

## In leyoNET

- **Syslog-Server:** Rechner → Erweitert … → Dienste → Syslog, «Syslog-Server» einschalten. Er nimmt UDP 514, TCP 514 und TLS 6514 an. Dort steht auch die durchsuchbare Liste der Meldungen samt strukturierten Daten.
- **Melden:** Router, Firewall und Switch (mit Verwaltungsadresse) im Reiter «Schutz» bzw. mit `logging host 192.168.10.50`; Rechner unter Dienste → Syslog. Transport mit `logging transport …`.
- Gemeldet werden SSH-Anmeldungen (`SSHLOGIN`, `SSHFAIL`), Port-Sicherheit (`PORTSEC`), DHCP-Snooping (`DHCPSNOOP`), IP Source Guard (`IPSG`), volle MAC-Tabelle (`MACFULL`) und die Warnungen des Wächters (`ARPSPOOF`, `SYNFLOOD`, `PORTSCAN`).
- In der Paketliste: Filter `udp.port == 514` (UDP) oder `tcp.port == 514` (TCP); die Hex-Ansicht zeigt den Text. Über TLS (Port 6514) steht dort nur Chiffrat.

> Syslog über UDP ist weder verschlüsselt noch bestätigt: Geht ein Paket verloren, fehlt die Meldung. TCP bestätigt den Empfang, TLS verschlüsselt zusätzlich – für heikle Netze die bessere Wahl.
