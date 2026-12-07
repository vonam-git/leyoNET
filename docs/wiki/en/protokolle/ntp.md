---
titel: NTP
kurz: Devices set their clock from a time server: NTP over UDP 123, four time stamps give offset and delay. Without set clocks, logs are worthless.
stichworte: [NTP, time, clock, time server, stratum, offset, delay, show clock, show ntp status, ntp server]
---
## Why a common time?

An attack starts at the router, goes through the firewall and ends on the server. To trace it, you lay the logs of all devices side by side. That only works if all clocks show the same time. Certificates, logins (Kerberos) and backups need the right time too.

## Stratum: how far from the source

At the top is a **reference clock** (GPS, radio clock, atomic clock), stratum 0. A server attached directly to it is **stratum 1**, whoever gets the time from it stratum 2, and so on. **Stratum 16** means: not synchronized. Nobody takes the time from such a server.

## Four time stamps

| Time stamp | Noted by |
|---|---|
| T1 | client: request sent |
| T2 | server: request arrived |
| T3 | server: reply sent |
| T4 | client: reply arrived |

- **Offset** = ((T2 − T1) + (T3 − T4)) / 2
- **Delay** = (T4 − T1) − (T3 − T2)

The calculation assumes that the way there and back take equally long. If one way is slower, a small error remains. Hence: keep time servers close.

The time stamps count seconds since 1 January 1900 (32 bits) plus fractions of a second (32 bits). The OSI window shows them as a time.

## In leyoNET

- **Time server:** computer → Advanced … → Services → Time server. Without its own time server it is stratum 1.
- **Set the clock:** router, switch (with management address), firewall and computer in the “Operations” tab or with `ntp server 192.168.10.10`.
- **Show:** `show clock` (asterisk `*` = not synchronized), `show ntp status`, `show ntp associations`.
- The simulation starts on 2 March 2026 at 07:00 UTC. Every device starts a few seconds off.
- Syslog messages carry a time stamp only with a set clock (RFC 3339, e.g. `2026-03-02T07:00:05.120Z`).
- Packet list: filter `ntp`.

> NTP without authentication can be forged: an attacker in the network sets the clocks wrong, and certificates or logs no longer match. In operation you use several time servers and protect them (NTS, RFC 8915).
