# Phase 64 · GPU-Leistung

Kern 0.17.0 liefert die Regelung für Auflösung und Schatten. Three.js verwaltet weiterhin sämtliche Grafikressourcen in den Spielen. Spielsimulation, Server-Tickrate und Forma-Pakete bleiben unverändert.

1. **Messung.** Der Browservergleich erfasst über EXT_disjoint_timer_query_webgl2 die GPU-Zeit von Animationscallbacks mit WebGL-Zeichenaufrufen. Ergebnisse werden asynchron abgefragt. Unterbrochene Messungen werden verworfen. Die Zeit umfasst weder den gesamten Desktop noch die Auslastung der Grafikkarte in Prozent.
2. **Instancing.** Racing zeichnet bis zu 76 nach Tiefe sortierte Reifenpartikel in einem Aufruf. Der Shooter bündelt neun Mündungsfunken und zeichnet Trainingsfiguren mit bis zu drei Gruppen für beide Detailstufen und die Markierungen. Die originalen Trefferflächen sind außerhalb des Zeichnens wieder verfügbar.
3. **Schatten.** Die letzte Schattenkarte wird bis zur nächsten Aktualisierung wiederverwendet. Bei Bewegung sind regulär 60 Aktualisierungen pro Sekunde vorgesehen, im stehenden Einzelrennen vier. Bei größerer Positionsänderung in Racing oder wenn sich die Lichtposition im Shooter ändert, wird sofort aktualisiert. Die komplette Karte wird neu gezeichnet, sobald ein Update nötig ist.
4. **Shader.** Racing startet die Kompilierung bei der Streckenauswahl für das Fahrzeug und auf High und Ultra für die ganze Szene. Der Geschwindigkeitseffekt wird gesondert vorbereitet. Im Shooter beginnt die Vorbereitung beim Laden der Welt. Spätere Material- oder Lichtwechsel können weiterhin neue Shader erfordern.
5. **Texturen.** Die Reflexionstextur des Shooters nutzt 128 statt 256 Pixel je Würfelkante und wird auf Low freigegeben. Racing verzichtet bei der kleinen Himmelstextur auf zusätzliche Mipmap-Stufen. Es wurde kein Gesamtverbrauch des Grafikspeichers gemessen.
6. **Nachbearbeitung.** Beide Spiele sparen das Kopieren der Tiefendaten aus dem Mehrfachabtastungs-Puffer für die Farbfilter. Racing überspringt zusätzliche Texturzugriffe und Strahlenberechnungen, wenn nur Bloom benötigt wird.
7. **FPS-Ziel.** Unter Einstellungen → Grafik stehen 30, 60, 90, 120, 144 und 240 FPS zur Wahl. Racing startet mit 60 und beachtet ein niedrigeres FPS-Limit. Im Shooter ist die Automatik zunächst aus. Bei Überlast sinkt der Auflösungsfaktor in Zehntelschritten bis 0,6. Nach drei stabilen Messfenstern von je 1,8 Sekunden steigt er um 0,05 bis maximal 1. Das Ziel ist keine Bildratenbegrenzung.
8. **Qualität.** Siehe [Messwerte und Grenzen](benchmarks.md). Die lokalen Mehrspielertests unterstützen ebenfalls KERN_GPU=1. Für einen Rücksprung müssen Spielstände und SDK zusammenpassen. Vor Phase 64 waren es Kern 2248d1f, Racing 78ca759 und Shooter e3348e5.

## Vergleich auf Windows

Beide Spiele und ihre installierten Abhängigkeiten müssen in den Nachbarverzeichnissen racing und shooter liegen. Die erste Messung erfolgt mit den alten Clients, die zweite mit den aktualisierten Clients. Edge wird mit Direct3D 11 gestartet. Ohne GPU-Modus bleibt der bisherige Softwaretest verfügbar.

```powershell
$env:KERN_GPU='1'
$env:KERN_CAPTURE='pre'
node tools/graphics-bench.mjs medium high ultra low
# Nach Aktualisierung beider Spiele
$env:KERN_CAPTURE='post'
node tools/graphics-bench.mjs medium high ultra low
node tools/graphics-regression.mjs
node tools/graphics-compare.mjs --gpu
```

Der Bildvergleich liegt lokal in .engine/gpu-vergleich.html. Die Prüfung kontrolliert die mittlere Abweichung der RGB-Kanäle und den Anteil deutlich abweichender Pixel. Bewegte Elemente wie Schneeflocken, Uhr und Zielmarkierungen sind nicht synchronisiert.

Für den Durchsatztest setzt KERN_FULLHD=1 das Fenster auf 1920 × 1080 und deaktiviert die Bildratenbegrenzung des Testbrowsers. KERN_LONG=1 verlängert die Aufwärmphase auf 480 und die Messphase auf 1.200 Frames. KERN_ARCHIVE=1 lädt optional die beiden alten Clients aus .engine/phase63/racing und .engine/phase63/shooter. Beide Verzeichnisse brauchen ihre passenden Abhängigkeiten einschließlich des alten SDK. Die Testoptionen verändern keine Einstellungen in den ausgelieferten Spielen.

## Prüfergebnisse

186 Rust-Tests, 171 Node-Tests in Kern und 39 Validierungsprüfungen erfolgreich. Formatierung, Clippy für Host und WASM, Playground-Build und Browserlauf sowie die Zyklusprüfung waren erfolgreich. Beide Spiele bestanden die Produktionsbuilds. Racing bestand 145 Spieltests und 16 Servertests, der Shooter 82 Node-Tests und 18 Rust-Servertests. Die lokalen Zweispielertests liefen in beiden Spielen einschließlich Wiederverbindung durch.
