# Spielmechaniken ab Kern 0.42.0

`mechanicsFor(...genres)` kombiniert öffentliche Funktionen über eine gemeinsame Auswahl. Die Zuordnung in `genreMechanics` kennt driving, shooter, survival, rpg, strategy, tycoon, platformer, puzzle, sports und adventure. Gemeinsame Funktionen bleiben dieselbe Referenz. Für kleinere Browserpakete lassen sich die Funktionen einzeln importieren.

```ts
import { mechanicsFor } from '@kern/runtime'

const tools = mechanicsFor('survival', 'rpg', 'tycoon')
const orchard = tools.createComponents({
  version: 1, id: 'orchard.v2',
  entities: {
    hero: {position: [0,0,0], slots: 3},
    tree: {
      position: [1,0,0], inventory: {apple: 1},
      interaction: {action: 'harvest', range: 2}, regrow: {ticks: 1800}
    }
  },
  consumables: {apple: {attribute: 'satiety', amount: 5, max: 100}}
})
orchard.dispatch({type:'interact', actor:'hero', target:'tree', take:{apple:1}})
orchard.dispatch({type:'consume', actor:'hero', item:'apple'})
const events = orchard.advance(1800)
```

Erst das letzte geerntete Stück startet die Frist. `regrowAt` bleibt beim Speichern erhalten. Ein voller Attributwert verhindert den Verbrauch. `advance` liefert die nachgewachsenen Quellen samt ursprünglichem Fälligkeitszeitpunkt. Für ein bestehendes Markersystem sucht `createHarvestTools` stattdessen im externen Ressourcenbestand.

`growCrop` rechnet die verfügbare Feuchtigkeit auf Wachstumszeit um. Frost stoppt ungeschützte Pflanzen. Bewässerung füllt Wasser auf. Gewächshaus und Ausbau beschleunigen das Wachstum. `produceChain(definition, save, actor, steps)` führt Rezepte in einem isolierten Zustand aus. Jeder Schritt bestimmt Rezept, optionale Station und Anzahl. Nur bei vollständigem Erfolg übernimmt der Aufrufer den zurückgegebenen Spielstand.

## Schalter, Objekte und Fortbewegung

`createDevices(id, layout, save?)` verwaltet Besitz, Position, Schaltung und Haltbarkeit diskret pro festgeschriebener Layoutrevision. Positionen und Ziele kommen aus der geladenen Forma-Welt. Die Aufrufe erfolgen auf dem autoritativen Host mit geprüften Spielerpositionen.

- `use` schaltet Türen, Schalter, Aufzüge und Fallen. Die Liste `requires` verlangt alle zugehörigen aktiven Schalter. Der Host bindet das Ereignis an seine Collider, Plattformfahrt oder Schadensregel.
- Seile, Reittiere, Begleiter und tragbare Objekte erhalten bis `release` einen exklusiven Besitzer. Für Seile enthält das Ereignis zusätzlich den Anker. Der Host synchronisiert geänderte Positionen über `move`.
- `throw`, `kick` und Trampoline liefern Impulse für die Physik. Portale liefern Ziele. Der Host prüft Impulsgrenzen und Landeflächen und wendet das Ereignis auf die Simulation an.
- `strike` und `repair` ändern Haltbarkeit. Nach `ignite` kostet jeder Tick einen Punkt bis zur Zerstörung oder bis `extinguish`. `advance` liefert neu zerstörte IDs. Gespeichert werden die Geräte einschließlich verbleibender Haltbarkeit. Berechtigungen und die äußere Integrität des Spielstands prüft die Anwendung.

`createTerrainTraversal` richtet eine WASM-Welt mit Höhenraster, Randkollision und umgebungsabhängig geladenen Hindernissen ein. Für jede Spielfigur prüft die Anwendung vor dem Schritt mit `sync` die Vegetation und nach einem Ortswechsel mit `recover` den freien Raum. `ledgeAhead` prüft die Kante über Strahlen. `resetLedge` löst sie. `waterChannel` liefert die Wasserhöhe aus Seen und Flüssen. Die Anwendung versetzt die Wasserstütze, steuert die Tauchtiefe und übergibt den Bewegungszustand an `exert`. Die Physik verbleibt in der WASM-Instanz. Die getrennte Funktion `createTraversal` ist für die Shooter-Bewegung ausgelegt.

Die Beispiele für die Übergänge stehen in `packages/engine-runtime/test/mechanics42.test.ts`.
