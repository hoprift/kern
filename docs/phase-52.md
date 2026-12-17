# Racing mit Kern · Phasen 48–52

Stand 17.12.2026. **Für weitere lokale Spieltests geeignet.** Der geschlossene Test auf diesem Rechner prüft keine Internetverbindung zwischen mehreren Geräten. Kein Deployment, keine Änderungen am Shooter oder an Forma.

## Ergebnisse

1. **48 · Ladezeit und Darstellung.** Der Racing-Server liefert vorkomprimierte Dateien aus. WASM und Fahrzeugdaten werden vorgeladen, Effekte erst bei Interaktion angefordert. Minikarte und sichtbare Instanzen aktualisieren weniger Daten. Die eigenständige HTML-Datei bleibt offline spielbar. Die vier Startdateien schrumpften um 77,5 % auf dem Übertragungsweg. Bei simulierter Verbindung war das Menü früher bereit, lokal im Median später. [Messwerte und Grenzen](benchmarks.md).
2. **49 · Fahrverhalten.** Der Überholzähler merkt sich Gegner über ihre Kennung. Sortierwechsel und Ausstiege erzeugen keine falschen Punkte mehr. 20 Strecken × 8 Modelle × 3 Bildraten ergeben 480 kurze Sequenzen. Je 240 Schritte mit fünf Gegnern, gleiche Zustände bei 30, 60 und 144 FPS. Die Matrix prüft keine 480 vollständigen Rennen.
3. **50 · Multiplayer.** Der Client gleicht die Vorhersage mit dem Simulationstick des Servers ab. Er begrenzt den Vorlauf auf 48 und die Nachberechnung auf 24 Schritte. Bei Abbruch schaltet der Server die Eingaben neutral. Getrennte Fahrer blockieren den Start bis zur Rückkehr oder Entfernung. Tests decken unter anderem alte Eingaben, Verbindungswechsel, vier parallele Lobbys und die Ergebnisspeicherung in SQLite ab. Im letzten Alpine-Netztest kamen beide verbleibenden Fahrer trotz 166 ausgelassener Nachrichten auf dieselbe Rangliste mit 10 und 8 Punkten.
4. **51 · Wartung.** Die Node-Suite erfasst alle Testdateien der Racing-Projektwurzel automatisch. Der Server räumt bei belegtem Port auf. Die Tests vergleichen Browser-WASM und SDK byteweise. Der Kern-Prüfstand verwendet den gleichen Asset-Build wie Racing. Die temporären lokalen Tests prüfen Host und Ursprung. Die reguläre Anmeldung bleibt erforderlich. Keine neuen Abhängigkeiten, lokaler npm-Abhängigkeitsbaum auf oberster Ebene gültig, Kern ohne Modulzyklen.
5. **52 · Generalprobe.** Edge startete die Offline-Datei ohne HTTP-Zugriff. Zwei Browserprofile spielten auf der geschlossenen Instanz mit Wiederverbindung. Zwei beschleunigte Offline-Rennen auf Glacier Pass mit je zwei Runden erreichten Replay und Ergebnis. Solo wurden Rekord und Geist geprüft, im Action-Modus die Zielzeiten aller fünf KI-Gegner. Vier Rennstarts im selben Tab zeigten konstante Puffer und einen Anstieg des JS-Heaps um 0,47 MB nach Bereinigung. Der kurze Test kann ein langfristiges Speicherleck weder nachweisen noch ausschließen.

## Nachvollziehen

- Racing mit Node 25.8.1 und installiertem SDK 0.11.0 im Racing-Ordner prüfen. Nacheinander `npm run build`, `npm test` (145), `npm run test:forma` (49), `npm run test:party` (11), `npm run test:browser` und `node browser-cycles.mjs`. Die Tests der Forma-Pipeline arbeiten mit Testdaten. Für die TLS-Prüfung wird OpenSSL benötigt.
- In Kern bestanden 170 Rust-Tests einschließlich Doku, beide Clippy-Läufe, Build, 155 Node-Tests, 39 Validierungen, der kurze Qualitätslauf und der Browserlauf mit Momiji, Frostwerk und Mediterranean Valley. Der Racing-Testbuild bestand Zugangstest und Raumtests mit und ohne Ticketverfahren.
- Nach dem Build im Racing-Ordner `npm run party:closed` starten. [Spiel](http://127.0.0.1:5347/) und [Dashboard](http://127.0.0.1:5347/test) nutzen das lokale Passwort aus `.local/zugang.txt`. Ohne Sitzung meldete der Status 401, nach Anmeldung war die Instanz bereit.

## Grenzen

Die echte Grafikkarte, Fahrgefühl und Klang sowie Partien zwischen getrennten Rechnern stehen noch aus. Das Hauptskript überschreitet die Vite-Warngrenze weiter. Vor einer öffentlichen Freigabe den Start auf echter Hardware messen, die Effekte beim ersten Beschleunigen anhören und Wiederverbindungen über getrennte Netze testen.
