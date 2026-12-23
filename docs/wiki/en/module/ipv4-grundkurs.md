---
titel: IPv4 basic course
kurz: A course in seven units on the basics of IPv4: addresses and subnets, ARP, ICMP and routing, static routing, DHCP, DNS and NAT with an outlook on IPv6. With videos, theory and reflection questions on leyonet.ch.
---
## What it is about

IPv4 still carries most of the traffic in small networks. Anyone who wants to set up a network or track down a fault has to understand addresses, subnets and the services underneath. The IPv4 basic course builds this foundation step by step: after seven units the participants can plan, set up and run an IPv4 network with several subnets.

Each unit has a video, the theory, a warm-up quiz, exercises with solutions to reveal and reflection questions on [leyonet.ch/en/kurs-ipv4.html](https://leyonet.ch/en/kurs-ipv4.html). The lab work is done in leyoNET.

## The units

1. **Addresses and subnets:** structure of an IPv4 address, mask and prefix (/24), network and broadcast address.
2. **ARP:** how a device finds the MAC address for an IP – request as a broadcast, reply as a unicast.
3. **ICMP and routing:** ping and default gateway, a router connects two subnets.
4. **Static routing:** two routers, one route to the far network per direction.
5. **DHCP:** a server hands out addresses automatically (discover, offer, request, ack).
6. **DNS:** names instead of numbers, the A record and the call by name.
7. **NAT and dual-stack outlook:** the private address behind the public one, and why there is IPv6 besides IPv4.

Theory in the wiki: [[arp]], [[icmp]], [[dhcp]], [[dns]] and [[nat]].

## The exercise series

{{reihe ipv4}}

> In the leyoNET catalog the **IPv4 GK** tab shows these exercises.

## Teaching tips

- The course suits seven evenings of two lessons each (in person, online or hybrid) and self-study. The course page stores nothing: no account, no progress on the server, no cookies.
- The warm-up quiz at the start of each unit revisits the previous unit. It also works as a plenary contest.
- The course leads into the IPv6 basic course: the last unit explains why IPv4 addresses are scarce and IPv6 replaces them.
- leyoNET models the protocols as a sequence (ARP, ICMP, DHCP, DNS, NAT). In the capture you see the real packets step by step.
