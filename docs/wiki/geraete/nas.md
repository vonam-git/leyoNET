---
titel: NAS
kurz: Netzwerkspeicher mit 1–4 Anschlüssen; die Anschlüsse lassen sich einzeln adressieren (Multihoming) oder zu einem LACP-Team bündeln.
symbol: nas
reihenfolge: 3
schicht: 7 (Dienste)
hilfe: [device.nas, scopes]
verwandt: [http, lacp, server]
---
## Wozu

Ein **NAS** (Network Attached Storage) ist ein Speichergerät mit Netzwerkanschluss. In leyoNET verhält es sich wie ein kleiner Server: Es kann einen **Webserver** (Weboberfläche, Dateiablage) und weitere Dienste anbieten (Erweitert → Dienste) und braucht eine feste Adresse.

## Mehrere Anschlüsse

Ein NAS hat **1 bis 4 Anschlüsse** (unter Erweitert → Anschlüsse einstellbar). Mehrere Anschlüsse sind in der Praxis üblich, um Ausfallsicherheit oder mehr Durchsatz zu erreichen. Es gibt zwei Betriebsarten:

- **Einzeln adressiert (Multihoming):** Jeder Anschluss bekommt eine eigene IP-Adresse, meist in verschiedenen Netzen. Das NAS ist dann über jede dieser Adressen erreichbar. Die zusätzlichen Adressen stehen unter Erweitert → Adressen.
- **Gebündelt (LACP-Team):** Mehrere Anschlüsse bilden ein Team mit **einer** gemeinsamen Adresse (Link Aggregation nach [[lacp]]). Die Gegenseite – ein [[switch]] – braucht eine passende channel-group.

## Feste Adressen

Wie ein [[server]] hat ein NAS in der Regel **feste Adressen**, damit andere Geräte es zuverlässig finden. Ein DHCP-Bereich darf diese Adressen nicht enthalten, sonst markiert leyoNET eine doppelte Adresse mit einem roten Ausrufezeichen.
