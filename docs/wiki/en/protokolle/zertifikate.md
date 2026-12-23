---
titel: Encryption and certificates
kurz: Certificates bind a name to a certificate authority (CA) and make encryption trustworthy; revocation runs over OCSP.
stichworte: [certificate, CA, certificate authority, X.509, PKI, OCSP, trust store, TLS, HTTPS, revocation, chain of trust]
---
## What for?

Two things should hold when you access a service: nobody should be able to **read along**, and you want to be sure you are talking to the **right** server and not an impostor. The first is done by **encryption**, the second by **certificates**. Together they are what the padlock in the browser stands for.

## The building blocks of encryption

| Method | Idea | Used for |
|---|---|---|
| Symmetric | one shared key to encrypt and decrypt (e.g. AES) | fast, large amounts of data |
| Asymmetric | key pair: public (encrypt/verify) and private (decrypt/sign), e.g. RSA, ECC | key exchange, signatures |
| Hash | fixed-length fingerprint (e.g. SHA-256), not reversible | integrity, signatures |

**TLS** (Transport Layer Security, RFC 8446) combines all of it: using asymmetric cryptography both sides negotiate a shared **session key** and then continue quickly with symmetric encryption. For the asymmetric side to belong to the right partner, you need a **certificate**.

## Certificate (X.509, RFC 5280)

A certificate is a certified ID card. It contains:

- **Subject** – the name it is valid for, e.g. `www.schule.example`,
- **Issuer** – the **CA** that signed it,
- **serial number** – unique at that CA,
- **validity** – from/to (notBefore/notAfter),
- the public key and the CA's signature (left out in leyoNET for simplicity).

## Certificate authority (CA) and chain of trust

A **CA** has a **self-signed root certificate** (it certifies itself). A server creates a **CSR** (certificate signing request with its name) and sends it to the CA, which issues a signed certificate. The browser trusts the server when

1. the certificate comes from a CA whose root is in its **trust store**,
2. the **name** matches the host called (also `*.schule.example` for one level, RFC 6125),
3. the **date** is valid (not expired, not in the future),
4. the certificate has not been **revoked**.

If one is missing, the browser shows a warning instead of the padlock. In large PKIs there are **intermediate CAs** between root and server (a chain); leyoNET uses only root → server for simplicity.

## Revocation over OCSP (RFC 6960)

If a private key is stolen or a server is shut down, its certificate must be **revoked** before it expires. The verifier asks the CA: is serial X still valid? The answer is **good**, **revoked** or **unknown**. In leyoNET this happens as a short text line `OCSP <serial>` over TCP 2560 – so the exchange is visible in the [[rahmen-und-pakete|capture]]. (Real OCSP is binary, signed and runs over HTTP; the alternative is a **CRL**, a revocation list.)

## HTTPS: the certificate in action

A web server with an installed server certificate also listens on **port 443** (HTTPS). When a browser opens `https://www.schule.example/`, a simplified **TLS handshake** runs: the server presents its certificate, the browser checks the **chain of trust**, **name** and **validity**, and asks via **OCSP** whether it is **revoked**. If everything holds, the page loads encrypted and the browser shows the **padlock**; otherwise it shows a **warning** (untrusted, expired, wrong name, revoked) and does not load the page.

## In leyoNET

On a server under **Services → Certificates and CA**: switch the CA on (the root is created automatically), then **issue** certificates for names, **install** them directly on a device, or **revoke** them when needed. Every endpoint has a **trust store** under **Services → Trust (CAs)**. The simulated «today» for validity is stored in the project and can be moved forward to show an **expiry**. From a host, `ocsp <CA> <serial>` checks the status; opening `https://…` in the browser shows the check with a padlock or a warning. The certificates secure [[http|HTTPS]], the [[reverse-proxy|reverse proxy]], [[verschluesseltes-dns|DoH/DoT]], [[syslog|syslog]] and [[telemetrie|streaming telemetry]] over TLS. For these one-way streams the receiving side checks the presented certificate **opportunistically**: it reports a missing or wrong attestation but does not tear the stream down – unlike the browser, which refuses to load an insecure page at all.

> **Simplified:** no real keys, signatures or ASN.1/DER encoding; OCSP as text instead of over HTTP and unsigned. It is about the **principle** – chain of trust, validity, revocation – not the bit representation.
