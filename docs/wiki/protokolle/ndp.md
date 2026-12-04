---
titel: Neighbor Discovery (NDP) und SLAAC
kurz: Wie IPv6-Geräte Nachbarn und Router finden, ohne ARP und ohne Broadcast: die fünf NDP-Nachrichten, Solicited-Node-Multicast, Duplicate Address Detection und SLAAC.
reihenfolge: 13
schicht: 3 (Vermittlung)
hilfe: [ipv6]
demos: [ipv6, ipv6Services]
uebungen: [ipv6-gk-4, ipv6-router, ipv6-gk-6]
normen: [RFC 4861, RFC 4862, RFC 4291, RFC 4443, RFC 8064, RFC 7217, RFC 8981, RFC 6105]
verwandt: [ipv6, dhcpv6, arp, icmp]
stichworte: [NDP, Neighbor Discovery, Neighbor Solicitation, Neighbor Advertisement, Router Solicitation, Router Advertisement, RS, RA, NS, NA, Redirect, Solicited-Node, Multicast, DAD, Duplicate Address Detection, SLAAC, Autokonfiguration, EUI-64, Interface-ID, Privacy Extensions, RA-Guard, Nachbarcache]
---
## Wozu

In IPv4 erledigt [[arp]] die Frage «Welche MAC gehört zu dieser IP?», und ein DHCP-Server verteilt Adressen. IPv6 löst beides mit **Neighbor Discovery** (NDP, RFC 4861): fünf ICMPv6-Nachrichten, alle mit **Hop Limit 255**. Ein Empfänger verwirft NDP-Pakete mit anderem Wert; so kann niemand sie über einen Router hinweg einschleusen (RFC 4861, Abschnitte 6.1 und 7.1).

## Die fünf Nachrichten

| Typ | Nachricht | Von → an | Zweck |
|---|---|---|---|
| 133 | Router Solicitation (RS) | Gerät → `ff02::2` (alle Router) | «Gibt es hier einen Router?» |
| 134 | Router Advertisement (RA) | Router → `ff02::1` (alle Knoten) | Präfix, Gateway, Flags M und O, Hop Limit, MTU |
| 135 | Neighbor Solicitation (NS) | Gerät → Solicited-Node-Adresse | «Wer hat diese Adresse? Sag mir deine MAC.» |
| 136 | Neighbor Advertisement (NA) | Nachbar → Fragender | «Das bin ich, hier meine MAC.» |
| 137 | Redirect | Router → Gerät | «Für dieses Ziel gibt es einen besseren Nachbarn.» |

Die Formate stehen in RFC 4861, Abschnitt 4.

## Solicited-Node-Multicast statt Broadcast

Eine NS geht nicht an alle, sondern an eine **Solicited-Node-Adresse**: `ff02::1:ff` plus die **letzten 24 Bit** der gesuchten Adresse (RFC 4291, Abschnitt 2.7.1).

```text
gesucht:       2001:db8:acad:10::5a
letzte 24 Bit:                 00:005a
Solicited-Node: ff02::1:ff00:5a
```

Jedes Gerät tritt den Gruppen seiner eigenen Adressen bei. Die Netzwerkkarte filtert alle anderen Gruppen weg, ohne die CPU zu stören. Nur wer passt (fast immer genau ein Gerät), bekommt die Frage. Das ist der grosse Vorteil gegenüber dem Broadcast von ARP.

## Nachbarcache

Die Antworten landen im **Nachbarcache** (Neighbor Cache), dem Gegenstück zum ARP-Cache. Ein Eintrag hat einen Zustand: `INCOMPLETE` (Frage läuft), `REACHABLE` (kürzlich bestätigt), `STALE` (alt, wird beim nächsten Paket geprüft), `DELAY` und `PROBE`. So merkt ein Gerät auch, wenn ein Nachbar verschwindet (Neighbor Unreachability Detection, RFC 4861, Abschnitt 7.3).

## SLAAC: Adresse ohne Server

Stateless Address Autoconfiguration (RFC 4862) läuft in fünf Schritten:

1. **Link-Local bilden**: `fe80::/64` plus eigene Interface-ID.
2. **DAD**: Mit einer NS an die eigene Adresse (Absender `::`) prüfen, ob sie schon jemand hat (Duplicate Address Detection, RFC 4862, Abschnitt 5.4). Kommt keine Antwort, gilt sie.
3. **RS** an `ff02::2` senden, um nicht auf das nächste regelmässige RA warten zu müssen.
4. **RA** empfangen: Präfix (z.B. `2001:db8:acad:10::/64`) mit Flag **A** (autonom) und die Link-Local-Adresse des Routers als Gateway.
5. **Globale Adresse bilden** (Präfix plus Interface-ID), wieder DAD, fertig (RFC 4862, Abschnitt 5.5).

Die Flags im RA steuern, was danach kommt: **M** (Managed) heisst «Adressen per DHCPv6», **O** (Other) heisst «Adresse per SLAAC, aber DNS und Weiteres per DHCPv6». Siehe [[dhcpv6]].

## Woher kommt die Interface-ID?

| Verfahren | Wie | Heute |
|---|---|---|
| EUI-64 | aus der MAC: `ff:fe` in die Mitte, 7. Bit umdrehen | nicht mehr empfohlen (RFC 8064): verrät die Hardware, Gerät überall wiedererkennbar |
| stabil, zufällig | je Netz eine feste, nicht ableitbare ID (RFC 7217) | Standard für die feste Adresse |
| temporär | wechselt regelmässig, für ausgehende Verbindungen (RFC 8981) | zusätzlich, schützt die Privatsphäre |

leyoNET bildet die Interface-ID wie EUI-64 aus der MAC, damit sich die Herkunft nachvollziehen lässt.

## Sicherheit

NDP vertraut allen im LAN. Ein Angreifer kann falsche RAs senden und sich als Router ausgeben. Dagegen hilft auf dem Switch **RA-Guard** (RFC 6105): Router Advertisements nur an Ports zum echten Router. Das ist dasselbe Prinzip wie DHCP-Snooping für IPv4 ([[switch-sicherheit]]). ICMPv6 darf deshalb nicht pauschal gesperrt werden, sonst funktioniert IPv6 gar nicht (RFC 4443).

## In leyoNET

- Ein Projekt in IPv6 anlegen, Router mit einer Adresse wie `2001:db8:acad:10::1/64`, Geräte auf «automatisch». Simulation starten und in der Paketliste nach `icmpv6` filtern: DAD, RS, RA, dann NS und NA beim ersten Ping.
- Rechts beim Gerät zeigt **Nachbarn (Neighbor Discovery)** den Nachbarcache, die Adressen tragen ihre Herkunft (Link-Local, SLAAC, DHCPv6, fest).
- Übung «IPv6 GK 4: Neighbor Discovery und SLAAC» und der [IPv6-Grundkurs](https://leyonet.ch/kurs-ipv6.html) mit Video.
