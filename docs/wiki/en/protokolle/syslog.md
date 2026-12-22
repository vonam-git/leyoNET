---
titel: Syslog
kurz: Devices report events to a central syslog server: format following RFC 5424, transport over UDP 514, TCP 514 or TLS 6514. This makes it possible to prove later what happened when and where.
stichworte: [syslog, severity, facility, PRI, logging, evidence, repudiation, show logging]
---
## Why a log?

A router remembers little, and whoever attacks it can delete their traces there. That is why routers, switches, firewalls and servers send their messages to a **syslog server**: a central place that collects everything with time and sender. If something stands out, you can look up what happened. In STRIDE this protects against **repudiation** (denial).

## A message

```
<36>1 - Router leyonet - SSHFAIL [leyonet@32473 user="admin" from="192.168.10.66"] ssh failed login user admin from 192.168.10.66
```

| Part | Meaning |
|---|---|
| `<36>` | PRI = facility × 8 + severity: facility 4 (security), severity 4 (warning) |
| `1` | version of the format |
| `-` | time stamp: empty (“-”) as long as the device's clock is not set via [[ntp]], otherwise e.g. `2026-03-02T07:00:05.120Z` (RFC 3339) |
| `Router` | name of the device |
| `leyonet` | reporting program |
| `SSHFAIL` | identifier of the message (MSGID) |
| `[leyonet@32473 …]` | structured data; 32473 is the number for examples (RFC 5612) |
| rest | text of the message |

Severities: 0 emergency, 1 alert, 2 critical, 3 error, 4 warning, 5 notice, 6 informational, 7 debug.

## Severity levels

Every message has a **severity** from 0 to 7, smaller is more urgent (RFC 5424, Section 6.2.1):

| Value | Name | Meaning |
|---|---|---|
| 0 | Emergency | system unusable |
| 1 | Alert | act immediately |
| 2 | Critical | critical condition |
| 3 | Error | error |
| 4 | Warning | warning, e.g. port security violation |
| 5 | Notice | normal but significant, e.g. interface up again |
| 6 | Informational | information |
| 7 | Debug | troubleshooting, very many messages |

Together with the **facility** (source, e.g. kernel or local application) it gives the **PRI** value at the start of every message: facility × 8 + severity. A server can, for example, keep only messages up to “warning”.

## Transport: UDP, TCP or TLS

The format (RFC 5424) stays the same, only the path to the server changes:

| Transport | Port | Standard | Property |
|---|---|---|---|
| UDP | 514 | RFC 5426 | simple, but unacknowledged – a lost packet is missing |
| TCP | 514 | RFC 6587 | acknowledges receipt; message with a length prefix (“octet framing”) in the stream |
| TLS | 6514 | RFC 5425 | like TCP, additionally encrypted – a capture shows only ciphertext |

Set it in the “Protection” tab or under Services → Syslog (“Transport”), or with `logging transport udp|tcp|tls`.

## In leyoNET

- **Syslog server:** computer → Advanced … → Services → Syslog, switch on “Syslog server”. It accepts UDP 514, TCP 514 and TLS 6514. The searchable list of messages, with structured data, is shown there too.
- **Reporting:** routers, firewalls and switches (with a management address) in the “Protection” tab or with `logging host 192.168.10.50`; computers under Services → Syslog. Transport with `logging transport …`.
- Reported are SSH logins (`SSHLOGIN`, `SSHFAIL`), port security (`PORTSEC`), DHCP snooping (`DHCPSNOOP`), IP Source Guard (`IPSG`), full MAC table (`MACFULL`) and the guard's warnings (`ARPSPOOF`, `SYNFLOOD`, `PORTSCAN`).
- In the packet list: filter `udp.port == 514` (UDP) or `tcp.port == 514` (TCP); the hex view shows the text. Over TLS (port 6514) it shows only ciphertext.

> Syslog over UDP is neither encrypted nor acknowledged: if a packet is lost, the message is missing. TCP acknowledges receipt, TLS additionally encrypts – the better choice for sensitive networks.
