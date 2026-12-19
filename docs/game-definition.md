# Spiele aus Daten · Version 1

Ab 0.26.0 ermöglichen [Forma-Missionen](forma-mission.md) auch Runden zu Fuß mit festgeschriebener Weltrevision und vollständigem Manifest-Hash. Der Start und alle Ziele kommen dabei aus Forma.

Ab 0.24.0 ergänzt [combat](combat.md) optionale Gegner und Waffen. Die Vorlage sentinels zeigt die vollständige Konfiguration.

Im Kern Playground unter **Spiele · Definitionen** (`?scene=game`) ein Beispiel wählen, mit P starten und mit R zurücksetzen. WASD bewegt die Figur oder steuert das Fahrzeug. E benutzt den ersten verfügbaren Schalter. Leertaste springt oder bremst. JSON speichern exportiert die aktuelle Definition. JSON laden akzeptiert eine Definition oder ein gespeichertes Spieldokument bis 128 KiB.

## Kleines Beispiel

```json
{
  "version": 1,
  "title": "Schlüssel",
  "objective": "Sammle den Schlüssel und benutze E im Ziel.",
  "seconds": 45,
  "world": "arena",
  "resource": "Schlüssel",
  "player": {"controller":"character","camera":"third-person","health":3},
  "objects": [
    {"id":"key","kind":"pickup","center":[0,1,-4],"half":[1,2,1],"trigger":{"on":"enter","grant":1}},
    {"id":"goal","kind":"finish","center":[0,1,-8],"half":[2,2,1],"trigger":{"on":"use","cost":1,"end":"win"}}
  ]
}
```

## Erstellung über CLI und MCP

```powershell
node tools/engine-cli.ts game_definition
node tools/engine-cli.ts game_definition --example vault
node tools/engine-cli.ts game_definition --file spiel.json --id demo.key --expectedRevision 0 --dryRun
node tools/engine-cli.ts game_definition --file spiel.json --id demo.key --expectedRevision 0
node tools/engine-cli.ts game_definition --id demo.key
```

MCP verwendet denselben Namen und erhält das Objekt in `definition` anstelle eines Dateipfads. Ein Agent kann mit `example` aus sprint, vault oder parkour eine Vorlage lesen und eine geänderte Definition ohne ID prüfen. Schreiben unter `content/games` erfordert ID und erwartete Revision, bei Neuanlage 0. Bei Fehlern den angegebenen Feldpfad korrigieren. Die Prüfung umfasst Schema, Referenzen, mögliche Quellen für Ressourcen und Punkte, Aufbau und einen Simulationstick. Sie beweist weder begehbare Wege noch eine gewinnbare Reihenfolge aller Ausgaben.

## Regeln

- Ein Spieler, eine benannte Ressource, 1 bis 3600 Sekunden, 1 bis 32 Objekte mit eindeutigen IDs und mindestens ein Sieg. Die Arena reicht in X und Z jeweils von −80 bis 80 Metern. Optionales `player.spawn` gibt den Bodenpunkt an. Figuren starten Richtung −Z, Fahrzeuge Richtung +Z. Kameras heißen `third-person` für Figuren, `vehicle.chase` für Fahrzeuge oder `top`.
- Alternativ verweist `world` auf eine registrierte Forma-Revision wie `sh-momiji@4`. Dann gilt der Fahrzeugstart der Karte. Ein Objekt kann anstelle von `center` die ID eines `marker` angeben. Physische Wände und Türen als zusätzliche Objekte unterstützt nur die Arena.
- `center` und `half` sind Mittelpunkt und Halbausdehnungen in Metern, jeweils [X,Y,Z]. Bei `wall` und `door` sind es feste Kollisionskörper ohne Trigger. Für `pickup`, `switch`, `gate`, `hazard` und `finish` prüft der Core den Spielerursprung am Tickende gegen das achsenparallele Volumen. Sehr dünne Zonen können bei hohem Tempo übersprungen werden.
- `on` reagiert auf Betreten (enter), Verlassen (exit) oder Tastendruck im Volumen (use). Halten löst keine weiteren Aktionen aus. Standard ist einmalig. `once:false` erlaubt Wiederholungen außer bei Sammelobjekten und Türöffnern.
- `requires` benennt frühere Trigger, `minScore` die Mindestpunktzahl und `cost` den Verbrauch. `points` erhöht Punkte, `grant` den Bestand, `health` heilt bis zum Startwert oder verursacht bei negativem Wert Schaden. `open` entfernt die referenzierte Tür und ihren Collider. `respawn:true` versetzt den Spieler an den Start und behält seinen Fortschritt.
- Die Reihenfolge in der Liste entscheidet bei Gleichzeitigkeit. Null Lebenspunkte haben Vorrang vor `end` (win oder lose) im selben Trigger. Ein Ergebnis im letzten Tick gilt vor dem Zeitlimit.

## SDK und Replays

Ab Kern 0.23.0 prüft `parseGame(value)` die Definition. `kern.game(definition, 60, world)` erzeugt eine Sitzung, bei der Arena entfällt world. Die Eingabemaske enthält bei Benutzung `USE`. `gameStatus()` liefert phase, elapsed in Ticks, health, score, resource, fired, inside, usable und last. Die drei Masken verwenden die Reihenfolge der Trigger ohne solide Körper. last zählt ab 1 und ist vor dem ersten Ereignis 0. Replays speichern die Definition und gegebenenfalls den Weltschlüssel. Die passende Forma-Revision muss verfügbar bleiben.

Browserprüfung mit laufendem Playground auf Port 5173 über `node tools/game114-browser.mjs --shots`. Das lokale Prüfskript verwendet Edge und die im benachbarten Shooter installierte Playwright-Version ausschließlich lesend.
