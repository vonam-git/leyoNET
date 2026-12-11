# leyoNET – Hinweise für die Arbeit am Projekt

leyoNET ist ein Netzwerk-Simulator für den Informatik-Unterricht (1. Lehrjahr bis Fachhochschule) der Brüder Mark und Mika. Er läuft als einzelne HTML-Datei im Browser, als Webversion mit Node-Server (Plesk) und als Desktop-App (Tauri). Überblick: [README.md](README.md), Doku in [docs/](docs/). Abläufe für Release, Impressum/Datenschutz der Website und Plesk: [docs/ablaeufe.md](docs/ablaeufe.md).

## Arbeitsweise

- Mark spricht Deutsch (Schweiz). Antworten auf Deutsch, Schweizer Schreibweise («ss» statt «ß», «…»-Anführungszeichen).
- Gearbeitet wird auf `develop`. `main` ist die stabile Version (Pull Request von `develop`). Plesk liefert `develop` aus.
- Vor jedem Commit: `npm run release` (Typprüfung, Tests, Server-Tests, Build, `release/leyonet.html`, Release-Prüfung). Die Datei `release/leyonet.html` ist eingecheckt und muss zum Code passen, sonst schlägt die CI fehl.
- Automatische Prüfungen: CI bei jedem Push; jeden Montag `.github/workflows/woechentlich.yml` (Funktionsprüfung plus Abgleich der RFCs mit dem RFC-Index, bei Handlungsbedarf ein Issue). Offene Issues «Wöchentliche Prüfung: Handlungsbedarf» zu Beginn einer Sitzung ansehen und erledigen.
- Oberflächentests: `PW_EXECUTABLE=<chromium> npx playwright test` nach `npm run build`.
- Nach Abschluss committen und pushen. Offene Punkte nach jeder Sitzung nachführen (erledigt abhaken, neue ergänzen), nie im öffentlichen Repository: auf der eigenen VM in `~/KI_Workspace/leyonet-privat/offene-aufgaben.md` (Ordner siehe `scripts/privat.mjs`), in der claude.ai-Cloud im Projekt unter `claude/offene-aufgaben.md`. Impressum/Datenschutz: `node scripts/rechtstexte.mjs` (siehe [docs/ablaeufe.md](docs/ablaeufe.md)).
- **Plesk-Schritte nennen:** Mark hat das Repo in Plesk verbunden (Branch `develop`). Nach jedem Push am Ende der Antwort sagen, was er in Plesk tun muss, in dieser Reihenfolge: *Git → Pull Updates*, *Jetzt bereitstellen*, *Node.js → App neu starten*. Dazu nennen, ob etwas Zusätzliches nötig ist (z.B. neue Umgebungsvariablen, geänderte Einstellungen unter Node.js) oder ob nur der Neustart wichtig ist (Änderungen in `server/`).

## Architektur

- `src/core/`: Simulationskern ohne DOM, unveränderliche Topologie (`model/topology.ts` liefert `Result<T>` mit Fehlercodes), diskrete Ereignis-Simulation (`sim/`, IPv6-Stack in `sim/ip6.ts`, IP-Version je Projekt: `topology.ipMode`), Protokolle nach Standard, Kodierung in echte Bytes (`wire/`), CLI (`cli/`), Aufgabenprüfung (`tasks/`).
- `src/ui/`: Svelte 5 (Runes). Zustand in `state/*.svelte.ts`, Befehle, Menüs und Tastenkürzel in `commands.svelte.ts`, Funktionsprofile in `features.ts`, Shop in `shop.ts`, Übungskatalog in `catalog.ts` (jede Übung braucht eine Musterlösung in `catalog.test.ts`), Demo-Netze in `demos.ts` (Projektdateien in `docs/beispiele/`; `demos.test.ts` führt jede Demo aus und prüft ihr Ergebnis, neue Protokolle bekommen eine Demo). Geräteeinstellungen: rechts nur Grundeinstellungen, alles Weitere in Fenstern `DeviceWindow.svelte` (Reiter, verschiebbar, mehrere offen); Formulare speichern mit `use:autosave` (`autosave.ts`) statt «Übernehmen».
- `src/i18n/de.json`, `en.json`: Alle Texte. Ein Test prüft, dass jeder im Code verwendete Schlüssel existiert. Neue Funktionen brauchen de und en, plus Hilfe (`help.<thema>.title/body`) und gegebenenfalls Funktionsschalter (`features.ts`, `feature.<id>` und `.hint`).
- `server/`: Node-Server ohne Abhängigkeiten (Sessions, Klassen, Rückmeldungen, Admin). In Plesk: Anwendungsstamm `<repo>/server`, Startdatei `start.cjs`, Dokumentstamm `<repo>/server/public`. Siehe `docs/plesk.md`.
- Die Quell-HTML heisst `dev.html` (nicht `index.html`), damit ein Webserver sie nie als Startseite ausliefert. Dev-Server: `http://localhost:5173/dev.html`.

## Feste Regeln

- **Datenschutz (revDSG/DSGVO):** Keine Personendaten speichern, keine Konten, kein Tracking, keine Cookies, keine externen Ressourcen (CSP `connect-src 'none'` in der Datei). Sessions enthalten nur technische Konfiguration. Siehe `docs/datenschutz.md`.
- **Herkunft:** Keinen fremden Code, keine Icons, Schriften oder Texte kopieren. Neue Pakete nur mit freigegebener Lizenz (`scripts/third-party-licenses.mjs`). Beispieldomains nur `.example` (RFC 2606), Adressen aus RFC 1918/5737. Siehe `docs/herkunft.md`.
- **Lizenz:** AGPL-3.0-or-later. Name und Logo (`branding/`) sind ausgenommen (`NOTICE.md`). Der Link zum Quellcode unter «Über» muss bleiben (AGPL §13, prüft die Release-Prüfung).
- **Kompatibilität:** Technische Kennungen bleiben unverändert, damit alte Dateien und Einstellungen funktionieren: Projektformat `netzwerk-simulator`, Speicherschlüssel `netzwerk-simulator.*`, Funktionsdatei `netzwerk-simulator-features`.
- **Normen:** Jede in Code, Texten oder Doku zitierte Norm (RFC, IEEE 802.x, ITU-T, DOCSIS) steht in `docs/normen.json`, sonst schlägt `npm run release` fehl. Immer die aktuell gültige Ausgabe verwenden; abgelöste RFCs ersetzen. Bei Prüfung einer IEEE-/ITU-T-Norm `geprueft` nachführen. Siehe `docs/normen.md`.
- **IT-Sicherheit:** Bei jeder Änderung eine Sicherheitsprüfung machen (Checkliste in [docs/sicherheit.md](docs/sicherheit.md)): Wie könnte man das ausnutzen, den Server lahmlegen oder fremde Daten lesen? Befunde beheben, Tests ergänzen, `docs/sicherheit.md` nachführen und Mark in der Antwort kurz sagen, was geprüft wurde.
- **Doku nachführen:** Neue Funktionen gehören in die passende Datei unter `docs/`, in die F1-Hilfe und ins Wiki (`docs/wiki/`, dann `npm run wiki`). Bei jedem Release die Liste in `docs/doku-pruefung.md` durchgehen; `src/docs.test.ts` prüft Verweise, Zahlen und Versionen automatisch.
