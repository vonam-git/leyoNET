---
titel: Printer
kurz: Network printer as an end device: static address or via DHCP, reachable from other networks with a gateway.
---
## What for

A network printer sits on the network like a computer so that several workstations can print on it. For network documentation it is an ordinary end device: it gets a port on the [[switch]], an IP address and usually a default gateway so devices from other networks can reach it too.

## How to use it

1. Drag the printer from the shop (category **End devices**) onto the canvas and connect it to the switch.
2. Assign an IP address – static (sensible for a printer, so the address stays the same) or via [[dhcp]], ideally with a fixed reservation there.
3. Check with `ping` in the simulation whether it is reachable.

The printer runs no services of its own (no web or mail server). The point is to connect, address and cleanly [[dokumentieren|document]] it in the network plan.
