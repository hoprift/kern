# Character Controller (M11)

Kinematischer Controller in Rust (`engine-core::controller`), unabhängig von Kamera, Rendering und Animation. TS-Bindings und Testparcours: `packages/engine-runtime/src/character.ts`. Szene im Playground: „Character-Controller“.

## Modell
- **Position = Füße** (Unterkante der Kapsel). Spawn-Marker und Animations-Root brauchen keinen Versatz.
- **Kapsel:** Radius `radius`, Höhe `height` bzw. `crouch_height`. Getestet wird sie als Säule aus Kugeln (Abstand ≤ Radius) gegen alle Statics und das Terrain (`StaticColliders::gather`). Dynamische Körper sind keine Hindernisse.
- **Eingabe:** `InputState` in Weltkoordinaten (x = +X, y = −Z) plus `ACTION_JUMP` (Bit 1), `ACTION_RUN` (2) und `ACTION_CROUCH` (3). Kamerarelative Steuerung rechnet das Spiel vorher um (`cameraRelativeInput`).
- **Ablauf pro Tick:**
  1. Ducken bzw. Aufstehen; Aufstehen nur mit Kopffreiheit.
  2. Horizontale Beschleunigung: Boden `ground_accel`/`ground_decel`, Luft `air_accel`.
  3. Sprung: flankengetriggert, mit Puffer und Coyote Time.
  4. Schwerkraft.
  5. Horizontales Move-and-slide in Teilschritten ≤ r/2. Was eine Wand wegnimmt, wird nicht erneut versucht (Wall Sliding).
  6. Ist der Weg am Boden blockiert: **Step-up**. Anheben um `step_height`, Bewegung wiederholen, nach unten auf begehbaren Boden setzen, übernehmen bei mehr Fortschritt.
  7. Vertikale Bewegung.
  8. Bodenprüfung mit **Snapping** (`ground_snap`), damit der Controller auf Treppen abwärts und Hängen bleibt.
  9. Blickrichtung dreht zur Bewegung (`turn_rate`).
  10. Unter `kill_y`: Respawn.
- **Hanglimit:** Flächen mit einem Normalen-Winkel ≤ `max_slope_deg` sind Boden. Sie schieben nur senkrecht nach oben, deshalb gibt es kein Abrutschen im Stand. Steilere Flächen wirken wie Wände.
- **Determinismus:** Zustand und Config gehen in den State-Hash ein (Tag `0xC4A2`), feste Reihenfolge, keine Zufälle. Replays laufen über den normalen Input-Stream.

## Konfiguration (`CharacterConfig`, Array-Reihenfolge = `character_param_names()`)

| Parameter | Standard | Parameter | Standard |
|---|---|---|---|
| radius | 0,35 m | jump_speed | 6 m/s (≈ 0,9 m Sprunghöhe) |
| height / crouch_height | 1,8 / 1,1 m | gravity | 20 m/s² |
| walk / run / crouch_speed | 4 / 7 / 2 m/s | step_height | 0,35 m |
| ground_accel / ground_decel | 40 / 50 m/s² | max_slope_deg | 45° |
| air_accel | 10 m/s² | ground_snap | 0,3 m |
| turn_rate | 12 /s | coyote_time / jump_buffer | 0,1 / 0,12 s |
| kill_y | −50 m | | |

Ungültige Werte (z. B. crouch_height > height, Radius ≤ 0, Hang ≥ 90°) werden abgelehnt: `spawn_character` gibt 0 zurück und setzt `last_error = CHARACTER_INVALID`; `set_character_config` gibt `false` zurück.

## API
- **Rust:** `Engine::spawn_character(pos, yaw, cfg)`, `respawn_character(id)`, `Entity.character`.
- **WASM:** `spawn_character`, `set_character_config`, `character_config`, `character_state`, `set_character_spawn`, `respawn_character`, `character_param_names()`.
  - `character_state` liefert `[vx, vy, vz, nx, ny, nz, yaw, air_time, height, flags]`.
  - Flags: 1 = Boden, 2 = geduckt, 4 = Stufe genommen, 8 = gesprungen, 16 = gelandet. Diese Werte nutzt die Animation (M13).
- `entity_info` Flag 32 = Character.

## Tests
- **Rust (8):** Landen/Gehen/Rennen/Bremsen mit exakten Raten; Sprunghöhe ≈ 0,9 m, Puffer, Coyote Time, kein Doppelsprung; Treppe 0,2 m genommen, 0,5-m-Wand blockiert; Rampe 30° ohne Kontaktverlust hoch und runter, kein Rutschen im Stand, 60° nicht begehbar; Wall Sliding mit 4/√2 m/s; Ducken unter 1,4-m-Decke, Aufstehen erst draußen; Kill-Plane, Respawn, Sinus-Terrain (Füße nie unter der Oberfläche); Determinismus und Config-Validierung.
- **WASM (1):** Spawn, Config, State-Flags, Respawn.
- **Node (4) auf dem Parcours:** Treppen 0,15/0,25 m genommen, 0,5 m nicht; Rampen 20°/35° begehbar, 50° nicht; Tunnel nur geduckt; Sprung über eine 1,5-m-Lücke; 240 Ticks Terrain-Lauf; doppelter Lauf mit gleichem Hash; kamerarelative Eingabe.

## Leistung (gemessen)
- Browser (Chromium, Pane): ein Character auf dem Parcours mit 35 Statics und Terrain braucht 0,004–0,009 ms pro Tick (`performance.now`, 125 Ticks Treppe).
- Mehrere Characters sind in M16 vermessen (siehe benchmarks.md).

## Grenzen
- An Stufenkanten meldet `ground_normal` die Kantennormale. Die UI zeigt dort z. B. „Hang 24°“, obwohl die Stufe flach ist. Für Animation oder Fußstellung lieber mehrere Bodenproben nehmen.
- Keine Interaktion mit dynamischen Körpern (kein Schieben, nicht auf ihnen stehen) und keine bewegten Plattformen.
- Die Kapsel aus Kugeln ist zwischen den Kugeln minimal schmaler; bei Radius 0,35 und Abstand ≤ r beträgt die Abweichung maximal ≈ 4,7 cm an dünnen horizontalen Kanten.
