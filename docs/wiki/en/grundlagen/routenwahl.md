---
titel: Route selection: prefix, distance and metric
kurz: Which route wins? Longest prefix, administrative distance and metric in the right order, with the metrics of RIP, OSPF and BGP.
stichworte: [metric, cost, administrative distance, AD, longest prefix match, longest match, hop count, route selection, path selection, floating static, convergence]
---
## Three questions, always in the same order

A router may know several routes to one destination: a static one, one from OSPF, a default route. It chooses **for every packet** like this:

1. **Longest prefix** (longest match): the most specific matching route wins, no matter where it came from. A /24 route beats a /16 route and the default route /0 (RFC 1812, Section 5.2.4.3).
2. **Administrative distance** (AD): only for prefixes of **equal length**. It says how much the router trusts a **source**. Smaller is better.
3. **Metric**: only for the same source. It says how **good the path** is. Smaller is better.

If several equally good routes remain, the router spreads the traffic over all of them ([[ecmp]], RFC 2992).

> Rule of thumb: **prefix before distance before metric.** The metric only compares routes of the same protocol; a RIP metric of 2 and OSPF costs of 20 cannot be compared.

## Administrative distance

The distance is **not a standard** but a vendor convention. leyoNET uses the common values:

| Source | Distance | Code in `show ip route` |
|---|---|---|
| directly connected | 0 | `C` |
| static | 1 | `S` |
| eBGP | 20 | `B` |
| OSPF | 110 | `O` |
| RIP | 120 | `R` |
| iBGP | 200 | `B` |
| unusable | 255 | (not installed) |

A static route with a **higher** distance (e.g. 200) becomes a **backup route** (floating static route): it only takes effect when the better route disappears. See [[statisches-routing]].

## Metric per protocol

| Protocol | Group | Metric | Meaning | Standard |
|---|---|---|---|---|
| static | not a protocol | 0 | no rating, the path is given | RFC 1812 |
| RIP, RIPng | IGP | hops | number of routers to the destination, 16 = unreachable | RFC 2453, Section 3.4 |
| OSPF | IGP | cost | sum of the costs of all outgoing interfaces along the path | RFC 2328, Section 16 |
| BGP | EGP | path attributes | local preference, AS path length, MED and more, in order | RFC 4271, Section 9.1 |

IGPs and EGPs pursue different goals, which is why they calculate so differently: the IGP finds the fastest path in its own network, the EGP the permitted path between organisations ([[igp-egp]]).

**RIP** only counts routers. A path over two fast fibre links is worse for RIP than one over a single slow link. That is why RIP is considered simple but imprecise.

**OSPF** calculates with costs per interface. Many vendors derive them from the bandwidth (reference bandwidth divided by bandwidth, e.g. 100 Mbit/s ÷ 10 Mbit/s = 10). In leyoNET every interface has a cost of **10**; `ip ospf cost <1–65535>` on the interface lets you prefer or avoid a path.

**BGP** does not choose by speed but by rules (policy) between organisations. With equal rules the shorter AS path wins.

## Example: reading show ip route

```text
Router# show ip route
S>* 0.0.0.0/0 [1/0] via 203.0.113.1, eth2
O>* 10.1.0.0/24 [110/20] via 10.0.12.2, eth1
C>* 10.0.12.0/30 is directly connected, eth1
R>* 172.16.5.0/24 [120/2] via 10.0.13.3, eth0
```

The square brackets contain **[distance/metric]**. `[110/20]` means: learned from OSPF, cost 20 (two interfaces of 10 each). `>*` marks the selected, active route.

A packet to 10.1.0.7 matches `10.1.0.0/24` and `0.0.0.0/0`. The /24 is more specific, so the OSPF route wins, even though the static default route has the smaller distance.

## Convergence

When a link fails, all routers must find a new best route. The time this takes is called **convergence**. OSPF detects the failure through missing hellos (dead interval) and recalculates at once. RIP waits for updates and in the worst case may count up to 16 (count to infinity, see [[rip]]). Static routes do not converge at all: only a backup route steps in, and only when the router's own interface fails.

## Try it in leyoNET

- Routing table: select a router, **Routing** on the right, or `show ip route` on the command line (IPv6: `show ipv6 route`).
- Build two paths with OSPF (exercise “Routing with OSPF”), then set `ip ospf cost 50` on one interface and watch the traffic take the other path (`tracert`).
- Backup route: enter the default route twice, the second with distance 200, then unplug the cable of the first.
