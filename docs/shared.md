# Phase 4 · Gemeinsame Module für Browser-Spiele

Kern läuft eigenständig. Die Online-Projekte und die von Forma erzeugten Dateien bleiben unverändert.

## Im Playground testen

In `examples/web-demo` mit `npm run dev` starten. Hinter der angezeigten Adresse kann eine der folgenden Abfragen stehen.

| Szene | Test |
| --- | --- |
| `?scene=racing&run` | Im Bereich „Strecken-Bot“ den Autopiloten einschalten. Gleichzeitige Lenkeingaben werden bis zum Ausschalten ignoriert. |
| `?scene=character&run` | Laufen, springen und landen. Bei Regen ändern sich Schritte und Partikel. |
| `?scene=explore&run` | Am Auto mit E einsteigen. Zum Aussteigen anhalten. Die Patrouille plant bei Hindernissen neu. |
| `?scene=stress&run` | 10.000 Instanzen wählen. Mit dem Mausrad zoomen und die Zähler Nah, Fern und Aus beobachten. |

**Esc** öffnet die Einstellungen und pausiert die Simulation. Beim Schließen gilt der vorherige Spielzustand. Die Einstellungen liegen im jeweiligen Browser unter `kern.playground.v1`. Das Einschalten von Ton gilt nur für die Sitzung. Der Regler für die Uhrzeit steuert den Sonnenstand und die Helligkeit. Die Uhr läuft nicht automatisch weiter.

## Was beide Spiele wiederverwenden können

| Modul | Schnittstelle und Grenzen |
| --- | --- |
| M25 · Kollision | `StaticColliders::raycast` und `overlaps_sphere` nutzen das vorhandene Raster für kurze Anfragen. Ohne gültigen Index oder bei großen Suchflächen greift die vollständige Suche. Terrain wird separat geprüft. |
| M26 · Navigation | `Navigation::sample` erfasst mit einer Abfragefunktion begehbare Flächen. `path` sucht per Breitensuche und akzeptiert dynamische Sperrkreise. Die Valley-Demo plant im lokalen 21×21-Raster um Spieler und Auto herum. Die statische Karte wird beim Laden abgetastet. Bei blockierten Zielen wartet die Figur am nächsten erreichbaren Punkt. |
| M26 · Fahrverhalten | `follow_route` wählt geschwindigkeitsabhängig einen Punkt voraus. `drive_toward` und `walk_toward` liefern Rust-Eingaben. Aktion 32 aktiviert den Kursfolger. Racing-Setup 3 übergibt die Linie einmal per WASM. Versionen 1 und 2 behalten ihren manuellen Aufbau. Die Linie ist auf das Testoval ausgelegt. |
| M27 · Eingabe | `controls.ts` verbindet Tasten und Gamepad mit Aktionen. Linker Stick bewegt, rechter Stick schwenkt die Spielkamera. RT/LT steuern Gas und Bremse, A die Hauptaktion, X Interaktion, LB Rennen, B Ducken. Das erste aktive Gamepad mit Standardbelegung wird verwendet. Tastatur und mittlere/rechte Maustaste sind neu belegbar. Ziehen mit links dreht die Kamera. |
| M28 · Audio | `spatial-audio.ts` benötigt im Browser nur Web Audio und Punktkoordinaten. Drei Mischprofile, sechs synthetische Geräusche, ein laufender Motor und maximal 16 gleichzeitige Einzelstimmen. Aktivierung per Nutzergeste. |
| M29 · Darstellung | `environment.ts` liefert Presets für Licht, Wetter, Audio und Partikel. `Atmosphere` übersetzt sie für Three.js. Regen, Nebel, klares Wetter und Uhrzeit verändern die Darstellung. Reifenhaftung und Replays bleiben davon unabhängig. |
| M30 · Sichtbarkeit | `Visibility.classify` verarbeitet Matrizen und normalisierte Ebenen. `InstanceBatches` zeichnet nahe und ferne Objekte getrennt und erhält die Zuordnung für die Auswahl. Das Beispiel zeigt abgerundete bzw. einfache Würfel. Formas eigene Terrain-LOD bleibt aktiv. |
| M31 · Menü und HUD | `settings` validiert gespeicherte Werte. `GameHud` zeigt Szene, Modus, Eingabegerät und Himmelsrichtung. Spielanzeigen und Leistungsdaten sind getrennt schaltbar. |
| M32 · Werkzeuge | `shared_presets`, `shared_check` und `shared_bench` sind per CLI und MCP verfügbar. Sie ändern weder Spielstände noch Projektdateien. |

Rust-Module liegen in `crates/engine-core/src`, rendererfreie TypeScript-Module in `packages/engine-runtime/src`. Die konkreten Browser- und Three.js-Adapter liegen unter `examples/web-demo/src`.

## Prüfung

```powershell
node tools/engine-cli.ts shared_presets
node tools/engine-cli.ts shared_check
node tools/engine-cli.ts shared_bench
node tools/engine-cli.ts game_validate --rust
```

Der Streckentest verlangt die Fahrt durch alle vier Quadranten, null Kontakte und einen identischen Replay-Endzustand. Der Leistungstest gibt Messwerte statt geräteabhängiger Zeitlimits zurück. Die Regressionstests prüfen zusätzlich die Treffer und die Anzahl der sortierten Instanzen. Siehe [Messungen](benchmarks.md).

Im Browser geprüft wurden die Tastenbelegung nach Neuladen, der Szenenwechsel, die Fahrt mit Bot, der Sprung, der Einstieg in Valley, Nachtlicht, Regen, Nebel, Audioaktivierung und Testklang-Schaltfläche sowie die Sichtbarkeitszähler. Gamepad-Eingaben wurden synthetisch geprüft. Eine Hörprobe und ein Test an einem physischen Controller stehen aus.
