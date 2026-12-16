# Kern für Browser und Node

Im Verzeichnis `examples/web-demo` erzeugt `npm run build:sdk` ein privates ESM-Paket unter `.engine/sdk/` im Projektstamm. Das Archiv enthält die JavaScript-Module, Typdeklarationen, WASM und eine Prüfsummenliste. Es gibt keine Laufzeitabhängigkeiten. Die Version 0.2.0 ist ein lokaler Teststand.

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
