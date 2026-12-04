---
titel: Collision and broadcast domain, duplex
kurz: Who hears whom? Collision domain and broadcast domain, hub, switch and router compared, CSMA/CD, half and full duplex and autonegotiation.
stichworte: [collision domain, broadcast domain, CSMA/CD, CSMA/CA, half duplex, full duplex, duplex, autonegotiation, duplex mismatch, hub, unicast, multicast, broadcast, segmentation]
---
## Two questions for every network

- **Collision domain:** Which devices share **one medium**, so that two simultaneous transmissions interfere?
- **Broadcast domain:** Which devices does a **broadcast** reach (e.g. an ARP request to `ff:ff:ff:ff:ff:ff`)?

The answer depends on the devices in between:

| Device | Layer | Collision domain | Broadcast domain |
|---|---|---|---|
| Hub (repeater) | 1 | one for all ports | one |
| Switch | 2 | **one per port** | one per VLAN |
| Router | 3 | one per interface | **one per interface** |

> Rule of thumb: **switches separate collisions, routers separate broadcasts.** VLANs additionally split one switch into several broadcast domains ([[vlan]], IEEE 802.1Q).

## Counting example

Two switches with four PCs each, connected through a router:

- **Collision domains:** 8 PC ports + 2 links switch–router = **10**
- **Broadcast domains:** one per router interface = **2**

If one switch is replaced by a hub with four PCs, that part, including its link to the router, becomes **one** collision domain: 4 PC ports and 1 link at the remaining switch plus 1 for the hub gives **6**.

## CSMA/CD: rules for a shared medium

In early Ethernet (coaxial cable, later hubs) everyone shared one cable. The rule for this is called **CSMA/CD** (Carrier Sense Multiple Access with Collision Detection, IEEE 802.3, Clause 4):

1. **Listen** (carrier sense): is the line free?
2. **Send** when it is free.
3. **Detect a collision**: if someone else sends at the same time, both stop and send a jam signal.
4. **Wait a random time** (backoff) and start again.

Today a switch connects every device through its own link in **full duplex**: there are no more collisions, CSMA/CD is switched off. Wi-Fi, by contrast, still has a shared medium (the radio cell); there **CSMA/CA** (collision avoidance) applies according to IEEE 802.11, because a radio cannot listen while it transmits.

## Half and full duplex

| Mode | Meaning | Where |
|---|---|---|
| Half duplex | send or receive in turn | hub, early Ethernet, Wi-Fi |
| Full duplex | send **and** receive at the same time | switch port, router interface, fibre |

With full duplex the usable data rate doubles in total: 1 Gbit/s out **and** 1 Gbit/s back.

## Autonegotiation

When plugged in, two Ethernet ports on copper negotiate which **speed** and which **duplex** both support and choose the best (IEEE 802.3, Clause 28; mandatory for 1000BASE-T). Classic mistake: one side is fixed at 100 Mbit/s full duplex, the other negotiates and falls back to **half duplex**. The network works, but slowly and with many errors (**duplex mismatch**). Fix: both sides on “auto” or both fixed to the same values.

## Unicast, multicast, broadcast

| Type | Destination | Example (MAC) |
|---|---|---|
| Unicast | exactly one device | `02:00:00:00:01:00` |
| Multicast | a group | `01:00:5e:00:00:05` (OSPF), `33:33:00:00:00:01` (IPv6 all nodes) |
| Broadcast | everyone in the broadcast domain | `ff:ff:ff:ff:ff:ff` (ARP, RFC 826) |

A switch sends broadcasts and unknown destinations to all ports of the same VLAN (flooding). IPv6 no longer has broadcast and uses multicast instead (see [[ndp]]).

## In leyoNET

- **See the broadcast domain:** start a ping to a new destination. The ARP request appears as a dot on all cables of the VLAN, the reply only on the way back.
- leyoNET does not simulate **collisions**: all cable connections run in full duplex, as in today's networks. Instead, a **loop** without spanning tree shows how broadcasts multiply endlessly (demo “broadcast storm”, see [[stp]]).
- With **VLANs** ([[vlan]]) one switch becomes several broadcast domains; only a router or layer 3 switch connects them.
