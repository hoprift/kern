# Phase 72 · Live-Inspektor und Replay-Debugger

Mit `npm run dev` in `examples/web-demo` starten und [Racing im Playground](http://127.0.0.1:5173/?scene=racing) öffnen.

1. Mit **Rec** eine Fahrt aufnehmen, mit **■** beenden und mit **Replay** wiedergeben.
2. Rechts im Live-Inspektor eine Entity wählen oder im Bild anklicken. Die Suche filtert nach Teilen der ID und zeigt bis zu 100 Treffer plus die aktuelle Auswahl. Kern führt die Entities als flache Liste.
3. **Vergleichspunkt setzen** merkt sich die angezeigte Position und Geschwindigkeit. Die Differenzen beziehen sich auf dieselbe ID und bleiben bei Rücksprüngen erhalten. Ein normaler Szenenwechsel löscht den Vergleich.
4. Über den Regler, das Zahlenfeld oder **−1** und **+1** einen Tick wählen. Die Wiedergabe pausiert. Mit **Play** ab dort fortsetzen. **Replay** startet die Aufnahme erneut.
5. Während der Wiedergabe den Live-Profiler öffnen. Ein Klick auf einen Balken springt zum letzten Simulationstick des Bildes. Mehrere Bilder können denselben Tick zeigen. Ohne geladenes Replay zeigt ein Klick nur Zeit und Tick.

## Physikanzeige

**Collider** aktiviert die vorhandenen Szenenmarker. Der blaue Pfeil zeigt die Bewegung der Auswahl mit begrenzter Länge. Orange zeigt die erste gemeldete Kontaktnormale der Auswahl bei Kontaktbeginn im untersuchten Tick. Bei Kugeln liegt der Ausgangspunkt auf der Oberfläche entlang der Gegenrichtung, sonst im Zentrum. Das ist eine Orientierungshilfe. Die Ereignisse liefern keine exakten Kontaktpunkte. Bei laufender Simulation kann die Anzeige kurze Ereignisse zwischen zwei Abfragen überspringen.

## Wiedergabe und Prüfung

Die Zeitleiste gilt für im Playground abspielbare Einzelspieler-Replays. Vorwärts läuft die Rust-Simulation mit den aufgezeichneten Eingaben in Blöcken von maximal 120 Ticks. Rückwärts baut der Playground die Szene neu auf und simuliert ab Tick 0. Große Karten und lange Aufnahmen können deshalb Zeit brauchen. Kamera, Partikel und Bildzeiten werden nicht rekonstruiert.

Bei laufendem Entwicklungsserver aus dem Projektstamm `node tools/inspect72-browser.mjs` ausführen. Wie beim Profiler wird Playwright aus dem benachbarten Shooter-Projekt gelesen. Der Test vergleicht den Zustands-Hash einer Racing-Aufnahme an Tick 150 mit dem Rücksprung von Tick 360, prüft Einzelschritte, Profiler-Sprung, Tick 0 sowie den Szenenwechsel. Der Rust-Test vergleicht die gebündelte Wiedergabe mit einzelnen Schritten.
