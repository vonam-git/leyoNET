---
titel: Remote-Access-VPN
kurz: Ein einzelnes Gerät wählt sich über das Internet ins Firmennetz ein: IKEv2/EAP prüft Benutzer und Passwort, der Gateway weist eine Adresse zu.
reihenfolge: 53
schicht: 3 (ESP, IP-Protokoll 50) und 7 (IKE/EAP über UDP 500)
hilfe: [ravpn]
normen: [RFC 7296, RFC 3748, RFC 4303]
protokolle: [IPsec ESP (Tunnelmodus); IKEv2]
verwandt: [ipsec-vpn, paketfilter]
stichworte: [VPN, Remote-Access, Einwahl, IKEv2, EAP, RADIUS, Homeoffice, Tunnel, Adresszuweisung]
---
## Wozu

Ein Mitarbeiter im Homeoffice soll von seinem Notebook aus auf das Firmennetz zugreifen, als sässe er im Büro. Anders als beim [[ipsec-vpn]] (zwei Standorte) verbindet ein **Remote-Access-VPN** ein **einzelnes Gerät** verschlüsselt mit dem Firmennetz.

## Die drei Unterschiede zum Site-to-Site-VPN

1. **Anmeldung mit Benutzer und Passwort** (EAP) statt mit einem gemeinsamen Standort-Schlüssel. Der Gateway kann die Daten selbst prüfen oder an einen RADIUS-Server weiterreichen.
2. **Adresszuweisung:** Der Gateway gibt dem Client aus einem **Adressbereich** eine Adresse. Damit erscheint das Notebook mit einer Firmen-Adresse im Netz.
3. **Erreichbares Netz:** Nur das eingetragene geschützte Netz reist durch den Tunnel.

## Ablauf

Der Client wählt sich beim Start ein:

1. **IKE_SA_INIT** (UDP 500): Verfahren und Schlüsselmaterial.
2. **IKE_AUTH** mit **EAP**: Der Client schickt Benutzer und Passwort-Beweis. Stimmen sie, antwortet der Gateway mit **Access-Accept**, der zugewiesenen Adresse (Configuration Payload) und dem erreichbaren Netz; sonst mit **Access-Reject**, und die Einwahl scheitert.
3. Danach reisen die Pakete in **ESP** (IP-Protokoll 50): aussen die öffentliche Client- und Gateway-Adresse, innen das Originalpaket mit der zugewiesenen Adresse als Absender.

Ohne gültige Einwahl ist das geschützte Netz aus dem Internet nicht erreichbar.

## Einrichten in leyoNET

- **Gateway** (Router, Reiter **VPN** → «Gateway»): Name, Adressbereich für die Clients, geschütztes Netz, erlaubte Benutzer.
- **Client** (Endgerät, Reiter **VPN**): Name, öffentliche Adresse des Gateways, Benutzer und Passwort.

Vereinfacht wie beim Site-to-Site-VPN: keine echte Kryptografie, kein Rekeying, kein NAT-Traversal.
