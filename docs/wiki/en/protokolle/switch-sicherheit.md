---
titel: Switch security: port security and DHCP snooping
kurz: Fending off attacks inside your own LAN: MAC flooding, DHCP starvation and rogue DHCP servers, forged senders, and what the switch does about them.
stichworte: [port security, DHCP snooping, IP source guard, IPSG, MAC flooding, DHCP starvation, rogue DHCP, spoofing, trusted port, binding, SAVI, dynamic ARP inspection, DAI, 802.1X, layer 2 security]
---
## Why the switch has to help

A firewall usually sits at the edge of the network. Anyone already **inside the LAN**, e.g. with a notebook on a free wall socket, reaches all devices in the same VLAN directly. Three attacks are particularly easy there:

| Attack | What happens | STRIDE |
|---|---|---|
| **MAC flooding** | Thousands of invented sender MACs fill the MAC table. Once it is full, the switch sends all frames to all ports and the attacker listens in. | Information disclosure |
| **DHCP starvation** and **rogue DHCP server** | First empty the real server's address pool with invented requests, then hand out addresses yourself, with yourself as gateway and DNS. | Tampering, spoofing |
| **IP spoofing** | Send packets with someone else's sender address, e.g. to get around a firewall rule or to pin an attack on someone else. | Spoofing |

The switch helps against all three, because only it sees **on which port** a frame comes in.

## Port security

At most **N MAC addresses** are allowed per port (e.g. 2: PC and IP phone). The switch learns the first N; it drops frames from further senders and reports the violation. MAC flooding and DHCP starvation come to nothing.

Real switches know three reactions: **protect** (drop silently), **restrict** (drop and report) and **shutdown** (disable the port). leyoNET works like **restrict**: the port stays up, the violation appears on the console and via [[syslog]].

```
Switch(config)# interface fa0/3
Switch(config-if)# switchport port-security
Switch(config-if)# switchport port-security maximum 2
Switch# show port-security
```

## DHCP snooping

The switch distinguishes **trusted** ports (towards the real DHCP server or the uplink to it) from all others. It only lets replies from a DHCP server (offer, ack, nak, RFC 2131) in **on trusted ports**. A rogue server on an office socket cannot give anyone an address.

On the side, the switch keeps a **binding table**: which IP address the server gave to which MAC on which port and VLAN. The method follows the idea of SAVI for DHCP (RFC 7513).

```
Switch(config)# ip dhcp snooping
Switch(config)# interface gi0/1
Switch(config-if)# ip dhcp snooping trust
Switch# show ip dhcp snooping binding
```

## IP source guard

IP source guard builds on the binding table: on the protected port only IPv4 packets with **exactly the sender address** that the DHCP server gave this device get through. The switch drops forged senders and manually configured addresses.

```
Switch(config-if)# ip verify source
Switch# show ip verify source
```

> Order when setting up: first DHCP snooping with the right trusted port, then let the devices fetch an address, only then IP source guard. Otherwise the binding is missing and the port lets nothing through.

## What these functions do not cover

- **ARP spoofing**: IP source guard does not check ARP packets. Real switches have **dynamic ARP inspection** (DAI) for this, which compares ARP replies with the binding table. leyoNET protects on the end device here (**ARP guard**, see [[arp]] and [[it-sicherheit]]).
- **Who** is plugged into the port: port security only counts addresses. A real login at the port (user or certificate, via a RADIUS server) is handled by **IEEE 802.1X**. In leyoNET only EAPOL from it appears, for the key exchange in [[wlan]].
- Unused sockets should be shut down (`shutdown`) or put into a separate VLAN without access.

## Try it in leyoNET

1. Open the exercise “Attack: Who is handing out addresses here?” and start the simulation: the PCs get addresses from the attacker.
2. On the switch open the **Protection** tab: DHCP snooping on, the port to the real server trusted, port security with 2 addresses.
3. Restart the simulation, `ipconfig /renew` on the PCs: now the real server answers, and the violations appear on the switch console.
4. Exercise “Attack: who is listening in?” (MAC flooding): first let the attacker listen in, then fend it off with port security.
