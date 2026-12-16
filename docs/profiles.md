# Phase 12 · Lokale Profile und Spielverlauf

## Ausprobieren

1. Im Ordner `examples/web-demo` den aktuellen Build mit `npm run build` erstellen. Anschließend `npm run server` starten.
2. [Sprint](http://127.0.0.1:5190/sprint.html?net) oder [Parcours](http://127.0.0.1:5190/parcours.html?net) öffnen. Mit **Neu** einen Namen mit 1 bis 24 Zeichen vergeben. Die Auswahl gilt für das Erstellen und Betreten eines Raums. Für Gäste bleiben die Platzbezeichnungen P1 bis P4 erhalten.
3. Im zweiten Fenster ein anderes Profil oder Gast wählen. Nach der Runde über **Verlassen** in die Lobby zurückkehren. Dort das Profil wählen und **Verlauf** öffnen.

Die Profile gelten für alle Nutzer desselben lokalen Servers. Sie haben kein Passwort. Jeder mit Zugriff auf diesen Server kann ein Profil auswählen und dessen Verlauf einsehen. Dieselbe Profil-ID kann innerhalb eines Raums nur einen Platz belegen. Die Zuordnung bleibt bei einer Revanche und bei der Wiederherstellung erhalten.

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
