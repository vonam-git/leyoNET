---
titel: Monitoring dashboard
kurz: A monitoring station summarises what it already collects – SNMP, metrics, flows, telemetry – as key figures, an availability timeline and alarms.
stichworte: [monitoring, dashboard, NMS, network management, key figures, KPI, availability, alarm, alert, SNMP, metrics, flows, telemetry, timeline]
---
## From single service to overview

A network management system (NMS) gathers state from many sources: [[snmp|SNMP]] polls devices, the [[kennzahlen|metrics server]] pulls key figures, the [[flow|flow collector]] counts traffic, the [[telemetrie|telemetry collector]] receives streamed values. Each source has its own view. The **monitoring dashboard** puts an **overview** on top – it invents no new protocol but bundles what the station already collects.

## What the dashboard shows

| Tile | Source | Meaning |
|---|---|---|
| **SNMP reachable** | SNMP manager | How many of the monitored devices answer. |
| **Metrics targets reachable** | Metrics server | How many targets deliver their `/metrics`. |
| **Flows** | Flow collector | Number of flows and bytes transferred. |
| **Telemetry** | Telemetry collector | Number of updates and of sending targets. |

Below, each metrics target gets a small **availability timeline**: one bar per poll, green for reachable, red for an outage. At a glance you can see whether a target runs stably or keeps dropping out.

## Overall status and alarms

From the individual values the dashboard forms an **overall status** and an **alarm list**, sorted by severity:

- **critical** – a device monitored via SNMP no longer answers (timeout or unreachable);
- **warning** – a metrics target is unreachable;
- plus the **alert rules of the metrics server** (see [[kennzahlen]]) that fire on thresholds (e.g. an overloaded interface), with their state *pending* or *firing*.

So many individual measurements become a situation an operator can grasp quickly.

## In leyoNET

The **«Monitoring»** tab appears in the **simulation** on a machine that runs at least one of the services SNMP manager, metrics server, flow or telemetry collector (set up under «Services»). The dashboard is a pure live view; it changes nothing in the configuration.
