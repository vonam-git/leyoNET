# Prüfungen mit leyoNET

leyoNET erstellt praktische Prüfungen, wertet sie automatisch aus und lässt Raum für die Nachkorrektur von Hand. Dieses Dokument beschreibt den Ablauf und was leyoNET gegen Abschreiben und Einblick in Lösungen tun kann – und was nicht.

## Grundsatz: Prüfungsdatei und Schlüssel

Eine Prüfung besteht aus zwei Dateien:

| Datei | Für wen | Inhalt |
|---|---|---|
| **Prüfungsdatei** (`<Titel>.json`) | Lernende | Aufgabe, Startnetz, Punkteraster (Punkte je Teil), allenfalls Fragen – **ohne Prüfbausteine, ohne Lösungen, ohne Code** |
| **Schlüssel** (`<Titel>_Schluessel.json`) | nur Lehrperson | alle Prüfbausteine mit Punkten, Antworten auf Fragen, je Variante; Code zum Beenden des Prüfungsmodus; bei Fehlersuche die eingebauten Fehler |

Die Lernenden sehen also nur, *was* zu tun ist und wie viele Punkte ein Teil gibt, nicht *wie* geprüft wird. Ausgewertet wird mit dem Schlüssel.

## Prüfung erstellen

In der **Webversion** erstellen nur angemeldete Admins (Lehrpersonen in der Admin-Konsole) Prüfungen: «Prüfung erstellen …» und «Als Prüfung speichern …» erscheinen dort nur nach der Anmeldung, und am einfachsten geht es direkt im Prüfungscockpit (siehe unten, «Hier erstellen»). In der Einzeldatei und der Desktop-App bleibt alles wie bisher.

**Generator «Firmennetz mit drei Standorten»** (Werkzeuge → Prüfung erstellen …): Hauptsitz und zwei Filialen mit DHCP/DNS-Server, Transitnetzen und Intranet mit Webserver, 84 Punkte (je Standort 21, Transitnetze 9, Netzwerkdienste 12). Die Aufgabe nennt für jeden Router, welcher Anschluss welches Netz bekommt (eth0 LAN, eth1/eth2 Transitnetze, eth3 Intranet), bei den Transitnetzen aber keine Adressen: nur «kleinste Hostadresse» bzw. «zweitkleinste». Die Lernenden rechnen sie selbst aus (z.B. 10.10.10.4/30 → .5 und .6); auch die Lernziele nennen sie nicht. die Auswertung prüft aber nur Adressen und Verbindungen, nicht die Nummer des Anschlusses. Vertauschte Anschlüsse kosten also nichts, falsch verbundene Router schon.

**Hostnamen:** Die Notebooks heissen nach dem Schema «WS» (Workstation) + Standortkürzel + Nummer, z.B. `WSBE01` für den ersten Arbeitsplatz in Bern; zuerst die mit dynamischer, dann die mit fester Adresse (`WSBE04 = 10.33.0.100`). Das Kürzel sind die ersten zwei Buchstaben des Orts ohne Akzente; zwei Standorte mit gleichem Kürzel (z.B. Burgdorf und Bulle) weist der Generator ab. Die übrigen Geräte heissen nach dem Standort: Router `R_Bern`, Switch `SW_Bern`, Server `SRV_Bern` (DHCP und DNS; früher «DHCP Bern»); der Auftrag nennt das Schema ausdrücklich. **Dokumentation** wie in leyoNET üblich: je Standort ein Bereich mit Titel, Farbe und Netzadresse (4 Punkte, die Hälfte, wenn Farbe oder Netz fehlt); Maske, Hosts und Broadcast rechnet leyoNET selbst aus, eine Notiz wird nicht mehr verlangt. **Abgabe:** Die letzte Zeile des Auftrags richtet sich nach der Art der Prüfung: über den Server «oben in der Prüfungsleiste «Abgeben» klicken, speichern musst du nichts»; als Prüfungsdatei (und auf dem HTML-Aufgabenblatt) «mit Strg+S speichern und die Datei wie angegeben abgeben»; die Übung im Katalog (M117) hat keine Abgabezeile. **Aufbau des Auftrags:** je Standort ein Block mit Überschrift und farbig markierter Bereichsfarbe (Netz, Server, Arbeitsplätze, Switch und Router); der Server jedes Standorts ist DHCP- und DNS-Server zugleich. Danach die Transitnetze als Liste untereinander, der Hinweis, dass automatisches Routing erlaubt ist, der Auftrag und am Schluss die **Vertiefung: Intranet und DNS** (Webserver im Intranet, DNS-Eintrag auf den DHCP-Servern). Vor den Transitnetzen steht ein Seitenumbruch (Zeile `[[page]]`): Auf dem Prüfungsblatt (PDF und HTML) stehen die Standorte auf Seite 1, Transitnetze, Routing, Auftrag und Vertiefung auf Seite 2, die Bewertung kommt in den Rest von Seite 2: so gross wie möglich (Ziele in kleinerer Schrift, dann zweispaltig), und wenn die Ziele nicht Platz haben, nur das Korrekturraster mit dem Hinweis, dass die Ziele mit Punkten in leyoNET unter «Aufgabe» stehen; eine Eigenständigkeitserklärung wird enger gesetzt. So bleibt das ganze Blatt auf zwei Seiten (ein Blatt doppelseitig); im Aufgabenfenster ist es ein Trennstrich. Anschlüsse wie `eth0` sind wie Adressen hervorgehoben. Farben stehen im Text als Marke `[[color:blue]]`; Aufgabenfenster, Prüfungsblätter (PDF) und Arbeitsblätter zeigen daraus die Farbe mit Namen.

**Funktionsprofil der Lernenden:** Beim Erstellen im Cockpit wählbar: **Automatisch** (Vorgabe, das kleinste Profil, mit dem sich die Musterlösung bauen lässt), ein festes Profil 1–5 oder das eigene Profil der Lernenden. Beim Hochladen einer Prüfungsdatei (ohne Musterlösung) fest oder eigenes. Unter «Eckdaten bearbeiten» lässt es sich auch nachträglich ändern. Es gilt nur während der Prüfung (die Lernenden können es dann nicht ändern) und wird nicht in ihrem Browser gespeichert; danach gilt wieder ihr eigenes Profil.

- Eine Variante würfeln (Startwert) und von Hand anpassen, oder **je Platz eine eigene Variante** (bis 40 Plätze). Mit demselben Startwert entstehen wieder dieselben Varianten.
- «Erstellen» → Prüfungsdatei und Schlüssel speichern. «Aufgabenblätter (HTML)» gibt alle Varianten zum Drucken aus. «Musterlösung öffnen» zeigt die Lösung eines Platzes.
- Es gibt bewusst **keine festen Varianten im Quellcode**, weil das Repo öffentlich ist.

**Jede Aufgabe als Prüfung** (Werkzeuge → Als Prüfung speichern …): Startnetz wählen:
Stammt die Aufgabe aus dem Übungskatalog, warnt der Dialog: Zu jeder Katalog-Übung ist die Musterlösung öffentlich (Quellcode, Arbeitsblätter). Für Prüfungen besser Fehlersuche mit zufälligen Fehlern, eine abgeänderte Aufgabe oder «Hier erstellen» in der Admin-Konsole (gewürfelt mit 128 Bit echtem Zufall, siehe [sicherheit.md](sicherheit.md)).


- **leer** – alles selbst aufbauen;
- **nur Geräte** – Geräte mit Namen, ohne Kabel und Einstellungen;
- **aktuelles Netz** – so, wie es ist;
- **Fehlersuche** – das aktuelle, funktionierende Netz mit zufälligen Fehlern, für jeden Platz andere (falsche Maske, falsches Gateway, Router-Adresse geändert, automatisches Routing aus, Port abgeschaltet, Kabel fehlt, DHCP gibt falsches Gateway oder falschen DNS-Server, DNS-Eintrag falsch, Access-Port im falschen VLAN, Trunk lässt ein VLAN nicht durch, Portweiterleitung auf den falschen Rechner, Standardroute fehlt). Zu jedem Fehler kommt ein Ziel mit 2 Punkten dazu; der Schlüssel nennt die Fehler je Platz.

**Prüfung aus einer Musterlösung:** Lösung bauen, im Aufgabeneditor «Ziele aus diesem Netz vorschlagen». leyoNET schlägt Ziele mit Punkten und Teilen vor (Geräte, Adressen, Gateways, DHCP, DNS, Bereiche, Verbindungen, Webseiten). Streichen, gewichten, dann «Als Prüfung speichern».

## Aufgaben und Prüfungen mit KI

Nur in der **Webversion nach der Admin-Anmeldung** (Admin-Passwort oder Zugangsschlüssel einer Schule bzw. Lehrperson): Der Menüpunkt erscheint erst danach, und vor dem Öffnen prüft der Server das Token. In der lokalen Datei und der Desktop-App gibt es das Werkzeug nicht, damit Lernende über die Anleitung nicht an die Prüfbausteine (also die Lösung) kommen.

**Werkzeuge → Aufgaben mit KI …** erzeugt eine Anleitung (Prompt, Markdown) für eine KI nach Wahl:

- Regeln: genau ein JSON-Objekt, nur Adressen aus RFC 1918/5737, Domains auf `.example`, eindeutige Gerätenamen, Startnetz ohne Lösung, Punkte und `section` für Prüfungen.
- Schema des Austauschformats `leyonet-ki-aufgabe` (Version 1) mit allen Prüfbausteinen. Die Liste entsteht aus `CHECK_FIELDS` (`src/ui/taskForm.ts`) und veraltet deshalb nicht.
- Die offene Aufgabe mit Startnetz als Beispiel (sonst ein eingebautes Beispiel), dazu der Wunsch der Lehrperson («Prüfung M117, zwei VLANs mit DHCP, 30 Punkte»).

Die Antwort der KI wird eingefügt oder als Datei geöffnet und importiert (`src/core/tasks/aiExchange.ts`). Der Import baut das Startnetz mit den Funktionen des Kerns (`addDevice`, `connect`, `configureHost`, `setInterfaceAddress`) und prüft die Ziele mit `readTasks`. Bei einem Fehler wird nichts übernommen; die Meldung nennt die Stelle (z.B. `start.links[2].b`). Danach steht die Aufgabe im Editor; einmal selbst lösen und mit «Als Prüfung speichern» weiter wie oben. leyoNET verbindet sich mit keiner KI.

Austauschformat in Kürze:

```json
{
  "format": "leyonet-ki-aufgabe", "version": 1,
  "title": "…", "description": "…", "difficulty": 2, "grading": true,
  "start": {
    "devices": [{ "name": "R1", "type": "router", "x": 300, "y": 160, "addresses": [{ "port": 0, "ip": "192.168.10.1", "mask": "255.255.255.0" }] },
                { "name": "PC1", "type": "pc", "x": 100, "y": 160, "dhcp": true }],
    "links": [{ "a": "PC1", "b": "R1", "medium": "tp" }]
  },
  "goals": [{ "text": "PC1 erreicht R1.", "check": { "type": "ping", "from": "PC1", "to": "R1" }, "points": 3, "section": "Routing" }]
}
```

Grenzen: 300 000 Zeichen, 150 Geräte, 300 Kabel, 100 Ziele. Das Startnetz kennt nur Geräte, Anschlüsse, feste Adressen, Gateway/DNS/DHCP der Endgeräte und Kabel; weitergehende Einstellungen (VLANs, SFP-Module, Dienste) gehören in die Aufgabe der Lernenden.

### Ganze Prüfung als JSON (`leyonet-pruefung`)

Eine **ganze Prüfung** steht in einer Datei im Format `leyonet-pruefung` (Version 1): Titel, optional `minutes` und `grading`, dazu `variants` – jede Variante hat dieselbe Gestalt wie eine `leyonet-ki-aufgabe` (`start`, `goals` samt Autokorrektur), zusätzlich eine kurze Kennung `id`. So lässt sich eine Prüfung mit mehreren Varianten (z.B. «4 Standorte», Telefonie, ein Protokoll) von einer KI oder von Hand schreiben, exportieren und wieder einlesen, **ohne das Repository neu zu bauen** (`src/core/tasks/examExchange.ts`).

```json
{
  "format": "leyonet-pruefung", "version": 1,
  "title": "M117 LB3", "minutes": 45, "grading": true,
  "variants": [
    { "id": "A", "title": "Variante A", "start": { "devices": [ … ], "links": [ … ] }, "goals": [ … ] },
    { "id": "B", "title": "Variante B", "start": { … }, "goals": [ … ] }
  ]
}
```

- **Einlesen:** Admin-Konsole → Prüfungen → **Neue Prüfung → «Aus JSON»**. Eine oder mehrere Dateien wählen (`leyonet-pruefung` oder einzelne `leyonet-ki-aufgabe`); die Varianten werden gesammelt (**einzelne Fragen zu einer Prüfung zusammenstellen**), dann Plätze und Zeit festlegen und erstellen. Jede Variante wird über `fromAiExchange` streng geprüft (fremde Eingabe); der Fehler nennt die Variante (`variants[1].start.links[0].b`).
- **Mit KI erstellen:** Im selben Fenster erzeugt «Mit einer KI erstellen» die **Anleitung für eine ganze Prüfung** (Prompt, Markdown): Regeln, Schema mit allen Prüfbausteinen und ein Beispiel mit zwei Varianten. In einer KI nach Wahl ausfüllen lassen, die Antwort als Datei speichern und mit «JSON-Datei wählen» einlesen (`buildAiPrompt(…, 'exam')` in `src/ui/examAi.ts`). Im Editor erzeugt «Werkzeuge → Aufgaben mit KI» die Anleitung für eine **einzelne** Aufgabe. leyoNET verbindet sich mit keiner KI.
- **Auslesen:** Im Cockpit **«Als JSON»** lädt die Prüfung in diesem Format herunter (Startnetze aus der Prüfungsdatei, Ziele mit Autokorrektur aus dem Schlüssel – nur für die angemeldete Lehrperson). Im Editor exportiert «Aufgaben mit KI → Aufgabe als JSON» eine einzelne Aufgabe.
- Grenzen: 3 000 000 Zeichen, höchstens 60 Varianten (= `MAX_EXAM_VARIANTS`), `minutes` 1–600, je Variante die Grenzen von `leyonet-ki-aufgabe`. Die ausgelesene Datei enthält die **Lösung** (wie der Schlüssel) und gehört nicht in die Hände der Lernenden.

## Gerechtere Auswertung

- **Teilpunkte:** Bei Gerätelisten, mehreren Pings und der Dokumentation gibt es Punkte anteilig (auf halbe Punkte gerundet).
- **Folgefehler:** Gateways werden mit `@router` geprüft («ein Router im eigenen Netz»). Wer die Router-Adresse falsch wählt, aber konsequent damit weiterarbeitet, verliert nur die Punkte für die Router-Adresse.
- **Dokumentation:** Der Baustein `areaNote` liest die Notiz eines Bereichs und prüft Wert für Wert (Netzadresse, Maske, kleinster/grösster Host, Broadcast, Anzahl Hosts). Schreibweisen wie «10.0.0.0 / 24» oder «16'382» gelten. Die Vorlage «Firmennetz» verwendet ihn nicht mehr; dort zählt der Bereich (`area`) mit Titel, Farbe und Netz, mit halben Punkten, wenn Farbe oder Netz fehlt.
- **Fragen:** Der Baustein `answer` stellt eine Frage (Freitext oder Auswahl). Die Antwort steht in der Abgabe, die Lösung nur im Schlüssel. Adressen und Zahlen werden tolerant verglichen.
- **Von Hand:** Der Baustein `manual` (z.B. «Darstellung übersichtlich») zählt zum Maximum; die Punkte vergibt die Lehrperson bei der Nachkorrektur.

## Während der Prüfung

- Beim Öffnen der Prüfungsdatei wählen die Lernenden ihren **Platz** (bei mehreren Varianten).
- Danach ist leyoNET im **Prüfungsmodus**: Katalog, Demos, Aufgabeneditor, Prüfungsgenerator, Auswertung, Funktionsumfang, «Neu» und das Öffnen anderer Dateien sind gesperrt. Eine Leiste zeigt Titel, Platz und Zeit. «Prüfen» gibt es nicht.
- Der Modus übersteht ein Neuladen. Er endet nur mit dem **Code der Lehrperson** (steht im Schlüssel und im Dialog beim Erstellen). In der Datei steht nur ein Prüfwert (SHA-256) des Codes. Bei einer **Prüfung über den Server** prüft der Server den Code, mit **begrenzten Versuchen** pro Platz (Vorgabe 5, danach 10 Minuten gesperrt; einstellbar, siehe unten). Den Prüfwert bekommen die Lernenden dann nicht, und jeder Platz erhält nur seine eigene Variante (nicht die Startnetze der anderen).
- **Abgeben** heisst: Projekt speichern (Strg+S) und die Datei wie vereinbart abgeben (Prüfungsordner, Teams, Moodle, USB-Stick).

## Prüfung in der Webversion (Server)

Läuft leyoNET als Webversion mit Node-Server (siehe [plesk.md](plesk.md)), geht es ohne Dateiablage:

1. **Admin-Konsole (`/admin`, eigener Tab) → Prüfungen → Neue Prüfung.** Zwei Wege:
   - **Hier erstellen** (ohne Dateien): Vorlage wählen, Bezeichnung, Plätze, Prüfungszeit, **Aufgaben** («Jeder Platz eine eigene Aufgabe», Vorgabe, bis 60 Varianten reihum; oder «Alle dieselbe Aufgabe», eine Variante für alle Plätze), Code zum Beenden, erlaubte Versuche und Sperre, allenfalls «Nur im Safe Exam Browser».
     - **Fehlersuche:** ein fertiges Firmennetz (drei Standorte wie im Generator), darin an **jedem Platz andere Fehler** (Anzahl 1–8, Vorgabe 5; Fehlerarten wählbar). Jeder behobene Fehler gibt 2 Punkte. «Fehler nicht verraten» (Vorgabe) nennt die Ziele nur «Fehler 1 von 5 behoben»; sonst steht das betroffene Gerät dabei. Welche Fehler wo stecken, steht nur im Schlüssel.
     - **Aufbauen (M117):** das Firmennetz mit drei Standorten, je Platz eine eigene gewürfelte Variante, leeres Startnetz.
     Prüfungsdatei und Schlüssel entstehen im Browser der Lehrperson und gehen direkt an den Server (der Schlüssel verschlüsselt); niemand muss Dateien herumreichen.
   - **Prüfungsdatei hochladen:** Prüfungsdatei und Schlüssel aus dem Generator oder «Als Prüfung speichern» hochladen, Bezeichnung (z.B. «INF22a LB3»), Plätze und **Prüfungszeit (Pflicht)**. Ohne Zeit lässt sich keine Prüfung anlegen, weder im Generator noch auf dem Server. Bei einer Prüfung mit Varianten gibt es je Variante einen Platz.
2. **Prüfungsblätter (PDF):** je Platz ein Blatt (beginnt auf einer neuen Seite) mit Prüfung, Platznummer, Platz-Code (z.B. `K7QX-3MPA`), Link mit QR-Code, Zeit (mit Nachteilsausgleich), Ablauf, Regeln, Feld für Name und Vorname und dem Auftrag dieses Platzes mit Zielen und Korrekturraster, gegliedert wie im Aufgabenfenster. Auf Wunsch (Vorgabe: ein) steht am Schluss eine **Eigenständigkeitserklärung** mit Linien für **Ort, Datum** und **Unterschrift**; den Text kannst du anpassen (bleibt nur in deinem Browser, «Standardtext» stellt ihn zurück). Das PDF entsteht im Browser (eigener kleiner PDF-Erzeuger, Standardschriften, nichts geht übers Netz). Mit Safe Exam Browser stehen kein Link und kein QR-Code darauf. Eine Datei drucken, die Blätter verteilen.
   **Text für die Klasse (z.B. Teams):** Im Cockpit steht ein kurzer, fertiger Text zum Kopieren. Mit Safe Exam Browser: «Hier die SEB-Datei: öffnen, Platz-Code von deinem Prüfungsblatt eingeben, los geht's. Die Prüfung startet erst, wenn ich sie freigebe. Nur 1 Monitor erlaubt.» (die SEB-Datei hängst du an die Nachricht). Ohne SEB steht statt der Datei der Link `https://<server>/?pruefung`; er öffnet direkt «Prüfung beitreten». Die Zahl der Monitore kommt aus den SEB-Einstellungen (Vorgabe 1). Der Text enthält **keinen Platz-Code**; den haben nur die Blätter. Mit SEB gibt es daneben **«Startpasswort kopieren»** (sobald die SEB-Datei heruntergeladen ist); auf Wunsch (Häkchen, Vorgabe aus, mit Warnhinweis, siehe «Grenze» unten) steht das Startpasswort auch im Text. In «Codes und Passwörter» hat jedes Passwort einen Kopierknopf.
   Die Blätter sind im Aussehen von leyoNET gestaltet: Logo, Platz im blauen Kasten, Zugangskarte mit Platz-Code, nummerierten Schritten und QR-Code, Ziele nach Teilen mit Punkten rechts, Korrekturraster mit farbigem Kopf, Befehle und Adressen hinterlegt wie in der App.
3. Die Lernenden öffnen den Link (oder leyoNET und **Datei → Prüfung beitreten …**) und tippen den Platz-Code ein. Vor der Freigabe warten sie («noch nicht freigegeben»; der Dialog fragt alle 5 Sekunden nach).
4. **Freigeben.** «Prüfung freigeben» bzw. je Gruppe «Freigeben» startet die Uhr noch nicht: Die Lernenden sehen «ist freigegeben, Arbeitszeit 45 Minuten» und drücken selbst **«Prüfung starten»**. Erst dann erhält der Platz seine Variante, der Prüfungsmodus beginnt, und **ihre Zeit läuft ab dem eigenen Start** (Prüfungszeit × Faktor + Nachteilsausgleich). Wer nicht startet, bleibt offen, bis die Lehrperson die Gruppe beendet; «Beenden» schliesst auch die Plätze, die nie begonnen haben. Prüfungen, die vor dieser Änderung gemeinsam gestartet wurden, laufen mit ihrem gemeinsamen Start weiter. Das **Prüfungscockpit** färbt jeden Platz (wie die Lernendenliste von deep-check): **grün** arbeitet und verbunden, **rot** arbeitet, aber das Gerät meldet sich nicht mehr (Absturz, Rechner gewechselt?), **blau** abgegeben, Rand grün = beigetreten und wartet, **grau** nicht beigetreten, **orange** Code zum Beenden gesperrt. Über der Tabelle steht die Legende mit der Anzahl je Farbe. Es zeigt je Platz: beigetreten, zuletzt gespeichert, Ende und **Live**: ein grüner Punkt, solange das Gerät verbunden ist (es meldet sich alle 20 Sekunden). Der Stand wird **alle 20 Sekunden** automatisch gespeichert (und beim Schliessen der Seite). Ein Neuladen kostet höchstens diese 20 Sekunden.
   - **Nur einmal offen:** Ein Platz ist nur an einem Gerät offen. Tippt jemand denselben Platz-Code an einem zweiten Rechner ein, wird das abgewiesen («Platz schon offen»), auch wenn das erste Gerät gerade nicht verbunden ist. Dasselbe Gerät kommt nach einem Neuladen ohne Weiteres wieder hinein. Nach der Abgabe gibt der Platz-Code die Arbeit nicht mehr heraus.
   - **Freigeben:** Ist ein Browser abgestürzt oder wechselt jemand den Rechner, gibt die Lehrperson den Platz mit «Freigeben» frei. Danach tritt die Person am neuen Gerät mit demselben Platz-Code bei und arbeitet mit dem gespeicherten Stand weiter; das alte Gerät kann nicht mehr speichern. Ohne Freigabe bleibt der Platz beim ersten Gerät (bis v1.6.0 war er nach einer Minute ohne Lebenszeichen wieder frei; so hätte jemand mit dem Code einer fremden Platzkarte hineinkommen können).
   - **Ansehen:** «Ansehen» zeigt den Stand eines Platzes live (alle 5 Sekunden neu, nur lesen). So lässt sich prüfen, ob alles funktioniert, oder eine Person begleiten. Das eigene Projekt kommt mit «Beenden» zurück.
5. **Code zum Beenden:** Im Cockpit stehen die **erlaubten Versuche** (1–20) und die **Sperre** in Minuten (0 = bis zur Freigabe). Der Server prüft den Code; nach zu vielen falschen Versuchen ist der Platz gesperrt, im Cockpit steht dann «gesperrt» mit **«Freigeben»**, vorher die Zahl der Fehlversuche. So lässt sich der Code nicht durchprobieren.
6. **Nachteilsausgleich** je Platz: «+5′», «+15′» (vor oder während der Prüfung, auch nach Ablauf – der Platz öffnet dann wieder), «−5′» zum Korrigieren.
7. **Abgeben:** In der Prüfungsleiste steht «Abgeben». Nach einer Rückfrage geht der letzte Stand an den Server, der Platz ist sofort geschlossen (auch die 30 Sekunden Gnadenfrist gelten dann nicht mehr), und im Cockpit steht «✓ abgegeben 10:42» mit dem Zeitpunkt; oben zählt «Abgegeben: 5 von 16» mit. Bei den Lernenden beginnt eine neue, leere Fläche ohne Verbindung zur Abgabe: Was sie danach ändern, erreicht die Abgabe nicht. Kam die Abgabe nicht an (Netz), bleibt die Arbeit stehen und lässt sich erneut abgeben. **Notfall bei anhaltendem Verbindungsverlust:** Scheitert die Abgabe oder das Speichern weiterhin (WLAN weg), erscheint in der Prüfungsleiste **«Abgabe als Datei herunterladen»**. Damit lädt die Person ihre Abgabe **versiegelt** herunter (hybrid RSA-OAEP um AES-256-GCM, gebunden an Prüfung und Platz) und gibt die Datei der Lehrperson (USB-Stick, Lernplattform); nur die Lehrperson kann sie mit dem Prüfungsschlüssel wieder öffnen. Im Cockpit liest **«Notfall-Abgabe einlesen»** die Datei ein (das Entsiegeln geschieht im Browser mit dem privaten Schlüssel der Prüfung), sie landet als Abgabe dieses Platzes, und Auswerten, Resultate freigeben und Archiv laufen danach ganz normal. Das gibt es nur für Prüfungen, die mit leyoNET 1.20.0 oder neuer erstellt wurden. Versehentlich abgegeben: Im Cockpit öffnet **«Wieder öffnen»** den Platz mit der Zeit, die ihm regulär noch bleibt (die Uhr läuft seit dem Start weiter, es gibt also weniger Zeit als vorher). Das Gerät der Person merkt das innert 15 Sekunden und lädt den abgegebenen Stand von selbst wieder; an einem anderen Gerät geht es mit dem Platz-Code. Ist die reguläre Zeit schon um, öffnet «+5′» bzw. «+15′» mit zusätzlicher Zeit.
8. Ist die Zeit eines Platzes um, gibt leyoNET den letzten Stand sofort **automatisch ab** (ohne die 20 Sekunden abzuwarten), danach nimmt der Server nichts mehr an, und die Lernenden sehen «Abgegeben um …» und eine leere Fläche wie beim Abgeben von Hand. Kommt die automatische Abgabe nicht an, versucht leyoNET es alle 10 Sekunden erneut. Bei einer Prüfungsdatei ohne Server speichert leyoNET am Ende der Zeit einmal automatisch die Datei. «Für alle beenden» beendet alle Plätze sofort.
9. In der Auswertung hebt ein Klick auf eine Spaltennummer (oder eine Zelle) unten den Text dieses Ziels hervor.
10. **Automatisch auswerten:** alle Abgaben werden mit dem hinterlegten Schlüssel korrigiert (wie unten beschrieben, mit Nachkorrektur, CSV und Berichten). **Prüfung sichern** speichert eine Datei `Prüfungsname_Datum.json` (z.B. `INF22a-LB3_2026-11-30.json`) mit Schlüssel, allen Abgaben und den Angaben je Platz (Dauer, Start, Abgabezeit, Nachteilsausgleich). Deine **Nachkorrektur** (eigene Punkte, Bemerkungen je Ziel, Kommentar je Platz) legt die Auswertung laufend auf dem Server ab (kurz nach jeder Änderung und beim Schliessen); sie bleibt beim nächsten Öffnen erhalten und ist in jeder Sicherung dabei. «Mit Ergebnissen sichern» in der Auswertung speichert dieselbe Datei. Auch CSV, Berichte und Korrekturdatei heissen so (`…_Auswertung.csv`, `…_Berichte.html`, `…_Korrektur.json`).
11. **Sicherung oder Archiv einlesen …** (oben in «Prüfungen») öffnet eine gesicherte oder archivierte Prüfung: Die Auswertung zeigt alle Abgaben mit dem Schlüssel und übernimmt die gesicherte Nachkorrektur. Mit **«Im Simulator ansehen»** (Zelle einer Abgabe anklicken) öffnet sich die Abgabe auf der Zeichenfläche, mit den Zielen aus dem Schlüssel und ohne Prüfungsmodus (z.B. bei einem Rekurs); Rückgängig holt den vorherigen Stand zurück, die Datei bleibt unverändert. So bleiben Ergebnisse über die 60 Tage hinaus bei dir, und du hast ein Backup, falls auf dem Server etwas verloren geht. Auch «Abgaben auswerten» im Editor liest die Datei.
   - **Archivieren** (im Cockpit, z.B. am Ende des Semesters): lädt `Prüfungsname_Datum_Archiv.json` herunter (Schlüssel, alle Abgaben, Angaben je Platz und Gruppe, Nachkorrektur, Zeitpunkt der Freigabe der Resultate und des Archivierens) und fragt dann mit einer **roten Rückfrage**, ob die Datei gespeichert ist. Erst nach dem Ja kommt die Prüfung samt Abgaben, Platz-Codes, Nachkorrektur und freigegebenen Resultaten in den **Papierkorb** (siehe unten; Nein: Die Prüfung bleibt). Läuft die Prüfung noch, fragt leyoNET vorher. Das Archiv bleibt nur bei dir (Datenschutz: nichts länger als nötig auf dem Server); bei einem Rekurs liest «Sicherung oder Archiv einlesen …» es wieder ein, nur lesend.
   - **Löschen und Papierkorb:** «Löschen» (Papierkorb-Symbol in der Liste) und das Löschen nach dem Archivieren kommen mit einer **roten Rückfrage** («wirklich löschen?») und legen die Prüfung in den **Papierkorb** (unten unter «Prüfungen», serverseitig im Datenordner unter `trash/`). Dort bleibt sie mit allen Abgaben erhalten, bis die normale Aufbewahrungsfrist (60 Tage ab Anlegen) abläuft; so ist versehentliches Löschen kein Verlust. **Wiederherstellen** holt sie als voll nutzbare Prüfung zurück (ansehen, Sessions, Resultate freigeben), sofern die Mengengrenze noch Platz hat. **Endgültig löschen** entfernt sie samt Abgaben unwiderruflich. Je Zugang werden höchstens 30 Prüfungen im Papierkorb behalten; ältere fallen beim Löschen weg.
   - **Dossier (ZIP)** (im Cockpit und unter «Als Prüfung speichern»): für die Ablage, ohne Abgaben, Platz-Codes und Namen. Inhalt: `00_Uebersicht.pdf` (Eckdaten, Notenskala mit Mindestpunkten, Inhalt, Anleitung zum Wiederherstellen), `01_Auftrag.pdf` (je Variante), `02_Bewertung.pdf` (alle Ziele mit Punkten, Prüfbaustein in Worten, Hinweisen und eingebauten Fehlern), das Startnetz als `03_Netzplan_Start.svg`, `04_Konfiguration_Start.txt` und `05_Adressplan_Start.csv` (bei Fehlersuche je Variante im Ordner `03_Startnetze/`), unter `leyonet/` Prüfungsdatei und Schlüssel zum Wiedereinlesen und im Cockpit die Offline-Datei `leyonet.html` genau dieser Version (vom eigenen Server, nur nach Anmeldung). So lässt sich eine Prüfung in Jahren ohne Server öffnen. Eine Musterlösung als Netz gibt es im Dossier nicht, weil der Schlüssel nur die Ziele enthält; die Bewertung beschreibt, was verlangt war.
   - **Auf den Server zurückladen** (oben bei den Prüfungen): liest eine Sicherung oder ein Archiv (`…_Archiv.json`) wieder ein und legt sie als **beendete Prüfung** ins Cockpit, mit allen Abgaben, Schlüssel, Nachkorrektur, Gruppen und Nachteilsausgleich. Gedacht für einen Rekurs oder um Resultate nach dem Archivieren (wieder) freizugeben. Die Platz-Codes sind neu (die Sicherung enthält keine): Wer sein Resultat ansehen soll, bekommt eine neue Platzkarte. Eine zurückgeladene Prüfung lässt sich nur auswerten, korrigieren, freigeben und archivieren; Starten, neue Plätze, Nachprüfung und Wiederöffnen sind gesperrt, weil die Prüfungsdatei fehlt (das Dossier zeigt deshalb kein Startnetz). Ohne Schlüssel geht das Zurückladen nicht. Nach 60 Tagen wird sie wie jede Prüfung gelöscht.
12. **Resultate freigeben (je Gruppe):** In der Auswertung einer Server-Prüfung (für eine Gruppe: «Auswerten» in ihrer Kopfzeile) steht «Für die Lernenden: Resultate freigeben». leyoNET schickt je Platz einen Bericht an den Server: Punkte, Note, deine Bemerkung und die **Bewertung je Ziel**, nach Teilen gegliedert wie das Punkteraster: Ziel, Punkte (z.B. 1/2), voll, teilweise oder nicht erfüllt, was abgegeben wurde und warum es nicht reicht, deine eigenen Punkte und Bemerkungen je Ziel sowie «gewertet mit anders benanntem Gerät». **Erwartete Werte** (die Lösung) kommen nur mit dem Häkchen **«mit Lösung»** dazu; ohne Häkchen lässt leyoNET Begründungen weg, die einen erwarteten Wert nennen. Können in der Prüfung noch Lernende starten (z.B. eine Nachprüfung), ist «mit Lösung» zu Beginn aus und die Rückfrage warnt: Varianten wiederholen sich, eine Lösung könnte weitergegeben werden. Namen gehen nie mit, «bitte prüfen»-Hinweise auch nicht; offene Stellen meldet leyoNET vorher. Freigegeben werden nur abgegebene bzw. abgelaufene Plätze; ist eine Klasse gewählt, nur deren Plätze (eine weitere Freigabe ergänzt bzw. ersetzt). Die Lernenden öffnen **Prüfung beitreten**, tippen ihren Platz-Code ein und wählen **«Resultat ansehen»**. Das Cockpit zeigt «Resultate freigegeben: n Plätze» und je Gruppe «Resultate n/m»; **«Freigabe zurückziehen»** löscht die Berichte der angezeigten Plätze (z.B. nur dieser Gruppe) auf dem Server sofort. Mit der Prüfung verschwinden sie nach 60 Tagen.
13. **Neue Prüfung** bleibt offen, solange du sie offen lässt (auch während das Cockpit nachgeführt wird); nach dem Anlegen klappt sie zu, und das Cockpit der neuen Prüfung erscheint.

### Gruppen, Zeitfaktor und Zeitfenster

Dieselbe Prüfung für mehrere Klassen, auch an verschiedenen Tagen:

- **Gruppen** («In Gruppen aufteilen» beim Erstellen oder «Gruppe hinzufügen» im Cockpit): je Gruppe Name, Plätze und **Zeitfaktor**. Beispiel: drei Klassen zu 25 Plätzen ergeben 75 Plätze (höchstens 200 Plätze und 12 Gruppen je Prüfung). Die Platznummern beginnen mit dem Buchstaben der Gruppe (`A01`, `B01` …); eine Prüfung mit nur einer Gruppe nummeriert wie bisher (`01`, `02` …). Varianten verteilt der Server reihum über alle Plätze. «Hier erstellen» würfelt höchstens 60 Varianten (je Platz eine); bei mehr Plätzen, z.B. drei Klassen zu 25, wiederholen sie sich reihum, innerhalb einer Gruppe bis 60 Plätze hat jeder Platz eine andere.
- Im Cockpit ist jede Gruppe **einklappbar**. Ihre Kopfzeile zeigt Faktor, Zustand, Plätze, Beigetretene und Abgaben und hat **Freigeben**, **Gruppe beenden**, **Platzkarten** und **Auswerten** (nur die Abgaben dieser Gruppe). «Alle Gruppen freigeben» gibt die noch nicht freigegebenen frei. Bei einer freigegebenen Gruppe steht **«Starten bis»**: Bis dann können ihre Lernenden starten, wer begonnen hat, arbeitet fertig (leer = bis zum Beenden). Ein neues Datum gibt eine beendete Gruppe für alle wieder frei, die noch nicht begonnen haben.
- **Nachprüfung** (Knopf im Cockpit, z.B. für Kranke): eine neue Gruppe in derselben Prüfung, mit eigenen Platz-Codes, **gleich freigegeben** und mit «Starten bis» (Vorgabe in 14 Tagen, 17 Uhr; höchstens 60 Tage). Die Plätze bleiben offen, bis ihr Code verwendet wird; die Person meldet sich (mit SEB-Datei) mit dem Platz-Code an und drückt «Prüfung starten». Auswerten, Sichern und Resultate laufen mit der übrigen Prüfung. Ist die Hauptprüfung schon beendet, hat der Server ihren SEB-Schlüssel verworfen; die Nachprüfung bekommt einen neuen, und das Cockpit erinnert daran, die **SEB-Datei neu herunterzuladen**. Die Aufbewahrung verlängert sich bis 60 Tage nach «Starten bis». **Gruppe bearbeiten**: Name, Plätze und Faktor jederzeit ändern. Plätze kommen am Ende dazu; wegnehmen lassen sich nur unbenutzte Plätze am Ende, eine Gruppe löschen nur ohne benutzte Plätze.
- **Zeitfaktor** (1 bis 3): Arbeitszeit = Prüfungszeit × Faktor (gerundet) + Minuten Nachteilsausgleich. Den Faktor gibt es für eine ganze Gruppe (z.B. ×1.5 für Fachleute ICT) und je Platz als Nachteilsausgleich (Auswahl «Faktor wie Gruppe», ×1.25, ×1.5, ×2; ersetzt den Faktor der Gruppe). Die Minuten (+5′, +15′) kommen in jedem Fall dazu. Ein geänderter Faktor gilt sofort für alle, die gerade arbeiten.
- **Zeitfenster** statt gemeinsamem Start: Die Prüfung ist von–bis offen (höchstens 60 Tage ab heute). Die Lernenden treten bei, wann sie wollen; **ihre Zeit beginnt beim Beitreten** und endet spätestens mit dem Fenster. Prüfungszeit 0 heisst: keine Grenze je Person, nur das Fenster. Wer vor dem Öffnen beitritt, sieht «Die Prüfung öffnet am …». «Jetzt öffnen» zieht den Beginn vor, «Fenster schliessen» beendet für alle. Die Aufbewahrung verlängert sich bis 60 Tage nach dem Ende des Fensters.
- **Eckdaten bearbeiten** (im Cockpit): Bezeichnung, Prüfungszeit, Zeitfenster und (bis zum ersten Start) die Art lassen sich nach dem Erstellen ändern. Eine neue Zeit gilt sofort für alle, die gerade arbeiten; abgegebene und abgelaufene Plätze bleiben, wie sie sind (dafür gibt es «+5′» und «Wieder öffnen»).
- **Abgabe ansehen und simulieren:** Mit dem Auge im Cockpit oder in der Auswertung (Zeile wählen → «Abgabe ansehen und simulieren») öffnet die Lehrperson jederzeit die Session eines Platzes, auch nach der Abgabe. Das ist nur Ansehen: Ändern ist gesperrt, und gespeichert wird nichts. Im Simulationsmodus lässt sich ausprobieren, was nicht funktioniert (Ping, Befehle). Die Lernenden können eine abgegebene Arbeit nicht mehr ändern: Der Server nimmt danach nichts mehr an.
- **Auswertung je Gruppe:** Bei mehreren Gruppen zeigt die Auswertung Reiter («Alle», je Gruppe) mit Zahlen und Durchschnitt der gewählten Gruppe; CSV und Berichte enthalten die gewählte Gruppe (Dateiname mit Gruppenname). Die Note steht auf Zehntel (Schweizer Skala: 5 × Punkte / Maximum + 1, gerundet auf 0.1). Gruppe und Faktor je Platz stehen auch in der Sicherung.

### Nur im Safe Exam Browser (SEB)

Damit die Lernenden während der Prüfung nur leyoNET offen haben, lässt sich eine Server-Prüfung an den [Safe Exam Browser](https://safeexambrowser.org) binden:

1. Beim Anlegen **«Nur im Safe Exam Browser»** ankreuzen (oder später im Prüfungscockpit «Safe Exam Browser verlangen»). Der Server erzeugt einen **zufälligen Prüfungsschlüssel** (256 Bit). Er gilt, **solange die Prüfung läuft**; beim Beenden wird er gelöscht, die SEB-Datei funktioniert danach nicht mehr. «Neuer Schlüssel» macht bereits verteilte Dateien ungültig.
2. Im Cockpit stehen drei **Zufallspasswörter** (änderbar, «Neue Passwörter» würfelt neu):
   - **Startpasswort** (Konfigurationspasswort): SEB fragt beim Öffnen der Datei danach; die Datei ist damit verschlüsselt (AES-256). Leer lassen = unverschlüsselt.
   - **Admin-Passwort:** zum Bearbeiten der SEB-Einstellungen.
   - **Beenden-Passwort:** um SEB vor dem Ende zu verlassen (z.B. bei einem Problem am Platz).
   - Statt eines Passworts lässt sich ein **vorhandener SHA-256-Hash** eintragen (64 Hex-Zeichen, so wie SEB das Admin- bzw. Beenden-Passwort speichert, z.B. das Admin-Passwort der Schul-IT). leyoNET erkennt ihn und übernimmt ihn unverändert. Passwörter und Hashes werden nirgends gespeichert.
   Die Passwörter entstehen im Browser der Lehrperson (Admin- und Beenden-Passwort stehen nur als SHA-256-Hash in der Datei). Beim **Herunterladen der SEB-Datei** sichert leyoNET die drei Passwörter **verschlüsselt auf dem Server** (wie den Schlüssel, AES-256-GCM); gelingt das nicht, entsteht keine Datei. Im Cockpit zeigt **«Codes und Passwörter»** dann den Code zum Beenden, das Startpasswort, das Admin- und das Beenden-Passwort der verteilten Datei (ein eingetragener Hash bleibt ein Hash). Der SEB-Bereich schlägt beim nächsten Mal dieselben Passwörter vor. «SEB nicht mehr verlangen» löscht sie. «Passwörter notieren» speichert sie zusätzlich als Textdatei für dich.
3. **Weitere SEB-Einstellungen** (aufklappen; dieser Browser merkt sie sich, ohne Passwörter):
   - *Beenden:* Beenden erlaubt (`allowQuit`), **nach der Abgabe «Safe Exam Browser beenden» zeigen** (`quitURL`, Rückfrage mit `quitURLConfirm`), Tastenkürzel zum Beenden sperren (`ignoreExitKeys`). Das Seitenmenü von SEB für Windows (links, Windows-Taste + A, ab Werk an) ist immer aus (`showSideMenu`), damit es sich beim Tippen nicht öffnet.
   - *Anzeige:* Neu laden mit Knopf, Taskleiste, Uhr, Zoom, Rechtschreibprüfung.
   - *Absicherung:* andere Programme erkennen (`enableAppSwitcherCheck`), Zwischenablage nur innerhalb von SEB (Vorgabe **aus**: `clipboardPolicy` 0, Kopieren und Einfügen wie gewohnt; ein: `clipboardPolicy` 2 bzw. `enablePrivateClipboard` auf macOS, dabei übernimmt SEB für Windows eingefügten Text in Eingabefeldern oft nicht), virtuelle Maschine, Bildschirm teilen, WLAN-Steuerung, Mikrofon, Kamera, Höchstzahl Bildschirme.
   - *Weitere erlaubte Adressen* (eine pro Zeile, Host oder Host/Pfad), z.B. eine Formelsammlung. Alles andere sperrt SEB.
   Der Beenden-Link ist ab Werk eingeschaltet, auch beim Hochladen einer Prüfungsdatei und wenn SEB im Cockpit nachträglich verlangt wird (ausschalten unter *Beenden*). Ohne ihn bleibt nach der Abgabe nur «Schliessen» und eine leere Fläche. Eine schon verteilte SEB-Datei ohne Beenden-Link neu herunterladen. Der Beenden-Knopf erscheint erst nach der Abgabe und nur im SEB; er führt genau auf die Adresse, mit der SEB die App geöffnet hat (auch ältere Dateien mit `/admin?seb=…`), sonst erkennt SEB den Beenden-Link nicht. Beendet die Lehrperson den Prüfungsmodus mit ihrem Code, schliesst sich SEB mit Beenden-Link gleich mit; der Server merkt sich dafür nur «Beenden-Link ja/nein». Eine **Grenze für Passwort-Versuche kennt SEB nicht** (in der SEB-Spezifikation gibt es keinen solchen Schlüssel); dafür begrenzt leyoNET die Versuche beim eigenen Code zum Beenden.
4. **SEB-Datei herunterladen** (`leyonet-<prüfung>.seb`) und an die Prüfungsrechner verteilen (z.B. über das Schulnetz oder einen USB-Stick). Doppelklick startet SEB, fragt nach dem Startpasswort und öffnet leyoNET direkt mit «Prüfung beitreten». Dann wie gewohnt den Platz-Code eingeben.
5. SEB erlaubt nur Adressen des eigenen Servers (und die freigegebenen), keine Downloads, kein Zurück.

Ohne SEB und ohne den Schlüssel nimmt der Server weder den Beitritt noch das Speichern an («Diese Prüfung läuft nur im Safe Exam Browser»). Geprüft werden der Schlüssel (aus der Start-Adresse) und die Kennung «SEB/…» des Browsers. **Grenze:** Wer die SEB-Datei *und* das Startpasswort hat, könnte den Schlüssel auslesen und mit einem anderen Browser vortäuschen, SEB zu sein. Darum Datei und Startpasswort nicht an die Klasse geben, sondern auf den Prüfungsrechnern bereitstellen; das Startpasswort tippt die Lehrperson ein. Den Safe Exam Browser selbst installiert die Schul-IT; leyoNET liefert nur die Konfiguration.

### Wer ist wer?

Der Server kennt **keine Namen**, nur Plätze. Die Zuordnung behältst du:

- Du verteilst die Platzkarten gezielt (Sitzplan) bzw. die Lernenden schreiben ihren Namen auf die Karte und geben sie am Ende zurück.
- Im Auswertungsfenster kannst du eine **Namensliste** einfügen (je Zeile «07 Anna Muster»). Die Namen erscheinen in der Tabelle, in der CSV-Datei und in den Berichten, werden aber weder gespeichert noch an den Server geschickt und sind beim Schliessen des Fensters weg.

Die Lernenden müssen dir also nichts schicken; der Platz-Code ist zugleich ihre Abgabe.

### Sicherheit und Aufbewahrung

- Der Schlüssel liegt auf dem Server **verschlüsselt** (AES-256-GCM, abgeleitet vom Admin-Passwort). Wird das Admin-Passwort geändert, lässt er sich nicht mehr entschlüsseln; dann den Schlüssel im Auswertungsfenster von Hand laden.
- Die Lernenden erhalten nur die Prüfungsdatei (ohne Lösungen). Der Platz-Code ist wie ein Passwort: Wer ihn kennt, arbeitet an diesem Platz.
- Prüfung, Abgaben und Platz-Codes werden **60 Tage** nach dem Anlegen gelöscht (Aufbewahrung für Einsicht und Rekurs) oder mit «Löschen» (rote Rückfrage) in den Papierkorb gelegt; der Papierkorb hat dieselbe Frist, «Endgültig löschen» entfernt sofort.
- Gesperrt werden auf dem Server auch das Löschen der Session und das Speichern nach Ablauf (30 Sekunden Kulanz für die letzte Übertragung).

### Übungen begleiten (ohne Prüfung)

- **Mit dem Session-Code:** Datei → Online-Session → «Session ansehen» und den Code der lernenden Person eingeben. Der Stand erscheint live und nur lesend; die Person arbeitet ungestört weiter. Der Balken oben zeigt, ob ihr Gerät verbunden ist.
- **Klassen-Sessions:** In der Admin-Konsole bei der Klasse «Ansehen» neben jeder Session.
- **Eigene Session sperren:** Lernende (und Lehrpersonen) können ihre Session unter Datei → Online-Session mit einer **PIN** (4 bis 8 Ziffern) sperren. Wer den Code kennt, kann dann nur noch ansehen; weiterarbeiten an einem anderen Gerät geht nur mit der PIN. Auch ohne Sperre arbeitet immer nur **ein** Gerät in einer Session: Öffnet ein zweites Gerät den Code, während das erste verbunden ist, kann es nur ansehen.

## Auswerten

Werkzeuge → Aufgabe prüfen … (Abgaben auswerten):

1. **Prüfungsschlüssel laden**, dann alle Abgaben auf einmal wählen. Jede Abgabe wird mit ihrer Variante ausgewertet; Dateien einer anderen Prüfung werden gemeldet.
2. **Farben:** grün = voll erfüllt, gelb = teilweise, rot = nicht erfüllt, grau = aus der Datei nicht prüfbar, **orange (gestrichelt, «?») = bitte von Hand prüfen**. Orange wird ein Ziel, wenn die Automatik unsicher ist (Ablauf wie bei deep-check):
   - **Gerät anders benannt:** Heisst ein verlangtes Gerät anders (z.B. «WS-BE-07» statt «PC 1»), ordnet leyoNET es zu: gleicher Typ, verlangte Adresse oder Adresse im verlangten Netz, ähnlicher Name. Genommen wird nur ein eindeutig bester Kandidat (bei zwei gleich guten keiner, dann bleibt das Ziel offen und die Lehrperson entscheidet). **Nur das Ziel für die Benennung** (Baustein «Gerät vorhanden») kostet dann Punkte; alle anderen Ziele werden mit dem zugeordneten Gerät gewertet und tragen den Hinweis «Gewertet mit anders benanntem Gerät: WS-BE-07 → PC 1» (Auswertung, Vergleich, Einzelbericht und freigegebenes Resultat). Höchstens 24 Namen je Abgabe werden zugeordnet. Die orange Rückfrage «Gerät anders benannt?» bleibt nur für Fälle, die die Zuordnung nicht auflöst.
   - **Freitext-Antwort weicht ab** (vielleicht gleichwertig formuliert) oder im Schlüssel steht keine Lösung. Auswahlfragen sind eindeutig und werden nicht orange.
   - **Dokumentation teilweise erkannt:** Werte fehlen in der Notiz, sind aber vielleicht anders geschrieben; die Notiz steht dabei.
   - **Von Hand** (Baustein `manual`): Punkte eintragen.
   Ein Klick auf die Zelle zeigt den Grund. **«Bestätigen»** übernimmt die automatischen Punkte, sonst eigene Punkte eintragen; danach ist das Ziel geprüft (Häkchen). «wieder offen» macht es wieder orange. Oben stehen die Zahl der offenen Stellen und **«Nächste offene Stelle →»**, bei jeder Abgabe «n zu prüfen». Sind noch Stellen offen, fragt leyoNET vor CSV und Berichten nach. Bestätigungen stehen als eigene Punkte in der Korrekturdatei.
3. In der Tabelle eine Zelle anklicken: **eigene Punkte** und **Bemerkung** je Ziel; auf den Dateinamen klicken für eine **Bemerkung zur ganzen Abgabe**. Oben stehen Notendurchschnitt, genügende und ungenügende Noten (ohne Notenskala die Punkte im Schnitt); bei mehreren Klassen zeigt jeder Reiter den Notendurchschnitt der Klasse (⌀). Die gewählte Abgabe ist als ganze Zeile markiert, und die Spalte mit Platz bzw. Dateiname bleibt beim seitlichen Scrollen stehen. Unter der Tabelle steht zur gewählten Abgabe ein **Vergleich «abgegeben – erwartet»** wie bei `git diff`: erfüllte Ziele grau, bei Abweichungen rot (−) was die Abgabe enthält, grün (+) was erwartet war, abweichende Werte (z.B. Gateway, Netz, DHCP-Bereich, Antwort) zusätzlich markiert, gegliedert nach Teilen mit Punkten je Teil. «Nur Abweichungen» blendet Erfülltes aus; ein Klick auf ein Ziel wählt die Zelle zum Korrigieren. «Korrektur speichern/laden» sichert das in einer Datei bei dir.
4. **Als CSV speichern** (Punkte, Note, Bemerkung) und **Berichte (HTML)**: je Abgabe eine Druckseite mit allen Zielen, Punkten, Gründen und Bemerkungen für die Prüfungseinsicht. Bei Benotung steht in der CSV-Datei direkt **vor der Spalte «Note» eine leere Spalte «SNName»**, in die du die Namen von Hand einträgst (leyoNET speichert keine Personennamen).
5. **Auffällig ähnliche Abgaben** werden markiert: Geräte genau an denselben Stellen kommen bei selbst gebauten Netzen praktisch nie vor. Bei Fehlersuche-Prüfungen (vorgegebenes Netz) entfällt der Vergleich. Der Hinweis ist ein Anlass zum Nachschauen, kein Beweis.

## Was leyoNET nicht verhindern kann

leyoNET läuft vollständig auf dem Gerät der Lernenden und ist offen (AGPL). Was dort läuft, lässt sich mit Aufwand untersuchen oder umgehen:

- Wer die Browserdaten löscht oder eine **andere Kopie** von leyoNET öffnet, ist nicht mehr im Prüfungsmodus und könnte dort den Generator mit den Werten vom Aufgabenblatt füttern.
- Dateien lassen sich weitergeben; leyoNET kennt bewusst keine Konten und keine Namen.
- Die Lösung einer Netzwerkprüfung lässt sich aus der Vorgabe ableiten – das ist die Aufgabe.

Darum gehört zur Prüfung die **Organisation**:

- Prüfungsrechner oder ein abgesicherter Browser (z.B. Safe Exam Browser) mit nur leyoNET und ohne Internet; am besten die Einzeldatei `leyonet.html` lokal.
- Eigene Variante je Platz (Generator oder Fehlersuche): Abschreiben vom Nachbarn bringt dann nichts.
- Prüfungsdatei erst zu Beginn verteilen, Schlüssel und Musterlösungen nie an die Klasse geben (auch nicht in eine gemeinsame Ablage).
- Code erst am Ende eingeben, nicht vor der Klasse.

## Dateiformate

- Prüfungsdatei: normale Projektdatei (`netzwerk-simulator`) mit `tasks.exam` (Kennung, Variante bzw. Varianten zur Auswahl, Prüfwert des Codes, Dauer, Punkteraster). Antworten auf Fragen stehen in `tasks.answers`.
- Schlüssel: `meta.format = "netzwerk-simulator-pruefungsschluessel"`, je Variante die vollständige Aufgabe.
- Abgaben bzw. Sicherung einer Server-Prüfung: `meta.format = "netzwerk-simulator-abgaben"` mit Titel, Bezeichnung, Schlüssel und je Platz `seat`, `updated`, `project`; dazu optional `exam` (`minutes`, `started`, `saved`, je Platz `id`, `submitted`, `extra`) und `corrections` (Nachkorrektur je Platz, gleiche Felder wie die Korrekturdatei).
- Austausch mit einer KI: `format = "leyonet-ki-aufgabe"` (eine Aufgabe) bzw. `format = "leyonet-pruefung"` (ganze Prüfung mit Varianten), siehe «Aufgaben und Prüfungen mit KI».
- Korrektur: `meta.format = "netzwerk-simulator-korrektur"`, je Datei Punkte, Bemerkungen und Gesamtbemerkung. Sie enthält Dateinamen der Abgaben und bleibt bei der Lehrperson.

Bausteine im Detail: [aufgaben.md](aufgaben.md).
