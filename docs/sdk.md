# Kern für Browser und Node

Im Verzeichnis `examples/web-demo` erzeugt `npm run build:sdk` ein privates ESM-Paket unter `.engine/sdk/` im Projektstamm. Das Archiv enthält die JavaScript-Module, Typdeklarationen, WASM und eine Prüfsummenliste. Es gibt keine Laufzeitabhängigkeiten. Die Version 0.1.0 ist ein lokaler Teststand.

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

## Vertrag

- `init` einmal je Modulladung aufrufen. JavaScript und WASM gemeinsam aktualisieren. Die Brücke prüft ABI und Transformformat.
- `open` liefert eine pausierte Sitzung. Die Szenen `character` und `racing` funktionieren ohne externe Inhalte. Forma-Weltdaten und Darstellung gehören der aufrufenden Anwendung.
- `frame` erwartet Sekunden. Die Ansichten auf den WASM-Speicher gelten bis zum nächsten WASM-Aufruf. Für dauerhafte Kopien `slice()` verwenden.
- `record()` vor dem ersten Tick und `save()` danach ergeben ein binäres Sitzungsreplay. `kern.verify(bytes)` simuliert es separat und liefert Tick und Hash. `kern.replay(bytes)` erlaubt schrittweise Wiedergabe. Die JSON-Aufnahmen des Raumservers haben ein eigenes Format.
- Sitzungen nach Gebrauch mit `dispose()` freigeben. Dieses Paket enthält weder den Raumserver noch einen Renderer.
