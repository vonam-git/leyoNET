---
titel: Static routing
kurz: Entering routes by hand: destination network, mask and next hop, default route, outbound and return path and the most common mistakes.
stichworte: [metric, administrative distance, default route, floating static route, backup route, next hop, return route, ip route]
---
## A route

A static route tells the router: “You reach network X via neighbour Y.”

```
Router(config)# ip route 192.168.2.0/24 10.0.0.2
Router(config)# ip route 0.0.0.0/0 203.0.113.1
Router# show ip route
```

The second line is the **default route**: everything for which there is no more specific route, usually towards the internet. The next hop must lie in a directly connected network.

**The order does not matter.** If several routes match a destination, the most specific one wins, i.e. the one with the longest prefix (longest match, RFC 1812). For 192.168.2.7 the /24 route applies even if the /0 default route was entered first. Only with equal prefix length does the administrative distance decide. So the default route does not have to be “at the end”; leyoNET still shows the table sorted by prefix like `show ip route`, with the default route at the bottom. The same applies to IPv6 (default route `::/0`). Static routes can be edited with ✎.

## Classification

Static routes are **not a routing protocol** and belong neither to the IGPs nor to the EGPs: routers exchange nothing with each other. Yet they often connect the two worlds: a company network with only one provider does not need its own autonomous system and gets by with a static default route (RFC 1930). More: [[igp-egp]].

## Example with two routers

```text
192.168.1.0/24 — R1 — 10.0.0.0/30 — R2 — 192.168.2.0/24
               .1  .1             .2  .1
```

| Router | Route |
|---|---|
| R1 | 192.168.2.0/24 via 10.0.0.2 |
| R2 | 192.168.1.0/24 via 10.0.0.1 |

Both routes are needed: R1 for the outbound path, R2 for the **return path** of the reply.

## Pros and cons

Static routes are clear, secure and need no computing power. But they hardly react to failures (only a **backup route** steps in, see below), and in large networks every change must be repeated on many routers. There dynamic protocols such as [[ospf]] take over. Companies often have both: OSPF inside, a static default route to the provider.

> Troubleshooting with `tracert`: where does the list stop? The last router that answers does not know the next step.

## Backup route (floating static route)

Every route has an **administrative distance**, static routes normally 1. If you enter the same destination a second time with a larger distance (e.g. 200, on the command line `ip route 0.0.0.0/0 10.0.1.2 200`), the second one is only used when the first disappears: if its interface has no link any more, the router removes it from the table (RFC 1812). The routing table shows `[distance/metric]` for every route.

## Distance and metric in the table

`show ip route` shows `[distance/metric]` for every route, for static routes usually `[1/0]`: distance 1, metric 0. The **metric** hardly matters for static routes, because the path is fixed. The **distance**, on the other hand, decides whether a static route wins against an OSPF or RIP route to the same network (static 1 beats OSPF 110). Important: both only count when the prefix length is equal. The whole order is explained in [[routenwahl]].
