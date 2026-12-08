---
titel: Statisches Routing
kurz: Routen von Hand eintragen: Zielnetz, Maske und Next Hop, Standardroute, Hin- und Rückweg und die häufigsten Fehler.
reihenfolge: 40
schicht: 3 (Vermittlung)
hilfe: [routing]
demos: [static]
uebungen: [static-routes, m117-ue04-a2, m117-ue05, m129-routing-a1, serial-wan]
verwandt: [igp-egp, routing-grundlagen, router, ospf, routenwahl]
normen: [RFC 1812]
stichworte: [Metrik, Administrative Distanz, Standardroute, Default Route, Floating Static Route, Reserve-Route, Next Hop, Rückroute, ip route]
---
## Eine Route

Eine statische Route sagt dem Router: «Das Netz X erreichst du über den Nachbarn Y.»

```
Router(config)# ip route 192.168.2.0/24 10.0.0.2
Router(config)# ip route 0.0.0.0/0 203.0.113.1
Router# show ip route
```

Die zweite Zeile ist die **Standardroute** (Default Route): alles, wofür es keine genauere Route gibt, meist Richtung Internet. Der Next Hop muss in einem direkt angeschlossenen Netz liegen.

**Die Reihenfolge spielt keine Rolle.** Passen mehrere Routen auf ein Ziel, gewinnt die genaueste, also die mit dem längsten Präfix (Longest Match, RFC 1812). Für 192.168.2.7 gilt darum die /24-Route, auch wenn die Standardroute /0 zuerst eingetragen wurde. Erst bei gleich langem Präfix entscheidet die administrative Distanz. Darum muss die Standardroute nicht «am Schluss» stehen; leyoNET zeigt die Tabelle wie `show ip route` trotzdem nach Präfix sortiert, die Standardroute ganz unten. Dasselbe gilt für IPv6 (Standardroute `::/0`). Statische Routen lassen sich mit ✎ bearbeiten.

## Einordnung

Statische Routen sind **kein Routing-Protokoll** und gehören weder zu den IGP noch zu den EGP: Kein Router tauscht dabei etwas mit anderen aus. Sie sind aber oft die Verbindung zwischen zwei Welten: Ein Firmennetz mit nur einem Provider braucht kein eigenes autonomes System und kommt mit einer statischen Standardroute aus (RFC 1930). Mehr dazu: [[igp-egp]].

## Beispiel mit zwei Routern

```text
192.168.1.0/24 — R1 — 10.0.0.0/30 — R2 — 192.168.2.0/24
               .1  .1             .2  .1
```

| Router | Route |
|---|---|
| R1 | 192.168.2.0/24 über 10.0.0.2 |
| R2 | 192.168.1.0/24 über 10.0.0.1 |

Beide Routen sind nötig: R1 für den Hinweg, R2 für den **Rückweg** der Antwort.

## Vor- und Nachteile

Statische Routen sind übersichtlich, sicher und brauchen keine Rechenleistung. Aber sie reagieren kaum auf Ausfälle (nur eine **Reserve-Route** springt ein, siehe unten), und in grossen Netzen muss jede Änderung auf vielen Routern nachgeführt werden. Dort übernehmen dynamische Protokolle wie [[ospf]]. In Firmen findet man oft beides: OSPF im Innern, eine statische Standardroute zum Provider.

## Reserve-Route (Floating Static Route)

Jede Route hat eine **administrative Distanz**, statische normalerweise 1. Trägt man dasselbe Ziel ein zweites Mal mit grösserer Distanz ein (z.B. 200, auf der Befehlszeile `ip route 0.0.0.0/0 10.0.1.2 200`), gilt die zweite erst, wenn die erste wegfällt: Hat ihr Anschluss keine Verbindung mehr, nimmt der Router sie aus der Tabelle (RFC 1812). Die Routingtabelle zeigt bei jeder Route `[Distanz/Metrik]`.

> Fehlersuche mit `tracert`: Wo hört die Liste auf? Der letzte Router, der antwortet, kennt den nächsten Schritt nicht.

## Distanz und Metrik in der Tabelle

`show ip route` zeigt bei jeder Route `[Distanz/Metrik]`, bei statischen Routen meist `[1/0]`: Distanz 1, Metrik 0. Die **Metrik** spielt bei statischen Routen kaum eine Rolle, denn der Weg ist fest vorgegeben. Die **Distanz** dagegen entscheidet, ob eine statische Route gegen eine OSPF- oder RIP-Route zum selben Netz gewinnt (statisch 1 schlägt OSPF 110). Wichtig: Beide zählen erst, wenn das Präfix gleich lang ist. Die ganze Reihenfolge erklärt [[routenwahl]].
