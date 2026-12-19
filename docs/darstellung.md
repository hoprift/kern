# Darstellung und Spielgefühl · Kern 0.30.0

Im [Kern Playground](http://127.0.0.1:5173/?scene=game) unter **Level aus Forma → Spiel aus Prompt** eine Spielidee eingeben. Die Vorschau zeigt die gewählte Lichtstimmung. Mit **Mit Forma erstellen** die Welt und die Spielregeln prüfen lassen, anschließend mit P starten.

| Spielidee | Voreinstellung |
|---|---|
| Verteidige den Startpunkt in Marea gegen drei Wellen. | Tageslicht und Schulterkamera |
| Sammle unentdeckt drei Dokumente in Marea. | Dämmerung und kühle Farben |
| Zeitrennen mit vier Toren im Schnee. | Morgenlicht und Verfolgerkamera |
| Überlebe 30 Sekunden in der Wüste. | Abendlicht und warme Akzente |
| Überlebe 30 Sekunden bei Regen in Marea. | Regen, nasse Oberflächen und Wind |
| Schleichspiel in Marea bei Nacht und Nebel. | Nachtlicht und geringe Sichtweite |

## Bedienung

Bei **3D-Ton** in den Einstellungen den Klang für die laufende Sitzung aktivieren. Der Browser erzeugt die Geräusche lokal. Der Hörpunkt folgt der Kamera. Schritte und Landungen folgen der Figur und nutzen das Bodenmaterial aus dem Forma-Profil. Klanghöhe und Spritzgeräusche hängen von Untergrund und Wetter ab. Schuss, Schlag, Nachladen, Treffer und Missionsende haben eigene Signale. Gefiltertes Rauschen begleitet Wind und Regen. Die Lautstärke bleibt einstellbar.

Die vorhandene Kamerawahl bleibt während der Runde verfügbar. Bei einer Kampfmission wählt der Playground die Schulterperspektive, sofern der Prompt keine weite Kamera wünscht. V wechselt die Kamera. Bei hoher Laufgeschwindigkeit erweitert sich der Blickwinkel. Die Systemeinstellung für reduzierte Bewegung unterdrückt die zusätzliche Erschütterung, die Sichtfelderweiterung und die Trefferfunken.

Ein Treffer hält die Pose der Figur bis zu 50 Millisekunden. Eingaben, Kollisionen und die Spielzeit laufen weiter. Der Schaden erscheint beim getroffenen Gegner. Animationen für Rückstoß, Nachladen, Ausweichrolle, Landung und Treffer ergänzen die Skelettanimation des Mannequins. Die einfache Ersatzfigur hat kein Skelett.

## Einbindung

Der lokale Planer verwendet Schlüsselwörter und den erkannten Spielmodus. Das SDK exportiert `presentationFor(idea, mode, combat)`, `palettes` und den Typ `Presentation`. Die optionale Eigenschaft `GameDefinition.presentation` enthält look, hour, weather und shoulder. Unterstützt sind coast, alpine, sunset, dusk, night und storm sowie die Wetterwerte clear, mist und rain. Das Profil gilt für die aktive Mission und wird mit ihrer Definition im Replay gespeichert. Es verändert weder die Welt noch die Trefferregeln oder die Sichtprüfung der Gegner. Eine externe Darstellung kann diese Angaben selbst auswerten.

```powershell
node tools/engine-cli.ts forma_mission --mode prompt --prompt "Überlebe 30 Sekunden bei Regen in Marea."
node tools/mission148-browser.mjs --shots
```

Der Browsertest benötigt den laufenden lokalen Playground und Edge. Er aktiviert die Audioausgabe, prüft Kamerawahl und Sprint, Schaden, Ausrüstung, Alarm, Wetterauswahl, Paketimport und Replay. Er bewertet keine Klangqualität. Die Bilder unter .engine/phase148 verwenden feste Kamerapositionen für die Aufnahme.
