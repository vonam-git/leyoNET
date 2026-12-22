---
titel: Flow data (NetFlow / IPFIX)
kurz: A forwarding device groups packets into flows (who talks to whom, how much) and sends them to a collector – IPFIX (UDP 4739) or NetFlow v9 (UDP 2055).
stichworte: [flow data, flow, NetFlow, IPFIX, collector, exporter, top talkers, timeout, ip flow-export, show flow exporter, 4739, 2055]
---
## Why

The link to the internet is saturated in the afternoon. Which computer downloads so much, and where to? Reading every packet would be too much. **Flow data** summarises: packets with the same **source, destination, source and destination port and protocol** belong to one **flow**. Instead of a thousand packets the device reports one flow with packet and byte counts.

## Exporter and collector

- The **exporter** is the forwarding device (router, layer-3 switch, firewall). It observes the packets it forwards at the **ingress** interface and counts them per flow.
- The **collector** is a computer running the **Flow analysis** service. It receives the export packets and analyses them (top talkers: the strongest flows by bytes).

Unlike [[snmp]], where the manager **polls** values, the exporter **pushes** the flows on its own.

## When is a flow reported?

Two timers drive the export:

| Timeout | Meaning |
|---|---|
| active | A long-running flow is reported at least that often so the numbers stay current. |
| idle | A flow with no new packets is treated as finished and reported. |

Typical values are 60 seconds active and 15 seconds idle.

## NetFlow v9 and IPFIX

**NetFlow v9** (RFC 3954) is the widespread template-based format; **IPFIX** (RFC 7011/7012) is the IETF standard that grew out of it. Both run over **UDP** – IPFIX on port **4739**, NetFlow v9 usually on **2055**. That UDP does not guarantee delivery is deliberate: the export must not slow the device down.

## In leyoNET

- **Export:** the device **Operations** tab or the command line: `ip flow-export destination 192.168.1.10`, then `ip flow-export version ipfix` or `version 9`, plus `ip flow-export active-timeout 60` and `ip flow-export idle-timeout 15`; show with `show flow exporter`.
- **Collector:** computer → Advanced … → Services → Flow analysis. During the simulation the top talkers appear.
- Packet list: filter `flow`. The export packet carries the flows as records.

Simplified: fixed standard fields (no freely chosen template), no sFlow, no sampling.
