# Abläufe für die Arbeit am Projekt

Ergänzt [`CLAUDE.md`](../CLAUDE.md) um Abläufe, die nicht in jeder Sitzung vorkommen: Release, Impressum und Datenschutz der Website, Plesk und praktische Hilfen. Die laufende Liste der offenen Punkte liegt nicht im (öffentlichen) Repository, sondern im claude.ai-Projekt «leyoNET» (`claude/offene-aufgaben.md`) bzw. auf der eigenen VM in `~/KI_Workspace/leyonet-privat/offene-aufgaben.md` (früher `~/leyonet-privat`, Suchreihenfolge in `scripts/privat.mjs`).

**Was Claude nicht kann** (in der Cloud-Sitzung von claude.ai, GitHub-Proxy): Tags setzen oder pushen, Releases erstellen oder veröffentlichen, Branches löschen, Repository-Einstellungen ändern. Das macht Mark. Pull Requests erstellen und mergen geht (über `gh api`). Auf der eigenen VM hat Claude Code Marks GitHub-Zugang; Tags, Releases und Löschen fragt es trotzdem immer zuerst (`.claude/settings.json`).

## Projekt in Kürze

- leyoNET ist ein Netzwerk-Simulator für den Informatik-Unterricht (1. Lehrjahr bis Fachhochschule), von Mark und Mika. Überblick: [README](../README.md), Architektur: [entwicklung.md](entwicklung.md).
- Drei Auslieferungen: Einzeldatei `release/leyonet.html` (eingecheckt, muss zum Code passen), Webversion mit Node-Server auf Plesk ([plesk.md](plesk.md)), Desktop-App (Tauri, [desktop.md](desktop.md)).
- Website: `website/httpdocs` (leyonet.ch, statisch, Mark lädt sie selbst hoch). Wiki-Quellen in `docs/wiki/`, erzeugt mit `npm run wiki`.
- Website-Zahlen: Die aus dem Code ableitbaren Zahlen auf der Startseite (Zahl der Demo-Netze, Version in beiden Sprachen) führt `npm run website` automatisch nach; `npm run release` ruft das zu Beginn selbst auf, und der Testlauf prüft es (so bleibt die Startseite ohne Handarbeit aktuell). Die gerundeten Marketing-Zahlen mit «+» (Übungen, Normen, Tests) und die kuratierte Zahl der Gerätetypen bleiben bewusst von Hand gepflegt (andere Tests prüfen sie als Untergrenze).
- Labor der Website: `website/httpdocs/js/labor.js` entsteht bei `npm run build` aus `src/labor/` (Kern, Befehlszeile und Paketdetails, Texte aus `src/i18n` gekürzt). Die Datei ist eingecheckt, die CI prüft, dass sie zum Code passt. Neue Netze im Labor: `src/labor/scenarios.ts`.
- Versionen: [versionen.md](versionen.md), Release-Texte in `docs/releases/`. Aktuell ist die Version aus `package.json`.

## Release

Version an allen Stellen hochzählen (`package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, Release-Text, `versionen.md`). Die Version im Website-HTML (beide Sprachen) setzt `npm run website` bzw. `npm run release` automatisch. Danach Mark sagen, dass er den Tag setzt:
```
git checkout main && git pull && git tag vX.Y.Z && git push origin vX.Y.Z
```
Der Tag startet den Build der Installer. Danach unter *Releases* den Entwurf prüfen und veröffentlichen.

## Impressum und Datenschutzerklärung der Website

Die echten Dateien `website/httpdocs/impressum.html` und `website/httpdocs/datenschutz.html` enthalten Marks Ortsangabe. Sie sind **absichtlich nicht im Repository** (`.gitignore`). Im Repository liegen nur die Vorlagen:

- `website/httpdocs/impressum.vorlage.html`
- `website/httpdocs/datenschutz.vorlage.html`

Die Vorlagen enthalten den Platzhalter `[PLZ Ort]` (als `<span class="platzhalter">…</span>`). Öffentliche Kontaktadresse ist `info@leyonet.ch`. Diese darf überall stehen. Marks private E-Mail-Adresse und Anschrift gehören nirgends ins Repository, in keine Doku, keinen Commit und keine Ausgabe.

**Ablauf bei jeder Website-Änderung, die diese Seiten betrifft** (z.B. neue Version im `?v=`-Parameter oder geänderter Text der Vorlage):

1. `node scripts/rechtstexte.mjs` erzeugt beide Dateien aus den Vorlagen. Die Ortsangabe kommt aus `LEYONET_ORT` oder `ort.txt` im privaten Ordner (`LEYONET_PRIVAT`, `~/KI_Workspace/leyonet-privat` oder `~/leyonet-privat`) (eine Zeile «PLZ Ort») und wird nie ausgegeben. Claude liest die erzeugten Dateien nicht (Leseverbot in `.claude/settings.json`).
2. In der claude.ai-Cloud fehlt `ort.txt`: Claude fragt Mark einmal nach der Ortsangabe, setzt sie nur als `LEYONET_ORT` für diesen Aufruf und **schickt die beiden Dateien als Datei** an Mark (nicht als Text im Chat).
3. Vor dem Commit prüfen, dass `git status` die beiden Dateien nicht anzeigt.
4. Mark lädt sie mit dem Rest von `website/httpdocs` auf den Webserver.

Ändert sich der Text von Impressum oder Datenschutz, immer zuerst die Vorlage anpassen, dann die Dateien neu erzeugen.

## Google Search Console (Seiten nicht indexiert)

Was die Gründe bedeuten und was zu tun ist:

| Grund | Bedeutung | Tun |
|---|---|---|
| Seite mit Weiterleitung | `http://` und `www.` leiten auf `https://leyonet.ch/` um | nichts, so gewollt |
| Alternative Seite mit richtigem kanonischen Tag | z.B. `/index.html`, `/wiki/index.html`, Suche `?q=…` zeigen auf die kanonische Adresse | nichts, so gewollt |
| Duplikat – vom Nutzer nicht als kanonisch festgelegt | gleiche Seite unter mehreren Adressen ohne kanonischen Link; betraf die App (`app.leyonet.ch/`, `/admin`, `/?schaufenster`, `/?klasse=…`) | seit 30.11.2026 kanonischer Link `/` in der App, Admin-Konsole mit `X-Robots-Tag: noindex`, `robots.txt` sperrt `/api/`; danach «Validierung starten» |
| Nicht gefunden (404) | Adressen, die es nicht (mehr) gibt; die Sitemaps enthalten nur gültige Seiten (geprüft) | Beispiel-URLs ansehen: alte Adresse → Umleitung in `.htaccess` ergänzen, sonst ignorieren |
| Gecrawlt – zurzeit nicht indexiert | Google hat die Seite gesehen, nimmt sie (noch) nicht auf; typisch für neue oder sehr ähnliche Seiten | nichts erzwingen; Seiten mit eigenem Inhalt und Verweisen stärken, nach einigen Wochen erneut ansehen |

Die Fehlerseite `404.html` trägt `noindex` (früher kanonisch auf sich selbst, also indexierbar).

**Suchbegriff «Netzwerksimulator»:** Titel, Beschreibung, Hauptüberschrift (`<h1>` mit Oberzeile «Netzwerksimulator für den Unterricht»), strukturierte Daten (`alternateName`, `keywords` mit beiden Schreibweisen) und der Link vom Wiki zur Startseite («leyoNET Netzwerksimulator – Startseite») nennen das Wort. Nicht mit Wiederholungen füllen (Google wertet das ab). Was am meisten hilft: Links von anderen Seiten mit dem Wort, z.B. von Schul-Websites, Modulunterlagen, Lehrmittel-Sammlungen oder dem GitHub-Repository. In der Search Console unter «Leistung» → «Suchanfragen» beobachten, wie sich «netzwerksimulator» und «netzwerk-simulator» entwickeln.

## Plesk

Einrichtung, Umgebungsvariablen und Updates in [plesk.md](plesk.md) (Branch `develop`, Anwendungsstamm `<repo>/server`, Startdatei `start.cjs`, Dokumentstamm `<repo>/server/public`). Git-Pull, Neustart und das Hochladen von `website/httpdocs` macht Mark. Zugangsdaten für Plesk, FTP oder den Admin der Webversion gehören nicht in Dateien, die Claude liest.

## Hilfen für die Arbeit

- Texte: `src/i18n/de.json` und `en.json`. Ein Test prüft, dass jeder verwendete Schlüssel existiert. Neue Schlüssel am besten mit einem kleinen Skript neben einem vorhandenen Schlüssel einfügen (Reihenfolge beibehalten).
- Admin-Konsole lokal testen: `DATA_DIR=<tmp> ADMIN_PASSWORD=<pw> PORT=8790 node server/start.cjs`, vorher `npm run build && cp dist/index.html release/leyonet.html`. Mit Zwei-Faktor braucht ein Testskript TOTP-Codes; jeder Code gilt nur einmal.
- Server-Tests: `npm run test:server`. Pull Requests: `gh api repos/vonam-git/leyoNET/pulls` (nach grüner CI mit `PUT …/pulls/<n>/merge`).
