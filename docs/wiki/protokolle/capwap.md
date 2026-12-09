---
titel: CAPWAP
kurz: Wie ein Access Point seinen WLAN-Controller findet, beitritt und von ihm die WLANs bekommt.
reihenfolge: 6
schicht: 7 (über UDP 5246)
hilfe: [wlc]
normen: [RFC 5415, RFC 5416, RFC 5417, RFC 2132]
protokolle: [CAPWAP]
demos: [wlc]
uebungen: [wlan-controller]
verwandt: [wlan-controller, access-point, wlan, dhcp, vlan]
stichworte: [CAPWAP, WLC, Lightweight AP, FlexConnect, Option 43, AP-Gruppe, Controller]
---
## Wozu

CAPWAP (Control And Provisioning of Wireless Access Points) ist das Protokoll zwischen Access Point (in der Norm **WTP**, Wireless Termination Point) und WLAN-Controller (**AC**, Access Controller). Der Access Point bekommt darüber seine ganze Funkkonfiguration und meldet, welche Clients bei ihm angemeldet sind. Die Nachrichten laufen über UDP an Port 5246.

## Beitritt Schritt für Schritt

1. **Adresse:** Der Access Point holt per DHCP eine Adresse (oder hat eine feste). Im DHCP-Ack steht die **Option 43** mit der Adresse des Controllers.
2. **Discovery:** Der Access Point fragt den Controller (Discovery Request), der antwortet mit seinem Namen (Discovery Response). Kennt der AP keine Adresse, fragt er per Broadcast im eigenen Netz.
3. **Join:** Der Access Point meldet sich mit Namen und Funkdaten an; der Controller vergibt eine Session-ID.
4. **Configuration Status:** Der Access Point schickt seinen Funk-Zustand, der Controller bestätigt.
5. **Change State:** Der Access Point meldet «Funk in Betrieb». Ab jetzt ist er im Zustand **Run**.
6. **WLAN Configuration:** Der Controller schickt jedes WLAN mit «Add WLAN» (SSID, Schlüssel, VLAN). Erst jetzt strahlt der Access Point die SSID aus.
7. **Echo:** Alle 30 Sekunden fragt der Access Point nach, ob der Controller noch da ist. Bleibt die Antwort aus, sucht er ihn neu und behält bis dahin seine WLANs.

Meldet sich ein Client an, schickt der Access Point ein **WTP Event** mit der Station; so weiss der Controller, wer wo angemeldet ist.

## Lokales Switching und VLANs

Im Unterricht wichtig: Der Verkehr der Clients geht in leyoNET nicht über den Controller. Jeder Access Point gibt die Rahmen einer SSID mit dem **802.1Q-Tag** ihres VLANs auf seine Kabelbuchse (bei Cisco «FlexConnect» mit lokalem Switching). Der Switch-Port des Access Points muss deshalb ein Trunk mit allen VLANs der SSIDs sein. Fehlt ein VLAN auf dem Trunk, verbinden sich Clients zwar mit dem WLAN, bekommen aber keine Adresse.

## Fehlersuche

| Beobachtung | Häufige Ursache |
|---|---|
| Kein Discovery in der Paketliste | Access Point ohne Strom (PoE), ohne Adresse oder nicht im Betrieb «Controller» |
| Discovery ohne Antwort | Option 43 fehlt oder falsch, Controller nicht erreichbar (Gateway, Firewall) |
| Run, aber keine SSID | Controller ohne WLANs oder AP in einer Gruppe ohne WLANs |
| Client verbunden, keine Adresse | VLAN der SSID fehlt auf dem Trunk oder hat keinen DHCP-Pool |
