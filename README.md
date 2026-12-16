# ![Kern – Game Engine für den Browser](docs/images/kern.svg)

[Schnellstart](#schnellstart) · [Playground](#playground) · [Architektur](#architektur) · [CLI und MCP](#cli-und-mcp) · [Gemeinsame Module](docs/shared.md) · [Changelog](CHANGELOG.md)

**Kern** ist eine Game Engine für Browserspiele. Rust simuliert Bewegung, Fahrzeuge und Kollisionen in festen Zeitschritten. WebAssembly bringt die Simulation in den Browser, Three.js zeichnet die Szene und Forma liefert die statischen 3D-Welten.

Im **Kern Playground** startest du neben dem roten Auto auf dem Dorfplatz. Steig ein, wechsle die Kamera oder halte die Simulation mitten im Sprung an. Mit einem Einzelschritt siehst du, was im nächsten Tick passiert.

[![Kern Playground im Valley mit Spielfigur, rotem Auto, Dorfbrunnen und geöffnetem Inspektor](docs/images/playground.jpg)](docs/images/playground.jpg)

## Lokales SDK

Mit `npm run test:sdk` im Ordner `examples/web-demo` baust du das [Kern-Paket](docs/sdk.md) und prüfst es in einem isolierten Testprojekt. Der Test vergleicht Node und einen Chromium-Browser. Details im [Prüfablauf](docs/integration.md#paketprüfung-vor-der-spielintegration).

## Forma-Welten für Phase 24

Für den vollständigen Kartensatz und die Tests vor dem Build im Projektstamm `node tools/prepare-forma.mjs` ausführen. Der Befehl benötigt Forma im benachbarten Verzeichnis `agent-threejs-os` mit installierten Abhängigkeiten und den gepinnten Welt- und Asset-Revisionen. Er erzeugt die drei Profilkopien und eine isolierte Testwelt in Kern. [Anleitung und Prüfbericht](docs/phase-24.md)

## Schnellstart

Du brauchst Rust Stable mit Edition 2024, Node.js ab 22.18 und npm. Führe diese Befehle im Projektstamm aus. Die ersten beiden richten das WebAssembly-Ziel und das Build-Werkzeug einmalig ein.

```powershell
rustup target add wasm32-unknown-unknown
cargo install wasm-pack --locked
cd examples/web-demo
npm ci
npm run dev
```

Öffne [Valley · Erkundung](http://127.0.0.1:5173/?scene=explore&run). Falls Vite einen anderen Port anzeigt, hänge `/?scene=explore&run` an die ausgegebene Adresse an.

1. Drücke **E**, sobald „Einsteigen“ erscheint. Die Kamera springt hinter das Auto.
2. Gib mit **W** Gas und lenke mit **A** und **D**. Mit **V** wechselst du die [Kamera](docs/cameras.md).
3. Bremse mit **S** bis zum Stillstand und steige mit **E** aus.
4. Laufe mit **Umschalt + W** zum Brunnen. Springe mit der **Leertaste**, pausiere mit **P** und gehe mit **N** tickweise weiter.

Mit **P** läuft die Simulation wieder. **R** setzt die Szene zurück. Alle Tasten und die Grenzen des Prototyps findest du im [Valley-Leitfaden](docs/exploration.md).

## Zwei kleine Spiele mit derselben API

Für zwei bis vier Browserfenster wähle **Lokaler Server** in [Sprint](http://127.0.0.1:5173/sprint.html?net) oder [Parcours](http://127.0.0.1:5173/parcours.html?net). Wähle vor dem Erstellen 60 oder 120 Hz und unabhängig davon 10, 20, 30 oder 60 Spielstände pro Sekunde. Tritt in weiteren Fenstern mit dem Code bei. Sobald alle **Bereit** gewählt haben, startet die Raumleitung. Nach der Runde führt **Revanche** zurück in denselben Raum. Während der Runde zeigt Kern die Verbindungsqualität und Serverlast pro Raum an. [Netzwerkmodus und Tests](docs/network.md)

Für einen eigenständigen lokalen Spielserver in `examples/web-demo` erst `npm run build` und dann `npm run server` ausführen. [Sprint](http://127.0.0.1:5190/sprint.html?net) und [Parcours](http://127.0.0.1:5190/parcours.html?net) laufen dann ohne Vite auf Port 5190. Nach einem Neuladen im selben Tab stellt Kern den Platz wieder her, solange der Raum und der Sitzungszugang bestehen.

Im Netzwerkmodus wählst du unter **Profil / Konto** zwischen einem gemeinsamen Profil und einem lokalen Konto mit Passwort. Gastspiel bleibt möglich. **Schnellspiel** bringt Spieler mit gleichem Modus und gleichen Frequenzen zusammen. Alternativ kannst du einen privaten Raum erstellen oder mit einem Raumcode zusehen. Unter **Verlauf** findest du Ergebnisse und Aufnahmen. [Profile, Konten und Replays](docs/profiles.md)

Der eigenständige Server speichert Räume automatisch in SQLite unter `.engine/rooms-5190.sqlite`. Nach einem Neustart am selben Port verbinden sich offene Tabs erneut. Alle bestätigen **Bereit**, dann wählt die Raumleitung **Runde fortsetzen**. Bei einem Absturz kann ungefähr die letzte Spielsekunde fehlen. Die Vite-Server halten Räume nur im Speicher. [Sicherung und Wiederherstellung](docs/network.md)

Starte [Sprint](http://127.0.0.1:5173/sprint.html) oder [Parcours](http://127.0.0.1:5173/parcours.html) bei laufendem Entwicklungsserver. Standardmäßig spielen drei Bots mit. Wähle **Zu zweit** für [lokale Duelle](docs/multiplayer.md) mit WASD und Pfeiltasten oder **Solo** für einen Einzellauf. Mit W startest du den Countdown. Passiere vier Tore in 30 Sekunden und spiele die Runde anschließend ab oder exportiere sie. F setzt dich zurück, R startet neu. [Rundenregeln und Forma-Marker](docs/rounds.md) [Einbindung und Browser-Tests](docs/integration.md)

## Playground

| [Physik-Sandbox](http://127.0.0.1:5173/?scene=sandbox&run) | [Character-Controller](http://127.0.0.1:5173/?scene=character&run) |
| --- | --- |
| [![Rotes Auto zwischen blauen Kugeln und gelben Kisten in der Arena](docs/images/sandbox.jpg)](docs/images/sandbox.jpg) | [![Spielfigur vor Treppen und drei unterschiedlich steilen Rampen](docs/images/parcours.jpg)](docs/images/parcours.jpg) |
| Fahre durch die Kisten und beobachte im Einzelschritt, wie die Kugeln abprallen. [Physik](docs/physics.md) | Laufe die Rampen von links nach rechts ab. Welche Steigung schafft die Figur noch? [Controller](docs/controllers.md) |

Wähle oben links eine weitere Szene. Die Direktlinks funktionieren bei laufendem Entwicklungsserver auf Port 5173.

| Szene | Ausprobieren |
| --- | --- |
| [Racing](http://127.0.0.1:5173/?scene=racing&run) | Ziehe in der Kurve mit der Leertaste die Handbremse. Vergleiche die Fahrt mit dem [Touring-Profil](docs/racing-compatibility.md). |
| [Forma-Welt](http://127.0.0.1:5173/?scene=forma&run) | Schalte **Collider** ein und vergleiche die sichtbaren Objekte mit ihren Kollisionsformen. [Forma-Integration](docs/forma-integration.md) |
| [Animation](http://127.0.0.1:5173/?scene=animation&run) | Beobachte, wie die Figur zwischen [Animationen](docs/animations.md) wechselt. |
| [Foundation](http://127.0.0.1:5173/?scene=foundation&run) | Klicke einen Würfel an und verfolge seine Position im Inspektor. |
| [Entity-Stresstest](http://127.0.0.1:5173/?scene=stress&run) | Vergleiche die Zeiten für Simulation, WASM-Transfer und Darstellung. [Benchmarks](docs/benchmarks.md) |

## Architektur

Der Browser und die Kommandozeile nutzen denselben Rust-Kern. Mit demselben Startzustand, Seed und denselben Eingaben pro Tick lässt sich eine Fahrt wiederholen und über den Zustandshash prüfen.

| Modul | Aufgabe |
| --- | --- |
| [engine-core](crates/engine-core) | Simuliert Fahrzeuge, Figuren, Starrkörper und Terrain. Die einzige Abhängigkeit ist `glam`. |
| [engine-wasm](crates/engine-wasm) | Bündelt Aufrufe und stellt wiederverwendbare Exportpuffer als Typed Arrays bereit. |
| [engine-runtime](packages/engine-runtime) | Verbindet Szenenaufbau, Forma-Pakete, Replays und Tests in TypeScript. Läuft ohne Renderer in Node.js und im Browser. |
| [Kern Playground](examples/web-demo) | Übernimmt Eingabe, Three.js-Darstellung, Inspektor und Bedienelemente. |
| [Werkzeuge](tools) | Stellen CLI, MCP-Server, Qualitätsprüfungen und den Vergleich mit Racing bereit. |

[Architektur im Detail](docs/architecture.md) · [Entwicklungsplan](ENGINE-PLAN.md) · [Arbeitsstand](HANDOFF.md) · [Aufgaben](TASKS.md) · [Agentenregeln](AGENTS.md)

## CLI und MCP

Öffne nach dem ersten WASM-Build ein zweites Terminal im Projektstamm. Die CLI kann eine Slalomfahrt ohne Browser simulieren und als Replay speichern.

```powershell
node tools/engine-cli.ts replay_run --script slalom --save slalom.rply
```

Über den [MCP-Server](docs/mcp.md) kannst du mit `explore_check` den Fahrzeugwechsel im Valley prüfen. Der Test versucht unter anderem, während der Fahrt auszusteigen. Erst nach dem Bremsen darf die Figur wieder zu Fuß weitergehen.

<details>
<summary>Weitere CLI-Befehle und MCP-Server</summary>

```powershell
node tools/engine-cli.ts list
node tools/engine-cli.ts engine_status
node tools/engine-cli.ts engine_outline --module engine-core --detail --max 30
node tools/engine-cli.ts engine_diff --save          # Baseline in .engine/
node tools/engine-cli.ts game_validate --rust        # inkl. cargo test
node tools/engine-cli.ts benchmark_run --suite collision
node tools/engine-cli.ts game_preview --scene course   # PNG-Kontaktbogen in .engine/previews/
node tools/engine-mcp.ts                             # MCP-Server (stdio), siehe docs/mcp.md
```

Alle Operationen geben ein JSON-Objekt `{op, version, ok, ms, …}` aus. Listen haben die Form `{items, more}` und lassen sich mit `--max` begrenzen. `--detail` liefert die Einzelheiten. Der Exitcode ist 0 bei `ok`, 1 bei einem Fehler und 2 bei einem Bedienfehler.

[Einrichtung und Beispiele für MCP](docs/mcp.md)

</details>

## Prüfen

Starte im Projektstamm mit den Rust-Tests und wechsle anschließend in die Web-Demo.

```powershell
cargo fmt --all; cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
cargo clippy -p engine-wasm --target wasm32-unknown-unknown -- -D warnings
cd examples/web-demo
npm run build      # wasm-pack + tsc + vite build (dist/ inkl. forma-packs/)
npm test           # Node-Tests: Forma, Kollision, Replays, CLI, Physik, Character, Kamera, Animation, MCP, Qualität
node --expose-gc ../../tools/quality.ts      # Langläufe (100k Ticks), Szenenwechsel, Fehleingaben
node ../../tools/racing-compare.ts           # Racing-Vergleich (liest das Racing-Projekt nur)
node ../../tools/engine-cli.ts game_validate --rust   # game_validate: Fahrtests, Replay-Determinismus, Forma-Pakete
```
