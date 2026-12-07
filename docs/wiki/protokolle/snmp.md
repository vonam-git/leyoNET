---
titel: SNMP
kurz: Ein Manager überwacht viele Geräte: SNMPv2c fragt Werte aus der MIB ab (UDP 161), die Geräte melden Ereignisse als Trap (UDP 162).
reihenfolge: 78
schicht: 7 (Anwendung)
hilfe: [snmp]
demos: [snmp]
uebungen: []
normen: [RFC 3416, RFC 3417, RFC 1901, RFC 3418, RFC 2863, RFC 2578, ITU-T X.690]
protokolle: [SNMPv2c]
verwandt: [syslog, ntp, udp]
stichworte: [SNMP, Monitoring, Überwachung, MIB, OID, Community, Trap, Agent, Manager, linkDown, BER, show snmp, snmp-server]
---
## Wozu

Im Schulhaus stehen zwanzig Switches. Ob alle laufen und welcher Anschluss ausgefallen ist, will niemand einzeln nachsehen. Ein **SNMP-Manager** (z.B. ein Überwachungsprogramm) fragt alle Geräte regelmässig ab und schlägt Alarm, wenn etwas nicht stimmt.

## Agent, Manager und MIB

- Der **Agent** läuft auf dem Gerät und gibt Auskunft.
- Der **Manager** fragt ab (Get, GetNext) und sammelt Meldungen.
- Die **MIB** ist der Katalog der Werte. Jeder Wert hat eine Nummer, die **OID**, aufgebaut wie ein Baum:

| OID | Name | Bedeutung |
|---|---|---|
| 1.3.6.1.2.1.1.3.0 | sysUpTime | Laufzeit in Hundertstelsekunden |
| 1.3.6.1.2.1.1.5.0 | sysName | Name des Geräts |
| 1.3.6.1.2.1.1.6.0 | sysLocation | Standort |
| 1.3.6.1.2.1.2.2.1.8.n | ifOperStatus | Anschluss n: 1 = up, 2 = down |
| 1.3.6.1.2.1.2.2.1.10.n | ifInOctets | empfangene Bytes |

Mit **GetNext** fragt der Manager «gib mir den nächsten Wert nach dieser OID» und kann so eine ganze Tabelle durchgehen, ohne zu wissen, wie viele Anschlüsse es gibt.

## Traps

Der Agent wartet nicht, bis er gefragt wird: Ein **Trap** an UDP 162 meldet sofort, was geschah. In leyoNET: `coldStart` (gestartet), `linkDown`, `linkUp` und `authenticationFailure` (falsche Community).

## Community: ein Passwort im Klartext

SNMPv2c schützt den Zugriff nur mit der **Community**, und die steht im Klartext in jedem Paket. Die Standardwerte `public` (lesen) und `private` (schreiben) sind bekannt. Darum: eigene Community, SNMP nur im Verwaltungsnetz und per Firewall begrenzen. SNMPv3 bringt Anmeldung und Verschlüsselung.

## Auf der Leitung: BER

SNMP ist in **BER** kodiert (ITU-T X.690): Jeder Wert ist Typ, Länge, Inhalt. `04 06 73 63 68 75 6c 65` ist ein OCTET STRING (04) der Länge 6: «schule». In der Hex-Ansicht der Paketliste ist die Community so gut zu lesen.

## In leyoNET

- **Agent:** Reiter «Betrieb» oder `snmp-server community schule ro`, `snmp-server location Rack 1`, `snmp-server host 192.168.10.20 version 2c schule`; anzeigen mit `show snmp`.
- **Manager:** Rechner → Erweitert … → Dienste → Überwachung: Adressen eintragen, Abfrage alle 5 bis 3600 Sekunden.
- Paketliste: Filter `snmp`.
