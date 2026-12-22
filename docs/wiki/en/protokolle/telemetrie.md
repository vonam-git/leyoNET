---
titel: Streaming telemetry (gNMI)
kurz: A device sends its state on its own, at a fixed rate, to a collector (push/subscription) – with model paths in the style of OpenConfig (YANG). The counterpart to the pull model of SNMP and the metrics server.
reihenfolge: 78.9
schicht: 7 (Application)
hilfe: [telemetry]
demos: [telemetry]
uebungen: [telemetry-stream]
normen: [RFC 7950, RFC 6587]
protokolle: [gNMI]
verwandt: [kennzahlen, snmp, flow]
stichworte: [telemetry, streaming, gNMI, OpenConfig, YANG, push, subscribe, collector, model path, 57400, pull]
---
## Why

How are the devices doing? With **SNMP** and the **metrics server**, a central place **polls** the devices – round after round, at a fixed interval ("pull"). That is simple but coarse: between two polls you see nothing, and many devices mean many polls.

**Streaming telemetry** turns this around: the device **sends** its state on its own, at a fixed rate, to a **collector** ("push", subscription). That is faster, finer-grained and offloads the devices, because no polling round is needed. This model is used under the name **gNMI** (OpenConfig).

## Model-based: fixed paths

The values carry fixed **paths** from a **data model** (YANG, RFC 7950), here in the style of **OpenConfig**:

```
/interfaces/interface[name=eth0]/state/counters/in-octets
/interfaces/interface[name=eth0]/state/counters/out-octets
/interfaces/interface[name=eth0]/state/oper-status
/system/state/up-time
```

So the collector knows what a value means – without a vendor MIB. You can view the data model in the device's **Operations** tab.

## Set up

- On the router/firewall (**Operations** tab → **Streaming telemetry**): collector address, interval, transport and the subscribed modules (none selected: all).
- On a computer, turn on the **Telemetry collector** service (**Services** tab). The latest reported values per device appear there.

## Transport

| Transport | Port | Visibility |
|---|---|---|
| TCP | 57400 | plaintext – readable in the capture (column "gNMI") |
| TLS | 57400 | encrypted – only ciphertext in the capture |

Over TLS the capture shows only ciphertext; over TCP the message is deliberately plaintext so the model is visible.

## Pull or push?

| | Pull (SNMP, metrics server) | Push (telemetry) |
|---|---|---|
| Who starts? | the server polls | the device sends |
| Resolution | per polling round | per tick, finer |
| Load with many devices | many polls | one stream per device |

## Simplification

Instead of gRPC/protobuf, leyoNET sends a readable **JSON** message each tick with a length frame like [[syslog]] over TCP (RFC 6587). Only real values from the simulation are sent. Related: [[kennzahlen]] and [[snmp]] (both pull), [[flow]] (who talks to whom).
