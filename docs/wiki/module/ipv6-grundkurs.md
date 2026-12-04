---
titel: IPv6-Grundkurs
kurz: Ein Kurs in sieben Einheiten: Aufbau der Adresse, Adresstypen, ICMPv6, Neighbor Discovery und SLAAC, DHCPv6 mit DNS, eine Laborarbeit und Dual Stack. Mit Videos, Theorie und Reflexionsfragen auf leyonet.ch.
reihenfolge: 4
reihe: ipv6
normen: [RFC 8200, RFC 4291, RFC 5952, RFC 4193, RFC 4443, RFC 4861, RFC 4862, RFC 8064, RFC 9915, RFC 8106, RFC 6333, RFC 6146]
verwandt: [ipv6, dhcpv6, ds-lite, icmp, dns]
---
## Worum es geht

IPv6 gibt es seit über 25 Jahren, und ein grosser Teil des Verkehrs in der Schweiz läuft heute darüber. In vielen Lehrplänen kommt es trotzdem kaum vor. Der IPv6-Grundkurs schliesst diese Lücke für Lernende, Lehrpersonen und Interessierte aus der Praxis: Nach sieben Einheiten können die Teilnehmenden ein IPv6-Netz planen, einrichten und in Betrieb nehmen und IPv6 einem Laien erklären.

Der Kurs beruht auf einem Bildungskonzept nach dem AVIVA-Modell (Ankommen, Vorwissen aktivieren, Informieren, Verarbeiten, Auswerten). Jede Einheit hat auf [leyonet.ch/kurs-ipv6.html](https://leyonet.ch/kurs-ipv6.html) ein Video, die Theorie, ein Quiz zum Einstieg, Übungen mit einblendbaren Lösungen und Reflexionsfragen. Die Laborarbeit dazu machen die Lernenden in leyoNET.

## Die Einheiten

1. **Aufbau einer IPv6-Adresse:** 128 Bit, hexadezimale Schreibweise, Kürzen nach RFC 5952, Präfix und Interface-ID.
2. **Adresstypen und Gültigkeitsbereich:** Global Unicast, Link-Local, Unique Local, Multicast statt Broadcast.
3. **ICMPv6:** Ping, Traceroute, Fehlermeldungen und warum man ICMPv6 nicht pauschal sperren darf.
4. **Neighbor Discovery und SLAAC:** Neighbor und Router Solicitation/Advertisement, Solicited-Node-Multicast, Duplicate Address Detection.
5. **DHCPv6 und DNS:** M- und O-Flag, RDNSS, AAAA-Einträge.
6. **Laborarbeit «Meine erste IPv6-Umgebung»:** ein ganzes Firmennetz mit SLAAC, DHCPv6, statischem Routing und DNS.
7. **Dual Stack und Ausblick:** IPv4 und IPv6 nebeneinander, DS-Lite, NAT64/DNS64.

Theorie im Wiki: [[ipv6]], [[icmp]], [[dhcpv6]], [[dns]] und [[ds-lite]].

## Die Übungsreihe

{{reihe ipv6}}

> Im Katalog von leyoNET zeigt der Reiter **IPv6 GK** diese Übungen. Sie schalten IPv6 beim Start selbst ein.

## Tipps für den Unterricht

- Der Kurs eignet sich für sieben Abende zu je zwei Lektionen (Präsenz, online oder hybrid) und für das Selbststudium. Die Kursseite speichert nichts: kein Konto, kein Fortschritt auf dem Server, keine Cookies.
- Das Quiz am Anfang jeder Einheit wiederholt die vorige Einheit. Es eignet sich auch als Wettbewerb im Plenum.
- Die Reflexionsfragen am Schluss passen gut zu einem Blitzlicht: Jede Person sagt in ein bis zwei Sätzen, was klar ist und was noch nicht.
- leyoNET bildet Interface-IDs nach EUI-64. Heute empfehlen RFC 8064 und RFC 7217 stabile, zufällig wirkende IDs (Datenschutz). Der Kurs erklärt beides.
