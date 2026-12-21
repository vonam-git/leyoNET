---
titel: Leitungskodierung und Oszilloskop
kurz: Wie aus Bits ein Signal auf dem Kabel wird – NRZ, NRZI, Manchester (10BASE-T) und MLT-3 (100BASE-TX) – und wie das Oszilloskop in leyoNET die Kurve zeigt.
reihenfolge: 7.5
schicht: 1 (Bitübertragung)
hilfe: [signal]
normen: [IEEE 802.3]
verwandt: [medien, ethernet-mac, datenrate]
stichworte: [Leitungskodierung, Signal, Oszilloskop, NRZ, NRZI, Manchester, MLT-3, Bitübertragung, Präambel, SFD, selbsttaktend, 10BASE-T, 100BASE-TX, Elektroniker]
---
## Von Bits zu Spannung

Auf der untersten Schicht sind Daten keine Nullen und Einsen, sondern ein **Signal** – eine Spannung, die sich über die Zeit ändert. Die **Leitungskodierung** legt fest, wie ein Bit als Pegel oder Pegelwechsel aussieht. Gute Codes sorgen dafür, dass der Empfänger den **Takt** zurückgewinnen kann (genug Flanken) und dass kein Gleichanteil entsteht.

## Vier Verfahren

| Code | Regel | Einsatz |
|---|---|---|
| NRZ | 1 = hoch, 0 = tief (ein Pegel je Bit) | einfache serielle Leitungen |
| NRZI | Wechsel bei 1, halten bei 0 | u.a. in 8b/10b-Ketten |
| Manchester | Wechsel in der Bitmitte (1 = tief→hoch, 0 = hoch→tief) | 10BASE-T (IEEE 802.3 Klausel 14) |
| MLT-3 | drei Stufen −1/0/+1, Schritt bei jeder 1 | 100BASE-TX |

**NRZ** ist am einfachsten, verliert aber bei vielen gleichen Bits den Takt (keine Flanken). **Manchester** ist **selbsttaktend** – in jeder Bitmitte liegt eine Flanke –, braucht dafür aber die doppelte Bandbreite. **MLT-3** verteilt die Energie auf tiefere Frequenzen, damit 100 Mbit/s über gewöhnliche Kupferkabel passen.

## Präambel und SFD

Ein Ethernet-Rahmen beginnt mit der **Präambel** (sieben Bytes `0x55`, also `10101010…`) und dem **SFD** (`0xD5`). Das regelmässige Muster gibt dem Empfänger Zeit, sich auf den Takt einzuschwingen; das SFD markiert den Start des Rahmens.

## Das Oszilloskop in leyoNET

In der Ebene **Elektroniker** (im Funktionsumfang einzuschalten) zeigt der Kabel-Inspektor ein **Oszilloskop**. Es erzeugt die Kurve aus den Bytes (Muster als Hex, z.B. `55 55 D5`), lässt den **Leitungscode** wählen und bietet Regler für **Zeitbasis** (sichtbare Bits), **Verstärkung**, **Trigger** (erste Flanke) und **Startbit**. Das Bit-Raster zeigt die Bitgrenzen.

Vereinfacht: ein ideales, sauberes Signal – **keine** Analog-Effekte (Rauschen, Dämpfung, Reflexionen, Jitter). Der gewählte Code ist eine Lern-Idealisierung, nicht zwingend die PHY der eingestellten Geschwindigkeit.
