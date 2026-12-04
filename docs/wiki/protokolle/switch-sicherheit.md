---
titel: Switch-Sicherheit: Port-Security und DHCP-Snooping
kurz: Angriffe im eigenen LAN abwehren: MAC-Flooding, DHCP Starvation und falsche DHCP-Server, gefälschte Absender, und was der Switch dagegen tut.
reihenfolge: 30
schicht: 2 (Sicherung)
hilfe: [l2security, attacks]
uebungen: [sec-dhcp, sec-mac-flood, sec-arp-spoof]
normen: [RFC 7513, RFC 2131, RFC 826, IEEE 802.1X]
verwandt: [it-sicherheit, switch, dhcp, arp, ethernet-mac]
stichworte: [Port-Sicherheit, Port Security, DHCP-Snooping, DHCP Snooping, IP Source Guard, IPSG, MAC-Flooding, DHCP Starvation, Rogue DHCP, falscher DHCP-Server, Spoofing, Trusted Port, vertrauenswürdig, Bindung, Binding, SAVI, Dynamic ARP Inspection, DAI, 802.1X, Layer-2-Sicherheit]
---
## Warum der Switch mithelfen muss

Eine Firewall steht meist am Rand des Netzes. Wer schon **im LAN** steckt, z.B. mit einem Notebook an einer freien Dose, erreicht alle Geräte im selben VLAN direkt. Drei Angriffe sind dort besonders einfach:

| Angriff | Was passiert | STRIDE |
|---|---|---|
| **MAC-Flooding** | Tausende erfundene Absender-MACs füllen die MAC-Tabelle. Ist sie voll, schickt der Switch alle Rahmen an alle Ports, und der Angreifer liest mit. | Information Disclosure |
| **DHCP Starvation** und **falscher DHCP-Server** | Erst den Adressvorrat des echten Servers mit erfundenen Anfragen leeren, dann selbst Adressen verteilen, mit sich als Gateway und DNS. | Tampering, Spoofing |
| **IP-Spoofing** | Pakete mit fremder Absenderadresse senden, z.B. um eine Firewallregel zu umgehen oder einen Angriff jemand anderem unterzuschieben. | Spoofing |

Gegen alle drei hilft der Switch, denn nur er sieht, **an welchem Port** ein Rahmen hereinkommt.

## Port-Sicherheit

Pro Port sind höchstens **N MAC-Adressen** erlaubt (z.B. 2: PC und IP-Telefon). Der Switch lernt die ersten N; Rahmen von weiteren Absendern verwirft er und meldet den Verstoss. Damit laufen MAC-Flooding und DHCP Starvation ins Leere.

Echte Switches kennen drei Reaktionen: **protect** (still verwerfen), **restrict** (verwerfen und melden) und **shutdown** (Port abschalten). leyoNET arbeitet wie **restrict**: Der Port bleibt aktiv, der Verstoss erscheint in der Konsole und per [[syslog]].

```
Switch(config)# interface fa0/3
Switch(config-if)# switchport port-security
Switch(config-if)# switchport port-security maximum 2
Switch# show port-security
```

## DHCP-Snooping

Der Switch unterscheidet **vertrauenswürdige** Ports (zum echten DHCP-Server bzw. der Uplink dorthin) und alle anderen. Antworten eines DHCP-Servers (Offer, Ack, Nak, RFC 2131) lässt er **nur an vertrauenswürdigen Ports** herein. Ein falscher Server an einer Bürodose kann so niemandem eine Adresse geben.

Nebenbei führt der Switch eine **Bindungstabelle**: welche IP-Adresse der Server welcher MAC an welchem Port und VLAN gegeben hat. Das Verfahren folgt der Idee von SAVI für DHCP (RFC 7513).

```
Switch(config)# ip dhcp snooping
Switch(config)# interface gi0/1
Switch(config-if)# ip dhcp snooping trust
Switch# show ip dhcp snooping binding
```

## IP Source Guard

IP Source Guard baut auf der Bindungstabelle auf: Am geschützten Port gehen nur IPv4-Pakete mit **genau der Absenderadresse** durch, die der DHCP-Server diesem Gerät gegeben hat. Gefälschte Absender und von Hand eingetragene Adressen verwirft der Switch.

```
Switch(config-if)# ip verify source
Switch# show ip verify source
```

> Reihenfolge beim Einrichten: zuerst DHCP-Snooping mit dem richtigen vertrauenswürdigen Port, dann die Geräte eine Adresse holen lassen, erst dann IP Source Guard. Sonst fehlt die Bindung, und der Port lässt nichts durch.

## Was diese Funktionen nicht abdecken

- **ARP-Spoofing**: IP Source Guard prüft keine ARP-Pakete. Echte Switches haben dafür **Dynamic ARP Inspection** (DAI), die ARP-Antworten mit der Bindungstabelle vergleicht. leyoNET schützt hier auf dem Endgerät (**ARP-Schutz**, siehe [[arp]] und [[it-sicherheit]]).
- **Wer** am Port steckt: Port-Sicherheit zählt nur Adressen. Eine echte Anmeldung am Port (Benutzer oder Zertifikat, über einen RADIUS-Server) regelt **IEEE 802.1X**. In leyoNET kommt davon nur EAPOL vor, für den Schlüsselaustausch im [[wlan]].
- Freie Dosen gehören abgeschaltet (`shutdown`) oder in ein eigenes VLAN ohne Zugriff.

## In leyoNET ausprobieren

1. Übung «Angriff: Wer verteilt hier Adressen?» öffnen, Simulation starten: Die PCs bekommen Adressen vom Angreifer.
2. Am Switch den Reiter **Schutz** öffnen: DHCP-Snooping ein, den Port zum echten Server vertrauenswürdig, Port-Sicherheit mit 2 Adressen.
3. Simulation neu starten, `ipconfig /renew` auf den PCs: Jetzt antwortet der echte Server, die Verstösse stehen in der Konsole des Switches.
4. Übung «Angriff: Wer liest hier mit?» (MAC-Flooding): zuerst mitlesen lassen, dann mit Port-Sicherheit abwehren.
