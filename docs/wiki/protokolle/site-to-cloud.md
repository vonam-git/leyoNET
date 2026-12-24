---
titel: Site-to-Cloud-VPN
kurz: Ein generischer Cloud-Knoten (eigenes Netz hinter einem Gateway) wird per Site-to-Site-VPN (WireGuard oder IPsec) ans Firmennetz angebunden.
reihenfolge: 55
schicht: 3 (Tunnel)
hilfe: [cloud]
demos: [cloud]
verwandt: [ipsec-vpn, wireguard, nat]
stichworte: [Cloud, Site-to-Cloud, Site-to-Site, VPN, Standort, Anbieter, Rechenzentrum, Gateway, Tunnel, IPsec, WireGuard, Hybrid]
---
## Wozu

Firmen betreiben Dienste oft nicht nur im eigenen Haus, sondern auch bei einem Anbieter in der **Cloud** – etwa ein gemietetes Netz in einem Rechenzentrum. Damit das Firmennetz und die Cloud zusammenarbeiten, als wären sie ein Netz, verbindet man sie über einen **Tunnel**: **Site-to-Cloud-VPN**.

## Der Cloud-Knoten

Der **Cloud**-Knoten ist ein generischer Standort beim Anbieter. Er hat ein **eigenes internes Netz hinter einem Gateway** und wird wie ein Router behandelt (Routing, NAT, VPN). So lässt sich die Anbindung üben, ohne einen echten Anbieter zu brauchen.

- **Anschluss 0** ist die öffentliche Seite (zum Internet, Tunnelendpunkt).
- **Anschluss 1–3** bilden das Cloud-interne Netz; dort hängen die Cloud-Dienste (z.B. ein Server).

## Die Anbindung

Der Tunnel ist ein ganz normales **[[ipsec-vpn|Site-to-Site-VPN]]**: Auf beiden Seiten trägt man denselben Tunnel gespiegelt ein (eigenes und entferntes Netz vertauscht, gleicher Schlüssel). Die eine Seite ist der On-Premises-Router der Firma, die andere das Cloud-Gateway.

| | Firmen-Router | Cloud-Gateway |
|---|---|---|
| Gegenstelle | öffentliche Adresse der Cloud | öffentliche Adresse der Firma |
| Eigenes Netz | 192.168.1.0/24 | 10.0.0.0/24 |
| Entferntes Netz | 10.0.0.0/24 | 192.168.1.0/24 |

Statt IPsec kann auch **[[wireguard|WireGuard]]** (Schlüsselpaare) den Tunnel bilden. Ohne Tunnel ist das Cloud-Netz aus dem Firmennetz nicht erreichbar, denn das Internet leitet private Adressen nicht weiter.

## In leyoNET

Cloud mit dem Internet verbinden, das interne Netz an einem weiteren Anschluss vergeben, dann auf beiden Seiten im Reiter **VPN** den Tunnel einrichten. Die Demo «Site-to-Cloud-VPN» zeigt es: Der Firmen-PC pingt den Server in der Cloud; die Pakete laufen verschlüsselt durch den Tunnel.
