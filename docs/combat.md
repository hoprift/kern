# Gegner und Kampf · Kern 0.27.0

Auf [Forma-Gelände](forma-mission.md) verweisen spawnMarker und patrolMarker auf vorhandene Marker. Die zugehörigen XZ-Werte müssen genau übereinstimmen. Der Core prüft bei Bewegung die Begehbarkeit, Höhenunterschiede und Hindernisse. Die Sichtprüfung verwendet einen Strahl zwischen beiden Figuren. Die SDK-Ausgabe enthält auch die Höhe y. Das bisherige Arena-Beispiel funktioniert weiter.

Im [Spieldefinitionsformat](game-definition.md) aktiviert das optionale Feld `combat` Gegner für eine Figur in der flachen Arena. Die Beispiele ohne dieses Feld behalten ihre Simulation und ihre Replay-Hashes. Im Playground unter **Spiele · Definitionen** die **Wächterhalle** wählen. P startet, F oder Gamepad-Taste 3 greift an, R startet neu. Halten wiederholt den Angriff, sobald die Waffe bereit ist.

## Vorlage und Werkzeuge

```powershell
node tools/engine-cli.ts game_definition --example sentinels
node tools/engine-cli.ts game_definition --example sentinels --id demo.guards --expectedRevision 0 --dryRun
```

MCP bietet dieselbe Vorlage unter `game_definition`. Zum Variieren die zurückgegebene Definition bearbeiten und im Feld `definition` erneut prüfen. Beispiel für das Feld `combat` innerhalb einer Definition der Version 1

```json
{
  "clear": true,
  "weapon": {"range":7, "damage":20, "cooldownMs":360},
  "enemies": [
    {
      "id":"guard", "spawn":[-2,-6], "patrol":[2,-6],
      "speed":2.4, "sight":10, "health":60, "range":2,
      "damage":15, "windupMs":650, "cooldownMs":900, "reward":50
    }
  ]
}
```

- Ein bis zwölf Gegner mit eindeutigen IDs. Start und optionaler Patrouillenpunkt sind XZ-Paare in Metern innerhalb ±79. Die Geschwindigkeit reicht von 0,1 bis 12 m/s. Ohne Patrouillenpunkt bewacht der Gegner den Start.
- Sichtweite bis 60 m, mindestens so groß wie die Reichweite der Waffe (0,5 bis 40 m). Sicht ist rundum. Wände und Türen blockieren die Sichtlinie in der horizontalen Projektion. Die bodengebundene Wegsuche berücksichtigt 40 cm Abstand, ein Raster von 1 m und geöffnete Türen. Enge Passagen können unpassierbar sein. Gegner sind kinematische Agenten ohne feste Kollision mit der Spielfigur.
- Bei Sichtkontakt folgt der Gegner dem Spieler. Bei Sichtverlust sucht er zwei Sekunden am letzten bekannten Ort und kehrt zurück. Die Patrouille führt hin und zurück. Die feste Reihenfolge der Agenten entscheidet bei gleichen Entfernungen.
- Die Spielfigur trifft den nächsten sichtbaren Gegner in Reichweite sofort. Gegner kündigen ihren Angriff für 50 bis 10000 ms an. Der rote Ring zeigt die Reichweite. Beim Auslösen werden Sicht und Abstand erneut geprüft. Ausweichen führt zum Fehlschlag. Abklingzeiten von 50 bis 60000 ms werden auf ganze Ticks aufgerundet.
- Der Spieler greift zuerst an. Besiegte Gegner vergeben ihre Belohnung in Punkten einmalig. Bei null Lebenspunkten endet der Lauf vor der Auswertung der übrigen Auslöser. Mit `clear:true` sind alle Sieg-Auslöser gesperrt, solange Gegner leben. Ein bereits betretenes Ziel mit enter reagiert bei Freigabe. Ein Sieg-Auslöser bleibt erforderlich.

## SDK und Prüfung

Die Sitzung aus `kern.game(definition)` akzeptiert das exportierte Aktionsbit `ATTACK`. `combatStatus()` liefert null oder die verbleibende Abklingzeit in Ticks, das zuletzt getroffene Ziel und eine Liste mit ID, XZ-Position, Lebenspunkten, Zustand, Restzeit und Trefferblitz. Zustände sind guard, patrol, chase, search, return, windup, recover, down und miss. `gameStatus()` liefert wie bisher Spielerwerte und Ergebnis. Die Simulation läuft im festen Rust-Tick. Gegnerzustände und Wegpunkte fließen in die Replay-Prüfung ein.

Browserprüfung mit laufendem Playground auf Port 5173 über `node tools/combat118-browser.mjs --shots`. Sie nutzt Edge und liest die benachbarte Playwright-Installation. Die Bilder landen lokal in `.engine/phase118`.
