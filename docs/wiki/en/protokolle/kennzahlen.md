---
titel: Metrics (OpenMetrics)
kurz: A system exporter publishes metrics at /metrics, a metrics server scrapes them regularly (pull model, OpenMetrics text format over HTTP).
reihenfolge: 78.6
schicht: 7 (Application)
hilfe: [metrics]
demos: [metrics]
uebungen: [metrics-exporter]
normen: [RFC 2819, RFC 3877]
verwandt: [snmp, flow]
stichworte: [metrics, OpenMetrics, exporter, metrics server, pull, scrape, /metrics, 9100, node_up, counter, gauge]
---
## Why

Is a service still running? How much traffic does an interface carry? Instead of inspecting every device one by one, each computer publishes its own **metrics** and a central place collects them. This shows many devices at a glance.

## Exporter and metrics server

- The **system exporter** is a computer that offers its metrics as text at the path **/metrics**, reachable for example at `http://192.168.1.10:9100/metrics`.
- The **metrics server** is a computer that **scrapes** the configured exporters **regularly** (pull model) and shows for each target whether it is reachable and which values it reports.

Unlike [[flow]], where the device **pushes** the data on its own, the metrics server **pulls** it – like a browser fetching a page.

## The OpenMetrics text format

**OpenMetrics** is an open specification. Each line is a **sample**: a name, optional **labels** in curly braces, then the value.

| Term | Meaning |
|---|---|
| Gauge | A value that can rise and fall (e.g. uptime, link up yes/no). |
| Counter | A value that only rises; its name carries the suffix `_total`. |
| Label | An addition like `device` or `interface` that identifies a sample more precisely. |

Example:

```
# TYPE node_network_receive_bytes counter
node_network_receive_bytes_total{device="PC1",interface="eth0"} 1200
# EOF
```

## Alert rules

On the scraped metrics the metrics server defines **alert rules**: a metric, a comparison (`>`, `>=`, `<`, `<=`), a threshold, a **hold time** and a **severity** (info, warning, critical). When the condition holds, the alert is first **pending**; if it holds continuously for the hold time, it becomes **firing**. When the condition clears, the alert disappears again (resolved).

A special sample `up` is `1` if the target was reachable, otherwise `0`. So the rule `up < 1` reports a failed target, and `node_interface_up < 1` a disconnected interface.

This is the same idea as the standardised **threshold monitoring** in [[snmp]] (RMON, RFC 2819 / Alarm-MIB, RFC 3877): a value is checked against a rising/falling threshold and raises an event – here on the metrics scraped via pull.

## In leyoNET

- **Exporter:** computer → Advanced … → Services → **Metrics**. leyoNET reports only genuine values from the simulation: `node_up`, `node_time_seconds`, received/transmitted bytes per interface, link up yes/no.
- **Metrics server:** computer → Advanced … → Services → **Metrics server**. Enter targets and interval; the table shows each target’s state, uptime and traffic. Add alert rules below; firing alerts appear as a list. Per target a timeline shows availability (up/down) over the last scrapes with a percentage.
- The scrape runs over HTTP; the exporter listens on port **9100**.

Simplified: fixed metrics (none freely defined), no query language, no history database.
