# AGENTS.md – Richtlinien für Agenten im Projekt Kern

Die Game Engine heißt **Kern**, die Browser-Demo **Kern Playground**.

Verbindliche Grundlage ist [ENGINE-PLAN.md](ENGINE-PLAN.md). Aktueller Arbeitsstand: [HANDOFF.md](HANDOFF.md), Aufgaben: [TASKS.md](TASKS.md).

## Grenzen

- Nur in diesem Projekt (`Projects/gameengine`) arbeiten. Racing, Shooter und Forma (`agent-threejs-os`) nur **lesen**, nie ändern.
- Keine vollständige externe Engine (Bevy o. ä.), keinen nativen Renderer, keine volle Physik-Engine ohne Planänderung.
- Keine Deployments, keine kostenpflichtigen Dienste, keine destruktiven Git-Operationen.
- Keine erfundenen Messwerte. Benchmarks nur mit echter Messung und Angabe der Umgebung in `docs/benchmarks.md`.
- Forma ist die einzige Quelle produktiver statischer 3D-Inhalte. Keine Forma-APIs oder Exportformate erfinden.

## Architekturregeln

- `crates/engine-core` ist plattformunabhängig: keine Browser-APIs, kein `wasm-bindgen`, kein Renderer. Einzige Abhängigkeit: `glam`.
- `crates/engine-wasm` ist eine dünne Übersetzungsschicht. Pro Frame wenige gebündelte Aufrufe (`set_input`, `update`, `sync*`), keine Einzelaufrufe pro Entity, kein JSON im Frame-Loop. Exportpuffer werden wiederverwendet.
- `packages/engine-runtime` (TypeScript) enthält renderer-freie, wiederverwendbare Logik (Bridge-Wrapper, Szenen-Setup, Replay, Benchmarks, Forma-Adapter). Nur „erasable“ TypeScript-Syntax, Importe mit `.ts`-Endung, damit Node die Dateien direkt ausführen kann.
- `examples/web-demo` (Playground) ist nur Darstellung, Eingabe und UI. Keine Simulationslogik in TypeScript – Ausnahme: die bewusst getrennte Referenzsimulation für Vergleiche.
- Simulation ist deterministisch: fester Zeitschritt, keine Zeit-/Zufallsquellen im Core außer dem gesetzten Seed.
- Koordinaten: rechtshändig, Y oben (wie Three.js/glTF). Eingabe `y` = vorwärts = Welt −Z. Lokale Fahrzeug-/Spielerfront = +Z.

## Qualität vor jedem Abschluss

```powershell
cargo fmt --all
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
cargo clippy -p engine-wasm --target wasm32-unknown-unknown -- -D warnings
cd examples/web-demo; npm run build      # wasm-pack + tsc + vite
npm test                                 # Node-Tests (inkl. MCP-Integrationstest und Qualität)
node ../../tools/engine-cli.ts game_validate --rust  # Fahrtests, Replays, Forma-Pakete, cargo test
```

Browserfunktionen im Playground tatsächlich testen (`npm run dev`, http://127.0.0.1:5173). Danach HANDOFF.md, TASKS.md und CHANGELOG.md aktualisieren.

## Projektspezifisches

- Fahrmodell nur gemeinsam ändern: `vehicle.rs` und `vehicle-reference.ts`. Die Fahrtests prüfen die Abweichung.
- Szenenaufbau ausschließlich über `setupRacing`/`formaTrackLayout`, damit Playground, Replays und Werkzeuge denselben Initial-Hash erzeugen.
- Forma-Pakete in `examples/web-demo/worlds/` sind unveränderliche Kopien. Neue Karten in `forma.config.json` mit Welt-ID und Revision eintragen.
- Agenten-Überblick zuerst über `node tools/engine-cli.ts engine_outline` bzw. `engine_diff` statt ganze Dateien zu lesen. Gleiches gibt es als MCP-Server `tools/engine-mcp.ts` (docs/mcp.md).
- Keine Modulzyklen: nach Strukturänderungen `engine_dependencies` laufen lassen (muss `cycles: []` liefern).
- Änderungen an Physik oder Controller: zusätzlich `node --expose-gc tools/quality.ts --quick` (Determinismus, Stabilität, Speicher).
- Inhalte (Controller, Kameras, Animationen) nur über die MCP-/CLI-Schreibwerkzeuge mit `expectedRevision` ändern; Ablage `content/`.
- Das Racing-Projekt ist nur lesend zu verwenden (`tools/racing-compare.ts`).

## Stil

- Rust: Edition 2024, Workspace-Lints, kein `unsafe`. Tests neben dem Code (`#[cfg(test)]`).
- Kleine, klar benannte Module statt Abstraktionsschichten „für später“.
- Dokumentation und UI auf Deutsch, Code und Kommentare auf Englisch.
