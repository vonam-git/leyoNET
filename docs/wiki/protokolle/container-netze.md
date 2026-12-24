---
titel: Container-Netze
kurz: Ein Server betreibt Container in einem internen Bridge-Netz; über veröffentlichte Ports (DNAT) sind ihre Dienste von aussen erreichbar, nach aussen teilen sie die Host-Adresse (NAT).
reihenfolge: 86
schicht: 3 (Vermittlung) / 7 (Dienste)
hilfe: [containers]
demos: [containers]
verwandt: [nat, http]
stichworte: [Container, Docker, Bridge, docker0, Portveröffentlichung, publish, NAT, Masquerade, Microservice, Host]
---
## Wozu

Ein **Container** ist eine leichtgewichtige, abgekapselte Anwendung. Mehrere Container laufen auf demselben Server und teilen sich ein internes Netz – das Grundmuster von Docker & Co. leyoNET bildet das **vereinfacht** nach, damit man das Netzwerk dahinter versteht.

## Bridge-Netz

Der Host richtet ein **internes Netz** (Bridge) ein, z.B. `172.17.0.0/16`, mit einer Bridge-Adresse als Gateway (`172.17.0.1`). Jeder Container bekommt darin eine eigene Adresse (`172.17.0.2`, `.3` …). Dieses Netz ist **privat**: Von aussen sind die Container-Adressen nicht erreichbar.

## Nach aussen: NAT (Masquerade)

Will ein Container ins Netz hinaus, übersetzt der Host die Absenderadresse auf **seine eigene** – wie ein kleiner Router mit [[nat|PAT]]. Nach aussen tritt nur die Host-Adresse auf.

## Von aussen: Portveröffentlichung

Damit ein Dienst im Container erreichbar wird, **veröffentlicht** man einen Port: «Host-Adresse:Host-Port» wird an «Container:Container-Port» weitergeleitet ([[nat|DNAT]]).

> Host-Port **8080** → Container **web1**, Port **80**. Dann öffnet `http://<Host>:8080/` die Webseite von web1.

Mehrere Container veröffentlichen verschiedene Host-Ports (8080, 8081 …) – so laufen mehrere Webdienste hinter einer Host-Adresse.

## In leyoNET

Server → Reiter «Erweitert …» → Dienste → «Container». Container-Host einschalten, Bridge-Netz wählen, Container hinzufügen (Name, Adresse, Webseite) und Ports veröffentlichen. Die Demo «Container-Netze» zeigt, wie ein PC über `http://<Host>:8080/` die Seite eines Containers öffnet.
