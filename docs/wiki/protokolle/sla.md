---
titel: Verfügbarkeit messen (IP SLA)
kurz: Ein Router schickt regelmässig einen ICMP-Echo an ein Ziel und misst Erreichbarkeit, Laufzeit, Jitter und Verlust über die Zeit – so fällt ein Ausfall früh auf.
reihenfolge: 78.8
schicht: 3 (Vermittlung)
hilfe: [sla]
demos: [sla]
uebungen: [sla-ping]
normen: [RFC 792]
verwandt: [kennzahlen, snmp, flow]
stichworte: [IP SLA, Verfügbarkeit, Probe, synthetisch, ICMP, Echo, RTT, Laufzeit, Jitter, Verlust, ip sla, icmp-echo, Monitoring, SLA]
---
## Wozu

Ist ein Dienst erreichbar – und wie schnell? Wer das nur von Hand prüft, merkt einen Ausfall oft erst, wenn sich jemand meldet. Eine **synthetische Probe** (verbreitet unter dem Namen «IP SLA») misst es **laufend**: Der Router schickt in festem Abstand einen **ICMP-Echo** (RFC 792) an ein Ziel und hält fest, ob und wie schnell geantwortet wurde.

## Was gemessen wird

| Grösse | Bedeutung |
|---|---|
| Erreichbarkeit | Antwortet das Ziel? (ja/nein je Messung) |
| Laufzeit (RTT) | Zeit bis zur Antwort, letzte und mittlere |
| Jitter | wie stark die Laufzeit zwischen Messungen schwankt |
| Verlust | Anteil der Messungen ohne Antwort |

Aus dem Verlauf wird eine **Verfügbarkeit** über die Zeit – die Grundlage für Kennzahlen («99,9 %») und Alarme.

## In leyoNET

Einrichten (Reiter **Betrieb** des Routers, oder Befehlszeile):

```
ip sla 1 icmp-echo 192.168.10.30
ip sla 1 frequency 5
```

- `show ip sla` zeigt Erreichbarkeit, Laufzeit (letzte/mittlere), Jitter und Verlust.
- `no ip sla 1` entfernt die Probe. Im Reiter Betrieb gibt es dafür ein kleines Formular (Ziel, Intervall) mit Live-Anzeige.

## Grenzen und Einordnung

«IP SLA» ist eine **Hersteller-Funktion** ohne eigene Norm; die Messung selbst ist ein normaler ICMP-Echo (RFC 792). leyoNET bildet den Grundfall nach: **eine Probe je Ziel**, nur ICMP-Echo (kein eigener UDP-/TCP-Jitter-Betrieb), auf Routern und Firewalls.

Verwandt: [[kennzahlen]] holt Messwerte von Diensten ab (Pull), [[snmp]] fragt Geräte ab, [[flow]] zeigt Mengen statt Erreichbarkeit. IP SLA beantwortet gezielt: «Lebt dieses Ziel noch, und wie schnell?»
