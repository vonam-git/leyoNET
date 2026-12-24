---
titel: NAT64 und DNS64
kurz: Reine IPv6-Geräte erreichen IPv4-Dienste: DNS64 bildet eine AAAA aus 64:ff9b::/96, NAT64 übersetzt die Pakete nach IPv4 und zurück.
reihenfolge: 79.5
schicht: 3 (Vermittlung) / 7 (DNS)
hilfe: [nat64]
demos: [nat64]
uebungen: []
normen: [RFC 6146, RFC 6147, RFC 6052]
protokolle: [NAT64; DNS64]
verwandt: [ipv6, dns, nat, dhcpv6-pd]
stichworte: [NAT64, DNS64, 64:ff9b, Übergang, Transition, IPv6-only, IPv4, Übersetzung, well-known prefix, Synthese, AAAA]
---
## Das Problem des Übergangs

Nicht alles spricht schon IPv6. Ein Gerät, das **nur IPv6** hat (IPv6-only), kann einen Server, den es **nur per IPv4** gibt, ohne Hilfe nicht erreichen. **NAT64** und **DNS64** lösen das zusammen – ein wichtiges Übergangsverfahren.

## DNS64: eine IPv6-Adresse erfinden

Ein IPv6-Gerät sucht die **AAAA** (IPv6-Adresse) eines Namens. Hat der Name nur eine **A** (IPv4), bildet der **DNS64**-fähige DNS-Server daraus eine künstliche AAAA: das **wohlbekannte Präfix** `64:ff9b::/96` (RFC 6052) mit der IPv4-Adresse in den letzten 32 Bit.

> `web.example` hat nur `A 203.0.113.9` → DNS64 antwortet `AAAA 64:ff9b::203.0.113.9`.

Das Gerät hält den Dienst nun für per IPv6 erreichbar und schickt dorthin.

## NAT64: übersetzen statt tunneln

Der **NAT64**-Router steht zwischen dem IPv6- und dem IPv4-Netz. Ein Paket an `64:ff9b::v4` übersetzt er zustandsbehaftet (RFC 6146):

| | IPv6-Seite (vom Client) | IPv4-Seite (zum Server) |
|---|---|---|
| **Ziel** | 64:ff9b::203.0.113.9 | 203.0.113.9 |
| **Quelle** | Client-IPv6 | **IPv4 des Routers** (eigener Port, wie PAT) |

Die Antwort kommt an die Router-Adresse zurück; anhand der gemerkten Zuordnung (Port/Kennung) übersetzt der Router sie wieder nach IPv6 und schickt sie an den Client. Unterstützt sind **TCP**, **UDP** und **ICMP-Echo**.

## In leyoNET

- **DNS64** am DNS-Server einschalten (Reiter «Dienste» → DNS).
- **NAT64** am Router einschalten (Reiter «NAT»). Der Router braucht eine IPv6-Seite (zu den Clients) und eine IPv4-Seite (zum Ziel).

Dann löst ein IPv6-Client einen Namen auf, bekommt eine `64:ff9b::`-Adresse und pingt bzw. erreicht den IPv4-Server. Der Mitschnitt zeigt auf der einen Seite IPv6, auf der anderen IPv4. Stark vereinfacht: keine Prüfsummen auf der Leitung, keine Fragmentierung.
