# Spiele aus Text und Plänen · Kern 0.25.0

## Im Playground

Unter **Spiele · Definitionen** in **Spiel aus Text** eine Idee eingeben. Die Vorschau zeigt die erkannten Regeln. **Erzeugen und testen** öffnet das Spiel erst nach bestätigten Siegen. P startet, R setzt zurück. **JSON speichern** exportiert die [Spieldefinition](game-definition.md). **Bot-Replay speichern** liefert den erfolgreichen 60-Hz-Lauf für den Replay-Import.

Drei Beispiele zum Ausprobieren

- Sammle drei Energiekerne und entkomme fünf Robotern in 90 Sekunden.
- Sammle drei Münzen und meide zwei Lavafelder.
- Autorennen mit fünf Checkpoints in 3 Sekunden.

Die lokale Auswertung erkennt Schlüsselwörter und Zahlen in deutschen und einfachen englischen Sätzen. Sie benötigt keinen Dienst. Freie Stilwünsche, nicht erkannte Details und komplexe Reihenfolgen können unberücksichtigt bleiben. Vor dem Spielen die Vorschau prüfen. Falls die Aufgabe fehlt oder die Kombination ungültig ist, bleibt die bisherige Szene erhalten.

## CLI und MCP

```powershell
node tools/engine-cli.ts game_generate --prompt "Sammle vier Kristalle und öffne die Tür"
node tools/engine-cli.ts game_generate --prompt "Besiege fünf Roboter" --id demo.guards --expectedRevision 0 --dryRun
```

Ohne ID wird nichts geschrieben. Zum Speichern die Vorschau prüfen und den Aufruf ohne `--dryRun` wiederholen. Die erwartete Revision ist für neue Spiele 0 und sonst der aktuelle Wert aus `game_definition`. Das Werkzeug speichert nur die geprüfte Definition in content/games. Der Bericht enthält den Plan, die Definition, die Prüfungen pro Versuch und die vorgenommenen Änderungen. Bei PLAYTEST_FAILED bleibt das Dokument unverändert.

Ein KI-Agent kann über MCP auch selbst die Spielidee interpretieren und an `game_generate` direkt ein vollständiges `plan`-Objekt übergeben. Genau eine Quelle wählen.

```json
{
  "plan": {
    "title": "Flucht aus Sektor 7",
    "mode": "onFoot",
    "seconds": 90,
    "resource": "Energiekerne",
    "pickups": 3,
    "enemies": 5,
    "defeatAll": false,
    "hazards": 0,
    "gates": 0,
    "door": false,
    "difficulty": "normal"
  }
}
```

- onFoot kombiniert bis zu 10 Sammelobjekte einer Art, 12 Gegner, 6 Glutfelder und eine Tür. Die Gegenstände werden am Schalter oder am Ausgang eingelöst. Bei defeatAll müssen alle Gegner besiegt sein. Bei einer Flucht greift der Testbot nicht an.
- race erzeugt 1 bis 8 aufeinanderfolgende Tore einschließlich Ziel. Andere Aufgaben müssen dabei deaktiviert bleiben.
- Das Zeitlimit liegt zwischen 1 und 3600 Sekunden, die Schwierigkeit ist easy, normal oder hard. Alle Entwürfe nutzen die flache Einzelspieler-Arena.

## SDK und Prüfkriterien

```ts
import {planGame} from '@kern/runtime'

const plan = planGame('Sammle zwei Schlüssel und öffne eine Tür')
const report = kern.prepareGame(plan)
if (report.ok) {
  const session = kern.game(report.definition)
  try {
    session.start()
    session.frame(1 / 60)
  } finally {
    session.dispose()
  }
}
```

`kern` ist die initialisierte [SDK-Instanz](sdk.md). `generateGame(plan)` baut einen Entwurf ohne Bot-Prüfung. `kern.playtest(definition, 60)` testet eine einzelne Arena. `kern.prepareGame(promptOderPlan)` testet zunächst bei 60, dann bei 30 und 120 Hz. Für jede Rate wird eine neue Welt eingerichtet. Der Bot steuert mit normalen Eingaben anhand der Positionen, Trigger und Gegnerdaten. Die Simulation bleibt im Rust-Core. Jede Aufnahme wird in einer weiteren Sitzung wiedergegeben und auf Hashabweichungen geprüft.

Ein Versuch endet beim ersten Fehler. Kern darf die Strecke verkürzen, Gegnerangriffe abschwächen oder Sammelobjekte versetzen. Aufgabenanzahl und Zeitvorgabe bleiben erhalten. Nach maximal drei Korrekturen endet die Suche. Der Bot begrenzt jeden Lauf auf 90 simulierte Sekunden und erkennt ausbleibenden Fortschritt an einem Ziel nach fünf Sekunden. Er ist auf die erzeugten linearen Parcours ausgelegt. Ein Fehlschlag beweist keine Unlösbarkeit. Ein Sieg belegt einen ausführbaren Weg, keine Bewertung des Spielspaßes.

Browserprüfung mit laufendem Playground auf Port 5173 über `node tools/generation122-browser.mjs --shots`. Das Skript nutzt Edge und liest die benachbarte Playwright-Installation. Die Bilder liegen lokal in `.engine/phase122`.
