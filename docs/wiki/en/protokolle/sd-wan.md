---
titel: SD-WAN
kurz: Policy-based path selection over several internet links: a traffic class preferably over a specific line, with load sharing and failover.
stichworte: [SD-WAN, software-defined WAN, uplink, path selection, policy, ECMP, failover, load sharing, branch office]
---
## Why

A branch office often has **several internet links** (uplinks) – for example a fast and a cheap line. **SD-WAN** (software-defined WAN) uses both cleverly: it spreads the traffic, fails over on an outage, and steers important traffic classes over the right line.

## What routing already gives you

If you add a **default route** (0.0.0.0/0 via the respective provider) per uplink, the usual behaviour appears by itself:

- **Load sharing (ECMP):** equal default routes are split per [[ecmp|flow]] (RFC 2992).
- **Failover:** if a line fails, its route disappears from the table – traffic goes over the other.

## What SD-WAN adds: steering

With **policies** you steer a specific traffic class over a **preferred** line. Each policy matches by **protocol**, **destination port** and/or **DSCP** and names the preferred uplinks in order.

> Telephony (UDP) → fast line; the rest → cheap line.

The first preferred uplink that is up is taken; if none is up or no policy matches, the normal path selection applies (ECMP with failover).

## In leyoNET

Router → «Routing» tab → «SD-WAN». First add a default route per uplink, then add policies (choose protocol/port, tick the preferred interfaces; the number shows the order). SD-WAN only affects **forwarded** traffic and only for destinations over a default route. The «SD-WAN» demo shows web traffic going over one line and the rest over the other.
