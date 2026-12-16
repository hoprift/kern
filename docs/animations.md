# Animationssystem (M13)

## Aufbau

| Teil | Ort | Aufgabe |
|---|---|---|
| State Machine, Crossfade, Events | `packages/engine-runtime/src/animation/graph.ts` | reine Logik ohne three.js. Sie besitzt Clip-Zeiten und Gewichte und ist bei gleicher Folge von (dt, params) deterministisch. |
| Rig-Check, IK | `animation/rig.ts` | `checkRig` (fehlende/zusätzliche Knochen, Rig-ID/Version aus dem GLB), `solveTwoBone` (analytische Zwei-Knochen-IK) |
| Presets und Sim-Zuordnung | `animation/presets.ts` | `character.locomotion` v1, Rig `engine.mannequin` v1, `characterParams()` (Controller-Zustand → Parameter) |
| three.js-Adapter | `examples/web-demo/src/anim-three.ts` | GLB laden (GLTFLoader, SkeletonUtils-Klon je Instanz), `GraphPlayer` (setzt Zeit und Gewicht pro Clip auf `THREE.AnimationMixer`), `applyTwoBoneIK` |
| Asset | `tools/make-mannequin.ts` → `examples/web-demo/public/assets/mannequin.glb` | eigenes, generiertes GLB (CC0) |

Der Mixer berechnet keine eigene Zeit. `GraphPlayer.apply()` setzt `action.time` und das Gewicht aus dem Graphen und ruft `mixer.update(0)`. Dadurch sind Events, Überblendung und Replays unabhängig vom Renderer.

## Asset: Mannequin

- `node tools/make-mannequin.ts` erzeugt das GLB **deterministisch** (byte-gleich geprüft): 124 KB, 17 Knochen, 432 Vertices, Vertexfarben.
- Clips: Idle 2 s, Walk 1 s, Run 0,66 s, Jump 0,4 s, Fall 1 s, Land 0,35 s und Crouch 2 s, abgetastet mit 30 fps.
- Lizenz: im Projekt erzeugt, `asset.copyright = CC0-1.0`. Es gibt keine fremden Assets.
- Konventionen: Y oben, Blick nach +Z, Füße bei y = 0, Höhe 1,8 m. Knochennamen mit `_L`/`_R`, weil three.js Punkte in Knotennamen entfernt (`foot.L` → `footL`).
- `asset.extras = { rig: 'engine.mannequin', rigVersion: 1 }`.

## Graph `character.locomotion` v1

- **Zustände:** idle, walk, run, jump, fall, land, crouch.
- **Parameter:** `speed`, `grounded`, `crouching`, `jumped`, `airTime`, `vy` (aus `character_state` über `characterParams`).
- **Übergänge:**
  - Sprung aus jedem Zustand (0,08 s).
  - jump → land (gelandet) bzw. → fall (Clip zu Ende).
  - Boden → fall erst nach `airTime > 0,15 s`, damit Treppen abwärts und Coyote Time nicht flackern.
  - land → idle, sobald der Clip zu Ende ist.
  - idle/walk/run mit Hysterese: walk ab 0,3 m/s, idle unter 0,2; run ab 5, zurück zu walk unter 4,6.
  - crouch ↔ idle.
- **Tempo:** walk = speed / 1,65 (0,5–2,6×), run = speed / 4 (0,8–2,2×). Die Referenzwerte sind aus der Schrittlänge der Clips abgeleitet.
- **Events:** `footstep` (2 pro Zyklus in walk/run), `takeoff`, `land`. Auch über Loop-Grenzen exakt; Test: 20 Schritte in 10 s.
- **Validierung** (`validateGraph`): `ANIM_STATE_DUPLICATE`, `ANIM_CLIP_MISSING`, `ANIM_STATE_UNKNOWN`, `ANIM_SPEED_INVALID`, `ANIM_DURATION_INVALID`.
- **Stabile IDs:** Preset- und Rig-ID werden nie umgedeutet. Verhaltensänderungen erhöhen `version`.

## Playground

- **„Animation“:**
  - Modus State Machine: simulierte Parameter (Geschwindigkeit, Boden, Ducken, Sprung), Übergangs-Vorschau per Knopf je Zustand mit wählbarer Überblendzeit.
  - Modus Einzelner Clip: Clip-Auswahl, Play/Pause, Anfang, Tempo-Regler.
  - In beiden Modi: Zustandsanzeige mit Gewichten, Tempo und Zeit, Event-Log, Skelett-Debug (`SkeletonHelper`) und Hand-IK auf ein kreisendes Ziel.
- **„Character-Controller“:** Die Figur ist jetzt das Mannequin. Der Graph wird aus dem Rust-Controller gespeist. Im Browser beobachtet: idle → walk → run → jump → fall → land → idle → run → walk → idle. Ohne GLB fällt die Szene auf die primitive Figur zurück.

## Tests (`animation.test.ts`, 7)

- GLB (JSON-Chunk direkt gelesen): CC0, Rig passt exakt, alle Presets gültig. Ein fremdes Rig wird mit fehlenden Knochen und Mismatch gemeldet.
- Überblendung: Gewichtssumme immer 1, auch bei Wechsel mitten im Blend; Ende nach der Blendzeit; Tempo-Skalierung.
- Footsteps exakt über 10 s; Kette jump → fall → land → idle mit Events; `play()`-Vorschau und Fehlercode.
- Validierungscodes.
- IK: Ziel erreicht, Knochenlängen erhalten, Beugung zum Pole, Clamp außer Reichweite.
- End-to-End: Rust-Controller auf dem Parcours treibt den Graphen durch walk, run, jump, land und crouch, mit Footstep-, Takeoff- und Land-Events.

## Grenzen

- `jumped` gilt nur für einen Tick. Der Graph liest den Zustand einmal pro Frame. Laufen in einem Frame mehrere Ticks und der Sprung lag nicht im letzten, fängt der Übergang nach `fall` (nach 0,15 s Luft) das ab; der Sprung-Clip fehlt dann.
- IK ist eine Grundlage (Zwei-Knochen, Hand-Demo). Es gibt noch keine Fuß-IK auf Treppen und kein Gewichts-Blending mit der Animation.
- Keine Blend-Trees (z. B. walk/run nach Geschwindigkeit gemischt); Übergänge sind zeitbasierte Crossfades.
- Kein Root Motion; die Position kommt immer aus der Simulation.
