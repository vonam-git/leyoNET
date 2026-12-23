---
titel: BLE-Sensor
kurz: Kleines, stromsparendes Bluetooth-Low-Energy-Gerät (z.B. Temperatursensor). Peripheriegerät mit GATT-Diensten, das eine Zentrale ausliest.
symbol: sensor
reihenfolge: 2.95
schicht: 1 und 2
hilfe: [device.sensor]
verwandt: [ble, bluetooth]
---
## Wozu

Ein **BLE-Sensor** ist ein kleines, batteriebetriebenes Gerät – etwa ein Temperatursensor oder ein Beacon –, das über [[ble|Bluetooth Low Energy]] funkt. Es ist ein **Peripheriegerät**: Es sendet Advertising und bietet seine Messwerte als GATT-Dienste (Temperatur, Batterie) an. Ausgelesen wird es von einer **Zentrale** (Smartphone, Notebook, PC).

## So setzt du es ein

1. Den Sensor aus dem Shop (Kategorie **Endgeräte**) auf die Fläche ziehen.
2. Mit einer Zentrale über eine **Bluetooth-LE-Verbindung** (Kabelwerkzeug → Bluetooth LE) verbinden. Der Sensor hat kein Kabel und keine IP-Adresse.
3. An beiden Geräten im Reiter **BLE** einschalten (kein Pairing nötig).
4. Bei laufender Simulation die Zentrale öffnen und den Sensor **lesen** (oder `ble read <Sensor>`).
