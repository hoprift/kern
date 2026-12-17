# Phase 26 · Feste Eingaben und Bewegungsvergleich

Umgesetzt ausschließlich in Kern. Racing und Shooter bleiben eigenständig. Das [SDK](sdk.md) enthält keine Importe aus diesen Spielen. Nur die beiden Vergleichswerkzeuge lesen ihre lokalen Nachbarprojekte.

## M123 · Eingaben

`fixedInput` nimmt vollständige Befehle mit Ticknummer oder absoluter Zeit entgegen. Der Simulationsstand folgt dem Takt unabhängig von der Anzahl der dargestellten Bilder. Ein begrenztes Aufholbudget verteilt längere Unterbrechungen über mehrere Bilder. Das ist für den lokalen Vergleich gedacht. Ein Online-Spiel benötigt zusätzlich eine Regel für veraltete Eingaben und die Synchronisierung mit dem Server.

## M124 · Bewegung

Das optionale Profil `directionalProfile` arbeitet zusammen mit `directionalInput`. Der Rust-Controller trennt Beschleunigung in Bewegungsrichtung und seitlichen Geschwindigkeitsabbau. Er berücksichtigt die Flugphase und integriert den Sprung mit der mittleren vertikalen Geschwindigkeit. Bei 60 Hz erfolgen zwei Teilschritte pro Tick, bei 120 Hz einer. Die Abbildung der Eingabe berücksichtigt die Kamera und reduziert den seitlichen Anteil vor der Drehung. Die diagonale Eingabe wird anhand der ursprünglichen Achsenlänge skaliert. Eine erneute Normalisierung der reduzierten Richtung hätte den Sprint beschleunigt.

## M125 · Wandkontakt

Die Kapsel behält die Geschwindigkeit entlang der Wand. Der nächste Teilschritt berücksichtigt die bereits entfernte Bewegung in die Wand. Das Kontaktmerkmal steckt im Zustands-Hash und wird beim Respawn zurückgesetzt. Der Rust-Test fährt eine Innenecke an, prüft die Position unter anhaltendem Druck und verlässt sie wieder. Bestehende Standardsteuerung und Fahrmodell bleiben erhalten.

## M126 · Gemeinsame Schnittstelle

`bindSimulation` treibt die Funktion des aufrufenden Spiels, eine Kern-Sitzung oder beide an. Das Spiel behält seine eigenen Daten. Die Funktion bekommt unveränderte Eingaben. Ein optionaler Adapter kann für Kern andere Achsen oder Aktionen daraus erzeugen. Das SDK übernimmt weder das Speichern fremder Spielzustände noch das Umschalten einer laufenden Partie. Der Pakettest installiert das Archiv separat und vergleicht Aufzeichnungen in Node und Edge.

## M127 · Reproduzierbare Vergleiche

Im Kern-Stamm nach dem WASM-Build ausführen. Die Spiele müssen als Nachbarverzeichnisse mit ihren lokalen Abhängigkeiten vorliegen.

```powershell
node tools/racing-compare.ts --json
node tools/shooter-compare.mjs
node --test packages/engine-runtime/test/fixed-input.test.ts
```

- Racing spielt 1.800 aufgezeichnete Befehle als 3.600 Schritte des unveränderten Fahrmodells über die SDK-Schnittstelle ab. Die Prüfung umfasst normale Bildfolgen und eine Sekunde ohne Bilder. Strecke, Querposition und Geschwindigkeit müssen vor der Rundung mit der Referenz übereinstimmen.
- Der Shooter-Vergleich behält die zwölf bisherigen Kartenläufe und ergänzt 16 weitere. Beide Startseiten, zwei Wege, zwei Karten und beide Tickraten werden geprüft. Die Abstände werden an gemeinsamen Tickgrenzen einschließlich des letzten Schritts gemessen. Der Test bricht ab, sobald das Maximum im neuen Profil einen Millimeter erreicht. Der Schwellenwert dient der Regressionserkennung auf diesen festen Wegen.
- Die Sitzungstests prüfen pro Tickrate auch die Hash-Gleichheit zwischen Bildraten, das Aufholen nach Unterbrechungen und die Wiedergabe gespeicherter Eingaben. Das neue Profil wird über ein Aktionsbit im aufgezeichneten Strom ausgewählt. Für seine Replays ist das neue WASM erforderlich.

## M128 · Grenzen der Ergebnisse

[Messverfahren und Ergebnisse](benchmarks.md) betreffen isolierte Abläufe. Der Fahrzeugvergleich prüft das bestehende JavaScript-Modell unter neuer Zeitsteuerung. Er belegt keine Gleichwertigkeit mit dem Rust-Fahrzeug. Die Bewegungstests decken weder Klettern, Rutschen, Zielen, Sicht und Treffer noch bewegliche Plattformen ab. Die beiden Online-Server, ihre Eingabeformate und die Darstellung der Spiele bleiben unverändert. Eine vollständige Spielintegration und eine Messung auf echter Grafik-Hardware stehen aus.
