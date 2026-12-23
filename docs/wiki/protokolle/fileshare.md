---
titel: Dateifreigabe (NAS, SMB und NFS)
kurz: Ein NAS oder Server teilt Ordner im Netz. Windows nutzt dafür SMB (TCP 445), die Unix-Welt NFS (TCP 2049); Endgeräte verbinden eine Freigabe und greifen auf die Dateien zu.
reihenfolge: 26.5
schicht: 7 (Anwendung)
hilfe: [fileshare]
demos: [fileshare]
uebungen: [file-share]
normen: [RFC 8881]
verwandt: [server, http, tcp]
stichworte: [NAS, Netzwerkspeicher, Dateifreigabe, SMB, CIFS, Samba, NFS, Freigabe, share, mount, File-Server, Fileserver, TCP 445, TCP 2049, smb, nfs]
---
## Wozu

Dateien an einem zentralen Ort ablegen und von mehreren Geräten aus nutzen: Genau das macht ein **NAS** (Network Attached Storage) oder ein **Server mit Dateifreigabe**. Statt eine Datei per USB-Stick herumzutragen, liegt sie im Netz und ist für alle Berechtigten erreichbar.

Zwei Protokolle sind verbreitet:

| Protokoll | Herkunft | Port | Norm |
|---|---|---|---|
| **SMB** (Server Message Block, früher CIFS) | Windows-Welt | TCP 445 | offene Microsoft-Spezifikation [MS-SMB2] (keine RFC) |
| **NFS** (Network File System) | Unix/Linux-Welt | TCP 2049 | RFC 8881 (NFSv4.1) |

Beide erreichen dasselbe Ziel – einen Ordner im Netz freigeben und verbinden –, unterscheiden sich in der Praxis aber bei Rechten, Authentisierung und Zwischenspeicherung.

## In leyoNET

leyoNET bildet die Dateifreigabe **vereinfacht** nach: Es werden **keine echten Datei-Inhalte** gespeichert oder übertragen – die Dateinamen in einer Freigabe dienen der Anschauung. Der **Verbindungsaufbau ist echt** und im Mitschnitt sichtbar.

**Anbieten** (auf einem **NAS** oder **Server**, Reiter **Dienste → Dateifreigabe**):

- **SMB** und/oder **NFS** einschalten.
- Eine oder mehrere **Freigaben** anlegen (Name, dazu ein paar Beispiel-Dateien). Eine Freigabe kann «nur lesen» sein.

**Zugreifen** (auf einem Endgerät, Befehlszeile):

```
smb 192.168.10.20 projekte
nfs 192.168.10.20 projekte
```

Der NAS antwortet mit der Liste der Dateien in der Freigabe. Statt der Adresse geht auch ein **Name**, wenn [[dns]] eingerichtet ist.

In der [[rahmen-und-pakete|Paketliste]] erscheinen die Nachrichten als **SMB** bzw. **NFS** (beschriftet nach dem Ziel-Port 445 bzw. 2049), getragen über eine normale [[tcp|TCP]]-Verbindung.

## NAS mit mehreren Anschlüssen

Ein NAS hat **1–4 Anschlüsse**. Mehrere Anschlüsse lassen sich

- **einzeln adressieren** (jeder Anschluss eine eigene IP, Multihoming) oder
- zu einem **Team bündeln** (eine gemeinsame IP über mehrere Leitungen, Link Aggregation nach IEEE 802.1AX mit LACP) – dann braucht die Gegenseite, ein [[lacp|Switch mit channel-group]], eine passende Konfiguration.

Die Betriebsart steht im Reiter **Allgemein** des NAS.

## Grenzen und Einordnung

Modelliert ist der Grundfall: eine Freigabe verbinden und ihren Inhalt sehen. Nicht nachgebildet sind echte Datei-Inhalte, Benutzerrechte, Sperren oder Verschlüsselung. **SMB** ist ein offenes Microsoft-Protokoll ohne eigene RFC-Norm (die freie Umsetzung unter Linux heisst Samba); **NFS** ist in RFC 8881 festgelegt.

Verwandt: ein [[server]] bietet daneben [[dns]], [[http|Web]] und [[e-mail|Mail]] an; der Transport läuft wie bei diesen über [[tcp]].
