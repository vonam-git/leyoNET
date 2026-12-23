---
titel: Verschlüsselung und Zertifikate
kurz: Zertifikate binden einen Namen an eine Zertifizierungsstelle (CA) und machen Verschlüsselung vertrauenswürdig; der Widerruf läuft über OCSP.
reihenfolge: 27
schicht: 7 (Anwendung)
hilfe: [certs]
demos: [certificates, https]
uebungen: [certificate, https]
normen: [RFC 5280, RFC 6960, RFC 8446]
protokolle: [Zertifikate und CA (PKI)]
verwandt: [http, reverse-proxy, verschluesseltes-dns, dns, rahmen-und-pakete]
stichworte: [Zertifikat, CA, Zertifizierungsstelle, X.509, PKI, OCSP, Trust Store, TLS, HTTPS, Widerruf, Vertrauenskette]
---
## Wozu?

Zwei Dinge sollen beim Zugriff auf einen Dienst stimmen: Niemand soll **mitlesen** können, und man will sicher sein, mit dem **richtigen** Server zu reden und nicht mit einem Betrüger. Das Erste leistet **Verschlüsselung**, das Zweite leisten **Zertifikate**. Zusammen ergeben sie, was man am Schloss-Symbol des Browsers sieht.

## Die Bausteine der Verschlüsselung

| Verfahren | Idee | Wofür |
|---|---|---|
| Symmetrisch | ein gemeinsamer Schlüssel für Ver- und Entschlüsseln (z.B. AES) | schnell, grosse Datenmengen |
| Asymmetrisch | Schlüsselpaar: öffentlich (verschlüsseln/prüfen) und privat (entschlüsseln/signieren), z.B. RSA, ECC | Schlüsselaustausch, Signaturen |
| Hash | Fingerabdruck fester Länge (z.B. SHA-256), nicht umkehrbar | Unverändertheit, Signaturen |

**TLS** (Transport Layer Security, RFC 8446) kombiniert alles: Mit asymmetrischer Kryptografie handeln beide Seiten einen gemeinsamen **Sitzungsschlüssel** aus und reden danach schnell symmetrisch weiter. Damit die asymmetrische Seite dem richtigen Partner gehört, braucht es ein **Zertifikat**.

## Zertifikat (X.509, RFC 5280)

Ein Zertifikat ist ein beglaubigter Ausweis. Es enthält:

- **Betreff (Subject)** – der Name, für den es gilt, z.B. `www.schule.example`,
- **Aussteller (Issuer)** – die **CA**, die es signiert hat,
- **Seriennummer** – eindeutig bei dieser CA,
- **Gültigkeit** – von/bis (notBefore/notAfter),
- den öffentlichen Schlüssel und die Signatur der CA (in leyoNET vereinfacht weggelassen).

## Zertifizierungsstelle (CA) und Vertrauenskette

Eine **CA** hat ein **selbstsigniertes Wurzelzertifikat** (sie beglaubigt sich selbst). Ein Server erstellt einen **CSR** (Certificate Signing Request, Antrag mit seinem Namen) und schickt ihn der CA; diese stellt ein signiertes Zertifikat aus. Der Browser traut dem Server, wenn

1. das Zertifikat von einer CA stammt, deren Wurzel in seinem **Trust Store** liegt,
2. der **Name** zum aufgerufenen Host passt (auch `*.schule.example` für eine Ebene, RFC 6125),
3. das **Datum** gültig ist (nicht abgelaufen, nicht in der Zukunft),
4. das Zertifikat nicht **widerrufen** wurde.

Fehlt eines, zeigt der Browser eine Warnung statt des Schlosses. In grossen PKIs gibt es zwischen Wurzel und Server noch **Zwischen-CAs** (Kette); leyoNET nutzt der Einfachheit halber nur Wurzel → Server.

## Widerruf über OCSP (RFC 6960)

Wird ein privater Schlüssel gestohlen oder ein Server abgeschaltet, muss sein Zertifikat vor Ablauf **widerrufen** werden. Dafür fragt der Prüfer die CA: Ist Seriennummer X noch gültig? Die Antwort ist **good**, **revoked** oder **unknown**. In leyoNET geschieht das als kurze Textzeile `OCSP <Seriennummer>` über TCP 2560 – so ist der Austausch im [[rahmen-und-pakete|Mitschnitt]] sichtbar. (Echtes OCSP ist binär, signiert und läuft über HTTP; die Alternative ist eine **CRL**, eine Sperrliste.)

## HTTPS: das Zertifikat im Einsatz

Ein Webserver mit installiertem Server-Zertifikat hört zusätzlich auf **Port 443** (HTTPS). Ruft ein Browser `https://www.schule.example/` auf, läuft ein vereinfachter **TLS-Handschlag** ab:

1. Der Server zeigt sein Zertifikat vor.
2. Der Browser prüft die **Vertrauenskette** (CA im Trust Store), den **Namen** und die **Gültigkeit**.
3. Per **OCSP** fragt er, ob das Zertifikat **widerrufen** ist.
4. Stimmt alles, lädt die Seite verschlüsselt – der Browser zeigt das **Schloss**. Sonst erscheint eine **Warnung** (nicht vertraut, abgelaufen, falscher Name, widerrufen) und die Seite wird nicht geladen.

So wird aus einem Zertifikat sichtbarer Nutzen: Dasselbe Verfahren sichert auch den [[reverse-proxy|Reverse Proxy]], [[verschluesseltes-dns|DoH/DoT]], [[syslog|Syslog]] und [[telemetrie|Streaming-Telemetrie]] über TLS. Bei diesen einseitigen Datenströmen prüft die empfangende Seite das vorgezeigte Zertifikat **opportunistisch**: Sie meldet eine fehlende oder falsche Beglaubigung, bricht den Strom aber nicht ab – anders als der Browser, der eine unsichere Seite gar nicht erst lädt.

## In leyoNET

Auf einem Server unter **Dienste → Zertifikate und CA**: die CA einschalten (die Wurzel entsteht automatisch), dann Zertifikate für Namen **ausstellen** und dabei direkt **auf einem Gerät installieren** oder bei Bedarf **widerrufen**. Jedes Endgerät hat unter **Dienste → Vertrauen (CAs)** einen **Trust Store** (vertraute CAs). Das simulierte «heute» für die Gültigkeit steht im Projekt und lässt sich vorstellen, um einen **Ablauf** zu zeigen. Von einem Rechner aus prüft `ocsp <CA> <Seriennummer>` den Status; ein Aufruf von `https://…` im Browser zeigt die Prüfung mit Schloss oder Warnung. Die Zertifikate sichern [[http|HTTPS]], den [[reverse-proxy|Reverse Proxy]], [[verschluesseltes-dns|DoH/DoT]], [[syslog|Syslog]] und [[telemetrie|Streaming-Telemetrie]] über TLS.

> **Vereinfacht:** keine echten Schlüssel, Signaturen oder ASN.1/DER-Kodierung; OCSP als Text statt über HTTP und unsigniert. Es geht um das **Prinzip** – Vertrauenskette, Gültigkeit, Widerruf – nicht um die Bitdarstellung.
