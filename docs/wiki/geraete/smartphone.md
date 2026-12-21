---
titel: Smartphone
kurz: Smartphone oder Tablet als Endgerät, meist per WLAN verbunden; Adresse üblicherweise per DHCP.
symbol: smartphone
reihenfolge: 2.8
schicht: 7 (Anwendung)
hilfe: [device.smartphone]
verwandt: [wlan, access-point, dhcp]
---
## Wozu

Smartphones und Tablets gehören in fast jedes Netz. Sie verbinden sich meist drahtlos über einen [[access-point]] ([[wlan]]), ein Kabel ist aber ebenso möglich. Für die Netzdokumentation sind sie gewöhnliche Endgeräte mit einer IP-Adresse.

## So setzt du es ein

1. Das Smartphone aus dem Shop (Kategorie **Endgeräte**) auf die Fläche ziehen.
2. Per Funk mit einem [[access-point]] verbinden (oder per Kabel mit dem [[switch]]).
3. Die Adresse kommt üblicherweise per [[dhcp]]; in der Simulation lässt es sich mit `ping` erreichen.

So zeigst du im Netzplan, wie viele mobile Geräte das WLAN tragen muss und in welchem Netz (oder VLAN) sie landen.
