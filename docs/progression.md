# Inventar und Fortschritt · Kern 0.36.0

Das optionale Feld `progression: true` in einem [Spielplan](blueprint.md) aktiviert das System für eine Partie. Der Plan benötigt mindestens ein Sammelziel und ein Kampffinale. Vorhandene Pläne ohne das Feld bleiben unverändert.

```powershell
node tools/engine-cli.ts game_blueprint --prompt "Sammle Vorräte, rette Überlebende und verteidige die Insel nachts mit Crafting und Handel" --save
```

Derselbe Text funktioniert im Playground unter „Spiel aus Prompt“. Forma liefert Welt, Requisiten und Orte. Die Händlerfunktion ist im Inventar während der Partie verfügbar. Der Handel benötigt kein zusätzliches 3D-Objekt.

## Aktionen

| Taste | PROGRESSION_ACTION | Wirkung |
|---|---|---|
| 1 | craft | Ein Metall und ein Kraut ergeben einen Trank. Maximal neun Tränke. |
| 2 | drink | Stellt bis zu 35 Lebenspunkte wieder her. Bei voller Gesundheit bleibt der Trank erhalten. |
| 3 | weapon | Pro Rang 25 % des Grundschadens zusätzlich. |
| 4 | armor | Pro Rang ein Sechstel weniger eingehender Schaden an der Figur. |
| 5 | buy | Der Händler verkauft ein Kraut für eine, zwei oder drei Münzen je nach Schwierigkeit. |
| 6 | sell | Der Händler kauft ein Metall für eine Münze. |
| B | ability | Ab Stufe zwei drei Sekunden Schild, ab Stufe drei zusätzlich doppelte Angriffskraft. Zehn Sekunden Abklingzeit. |

Waffe und Rüstung haben je drei Ränge. Die Kosten in Metall und die benötigte Stufe betragen jeweils zwei, drei und vier. Jede Aktion reagiert auf einen neuen Tastendruck. Gleichzeitige neue Inventaraktionen haben keine Wirkung.

## Beute und Erfahrung

Jede Quelle liefert einmal drei Metall, ein Kraut und vier Münzen. Jeder Abschuss gibt ein Metall und zwei Münzen. Jeder dritte Abschuss gibt ein weiteres Metall, unter halber Gesundheit gibt es zusätzlich ein Kraut. Eine Quelle oder ein Abschuss gibt zehn Erfahrungspunkte. Im Spielplan steigt die Stufe alle zehn Punkte bis Stufe zehn.

## Eigene Missionen und SDK

In einer eigenen Story ist beispielsweise `progression: {sources:['kiste'], price:2, levelXp:10}` möglich. Quellen sind IDs von Auslösern. Der Preis liegt zwischen 1 und 6, der Stufenabstand zwischen 5 und 30. Bis zu sechs eigene Slots bleiben frei. Die Fähigkeit belegt B und schließt eigene Regeln mit abilityCooldown aus.

Übergebe etwa `PROGRESSION_ACTION.craft` als actions an gameplay.step. `state.story.inventory` enthält scrap, herbs, coins, tonics, weapon, armor, xp, level und defeated. Änderungen erscheinen als value-Ereignisse. Spielstände und Replays enthalten die Eingaben, die den Bestand deterministisch reproduzieren. Eine neue Partie startet auf Stufe eins. Kontoweite Speicherung ist Sache der aufrufenden Anwendung.

## Prüfung

`report.balance` vergleicht den Waffenpfad beim Gehen und den Rüstungspfad im Sprint bei 30, 60 und 120 Hz mit einem zusätzlichen Lauf bei 60 Hz ohne Inventaraktionen. Die Prüfung verlangt Sieg und Replay-Übereinstimmung, erreichbare Herstellung und Ausrüstung sowie die Zeit- und Lebensreserve des Spielplans. Sie belegt die Lösbarkeit der geprüften Wege. Aussagen zum subjektiven Schwierigkeitsgrad erfordern Spieltests mit Menschen.
