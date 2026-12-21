# Kern 0.50.0 für Agents

Die Werkzeuge laufen ohne Oberfläche über `node tools/engine-mcp.ts` (stdio) oder `node tools/engine-cli.ts`. Beide neuen Operationen arbeiten im Speicher. `game_capabilities` liefert unter `assembly` die Namen der Werkzeuge und Komponenten. Der SDK-Einstieg ist `@kern/runtime`. WASM-ABI 1 bleibt erhalten.

## Arena zusammensetzen

1. Rufe `game_assemble` mit genau einer Quelle auf. Verwende `prompt` für das vorhandene Spielvokabular, `plan` für einen typisierten GamePlan oder `definition` für eine bestehende Arena.
2. Bearbeite die zurückgegebenen `rules`. Übergib die vollständige Liste zusammen mit `definition` erneut. Jede Regel enthält `id` und `rule`. Unter `rule` stehen etwa `on`, `requires`, `cost`, `grant` und `points`. Verweise auf frühere Auslöser verhindern Zyklen. Die [Spieldefinition](game-definition.md) beschreibt die Bedingungen.
3. Prüfe `ok` und die drei Einträge in `runs` für 30, 60 und 120 Hz. Bei `PLAYTEST_FAILED` zeigen Ziel, Tick und Ergebnis die blockierte Stelle. `game_definition` übernimmt eine geprüfte Definition mit `id` und `expectedRevision`, optional zunächst mit `dryRun`.

```powershell
node tools/engine-cli.ts game_assemble --prompt "Sammle drei Kristalle" --ordered
node tools/engine-cli.ts game_assemble --prompt "Autorennen mit fünf Checkpoints in 3 Sekunden" --target 1
```

`ordered` verkettet einmalige Auslöser bei der Erzeugung. Ohne `target` bleiben die eingereichten Parameter unverändert. Mit Zielquote von 0 bis 1 prüft `optimizeScenario` Varianten von Gegnergeschwindigkeit, Schaden, Torbreite und Zeitlimit. Nur eine Verbesserung in separaten Kontrollläufen ohne abgebrochene Vergleichsläufe wird übernommen. Die Quoten messen Bot-Erfolge in dieser Arena. Für Forma-Missionen gelten weiterhin `forma_mission` und `game_blueprint`.

## Regionen aus Komponenten bauen

Beispielargument für `region_simulate`. Dieselbe Struktur akzeptiert die SDK-Funktion `simulateRegion`. Die CLI nimmt das gesamte Objekt als JSON-String mit `--input` an.

```json
{
  "plan": {
    "id": "camp",
    "revision": 1,
    "hz": 60,
    "climate": {"seed": 3, "dayTicks": 3600, "seasonDays": 3},
    "objects": [{
      "id": "gate",
      "position": [0, 0, 0],
      "components": {
        "door": {"locked": true, "key": "house-key"},
        "interaction": {"range": 2},
        "health": {"max": 10},
        "material": {"type": "wood"},
        "flammable": {"ignitionTemperature": 280, "damagePerSecond": 60},
        "network": {"replicated": true}
      }
    }]
  },
  "actions": [
    {"tick": 0, "id": "gate", "verb": "use", "from": [1, 0, 0], "keys": ["house-key"]},
    {"tick": 1, "id": "gate", "verb": "heat", "amount": 300}
  ],
  "until": 12
}
```

Erwartet werden zwei erfolgreiche Aktionen und die Ereignisse `opened`, `ignited`, `destroyed`. `ok` bestätigt die Ausführung. Die Booleschen Werte in `results` melden einzeln, ob die jeweilige Aktion erlaubt war. `save` mit derselben Planrevision und einem höheren absoluten `until` fortsetzen. Weitere Aktionen sind `damage` mit `amount` und `treat` mit `amount` und `kind` aus `wound`, `illness`, `hunger`, `thirst`. Maximal 64 Objekte, 128 Aktionen, 100.000 Ticks und eine Million Objektschritte je Probe.

## Einbindung im Spiel

- Nutze die Marker der geprüften Forma-Revision. `bindWorldObjects(markers, bindings)` übernimmt die Position jeder gebundenen ID und erkennt fehlende oder doppelte Marker. Halte Bindungen und Planrevision zusammen. Statische Geometrie und Collider kommen weiter aus Forma.
- Erzeuge `createRegion(plan, save?)` im autoritativen Host. Übergib geprüfte Positionen, Inventarschlüssel und Schadenswerte. Rufe `advance(tick)` mit absoluten Ticks auf. `blocks(id)` liefert den Zustand für Tür- und Tragwerkscollider. Verarbeite `drain()` für Ereignisse und Materialreaktionen. Der Host steuert Physik, Darstellung und Ton.
- `createPublisher(stream).publish(tick, region.replicas())` liefert Deltas pro Beobachterstrom. Erzeuge den Publisher einmal über `region.createPublisher(stream)`. Empfänger verwenden `createReplicaClient(stream, {attributes: regionFields})`. Nur explizit freigegebene Objekte werden übertragen. Private Lebenswerte bleiben privat, wenn die Replikation des Objekts deaktiviert ist.
- `createRegionStore(read, write)` verwendet synchrone Speicherfunktionen des Hosts. `unload(id)` schreibt einen Snapshot und entfernt die Region. `load(plan, tick)` holt fehlende Ticks in Reihenfolge nach. Die Kosten wachsen mit der Schlafdauer. Pro Aufwecken sind bis zu einer Million Ticks möglich. Ereignisse vor dem Speichern separat verarbeiten. Bei Regeländerungen Revision erhöhen. Migrationen liegen beim Spiel.
- `climateAt(plan.climate, tick, x, z)` berechnet Tageslicht, Jahreszeit, ziehende Niederschlagsgebiete und Temperatur. `habitat` enthält `water`, `plants`, `grazers` und `predators` von 0 bis 100. `life: {}` aktiviert Stoffwechsel, Energie, Wunden, Krankheit und Körpertemperatur mit eigener Gesundheit. `health` ist die alternative Haltbarkeit von Gegenständen. Für bewegte Figuren kann der Host `stepLife` direkt mit Umgebung, Belastung und Nässe aufrufen.
- `structure` braucht `health` und enthält `mass` in kg, `area` in m², `strength` in Pa und `supports` als IDs. Leere Listen verankern Fundamente. `resolveLoads` verteilt Lasten gleichmäßig und berechnet Folgeausfälle. Das Modell berücksichtigt keine Biegemomente. `hullForces` liefert vertikalen Auftrieb und Widerstand. `vehicleImpact` liefert den verbleibenden Zustand von Motor, Lenkung und Chassis. Die Anwendung bindet diese Ergebnisse an ihre Körper und Steuerung.
- `createSociety(roster, history?)` nimmt eine Zuordnung von Personen zu Fraktionen. `remember({actor,target,value,tick})` aktualisiert Vertrauen und Fraktionsbeziehungen. `save()` liefert das Ereignisprotokoll. `squad(leader,target,available)` verteilt Beobachtung, Deckungsfeuer und Flanken. Navigation, Sichtprüfung und Ausführung liegen bei der NPC-Steuerung.
- `matchMotion` wählt anhand von Geschwindigkeit, Zielbewegung und Fußpositionen ein Sample aus einer gelieferten Clip-Datenbank. `strideTargets` erzeugt lokale Schrittziele. `plantFoot` erwartet Weltkoordinaten und eine Bodenprobe. `transitionRagdoll` blendet zwischen Animationspose und gelieferter Physikpose im selben lokalen Koordinatensystem. Das Spiel stellt Rig und Physikkörper bereit.

Ausführbare Beispiele stehen in [systems.test.ts](../packages/engine-runtime/test/systems.test.ts) und [mcp.test.ts](../packages/engine-runtime/test/mcp.test.ts).
