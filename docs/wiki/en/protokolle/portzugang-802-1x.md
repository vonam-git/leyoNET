---
titel: Port-based network access: 802.1X with RADIUS
kurz: A switch port opens only once the device has authenticated via EAP to the RADIUS server. Supplicant, authenticator and server working together.
stichworte: [802.1X, dot1x, port access, network access control, NAC, RADIUS, EAP, EAPOL, EAP-MD5, supplicant, authenticator, Access-Request, Access-Accept, Access-Reject, Access-Challenge, dynamic VLAN, port authorisation, switch login]
---
## Why log in at the port?

[[switch-sicherheit]] limits **how many** MAC addresses a port allows and checks DHCP replies. But neither says anything about **who** is plugged in. Whoever finds a free socket is on the network. **802.1X** (IEEE 802.1X) turns that around: an access port stays blocked until the connected device has **authenticated**. Only after a successful login do ARP, DHCP and IP get through.

This is port-based network access control. It is also used on WLANs (WPA2/3 Enterprise); leyoNET simulates the wired variant.

## Three roles

| Role | Device | Job |
|---|---|---|
| **Supplicant** | end device (PC, notebook) | logs in with user and password |
| **Authenticator** | switch port | opens or blocks the port, relays the login |
| **Authentication server** | [[it-sicherheit|RADIUS server]] | decides who may enter |

The switch itself knows no passwords. It only relays the login – the decision is made by the **RADIUS server** (RFC 2865). That gives a single place for all users.

## The flow

```
Supplicant            Authenticator (switch)        RADIUS server
    | --- EAPOL-Start ------> |                            |
    | <-- EAP-Request/Id ---- |                            |
    | --- EAP-Response/Id --> | --- Access-Request ------> |
    |                         | <-- Access-Challenge ----- |   (MD5 challenge)
    | <-- EAP-Request/MD5 --- |                            |
    | --- EAP-Response/MD5 -> | --- Access-Request ------> |
    |                         | <-- Access-Accept -------- |   (port opens)
    | <-- EAP-Success ------- |                            |
```

- **EAPOL** (EAP over LAN, EtherType 0x888E) runs between supplicant and switch. A blocked port needs to pass nothing more.
- **EAP** (RFC 3748) is the frame; the check here is **EAP-MD5** (RFC 1994): the server sends a random number (challenge), the end device answers with a hash of challenge and password. The password itself never travels over the wire.
- **RADIUS** (RFC 2865, EAP transport per RFC 3579) carries the EAP messages between switch and server, protected by the shared secret. On success comes **Access-Accept** and the port opens, otherwise **Access-Reject** and it stays closed.

If the password is wrong the server sends **Access-Reject**, the switch reports **EAP-Failure**, and the port stays blocked.

## Dynamic VLAN

The server can return the **VLAN** right in the Access-Accept (RFC 3580). The port then lands in the right VLAN automatically – guests into the guest VLAN, staff into the office VLAN, without anyone changing the port by hand.

## In leyoNET

- **RADIUS server**: open a computer, tab **Services → RADIUS**. Set a secret, add users (name, password, optional VLAN).
- **Switch**: tab **Protection**. Enter the RADIUS server address and the same secret, then tick **802.1X** on the access port. The **Login** column shows who is authenticated.
- **End device**: tab **General → 802.1X login**. Enter user and password.

In a capture (filter `eapol or radius`) you see the whole login, and in the byte view the EAPOL and RADIUS fields.

```
Switch(config)# radius-server host 192.168.1.5 key r-geheim
Switch(config)# dot1x system-auth-control
Switch(config)# interface fa0/1
Switch(config-if)# dot1x port-control auto
Switch# show authentication sessions
```

## Limits of the simulation

leyoNET shows EAP-MD5 because it needs no certificates and is easy to follow in class. Real networks today use **EAP-TLS** or **PEAP** with certificates; the MD5 hash stands in for a cryptographic check (like the [[ssh|SSH]] and SIP digest in leyoNET).
