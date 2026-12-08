---
titel: IGP and EGP
kurz: Routing inside an autonomous system (IGP) and between autonomous systems (EGP) – with RIP, OSPF, IS-IS, EIGRP and BGP classified according to the standards.
---
## The internet is made of autonomous systems

The internet is not one network but tens of thousands of networks run by providers, universities, companies and data centres. Each of these networks that is operated under **one common routing policy** is called an **autonomous system** (AS) and has an **AS number**.

RFC 1930 (Best Current Practice) and RFC 4271 (BGP-4) quote the classic definition: an AS is a set of routers under **a single technical administration**, using an Interior Gateway Protocol and common metrics **inside**, and an Exterior Gateway Protocol **towards other ASes**. RFC 1930 adds that today what matters most is the common, clearly defined routing policy.

This gives the two big groups of routing protocols:

| | IGP – Interior Gateway Protocol | EGP – Exterior Gateway Protocol |
|---|---|---|
| Where | **inside** one AS | **between** autonomous systems |
| Goal | fastest path, quick failover | reachability according to each organisation's rules (policies) |
| Trust | all routers belong to the same organisation | neighbours are other organisations, only selected networks are announced |
| Metric | hops, cost based on bandwidth | attributes such as the AS path, plus own rules |
| Size | hundreds to a few thousand routes | the full internet routing table (more than a million prefixes) |
| Examples | RIP, RIPng, OSPFv2, OSPFv3, IS-IS, EIGRP | BGP-4 (the only EGP in use on the internet today) |

> Rule of thumb: **the IGP finds the best path, the EGP enforces the rules.** An IGP asks "how fast?", an EGP asks "via whom, and are we allowed to?".

## Classifying routing protocols

Routing protocols can be classified in two ways: **where** they work (IGP or EGP) and **how** they compute (algorithm).

| Protocol | Standard | Group | Method | Metric | in leyoNET |
|---|---|---|---|---|---|
| RIP v2 | RFC 2453 (Internet Standard) | IGP | distance vector | hops, at most 15 | yes, [[rip]] |
| RIPng | RFC 2080 | IGP (IPv6) | distance vector | hops, at most 15 | yes, [[rip]] |
| OSPFv2 | RFC 2328 (Internet Standard) | IGP | link state (Dijkstra) | cost | yes, [[ospf]] |
| OSPFv3 | RFC 5340 | IGP (IPv6) | link state (Dijkstra) | cost | yes, [[ospf]] |
| IS-IS | ISO/IEC 10589, for IP RFC 1195 | IGP | link state (Dijkstra) | cost | no |
| EIGRP | RFC 7868 (Informational, Cisco) | IGP | advanced distance vector (DUAL) | bandwidth and delay | no |
| EGP | RFC 904 (status "Historic") | EGP | reachability without comparing metrics | – | no |
| BGP-4 | RFC 4271, 4-byte AS RFC 6793 | EGP | path vector (AS path) | attributes and policies | yes, [[bgp]] |
| static routes | RFC 1812 (router requirements) | not a protocol | by hand | – | yes, [[statisches-routing]] |

The classification comes from the standards themselves: RFC 2328 explicitly calls OSPF an **Interior Gateway Protocol** that distributes routing information between routers of **a single** autonomous system. RFC 4271 describes BGP as an **inter-autonomous-system routing protocol**. RIP and RIPng are meant, according to RFC 2453 and RFC 2080, for networks of moderate size with at most 15 hops, i.e. for the inside of an AS.

**The three methods in short:**

- **Distance vector** (RIP): each router only knows direction and distance. It believes what its neighbours tell it ("network X in 2 hops"). Simple, but slow after failures ([[rip|count to infinity]]).
- **Link state** (OSPF, IS-IS): each router knows the whole map of its area and computes the shortest paths itself. Fast and exact, needs more memory and CPU.
- **Path vector** (BGP): each network is sent together with the list of autonomous systems it can be reached through. If a router finds its own AS number in it, it drops the route: this prevents loops between ASes.

## Why the name "EGP" appears twice

**EGP** means two things: the umbrella term for all protocols between autonomous systems, and the name of one specific, old protocol. The *Exterior Gateway Protocol* of 1984 (RFC 904) only knew reachability, had no loop-free path selection and assumed a tree-shaped internet core. BGP replaced it completely in the 1990s; the RFC index lists RFC 904 as "Historic" today. Anyone saying "EGP" today almost always means **the group**, and in practice that means **BGP**.

It is similar with **IGP**: not a protocol of its own but the group. Cisco's old *IGRP* (no standard) was replaced by EIGRP.

## eBGP and iBGP

BGP is an EGP but also appears **inside** an AS:

- **eBGP** (external): between routers of different ASes. This is the actual EGP job. Administrative distance 20.
- **iBGP** (internal): between routers of the **same** AS. It distributes routes learned from outside to the other border routers. iBGP is still **not an IGP**: it does not compute paths inside. For an iBGP neighbour to be reachable and for the next hop to be right, the AS also needs an IGP such as OSPF. Administrative distance 200.

leyoNET tells the two apart by the neighbour's AS number and does not pass iBGP routes on to other iBGP neighbours (RFC 4271, section 9.2), as the standard requires.

**Special case data centre:** large data centres often use BGP inside as well, each switch with its own private AS number (RFC 7938). The classification stays the same: BGP then connects many small ASes. The demo "Data centre: leaf-spine with BGP and VXLAN" shows this.

## IGP and EGP together

A typical company site with two providers:

```text
  AS 64500 (Provider A)      AS 64501 (Provider B)
          \  eBGP                  / eBGP
           \                      /
        [Border router R1] --iBGP-- [Border router R2]   AS 64510 (company)
               \       OSPF (IGP)       /
                [Core switch]   [Core switch]
                     |               |
                 Office LAN      Server LAN
```

- Inside, **OSPF** computes the paths between core switches and border routers.
- Towards the outside, R1 and R2 announce only the company's public prefix via **eBGP**.
- Often the border routers inject only a **default route** into the IGP instead of the full internet table (in leyoNET: `default-information originate` for OSPF and RIP).
- Passing routes from one protocol to another is called **redistribution** (`redistribute ospf` under `router bgp`). Careful: redistributing the full BGP table into the IGP overloads the internal routers.

> Does every company need its own AS? No. RFC 1930 states: a network connected to only **one** provider (single-homed) does not need its own AS. It is part of its provider's AS and gets by with a static default route. An own AS only pays off with several providers and an own routing policy (multi-homed).

## AS numbers

| Range | Meaning | Standard |
|---|---|---|
| 1–64495 | public AS numbers (16 bit), assigned through IANA and the regional registries, in Europe the RIPE NCC | RFC 1930 |
| 64496–64511 | for documentation and examples | RFC 5398 |
| 64512–65534 | **private**, like RFC 1918 for addresses | RFC 6996 |
| 65536–65551 | for documentation (32 bit) | RFC 5398 |
| up to 4294967295 | 4-byte AS numbers | RFC 6793 |
| 4200000000–4294967294 | private (32 bit) | RFC 6996 |

The demos and exercises in leyoNET use private numbers (65000 to 65003); leyoNET DC uses a number from the documentation range for the provider (AS 64500).

## Try it

1. Open the **RIP** demo and the **OSPF** demo: two IGPs on the canvas. Their routes appear in the routing table with **R** and **O**.
2. Open the **BGP** demo: three autonomous systems. In the capture (filter `bgp`) the AS path grows by one number in every UPDATE; routes from BGP appear with **B** in the table.
3. Solve the exercise "Two autonomous systems with BGP" and then think: what would you have to change so that each AS routes internally with OSPF?
