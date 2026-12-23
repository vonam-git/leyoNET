---
titel: Reverse proxy
kurz: A reverse proxy accepts HTTP requests on behalf of the servers and forwards each by hostname and path to the matching web server behind it.
stichworte: [reverse proxy, virtual host, host header, path, x-forwarded-for, layer 7, web server, HTTPS, TLS termination, TLS offloading]
---
## What for?

Often several websites should be reachable under **one** public address – `shop.schule.example` and `blog.schule.example` point via [[dns]] to the same machine. Or one website is split over several servers: `/shop` on one, the rest on another. A **reverse proxy** sits in front for this: it accepts the HTTP requests and decides from the content which server behind it answers them.

It is called «reverse» because – unlike an ordinary proxy in front of the clients – it sits in front of the **servers** and represents them to the outside.

## What it decides by

Each rule has a **host** (the value in the HTTP `Host` header), a **path prefix** and a **backend** (the web server behind it). Empty means «always matches». The **first matching** rule wins – so specific rules go on top, a general «catch-all» rule at the bottom.

| Host | Path | Backend | Effect |
|---|---|---|---|
| shop.schule.example | | 192.168.10.101 | everything for this name to the shop server |
| | /api | 192.168.10.102 | every call under /api to the API server |
| | | 192.168.10.103 | all the rest (catch-all) |

## What it does with the request

The reverse proxy opens a **second connection** to the backend server and forwards the request. Because the server would then see the proxy as the sender, the proxy sets the header **`X-Forwarded-For`** with the real client address – so the server knows who is really asking. It relays the response unchanged to the client. If no rule finds a backend it answers **404**; if the backend does not answer, **502 Bad Gateway**.

## Difference from the load balancer

In leyoNET the [[load-balancer|load balancer]] works on **layer 4**: it only sees the port and spreads the connections over identical servers without looking into the request. The reverse proxy works on **layer 7**: it reads host and path from the HTTP request and picks a – often different – backend from that. In practice both can be the same device; leyoNET separates them so the difference stays visible.

## HTTPS at the proxy: TLS termination

If the proxy gets a **server certificate** installed (from a [[zertifikate|CA]]), it also listens on **port 443**. A browser then builds the secure connection **to the proxy**: the proxy presents its certificate (like a web server), the browser checks chain, name and validity and the revocation via OCSP. The proxy **decrypts** the request and forwards it **in cleartext** (port 80) to the backend – with the header `X-Forwarded-Proto: https` so the server behind it knows the client came over HTTPS. This **TLS offloading** is the normal case: one central certificate at the proxy secures many servers behind it that need none of their own.

## In leyoNET

On a server under **Services → Reverse proxy**: switch it on and add rules (host, path, backend as name or address). On the network you point the names at the proxy via [[dns]]; the browser then opens e.g. `http://shop.schule.example/`. The proxy's console shows for each call which server it forwarded to. For **HTTPS** issue a certificate for the proxy's name on a CA and install it on the proxy – then it terminates TLS on port 443 (see [[zertifikate|certificates]]).
