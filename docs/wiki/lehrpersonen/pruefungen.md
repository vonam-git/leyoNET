---
titel: Prüfungen durchführen
kurz: Prüfungsdatei und Schlüssel, Varianten je Platz, Prüfungsmodus, Safe Exam Browser, Webversion mit Platz-Codes und automatischer Auswertung.
reihenfolge: 8
hilfe: [webExam, adminConsole, examAi]
verwandt: [aufgaben-erstellen, webversion]
---
## Grundsatz

Eine Prüfung besteht aus zwei Dateien: der **Prüfungsdatei** für die Lernenden (Aufgabe, Startnetz, Punkte je Teil, ohne Prüfbausteine und Lösungen) und dem **Schlüssel** für Sie (alle Prüfbausteine, Lösungen, Code zum Beenden). Ausgewertet wird mit dem Schlüssel.

## Prüfung erstellen

- **Generator:** Werkzeuge → Prüfung erstellen erzeugt ein Firmennetz mit drei Standorten, 84 Punkte (je Standort 21, Transitnetze 9, Netzwerkdienste 12), Note = 5 × Punkte / 84 + 1. Bei den Transitnetzen zählen die Adressen und ob die richtigen Router verbunden sind, nicht die Nummer des Anschlusses. Je Platz eine eigene Variante ist möglich.
- **Jede Aufgabe als Prüfung:** Werkzeuge → Als Prüfung speichern, mit Startnetz leer, nur Geräte, aktuell oder als **Fehlersuche** mit zufälligen Fehlern je Platz.
- **Mit einer KI** (nur Webversion, nach der Anmeldung mit dem Admin-Passwort): Werkzeuge → Aufgaben mit KI erstellt eine Anleitung mit Regeln, Schema aller Prüfbausteine und der offenen Aufgabe als Beispiel. Die Antwort der KI fügen Sie wieder ein; leyoNET prüft sie streng und öffnet sie im Aufgabeneditor. Einmal selbst lösen, dann als Prüfung speichern. leyoNET sendet nichts an eine KI, geben Sie ihr keine Personendaten mit.
- **Gerechter auswerten:** Teilpunkte, Folgefehler (Gateway «ein Router im eigenen Netz»), Fragen direkt in leyoNET, Bausteine «von Hand».

## Während der Prüfung

Beim Öffnen der Prüfungsdatei beginnt der **Prüfungsmodus**: Katalog, Demos, Aufgabeneditor und das Öffnen anderer Dateien sind gesperrt, eine Leiste zeigt Titel, Platz und Zeit. Er übersteht ein Neuladen und endet nur mit Ihrem Code. Für abgesicherte Rechner erzeugt leyoNET eine Konfiguration für den **Safe Exam Browser**.

## In der Webversion

In der Admin-Konsole (`/admin`) → Prüfungen → **Neue Prüfung** entweder **hier erstellen** oder Prüfungsdatei und Schlüssel hochladen. «Hier erstellen» bietet zwei Vorlagen: **Fehlersuche** (ein fertiges Firmennetz mit drei Standorten, an jedem Platz andere Fehler; Anzahl und Arten wählbar, die Ziele verraten auf Wunsch nicht, wo der Fehler steckt) und **Aufbauen (M117)** (je Platz eine eigene Variante). Prüfungen erstellen in der Webversion nur angemeldete Admins. Dann die **Prüfungszeit angeben** (Pflicht), **Prüfungsblätter als PDF** erstellen (je Platz ein Blatt mit Platz-Code, Link und QR-Code, Zeit, Ablauf, Auftrag und auf Wunsch einer Eigenständigkeitserklärung mit Ort, Datum und Unterschrift) und verteilen, den kurzen **Text für die Klasse** kopieren und z.B. in Teams posten (mit Safe Exam Browser: «Hier die SEB-Datei …», Start erst nach deiner Freigabe, erlaubte Monitore; ohne Platz-Codes), starten. Das Cockpit färbt jeden Platz: grün verbunden, rot ohne Verbindung, blau abgegeben, grau nicht beigetreten. Den Code zum Beenden und die Passwörter der verteilten SEB-Datei (Start, Admin, Beenden) zeigt das Cockpit auf Klick unter «Codes und Passwörter» (beim Herunterladen der SEB-Datei verschlüsselt auf dem Server gesichert); der Server prüft ihn mit **erlaubten Versuchen** und **Sperre** (einstellbar, gesperrte Plätze gibst du im Cockpit frei). Beim **Safe Exam Browser** lassen sich Admin- und Beenden-Passwort auch als SHA-256-Hash eintragen und weitere SEB-Einstellungen wählen, z.B. ein Knopf «Safe Exam Browser beenden» nach der Abgabe. Neben dem Text für die Klasse kopiert **«Startpasswort kopieren»** das Startpasswort der SEB-Datei (auf Wunsch steht es auch im Text). Das **Funktionsprofil der Lernenden** wählst du beim Erstellen: automatisch passend zur Musterlösung, ein festes Profil 1–5 oder ihr eigenes; es gilt nur während der Prüfung. Die Vorlage «Firmennetz» benennt die Notebooks mit Hostnamen wie `WSBE01` (Workstation, Bern, Nr. 1) und verlangt als Dokumentation nur Bereiche mit Titel, Farbe und Netz. In der **Auswertung** steht unter der Tabelle immer das Aufgabenblatt der angeklickten Abgabe (jeder Platz hat seine eigene Variante). Gespeichert wird alle 20 Sekunden. Mit **«Abgeben»** in der Prüfungsleiste geben die Lernenden selbst ab: Der Platz ist danach sofort geschlossen, im Cockpit steht «abgegeben 10:42», und bei den Lernenden beginnt eine leere Fläche ohne Verbindung zur Abgabe. Ist die Zeit um, gibt leyoNET automatisch ab. Versehentlich abgegeben: «Wieder öffnen» im Cockpit gibt den Platz mit der restlichen regulären Zeit frei, das Gerät lädt den Stand von selbst. Solange eine Prüfung läuft, zeigt die Admin-Konsole oben eine rote Leiste mit «arbeiten · abgegeben · Plätze» und der Restzeit. Das Prüfungscockpit zeigt je Platz, ob er verbunden ist, erlaubt Nachteilsausgleich (+5′, +15′) und «Ansehen» live. Am Ende wertet leyoNET alle Plätze aus, mit Nachkorrektur und Bericht. **Prüfung sichern** speichert alles als `Prüfungsname_Datum.json`, in der Auswertung «Mit Ergebnissen sichern» samt Korrektur; **Sicherung einlesen** öffnet die Datei später wieder (Backup, auch nach den 60 Tagen auf dem Server).

### Gruppen, Zeitfaktor und Zeitfenster

Eine Prüfung lässt sich in **Gruppen** aufteilen, z.B. drei Klassen zu 25 Plätzen. Alle schreiben dieselbe Prüfung; jede Gruppe ist im Cockpit einklappbar und lässt sich einzeln starten, beenden, auswerten und als Platzkarten drucken. Je Gruppe gibt es einen **Zeitfaktor** (z.B. ×1.5 für Fachleute ICT), je Platz einen Faktor als Nachteilsausgleich; Minuten (+5′, +15′) kommen dazu. Statt gemeinsam zu starten, kann eine Prüfung ein **Zeitfenster** haben (z.B. eine Woche): Die Lernenden treten bei, wann sie wollen, und ihre Zeit beginnt beim Beitreten. **Eckdaten bearbeiten** ändert Bezeichnung, Prüfungszeit und Zeitfenster auch nach dem Erstellen. Mit **Abgabe ansehen und simulieren** öffnest du jederzeit die Session eines Platzes: Ändern ist gesperrt, simulieren geht, gespeichert wird nichts. Nach der Abgabe nimmt der Server nichts mehr an.

## Auswerten und nachprüfen

Die Auswertung färbt jedes Ziel je Abgabe: **grün** voll erfüllt, **gelb** teilweise, **rot** nicht erfüllt, grau nicht prüfbar. **Orange** heisst «bitte prüfen»: Die Automatik ist unsicher, zum Beispiel weil ein Gerät «pc-1» statt «PC 1» heisst (leyoNET prüft dann mit dem richtigen Namen und schlägt die Punkte vor), eine Freitext-Antwort anders formuliert ist, die Dokumentation Werte anders schreibt oder das Ziel ohnehin von Hand bewertet wird. Mit **Bestätigen**, **Vorschlag übernehmen** oder eigenen Punkten ist die Stelle geprüft (Häkchen). «Nächste offene Stelle» führt durch alle orangen Zellen; vor CSV und Berichten warnt leyoNET, wenn noch welche offen sind.

Ablauf, Grenzen und was leyoNET gegen Abschreiben tun kann: [Prüfungen](https://github.com/vonam-git/leyoNET/blob/main/docs/pruefungen.md).
