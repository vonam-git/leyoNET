---
titel: Verzeichnisdienst: LDAP und Kerberos
kurz: Ein Server hält Benutzer und Gruppen zentral. Geräte melden sich per LDAP (einfache Anmeldung) oder Kerberos (einmal anmelden, Single Sign-on) an.
reihenfolge: 32
schicht: 7 (Anwendung)
hilfe: [directory]
demos: [directory]
uebungen: []
normen: [RFC 4511, RFC 4120]
verwandt: [portzugang-802-1x, it-sicherheit, dns]
stichworte: [Verzeichnisdienst, LDAP, Kerberos, KDC, Realm, bind, Single Sign-on, SSO, Ticket, TGT, Service-Ticket, AS, TGS, Benutzer, Gruppen, zentrale Anmeldung, Authentifizierung]
---
## Wozu ein Verzeichnisdienst?

In einem kleinen Netz hat jedes Gerät eigene Benutzerkonten. Das wird schnell unübersichtlich: Ein neuer Benutzer muss überall angelegt, ein Passwort überall geändert werden. Ein **Verzeichnisdienst** löst das: Benutzer und Gruppen stehen **an einer Stelle**, und die Geräte fragen dort nach, wer sich anmelden darf.

leyoNET kennt zwei Verfahren, die in echten Netzen zusammenspielen: **LDAP** für das Nachschlagen und die einfache Anmeldung, **Kerberos** für die Anmeldung mit Tickets (Single Sign-on).

> **Vereinfacht für den Unterricht:** «Schlüssel» und «Tickets» sind SHA-256-Werte, kein echtes AES, und es gibt kein BER/ASN.1. Das Passwort reist nur zu Lehrzwecken – wie bei der SIP- und [[portzugang-802-1x|EAP]]-Anmeldung. Nicht für echte Geheimnisse.

## LDAP: nachschlagen und einfach anmelden

**LDAP** (Lightweight Directory Access Protocol, RFC 4511) ist ein Verzeichnis wie ein Telefonbuch: Einträge mit Eigenschaften, geordnet nach einem Namen (Distinguished Name). Zwei Schritte genügen hier:

1. **bind** – die einfache Anmeldung: Das Gerät schickt Benutzer und Passwort. Der Server antwortet mit `success` (0) oder `invalidCredentials` (49).
2. **search** – die Suche: Das Gerät fragt nach dem Benutzer und erhält dessen **Gruppen** zurück.

Im Mitschnitt: `bindRequest`/`bindResponse`, danach `searchRequest`/`searchResponse` (Filterwort `ldap`). Falsches Passwort und unbekannter Benutzer ergeben **dieselbe** Antwort `invalidCredentials` – der Server verrät nicht, welches von beidem falsch war.

## Kerberos: einmal anmelden, Tickets nutzen

**Kerberos** (RFC 4120) vermeidet, dass das Passwort bei jedem Dienst erneut gebraucht wird. Der Verzeichnisdienst wirkt als **KDC** (Key Distribution Center) mit zwei Teilen:

| Austausch | Kurz | Ergebnis |
|---|---|---|
| **AS** (Authentication Service) | AS-REQ → AS-REP | Das Gerät weist mit dem Passwort nach, dass es der Benutzer ist (Pre-Authentication), und erhält ein **Ticket-Granting Ticket (TGT)**. |
| **TGS** (Ticket-Granting Service) | TGS-REQ → TGS-REP | Mit dem TGT holt das Gerät ein **Service-Ticket** für einen Dienst – **ohne** das Passwort erneut zu senden. |

Das ist **Single Sign-on**: einmal anmelden, dann viele Dienste nutzen. Der genutzte Dienst könnte das Service-Ticket mit dem Schlüssel prüfen, den er mit dem KDC teilt – ganz ohne Rückfrage beim KDC.

Im Mitschnitt: `AS-REQ`/`AS-REP`, dann `TGS-REQ`/`TGS-REP` (Filterwort `kerberos`). Das Passwort steht in **keiner** Nachricht; es reist nur ein Nachweis (Pre-Authentication) und danach Tickets.

## Einrichten in leyoNET

- **Server** (Reiter «Dienste» → Verzeichnis): **Realm** (Bereich, z.B. «EXAMPLE»), Hauptgeheimnis und die **Benutzer** mit Passwort und Gruppen. LDAP und Kerberos lassen sich einzeln ein- oder ausschalten.
- **Endgerät** (Reiter «Allgemein» → Zentrale Anmeldung): Adresse des Dienstes, Realm, Benutzer, Passwort und das **Verfahren** (LDAP oder Kerberos). Beim Start meldet sich das Gerät zentral an; das Ergebnis steht in der Konsole und im Gerätezustand.

Zum Ausprobieren gibt es die Demo **«Verzeichnisdienst: LDAP und Kerberos»**: Ein Rechner meldet sich per LDAP an und erfährt seine Gruppen, ein zweiter per Kerberos mit Tickets. Auf der Befehlszeile eines Geräts zeigt **`directory`** (oder `directory status`), ob die zentrale Anmeldung geklappt hat (Benutzer, Bereich, Verfahren, Gruppen bzw. Kerberos-Ticket). Die Übung **«Zentrale Anmeldung mit Verzeichnisdienst»** im Aufgabenkatalog lässt das selbst einrichten und prüft es automatisch.

## Sicherheit

- Bei Kerberos reist das Passwort nie; Tickets sind aus dem KDC-Geheimnis abgeleitet und ohne dieses nicht fälschbar.
- Bei LDAP reist das Passwort zur einfachen Anmeldung (wie beim echten simple bind) – in der Praxis darum nur über [[ipsec-vpn|TLS]]. Der Dissektor zeigt es nicht im Klartext.
- Eine zentrale Stelle für Benutzer ist bequem, aber auch ein lohnendes Ziel: Fällt der Verzeichnisdienst aus oder wird übernommen, betrifft das alle Geräte.
