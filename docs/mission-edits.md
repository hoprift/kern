# Spiele per Folgeprompt ändern · Kern 0.31.0

## Playground

1. Im lokalen Playground **Spiele · Definitionen → Level aus Forma → Spiel aus Prompt** wählen. Als Beispiel eignet sich „Verteidige den Startpunkt in Marea gegen drei Wellen.“
2. Unter **Spiel ändern** eingeben „Mach die Gegner aggressiver, füge zwei weitere Wellen hinzu und lass die Mission nachts stattfinden. Behalte meine bisherige Welt.“
3. **Änderung prüfen** zeigt erkannte Änderungen und Testergebnisse. Die aktive Version bleibt bis **Übernehmen** spielbar. **Verwerfen** entfernt die Vorschau.
4. **Rückgängig** öffnet die Elternversion, **Wiederholen** den jüngsten direkten Nachfolger. Über **Version laden** ist jeder Zweig erreichbar. Änderungen an einer früheren Version erhalten die bisherigen Nachfolger.

**Lokale Projekte** verwendet IndexedDB im aktuellen Browserprofil und unter der aktuellen Adresse. Ein Versionswechsel startet die Mission neu. Gespeichert werden Spielpakete und Bearbeitungsverlauf. Der Fortschritt innerhalb einer laufenden Runde geht beim Wechsel verloren. **Paket speichern** exportiert die ausgewählte Fassung mit ihrem Promptpfad. Import startet ein eigenes Projekt. Bei gleichzeitigem Bearbeiten in mehreren Tabs muss der ältere Tab das Projekt neu öffnen.

## Umfang

Der lokale Parser erkennt ausgewählte deutsche Formulierungen. Die Vorschau zeigt, welche Teile eines Satzes er erkannt hat. Ein Pfad umfasst bis zu 32 Folgeprompts mit jeweils bis zu 400 Zeichen. Die Spielart bleibt erhalten.

- Mengen absolut oder relativ angeben, etwa „5 Wellen“, „zwei weitere Wellen“, „eine Welle weniger“ oder „30 Sekunden mehr“.
- Je nach Spielart Wachen, Sammelobjekte, Tore, Reihenfolge, Schwierigkeit, Gegnerverhalten, Munition, Medikits, Boosts oder Doppelsprung anpassen. „Aggressiver“ erhöht Tempo und Sichtweite und verkürzt die Angriffsankündigung.
- Licht, Wetter, Kamera und Titel ändern, etwa „Nacht mit Nebel“, „Schulterkamera“ oder `Titel "Hafenwache"`.
- Für räumliche Änderungen wie „Füge einen See und eine Bank hinzu“ braucht der lokale Forma-Worker das zuvor ausgegebene Studio-Layout in `.engine/forma-layouts`. Nur Forma erzeugt Geometrie, Marker und Props. Bei Marea und fehlendem lokalem Layout bleiben Änderungen ohne Weltumbau möglich. Ein exportiertes Spielpaket enthält kein Studio-Layout.

## Werkzeuge

```powershell
$start = node tools/engine-cli.ts forma_mission --mode prompt --prompt "Sammle zwei Pakete in einer Welt mit Straße" --save | ConvertFrom-Json
$name = Split-Path $start.file -Leaf
node tools/engine-cli.ts forma_mission --base $name --prompt "Füge einen See und eine Bank hinzu und mach es Abend" --save
```

MCP verwendet dieselben Felder `base`, `prompt` und `save`. Die Basis ist ein Dateiname aus `.engine/forma-games`. Ohne `save` wird kein neues Spielpaket gespeichert. Ein Forma-Export kann ein lokales Layout im Cache hinterlegen.

Im SDK berechnet `reviseMission` den Plan. `reviseBundle` verwendet für Regeländerungen dieselben Weltdateien und ruft bei räumlichen Änderungen den übergebenen Forma-Export auf. Beide Versionen mit `prepareMission` prüfen und mit `compareMissions` vergleichen. Kern prüft Siege und Replays bei 30, 60 und 120 Hz. Fehlende Prüfläufe, verlorene alternative Siege oder veränderte Replay-Hashes bei gleichen Spielregeln verhindern die Freigabe. Weniger Restleben, sinkende Zeitreserve und entfallene Umwege erscheinen als Hinweise.
