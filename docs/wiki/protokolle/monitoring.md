---
titel: Monitoring-Dashboard
kurz: Eine Überwachungsstation fasst zusammen, was sie schon erhebt – SNMP, Metriken, Flüsse, Telemetrie – als Kennzahlen, Verfügbarkeits-Zeitleiste und Alarme.
reihenfolge: 79.2
schicht: 7 (Anwendung)
hilfe: [monitoring]
demos: []
uebungen: []
normen: [RFC 3416, RFC 7011]
verwandt: [snmp, kennzahlen, flow, telemetrie, sla, lldp]
stichworte: [Monitoring, Dashboard, Überwachung, NMS, Network Management, Kennzahlen, KPI, Verfügbarkeit, Alarm, Alert, SNMP, Metriken, Flüsse, Telemetrie, Zeitleiste]
---
## Vom Einzeldienst zur Übersicht

Ein Netz-Management-System (NMS) sammelt Zustände aus vielen Quellen: [[snmp|SNMP]] fragt Geräte ab, der [[kennzahlen|Metrik-Server]] holt Kennzahlen, der [[flow|Flussdaten-Collector]] zählt Verkehr, der [[telemetrie|Telemetrie-Collector]] nimmt gestreamte Werte entgegen. Jede dieser Quellen hat ihre eigene Ansicht. Das **Monitoring-Dashboard** legt eine **Übersicht** darüber – es erfindet kein neues Protokoll, sondern bündelt, was die Station ohnehin schon erhebt.

## Was das Dashboard zeigt

| Kachel | Quelle | Bedeutung |
|---|---|---|
| **SNMP erreichbar** | SNMP-Manager | Wie viele der überwachten Geräte antworten. |
| **Metrik-Ziele erreichbar** | Metrik-Server | Wie viele Ziele ihre `/metrics` liefern. |
| **Flüsse** | Flussdaten-Collector | Zahl der Flüsse und übertragene Bytes. |
| **Telemetrie** | Telemetrie-Collector | Zahl der Meldungen und der sendenden Ziele. |

Darunter steht je Metrik-Ziel eine kleine **Verfügbarkeits-Zeitleiste**: ein Balken je Abfrage, grün für erreichbar, rot für Ausfall. So sieht man auf einen Blick, ob ein Ziel stabil läuft oder immer wieder wegbricht.

## Gesamtstatus und Alarme

Aus den Einzelwerten bildet das Dashboard einen **Gesamtstatus** und eine **Alarmliste**, nach Schweregrad sortiert:

- **kritisch** – ein per SNMP überwachtes Gerät antwortet nicht mehr (Zeitüberschreitung oder nicht erreichbar);
- **Warnung** – ein Metrik-Ziel ist nicht erreichbar;
- dazu die **Alarmregeln des Metrik-Servers** (siehe [[kennzahlen]]), die bei Schwellwerten auslösen (z.B. Schnittstelle überlastet), mit ihrem Zustand *anstehend* oder *ausgelöst*.

So wird aus vielen Einzelmessungen eine Lage, die eine Betreiberin oder ein Betreiber schnell erfassen kann.

## In leyoNET

Den Reiter **«Monitoring»** gibt es in der **Simulation** an einem Rechner, der mindestens einen der Dienste SNMP-Manager, Metrik-Server, Flussdaten- oder Telemetrie-Collector betreibt (einzurichten unter «Dienste»). Das Dashboard ist eine reine Live-Ansicht; es ändert nichts an der Konfiguration.
