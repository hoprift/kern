# Umgebungsprofile ab Kern 0.38.0

Forma und Spiele lesen dieselben Werte. Beispiel für eine Insel mit leichtem Wind

```ts
import { environmentDefaults, environmentProfile, gradeGLSL } from '@kern/runtime'

const style = environmentDefaults({ preset: 'tropical', wind: 0.6 })
const profile = environmentProfile(style, 'high')
```

In der Welt werden nur die gewählten Einstellungen gespeichert. Bei einem Presetwechsel alte Vorgaben verwerfen und gewünschte Abweichungen erneut setzen. Die Vorschau liest mit `environmentDefaults` die Werte vor der Qualitätsanpassung. Die Laufzeit ruft `environmentProfile` bei Änderungen an Welt oder Qualitätsstufe auf. Die Aufrufe verändern ihre Eingaben nicht.

| Feld | Bedeutung |
|---|---|
| preset | neutral, tropical oder golden |
| sunColor, shadowColor | Sonnenlicht und Fülllicht in sRGB als #rrggbb |
| shallowColor, deepColor | Wasserfarben in sRGB als #rrggbb |
| sunIntensity, fillIntensity, haze | Faktoren zwischen 0 und 2 für Licht und Dunst |
| wind, waveStrength | Faktoren zwischen 0 und 2 für Wind und Wellen |
| exposure, saturation, contrast | Faktoren zwischen 0 und 2 für die Farbkorrektur |
| bloom | Anteil am stufenabhängigen Bloom-Budget zwischen 0 und 1 |

Die Stufen low, medium, high und ultra steuern außerdem die Schattenauflösung in Pixeln, den Schattenradius in Metern und die Effektstärken für Kaustiken, Reflexionen und Umgebungsverschattung. Unbekannte Stufen verwenden medium. Ein Budget von null erlaubt dem Renderer, den jeweiligen Effekt ganz zu überspringen.

Der Renderer bindet `gradeGLSL` einmal in den Fragmentshader ein. Der Aufruf `kernGrade(rgb, exposure, saturation, contrast)` erfolgt auf linearen Farbwerten vor der Konvertierung nach sRGB. Die Funktion komprimiert helle Bereiche. Werden mehrere Renderdurchgänge verwendet, die Korrektur nur im letzten Durchgang anwenden.

Die Lagune nutzt `lagoonShaders`, `lagoonDepth` und `lagoonGrid`. Gelände und Vegetation erhalten ihre Shaderanpassungen über `shadeLandscape` und `shadeFoliage`. Der Client verwaltet die Renderziele, Materialien und den Renderzyklus.
