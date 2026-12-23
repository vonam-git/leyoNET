---
titel: Reverse Proxy
kurz: Ein Reverse Proxy nimmt HTTP-Anfragen stellvertretend an und leitet jede nach Hostname und Pfad an den passenden Webserver dahinter weiter.
reihenfolge: 26.3
schicht: 7 (Anwendung)
hilfe: [reverseproxy]
demos: [reverseProxy, https-proxy]
uebungen: [reverse-proxy, https-proxy]
normen: [RFC 9110, RFC 9112, RFC 8446]
protokolle: [Reverse Proxy]
verwandt: [load-balancer, http, dns, server, zertifikate]
stichworte: [Reverse Proxy, Virtualhost, Host-Kopf, Pfad, X-Forwarded-For, Schicht 7, Webserver, HTTPS, TLS-Terminierung, TLS-Offloading]
---
## Wozu?

Oft sollen mehrere Websites unter **einer** öffentlichen Adresse erreichbar sein – `shop.schule.example` und `blog.schule.example` zeigen per [[dns]] auf denselben Rechner. Oder eine Website verteilt sich auf mehrere Server: `/shop` auf den einen, der Rest auf den anderen. Dafür steht ein **Reverse Proxy** vorne: Er nimmt die HTTP-Anfragen an und entscheidet anhand des Inhalts, welcher Server dahinter sie beantwortet.

«Reverse» heisst er, weil er – anders als ein gewöhnlicher Proxy vor den Clients – vor den **Servern** steht und diese nach aussen vertritt.

## Wonach er entscheidet

Jede Regel hat einen **Host** (der Wert im HTTP-Kopf `Host`), ein **Pfad-Präfix** und ein **Ziel** (den Webserver dahinter). Leer heisst «passt immer». Die **erste passende** Regel gewinnt – darum stehen genaue Regeln oben, eine allgemeine «Catch-all»-Regel unten.

| Host | Pfad | Ziel | Wirkung |
|---|---|---|---|
| shop.schule.example | | 192.168.10.101 | alles für diesen Namen zum Shop-Server |
| | /api | 192.168.10.102 | jeder Aufruf unter /api zum API-Server |
| | | 192.168.10.103 | alles Übrige (Catch-all) |

## Was er mit der Anfrage macht

Der Reverse Proxy baut eine **zweite Verbindung** zum Ziel-Server auf und reicht die Anfrage weiter. Weil der Server damit als Absender den Proxy sähe, setzt der Proxy den Kopf **`X-Forwarded-For`** mit der echten Client-Adresse – so weiss der Server, wer wirklich fragt. Die Antwort reicht er unverändert an den Client zurück. Findet keine Regel ein Ziel, antwortet er mit **404**; antwortet das Ziel nicht, mit **502 Bad Gateway**.

## Unterschied zum Load Balancer

Der [[load-balancer|Load Balancer]] arbeitet in leyoNET auf **Schicht 4**: Er sieht nur den Port und verteilt die Verbindungen auf gleiche Server, ohne in die Anfrage zu schauen. Der Reverse Proxy arbeitet auf **Schicht 7**: Er liest Host und Pfad aus der HTTP-Anfrage und wählt danach ein – oft unterschiedliches – Ziel. In der Praxis können beide dasselbe Gerät sein; leyoNET trennt sie, damit der Unterschied sichtbar bleibt.

## HTTPS am Proxy: TLS-Terminierung

Bekommt der Proxy ein **Server-Zertifikat** installiert (von einer [[zertifikate|CA]]), hört er zusätzlich auf **Port 443**. Ein Browser baut dann die gesicherte Verbindung **zum Proxy** auf: Der Proxy zeigt sein Zertifikat vor (wie ein Webserver), der Browser prüft Kette, Name und Gültigkeit und per OCSP den Widerruf. Der Proxy **entschlüsselt** die Anfrage und reicht sie **im Klartext** (Port 80) an das Backend weiter – mit dem Kopf `X-Forwarded-Proto: https`, damit der Server dahinter weiss, dass der Client über HTTPS kam. Dieses **TLS-Offloading** ist der Normalfall: Ein zentrales Zertifikat am Proxy sichert viele Server dahinter, die selbst keines brauchen.

## In leyoNET

Auf einem Server unter **Dienste → Reverse Proxy**: einschalten und Regeln anlegen (Host, Pfad, Ziel als Name oder Adresse). Im Netz zeigt man die Namen per [[dns]] auf den Proxy; der Browser ruft z.B. `http://shop.schule.example/` auf. Die Konsole des Proxys zeigt je Aufruf, an welchen Server er weitergeleitet hat. Für **HTTPS** stellt man auf einer CA ein Zertifikat für den Proxy-Namen aus und installiert es auf dem Proxy – dann terminiert er TLS auf Port 443 (siehe [[zertifikate|Zertifikate]]).
