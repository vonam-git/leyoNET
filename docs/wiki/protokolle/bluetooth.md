---
titel: Bluetooth (IEEE 802.15.1)
kurz: Nahbereichsfunk zwischen zwei gekoppelten Geräten – ohne Access Point. Smartphone, Notebook, PC und Drucker koppeln sich mit einem Code und reden dann direkt miteinander.
reihenfolge: 5.5
schicht: 1 und 2
hilfe: [bluetooth]
demos: [bluetooth, bluetoothFile, bluetoothPrint, bluetoothPiconet]
uebungen: [bluetooth-pair, bluetooth-datei, bluetooth-druck, bluetooth-piconet]
normen: [IEEE 802.15.1]
protokolle: [Bluetooth BR/EDR]
verwandt: [wlan, access-point, ethernet-mac, rahmen-und-pakete]
stichworte: [Bluetooth, 802.15.1, Pairing, Kopplung, Bonding, Piconet, Nahbereichsfunk, PAN, BD_ADDR, Kopplungscode, PIN]
---
## Wozu

Zwei Geräte sollen schnell und ohne Netz-Infrastruktur Daten tauschen – das Smartphone mit dem Notebook, das Notebook mit dem Drucker. **Bluetooth** (IEEE 802.15.1, «klassisch») ist Nahbereichsfunk im 2,4-GHz-Band mit kurzer Reichweite (Klasse 2, rund 10 m). Anders als beim [[wlan|WLAN]] gibt es **keinen Access Point**: die Geräte reden direkt miteinander.

## Koppeln (Pairing)

Bevor zwei Geräte reden, müssen sie **gekoppelt** (gebondet) werden:

1. Beide schalten Bluetooth ein und sind damit für die **Suche** (Inquiry) sichtbar.
2. Man wählt das Gegengerät und bestätigt auf beiden Seiten denselben **Kopplungscode** (PIN/Passkey, oft «0000»).
3. Danach merken sich beide die **Bluetooth-Adresse** (BD_ADDR, 48 Bit wie eine MAC) der Gegenstelle. Diese Bindung bleibt bestehen.

Erst ein **gekoppeltes** Paar in Reichweite baut eine Verbindung auf; dann fliessen Daten.

## In leyoNET

- Bluetooth gibt es bei **Smartphone, Notebook, PC und Drucker**. Im Reiter **Bluetooth** einschalten, Name und Kopplungscode setzen.
- **Koppeln:** Unter «In Reichweite» ein Gerät wählen und «Koppeln». Das klappt nur, wenn beide **denselben Code** haben und nah genug beieinander sind; danach stehen sie bei beiden unter «Gekoppelt».
- Eine **Bluetooth-Verbindung** (Kabelwerkzeug → Bluetooth) zwischen zwei Geräten ist nur aktiv, wenn beide eingeschaltet, **gekoppelt** und in Reichweite sind – sonst zeigt die Leitung den Grund (nicht gekoppelt, Bluetooth aus, ausser Reichweite).
- Die Reichweite ist deutlich kürzer als beim WLAN: schiebt man ein Gerät weg, bricht die Verbindung ab.
- **Im Mitschnitt sichtbar:** Beim Einschalten baut die Gegenstelle mit der kleineren Gerätenummer die Verbindung auf. Im Paketmitschnitt (Filter «BLUETOOTH») erscheinen die Steuermeldungen **Paging**, **Connection Request**, **Authentication (Link Key)** und **Connection Complete** – so sieht man, was zwischen Kopplung und Datenfluss passiert.
- **Datei senden:** Bei laufender Simulation gibt es im Reiter «Bluetooth» einen Knopf «Datei senden» (oder den Befehl `bluetooth send <Gerät> <Datei>`). Die Datei geht per **OBEX Object Push** ans gekoppelte Gerät; im Mitschnitt stehen **OBEX Connect**, **OBEX Put** (Name und Grösse) und **OBEX Success**.
- **Drucken:** Ist die Gegenstelle ein **Bluetooth-Drucker**, heisst der Knopf «Drucken» (oder `bluetooth print <Drucker> <Dokument>`). Der Druckauftrag läuft über das **Basic Printing Profile (BPP)**; im Mitschnitt stehen OBEX Connect (Dienst BPP), **Print Job** und **Job Complete**.

## Piconet

Ein Gerät (der **Master**) kann mit mehreren Geräten gleichzeitig verbunden sein (den **Slaves**). Diese kleine Sterntopologie heisst **Piconet**: ein Master und bis zu sieben aktive Slaves. Jeder Slave hat nur eine Verbindung – zum Master.

- In leyoNET gibt man dem Master dafür mehrere Anschlüsse (Geräteeinstellungen) und koppelt ihn mit jedem Slave.
- Im Mitschnitt baut der Master zu jedem Slave die Verbindung auf (Paging … Connection Complete), erkennbar an derselben Absenderadresse (BD_ADDR des Masters).

## Abgrenzung

«Bluetooth» ist eine Marke der Bluetooth SIG; die hier verwendete Technik entspricht dem alten IEEE-Standard 802.15.1, die aktuelle Technik steht in der **Bluetooth Core Specification**. leyoNET nutzt kein Logo und bildet nur das **Prinzip** ab: Kopplung, kurze Reichweite, direkter Funk. Vereinfacht: ein Funkkanal je Kopplung, kein echter Frequenzsprung (FHSS) und keine Verschlüsselung der Nutzdaten. Das stromsparende [[ble|Bluetooth Low Energy]] ist eine eigene Betriebsart (Sensoren, GATT).
