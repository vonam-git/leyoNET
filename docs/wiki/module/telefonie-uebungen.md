---
titel: Telefonie
kurz: Übungsreihe zur Firmen-Telefonanlage: Rufgruppen, Umleitungen und Combox, Wählplan, Halten und Weiterverbinden; SIP-Trunk mit Durchwahlen, SIP-ALG als Fehlerquelle, Voice-VLAN mit LLDP-MED; Codec und MOS auf einer schmalen Leitung. Mit Messwerten und Hörprobe im Telefon.
reihenfolge: 5
reihe: telefonie
normen: [RFC 3261, RFC 3264, RFC 3515, RFC 3842, RFC 3550, RFC 8760, IEEE 802.1AB, ITU-T G.711, ITU-T G.729, ITU-T G.107, ITU-T G.114]
verwandt: [telefonie, ip-telefon, qos, poe]
---
## Worum es geht

Seit der Umstellung auf All IP telefoniert in der Schweiz jeder Anschluss über das Datennetz. In Firmen steht dafür eine Telefonanlage: Sie verbindet die Telefone im Haus, verteilt Anrufe auf Gruppen, leitet um, nimmt Nachrichten auf und entscheidet, welche Nummern hinaus dürfen. Die Reihe baut diese Anlage Schritt für Schritt auf, im gleichen kleinen Firmennetz: Telefonanlage 192.168.20.5 und vier Telefone 201 bis 204.

Die Theorie steht auf der Seite [[telefonie]], das Gerät auf [[ip-telefon]].

## Stufe A: Anlage im Haus

1. **Rufgruppe:** eine Sammelnummer für den Empfang, alle gleichzeitig oder der Reihe nach.
2. **Umleitungen und Combox:** bei besetzt, bei keiner Antwort, immer; Nachrichten aufnehmen und abhören.
3. **Wählplan:** Notrufe hinaus, Mehrwertnummern und Ausland sperren, die Reihenfolge der Regeln.
4. **Halten und Weiterverbinden:** re-INVITE mit `a=sendonly`, REFER und 202 im Paketprotokoll beobachten.

## Stufe B: Anlage am Netz

1. **SIP-Trunk mit Durchwahlen:** Die Anlage meldet sich beim Provider an. Er antwortet zuerst 401 mit einem Nonce, die Anlage schickt den Digest-Hash (SHA-256, RFC 8760); das Passwort geht nie über die Leitung. Nach aussen ist der Absender die Durchwahl (z.B. 0441234202), von aussen nimmt die Anlage das Präfix weg.
2. **Einseitiger Ton:** Fehlersuche am Router. Ein eingeschaltetes SIP-ALG schreibt die private Adresse im SDP auf die öffentliche um, öffnet aber keinen Port für die Sprache. Der Provider hält das Telefon für direkt erreichbar und schickt die Sprache ins Leere.
3. **Voice-VLAN mit LLDP-MED:** Der Switch meldet am Telefon-Port das Voice-VLAN (IEEE 802.1AB mit LLDP-MED). Das Telefon sendet mit 802.1Q-Tag und Priorität 5 und holt im VLAN 20 eine neue Adresse; der PC am selben Port bleibt im Daten-VLAN.

## Stufe C: Qualität und Sicherheit

1. **Codec für eine schmale Leitung:** Eine Filiale hängt mit 64 kbit/s an der Zentrale. G.711 braucht mit Köpfen 80 kbit/s je Richtung und bricht ein (MOS unter 3). Mit G.729 (24 kbit/s) wird das Gespräch verständlich. Dabei zeigt sich, wie Offer/Answer im SDP den Codec bestimmt: «G.729 zuerst» wirkt nur bei eigenen Anrufen.

## Die Übungsreihe

{{reihe telefonie}}

> Im Katalog von leyoNET zeigt der Reiter **Telefonie** diese Übungen.

## Tipps für den Unterricht

- Das Telefon öffnet sich in der Simulation mit einem Doppelklick. Es spielt Wähltöne, Rufton und Besetztton; mit dem Kontrollkästchen «Ton» schaltet man sie ab (z.B. im Schulzimmer).
- Die **Hörprobe** im Telefon macht Messwerte hörbar: zuerst ein Gespräch ohne Last, dann mit der Übung «Telefonie mit QoS» unter Last ohne QoS. Die Lernenden hören die Aussetzer und sehen dazu Verlust, Laufzeit und Jitter.
- «Von selbst abnehmen» ausschalten: Dann klingelt das Telefon, und man sieht im Paketprotokoll, wie die Anlage nach der Klingeldauer CANCEL schickt und umleitet.
- Der Prüfbaustein «Anruf landet richtig» eignet sich auch für Prüfungen: Er stellt Telefone für die Prüfung auf «nicht da» oder «besetzt» und schaut, wer abnimmt. Kommt beim Anrufer kein Ton an, meldet er «einseitiger Ton».
- C1 eignet sich für eine Messreihe: dasselbe Gespräch mit G.711 und mit G.729, je MOS, Verlust und Laufzeit notieren und mit der Hörprobe vergleichen. Die Anrufliste der Anlage zeigt danach, welcher Codec bei welchem Gespräch lief.
- B2 lässt sich gut zu zweit lösen: Eine Person telefoniert, die andere liest im Mitschnitt das SDP vor und nach dem Router. Die Demo «Voice-VLAN mit LLDP-MED» zeigt B3 als Führung.
