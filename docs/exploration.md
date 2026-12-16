# Valley · Erkundung

In `examples/web-demo` mit `npm run dev` starten und die ausgegebene Adresse mit `/?scene=explore&run` öffnen. Im Playground heißt die Szene „Valley · Erkundung“.

| Eingabe | Zu Fuß | Im Auto |
| --- | --- | --- |
| WASD | Kamerarelativ gehen | Lenken, beschleunigen, bremsen und rückwärts fahren |
| Umschalt / C | Rennen / ducken | – |
| Leertaste | Springen | Handbremse |
| E | In der Nähe einsteigen | Bei weniger als 0,5 m/s auf einer freien Seite aussteigen |
| R / P | Neu starten / Pause | Neu starten / Pause |

Die Maus dreht beim Ziehen die Kamera. Regen und 3D-Ton lassen sich über Esc einschalten. Einstellungen gelten für alle Szenen.

## Aufbau und Grenzen

- **M17** Die Reibung am Kontaktpunkt überträgt Drehimpulse. Kugeln rollen ohne zusätzlichen Rollwiderstand. Kisten verwenden eine angenäherte Trägheit, die Form für die Kollision bleibt achsenparallel. Figuren weichen einander horizontal aus. Auf engem Raum können Überschneidungen bleiben. Für das Auto gilt eine vereinfachte Grundfläche ohne gegenseitige Impulsübertragung mit Fußgängern.
- **M18–19** `spatial-audio.ts` erzeugt synthetische Geräusche mit Web Audio. Motor, Schritte, Türen und Aufprall haben räumliche Quellen. Rauch, Staub, Funken und Regen verwenden je einen Pool mit 512 Punkten. Zufällige Streuung betrifft nur die Darstellung.
- **M20** `animation/blend.ts` mischt Idle, Walk und Run anhand der Geschwindigkeit und gleicht die Schrittphasen an. Sprünge bleiben im Animationsgraphen. Der NPC hebt in der Nähe die Hand über die vorhandene Zwei-Knochen-IK.
- **M21** `explore.rs` sucht auf einem lokalen Raster mit 21 × 21 Zellen per Breitensuche einen begehbaren Patrouillenweg. Der NPC pendelt darauf. Seit M26 plant die Figur bei blockiertem Weg um Spieler und Auto herum.
- **M22** Das optionale Profil Touring nähert die Geradeausfahrt an die M15-Werte an. Im Racing-Playground kann man es separat auswählen. Streckenführung, Driftbonus und Nitro des Online-Spiels bleiben eigenständig.
- **M23** Das lesende MCP-Werkzeug `explore_check` startet die echte Valley-Simulation ohne Renderer. Es prüft Einstieg, Fahrt, gesperrten Ausstieg, Bremsen, Aussteigen, Gehen und die Bewegung des NPC. Der Integrationstest vergleicht zwei Durchläufe. Das Werkzeug prüft keine audiovisuelle Ausgabe.
- **M24** `scenes/explore.ts` verbindet die Module auf `mediterranean-valley@1`. `explorationLayout` dreht das Auto am Spawn um und versetzt es zehn Meter in Richtung +Z, damit Brunnen und Baum die Kamera freigeben. Die Weltdateien und die alte Forma-Szene bleiben unverändert. Aktion 16 wechselt im Rust-Kern zwischen Figur und Auto. Seit M35 lassen sich Fahrt und Fußweg als [gemeinsames Replay](integration.md) aufnehmen, exportieren und prüfen.
