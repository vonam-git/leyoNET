---
titel: Flussdaten (NetFlow / IPFIX)
kurz: Ein weiterleitendes Gerät fasst Pakete zu Flüssen zusammen (wer mit wem, wie viel) und schickt sie an einen Collector – IPFIX (UDP 4739) oder NetFlow v9 (UDP 2055).
reihenfolge: 78.5
schicht: 7 (Anwendung)
hilfe: [flow]
demos: [flow]
uebungen: [flow-export]
normen: [RFC 3954, RFC 7011, RFC 7012]
protokolle: [IPFIX; NetFlow v9]
verwandt: [snmp, syslog, udp]
stichworte: [Flussdaten, Flow, NetFlow, IPFIX, Collector, Exporter, Top-Talker, Timeout, ip flow-export, show flow exporter, 4739, 2055]
---
## Wozu

Die Leitung zum Internet ist am Nachmittag voll. Welcher Rechner lädt so viel, und wohin? Jedes Paket zu lesen, wäre zu viel. **Flussdaten** fassen zusammen: Pakete mit gleicher **Quelle, Ziel, Quell- und Zielport und Protokoll** gehören zu einem **Fluss**. Statt tausend Pakete meldet das Gerät einen Fluss mit Paket- und Byte-Zahl.

## Exporter und Collector

- Der **Exporter** ist das weiterleitende Gerät (Router, Layer-3-Switch, Firewall). Es beobachtet die Pakete, die es weiterleitet, am **Eingangs-Anschluss** und zählt sie je Fluss zusammen.
- Der **Collector** ist ein Rechner mit dem Dienst **Flussanalyse**. Er nimmt die Export-Pakete entgegen und wertet sie aus (Top-Talker: die stärksten Flüsse nach Bytes).

Anders als bei [[snmp]], wo der Manager Werte **abfragt**, **schickt** der Exporter die Flüsse von sich aus.

## Wann wird ein Fluss gemeldet?

Zwei Zeitgeber steuern den Export:

| Timeout | Bedeutung |
|---|---|
| aktiv | Ein laufender (langer) Fluss wird spätestens so oft gemeldet, damit die Zahlen aktuell bleiben. |
| inaktiv | Ein Fluss ohne neue Pakete gilt als beendet und wird gemeldet. |

Üblich sind 60 Sekunden aktiv und 15 Sekunden inaktiv.

## NetFlow v9 und IPFIX

**NetFlow v9** (RFC 3954) ist das verbreitete Format mit Vorlagen (Templates); **IPFIX** (RFC 7011/7012) ist der daraus entstandene Standard der IETF. Beide laufen über **UDP** – IPFIX auf Port **4739**, NetFlow v9 üblich auf **2055**. Dass UDP keine Zustellung garantiert, ist bewusst: Der Export darf das Gerät nicht ausbremsen.

## In leyoNET

- **Export:** Reiter «Betrieb» des Geräts oder Befehlszeile: `ip flow-export destination 192.168.1.10`, dann `ip flow-export version ipfix` bzw. `version 9`, dazu `ip flow-export active-timeout 60` und `ip flow-export idle-timeout 15`; anzeigen mit `show flow exporter`.
- **Collector:** Rechner → Erweitert … → Dienste → Flussanalyse. Während der Simulation erscheinen die Top-Talker.
- Paketliste: Filter `flow`. Das Export-Paket trägt die Flüsse als Records.

Vereinfacht: feste Standardfelder (kein frei wählbares Template), kein sFlow, kein Sampling.
