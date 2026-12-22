---
titel: Port mirroring (SPAN)
kurz: The switch copies the frames of a source port to a destination port where an analyser captures them – inspecting traffic without rerouting it.
stichworte: [SPAN, port mirroring, monitor, monitor session, analyser, capture, source port, destination port, rx, tx, Switched Port Analyzer]
---
## Why

A switch normally delivers a frame only to the port the destination hangs on. An **analyser** on another port therefore does not see that traffic – unlike the old hub, where everyone saw everything. **Port mirroring** (SPAN, *Switched Port Analyzer*) solves this: the switch **copies** the frames of a **source port** to a **destination port** where the analyser captures them. This lets you inspect traffic **without rerouting it**.

You need this for troubleshooting ("what really goes over this port?") and for security analysis (an IDS reads along).

## How it works

- **Source port:** whose frames are copied. The **direction** selects whether **received** (rx), **sent** (tx) or **both** frames are mirrored.
- **Destination port:** the analyser hangs here. It is for capturing only; normal forwarding does not run there.
- The source traffic itself is **not slowed** – only a copy is made.

## In leyoNET

Set up (switch **Operations** tab, or command line):

```
monitor session 1 source interface <port> [rx|tx|both]
monitor session 1 destination interface <port>
```

- `show monitor` lists the sessions, `no monitor session 1` removes one.
- The Operations tab offers a small form for source port, direction and destination port.
- With the **capture** (Analysis tab) on the destination port the copied traffic becomes visible – even frames not addressed to the analyser.

## Limits and context

Port mirroring is a **vendor feature** without its own standard; the syntax shown follows the common `monitor session` style. leyoNET models the basic case: **one source port per session**, no VLAN-wide mirroring. SPAN copies **within one switch**; to carry traffic across switches to a remote analyser there is RSPAN/ERSPAN (not modelled here).

Related: [[lldp]] shows **who** is on which port; SPAN shows **what** goes over a port. If you only need volumes instead of whole packets, use [[flow]] (flow data) or [[kennzahlen]].
