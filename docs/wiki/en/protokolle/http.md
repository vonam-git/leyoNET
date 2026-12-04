---
titel: HTTP
kurz: How the browser fetches a web page: URL, DNS, TCP connection, GET request, status code and response – byte by byte.
stichworte: [HTTP, HTTPS, TLS, SSL, certificate, status code, 404, GET, web server, browser, port 80, port 443]
---
## Fetching a page

The address `http://www.schule.example/stundenplan.html` consists of scheme (`http`), host name and path. The browser:

1. asks [[dns]] for the address of `www.schule.example`,
2. opens a [[tcp]] connection to port 80,
3. sends a **request**,
4. receives the **response** with status code and content and displays it.

```
GET /stundenplan.html HTTP/1.1
Host: www.schule.example

HTTP/1.1 200 OK
Content-Type: text/html; charset=utf-8
Content-Length: 412

<h1>Timetable</h1>…
```

![Browser fetches a page: DNS, TCP connection, HTTP](web)

## Status codes

| Code | Meaning |
|---|---|
| 200 OK | all fine |
| 301 / 302 | moved, the new address follows |
| 404 Not Found | the page does not exist |
| 500 | error on the server |

`Content-Length` counts **bytes**, not characters: a “ü” needs two bytes in UTF-8.

## HTTPS and TLS

**HTTPS** is HTTP inside a **TLS** connection (today TLS 1.3, RFC 8446), usually on port 443 (scheme `https`, RFC 9110, Section 4.2.2). TLS provides three things:

- **Confidentiality**: the content is encrypted; only addresses, ports and the server name remain visible.
- **Integrity**: changes on the way are noticed.
- **Authenticity**: the server identifies itself with a **certificate** signed by a certificate authority (CA). The browser checks whether name and signature match.

Before the first HTTP packet, browser and server negotiate methods and keys in the **handshake**. leyoNET does not simulate TLS: web pages run over HTTP so that every header and every content can be read in the packet list. That shows exactly why HTTPS is needed in a real network.

## In leyoNET

A server becomes a web server under Advanced → Services; the pages are your own HTML, also with small images. The browser on the desktop shows every step (DNS, TCP, GET, response) and the page; links in it trigger new simulated requests.

The start page of a new web server shows, on every request, the name and address of the web server and the address the request came from. This uses **Server Side Includes** as in the Apache web server: `<!--#echo var="SERVER_NAME" -->` (name), `SERVER_ADDR` (server address) and `REMOTE_ADDR` (client address). The server replaces them before sending the page, so the packet list already shows the value. With a [[load-balancer]] or NAT in between, `REMOTE_ADDR` shows its address instead of the PC's.

HTTPS with real encryption is not available.
