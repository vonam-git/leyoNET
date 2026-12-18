# Datenschutz

leyoNET ist so gebaut, dass er **keine Personendaten** braucht und keine speichert. Dieses Dokument beschreibt, was wo verarbeitet wird, und dient Schulen als Grundlage für ihre eigene Datenschutzerklärung. Der Text im Simulator (**Hilfe → Datenschutz**) fasst dasselbe für Lernende zusammen.

> Hinweis: Dies ist eine technische Beschreibung, keine Rechtsberatung. Verantwortlich im Sinne von revDSG und DSGVO ist, wer eine Webversion betreibt (in der Regel die Schule). Bei Unsicherheit die kantonale bzw. schulinterne Datenschutzstelle beiziehen.

## Grundsätze

Das Konzept folgt dem Schweizer Datenschutzgesetz (revDSG, in Kraft seit 1.9.2023) und der EU-Datenschutz-Grundverordnung (DSGVO):

- **Datenvermeidung** (Art. 6 Abs. 2 revDSG, Art. 5 Abs. 1 lit. c DSGVO): keine Konten, keine Namen, keine E-Mail-Adressen, keine Geräte-Kennungen, kein Tracking, keine Analyse-Dienste, keine Werbung, keine Cookies, keine externen Schriften oder CDNs.
- **Datenschutz durch Technikgestaltung und Voreinstellungen** (Art. 7 revDSG, Art. 25 DSGVO): Die lokale Datei und die Desktop-Version können technisch keine Verbindung aufbauen (Content-Security-Policy `connect-src 'none'`). Die Webversion spricht ausschliesslich mit dem eigenen Server (`connect-src 'self'`).
- **Speicherbegrenzung**: Alles auf dem Server hat ein Ablaufdatum und wird automatisch gelöscht.
- **Zweckbindung**: Gespeichert wird nur, was für die Übung nötig ist: die Netzwerk-Konfiguration.

## Lokale Datei und Desktop-Version

| Was | Wo | Dauer |
|---|---|---|
| Aktuelles Projekt (Autosave) inkl. Snapshots | IndexedDB im Browserprofil bzw. im App-Datenordner | bis «Neues Netz» oder Löschen der Browserdaten |
| Sprache, Darstellung (hell/dunkel), Funktionsprofil bzw. Funktionsauswahl, Währung, Adressanzeige und Schnittstellennamen an Kabeln ein/aus, ein- und ausgefahrene Bereiche, gewählter Reiter der Dienste, eigener Text der Eigenständigkeitserklärung (Admin-Konsole), Anschlusswahl beim Verbinden, Aussehen des Avatars (nur Frisur, Farben usw., kein Name, kein Bild) | `localStorage` | bis Löschen der Browserdaten |
| Erledigte Übungen aus dem Aufgaben-Katalog (Kennung der Übung und Datum, an dem alle Ziele erfüllt waren) | `localStorage` | bis «Fortschritt zurücksetzen» oder Löschen der Browserdaten |
| Laufende Prüfung (Kennung, Titel, Platznummer, Beginn, Prüfwert des Codes; in der Webversion zusätzlich Platz-Code und Ende), damit der Prüfungsmodus ein Neuladen übersteht | `localStorage` | bis die Lehrperson die Prüfung beendet bzw. nach der Abgabe |
| Gespeicherte Projekte und Funktionsdateien | `.json`-Dateien, die die Person selbst ablegt | liegt in ihrer Hand |

Projektdateien enthalten Geräte, Kabel, Adressen und Konfiguration, auch Webseiten und Bilder, die auf einem simulierten Webserver liegen. Bilder werden beim Hochladen auf höchstens 480 Pixel verkleinert und neu kodiert, dabei gehen Metadaten wie Ort und Kamera verloren (EXIF). Trotzdem gilt: **keine Fotos von Personen hochladen.** Gerätenamen sind frei wählbar; sie sollten neutral sein («PC 1», nicht «PC Anna»). Der gemeinsame Schlüssel eines simulierten VPN-Tunnels steht im Klartext in der Projektdatei; er schützt nichts Reales und darf **kein echtes Passwort** sein. Bei Prüfungen erstellt die Lehrperson zusätzlich einen Prüfungsschlüssel und allenfalls eine Korrekturdatei (Punkte und Bemerkungen je Abgabe, mit den Dateinamen der Abgaben). Beide entstehen und bleiben auf ihrem Gerät; leyoNET lädt nichts hoch (Ausnahme: Prüfungen in der Webversion, siehe unten).

Es wird nichts übertragen. Die Admin-Konsole, Sessions und Rückmeldungen sind hier ausgegraut.

**Eingebettet (`?einbetten`, z.B. `embedded.leyonet.ch`):** Läuft leyoNET in einem `<iframe>` einer fremden Seite (siehe [einbetten.md](einbetten.md)), speichert es **nichts** im Browser (kein Autosave, keine Session). Der Stand wird – nur wenn `speichern=1` – über `postMessage` an die einbettende Seite gemeldet, die ihn festhält. Übertragen wird ausschliesslich das gebaute Netz (Format `netzwerk-simulator`), nie Personendaten; die einbettende Seite darf im Projekt keine mitschicken. Keine Cookies, kein Tracking, keine externen Ressourcen.

## Webversion (Node.js-Server)

### Sessions

- Inhalt: nur die **Projektdatei** (Geräte, Kabel, IP-Konfiguration, Dokumentationsbereiche, Snapshots, Inhalte simulierter Webserver) und technische Metadaten (Erstellungs- und Ablaufzeit, optional der Klassencode).
- Schlüssel: ein **Zufallscode** (z.B. `DHGT-V8SS`, rund 40 Bit Zufall aus `crypto.randomInt`). Wer den Code kennt, kann die Session öffnen; der Code ist keiner Person zugeordnet.
- Löschung: automatisch nach der eingestellten Zeit ohne Änderung (Standard **24 Stunden**, Admin wählbar 1 Stunde bis 30 Tage) oder sofort mit **Session löschen**.
- Im Browser werden nur der Code und ein zufälliges **Schreib-Token** in `localStorage` gemerkt, damit die Session nach einem Neuladen weiterläuft und nur dieses Gerät in ihr speichert. Auf dem Server liegt vom Token nur ein Hash. Eine neue Session beginnt immer leer.
- Ob ein Gerät verbunden ist, weiss der Server nur aus dem Zeitpunkt der letzten Meldung (Speichern oder Lebenszeichen alle 20 Sekunden), im Arbeitsspeicher und ohne Adresse.
- Wer eine Session mit einer **PIN** sperrt: Gespeichert wird nur ein Hash der PIN (scrypt mit Salz) in der Session, gelöscht mit ihr. Fehlversuche zählt der Server nur kurz im Arbeitsspeicher.

### Schutz vor Überlastung

- Projekte sind auf **1 MB** begrenzt. Insgesamt nimmt der Server höchstens **5000 Sessions** und **1 GB** für Sessions und Rückmeldungen an (in Plesk mit `MAX_SESSIONS` und `MAX_STORAGE_MB` anpassbar). Darüber antwortet er mit «Speicher voll»; Prüfungsplätze und die Admin-Konsole sind ausgenommen.
- Neue Sessions sind auf 60 pro Minute und Adresse begrenzt, Rückmeldungen auf 5. Für diese Grenze nimmt der Server hinter dem Proxy von Plesk die Adresse aus dem Weiterleitungs-Kopf des Proxys. Sie wird wie bisher nur gesalzen gehasht im Arbeitsspeicher gezählt und nie gespeichert oder protokolliert.

### Klassen-Sessions

- Die Lehrperson eröffnet in der Admin-Konsole eine Klasse mit einer **Bezeichnung ohne Personenbezug** (z.B. «INF22a»). Lernende treten mit dem Klassencode bei.
- Die Lehrperson sieht die Session-Codes und kann die Arbeiten öffnen, aber **keine Namen**. Wer welche Session hat, klärt die Klasse mündlich oder über den Code, ohne dass der Server davon weiss.
- Löschung: automatisch nach der eingestellten Zeit (Standard 14 Tage) oder mit **Schliessen**.
- Je Session optional **Platz** (Zahl 1–62) und **Gruppe** (z.B. «Team Rot», höchstens 30 Zeichen). Das Eingabefeld weist darauf hin, keine Personennamen einzutragen. Dazu der Fortschritt bei der geladenen Aufgabe (erfüllte Ziele von gesamt) als zwei Zahlen; der Browser bestimmt ihn selbst und schickt ihn mit dem Lebenszeichen.
- **Gerätekennung beim Beitreten einer Klasse:** Der Browser erzeugt einmal eine zufällige Kennung (`netzwerk-simulator.device` im Speicher des Browsers, kein Cookie) und schickt sie nur beim Beitreten mit. Der Server speichert davon nur einen Hash in der Session, damit dasselbe Gerät nicht mehrere Sessions in einer Klasse anlegt. Die Kennung sagt nichts über die Person, wird nie angezeigt und verschwindet mit der Session; im privaten Fenster oder nach dem Löschen der Browserdaten gibt es eine neue.
- **Hilfe anfordern** und **Erkennen** (Bildschirm blinkt) sind nur Zeitpunkte (bei «Erkennen» dazu die Blinkdauer) je Session im Arbeitsspeicher des Servers, nach einem Neustart weg. Die gewählte Blinkdauer merkt sich der Browser der Lehrperson (`netzwerk-simulator.identifySeconds`, nur eine Zahl). Solange die Lehrperson eine Session bearbeitet, merkt sich der Server nur, seit wann (ebenfalls nur im Arbeitsspeicher).

### Klassen-Verbund

- Die **Infrastruktur** der Lehrperson ist ein Netz (technische Konfiguration) bei der Klasse; gelöscht mit der Klasse.
- Mit «Standorte untereinander sichtbar» erhalten alle mit dem Klassencode die **Netze der anderen Standorte** (ohne Session-Codes), damit die Simulation im eigenen Browser den ganzen Verbund rechnen kann.
- Den **Zustand** der Standorte berechnet das Dashboard im Browser der Lehrperson und meldet ihn (Stufe und Zahlen) an den Server, nur im Arbeitsspeicher.
- **Nachrichten** zwischen Standorten: Text der Lernenden, nur im Arbeitsspeicher, höchstens 200 je Klasse und 500 Zeichen, nach 30 Minuten oder einem Neustart weg, nicht protokolliert. Hinweis im Fenster: keine persönlichen Angaben.

### Prüfungen (Webversion)

- Inhalt: Bezeichnung (z.B. «INF22a LB3»), die **Prüfungsdatei**, der **Prüfungsschlüssel verschlüsselt** (AES-256-GCM, Schlüssel aus dem Admin-Passwort abgeleitet), Dauer, Startzeit, je Platz eine **Platznummer** und ein **Platz-Code**, allfällige Zusatzminuten (Nachteilsausgleich) und das Ende. Die Arbeiten liegen als Sessions mit Verweis auf Prüfung und Platz.
- **Keine Namen:** Der Server kennt nur Plätze. Die Zuordnung Platz ↔ Person hat nur die Lehrperson (Sitzplan, Platzkarten). Eine Namensliste im Auswertungsfenster bleibt im Arbeitsspeicher des Browsers und wird nicht übertragen. Die Zusatzminuten sind eine Zahl ohne Begründung; der Grund für einen Nachteilsausgleich gehört nicht in leyoNET.
- Löschung: automatisch **60 Tage** nach dem Anlegen (Prüfungseinsicht und Rekursfrist). «Löschen» in der Admin-Konsole legt die Prüfung samt allen Abgaben zunächst in einen **Papierkorb** (serverseitig im Datenordner unter `trash/`), damit versehentliches Löschen rückgängig gemacht werden kann; dort gilt dieselbe 60-Tage-Frist. **«Endgültig löschen»** im Papierkorb entfernt die Prüfung und alle Abgaben sofort und unwiderruflich. Lernende können eine Prüfungs-Session nicht selbst löschen, damit die Abgabe erhalten bleibt. Mit «Prüfung sichern» kann die Lehrperson Abgaben und Korrektur als Datei bei sich aufbewahren (keine Namen; die Namensliste ist nicht dabei); für diese Datei gelten die Aufbewahrungsregeln der Schule.
- **Freigegebene Resultate** (nur wenn die Lehrperson sie freigibt): je Platz Punkte, Note, die Bemerkung der Lehrperson und auf Wunsch der Vergleich mit der Lösung, in einer eigenen Datei bei der Prüfung (mit `DATA_KEY` verschlüsselt). Keine Namen. Abrufbar nur mit dem Platz-Code des Platzes (Ratenbegrenzung), gelöscht mit «Freigabe zurückziehen», mit der Prüfung oder nach 60 Tagen. Die Bemerkung schreibt die Lehrperson; sie gehört zur Prüfungseinsicht.
- Im Browser der Lernenden: Platz-Code, Session-Code und Zustand der Prüfung in `localStorage`, bis sie die Prüfung nach der Abgabe schliessen.

### Rückmeldungen

- Inhalt: Art (Problem/Idee), der eingegebene Text (max. 2000 Zeichen), Programmversion, Sprache, Zeitpunkt, optional eine Kopie des aktuellen Netzes (nur wenn die Person das Häkchen setzt, damit der Admin das Problem nachvollziehen kann).
- Das Formular weist darauf hin, **keine Namen oder anderen Personendaten** einzugeben. Freitext kann das technisch nicht verhindern; der Admin löscht solche Rückmeldungen.
- Löschung: automatisch nach der eingestellten Zeit (Standard 30 Tage) oder einzeln in der Admin-Konsole.

### Admin

- Hauptadmin: ein Passwort aus der Umgebungsvariable `ADMIN_PASSWORD`; es wird nicht gespeichert.
- **Zugänge** für Schulen und Lehrpersonen sind **keine Benutzerkonten**: gespeichert sind nur eine Bezeichnung ohne Personenbezug (z.B. «Schulhaus Nord» oder ein Kürzel), die Art (Schule/Lehrperson), die zugehörige Schule, das Erstellungsdatum und eine Prüfsumme (SHA-256) des Schlüssels. Kein Name, keine E-Mail-Adresse, kein Passwort im Klartext; der Schlüssel wird nur einmal angezeigt. Löschen in der Admin-Konsole entfernt den Zugang sofort samt laufenden Anmeldungen.
- Die Anmeldung erzeugt ein Token. Auf dem Server liegt es nur im Arbeitsspeicher (höchstens 8 Stunden gültig, nach 60 Minuten ohne Anfrage ungültig). Im Browser liegt es nur auf der Seite `/admin` im `sessionStorage` dieses einen Tabs (übersteht ein Neuladen, endet mit dem Tab; kein Cookie, nie `localStorage`).
- **Zwei-Faktor-Anmeldung** (freiwillig, oder vom Hauptadmin für alle verlangt): gespeichert sind je Zugang das Geheimnis der Authenticator-App (verschlüsselt), der zuletzt verwendete Zeitschritt, die Prüfsummen (SHA-256) von acht Wiederherstellungscodes und das Einrichtungsdatum. Die App rechnet die Codes auf dem Handy; leyoNET erhält weder Telefonnummer noch E-Mail noch Gerätedaten. Der Hauptadmin hat diese Angaben in `DATA_DIR/security.json`, Zugänge in ihrer Datei unter `DATA_DIR/tenants`.
- Je Zugang werden die **Zeitpunkte der letzten und vorletzten Anmeldung** gespeichert (für «Letzte Anmeldung davor» unter Sicherheit und die Spalte «Letzte Anmeldung» in der Liste der Zugänge), ohne Adresse und ohne Gerät.
- **Protokoll je Zugang** (sichtbar für den Hauptadmin bzw. die Schule): Zeitpunkt und Art des Ereignisses (angelegt, angemeldet, Anmeldung abgewiesen, Zwei-Faktor-Code falsch, neuer Schlüssel, Zwei-Faktor zurückgesetzt, umbenannt, gesperrt, freigegeben, überall abgemeldet) und wer es ausgelöst hat (Hauptadmin oder Bezeichnung der Schule). Keine IP-Adresse, kein Gerät, kein Browser. Höchstens 100 Einträge je Zugang, ältere als 180 Tage fallen weg; mit dem Zugang gelöscht. Zweck: Missbrauch eines Schlüssels erkennen. Die Liste zeigt zusätzlich, wie viele Anmeldungen gerade offen sind (nur Anzahl, aus dem Arbeitsspeicher) und wie viele Klassen und Prüfungen der Zugang hat.
- Die **Statistik der Sessions** zeigt nur technische Angaben (Code, Art, Klasse bzw. Prüfung, Platz, Zeitpunkte, Grösse); sie wird nicht gespeichert, sondern bei jedem Aufruf aus dem Verzeichnis berechnet.

### Was der Server nicht speichert

- **Keine IP-Adressen**, keine User-Agents, keine Referrer. Der Server schreibt kein Zugriffsprotokoll.
- Gegen Missbrauch zählt eine Ratenbegrenzung Anfragen pro Minute. Dafür hält sie einen **gesalzenen Hash** der IP-Adresse höchstens wenige Minuten im Arbeitsspeicher; das Salz wird bei jedem Start neu erzeugt und nie gespeichert. Nach einem Neustart oder nach Ablauf lässt sich nichts mehr zurückführen.
- Keine Cookies. Antworten der API tragen `Cache-Control: no-store`.

### Webserver-Protokolle

Vor dem Node.js-Server steht bei Plesk ein Webserver (Apache/Nginx), der **eigene Zugriffsprotokolle mit IP-Adressen** führen kann. Das liegt ausserhalb des Simulators und muss beim Hosting eingestellt werden:

- Protokollierung für die Subdomain abschalten oder
- die Aufbewahrung kurz halten (Plesk: *Protokolle → Protokollrotation*, z.B. täglich rotieren, 7 Dateien behalten), und
- in der Datenschutzerklärung der Schule erwähnen.

Auch ein vorgeschaltetes CDN oder ein Reverse-Proxy kann protokollieren.

## Website leyonet.ch

Die Website (`website/httpdocs/`) besteht aus statischen Seiten: keine Cookies, kein Tracking, keine Schriften, Skripte oder Bilder von fremden Servern. Die Downloads sind Links auf die Releases bei GitHub; erst wer darauf klickt, verbindet sich mit github.com, und dort gilt die Datenschutzerklärung von GitHub. Die Datenschutzerklärung der Website (`datenschutz.html`) sagt das im Abschnitt «Downloads». Wie bei jedem Webserver kann das Hosting (Plesk) Zugriffe im Server-Log festhalten; diese Logs gehören zum Hosting, nicht zu leyoNET.

Das **Wiki** (`/wiki/`) besteht ebenfalls nur aus statischen Seiten. Die Suche läuft im Browser über eine mitgelieferte Datei (`suche.js`), Eingaben verlassen das Gerät nicht. Links auf Normen führen zu rfc-editor.org, erst ein Klick verbindet dorthin.

**Anonyme Besucherzählung:** Damit die Admin-Konsole (Bereich *Website und Downloads*, nur Hauptadmin) zeigt, wie leyonet.ch genutzt wird, meldet `js/site.js` beim Aufruf einer Seite per `navigator.sendBeacon` an den eigenen Server (`app.leyonet.ch/api/hit`): die Seite und, beim ersten Aufruf eines Besuchs, die Herkunftsseite (nur der Rechnername, Suchmaschinen zusammengefasst), die Sprache des Browsers, die Zeitzone (der Server leitet daraus ungefähr das Land ab und vergisst die Zone) und Handy/Tablet/Computer. Klicks auf Downloads und App-Links zählen nur mit ihrem Ziel. Es gibt keine Cookies, keinen Browser-Speicher, keine Kennung und keinen Fingerabdruck; der Server speichert weder IP-Adresse noch Browserkennung, sondern nur Tageszähler (`DATA_DIR/stats/website.json`, 400 Tage). Mit «Do Not Track» oder «Global Privacy Control» wird nichts gemeldet. Weil nichts auf dem Gerät gespeichert oder ausgelesen wird und kein Personenbezug entsteht, braucht es keine Einwilligung; die Datenschutzerklärung der Website beschreibt es im Abschnitt «Anonyme Besucherzählung». Die Download-Zahlen kommen aus den öffentlichen Zählern der GitHub-Releases (Abfrage vom Server, ohne Angaben über Besucher). Die Web-App zählt ihre Aufrufe auf dem Server ebenso nur als Tageszahl.

**Kontakt:** Das Formular im Impressum ist kein Webformular. Es baut im Browser einen `mailto:`-Link an info@leyonet.ch und öffnet damit das eigene E-Mail-Programm; die Website nimmt nichts entgegen und speichert nichts. Die E-Mail-Adresse steht nur in der echten `impressum.html` auf dem Server, nicht im Repo (Vorlage mit Platzhaltern). Die Datenschutzerklärung nennt Zweck und Aufbewahrung im Abschnitt «Kontakt per E-Mail».

**Patreon:** Die Website, das README und das Programm (*Hilfe → leyoNET unterstützen*, Fenster «Über») verlinken auf Patreon. Eingebunden wird nichts; erst ein Klick öffnet die Seite im Browser. Im Prüfungsmodus ist der Befehl gesperrt.

Das **Schaufenster** der App (`?schaufenster`) speichert nichts: weder im Browser noch auf dem Server, und ein vorhandener eigener Stand bleibt unberührt.

**Lehrmaterial für Lehrpersonen:** `lehrmaterial.html` schickt nur den gemeinsamen Zugangscode an `app.leyonet.ch/api/lehrmaterial/zugang` und erhält ein Token (6 Stunden) und die Videoliste; Videos, Untertitel und Bilder lädt der Browser mit dem Token direkt vom Server. Kein Konto, kein Cookie, nichts im Browser gespeichert; der Server zählt nichts und speichert nicht, wer was ansieht (nur die gehashten Zähler der Ratenbegrenzung im Arbeitsspeicher). Die Videos liegen nur in `DATA_DIR/lehrmaterial/`, nicht im Repository. In der Datenschutzerklärung im Abschnitt «Lehrmaterial für Lehrpersonen».

**IPv6-Kurs:** Häkchen «Erledigt» und der offene Reiter bleiben nur im `localStorage` des eigenen Browsers (`leyonet.kurs.ipv6`), erst wenn etwas abgehakt ist; nichts geht an einen Server.

## Prüfung bei jedem Release

`npm run release` führt `scripts/release-checks.mjs` aus und bricht bei einem Fehler ab. Das Ergebnis steht in `release/checks.json` und in der Webversion unter **Admin-Konsole → Systemprüfung**. Geprüft wird automatisch:

| Bereich | Prüfung |
|---|---|
| Datenschutz | keine externen Ressourcen in der HTML-Datei; CSP `connect-src 'none'`; keine Analyse-, Tracking- oder Werbedienste; keine Cookies; Browser-Speicher nur mit technischen Schlüsseln; IP-Adressen nur gesalzen gehasht im Arbeitsspeicher, kein Zugriffsprotokoll; automatische Löschfristen |
| Sicherheit | Server ohne npm-Pakete; keine Laufzeitabhängigkeiten; `npm audit` der Build-Werkzeuge; Sicherheits-Header (CSP, nosniff, no-referrer, kein Einbetten); kein `eval`; Admin nur mit Passwort, Vergleich in konstanter Zeit |
| Lizenzen | eingebaute Pakete nur mit freigegebener Lizenz; Lizenztexte eingebettet; eigener Code unter AGPL-3.0 mit Link zum Quellcode in der App; Lizenzen der Build-Werkzeuge |

Die Release-Prüfung ersetzt keine rechtliche Beurteilung, verhindert aber, dass sich unbemerkt ein Tracker, eine externe Schrift oder eine unpassende Lizenz einschleicht.

## Ort der Daten

Alle Daten liegen als JSON-Dateien im Ordner `DATA_DIR` auf dem Server der Schule (Dateirechte `0600`, Ordner `0700`). Mit der Umgebungsvariable `DATA_KEY` sind sie verschlüsselt gespeichert (AES-256-GCM): Zugänge, Klassen, Prüfungen samt Abgaben, Sessions, Rückmeldungen und Einstellungen. Eine Kopie des Ordners (z.B. ein Backup beim Hosting) ist ohne den Schlüssel nicht lesbar. Es gibt keine Drittanbieter und keine Übermittlung ins Ausland, sofern das Hosting selbst in der Schweiz bzw. im EWR steht.

## Rechte der betroffenen Personen

Da keine Daten einer bestimmten Person zugeordnet werden, gibt es in der Regel nichts herauszugeben. Sessions kann jede Person selbst sofort löschen. Für Rückmeldungen und Klassen wendet man sich an den Betreiber, der sie in der Admin-Konsole löscht; ansonsten verschwinden sie automatisch nach Ablauf der Frist.

## Für den Einsatz an Schulen

Informationssicherheits- und Datenschutzkonzept mit Schutzbedarf, Risiken, Restrisiken und Einsatzentscheid: [isds-konzept.md](isds-konzept.md). Schwellwertanalyse zur Datenschutz-Folgenabschätzung (Ergebnis: kein hohes Risiko unter klaren Bedingungen): [dsfa-abklaerung.md](dsfa-abklaerung.md).

## Vorlage für die Datenschutzerklärung der Schule

> **leyoNET.** Die Webversion von leyoNET unter *‹Adresse›* wird von *‹Schule›* betrieben. Sie speichert nur technische Netzwerk-Konfigurationen unter einem Zufallscode, ohne Namen, Konten oder E-Mail-Adressen. Arbeitsstände werden nach *‹24 Stunden›* ohne Änderung automatisch gelöscht, Klassen nach *‹14 Tagen›*, Rückmeldungen nach *‹30 Tagen›*. Der Simulator setzt keine Cookies, nutzt keine Analyse- oder Werbedienste und speichert keine IP-Adressen. Der Webserver führt Zugriffsprotokolle, die nach *‹7 Tagen›* gelöscht werden. Kontakt: *‹Adresse der Datenschutzverantwortlichen›*.
