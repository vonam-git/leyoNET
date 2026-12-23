---
titel: Bluetooth (IEEE 802.15.1)
kurz: Short-range radio between two paired devices – without an access point. Smartphone, notebook, PC and printer pair with a code and then talk directly.
stichworte: [Bluetooth, 802.15.1, pairing, bonding, piconet, short-range radio, PAN, BD_ADDR, pairing code, PIN]
---
## Why

Two devices want to exchange data quickly and without network infrastructure – the smartphone with the notebook, the notebook with the printer. **Bluetooth** (IEEE 802.15.1, "classic") is short-range radio in the 2.4 GHz band with a short range (class 2, about 10 m). Unlike [[wlan|Wi-Fi]] there is **no access point**: the devices talk directly to each other.

## Pairing

Before two devices talk, they must be **paired** (bonded):

1. Both switch Bluetooth on and are thus visible for the **inquiry**.
2. You pick the other device and confirm the **same pairing code** (PIN/passkey, often "0000") on both sides.
3. Afterwards each remembers the other's **Bluetooth address** (BD_ADDR, 48 bits like a MAC). This binding stays.

Only a **paired** couple in range sets up a link; then data flows.

## In leyoNET

- Bluetooth is available on **smartphone, notebook, PC and printer**. In the **Bluetooth** tab switch it on, set a name and a pairing code.
- **Pair:** under "In range" pick a device and press "Pair". This only works if both share the **same code** and are close enough; afterwards they appear under "Paired" on both.
- A **Bluetooth link** (cable tool → Bluetooth) between two devices is only active when both are switched on, **paired** and in range – otherwise the line shows the reason (not paired, Bluetooth off, out of range).
- The range is much shorter than Wi-Fi: move a device away and the link drops.
- **Visible in the capture:** on power-on the device with the smaller number sets up the link. The packet capture (filter "BLUETOOTH") shows the control messages **Paging**, **Connection Request**, **Authentication (Link Key)** and **Connection Complete** – so you can see what happens between pairing and data flow.
- **Send a file:** while the simulation runs, the "Bluetooth" tab has a "Send file" button (or the command `bluetooth send <device> <file>`). The file is pushed to the paired device via **OBEX Object Push**; the capture shows **OBEX Connect**, **OBEX Put** (name and size) and **OBEX Success**.
- **Print:** if the peer is a **Bluetooth printer**, the button is "Print" (or `bluetooth print <printer> <document>`). The print job uses the **Basic Printing Profile (BPP)**; the capture shows OBEX Connect (service BPP), **Print Job** and **Job Complete**.

## Piconet

One device (the **master**) can be connected to several devices at the same time (the **slaves**). This small star topology is a **piconet**: one master and up to seven active slaves. Each slave has only one link – to the master.

- In leyoNET you give the master several interfaces (device settings) and pair it with each slave.
- In the capture the master sets up the link to each slave (Paging … Connection Complete), recognisable by the same source address (the master's BD_ADDR).

## Boundaries

"Bluetooth" is a trademark of the Bluetooth SIG; the technology used here matches the old IEEE standard 802.15.1, while the current technology is in the **Bluetooth Core Specification**. leyoNET uses no logo and models only the **principle**: pairing, short range, direct radio. Simplified: one radio channel per pairing, no real frequency hopping (FHSS) and no payload encryption. Low-power [[ble|Bluetooth Low Energy]] is a separate mode of operation (sensors, GATT).
