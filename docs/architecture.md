# Architektur von Kern

```
┌──────────────────────── examples/web-demo (Playground) ─────────────────────────┐
│ main.ts: Frame-Loop, Szenenwechsel (AbortSignal), Perf-Overlay, Inspector, UI   │
│ scenes/: foundation · stress · racing · forma · sandbox · character · animation │
│ viewport.ts (Three.js + CameraRig) · anim-three.ts · debug-draw · replay-ctrl   │
└──────────────┬─────────────────────────────────────────────────────┬────────────┘
               │ nutzt                                                │ lädt
┌──────────────▼──────────── packages/engine-runtime (TS) ──────┐  ┌──▼─────────────────┐
│ engine-bridge (Views auf WASM-Speicher) · track · collision   │  │ Forma-Paket        │
│ replay · drive-tests · vehicle-reference · bench · stats      │
│ physics · character · camera/ · animation/ (ohne three)       │  │ forma-world.js     │
│ forma/: package (Validierung, Collider-Umwandlung) · loader   │◄─┤ manifest/colliders │
│         (AssetCache, Fehlercodes) · track (Spawn → Layout)    │  │ markers/glb        │
└──────────────┬────────────────────────────────────────────────┘  └────────────────────┘
               │ wasm-bindgen (gebündelt, kein JSON im Frame)
┌──────────────▼──────────── crates/engine-wasm ───────────────────────────────────┐
│ WasmEngine: set_input · update · sync / sync_matrices / sync_statics · *_ptr()   │
│ Entities, Fahrzeuge, Statics, Replay, Telemetrie (Fixpuffer), Inspector (UI)     │
└──────────────┬───────────────────────────────────────────────────────────────────┘
┌──────────────▼──────────── crates/engine-core (nur glam) ────────────────────────┐
│ Engine: Akkumulator, fester Zeitschritt, Interpolation, Recording/Playback        │
│ World (dichtes Vec + Index) · Entity {Transform, Velocity, Player, Vehicle,       │
│ Collider, Body, Character} · vehicle · collision (Statics, Grid, Terrain, Queries)│
│ physics (SAP, Impulse, Warm Start, Ereignisse) · controller (Kapsel, Slide/Step)  │
│ round · replay (RPLY v1–3, Checkpoints) · rng (SplitMix64) · FNV-State-Hash     │
└───────────────────────────────────────────────────────────────────────────────────┘
tools/engine-cli.ts · engine-mcp.ts → engine-ops.ts + engine-ops-ext.ts (Node, WASM)
```

## Simulationsschritt (`Engine::step`)

Bei [mehreren Teilnehmern](multiplayer.md) bündelt die Engine alle Eingaben pro Tick. Die Reihenfolge der Teilnehmer bleibt während der Sitzung konstant. Physik und Ausgabe verwenden weiterhin dieselbe Welt.

Bei aktivierten [Runden](rounds.md) verarbeitet Rust vor der Bewegung Countdown, Neustart und Respawn. Nach der Physik folgen Sperrzonen, Ziele und Zeitlimit. Erst danach berechnet die Engine den Prüfwert. Auch Ticks ohne Bewegung speichern die Eingabe.

1. Eingabe: im Playback aus dem Replay, sonst die aktuelle (`set_input`).
2. `statics.update_index()`: Das Grid wird nur nach Änderungen neu aufgebaut.
3. Für jede Entity:
   - `previous_transform` sichern
   - Spieler-Eingabe anwenden
   - Fahrzeugmodell rechnen
   - Integration
   - Kollisionen gegen die Statics auflösen (`resolve_with`, wiederverwendeter Puffer)
   - Arena-Grenze anwenden
4. `tick += 1`, danach Checkpoints aufzeichnen oder prüfen.

`update(frame_dt)` sammelt die Frame-Zeit und führt höchstens 8 Schritte pro Frame aus. Die Frame-Zeit ist auf 0,25 s gedeckelt, ein darüber hinausgehender Rückstand wird verworfen. `alpha` interpoliert die Darstellung zwischen dem vorigen und dem aktuellen Tick: Position per lerp, Rotation per nlerp.

## Determinismus

- Fester Zeitschritt (1–1000 Hz), keine Zeit- oder Zufallsquellen außer `Rng` mit Seed.
- `state_hash` (FNV-1a) deckt ab: Tick, alle Entities (Transform, Velocity, Player, Fahrzeugzustand und -parameter, Collider) und alle Statics mit ihrer exakten Form.
- Ein Replay speichert die Eingabe pro Tick, den Initial-Hash und Checkpoint-Hashes. Beim Abspielen wird ein abweichender Ausgangszustand abgelehnt (`InitialStateMismatch`), und die erste Divergenz wird mit Tick sowie erwartetem und tatsächlichem Hash gemeldet.
- Grid und Brute Force liefern bitgleiche Ergebnisse (`grid_matches_brute_force`). Der Broad-Phase-Index beeinflusst also keine Replays.
- Gespeicherte [Regressionsaufnahmen](regression.md) vergleichen Simulation und Referenz nativ und in WASM.

## Kollision

- Statisch: Kugeln und um Y gedrehte Boxen. Das entspricht Formas `box` mit `c`, `s` und `yaw`.
- Dynamisch: Kugel oder AABB als Entity-Komponente. Der Modus `planar` gilt für Bodenfahrzeuge: Die Antwort bleibt in der XZ-Ebene, und überhängende Objekte werden ignoriert, weil Kugel und Box in 3D getestet werden.
- Antwort: entlang der Normalen herausschieben, die Normalgeschwindigkeit mit Restitution reflektieren, zwei Durchläufe.
- Abfragen: `query_point`, `query_sphere`, `query_aabb`, `raycast`. Sie laufen per Brute Force und sind für UI und Werkzeuge gedacht.
- Broad Phase: uniformes XZ-Grid ab 64 Statics. Sehr große Objekte (mehr als 256 Zellen) stehen in einer Liste, die immer geprüft wird. Messwerte stehen in docs/benchmarks.md (M6).
- Das Modul ist in sich geschlossen (`collision.rs`) und kann später durch eine Physikbibliothek ersetzt werden. Die Engine-API lautet `add_static`, `remove_static`, `clear_statics`, `statics()`, `last_contacts()` und `Entity::collider`.

## Datenfluss Browser ↔ WASM

Pro Frame finden drei Aufrufe statt: `set_input(x, y, actions)`, `update(dt)`, dann `sync()` (Stride 10: Position, Quaternion, Skalierung) oder `sync_matrices()` (Stride 16, spaltenweise wie `InstancedMesh`). JavaScript liest über `Float32Array`/`Uint32Array`-Views auf `memory.buffer` an `buffer_ptr()`/`ids_ptr()`. Nach einem Speicherwachstum werden die Views neu erzeugt, wenn `byteLength === 0`. Telemetrie und Statics-Export nutzen feste beziehungsweise wiederverwendete Puffer. `entity_info`, `playback_status`, `raycast` und `query_sphere` allokieren und sind nur für UI und Werkzeuge gedacht.

## Koordinaten

Rechtshändig, Y zeigt nach oben (wie Three.js und glTF). Spieler-Eingabe `y = 1` bedeutet Welt −Z. Fahrzeuge mit `yaw = 0` zeigen nach +Z, und `yaw` dreht wie `Object3D.rotation.y`.

## Erweiterungspunkte

- Physikbibliothek: `collision.rs` ersetzen, die Engine-API beibehalten.
- Terrain: Heightfield-Shape oder Höhenabfrage über Formas `world.heightAt`.
- MCP: umgesetzt in `tools/engine-mcp.ts` (stdio, 18 Werkzeuge, docs/mcp.md); neue Operationen kommen in `engine-ops-ext.ts` plus Schema in `TOOLS`.
- Nativ: `engine-core` hat keine Browser-Abhängigkeiten. Ein späterer wgpu-Renderer nutzt denselben Kern.

## Modulgraph (Stand M16, `engine_dependencies`)

- Keine Zyklen. Zwei frühere Zyklen in engine-core wurden in M14 aufgelöst: `hash.rs` (Fnv1a) und `Body` in `components.rs`.
- `camera/` und `animation/` im Runtime-Paket haben keine internen und keine externen Abhängigkeiten. Ein Spiel lädt nur, was es importiert.
- Three.js-Adapter liegen ausschließlich im Playground (`viewport.ts`, `anim-three.ts`). GLTFLoader ist ein eigener Chunk.

## Schritt-Reihenfolge seit Phase 2

Pro Entity:
1. Character-Controller, falls vorhanden; sonst Fahrzeug bzw. Spieler.
2. Schwerkraft, Integration mit CCD-Substeps.
3. Statik-Auflösung.

Danach für alle Körper zusammen:
1. Broad Phase (SAP über X).
2. Narrow Phase mit spekulativen Kontakten.
3. Statik-Stützkontakte.
4. Warm Start.
5. Sequentielle Impulse.
6. Positionskorrektur.
7. Ereignisse.
