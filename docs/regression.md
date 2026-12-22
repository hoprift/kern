# Regressionsaufnahmen der Simulation

Die Aufnahmen zeigen, ob eine Engine-Änderung das Verhalten bestehender Spiele verändert. Jede Aufnahme besteht aus einem festen Ausgangszustand, einer Eingabefolge und Prüfpunkten mit State-Hash und lesbaren Werten.

| Teil | Ort |
|---|---|
| Skripte (`*.fixture`) und Referenzwerte (`*.expected`) | `crates/engine-wasm/regression/` |
| Nativer Lauf in `cargo test` | `crates/engine-wasm/src/regression.rs` |
| WASM-Lauf in `npm test`, `game_validate` und CI | `tools/regression-fixtures.ts`, `packages/engine-runtime/test/regression-fixtures.test.ts` |

Beide Läufe führen dasselbe Skript über die Bridge aus und vergleichen mit derselben Referenz. Die Referenz stammt aus dem WASM-Paket. Der WASM-Lauf verlangt immer Bitgleichheit, auch für alle Hashes.

## Befehle

```powershell
cargo test -p engine-wasm regression -- --nocapture   # nativ, mit gemessener Abweichung
node tools/regression-fixtures.ts                     # WASM, alle Aufnahmen
node tools/regression-fixtures.ts vehicle-engine      # WASM, eine Aufnahme
```

`npm test` prüft das gebaute Paket. Nach Rust-Änderungen zuerst `npm run build:wasm` in `examples/web-demo` ausführen.

## Referenz neu schreiben

Tests schreiben nie Referenzwerte. Nach einer gewollten Änderung:

```powershell
cd examples/web-demo; npm run build:wasm; cd ../..
node tools/regression-fixtures.ts --update vehicle-engine
cargo test -p engine-wasm regression
```

Ohne Namen gilt `--update` für alle Aufnahmen. Der Befehl nennt pro geänderter Aufnahme die erste Abweichung und bricht ab, wenn das WASM-Paket älter als die Rust-Quellen ist. Den Diff der `.expected`-Dateien vor dem Commit prüfen.

## Abdeckung

| Bereich | Aufnahme | Kern-Modul |
|---|---|---|
| Fahrzeugphysik | `vehicle-engine`, `vehicle-road` | `vehicle.rs`, `suspension.rs`, `road.rs` (Apex Rush) |
| Bewegung | `shooter-movement`, `character-movement` | `shooter_motion.rs` (Riptide), `controller.rs` |
| Kollisionen | `collisions`, `collisions-exact` | `physics.rs`, `collision/` |
| Treffer | `hits` | `shot.rs`, `shooter_sight.rs`, `shooter_weapon.rs`, `duel.rs` |
| Projektile | `projectiles` | `race.rs` (Flug), `offline/action.rs` (Treffer) |
| KI | `ai-combat`, `ai-patrol`, `ai-racers` | `engine/game/combat.rs`, `patrol.rs`, `perception.rs`, `race.rs` |
| Vorhersage und Korrektur | `prediction` | `restore_prediction` der Bridge, Paketkopie wie in Riptide |
| Mehrspieler-Stände | `multiplayer`, `network-snapshots` | `round.rs`, `rewind.rs`, `network.ts` |

Nicht in `engine-core` vorhanden:

- **Shooter-Projektile mit Flugzeit.** Die Waffen in Riptide sind Hitscan. Fliegende Projektile gibt es nur für die Items der Rennspiele.
- **Netzwerkformat, Bestätigungen und Anzeige-Korrektur.** `Match` und `Replica` liegen in TypeScript. `network-snapshots` prüft deshalb Paketbytes, Replik und angezeigte Position nur im WASM-Lauf. Nativ prüft `multiplayer` die Simulation dahinter.

Die Komponentenreplikation (`replication.ts`) ist reine TypeScript-Logik und bleibt bei ihren eigenen Tests. NPC-Eskorte, Missionen, Verkehr und Gelenke haben ebenfalls eigene Tests und keine Aufnahme.

## Nativ gegen WASM

Gemessen mit rustc 1.100.1 unter Windows 11 (MSVC), Debian 12 (glibc 2.36, Container) und Ubuntu (glibc 2.39, WSL). Die Abweichung ist auf `max(1, |Referenz|)` bezogen und umfasst alle lesbaren Werte.

| Aufnahme | Windows | Linux glibc | Vorgabe nativ |
|---|---|---|---|
| `ai-combat`, `ai-racers`, `character-movement`, `collisions-exact`, `hits`, `multiplayer`, `shooter-movement` | bitgleich | bitgleich | bitgleich mit Hash |
| `ai-patrol` | Werte gleich, ein Hash weicht ab | bitgleich | 1e-6 |
| `prediction` | bitgleich | 2,1e-7 | 1e-5 |
| `vehicle-engine` | 4,0e-6 | 4,0e-6 | 1e-4 |
| `collisions` | 4,4e-6 | 4,4e-6 | 1e-4 |
| `vehicle-road` | 3,3e-16 | 3,3e-16 | 1e-12 |
| `projectiles` | 1,7e-16 | 1,7e-16 | 1e-12 |

WASM enthält eine eigene Mathematikbibliothek. Native Builds rufen für `sin`, `cos`, `exp`, `pow` und ähnliche Funktionen die Bibliothek der Plattform auf. Das letzte Bit kann sich dort unterscheiden, und die Simulation trägt die Differenz weiter. Grundrechenarten und Wurzeln sind auf allen Zielen gleich. Für Aufnahmen mit Toleranz prüft der native Lauf nur die lesbaren Werte, ein Hash kennt keine Nähe.

Schwellen verstärken letzte Bits. `vehicle-engine` endet deshalb vor dem Tempolimit rückwärts: Am Limit entscheidet das letzte Bit, ob ein Tick noch beschleunigt, das ergab nativ 0,013 m/s Unterschied. In `collisions` fehlt aus demselben Grund die Zahl der Kontaktproben (nativ 179, WASM 180).

Weicht eine bitgleiche Aufnahme nur nativ und nur nach einem Wechsel von Toolchain oder Betriebssystem ab, die Mathematikbibliothek prüfen, bevor eine Toleranz gesetzt wird. Ein neues Rust kann auch die WASM-Referenz verändern.

## Skriptformat

Eine Anweisung pro Zeile, `#` leitet Kommentare ein. Listen stehen ohne Leerzeichen in eckigen Klammern, `$name` ist eine zuvor vergebene ID.

| Anweisung | Wirkung |
|---|---|
| `native exact` / `native tolerance T` | Vorgabe für den nativen Lauf |
| `engine E halb hz` | Engine mit halber Arenagröße (0 = offen) und Tickrate |
| `call E methode …` / `make ID E methode …` | Aufbau über die Bridge, Ablehnung bricht ab |
| `input E x y aktionen`, `inputs E …`, `step E n` | Eingabe setzen, Ticks ausführen |
| `restore ZIEL QUELLE` | bestätigten Stand übernehmen |
| `packet P …`, `zeros P n`, `table T …` | f64-Paket anlegen, Tabellen sind nur lesbar |
| `put P index …`, `copy Z index Q index n` | Paketfelder setzen oder kopieren |
| `run n funktion …` | gemeinsame Spielfunktion n-mal aufrufen |
| `repeat n` … `end` | Block wiederholen, nicht verschachtelt |
| `watch feld quelle …` | Wert an jedem folgenden Prüfpunkt lesen |
| `check name` | Prüfpunkt mit allen Werten und Hashes |

Neue Bridge-Methoden im nativen Lauf in `call` ergänzen. Unbekannte Namen brechen beide Läufe ab.

## Fehlermeldung

```text
vehicle-engine: first divergence at checkpoint 2/6 "slalom", field lateral: expected -2.881834030151367, got -2.8792107105255127, difference 2.623319625854492e-3
    also x: expected 5.00956392288208, got 5.008978843688965, difference -5.850791931152344e-4
```

Diese Meldung stammt aus der Empfindlichkeitsprobe: In einer Kopie des Projekts wurde `grip` in `vehicle.rs` von 9,0 auf 9,01 gesetzt. Nativ schlugen `vehicle-engine`, `collisions` und `prediction` an, in WASM zusätzlich `network-snapshots`. Aufnahmen ohne dieses Fahrzeugmodell blieben grün.
