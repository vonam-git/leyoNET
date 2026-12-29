---
titel: DNS
kurz: Translating names into addresses: zones, records (A, AAAA, CNAME, MX, PTR …), forwarding, cache and nslookup.
stichworte: [name resolution, resolver, recursive, iterative, forwarder, A record, AAAA, CNAME, MX, PTR, TTL, nslookup, zone]
---
## What for

People remember `www.schule.example`, devices need `192.168.0.3`. The **Domain Name System** translates names into addresses. Every computer has a DNS server configured for this (static or via DHCP) and asks it before opening a connection.

## Records

| Type | maps | Example |
|---|---|---|
| A | name → IPv4 address | `web.schule.example A 192.168.0.3` |
| AAAA | name → IPv6 address | `web AAAA 2001:db8::3` |
| CNAME | alias → another name | `www CNAME web` |
| MX | domain → mail server (with preference) | `schule.example MX 10 mail` |
| NS | domain → responsible name server | |
| PTR | address → name (reverse lookup) | |
| TXT | free text | |

Every record has a **TTL**: a client may keep the answer in its cache for that long.

## How a query works

1. The browser wants `www.schule.example` and asks the DNS server (UDP, port 53).
2. The server finds `www` as a CNAME for `web` and the A record for it.
3. It answers **authoritatively** with the chain; the client remembers the result.
4. If the server does not know the zone, it **forwards** to another DNS server (e.g. the provider’s) and answers “non-authoritative”.

Example names end in `.example`, a domain that according to RFC 2606 is never assigned.

## Recursive and iterative

A PC asks its DNS server **recursively**: “Give me the finished answer.” The server (resolver) then continues **iteratively** itself: first a root server, which refers to the servers of the top-level domain, these refer to the responsible server of the domain, and only that one answers with the address (RFC 1034, Section 4.3.1). Every answer has a **TTL**; it may be cached for that long, and the next question is answered faster.

In leyoNET a DNS server can **forward** queries it cannot answer itself to another server (forwarder). That corresponds to the resolver that keeps asking on behalf of its clients.

A **router or internet box** can also be a pure **DNS forwarder (proxy)** without its own zone: in the “Addresses” tab set the “DNS forwarder” field (or `ip dns forwarder 203.0.113.53`). It passes queries sent to the router’s address on to the upstream and returns the answer. This lets the router serve as the DNS server handed out to clients by DHCP – like a home router pointing at the provider’s DNS.

## In leyoNET

A server becomes a DNS server under Advanced → Services and gets a zone.

```
C:\> nslookup www.schule.example
C:\> nslookup -type=MX schule.example
C:\> nslookup 192.168.0.3
C:\> ipconfig /displaydns
C:\> ipconfig /flushdns
```
