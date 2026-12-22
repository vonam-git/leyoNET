---
titel: Measure availability (IP SLA)
kurz: A router sends a regular ICMP echo to a target and measures reachability, round-trip time, jitter and loss over time – so an outage shows up early.
stichworte: [IP SLA, availability, probe, synthetic, ICMP, echo, RTT, round-trip time, jitter, loss, ip sla, icmp-echo, monitoring, SLA]
---
## Why

Is a service reachable – and how fast? Checking only by hand, you often notice an outage only when someone complains. A **synthetic probe** (commonly called "IP SLA") measures it **continuously**: the router sends an **ICMP echo** (RFC 792) to a target at a fixed interval and records whether and how fast it answered.

## What is measured

| Quantity | Meaning |
|---|---|
| Reachability | does the target answer? (yes/no per measurement) |
| Round-trip time (RTT) | time until the answer, latest and average |
| Jitter | how much the RTT varies between measurements |
| Loss | share of measurements with no answer |

From the history you get an **availability** over time – the basis for metrics ("99.9%") and alerts.

## In leyoNET

Set up (router **Operations** tab, or command line):

```
ip sla 1 icmp-echo 192.168.10.30
ip sla 1 frequency 5
```

- `show ip sla` shows reachability, round-trip time (latest/average), jitter and loss.
- `no ip sla 1` removes the probe. The Operations tab offers a small form (target, interval) with a live display.

## Limits and context

"IP SLA" is a **vendor feature** without its own standard; the measurement itself is a plain ICMP echo (RFC 792). leyoNET models the basic case: **one probe per target**, ICMP echo only (no dedicated UDP/TCP jitter operation), on routers and firewalls.

Related: [[kennzahlen]] scrapes metrics from services (pull), [[snmp]] polls devices, [[flow]] shows volumes rather than reachability. IP SLA answers specifically: "is this target still alive, and how fast?"
