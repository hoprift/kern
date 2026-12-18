# Phase 70 · Serverleistung und Kapazitätsgrenzen

Kern 0.21.0 bleibt in beiden Spielen installiert. Die Server behalten Protokoll und Simulationsregeln bei. Kern liefert den gemeinsamen lokalen Lasttest. [Messwerte und Grenzen](benchmarks.md)

## Racing

Jedes Rennen behält einen eigenen Worker mit isolierter Strecke und Simulation. Der Worker wartet während des Countdowns, arbeitet mit 120 Simulationsschritten pro Sekunde und erzeugt regulär alle sechs Schritte einen Spielstand. Die Zeitplanung folgt dem Startzeitpunkt. Bei Verzögerungen arbeitet der Worker höchstens 24 Schritte je Aufruf ab.

Der Worker serialisiert die öffentlichen Felder einmal pro Spielstand. Jeder Sitz erhält nur seinen eigenen privaten Zustand und seine Sequenznummer. Bis der Hauptthread die Übernahme eines regulären Stands bestätigt hat, merkt sich der Worker nur vor, dass ein neuer Stand ansteht. Ein Zieleinlauf umgeht diese Begrenzung. Die Bestätigung ist intern und sagt nichts über die Zustellung an den Browser aus.

Bei mehr als 64 KiB Rückstau auf einem Socket entfallen ersetzbare Zwischenstände. Die neueste Nachricht bleibt für die Wiederverbindung erhalten. Über 1 MiB greift weiterhin die Trennung. Die Statistik `skipped` zählt ausgelassene Sendungen an Clients. Ein beendetes Rennen gibt die letzten Spielstände frei. Die Obergrenzen bleiben bei 16 Räumen und 128 Verbindungen.

## Shooter

16 unabhängig gesperrte Gruppen verwalten je 32 Duellräume. Die sechsstelligen Raumcodes bestimmen die zuständige Gruppe. Neue Räume verteilen sich reihum und überspringen volle Gruppen. Beitritt, Wiederverbindung, Autoritätsprüfung und Trennung verwenden dieselbe Gruppe. Die Bereinigung sperrt jeweils nur eine Gruppe und holt verpasste Zeitintervalle nicht in einem Schub nach.

Maximal 1.152 gleichzeitige WebSocket-Verbindungen entsprechen zwei Plätzen pro Raum und 128 zusätzlichen Verbindungen für Beitritt und Wiederverbindung. Bei ausgeschöpftem Kontingent antwortet der Server vor dem Upgrade mit HTTP 503. Die Grenze ist keine Zusage, dass eine bestimmte Maschine die Maximallast tragen kann. Die ausgehende Gegnerpose kopiert nur die freigegebenen Animationsfelder. Die vollständige Eingabeliste bleibt in der serverseitigen Prüfung.

## Lasttest wiederholen

Die Spiele müssen neben Kern liegen. Für die Referenz Racing `5dfc3d7` unter `.engine/phase70/racing` mit installiertem Lockfile bereitstellen. Unter Windows die Release-Binärdatei des Shooters `568406c` als `.engine/phase70/baseline.exe` und die aktuelle Version unter `.engine/phase70/shooter/backend/target/release/riptide-party.exe` ablegen. Die Shooter-Messung verwendet die Windows-Prozessstatistik. Alle Verbindungen bleiben auf dem lokalen Rechner.

```powershell
foreach ($version in 69,70,70,69,69,70) {
    node tools/server-load.mjs shooter $version 64 >> .engine/bench70.log
}
foreach ($version in 69,70,70,69,69,70) {
    node tools/server-load.mjs racing $version 4 >> .engine/bench70.log
}
foreach ($version in 69,70,70,69,69,70,70,69) {
    node tools/server-load.mjs racing $version 16 >> .engine/full70.log
}
# Ausgaben der Durchläufe als JSON-Zeilen speichern und gemeinsam auswerten
node tools/server-load-report.mjs .engine/bench70.log .engine/full70.log
```

Der Vier-Raum-Test verwendet die reguläre lokale Ticketvergabe. Ab fünf Rennräumen wird der Raumserver direkt an eine separate Loopback-Adresse gebunden, um die Simulation unabhängig vom Ticketbudget einer einzelnen IP zu testen. Das Werkzeug verbindet sich nur mit selbst gestarteten lokalen Servern. Die eingegebenen Raumzahlen sind begrenzt. Es erfasst Client-Bestätigungen, CPU-Zeit, Arbeitsspeicher am Ende des Messfensters und Laufzeit. Racing bestätigt jeweils die neueste Eingabe. Mehrere Eingaben können daher eine gemeinsame Bestätigung erhalten.
