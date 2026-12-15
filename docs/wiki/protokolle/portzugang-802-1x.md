---
titel: Portbasierter Netzzugang: 802.1X mit RADIUS
kurz: Ein Switch-Port gibt erst frei, wenn sich das Gerät per EAP am RADIUS-Server angemeldet hat. Supplicant, Authenticator und Server im Zusammenspiel.
reihenfolge: 31
schicht: 2 (Sicherung)
hilfe: [dot1x]
demos: [dot1x]
uebungen: [sec-dot1x]
normen: [IEEE 802.1X, RFC 2865, RFC 3579, RFC 3580, RFC 3748, RFC 1994]
verwandt: [switch-sicherheit, it-sicherheit, vlan, syslog]
stichworte: [802.1X, dot1x, Portzugang, Network Access Control, NAC, RADIUS, EAP, EAPOL, EAP-MD5, Supplicant, Authenticator, Access-Request, Access-Accept, Access-Reject, Access-Challenge, Dynamisches VLAN, Port-Freigabe, Anmeldung am Switch]
---
## Wozu eine Anmeldung am Port?

[[switch-sicherheit]] begrenzt, **wie viele** MAC-Adressen an einem Port erlaubt sind, und prüft DHCP-Antworten. Beides sagt aber nichts darüber, **wer** dort steckt. Wer eine freie Dose findet, ist im Netz. **802.1X** (IEEE 802.1X) dreht das um: Ein Zugangsport bleibt gesperrt, bis sich das angeschlossene Gerät **angemeldet** hat. Erst nach erfolgreicher Anmeldung gehen ARP, DHCP und IP durch.

Das ist portbasierte Netzzugangskontrolle (Network Access Control). Sie wird auch im WLAN genutzt (WPA2/3-Enterprise); leyoNET simuliert die verkabelte Variante.

## Drei Rollen

| Rolle | Gerät | Aufgabe |
|---|---|---|
| **Supplicant** | Endgerät (PC, Notebook) | meldet sich mit Benutzer und Passwort an |
| **Authenticator** | Switch-Port | öffnet oder sperrt den Port, trägt die Anmeldung weiter |
| **Authentifizierungsserver** | [[it-sicherheit|RADIUS-Server]] | entscheidet, wer darf |

Der Switch selbst kennt keine Passwörter. Er reicht die Anmeldung nur durch – die Entscheidung trifft der **RADIUS-Server** (RFC 2865). So gibt es eine einzige Stelle für alle Benutzer.

## Der Ablauf

```
Supplicant            Authenticator (Switch)        RADIUS-Server
    | --- EAPOL-Start ------> |                            |
    | <-- EAP-Request/Id ---- |                            |
    | --- EAP-Response/Id --> | --- Access-Request ------> |
    |                         | <-- Access-Challenge ----- |   (MD5-Challenge)
    | <-- EAP-Request/MD5 --- |                            |
    | --- EAP-Response/MD5 -> | --- Access-Request ------> |
    |                         | <-- Access-Accept -------- |   (Port auf)
    | <-- EAP-Success ------- |                            |
```

- **EAPOL** (EAP over LAN, EtherType 0x888E) läuft zwischen Supplicant und Switch. Mehr braucht ein gesperrter Port nicht durchzulassen.
- **EAP** (RFC 3748) ist der Rahmen; die Prüfung hier ist **EAP-MD5** (RFC 1994): Der Server schickt eine Zufallszahl (Challenge), das Endgerät antwortet mit einem Hash aus Challenge und Passwort. Das Passwort selbst wandert nie über die Leitung.
- **RADIUS** (RFC 2865, EAP-Transport nach RFC 3579) trägt die EAP-Nachrichten zwischen Switch und Server, geschützt durch das gemeinsame Geheimnis. Bei Erfolg kommt **Access-Accept** und der Port öffnet, sonst **Access-Reject** und er bleibt zu.

Stimmt das Passwort nicht, schickt der Server **Access-Reject**, der Switch meldet **EAP-Failure**, und der Port bleibt gesperrt.

## Dynamisches VLAN

Der Server kann im Access-Accept gleich das **VLAN** mitgeben (RFC 3580). Dann landet der Port automatisch im richtigen VLAN – Gäste ins Gast-VLAN, Mitarbeitende ins Büro-VLAN, ohne dass jemand den Port von Hand umstellt.

## In leyoNET

- **RADIUS-Server**: Rechner öffnen, Reiter **Dienste → RADIUS**. Geheimnis vergeben, Benutzer (Name, Passwort, optional VLAN) anlegen.
- **Switch**: Reiter **Schutz**. Adresse des RADIUS-Servers und dasselbe Geheimnis eintragen, dann **802.1X** am Zugangsport ankreuzen. Die Spalte **Anmeldung** zeigt, wer angemeldet ist.
- **Endgerät**: Reiter **Allgemein → 802.1X-Anmeldung**. Benutzer und Passwort eintragen.

Im Mitschnitt (Filter `eapol or radius`) sieht man die ganze Anmeldung, in der Byteansicht die EAPOL- und RADIUS-Felder.

```
Switch(config)# radius-server host 192.168.1.5 key r-geheim
Switch(config)# dot1x system-auth-control
Switch(config)# interface fa0/1
Switch(config-if)# dot1x port-control auto
Switch# show authentication sessions
```

## Grenzen der Simulation

leyoNET zeigt EAP-MD5, weil es ohne Zertifikate auskommt und sich gut im Unterricht nachvollziehen lässt. In echten Netzen nimmt man heute **EAP-TLS** oder **PEAP** mit Zertifikaten; der MD5-Hash steht hier stellvertretend für eine kryptografische Prüfung (wie beim [[ssh|SSH-]] und SIP-Digest in leyoNET).
