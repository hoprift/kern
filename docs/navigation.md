# Wegplanung auf Forma-Zellen

`createNavigation` liest den Inhalt der optionalen Datei `navmesh.json` aus einem gepinnten Forma-Weltpaket. Forma erzeugt sie mit aktivierter Navigation. Die Datei enthält Zellen und beidseitige Verbindungen im Format `forma.nav.cells.1`. Das Raumverzeichnis `nav.json` hat ein anderes Format. Der Aufrufer lädt die Daten aus derselben geprüften Revision wie die Collider.

```ts
import {createNavigation, planNpc, type FormaCells} from '@kern/runtime'

function guard(mesh: FormaCells, home: number, tower: number) {
    const nav = createNavigation(mesh)
    let cursor = 0
    return (feet: [number, number, number], blocked: Set<number>, visibleEnemy?: number) => {
        const at = nav.nearest(feet)
        if (at < 0) return null
        const plan = planNpc(nav, {
            at, home, patrol: [home, tower], cursor,
            visibleEnemy, attackRange: 2, blocked
        })
        cursor = plan.cursor
        return plan
    }
}
```

- Einen Index pro Welt anlegen und für alle Figuren teilen. Die Zellnummer ist der Index im Array `centers`. Der Index kopiert die Daten, prüft maximal 240.000 Zellen, höchstens 64 Nachbarn pro Zelle sowie symmetrische Kanten.
- `nearest(feet, maxRise)` erwartet Fußkoordinaten, Y nach oben. Der Standard erlaubt 0,5 m Höhenabweichung. Ohne Treffer innerhalb von 1,6 Zellbreiten ist das Ergebnis −1. Vor dem Aufruf von `route` oder `planNpc` prüfen.
- `route(at, goal, blocked)` liefert den kürzesten Weg entlang der dreidimensionalen Kanten inklusive Start und Ziel. Bei gleichem A*-Schätzwert hat die kleinere Zellnummer Vorrang. Unverbundene oder gesperrte Endpunkte ergeben einen leeren Weg. Gesperrte Zellen bei der nächsten Entscheidung übergeben, etwa wenn eine Tür schließt.
- `planNpc` priorisiert Rückzug nach Hause, sichtbaren Gegner, Geräusch, Patrouille und Heimkehr. Sicht und Gehör liefert das Spiel als Zellnummern aus der Wahrnehmung. Für einen sichtbaren Gegner innerhalb der Reichweite lautet die Absicht `attack`. Ein Plan enthält `task`, `goal`, `path`, den nächsten Wegpunkt `next` und `status` mit `moving`, `arrived` oder `blocked`. Bei `blocked` anhalten. Den zurückgegebenen Patrouillenindex `cursor` im NPC-Zustand speichern.
- Bei Zielwechseln, Sperren oder Erreichen des nächsten Ziels neu planen. Die Planung bewegt keine Figur. Kollision, lokale Ausweichbewegungen und tatsächliche Treffer bleiben in der Simulation. Für kurze dynamische Wege stehen weiterhin die Bodenabfragen über `GroundQueries.path` zur Verfügung.

Prüfung mit `node --test packages/engine-runtime/test/navigation.test.ts`. Die Tests vergleichen alle Wege einer gestuften Fläche mit unabhängig berechneten kürzesten Weglängen.
