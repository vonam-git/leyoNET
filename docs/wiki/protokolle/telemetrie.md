---
titel: Streaming-Telemetrie (gNMI)
kurz: Ein Gerät schickt seinen Zustand von sich aus, in festem Takt, an einen Collector (Push/Abo) – mit Modellpfaden nach Art von OpenConfig (YANG). Gegenstück zum Pull-Modell von SNMP und Metrik-Server.
reihenfolge: 78.9
schicht: 7 (Anwendung)
hilfe: [telemetry]
demos: [telemetry]
uebungen: [telemetry-stream]
normen: [RFC 7950, RFC 6587]
protokolle: [gNMI]
verwandt: [kennzahlen, snmp, flow]
stichworte: [Telemetrie, Streaming, gNMI, OpenConfig, YANG, Push, Abo, Subscribe, Collector, Modellpfad, 57400, Pull]
---
## Wozu

Wie geht es den Geräten? Bei **SNMP** und beim **Metrik-Server** fragt eine zentrale Stelle die Geräte **ab** – Runde um Runde, in festem Abstand («Pull»). Das ist einfach, aber grob: Zwischen zwei Abfragen sieht man nichts, und viele Geräte bedeuten viele Abfragen.

**Streaming-Telemetrie** dreht das um: Das Gerät **schickt** seinen Zustand von sich aus, in festem Takt, an einen **Collector** («Push», Abo). Das ist schneller, feiner und entlastet die Geräte, weil keine Abfrage-Runde nötig ist. Dieses Modell wird unter dem Namen **gNMI** (OpenConfig) verwendet.

## Modellbasiert: feste Pfade

Die Werte tragen feste **Pfade** aus einem **Datenmodell** (YANG, RFC 7950), hier nach Art von **OpenConfig**:

```
/interfaces/interface[name=eth0]/state/counters/in-octets
/interfaces/interface[name=eth0]/state/counters/out-octets
/interfaces/interface[name=eth0]/state/oper-status
/system/state/up-time
```

So weiss der Collector, was ein Wert bedeutet – ohne hersteller­eigene MIB. Das Datenmodell lässt sich im Reiter **Betrieb** des Geräts ansehen.

## Einrichten

- Am Router/an der Firewall (Reiter **Betrieb** → **Streaming-Telemetrie**): Collector-Adresse, Intervall, Transport und die abonnierten Module (ohne Auswahl: alle).
- Auf einem Rechner den Dienst **Telemetrie-Collector** einschalten (Reiter **Dienste**). Dort erscheinen je Gerät die zuletzt gemeldeten Werte.

## Transport

| Transport | Port | Sichtbarkeit |
|---|---|---|
| TCP | 57400 | Klartext – im Mitschnitt lesbar (Spalte «gNMI») |
| TLS | 57400 | verschlüsselt – im Mitschnitt nur Chiffrat |

Über TLS steht im Mitschnitt nur Chiffrat; über TCP steht die Meldung bewusst im Klartext, damit man das Modell sieht.

## Pull oder Push?

| | Pull (SNMP, Metrik-Server) | Push (Telemetrie) |
|---|---|---|
| Wer beginnt? | der Server fragt ab | das Gerät schickt |
| Auflösung | je Abfrage-Runde | je Takt, feiner |
| Last bei vielen Geräten | viele Abfragen | je Gerät ein Strom |

## Vereinfachung

Statt gRPC/Protobuf schickt leyoNET je Takt eine lesbare **JSON**-Meldung mit einem Längenrahmen wie bei [[syslog]] über TCP (RFC 6587). Gesendet werden nur echte Werte aus der Simulation. Verwandt: [[kennzahlen]] und [[snmp]] (beide Pull), [[flow]] (wer spricht mit wem).
