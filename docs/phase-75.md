# Phase 75 · Charakter und Fußplatzierung

Im [Character-Parcours](http://127.0.0.1:5173/?scene=character) unter **Bewegungsanalyse → Start** den freien Parcours, die Treppe mit 25 cm Stufenhöhe, die Rampe mit 20° Neigung oder die Fahrplattform wählen. Ein Wechsel baut die Szene neu auf.

Mit **Play** starten. Die Standardbelegung verwendet WASD für die Bewegung, Umschalt zum Rennen und die Leertaste zum Springen. Kurzes Antippen reduziert die Aufstiegsgeschwindigkeit. Für volle Höhe die Taste halten. Im Stand auf der Plattform ohne Eingabe mitfahren und abspringen, um die Trennung vom Boden zu prüfen. Die Plattform pendelt sechs Meter entlang der Z-Achse und braucht im regulären Betrieb sechs Sekunden für Hin- und Rückfahrt.

## Bewegung und Anzeige

- Die Figur im Parcours verwendet den vorhandenen richtungsabhängigen Controller. Antritt, Bremsen und Drehtempo lassen sich im Playground einstellen. Der neue Eingabeschalter für variable Sprünge begrenzt die vertikale Geschwindigkeit beim Loslassen auf 48 Prozent der Absprunggeschwindigkeit. Ältere Eingaben ohne diesen Schalter behalten die bisherige Sprungkurve.
- Die Anzeige meldet Geschwindigkeit, vertikale Bewegung, Neigung, Animationszustand und die Anzahl der Bodenpunkte unter den Füßen. Die Markierungen unter **Collider** sind links grün und rechts orange. Sie zeigen die gemessene Bodenhöhe unter den animierten Knöcheln. Ein Punkt kann auch während der Schwungphase vorhanden sein.
- Der Animationsgraph verwendet die verstrichenen Simulationsticks. Die vorhandene Gangmischung verbindet Stand, Gehen und Laufen. Das Modell richtet die Beine über inverse Kinematik an den gemessenen Höhen aus und neigt die Füße nach den Flächennormalen. Die Beckenkorrektur ist auf 25 cm begrenzt. Ohne passenden Rig bleibt die Ersatzfigur verfügbar.
- Rust ermittelt beide Auflageflächen in einem gemeinsamen WASM-Aufruf mit wiederverwendetem Puffer. Die Korrektur wirkt nur auf die Darstellung. Die Kapsel des Controllers bestimmt Kollisionen und Bewegung.

## Plattform und Replays

Der gewählte Startpunkt gehört zur Aufnahme. Ohne Angabe gilt der ursprüngliche Parcours. Der Rust-Core bewegt eine achsenparallele Plattform im festen Zeitschritt und prüft beim Mitnehmen den Freiraum. Die Plattformposition und ihre Konfiguration fließen in den Zustandsvergleich ein. Nach dem Absprung fährt die Plattform allein weiter. Der Versuch deckt eine horizontale Bahn ab. Rotierende Plattformen und die Übernahme des Plattformimpulses beim Absprung sind offen.

Der Replay-Test prüft den Simulationszustand. Beim direkten Sprung in der Zeitleiste wird der Verlauf der visuellen Überblendung zwischen den übersprungenen Ticks nicht vollständig nachgerechnet.

## Prüfung

- `node --test packages/engine-runtime/test/character75.test.ts` prüft alle vier Startpunkte mit 60 und 120 Hz, Richtungswechsel, Stufen, Hang, Plattformfahrt, Absprung und Replay-Endzustand.
- Bei laufendem Entwicklungsserver prüft `node tools/character75-browser.mjs` die Bedienung, das Anhalten der Animation, die beiden Bodenabfragen und einen Rücksprung während der Plattformfahrt. Edge verwendet SwiftShader. Playwright wird aus der benachbarten Shooter-Installation gelesen.
- Die Rust-Tests prüfen die optionale Sprungverkürzung, das Mitfahren und den Reset der Plattform.
