---
titel: Line coding and oscilloscope
kurz: How bits become a signal on the cable – NRZ, NRZI, Manchester (10BASE-T) and MLT-3 (100BASE-TX) – and how the oscilloscope in leyoNET shows the trace.
reihenfolge: 7.5
schicht: 1 (Physical)
hilfe: [signal]
normen: [IEEE 802.3]
verwandt: [medien, ethernet-mac, datenrate]
stichworte: [line coding, signal, oscilloscope, NRZ, NRZI, Manchester, MLT-3, physical layer, preamble, SFD, self-clocking, 10BASE-T, 100BASE-TX, electronics]
---
## From bits to voltage

At the lowest layer data is not zeros and ones but a **signal** – a voltage that changes over time. The **line coding** defines how a bit appears as a level or a level change. Good codes let the receiver recover the **clock** (enough edges) and avoid a DC component.

## Four schemes

| Code | Rule | Use |
|---|---|---|
| NRZ | 1 = high, 0 = low (one level per bit) | simple serial links |
| NRZI | toggle on 1, hold on 0 | e.g. in 8b/10b chains |
| Manchester | transition at mid-bit (1 = low→high, 0 = high→low) | 10BASE-T (IEEE 802.3 clause 14) |
| MLT-3 | three levels −1/0/+1, step on each 1 | 100BASE-TX |

**NRZ** is the simplest but loses the clock on long runs of equal bits (no edges). **Manchester** is **self-clocking** – there is an edge at every mid-bit – at the cost of twice the bandwidth. **MLT-3** shifts the energy to lower frequencies so that 100 Mbit/s fit over ordinary copper.

## Preamble and SFD

An Ethernet frame starts with the **preamble** (seven bytes `0x55`, i.e. `10101010…`) and the **SFD** (`0xD5`). The regular pattern gives the receiver time to lock onto the clock; the SFD marks the start of the frame.

## The oscilloscope in leyoNET

In the **Electronics** layer (enable it in the feature set) the cable inspector shows an **oscilloscope**. It builds the trace from the bytes (pattern as hex, e.g. `55 55 D5`), lets you choose the **line code** and offers controls for **time base** (visible bits), **gain**, **trigger** (first edge) and **start bit**. The bit grid marks the bit boundaries.

Simplified: an ideal, clean signal – **no** analog effects (noise, attenuation, reflections, jitter). The chosen code is a teaching idealisation, not necessarily the PHY of the configured speed.
