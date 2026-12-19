# Generierte Spielpläne · Kern 0.36.0

Optional aktiviert `progression: true` [Inventar, Herstellung und Handel](progression.md).

Eine generierende Anwendung liest über MCP `game_capabilities` das Schema und die Regeln. Das Feld `engine` beschreibt weitere Funktionen der Engine. Für einen Spielplan gelten die engeren Grenzen von `schema` und `rules`. Die Anwendung sendet an `game_blueprint` einen `plan` und optional `check: true` für die reine Regelprüfung. Ohne check beauftragt das Werkzeug den lokalen Forma-Worker und spielt die Mission. Mit `save: true` speichert es nach dem Test ein lokales Paket in `.engine/forma-games`. Die externe Sandbox übernimmt die Auslieferung.

## Beispiel für das Feld plan

```json
{
  "version": 1,
  "title": "Nachtwache",
  "world": "Marea",
  "features": [],
  "difficulty": "hard",
  "seconds": 90,
  "guards": 2,
  "objectives": ["collect", "rescue", "return", "defend"],
  "duration": 25,
  "night": true
}
```

Im Playground unter „Spiel aus Prompt“ das JSON einfügen. Der lokale Textmodus erkennt außerdem eine Kombination aus Sammeln, Retten und Verteidigen. Dieser Beispielablauf hat feste Mengen und nutzt für „Insel“ die bestehende Küstenwelt Marea. Freie Sprachinterpretation und weitere Mengenangaben übernimmt der externe Generator über JSON.

```powershell
node tools/engine-cli.ts game_capabilities
node tools/engine-cli.ts game_blueprint --file plan.json --check
node tools/engine-cli.ts game_blueprint --prompt "Sammle Vorräte, rette Überlebende und verteidige das Lager nachts auf einer Insel" --save
```

## Regeln

- Jeder Eintrag `collect`, `reach` oder `rescue` belegt einen weiteren Forma-Zielmarker in Exportreihenfolge. Wiederholungen sind erlaubt. Mit E wird das jeweilige Ziel aktiviert.
- `return` führt zum Start. Nach einer Rettung müssen alle Personen dort eintreffen. Bei einem Finale liefern abgegebene Vorräte je zwei Sekunden Schild und Gerettete je fünf Sekunden doppelten Schaden.
- Ein optionales Finale `clear` verlangt alle Abschüsse. Für `survive` oder `defend` bestimmt duration die Dauer. Bei defend muss das Lager intakt bleiben. Nacht gilt nur im Finale. Bis zum Finale bleiben die Gegner passiv. Ohne Finale sind die Wachen unterwegs aktiv.
- Forma erhält ausschließlich die Weltvorgabe mit Merkmalen und Markerzahl. Gegner können dieselben Marker nutzen. Features sind Wünsche an Forma. Marea ist fest. Eigene Koordinaten und Geometrie gehören nicht ins Schema.

## SDK

```ts
import {inspectBlueprint} from '@kern/runtime'

const spec = inspectBlueprint(input)
const result = kern.prepareBlueprint(world, spec.blueprint)
const game = kern.game(result.definition, 60, world)
```

Der Aufrufer stellt die geprüfte Forma-Welt passend zu `spec.worldPrompt` und `spec.requirements` bereit. Kern prüft Boden, Marker und Wege. `report.strategies` enthält für Gehen und Sprint jeweils 30, 60 und 120 Hz samt Replay-Hash. `report.changes` protokolliert Korrekturen am Zeitlimit oder Gegnerschaden. Die Definition enthält die wirksamen Werte. Der ursprüngliche Plan bleibt erhalten. Nach acht erfolglosen Versuchen oder bei widersprüchlichen Regeln endet die Prüfung mit einem Fehler.
