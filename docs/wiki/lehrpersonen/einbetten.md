---
titel: In eine Seite einbetten
kurz: leyoNET als iframe in Lernplattform, Schul-Website oder Prüfungssystem; eigene Subdomain embedded.leyonet.ch, alles über die Adresse einstellbar, Stand per postMessage an die Gastgeber-Seite.
reihenfolge: 10
verwandt: [webversion, pruefungen, faq]
hilfe: [embed]
---
## Wozu einbetten

leyoNET lässt sich als Fenster (`<iframe>`) in eine andere Seite einbinden – eine Lernplattform (Moodle, Teams, Ilias), eine Schul-Website oder ein Prüfungssystem. So arbeiten die Lernenden mitten in der Aufgabe, ohne leyoNET getrennt zu öffnen, und ein Prüfungssystem bekommt ihren Stand zurück.

## Eigene Adresse: embedded.leyonet.ch

Die Einbett-Variante läuft unter einer **eigenen Subdomain** (`embedded.leyonet.ch`), die die einzelne HTML-Datei **statisch** ausliefert. Das ist bewusst getrennt vom Prüfungs- und Admin-Server (`app.leyonet.ch`): Nur die statische Variante erlaubt das Einbetten in fremde Seiten; der Prüfungsserver verbietet es weiterhin, damit niemand das Cockpit in eine fremde Seite spannen und darüber täuschen kann (Clickjacking).

```html
<iframe
  src="https://embedded.leyonet.ch/?einbetten&profil=3&bearbeiten=1&speichern=1&sprache=de"
  style="width: 100%; height: 640px; border: 0"
  title="leyoNET"
  allow="fullscreen"
></iframe>
```

## Alles über die Adresse einstellbar

- `einbetten` – schaltet den Modus ein (ohne ihn passiert nichts)
- `profil` – Funktionsprofil `1`–`5` (Vorgabe `2`): wie viel vom Simulator sichtbar ist
- `bearbeiten` – `1` ändern erlaubt (Vorgabe), `0` nur ansehen
- `speichern` – `1` der Stand wird an die Seite gemeldet (Vorgabe), `0` nicht
- `schlank` – `1` schlanke Prüfungs-Oberfläche (Vorgabe `0`)
- `sprache` – `de` oder `en` (ohne Angabe: Browsersprache)

Es gibt **keine vorgegebenen Beispielnetze**: leyoNET startet leer. Ein Startnetz gibt die einbettende Seite vor.

## Schlanke Oberfläche für Prüfungen (schlank=1)

`schlank=1` blendet alles aus, was man in einer Prüfung nicht braucht, und sperrt die zugehörigen Befehle und Tastenkürzel: Menüleiste, Befehlssuche (Strg+K), Projektname, Rack, Snapshots, IP-Rechner, CLI-Knopf, Demos, Kosten, Profilwahl, Session/Admin, Stockwerk-Leiste und den Aufgaben-/Katalog-Bereich – ebenso Öffnen, Neu, Speichern, Export und Drucken (Strg+O/N/S/P). Sichtbar bleiben Rückgängig/Wiederholen, Auswahl/Kabel/Bereich, Zoom und Einpassen, die Hilfe (F1), der Wechsel Entwurf ↔ Simulation, der Geräte-Shop, die Eigenschaften mit «Erweitert …» (E), die Eingabeaufforderung der Geräte in der Simulation (z.B. für `ping`) und die Paketliste. «Über leyoNET» mit dem Quellcode-Link bleibt immer erreichbar. Netze lädt dann nur die Gastgeber-Seite (`laden`).

Bettet ein Prüfungssystem leyoNET in ein abgeschottetes `<iframe sandbox>` ohne `allow-same-origin` ein, verweigert der Browser den Zugriff auf den Browser-Speicher. leyoNET erkennt das und arbeitet mit einem Speicher im Arbeitsspeicher weiter, ganz ohne Eingriff der einbettenden Seite.

## Zusammenspiel mit der Seite (postMessage)

leyoNET und die Gastgeber-Seite reden über `window.postMessage`. Jede Nachricht trägt den Schlüssel `leyonet`.

- leyoNET meldet `{ leyonet: 'bereit', version }` beim Start und `{ leyonet: 'projekt', projekt: '<JSON>' }` bei jeder Änderung (nur wenn `speichern=1`).
- Die Seite kann `{ leyonet: 'laden', projekt: '<JSON>' }` schicken (Netz vorgeben) und `{ leyonet: 'anfordern' }` (Stand sofort holen).

Übertragen wird nur das gebaute Netz (Format `netzwerk-simulator`), nie Personendaten. Warum nicht einfach im Browser gespeichert wird: Moderne Browser trennen den Speicher eines iframes je nach einbettender Seite und löschen ihn teils automatisch. Darum hält die Gastgeber-Seite den Stand fest – in der Prüfung beim Abgeben.

## Datenschutz und Herkunft

Kein Browser-Speicher, keine Cookies, kein Tracking, keine externen Ressourcen. Die einbettende Seite darf im Projekt keine Personendaten mitschicken. Der Quellcode-Link (AGPL) und das Branding bleiben auch eingebettet sichtbar.
