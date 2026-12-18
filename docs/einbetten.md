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

## Alles über die Adresse einstellbar

| Parameter | Werte | Vorgabe | Wirkung |
|---|---|---|---|
| `einbetten` | (nur vorhanden) | – | Schaltet den Einbett-Modus ein. Ohne ihn passiert nichts. |
| `profil` | `1`–`5` | `2` | [Funktionsprofil](funktionsprofile.md): wie viel vom Simulator sichtbar ist. |
| `bearbeiten` | `1`/`0` (auch `ja`/`nein`) | `1` | `0` = nur ansehen, keine Änderung möglich. |
| `speichern` | `1`/`0` | `1` | `0` = der Stand wird nicht an die Seite gemeldet. |
| `sprache` | `de`/`en` | Browsersprache | Sprache der Oberfläche. |

Es gibt **keine vorgegebenen Beispielnetze**: leyoNET startet leer. Ein Startnetz gibt die
Gastgeber-Seite über die Schnittstelle unten vor (`laden`).

## Schnittstelle zur Gastgeber-Seite (`postMessage`)

leyoNET und die einbettende Seite reden über `window.postMessage`. Jede Nachricht trägt den
Schlüssel `leyonet` mit der Aktion. Es geht nur das gebaute Netz als JSON – keine
Personendaten, keine Cookies.

**leyoNET → Gastgeber-Seite**

| Nachricht | Wann |
|---|---|
| `{ leyonet: 'bereit', version: '1.19.0' }` | Sobald leyoNET im iframe geladen ist. |
| `{ leyonet: 'projekt', projekt: '<JSON>' }` | Bei jeder Änderung (kurz gebündelt) und auf `anfordern`. Nur wenn `speichern=1`. |

**Gastgeber-Seite → leyoNET**

| Nachricht | Wirkung |
|---|---|
| `{ leyonet: 'laden', projekt: '<JSON oder Objekt>' }` | Dieses Netz in leyoNET laden. Ungültiges wird ignoriert. |
| `{ leyonet: 'anfordern' }` | leyoNET schickt sofort den aktuellen Stand als `projekt`. |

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
