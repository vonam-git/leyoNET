---
titel: Subnetting und VLSM
kurz: Ein Netz in kleinere aufteilen, Masken und Präfixe lesen, Hostbereich und Broadcast berechnen – gleichmässig oder nach Bedarf.
reihenfolge: 4
schicht: 3 (Vermittlung)
hilfe: [subnetting, ipcalc]
uebungen: [subnetting-vlsm, m129-sub-a1, m129-sub-a2, m117-ue03-a3]
normen: [RFC 1918, RFC 4632]
verwandt: [ipv4, routing-grundlagen]
stichworte: [Subnetzmaske, Netzadresse, Broadcastadresse, Hostanteil, Präfix, CIDR, VLSM, Supernetting, Routenzusammenfassung, Summarization, Klassen, Klasse A, Anzahl Hosts]
---
## Netzanteil und Hostanteil

Eine IPv4-Adresse hat 32 Bit. Die **Maske** sagt, wie viele Bit vorne das Netz bezeichnen; der Rest nummeriert die Geräte im Netz. `/24` (255.255.255.0) heisst 24 Bit Netz, 8 Bit Host.

| Präfix | Maske | Adressen | nutzbar |
|---|---|---|---|
| /24 | 255.255.255.0 | 256 | 254 |
| /25 | 255.255.255.128 | 128 | 126 |
| /26 | 255.255.255.192 | 64 | 62 |
| /27 | 255.255.255.224 | 32 | 30 |
| /30 | 255.255.255.252 | 4 | 2 (Transitnetz zwischen Routern) |

Die erste Adresse ist die **Netzadresse**, die letzte der **Broadcast**; dazwischen liegen die Geräteadressen.

## Beispiel

Das Netz `192.168.10.0/24` soll in vier gleich grosse Netze geteilt werden. Vier Netze brauchen 2 Bit mehr: `/26`. Jedes Netz hat 64 Adressen:

| Netz | Hostbereich | Broadcast |
|---|---|---|
| 192.168.10.0/26 | .1 – .62 | 192.168.10.63 |
| 192.168.10.64/26 | .65 – .126 | 192.168.10.127 |
| 192.168.10.128/26 | .129 – .190 | 192.168.10.191 |
| 192.168.10.192/26 | .193 – .254 | 192.168.10.255 |

## VLSM: nach Bedarf

Bei **VLSM** (variable Masken) bekommt jedes Netz nur so viel, wie es braucht. Man beginnt mit dem grössten: 100 Geräte brauchen /25, 50 Geräte /26, die Router-Verbindung /30. So bleibt Adressraum für später.

> In leyoNET rechnet der **IP-Rechner** (Taste I) beides vor, in Dezimal und Binär, und überträgt die Werte auf Knopfdruck. Ein **Bereich** mit Netzadresse zeigt Hostbereich und Broadcast direkt auf der Zeichenfläche.

Private Adressen für eigene Netze stehen in RFC 1918: 10.0.0.0/8, 172.16.0.0/12 und 192.168.0.0/16 (mehr in [[adressbereiche]]).

## Wie viele Hosts?

Mit **h** Host-Bits hat ein Netz `2^h` Adressen, davon `2^h` − 2 für Geräte (Netzadresse und Broadcast fallen weg). Umgekehrt: Für 50 Geräte braucht es `2^h` − 2 ≥ 50, also h = 6 (62 Geräte), das Präfix ist 32 − 6 = **/26**.

| Gesucht | Rechnung |
|---|---|
| Netzadresse | Adresse UND Maske (alle Host-Bits auf 0) |
| Broadcast | Netzadresse mit allen Host-Bits auf 1 |
| erster Host | Netzadresse + 1 |
| letzter Host | Broadcast − 1 |

## CIDR und Routenzusammenfassung

Früher gab es feste **Klassen**: A (1–126, /8), B (128–191, /16), C (192–223, /24). Seit **CIDR** (Classless Inter-Domain Routing, RFC 4632) gilt jede Präfixlänge, die Klassen sind nur noch Geschichte.

CIDR erlaubt auch das Umgekehrte von Subnetting: mehrere Netze zu **einer** Route zusammenfassen (Summarization, Supernetting). Vier Netze `192.168.0.0/24` bis `192.168.3.0/24` stimmen in den ersten 22 Bit überein:

```text
192.168.0.0  = 11000000.10101000.000000|00.00000000
192.168.3.0  = 11000000.10101000.000000|11.00000000
gemeinsam: 22 Bit  →  192.168.0.0/22
```

Ein Router braucht dann nur eine Route `192.168.0.0/22` statt vier. Das hält Routingtabellen klein, im Internet besonders wichtig (RFC 4632). Zusammenfassen geht nur bei **lückenlosen** Blöcken, deren Anzahl eine Zweierpotenz ist und die auf einer passenden Grenze beginnen; sonst deckt die Sammelroute auch fremde Netze ab.
