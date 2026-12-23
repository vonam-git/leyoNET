---
titel: Verschlüsseltes DNS (DoH und DoT)
kurz: Klassisches DNS läuft im Klartext über UDP 53 – jeder auf dem Weg sieht den gefragten Namen. DNS over HTTPS (DoH, TCP 443) und DNS over TLS (DoT, TCP 853) verstecken die Abfrage in einer TLS-Verbindung.
reihenfolge: 22.5
schicht: 7 (Anwendung)
hilfe: [encdns]
demos: [securedns]
uebungen: [secure-dns]
normen: [RFC 8484, RFC 7858, RFC 6960]
verwandt: [dns, http, tcp, zertifikate]
stichworte: [verschlüsseltes DNS, DoH, DoT, DNS over HTTPS, DNS over TLS, RFC 8484, RFC 7858, Datenschutz, TLS, Zensur, doh, dot, Zertifikat, OCSP]
---
## Das Problem mit klassischem DNS

Jede Verbindung beginnt mit einer Namensauflösung: Bevor der Browser `web.schule.example` erreicht, fragt er seinen [[dns|DNS-Server]], welche Adresse dazugehört. Diese Frage läuft bei klassischem DNS **im Klartext über UDP 53**. Im [[rahmen-und-pakete|Mitschnitt]] – und für jeden Router, jeden WLAN-Betreiber und jeden Provider auf dem Weg – steht der gefragte Name offen da. So lässt sich mitlesen, welche Seiten jemand besucht, oder einzelne Namen gezielt blockieren (Zensur) oder fälschen.

## Zwei Lösungen

Verschlüsseltes DNS steckt dieselbe Frage in eine [[tcp|TCP]]-Verbindung mit **TLS**:

| | Transport | Port | Norm |
|---|---|---|---|
| **DoT** (DNS over TLS) | eigene TLS-Verbindung | TCP 853 | RFC 7858 |
| **DoH** (DNS over HTTPS) | als [[http|HTTP]]-Anfrage (`/dns-query`) über TLS | TCP 443 | RFC 8484 |

**DoT** hat einen eigenen, gut erkennbaren Port – eine Firewall kann es leicht sperren. **DoH** sieht dagegen aus wie normaler Web-Verkehr (Port 443), geht also durch fast jede Firewall und ist kaum zu unterscheiden. Beide erreichen dasselbe: Der gefragte Name ist von aussen nicht mehr lesbar.

## In leyoNET

**Anbieten** (auf dem DNS-Server, Reiter **Dienste → DNS → Verschlüsseltes DNS**, ab Funktionsprofil 4):

- **DoH** und/oder **DoT** zusätzlich zur klassischen Auflösung einschalten.

**Abfragen** (auf einem Endgerät, Befehlszeile):

```
doh 192.168.10.53 web.schule.example
dot 192.168.10.53 web.schule.example
```

Der Server antwortet mit der Adresse. Der Lerneffekt steckt im Mitschnitt: Stell `nslookup` (klassisch, UDP 53) neben `doh`/`dot`. Beim klassischen DNS siehst du den Namen; bei DoH und DoT erscheint nur **TLS** mit Geheimtext.

## Henne und Ei

Ein Gerät kennt den verschlüsselten DNS-Server über seine **Adresse** (in leyoNET wird sie beim Befehl direkt angegeben). Das ist kein Zufall: Um den Server über seinen *Namen* zu finden, bräuchte man schon wieder DNS – also klassisches, unverschlüsseltes. Darum ist der erste Kontakt (Bootstrap) in der Praxis entweder eine feste Adresse oder eine klassische Auflösung.

## Zertifikat des Servers prüfen

Verschlüsselung allein genügt nicht: Man will auch sicher sein, mit dem **richtigen** DNS-Server zu reden. Hat der Server ein installiertes **Server-Zertifikat** (von einer [[zertifikate|CA]]), zeigt er es beim Verbindungsaufbau vor. Der Client prüft dann wie der Browser, ob die ausstellende CA **vertraut** wird und das Zertifikat nicht **widerrufen** ist (über OCSP) – sonst bricht er ab, ohne die Antwort zu verwenden. Weil der Server hier meist über seine **Adresse** angesprochen wird (siehe Bootstrap oben), entfällt die Namensprüfung; Vertrauen und Widerruf werden aber geprüft. Ohne Zertifikat bleibt es beim rein opportunistischen TLS.

## Grenzen und Einordnung

leyoNET bildet DoH und DoT **vereinfacht** nach: Der Verbindungsaufbau ist echt und als TLS markiert (im Mitschnitt nur Geheimtext). Ein installiertes Zertifikat wird vorgezeigt und geprüft (Vertrauen, Widerruf), aber ohne echte TLS-Aushandlung und ohne Signaturprüfung. Nicht nachgebildet sind die binäre DNS-Nachrichtenkodierung und HTTP/2. Das Ziel ist der Vergleich: **gleiche Antwort, aber der Name bleibt verborgen.**

Verwandt: [[dns]] (die Grundlagen), [[zertifikate|Zertifikate]] (die Prüfung), [[http]] (DoH ist HTTP über TLS), [[tcp]] (der Transport).
