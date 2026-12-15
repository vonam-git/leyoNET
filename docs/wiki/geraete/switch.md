---
titel: Switch
kurz: Verbindet Geräte im selben Netz, lernt MAC-Adressen, trennt Netze mit VLANs und verhindert Schleifen mit Spanning Tree.
symbol: switch
reihenfolge: 4
schicht: 2 (Sicherung)
hilfe: [device.switch]
uebungen: [switch-lan, port-shutdown, vlans, stp-loop]
verwandt: [ethernet-mac, vlan, stp, lacp, layer3-switch]
---
## Wozu

Ein Switch verbindet Geräte zu einem lokalen Netz. Er arbeitet auf Schicht 2: Er liest die Ziel-MAC jedes Rahmens und schickt ihn nur an den Port, hinter dem das Ziel liegt ([[ethernet-mac|MAC-Tabelle]]). Mit IP-Adressen hat er nichts zu tun; ein einfacher Switch braucht keine Konfiguration.

## Was ein Switch in leyoNET kann

| Funktion | Seite |
|---|---|
| MAC-Tabelle, Flooding, Broadcast | [[ethernet-mac]] |
| VLANs: Access-Ports und Trunks mit 802.1Q-Tag | [[vlan]] |
| Spanning Tree gegen Schleifen | [[stp]] |
| Port-Channel mit LACP | [[lacp]] |
| Zugriffslisten an Ports | [[acl]] |
| Ports abschalten (`shutdown`), Farben und Beschreibungen | [[dokumentieren]] |
| Befehlszeile und SSH | [[ssh]] |

## Managed oder unmanaged

Im Büro oder Schulzimmer steht oft ein kleiner **unmanaged** Switch: einstecken, fertig. Er lernt MAC-Adressen und leitet weiter, kann aber sonst nichts. Ein **managed** Switch hat dazu eine Befehlszeile, eine Verwaltungsadresse (für Ping, SSH, Syslog, SNMP), VLANs, Spanning Tree und Schutzfunktionen wie Port-Sicherheit.

| | unmanaged | managed |
|---|---|---|
| MAC-Tabelle, Weiterleiten | ja | ja |
| Befehlszeile, Verwaltungsadresse | nein | ja |
| VLANs, Trunks | nein | ja |
| Spanning Tree | nein: Schleife = Broadcast-Sturm | ja |
| Port-Sicherheit, DHCP-Snooping, ACL | nein | ja |
| Preis (8 Ports, Richtwert) | rund CHF 60 | rund CHF 280 |

In leyoNET gibt es im Shop unmanaged Switches mit 5, 8 und 16 Ports. Im Reiter **Allgemein** lässt sich jeder Layer-2-Switch umstellen; beim Wechsel auf unmanaged gehen VLANs, Spanning Tree, Adresse und Schutz verloren. Ältere Projekte gelten als managed.

Je nach Ausführung hat ein Switch 8, 16, 24 oder mehr RJ45-Ports und SFP-Einschübe für [[medien|Glasfaser]]. Die Frontansicht rechts zeigt die Ports wie auf dem Gerät; ein Klick auf einen belegten und dann auf einen freien Port steckt das Kabel um.

## Befehlszeile

```
Switch# show mac address-table
Switch# configure terminal
Switch(config)# interface port3
Switch(config-if)# switchport access vlan 20
Switch(config-if)# description Drucker Büro
```
