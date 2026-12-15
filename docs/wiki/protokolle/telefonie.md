---
titel: Telefonie über IP (SIP und RTP)
kurz: Wie ein IP-Telefon ein Gespräch aufbaut (SIP, SDP), die Sprache überträgt (RTP mit G.711) und woran man die Qualität misst (Verlust, Laufzeit, Jitter).
reihenfolge: 27.5
schicht: 7 (Anwendung, über UDP)
hilfe: [voip, pbx]
demos: [voipQos, sipProvider, pbx, voiceVlan, sipCrypto]
uebungen: [voip-qos, buero-einrichten, tel-a1-gruppe, tel-a2-combox, tel-a3-waehlplan, tel-a4-halten, tel-b1-trunk, tel-b2-alg, tel-b3-voicevlan, tel-c1-codec, tel-verbund]
normen: [RFC 3261, RFC 3264, RFC 3515, RFC 3581, RFC 3842, RFC 6665, RFC 7616, RFC 8760, RFC 8866, RFC 3550, RFC 3551, RFC 3711, RFC 4568, RFC 4856, ITU-T G.711, ITU-T G.729, ITU-T G.107, ITU-T G.113, ITU-T G.114, ITU-T E.164, ITU-T Q.23]
protokolle: [SIP, SDP, RTP]
verwandt: [qos, ip-telefon, udp, poe]
---
## Zwei Protokolle, zwei Aufgaben

Ein Telefongespräch über das Datennetz braucht zwei Dinge: Jemand muss das Gespräch **aufbauen** (wer ruft wen an, wo ist das andere Telefon, welcher Codec?) und dann muss die **Sprache** fliessen. Dafür gibt es zwei Protokolle:

| Aufgabe | Protokoll | Transport |
|---|---|---|
| Anmelden, Anrufen, Auflegen | SIP (RFC 3261) mit SDP (RFC 8866) | UDP 5060, Text wie HTTP |
| Sprache | RTP (RFC 3550) | UDP, hier Port 4000, alle 20 ms ein Paket |

## Telefonanlage

Die Telefonanlage (in leyoNET ein Dienst auf einem Server) ist **Registrar** und **Proxy**. Beim Start meldet sich jedes Telefon mit `REGISTER` an: «Nummer 201 erreichst du unter 192.168.1.21.» Ruft jemand die 201 an, schaut die Anlage nach und leitet die Anfrage weiter. Ohne Anlage kann ein Telefon auch direkt eine IP-Adresse anrufen.

## Ablauf eines Anrufs

```
Telefon 201          Telefonanlage          Telefon 202
   │── INVITE (SDP) ───▶│── INVITE (SDP) ───▶│
   │◀── 180 Ringing ────│◀── 180 Ringing ────│   es klingelt
   │◀── 200 OK (SDP) ───│◀── 200 OK (SDP) ───│   abgenommen
   │── ACK ────────────▶│── ACK ────────────▶│
   │◀═══════════ RTP (Sprache, beide Richtungen) ══════════▶│
   │── BYE ────────────▶│── BYE ────────────▶│   aufgelegt
   │◀── 200 OK ─────────│◀── 200 OK ─────────│
```

Im INVITE und im 200 OK steht ein **SDP**-Teil: `c=IN IP4 192.168.1.21` (wohin die Sprache gehen soll), `m=audio 4000 RTP/AVP 0 8 18` (Port und angebotene Codecs als Payload Types, siehe unten). Die Antworten finden über die **Via**-Zeilen den Weg zurück.

## Sprache mit RTP

G.711 (ITU-T) tastet die Sprache 8000-mal pro Sekunde ab, ein Byte je Abtastwert: 64 kbit/s. Alle 20 ms entsteht ein Paket mit 160 Bytes Sprache. Der RTP-Kopf (12 Bytes) trägt:

| Feld | Bedeutung |
|---|---|
| Version, Payload Type | 2, Typ 0 = PCMU (G.711 µ-law, RFC 3551) |
| Sequenznummer | +1 je Paket: Daran erkennt der Empfänger Verluste und falsche Reihenfolge |
| Zeitstempel | +160 je Paket (Abtastwerte): wann gesprochen wurde |
| SSRC | Kennung der Quelle |

Mit allen Köpfen (RTP 12, UDP 8, IP 20, Ethernet 18 Bytes) braucht ein Gespräch rund **87 kbit/s je Richtung**, nicht 64.

## Codecs

| Codec | Payload Type | Sprache | Bytes je 20 ms | mit RTP/UDP/IP | bester MOS |
|---|---|---|---|---|---|
| G.711 µ-law (PCMU) | 0 | 64 kbit/s | 160 | 80 kbit/s | etwa 4.4 |
| G.711 A-law (PCMA) | 8 | 64 kbit/s | 160 | 80 kbit/s | etwa 4.4 |
| G.729 | 18 | 8 kbit/s | 20 | 24 kbit/s | etwa 4.1 |

Der Anrufer bietet im SDP seine Codecs an (`m=audio 4000 RTP/AVP 0 8 18` mit je einer Zeile `a=rtpmap`). Der Angerufene nimmt den ersten aus dem Angebot, den er auch kann, und antwortet nur mit diesem (Offer/Answer, RFC 3264). Gibt es keinen gemeinsamen, antwortet er **488 Not Acceptable Here**.

Bei G.729 machen die Köpfe zwei Drittel des Pakets aus. Trotzdem braucht ein Gespräch nur ein Drittel der Bandbreite von G.711; dafür klingt es etwas schlechter und braucht mehr Rechenleistung.

## Qualität

| Grösse | gut | schlecht | Warum |
|---|---|---|---|
| Laufzeit in eine Richtung | bis 150 ms (ITU-T G.114) | über 400 ms | Man fällt sich ins Wort |
| Verlust | bis 1 % | über 5 % | Silben fehlen |
| Jitter | bis 30 ms | über 60 ms | Der Puffer im Telefon läuft leer oder über |

**MOS** (Mean Opinion Score) fasst alles in einer Note von 1 bis 5 zusammen, wie sie Testpersonen vergeben würden. Das Telefon schätzt ihn mit dem **E-Modell** (ITU-T G.107): Es rechnet einen R-Faktor (höchstens 93.2), zieht für Laufzeit (inkl. 20 ms Paketierung, Codec und Jitter-Puffer) und für den Codec mit seinem Verlust etwas ab (Werte aus ITU-T G.113) und rechnet R in MOS um. Ab 4.3 ist es sehr gut, ab 3.6 sind die meisten zufrieden, unter 3.1 viele nicht.

**Jitter** ist die Schwankung der Laufzeit. RFC 3550 rechnet sie fortlaufend: J = J + (|D| − J) / 16, wobei D der Unterschied der Laufzeit zweier aufeinanderfolgender Pakete ist. Ein Telefon zeigt nach dem Gespräch alle drei Werte.

Steht eine Leitung im Stau, leidet die Sprache zuerst: Sie wartet hinter grossen Datenpaketen. Abhilfe schafft [[qos]].

## SIP-Provider und NAT

Zu Hause steht keine Telefonanlage: Das Telefon meldet sich direkt beim **SIP-Provider** im Internet an, mit seiner Festnetznummer (bis 15 Ziffern nach ITU-T E.164). Seit der Umstellung auf All IP telefonieren in der Schweiz alle Festnetzanschlüsse so. Dazwischen steht die Internet-Box mit NAT, und das macht zwei Probleme:

- **Signalisierung:** Das Telefon schreibt seine private Adresse (192.168.1.100) in die SIP-Nachricht. Der Provider antwortet deshalb an die Adresse und den Port, von denen das REGISTER wirklich kam (`received` und `rport`, RFC 3581). Über diesen Eintrag in der NAT-Tabelle erreicht er das Telefon auch für einen ankommenden Anruf.
- **Sprache:** Im SDP steht ebenfalls die private Adresse. Der Provider ersetzt sie durch seine eigene und leitet die RTP-Pakete weiter (**Media-Relay**, wie ein Session Border Controller). Ziel ist jeweils die Adresse, von der die Gegenseite sendet (symmetrisches RTP).

So kommen Gespräche zwischen zwei Heimnetzen zustande, auch wenn beide dieselben privaten Adressen haben.

**SIP-ALG als Fehlerquelle:** Viele Router haben ein «SIP Application Layer Gateway» eingeschaltet. Es ersetzt die private Adresse im SDP selbst durch die öffentliche, öffnet aber keinen Port für die Sprache. Der Provider sieht keine private Adresse mehr, hält das Telefon für direkt erreichbar und schickt die Sprache an einen Port, den das NAT nicht kennt: Es klingelt, man spricht, aber der Ton kommt nur in eine Richtung. Abhilfe: SIP-ALG ausschalten.

## SIP-Trunk

Eine Firmen-Telefonanlage meldet sich beim Provider nicht mit einer Nummer an, sondern mit einem **Konto** für den ganzen Nummernblock (SIP-Trunk). Die Anmeldung läuft mit **Digest** (RFC 8760, aufbauend auf RFC 7616):

1. Die Anlage schickt REGISTER ohne Anmeldung.
2. Der Provider antwortet `401 Unauthorized` mit `WWW-Authenticate: Digest realm=…, nonce=…, algorithm=SHA-256`.
3. Die Anlage rechnet `H(H(Benutzer:Realm:Passwort):Nonce:H(Methode:URI))` und schickt das Ergebnis im Header `Authorization`.
4. Der Provider rechnet dasselbe mit dem gespeicherten Passwort. Stimmt es, folgt 200 OK, sonst 403.

Das Passwort geht so nie über die Leitung, und weil jeder Nonce nur einmal gilt, nützt ein mitgeschnittener Hash nichts. **Durchwahl (DDI):** Der Block 0441234 gehört der Firma; nach aussen ist der Absender Präfix + Nebenstelle (0441234202), von aussen nimmt die Anlage das Präfix weg und lässt die Nebenstelle klingeln. Unbekannte Durchwahlen gehen an die Hauptnummer.

## Verbund: zwei Anlagen koppeln

Zwei Standorte mit je eigener Telefonanlage lassen sich **direkt** über einen SIP-Trunk verbinden – ohne Provider dazwischen. Dazu ist jede Anlage für die andere beides zugleich:

- **Trunk-Konto** (`accounts`): damit sich die Gegenstelle anmelden darf (Benutzer, Passwort, Durchwahl-Block).
- **Trunk-Client** (`trunk`): damit sie selbst dorthin anrufen kann (Adresse der Gegenstelle, Benutzer, Passwort, eigene Durchwahl).

Beide Anlagen melden sich gegenseitig per Digest an. Ein **Wählplan** schickt die fremden Nummern auf den Trunk. Mit je einer Standortvorwahl (z.B. Bern 70, Zürich 80) wählt man von Bern 80 + Nebenstelle und von Zürich 70 + Nebenstelle; die empfangende Anlage schneidet ihre eigene Vorwahl (die Durchwahl) vorne ab und lässt die Nebenstelle klingeln. Eigene Nebenstellen erreicht jede Anlage direkt, ohne Wählplan. So bleiben die internen Nummernpläne gleich, und trotzdem ruft jeder jeden an. Übung: «Telefonie: zwei Standorte verbinden».

## Voice-VLAN

Im Büro hängt der PC oft hinter dem Telefon am selben Switch-Port. Damit die Sprache trotzdem getrennt und bevorzugt läuft, bekommt der Port ein **Voice-VLAN**: Der Switch meldet es per **LLDP-MED** (IEEE 802.1AB mit ANSI/TIA-1057) in der «Network Policy» zusammen mit Priorität 5 und DSCP 46. Das Telefon sendet danach mit 802.1Q-Tag im Voice-VLAN und holt dort per DHCP eine Adresse; der PC sendet ohne Tag und bleibt im Daten-VLAN. Siehe auch [[vlan]].

## Funktionen der Telefonanlage

Eine Firmen-Telefonanlage kann mehr als vermitteln. Sie entscheidet der Reihe nach, wohin ein Anruf geht:

| Funktion | Was passiert | SIP |
|---|---|---|
| **Rufgruppe** (Sammelnummer, z.B. 200 Empfang) | Alle Mitglieder klingeln gleichzeitig; wer zuerst abnimmt, hat das Gespräch. Oder der Reihe nach, je die Klingeldauer. | INVITE an alle, den anderen CANCEL (487) |
| **Umleitung immer** | Anrufe gehen sofort an ein anderes Ziel. | 181 Call Is Being Forwarded |
| **Umleitung bei besetzt** | Das Telefon telefoniert schon oder hat «Nicht stören» an. | 486 Busy Here, dann neues Ziel |
| **Umleitung bei keiner Antwort** | Nach der Klingeldauer (z.B. 10 s) geht der Anruf weiter. | CANCEL, dann neues Ziel |
| **Combox** (Nummer z.B. 800) | Über eine Umleitung nimmt sie eine Nachricht auf; direkt gewählt hört man die eigenen Nachrichten ab. | 200 OK von der Anlage, NOTIFY message-summary (RFC 3842) |
| **Wählplan** | Nummern ausserhalb der Anlage: nach aussen (SIP-Trunk) oder gesperrt. | 403 Forbidden bzw. weiter zum Trunk |

Der **Wählplan** arbeitet mit Mustern: Ziffern, X für eine beliebige Ziffer, ein Punkt am Ende für beliebig viele weitere. Die erste passende Regel gilt, deshalb steht `0900.` (sperren) vor `0.` (nach aussen). **Notrufe** (112, 117, 118, 144) brauchen eine eigene Regel, weil sie ohne Null gewählt werden.

### Halten und Weiterverbinden

- **Halten:** Das Telefon schickt ein neues INVITE im selben Gespräch (re-INVITE) mit `a=sendonly` im SDP (RFC 3264). Die Gegenseite antwortet mit `a=recvonly`, beide hören auf, Sprache zu senden. Zurückholen: wieder `a=sendrecv`.
- **Weiterverbinden ohne Rückfrage:** Das Telefon schickt `REFER` mit `Refer-To: <sip:203@…>` (RFC 3515). Die Gegenseite antwortet `202 Accepted`, meldet mit `NOTIFY` den Stand und wählt dann selbst das neue Ziel. Das weiterverbindende Telefon legt auf.

### Hörprobe

Das Telefon in leyoNET spielt Wähltöne (DTMF nach ITU-T Q.23), Rufton und Besetztton ab und hat eine **Hörprobe**: eine synthetische Stimme, die wie im echten Telefon mit G.711 µ-law kodiert wird. Jedes 20-ms-Stück gehört zu einem RTP-Paket der Simulation. Ging das Paket verloren oder kam es später als 60 ms nach dem schnellsten an (der **Jitter-Puffer** wartet nicht länger), fehlt das Stück. So hört man den Unterschied zwischen 0 % und 5 % Verlust.

## Verschlüsselung (TLS und SRTP)

SIP und RTP sind von Haus aus Klartext: Wer mitschneidet, liest Rufnummern, SDP-Adressen und könnte die Sprache zusammensetzen. Dagegen gibt es zwei Bausteine:

- **SIPS über TLS**: Die Signalisierung läuft in einem TLS-Tunnel (Port 5061). Der Mitschnitt zeigt nur verschlüsselte Anwendungsdaten. TLS ist Punkt-zu-Punkt: Das Telefon verschlüsselt zur Anlage, die Anlage zum nächsten Telefon – sie liest und routet SIP dazwischen selbst.
- **SRTP** (RFC 3711): Die Sprache wird verschlüsselt. Der RTP-Kopf (Sequenznummer, Zeitstempel, SSRC) bleibt lesbar, damit der Empfänger die Pakete zuordnen kann; Nutzlast und ein HMAC-SHA1-Anhang sind geschützt. Der Schlüssel wird im SDP ausgehandelt (`a=crypto`, RFC 4568); das Medienformat heisst dann `RTP/SAVP`.

In leyoNET schaltet man beides mit einem Häkchen ein (Telefon: «Verschlüsselt (TLS/SRTP)», Anlage: «Verschlüsselte Signalisierung»). Beide Seiten müssen es können, sonst wird unverschlüsselt telefoniert. In der Paketliste steht dann **TLS** bzw. **SRTP**, und die Details zeigen nur Chiffrat. Die Simulation rechnet intern im Klartext weiter (es gibt keine echten Schlüssel) – es geht darum, zu zeigen, was auf der Leitung sichtbar bleibt und was nicht.

## Gebührenbetrug (Angriff zum Anschauen)

Eine Telefonanlage ohne Nebenstellen-Passwörter nimmt jede Anmeldung an. Ein fremdes Gerät im Netz kann sich dann als Nebenstelle ausgeben und auf Firmenkosten telefonieren – das nennt man **Gebührenbetrug** (englisch *toll fraud*). In leyoNET lässt sich das vorführen: Man stellt ein Gerät auf «Angreifer (nur Simulation)» und wählt den Angriff **Gebührenbetrug**. Der Angreifer versucht, sich bei der Anlage als eine von einigen häufigen Nebenstellen anzumelden, und probiert dazu nur schwache Standard-Passwörter.

- **Ohne Nebenstellen-Passwörter** gelingt die Anmeldung sofort: Der Angreifer ist «drin» und könnte Gespräche aufbauen.
- **Mit starken Nebenstellen-Passwörtern** verlangt die Anlage eine Digest-Anmeldung (401 mit Nonce, SHA-256 wie beim Trunk). Das geratene Passwort passt nicht, die Anlage antwortet mit 403, und jeder Fehlversuch geht als **SIPFAIL** ans Syslog. Der Angriff läuft ins Leere und ist sichtbar protokolliert.

Die Abwehr ist also dieselbe wie oben: Nebenstellen mit starkem Passwort einrichten (Reiter «Nebenstellen» der Anlage). Alles läuft nur in der Simulation; es entsteht nie ein echtes Paket.

## In leyoNET

- Telefon: Einstellungen → Telefonie: Rufnummer und Adresse der Anlage bzw. des SIP-Providers. In der Simulation öffnet ein Doppelklick das **Telefon** mit Wähltastatur: Nummer eingeben, Anrufen, Auflegen. Auf der Befehlszeile: `call 202`, `call 192.168.1.22`, `hangup`.
- SIP-Provider: ein Server mit öffentlicher Adresse und eingeschalteter Telefonanlage; hinter NAT leitet er die Sprache selbst weiter.
- Server: Einstellungen → Telefonie → «Telefonanlage einschalten»; dort stehen in der Simulation die angemeldeten Nummern. Darunter: Combox, Klingeldauer, Rufgruppen, Umleitungen und Wählplan (mit «Vorlage Schweiz»), in der Simulation die Combox-Nachrichten.
- Telefonanlage: SIP-Trunk (Provider, Benutzer, Passwort, Durchwahl-Präfix, Hauptnummer), als Provider «Trunk-Konten» und **Nebenstellen-Passwörter**: dann meldet sich jedes Telefon mit Digest an und nur angemeldete Nebenstellen dürfen anrufen (Schutz vor Gebührenbetrug). Router: Häkchen «SIP-ALG» im Bereich NAT. Switch: Feld «Voice» je Access-Port oder `switchport voice vlan 20`.
- Telefon: **Codecs** (alle mit G.711 zuerst, alle mit G.729 zuerst, oder nur einer). Nach dem Gespräch zeigt das Telefon Codec, Bandbreite je Richtung und MOS.
- Telefonanlage: **Anrufliste (CDR)** mit Zeit, von, an, wer abgenommen hat, Weg (intern, nach aussen mit angezeigter Nummer, von aussen, Combox), Ergebnis, Dauer und Codec; «Als CSV speichern».
- Telefon: «Von selbst abnehmen» (aus = klingelt, bis man «Annehmen» drückt) und «Nicht stören». Im Telefon: Annehmen, Ablehnen, Halten, Weiterverbinden, Ton, Hörprobe; das Briefsymbol zeigt neue Nachrichten.
- Übungsreihe **Telefonie** (eigener Reiter im Übungskatalog) und Prüfbaustein «Anruf landet richtig»: wer abnimmt, wenn ein Telefon nicht da oder besetzt ist.
- Telefon und Anlage: «Verschlüsselt (TLS/SRTP)». Dann steht in der Paketliste TLS bzw. SRTP, und die Details zeigen nur Chiffrat.
- Paketliste: Filter `sip` oder `rtp`; die Bytes zeigen den SIP-Text und den RTP-Kopf.
- Prüfbaustein «Telefongespräch», auf Wunsch unter Last und mit einem Mindest-MOS.
