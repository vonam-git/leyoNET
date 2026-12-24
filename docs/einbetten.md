# leyoNET in eine fremde Seite einbetten

leyoNET lässt sich als `<iframe>` in eine andere Seite einbinden – eine Lernplattform
(Moodle, Teams, Ilias), eine Schul-Website oder ein Prüfungssystem. So arbeiten die
Lernenden mitten in der Aufgabe, ohne leyoNET getrennt zu öffnen, und das Prüfungssystem
bekommt ihren Stand zurück.

## Eigene Adresse: `embedded.leyonet.ch`

Die Einbett-Variante läuft unter einer **eigenen Subdomain** (`embedded.leyonet.ch`), die
die einzelne HTML-Datei **statisch** ausliefert. Das ist bewusst getrennt vom Prüfungs- und
Admin-Server (`app.leyonet.ch`): Nur die statische Variante erlaubt das Einbetten in fremde
Seiten; der Prüfungsserver verbietet es weiterhin (`frame-ancestors 'none'`, `X-Frame-Options:
DENY`), damit niemand das Cockpit in eine fremde Seite spannen und darüber täuschen kann
(Clickjacking). Einrichtung in Plesk: siehe [docs/plesk.md](plesk.md).

```html
<iframe
  src="https://embedded.leyonet.ch/?einbetten&profil=3&bearbeiten=1&speichern=1&sprache=de"
  style="width: 100%; height: 640px; border: 0"
  title="leyoNET"
  allow="fullscreen"
></iframe>
```

## Wiki-Seiten in deep-check

Die Seiten des Wikis (`https://leyonet.ch/wiki/…`) dürfen **nur in deep-check** eingebettet
werden (`frame-ancestors 'self' https://deep-check.ch https://*.deep-check.ch`, nur für `/wiki/`
in `website/httpdocs/.htaccess`; alle anderen Seiten von leyonet.ch bleiben gesperrt). deep-check
zeigt sie in der Werkstatt mit dem Knopf «Hier lesen» neben jedem Link ins Wiki. Eingebettet
blendet `js/site.js` Kopf, Seitenleiste, Blättern und Fuss aus, öffnet Links aus dem Wiki hinaus
(Übungen, App, Normen) in einem neuen Tab und zählt keine Besuche.

## Alles über die Adresse einstellbar

| Parameter | Werte | Vorgabe | Wirkung |
|---|---|---|---|
| `einbetten` | (nur vorhanden) | – | Schaltet den Einbett-Modus ein. Ohne ihn passiert nichts. |
| `profil` | `1`–`5` | `2` | [Funktionsprofil](funktionsprofile.md): wie viel vom Simulator sichtbar ist. |
| `bearbeiten` | `1`/`0` (auch `ja`/`nein`) | `1` | `0` = nur ansehen, keine Änderung möglich. |
| `speichern` | `1`/`0` | `1` | `0` = der Stand wird nicht an die Seite gemeldet. |
| `schlank` | `1`/`0` | `0` | `1` = schlanke Oberfläche für Prüfungen (siehe unten). |
| `sprache` | `de`/`en` | Browsersprache | Sprache der Oberfläche. |

Es gibt **keine vorgegebenen Beispielnetze**: leyoNET startet leer. Ein Startnetz gibt die
Gastgeber-Seite über die Schnittstelle unten vor (`laden`).

## Schlanker Modus für Prüfungen (`schlank=1`)

Für eine Prüfung soll die Oberfläche nur das Nötige zeigen und nichts erlauben, womit man
die Aufgabe verlassen, ein fremdes Netz laden oder etwas herunterladen könnte. `schlank=1`
schaltet darum eine **schlanke Oberfläche** ein (nur im Einbett-Modus wirksam):

**Ausgeblendet und gesperrt:** Menüleiste und Befehlssuche (Strg+K), Projektname, Rack- und
Snapshot-Ansicht, IP-Rechner, der CLI-Knopf oben, Demos, Kostenanzeige, Profilwahl,
Session- und Admin-Knöpfe, die Stockwerk-Leiste und der Aufgaben-/Katalog-Bereich. Die
zugehörigen Befehle **und ihre Tastenkürzel** sind gesperrt – auch Öffnen, Neu, Speichern,
Exportieren und Drucken (Strg+O/N/S/P). Netze lädt in diesem Modus nur die Gastgeber-Seite
über die Nachricht `laden`.

**Sichtbar und benutzbar bleiben:** Rückgängig/Wiederholen, Auswahl-, Kabel- und
Bereichswerkzeug, Zoom und Einpassen, die Hilfe (F1), der Wechsel Entwurf ↔ Simulation, der
Geräte-Shop links, die Eigenschaften rechts samt «Erweitert …» (Taste E), die
Eingabeaufforderung bzw. der Desktop der Geräte in der Simulation (z.B. für `ping`) und die
Paketliste mit ihren Filtern. Der Hinweis **«Über leyoNET»** mit dem Quellcode-Link (AGPL)
bleibt immer erreichbar.

Auch die **F1-Hilfe** ist auf den schlanken Modus abgestimmt: Sie startet mit einem passenden
Einstieg und blendet die Themen zu ausgeblendeten Menüs und Funktionen (Befehlssuche, Demos,
Profile, Prüfungen, Admin, IP-Rechner, Rack/Stockwerk/Snapshots) aus, damit kein Hilfetext auf
etwas verweist, das hier nicht vorhanden ist.

```html
<iframe src="https://embedded.leyonet.ch/?einbetten&profil=3&bearbeiten=1&speichern=1&schlank=1&sprache=de"></iframe>
```

## Betrieb in einem abgeschotteten iframe (Sandbox)

Prüfungssysteme betten leyoNET oft in ein `<iframe sandbox>` **ohne** `allow-same-origin` ein.
Der iframe hat dann keinen eigenen Ursprung, und der Browser verweigert schon den **Zugriff**
auf `localStorage`/`sessionStorage` (ein Fehler, nicht nur ein leerer Speicher). leyoNET
erkennt das beim Start und legt einen **Speicher im Arbeitsspeicher** an (nur für die laufende
Sitzung). So läuft der Simulator auch dort, ohne dass die einbettende Seite etwas in die Datei
einbauen muss. Dauerhaft gehört der Stand ohnehin der Gastgeber-Seite (siehe unten).

## Schnittstelle zur Gastgeber-Seite (`postMessage`)

leyoNET und die einbettende Seite reden über `window.postMessage`. Jede Nachricht trägt den
Schlüssel `leyonet` mit der Aktion. Es geht nur das gebaute Netz als JSON – keine
Personendaten, keine Cookies.

**leyoNET → Gastgeber-Seite**

| Nachricht | Wann |
|---|---|
| `{ leyonet: 'bereit', version, faehigkeiten: [...] }` | Sobald leyoNET im iframe geladen ist. `faehigkeiten` listet die unterstützten Aktionen/Optionen dieser Version (z.B. `markieren`, `nurLesen`, `ansicht`). |
| `{ leyonet: 'projekt', projekt: '<JSON>', version }` | Bei jeder Änderung (kurz gebündelt) und auf `anfordern`. Nur wenn `speichern=1`. |
| `{ leyonet: 'fehler', fehler, text, version }` | Wenn ein per `laden` vorgegebenes Netz nicht geladen werden konnte. `fehler` ist der Fehlercode (z.B. `invalidStructure`, `notAProject`, `emptyProject`), `text` die lesbare Meldung. leyoNET zeigt denselben Hinweis auch sichtbar an. |

**Gastgeber-Seite → leyoNET**

| Nachricht | Wirkung |
|---|---|
| `{ leyonet: 'laden', projekt: '<JSON oder Objekt>', ansicht?, gesperrt?/locked? }` | Dieses Netz in leyoNET laden. Lässt sich das Netz nicht laden (ungültig, falsches Format, leer), bleibt leyoNET **nicht mehr still leer**: Es zeigt den Grund sichtbar an und meldet ihn als `fehler` zurück. Mit `ansicht: 'alles'` wird danach das ganze Netz in die Ansicht eingepasst. `locked: true` **sperrt alle** Startnetz-Geräte, `gesperrt: ['d1','d2']` nur die genannten (kein Verschieben, Löschen oder Ändern). |
| `{ leyonet: 'anfordern' }` | leyoNET schickt sofort den aktuellen Stand als `projekt`. |
| `{ leyonet: 'markieren', ids: [...], farbe? }` | Die genannten Geräte (nach `id`) auswählen und ins Bild rücken. `farbe` setzt zusätzlich die Farbmarkierung (einer von `red`, `orange`, `yellow`, `green`, `teal`, `blue`, `purple`, `pink`, `gray`). Unbekannte `ids` werden übergangen; leere Liste hebt die Auswahl auf. |
| `{ leyonet: 'nurLesen', wert }` | Zur Laufzeit zwischen Bearbeiten und Nur-Ansehen umschalten (`wert`: `1`/`0`, `true`/`false`, `ja`/`nein`). |

`projekt` ist eine leyoNET-Projektdatei (Format `netzwerk-simulator`), also genau das, was
«Speichern» als `.json` erzeugt.

### Beispiel: Prüfungssystem bettet leyoNET ein

```html
<iframe id="leyonet" src="https://embedded.leyonet.ch/?einbetten&profil=3&speichern=1"></iframe>
<script>
  const frame = document.getElementById('leyonet');
  let letzter = null;

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || m.leyonet === undefined) return;
    if (m.leyonet === 'bereit') {
      // Startnetz vorgeben (z.B. aus der letzten Abgabe der Person)
      frame.contentWindow.postMessage({ leyonet: 'laden', projekt: startnetz }, '*');
    }
    if (m.leyonet === 'projekt') {
      letzter = m.projekt; // laufend merken; beim Abgeben in der Prüfung speichern
    }
  });

  // Beim Abgeben den allerletzten Stand holen:
  function abgeben() {
    frame.contentWindow.postMessage({ leyonet: 'anfordern' }, '*');
    // kurz auf die nächste «projekt»-Nachricht warten, dann `letzter` speichern
  }
</script>
```

## Warum `postMessage` statt Browser-Speicher

Moderne Browser (Safari, Chrome) trennen den Speicher eines `<iframe>` je nach einbettender
Seite («Storage Partitioning») und löschen ihn teils automatisch. Ein Stand, der nur im iframe
läge, wäre darum nicht verlässlich. Deshalb meldet leyoNET den Stand der **Gastgeber-Seite**,
und diese hält ihn fest (in der Prüfung: beim Abgeben). Das passt auch zur [versiegelten
Notfall-Abgabe](pruefungen.md) einer leyoNET-eigenen Prüfung.

## Datenschutz und Herkunft

- Es werden **keine Personendaten** übertragen, nur das gebaute Netz. Die einbettende Seite
  darf im `projekt` keine Personendaten mitschicken.
- leyoNET setzt im Einbett-Modus **keine Cookies**, lädt **keine externen Ressourcen** und
  betreibt **kein Tracking** (wie sonst auch, siehe [docs/datenschutz.md](datenschutz.md)).
- Der [Quellcode-Link](herkunft.md) (AGPL) und das Branding bleiben auch eingebettet sichtbar.
