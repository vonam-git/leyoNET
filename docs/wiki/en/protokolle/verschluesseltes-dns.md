---
titel: Encrypted DNS (DoH and DoT)
kurz: Classic DNS runs in the clear over UDP 53 – everyone on the path sees the queried name. DNS over HTTPS (DoH, TCP 443) and DNS over TLS (DoT, TCP 853) hide the query inside a TLS connection.
stichworte: [encrypted DNS, DoH, DoT, DNS over HTTPS, DNS over TLS, RFC 8484, RFC 7858, privacy, TLS, censorship, doh, dot]
---
## The problem with classic DNS

Every connection starts with a name lookup: before the browser reaches `web.schule.example`, it asks its [[dns|DNS server]] for the matching address. With classic DNS this question travels **in the clear over UDP 53**. In the [[rahmen-und-pakete|capture]] – and for every router, Wi-Fi operator and provider on the path – the queried name is plainly visible. That lets others see which sites someone visits, or block (censor) or forge individual names.

## Two solutions

Encrypted DNS puts the same question into a [[tcp|TCP]] connection with **TLS**:

| | Transport | Port | Standard |
|---|---|---|---|
| **DoT** (DNS over TLS) | its own TLS connection | TCP 853 | RFC 7858 |
| **DoH** (DNS over HTTPS) | as an [[http|HTTP]] request (`/dns-query`) over TLS | TCP 443 | RFC 8484 |

**DoT** has its own, easily recognised port – a firewall can block it easily. **DoH** instead looks like ordinary web traffic (port 443), so it passes almost any firewall and is hard to tell apart. Both achieve the same: the queried name is no longer readable from outside.

## In leyoNET

**Offer** (on the DNS server, tab **Services → DNS → Encrypted DNS**, from feature profile 4):

- Enable **DoH** and/or **DoT** in addition to classic resolution.

**Query** (on an endpoint, command line):

```
doh 192.168.10.53 web.schule.example
dot 192.168.10.53 web.schule.example
```

The server replies with the address. The learning point is in the capture: put `nslookup` (classic, UDP 53) next to `doh`/`dot`. With classic DNS you see the name; with DoH and DoT only **TLS** with ciphertext appears.

## Chicken and egg

A device knows the encrypted DNS server by its **address** (in leyoNET it is given directly in the command). That is no accident: to find the server by its *name* you would need DNS again – the classic, unencrypted kind. So the first contact (bootstrap) in practice is either a fixed address or a classic lookup.

## Checking the server's certificate

Encryption alone is not enough: you also want to be sure you are talking to the **right** DNS server. If the server has an installed **server certificate** (from a [[zertifikate|CA]]), it presents it when the connection opens. The client then checks, like the browser, whether the issuing CA is **trusted** and the certificate is not **revoked** (via OCSP) – otherwise it aborts without using the answer. Because the server here is usually addressed by its **address** (see bootstrap above), the name check is skipped; trust and revocation are still checked. Without a certificate it stays purely opportunistic TLS.

## Limits and context

leyoNET models DoH and DoT in a **simplified** way: the connection setup is real and marked as TLS (only ciphertext in the capture). An installed certificate is presented and checked (trust, revocation), but without a real TLS handshake or signature verification. The binary DNS message encoding and HTTP/2 are not modelled. The goal is the comparison: **same answer, but the name stays hidden.**

Related: [[dns]] (the basics), [[zertifikate|certificates]] (the check), [[http]] (DoH is HTTP over TLS), [[tcp]] (the transport).
