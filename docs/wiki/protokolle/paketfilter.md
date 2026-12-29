---
titel: Firewall-Regeln (Paketfilter)
kurz: Regeln von oben nach unten, Standardregel, zustandsbehaftet oder zustandslos – wie ein Router oder eine Firewall entscheidet, was durch darf.
reihenfolge: 50
schicht: 3 und 4
hilfe: [firewall]
demos: [firewall, firewallZones]
uebungen: [firewall-dmz, buero-einrichten]
protokolle: [Firewall (Paketfilter)]
verwandt: [firewall, acl, nat]
stichworte: [Firewall, Paketfilter, Regel, zustandsbehaftet, Stateful, Stateless, DMZ, Default Deny, Zone]
---
## Eine Regel

Jede Regel prüft Merkmale eines Pakets und entscheidet:

| Merkmal | Beispiel |
|---|---|
| Aktion | Erlauben oder Verbieten |
| Protokoll | TCP, UDP, ICMP oder alle |
| Zielport | 80 für Web, 53 für DNS |
| Quelle, Ziel | `any`, eine Adresse, ein Netz wie `192.168.1.0/24` |
| Eingang | Anschluss, VLAN-Subinterface (eth0.10) oder Zone, über den das Paket kommt |

Die Regeln gelten **von oben nach unten**; die erste passende entscheidet. Passt keine, gilt die **Standardregel**. Sicher ist «alles verbieten, was nicht erlaubt ist».

## Zustandsbehaftet

Eine **zustandsbehaftete** Firewall merkt sich erlaubte Verbindungen. Antworten darauf kommen ohne eigene Regel zurück, auch zugehörige ICMP-Fehlermeldungen. Eine zustandslose Firewall braucht für jede Richtung eine Regel; Antworten von Webservern kommen dann z.B. von Port 80 an einen hohen Port zurück.

## Pakete an den Router selbst

Ein Router filtert weitergeleitete Pakete. Pakete an ihn selbst (SSH, Ping) prüft eine Regel nur, wenn sie ausdrücklich eine Adresse des Routers als Ziel nennt, z.B. `Verbieten TCP any → 203.0.113.2 Port 22` oder für IPv6 `Verbieten TCP any → 2001:db8:a::1 Port 22`. So sperrt man SSH aus dem Internet, ohne das LAN auszusperren. Antworten auf die eigenen Verbindungen des Routers kommen immer durch.

## Beispiel: DMZ

| # | Aktion | Protokoll | Quelle | Ziel | Port |
|---|---|---|---|---|---|
| 1 | Erlauben | TCP | any | 192.168.2.80 | 80 |
| 2 | Erlauben | alle | 192.168.1.0/24 | any | |
| – | Verbieten | (Standard) | | | |

Von aussen ist nur der Webserver über HTTP erreichbar, das LAN darf hinaus.

```
Router(config)# firewall default deny
Router(config)# firewall rule 1 allow tcp any 192.168.2.80 port 80 in wan
Router# show firewall
```

In der Simulation zählt jede Regel ihre Treffer; die Konsole des Geräts meldet blockierte Pakete.
