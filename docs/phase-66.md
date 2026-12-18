# Phase 66 · Renderer und Bildzeiten

Kern 0.19.0, ABI 1. Der Rust-Kern und die Netzprotokolle bleiben in dieser Phase unverändert. Die Zeitsteuerung liegt im gemeinsamen SDK, die GPU-Ressourcen bleiben bei Three.js in den Spielen.

## Änderungen

1. **Messung.** Das Browserwerkzeug zählt auch Mehrfachaufrufe der WebGL-Erweiterung `WEBGL_multi_draw`. Sie zählen als ein API-Aufruf, können aber mehrere Zeichenbefehle auf der GPU enthalten. Erfasst werden auch das 99. Perzentil der Bildzeiten und der Anteil der Bilder über 17,17 ms. Die Callback-Dauer schließt Wartezeiten des Browsers ein.
2. **Sichtbarkeit.** Racing prüft außerhalb des Kamerabereichs liegende Gegner mit einer großzügigen Kugel, wenn keine Schatten benötigt werden. Im Shooter werden unsichtbare Hologramme vor dem Hochladen der Instanzen ausgelassen. Bei dynamischen Schatten bleiben potenzielle Schattenwerfer erhalten. Die Sichtbarkeit wird nach dem Zeichnen wiederhergestellt. Es gibt keine allgemeine Verdeckungsprüfung hinter Wänden.
3. **Zeichenaufrufe.** Racing bündelt gleiche Forma-Reifen, Felgen und Bremsen je Auto. Die Matrizen enthalten auch Lenkung, Radsturz und Drehung. Die LOD-Auswahl erfolgt gemeinsam je Teilegruppe. Die Garage behält die einzeln steuerbaren Räder. Starre Streifen und Flügelteile werden je schaltbarer Gruppe zusammengefasst. Im Schießstand fasst Three.js die kompatiblen Scheiben aus der Forma-Welt zusammen, sofern der Browser Mehrfachaufrufe unterstützt. Die Zielobjekte bleiben erhalten.
4. **Details.** Der vorhandene Lastregler reduziert unter Druck die Entfernungen für feine Landschaftsdetails und Hologramme bis auf 80 %. Bei normaler Last gelten die gewohnten Distanzen. Die Treffergeometrie ist von dieser Änderung unabhängig.
5. **Shader.** Racing bereitet die Streckenmaterialien auch ohne Bloom vor. Der Shooter wärmt die Shader beim Wechsel von Grafikprofil, Schatten und Waffenvarianten auf. Unsichtbare Instanzen sind beim Vorbereiten der Szene schon vorhanden.
6. **Zeitsteuerung.** Der gemeinsame Taktgeber richtet die nächsten Zeichentermine am bisherigen Zeitraster aus. Nach längeren Pausen verwirft er verpasste Bilder. Racing behält seine bestehenden Limits. Im Shooter gibt es zusätzlich zum Ziel der adaptiven Auflösung ein separates FPS-Limit mit Aus, 60, 120 und 144. Voreinstellung ist Aus. Die Simulation, Eingabeverarbeitung und das Netzwerk laufen bei ausgelassenen Bildern weiter.
7. **Speicher.** Der Shooter verwendet Bewegungs- und Posenobjekte erneut. Die Räder teilen sich pro Teilegruppe einen Instanzpuffer über die Detailstufen. Beim Wechsel der Konfiguration werden alte Instanzen freigegeben.
8. **Tests.** Die Radmatrizen werden gegen die ursprüngliche Hierarchie über alle Fahrzeug- und Felgenkombinationen verglichen. Weitere Tests prüfen die Sichtbarkeit der Ziele, die Taktung bei schwankenden Zeitstempeln und die Erholung nach Pausen. Die [Messwerte](benchmarks.md) enthalten Grenzen der lokalen Stichprobe.

## Reproduktion

Vorausgesetzt sind Edge, die installierten Spiele und Git-Archive der Phase 65 unter `.engine/phase65/racing` (4ceac66) und `.engine/phase65/shooter` (b80f0e3) mit passenden Abhängigkeiten einschließlich SDK 0.18.0. Mit `KERN_ISOLATED=1` wird für den aktuellen Shooter der separat installierte Export von a02ea84 in `.engine/check66/shooter` verwendet. Bei Prüfung des laufenden Arbeitsverzeichnisses die Variable weglassen.

```powershell
$env:KERN_FULLHD='1'
$env:KERN_GPU='1'
$env:KERN_ACTIVE='1'
$env:KERN_REFERENCE='65'
$env:KERN_PAIRED='1'
$env:KERN_GRID='1'
$env:KERN_ISOLATED='1'
$env:KERN_CAPTURE='matched66'
node tools/graphics-bench.mjs low low low > .engine/matched66.log
node tools/graphics-gate.mjs .engine/matched66.log

$env:KERN_ACTIVE='0'
$env:KERN_GAME='racing'
$env:KERN_STEADY='1'
$env:KERN_LONG='1'
$env:KERN_CAPTURE='idle66'
node tools/graphics-bench.mjs low > .engine/idle66.log
node tools/graphics-gate.mjs .engine/idle66.log

$env:KERN_GAME=''
$env:KERN_STEADY='0'
$env:KERN_LONG='0'
$env:KERN_PAIRED='0'
$env:KERN_VSYNC='1'
$env:KERN_CAP_TEST='1'
$env:KERN_CAPTURE='limit66'
node tools/graphics-bench.mjs low > .engine/limit66.log
```

Die feste Startaufstellung ist nur im lokalen Vite-Test aktiv. Sie verwendet denselben Startwert für die Auswahl der Autos, Dekore und KI-Fahrstile. Das Werkzeug ändert keine Zufallsquelle außerhalb der beiden getesteten Funktionen. Der Test des Limits schaltet im Einstellungsmenü beide Spiele nacheinander auf 60, 120, 144 und unbegrenzt. Er prüft Persistenz, Bildausgabe und Obergrenze. Das tatsächlich erreichbare Tempo hängt von Browser und Hardware ab.
