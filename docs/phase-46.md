# Phase 46 · Geschlossener Racing-Test auf einem PC

Der vereinbarte Umfang ist lokal. Keine externe Testdomain, kein Internetzugriff auf den Server, keine Veröffentlichung.

## Start und Einladung

1. In `examples/web-demo` mit `npm run build:racing` bauen. Nach dem Build aktiviert `npm run start:closed` die eigene Instanz auf 127.0.0.1 und Port 5346. Der Pilot auf 5340 kann weiterlaufen. Strg+C beendet den Testserver nach dem Auslaufen aktiver Rennen.
2. [Racing öffnen](http://127.0.0.1:5346/?track=alpine). Das zufällig erzeugte Passwort steht im Kern-Verzeichnis unter `.engine/closed46/zugang.txt`. Lokale Benutzer mit Dateizugriff können es lesen. Die Datei bleibt außerhalb von Git und Webverzeichnis. Bei Bedarf nach dem Stoppen durch einen neuen langen Zufallswert ersetzen.
3. Unter Party einen Namen wählen, einen Raum erstellen und den vollständigen Link kopieren. In einem zweiten Browserprofil auf demselben PC öffnen, anmelden und beitreten. Das Passwort steht nicht im Link. Der private Schlüssel hinter dem Rautezeichen gehört zum Raum. Der sechsstellige Code alleine reicht nicht. Den Link vertraulich behandeln, er bleibt bis zur Auflösung des Raums gültig.
4. Beide Fahrer melden sich nach der Streckenauswahl bereit. Der Host startet. Für zusätzliche Fahrer weitere Profile verwenden. [Dashboard öffnen](http://127.0.0.1:5346/test). Alle angemeldeten Teilnehmer sehen die aggregierten Werte. Die Anmeldung gilt für acht Stunden oder bis zum Serverneustart. Bereits verbundene WebSockets werden beim Ablauf der Anmeldung nicht zwangsweise getrennt.

Die Ergebnisse liegen in `.engine/closed46/results.sqlite`. Raumzustand und Sitzungen bleiben im Arbeitsspeicher. Der geschlossene Start verwendet ausschließlich Loopback und lokales HTTP. Der normale Start aus Phase 45 bleibt getrennt.

## Prüfbericht

`npm run test:phase46` nutzt kurzlebige Testserver, eigene Zugangsdaten und SQLite im Speicher. Die Testdaten gelangen nicht in die laufende Instanz. Die Browserprüfung braucht die vorhandene lokale Edge- und Playwright-Umgebung.

- M243 und M244 sind lokal geprüft. Zugriff ohne Anmeldung auf Spielmodule und Messdaten, falsche Passwörter und falsche oder fehlende Raumgeheimnisse wurden abgelehnt.
- M245 zeigt die mittlere WebSocket-Laufzeit der letzten Pingproben, gemessene Simulationsschritte je Sekunde, CPU-Zeit relativ zu einem Kern, Prozessspeicher, Verbindungen und Zähler. Die Werte werden alle 1,5 Sekunden abgefragt. Verzögerungen vor dem Versand einer Eingabe sind kein Teil des Pings.
- M246 ist mit zwei automatisierten Edge-Profilen und bis zu sechs simulierten Fahrern in einem Raum geprüft. Personen an verschiedenen Rechnern waren nicht beteiligt.
- M247 umfasst die Wiederaufnahme nach einem Verbindungsabbruch, parallele Räume, verspätete und fehlende Eingaben sowie den Vergleich der Wertung. [Lokale Messungen](benchmarks.md).
- M248 gibt die lokale Testinstanz zum Ausprobieren frei. Die Lobby fordert bei einem geschlossenen Raum ausdrücklich den ganzen Link an. Der Lasttest verzögert Eingaben unterschiedlich stark, wodurch einige ältere Sequenznummern nach neueren eintreffen. Der Server verwirft diese Eingaben. Das ist bei diesem Versuch erwartbar.

Die Tests belegen keine Internetqualität oder Kapazität eines externen Servers. Dafür wären separat freigegebene Tests mit realen Teilnehmern und unterschiedlichen Anschlüssen erforderlich.
