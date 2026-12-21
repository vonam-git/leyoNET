---
titel: Kennzahlen (OpenMetrics)
kurz: Ein System-Exporter stellt Kennzahlen unter /metrics bereit, ein Metrik-Server holt sie regelmässig ab (Pull-Modell, OpenMetrics-Textformat über HTTP).
reihenfolge: 78.6
schicht: 7 (Anwendung)
hilfe: [metrics]
demos: [metrics]
uebungen: [metrics-exporter]
normen: [RFC 2819, RFC 3877]
verwandt: [snmp, flow]
stichworte: [Kennzahlen, Metriken, OpenMetrics, Exporter, Metrik-Server, Pull, Scrape, /metrics, 9100, node_up, Counter, Gauge]
---
## Wozu

Läuft ein Dienst noch? Wie viel Verkehr hat ein Anschluss? Statt jedes Gerät einzeln anzuschauen, stellt jeder Rechner seine **Kennzahlen** selbst bereit, und eine zentrale Stelle sammelt sie ein. So sieht man viele Geräte auf einen Blick.

## Exporter und Metrik-Server

- Der **System-Exporter** ist ein Rechner, der seine Kennzahlen als Text unter dem Pfad **/metrics** anbietet, abrufbar z.B. unter `http://192.168.1.10:9100/metrics`.
- Der **Metrik-Server** ist ein Rechner, der die eingetragenen Exporter **regelmässig abfragt** (Pull-Modell) und je Ziel zeigt, ob es erreichbar ist und welche Werte es meldet.

Anders als bei [[flow]], wo das Gerät die Daten von sich aus **schickt** (Push), **holt** der Metrik-Server sie ab (Pull) – wie ein Browser eine Seite.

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

## Alarmregeln

Auf den eingelesenen Kennzahlen legt der Metrik-Server **Alarmregeln** fest: eine Kennzahl, ein Vergleich (`>`, `>=`, `<`, `<=`), eine Schwelle, eine **Haltezeit** und ein **Schweregrad** (Info, Warnung, Kritisch). Trifft die Bedingung zu, ist der Alarm zunächst **anstehend** (pending); gilt sie ununterbrochen für die Haltezeit, wird er **ausgelöst** (firing). Fällt die Bedingung weg, verschwindet der Alarm wieder (aufgelöst).

Eine besondere Probe `up` ist `1`, wenn das Ziel erreichbar war, sonst `0`. So meldet die Regel `up < 1` ein ausgefallenes Ziel, und `node_interface_up < 1` einen getrennten Anschluss.

Das ist dieselbe Idee wie die normierte **Schwellenüberwachung** in [[snmp]] (RMON, RFC 2819 / Alarm-MIB, RFC 3877): ein Wert wird gegen eine steigende/fallende Schwelle geprüft und löst ein Ereignis aus – hier auf den per Pull eingelesenen Kennzahlen.

## In leyoNET

- **Exporter:** Rechner → Erweitert … → Dienste → **Kennzahlen**. leyoNET meldet nur echte Werte aus der Simulation: `node_up`, `node_time_seconds`, empfangene/gesendete Bytes je Anschluss, Anschluss verbunden ja/nein.
- **Metrik-Server:** Rechner → Erweitert … → Dienste → **Metrik-Server**. Ziele und Intervall eintragen; die Tabelle zeigt je Ziel Zustand, Laufzeit und Verkehr. Alarmregeln legst du darunter an; ausgelöste Alarme erscheinen als Liste. Je Ziel zeigt eine Zeitleiste die Verfügbarkeit (erreichbar/ausgefallen) über die letzten Abfragen samt Prozentwert.
- Die Abfrage läuft über HTTP; der Exporter lauscht auf Port **9100**.

Vereinfacht: feste Kennzahlen (keine frei definierten), keine Abfragesprache, keine Verlaufsdatenbank.
