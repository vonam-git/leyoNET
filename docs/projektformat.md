# Projektformat

leyoNET speichert ein Netz als **JSON-Datei** (Endung `.json`). Dasselbe Format tragen die Beispielnetze in [beispiele/](beispiele), die Übungen im Katalog und die Sitzungen des Schulservers. Diese Seite beschreibt die Felder stabil; die verbindliche Quelle bleibt der Code: die Typen in [`src/core/model/types.ts`](../src/core/model/types.ts) und das Einlesen/Prüfen in [`src/core/io/project.ts`](../src/core/io/project.ts). Ein Rundlauf-Test (`src/core/io/project.test.ts`) stellt sicher, dass Speichern und Laden jedes Feld erhalten.

## Grundsätze

- **Kennungen bleiben stabil.** Das Format heisst immer `netzwerk-simulator` und trägt die Version `1`; die Speicherschlüssel im Browser beginnen mit `netzwerk-simulator.`, die Funktionsdatei heisst `netzwerk-simulator-features`. Diese technischen Namen ändern sich nie, damit alte Dateien und Einstellungen weiter funktionieren (siehe [CLAUDE.md](../CLAUDE.md), «Kompatibilität»). Die sichtbare Marke (Titel, Logo) ist davon unabhängig.
- **Fehlende Felder gelten als Standard.** Jedes `?` markierte Feld darf fehlen; dann gilt der im Code beschriebene Vorgabewert (z.B. kein VLAN = VLAN 1, kein `ipMode` = nur IPv4, kein `medium` = Twisted-Pair). So bleiben ältere Dateien gültig, wenn neue Funktionen dazukommen.
- **Keine Personendaten, kein ausführbarer Code.** Eine Projektdatei enthält nur technische Konfiguration. Aufgaben bestehen aus fest definierten Prüfbausteinen (Daten, kein Code); siehe [Aufgaben erstellen](aufgaben.md) und [Datenschutz](datenschutz.md).
- **Robustes Einlesen.** Beim Laden werden Typ und Wertebereich jedes bekannten Feldes geprüft; unpassende Werte führen zu einer Fehlermeldung statt zu einem kaputten Netz. Eine Datei mit höherer Formatversion als `1` wird abgelehnt.

## Hülle

```json
{
  "meta": { "format": "netzwerk-simulator", "version": 1 },
  "topology": { … },
  "tasks": { … }
}
```

| Feld | Bedeutung |
|---|---|
| `meta.format` | Immer `netzwerk-simulator`. Fehlt oder weicht ab → keine gültige Projektdatei. |
| `meta.version` | Formatversion (`1`). |
| `topology` | Das Netz (siehe unten). Pflicht. |
| `tasks` | Optional: Lernziele mit Prüfbausteinen (nur in Übungs- und Prüfungsdateien), Aufbau in [aufgaben.md](aufgaben.md). |

## Topologie

| Feld | Bedeutung |
|---|---|
| `devices` | Liste der Geräte (siehe [Gerät](#gerät)). |
| `cables` | Liste der Leitungen (siehe [Leitung](#leitung)). |
| `nextId` | Nächste freie Nummer für Geräte- und Kabel-IDs; wird nie wiederverwendet. |
| `title` | Projektname (auch Dateiname beim Speichern). |
| `ipMode` | IP-Version des Projekts; fehlt = nur IPv4. |
| `pkiDate` | Simuliertes «heute» für die Gültigkeit von Zertifikaten (`JJJJ-MM-TT`); fehlt = Standarddatum. |
| `areas` | Dokumentationsbereiche (Racks, Notizen, farbige Flächen; siehe [Bereich](#bereich-rack-notiz-fläche)). |
| `floors` | Stockwerke (`[{ "name": "EG" }, …]`); fehlt = ein Stockwerk. |
| `vlans` | Dokumentierte VLANs mit Farbe (`[{ "id": 10, "name": "Verwaltung", "color": "blue" }]`). |

## Gerät

Jedes Gerät hat eine `id` (Form `d<n>`; `n` bestimmt die MAC-Adressen), einen `type`, einen `name` und eine `position` (`{ "x": …, "y": … }`). Alles Weitere hängt vom Typ ab; unten nach Thema geordnet. Die genauen Unterstrukturen stehen als Typen in `types.ts`.

### Identität und Darstellung

`color` (Farbmarkierung), `locked` (unveränderlich, z.B. vorgegebenes Prüfungsnetz), `floor` (Stockwerk-Index), `rack` (eingebaut in diesen Rack-Bereich).

### Anschlüsse (`interfaces[]`)

Jeder Anschluss hat `index`, `mac` und – wenn adressiert – `ip` und `mask`. Weiter je nach Rolle:

- **Switching:** `vlan` (Access-Port), `trunk`, `allowedVlans`, `nativeVlan`, `voiceVlan`, `channel`/`channelMode` (Port-Channel), `portSecurity`, `dhcpTrusted`, `ipSourceGuard`, `dot1x` (Portkontrolle).
- **Vermittlung:** `nat`, `dhcpRelay`, `vrf`, `aclIn`, `aclOut`.
- **Physik/Betrieb:** `shutdown`, `duplex`, `rate` (Bandbreite in kbit/s), `sfpSlot`/`sfp` (Glasfaser), `poeOff`, `fault` (eingebaute Störung für Fehlersuche), `description`, `color`.

### Adressierung und Wege

`gateway`, `dns`, `dhcp` (Adresse per DHCP), `routes` (statische Routen), `routingMode` (`auto`/`static`/`dynamic`), `portForwards`, `staticNat`, `cgnatAddress`. IPv6: `ipv6Auto`, `gateway6`, `dns6`, `routes6`, `dsLite`.

### Switching und Layer 3

`unmanaged` (einfacher Switch ohne Verwaltung), `stp`/`stpMode`/`stpPriority`, `dhcpSnooping`, `vlanDb`/`vlanNames`, `poe`, `svis` (VLAN-Interfaces), `subinterfaces`, `loopbacks`, `vrfs`, `vxlan`, `vrrp`, `ipRouting`, `qos`.

### Dienste

`dhcpServer`/`dhcpPools`/`dhcpExcluded`, `dnsServer`, `webServer`, `loadBalancer`, `reverseProxy`, `mailServer`/`mailAccount`, `fileShare` (NAS: SMB/NFS), `sipServer`/`pbx`/`voip` (Telefonie), `ntp`/`ntpServer`, `tftpServer`, `backupServer`/`backupJob`.

### Verschlüsselung und Zertifikate (PKI)

`ca` (Zertifizierungsstelle mit OCSP), `serverCert` (installiertes Server-Zertifikat für TLS-Dienste), `trustedCas` (vertraute Wurzeln, Trust Store).

### Sicherheit

`firewall`, `acls`, `radiusServer`/`radius` (802.1X), `dot1x` (Supplicant am Endgerät), `arpGuard`, `synCookies`, `scanner`, `attack` (Angreifer-Notebook für Szenarien), `usbLocked`/`surgeProtection`/`diskEncrypted` (physischer Schutz).

### Überwachung und Betrieb (NMS)

`syslog`/`syslogTransport`/`syslogServer`, `snmp`/`snmpManager`, `flowExport`/`flowCollector`, `metricsExporter`/`metricsServer`, `telemetry`/`telemetryCollector`, `netconf`/`restconf`, `lldp` (Nachbarschaft, Grundlage der Netzkarte), `monitors` (Port-Mirroring/SPAN), `slaProbes` (Verfügbarkeitsmessung).

### WLAN

`wlan` (Funknetz eines Access Points inkl. Sicherheitsmodus, Gast-Isolation, Mesh), `wifi` (Funknetz, mit dem sich ein Endgerät verbindet), `wlc` (Profile und AP-Gruppen eines WLAN-Controllers), `bluetooth` (Nahbereichsfunk: ein/aus, Name, Kopplungscode, gekoppelte Adressen; Smartphone, Notebook, PC, Drucker).

### VPN

`vpn` (Site-to-Site-IPsec), `vpnServer`/`vpnClient` (Remote-Access), `wgServer`/`wgClient` (WireGuard).

### Befehlszeile und Sonstiges

`cli` (Zugang, Benutzer, SSH), `startupConfig` (gespeicherte Konfiguration als Text), `modem` (Zugangstechnik), `verbund`/`verbundProvider` (Klassen-Verbund), `groupSize` (Client-Gruppe), `power`/`poeClass` (Stromversorgung), `sipAlg`.

## Leitung

| Feld | Bedeutung |
|---|---|
| `id` | Form `c<n>`. |
| `a`, `b` | Enden, je `{ "device": "d1", "iface": 0 }`. |
| `medium` | Übertragungsmedium; fehlt = Twisted-Pair. |
| `loss` | Beschädigtes Kabel: Anteil verlorener Rahmen in Prozent (Fehlersuche). |
| `length` | Kabellänge in Metern (beeinflusst Laufzeit und Oszilloskop). |

## Bereich (Rack, Notiz, Fläche)

Ein Eintrag in `areas` hat `id`, `title`, `color` und die Lage (`x`, `y`, `width`, `height`). `kind` ist `rack` (einbaubarer Schrank, optional `locked`), `note` (Textfeld) oder fehlt (farbige Fläche). Optional: `network` (Netzadresse für Netzinfos), `vlan`, `public`, `note` (Freitext), `floor`.

## Weiterführend

- Welche Protokolle in den Feldern stecken und wie stark vereinfacht: [Protokolle und Vereinfachungen](protokolle.md), Normen in [normen.json](normen.json) ([Übersicht](normen.md)).
- Alle Funktionen im Überblick: [Funktionen](funktionen.md). Aufbau des Codes: [Entwicklung](entwicklung.md).
- Prüfbausteine der Aufgaben: [Aufgaben erstellen](aufgaben.md).
