---
titel: Bluetooth Low Energy (BLE)
kurz: Low-power radio for sensors – a peripheral advertises and offers its values as GATT services, a central reads them. No pairing.
reihenfolge: 5.6
schicht: 1 und 2
hilfe: [ble]
demos: [ble]
uebungen: [ble-sensor]
protokolle: [Bluetooth Low Energy]
verwandt: [bluetooth, wlan, rahmen-und-pakete]
stichworte: [BLE, Bluetooth Low Energy, GATT, Advertising, ADV_IND, Notify, Sensor, Peripheral, Central, Characteristic]
---
## Purpose

Small, battery-powered devices – a temperature sensor, a fitness band, a beacon – should report a reading now and then, yet run for **years** on a coin cell. That is what **Bluetooth Low Energy** (BLE) is for, the low-power part of Bluetooth. It shares the 2.4 GHz band with classic [[bluetooth|Bluetooth]] but is a separate mode: short radio contacts, little data, long sleep.

## Roles: peripheral and central

- A **peripheral** (here the **sensor**) regularly sends short **advertising** packets (ADV_IND): "I am here, I offer these services."
- A **central** (smartphone, notebook, PC) listens, **connects** and reads.
- Unlike classic Bluetooth there is **no pairing**: advertising and reading work right away, as soon as both are in range.

## GATT: services and characteristics

The data is organised by **GATT** (Generic Attribute Profile): a service (e.g. "Temperature") holds one or more **characteristics** with a value. The central can **read** a characteristic (ATT Read) or **subscribe to notifications** (Notify) – then the peripheral pushes every change on its own.

## In leyoNET

- Bluetooth LE is available on the **sensor** (peripheral) and on **smartphone, notebook, PC** (central). Switch it on in the **BLE** tab.
- A **BLE link** (cable tool → Bluetooth LE) connects exactly one sensor to one central; it is only up when both are switched on and in range.
- The sensor offers the GATT services **Temperature** and **Battery**. While the simulation runs, read it in the central's "BLE" tab with **Read** (or `ble read <sensor>`); subscribe to notifications with **Subscribe** (`ble notify <sensor>`).
- **Visible in the capture** (filter "BLE"): the sensor's **advertising** (ADV_IND), the central's **Connect Request**, the **ATT Read** of the values and the **ATT Notification** (Notify).

## Boundaries

BLE is defined in the **Bluetooth Core Specification** (Bluetooth SIG), not in the old IEEE standard. leyoNET models only the **principle**: advertising, roles, GATT reads and notify. Simplified, the readings are fixed and there is only one service profile (temperature + battery); encryption and real power saving are not modelled.
