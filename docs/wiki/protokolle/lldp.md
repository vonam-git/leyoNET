---
titel: LLDP-Nachbarn (IEEE 802.1AB)
kurz: Switches, Router, Access Points und Endgeräte stellen sich an jedem Port vor (Chassis, Port, Name, Verwaltungsadresse, Fähigkeiten) und bauen eine Nachbartabelle – die Grundlage für eine automatische Netzkarte.
reihenfolge: 12.5
schicht: 2 (Sicherung)
hilfe: [lldp]
demos: [lldp, nmsMap]
uebungen: [lldp-map, nms-map]
normen: [IEEE 802.1AB]
protokolle: [LLDP]
verwandt: [telefonie, ethernet-mac, snmp]
stichworte: [LLDP, Nachbar, Topologie, Netzkarte, Chassis-ID, Port-ID, Verwaltungsadresse, show lldp neighbors, lldp run, 802.1AB, 88CC, LLDP-MED]
---
## Wozu

Welches Gerät hängt an welchem Port? Wer ist der Nachbar am anderen Ende des Kabels? **LLDP** (Link Layer Discovery Protocol, IEEE 802.1AB) beantwortet das, ohne dass man jedes Kabel von Hand verfolgt. Jeder Switch, Router, Access Point und jedes Endgerät **stellt sich** regelmässig an seinen Anschlüssen vor; die Gegenstelle merkt sich die Meldung in einer **Nachbartabelle**.

## Was gemeldet wird

Eine LLDP-Meldung (LLDPDU) enthält in einzelnen **TLVs** (Type-Length-Value) die wichtigsten Angaben:

| TLV | Inhalt |
|---|---|
| Chassis ID | Basis-MAC des Geräts |
| Port ID | der Anschluss, über den gesendet wird |
| Time To Live | wie lange der Eintrag gültig bleibt (hier 120 s) |
| System Name | Name des Geräts |
| Management Address | Verwaltungsadresse (SVI oder Anschluss), falls vorhanden |
| System Capabilities | Fähigkeiten: Bridge (Switch), Router, Station (Endgerät), WLAN-Zugangspunkt (Access Point) … |

Die Meldung **bleibt auf der Leitung**: Ziel-MAC `01:80:C2:00:00:0E`, EtherType `0x88CC`. Kein Switch leitet sie weiter – so sieht jedes Gerät nur seine **direkten** Nachbarn.

## In leyoNET

- **Einschalten** (Reiter **Betrieb** des Geräts, oder Befehlszeile): `lldp run`. Ausschalten mit `no lldp run`.
- **Anzeigen:** `show lldp neighbors` listet je Anschluss den Nachbarn mit System-Name, Haltezeit, Fähigkeit und dessen Port. Im Reiter Betrieb steht dieselbe Tabelle.
- Beide Seiten einer Leitung brauchen LLDP, damit sich die zwei Geräte in ihren Tabellen sehen.
- Im Mitschnitt zeigt der Filter `lldp` die Meldungen (alle 30 s).

Der Dienst **Überwachung** (SNMP-Manager, siehe [[snmp]]) setzt die Nachbartabellen zu einer **Netzkarte** zusammen und vergleicht sie mit dem gezeichneten Plan: Eine Leitung, die LLDP nicht sieht (weil ein Gerät LLDP aus hat), erscheint rot als «Doku nachführen». So fällt eine Lücke in der Überwachung auf. Weil auch Endgeräte und Access Points teilnehmen, deckt die Karte das ganze Netz ab.

## Abgrenzung

Verwandt ist **LLDP-MED** (ANSI/TIA-1057): Damit meldet der Switch an einem Access-Port zusätzlich das **Voice-VLAN**, und ein IP-Telefon übernimmt es (siehe [[telefonie]]). Anders als [[snmp]], das Werte **abfragt**, **verteilt** LLDP die Angaben von sich aus an die direkten Nachbarn.

Vereinfacht: die wichtigsten TLVs (nicht der volle Satz optionaler TLVs), eine Meldung je Leitung.
