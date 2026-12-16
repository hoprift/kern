# Forma-Integration

Forma (`agent-threejs-os`) ist die **einzige Quelle** für produktive statische Inhalte: Geometrie, Props, Collider, Marker und Licht. Die Engine verändert Forma nicht und erfindet weder APIs noch Exportformate. Sie konsumiert die Weltpakete (`forma.world.pack`), die Forma ohnehin exportiert, und nutzt dazu Formas eigenen Loader `loadWorld` aus `forma-world.js`, der in jedem Paket mitgeliefert wird.

## Phase 24 · Vorbereitung

Aus dem Kern-Stamm `node tools/prepare-forma.mjs` ausführen. Voraussetzung ist das benachbarte Forma mit installierten Abhängigkeiten, Bibliothek und Welten wie bei `661fc9b`. Bei der Prüfung auf `0fabfa2` kam nur der Auftrag hinzu. Das Skript ruft Formas CLI ohne TSX-Cache auf, prüft die Quellwelten, exportiert je zweimal mit `kern:true, reproducible:true, runtime:true`, ruft für jeden Ordner `world_verify_export` auf und vergleicht alle Dateihashes. Es akzeptiert vorhandene Zielordner nur bei identischem Inhalt. Temporäre Exporte und Prüfprotokolle liegen in `.engine/forma-*`. Eine isolierte Welt entsteht zusätzlich über Formas In-Memory-Exporter. Keine produktive Bibliothek wird beschrieben.

Die unveränderten alten Kopien sind Momiji r4 (Pack v2) und Valley r1 (Pack v1), beide ohne Kern-Profil. Die neuen Kopien unter `examples/web-demo/worlds/kern-*` sind lokal generiert. [Konfiguration](../examples/web-demo/forma.config.json) enthält Manifest- und Quellhash sowie alle aufgelösten Asset-Revisionen. Die Paketdateien selbst bleiben außerhalb von Git.

## Analyse (nur lesend)

Für die Analyse wurde `agent-threejs-os` nur gelesen. Relevant für die Engine:

| Teil | Quelle in Forma | Verwendung in der Engine |
|---|---|---|
| Paket-Manifest | `manifest.json`: `format`, `version` (1/2), `world {id, revision}`, `files`, `hashes` (SHA-256, v2), `dependencies.assets[] {id, revision, key}`, `colliders.count` | Validierung: Format, Version, Welt-ID und -Revision, Asset-Revisionen, Dateiliste, Collider-Anzahl |
| Loader | `forma-world.js`: `loadWorld(scene, base, {verify, fetch, environment, lights, shadows, streaming, …})` | Wird unverändert importiert und mit `verify: true` und dem Engine-`fetch` (Cache) aufgerufen |
| Collider | `colliders.json` bzw. `world.colliders`: `box` (`c` = Mitte, `s` = volle Größe, `yaw`, `tilt`), `cylinder`, `convex` (`points`), `heightfield`, `trimesh`, `trigger` | Umwandlung in statische Engine-Collider (siehe unten) |
| Marker | `markers.json` bzw. `world.markers`: `id`, `kind`, `position`, `yaw`, `tags`, `data` | Spawn-Pose des Fahrzeugs; Debug-Gizmos |
| Spawn | `world.spawn(kind)` → `{position, yaw}` | Gleiche Logik (`markerPose`) ohne Renderer, damit auch Node-Tools sie nutzen können |

## Ablauf

```
forma.config.json ──► loadFormaWorld(scene, base, {loadWorld, expect, verify:true, cache})
                         │
                         ├─ inspectFormaPackage: manifest + alle Dateien vorhanden?
                         │    validateWorldPackage(expect)  → Fehlercodes
                         ├─ Forma loadWorld(...)          → world (root, colliders, markers, spawn, dispose)
                         └─ convertColliders(world.colliders)
                                   │
formaTrackLayout(conversion, markers) ──► setupRacing(engine, layout)
                                            ├─ add_static_boxes / add_static_sphere (Rust)
                                            └─ spawn_vehicle(Spawn-Marker) + planarer Kugel-Collider
```

- **Versionierte Pakete:** `examples/web-demo/forma.config.json` legt für jede Karte die Welt-ID und die erwartete Revision fest. Weicht die Revision ab, meldet die Validierung `WORLD_REVISION_MISMATCH` und das Paket wird nicht geladen.
- **Asset-Revisionen:** `expect.assets` prüft gepinnte Asset-Revisionen. Fehlende Pins sind Warnungen, falsche Revisionen sind Fehler.
- **Integrität:** `verify: true` lässt Forma jede Datei gegen `manifest.hashes` prüfen. Bei einer Abweichung entsteht `HASH_MISMATCH`.
- **Fehlende Assets:** Fehlt eine Datei aus `manifest.files`, wird mit `FILE_MISSING` und der Dateiliste abgebrochen, bevor Geometrie geladen wird. Es gibt also keine halb geladenen Welten. Der Playground zeigt den Fehler im Seitenpanel an.
- **Asset-Cache:** `AssetCache` dedupliziert Fetches. Manifest und JSON werden für Validierung und Forma-Loader nur einmal geladen. Ein Szenenwechsel lädt nichts neu, `THREE.Cache` ist aktiv.
- **Fehlercodes:** `MANIFEST_MISSING`, `FILE_MISSING`, `VALIDATION_FAILED`, `HASH_MISMATCH`, `LOAD_FAILED`, dazu die Validierungs-Issues `PACK_*`, `WORLD_*`, `ASSET_*`, `COLLIDER_*` und `MARKER_*`.

## Collider-Umwandlung (seit M9 exakt)

Konventionen laut `colliders.json` und Formas `kit.ts`/`export.ts`, nur lesend geprüft: `c` ist das Zentrum, `s` die volle Größe (bei `sphere` der Radius). `yaw` dreht um +Y, `tilt` um die lokale X-Achse *vor* dem Yaw, also `Euler(tilt, yaw, 0, "YXZ")` = Ry(yaw)·Rx(tilt). Ein optionales `q` [x,y,z,w] ersetzt beide Winkel. Die Punkte von `convex` liegen in Weltkoordinaten. Alle Angaben in Metern, Y zeigt nach oben.

| Forma | Engine (`StaticShape`) | Genauigkeit |
|---|---|---|
| `box` ohne `tilt`/`q` | `Box {center, half = s/2, yaw}` | exakt (Phase-1-Form, Hash unverändert) |
| `box` mit `tilt` oder `q` | `OrientedBox {center, half, rotation}` | exakt |
| `cylinder` (auch Kegel aus Forma) | `Cylinder {radius = s.x/2, half_height = s.y/2, rotation}` | exakt; bei s.x ≠ s.z wird der größere Radius genommen und gemeldet |
| `sphere` | `Sphere {radius = s[0]}` | exakt |
| `convex` | `Convex(ConvexHull)` aus den Punkten (max. 64) | exakt |
| `heightfield` | `Heightfield` (Terrain, eins pro Welt) | exakt, dieselbe Dreiecksteilung wie `TerrainData.heightAt` |
| `trimesh` | abgelehnt, `COLLIDER_UNSUPPORTED` | in Forma-Exporten bisher nicht vorhanden |
| `trigger: true` | nicht solide, als Trigger-Liste gemeldet | – |

**Ungültige Collider** werden mit einem stabilen Code gemeldet statt still verworfen. TS-seitig landen sie in `conversion.skipped`, Rust-seitig gibt `add_static_*` den Wert `0` zurück und `last_error` liefert den Code. Die Codes sind `COLLIDER_NON_FINITE`, `COLLIDER_INVALID_SIZE`, `COLLIDER_DEGENERATE` (z. B. koplanare Punkte), `COLLIDER_TOO_MANY_POINTS`, `COLLIDER_SIZE_MISMATCH`, `COLLIDER_UNSUPPORTED` und `TERRAIN_DUPLICATE`. Die Forma-Szene zeigt sie im Panel an, `game_validate` zählt sie.

**Terrain:**
- Quelle ist Forma: Im Browser kommt `world.terrain` (`TerrainData`) aus `loadWorld`, es entsteht keine eigene Liste. In Node liest `loadTerrainHeights()` dieselben Dateien wie Formas `loadTerrain`, also die im Collider genannte `heights.bin` (Float32 LE, `nx·nz`) und optional `holes.bin`.
- Höhe, Normale und Löcher folgen exakt der Forma-Mathematik: Zelle (i, j), Diagonale (i,j)–(i+1,j+1), am Rand geklemmt.
- Fahrzeuge (planare Collider) fahren auf der Oberfläche: Der Ursprung liegt 0,5 m über `height_at`. Andere Collider kollidieren in 3D mit dem Terrain. Über Löchern und außerhalb des Rasters gibt es kein Terrain.
- Raycasts treffen das Terrain exakt, als Schnitt mit den Dreiecken. Treffer haben die ID `0xFFFFFFFF`. Ein Ursprung unter der Oberfläche liefert Distanz 0. Forma selbst liefert in diesem Fall `null`.

**Fahrzeug-Band (Racing-Setup 2):** Planare Fahrzeuge ignorieren seit M9 Hindernisse, die höchstens 0,3 m über den Rädern enden (Bodenplatten, Bordsteine), und solche, die erst ab 2 m beginnen (Brücken). In valley hat eine 8-cm-Bodenplatte das Fahrzeug vorher festgehalten. Diese Regel ist als `ReplayMeta.setup = 2` versioniert. Replays ohne `setup` werden mit dem Phase-1-Verhalten nachgebaut und bleiben gültig.

## Getestet mit echten Daten

- **momiji r4** (`examples/web-demo/worlds/sh-momiji-r4/`): eine unveränderte Kopie des Forma-Bridge-Backups `riptide-shooter/momiji/backups/…-r4`. Alle 10 Dateien bestehen die Hash-Prüfung. Das Paket enthält 135 Box-Collider sowie die Marker `spawn` ×2 und `emitter`. Im Browser lädt es mit Verifikation, Wandkontakt und bitgleichem Replay. In Node prüft `collision.test.ts`: Die Wand stoppt das Fahrzeug, das Replay ist bitgleich, fehlt das Paket, wird das Replay abgelehnt, und eine veränderte Welt erkennt der Initial-Hash.
- **mediterranean-valley r1** (`examples/web-demo/worlds/mediterranean-valley-r1/`): eine unveränderte Kopie von `agent-threejs-os/output/world-mediterranean-valley-r1-…`. Die SHA-256-Werte aller 89 Dateien wurden gegen das Original verglichen. Das Paket ist Version 1 ohne Hashes, etwa 30 MB groß. `valley.test.ts` prüft:
  - Alle 1915 Collider werden exakt umgewandelt (1885 `box`, 12 `obb`, 18 `convex`) und von der Engine angenommen. Das Terrain hat 513×513 Punkte.
  - Höhe und Normale der Engine stimmen an 5000 Zufallspunkten mit Formas eigenem `TerrainData.heightAt`/`normalAt` überein (Abweichung < 1e-4, f32 gegen f64).
  - Raycasts stimmen in 300 Fällen mit `TerrainData.raycast` auf weniger als 1 cm überein. Formas Raycast tastet in halben Zellen ab und verfeinert per Bisektion.
  - Eine Kugel dringt nicht in den Hang ein.
  - Das Fahrzeug folgt der Oberfläche (Fehler < 1e-4), das Replay ist bitgleich.
  - Im Browser: 1915/1915 Statics, Fahrt über 600 Ticks mit einem Höhenfehler von maximal 6e-8, 240 FPS (vsync), Simulation 0,005 ms pro Frame.

## Dev-Server und Build

Vite transformiert `.js`-Dateien unterhalb seines Wurzelverzeichnisses, zum Beispiel bare `three`-Imports. Dadurch stimmte `forma-terrain.js` nicht mehr mit `manifest.hashes` überein, und Formas Verifikation hat das zu Recht gemeldet. Lösung in `vite.config.ts`, Plugin `forma-packs`:

- Rohdateien werden byte-genau unter `/forma-packs/<paket>/` ausgeliefert, im Dev-Server per Middleware und im Build als Kopie nach `dist/forma-packs/`.
- `forma-world.js` wird zusätzlich per `import.meta.glob('../../worlds/*/forma-world.js')` als Modul gebündelt und teilt sich so die `three`-Instanz der App.

## Profil 1 ab Phase 24

Die Angaben weiter oben zu M5 und M9 dokumentieren die Altwelten. Für die neu gepinnten Profile gelten zusätzlich die folgenden Regeln.

1. `inspectFormaPackage` prüft vor der Geometrie die Manifestbytes gegen den externen Pin. Die Prüfung umfasst V2-Dateihashes, Identität, Profil, Versionen, sichere Pfade, Maße, Verweise, Marker, Straßen, Paletten, globale Raster, Chunkgrößen und optionale Löcher. Der CLI- und Browser-Lader prüfen zusätzlich mit Formas Laufzeit. Pack v1 ohne Hashes bleibt für das alte Valley verfügbar. Bei regulärem v2 enthält `count` die Heightfields. In Profil 1 zählt `count` auch Trigger, aber keine Heightfields. `total` umfasst alles.
2. `PackError` meldet `code`, `file` und ggf. `id`. Beispiele sind `MANIFEST_HASH`, `PIN_MISMATCH`, `HASH_MISMATCH`, `PROFILE_VERSION`, `TERRAIN_PATCH`, `PACK_PATH`, `ID_DUPLICATE`, `NAV_REFERENCE`, `COLLIDER_INVALID`, `SIZE_MISMATCH`, `HEIGHT_INVALID`, `PALETTE_INDEX` und `SURFACE_REFERENCE`. Fehlende optionale Rollen und Navigationsflächen sind Warnungen (`ROLE_ABSENT`, `NAV_NO_GROUND`). Elliptische Zylinder werden mit dem größeren Durchmesser gemeldet. Abgelehnte Körper verhindern einen unvollständigen Aufbau.
3. Das Profil verwendet Setup 4 und den Schlüssel `id@revision#manifestHash`, gegebenenfalls mit `:spawn=markerId`. Frühere Setups und Schlüssel bleiben lesbar. Die ABI 1 wurde additiv erweitert. JavaScript und WASM gemeinsam neu bauen. Statische Kapseln nutzen `s[0]` als Radius und `s[1]/2-radius` als halbe Segmentlänge. Die Achse ist lokal Y. Punkt-, Strahl- und Kugelkontakt sind analytisch. Dynamische Boxen gegen Rundkörper und Hüllen verwenden weiterhin die bestehende Kugelnäherung. Das Profil nutzt genau ein globales Heightfield. `terrain_hole` prüft die Maske getrennt von der Höheninterpolation.
4. Trigger behalten die Form und erscheinen nie als feste Körper. Kern verfolgt den Ursprung des Akteurs und das Segment zwischen den Ticks. Die Grenze zählt als innen. Bei vollständiger Durchquerung folgen Eintritt und Austritt im selben Tick in Exportreihenfolge. Pro Sitzung gelten höchstens 256 Beobachter und 8192 ausstehende Ereignisse vor der Überlaufmeldung. Eine Punktmarke bleibt ohne explizite Größe ein Punkt. Ziel- und Triggerboxen ohne Größe messen zwei Meter je Achse. Die Standardauswahl ist der erste Spawn. Eine unbekannte explizite ID führt zu `SPAWN_UNKNOWN`. Ohne Spawn verwendet der allgemeine Layout-Helfer den bestehenden Ursprung, der Playground und game_validate verlangen einen Spawn.
5. Die Wegsuche prüft lokale Rasterpunkte und Kantenmitten mit dem Rust-Modul Navigation. Rasterabstand 1 m, maximal 0,45 m Höhenwechsel pro Kante. Die Navigation nutzt das nach Formas Steigungsgrenze vorberechnete Raster. Hindernisse werden konservativ anhand ihrer räumlichen Hüllbox geprüft. Raumrechtecke berücksichtigen Aussparungen. Portale, Treppen und Außenknoten beschreiben Verbindungen, keine garantierte Durchfahrt. Brücken ohne tragenden Collider, Wasser und unbekannte Fahrflächen werden nicht als freie Strecke freigegeben. Die Abfragen sind kein vollständiges Navmesh. Für kleine Durchgänge, stark geneigtes Gelände und mehrstöckige Räume ist eine Prüfung im Spiel nötig.
6. Für das Fahrzeug zählt zuerst die höchste feste Auflage im vertikalen Kontaktband von ±0,31 m am Fußpunkt. Bei Terrain ohne Loch gilt danach die erste passende Straße in Exportreihenfolge, sonst der dominante Geländeslot. Reibung multipliziert den Seitengrip. Rollwiderstand mal 9,81 ersetzt die bisherige Verzögerung in m/s². Fehlende Werte behalten je Parameter den Fahrzeugstandard. Null bleibt null. Wasser erzeugt keine neue feste Fläche. Ohne hinterlegte Koeffizienten greift der unveränderte Fahrpfad. Die Zuordnungen gehen beim neuen Setup in den Zustands-Hash ein.
7. Im Playground **Forma-Welt → Karte** und eine Karte mit Präfix **kern-** wählen. Über **Collider** die Debug-Gruppe aktivieren. Marker, rosa Trigger, türkise Portal- und Straßenlinien und Materialpunkte je Slot sind separat schaltbar. Details zu fehlenden Rollen und Flächen stehen im Seitenpanel.

[SDK-Aufruf](sdk.md) · [Abnahme und Grenzen](phase-24.md) · [Messdaten](benchmarks.md)

## Offene Punkte

- Fahrzeuge bleiben planar: Sie folgen nur der Terrainhöhe, Neigung und Wanken sind rein visuell (die Forma-Szene kippt das Modell zur Normalen). Rampen aus `convex`-Collidern wirken für Fahrzeuge als Wand. Echte 3D-Fahrphysik ist Thema von M10/M15.
- Wasser (`terrain/water.json`, `sea`) erzeugt keine Kollision. Das Fahrzeug kann unter die Meereshöhe fahren.
- Reguläre Einzel-Chunks mit Stride und Trimeshes bleiben außerhalb des globalen Kern-Profils nicht unterstützt. Sie melden `CHUNK_UNSUPPORTED` oder `COLLIDER_UNSUPPORTED`. Für solche Terrainwelten den vollständigen Kern-Export verwenden.
- Neue Karten: das Paket nach `examples/web-demo/worlds/<id>-r<rev>/` kopieren und mit Welt-ID und Revision in `forma.config.json` eintragen. Die Dateien dürfen nicht verändert werden, sonst schlägt die Hash-Prüfung fehl.
