# Lokale Profile, Konten und Spielverlauf

## Ausprobieren

1. Im Ordner `examples/web-demo` den aktuellen Build mit `npm run build` erstellen. Anschließend `npm run server` starten.
2. [Sprint](http://127.0.0.1:5190/sprint.html?net) oder [Parcours](http://127.0.0.1:5190/parcours.html?net) öffnen. Mit **Profil / Konto** einen Namen mit 1 bis 24 Zeichen vergeben. Die Auswahl gilt für das Erstellen und Betreten eines Raums. Für Gäste bleiben die Platzbezeichnungen P1 bis P4 erhalten.
3. Im zweiten Fenster ein anderes Profil oder Gast wählen. Nach der Runde über **Verlassen** in die Lobby zurückkehren. Dort das Profil wählen und **Verlauf** öffnen.

Gemeinsame Profile gelten für alle Nutzer desselben lokalen Servers. Sie haben kein Passwort. Jeder mit Zugriff auf diesen Server kann ein Profil auswählen und dessen Verlauf einsehen. Dieselbe Profil-ID kann innerhalb eines Raums nur einen Platz belegen. Die Zuordnung bleibt bei einer Revanche und bei der Wiederherstellung erhalten.

## Lokales Konto (M105–M107)

Unter **Profil / Konto** die Aktion **Konto erstellen** wählen, einen neuen Namen und ein eigenes Testpasswort eingeben. Ein belegter Name kann nicht übernommen werden. **Einloggen** nutzt dasselbe Konto für Sprint und Parcours. Über **Abmelden** die Sitzung beenden. Gäste benötigen keine Registrierung.

- **M105** · SQLite speichert einen zufälligen Salt und einen mit scrypt abgeleiteten Prüfwert pro Konto. Der lokale Server begrenzt die Berechnung auf zwei parallele Anfragen und insgesamt 20 Versuche pro Minute.
- **M106** · Die Sitzungskennung bleibt im Sitzungsspeicher des Browsers. SQLite enthält ihren SHA-256-Hash und den Ablaufzeitpunkt nach zwölf Stunden. Abmelden widerruft diese Sitzung. Ein Serverneustart mit derselben Datei erhält die Sitzung.
- **M107** · Auswahl, Beitritt, Wiederverbindung, Verlauf und Aufnahmezugriff prüfen die Sitzung bei geschützten Profilen. Laufende Verbindungen bleiben bis zur Trennung spielbar. Namen und gemeinsame Aufnahmen sind für Mitspieler sichtbar. Mitspieler mit gemeinsamen Profilen teilen deren Zugriff mit allen lokalen Nutzern.

Nur für den lokalen Betrieb auf der Loopback-Adresse. Wer direkten Zugriff auf die Datenbank hat, kann die Ergebnisdaten lesen. Es gibt keine Passwortwiederherstellung und keinen öffentlichen Anmeldedienst.

## Räume und Wiedergabe (M81–M89, M102–M104)

**Schnellspiel** sucht eine wartende Lobby mit Platz, verbundener Leitung und gleichem Modus, gleicher Tickrate und gleicher Senderate. Gibt es keine, öffnet der Server eine neue Lobby. Alle melden sich bereit und die Leitung startet. **Raum erstellen** nimmt den Raum von der Suche aus. Mit dem Code können bis zu acht Personen über **Zusehen** den Spieler und die Kamera wechseln. **Serverstatus** zeigt die aktuelle Belegung ohne Namen und Codes. Die Leitung kann den Raum vor dem Start oder nach dem Ziel für alle schließen.

Nach einer Runde mit mindestens einem Profil speichert der Server die Eingaben in `films`. **Verlauf → Ansehen** startet die Wiedergabe. Die Zeitleiste, Pause, Tempo und Perspektive steuern die lokale Simulation. Am Ende prüft sie den Zustands-Hash. **Export** speichert Eingaben, Anzeigenamen und Konfiguration als JSON. **Löschen** entfernt die gemeinsame Aufnahme für alle Teilnehmer. Ergebnisse und Punkte bleiben erhalten.

## M75–M76 · Zuordnung

Der Server erzeugt stabile UUIDs. Er normalisiert Namen und prüft auf doppelte Bezeichnungen unabhängig von Groß- und Kleinschreibung. Der Browser merkt sich die Auswahl bei verfügbarem Sitzungsspeicher für die aktuelle Seite im Tab. Beim Wiederverbinden bestimmt der gespeicherte Platz die Profilzuordnung. Namen werden als Text in Rangliste und Ergebnisansicht eingesetzt.

## M77–M79 · Archiv und Wertung

Der eigenständige Server ergänzt die [bestehende SQLite-Datei](network.md) um die Tabellen `profiles`, `games` und `results`. Der temporäre Vite-Server verwendet SQLite im Arbeitsspeicher. Ein Neustart von Vite verwirft dessen Profile und Verlauf. Lokale Solo-, Duo- und Bot-Runden außerhalb des Servermodus fließen nicht in das Archiv ein.

- Die Auswertung übernimmt die Endstände der Rust-Simulation. Gastplätze werden ohne Profil-ID in der Runde geführt. Eine Lobby oder ein abgebrochener, nie beendeter Lauf erzeugt keinen Eintrag. Ein vom Server festgestelltes Zeitlimit ist ein regulärer Abschluss.
- Ein Sieg erfordert Rang eins und den erreichten Zielzustand. Bei geteiltem ersten Platz zählt jeder erfolgreiche Erstplatzierte. Persönliche Spielzeit ergibt sich aus den verstrichenen Rundenticks des Teilnehmers geteilt durch die Tickrate. Countdown und Wiederherstellungspausen zählen nicht.
- Der Filter umfasst Sprint, Parcours oder beide Modi und den lokalen Kalendertag des Rundenendes. Beide Datumsgrenzen sind einschließlich. Die Übersicht summiert alle passenden Ergebnisse pro Modus. Die Liste zeigt zehn Einträge je Seite, neueste zuerst.

## M80 · Genau eine Wertung

Beim Start erhält jede Runde eine neue ID. Der Server sichert sie mit der Besetzung im Wiederherstellungsstand. Abschluss, Ergebniszeilen und letzter Spielstand werden vor dem Versand des Endstands in einer gemeinsamen Transaktion geschrieben. Die Datenbank erlaubt pro Runde und Platz sowie pro Runde und Profil nur einen Eintrag. Bei wiederholtem Speichern wird keine neue Wertung angelegt. Eine bereits abgeschlossene Runde wird auch bei einer beschädigten letzten Sicherung nicht aus einem älteren Zwischenstand erneut gestartet.

Die Tests in `npm test` prüfen unter anderem Rollback, doppelte Speicherung, geteilte Siege, Filter und einen Prozessabbruch direkt nach dem Endstand. `npm run test:rooms` prüft vier parallele Räume mit je einer Revanche bei 60 und 120 Hz. `npm run test:browser` erstellt ein Profil, prüft dessen Namen nach einem Serverneustart und öffnet anschließend den gefilterten Verlauf.
