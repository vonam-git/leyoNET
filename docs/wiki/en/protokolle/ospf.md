---
titel: OSPF
kurz: Link-state routing: neighbours via hello, a database of all links, shortest paths by Dijkstra – for IPv4 (OSPFv2) and IPv6 (OSPFv3).
stichworte: [OSPF, OSPFv3, link state, cost, metric, hello, dead interval, area, backbone, neighbour, LSA, router ID, Dijkstra, SPF, convergence]
---
## The idea

With OSPF (Open Shortest Path First) every router knows the whole map of its **area**: which routers exist and which links with which **costs**. From this each computes the shortest paths itself with the **Dijkstra algorithm**. If a line fails, the change spreads immediately and everyone recomputes.

## Classification

OSPF is an **IGP** (Interior Gateway Protocol); RFC 2328 calls it exactly that: it distributes routes between the routers of **one** autonomous system. By method it is a **link-state protocol**, like IS-IS (ISO/IEC 10589). Overview of all routing protocols: [[igp-egp]].

## Sequence

1. **Hello:** routers regularly send hello packets to `224.0.0.5`. Whoever answers and has the same values (area, network, intervals) becomes a **neighbour**.
2. **Database exchange:** neighbours exchange descriptions (DBD), request missing entries (LSR) and send them (LSU), acknowledged with LSAck.
3. **SPF calculation:** every router computes its routes from the database; they appear with “O” in the table.

The **router ID** is the highest loopback address, otherwise the highest interface address. The cost of an interface can be set; the path with the smallest sum wins.

![OSPF in the simulation: hello packets and exchange of routes](ospf)

## Setting up

```
Router(config)# router ospf
Router(config-router)# network 10.0.0.0/24 area 0
Router(config-router)# network 192.168.1.0/24 area 0
Router# show ip ospf neighbor
Router# show ip route
```

**OSPFv3** does the same for IPv6: neighbours via link-local addresses, configuration per interface instead of with `network`.

## Cost, hello and dead

**Cost** is the metric of OSPF: every outgoing interface has a value, the cost of a path is the sum (RFC 2328, Section 16). In leyoNET every interface has a cost of 10; `ip ospf cost <1–65535>` changes it to prefer or avoid a path. `show ip route` shows it as the second number, e.g. `[110/20]`. More on selection: [[routenwahl]].

**Hello and dead**: neighbours regularly send each other hellos to `224.0.0.5` (IPv6: `ff02::5`). If they stay away for the **dead interval** (usually four times the hello interval), the neighbour counts as lost and all routers recalculate. Only routers with the same area, the same network and the same timers become neighbours; `show ip ospf neighbor` shows whether it worked (state `Full`).

**Areas** split large networks into parts; all of them attach to the **backbone area 0**. For teaching, a single area 0 is usually enough.

## OSPF or RIP?

OSPF converges faster, computes with costs instead of hops and scales better. [[rip]] is easier to understand and sufficient for small networks.
