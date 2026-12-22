---
titel: API-Konfiguration (NETCONF/RESTCONF)
kurz: Ein Router/eine Firewall lässt sich über eine API konfigurieren statt über die Befehlszeile – modellbasiert (dasselbe YANG-Modell wie die Telemetrie, RFC 7950), maschinenlesbar, für die Automatisierung gedacht.
reihenfolge: 78.95
schicht: 7 (Anwendung)
hilfe: [netconf]
demos: [netconf]
uebungen: [netconf-api]
normen: [RFC 6241, RFC 6242, RFC 8040, RFC 7950]
protokolle: [NETCONF; RESTCONF]
verwandt: [telemetrie, snmp, ssh]
stichworte: [NETCONF, RESTCONF, YANG, OpenConfig, API, get-config, edit-config, Automatisierung, Modellpfad, 830, 443]
---
## Wozu

Netze werden heute nicht mehr nur von Hand konfiguriert – Gerät für Gerät, angemeldet über [[ssh]], Befehl für Befehl. Für **Automatisierung** braucht es eine **API**: ein Programm liest und setzt die Konfiguration über ein festes, **maschinenlesbares Datenmodell**.

leyoNET zeigt das vereinfacht mit **NETCONF** und **RESTCONF**. Beide nutzen dasselbe **YANG-Modell** (RFC 7950) wie die [[telemetrie]] – dort liest man den **Zustand**, hier schreibt man die **Konfiguration**.

## Zwei Wege, dieselbe Idee

| | NETCONF | RESTCONF |
|---|---|---|
| Norm | RFC 6241 / 6242 | RFC 8040 |
| Transport | SSH, Port 830 | HTTPS, Port 443 |
| Stil | eigenes Protokoll | HTTP-Verben (GET/PUT auf `/restconf/data`) |

## Zwei Operationen

- **get-config** liest die Konfiguration als **Modellpfade**:

```
/system/config/hostname
/interfaces/interface[name=eth0]/config/description
/interfaces/interface[name=eth0]/config/enabled
```

- **edit-config** setzt ein **schreibbares Blatt** (hier: Hostname, Anschluss-Beschreibung, Anschluss an/aus).

## Einrichten und benutzen

1. Am Router/an der Firewall im Reiter **Betrieb** → **API-Konfiguration** NETCONF bzw. RESTCONF einschalten. Das schreibbare Datenmodell lässt sich dort ansehen.
2. Zum Anmelden braucht es einen **Benutzer** (Reiter CLI/Zugang), wie bei SSH.
3. Von einem Rechner aus in der Konsole:

```
netconf 192.168.10.1 admin:secret get-config
netconf 192.168.10.1 admin:secret edit-config /system/config/hostname Kern-R1
restconf 192.168.10.1 admin:secret get-config
```

Die Änderung gilt wie jede andere und erscheint im **Entwurf**.

## Befehlszeile oder API?

| | Befehlszeile (SSH) | API (NETCONF/RESTCONF) |
|---|---|---|
| Für wen | Menschen | Programme/Automatisierung |
| Form | frei, je Hersteller verschieden | festes Datenmodell (YANG) |
| Antwort | Text zum Lesen | Modellpfade, maschinenlesbar |

## Vereinfachung

NETCONF läuft wie [[ssh]] verschleiert, RESTCONF über TLS (im Mitschnitt nur Chiffrat). Statt XML/JSON-RPC genügen kurze Nachrichten; schreibbar sind nur drei klar umrissene Blätter. Nur Router und Firewalls bieten die Dienste, und nur mit gültiger Anmeldung. Verwandt: [[telemetrie]] (Zustand lesen, Push) und [[snmp]] (Pull).
