---
titel: Site-to-cloud VPN
kurz: A generic cloud node (its own network behind a gateway) is joined to the company network by a site-to-site VPN (WireGuard or IPsec).
stichworte: [cloud, site-to-cloud, site-to-site, VPN, site, provider, data centre, gateway, tunnel, IPsec, WireGuard, hybrid]
---
## Why

Companies often run services not only on their own premises but also at a provider in the **cloud** – for example a rented network in a data centre. So that the company network and the cloud work together as if they were one network, they are connected by a **tunnel**: a **site-to-cloud VPN**.

## The cloud node

The **cloud** node is a generic site at the provider. It has its **own internal network behind a gateway** and is treated like a router (routing, NAT, VPN). This lets you practise the connection without needing a real provider.

- **Interface 0** is the public side (to the Internet, the tunnel endpoint).
- **Interfaces 1–3** form the cloud-internal network; the cloud services (e.g. a server) hang off it.

## The connection

The tunnel is an ordinary **[[ipsec-vpn|site-to-site VPN]]**: both sides configure the same tunnel mirrored (local and remote network swapped, same key). One side is the company's on-premises router, the other the cloud gateway.

| | Company router | Cloud gateway |
|---|---|---|
| Peer | the cloud's public address | the company's public address |
| Local network | 192.168.1.0/24 | 10.0.0.0/24 |
| Remote network | 10.0.0.0/24 | 192.168.1.0/24 |

Instead of IPsec, **[[wireguard|WireGuard]]** (key pairs) can also form the tunnel. Without the tunnel the cloud network is unreachable from the company network, because the Internet does not forward private addresses.

## In leyoNET

Connect the cloud to the Internet, give the internal network on another interface, then set up the tunnel on both sides in the **VPN** tab. The «Site-to-cloud VPN» demo shows it: the company PC pings the server in the cloud; the packets run encrypted through the tunnel.
