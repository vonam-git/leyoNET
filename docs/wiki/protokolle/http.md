---
titel: HTTP
kurz: Wie der Browser eine Webseite holt: URL, DNS, TCP-Verbindung, GET-Anfrage, Statuscode und Antwort – Byte für Byte.
reihenfolge: 25
schicht: 7 (Anwendung, über TCP 80)
hilfe: [web]
demos: [web]
uebungen: [web-dns, static-nat-dmz, port-forward]
normen: [RFC 9112, RFC 3986, RFC 9110, RFC 9846]
protokolle: [HTTP/1.1]
verwandt: [tcp, dns, nat]
stichworte: [HTTP, HTTPS, TLS, SSL, Zertifikat, Statuscode, 404, GET, Webserver, Browser, Port 80, Port 443]
---
## Eine Seite abrufen

Die Adresse `http://www.schule.example/stundenplan.html` besteht aus Schema (`http`), Rechnername und Pfad. Der Browser:

1. fragt per [[dns]] nach der Adresse von `www.schule.example`,
2. baut eine [[tcp]]-Verbindung zu Port 80 auf,
3. schickt eine **Anfrage**,
4. erhält die **Antwort** mit Statuscode und Inhalt und zeigt sie an.

```
GET /stundenplan.html HTTP/1.1
Host: www.schule.example

HTTP/1.1 200 OK
Content-Type: text/html; charset=utf-8
Content-Length: 412

<h1>Stundenplan</h1>…
```

![Browser ruft eine Seite ab: DNS, TCP-Verbindung, HTTP](web)

## Statuscodes

| Code | Bedeutung |
|---|---|
| 200 OK | alles in Ordnung |
| 301 / 302 | umgezogen, neue Adresse folgt |
| 404 Not Found | Seite gibt es nicht |
| 500 | Fehler auf dem Server |

`Content-Length` zählt **Bytes**, nicht Zeichen: Ein «ü» braucht in UTF-8 zwei Byte.

## HTTPS und TLS

**HTTPS** ist HTTP in einer **TLS**-Verbindung (heute TLS 1.3, RFC 9846), meist auf Port 443 (Schema `https`, RFC 9110, Abschnitt 4.2.2). TLS sorgt für drei Dinge:

- **Vertraulichkeit**: Der Inhalt ist verschlüsselt; mitlesen kann man nur noch Adressen, Ports und den Servernamen.
- **Integrität**: Veränderungen unterwegs fallen auf.
- **Authentizität**: Der Server weist sich mit einem **Zertifikat** aus, das eine Zertifizierungsstelle (CA) unterschrieben hat. Der Browser prüft, ob Name und Unterschrift passen.

Vor dem ersten HTTP-Paket handeln Browser und Server im **Handshake** Verfahren und Schlüssel aus. leyoNET simuliert TLS nicht: Webseiten laufen über HTTP, damit man jeden Kopf und Inhalt in der Paketliste lesen kann. Genau das zeigt, warum man im echten Netz HTTPS braucht.

## In leyoNET

Ein Server wird unter Erweitert → Dienste zum Webserver; die Seiten sind eigenes HTML, auch mit kleinen Bildern. Der Browser im Desktop zeigt jeden Schritt (DNS, TCP, GET, Antwort) und die Seite; Links darin lösen neue simulierte Abrufe aus.

Die Startseite eines neuen Webservers zeigt bei jedem Abruf den Namen und die Adresse des Webservers und die Adresse, von der der Zugriff kam. Dahinter stecken **Server Side Includes** wie beim Webserver Apache: `<!--#echo var="SERVER_NAME" -->` (Name), `SERVER_ADDR` (Adresse des Servers) und `REMOTE_ADDR` (Adresse des Clients). Der Server ersetzt sie, bevor er die Seite schickt; in der Paketliste steht darum schon der Wert. Steht ein [[load-balancer]] oder NAT dazwischen, zeigt `REMOTE_ADDR` dessen Adresse statt die des PCs.

HTTPS mit echter Verschlüsselung gibt es nicht.
