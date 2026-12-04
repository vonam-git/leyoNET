---
titel: IPv6 basic course
kurz: A course in seven units: address structure, address types, ICMPv6, Neighbor Discovery and SLAAC, DHCPv6 with DNS, a lab and dual stack. With videos, theory and reflection questions on leyonet.ch.
---
## What it is about

IPv6 has existed for more than 25 years, and a large share of traffic in Switzerland runs over it today. Yet many curricula hardly mention it. The IPv6 basic course closes this gap for learners, teachers and practitioners: after seven units the participants can plan, set up and run an IPv6 network and explain IPv6 to a layperson.

The course is based on an educational concept following the AVIVA model (arrive, activate prior knowledge, inform, process, evaluate). Each unit has a video, the theory, a warm-up quiz, exercises with solutions to reveal and reflection questions on [leyonet.ch/en/kurs-ipv6.html](https://leyonet.ch/en/kurs-ipv6.html). The lab work is done in leyoNET.

## The units

1. **Structure of an IPv6 address:** 128 bits, hexadecimal notation, shortening per RFC 5952, prefix and interface ID.
2. **Address types and scope:** global unicast, link-local, unique local, multicast instead of broadcast.
3. **ICMPv6:** ping, traceroute, error messages and why ICMPv6 must not be blocked wholesale.
4. **Neighbor Discovery and SLAAC:** neighbor and router solicitation/advertisement, solicited-node multicast, duplicate address detection.
5. **DHCPv6 and DNS:** M and O flags, RDNSS, AAAA records.
6. **Lab «My first IPv6 network»:** a whole company network with SLAAC, DHCPv6, static routing and DNS.
7. **Dual stack and outlook:** IPv4 and IPv6 side by side, DS-Lite, NAT64/DNS64.

Theory in the wiki: [[ipv6]], [[icmp]], [[dhcpv6]], [[dns]] and [[ds-lite]].

## The exercise series

{{reihe ipv6}}

> In the leyoNET catalog the **IPv6 BC** tab shows these exercises. They switch IPv6 on by themselves.

## Teaching tips

- The course fits seven evenings of two lessons each (on site, online or hybrid) as well as self-study. The course page stores nothing: no account, no progress on a server, no cookies.
- The quiz at the start of each unit repeats the previous unit. It also works as a competition in class.
- The reflection questions at the end go well with a quick round: everyone says in one or two sentences what is clear and what is not yet.
- leyoNET builds interface IDs with EUI-64. Today RFC 8064 and RFC 7217 recommend stable, random-looking IDs (privacy). The course explains both.
