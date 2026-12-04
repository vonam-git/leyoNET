---
titel: TCP
kurz: Zuverlässige Verbindungen zwischen Programmen: Ports, Drei-Wege-Handshake, Sequenz- und Bestätigungsnummern, Wiederholung und Abbau.
reihenfolge: 23
schicht: 4 (Transport)
demos: [web]
uebungen: [m129-lab-a3, web-dns]
normen: [RFC 9293]
protokolle: [TCP]
verwandt: [udp, http, osi-modell, rahmen-und-pakete]
stichworte: [TCP, Drei-Wege-Handshake, Three-Way-Handshake, SYN, ACK, FIN, Sequenznummer, Fenster, Window, Flusskontrolle, Überlastkontrolle, verbindungsorientiert, Port]
---
## Ports

IP bringt ein Paket zum richtigen Gerät, **Ports** zum richtigen Programm. Ein Webserver wartet auf Port 80, SSH auf 22, SMTP auf 25. Der Client wählt einen freien Port ab 49152. Eine Verbindung ist eindeutig durch Absender, Ziel und beide Ports.

## Drei-Wege-Handshake

| Schritt | Flags | Bedeutung |
|---|---|---|
| 1 | SYN | Client: «Ich möchte verbinden, meine Startnummer ist x» |
| 2 | SYN, ACK | Server: «Einverstanden, meine ist y, ich erwarte x+1» |
| 3 | ACK | Client: «Ich erwarte y+1» – die Verbindung steht |

## Der TCP-Kopf

Ohne Optionen 20 Byte. Im ersten Segment (SYN) steht meist die Option MSS, dann ist der Kopf 24 Byte lang. Werte aus der HTTP-Anfrage der Demo «DNS, TCP und HTTP».

{{format tcp}}

## Zuverlässigkeit

Jedes Byte hat eine **Sequenznummer**. Der Empfänger bestätigt mit der **ACK-Nummer**, welches Byte er als Nächstes erwartet. Fehlt die Bestätigung, sendet der Absender erneut. Grosse Daten werden in **Segmente** geteilt (MSS 1460 Byte bei Ethernet). Den Abbau leitet ein **FIN** ein, jede Seite bestätigt; ein **RST** bricht sofort ab, z.B. wenn auf dem Port niemand wartet.

## Fenster und Flusskontrolle

Im TCP-Kopf steht das **Fenster** (Window): wie viele Byte der Empfänger noch aufnehmen kann, ohne dass jedes Segment einzeln bestätigt sein muss. Der Sender darf höchstens so viel unbestätigt unterwegs haben (RFC 9293, Abschnitt 3.8.6). Ist der Empfänger überlastet, meldet er ein kleineres Fenster, bis hin zu 0: Der Sender wartet. So passt sich TCP an langsame Empfänger an (**Flusskontrolle**). Gegen ein überlastetes Netz unterwegs hilft zusätzlich die **Überlastkontrolle** (Congestion Control): Gehen Segmente verloren, sendet TCP langsamer.

## In leyoNET

Im Browser eines PCs eine Webseite aufrufen, dann in der Paketliste mit `tcp` filtern. Ein Klick auf ein Paket und «TCP-Verbindung folgen» zeigt alle Segmente der Verbindung. `netstat` in der Befehlszeile listet offene Verbindungen.
