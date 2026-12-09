---
titel: WLAN-Controller
kurz: Verwaltet viele Access Points zentral: WLANs mit SSID, Schlüssel und VLAN, AP-Gruppen, Übersicht über Access Points und Clients.
symbol: wlc
reihenfolge: 9
schicht: 2 und 7
hilfe: [device.wlc]
demos: [wlc]
uebungen: [wlan-controller]
verwandt: [capwap, access-point, wlan, vlan]
---
## Wozu

Mit zwei Access Points stellt man SSID und Passwort noch von Hand ein. Mit dreissig wird das fehleranfällig: Ein Tippfehler im Passwort, und ein Stockwerk hat kein WLAN. Ein **WLAN-Controller** hält die Funknetze an einer Stelle. Die Access Points laufen im Betrieb **Controller** (Lightweight-AP), melden sich beim Controller an und übernehmen von ihm alle WLANs. Ändert man ein Passwort am Controller, gilt es sofort an allen Access Points.

## Einstellungen

| Reiter | Inhalt |
|---|---|
| Adressen | Verwaltungsadresse und Gateway; die Access Points müssen sie erreichen |
| WLANs | Profile mit ID, Name, SSID, WPA2-Schlüssel, VLAN, Band (2,4 GHz, 5 GHz oder beide), versteckte SSID |
| Access Points | AP-Gruppen (welche WLANs eine Gruppe ausstrahlt), Zuordnung der Access Points; in der Simulation Zustand, Adresse und Anzahl Clients |
| Clients | In der Simulation alle angemeldeten Geräte mit Access Point, SSID und VLAN |

## Aufbau im Netz

- Der Controller hängt an einem Switch und braucht nur eine Adresse. Er leitet keinen Verkehr der Clients weiter.
- Jeder Access Point hängt an einem Port, der als **Trunk** eingestellt ist: Die Verwaltung des AP läuft im nativen VLAN, jede SSID in ihrem VLAN (lokales Switching).
- Den Controller findet der Access Point über eine feste Adresse, die **DHCP-Option 43** im Pool seines Netzes oder einen Broadcast im eigenen Netz.
- Fällt der Controller aus, strahlen die Access Points ihre WLANs weiter aus; neue Einstellungen kommen erst nach dem nächsten Beitritt an.

Wie die Anmeldung abläuft, zeigt [[capwap]]. Die Befehle für die Befehlszeile stehen in der F1-Hilfe unter «Befehlszeile».
