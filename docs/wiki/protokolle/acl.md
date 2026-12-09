---
titel: Zugriffslisten (ACL)
kurz: Benannte Listen mit permit und deny am Switch-Port, VLAN-Interface oder Router-Anschluss (in/out): zustandslos, erste passende Regel gilt, am Ende implizit verweigert.
reihenfolge: 51
schicht: 3 und 4
hilfe: [acl]
demos: [firewallZones]
uebungen: [acl-guest, acl-router, m145-ue07b]
verwandt: [paketfilter, switch, layer3-switch, router]
---
## ACL oder Firewall?

Eine **ACL** (Access Control List) filtert direkt am Switch-Port, an einem VLAN-Interface oder an einem Router-Anschluss. Sie ist **zustandslos**: Jedes Paket wird für sich geprüft, Antworten brauchen eine eigene Regel am Port, über den sie hereinkommen. Dafür ist sie schnell und genau dort, wo der Verkehr ins Netz kommt, z.B. am Gäste-Port.

| | ACL | Firewall |
|---|---|---|
| Wo | Switch-Port, VLAN-Interface, Router-Anschluss | Router, Firewall, Endgerät |
| Zustand | zustandslos | meist zustandsbehaftet |
| Ende der Liste | implizit verweigert | Standardregel nach Wahl |

## Aufbau

```
Switch(config)# ip access-list extended GAESTE
Switch(config-ext-nacl)# permit udp any any eq 53
Switch(config-ext-nacl)# permit tcp 192.168.10.0 0.0.0.255 host 192.168.10.80 eq 80
Switch(config-ext-nacl)# deny ip any any
Switch(config)# interface port1
Switch(config-if)# ip access-group GAESTE in
```

Adressen stehen mit **Wildcard-Maske**: `0.0.0.255` heisst «die letzten 8 Bit egal», das Gegenteil der Subnetzmaske. `host` steht für eine einzelne Adresse.

ARP, Spanning Tree und IPv6 Neighbor Discovery gehen immer durch, sonst würde das Netz nicht funktionieren. In der Simulation zählt jede Regel ihre Treffer.

## Am Router: in und out

Am Router hängt man eine Liste an einen Anschluss oder ein Subinterface, je Richtung eine:

- **in** prüft Pakete, die über den Anschluss hereinkommen, auch solche an den Router selbst (Ping, SSH, Antworten an das DHCP-Relay).
- **out** prüft Pakete, die der Router über den Anschluss weiterleitet, nach einer Adressübersetzung (NAT). Was der Router selbst sendet, prüft «out» nicht.

```
Router(config)# ip access-list extended NUR-WEB
Router(config-ext-nacl)# permit tcp 192.168.1.0 0.0.0.255 host 192.168.2.80 eq 80
Router(config)# interface eth0
Router(config-if)# ip access-group NUR-WEB in
Router# show access-lists
```

Broadcasts und Multicast (z.B. DHCP-Anfragen, OSPF- und RIP-Nachrichten) gehen in leyoNET immer durch. Auf einem echten Cisco-Router verwirft das implizite «deny» auch diese; dort braucht OSPF eine eigene Regel.

## Standard oder erweitert

| | Standard-ACL | Erweiterte ACL |
|---|---|---|
| prüft | nur die Quelladresse | Protokoll, Quelle, Ziel, Port |
| Nummern | 1–99, 1300–1999 | 100–199, 2000–2699 |
| Faustregel | nahe beim **Ziel** anwenden | nahe bei der **Quelle** anwenden |

Eine Standard-ACL nahe bei der Quelle würde den Absender von allem aussperren, nicht nur vom geschützten Netz. Eine erweiterte ACL nahe bei der Quelle verwirft unerwünschten Verkehr, bevor er das Netz belastet.

```
Router(config)# access-list 10 deny 192.168.1.10
Router(config)# access-list 10 permit any
Router(config)# interface eth1
Router(config-if)# ip access-group 10 out
```

Benannte Standard-Listen gehen mit `ip access-list standard NAME`, Regeln darin nur mit Quelle (`permit host 192.168.1.5`, `deny 192.168.1.0 0.0.0.255`). Nummerierte Listen ergänzt man Zeile für Zeile mit `access-list`; `no access-list 10` löscht die ganze Liste.
