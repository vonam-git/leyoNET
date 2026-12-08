---
titel: RIP and RIPng
kurz: Distance vector routing: routers tell their neighbours which networks they reach in how many hops – simple, but with limits.
stichworte: [RIP, RIPng, distance vector, hop count, metric, split horizon, poison reverse, count to infinity, triggered update, convergence]
---
## The idea

With the Routing Information Protocol every router regularly sends its whole table to its neighbours: “I reach network A in 1 hop, network B in 2.” A neighbour adds one and takes over the route if it is better than its own. The metric is **hops** (number of routers); 16 means unreachable. RIP therefore cannot handle more than 15 routers in a row.

## Classification

RIP is an **IGP** (Interior Gateway Protocol): it runs inside one autonomous system. By method it is a **distance vector protocol**. RIPng (RFC 2080) is the same for IPv6. Overview of all routing protocols: [[igp-egp]].

## Split horizon

A router does not report a route back to the neighbour it learned it from. Otherwise, after a failure, two routers could fool each other with a route that no longer exists, slowly counting the hops up to 16.

## Count to infinity

If a network disappears, two routers may report the old route back to each other and increase the metric by 1 with every exchange: 2, 3, 4 … Only at **16** is the network considered unreachable. This is called **count to infinity** (RFC 2453, Section 3.4.2). That is why 16 was chosen so small, and why there are remedies:

- **Split horizon** (see above): do not report a route back to where it came from.
- **Poison reverse**: report it back after all, but with metric 16 (“not via me”).
- **Triggered updates**: send changes immediately, not only after 30 seconds (RFC 2453, Section 3.4.4).

## Setting up

```
Router(config)# router rip
Router(config-router)# version 2
Router(config-router)# network 10.0.0.0/30
Router(config-router)# network 192.168.1.0/24
Router# show ip route
```

**RIPng** is the same for IPv6: updates to `ff02::9` over UDP 521, the source is the link-local address.

> In leyoNET the timers are shortened (update every 5 instead of 30 seconds) so nobody has to wait in class.
