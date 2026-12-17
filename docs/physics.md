# Physik und Kollision

Stand M146. Die folgenden Erweiterungen gelten für die Rust-Simulation und das lokale [SDK](sdk.md).

## Gelände und Ruhe

`sim.raw.set_motion_options(true, true)` aktiviert Bodenanpassung und Schlafen unabhängig voneinander. Beide sind standardmäßig aus und werden bei Reset zurückgesetzt. Der erste Schalter passt die Fahrzeugrotation auf Heightfields und befahrbaren Boxoberseiten an. Die Suche reicht 65 cm über und unter die bisherige Bodenhöhe. Die Schwerkraft wirkt anteilig hangabwärts. Bei Figuren beeinflusst die Reibung der Box das Beschleunigen und Bremsen. Die Modellierung nutzt einen zentralen Auflagepunkt und simuliert keine Einzelradaufhängung.

Mit der zweiten Option überspringen ruhende dynamische Körper nach 30 unbewegten Tickanfängen die Integration. Sie bleiben im Kontaktlöser. Impulse und Bewegung wecken sie, Änderungen an Geometrie, Schwerkraft oder direkter Weltzugriff zum Schreiben setzen den Zähler zurück. `sleeping_count()` liefert die Anzahl. Die zusätzliche Bahnprüfung bei hoher Geschwindigkeit gilt für räumliche Kugeln gegen statische Boxen oder Kugeln.

## Dynamische Kontakte und Plattformen

- Figuren treffen auf Körper mit Collider, einschließlich motorisierter Fahrzeuge. Die Korrektur verteilt sich nach inverser Masse. Ohne eigenen Körper wiegt die Figur dafür 80 kg. Filter, Trigger und der eingestiegene Fahrer werden berücksichtigt. Bei schnellen planaren Kugeln prüft Kern auch den Weg zwischen den Tickpositionen. Das ist keine allgemeine kontinuierliche Kollisionserkennung für beliebige Formen.
- Bei Boxen prüft Kern mehrere Punkte entlang der Figurenkapsel. Auf einer kinematischen Box folgt der Fußpunkt der Verschiebung und Drehung bis zur Steigungsgrenze der Figur. Absprung, Verlassen der Fläche und Entfernen der Plattform lösen die Bindung.
- Eine OBB folgt der Rotation des Körpers. Für Box gegen Box prüft Kern bis zu 15 Trennachsen, für Kugel gegen Box den lokalen Abstand. Bei Zylindern, Kapseln, konvexen Hüllen und Terrain bleibt die Boxprüfung angenähert. AABBs behalten ihre bisherige Ausrichtung.
- Ein Impuls am Weltpunkt ändert die lineare Geschwindigkeit und bei frei drehbaren Körpern über Hebelarm und Trägheit die Winkelgeschwindigkeit. Kräfte wirken für einen festen Tick. Planare Körper, Fahrzeuge und Controller behalten die Kontrolle über ihre Ausrichtung.
- Statische Oberflächen können eigene Reibung und Rückprallwerte erhalten. Die Reibung ergibt sich aus dem geometrischen Mittel, der Rückprall aus dem größeren der beiden Werte. Ohne Material gilt die bisherige Reaktion. Diese Angaben gehören zur Kern-Szene. Formas bestehende Bodenprofile bleiben unverändert.

## Statische Formen (`engine-core::collision`)

| Form | Kontakt Kugel | Kontakt AABB (dynamisch) | Raycast | Punkt |
|---|---|---|---|---|
| `Sphere` | exakt | exakt | exakt | exakt |
| `Box` (Yaw) | exakt | exakt (SAT) | exakt | exakt |
| `OrientedBox` (Quaternion) | exakt | exakt (SAT) | exakt | exakt |
| `Cylinder` (Achse lokal Y) | exakt (Mantel, Deckel, Kante) | Kugel mit `max(half)` | exakt (Mantel + Deckel) | exakt |
| `Convex` (Hülle ≤ 64 Punkte) | exakt (Fläche, Kante, Ecke, innen) | Kugel mit `max(half)` | exakt (Ebenen-Clipping) | exakt |
| `Heightfield` (Terrain) | exakt (Dreiecke, „unter der Oberfläche“ → entlang der Normale hinaus) | Kugel mit `max(half)` | exakt (2D-DDA über Zellen + Dreieckstest) | – |

- **Konvexe Hülle:** Aufbau per Brute Force über alle Punkttripel (O(n⁴), daher max. 64 Punkte; Forma exportiert 6). Koplanare Flächen werden zusammengefasst, die Eckpunkte gegen den Uhrzeigersinn sortiert. Ist die Hülle flach oder entartet, gibt es `ShapeError::Degenerate`.
- **Heightfield:** genau Formas Dreiecksteilung (siehe docs/forma-integration.md). Ein Terrain pro Welt, gehalten als `Arc` (kein Kopieren beim Klonen). Der State-Hash enthält einen einmal berechneten Inhalts-Digest (Maße, Höhen, Löcher).
- **Fehler:** `StaticColliders::try_add` liefert `ShapeError` mit stabilem Code (`ShapeError::code()`), `add` liefert `None`.
- **Hash-Kompatibilität:** `Sphere` und `Box` behalten Tag und Layout aus Phase 1, neue Formen haben neue Tags. Das Terrain wird nur gehasht, wenn eines gesetzt ist. Bestehende Replays bleiben dadurch gültig.

## Auflösung

Pro Tick, pro Entity mit Collider, zwei Durchläufe:
1. Kandidaten: Brute Force oder Grid ab 64 Statics (bitgleich, siehe docs/benchmarks.md).
2. Kontakt → um `normal * depth` hinausschieben, Normalgeschwindigkeit mit `(1 + restitution)` spiegeln.
3. Terrain: als 3D-Kontakt für nicht-planare Collider. Planare Collider (Fahrzeuge) ignorieren das Terrain bei der Auflösung. `Engine::step` setzt Fahrzeuge stattdessen auf `height_at + 0,5`.

**Planar-Band (`PlanarSpan`):** Ein planarer Collider kann ein vertikales Band haben. Hindernisse, deren Oberkante höchstens `step` über der Basis liegt (`y − base`), oder deren Unterkante bei `height` oder darüber liegt, blockieren nicht. Grundlage sind die Bounds des Hindernisses. Fahrzeuge nutzen das Band ab Racing-Setup 2 mit `base 0,5 · step 0,3 · height 2,0`.

## Abfragen

`Engine::height_at`, `normal_at` (Terrain), `StaticColliders::raycast` (Statics + Terrain, Terrain-ID `ColliderId::TERRAIN`), `query_aabb/sphere/point`. In der Bridge: `height_at`, `normal_at`, `raycast`, `query_sphere`, `terrain_lines` und `convex_edges` (Debug).

## Grenzen (Stand M9)

- Dynamische AABBs gegen statische Boxen prüfen bis zu 15 Trennachsen. Nur bei Zylindern und konvexen Hüllen bleibt die Kugelnäherung. Die dynamische Box selbst bleibt achsenparallel.
- Zylinder mit unterschiedlichen x/z-Durchmessern (Ellipse) werden auf den größeren Radius gerundet und gemeldet.
- Keine Trimesh-Collider.

## Entscheidung M10: eigene Physik statt Rapier

Gemessen am 16.12.2026 auf einem Ryzen 7 5700X mit Rust 1.100, jeweils Release-Build. Szene: n Kugeln (r 0,5) fallen in eine Grube mit Wänden, Messung von 300 Ticks nach 60 Ticks Aufwärmphase. Das Rapier-Projekt lag nur im Scratch-Ordner, **nicht** im Projekt.

| | Rapier 0.30.1 (`enhanced-determinism`) | eigene Physik |
|---|---|---|
| 10 Körper, ms/Tick (nativ, Median / P95) | 0,0114 / 0,0159 | 0,0034 / 0,0040 |
| 100 Körper | 0,1115 / 0,1589 | 0,0352 / 0,0840 |
| 1000 Körper | 1,31–1,40 / 1,68–1,92 | 0,36 / 0,58 (P99 0,79) |
| 1000 Körper in WASM unter Node (`benchmark_run --suite physics`) | – | 0,39 / 0,55 (P99 0,68) |
| WASM-Größe | +923 KB roh / +330 KB gzip (minimale Kugelszene, nur Rapier) | gesamte Engine 179 KB roh / 73 KB gzip (+26 KB für M10) |
| Determinismus | plattformübergreifend mit `enhanced-determinism` | dieselbe feste Reihenfolge und f32-Arithmetik wie der Rest der Engine, im State-Hash, Replays bitgleich |

**Nicht vergleichbar:** Rapier löst Rotationen, Gelenke und beliebige Formenpaare und ist robuster bei hohen Stapeln. Beim damaligen Vergleich war die eigene Physik auf lineare Kontakte beschränkt. Die Zahlen zeigen nur, was die Engine für ihren Bedarf zahlt.

**Begründung:**
1. **Anforderungen:** Gebraucht werden Arcade-Fahrzeuge (planar, eigenes Gier-Modell), Kugeln und Kisten sowie Trigger. Rotationsdynamik aus Kontakten würde das Fahrmodell eher stören.
2. **Eine Quelle für Collider:** Rapier bräuchte eine zweite Collider-Welt, in die alle Forma-Statics und das Terrain gespiegelt werden. Rapiers Heightfield teilt die Dreiecke außerdem nicht garantiert so wie Forma.
3. **Größe:** Rapier allein ist etwa 5× so groß wie die ganze Engine.
4. **Determinismus und Replays:** Die eigene Lösung hängt direkt am bestehenden State-Hash, an den Checkpoints und an der Versionierung.

Neu bewerten, wenn echte Rotationsdynamik, Gelenke oder Ragdolls gebraucht werden. Dann kommt Rapier als optionales Crate hinter einem Feature-Flag in Frage. Die Engine-API (`Body`, Events) ist so geschnitten, dass das möglich bleibt.

## Dynamische Körper (`engine-core::physics`)

`Entity.body: Option<Body>` braucht einen `Collider` auf derselben Entity.
- **Arten:** `Dynamic` (Masse > 0), `Kinematic` (bewegt sich mit seiner Geschwindigkeit, unendliche Masse) und `Static`.
- **Parameter:** `friction` (paarweise geometrisches Mittel), `restitution` (paarweise Maximum), `gravity_scale`, `damping`, `layer`/`mask` (Paar nur, wenn beide Richtungen passen) und `trigger`.
- **Globale Einstellungen** in `PhysicsConfig`: Schwerkraft (−9,81), 8 Geschwindigkeitsiterationen, Restitutionsschwelle 1 m/s (darunter kein Abprallen, damit liegende Körper ruhig bleiben), Slop 5 mm, Korrektur 80 %, CCD-Anteil 0,5.

**Ablauf pro Tick:**
1. Pro Körper: Schwerkraft und Dämpfung, dann Integration in Teilschritten. Es gibt so viele, dass ein Schritt höchstens eine halbe Körpergröße weit reicht, maximal 16. Ist der Körper immer noch zu schnell, hält ein Strahl ihn an der ersten Static-Fläche an (Anti-Tunneling). Pro Teilschritt folgt die statische Auflösung mit Reibung und Schwelle.
2. Broadphase: Sweep-and-Prune auf X über die AABBs, erweitert um die Bewegung dieses Ticks. Sortiert wird nach `(min.x, Index)`.
3. Die engere Prüfung behandelt Kugeln und Boxen einschließlich OBBs. Ist einer der Collider planar, wird die Normale flachgedrückt. Getrennte Paare, die sich im nächsten Tick erreichen würden, werden spekulative Kontakte. Prallen sie ab, bekommen sie die volle Restitution schon jetzt.
4. Stützkontakte zu Statics und Terrain (`StaticColliders::gather`, Marge 2 cm) kommen mit in den Löser, damit Stapel auf dem Boden ruhen.
5. **Warm Start (M16):** Ruhende Kontakte (Zielgeschwindigkeit 0) starten mit dem Impuls des Vortick.
   - Der Schlüssel besteht aus Entity-IDs, der auf 1/8 quantisierten Normalen und einer Vorkommens-Nummer.
   - Der Cache ist sortiert und Teil des Zustands-Hashs.
   - Grund: Ohne Warm Start blieb in einem 4er-Stapel dauerhaft eine Restgeschwindigkeit von 3 cm/s, die die Positionskorrektur jeden Tick auffangen musste. Positionen waren stabil, Geschwindigkeiten aber falsch (relevant für Schlaf-, Sound- und Schadenslogik).
   - Jetzt: exakt 0 nach dem Einschwingen (Test `stack_of_four_comes_fully_to_rest`).
   - Kosten: keine messbare Laufzeit, +10 KB WASM.
5. Sequential Impulses mit akkumulierten, geklemmten Normal- und Reibungsimpulsen (Coulomb-Kegel). Danach 4 Iterationen Positionskorrektur auf den aktuellen Positionen.
6. Events: `Begin`/`End` für solide Paare, `TriggerEnter`/`TriggerExit`, jeweils mit Impuls und Normale. Sie kommen über `Engine::collision_events()` bzw. die Bridge-Funktionen `sync_events`/`events_ptr` (Stride 8).

**Fahrzeuge:**
- Sie bekommen einen `Body` mit `gravity_scale 0` und einem planaren Collider samt `PlanarSpan`. Kontaktimpulse ändern ihre Weltgeschwindigkeit, das Fahrmodell zerlegt sie im nächsten Tick wieder in Längs- und Quergeschwindigkeit.
- Da alle Fahrzeuge dieselbe Eingabe lesen, sind andere Autos in der Sandbox „ungetriebene“ Körper mit Rolldämpfung.

**Kompatibilität:** Entities ohne `body` laufen exakt wie in Phase 1. `PhysicsConfig` und `Body` gehen nur in den Hash ein, wenn es Körper gibt. Alte Replays bleiben gültig.

## Tests

Rust (`physics::tests`):
- Frontal bei gleicher Masse (Geschwindigkeiten tauschen, Impulserhaltung, genau ein Begin-Event).
- Unterschiedliche Massen nach der elastischen Formel, unelastisch mit e = 0,2.
- Seitenaufprall und Frontalaufprall von Fahrzeugen mit 800 gegen 2400 kg.
- Massenkarambolage mit 6 Fahrzeugen ohne Überlappung.
- Kugel mit 300 m/s gegen eine 10-cm-Wand, zwei Kugeln mit je 150 m/s frontal.
- Ruhende Kugel und Stapel aus drei Kisten: keine Drift über 600 Ticks.
- Stapel aus vier Kisten: Restgeschwindigkeit < 0,1 mm/s, keine Drift über 1200 Ticks (M16).
- Reibung bremst die Kugel auf etwa 2,55 m aus (μg).
- Layer und Masks, Trigger-Events, kinematischer Körper, Impuls-API.
- 10/100/1000 Körper deterministisch und in den Grenzen.
- Phase-1-Hashes unverändert.

Node (`physics.test.ts`): alle Sandbox-Szenarien deterministisch (doppelter Lauf) und endlich, Events beim Frontalaufprall, kein Tunneling bei 300 m/s, Ruhe nach dem Einschwingen.

## Grenzen

- Seit M17 erzeugt Reibung Drehimpulse. Seit M137 können dynamische Boxen auch für Kollisionen mitdrehen.
- Keine Sleep-Inseln: Jeder Körper wird jeden Tick gerechnet (1000 Körper ≈ 0,4 ms).
- Paarformen sind Kugel, AABB und OBB. Gegen Statics gelten alle Formen aus M9.
- Stapel: Getestet sind 3 und 4 Kisten übereinander; Eindringtiefe ≈ `slop` (5 mm) pro Kontakt. Höhere Stapel sind nicht geprüft.
