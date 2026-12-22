---
titel: Leitungskodierung und Oszilloskop
kurz: Wie aus Bits ein Signal auf dem Kabel wird – NRZ, NRZI, Manchester (10BASE-T) und MLT-3 (100BASE-TX) – und wie das Oszilloskop in leyoNET die Kurve zeigt.
reihenfolge: 7.5
schicht: 1 (Bitübertragung)
hilfe: [signal]
normen: [IEEE 802.3, IEEE 802.5, ITU-T G.703]
verwandt: [medien, ethernet-mac, datenrate]
stichworte: [Leitungskodierung, Signal, Oszilloskop, NRZ, NRZI, Manchester, Differential Manchester, MLT-3, AMI, 4B5B, Bitübertragung, Präambel, SFD, selbsttaktend, 10BASE-T, 100BASE-TX, Elektroniker]
---
## Von Bits zu Spannung

Auf der untersten Schicht sind Daten keine Nullen und Einsen, sondern ein **Signal** – eine Spannung, die sich über die Zeit ändert. Die **Leitungskodierung** legt fest, wie ein Bit als Pegel oder Pegelwechsel aussieht. Gute Codes sorgen dafür, dass der Empfänger den **Takt** zurückgewinnen kann (genug Flanken) und dass kein Gleichanteil entsteht.

## Die Verfahren

| Code | Regel | Einsatz |
|---|---|---|
| NRZ | 1 = hoch, 0 = tief (ein Pegel je Bit) | einfache serielle Leitungen |
| NRZI | Wechsel bei 1, halten bei 0 | u.a. in 8b/10b-Ketten |
| Manchester | Wechsel in der Bitmitte (1 = tief→hoch, 0 = hoch→tief) | 10BASE-T (IEEE 802.3 Klausel 14) |
| Differential Manchester | immer Wechsel in der Mitte, bei 0 zusätzlich am Anfang | Token Ring (IEEE 802.5) |
| MLT-3 | drei Stufen −1/0/+1, Schritt bei jeder 1 | 100BASE-TX |
| AMI | bipolar: 0 = Ruhe, 1 = abwechselnd +/− | T1/E1 (ITU-T G.703) |
| 4B5B | je 4 Datenbits → 5 Leitungsbits, danach MLT-3 | 100BASE-TX (IEEE 802.3 Klausel 25) |

**NRZ** ist am einfachsten, verliert aber bei vielen gleichen Bits den Takt (keine Flanken). **Manchester** und **Differential Manchester** sind **selbsttaktend** – in jeder Bitmitte liegt eine Flanke –, brauchen dafür aber die doppelte Bandbreite. **AMI** vermeidet einen Gleichanteil, indem sich die Polarität der Einsen abwechselt. **MLT-3** verteilt die Energie auf tiefere Frequenzen, damit 100 Mbit/s über gewöhnliche Kupferkabel passen. **4B5B** ist ein **Blockcode**: er bläht die Daten um 25 % auf (4 → 5 Bit), sorgt so für genug Flanken und reserviert Steuersymbole; 100BASE-TX schickt die 4B5B-Bits anschliessend mit MLT-3. Darum liegt die Symbolrate (125 MBd) über der Datenrate (100 Mbit/s).

## Präambel und SFD

Ein Ethernet-Rahmen beginnt mit der **Präambel** (sieben Bytes `0x55`, also `10101010…`) und dem **SFD** (`0xD5`). Das regelmässige Muster gibt dem Empfänger Zeit, sich auf den Takt einzuschwingen; das SFD markiert den Start des Rahmens.

## Das Oszilloskop in leyoNET

In der Ebene **Elektroniker** (im Funktionsumfang einzuschalten) zeigt der Kabel-Inspektor ein **Oszilloskop**. Es erzeugt die Kurve aus den Bytes (Muster als Hex, z.B. `55 55 D5`), lässt den **Leitungscode** wählen und bietet Regler für **Zeitbasis** (sichtbare Bits), **Verstärkung**, **Bitrate**, **Trigger** (erste Flanke) und **Startbit**. Das Bit-Raster zeigt die Bitgrenzen.

Unter dem Schirm stehen **Messwerte**: **Vpp** (Spitze-Spitze-Spannung, bei einer didaktischen Nennamplitude von ±1 V; im Modus «Realistisch» sinkt sie durch Dämpfung und Rauschen), die **Bitdauer** = 1 / Bitrate und die **Symbolrate** in Baud. Bei 10 Mbit/s dauert ein Bit 100 ns. Die Symbolrate ist die Bitrate mal den Teilschritten je Bit: bei NRZ, NRZI und MLT-3 gleich der Bitrate (10 MBd), bei **Manchester doppelt so hoch** (20 MBd), weil jedes Bit aus zwei Halbschritten besteht – der Preis für die Selbsttaktung.

Der gewählte Code ist eine Lern-Idealisierung, nicht zwingend die PHY der eingestellten Geschwindigkeit.

## Vom idealen zum realen Signal

Im Grundmodus zeigt das Oszilloskop eine **ideale, saubere** Kurve. Der Modus **«Realistisch» (vereinfacht)** legt die wichtigsten Analog-Effekte darüber, die ein Signal unterwegs verändern:

- **Dämpfung:** Je länger und schlechter das Kabel, desto kleiner wird die Amplitude. Irgendwann hebt sich das Signal kaum noch vom Grundpegel ab.
- **Anstiegszeit / Bandbegrenzung:** Ein Kabel kann nicht beliebig schnell umschalten. Die scharfen Kanten werden **abgerundet** – hier modelliert als einpoliger Tiefpass (RC-Glied), die klassische Ursache verschliffener Flanken auf Kupfer.
- **Jitter:** Die Flanken kommen nicht exakt im Takt, sondern zittern zeitlich ein wenig vor und zurück. Zu viel Jitter und der Empfänger tastet im falschen Moment ab.
- **Reflexion:** An einem Impedanzsprung (schlechte Steckverbindung, offenes Ende) wird ein Teil des Signals zurückgeworfen und überlagert sich verzögert als Echo.
- **Rauschen:** Störungen überlagern das Signal als zufälliges Zittern. Zu viel Rauschen und der Empfänger erkennt die Bits nicht mehr sicher.

Die ideale Kurve bleibt dabei **gestrichelt** zum Vergleich sichtbar; der Knopf **«Vom Kabel»** übernimmt die Werte aus der eingestellten **Kabellänge** (im Kabel-Inspektor). Je näher die Länge an der Grenze des Mediums liegt (Twisted-Pair ~100 m, Glasfaser viel weiter), desto stärker die Effekte. Ist keine Länge gesetzt, dient stattdessen der Kabelverlust als Vorgabe. So wird sichtbar, warum es Grenzen für Länge und Datenrate gibt und wozu gute Leitungscodes dienen.

Die **Kabellänge** wirkt auch in der Simulation: ein längeres Kabel erhöht die **Laufzeit** (Verzögerung), mit der ein Rahmen ankommt.

Das **Augendiagramm** legt viele Bitabschnitte übereinander. Ein weit offenes «Auge» bedeutet, dass der Empfänger die Bits klar unterscheiden kann; je mehr Dämpfung und Rauschen, desto enger wird das Auge, bis es sich schliesst und Bitfehler entstehen.

Alles ist **didaktisch vereinfacht** und keine physikalisch exakte Leitungssimulation: die Effekte zeigen die richtigen Zusammenhänge, aber nicht die exakten Werte eines bestimmten Kabels.
