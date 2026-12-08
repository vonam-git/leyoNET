---
titel: Routenwahl: Präfix, Distanz und Metrik
kurz: Welche Route gewinnt? Längstes Präfix, administrative Distanz und Metrik in der richtigen Reihenfolge, mit den Metriken von RIP, OSPF und BGP.
reihenfolge: 5.2
schicht: 3 (Vermittlung)
hilfe: [routing, ecmp]
demos: [static, ospf, ecmp, rip]
uebungen: [static-routes, ospf-triangle, ecmp-ospf, rip-chain]
normen: [RFC 1812, RFC 2453, RFC 2328, RFC 4271, RFC 2992]
verwandt: [igp-egp, routing-grundlagen, statisches-routing, ospf, rip, ecmp, bgp]
stichworte: [Metrik, Metric, Kosten, Cost, Administrative Distanz, AD, Longest Prefix Match, Longest Match, Hop Count, Routenauswahl, Pfadwahl, Floating Static, Konvergenz]
---
## Drei Fragen, immer in derselben Reihenfolge

Ein Router kann für ein Ziel mehrere Routen kennen: eine statische, eine von OSPF, eine Standardroute. Er wählt **für jedes Paket** so:

1. **Längstes Präfix** (Longest Match): Die genaueste passende Route gewinnt, egal woher sie stammt. Eine /24-Route schlägt eine /16-Route und die Standardroute /0 (RFC 1812, Abschnitt 5.2.4.3).
2. **Administrative Distanz** (AD): Nur bei **gleich langem** Präfix. Sie sagt, wie sehr der Router einer **Quelle** vertraut. Kleiner ist besser.
3. **Metrik**: Nur bei gleicher Quelle. Sie sagt, wie **gut der Weg** ist. Kleiner ist besser.

Bleiben danach mehrere gleich gute Routen übrig, verteilt der Router den Verkehr auf alle ([[ecmp]], RFC 2992).

> Merksatz: **Präfix vor Distanz vor Metrik.** Die Metrik vergleicht nur Routen desselben Protokolls; eine RIP-Metrik 2 und OSPF-Kosten 20 lassen sich nicht vergleichen.

## Administrative Distanz

Die Distanz ist **keine Norm**, sondern eine Festlegung der Hersteller. leyoNET verwendet die verbreiteten Werte:

| Quelle | Distanz | Code in `show ip route` |
|---|---|---|
| direkt angeschlossen | 0 | `C` |
| statisch | 1 | `S` |
| eBGP | 20 | `B` |
| OSPF | 110 | `O` |
| RIP | 120 | `R` |
| iBGP | 200 | `B` |
| unbrauchbar | 255 | (wird nicht eingetragen) |

Eine statische Route mit **höherer** Distanz (z.B. 200) wird zur **Reserve-Route** (Floating Static Route): Sie tritt erst in Kraft, wenn die bessere Route wegfällt. Siehe [[statisches-routing]].

## Metrik je Protokoll

| Protokoll | Gruppe | Metrik | Bedeutung | Norm |
|---|---|---|---|---|
| statisch | kein Protokoll | 0 | keine Bewertung, der Weg ist vorgegeben | RFC 1812 |
| RIP, RIPng | IGP | Hops | Anzahl Router bis zum Ziel, 16 = unerreichbar | RFC 2453, Abschnitt 3.4 |
| OSPF | IGP | Kosten (Cost) | Summe der Kosten aller ausgehenden Anschlüsse auf dem Weg | RFC 2328, Abschnitt 16 |
| BGP | EGP | Pfadattribute | Local Preference, AS-Pfad-Länge, MED und weitere, der Reihe nach | RFC 4271, Abschnitt 9.1 |

IGP und EGP verfolgen verschiedene Ziele, darum rechnen sie so verschieden: das IGP den schnellsten Weg im eigenen Netz, das EGP den erlaubten Weg zwischen Organisationen ([[igp-egp]]).

**RIP** zählt nur Router. Ein Weg über zwei schnelle Glasfaserleitungen ist für RIP schlechter als einer über eine einzige langsame Leitung. Darum gilt RIP als einfach, aber ungenau.

**OSPF** rechnet mit Kosten je Anschluss. Viele Hersteller leiten sie aus der Bandbreite ab (Referenzbandbreite durch Bandbreite, z.B. 100 Mbit/s ÷ 10 Mbit/s = 10). In leyoNET hat jeder Anschluss die Kosten **10**; mit `ip ospf cost <1–65535>` am Interface lässt sich ein Weg bevorzugen oder meiden.

**BGP** wählt nicht nach Geschwindigkeit, sondern nach Regeln (Policy) zwischen Organisationen. Bei gleichen Regeln gewinnt der kürzere AS-Pfad.

## Beispiel: show ip route lesen

```text
Router# show ip route
S>* 0.0.0.0/0 [1/0] via 203.0.113.1, eth2
O>* 10.1.0.0/24 [110/20] via 10.0.12.2, eth1
C>* 10.0.12.0/30 is directly connected, eth1
R>* 172.16.5.0/24 [120/2] via 10.0.13.3, eth0
```

In den eckigen Klammern steht **[Distanz/Metrik]**. `[110/20]` heisst: von OSPF gelernt, Kosten 20 (zwei Anschlüsse zu je 10). `>*` markiert die gewählte, aktive Route.

Ein Paket an 10.1.0.7 passt auf `10.1.0.0/24` und auf `0.0.0.0/0`. Die /24 ist genauer, also gewinnt die OSPF-Route, obwohl die statische Standardroute die kleinere Distanz hat.

## Konvergenz

Fällt eine Leitung aus, müssen alle Router eine neue beste Route finden. Die Zeit bis dahin heisst **Konvergenz**. OSPF erkennt den Ausfall über fehlende Hellos (Dead-Intervall) und rechnet sofort neu. RIP wartet auf Updates und kann im ungünstigen Fall bis 16 hochzählen (Count to Infinity, siehe [[rip]]). Statische Routen konvergieren gar nicht: Nur eine Reserve-Route springt ein, und nur, wenn der eigene Anschluss ausfällt.

## In leyoNET ausprobieren

- Routingtabelle: Router wählen, rechts **Routing**, oder auf der Befehlszeile `show ip route` (IPv6: `show ipv6 route`).
- Zwei Wege mit OSPF bauen (Übung «Routing mit OSPF»), dann `ip ospf cost 50` an einem Anschluss setzen und zusehen, wie der Verkehr den anderen Weg nimmt (`tracert`).
- Reserve-Route: Standardroute zweimal eintragen, die zweite mit Distanz 200, dann das Kabel der ersten ziehen.
