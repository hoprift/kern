# MCP-Server für Kern (M14)

## Spielgenerierung

[Agentenmodule](agent-systems.md) beschreiben `game_assemble` für Spielregeln, Optimierung und Replay-Prüfungen sowie `region_simulate` für Komponenten und fortsetzbare Weltzustände.

[forma_mission](forma-mission.md) übergibt die Weltidee an Forma und prüft das gelieferte Paket in Kern.

[game_generate](game-generation.md) akzeptiert eine Spielidee oder einen strukturierten Plan. Die Ausgabe enthält die geprüfte Definition und alle Testversuche. Optional mit id und expectedRevision speichern.

## Forma ab Phase 24

Vor dem ersten Lauf im Projektstamm `node tools/prepare-forma.mjs` ausführen. `game_validate` mit `{"detail":true,"max":50,"rust":true}` prüft zusätzlich die drei Kern-Profile. Die Einträge `forma.kern-<karte>.package` enthalten Profilversion, Raum-, Straßen-, Material- und Triggeranzahl sowie Warnungen und abgelehnte Formen. `.hashes` nutzt Formas eigene Verifikation. `.replay` und `.replay.120` prüfen getrennte Tickraten. Die Ausgabe des stdio-Servers wird durch einen Integrationstest geprüft.

Der Server meldet den Anzeigenamen **Kern** und die technische ID `gameengine`.

`tools/engine-mcp.ts`: Model-Context-Protocol-Server über **stdio** (JSON-RPC 2.0, eine Nachricht pro Zeile).
- Protokollversion 2025-06-18; 2025-03-26 und 2024-11-05 werden bei der Aushandlung akzeptiert.
- Ohne Abhängigkeiten: Es gibt kein SDK, Node ≥ 23 führt die TS-Datei direkt aus.
- Die Basiswerkzeuge verwenden dieselben Funktionen wie die CLI (`tools/engine-ops.ts`, `tools/engine-ops-ext.ts`).
- **Forma und Engine haben getrennte MCP-Server.** Dieser kennt Forma nur über die Weltpakete in `forma.config.json`.

## Einrichtung

```powershell
# Im Projektstamm
node ./tools/engine-mcp.ts
```

Claude Code (Projekt-Datei `.mcp.json` im Engine-Ordner oder `claude mcp add`):

```json
{ "mcpServers": { "gameengine": { "command": "node", "args": ["tools/engine-mcp.ts"] } } }
```

Claude Desktop (`claude_desktop_config.json`): wie oben, aber mit absolutem Pfad in `args`.

Optional `ENGINE_CONTENT_DIR`: Ablage für schreibende Werkzeuge, relativ zum Engine-Projekt; Standard `content/`. Ein Pfad außerhalb des Projekts wird abgelehnt.

## Werkzeuge (24)

| Werkzeug | Art | Zweck |
|---|---|---|
| `kern_status` | lesend | Pins, geprüftes SDK, letzte lokale Sicherung und Revision |
| `kern_update` | Vorschau oder freigegebene Änderung | Gemeinsames Update oder Rollback gemäß [Phase 59](phase-59.md) |
| `engine_outline` | lesend | Module und öffentliche Items mit stabilen IDs |
| `engine_status` | lesend | Build-, Paket- und Konfigurationsstatus, WASM-Smoke-Lauf |
| `engine_diff` | schreibt `.engine/baseline.json` nur mit `save` | API- und Dateiänderungen gegen die Baseline |
| `engine_modules` | lesend | Module mit Dateien, Zeilen und Exporten |
| `engine_dependencies` | lesend | Modulgraph, Zyklen (`DEPENDENCY_CYCLE`), externe Pakete, Import-Hülle je Modul |
| `shared_presets` | lesend | Standardbelegung, Wetter, Effekte und Mischprofile |
| `shared_check` | lesend | Strecken-Bot, Replay und Gamepad-Vergleich |
| `shared_bench` | lesend | Valley-Strahlen und Klassifizierung von 10.000 Instanzen |
| `explore_check` | lesend | Valley mit NPC und Fahrzeugwechsel prüfen, keine Argumente |
| `game_validate` | lesend | Fahrtests, Replay-Determinismus, [Regressionsaufnahmen](regression.md), Forma-Pakete (`rust` = cargo test) |
| `game_preview` | schreibt `.engine/previews/` | Draufsicht-Kontaktbogen als PNG; die Antwort enthält nur Pfad und Kennzahlen, keine Bilddaten |
| `benchmark_run` | lesend | Median/P95/P99 der Suites stress, vehicles, collision, physics |
| `replay_run` | `saveAs` → `.engine/replays/` | Replay prüfen (Datei im Projekt oder Fahrskript) |
| `replay_compare` | lesend | [Erster abweichender Tick, Entities, Komponenten und Metadaten](#replay-vergleich) |
| `controller_outline` / `_create` / `_update` | `content/controllers/` | Character-Controller-Konfigurationen mit Smoke-Test (Geh- und Renntempo, Sprunghöhe) |
| `camera_outline` / `camera_apply` | `content/cameras/` | Kamera-Presets: Modus-Parameter prüfen, 2 s simulieren |
| `animation_outline` / `animation_apply` | `content/animations/` | Rig-Check, Clips, Graph; Anpassungen von Tempo, Clip und Übergangszeiten |
| `animations_similar` | lesend | Clips nach Bewegungsprofil sortiert (Kosinus über Knochenamplituden und mittlere Pose) |

## Regeln

- **Eingaben:** Jedes Werkzeug hat ein JSON-Schema (`additionalProperties: false`, Grenzen, Muster). Verstöße ergeben JSON-RPC-Fehler −32602 mit `data.code = INPUT_INVALID` und den ersten 10 Meldungen.
- **Antworten:** `structuredContent` plus derselbe Text als kompaktes JSON. Listen sind `{items, more}` mit `max`; `detail` liefert mehr. Jede Antwort trägt `serverVersion` und `opsVersion`. Über 100 000 Zeichen kommt `RESULT_TOO_LARGE`.
- **Fehler:**
  - Werkzeugfehler: `isError: true` und ein stabiler `code`, z. B. `NOT_FOUND`, `ALREADY_EXISTS`, `REVISION_REQUIRED`, `REVISION_CONFLICT`, `ID_INVALID`, `PATH_OUTSIDE_PROJECT`, `CONTROLLER_PARAM_UNKNOWN`, `CONTROLLER_INVALID`, `CAMERA_ID_RESERVED`, `CAMERA_PARAM_UNKNOWN`, `ANIM_CLIP_MISSING`, `ANIM_TRANSITION_UNKNOWN`, `SCENE_UNKNOWN`.
  - Protokollfehler: −32700 Parse, −32600 Request, −32601 Methode, −32602 Werkzeug oder Argumente.
- **Schreiben:**
  - Die Inhaltswerkzeuge schreiben in die Content-Ablage und den Cache `.engine/`.
  - IDs nach `^[a-z0-9][a-z0-9.-]{0,63}$` (kein Pfad möglich).
  - Bestehende Einträge brauchen `expectedRevision`; `dryRun` zeigt die Änderungen als Pfad, alt, neu, ohne zu schreiben.
  - Schreiben erfolgt atomar (tmp + rename). Eingebaute Presets können nicht überschrieben werden.
- **Kein Shell-Zugriff, kein freier Dateizugriff:** Dateipfade (Replays) müssen im Engine-Projekt liegen. `kern_status` liest zusätzlich die beiden festen Nachbarprojekte. `kern_update` darf dort nur bei explizit aktiviertem Schreibzugriff die lokalen Build- und Testskripte ausführen. Nur vertrauenswürdige Checkouts verwenden.
- **stdout** führt nur Protokollnachrichten. `console.*` wird auf stderr umgeleitet. Anfragen werden der Reihe nach abgearbeitet.

## Tests

`packages/engine-runtime/test/mcp.test.ts` (5 Tests) startet den Server als echten Kindprozess und spricht ihn wie ein MCP-Client an:
- Handshake (initialize mit Versionsaushandlung, `notifications/initialized`), `tools/list` mit allen 24 Werkzeugen, Schemas und Annotationen, `ping`.
- Protokollfehler: unbekannte Methode und unbekanntes Werkzeug, ungültige Argumente, Parse-Fehler.
- Lesende Werkzeuge:
  - Abhängigkeiten ohne Zyklen.
  - Walk ähnlich zu Run.
  - Vorschau-PNG ohne Base64.
  - `replay_compare` erkennt gleiche und verschiedene Fahrskripte.
  - Pfad außerhalb des Projekts wird abgelehnt.
- Controller: Dry-Run schreibt nichts; Anlegen (Smoke: Renntempo 9 m/s erreicht); `ALREADY_EXISTS`, `REVISION_REQUIRED`, `REVISION_CONFLICT`, unbekannter Parameter, von der Engine abgelehnter Wert; Update mit Diff; Path-Traversal-id → −32602.
- Kamera und Animation: reservierte id, unbekannter Modus-Parameter, Anlegen und Auslesen; fehlender Clip, unbekannter Übergang; Anpassung mit simuliertem Graphen.

Die Tests nutzen `ENGINE_CONTENT_DIR=.engine/mcp-test-content` und räumen danach auf.

**Nicht getestet:** Mit Claude Desktop oder Claude Code als Client wurde der Server nicht ausprobiert, weil das eine Änderung an der Client-Konfiguration verlangt hätte. Geprüft ist die Protokollebene über stdio, wie oben beschrieben.

## Architektur-Ergebnis aus `engine_dependencies`

- Das Werkzeug fand zwei echte Zyklen in engine-core, beide sind behoben:
  - `Fnv1a` lag in `engine.rs` und wurde von collision, entity, physics und controller benutzt; jetzt liegt es in `hash.rs`.
  - `Body` lag in `physics.rs` und wurde von `entity.rs` benutzt; jetzt liegt es in `components.rs`, `physics` exportiert es weiter.
- Heute gibt es keine Zyklen. Testmodule (`#[cfg(test)]`) zählen nicht zum Graphen.
- `camera` und `animation` im Runtime-Paket haben keine internen und keine externen Abhängigkeiten (Import-Hülle = 1 Modul).

## Replay-Vergleich

```powershell
node tools/engine-cli.ts replay_compare --a script:accelerate --b script:turn_right
node tools/engine-cli.ts replay_compare --a .engine/replays/a.rply --b .engine/replays/b.rply --max 10 --detail
```

MCP akzeptiert etwa `{"a":{"script":"accelerate"},"b":{"script":"turn_right"}}`. Jede Seite kann auch ein Objekt mit `file` innerhalb des Projekts sein. A dient als Referenz. Das Beispiel meldet bei Tick 61 die ersten Unterschiede an Entity 1.

- `ok` beschreibt die Ausführung. `identical` bezieht sich auf den rekonstruierten Zustandsverlauf, Länge und gespeicherten End-Hash. Metadaten und Prüfpunktfehler stehen separat in `metaDiff` und `checkpointErrors`.
- Bei `reason: "state"` enthält `divergence.entities.items` pro ID die Änderungen mit `expected` und `actual`. Position, Quaternion, Skalierung und Geschwindigkeiten sind achsenweise aufgeschlüsselt. Interne Komponenten liefern Prüfsummen. Eine leere Liste bei `more: 0` kann eine globale Änderung etwa am Rundenzustand bedeuten. `max` begrenzt die Ausgabe auf standardmäßig 20 Entities.
- Bei `length` benennt `firstDivergentTick` den ersten fehlenden Tick. Bei `recordedHash` unterscheiden sich nur die gespeicherten End-Hashes der sonst gleich verlaufenden Läufe. Der historische Fehlerzeitpunkt bleibt unbekannt.

Beide Läufe verwenden dieselbe aktuelle Engine. Für eine einzelne alte Aufnahme liefert `replay_run` die verfügbaren Prüfpunkte. Aus einer Prüfsumme allein lassen sich frühere Komponentenwerte zwischen zwei Prüfpunkten nicht rekonstruieren.
