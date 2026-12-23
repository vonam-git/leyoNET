---
titel: WireGuard
kurz: Ein einzelnes Gerät wählt sich per Schlüsselpaar ins Firmennetz ein: ein kurzer Handshake über UDP 51820, danach verschlüsselte Datenpakete. Kein RFC, eigene Spezifikation.
reihenfolge: 54
schicht: 3 (Tunnel) und 7 (Handshake über UDP 51820)
hilfe: [wireguard]
protokolle: [WireGuard]
demos: [wireguard]
verwandt: [ravpn, ipsec-vpn, paketfilter]
stichworte: [VPN, Remote-Access, Einwahl, WireGuard, Schlüsselpaar, öffentlicher Schlüssel, Peer, AllowedIPs, Homeoffice, Tunnel]
---
## Wozu

Wie beim [[ravpn|Remote-Access-VPN]] soll sich ein einzelnes Gerät (z.B. ein Notebook im Homeoffice) ins Firmennetz einwählen. **WireGuard** macht das bewusst einfach: keine Aushandlung von Verfahren, keine Benutzerkonten, nur **Schlüssel**.

## Schlüssel statt Passwörter

Jede Seite hat ein **Schlüsselpaar**: einen **privaten** Schlüssel (bleibt geheim) und einen daraus abgeleiteten **öffentlichen** Schlüssel (darf jeder kennen). Man vertraut einer Gegenseite, indem man ihren öffentlichen Schlüssel einträgt:

- Das **Gateway** führt eine Liste erlaubter **Peers**: je Client dessen öffentlicher Schlüssel und die Tunneladresse, die er bekommt.
- Der **Client** kennt den öffentlichen Schlüssel des Gateways und sein erreichbares Netz (**AllowedIPs**).

Steht der öffentliche Schlüssel eines Clients nicht in der Peer-Liste, lehnt das Gateway ab.

## Ablauf

1. **Handshake-Beginn** (UDP 51820): Der Client schickt seinen öffentlichen Schlüssel.
2. **Handshake-Antwort:** Kennt das Gateway den Schlüssel, antwortet es und der Tunnel steht; sonst lehnt es ab.
3. Danach reisen **Datenpakete** über UDP 51820: aussen die öffentliche Client- und Gateway-Adresse, innen das Originalpaket mit der Tunneladresse als Absender.

Ohne gültige Einwahl ist das geschützte Netz aus dem Internet nicht erreichbar.

## Unterschied zu IKEv2/IPsec

| | [[ravpn|IKEv2/EAP]] | WireGuard |
|---|---|---|
| Anmeldung | Benutzer + Passwort | öffentlicher Schlüssel |
| Aushandlung | IKE_SA_INIT/IKE_AUTH | ein kurzer Handshake |
| Transport | ESP (IP-Protokoll 50) | UDP 51820 |
| Norm | RFC 7296/3748/4303 | kein RFC (eigene Spezifikation) |

## Einrichten in leyoNET

- **Gateway** (Router, Reiter **VPN** → «WireGuard-Gateway»): privaten Schlüssel erzeugen, geschütztes Netz, je Client einen Peer (öffentlicher Schlüssel + Tunneladresse).
- **Client** (Endgerät, Reiter **VPN** → «WireGuard»): privaten Schlüssel erzeugen, öffentliche Adresse und öffentlichen Schlüssel des Gateways, eigene Tunneladresse, erreichbares Netz.

Der jeweils angezeigte eigene öffentliche Schlüssel muss bei der Gegenseite eingetragen werden.

Vereinfacht: Der öffentliche Schlüssel wird nur abgeleitet (keine echte Kryptografie), kein Rekeying, kein NAT-Traversal, kein Cookie-/DoS-Schutz.
