---
titel: DHCPv6 prefix delegation
kurz: A router receives a whole prefix (IA_PD) from the provider instead of a single address and splits it across its networks.
stichworte: [DHCPv6, prefix delegation, IA_PD, PD, delegated prefix, /56, /64, provider, home network, SLAAC]
---
## One address is not enough

A home router does not need a single IPv6 address but enough address space for **all** the networks behind it (Wi-Fi, LAN, guests …). That is what **prefix delegation** is for (IA_PD, [[dhcpv6|DHCPv6]], RFC 9915): the provider delegates a whole prefix to the router, typically a **/56** or **/48**, from which the router forms its own **/64** networks.

## The exchange

1. **Request.** On the interface towards the provider, the router sends a DHCPv6 **Solicit** with an IA_PD option – "I would like a prefix".
2. **Assignment.** The delegating router (provider) takes the next free sub-prefix from its pool (e.g. `2001:db8:ff00::/40`, a /56 per customer) and returns it in the **Advertise**/**Reply**.
3. **Route back.** So that replies find their way, the provider adds a **route** to the delegated prefix via the requesting router.
4. **Split up.** The router gives each of its network interfaces its own /64 from the prefix and announces it by [[ndp|router advertisement]]. The devices behind it form their address by **SLAAC**.

This gives a whole home network globally reachable addresses without any fixed address being configured anywhere – if the provider changes the prefix, everything moves with it automatically.

## In leyoNET

In a router's **«IPv6»** tab:

- **Delegating interface:** enter a **delegation prefix** (e.g. `2001:db8:ff00::/40`) and choose the length per customer (default 56).
- **Requesting router:** on the interface towards the provider, tick **«Request a prefix»**.
- **Network interfaces:** mark each interface to be served with **«Configure a network»**.

Afterwards the requesting router's state shows the **delegated prefix**, its network interfaces receive a /64, and the devices behind them form an address from it by SLAAC.
