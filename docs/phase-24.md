# Phase 24 · Übergabe der Forma-Anbindung

Stand 17.12.2026. Getestet mit Forma `0fabfa2` auf dem Exportstand `661fc9b`. Die Ausgabe ist `forma.world.pack` v2 mit `kern.version=1`. Alle sechs separaten CLI-Exporte bestehen `world_verify_export` ohne Warnungen. Je Welt sind beide Verzeichnisinhalte bytegleich. Die zwei zusätzlichen Laufzeitmodule erklären die 11 statt 9 Dateien der Welten ohne Terrain.

**Bestanden** · 140 Rust-Tests einschließlich Doctest, 113 Node-Tests einschließlich MCP über stdio, 39 Validierungen, zwei vollständige Browserläufe mit je elf Fällen, separater Vite-Entwicklungslauf und isolierte SDK-Installation. Vite wich im Entwicklungslauf wegen des belegten Ports 5173 auf einen freien Port aus. Kein Test wurde als übersprungen gewertet. Keine fehlgeschlagenen oder blockierten Pflichtprüfungen im Abschlusslauf. Die Einschränkungen unten betreffen Datenabdeckung und Messumgebung.

## Herkunft

| Welt | Revision | Dateien | Manifest SHA-256 | world.json SHA-256 |
|---|---:|---:|---|---|
| sh-momiji | 4 | 11 | `caf68f63b9583e43f3af227c943177e457fb6bceb089f558f7dbb5733102b361` | `c74a4eff3d286fb7e6c57994a23d8634811c6ba52bcf034d55a02f24f81f99a2` |
| sh-frostwerk | 5 | 11 | `9843d18ed7829ac8984e02063cb93236ff6453d4231229da250b6574aafa7828` | `2d35b04446a8f524dff6374d16a586e3fc78286a30948ed72977a34bfd90490a` |
| mediterranean-valley | 1 | 90 | `1d28febb992dcce69319a2b530ff08a850aa9762452aae05f88b6a61158cef2f` | `90da56f191b807b78be9bbc05abcb5fc4f937f67f588fc71f8f6e9b26956b96c` |

Die vollständigen [Asset-Pins](../examples/web-demo/forma.config.json) umfassen 19, 17 und 8 Bibliotheksrevisionen. Valley enthält zusätzlich die Presets fountain, lamp, pot, stall und bench.

## Weltläufe

| Welt | count / total | Trigger | Marker | Terrain | Navigation | Materialien | Node / Edge / SDK | Replay 60 / 120 Hz |
|---|---|---:|---|---|---|---|---|---|
| Momiji | 135 / 135 | 0 | 2 Spawn, 1 Emitter | entfällt | nur outside, 135 Hindernisse | 5 | bestanden | beide identisch |
| Frostwerk | 104 / 104 | 0 | 2 Spawn, 1 Emitter, 1 Wegpunkt | entfällt | nur outside, 104 Hindernisse | 5 | bestanden | beide identisch |
| Mediterranean Valley | 1915 / 1916 | 0 | 1 Spawn | 513 × 513, 64 Chunks | 48 Räume, 48 Kanten, 72 begehbare Körper, 1843 Hindernisse, drei Straßen | 23 | bestanden | beide identisch |

Alle Läufe mit gleichem Aufbau, Eingabefolge und 600 festen Schritten pro Frequenz. Die Spalten vergleichen jeweils Node und Browser bei gleicher Frequenz. 600 Ticks entsprechen zehn bzw. fünf Sekunden. Kontaktzahlen sind die Ereignisse der Sitzung, nicht die Anzahl einzelner Korrekturen des Kollisionslösers.

| Welt | Initialhash | Endhash 60 Hz | Endhash 120 Hz | Kontakt-Ticks 60 / 120 | Erster Kontakt 60 / 120 |
|---|---|---|---|---|---|
| Momiji | `aac9d3b7fd76ccab` | `f70dbe4adea07201` | `efcc085eecf998a7` | 360 / 304 | 36 / 72 |
| Frostwerk | `b75da883a1c625d2` | `b82656622f714d47` | `c6f7de554b18052f` | 359 / 303 | 37 / 73 |
| Valley | `6dcb34de2e2b8845` | `ab63845d4a723544` | `cd341d9d1ef67b00` | 373 / 332 | 25 / 50 |

Die zweite gleichzeitig geladene Sitzung blieb bei Tick 0 mit unverändertem Hash. Im Playground wurde jede Karte zweimal gewählt. Sichtbare Meshes, Farbpixel, Startposition, Bewegung, Debug-Schalter, gelöste Szenenwurzeln und Browserfehler wurden im Test erfasst. Bildtexturen sind mangels Daten nicht anwendbar. Die GLBs der drei Weltpakete enthalten keine Einträge für Bilder oder Texturen. Gelände-Binärdaten und Materialzuordnungen sind separat geprüft.

## Grenzen und Reproduktion

- Am ersten Spawn von Momiji und Frostwerk liefern beide Modi `unknown`. Die Welten deklarieren keinen begehbaren oder befahrbaren Boden. Am Valley-Spawn über `paving` melden beide Modi `restricted`. Die betreffende Platte hat keine Freigabe. Nachstellen mit [ground.at](sdk.md) an der Spawnposition minus 0,5 m. Ein tatsächlich fahrendes Fahrzeug erhält dadurch keine zusätzliche automatische Wegfreigabe. Für produktive Bot-Routen muss Forma entsprechende Flächen ausweisen.
- Keine der drei Welten enthält Trigger, Ziele oder Checkpoints. Die echten Aufnahmen enthalten entsprechend keine Zonenereignisse. Die vorhandenen Karten wurden nicht ergänzt. Für einen Spielablauf sind bei Bedarf Marker in Forma zu pflegen.
- Das Fahrzeugmodell bleibt planar. Wasser ist kein Festkörper. Portalverbindungen ersetzen keine Prüfung des räumlichen Wegs. Keine allgemeine Offroad-Freigabe. Die detaillierten [Grenzen und Fehlercodes](forma-integration.md) gelten auch im SDK.
- Die aus Formas In-Memory-Exporter erstellte separate Testwelt `kern_probe` enthält eine gescherte Box als Hülle, eine gedrehte Kapsel, eine Lochmaske, eine Straße, einen Punkt-Checkpoint und vier Trigger. Bei 120 Ticks mit Eingabe y = −1 entstehen je vier Ein- und Austritte. Szene neu laden und Replay wiedergeben erzeugt dieselbe Folge. Kontrollierte Materialtests vergleichen fehlende, positive und explizit auf null gesetzte Werte. Tests mit veränderten Bytes arbeiten ausschließlich im Speicher und erneuern die Dateihashes für semantische Fehler.
- Automatisierte Tests starten temporäre Prozesse, keine öffentlichen Server. Edge lief mit SwiftShader. Hardwaremessungen und ein Langzeitnachweis zur Heap-Entwicklung stehen aus. [Messwerte](benchmarks.md)

## Wiederholen

Zuerst die [Voraussetzungen und Paketvorbereitung](forma-integration.md) beachten. Aus dem Kern-Stamm ausführen. Die Weltpakete, SDK-Archive, Testprofile und Rohberichte bleiben außerhalb von Git.

```powershell
node tools/prepare-forma.mjs
cargo fmt --all
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
cargo clippy -p engine-wasm --target wasm32-unknown-unknown -- -D warnings
Set-Location examples/web-demo
npm run build
npm test
npm run test:browser -- --forma-dev
npm run test:browser
npm run test:sdk
node ../../tools/engine-cli.ts game_validate --rust
Set-Location ../..
node tools/engine-cli.ts engine_dependencies
node --expose-gc tools/quality.ts --quick
node tools/forma-bench.mjs
```

Der Browserlauf schreibt `.engine/browser-last.json`, der Entwicklungslauf `.engine/forma-dev.json` und der isolierte Pakettest `.engine/sdk/verified.json`. Die vollständige Integrationsprüfung verwendet ausschließlich Kern. Die Online-Spiele sind keine Testziele.
