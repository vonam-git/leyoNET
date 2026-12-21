---
titel: Embed in a page
kurz: leyoNET as an iframe in a learning platform, school website or exam system; own subdomain embedded.leyonet.ch, everything set via the address, work reported to the host page via postMessage.
---
## Why embed

leyoNET can be embedded as a frame (`<iframe>`) in another page – a learning platform (Moodle, Teams, Ilias), a school website or an exam system. Learners then work right inside the task, without opening leyoNET separately, and an exam system gets their work back.

## Own address: embedded.leyonet.ch

The embeddable variant runs under its **own subdomain** (`embedded.leyonet.ch`) that serves the single HTML file **statically**. This is deliberately separate from the exam and admin server (`app.leyonet.ch`): only the static variant allows embedding into other pages; the exam server keeps refusing it, so nobody can frame the cockpit inside a foreign page and deceive over it (clickjacking).

```html
<iframe
  src="https://embedded.leyonet.ch/?einbetten&profil=3&bearbeiten=1&speichern=1&sprache=en"
  style="width: 100%; height: 640px; border: 0"
  title="leyoNET"
  allow="fullscreen"
></iframe>
```

## Everything set via the address

- `einbetten` – turns the mode on (nothing happens without it)
- `profil` – feature profile `1`–`5` (default `2`): how much of the simulator is visible
- `bearbeiten` – `1` editing allowed (default), `0` view only
- `speichern` – `1` the work is reported to the page (default), `0` not
- `schlank` – `1` lean exam interface (default `0`)
- `sprache` – `de` or `en` (without it: browser language)

There are **no preset example networks**: leyoNET starts empty. A starting network is provided by the embedding page.

## Lean interface for exams (schlank=1)

`schlank=1` hides everything not needed in an exam and locks the matching commands and shortcuts: the menu bar, command search (Ctrl+K), project name, rack, snapshots, IP calculator, CLI button, demos, costs, profile choice, session/admin, the floor bar and the task/catalog area – as well as Open, New, Save, Export and Print (Ctrl+O/N/S/P). What stays available: undo/redo, the select/cable/area tools, zoom and fit, help (F1), the Design ↔ Simulation switch, the device shop, the properties with “Advanced …” (E), the devices' command prompt in simulation (e.g. for `ping`) and the packet list. “About leyoNET” with the source-code link stays reachable at all times. Networks are then loaded only by the host page (`laden`).

If an exam system embeds leyoNET in a sandboxed `<iframe sandbox>` without `allow-same-origin`, the browser denies access to browser storage. leyoNET detects this and keeps working with an in-memory store, with no change needed on the embedding page.

## Working with the page (postMessage)

leyoNET and the host page talk via `window.postMessage`. Every message carries the key `leyonet`.

- leyoNET reports `{ leyonet: 'bereit', version }` on start and `{ leyonet: 'projekt', projekt: '<JSON>' }` on every change (only if `speichern=1`).
- The page can send `{ leyonet: 'laden', projekt: '<JSON>' }` (provide a network) and `{ leyonet: 'anfordern' }` (fetch the state at once).

Only the built network is sent (format `netzwerk-simulator`), never personal data. Why it is not simply saved in the browser: modern browsers separate an iframe's storage per hosting page and partly delete it automatically. So the host page keeps the state – in an exam, when submitting.

## Privacy and provenance

No browser storage, no cookies, no tracking, no external resources. The embedding page must not include any personal data in the project. The source-code link (AGPL) and the branding stay visible even when embedded.
