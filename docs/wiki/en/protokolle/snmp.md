---
titel: SNMP
kurz: A manager monitors many devices: SNMPv2c polls values from the MIB (UDP 161), the devices report events as traps (UDP 162).
stichworte: [SNMP, monitoring, MIB, OID, community, trap, agent, manager, linkDown, BER, show snmp, snmp-server]
---
## Why

The school building has twenty switches. Nobody wants to check one by one whether they all run and which port failed. An **SNMP manager** (e.g. a monitoring program) polls all devices regularly and raises an alarm when something is wrong.

## Agent, manager and MIB

- The **agent** runs on the device and answers.
- The **manager** polls (Get, GetNext) and collects messages.
- The **MIB** is the catalogue of values. Each value has a number, the **OID**, structured like a tree:

| OID | Name | Meaning |
|---|---|---|
| 1.3.6.1.2.1.1.3.0 | sysUpTime | uptime in hundredths of a second |
| 1.3.6.1.2.1.1.5.0 | sysName | name of the device |
| 1.3.6.1.2.1.1.6.0 | sysLocation | location |
| 1.3.6.1.2.1.2.2.1.8.n | ifOperStatus | port n: 1 = up, 2 = down |
| 1.3.6.1.2.1.2.2.1.10.n | ifInOctets | bytes received |

With **GetNext** the manager asks “give me the next value after this OID” and can walk through a whole table without knowing how many ports there are.

## Traps

The agent does not wait to be asked: a **trap** to UDP 162 reports at once what happened. In leyoNET: `coldStart` (started), `linkDown`, `linkUp` and `authenticationFailure` (wrong community).

## Community: a password in clear text

SNMPv2c protects access only with the **community**, and it is in clear text in every packet. The defaults `public` (read) and `private` (write) are well known. So: use your own community, allow SNMP only in the management network and limit it with the firewall. SNMPv3 adds login and encryption.

## On the wire: BER

SNMP is encoded in **BER** (ITU-T X.690): each value is type, length, content. `04 06 73 63 68 75 6c 65` is an OCTET STRING (04) of length 6: “schule”. That is why the community is easy to read in the hex view of the packet list.

## In leyoNET

- **Agent:** “Operations” tab or `snmp-server community school ro`, `snmp-server location Rack 1`, `snmp-server host 192.168.10.20 version 2c school`; show with `show snmp`.
- **Manager:** computer → Advanced … → Services → Monitoring: enter addresses, poll every 5 to 3600 seconds.
- Packet list: filter `snmp`.
