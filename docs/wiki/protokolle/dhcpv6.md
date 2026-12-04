---
titel: DHCPv6
kurz: Adressen für IPv6 vom Server: Solicit, Advertise, Request, Reply – wann man DHCPv6 statt SLAAC nimmt.
reihenfolge: 21
schicht: 7 (Anwendung, über UDP 546/547)
uebungen: [ipv6-router, ipv6-gk-5]
normen: [RFC 9915, RFC 8106]
protokolle: [DHCPv6]
verwandt: [ipv6, dhcp, ndp]
stichworte: [DHCPv6, SARR, Solicit, Advertise, Request, Reply, Rapid Commit, DUID, Prefix Delegation, Präfix-Delegation, IA_PD, M-Flag, O-Flag, stateful, stateless]
---
## SLAAC oder DHCPv6?

IPv6-Geräte können ihre Adresse selbst bilden ([[ipv6|SLAAC]]). Mit **DHCPv6** vergibt stattdessen ein Server die Adressen. Das ist nützlich, wenn man genau wissen will, welches Gerät welche Adresse hat. Welches Verfahren gilt, sagt das Router Advertisement: Ist das **M-Flag** (managed) gesetzt, fragen die Geräte per DHCPv6.

## Ablauf

| Schritt | Inhalt |
|---|---|
| Solicit | Client sucht einen Server (Multicast an alle DHCP-Server) |
| Advertise | Server bietet eine Adresse an |
| Request | Client wählt das Angebot |
| Reply | Server bestätigt |

Der Client weist sich mit einer **DUID** aus (in leyoNET aus der MAC abgeleitet). Das Gateway bekommt er weiterhin aus dem Router Advertisement, nicht per DHCPv6.

## DNS-Server für IPv6

Den DNS-Server erfahren IPv6-Geräte entweder per DHCPv6 oder direkt im Router Advertisement (RDNSS-Option). In leyoNET trägt man ihn beim Router-Anschluss ein.

## Prefix Delegation

Ein Router kann per DHCPv6 nicht nur Adressen, sondern ein **ganzes Präfix** beziehen (Prefix Delegation, IA_PD, RFC 9915). So bekommt z.B. ein Heimrouter vom Provider ein `/56` und verteilt daraus selbst `/64`-Netze an seine LANs, ohne NAT. Das ist der übliche Weg, wie IPv6 heute zum Kunden kommt. Für Firmen gilt dasselbe in gross: vom Provider ein `/48`, daraus bis zu 65 536 Subnetze.
