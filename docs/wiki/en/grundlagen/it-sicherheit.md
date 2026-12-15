---
titel: IT security: attacks and defence
kurz: Sort threats with STRIDE and recognise and fend off typical attacks in the simulation: ARP spoofing, rogue DHCP server, SYN flood, port scan, guessing passwords; proof with syslog.
stichworte: [protection goals, CIA, confidentiality, integrity, availability, STRIDE, attack, threat, backup, spoofing, denial of service]
---
## The three protection goals

Information security protects three things, **CIA** for short (confidentiality, integrity, availability):

| Goal | Meaning | Example of an attack | Countermeasure |
|---|---|---|---|
| **Confidentiality** | only authorised people can read | MAC flooding, eavesdropping on Wi-Fi | encryption (VPN, WPA, SSH), port security |
| **Integrity** | data is not changed unnoticed | rogue DHCP server, ARP spoofing | DHCP snooping, ARP guard, checksums and signatures |
| **Availability** | services are reachable when needed | SYN flood, fire in the server room | SYN cookies, redundancy ([[vrrp]]), backup |

Often **authenticity** (is the sender genuine?) and **accountability** (who did what? see syslog below) are added. STRIDE maps attacks to exactly these goals.

## Sorting threats: STRIDE

| Letter | Threat | Question |
|---|---|---|
| S | Spoofing | Does someone pretend to be someone else? |
| T | Tampering | Does someone change data? |
| R | Repudiation | Can someone deny having done something? |
| I | Information Disclosure | Does someone see what they must not see? |
| D | Denial of Service | Does someone disable a service? |
| E | Elevation of Privilege | Does someone obtain more rights? |

## Six attacks in leyoNET

Everything runs only in the simulation, no real packet is ever sent.

| Attack | STRIDE | What happens | Defence |
|---|---|---|---|
| ARP spoofing | S | ARP knows no authenticity (RFC 826): the attacker claims to be the gateway | ARP guard on the end devices |
| Rogue DHCP server | T | With made-up MAC addresses it uses up all addresses of the real server (“DHCP starvation”) and then hands out addresses itself, naming itself as gateway and DNS | DHCP snooping (RFC 7513) and port security on the switch |
| SYN flood | D | Many half-open connections fill the queue (RFC 4987) | SYN cookies, firewall rule |
| Port scan | I | open ports are searched | publish only necessary services |
| MAC flooding | I | Made-up senders fill the switch's MAC table; it sends other people's traffic to all ports and the attacker reads along | port security on the switch |
| Guess SSH password | E | common passwords are tried | strong password, block SSH from outside |

## Proof instead of denial: syslog

Against **repudiation**, a log in a place the attacker cannot reach helps. With **syslog** (format following RFC 5424, transport over UDP 514 following RFC 5426), routers, switches, firewalls and the computers' guard report their events to a syslog server: SSH logins, violations of port security and DHCP snooping, ARP spoofing, SYN floods and port scans. Each message has a severity (0 emergency to 7 debug), the device name and an identifier such as `SSHFAIL`. The demo “Syslog: Who did that?” shows it.

## Physical incidents and backup

Not every threat comes over the network. A **fire** or a **power surge** destroys devices (availability, STRIDE: denial of service), a **theft** takes devices along with their data (information disclosure), a **Bad USB** stick pretends to be a keyboard and resets computers (tampering). **Prevention** helps: in leyoNET you can protect devices, and a protected device is spared in an incident. The measures are on a device's «General» tab or on the rack:

| Measure | Where | Helps against |
|---|---|---|
| **Lock USB ports** | PC, notebook, server | Bad USB |
| **Surge protection / UPS** | all network devices and computers | power surge (UPS also against power outage) |
| **Encrypt the disk** | PC, notebook, server | protects the data if stolen (the device is still gone) |
| **Lockable rack** | select the rack → «Rack lockable» | theft of built-in devices |

Add a **second site** for important services ([[klassen-verbund]]) and above all a **backup**: in leyoNET that is a snapshot. After an incident you first find out which devices are affected, then restore the backup or set the devices up again by hand: same name, same addresses, same cables. Without a backup you now notice how much work is in it. The exercise **«Secure the server room»** lets you set up all the measures once.

## Try it yourself

The **Attacker** is in the shop under end devices (feature “Security scenarios”, from profile 3). Cable it, give it an address, choose the attack on the right. On PCs, notebooks and servers **Desktop → Security** shows the guard and the protection switches. The network scanner finds open ports ([[ports-dienste]]).

**Incident response training** (Tools): an attack hits your own network, and a card with a timer guides you through detect, contain and report. **Practise a physical incident …** makes a device fail (fire, power surge, theft, Bad USB): the card guides you through detect (which devices?), restore (restore a backup or by hand) and report. A snapshot taken earlier is the backup. The exercise “After the fire: restore the backup” comes with one.

In the web version the teacher starts an attack or a physical incident for the whole class ([[webversion]]).

> In real networks such attacks are forbidden. Whoever tests a network needs an explicit order from its operator.
