# Rechenbudget und Spielbalance

## Laufzeit

`createAdaptiveScheduler({near:25,far:60,visible:150,shadows:8,sleepTicks:120})` erzeugt einen Planer für alle Figuren. `plan(tick, actors, scale)` liefert Ergebnisse in Eingabereihenfolge. Jede Figur benötigt eine eindeutige String-ID und den Abstand in Metern zu einem gemeinsamen Simulationsbezugspunkt. Bei mehreren Spielern den nächsten relevanten Spieler berücksichtigen. Für die Simulation dürfen Abstände und Ticks ausschließlich aus dem autoritativen Zustand stammen.

- `think` verteilt Entscheidungen nach Entfernung alle 1, 3, 12 oder 30 Ticks. Kritische Figuren mit `critical:true` entscheiden immer. Kollisionen und Netzwerkzustand laufen weiter im festen Takt.
- `sleep` ist eine Empfehlung ausschließlich für ruhende, ausdrücklich als `cosmetic:true` markierte Körper ab Entfernungsstufe 2. Der Aufrufer zählt `restingTicks` und setzt den Zähler bei einer Kollision oder einem Impuls zurück.
- `scale` zwischen 0 (exklusiv) und 1 steuert nur `animate` und `shadow`. Kritische Figuren haben beim Schattenbudget Vorrang. Bei reduzierter Animationsrate die absolute Animationszeit verwenden. Für einzelne Modelle genügt `adaptiveAnimation(frame,id,distance)`.
- `adaptiveGeometry` trennt sichtbare Details von der Treffergeometrie. `sceneryTiers` gruppiert statische Instanzen nach Größe. `adaptiveResolutionState` meldet, wann der Zeichenpuffer tatsächlich neu dimensioniert werden muss.

## Automatische Versuche

```ts
import {generateGame,planGame,tuneBalance} from '@kern/runtime'

const game=generateGame(planGame('Autorennen mit fünf Checkpoints in 3 Sekunden'))
const report=tuneBalance(kern,game,0.7,{seeds:[1,29,101]})
if(report.accepted) console.log(report.definition.seconds,report.verification.after.winRate)
```

`evaluateBalance(kern,game,options)` startet pro Kombination aus Seed und Strategie eine eigene Kern-Sitzung. Die Strategien rush, careful und collector variieren Tempo, Reaktion, Kampfdistanz und Zielwahl. Der Seed beeinflusst die Steuerung. Gegner und Welt entsprechen der unveränderten Definition. Die Bots folgen den Arena-Zielen und fahren geradeaus. Kurvenstrecken, freie Rätsel und gepinnte Forma-Missionen erfordern eigene Lösungen.

Der Bericht enthält Endzustand, Dauer, beobachtete Ressourcenzuwächse, Restbestand, minimale Gesundheit sowie horizontalen Abstand zum nächsten Gegner am Start. Die Schwierigkeit ist eine Heuristik der Bot-Siegquote. Die Grenzen liegen bei 35 und 80 Prozent. Sie ist keine Schätzung für menschliche Spieler. Läufe über dem Zeitbudget zählen als `capped` und nicht als Siege. Maximal 64 Kombinationen und 180 Sekunden pro Lauf sind möglich. Die Auswertung läuft synchron und gehört in einen Testprozess oder Worker.

`tuneBalance` verändert ausschließlich das Zeitlimit einer Kopie. Ein Kandidat muss die Zielsiegquote sowohl auf den bekannten als auch auf separaten Prüfseeds besser treffen. Bei abgebrochenen Messungen oder fehlender Verbesserung bleibt das Original erhalten. Keine Änderung wird automatisch gespeichert.
