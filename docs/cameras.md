# Kamerasystem (M12)

Modulares Kamerasystem in `packages/engine-runtime/src/camera/`. Reines TypeScript ohne three.js-Abhängigkeit: Der Rig berechnet eine `Pose` (Position, Blickpunkt, FOV, Roll), ein kleiner Adapter (Playground: `viewport.ts`) überträgt sie auf die Render-Kamera. Dadurch ist alles in Node testbar.

## Bausteine

| Datei | Inhalt |
|---|---|
| `types.ts` | `Pose`, `CameraSubject` (Position, Yaw, Höhe), `CameraInput` (Look-Deltas, Zoom, Free-Move), `CameraMode`, `CameraCollide` |
| `modes.ts` | `thirdPerson`, `firstPerson`, `chase` (Fahrzeug), `orbit`, `free`; je eine Factory mit Defaults |
| `rig.ts` | `CameraRig`: aktiver Modus, **Übergänge** (Smoothstep-Blend der Pose), **dynamisches FOV** (Geschwindigkeit des Subjekts, aus dessen Bewegung gemessen, Teleports ignoriert), **Shake** (Trauma 0..1, Versatz ∝ Trauma², deterministisches Rauschen, linearer Abbau) |
| `presets.ts` | `CAMERA_PRESETS` mit stabilen IDs und Versionen, `validatePreset` (Fehlercodes `CAMERA_*`), `applyPreset`, `rigFromPreset` |
| `engine-collide.ts` | `engineCollide(raw)`: Sichtlinie über Engine-Raycasts gegen Statics und Terrain (Mittelstrahl plus 4 versetzte Strahlen, Abstand = Radius) |

**Nur Benötigtes importieren:** Wer einzelne Dateien statt `index.ts`/`presets.ts` importiert, bekommt nur die genutzten Modi. Gemessen mit esbuild (`--bundle --minify`):
- `CameraRig` + `thirdPerson`: 4,0 KB (1,7 KB gzip)
- gesamtes Modul: 9,8 KB (3,7 KB gzip)

## Modi

- **Third Person:** Boom um einen gedämpften Pivot (Höhe, Schulter-Versatz), Maus für Yaw/Pitch mit Grenzen, Zoom mit Grenzen, optionales Auto-Align hinter die Blickrichtung.
  - **Kollision:** Der Boom zieht sich sofort ein, wenn die Sicht blockiert ist, und fährt danach gedämpft wieder aus (`recover`).
- **First Person:** Augenhöhe skaliert mit der Subjekthöhe, also auch beim Ducken. Mit `lockYaw` folgt der Blick dem Fahrzeug (Motorhaube).
- **Chase:** Schwenkt mit Verzögerung hinter die Fahrtrichtung (`yawFollow`), Position gedämpft, Blickpunkt voraus (`lookAhead`), Kollision zum Fahrzeug hin.
- **Orbit:** um das Subjekt oder einen festen Punkt, multiplikativer Zoom, Auto-Rotation. Die Draufsicht ist ein Orbit-Preset.
- **Frei:** Flugkamera, Bewegung im Kameraraum, Shift = schnell.

## Presets (v1)

`third-person`, `third-person.shoulder`, `first-person`, `vehicle.chase`, `vehicle.chase-far`, `vehicle.hood`, `orbit`, `top`, `free`.
- Format: `{ id, version, label, mode, params?, fov?: {boost, speed}, shake?, transition? }`.
- Eine ID wird nie für eine andere Bedeutung wiederverwendet. Änderungen mit anderem Verhalten erhöhen `version`.

## Playground

- Kameraauswahl in der Kopfzeile, Taste **V** schaltet durch.
- Im Rig-Modus: Maus ziehen = umsehen, Mausrad = Zoom. „Szene (Orbit)“ nutzt weiter OrbitControls für die freie Übersicht.
- Standard-Presets: Racing und Forma `vehicle.chase`, Character `third-person`.
- Die Physik-Sandbox löst bei harten Stößen (Impuls > 2000 N·s) Shake aus.
- Die Kollision ist pro Szene an die Engine der Szene gebunden.
- **Ersetzt:** Den alten Verfolger- und Draufsicht-Code in `viewport.ts` gibt es nicht mehr. Die Taste C gehört jetzt dem Ducken.

## Tests (`camera.test.ts`, 8)

- Boom-Länge, Pitch-Grenzen, Zoom-Grenzen, Look-Input.
- First-Person-Augenhöhe und Motorhauben-Lock.
- Chase setzt sich hinter das Fahrzeug und hängt bei 90°-Wende nach.
- Orbit-Abstand, Free-Flug (10 m/s × 1 s = 10 m).
- Übergang endet exakt auf der Zielpose; kein Frame springt mehr als 10 % des Wegs.
- FOV erreicht bei Referenzgeschwindigkeit Basis + Boost; Teleport ≠ Geschwindigkeit.
- Shake ist deterministisch und klingt vollständig ab.
- Kollision mit einer echten Engine-Wand: Abstand gleich Radius, danach gedämpftes Ausfahren.
- Alle Presets gültig und konstruierbar, IDs eindeutig, Fehlercodes.

## Im Browser geprüft

- Character vor der Wand: Die Kamera bleibt bei x 15,19 vor der Wandfläche (15,5); ohne Kollision stünde sie bei 19,4 dahinter.
- Racing-Verfolger: Bei 28,6 m/s steigt das FOV von 60 auf 68,6°.

## Grenzen

- Kein Ausblenden der Figur, wenn die Kamera sehr nah ist.
- Die Kollision prüft nur Statics und Terrain, keine dynamischen Körper.
- Kein Gamepad-Mapping (Input ist geräteneutral, die Zuordnung fehlt noch).
