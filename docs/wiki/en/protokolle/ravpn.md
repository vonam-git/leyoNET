---
titel: Remote-access VPN
kurz: A single device dials in to the company network over the internet: IKEv2/EAP checks user and password, the gateway assigns an address.
reihenfolge: 53
schicht: 3 (ESP, IP protocol 50) and 7 (IKE/EAP over UDP 500)
hilfe: [ravpn]
normen: [RFC 7296, RFC 3748, RFC 4303]
protokolle: [IPsec ESP (tunnel mode); IKEv2]
verwandt: [ipsec-vpn, paketfilter]
stichworte: [VPN, remote access, dial-in, IKEv2, EAP, RADIUS, home office, tunnel, address assignment]
---
## Why

A staff member in the home office wants to reach the company network from their laptop as if they were in the office. Unlike the [[ipsec-vpn]] (two sites), a **remote-access VPN** connects a **single device** encrypted to the company network.

## The three differences from a site-to-site VPN

1. **Login with user and password** (EAP) instead of a shared site key. The gateway can check the credentials itself or forward them to a RADIUS server.
2. **Address assignment:** The gateway hands the client an address from a **pool**. The laptop then appears with a company address in the network.
3. **Reachable network:** Only the configured protected network travels through the tunnel.

## The flow

The client dials in at start-up:

1. **IKE_SA_INIT** (UDP 500): algorithms and key material.
2. **IKE_AUTH** with **EAP**: the client sends the user name and a password proof. If they match, the gateway answers with **Access-Accept**, the assigned address (configuration payload) and the reachable network; otherwise with **Access-Reject**, and the dial-in fails.
3. After that the packets travel in **ESP** (IP protocol 50): outside the public client and gateway addresses, inside the original packet with the assigned address as its source.

Without a valid dial-in the protected network is not reachable from the internet.

## Setting it up in leyoNET

- **Gateway** (router, **VPN** tab → "gateway"): name, address pool for the clients, protected network, allowed users.
- **Client** (end device, **VPN** tab): name, public address of the gateway, user and password.

Simplified like the site-to-site VPN: no real cryptography, no rekeying, no NAT traversal.
