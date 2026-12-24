---
titel: SD-WAN
kurz: Richtlinienbasierte Pfadwahl über mehrere Internet-Anschlüsse: eine Verkehrsart bevorzugt über eine bestimmte Leitung, mit Lastverteilung und Ausfallsicherung.
reihenfolge: 33.5
schicht: 3 (Vermittlung)
hilfe: [sdwan]
demos: [sdwan]
verwandt: [ecmp, statisches-routing, qos]
stichworte: [SD-WAN, Software-defined WAN, Uplink, Pfadwahl, Richtlinie, Policy, ECMP, Ausfallsicherung, Failover, Lastverteilung, Zweigstelle]
---
## Wozu

Eine Zweigstelle hat oft **mehrere Internet-Anschlüsse** (Uplinks) – etwa eine schnelle und eine günstige Leitung. **SD-WAN** (Software-defined WAN) nutzt beide klug: Es verteilt den Verkehr, weicht bei einem Ausfall aus und lenkt wichtige Verkehrsarten gezielt über die passende Leitung.

## Was sich schon aus dem Routing ergibt

Trägt man je Uplink eine **Standardroute** (0.0.0.0/0 über den jeweiligen Anbieter) ein, entsteht das Übliche von selbst:

- **Lastverteilung (ECMP):** Gleich gute Standardrouten werden je [[ecmp|Datenfluss]] aufgeteilt (RFC 2992).
- **Ausfallsicherung:** Fällt eine Leitung aus, verschwindet ihre Route aus der Tabelle – der Verkehr geht über die andere.

## Was SD-WAN ergänzt: Steuerung

Mit **Richtlinien** lenkt man eine bestimmte Verkehrsart über eine **bevorzugte** Leitung. Jede Richtlinie passt nach **Protokoll**, **Zielport** und/oder **DSCP** und nennt die bevorzugten Uplinks in Reihenfolge.

> Telefonie (UDP) → schnelle Leitung; der Rest → günstige Leitung.

Der erste bevorzugte Uplink, der oben ist, wird genommen; ist keiner oben oder passt keine Richtlinie, gilt die normale Wegwahl (ECMP mit Ausfallsicherung).

## In leyoNET

Router → Reiter **Routing** → «SD-WAN». Erst je Uplink eine Standardroute eintragen, dann Richtlinien hinzufügen (Protokoll/Port wählen, bevorzugte Anschlüsse ankreuzen; die Zahl zeigt die Reihenfolge). SD-WAN wirkt nur auf **weitergeleiteten** Verkehr und nur für Ziele über eine Standardroute. Die Demo «SD-WAN» zeigt, wie Web-Verkehr über die eine, der übrige Verkehr über die andere Leitung geht.
