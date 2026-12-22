---
titel: Port-Mirroring (SPAN)
kurz: Der Switch kopiert die Rahmen eines Quellports auf einen Zielport, an dem ein Analyse-Rechner mitschneidet – Verkehr untersuchen, ohne ihn umzuleiten.
reihenfolge: 78.7
schicht: 2 (Sicherung)
hilfe: [span]
demos: [span]
uebungen: [span-mirror]
verwandt: [lldp, flow, kennzahlen]
stichworte: [SPAN, Port-Mirroring, Spiegeln, Monitor, monitor session, Analyse, Mitschnitt, Quellport, Zielport, rx, tx, Switched Port Analyzer]
---
## Wozu

Ein Switch stellt einen Rahmen normalerweise nur an den Port zu, an dem das Ziel hängt. Ein **Analyse-Rechner** an einem anderen Port sieht diesen Verkehr darum nicht – anders als früher am Hub, wo alle alles sahen. **Port-Mirroring** (englisch SPAN, *Switched Port Analyzer*) löst das: Der Switch **kopiert** die Rahmen eines **Quellports** auf einen **Zielport**, an dem der Analyse-Rechner mitschneidet. So untersucht man den Verkehr, **ohne ihn umzuleiten**.

Das braucht man für die Fehlersuche («Was läuft wirklich über diesen Port?») und für die Sicherheitsanalyse (ein IDS liest mit).

## Wie es funktioniert

- **Quellport:** dessen Rahmen kopiert werden. Mit **Richtung** wählt man, ob **empfangene** (rx), **gesendete** (tx) oder **beide** Rahmen gespiegelt werden.
- **Zielport:** dort hängt der Analyse-Rechner. Der Zielport dient nur zum Mitschneiden; das normale Weiterleiten läuft dort nicht.
- Der Quellverkehr selbst wird **nicht gebremst** – es entsteht nur eine Kopie.

## In leyoNET

Einrichten (Reiter **Betrieb** des Switches, oder Befehlszeile):

```
monitor session 1 source interface <Port> [rx|tx|both]
monitor session 1 destination interface <Port>
```

- `show monitor` zeigt die Sitzungen, `no monitor session 1` entfernt eine.
- Im Reiter **Betrieb** stellt man Quellport, Richtung und Zielport in einer kleinen Maske ein.
- Mit dem **Mitschnitt** (Reiter Analyse) am Zielport wird der kopierte Verkehr sichtbar – auch Rahmen, die gar nicht an den Analyse-Rechner gerichtet sind.

## Grenzen und Einordnung

Port-Mirroring ist eine **Hersteller-Funktion** ohne eigene Norm; die gezeigte Syntax lehnt sich an die verbreitete `monitor session`-Schreibweise an. leyoNET bildet den Grundfall nach: **ein Quellport je Sitzung**, kein VLAN-weites Spiegeln. SPAN kopiert **innerhalb eines Switches**; um Verkehr über mehrere Switches zu einem entfernten Analyse-Rechner zu tragen, gibt es RSPAN/ERSPAN (hier nicht nachgebildet).

Verwandt: [[lldp]] zeigt, **wer** an welchem Port hängt; SPAN zeigt, **was** über einen Port läuft. Wer nur Mengen statt ganzer Pakete braucht, nimmt [[flow]] (Flussdaten) oder [[kennzahlen]].
