## Client-Module ab 0.39.1

`runtimeLoader` teilt einen Startversuch je Instanz. Nach einem Fehler ist ein neuer Versuch möglich.
Die Spielschleife unterstützt externe Ticks und requestAnimationFrame. Die Simulation behält ihre eigene Tickrate.
graphicsController, graphicsContext, resizePass und compositePass übernehmen Skalierung und Renderzustand.
performanceOverlay ist optional und zeigt die letzten Renderer-Zähler. Bei automatischem Reset gelten diese für den letzten Pass.
predictionWindow verarbeitet fortlaufende Ticks, acknowledgedInputs quittierte Eingabepakete. Slot 42 in shooter_motion behält den bisherigen Sprint bei 1, Profil 2 nutzt 8,2 und Profil 3 nutzt 7,5.
audioMixer verbindet benannte Kanäle. inputFocus verwirft veraltete Eingaben nach Fokuswechseln.

# Kern für Browser und Node

Ab 0.26.0 prüft kern.prepareMission die begehbaren Verbindungen und Spielrunden in [Forma-Welten](forma-mission.md).

Ab 0.25.0 stehen [Spielplanung und Bot-Tests](game-generation.md) über planGame, generateGame, kern.prepareGame und kern.playtest bereit.

## Verfolgerkamera ab 0.22.0

Nach der Installation des privaten Archivs liefert `rigFromPreset('vehicle.chase')` eine rendererfreie Verfolgerkamera. Das vorhandene Preset folgt auch einer Figur ohne Fahrzeugdaten. Die Typen `CameraRig`, `RigOptions`, `CameraSubject`, `CameraInput` und `CameraPose` kommen direkt aus `@kern/runtime`.

Das Browserbeispiel verwendet dieselbe interpolierte Pose für Figur und Kamera. Die Drehung des lokalen Vorwärtsvektors +Z ergibt den Blickwinkel in Radiant. Der Snapshot gilt bis zum nächsten WASM-Aufruf.

```ts
import { init, rigFromPreset, type CameraSubject } from '@kern/runtime'

const kern = await init()
const camera = rigFromPreset('vehicle.chase')
let game = kern.open({ scene: 'character', tickRate: 60 })
game.start()

function frame(dt: number, forward: number) {
    const { ids, data, stride } = game.frame(dt, { x: 0, y: forward, actions: 0 })
    const index = ids.indexOf(game.actor)
    if (index < 0) throw Error('Missing player')
    const offset = index * stride
    const [x, y, z, qx, qy, qz, qw] = data.subarray(offset, offset + 7)
    const subject: CameraSubject = {
        position: [x, y, z],
        yaw: Math.atan2(2 * (qx*qz + qw*qy), 1 - 2 * (qx*qx + qy*qy)),
    }
    return camera.update(dt, subject)
}

const initial = structuredClone(frame(0, 0))
for (let i = 0; i < 60; i++) frame(1 / 60, 1)
game.dispose()
game = kern.open({ scene: 'character', tickRate: 60 })
game.start()
camera.resetChase()
const restarted = frame(0, 0)
console.log(initial, restarted)
game.dispose()
```

Pro Bild erhält `update` die Zeit in Sekunden. Der Renderer übernimmt `position`, Blickpunkt `look`, Sichtfeld `fov` in Grad und `roll` in Radiant. Die Kamera verwendet das Ergebnisobjekt erneut. Für einen späteren Vergleich daher eine Kopie speichern. `resetChase()` löscht den Verlauf und behält den Zoom. Bei gleicher Pose und gleichem Zoom entsteht wieder die Ausgangsansicht.

Der [Racing-Multiplayer](phase-44.md) verwendet zusätzlich die Stufen 14 bis 16 von `raceStage`. Stufe 14 berechnet Windschatten und Platzierungen aus einem gemeinsamen Feld mit zwölf Werten pro Fahrer. Die Stufen 15 und 16 verwenden das Inventar- und Trefferformat der Stufen 4 und 5 für menschliche Fahrer. Kontakte laufen über `roadPairs` und `partyImpact`.

Die [Offline-Regeln](phase-43.md) verwenden `raceStage(stage, packet)` mit wiederverwendbaren Float64-Puffern. Der Rückgabewert `false` stoppt den Schritt. Die Nummern sind in `crates/engine-core/src/offline/mod.rs` definiert.

| Nummer | Aufgabe |
|---|---|
| 1 | Streckendaten und 64 Werte je Fahrzeug für Streckenereignisse und Flug |
| 2, 3 | Routenhinweise und Bewegung des KI-Feldes |
| 4, 5 | Inventar, Abklingzeiten und Treffer |
| 6, 7 | Driftpunkte, Stunts und Platzierung |
| 8 | Ghost-Aufnahme, Wiedergabe und Rekordvergleich |
| 9, 10 | Bremsprofil und Startbonus |
| 11, 12, 13 | Routentempo, Sonderantrieb und Verteilung der KI-Fahrstile |

Der [aktive Racing-Server](phase-42.md) verwendet vier zusätzliche SDK-Aufrufe. `raceMotion` führt das 80-Felder-Paket bis vor die Streckenereignisse und liefert in 44–47 Seitenkraft, Boost, Gas und Bremse. `raceGrid` liest zehn Kopffelder und 32 Werte je Gegner. `raceContacts` schreibt zusätzlich die KI-Geschwindigkeit in Feld 2 des jeweiligen Verkehrsblocks. `raceItems` verarbeitet zwölf Werte je Item. Die Layouts stehen in `crates/engine-core/src/race.rs` und `examples/web-demo/shadow/race42.mjs`.

Für den [Racing-Piloten](phase-41.md) kennzeichnet Feld 66 mit Wert 2 eine geschlossene Bahnschranke. Feld 64 enthält dann die Halteposition. Der Verkehrsschritt erkennt am frisch auf 0,24 gesetzten Timer in Feld 56 einen Wandkontakt und unterdrückt in diesem Schritt den Windschatten.

Im Verzeichnis `examples/web-demo` erzeugt `npm run build:sdk` ein privates ESM-Paket unter `.engine/sdk/` im Projektstamm. Das Archiv enthält die JavaScript-Module, Typdeklarationen, WASM und eine Prüfsummenliste. Es gibt keine Laufzeitabhängigkeiten.

Die lokale Version 0.11.0 ergänzt ein separates Fahrmodell in Streckenkoordinaten und optionale Sonderbewegungen für den lokalen Vergleich. Die bisherigen Szenen, [Gelände und Ruhezustände](physics.md) sowie der [abschaltbare Beobachter](phase-31.md) bleiben verfügbar. `game.actorPosition()` liefert die aktuelle physische Position des Hauptakteurs als unabhängige Kopie. `kern.shadow(false)` öffnet keine Sitzung.

## Shooter ab 0.12.0

Die Version 0.12.0 erweitert das SDK bei unveränderter ABI 1. Der Shooter bindet das geprüfte npm-Archiv lokal ein. Die vier Funktionen nehmen wiederverwendbare Float64Array-Puffer entgegen und melden ungültige Pakete mit false.

- `shooter_motion(packet, boxes)` simuliert Bewegung, Sprünge, Klettern und Kontakte. Die ersten 34 Werte bilden den Zustand für die Serverkorrektur.
- `shooter_weapon(op, packet)` übernimmt Ausrüstung, Munition, Rückstoß, Streuung, Schaden und die Auswertung vorbeifliegender Schüsse.
- `shooter_sight(op, packet)` prüft Deckung und Trefferreihenfolge. Three.js liefert die Dreiecksabfragen für sichtbare Geometrie.
- `shooter_training(op, packet)` verarbeitet Hologramme, Scheiben, Wertung und Respawn.

Die verbindlichen Layouts stehen in den gleichnamigen Modulen unter crates/engine-core/src. Die Spielintegration verwendet keine alte JavaScript-Simulation als Rückfall. Der bestehende Racing-Client bleibt bei seinem eigenen Archiv 0.11.0.

## Lokale Vergleiche ab 0.11.0

- `partyImpact(car, event)` verarbeitet pro Kontakt ein Float64-Feld mit seitlicher Korrektur, Geschwindigkeitsänderung, Rückversatz, hartem Kontakt, Erstkontakt, linker und rechter Spurgrenze, Rundenlänge und Boost-Status. Ereignisse in Empfangsreihenfolge vor dem nächsten Schritt anwenden.
- `arenaInput(input, yaw, aim, silent)` kodiert Vorwärtsrichtung, leise Bewegung und Zielzoom (0 bis 1) für den lokalen Vergleich. Die oberen 16 Bits enthalten den Zoom. Nur für den lokalen 32-Bit-Eingabepfad geeignet. Der kompakte Netzcodec überträgt diese Angaben nicht.

- `traffic(car, bots, lap)` übernimmt das 80-Felder-Fahrzeug nach dem eigenen Schritt. Index 79 speichert den Windschatten für den nächsten Schritt. Je KI-Fahrzeug enthält ein Block von 16 Float64-Werten Distanz, Spur, Geschwindigkeit, Höhe, vorige Spur, beide Spurgrenzen, Flugstatus, Aktivität und vorige Distanz. Die letzten sechs Felder speichern Kontakt, Abstand, Belohnungssperre, Kontaktart und beide vorausberechneten Positionswerte. Maximal 16 Fahrzeuge in fester Reihenfolge. Die Abfragen folgen dem 120-Hz-Test.
- `physics(120).raw.move_platform(id, dx, dy, dz)` verschiebt eine achsenparallele Box vor dem nächsten Schritt um maximal 0,125 m. Körper auf der Plattform werden nur für den Charaktercontroller mitgeführt. Ungültige Bewegungen, blockierte Mitfahrt, Gelände mit eigener Bodenabfrage sowie laufende Replay-Aufzeichnung oder Wiedergabe liefern `false`.
- `duelTick(packet)` verarbeitet 41 Float64-Werte pro Schritt. Zwei Spielerblöcke enthalten jeweils Leben, Schild, Punkte, Slot, zwei Magazinfüllungen, Ziehfortschritt, Nachladefortschritt und Schusspause. Darauf folgen zwei Waffenblöcke mit Kapazität, Ziehzeit, Nachladezeit, Schussintervall, Körper- und Kopfschaden, beiden Reichweitengrenzen und minimalem Schadensfaktor. Die letzten fünf Felder sind zwei Befehle (0 warten, 1/2 wechseln, 3 nachladen, 4 Fehlschuss, 5 Körper, 6 Kopf), Entfernung und der ausgehende Schaden beider Spieler. Nach einem K.o. setzt der Test die Runde mit den erhaltenen Punkten zurück.

## Lokale Vergleiche ab 0.10.0

- `roadTick` unterstützt zusätzlich 80 Einträge. 48–51 enthalten Bremsempfehlung, Begrenzer, Eis und Kontaktzeit. 52–57 steuern Drift und Wandkontakt, 58–63 Fluglage, Landung, Kuppe und bisherigen Fortschritt. 64–67 sind Feld, Hindernis, Gefahr und Tor für `roadEvents`. 68–79 speichern Sperrzeit, neuen Fortschritt, Kurvenlinie und Driftzustand. Die Abfragen stehen in `shadow/road.mjs`.
- `roadPairs(rows, lap, dt)` prüft bis zu 120 Paare im selben Schritt. Jede Zeile umfasst 19 Werte. Je Fahrzeug stehen Strecke, Spur, Geschwindigkeit und Höhe am Anfang. Es folgen Alter der zweiten Meldung, Ausschluss und Kontaktzeit. Die Ausgabe ab Index 11 enthält Seiten- und Geschwindigkeitsimpuls für das erste Fahrzeug, beide Rückversätze, Härte, Erstkontakt, Kontakt und Auffahrkontakt. Die ersten beiden Impulse gelten mit umgekehrtem Vorzeichen für das zweite Fahrzeug.
- `shotBatch(faces, rays)` verarbeitet Weltkoordinaten als Float64-Daten. Pro Dreieck stehen Kategorie (1 Körper, 2 Kopf, 3 Deckung) und drei XYZ-Punkte. Pro Strahl folgen Ursprung, Richtung, Auge, Augenprüfung (0/1) sowie vier Ausgabefelder für Auftreffpunkt und Kategorie (0 frei, 4 am Auge blockiert). Maximal 100 000 Dreiecke, 1 024 Strahlen und acht Millionen Kombinationen pro Aufruf.

## Lokale Bewegungsvergleiche

`kern.roadTick(packet)` berechnet genau einen Schritt bei 120 Hz. Der Aufrufer hält den Zustand in einem wiederverwendbaren `Float64Array(36)`. Bei Erfolg werden nur die ersten 16 Einträge ersetzt. Eine falsche Länge oder ungültige numerische Werte führen zu `false`. Die Daten stehen in SI-Einheiten, Winkel im Bogenmaß.

Optional akzeptiert dieselbe Funktion ein `Float64Array(48)`. Dann werden zusätzlich der Nitrovorrat (36), Höhe, Vertikalgeschwindigkeit und Flugstatus (39–41) fortgeschrieben. Ein frischer Kontakt (44–47) wird nach dem Schritt gelöscht. Ohne Kontakt stehen dort vier Nullen.

| Index | Reihenfolge |
|---|---|
| 36–38 | Nitrovorrat (0–100), Nitro-Höchstgeschwindigkeit, Nitro gedrückt (0/1) |
| 39–43 | Höhe über der Fahrbahn, vertikale Geschwindigkeit, in der Luft (0/1), Distanz zur nächsten Rampenkante, positive Fallbeschleunigung |
| 44–47 | Seitlicher Versatz, Geschwindigkeitsänderung, Rückversatz, harter Kontakt (0/1) |
| 0–7 | Streckendistanz, Querposition, Geschwindigkeit, Quergeschwindigkeit, Gierwinkel relativ zur Fahrbahn, Gierrate, Lenkung, Schlupf |
| 8–15 | Lastverlagerung, Lenkkorrektur, verbleibende Zeit des Driftimpulses, Driftrichtung, Gang, Schaltzeit, vorherige Bremse, verbleibende Turbozeit |
| 16–23 | Beschleunigung, Bremskraft pro Masse, Höchstgeschwindigkeit, Haftung, Lenkansprechen, Driftfaktor, Ausgleich auf losem Boden, Abtrieb |
| 24–27 | Lenkachse, Gas, Bremse, Handbremse |
| 28–35 | Krümmung, Steigung, Bodenhaftung, Fahrwiderstand, Seitenbeschleunigung durch die Fahrbahn, linke und rechte Grenze, Streckenfaktor |

Die Figur verwendet im lokalen Worker die Richtungssteuerung zusammen mit Aktionsbit 8 für Rutschen und Hochziehen. Bit 9 kennzeichnet vorwärts gerichtete Eingabe vor der Kameradrehung. Zum Hochziehen sind zusätzlich Sprung, Vorwärtsbewegung und eine erreichbare Kante nötig. Die beiden Zusatzbits gehören nicht zum kompakten Raumprotokoll. Die normale Eingabebelegung und die vorhandenen Sitzungen bleiben unverändert.

## Eigene Physikszene

`kern.physics(60)` oder `kern.physics(120)` erzeugt eine leere Simulation. Diese direkte Schnittstelle verwaltet keine Replays. Nach der Nutzung immer `dispose()` aufrufen.

```ts
const sim = kern.physics(60)
try {
    const w = sim.raw
    const floor = w.add_static_box(0, -0.5, 0, 10, 0.5, 10, 0)
    w.set_static_material(floor, 0.6, 0.2)
    const id = w.spawn(0, 1, 0, 1)
    w.set_collider_obb(id, [1, 0.5, 0.5, 0, 0.6, 0, 0.8])
    w.set_body(id, 0, 2, 0.5, 0, 1, 0)
    w.apply_loads(new Float32Array([id, 2, 0, 0, 0, 2, 0]), false)
    w.step()
    const snapshot = sim.syncTransforms()
} finally { sim.dispose() }
```

Die OBB erwartet drei positive Halbausdehnungen und ein Quaternion in der Reihenfolge XYZW. Körperart 1 kennzeichnet kinematische Plattformen. Jede Zeile von `apply_loads` enthält eine ID von 1 bis 16 777 215, drei Vektorkomponenten und den Angriffspunkt in Weltkoordinaten. Mit `true` gilt die Kraft für einen Tick, mit `false` wirkt ein Impuls. Der Rückgabewert zählt gültige Anwendungen. Unvollständige Zeilen verwerfen den gesamten Puffer.

Für reproduzierbare Testrunden aktiviert `interactions: true` in `kern.open` mit `players` und `rules` die festen Hindernisse des Mehrspieler-Testaufbaus in `character` und `racing`. Die Positionen sind auf die Kern-Teststrecken abgestimmt. Das Replay speichert die Option. Bestehende Räume bleiben unverändert.

## Rückwirkende Kollisionsabfragen

Eine Sitzung mit zwei bis vier Figuren oder Fahrzeugen kann mit `game.enableRewind()` die aktuellen Kollisionsformen und die folgenden Ticks speichern. Der Kern-Raumserver aktiviert das automatisch. Für eine lückenlose Historie jeden Tick mit `game.frame(1 / game.tickRate, input, others)` einzeln simulieren. Bei einem Aufruf mit mehreren Schritten wird nur der letzte Stand erfasst.

- `game.rewindGap(tick, a, b)` liefert den vorzeichenbehafteten Abstand der Oberflächen in Metern. Null bedeutet Berührung, ein negativer Wert Überlappung.
- `game.rewindRay(tick, seat, [dx,dy,dz], range)` liefert den ersten getroffenen Platz, die Entfernung und den Tick. Der Ursprung ist die damalige Mitte des Akteurs. Statische Geometrie blockiert den Strahl. Die Reichweite ist auf 1.000 m begrenzt.

Die Plätze beginnen bei null. Bei fehlenden Daten, ungültigen Plätzen oder einem verfehlten Strahl ist das Ergebnis `null`. Der Server muss den Platz aus der Verbindung und den Bezugstick aus einer geprüften Eingabe ableiten. Es gibt keine neue Nachricht für vom Client gemeldete Treffer. Die Abfragen ändern keine Spielstände. Die Auswahl von Schaden, Impuls oder Punkten bleibt Teil der Spielregeln.

## Feste Eingaben und Parallelbetrieb

Eine laufende, frisch gestartete Einzelsitzung und eine vorhandene Spielfunktion können dieselbe Zeitbasis benutzen. Beide führen unabhängige Zustände. Das Beispiel nimmt zwei Sekunden auf und prüft das Replay.

```js
import { init, CHARACTER_ACTION } from '@kern/runtime'
const kern = await init()
const game = kern.open({ scene: 'character', tickRate: 60, character: kern.directionalProfile })
try {
    game.record()
    game.start()
    let count = 0
    const clock = kern.bindSimulation({
        hz: 60, game,
        legacy(input, tick, dt) { count++ }, // Replace with the existing game step.
        mapInput: input => kern.directionalInput(input, 0)
    })
    clock.enqueue(0, { x: 0, y: 1, actions: CHARACTER_ACTION.run })
    clock.sample(1_000_000, { x: 0, y: 0, actions: 0 })
    for (let frame = 1; frame <= 288; frame++) {
        clock.advance(Math.round(frame * 1_000_000 / 144))
    }
    game.pause()
    const result = kern.verify(game.save())
    if (count !== 120 || game.hash !== result.hash) throw Error('Replay mismatch')
} finally {
    game.dispose()
}
```

- `enqueue(tick, input)` setzt ab dem angegebenen Tick eine vollständige Eingabe. Tick 0 beginnt bei Zeit 0. `sample(us, input)` legt sie auf die nächste Tickgrenze einschließlich des exakten Grenzzeitpunkts. Achsen liegen zwischen −1 und 1. Gleichzeitige Eingaben werden in Aufrufreihenfolge verarbeitet. Die letzten Achsen bleiben aktiv, kurze Tastendrücke bleiben für einen Tick erhalten. Bei Fokusverlust eine neutrale Eingabe übergeben.
- `advance(us)` bekommt die seit Start verstrichenen ganzen Mikrosekunden ohne Pausenzeiten. Der erste Schritt erfolgt nach einem vollen Intervall. Pro Aufruf werden höchstens `budget` Ticks ausgeführt, standardmäßig 32. Bei `backlog > 0` denselben Zeitpunkt erneut verwenden oder in weiteren Bildern aufholen. Erst ohne Rückstand dient `alpha` zur Interpolation. Vergangene Eingabeticks und mehr als 65.535 Ticks Vorlauf werden abgelehnt.
- `legacy` erhält die ursprünglichen Achsen und Aktionen, den nullbasierten Tick und die Schrittdauer in Sekunden. Nur Kern erhält das Ergebnis von `mapInput(input, tick)`. Die Uhr unterstützt auch jede Seite einzeln. Bei einem Fehler mitten im Schritt beide Zustände verwerfen und neu starten. Für eine eigene Schleife ohne Sitzung steht der direkte Export `fixedInput(hz, step, budget)` mit `reset()` bereit.
- `directionalInput(input, yaw)` dreht lokale Eingaben in Weltachsen und setzt Bit 4. Auch im Leerlauf anwenden. Winkel in Radiant, Null blickt nach −Z. Das Profil verändert nur die Bewegung von Figuren. Die digitale Befehlsliste des Testservers ist unverändert. Analoge Bewegungen und das neue Bit werden dort nicht als neue Netzwerknachrichten eingeführt.
- Bestehende Szenen können weiter `game.frame` verwenden. Bei gebundener Sitzung keine weiteren Zeitschritte einspeisen. Die öffentliche Schnittstelle unterstützt hier 60 und 120 Hz. Das lokale SDK enthält weder Spielcode noch Verweise auf die benachbarten Projekte.

## Browser

Den entpackten Ordner über HTTP bereitstellen und die WASM-Datei als `application/wasm` ausliefern. Die Initialisierung lädt sie relativ zum Modul.

```js
import { init } from './package/index.js'
const kern = await init()
const game = kern.open({ scene: 'character', tickRate: 60 })
try {
    game.start()
    const frame = game.frame(1 / 60, { x: 0, y: 1, actions: 0 })
    console.log(frame.count, frame.data.slice(0, 3))
} finally {
    game.dispose()
}
```

## Node

Nach lokaler Installation des Archivs in einem isolierten Testverzeichnis lassen sich die Bytes direkt übergeben.

```js
import { readFile } from 'node:fs/promises'
import { init } from '@kern/runtime'
const kern = await init(await readFile(new URL(import.meta.resolve('@kern/runtime/wasm'))))
```

## Forma-Profil 1

Das öffentliche Paket exportiert `loadForma` auch als Methode von `kern`. Der Aufrufer liefert eine Paketbasis und einen extern gespeicherten Pin einschließlich SHA-256 des Manifests. Im Browser wird die Standard-Fetch-Funktion verwendet. In Node kann `options.fetch` einen lokalen Dateileser liefern. Für Node und Browser bleibt der Hashvergleich identisch. Der SDK-Lader führt keine Skripte aus den Weltpaketen aus.

```js
// pin ist ein vollständiger Eintrag aus der vorbereiteten forma.config.json.
const world = await kern.loadForma('/forma-packs/kern-momiji-r4/', pin, { spawnId: 'spawn-b' })
const game = kern.open({ scene: 'forma', world, tickRate: 120 })
try {
    const { x, y, z } = world.layout.spawn
    const agent = { mode: 'walk', height: 1.8, radius: 0.35 }
    const here = game.ground.at([x, y - 0.5, z], agent)
    console.log(here.reason, here.obstruction, here.material)
    game.onEvent(e => {
        if (e.zoneId) console.log(e.tick, e.actor, e.zoneId, e.type)
    })
    game.record()
    game.start()
    for (let i = 0; i < 120; i++) game.frame(1 / 120, { x: 0, y: 1, actions: 0 })
    console.log(kern.verify(game.save(), world))
} finally {
    game.dispose()
}
```

- `world.layout.profile` enthält Marker, Rohkörper, Navigationsgraph, Straßen, Wasser, Terrain und Materialien. Die Daten nach dem Laden unverändert lassen. Mehrere Sitzungen können dieselbe Quelle nutzen.
- `game.ground.at([x, fußhöhe, z], agent)` meldet Status, Bodenhöhe, Hindernis, Material und ggf. Straße oder Raum. `mode` ist `walk` oder `drive`. Dynamische Sperren als `blockers: [{ center, radius, height }]` mit Fußpunkt angeben.
- `ground.path(von, nach, agent)` liefert lokal eine Punktfolge oder eine leere Liste. Bei mehr als 61 gerundeten Metern je Achse meldet der Aufruf `PATH_RANGE`. `ground.portals(raumA, raumB)` liefert die topologische Kantenfolge oder `null`.
- `ground.material('collider', id)`, `ground.material('road', id)` und `ground.material('material', id)` lösen Slots auf. `terrainMaterial(profile,x,z)` liefert beide Material-IDs, Gewicht für B, dominante ID und Rasterindex.
- Sitzungen ohne Profil haben kein `ground`. Binäre Replays von Profilwelten benötigen beim Abspielen dieselbe Welt inklusive Spawn-Auswahl. Fehlercodes, Grenzen und Tests stehen im [Integrationsbericht](forma-integration.md).

## Vertrag

- `init` einmal je Modulladung aufrufen. JavaScript und WASM gemeinsam aktualisieren. Die Brücke prüft ABI und Transformformat.
- `open` liefert eine pausierte Sitzung. Die Szenen `character` und `racing` funktionieren ohne externe Inhalte. Forma-Weltdaten und Darstellung gehören der aufrufenden Anwendung.
- `frame` erwartet Sekunden. Die Ansichten auf den WASM-Speicher gelten bis zum nächsten WASM-Aufruf. Für dauerhafte Kopien `slice()` verwenden.
- `record()` vor dem ersten Tick und `save()` danach ergeben ein binäres Sitzungsreplay. `kern.verify(bytes)` simuliert es separat und liefert Tick und Hash. `kern.replay(bytes)` erlaubt schrittweise Wiedergabe. Die JSON-Aufnahmen des Raumservers haben ein eigenes Format.
- Sitzungen nach Gebrauch mit `dispose()` freigeben. Dieses Paket enthält weder den Raumserver noch einen Renderer.

## Kern 0.37.0

[Spielprofile und Teamregeln](extensions.md) ergänzen den SDK-Einstieg. `fetchWasm(url, timeout)` lädt die zum Archiv gehörende Binärdatei im Browser mit Zeitlimit und HTTP-Prüfung. `init` akzeptiert weiterhin die geladenen Bytes.
