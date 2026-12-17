# Phase 43 · Offline-Rennen mit Kern

[Lokales Racing öffnen](http://127.0.0.1:5340/?track=coast2&opponents=medium). Eine offene Seite neu laden. Unter „Spielen“ den Modus, eine bis drei Runden und die Gegner auswählen. Es gibt keinen Umschalter. Ein Fehler stoppt die Fahrt.

## Aufgabenteilung

Der lokale Vite-Server bindet die Module des benachbarten Racing-Projekts im Arbeitsspeicher an das geprüfte Kern-SDK. Das eigenständige Racing-Projekt und der produktive Server bleiben unverändert. Die Dateien unter `examples/web-demo/shadow/offline-*.mjs` werden im Kontext der jeweiligen Spielmodule eingebunden. Ändert sich eine erwartete Stelle, bricht der Server die Transformation ab.

| Schritt | Regeln in Rust |
|---|---|
| M225 | Rampen, Kuppen, Flugbahn, Mondgravitation, Neigung, Landung und Landungsbonus |
| M226 | Tore, Abkürzungen, Pads, Ringe, Hindernisse, Zug, Container, Stadtverkehr und Streckentempo |
| M227 | Startreihenfolge der Fahrstile, Bremsprofile, Abzweigungen, Überholen, Abstände und Kontaktreaktionen im Feld |
| M228 | Inventar, gewichtete Auswahl, Wiedererscheinen, Einsatz, Rückwärtswurf, Treffer und Wirkungsdauer aller fünf Items |
| M229 | Startbonus, Drifts, Stunts, Kombos, Punkte, Rundenübergang, Platzierung, Rekordvergleich, Abtastung und Interpolation des Ghosts |
| M230 | Wiederverwendete Puffer, gemeinsame Verarbeitung der Gegner und ihrer Sonderantriebe, Tests bis zum Ergebnisbildschirm |

JavaScript liefert die Geometrie und Oberflächenwerte der geladenen Strecke, liest Eingaben, steuert den Ablauf zwischen Menü, Rennen, Replay und Ergebnis und übernimmt Darstellung, Audio und lokale Speicherung. Die Startwerte für Fahrstile und Item-Auswahl kommen aus dem Browser. Das Ghost-Format bleibt kompatibel. Die Testläufe geben feste Startwerte vor. Der Multiplayer ist separat und wurde hier nicht abgenommen.

Die Simulation läuft bei 120 Hz. Nach dem Zieleinlauf rechnet der Adapter für noch fahrende Gegner im selben Takt auf einer Kopie weiter. Dabei endet die Item-Sitzung wie beim Übergang ins Replay. Der Spieler kann die nachfolgenden Fahrzeuge nicht mehr blockieren. Für die Schlussplatzierung zählt der interpolierte Zeitpunkt des Überquerens der Ziellinie.

## Prüfen

In `examples/web-demo` nacheinander `npm run build`, `npm run test:migration` und `npm run test:phase43` ausführen. `npm run pilot:racing` startet den lokalen Server. Für einen Kurztest nach dem Build im Projektstamm `node tools/pilot41.mjs --quick` verwenden.

Die vier Node-Prozesse der vollständigen Testserie teilen sich 20 Strecken und acht Fahrzeuge mit jeweils null oder fünf Gegnern. Die Action-Serie prüft zwei und drei Runden mit drei Schwierigkeitsstufen auf Alpine. Bei Wiederholung müssen Rundenzeiten, Punkte, Platz und die Zielzeiten aller Gegner übereinstimmen. Separate Fälle prüfen alle fünf Items, Rückwärtswürfe und den Übergang ins Replay bei einem aktiven Sonderantrieb.

In Edge prüft `shadow/test43.mjs` zwei beschleunigte Rennen mit dem echten Spielablauf. Nur der Test gibt Lenkeingaben und die Simulationszeit vor und verkürzt das Replay. Er prüft das Ergebnis, den gespeicherten Ghost und die ausstehenden KI-Zielzeiten. Weitere Tests prüfen Tastatureingabe und absichtliche Ausfälle. Das ersetzt keine manuelle Beurteilung von Fahrgefühl und Bildzeiten auf echter Grafikhardware.

[Messwerte](benchmarks.md) · [SDK](sdk.md) · [Phase 42](phase-42.md)
