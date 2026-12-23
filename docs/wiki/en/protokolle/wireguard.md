---
titel: WireGuard
kurz: A single device dials in with a key pair: a short handshake over UDP 51820, then encrypted data packets. No RFC, its own specification.
reihenfolge: 54
schicht: 3 (tunnel) and 7 (handshake over UDP 51820)
hilfe: [wireguard]
protokolle: [WireGuard]
demos: [wireguard]
verwandt: [ravpn, ipsec-vpn, paketfilter]
stichworte: [VPN, remote access, dial-in, WireGuard, key pair, public key, peer, AllowedIPs, home office, tunnel]
---
## Why

As with the [[ravpn|remote-access VPN]], a single device (for example a laptop in the home office) should dial in to the company network. **WireGuard** keeps this deliberately simple: no negotiation of algorithms, no user accounts, only **keys**.

## Keys instead of passwords

Each side has a **key pair**: a **private** key (stays secret) and a **public** key derived from it (anyone may know it). You trust a peer by entering its public key:

- The **gateway** keeps a list of allowed **peers**: for each client its public key and the tunnel address it gets.
- The **client** knows the gateway's public key and its reachable network (**AllowedIPs**).

If a client's public key is not in the peer list, the gateway rejects it.

## The flow

1. **Handshake start** (UDP 51820): the client sends its public key.
2. **Handshake response:** if the gateway knows the key it answers and the tunnel is up; otherwise it rejects.
3. After that, **data packets** travel over UDP 51820: outside the public client and gateway addresses, inside the original packet with the tunnel address as its source.

Without a valid dial-in the protected network is not reachable from the internet.

## Difference from IKEv2/IPsec

| | [[ravpn|IKEv2/EAP]] | WireGuard |
|---|---|---|
| Login | user + password | public key |
| Negotiation | IKE_SA_INIT/IKE_AUTH | one short handshake |
| Transport | ESP (IP protocol 50) | UDP 51820 |
| Standard | RFC 7296/3748/4303 | no RFC (its own specification) |

## Setting it up in leyoNET

- **Gateway** (router, **VPN** tab → "WireGuard gateway"): generate a private key, the protected network, one peer per client (public key + tunnel address).
- **Client** (end device, **VPN** tab → "WireGuard"): generate a private key, the gateway's public address and public key, your own tunnel address, the reachable network.

The own public key shown on each side must be entered on the other side.

Simplified: the public key is only derived (no real cryptography), no rekeying, no NAT traversal, no cookie/DoS protection.
