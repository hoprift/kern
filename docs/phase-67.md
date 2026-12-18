# Phase 67 · Arbeit pro Bild verringern

Kern 0.20.0 stellt im Effektpool mit `end` die exklusive Obergrenze der belegten Plätze bereit. Lücken sind zulässig. Die IDs ändern sich beim Auslaufen eines Effekts nicht. Der Test deckt Überschreiben, Qualitätswechsel und Reset ab.

## Änderungen in den Spielen

- **Racing** berechnet die konstanten Teile der Radtransformation bei der Fahrzeugkonfiguration. Drehung und Lenkung aktualisieren nur die betroffenen Matrizen. Die Bremsen folgen der Lenkung. Rauch, Trümmer und Szenenobjekte übertragen nur die verwendeten Instanzen. Reifenspuren verwenden die Kanten der letzten beiden Schritte erneut.
- **Shooter** aktualisiert die Weltmatrizen vor der Sichtprüfung und spart die zweite Traversierung beim Zeichnen. Der lokale Körper hängt nur für die Außenansicht in der Szene. Treffer, Splitter und Trainingsziele begrenzen die Arbeit auf belegte Plätze und sichtbare Instanzen.
- Physik, KI, Netzwerk und Grafikeinstellungen bleiben gleich. Die [Messungen](benchmarks.md) trennen die Kosten einzelner Funktionen von der gesamten Bildzeit.

## Vergleich wiederholen

Racing aus Commit `f5e70e1` und Shooter aus `9990cc7` unter `.engine/phase66/racing` und `.engine/phase66/shooter` mit ihren jeweiligen Abhängigkeiten und Kern 0.19.0 bereitstellen. Die aktuellen Spiele liegen direkt neben Kern. Im Kern-Verzeichnis mit PowerShell ausführen.

```powershell
node tools/render-workloads.mjs
$env:KERN_REFERENCE='66'
$env:KERN_GPU='1'
$env:KERN_FULLHD='1'
$env:KERN_ACTIVE='1'
$env:KERN_GRID='1'
$env:KERN_PAIRED='1'
node tools/graphics-bench.mjs low medium high ultra > .engine/matrix67.log
node tools/graphics-bench.mjs low low low > .engine/repeated67.log
node tools/graphics-gate.mjs .engine/repeated67.log
```

Für die Aufschlüsselung nach Abschnitten in derselben Shell fortfahren. Ohne `KERN_DISABLE` bleiben alle Funktionen aktiv. Für einzelne Racing-Vergleiche `KERN_GAME=racing` und jeweils einen der Werte `wheels`, `decor`, `cull` oder `warm` in `KERN_DISABLE` setzen.

```powershell
$env:KERN_PAIRED='0'
$env:KERN_PARTS='1'
$env:KERN_ARCHIVE='66'
node tools/graphics-bench.mjs low high
$env:KERN_ARCHIVE='0'
node tools/graphics-bench.mjs low high
```

Die Messpunkte laufen nur im lokalen Vite-Server. CPU-Abschnitte messen verstrichene Zeit einschließlich möglicher Wartezeiten. GPU-Abfragen messen die einzelnen Zeichenpässe. Die Zeiten können überlappen. `uploadBytes` zählt WebGL-Aufrufe von `bufferSubData` pro Bild und erfasst keine Texturen oder erstmaligen Pufferanlagen. Die Instrumentierung verursacht selbst Aufwand. Diese Läufe sind von der FPS-Auswertung getrennt.
