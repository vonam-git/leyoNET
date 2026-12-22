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

In the **Electronics** layer (enable it in the feature set) the cable inspector shows an **oscilloscope**. It builds the trace from the bytes (pattern as hex, e.g. `55 55 D5`), lets you choose the **line code** and offers controls for **time base** (visible bits), **gain**, **bit rate**, **trigger** (first edge) and **start bit**. The bit grid marks the bit boundaries.

Below the screen it shows **measurements**: **Vpp** (peak-to-peak voltage, at a didactic nominal amplitude of ±1 V; in “Realistic” mode it drops through attenuation and noise), the **bit duration** = 1 / bit rate and the **symbol rate** in baud. At 10 Mbit/s one bit lasts 100 ns. The symbol rate is the bit rate times the signalling steps per bit: equal to the bit rate for NRZ, NRZI and MLT-3 (10 MBd), but **twice as high for Manchester** (20 MBd), because each bit consists of two half-steps – the price of self-clocking.

The chosen code is a teaching idealisation, not necessarily the PHY of the configured speed.

## From the ideal to the real signal

In the basic mode the oscilloscope shows an **ideal, clean** trace. The **“Realistic” (simplified)** mode overlays the main analog effects that change a signal on its way:

- **Attenuation:** The longer and worse the cable, the smaller the amplitude. Eventually the signal barely rises above the baseline.
- **Rise time / bandwidth limiting:** A cable cannot switch arbitrarily fast. The sharp edges get **rounded** – here modelled as a one-pole low-pass (RC), the classic cause of smeared edges on copper.
- **Jitter:** The edges do not arrive exactly on the clock but wobble slightly back and forth in time. With too much jitter the receiver samples at the wrong moment.
- **Reflection:** At an impedance mismatch (a bad connector, an open end) part of the signal is thrown back and overlaps as a delayed echo.
- **Noise:** Interference adds random fluctuation on top of the signal. With too much noise the receiver can no longer read the bits reliably.

The ideal trace stays visible **dashed** for comparison; the **“From cable”** button takes the values from the configured **cable length** (in the cable inspector). The closer the length to the medium's limit (twisted pair ~100 m, fibre much further), the stronger the effects. If no length is set, the cable loss is used instead. This makes it clear why length and data rate are limited and what good line codes are for.

The **cable length** also matters in the simulation: a longer cable increases the **propagation delay** with which a frame arrives.

The **eye diagram** overlays many bit periods. A wide-open “eye” means the receiver can tell the bits apart clearly; the more attenuation and noise, the narrower the eye, until it closes and bit errors appear.

Everything is **didactically simplified** and not a physically exact line simulation: the effects show the right relationships, but not the exact values of a specific cable.
