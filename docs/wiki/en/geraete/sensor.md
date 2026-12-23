---
titel: BLE sensor
kurz: A small, low-power Bluetooth Low Energy device (e.g. a temperature sensor). A peripheral with GATT services that a central reads.
---
## What for

A **BLE sensor** is a small, battery-powered device – for example a temperature sensor or a beacon – that talks over [[ble|Bluetooth Low Energy]]. It is a **peripheral**: it advertises and offers its readings as GATT services (temperature, battery). It is read by a **central** (smartphone, notebook, PC).

## How to use it

1. Drag the sensor from the shop (category **End devices**) onto the canvas.
2. Connect it to a central over a **Bluetooth LE link** (cable tool → Bluetooth LE). The sensor has no cable and no IP address.
3. Switch it on in the **BLE** tab on both devices (no pairing needed).
4. While the simulation runs, open the central and **read** the sensor (or `ble read <sensor>`).
