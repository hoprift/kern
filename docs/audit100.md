# Kern · Technischer Bericht zu Phase 100

Stand 19.12.2026 · Referenz `5faef9e` · [Messbedingungen und Zahlen](benchmarks.md) · [Messprotokolle](audit100.json)

## Einschätzung

**Für Prototypen und kontrollierte Desktop-Browsertests geeignet.** Für eine allgemeine Produktionsfreigabe fehlen reproduzierbare Spitzenwerte auf unterschiedlichen Geräten, längere Sitzungen im Browser und Versuche mit getrennten Netzwerkclients. Die lokale Prüfung deckt Kern und den Playground ab. Sie ersetzt keine Abnahme eines konkreten Spiels.

Die größte verlässlich beobachtete Einsparung liegt beim Kopieren der Instanzmatrizen. Die sichtbare Bildrate änderte sich dabei kaum. Die wichtigste verbleibende Grenze ist die hohe Zahl gleichzeitiger Kontakte. Beim dichten Raster beansprucht die Physik in langsamen Schritten bereits mehr als das gesamte Zeitbudget für 60 Hz. Auch die bewegte Szene braucht Aufmerksamkeit, weil ihr p95 im Wechselvergleich gestiegen ist.

## Befunde nach Schicht

| Bereich | Geprüft und geändert | Grenze und nächste Entscheidung |
|---|---|---|
| Rust-Core | Gleiche Reihenfolge der Kandidaten durch eindeutigen Index bei gleichem X-Minimum. Nur Y und Z erneut prüfen. Rotationswerte vor dem iterativen Lösen bestimmen. | Der Kontakt speichert vier zusätzliche Fließkommazahlen. Bei hoher Kontaktdichte Speicherzugriffe gegen eingesparte Rechnungen profilieren. |
| WASM | Kapazität für IDs und Nutzdaten vor der Schleife reservieren. Exportlayout und Aufrufzahl bleiben gleich. | Bei Wachstum verlieren ausgeliehene Sichten ihre Gültigkeit. Weiterhin nach jedem Sync frisch beziehen. |
| Runtime | Zwei WASM-Module im selben Prozess mit identischer Eingabe und wechselnder Messreihenfolge ausführen. | Die Laufzeitumgebung beeinflusst die Messwerte. Kleine Unterschiede erst mit weiteren Läufen bewerten. |
| Three.js | Direkter Matrixtransfer ohne eigene Array-Sicht pro Instanz. Alle 5.000 Zielmatrizen stimmen im Browser mit dem Export überein. | Viele Dreiecke trotz weniger Zeichenaufrufe. Entfernungsabhängige Geometrie erst mit Bildvergleich und GPU-Profil übernehmen. |
| Speicher | Kein Wachstum des linearen Speichers in den Langläufen und bei wiederholtem Szenenwechsel. Renderer-Ressourcen nach jeder Runde stabil. | Node-Heap nach GC leicht erhöht. Eine Zeitreihe mit Zwischenproben und Browser-Heap-Aufnahmen fehlt. |
| Determinismus | Alle Lastfall-Hashes stimmen mit Phase 99 überein. Die Langläufe liefern pro Szenario identische Endzustände. Die Engine-Validierung prüft unter anderem Replays und Forma-Pakete. | Endzustände schließen vorübergehende Abweichungen zwischen Prüfpunkten nicht aus. |
| Architektur | Abhängigkeitsprüfung ohne Zyklen. Keine neue Core-Abhängigkeit, Browserzugriffe bleiben außerhalb von Rust. | Die Sandbox enthält Szenenwahl, Eingabe, Instanzzuordnung und mehrere Prüfstände. Die Instanzübernahme lässt sich separat testen und auslagern. |

## Freigabekriterien für den nächsten Schritt

- Die dichte Anordnung und die bewegte Last getrennt messen. Dieselben Versionen abwechselnd ausführen und die Messreihenfolge wechseln.
- Das Budget von 16,67 ms bei 60 Hz umfasst Simulation, Übertragung und Darstellung. Ein Physikschritt allein unter dieser Grenze reicht für eine Freigabe nicht aus.
- Bei jeder Änderung zur Laufzeitoptimierung die Kontaktfolge, Replay-Prüfpunkte und Endzustände vergleichen. Keine Reduktion der Solver-Iterationen allein zugunsten der Messwerte.
- Vor einer Freigabe auf weitere Geräte die Zielhardware, Szenen und Qualitätsstufen gemeinsam festlegen.

## Priorisierte Roadmap · Vorschlag

| Phase | Schwerpunkt | Überprüfbares Ergebnis |
|---|---|---|
| 101 | Zeitspitzen der Kontaktphysik | Kandidaten, Kontaktbildung, Impulslösung und Positionskorrektur getrennt messen. Dichtes Raster und bewegte Last mit identischen Eingaben vergleichen. |
| 102 | Regressionstests | Vergleichsläufe für feste Lastfälle mit Hash-Prüfpunkten und dokumentierter Streuung automatisieren. |
| 103 | Speicher über längere Sitzungen | WASM, JS-Heap und Renderer-Ressourcen über viele Szenenwechsel verfolgen und auffällige Zuwächse eingrenzen. |
| 104 | Sichtbarkeit und Detailstufen | Entfernung und Sichtbereich für große Instanzgruppen berücksichtigen. Bildqualität und GPU-Zeit gemeinsam prüfen. |
| 105 | Instanzübernahme | Instanzzuordnung aus der Sandbox lösen und bei Spawn, Entfernen und Bruch testen. |
| 106 | Räumliche Abfragen | Viele gleichzeitige Abfragen und große Mengen dynamischer Ziele messen. Trefferreihenfolge und Filter absichern. |
| 107 | Kollisionsgrenzen | Schnelle Körper, rotierende Boxen und schmale Hindernisse mit automatisierten Grenzfällen prüfen. |
| 108 | Replay-Diagnose | Ersten abweichenden Tick und betroffene Komponenten ausgeben. |
| 109 | Netzwerkstabilität | Getrennte Clients unter Verzögerung, Paketverlust und Wiederverbindung prüfen. |
| 110 | Freigabeprüfung | Ergebnisse auf vereinbarten Zielgeräten zusammenführen und verbleibende Risiken mit klaren Freigabekriterien bewerten. |
