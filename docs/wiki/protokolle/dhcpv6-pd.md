---
titel: DHCPv6-Präfixdelegation
kurz: Ein Router bekommt vom Provider nicht nur eine Adresse, sondern ein ganzes Präfix (IA_PD) und teilt es auf seine Netze auf.
reihenfolge: 21.5
schicht: 7 (Anwendung, über UDP 546/547)
hilfe: [dhcpv6pd]
demos: [dhcpv6-pd]
uebungen: []
normen: [RFC 9915]
protokolle: [DHCPv6]
verwandt: [dhcpv6, ipv6, ndp]
stichworte: [DHCPv6, Präfixdelegation, Prefix Delegation, IA_PD, PD, delegiertes Präfix, /56, /64, Provider, Heimnetz, SLAAC]
---
## Eine Adresse reicht nicht

Ein Heimrouter braucht nicht eine einzelne IPv6-Adresse, sondern genug Adressraum für **alle** Netze dahinter (WLAN, LAN, Gäste …). Dafür gibt es die **Präfix-Delegation** (IA_PD, [[dhcpv6|DHCPv6]], RFC 9915): Der Provider delegiert dem Router ein ganzes Präfix, typischerweise ein **/56** oder **/48**, aus dem der Router selbst **/64**-Netze bildet.

## Der Ablauf

1. **Anfrage.** Der Router schickt am Anschluss zum Provider ein DHCPv6-**Solicit** mit einer IA_PD-Option – «ich hätte gern ein Präfix».
2. **Zuteilung.** Der delegierende Router (Provider) nimmt das nächste freie Teilpräfix aus seinem Vorrat (z.B. `2001:db8:ff00::/40`, je Kunde ein /56) und schickt es im **Advertise**/**Reply** zurück.
3. **Route zurück.** Damit Antworten den Weg finden, trägt der Provider eine **Route** zum delegierten Präfix über den anfragenden Router ein.
4. **Aufteilen.** Der Router gibt jedem seiner Netz-Anschlüsse ein eigenes /64 aus dem Präfix und kündigt es per [[ndp|Router Advertisement]] an. Die Geräte dahinter bilden ihre Adresse per **SLAAC**.

So bekommt ein ganzes Heimnetz global erreichbare Adressen, ohne dass irgendwo eine feste Adresse eingetragen werden muss – ändert der Provider das Präfix, zieht alles automatisch mit.

## In leyoNET

Im Reiter **«IPv6»** eines Routers:

- **Delegierender Anschluss:** ein **Delegationspräfix** eintragen (z.B. `2001:db8:ff00::/40`) und die Länge je Kunde wählen (Standard 56).
- **Anfragender Router:** am Anschluss zum Provider **«Präfix anfordern»** ankreuzen.
- **Netz-Anschlüsse:** jeden Anschluss, der versorgt werden soll, mit **«Netz einrichten»** markieren.

Danach zeigt der Zustand des anfragenden Routers das **delegierte Präfix**, seine Netz-Anschlüsse erhalten ein /64, und die Geräte dahinter bilden per SLAAC eine Adresse daraus.
