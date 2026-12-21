---
titel: Kennzahlen (OpenMetrics)
kurz: Ein System-Exporter stellt Kennzahlen unter /metrics bereit, ein Metrik-Server holt sie regelmässig ab (Pull-Modell, OpenMetrics-Textformat über HTTP).
reihenfolge: 78.6
schicht: 7 (Anwendung)
hilfe: [metrics]
demos: [metrics]
uebungen: [metrics-exporter]
verwandt: [snmp, flow]
stichworte: [Kennzahlen, Metriken, OpenMetrics, Exporter, Metrik-Server, Pull, Scrape, /metrics, 9100, node_up, Counter, Gauge]
---
## Wozu

Läuft ein Dienst noch? Wie viel Verkehr hat ein Anschluss? Statt jedes Gerät einzeln anzuschauen, stellt jeder Rechner seine **Kennzahlen** selbst bereit, und eine zentrale Stelle sammelt sie ein. So sieht man viele Geräte auf einen Blick.

## Exporter und Metrik-Server

- Der **System-Exporter** ist ein Rechner, der seine Kennzahlen als Text unter dem Pfad **/metrics** anbietet, abrufbar z.B. unter `http://192.168.1.10:9100/metrics`.
- Der **Metrik-Server** ist ein Rechner, der die eingetragenen Exporter **regelmässig abfragt** (Pull-Modell) und je Ziel zeigt, ob es erreichbar ist und welche Werte es meldet.

Anders als bei [[flow]], wo das Gerät die Daten von sich aus **schickt** (Push), **holt** der Metrik-Server sie ab (Pull) – wie ein Browser eine Seite. Für normierte Schwellen und Alarme gibt es [[snmp]].

## Das Textformat OpenMetrics

**OpenMetrics** ist eine offene Spezifikation. Jede Zeile ist eine **Probe**: ein Name, optional **Labels** in geschweiften Klammern, dann der Wert.

| Begriff | Bedeutung |
|---|---|
| Gauge | Ein Wert, der steigen und fallen kann (z.B. Laufzeit, verbunden ja/nein). |
| Counter | Ein Wert, der nur steigt; der Name trägt die Endung `_total`. |
| Label | Zusatz wie `device` oder `interface`, der eine Probe genauer bezeichnet. |

Beispiel:

```
# TYPE node_network_receive_bytes counter
node_network_receive_bytes_total{device="PC1",interface="eth0"} 1200
# EOF
```

## In leyoNET

- **Exporter:** Rechner → Erweitert … → Dienste → **Kennzahlen**. leyoNET meldet nur echte Werte aus der Simulation: `node_up`, `node_time_seconds`, empfangene/gesendete Bytes je Anschluss, Anschluss verbunden ja/nein.
- **Metrik-Server:** Rechner → Erweitert … → Dienste → **Metrik-Server**. Ziele und Intervall eintragen; die Tabelle zeigt je Ziel Zustand, Laufzeit und Verkehr.
- Die Abfrage läuft über HTTP; der Exporter lauscht auf Port **9100**.

Vereinfacht: feste Kennzahlen (keine frei definierten), keine Abfragesprache, keine Verlaufsdatenbank.
