---
titel: Directory service: LDAP and Kerberos
kurz: A server keeps users and groups centrally. Devices sign in via LDAP (simple bind) or Kerberos (sign in once, single sign-on).
stichworte: [directory service, LDAP, Kerberos, KDC, realm, bind, single sign-on, SSO, ticket, TGT, service ticket, AS, TGS, users, groups, central login, authentication]
---
## Why a directory service?

In a small network every device has its own user accounts. That quickly gets unwieldy: a new user has to be created everywhere, a password changed everywhere. A **directory service** solves this: users and groups live in **one place**, and the devices ask there who may sign in.

leyoNET offers two methods that work together in real networks: **LDAP** for lookups and the simple login, **Kerberos** for the ticket-based login (single sign-on).

> **Simplified for teaching:** «keys» and «tickets» are SHA-256 values, not real AES, and there is no BER/ASN.1. The password travels only for teaching – as with the SIP and [[portzugang-802-1x|EAP]] login. Not for real secrets.

## LDAP: look up and sign in simply

**LDAP** (Lightweight Directory Access Protocol, RFC 4511) is a directory like a phone book: entries with properties, ordered by a name (distinguished name). Two steps are enough here:

1. **bind** – the simple login: the device sends user and password. The server answers with `success` (0) or `invalidCredentials` (49).
2. **search** – the lookup: the device asks for the user and gets back its **groups**.

In the capture: `bindRequest`/`bindResponse`, then `searchRequest`/`searchResponse` (filter word `ldap`). A wrong password and an unknown user give the **same** answer `invalidCredentials` – the server does not reveal which of the two was wrong.

## Kerberos: sign in once, use tickets

**Kerberos** (RFC 4120) avoids needing the password again at every service. The directory service acts as a **KDC** (Key Distribution Center) with two parts:

| Exchange | Short | Result |
|---|---|---|
| **AS** (Authentication Service) | AS-REQ → AS-REP | The device proves with the password that it is the user (pre-authentication) and receives a **ticket-granting ticket (TGT)**. |
| **TGS** (Ticket-Granting Service) | TGS-REQ → TGS-REP | With the TGT the device obtains a **service ticket** for a service – **without** sending the password again. |

That is **single sign-on**: sign in once, then use many services. The service could check the service ticket with the key it shares with the KDC – without asking the KDC again.

In the capture: `AS-REQ`/`AS-REP`, then `TGS-REQ`/`TGS-REP` (filter word `kerberos`). The password is in **no** message; only a proof (pre-authentication) and then tickets travel.

## Setting up in leyoNET

- **Server** («Services» tab → Directory): the **realm** (e.g. «EXAMPLE»), a master secret and the **users** with password and groups. LDAP and Kerberos can be switched on or off separately.
- **End device** («General» tab → Central login): the address of the service, realm, user, password and the **method** (LDAP or Kerberos). At start-up the device signs in centrally; the result appears in the console and in the device state.

To try it out there is the demo **«Directory service: LDAP and Kerberos»**: one machine signs in via LDAP and learns its groups, a second via Kerberos with tickets. On a device's command line, **`directory`** (or `directory status`) shows whether the central login worked (user, realm, method, groups or the Kerberos ticket). The exercise **«Central login with a directory service»** in the task catalogue has you set this up and checks it automatically.

## Security

- With Kerberos the password never travels; tickets are derived from the KDC secret and cannot be forged without it.
- With LDAP the password travels for the simple login (as with a real simple bind) – in practice therefore only over [[ipsec-vpn|TLS]]. The dissector does not show it in clear.
- A central place for users is convenient, but also a worthwhile target: if the directory service fails or is taken over, it affects every device.
