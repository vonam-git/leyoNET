---
titel: Troubleshooting: method and tools
kurz: Systematic instead of guessing: bottom-up through the layers, the most important commands on PC and router, and typical symptoms with their cause.
stichworte: [troubleshooting, diagnosis, ping, tracert, traceroute, ipconfig, nslookup, arp -a, netstat, show ip route, show ip interface brief, bottom-up, top-down, divide and conquer, symptom, fault, no connection]
---
## Work systematically

Guessing costs time. A proven approach is to work through the [[osi-modell]] **from the bottom up**: a layer can only work if the one below it works.

| Layer | Question | Tool |
|---|---|---|
| 1 Physical | Is the cable plugged in, is the port active? | link LED, `show ip interface brief`, `show interfaces status` |
| 2 Data link | Right VLAN, does the switch learn the MAC? | `show vlan brief`, `show mac address-table`, `arp -a` |
| 3 Network | Are address, mask and gateway correct? Is there a route there **and** back? | `ipconfig`, `ping`, `tracert`, `show ip route` |
| 4 Transport | Is the port open, does the firewall let it through? | `netstat`, `nmap`, `show firewall`, `show access-lists` |
| 7 Application | Is the service running, is the name right? | `nslookup`, browser, packet list |

Two more strategies: **top-down** (start from the user's symptom, e.g. “the web page does not load”) and **splitting** (divide and conquer: test the middle of the path with `ping` and so rule out half of it). The only important thing is to change **one thing at a time** and to test again after each change.

## The tools on the PC

| Command | Shows | Watch out for |
|---|---|---|
| `ipconfig` (`/all`) | address, mask, gateway, DNS | `169.254.x.x` means: no DHCP server reached (see [[adressbereiche]]) |
| `ping <destination>` | reachability with ICMP echo (RFC 792, RFC 4443) | “request timed out” only means: no reply. Whether the way there or back is missing only the packet list shows |
| `tracert <destination>` | every router on the path | where the list stops, knowledge ends: the next router does not know the way or the reply does not come back |
| `arp -a` | ARP cache (IP to MAC) | if the gateway is missing, layer 2 is already broken |
| `nslookup <name>` | name resolution via DNS | if `ping 192.0.2.10` works but `ping www.firma.example` does not, DNS is the problem |
| `netstat` | open connections and ports | is the service listening at all? |

## The tools on router and switch

- `show ip interface brief`: addresses and state of all interfaces (`up/up` is good, `down` means cable or `shutdown`).
- `show ip route`: is there a route to the destination? Which one wins (see [[routenwahl]])?
- `show ip ospf neighbor`, `show ip protocols`: are the routers talking to each other?
- `show vlan brief`, `show interfaces trunk`: is the port in the right VLAN, does the VLAN run over the trunk?
- `show running-config`: the whole configuration at a glance, good for comparing.
- `show logging`: messages from the device (e.g. port security, OSPF neighbour lost).

## Typical symptoms

| Symptom | Common cause |
|---|---|
| Ping within the own network works, into the other network not | gateway missing or wrong; router interface without address |
| Ping reaches the router, but not beyond | route missing, often the **return route** on the other router ([[statisches-routing]]) |
| Two PCs in the same network cannot reach each other | different VLANs, wrong mask, duplicate IP address |
| Ping by address works, by name not | DNS server entered wrongly or record missing |
| Ping works, web page does not | service not running, firewall blocks port 80/443, wrong port forwarding |
| Only reachable sometimes | duplicate IP or MAC address, loop without spanning tree |
| PC has `169.254.x.x` (in leyoNET: “No address received from the DHCP server yet”) | DHCP server unreachable, relay missing, pool empty |

## Document

Write down symptom, cause and solution briefly, ideally with the output of the decisive command. That makes it faster next time and makes the troubleshooting assessable. How to record a network is described under [[dokumentieren]].

## In leyoNET

- Every end device has a command prompt (key **T** or double-click in the simulation); routers and switches have a command line.
- The **packet list** shows where a packet gets lost. Filters such as `icmp`, `arp` or `lost` help; a click shows every frame layer by layer.
- **Step back** and **single step** slow down the simulation until you can see every frame.
- Exercises: “Who has the address twice?”, “IPv6 BC 3” (missing return route) and, in the class network, troubleshooting per site.
