# Phase 74 · Radkontakte und Federung

Im [Kern Playground](http://127.0.0.1:5173/?scene=racing) unter **Teststrecke → Radtest** den Versuch wählen. Jede Auswahl baut die Strecke neu auf. Mit **Play** starten und geradeaus beschleunigen.

- **Ebene** verwendet den gewählten Belag für alle vier Räder. Beim Bremsen nimmt die Last an der Vorderachse zu. Bei einer Rechtskurve wandert Last auf die linke Seite.
- **Asphalt / Gras** startet auf der Grenze bei x = 60 m. Links liegt Asphalt mit Haftung 1,00, rechts Gras mit 0,65. Die unterschiedliche Traktion beeinflusst Beschleunigung und Gierbewegung.
- **Sprungrampe** steigt von z = 10 bis 22 m um 2,4 m an. Die Tabelle zeigt das Ausfedern, die Flugphase und den Lastanstieg beim Landen. Eine aufgezeichnete Fahrt lässt sich über die Replay-Zeitleiste tickweise prüfen.

Unter **Radaufhängung** stehen Federweg in Millimetern, Radlast in Prozent des statischen Fahrzeuggewichts und Haftung für vorne links, vorne rechts, hinten links und hinten rechts. Die Lasten dürfen sich beim Landen auf mehr als 100 Prozent summieren. Im Stand auf ebener Fläche entfallen nach dem Einpendeln 25 Prozent auf jedes Rad. Vor dem ersten Tick liegen noch keine Messwerte vor.

## Modell und Grenzen

Rust fragt vier Punkte mit 1,90 m Spurweite und dem eingestellten Radstand ab. Die Kontaktstellen folgen lokal +Z nach vorn und +X nach links. Je ein vertikales Feder-Dämpfer-Modell reagiert auf die Bodenhöhe und die Bewegung des Aufbaus. Der Weg ist auf 200 mm Ausfedern und 220 mm Einfedern begrenzt. Die Federung integriert pro Simulationstick in Teilschritten von höchstens 1/120 s. Längs- und Querbeschleunigung des vorigen Schritts erzeugen Nick- und Rollmomente.

Das Fahrmodell bleibt ein vereinfachtes Einspurmodell. Lastgewichtete Haftung und Rollwiderstand bestimmen die gemeinsamen Fahrzeugkräfte. Eine Differenz zwischen linker und rechter Haftung beeinflusst die Gierrate. Frei drehende Räder, einzelne Reifenschlupfkurven, Überschläge und eine vollständige Karosseriekollision sind nicht modelliert. Radlasten und Winkel dienen der spielerischen Abstimmung. Ton und Partikel verwenden weiterhin den mittleren Bodenpunkt.

## Integration

Im Playground verwendet Racing bei neuen Fahrten Aufbau 6. Für Forma-Karten mit Materialprofil wie **kern-valley** ist **Fahrwerk → Vier Radkontakte** optional. Für Einzelspieler-Sitzungen mit Racing oder Forma aktiviert `suspension: true` den neuen Aufbau. Dieser schließt bei Forma die Materialvorgaben ein. Die Erkundung und die Mehrspieler-Setups bleiben unverändert.

Der Replay-Header enthält die Aufbauversion und gegebenenfalls den Radtest. Ältere Aufnahmen verwenden den bisherigen Aufbau. Die Simulation nimmt den Federungszustand in den Hash auf. Der bestehende Aufruf `vehicle_telemetry` füllt zusätzlich einen wiederverwendbaren Puffer mit sechs Aufbauwerten und vier Dreiergruppen aus Federweg, Last und Haftung. Der Radstand wird bei Änderungen der Fahrzeugparameter übernommen.

## Tests

- `node --test packages/engine-runtime/test/suspension.test.ts` prüft die geteilte Fahrbahn bei 60 und 120 Hz gegen die TypeScript-Referenz, Lastwechsel, Flug, Landung, Reset und Replay-Hashes.
- `node tools/wheels74-browser.mjs` prüft bei laufendem Entwicklungsserver in Edge die Radanzeige, den Sprung zum gespeicherten Flugzustand und das optionale Fahrwerk in Valley. Playwright wird aus der benachbarten Shooter-Installation gelesen.
- Der Rust-Test prüft den freien Fall ohne Antrieb, die Lastspitze und das Einpendeln.
