# Phase 65 · Bildzeiten und Simulation

Kern 0.18.0, ABI 1. Racing 4ceac66 und Shooter b80f0e3 enthalten das neue SDK. Die drei Projekte lassen sich einzeln bauen. Beide Spielverzeichnisse wurden für diese Phase ausdrücklich freigegeben. Forma, das Netzwerkprotokoll und die Server-Tickrate bleiben unverändert.

## Was sich ändert

- **Racing auf Low.** Die Minikarte aktualisiert sich bei Bewegung mit bis zu 30 Hz, auf höheren Profilen mit bis zu 60 Hz. Bei einem skalierungsbedingten Effektfaktor unter 0,8 gelten ebenfalls 30 Hz. Bei unveränderten Positionen entfällt das Zeichnen vollständig. Ein Strecken- oder Moduswechsel erzwingt die nächste Zeichnung. Unveränderte Sichtbarkeitsattribute im HUD werden seltener geschrieben. Szene und Landschaft behalten ihre feste lokale Transformation.
- **Racing mit Gegnern.** Die Berechnung der Kurvenrichtung verwendet zwei wiederverwendbare Vektoren. Höhe, Neigung und Rotation werden für diesen Wert nicht gebraucht. Der Test vergleicht pro Strecke 211 Positionen einschließlich der Startlinie und des Übergangs zur nächsten Runde. Pufferansichten für KI und Kontakte bleiben am jeweiligen Array. Für Online-Fahrzeuge werden zehn Kanäle in einem wiederverwendbaren Puffer interpoliert.
- **Shooter.** Der neue Rust-Aufruf `shooter_sight(3, ...)` nimmt den Strahl und seine Reichweite entgegen. Pro Trainingsziel folgen sechs Grenzen und ein Ergebnisfeld. Beide Detailstufen und jede Drehung um Y liegen innerhalb der konservativen Box. Nur Kandidaten benötigen die genaue Dreiecksprüfung. Die Routine ist für das ebene, untransformierte Trainingsfeld ausgelegt. Spielerfiguren im Duell behalten die bisherige Prüfung. Die Trainingsinstanzen benötigen keine neuen Gesamtkugeln pro Bild. Aus dem Blick gedrehte Gruppen können dadurch zusätzliche Zeichenaufrufe verursachen.
- **Zeit und Speicher.** Kern gibt mit `presentationClock` den Takt für rein optische Aktualisierungen vor. Nach langen Pausen werden ausgelassene Updates verworfen. Bei abgesenkter Auflösung unter 85 % der gewählten Obergrenze werden im Shooter die Markierungen mit 30 Hz animiert. Die Zielpositionen bleiben aktuell. Der Netzwerkpuffer verwendet je zehn Posen erneut und berechnet die kürzeste Winkeldifferenz beim Empfang. Der Shooter aktualisiert die Kameraprojektion bei Änderungen von Sichtfeld oder Fenstergröße.

## Abnahme

Kern bestand Formatierung, beide Clippy-Läufe, 187 Rust-Tests einschließlich Doku, 172 Node-Tests, 39 Validierungsprüfungen, Modulprüfung ohne Zyklen, Build, SDK- und Playground-Browsertest. Racing bestand 146 Spieltests und 16 Servertests sowie Paketprüfung, Zwei-Client-Test und zwei vollständige Browser-Rennen samt Replay, davon eines mit fünf KI-Gegnern. Der beschleunigte Rundentest ist eine Funktionsprüfung. Shooter bestand 83 Node- und 18 Rust-Tests, SDK- und Colliderprüfung sowie lokal zwei Spielrunden, Wiederverbindung, Rückspiel, Kartenwechsel und Hostwechsel. Die Leistungswerte stehen im [Messbericht](benchmarks.md).

## Messung wiederholen

Windows, Edge und installierte Abhängigkeiten beider Spiele vorausgesetzt. Für den Vergleich in einem leeren Verzeichnis `.engine/phase64` jeweils den Git-Archivinhalt von Racing 48e6087 und Shooter fc5788c unter `racing` und `shooter` mit eigenen installierten Abhängigkeiten einschließlich SDK 0.17.0 bereitstellen. Hardwaremessungen nacheinander durchführen.

```powershell
$env:KERN_FULLHD='1'
$env:KERN_GPU='1'
$env:KERN_LONG='1'
$env:KERN_PAIRED='1'
$env:KERN_GAME='racing'
$env:KERN_CAPTURE='still65'
node tools/graphics-bench.mjs low low low > .engine/still65.log
node tools/graphics-gate.mjs .engine/still65.log
$env:KERN_STILL='1'
node tools/graphics-regression.mjs

$env:KERN_PAIRED='0'
$env:KERN_MAP_AB='1'
$env:KERN_CAPTURE='map65'
node tools/graphics-bench.mjs low > .engine/map65.log
node tools/graphics-gate.mjs .engine/map65.log

$env:KERN_MAP_AB='0'
$env:KERN_PAIRED='1'
$env:KERN_GAME=''
$env:KERN_ACTIVE='1'
$env:KERN_CAPTURE='drive65'
node tools/graphics-bench.mjs low low low > .engine/drive65.log
node tools/graphics-gate.mjs .engine/drive65.log
node tools/game-hotpaths.mjs

# Warmer Standvergleich mit je drei Messfenstern pro geladener Szene.
# Zusätzlich Phase 63 (78ca759, SDK 0.16.0) in .engine/phase63/racing vorbereiten.
$env:KERN_GAME='racing'
$env:KERN_ACTIVE='0'
$env:KERN_PAIRED='0'
$env:KERN_STEADY='1'
foreach ($phase in '63','65','64') {
    $env:KERN_ARCHIVE = switch ($phase) { '63' {'1'} '64' {'64'} default {'0'} }
    $env:KERN_CAPTURE = "steady$phase"
    node tools/graphics-bench.mjs low > ".engine/steady$phase.log"
}
node tools/graphics-gate.mjs .engine/steady63.log .engine/steady65.log
node tools/graphics-gate.mjs .engine/steady64.log .engine/steady65.log
```

Der Vergleich verlangt mindestens drei Läufe je Variante, gleiche Auflösung und GPU sowie gültige Zeitmessungen. Die Ausgabe enthält je Kennzahl beide Mediane und die prozentuale Änderung. Bei mehr als 15 % Abweichung eines FPS-Werts vom jeweiligen Median wird die Reihe als instabil markiert. Bei stabilen Reihen lösen mehr als 5 % FPS-Verlust oder mehr als 15 % Verlust beim 1%-Low eine Warnung aus. Beide Fälle beenden die Prüfung mit Fehlercode 1. Diese Schwellen sind für die lokale Diagnose gewählt. Eine Wiederholung ersetzt keine Abnahme auf einem schwächeren PC.
