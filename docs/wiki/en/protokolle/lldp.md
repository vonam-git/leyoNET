---
titel: LLDP neighbours (IEEE 802.1AB)
kurz: Switches, routers, access points and end devices introduce themselves on each port (chassis, port, name, management address, capabilities) and build a neighbour table – the basis for an automatic network map.
stichworte: [LLDP, neighbour, topology, network map, chassis ID, port ID, management address, show lldp neighbors, lldp run, 802.1AB, 88CC, LLDP-MED]
---
## Why

Which device is on which port? Who is the neighbour at the other end of the cable? **LLDP** (Link Layer Discovery Protocol, IEEE 802.1AB) answers this without tracing every cable by hand. Every switch, router, access point and end device **introduces itself** on its ports at regular intervals; the far side records the message in a **neighbour table**.

## What is advertised

An LLDP message (LLDPDU) carries the key facts in individual **TLVs** (type-length-value):

| TLV | Content |
|---|---|
| Chassis ID | the device's base MAC |
| Port ID | the port it is sent on |
| Time To Live | how long the entry stays valid (120 s here) |
| System Name | the device's name |
| Management Address | management address (SVI or interface), if present |
| System Capabilities | capabilities: bridge (switch), router, station (end device), WLAN access point … |

The message **stays on the link**: destination MAC `01:80:C2:00:00:0E`, EtherType `0x88CC`. No switch forwards it – so every device sees only its **direct** neighbours.

## In leyoNET

- **Enable** (device **Operations** tab, or command line): `lldp run`. Disable with `no lldp run`.
- **Show:** `show lldp neighbors` lists, per port, the neighbour with system name, hold-time, capability and its port. The Operations tab shows the same table.
- Both ends of a link need LLDP so the two devices see each other in their tables.
- In the capture the filter `lldp` shows the messages (every 30 s).

The **Monitoring** service (SNMP manager, see [[snmp]]) assembles the neighbour tables into a **network map** and compares it with the drawn plan: a link that LLDP does not see (because a device has LLDP off) appears red as “update documentation”. That is how a monitoring gap stands out. Because end devices and access points take part too, the map covers the whole network.

## Scope

Related is **LLDP-MED** (ANSI/TIA-1057): with it the switch also advertises the **voice VLAN** on an access port, and an IP phone adopts it (see [[telefonie]]). Unlike [[snmp]], which **polls** values, LLDP **distributes** the facts on its own to the direct neighbours.

Simplified: the most important TLVs (not the full set of optional TLVs), one message per link.
