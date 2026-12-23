---
titel: Wi-Fi
kurz: Wireless networks according to 802.11: SSID, joining with authentication, association and 4-way handshake, signal strength, roaming and mesh.
stichworte: [Wi-Fi, WLAN, 802.11, SSID, WPA2, WPA3, EAPOL, roaming, channel, CSMA/CA, access point]
---
## How a device joins the Wi-Fi

An access point regularly sends **beacons** with its SSID. A client that knows the network joins in four steps:

1. **Authentication:** a formality with WPA2-Personal (open system). With **WPA3-Personal**, **SAE** (Simultaneous Authentication of Equals) already runs here: client and access point prove to each other that they know the password, so an eavesdropper cannot later crack it from the capture by a dictionary attack.
2. **Association:** the client asks to be admitted, the access point confirms.
3. **4-way handshake** (EAPOL, IEEE 802.11i): both derive the actual session key from the shared secret and random numbers without sending it. The shared secret comes from the WLAN password (PSK) or SAE with **personal**, and from the 802.1X/EAP sign-in with **enterprise**. If the credentials are wrong, this step fails.
4. Then data flows, e.g. the DHCP request.

## The Wi-Fi frame

The header according to IEEE 802.11 has up to four addresses and ends like Ethernet with an FCS (CRC-32). Values from a management message of the simulation.

{{format wlan}}

## Signal, roaming and mesh

In leyoNET the signal quality depends on distance and floors. If a client is moved in the simulation, it looks for a stronger access point with the same SSID and joins it via **reassociation**. A gratuitous ARP tells the switches where the client is now ([[arp]]).

In a **mesh** access points connect to each other by radio; only one needs a cable. That **root AP** is wired to the rest of the network; the others reach it over **several hops** across wireless backhaul links – each hop via a neighbour AP. Mesh mode must be on at every AP involved (same SSID and password), otherwise the backhaul link stays down ("mesh off"). A mesh AP's Wi-Fi tab shows a **mesh overview**: whether it is the root, how many hops it is from the root and via which neighbour AP. This lets you build a mesh across several floors where a device on the farthest AP still reaches the server.

| Band | Properties |
|---|---|
| 2.4 GHz | larger range, few non-overlapping channels (1, 6, 11) |
| 5 GHz | more channels and speed, shorter range |

## Security: personal, enterprise and guest network

| Scheme | Key | Sign-in |
|---|---|---|
| Open | none | none (anyone joins) |
| WPA2-Personal | one shared password (PSK) | 4-way handshake |
| WPA3-Personal | one shared password | SAE, then 4-way handshake |
| WPA2/WPA3-Enterprise | a separate key per user | 802.1X/EAP via RADIUS |

With **personal** mode everyone shares the same WLAN password; **WPA3-Personal** additionally protects it with SAE against offline dictionary attacks. With **enterprise** mode (802.1X/EAP) each user signs in with their own user name and password, checked by a **RADIUS server** (RFC 2865, see [[portzugang-802-1x]]). In leyoNET the radio link only comes up if the credentials are correct – with enterprise, if the RADIUS server named in the profile accepts the sign-in (Access-Accept); otherwise the connection fails. The exercise «Secure a WLAN with RADIUS» walks through it step by step.

With **guest isolation** switched on, wireless clients on the same network can no longer reach each other; only the path to the uplink (the network behind the access point) stays open. Guests reach the internet but not one another.
