# Phase 68 · Bildzeiten auf Low

Die Laufzeit bleibt bei Kern 0.20.0. Die Änderungen betreffen die Darstellung in beiden Spielen und die Messwerkzeuge in Kern. Simulation, Protokoll und Grafikprofile bleiben unverändert.

## Racing

Statische Forma-Gruppen behalten die bereits sortierten Instanzen, solange Kameraposition, Ansicht und Projektion exakt gleich bleiben. Beim Bewegen der Kamera werden die Entfernungen mit vorberechneten quadrierten Schwellwerten verglichen. Dynamische Objekte laufen weiter. Die verdeckten Originalteile der gebündelten Räder behalten ihre lokalen Matrizen bis zur nächsten Konfiguration. Die Lenkung bleibt beweglich.

Die Liste für zerstörbare Objekte und die Farben für Nacht und Drift werden wiederverwendet. Beim Countdown stößt das Spiel die Shader-Vorbereitung für die Szene mit tatsächlicher Startaufstellung an. Auf Treibern ohne parallele Shader-Kompilierung kann dieser Schritt den Start stärker belasten.

## Shooter

Die aktiven Waffenmodelle werden beim Wechsel von Waffe und Perspektive ein- und ausgehängt. Selten genutzte Varianten bleiben im Cache. Das gilt auch für das gegnerische Modell. Die lokalen Modelle aller drei Slots werden für die Shader-Vorbereitung kurz eingehängt. Ein Test prüft die Wiederherstellung bei einer Ausnahme. Beim Kartenwechsel bereitet das Spiel zuerst die Effektobjekte vor. Das HUD verwendet pro Bild dasselbe Datenobjekt.

## Reproduktion

Die Vergleichsversionen von Racing (`6a9b83b`) und Shooter (`5484d63`) mit Kern 0.20.0 unter `.engine/phase67/racing` und `.engine/phase67/shooter` bereitstellen. Die unveränderten Three.js-Abhängigkeiten für die Zählung in `render-visibility.mjs` über dieselbe Installation wie im aktuellen Spiel auflösen. Beide Spiele liegen neben dem Kern-Repository.

```powershell
node tools/render-visibility.mjs
$env:KERN_REFERENCE='67'
$env:KERN_PAIRED='1'
$env:KERN_GRID='1'
$env:KERN_FULLHD='1'
$env:KERN_GPU='1'
$env:KERN_ACTIVE='1'
$env:KERN_SECONDS='10'
$env:KERN_CAPTURE='live68'
node tools/graphics-bench.mjs low low low > .engine/live68.log
node tools/graphics-gate.mjs .engine/live68.log
$env:KERN_ACTIVE='0'
$env:KERN_STEADY='1'
$env:KERN_LONG='1'
$env:KERN_CAPTURE='idle68'
node tools/graphics-bench.mjs low > .engine/idle68.log
node tools/graphics-gate.mjs .engine/idle68.log
$env:KERN_STILL='68'
foreach($game in 'racing','shooter'){
  $env:KERN_GAME=$game
  node tools/graphics-regression.mjs
}
```

Der Vergleich akzeptiert für aktive Messungen 4 bis 30 Sekunden und prüft die Dauer sowie den erreichten Simulationstick. Die Zählung von `linkProgram` unterscheidet Programmverknüpfungen vor und während des Messfensters. Sie misst weder die individuelle Kompilierungsdauer noch die Dauer von Speicherbereinigungen. [Ergebnisse und Einschränkungen](benchmarks.md)
