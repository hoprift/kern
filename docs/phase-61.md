# Phase 61 · Fahrgefühl und Bewegung mit Kern 0.14.0

## Racing

- Bei seitlichen Streifkontakten wächst der Rückstoß mit der Annäherungsgeschwindigkeit. Der feste Mindeststoß entfällt. Leitplanken werfen das Auto bei flachem Winkel weniger stark zurück.
- Beim Bremsen liegt etwas mehr Last auf der Vorderachse. Die TypeScript-Referenz und der Rust-Kern verwenden dieselbe Formel. Der Aufbau neigt sich beim Bremsen und Driften, die Federung dämpft das Ausfedern stärker und baut Restgeschwindigkeit am Anschlag ab.
- Die Vorderräder lenken innen stärker als außen. Sichtbares Gegenlenken hängt vom Schlupf ab. Die Kamera berücksichtigt zwei Punkte im Kurvenverlauf und federt nach Sprüngen sanfter zurück.
- Streckenhindernisse verwenden die seitliche Position des Fahrzeugs und die Lage des Hindernisses beim Überqueren mit der Front. Der Übergang über die Ziellinie ist berücksichtigt. Treffer und knappe Vorbeifahrten können sich gegenüber 0.13.0 ändern.

## Shooter

- Browser und Rust-Server unterteilen sehr weite horizontale Bewegungen in Abschnitte von maximal 17 cm. Über 64 notwendige Abschnitte führen zum Stopp. Bei einer Position innerhalb einer Box erfolgt die Korrektur über die nächste Seite. Tangentiale Geschwindigkeit bleibt erhalten.
- Der Antritt aus dem Stand ist direkter. Beim Umkehren nimmt die Bremskraft nahe dem Stillstand sanfter ab. Sprinttempo, Sprunghöhe und maximale Stufenhöhe bleiben unverändert.
- Die Kamera gleicht Stufen aufwärts und abwärts unterschiedlich aus. Der Sprint-Effekt im Sichtfeld folgt der geglätteten Geschwindigkeit. Geduckte Landungen verteilen den Kamerastoß über etwas mehr Zeit. Bei großen Höhenwechseln und beim Hochziehen folgt die Kamera direkt. Die Duellkarten verwenden weiterhin Boxen. Die Verbesserung an Steigungen betrifft gestufte Flächen. Frei geneigte Kollisionsflächen sind nicht Teil dieses Formats.
- Hände und Figur blenden beim Zielen schneller aus der Sprinthaltung aus. Die Schleichhaltung überlagert die Rutschbewegung der Hände weniger. Der Rückstoß klingt analytisch über die Zeit ab. Waffenschaden und Rückstoßmuster bleiben erhalten.

## Prüfung und Grenzen

- Kern bestand 186 Rust- und Dokumentationstests, 164 Node-Tests, 39 Validierungsprüfungen, die schnelle Qualitätsprüfung, beide Clippy-Ziele und die Playground-Browserläufe. Keine Modulzyklen.
- Racing bestand 145 Spieltests und 13 Serverprüfungen. Der erste Browserlauf registrierte unter paralleler Last einen zusätzlichen Reconnect. Der unveränderte Test bestand ohne die parallelen Browserläufe mit genau einer geplanten Wiederverbindung. Die Ursache bleibt offen.
- Shooter bestand 76 Node-Tests und 18 native Serverprüfungen. Der lokale Browsertest mit zwei Profilen prüfte Duelle, Wiederverbindung, Rückspiel, Hostwechsel und Solo-Rückkehr.
- Beide Projekte wurden mit dem zentralen Update-Befehl aktualisiert. Der Wechsel sollte bei Browser und Server gemeinsam erfolgen. Simulationsverläufe können sich gegenüber älteren Aufzeichnungen ändern. [Vergleich und Kosten](benchmarks.md). Die Tests ersetzen keine Beurteilung des Spielgefühls durch Spieler auf getrennten Geräten.
