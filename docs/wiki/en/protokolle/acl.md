---
titel: Access control lists (ACL)
kurz: Named lists with permit and deny on a switch port, VLAN interface or router interface (in/out): stateless, first match applies, implicit deny at the end.
---
## ACL or firewall?

An **ACL** (access control list) filters directly on a switch port, a VLAN interface or a router interface. It is **stateless**: every packet is checked on its own, replies need their own rule on the port they come in on. In return it is fast and sits exactly where traffic enters the network, e.g. on the guest port.

| | ACL | Firewall |
|---|---|---|
| Where | switch port, VLAN interface, router interface | router, firewall, end device |
| State | stateless | usually stateful |
| End of the list | implicit deny | default rule of your choice |

## Structure

```
Switch(config)# ip access-list extended GUESTS
Switch(config-ext-nacl)# permit udp any any eq 53
Switch(config-ext-nacl)# permit tcp 192.168.10.0 0.0.0.255 host 192.168.10.80 eq 80
Switch(config-ext-nacl)# deny ip any any
Switch(config)# interface port1
Switch(config-if)# ip access-group GUESTS in
```

Addresses are written with a **wildcard mask**: `0.0.0.255` means “the last 8 bits don’t matter”, the opposite of the subnet mask. `host` stands for a single address.

ARP, spanning tree and IPv6 neighbor discovery always pass, otherwise the network would not work. In the simulation every rule counts its hits.

## On the router: in and out

On a router you apply a list to an interface or a subinterface, one per direction:

- **in** checks packets arriving on the interface, including those for the router itself (ping, SSH, replies to the DHCP relay).
- **out** checks packets the router forwards out of the interface, after address translation (NAT). It does not check what the router sends itself.

```
Router(config)# ip access-list extended WEB-ONLY
Router(config-ext-nacl)# permit tcp 192.168.1.0 0.0.0.255 host 192.168.2.80 eq 80
Router(config)# interface eth0
Router(config-if)# ip access-group WEB-ONLY in
Router# show access-lists
```

Broadcasts and multicast (e.g. DHCP requests, OSPF and RIP messages) always pass in leyoNET. On a real Cisco router the implicit deny drops these too; there OSPF needs its own rule.

## Standard or extended

| | Standard ACL | Extended ACL |
|---|---|---|
| checks | source address only | protocol, source, destination, port |
| numbers | 1–99, 1300–1999 | 100–199, 2000–2699 |
| rule of thumb | apply close to the **destination** | apply close to the **source** |

A standard ACL close to the source would lock the sender out of everything, not just the protected network. An extended ACL close to the source drops unwanted traffic before it loads the network.

```
Router(config)# access-list 10 deny 192.168.1.10
Router(config)# access-list 10 permit any
Router(config)# interface eth1
Router(config-if)# ip access-group 10 out
```

Named standard lists use `ip access-list standard NAME`, with rules giving only the source (`permit host 192.168.1.5`, `deny 192.168.1.0 0.0.0.255`). Numbered lists are extended line by line with `access-list`; `no access-list 10` deletes the whole list.
