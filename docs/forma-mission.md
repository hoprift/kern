# Level aus Forma · Kern 0.26.0

## Aufgabenverteilung

Forma erstellt die Welt. Dazu gehören Grundriss, Gelände, Straßen, Fußwege, Modelle, Props, Platzierungen, Materialien, Kollisionen, Start und Ziele. Der lokale Entwicklungsserver übergibt die Texteingabe an den vorhandenen Forma-Worker `tools/studio-account.ts`. Die Vorgaben für die Welt bestimmt dessen eigener Befehlsumfang. Bei fehlenden Markern oder unpassierbaren Wegen wird der Entwurf abgelehnt. Korrekturen am Level erfolgen in Forma.

Kern verwendet den geprüften Export. Es bindet Punkte, Reihenfolge, Zeitlimit und Sieg an die Marker. Die Figur ist dynamisch. Die Orientierungshilfe mit Entfernung ist Teil der Bildschirmoberfläche. Kern fügt der Forma-Szene weder Tore noch einen Ersatzboden oder Dekoration hinzu. Die ältere Testarena aus Block 3 bleibt als getrennte Testfunktion verfügbar.

## Im Kern Playground

1. Im Verzeichnis examples/web-demo den Entwicklungsserver mit `npm run dev` starten. Der lokale Worker benötigt Node mit node:sqlite und das installierte Forma-Projekt. Standard ist das Nachbarverzeichnis agent-threejs-os. Alternativ FORMA_ROOT auf das Forma-Verzeichnis setzen.
2. Unter [Spiele · Definitionen](http://127.0.0.1:5173/?scene=game) im Abschnitt **Level aus Forma** etwa **Frostpine Pass**, **Copper Bend**, **Marea** oder **Welt mit Straße, Fußweg, Hügel, See, Bank und vier Toren** eingeben.
3. **Mit Forma erstellen** aufrufen. Nach der Prüfung startet P die Runde. WASD steuert die Figur, R startet neu.
4. Über **Paket speichern** die Welt und Regeloptionen als JSON sichern. **Lauf speichern** liefert das verifizierte 60-Hz-Replay. Bei erfolgreichem Alternativlauf ist auch **Umweg speichern** verfügbar. Vor einer späteren Wiedergabe das zugehörige Paket erneut laden.

Die Erstellung im Browser funktioniert auf dem lokalen HTTP-Entwicklungsserver. Ein statischer Build kann Pakete importieren. Aus dem Export werden nur Dateien und Pin mit Regeloptionen weitergegeben. Der Browser verwendet das mit Kern ausgelieferte Forma-Lademodul. Die Welt wird im Arbeitsspeicher gehalten. Das zuletzt geladene Paket wird beim Wechsel zu einer neuen Forma-Mission ersetzt. Bestehende Studio-Konten und die registrierten Kopien unter worlds bleiben unverändert.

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
