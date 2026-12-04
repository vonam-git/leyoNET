---
titel: Kollisions- und Broadcastdomäne, Duplex
kurz: Wer hört wen? Kollisionsdomäne und Broadcastdomäne, Hub, Switch und Router im Vergleich, CSMA/CD, Halb- und Vollduplex und Autonegotiation.
reihenfolge: 3.2
schicht: 1 und 2
hilfe: [switching, vlan]
demos: [arpPing, storm]
uebungen: [switch-lan, vlans, two-subnets]
normen: [IEEE 802.3, IEEE 802.1Q, RFC 826]
verwandt: [ethernet-mac, switch, vlan, router]
stichworte: [Kollisionsdomäne, Broadcastdomäne, Collision Domain, Broadcast Domain, CSMA/CD, CSMA/CA, Halbduplex, Vollduplex, Duplex, Autonegotiation, Hub, Unicast, Multicast, Broadcast, Segmentierung]
---
## Zwei Fragen an jedes Netz

- **Kollisionsdomäne:** Welche Geräte teilen sich **ein Medium**, sodass sich zwei gleichzeitige Sendungen stören?
- **Broadcastdomäne:** Welche Geräte erreicht ein **Broadcast** (z.B. eine ARP-Anfrage an `ff:ff:ff:ff:ff:ff`)?

Die Antwort hängt davon ab, welche Geräte dazwischen stehen:

| Gerät | Schicht | Kollisionsdomäne | Broadcastdomäne |
|---|---|---|---|
| Hub (Repeater) | 1 | eine für alle Ports | eine |
| Switch | 2 | **eine je Port** | eine je VLAN |
| Router | 3 | eine je Anschluss | **eine je Anschluss** |

> Merksatz: **Switches trennen Kollisionen, Router trennen Broadcasts.** VLANs teilen einen Switch zusätzlich in mehrere Broadcastdomänen ([[vlan]], IEEE 802.1Q).

## Beispiel zum Zählen

Zwei Switches mit je vier PCs, verbunden über einen Router:

- **Kollisionsdomänen:** 8 PC-Ports + 2 Leitungen Switch–Router = **10**
- **Broadcastdomänen:** eine je Router-Anschluss = **2**

Hängt man an Stelle eines Switches einen Hub mit vier PCs, wird dieser Teil samt Leitung zum Router zu **einer** Kollisionsdomäne: 4 PC-Ports und 1 Leitung am verbleibenden Switch plus 1 für den Hub ergibt **6**.

## CSMA/CD: Regeln für ein geteiltes Medium

Im frühen Ethernet (Koaxialkabel, später Hubs) teilten sich alle ein Kabel. Die Regel dafür heisst **CSMA/CD** (Carrier Sense Multiple Access with Collision Detection, IEEE 802.3, Clause 4):

1. **Hören** (Carrier Sense): Ist die Leitung frei?
2. **Senden**, wenn sie frei ist.
3. **Kollision erkennen**: Sendet ein anderer gleichzeitig, brechen beide ab und senden ein Störsignal (Jam).
4. **Zufällig warten** (Backoff) und von vorn beginnen.

Heute verbindet ein Switch jedes Gerät über eine eigene Leitung im **Vollduplex**: Es gibt keine Kollisionen mehr, CSMA/CD ist abgeschaltet. Im WLAN gibt es dagegen weiterhin ein geteiltes Medium (die Funkzelle); dort gilt **CSMA/CA** (Collision Avoidance) nach IEEE 802.11, weil ein Funkgerät beim Senden nicht gleichzeitig hören kann.

## Halb- und Vollduplex

| Betriebsart | Bedeutung | Wo |
|---|---|---|
| Halbduplex | abwechselnd senden oder empfangen | Hub, frühes Ethernet, WLAN |
| Vollduplex | gleichzeitig senden **und** empfangen | Switch-Port, Router-Anschluss, Glasfaser |

Bei Vollduplex verdoppelt sich die nutzbare Datenrate in Summe: 1 Gbit/s hin **und** 1 Gbit/s zurück.

## Autonegotiation

Zwei Ethernet-Anschlüsse auf Kupfer handeln beim Einstecken aus, welche **Geschwindigkeit** und welches **Duplex** beide können, und wählen das Beste (IEEE 802.3, Clause 28; für 1000BASE-T Pflicht). Klassischer Fehler: Eine Seite ist fest auf 100 Mbit/s Vollduplex eingestellt, die andere handelt aus und fällt auf **Halbduplex** zurück. Das Netz läuft, aber langsam und mit vielen Fehlern (**Duplex Mismatch**). Lösung: beide Seiten auf «auto» oder beide gleich fest.

## Unicast, Multicast, Broadcast

| Art | Ziel | Beispiel (MAC) |
|---|---|---|
| Unicast | genau ein Gerät | `02:00:00:00:01:00` |
| Multicast | eine Gruppe | `01:00:5e:00:00:05` (OSPF), `33:33:00:00:00:01` (IPv6 alle Knoten) |
| Broadcast | alle in der Broadcastdomäne | `ff:ff:ff:ff:ff:ff` (ARP, RFC 826) |

Ein Switch schickt Broadcasts und unbekannte Ziele an alle Ports desselben VLANs (Flooding). IPv6 kennt keinen Broadcast mehr und verwendet Multicast (siehe [[ndp]]).

## In leyoNET

- **Broadcastdomäne sehen:** Einen Ping in ein neues Ziel starten. Die ARP-Anfrage erscheint als Punkt auf allen Kabeln des VLANs, die Antwort nur auf dem Weg zurück.
- **Kollisionen** simuliert leyoNET nicht: Alle Kabelverbindungen laufen im Vollduplex, wie in heutigen Netzen. Eine **Schleife** ohne Spanning Tree zeigt dafür, wie sich Broadcasts endlos vermehren (Demo «Broadcast-Sturm», siehe [[stp]]).
- Mit **VLANs** ([[vlan]]) wird aus einem Switch mehrere Broadcastdomänen; erst ein Router oder Layer-3-Switch verbindet sie.
