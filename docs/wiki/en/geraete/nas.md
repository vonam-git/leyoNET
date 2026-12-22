---
titel: NAS
kurz: Network storage with 1–4 ports; the ports can be addressed separately (multihoming) or bundled into an LACP team.
---
## What for

A **NAS** (network attached storage) is a storage device with a network port. In leyoNET it behaves like a small server: it can offer a **web server** (web interface, file storage) and other services (Advanced → Services) and needs a static address.

## Several ports

A NAS has **1 to 4 ports** (set under Advanced → Ports). Several ports are common in practice for resilience or more throughput. There are two modes:

- **Addressed separately (multihoming):** Each port gets its own IP address, usually in different networks. The NAS is then reachable on each of these addresses. The additional addresses are under Advanced → Addresses.
- **Bundled (LACP team):** Several ports form a team with **one** shared address (link aggregation per [[lacp]]). The far end – a [[switch]] – needs a matching channel group.

## Static addresses

Like a [[server]], a NAS usually has **static addresses** so other devices find it reliably. A DHCP range must not contain these addresses, otherwise leyoNET marks a duplicate address with a red exclamation mark.
