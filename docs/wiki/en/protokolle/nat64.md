---
titel: NAT64 and DNS64
kurz: IPv6-only devices reach IPv4 services: DNS64 forms an AAAA from 64:ff9b::/96, NAT64 translates the packets to IPv4 and back.
stichworte: [NAT64, DNS64, 64:ff9b, transition, IPv6-only, IPv4, translation, well-known prefix, synthesis, AAAA]
---
## The transition problem

Not everything speaks IPv6 yet. A device that only has **IPv6** (IPv6-only) cannot reach a server that only exists over **IPv4** without help. **NAT64** and **DNS64** solve this together – an important transition mechanism.

## DNS64: invent an IPv6 address

An IPv6 device looks up the **AAAA** (IPv6 address) of a name. If the name only has an **A** (IPv4), the **DNS64**-capable DNS server forms a synthetic AAAA from it: the **well-known prefix** `64:ff9b::/96` (RFC 6052) with the IPv4 address in the last 32 bits.

> `web.example` only has `A 203.0.113.9` → DNS64 answers `AAAA 64:ff9b::203.0.113.9`.

The device now believes the service is reachable over IPv6 and sends there.

## NAT64: translate instead of tunnel

The **NAT64** router sits between the IPv6 and the IPv4 network. It translates a packet to `64:ff9b::v4` statefully (RFC 6146):

| | IPv6 side (from the client) | IPv4 side (to the server) |
|---|---|---|
| **Destination** | 64:ff9b::203.0.113.9 | 203.0.113.9 |
| **Source** | client IPv6 | **router's IPv4** (own port, like PAT) |

The reply comes back to the router address; using the remembered mapping (port/id) the router translates it back to IPv6 and sends it to the client. **TCP**, **UDP** and **ICMP echo** are supported.

## In leyoNET

- Enable **DNS64** on the DNS server («Services» → DNS).
- Enable **NAT64** on the router («NAT» tab). The router needs an IPv6 side (towards the clients) and an IPv4 side (towards the target).

Then an IPv6 client resolves a name, gets a `64:ff9b::` address and pings or reaches the IPv4 server. The capture shows IPv6 on one side and IPv4 on the other. Greatly simplified: no on-the-wire checksums, no fragmentation.
