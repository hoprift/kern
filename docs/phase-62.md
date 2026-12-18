# Phase 62 · Klang und visuelle Effekte

Kern 0.15.0 bündelt Regeln für Ton und Partikel in der TypeScript-Laufzeit. Web Audio und Three.js bleiben in den Spielen. Die Effekte verändern weder Simulation und Replays noch Treffer, Schaden oder Netzwerkprotokoll.

1. **Richtung und Entfernung.** Racing berücksichtigt bei Vorbeifahrten die relative Geschwindigkeit, die Seite und den Abstand bis 45 m. Im Shooter bleiben gegnerische Schritte und Schüsse ortbar.
2. **Umgebung.** Der Tunneleffekt in Racing reagiert auf die Geschwindigkeit. Im Shooter bestimmt die Umgebung den Raumanteil. Eine Kollisionsabfrage zwischen den Spielern dämpft bei Deckung Pegel und Höhen für Schritte und Schüsse. Die Abfrage erfolgt pro Geräusch.
3. **Partikel.** Racing erzeugt beim Driften Rauch, auf losem Boden Staub und bei Nässe Gischt. Im Shooter teilen sich die Einschlagspartikel ein Instanzobjekt. Der Mündungsrauch verwendet eine gemeinsame Textur.
4. **Materialien.** Racing nutzt vorhandene Streckenabschnitte für Asphalt, Sand, Eis und Nässe. Im Duell prüft der Shooter bei nahen Einschlägen passende Forma-Meshes im Umkreis von 40 cm entlang des Schussstrahls. Holz und Metall werden aus Objektnamen abgeleitet. Unbekannte Flächen erhalten das Betonprofil. Schnee folgt der Bodenabfrage. Neue Modellnamen können eine Anpassung erfordern.
5. **Aktionen.** Boost und Landung lösen kurze Impulse aus. Zielen reduziert den Mündungseffekt. Bestätigte Eliminierungen bekommen einen farbigen Partikelschub. Reduzierte Bewegung deaktiviert diesen Zusatz und den Rauch. Es entstehen keine neuen Explosionswaffen.
6. **Grenzen.** Der Pool nutzt je nach Auflösung 40, 70 oder 100 Prozent seiner Plätze. Racing hat maximal 76 Reifensprites, der Shooter maximal 64 Einschlagspartikel mit 48 m Reichweite. Der Pool wird beim Wechsel zurückgesetzt. [Messungen](benchmarks.md) betreffen nur die CPU-Arbeit des Pools und das Audiosignal.
7. **Integration.** Beide Spiele binden dasselbe SDK-Archiv ein. Das Racing-Serverpaket und die eingebettete Kern-Version des Shooter-Servers werden gemeinsam mit den Clients aktualisiert. Für eine vollständige Rückkehr auf 0.14.0 gehören auch die damaligen Clients dazu (Kern 5cdfd3c, Racing 72f4a65, Shooter f3ff5fe).

## Prüfungen

- Kern nutzt die Workspace-Tests, Clippy für Host und WASM, Playground-Build und Browserlauf, Node-Tests, game_validate und die Modulzyklusprüfung.
- Racing prüft Fahrbahnwechsel, Boost, Landung, Dauerdrift und Reset in server/tests/feedback.test.mjs. Der Browserlauf prüft das lokale Mehrspielerspiel mit Wiederverbindung.
- Der Shooter prüft in feedback.test.js den Pool, eine Wand im Schallweg und Treffer auf das Fass in Momiji und den Frachtcontainer in Frostwerk. Für den Audiotest ohne Änderung der Vorschau dient `node check-audio.mjs --check`. Die Mehrspielerprüfung läuft lokal mit dem Rust-Server.
