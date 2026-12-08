---
titel: IGP und EGP
kurz: Routing innerhalb eines autonomen Systems (IGP) und zwischen autonomen Systemen (EGP) – mit der Einteilung von RIP, OSPF, IS-IS, EIGRP und BGP nach den Normen.
reihenfolge: 5.1
schicht: 3 (Vermittlung)
demos: [rip, ospf, bgp, datacenter]
uebungen: [rip-chain, ospf-triangle, bgp-two-as, datacenter]
normen: [RFC 1930, RFC 4271, RFC 2453, RFC 2080, RFC 2328, RFC 5340, RFC 1195, ISO/IEC 10589, RFC 7868, RFC 904, RFC 6996, RFC 5398, RFC 6793, RFC 7938]
verwandt: [routing-grundlagen, routenwahl, rip, ospf, bgp, statisches-routing, provider]
stichworte: [IGP, EGP, Interior Gateway Protocol, Exterior Gateway Protocol, autonomes System, AS, AS-Nummer, ASN, Routing-Domäne, eBGP, iBGP, Distanzvektor, Link State, Pfadvektor, IS-IS, EIGRP, Redistribution]
---
## Das Internet besteht aus autonomen Systemen

Das Internet ist kein einzelnes Netz, sondern ein Verbund aus Zehntausenden Netzen von Providern, Hochschulen, Firmen und Rechenzentren. Jedes dieser Netze, das nach **einer gemeinsamen Routing-Politik** betrieben wird, heisst **autonomes System** (AS) und hat eine **AS-Nummer**.

RFC 1930 (Best Current Practice) und RFC 4271 (BGP-4) zitieren dazu die klassische Definition: Ein AS ist eine Menge von Routern unter **einer technischen Verwaltung**, die **innerhalb** ein Interior Gateway Protocol und gemeinsame Metriken verwendet und **zu anderen AS** ein Exterior Gateway Protocol. RFC 1930 ergänzt, dass es heute vor allem auf die gemeinsame, klar festgelegte Routing-Politik ankommt.

Daraus ergeben sich die zwei grossen Gruppen der Routing-Protokolle:

| | IGP – Interior Gateway Protocol | EGP – Exterior Gateway Protocol |
|---|---|---|
| Wo | **innerhalb** eines AS | **zwischen** autonomen Systemen |
| Ziel | schnellster Weg, rasche Umschaltung bei Ausfällen | Erreichbarkeit nach den Regeln (Policies) jeder Organisation |
| Wer vertraut wem | alle Router gehören derselben Organisation | Nachbarn sind fremde Organisationen, nur ausgewählte Netze werden angekündigt |
| Metrik | Hops, Kosten nach Bandbreite | Attribute wie der AS-Pfad, dazu eigene Regeln |
| Grösse | Hunderte bis wenige Tausend Routen | die ganze Internet-Routingtabelle (über eine Million Präfixe) |
| Beispiele | RIP, RIPng, OSPFv2, OSPFv3, IS-IS, EIGRP | BGP-4 (das einzige EGP, das heute im Internet läuft) |

> Merksatz: **IGP findet den besten Weg, EGP setzt die Regeln durch.** Ein IGP fragt «wie schnell?», ein EGP fragt «über wen, und dürfen wir das?».

## Einteilung der Routing-Protokolle

Routing-Protokolle lassen sich auf zwei Arten einteilen: **wo** sie arbeiten (IGP oder EGP) und **wie** sie rechnen (Algorithmus).

| Protokoll | Norm | Gruppe | Verfahren | Metrik | in leyoNET |
|---|---|---|---|---|---|
| RIP v2 | RFC 2453 (Internet Standard) | IGP | Distanzvektor | Hops, höchstens 15 | ja, [[rip]] |
| RIPng | RFC 2080 | IGP (IPv6) | Distanzvektor | Hops, höchstens 15 | ja, [[rip]] |
| OSPFv2 | RFC 2328 (Internet Standard) | IGP | Link State (Dijkstra) | Kosten | ja, [[ospf]] |
| OSPFv3 | RFC 5340 | IGP (IPv6) | Link State (Dijkstra) | Kosten | ja, [[ospf]] |
| IS-IS | ISO/IEC 10589, für IP RFC 1195 | IGP | Link State (Dijkstra) | Kosten | nein |
| EIGRP | RFC 7868 (Informational, Cisco) | IGP | erweiterter Distanzvektor (DUAL) | Bandbreite und Verzögerung | nein |
| EGP | RFC 904 (Status «Historic») | EGP | Erreichbarkeit ohne Metrikvergleich | – | nein |
| BGP-4 | RFC 4271, 4-Byte-AS RFC 6793 | EGP | Pfadvektor (AS-Pfad) | Attribute und Policies | ja, [[bgp]] |
| statische Routen | RFC 1812 (Anforderungen an Router) | kein Protokoll | von Hand | – | ja, [[statisches-routing]] |

Die Zuordnung steht in den Normen selbst: RFC 2328 bezeichnet OSPF ausdrücklich als **Interior Gateway Protocol**, das Routing-Informationen zwischen Routern **eines** autonomen Systems verteilt. RFC 4271 beschreibt BGP als **Routing-Protokoll zwischen autonomen Systemen** (inter-AS). RIP und RIPng sind nach RFC 2453 und RFC 2080 für Netze mittlerer Grösse mit höchstens 15 Hops gedacht, also für das Innere eines AS.

**Die drei Verfahren kurz:**

- **Distanzvektor** (RIP): Jeder Router kennt nur Richtung und Entfernung. Er glaubt, was ihm die Nachbarn erzählen («Netz X in 2 Hops»). Einfach, aber langsam bei Ausfällen ([[rip|Count to Infinity]]).
- **Link State** (OSPF, IS-IS): Jeder Router kennt die ganze Landkarte seines Bereichs und rechnet die kürzesten Wege selbst. Schnell und genau, braucht mehr Speicher und Rechenzeit.
- **Pfadvektor** (BGP): Zu jedem Netz wird die Liste der autonomen Systeme mitgeschickt, über die es erreichbar ist. Taucht die eigene AS-Nummer darin auf, wird die Route verworfen: So entstehen zwischen den AS keine Schleifen.

## Warum der Name «EGP» doppelt vorkommt

**EGP** ist zweierlei: der Oberbegriff für alle Protokolle zwischen autonomen Systemen und der Name eines konkreten, alten Protokolls. Das *Exterior Gateway Protocol* von 1984 (RFC 904) kannte nur Erreichbarkeit, keine Wege mit Schleifenschutz, und setzte einen baumförmigen Internet-Kern voraus. BGP hat es in den 1990er-Jahren vollständig ersetzt; der RFC-Index führt RFC 904 heute als «Historic». Wer heute «EGP» sagt, meint fast immer **die Gruppe**, und in der Praxis heisst das **BGP**.

Ähnlich ist es bei **IGP**: kein eigenes Protokoll, sondern die Gruppe. Das alte Cisco-Protokoll *IGRP* (ohne Norm) wurde durch EIGRP abgelöst.

## eBGP und iBGP

BGP ist ein EGP, kommt aber auch **innerhalb** eines AS vor:

- **eBGP** (external): zwischen Routern verschiedener AS. Das ist die eigentliche EGP-Aufgabe. Administrative Distanz 20.
- **iBGP** (internal): zwischen Routern **desselben** AS. Es verteilt die von aussen gelernten Routen an die anderen Grenzrouter. iBGP ist trotzdem **kein IGP**: Es berechnet keine Wege im Innern. Damit ein iBGP-Nachbar erreichbar ist und der Next Hop stimmt, braucht das AS zusätzlich ein IGP wie OSPF. Administrative Distanz 200.

leyoNET unterscheidet beide an der AS-Nummer des Nachbarn und gibt iBGP-Routen nicht an andere iBGP-Nachbarn weiter (RFC 4271, Abschnitt 9.2), so wie es die Norm verlangt.

**Sonderfall Rechenzentrum:** Grosse Rechenzentren verwenden BGP oft auch im Innern, jeder Switch mit eigener privater AS-Nummer (RFC 7938). Die Einteilung bleibt dieselbe: BGP verbindet dann viele kleine AS. Das zeigt die Demo «Rechenzentrum: Leaf-Spine mit BGP und VXLAN».

## IGP und EGP zusammen

Ein typischer Firmenstandort mit zwei Providern:

```text
  AS 64500 (Provider A)      AS 64501 (Provider B)
          \  eBGP                  / eBGP
           \                      /
        [Grenzrouter R1] --iBGP-- [Grenzrouter R2]      AS 64510 (Firma)
               \       OSPF (IGP)       /
                [Core-Switch]  [Core-Switch]
                     |               |
                  Büro-LAN       Server-LAN
```

- Im Innern rechnet **OSPF** die Wege zwischen Core-Switches und Grenzroutern.
- Nach aussen kündigen R1 und R2 per **eBGP** nur das öffentliche Präfix der Firma an.
- Oft verteilen die Grenzrouter nur eine **Standardroute** ins IGP, statt die ganze Internet-Tabelle (in leyoNET: `default-information originate` bei OSPF und RIP).
- Das Übertragen von Routen zwischen Protokollen heisst **Redistribution** (`redistribute ospf` unter `router bgp`). Vorsicht: Wer die volle BGP-Tabelle ins IGP verteilt, überlastet die Router im Innern.

> Braucht jede Firma ein eigenes AS? Nein. RFC 1930 hält fest: Ein Netz, das nur an **einem** Provider hängt (single-homed), braucht kein eigenes AS. Es ist Teil des AS seines Providers und kommt mit einer statischen Standardroute aus. Ein eigenes AS lohnt sich erst mit mehreren Providern und eigener Routing-Politik (multi-homed).

## AS-Nummern

| Bereich | Bedeutung | Norm |
|---|---|---|
| 1–64495 | öffentliche AS-Nummern (16 Bit), vergeben über die IANA und die regionalen Registries, in Europa das RIPE NCC | RFC 1930 |
| 64496–64511 | für Dokumentation und Beispiele | RFC 5398 |
| 64512–65534 | **privat**, wie RFC 1918 bei den Adressen | RFC 6996 |
| 65536–65551 | für Dokumentation (32 Bit) | RFC 5398 |
| bis 4294967295 | 4-Byte-AS-Nummern | RFC 6793 |
| 4200000000–4294967294 | privat (32 Bit) | RFC 6996 |

Die Demos und Übungen in leyoNET verwenden private Nummern (65000 bis 65003), leyoNET DC für den Provider eine Nummer aus dem Bereich für Dokumentation (AS 64500).

## Ausprobieren

1. Demo **RIP** und Demo **OSPF** öffnen: zwei IGPs im selben Netzplan. In der Routing-Tabelle stehen ihre Routen mit **R** bzw. **O**.
2. Demo **BGP** öffnen: drei autonome Systeme. Im Mitschnitt (Filter `bgp`) wächst der AS-Pfad in jedem UPDATE um eine Nummer; Routen von BGP stehen mit **B** in der Tabelle.
3. Übung «Zwei autonome Systeme mit BGP» lösen und danach überlegen: Was müsste man ändern, damit jedes AS innen mit OSPF routet?
