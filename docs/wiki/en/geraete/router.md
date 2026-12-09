---
titel: Router
kurz: Connects networks: routing table, default gateway, NAT, DHCP relay, dynamic routing, VPN and command line.
---
## What for

A router connects different networks. Every interface lies in its own network and has its own address; this address is the **default gateway** of the devices in that network. For every packet the router decides by its routing table where it goes next ([[routing-grundlagen]]). It does not forward broadcasts: it separates broadcast domains.

## What a router can do in leyoNET

| Function | Page |
|---|---|
| static routes, automatic routing | [[statisches-routing]], [[routing-grundlagen]] |
| OSPF, RIP, BGP (also over IPv6) | [[ospf]], [[rip]], [[bgp]] |
| NAT, port forwarding, SNAT/DNAT | [[nat]] |
| subinterfaces for VLANs (router on a stick) | [[vlan]] |
| DHCP relay and DHCP pools | [[dhcp]] |
| packet filter, access lists (ACL, in/out), IPsec VPN, VRF | [[paketfilter]], [[acl]], [[ipsec-vpn]], [[vrf]] |
| serial lines (HDLC, PPP) | [[ppp-hdlc]] |
| loopbacks, command line, SSH | [[ssh]] |

Two interfaces of the same router may not be in the same network; leyoNET rejects that like a real device.

## Command line

In the simulation, double-clicking the router opens the **console**. The commands follow the style of FRRouting and Cisco IOS, with abbreviations (`conf t`, `int e0` or `int eth 0`, `sh ip int br`, `wr`), `?` and Tab. Everything also works in the router's window, including saving (“Save configuration” on the General tab):

```
Router> enable
Router# configure terminal
Router(config)# interface eth0
Router(config-if)# ip address 192.168.1.1/24
Router(config-if)# exit
Router(config)# ip route 0.0.0.0/0 203.0.113.1
Router(config)# do show ip route
Router(config)# end
Router# copy running-config startup-config
```

**running-config and startup-config:** every change takes effect at once but only lives in the running configuration (`show running-config`). Only `copy running-config startup-config` (short `write memory`) saves it; `show startup-config` shows what is saved, `erase startup-config` deletes it. The console window shows at the top whether the configuration is saved, and `reload` warns about unsaved changes. Exercises can check that it was saved.

The complete command reference is in the documentation [command line](https://github.com/vonam-git/leyoNET/blob/main/docs/cli.md) (in German).
