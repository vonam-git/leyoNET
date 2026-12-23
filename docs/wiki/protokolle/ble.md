---
titel: Bluetooth Low Energy (BLE)
kurz: Stromsparfunk für Sensoren – ein Peripheriegerät sendet Advertising und bietet seine Werte als GATT-Dienste an, eine Zentrale liest sie. Ohne Pairing.
reihenfolge: 5.6
schicht: 1 und 2
hilfe: [ble]
demos: [ble]
uebungen: [ble-sensor]
protokolle: [Bluetooth Low Energy]
verwandt: [bluetooth, wlan, rahmen-und-pakete]
stichworte: [BLE, Bluetooth Low Energy, GATT, Advertising, ADV_IND, Notify, Sensor, Peripheriegerät, Zentrale, Characteristic]
---
## Wozu

Kleine, batteriebetriebene Geräte – ein Temperatursensor, ein Fitnessband, ein Beacon – sollen ab und zu einen Messwert melden, aber **jahrelang** mit einer Knopfzelle auskommen. Dafür gibt es **Bluetooth Low Energy** (BLE), den stromsparenden Teil von Bluetooth. Es teilt sich das 2,4-GHz-Band mit dem klassischen [[bluetooth|Bluetooth]], ist aber ein eigener Betrieb: kurze Funkkontakte, wenig Daten, lange Schlafphasen.

## Rollen: Peripheriegerät und Zentrale

- Ein **Peripheriegerät** (hier der **Sensor**) sendet regelmässig kurze **Advertising**-Pakete (ADV_IND): «Ich bin da, ich biete diese Dienste.»
- Eine **Zentrale** (Smartphone, Notebook, PC) hört zu, **verbindet** sich und liest.
- Anders als beim klassischen Bluetooth braucht es **kein Pairing**: Advertising und Lesen gehen sofort, sobald beide in Reichweite sind.

## GATT: Dienste und Merkmale

Die Daten sind nach **GATT** (Generic Attribute Profile) geordnet: ein Dienst (z.B. «Temperatur») enthält ein oder mehrere **Merkmale** (Characteristics) mit einem Wert. Die Zentrale kann ein Merkmal **lesen** (ATT Read) oder **Benachrichtigungen abonnieren** (Notify) – dann schickt das Peripheriegerät jede Änderung von sich aus.

## In leyoNET

- Bluetooth LE gibt es beim **Sensor** (Peripheriegerät) und bei **Smartphone, Notebook, PC** (Zentrale). Im Reiter **BLE** einschalten.
- Eine **BLE-Verbindung** (Kabelwerkzeug → Bluetooth LE) verbindet genau einen Sensor mit einer Zentrale; sie ist nur aktiv, wenn beide eingeschaltet und in Reichweite sind.
- Der Sensor bietet die GATT-Dienste **Temperatur** und **Batterie**. Bei laufender Simulation liest man ihn im Reiter «BLE» der Zentrale mit **Lesen** (oder `ble read <Sensor>`), Benachrichtigungen abonniert man mit **Abonnieren** (`ble notify <Sensor>`).
- **Im Mitschnitt sichtbar** (Filter «BLE»): das **Advertising** (ADV_IND) des Sensors, der **Connect Request** der Zentrale, die **ATT Read** der Werte und die **ATT Notification** (Notify).

## Abgrenzung

BLE steht in der **Bluetooth Core Specification** (Bluetooth SIG), nicht im alten IEEE-Standard. leyoNET bildet nur das **Prinzip** ab: Advertising, Rollen, GATT-Lesen und Notify. Vereinfacht sind die Messwerte fest und es gibt nur ein Dienstprofil (Temperatur + Batterie); Verschlüsselung und echtes Energiesparen sind nicht nachgebildet.
