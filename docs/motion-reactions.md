# Bewegung und Materialreaktionen ab Kern 0.42

## Animationen

`createMotionMixer(startPose)` nimmt eine lokale Pose mit benannten Gelenken entgegen. Jedes Gelenk enthält `position` in Metern und `rotation` als Quaternion in der Reihenfolge x, y, z, w. Der Rig bleibt über alle Posen gleich. `transition(seconds)` startet eine Überblendung aus der zuletzt ausgewerteten Grundpose. `sample(dt, pose, layers)` berechnet die neue Pose. Zeitwerte sind in Sekunden.

```ts
const mixer = createMotionMixer(idle)
mixer.transition(.2)
const pose = mixer.sample(dt, walk, [
    {pose: aim, weight: .8, mask: {spine: .4, rightArm: 1}},
    {pose: recoilDelta, weight: fire, additive: true},
])
```

Der Mischer verarbeitet die Ebenen der Reihe nach. In einer Maske haben nicht aufgeführte Gelenke Gewicht null. Additive Posen enthalten lokale Verschiebungen und Drehungen relativ zur Ruhepose. Ohne zeitliche Überblendung reicht `blendMotionLayers(base, layers)`.

`solveLimbIK(root, mid, end, target, pole, weight)` berechnet die neuen Gelenkpunkte einer Kette mit zwei Knochen. Alle Eingaben liegen im selben Koordinatensystem. Die Längen ergeben sich aus der überblendeten Pose. Der Pol gibt die Beugerichtung an. Bei unerreichbaren Zielen bleibt die Länge erhalten. Der Renderer überträgt die ermittelten Punkte auf seine Knochen.

Für vorhandene Spiele liefern `createBoltMotion`, `chargePosture` und `collapseMotion` einzelne Animationskanäle. `createShooterReplay` verwaltet eine dreisekündige Zeitleiste mit Teamregeln. `queueRacePose` und `moveRemoteRace` verwenden Netzwerkzeit in Millisekunden und Zeitschritte in Sekunden.

## Oberfläche

```ts
const reaction = createMaterialReactions({
    wood: {friction: .81, cues: {step: 'pier.step'}},
})
const hit = reaction('wood', 'impact', .75)
```

Die Ereignisse heißen `step`, `impact`, `slide`, `break` und `land`. Das Profil enthält `physics` für Reibung, Rollwiderstand und Rückprall, `audio` mit Cue, Lautstärke und Tonhöhenfaktor sowie `vfx` mit Art, Farben und begrenzter Partikelzahl. `surface` übernimmt die bisherigen Parameter aus `surfaceEffect`. Die Physikwerte hängen nur vom Material ab. Das Spiel übergibt sie bei der Einrichtung des Körpers und reicht Ton und Partikel beim Kontakt an seine Ausgabe weiter. `materialReaction` nutzt die Standardwerte ohne eigenen Profilkatalog.

`createRoadSampler(route, water)` wertet zwei Radspuren mit getrennten Wasser- und Oberflächenkontakten aus. Der aktive Kurs und sein Layout werden bei jeder Abfrage gelesen. `createTrackReaction(play)` begrenzt akustische Publikumsreaktionen anhand der Rennzeit.

Prüfung mit `node --test packages/engine-runtime/test/motion-layers.test.ts`.
