---
titel: ICMP, Ping und Traceroute
kurz: Echo Request und Reply, «Ziel nicht erreichbar» und «TTL abgelaufen»: wie Ping und Traceroute funktionieren.
reihenfolge: 11
schicht: 3 (Vermittlung)
demos: [arpPing, gateway]
uebungen: [m129-lab-a1, two-subnets]
normen: [RFC 792, RFC 4443, RFC 1191, RFC 8201, RFC 8200]
protokolle: [ICMP; ICMPv6, Neighbor Discovery]
verwandt: [ipv4, routing-grundlagen, arp]
stichworte: [ICMP, ICMPv6, ping, Echo Request, Echo Reply, traceroute, tracert, TTL, Hop Limit, Time Exceeded, Destination Unreachable, MTU, Path MTU, Packet Too Big, Fragmentierung, DF-Bit]
---
## Meldungen

ICMP (Internet Control Message Protocol) transportiert Kontroll- und Fehlermeldungen in IP-Paketen (Protokoll 1). Die wichtigsten:

| Typ | Name | wann |
|---|---|---|
| 8 / 0 | Echo Request / Reply | `ping` |
| 3 | Destination Unreachable | kein Weg zum Netz, Host nicht erreichbar, Port geschlossen |
| 11 | Time Exceeded | TTL ist unterwegs auf 0 gefallen |

## Der ICMP-Kopf

ICMP steckt direkt im IP-Paket (Protokoll 1). Die ersten 4 Byte sind bei allen Meldungen gleich; was danach kommt, hängt vom Typ ab. Beim Ping sind es Kennung und Sequenznummer.

{{format icmp}}

## Ping

`ping 192.168.2.10` schickt vier Echo Requests. Jede Antwort zeigt die Zeit und die TTL des Antwortpakets; aus der TTL lässt sich abschätzen, wie viele Router dazwischen liegen. «Zeitüberschreitung» heisst: keine Antwort, aber auch keine Fehlermeldung, oft ein fehlender Rückweg.

Die Optionen heissen wie unter Windows (und `-c` wie unter Linux):

| Option | Wirkung |
|---|---|
| `-t` | Dauerping bis Strg+C; man sieht live, wann eine Verbindung abbricht und wiederkommt |
| `-n 10` oder `-c 10` | zehn statt vier Anfragen |
| `-i 1` | TTL der Anfrage selbst wählen (1 bis 255) |

## Was passiert bei TTL 0?

Jeder Router senkt die TTL um 1, **bevor** er weiterleitet. Wird sie dabei 0, verwirft er das Paket und schickt «TTL abgelaufen» (Typ 11) an den Absender. Ein Paket mit TTL 0 läuft also nie über eine Leitung. Ausprobieren mit einem Ziel hinter zwei Routern: `ping -i 1` beantwortet der erste Router, `ping -i 2` der zweite, `ping -i 3` kommt an.

## Traceroute

`tracert` (Windows) nutzt die TTL geschickt: Das erste Paket hat TTL 1 und wird schon vom ersten Router verworfen, der «TTL abgelaufen» zurückschickt. Das zweite hat TTL 2, und so weiter. So meldet sich jeder Router auf dem Weg.

```
C:\> tracert 192.168.3.10
  1  192.168.1.1
  2  10.0.0.2
  3  192.168.3.10
```

Für IPv6 gibt es ICMPv6 mit denselben Aufgaben und zusätzlich der Neighbor Discovery ([[ipv6]]).

## MTU und Path MTU Discovery

Jede Leitung hat eine **MTU** (Maximum Transmission Unit), bei Ethernet 1500 Byte für das IP-Paket. Ist ein Paket grösser als die MTU der nächsten Leitung, gibt es zwei Wege:

- **IPv4** darf unterwegs **fragmentieren**, es sei denn, das Bit **DF** (Don't Fragment) ist gesetzt. Dann verwirft der Router das Paket und meldet *Destination Unreachable, Fragmentation Needed* mit der passenden MTU zurück (RFC 1191).
- **IPv6** fragmentiert unterwegs **nie**. Der Router meldet **Packet Too Big** (ICMPv6 Typ 2, RFC 4443), und der Absender verkleinert seine Pakete (Path MTU Discovery, RFC 8201). Jede IPv6-Leitung muss mindestens **1280 Byte** tragen (RFC 8200, Abschnitt 5).

Blockiert eine Firewall diese ICMP-Meldungen, bleiben grosse Pakete einfach stecken, kleine (wie ein Ping) gehen aber: ein schwer zu findender Fehler. Darum ICMP nie pauschal sperren.
