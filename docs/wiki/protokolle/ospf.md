---
titel: OSPF
kurz: Link-State-Routing: Nachbarn per Hello, Datenbank aller Verbindungen, kürzeste Wege nach Dijkstra – für IPv4 (OSPFv2) und IPv6 (OSPFv3).
reihenfolge: 41
schicht: 3 (IP-Protokoll 89)
hilfe: [ospf, ospf6]
demos: [ospf, ospfv3]
uebungen: [ospf-triangle, loopback-ospf, m145-ue10]
normen: [RFC 2328, RFC 5340]
protokolle: [OSPFv2; OSPFv3]
verwandt: [igp-egp, rip, statisches-routing, routing-grundlagen, router, routenwahl]
stichworte: [OSPF, OSPFv3, Link State, Kosten, Cost, Metrik, Hello, Dead-Intervall, Area, Backbone, Nachbar, LSA, Router-ID, Dijkstra, SPF, Konvergenz]
---
## Die Idee

Bei OSPF (Open Shortest Path First) kennt jeder Router die ganze Landkarte seines Bereichs (**Area**): welche Router es gibt und welche Verbindungen mit welchen **Kosten**. Daraus berechnet jeder selbst mit dem **Dijkstra-Algorithmus** die kürzesten Wege. Fällt eine Leitung aus, verbreitet sich die Änderung sofort, und alle rechnen neu.

## Einordnung

OSPF ist ein **IGP** (Interior Gateway Protocol); RFC 2328 nennt es ausdrücklich so: Es verteilt Routen zwischen den Routern **eines** autonomen Systems. Nach dem Verfahren ist es ein **Link-State-Protokoll**, wie IS-IS (ISO/IEC 10589). Übersicht aller Routing-Protokolle: [[igp-egp]].

## Ablauf

1. **Hello:** Router senden regelmässig Hello-Pakete an `224.0.0.5`. Wer antwortet und dieselben Werte hat (Area, Netz, Intervalle), wird **Nachbar**.
2. **Datenbankabgleich:** Nachbarn tauschen Beschreibungen (DBD) aus, fordern fehlende Einträge an (LSR) und schicken sie (LSU), bestätigt mit LSAck.
3. **SPF-Berechnung:** Jeder Router berechnet aus der Datenbank seine Routen; sie erscheinen mit «O» in der Tabelle.

Die **Router-ID** ist die höchste Loopback-Adresse, sonst die höchste Interface-Adresse. Die Kosten eines Anschlusses lassen sich einstellen; der Weg mit der kleinsten Summe gewinnt.

![OSPF in der Simulation: Hello-Pakete und Austausch der Routen](ospf)

## Einrichten

```
Router(config)# router ospf
Router(config-router)# network 10.0.0.0/24 area 0
Router(config-router)# network 192.168.1.0/24 area 0
Router# show ip ospf neighbor
Router# show ip route
```

**OSPFv3** macht dasselbe für IPv6: Nachbarn über Link-Local-Adressen, Konfiguration je Anschluss statt mit `network`.

## Kosten, Hello und Dead

**Kosten (Cost)** sind die Metrik von OSPF: Jeder ausgehende Anschluss hat einen Wert, die Kosten eines Weges sind die Summe (RFC 2328, Abschnitt 16). In leyoNET hat jeder Anschluss die Kosten 10; `ip ospf cost <1–65535>` ändert sie, um einen Weg zu bevorzugen oder zu meiden. `show ip route` zeigt sie als zweite Zahl, z.B. `[110/20]`. Mehr zur Auswahl: [[routenwahl]].

**Hello und Dead**: Nachbarn schicken sich regelmässig Hellos an `224.0.0.5` (IPv6: `ff02::5`). Bleiben sie für das **Dead-Intervall** aus (meist das Vierfache des Hello-Intervalls), gilt der Nachbar als verloren, und alle Router rechnen neu. Nachbarn werden nur, wer dieselbe Area, dasselbe Netz und dieselben Zeiten hat; `show ip ospf neighbor` zeigt, ob es geklappt hat (Zustand `Full`).

**Areas** teilen grosse Netze in Bereiche; alle hängen an der **Backbone-Area 0**. Für den Unterricht genügt meist eine einzige Area 0.

## OSPF oder RIP?

OSPF konvergiert schneller, rechnet mit Kosten statt Hops und skaliert besser. [[rip]] ist einfacher zu verstehen und für kleine Netze ausreichend.
