---
titel: ICMP, ping and traceroute
kurz: Echo request and reply, “destination unreachable” and “TTL expired”: how ping and traceroute work.
stichworte: [ICMP, ICMPv6, ping, echo request, echo reply, traceroute, tracert, TTL, hop limit, time exceeded, destination unreachable, MTU, path MTU, packet too big, fragmentation, DF bit]
---
## Messages

ICMP (Internet Control Message Protocol) carries control and error messages in IP packets (protocol 1). The most important ones:

| Type | Name | when |
|---|---|---|
| 8 / 0 | echo request / reply | `ping` |
| 3 | destination unreachable | no route to the network, host unreachable, port closed |
| 11 | time exceeded | the TTL dropped to 0 on the way |

## The ICMP header

ICMP sits directly in the IP packet (protocol 1). The first 4 bytes are the same for all messages; what follows depends on the type. For ping it is identifier and sequence number.

{{format icmp}}

## Ping

`ping 192.168.2.10` sends four echo requests. Every reply shows the time and the TTL of the reply packet; from the TTL you can estimate how many routers lie in between. “Request timed out” means: no reply, but no error message either, often a missing return path.

The options are named as on Windows (and `-c` as on Linux):

| Option | Effect |
|---|---|
| `-t` | continuous ping until Ctrl+C; you see live when a connection drops and comes back |
| `-n 10` or `-c 10` | ten instead of four requests |
| `-i 1` | choose the TTL of the request yourself (1 to 255) |

## What happens at TTL 0?

Every router decreases the TTL by 1 **before** it forwards. If it becomes 0, the router drops the packet and sends “TTL expired” (type 11) to the sender. So a packet with TTL 0 never travels over a link. Try it with a target behind two routers: `ping -i 1` is answered by the first router, `ping -i 2` by the second, `ping -i 3` arrives.

## Traceroute

`tracert` (Windows) uses the TTL cleverly: the first packet has TTL 1 and is already dropped by the first router, which sends back “TTL expired”. The second has TTL 2, and so on. This way every router on the path reports.

```
C:\> tracert 192.168.3.10
  1  192.168.1.1
  2  10.0.0.2
  3  192.168.3.10
```

For IPv6 there is ICMPv6 with the same tasks plus neighbor discovery ([[ipv6]]).

## MTU and path MTU discovery

Every link has an **MTU** (maximum transmission unit), 1500 bytes for the IP packet on Ethernet. If a packet is larger than the MTU of the next link, there are two ways:

- **IPv4** may **fragment** on the way, unless the **DF** bit (don't fragment) is set. Then the router drops the packet and reports *destination unreachable, fragmentation needed* with the right MTU back (RFC 1191).
- **IPv6** **never** fragments on the way. The router reports **packet too big** (ICMPv6 type 2, RFC 4443), and the sender makes its packets smaller (path MTU discovery, RFC 8201). Every IPv6 link must carry at least **1280 bytes** (RFC 8200, Section 5).

If a firewall blocks these ICMP messages, large packets simply get stuck while small ones (like a ping) get through: a hard-to-find fault. That is why ICMP should never be blocked across the board.
