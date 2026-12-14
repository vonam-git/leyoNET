---
titel: Telefonie
kurz: Übungsreihe zur Firmen-Telefonanlage: Rufgruppen, Umleitungen und Combox, Wählplan mit Notrufen und Sperren, Halten und Weiterverbinden. Mit Messwerten und Hörprobe im Telefon.
reihenfolge: 5
reihe: telefonie
normen: [RFC 3261, RFC 3264, RFC 3515, RFC 3842, RFC 3550, ITU-T G.711, ITU-T G.114]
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

## Die Übungsreihe

{{reihe telefonie}}

> Im Katalog von leyoNET zeigt der Reiter **Telefonie** diese Übungen.

## Tipps für den Unterricht

- Das Telefon öffnet sich in der Simulation mit einem Doppelklick. Es spielt Wähltöne, Rufton und Besetztton; mit dem Kontrollkästchen «Ton» schaltet man sie ab (z.B. im Schulzimmer).
- Die **Hörprobe** im Telefon macht Messwerte hörbar: zuerst ein Gespräch ohne Last, dann mit der Übung «Telefonie mit QoS» unter Last ohne QoS. Die Lernenden hören die Aussetzer und sehen dazu Verlust, Laufzeit und Jitter.
- «Von selbst abnehmen» ausschalten: Dann klingelt das Telefon, und man sieht im Paketprotokoll, wie die Anlage nach der Klingeldauer CANCEL schickt und umleitet.
- Der Prüfbaustein «Anruf landet richtig» eignet sich auch für Prüfungen: Er stellt Telefone für die Prüfung auf «nicht da» oder «besetzt» und schaut, wer abnimmt.
