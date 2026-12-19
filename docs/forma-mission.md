# Level aus Forma · Kern 0.31.0

Bestehende Prompt-Spiele lassen sich mit [Folgeprompts](mission-edits.md) weiterentwickeln.

Wünsche zu Kamera, Tageszeit und Wetter fließen in ein [Darstellungsprofil](darstellung.md) ein.

Zusätzlich können Prompts [Spielprofile mit Fähigkeiten und Wellen](spielprofile.md) aktivieren.

## Spiel aus Prompt

Unter **Spiele · Definitionen → Level aus Forma → Spiel aus Prompt** eine Spielidee eingeben und die Vorschau prüfen. **Mit Forma erstellen** fordert die Welt an. Nach erfolgreicher Prüfung zeigt der Playground den Auftrag. P startet, WASD bewegt die Figur, E sammelt und schließt die Mission ab, F greift an und R startet neu. Gespeicherte Pakete enthalten die Spielidee im Klartext.

| Beispiel | Spielregel |
|---|---|
| Leichter Ziellauf mit vier Toren in einer Welt mit See und Straße | Vier Ziele durchlaufen |
| Sammle zwei Pakete in Marea ohne Gegner | Beide Pakete am Ausgang abliefern |
| Sammle drei gestohlene Gegenstände in einer mediterranen Küstenstadt und entkomme zwei Wachen | Am letzten Fundort erneut E drücken |
| Sammle zwei Artefakte oder besiege zwei Wachen in der Wüste | Einer von zwei geprüften Siegen genügt |
| Sammle zwei Münzen und besiege zwei Wachen im Schnee | Der Ausgang erfordert beide Aufgaben |

```powershell
node tools/engine-cli.ts forma_mission --mode prompt --prompt "Besiege drei Wachen im Schnee in 30 Sekunden" --save
```

MCP verwendet denselben Modus und prompt. Im SDK liefert die benannte Funktion `planMission(idea)` den Plan mit worldPrompt. Die Anwendung übergibt diesen Weltauftrag an Forma und lädt den verifizierten Export wie unten beschrieben. Anschließend erzeugt `kern.prepareMission(world, {mode:'prompt', idea})` Regeln, Bericht und Replays. Das Zeitlimit gehört in die Spielidee. Die übrigen Modi bleiben unverändert.

Der lokale Planer erkennt einen begrenzten Wortschatz für Einzelspieler zu Fuß. Er kann Details einer freien Beschreibung übergehen. Die Vorschau zeigt die Interpretation. Marea ist ein festes Paket mit drei Zielmarkern. Ein Hafenwunsch wählt diese Küstenwelt, garantiert aber keinen bestimmten Hafenstandort. Frostpine Pass, Copper Bend und Meadow können über den vorhandenen Forma-Worker passende Marker erhalten. Für Aufgaben gibt es bis zu zehn Sammelstellen einer Ressourcenart und zwölf Wachen. Die Mengen stehen direkt vor dem Gegenstand oder vor einem einzelnen Adjektiv. Neue Objekte und Positionen legt ausschließlich Forma fest.

Der Bericht enthält den ursprünglichen plan, die Änderungen in changes und die niedrigste verbleibende Gesundheit der regulären Prüfläufe in health. Die endgültigen Regeln stehen in definition. Bei Zeitüberschreitung wird das Limit erhöht. Leicht, normal und schwer verlangen mindestens acht, fünf und zwei Sekunden Reserve sowie 50, 25 und zehn Restleben. Bei zu hohem Schaden wird dieser halbiert. Blockierte Patrouillen können auf Wachdienst am selben Startmarker wechseln. Jede Änderung löst einen neuen Test aus. Nach höchstens acht Versuchen, bei fehlenden Markern oder unpassierbaren Wegen wird die Mission abgelehnt. Die Prüfläufe messen die Lösbarkeit für den Bot. Der tatsächliche Schwierigkeitsgrad für Spieler kann abweichen.

Mit `node tools/mission135-browser.mjs --shots` lassen sich vier Prompts, der Abschluss eines Ziellaufs, Paketimport und Replay in Edge prüfen.

## Aufgabenverteilung

Forma erstellt die Welt. Dazu gehören Grundriss, Gelände, Straßen, Fußwege, Modelle, Props, Platzierungen, Materialien, Kollisionen, Start und Ziele. Der lokale Entwicklungsserver übergibt die Texteingabe an den vorhandenen Forma-Worker `tools/studio-account.ts`. Die Vorgaben für die Welt bestimmt dessen eigener Befehlsumfang. Bei fehlenden Markern oder unpassierbaren Wegen wird der Entwurf abgelehnt. Korrekturen am Level erfolgen in Forma.

Kern verwendet den geprüften Export. Es bindet Punkte, Reihenfolge, Zeitlimit und Sieg an die Marker. Die Figur ist dynamisch. Die Orientierungshilfe mit Entfernung ist Teil der Bildschirmoberfläche. Kern fügt der Forma-Szene weder Tore noch einen Ersatzboden oder Dekoration hinzu. Die ältere Testarena aus Block 3 bleibt als getrennte Testfunktion verfügbar.

## Im Kern Playground

1. Im Verzeichnis examples/web-demo den Entwicklungsserver mit `npm run dev` starten. Der lokale Worker benötigt Node mit node:sqlite und das installierte Forma-Projekt. Standard ist das Nachbarverzeichnis agent-threejs-os. Alternativ FORMA_ROOT auf das Forma-Verzeichnis setzen.
2. Unter [Spiele · Definitionen](http://127.0.0.1:5173/?scene=game) im Abschnitt **Level aus Forma** etwa **Frostpine Pass**, **Copper Bend**, **Marea** oder **Welt mit Straße, Fußweg, Hügel, See, Bank und vier Toren** eingeben.
3. **Mit Forma erstellen** aufrufen. Nach der Prüfung startet P die Runde. WASD steuert die Figur, R startet neu.
4. Über **Paket speichern** die Welt und Regeloptionen als JSON sichern. **Lauf speichern** liefert das verifizierte 60-Hz-Replay. Bei erfolgreichem Alternativlauf ist auch **Umweg speichern** verfügbar. Vor einer späteren Wiedergabe das zugehörige Paket erneut laden.

Die Erstellung im Browser funktioniert auf dem lokalen HTTP-Entwicklungsserver. Ein statischer Build kann Pakete importieren. Aus dem Export werden nur Dateien und Pin mit Regeloptionen weitergegeben. Der Browser verwendet das mit Kern ausgelieferte Forma-Lademodul. Die Welt wird im Arbeitsspeicher gehalten. Das zuletzt geladene Paket wird beim Wechsel zu einer neuen Forma-Mission ersetzt. Bestehende Studio-Konten und die registrierten Kopien unter worlds bleiben unverändert.

## Infiltration

Im Playground den Modus **Infiltration** wählen. P startet, E interagiert, F greift an. Die ersten Ziele liefern je einen Schlüssel und zehn Punkte. Das letzte Ziel ist der Ausgang. Bei fester Reihenfolge schaltet jeder Schlüssel den nächsten frei. Wer alle Schlüssel am Ausgang einsetzt, erhält 150 Punkte. Alternativ geben besiegte Wachen je 200 Punkte. Nach dem letzten Sieg kann man den Ausgang auch ohne Schlüssel für 50 weitere Punkte benutzen. Sind beide Wege offen, werden zuerst die Schlüssel eingesetzt.

```powershell
node tools/engine-cli.ts forma_mission --prompt "Frostpine Pass" --mode infiltration --barrier object28 --save
```

Der optionale Parameter barrier bindet ein vorhandenes Zaunsegment in dieser Welt. Der erste Schlüssel blendet es aus und gibt den Weg durch das Segment frei. Beim Betreten des Ausgangs wird es wiederhergestellt, sofern die Figur die Fläche freigibt. Die Form und Lage des Zauns stammen aus Forma. Der Zaun ist in diesem Beispiel für den Sieg entbehrlich.

Im SDK und über MCP sind eigene Wachpunkte möglich. Der Modus verwendet alle 2 bis 12 Ziele. Die Zielanzahl target betrifft den Ziellauf. Ohne guards patrouillieren bis zu drei Wachen vom jeweiligen Schlüssel zum nächsten Marker. Die Auswahl der Marker ist eine Spielregel. Die exportierten Positionen bleiben unverändert.

```ts
const mission = kern.prepareMission(world, {
  mode: 'infiltration', guards: [{spawn: 'gate1', patrol: 'gate2'}]
})
```

Eine eigene Spieldefinition kann etwa eine Kiste über `prop` anstelle von `marker` als Interaktionszentrum wählen. Eine Regel mit `on: 'use'`, `grant: 1` und `hideProp` mit derselben ID nimmt sie einmalig ins Inventar auf. Für ein abschließbares Tor kann eine Regel mit `cost: 1` dessen ID als hideProp verwenden. Eine spätere Regel mit showProp muss die öffnende Aktion in requires nennen. Pro ID ist jeweils eine Öffnung und Schließung möglich. Schaltbare Props benötigen eine eigene Boxkollision ohne Neigung und ein separat adressierbares Modell. Die Wachen benötigen ein Geländeprofil mit begehbaren Flächen.

Der Bericht enthält tests für den Schlüssellauf und combatTests für den Kampflauf. Der Bot verwendet beim Kampf keine Schlüssel. Beide Varianten müssen bei 30, 60 und 120 Hz die erwartete Abschlussregel auslösen. Über **Kampf speichern** lässt sich das zweite 60-Hz-Replay sichern. `node tools/mission130-browser.mjs --shots` prüft die Interaktion, den Paketimport und das Kampfreplay im Playground.

## Werkzeuge und SDK

```powershell
node tools/engine-cli.ts forma_mission --prompt "Copper Bend" --seconds 60 --save
```

MCP bietet `forma_mission` mit prompt, seconds und save. Ohne save bleibt das Ergebnis eine Vorschau. Mit save liegt das importierbare Paket im lokalen Verzeichnis .engine/forma-games. Der Weltschlüssel enthält ID, Revision und Manifest-Hash. Die lokalen Replay-Werkzeuge lösen die Paketdatei über den Hash auf.

SDK-Aufruf mit einer bereits über `kern.loadForma` geprüften Welt

```ts
const mission = kern.prepareMission(world, {ordered: false, target: 2, seconds: 90})
const game = kern.game(mission.definition, 60, world)
```

Die Sitzung nach Verwendung mit `game.dispose()` freigeben. Die SDK-Funktion benötigt genau einen spawn und 1 bis 12 goal-Marker mit Größe. Die Reihenfolge folgt standardmäßig dem Export. Freie Reihenfolge erlaubt verschiedene Wege. Der Bot wählt dann jeweils das nächste Ziel nach Luftlinie. Die Auswahl der erforderlichen Anzahl verändert keine Marker.

## Aussage der Tests

Die Prüfung untersucht Start, Zielgrößen und Überlappungen, Bodenhöhe, Wasser, Hindernisse und die begehbaren Verbindungen auf dem vorhandenen Forma-Profil. Der lokale Suchradius ist auf 64 Meter begrenzt. Der Bericht enthält Weglänge, Anstieg, Richtungswechsel, beidseitig enge Stichproben bei einem Meter Seitenabstand und die Zeitreserve des langsamsten Bot-Laufs.

Der Bot läuft mit normalen Eingaben in getrennten Simulationen bei 30, 60 und 120 Hz. Jeder Lauf muss gewinnen und die Replay-Prüfung bestehen. Für eine Alternative wird bei ausreichend langen Abschnitten die Wegmitte nur während der Suche virtuell gesperrt. Der Umweg muss im unveränderten Level bei 60 Hz zum Sieg führen. Das belegt einen alternativen Lauf und garantiert keine vollständig getrennten Korridore. Die Bot-Prüfung endet nach maximal 180 simulierten Sekunden. Die Laufzeit und der Platzbedarf sind Hinweise für die Gestaltung und keine Messung des subjektiven Schwierigkeitsgrads.

`node tools/forma126-browser.mjs --shots` prüft die vier Beispiele mit laufendem Entwicklungsserver, Edge und der vorhandenen Playwright-Installation. Screenshots werden in .engine/phase126 abgelegt.
