---
titel: IPv4-Grundkurs
kurz: Ein Kurs in sieben Einheiten zu den Grundlagen von IPv4: Adressen und Subnetze, ARP, ICMP und Routing, statisches Routing, DHCP, DNS sowie NAT mit Ausblick auf IPv6. Mit Videos, Theorie und Reflexionsfragen auf leyonet.ch.
reihenfolge: 3.5
reihe: ipv4
normen: [RFC 1918, RFC 826, RFC 792, RFC 2131, RFC 1034, RFC 1035, RFC 3022]
verwandt: [arp, icmp, dhcp, dns, nat]
---
## Worum es geht

IPv4 trägt bis heute den grössten Teil des Verkehrs in kleinen Netzen. Wer ein Netz einrichten oder einen Fehler suchen will, muss Adressen, Subnetze und die Dienste darunter verstehen. Der IPv4-Grundkurs baut dieses Fundament Schritt für Schritt auf: Nach sieben Einheiten können die Teilnehmenden ein IPv4-Netz mit mehreren Subnetzen planen, einrichten und in Betrieb nehmen.

Jede Einheit hat auf [leyonet.ch/kurs-ipv4.html](https://leyonet.ch/kurs-ipv4.html) ein Video, die Theorie, ein Quiz zum Einstieg, Übungen mit einblendbaren Lösungen und Reflexionsfragen. Die Laborarbeit dazu machen die Lernenden in leyoNET.

## Die Einheiten

1. **Adressen und Subnetze:** Aufbau einer IPv4-Adresse, Maske und Präfix (/24), Netz- und Broadcast-Adresse.
2. **ARP:** wie ein Gerät zu einer IP die MAC-Adresse findet – Request als Broadcast, Reply als Unicast.
3. **ICMP und Routing:** Ping und Standardgateway, ein Router verbindet zwei Subnetze.
4. **Statisches Routing:** zwei Router, eine Route ins ferne Netz pro Richtung.
5. **DHCP:** ein Server vergibt Adressen automatisch (Discover, Offer, Request, Ack).
6. **DNS:** Namen statt Zahlen, der A-Eintrag und der Aufruf über den Namen.
7. **NAT und Dual-Stack-Ausblick:** die private Adresse hinter der öffentlichen, und warum es neben IPv4 auch IPv6 gibt.

Theorie im Wiki: [[arp]], [[icmp]], [[dhcp]], [[dns]] und [[nat]].

## Die Übungsreihe

{{reihe ipv4}}

> Im Katalog von leyoNET zeigt der Reiter **IPv4 GK** diese Übungen.

## Tipps für den Unterricht

- Der Kurs eignet sich für sieben Abende zu je zwei Lektionen (Präsenz, online oder hybrid) und für das Selbststudium. Die Kursseite speichert nichts: kein Konto, kein Fortschritt auf dem Server, keine Cookies.
- Das Quiz am Anfang jeder Einheit wiederholt die vorige Einheit. Es eignet sich auch als Wettbewerb im Plenum.
- Der Kurs führt zum IPv6-Grundkurs hin: Die letzte Einheit erklärt, warum die IPv4-Adressen knapp sind und IPv6 sie ablöst.
- leyoNET bildet die Protokolle als Ablauf nach (ARP, ICMP, DHCP, DNS, NAT). Im Mitschnitt sieht man die echten Pakete Schritt für Schritt.
