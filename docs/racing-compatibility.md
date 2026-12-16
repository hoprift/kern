# Racing-Kompatibilität (M15)

Analyse von `Projects/racing` (Apex Rush). Das Racing-Projekt wurde **nur gelesen**: Es gibt keine Änderung und keine Integration.

Die Vergleichsumgebung liegt komplett im Projektordner von Kern (`gameengine`):

```powershell
# Im Projektstamm
Set-Location ./examples/web-demo
node ../../tools/racing-compare.ts            # voller Lauf, 100 000 Ticks
node ../../tools/racing-compare.ts --quick    # Kurzlauf
```

So arbeitet das Werkzeug:
- Es importiert `driving.js`, `route.js` und `fleet.js` des Racing-Projekts, genau wie dessen eigene `node --test`-Suite. Dabei wird nichts geschrieben.
- Es fährt dieselben Eingabefolgen gegen das Engine-Fahrzeug (WASM).
- Ergebnis-JSON: `.engine/racing-compare.json`.

Gemessen am 16.12.2026: Node v25.8.1, Ryzen 7 5700X, Windows 11, Racing-Kurs `coast2` (3423 m). Racing läuft mit dem Grund-Setup (`newDriver('coupe', true)`).

## Kurzfazit

- **Die Modelle sind strukturell verschieden.**
  - Racing simuliert in **Streckenkoordinaten**: Distanz entlang der Mittellinie plus seitlicher Versatz. Die Kurve wirkt als `curve·v²`, Wände sind die Seitengrenzen `limits(d, x)`.
  - Die Engine simuliert im **freien Raum**: Gierwinkel, Lenkwinkel, Grip-Modell und Kollider gegen statische Formen.
  - Ein 1:1-Austausch des Fahrmodells ist deshalb keine Parametersache.
- **Performance ist kein Migrationsgrund.**
  - Racing braucht im Median 57 µs pro 60-Hz-Frame (Spieler mit 2 Substeps plus 5 Bots). Das sind 0,3 % eines 16,7-ms-Frames.
  - Die Engine braucht 0,4 µs, allerdings für deutlich weniger Logik (siehe unten).
- **Determinismus ist der echte Gewinn.**
  - Racing integriert mit variablem `dt` (`ceil(dt·120)` Substeps). Bei gleicher Eingabe liegt nach 30 s je nach Bildrate eine Differenz von **1,7 m**.
  - Die Engine liefert bei 30, 60 und 144 FPS **denselben Zustands-Hash**.
  - Das ist die Voraussetzung für Replays aus Eingaben, faire Ghosts und Lockstep-Multiplayer.

## Fahrverhalten (gleiche Eingaben)

| Szenario | Racing (JS) | Engine (WASM) | Bemerkung |
|---|---|---|---|
| 0→100 km/h | 3,92 s | 3,57 s | Vollgas aus dem Stand auf der längsten Geraden |
| 0→160 km/h | 7,21 s | — | Die Engine erreicht 160 km/h nicht |
| 0→200 km/h | 23,78 s | — | |
| Vmax nach 40 s | 217 km/h (Limit 240, Nitro 280) | 119,5 km/h (`max_speed` 151, `drag` begrenzt) | Die Engine-Standardwerte sind ein Arcade-Prototyp, kein Racing-Setup |
| Bremsweg 100→0 | 24,0 m / 1,74 s (Ø 16,0 m/s²) | 12,9 m / 1,00 s (Ø 27,8 m/s²) | Beide treffen ihren `brake`-Parameter (16 bzw. 28) fast exakt |
| max. Querbeschleunigung | 22,5 m/s² bei 216 km/h (Autopilot, ohne Kontakt) | 24,1 m/s² bei 60 km/h, ab 80 km/h Drift | Racing: Grip 23 plus Kurvenführung; Engine: Kreisradius ≈ 8,5 m bei vollem Lenkeinschlag |
| Drift (90 km/h, Handbremse 0,4 s) | Spitzenwinkel 36°, 1,83 s Drift, **+38 km/h** | Spitzenwinkel 45°, 1,13 s Drift, −10 km/h | Racing gibt Drift-Turbo (Gameplay); die Engine kennt keine Belohnung |
| Wandkontakt 100 km/h, streifend | 48 % Tempo nach 0,5 s | 45 % (30° zur Wand) | Sehr ähnlich |
| Wandkontakt 100 km/h, 60° | – (Seitengrenze, nur streifend möglich) | 5 %, kein Durchtunneln | Racing kennt keine frontalen Wände |
| Bildraten-Abhängigkeit (30 s) | 1075,75 / 1077,25 / 1077,45 m bei 30/60/144 FPS | identischer Hash `61b28595289d6675` | Siehe Kurzfazit |

## Performance (Node, 100 000 Ticks, Median / P95 / P99)

| Messung | Racing | Engine |
|---|---|---|
| ein Physikschritt | `driveCar` @120 Hz: 8,4 / 24,4 / 42,6 µs | `step` @60 Hz: 0,2 / 0,3 / 0,4 µs |
| ein 60-Hz-Frame | 56,9 / 140 / 198,5 µs (2× `driveCar` + `advanceBots(5)`) | 0,4 / 0,9 / 1,4 µs (`set_input` + `step` + `syncTransforms` + Telemetrie) |
| gleiches Engine-Fahrzeugmodell in JS (TS-Referenz) | – | 0,3 / 0,8 / 1,0 µs |
| WASM-Grenzübertritt | – | Getter 17,6 ns, `set_input` 9,9 ns pro Aufruf |

Lesart:
- `driveCar` enthält das ganze Gameplay pro Tick: Assistenz, Bremspunkte, Pads, Tore, Ringe, Rampen, Hindernisse, Punkte, Rundenzeit. Der Engine-Schritt rechnet nur Fahrzeugphysik auf freier Fläche.
- Der Faktor 20–140 vergleicht also **nicht** dieselbe Arbeit. Er zeigt nur, dass beide Seiten weit unter dem Frame-Budget liegen.
- Der WASM-Overhead pro Aufruf liegt bei etwa 10–18 ns. Das gleiche Fahrzeugmodell ist in JS (f64) ähnlich schnell wie in WASM (f32), siehe `benchmark_run --suite vehicles`: Speedup 1,2–1,4 bei 1–100 Fahrzeugen.
- **Fazit:** WASM lohnt hier für Determinismus und Code-Teilung (Server, Werkzeuge, Replays), nicht für Rechenzeit.

## Bereiche

| Bereich | Racing heute | Engine heute | Gemeinsamkeit / Abweichung |
|---|---|---|---|
| **Physik** | Einspurmodell in Streckenkoordinaten (`chassis.js`), Grip-Kreis, Gewichtsverlagerung, Drift-Logik mit Handbremse, Flick und Lift-off, Federung als Feder-Dämpfer | Kinematisches Fahrradmodell mit Grip und Drift im Raum, eigene Starrkörper (M10) | Ähnliche Parameter-Idee (Grip, Bremsen, Lenkrate). Die Zustandsräume sind verschieden. Racing hat sehr viel Fahrgefühl-Tuning (rund 700 Zeilen `driving.js`, 133 Zeilen `chassis.js`) |
| **Loop** | `requestAnimationFrame`, `dt ≤ 0,1`, `ceil(dt·120)` Substeps mit variablem dt, Zeitlupe über `dt·0,58` | Fester 60-Hz-Tick mit Akkumulator, Interpolation | Racing ist bildratenabhängig (gemessen: 1,7 m nach 30 s) |
| **Input** | `Set` von Tasten plus `axis`, `gas`, `brake` (Gamepad-Trigger analog, Deadzone 0,11, Kurve ^1,35) | `set_input(x, y, actions)`, Bitmaske (Handbremse, Sprung, Rennen, Ducken) | Leicht abbildbar: x = axis, y = gas − brake. Nitro (`shift`) braucht ein eigenes Action-Bit |
| **Kollisionen** | Seitengrenzen pro Distanz, Hindernisse und Tore als Distanzfenster (`obstacles.js`, `gateHit`), Bot-Kontakt seitlich | Statische Formen (Box, OBB, Kugel, Zylinder, Konvex, Heightfield), Fahrzeug-Kollider mit Span, dynamische Körper | Racing hat keine Körper. Frontale Wände, Props und Trümmer gibt es nur als Gameplay-Ereignis |
| **Kamera** | eigene Verfolgerkamera in `main.js`, Garage-Kamera, FOV aus Einstellungen | CameraRig mit `vehicle.chase`, `vehicle.hood`, dynamischem FOV, Shake, Kollision | Übertragbar. Racing-Kamera folgt der Streckenlage (Neigung, Sprünge) |
| **Strecke** | 10 Kurse in `route.js` als Code und Daten (Kurven, Sektoren, Gabeln, Decks, Sprünge), Geometrie wird zur Laufzeit erzeugt | `TrackLayout` (Spawn, Hindernisse, Terrain) aus Forma oder Code | Die Engine kennt keine Mittellinie. Streckenkoordinaten müssten als Modul (Spline mit d/x) dazukommen |
| **Forma** | sehr breit genutzt (Autos, Distrikte, Props, `forma-sync`); laut `AGENTS.md` sind neue Props ausschließlich Forma | Forma-Pakete als Kollision, Terrain und Marker (M9) | Gleiche Quelle. Die Engine nutzt Forma für Kollision, Racing für Darstellung. Ergänzen sich |
| **Performance** | siehe Tabelle; Rendering dominiert (LOD, adaptive Qualität) | siehe Tabelle | Kein Engpass in der Simulation |
| **State** | Ein großes, veränderliches Objekt pro Fahrer (über 80 Felder: Physik, Gameplay, UI-Meldungen, Audio-Cues per `onCue`); Kursdaten als globaler Modulzustand (`selectCourse`) | Entitäten mit Komponenten im WASM-Speicher, Snapshot und Zustands-Hash, Replays RPLY | Racing-State mischt Physik, Regeln und Präsentation. Eine Trennung ist Voraussetzung jeder Migration |
| **Netzwerk/Party** | Rust-Backend (`backend/`), Posen-Übertragung (`remote-motion.js`), Ghosts als Posen-Frames (`ghost.js`) | Replays aus Eingaben, kein Netzcode (Phase 2) | Deterministische Simulation würde Ghosts und Party auf Eingaben umstellen können |

## Fehlende Engine-Funktionen für Racing

1. **Streckenkoordinaten:** Spline mit Distanz und Querversatz, Krümmung, Seitengrenzen und Banking als Engine-Modul. Ohne das gibt es weder Bremspunkt-Profile noch Assistenz.
2. **Racing-Fahrmodell:** Das `chassis.js`-Verhalten (Grip-Kreis, Driftstart über Handbremse, Flick und Lift-off, Konter, Assistenz) als eigenes Rust-Modul. Golden Traces kämen aus dieser Vergleichsumgebung.
3. **Gameplay-Ereignisse im Tick:** Pads, Tore, Ringe, Sprünge und Landung als Trigger mit Ereignissen. Trigger gibt es bereits (M10), Streckenlogik fehlt.
4. **Nitro, Turbo und Ziel-Assistenz** als Fahrzeug-Zustand (Action-Bit für Nitro).
5. **Bots:** `advanceBots` arbeitet in Streckenkoordinaten. Das würde mit Punkt 1 mitkommen.
6. **Federung, Nicken, Rollen** nur als Darstellung. Kann in JS bleiben, wenn die Engine Beschleunigungen liefert.

## Risiken

- **Fahrgefühl:**
  - Racing ist stark getunt; allein `driving.test.js` (699 Zeilen) und `handling.test.js` sichern das Verhalten ab.
  - Jede Portierung muss diese Tests als Akzeptanz bestehen. f32 in Rust gegenüber f64 in JS ergibt kleine Abweichungen, die sich in Drift-Schwellen aufschaukeln können.
- **State-Verflechtung:** UI, Audio (`onCue`), Effekte und Wertung lesen und schreiben direkt im Fahrer-Objekt. Die Migration braucht zuerst eine Adapter-Schicht.
- **Globaler Kurszustand:** `route.js` hält den aktiven Kurs modulweit. Mehrere Simulationen parallel (Server, Replays, Tests) sind so nicht möglich.
- **Ladezeit und Größe:** WASM 192 KB (78 KB gzip) zusätzlich. Das ist bei Racing-Asset-Größen vernachlässigbar, braucht aber einen Fallback bei Ladefehlern.
- **Online:** Das Backend erwartet Posen. Ein Wechsel auf Eingaben-Lockstep ist eine eigene, größere Aufgabe; in Phase 2 ist Multiplayer ausgeschlossen.

## Schrittweise Migration (Vorschlag, nichts davon umgesetzt)

1. **Fester Zeitschritt in Racing (nur JS):** Akkumulator mit festen 1/120 s statt variablem dt. Das beseitigt die Bildratenabhängigkeit ohne jede Engine-Abhängigkeit. Risiko klein, Nutzen sofort (faire Rundenzeiten).
2. **State trennen:** Physikzustand, Regeln und Präsentation im Fahrer-Objekt trennen; Kursdaten als Instanz statt Modulzustand.
3. **Golden Traces:** Diese Vergleichsumgebung um Aufzeichnung erweitern (Eingaben → Zustand je Tick für alle 10 Kurse).
4. **Streckenkoordinaten-Modul in der Engine** mit Tests gegen `route.js` (Krümmung, Grenzen, Banking).
5. **Racing-Fahrmodell in Rust** gegen die Golden Traces. Akzeptanz: Racing-Tests grün, Abweichung unter einer festgelegten Toleranz.
6. **Optional einschalten:** Flag `?engine=1` im Spiel, JS bleibt Standard. Erst danach Ghosts und Replays aus Eingaben.
7. Erst wenn das stabil ist: Kamera (`vehicle.chase`), Props und Trümmer als Engine-Körper.

## JS-Fallback

- Das JS-Fahrmodell bleibt vollständig erhalten und ist die Referenz.
- Eine Adapterfunktion `step(state, input, dt)` hat zwei Implementierungen (JS und WASM) mit identischem Zustandsformat.
- Fehlt WebAssembly, schlägt `instantiate` fehl oder ist das Flag aus, nutzt das Spiel automatisch JS. Eine Statusmeldung erscheint nur im Debug-Overlay.
- Replays speichern die Modell-Version (`js@<hash>` oder `wasm@<version>`); ein Replay wird nur mit demselben Modell abgespielt.

## Grenzen dieses Vergleichs

- Die Engine fährt mit Standardparametern (`VehicleParams::default`), nicht mit einem an Racing angepassten Setup. Die Abweichungen bei Vmax und Bremsweg sind Parameter, keine Modellgrenzen.
- Kurvenfahrt ist auf beiden Seiten verschieden definiert: Racing hat Streckenkrümmung plus Autopilot, die Engine einen Kreis bei vollem Lenkeinschlag.
- Gemessen wurde nur in Node. Im Browser gelten die Phase-1-Messungen in `docs/benchmarks.md`.
- Nur Kurs `coast2` (Standard nach Import); die anderen 9 Kurse sind nicht verglichen.
