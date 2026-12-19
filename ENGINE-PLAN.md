# Kern – Entwicklungsplan

**Stand · Blöcke 15 bis 24 · Kern 0.37.0**

[Bestandsprüfung und Erweiterungen](docs/extensions.md) dokumentieren Spielprofile, Objektinteraktionen, Teamregeln, Darstellung und Qualitätsprüfung.

## Block 14 · Fortschritt pro Partie

[Inventar, Handel und Fähigkeiten](docs/progression.md) erweitern den deterministischen Missionszustand und nutzen die vorhandene Story-Übertragung. Forma und Sandbox bleiben unabhängig.

## Block 13 · Kombinierbare Spielziele

[Spielpläne](docs/blueprint.md) beschreiben Aufträge, Gegner und Finale. Kern validiert und simuliert den Ablauf, Forma liefert die Welt. Die Sandbox behält die Auslieferung.

## Block 12 · NPCs und Eskorten

[Personen und Wachen](docs/npcs.md) nutzen die Navigation der Engine. Die Simulation läuft im festen Rust-Tick. Forma liefert die räumlichen Bindungen und die Sandbox erhält die Ergebnisse über das SDK.

| Phase | Aufgabe |
|---|---|
| 171 | NPCs an vorhandene Auslöser binden und Zustände gebündelt ausgeben |
| 172 | Neutrale Personen, Verbündete und feindliche Wachen unterscheiden |
| 173 | Blickrichtung, Sichtfeld und Geräusche auswerten |
| 174 | Navigation mit Ausweichen und Gruppenabständen verbinden |
| 175 | Patrouille, Verfolgung, Suche, Flucht und Deckung unterstützen |
| 176 | Begleiter befreien und zur Evakuierung führen |
| 177 | Sichtungen und Geräusche innerhalb von Wachgruppen melden |
| 178 | Verhalten, Zustandswiederherstellung, SDK und Replays prüfen |

## Block 11 · Mehrstufige Missionen

[Regeln und Inventar](docs/story.md) ergänzen die Gameplay-Schnittstelle. Rust wertet den Ablauf im festen Zeitschritt aus. Die Welt und ihre räumlichen Bindungen stammen aus Forma.

| Phase | Aufgabe |
|---|---|
| 163 | Missionsweite und phasenlokale Werte verwalten |
| 164 | Bedingungen und Aktionen kombinieren |
| 165 | Aufeinanderfolgende Aufgaben mit eigenen Zielen umsetzen |
| 166 | Mehrere Gegenstandsarten mit Bestandsgrenzen verbuchen |
| 167 | Fähigkeiten mit Abklingzeit und zeitlich begrenzten Effekten unterstützen |
| 168 | Gegnerverhalten pro Phase umschalten |
| 169 | Auslöser, Regeln und Folgeereignisse verbinden |
| 170 | Regeln prüfen und die Rettungsmission mit Replays testen |

## Block 10 · Gemeinsame Gameplay-Schnittstelle

Die [Gameplay-Schnittstelle](docs/gameplay.md) stellt der Sandbox Einzelspielerlogik zur Verfügung. Forma liefert die Welt. Die Sandbox verantwortet Einbettung und Auslieferung.

| Phase | Aufgabe |
|---|---|
| 155 | Spieldefinitionen und vorhandene Studio-Markerrunden über einen gemeinsamen Einstieg laden |
| 156 | Eingabe, feste Ticks, Pause, Neustart und Sitzungsende vereinheitlichen |
| 157 | Signale, Auslösungen und Zustandsänderungen pro Tick bündeln |
| 158 | Alternative Voraussetzungen und Mindestleben mit Siegbedingungen kombinieren |
| 159 | Spielstände reproduzieren und per Zustands-Hash prüfen |
| 160 | Figur, Fahrzeug, Kampf, Ausrüstung und Transformationen im SDK bereitstellen |
| 161 | Unabhängigen Verbraucher in Node und Browser prüfen |
| 162 | Versionsgrenzen und Integrationsvertrag dokumentieren |

## Block 9 · Spiele per Prompt weiterentwickeln

[Folgeprompts](docs/mission-edits.md) bearbeiten einen bestehenden Spielstand im Editor. Erst nach Vorschau und Bestätigung wird eine neue Projektversion aktiv.

| Phase | Aufgabe |
|---|---|
| 149 | Ausgangsidee und Folgeprompts in Reihenfolge auswerten |
| 150 | Regeln, Gegner, Ziele, Ausrüstung und Darstellung gezielt ändern |
| 151 | Räumliche Änderungen an das ursprüngliche Forma-Layout übergeben |
| 152 | Versionen lokal sichern, zurückgehen, wiederherstellen und verzweigen |
| 153 | Siege, Replays und Reserven mit der Ausgangsversion vergleichen |
| 154 | Änderungen im Playground prüfen, übernehmen oder verwerfen |

## Block 8 · Darstellung und Spielgefühl

[Darstellungsprofile](docs/darstellung.md) verbinden die geprüften Spielregeln mit Kamera, Licht, Klang und Anzeigen im Playground. Die Simulation läuft unabhängig von der Darstellung.

| Phase | Aufgabe |
|---|---|
| 142 | Bewegungsübergänge und Reaktionen über die vorhandene Skelettanimation legen |
| 143 | Schulterkamera, bewegungsabhängiges Sichtfeld und Erschütterungen an die Mission binden |
| 144 | Treffer durch Funken, Rückstoß, Schadenszahlen und kurze Posenpausen anzeigen |
| 145 | Schritte an Oberflächen koppeln und räumliche Aktionen mit Umgebungsgeräuschen verbinden |
| 146 | Vitalität, Auftrag, Ausrüstung und Ergebnis lesbar gruppieren |
| 147 | Tageslicht, Wetter und Farbgebung auf Forma-Welten anwenden |
| 148 | Darstellungsprofil aus dem Prompt ableiten und in der Spieldefinition speichern |

## Block 7 · Fähigkeiten und Spielmodi

[Spielprofile](docs/spielprofile.md) aktivieren zusätzliche Regeln in der deterministischen Simulation. Forma liefert weiterhin alle Weltinhalte und Positionen.

| Phase | Aufgabe |
|---|---|
| 136 | Ausdauer, Sprint, Ducken, Ausweichrolle und Doppelsprung |
| 137 | Nahkampf, Fernkampf, Waffenwechsel und begrenzte Munition |
| 138 | Gemeinsame Verfolgung, Nahkämpfer und Fernkämpfer |
| 139 | Heilung, vorübergehender Schadensbonus und freischaltbarer Schlag |
| 140 | Überleben, Verteidigung, Wellen, Schleichen und Zeitrennen |
| 141 | Spielprofile über Prompt und SDK aktivieren und per Replay prüfen |

## Block 6 · Vom Prompt zum individuellen Spiel

[Spiel aus Prompt](docs/forma-mission.md) verbindet den lokalen Spielplan mit einem geprüften Forma-Export. Alle Positionen und statischen Inhalte gehören weiterhin Forma.

| Phase | Aufgabe |
|---|---|
| 131 | Aufgabe, Menge, Spielzeit, Schwierigkeit und Siegbedingungen aus der Idee lesen |
| 132 | Weltauftrag und benötigte Zahl von Zielmarkern an Forma übergeben |
| 133 | Rollen der Marker, Interaktionen und Kampfvorgaben kombinieren |
| 134 | Einführung, Hinweise, Fortschritt und Ergebnis im Playground anzeigen |
| 135 | Mit Bots spielen, Regeln bei Bedarf anpassen und Replays erneut prüfen |

## Block 5 · Missionen in Forma-Welten

Forma liefert weiterhin alle statischen Inhalte und Positionen. Kern bindet daran einmalige Aktionen und Gegner. [Infiltration](docs/forma-mission.md) nutzt dieselbe Welt für zwei Lösungswege.

| Phase | Aufgabe |
|---|---|
| 127 | Interaktionen und Inventar an Prop-IDs binden, Sichtbarkeit und Kollision gemeinsam schalten |
| 128 | Wachen an Marker binden und Gelände, Wasser und Sichtlinien berücksichtigen |
| 129 | Schlüssel, Voraussetzungen, Punkte und alternative Siege kombinieren |
| 130 | Beide Siege mit Eingaben und Replays bei drei Tickraten nachweisen |

## Block 4 · Level aus Forma

[Erstellung und Prüfung](docs/forma-mission.md) für Einzelspieler zu Fuß. Forma verantwortet sämtliche räumlichen Entscheidungen. Kern verwendet die exportierten Daten unverändert für Spielablauf und Tests.

| Phase | Aufgabe |
|---|---|
| 123 | Weltidee an den vorhandenen Forma-Worker übergeben |
| 124 | Von Forma vorgegebene Startpositionen, Zielgrößen und Reihenfolgen an Regeln binden |
| 125 | Paket mit Versionsbindung in SDK, CLI, MCP und Playground verwenden |
| 126 | Begehbarkeit, Engstellen, Anstiege, Umwege, Zeitreserve und Replays prüfen |

## Block 3 · Vom Prompt zum spielbaren Game

[Generierung und Spieltests](docs/game-generation.md) in der gemeinsamen Runtime, erreichbar über Playground, CLI, MCP und SDK.

| Phase | Aufgabe |
|---|---|
| 119 | Spielplan aus Texteingabe oder expliziten Agentenvorgaben |
| 120 | Regeln, Spieler, Objekte und Gegner zu einer Definition zusammenstellen |
| 121 | Sieg über Eingaben erreichen und Replays bei drei Tickraten prüfen |
| 122 | Fehler gezielt korrigieren, erneut prüfen und Änderungen ausweisen |

## Block 2 · Gegner und Kampf

[Konfiguration und Grenzen](docs/combat.md) für Einzelspieler in der flachen Arena.

| Phase | Aufgabe |
|---|---|
| 115 | Gegner, Waffen und Belohnungen in Spieldefinitionen |
| 116 | Wegsuche mit Abstand zu Wänden, Türänderungen und Patrouillen |
| 117 | Wahrnehmung, Verfolgung, Suche und Rückkehr |
| 118 | Angriff, Vorwarnung, Ausweichen, Niederlage und Zielfreigabe |

## Block 1 · Spiele aus Daten

Die [Spieldefinition](docs/game-definition.md) verbindet Agentenwerkzeuge, SDK, Replay und Playground. Spielregeln laufen im festen Rust-Tick. Die Browser-Demo bietet drei austauschbare Beispiele.

| Phase | Aufgabe |
|---|---|
| 111 | Versionierte Spieldefinition, Prüfung und Aufbau |
| 112 | Lebenspunkte, Schaden, Punkte und Ressourcen |
| 113 | Auslöser, Abhängigkeiten und Ergebnis |
| 114 | Aufheben, Benutzen, Aktivieren und Öffnen |

## Entwicklungsplan für Phase 86 bis 110

Der Videoexport ist zurückgestellt. Wir bauen die vorhandene Physik schrittweise aus und prüfen neue Funktionen zuerst im Kern Playground.

| Phase | Schwerpunkt |
|---|---|
| 86 | Dynamische Körper, gezielte und radiale Impulse |
| 87 | Stabile Stapel, Reibung, Ruhe und Wiederaufwecken |
| 88 | Wechselwirkungen zwischen Figuren, Fahrzeugen und Gegenständen |
| 89 | Zerstörbare Objekte mit definierten Bruchstücken |
| 90 | Physik unter Last messen und optimieren |
| 91 | Sicht und Geräuschwahrnehmung für KI |
| 92 | Entscheidungen und taktisches Verhalten |
| 93 | Navigation bei veränderlichen Hindernissen |
| 94 | Weltabschnitte nachladen und Detailstufen wählen |
| 95 | Physik, zusammengesetzte Körper und Kontaktdiagnose |
| 96 | Gelenke, Federn und Seile |
| 97 | Räumliche Abfragen und erweiterte Raycasts |
| 98 | Kamerakollision und gedämpfte Rückkehr |
| 99 | Kugelabfragen auf Höhenfeldern |
| 100 | Leistungsprüfung und Stabilität |
| 101 | Physikprofil und Kontaktkosten |
| 102 | Automatisierte Physikvergleiche |
| 103 | Speicher über Szenenwechsel und Resets |
| 104 | Sichtbarkeit und Detailstufen für Instanzgruppen |
| 105 | Dynamische Instanzverwaltung |
| 106 | Gebündelte räumliche Abfragen |
| 107 | Schnelle und rotierende Boxen an schmalen Hindernissen |
| 108 | Replay-Diagnose bis auf Entity- und Komponentenebene |
| 109 | Netzwerkstabilität bei Ausfällen und Wiedereinstieg |
| 110 | Automatisierte Freigabeprüfung mit getrenntem Gerätestatus |

## Phase 110 · Freigabeprüfung

Der [Freigabebericht](docs/release110.md) führt Build, SDK-Archiv, Langläufe, Browser und Netzwerk zusammen. Messungen bleiben dem getesteten Git- und WASM-Stand zugeordnet. Eine lokale Prüfung deckt nur die tatsächlich getestete Umgebung ab. Die allgemeine Freigabe setzt eine definierte Gerätematrix und Tests im realen Netz voraus.

## Phase 109 · Netzwerkstabilität

Spieler-Clients fordern fehlende Schritte ab dem letzten bestätigten Tick auch dann nach, wenn keine weiteren Spielstände eintreffen. Die lokale Vorhersage bleibt vom geprüften Zustand getrennt. Zwei unabhängige Browserkontexte prüfen Platz, Endzustand und aufgezeichnete Befehlsfolgen über die [Netzwerkprüfung](docs/network.md#phase-109).

## Phase 108 · Replay-Diagnose

Zwei rekonstruierte Szenen vergleichen ihre Zustands-Hashes ab Tick 0 im Gleichschritt. Beim ersten Unterschied exportiert WASM einmal je Welt die aktuellen Bewegungsdaten und sieben Komponentenprüfsummen pro Entity. Die Runtime ordnet sie über die IDs zu. Reihenfolge und Inhalt des bisherigen Zustands-Hashes sowie das Replay-Format bleiben erhalten. [Grenzen und Bedienung](docs/mcp.md#replay-vergleich).

## Phase 107 · Schnelle und rotierende Boxen

Planare Boxen prüfen bei schneller Bewegung ihre gesamte Grundfläche gegen statische Boxen innerhalb ihres Höhenbereichs. Vor schnellen Bewegungen löst der Core anfängliche Überlappungen auf.

Für schnell rotierende dynamische Boxen bestimmen Eckenweg und kleinste Halbausdehnung die Zahl der Teilschritte (maximal 128). Bei zunehmender Eindringtiefe an einer statischen Form grenzt der Core den Kontakt mit zehn Halbierungen ein und stoppt die Drehung. Zusammengesetzte Körper prüfen jedes Teil einzeln. Das Verfahren ist eine Näherung ohne vollständige Drehimpulsantwort. Höhenfelder und Paare beweglicher Körper bleiben beim bisherigen Verfahren.

## Phase 106 · Räumliche Abfragen

Ab acht Anfragen und 64 Entities baut der Core einmal pro Paket ein XZ-Raster mit vier Metern Zellbreite auf. Die Abfragen teilen sich denselben unveränderlichen Weltzustand. Große Ziele werden zusätzlich über eine eigene Liste geprüft. Für sehr weite Abfragen bleibt die vollständige Suche verfügbar. Die Sortierung nach Distanz, Zielart und ID gilt für beide Wege. Die [Vergleichsmessungen](docs/benchmarks.md) enthalten auch Einzelstrahlen.

## Phase 105 · Dynamische Instanzverwaltung

Die Runtime verwaltet mit `InstanceSlots` für jede Entity die Instanzgruppe und den Platz sowie die umgekehrte Zuordnung. Beim Entfernen rückt der letzte Eintrag derselben Gruppe in die Lücke. Platznummern können sich dadurch ändern. Die Entity-ID bleibt der Schlüssel für Auswahl und Zustand.

Der Three.js-Adapter `InstanceManager` übernimmt Matrix- und Farbdaten für normale Instanzgruppen ohne Morph-Texturen. Er verwaltet die belegten Plätze eines Meshes exklusiv. Nach `add`, `remove` und `write` schließt `flush` die Änderungen vor der Sichtprüfung ab. Die Szene bleibt Eigentümerin von Geometrie und Material. Bei Kapazitätsüberschreitung wachsen die betroffenen Puffer um mindestens die Hälfte. Bis zum Reset bleibt die Kapazität für spätere Einfügungen verfügbar.

## Phase 104 · Sichtbarkeit und Detailstufen

Die Runtime gruppiert Instanzen in XZ-Zellen und prüft konservative Grenzen gegen das Sichtfeld. Der Three.js-Renderer fasst sichtbare Instanzen in bis zu zwei Zeichenaufrufen je Gruppe und Renderdurchgang zusammen. Im Lasttest bleiben Originalmatrizen für Auswahl und Vergleich erhalten. [Messwerte und Bildvergleich](docs/benchmarks.md) dokumentieren zwei feste Ansichten.

## Phase 103 · Speicher und Lebensdauer

Der Browserprüflauf vergleicht wiederholt dieselben Szenenzustände nach der Speicherbereinigung. Die Sandbox gibt beim Reset die Ressourcen der ersetzten Objekte frei. [Messverfahren und Rohdaten](docs/benchmarks.md) bilden die Grundlage für weitere Renderer-Tests.

## Phase 102 · Regressionstests

Die [Vergleichssuite](docs/benchmarks.md) trennt Prüfungen auf identisches Verhalten von wiederholten Zeitmessungen. Sie bewertet Simulation und Matrixtransfer separat und liefert maschinenlesbare Berichte. Phase 103 soll die Speicherentwicklung bei vielen Szenenwechseln prüfen.

## Phase 101 · Kontaktphysik

Der Core meldet Abschnittsgrenzen ohne eigene Uhr. Nur beim expliziten Messschritt erfasst die WASM-Brücke Zeiten. Kandidaten werden in stabiler Reihenfolge blockweise verarbeitet. Der Impulslöser darf ohne Gelenke nach einem vollständigen Durchlauf ohne Impulsänderung stoppen. [Messungen und Grenzen](docs/benchmarks.md) bilden die Grundlage für wiederholbare Leistungstests in Phase 102.

## Phase 100 · Leistungsprüfung und Stabilität

Die Physik nutzt die eindeutige Reihenfolge aus X-Minimum und Speicherindex für eine Sortierung ohne Hilfspuffer. Der Abbruch der inneren Schleife garantiert bereits eine Überschneidung auf X. Rotationswerte werden nach der Vorbereitung der Ruhegruppen einmal pro Kontakt gespeichert. Solver-Reihenfolge und Iterationszahl bleiben gleich. Die WASM-Bridge reserviert die nötige Kapazität vor dem Export. Die Sandbox kopiert die 16 Matrixwerte direkt in den jeweiligen Instanzpuffer.

[Bericht und Vorschläge für Phase 101 bis 110](docs/audit100.md) und [Vergleichsmessungen](docs/benchmarks.md).

## Phase 99 · Kugelabfragen auf Höhenfeldern

Die Kugel prüft pro Rasterzeile nur die Spalten entlang ihrer um den Radius erweiterten Strecke. Der Core berechnet den ersten Kontakt mit Dreiecksflächen, Kanten und Eckpunkten. Die Diagonale folgt der Forma-Höhenabtastung. Fehlende Zellen liefern keine Dreiecke. Die benachbarten Ränder bleiben erreichbar, auch wenn der Kugelmittelpunkt bereits über dem Loch liegt. Die sichtbaren Seitenwände im Prüfstand dienen nur der Darstellung.

Ein Start unter der Oberfläche oder in Überlappung zählt als Treffer bei null Metern. Der Treffer trägt die Gelände-ID `0xffffffff`. Der zurückgelegte Weg bezieht sich auf den Mittelpunkt. Am Rand zeigt die Normale vom Kontaktpunkt zum Kugelmittelpunkt. Diese Erweiterung betrifft räumliche Abfragen und Kamera. Die bestehende Kontaktauflösung für Starrkörper bleibt unverändert.

## Phase 98 · Kamerakollision

`spatialCamera` bündelt die Abfragen für die gewünschte Kameraposition. Eine Kugel prüft statische Formen und Entities einschließlich Verbundkörpern. `cameraEntity()` liefert die aktuell auszuschließende ID. Trigger werden ignoriert. Seit Phase 99 prüft dieselbe Kugel auch Höhenfelder. Die bisherige Funktion `engineCollide` bleibt für reine Raycast-Adapter verfügbar.

Third Person und Verfolger prüfen die Position nach Perspektivwechsel und Kamerawackeln. Ein Treffer begrenzt den Abstand sofort. Bei freier Sicht steuert `recover` in 1/s die exponentielle Rückkehr. `distance` und `collisionRadius` sind in Metern angegeben. Der Prüfstand verwendet einen dynamischen Block mit Dämpfung im Core und stellt die Kamera im Orbit von außen dar.

## Phase 97 · Räumliche Abfragen

`Engine::query` liest den aktuellen Zustand. Die Entfernung in Metern bezieht sich auf den Weg des Abfragezentrums. Reichweite null prüft Überlappungen am Start. Pro Objekt zählt die nächste Teilform. Sortiert wird nach Entfernung, dann nach statischer Geometrie vor Entities und aufsteigender ID. Die Teilform zählt ab null. Treffer enthalten Punkt, Normale und Triggerstatus.

| Abfrage | Unterstützte Ziele |
|---|---|
| Strahl | Statische Formen einschließlich Höhenfeld sowie Entity-Collider |
| Kugel | Kugeln, Boxen, Zylinder, Kapseln, konvexe Hüllen und Höhenfelder |
| Achsenparallele Box | Kugeln sowie achsenparallele und gedrehte Boxen |

Andere Zieltypen werden übersprungen. Bei konvexen Zielen nähern sich Kugeln der Kontaktstelle mit bis zu 40 Schritten und einer Toleranz von 0,00001 m. Für Boxen prüft der Core die trennenden Achsen über die gesamte Strecke. Verbundkörper werden über ihre Teilformen geprüft.

`SpatialQueries.run` in `packages/engine-runtime/src/queries.ts` bündelt Anfragen. Die 32-Bit-Maske prüft die Ebene des Ziels. Statische Weltgeometrie und Entities ohne Body verwenden Bit 0. Trigger sind standardmäßig ausgeblendet. `excludeEntity` überspringt genau eine Entity. Die Ergebnisse bleiben nach dem nächsten Aufruf lesbar.

## Phase 96 · Gelenke und lösbare Verbindungen

`Engine::add_joint` verbindet zwei Starrkörper über lokale Anker in Metern. Mindestens einer muss beweglich sein. Das Scharnier verwendet eine lokale Achse am ersten Körper und Winkelgrenzen im Bogenmaß relativ zur Ausgangslage. Eine starre Verbindung hält auch die Orientierung. Die Distanzverbindung hält eine feste Länge, das Seil begrenzt nur die maximale Länge. Die Feder verwendet Ruhelänge, Steifigkeit (N/m) und Dämpfung (N·s/m).

Der Core löst die Verbindungen zusammen mit Kontakten im festen Zeitschritt. Aktive Verbindungen halten Körper wach. Bei Überschreiten der linearen Bruchkraft in Newton bleibt der letzte Kraftwert bis zum Entfernen erhalten. Null deaktiviert den Bruch. Reines Drehmoment löst keinen Bruch aus. Ein Seil verbindet zwei Punkte direkt, ohne Umlenkung oder eigene Kollision. Spieler, Fahrzeuge und Trigger sind als Anker ausgeschlossen.

Die Runtime stellt `attachJoint` und `jointBuffer` in `joints.ts` bereit. Die geliehene Sicht umfasst 18 Werte je Verbindung und muss nach Synchronisierung oder Speicherwachstum neu gelesen werden.

## Phase 95 · Physik und Kollisionsqualität

Kern bleibt eine universelle Engine. Der Playground dient als Prüfstand für einzelne Systeme. Der Plan für eine eigene Open-World-Mission entfällt.

Schnelle räumliche Quader prüfen nach Ausschöpfen der Teilschritte ihren Bewegungsweg gegen statische Boxen auf bis zu 15 Trennachsen. Die Orientierung bleibt während des Sweeps fest. Für andere Formpaare gelten die bisherigen Verfahren.

Über `Entity::fit_boxes` bzw. `fit_boxes` in WASM erhält ein dynamischer Körper zwei bis 16 lokal achsenparallele Teilquader. Pro Teil werden Mittelpunkt, Halbausdehnung und positives relatives Gewicht übergeben. Die Engine setzt den Ursprung in den Schwerpunkt und berechnet den Trägheitstensor mit dem Satz von Steiner. Die Darstellung zieht den zurückgegebenen Versatz von den lokalen Teilpositionen ab. Die gemeinsame Hüllbox beschleunigt die Vorauswahl. Der Solver prüft die Teilformen und nutzt bis zu vier Auflagepunkte pro Teilfläche an statischen Quadern. Der Bruch in acht Fragmente bleibt einzelnen Quadern vorbehalten.

Reibung und Rückprall lassen sich für Körperpaare und zugewiesene statische Materialien getrennt kombinieren. Die Standardregeln bleiben geometrisches Mittel und Maximum. Alternativ stehen Minimum, arithmetisches Mittel und Maximum bereit. Die optionale Kontaktausgabe liefert pro Probe neun Floats für geschätzten Kontaktpunkt, Normale und Impuls. Bei direkter statischer Auflösung wird die Geschwindigkeitsänderung eines Teilschritts zusammengefasst. Die angezeigte Kraft ist der größte Einzelimpuls geteilt durch die Tickdauer.

## Phase 94 · Terrain-Streaming und Detailstufen

Das festgeschriebene Forma-Paket kern-valley-r1 liefert 64 Abschnitte mit jeweils 64 Metern Kantenlänge. Die Runtime prüft das Manifest und alle für die Simulation erforderlichen Dateien vor dem Start. Sie prüft Größe und SHA-256 der einzelnen Geländedateien direkt vor der Dekodierung. Die vollständige Paketprüfung in den Werkzeugen bleibt aktiv.

Forma priorisiert Abschnitte um die Kamera mit 192 Metern Vorladeradius. Im Bereich bis 128 Meter zeichnet der Playground verfügbare Details mit Schrittweite 1, 2 oder 4. Jenseits des 1,2-fachen Radius gibt Forma die Detailgeometrie frei. Das grobe Gelände mit Schrittweite 4 bleibt verfügbar. Die unveränderlichen Profildaten für Kollisionen, Oberflächen und Navigation bleiben unabhängig davon im Speicher. Die Weltpakete selbst bleiben unverändert.

## Phase 93 · Dynamische Navigation

Auf dem statischen Raster der Patrouille markiert der Core pro Tick die belegten Felder der Arena. Er berücksichtigt die achsenparallelen Hüllboxen der Körper bis 1,8 m Höhe mit einem halben Meter Abstand. Bei gedrehten Objekten kann das auch freie Ecken sperren. Figuren und Trigger sind ausgenommen. Das Raster umfasst 29 × 29 Felder mit einem Meter Abstand.

Eine Sperre auf dem restlichen Weg oder eine Öffnung mit möglicher Abkürzung löst eine neue Breitensuche aus. Ist das Ziel abgeschnitten, endet die Route am nächstgelegenen erreichbaren Feld. Nahe Wachen weichen einander lokal aus. Nach 0,8 Sekunden ohne Fortschritt berücksichtigt die Wegsuche andere Wachen vorübergehend als Hindernisse. Die optionale Debugansicht zeigt die verbleibenden Wegpunkte und freie sowie belegte Felder.

## Phase 92 · Patrouillen und Gruppenverhalten

Im Schleichparcours steuert der Rust-Core drei Wachen über den vorhandenen Figurencontroller. Jede Wache hat zwei Patrouillenpunkte. Für diese ebene Arena wird das begehbare Raster beim Aufbau mit den statischen Hindernissen abgetastet. Änderungen am Ziel oder Auftrag lösen eine neue Wegsuche auf diesem Raster aus. Die gestrichelte Linie im Playground zeigt das Ziel einer Wache unabhängig vom Weg dorthin.

Entscheidungen folgen auf die Wahrnehmung eines festen Ticks und steuern die Bewegung im nächsten Tick. Die Wachen erkennen die Spielfigur und ignorieren eigene Teammitglieder und deren Schritte. Schleichen erzeugt keine Schrittgeräusche. Ein hörbarer Aufprall führt zur Untersuchung seiner Quelle. Bei einer Sichtung verfolgt die Wache die Figur und meldet den beobachteten Ort. Die anderen Wachen unterstützen sie, ohne dafür selbst Sichtkontakt zu erhalten. Nach dem letzten Sichtkontakt suchen die Wachen bis zu vier Sekunden am gemeldeten Ort. Sobald die Erinnerung abläuft und keine neuen Hinweise vorliegen, kehren sie zu ihrer Route zurück.

Der Ausgang merkt sich, ob der Spieler vor dem Abschluss entdeckt wurde. Die WASM-Bridge liefert den Ausgang, den Ergebnisstatus und alle Aufträge, Ziele und Absender gebündelt. Die KI-Zustände und Wege sind Teil des Zustandshashs. Dynamische Änderungen der begehbaren Fläche sind Thema von Phase 93.

## Phase 91 · KI-Wahrnehmung

Der Core aktualisiert registrierte Beobachter nach den Kontakten und Brüchen jedes festen Ticks. Jeder Beobachter prüft Reichweite, horizontalen Öffnungswinkel und eine Sichtlinie zur nächstgelegenen sichtbaren Figur oder zum Fahrzeug. Statische Geometrie, Gelände und dynamische Kollisionsformen können den Strahl blockieren. Trigger bleiben durchsichtig. Die Zielhöhe der Figur folgt ihrer aktuellen Körperhöhe.

Schritte, Fahrzeugbewegung, Aufpralle und Brüche erzeugen ortsgebundene Geräuschereignisse mit einem Radius. Bei kurz aufeinanderfolgenden Geräuschen zählt die verbleibende Reichweite am Beobachter. Wände dämpfen Geräusche in dieser ersten Fassung nicht. Eine Geräuschquelle bleibt zwei Sekunden gespeichert, eine letzte Sichtung vier Sekunden. Ein sichtbares Ziel bedeutet Alarm, eine verbleibende Erinnerung Aufmerksamkeit. Ohne beides ist die Wache ruhig.

Die gebündelte WASM-Ausgabe enthält pro Beobachter 18 Werte und optional die XZ-Koordinaten von 49 Sichtstrahlen auf Augenhöhe für die Darstellung. Die Wahrnehmung fließt in den Zustandshash ein. Szenen ohne Beobachter behalten ihr bisheriges Hashformat.

## Phase 90 · Physik unter Last

Der Lasttest trennt Bewegung, vollständig ruhende Körper und viele neue Kontakte im ersten Tick. Die Kistenwand ergänzt einen Fahrzeugaufprall mit Bruchstücken. Die Physik ordnet gelöste Impulse den nach ID-Paar sortierten Anfangsereignissen per binärer Suche zu. Bei unveränderten Paaren entfällt der Ereignisvergleich. Die Positionskorrektur endet nach einem Durchgang ohne Korrektur.

Wenn alle Körper schlafen, bleiben Kontaktpaare für das Aufwachen erhalten. Die Engine führt Uhr, Interpolation, Signale und Aufnahme weiter und spart die Kontaktsuche. Impulse wecken einzelne Körper. Änderungen an Boden oder Geometrie wecken die Szene. Der Lasttest verwendet bei vollständiger Ruhe eine eigene Kopie der letzten Matrizen und IDs. Messaufbau und Ergebnisse stehen in [docs/benchmarks.md](docs/benchmarks.md).

## Phase 89 · Zerstörbare Objekte

Für registrierte dynamische Quader zählt der stärkste Einzelimpuls pro Tick. Der Core erfasst direkte und radiale Impulse sowie die gelösten Kontakte mit Figur und anderen Körpern. Er verarbeitet die Treffer nach dem Solver in ID-Reihenfolge. Ab der Schwelle ersetzt er den Körper einmalig durch acht kleinere Quader im lokalen 2 × 2 × 2-Raster. Alle erhalten gleiche Massenanteile und die Geschwindigkeit des Ursprungs am jeweiligen Mittelpunkt. Paarweise entgegengesetzte Zusatzgeschwindigkeiten trennen die Teile und erhalten den linearen Gesamtimpuls. Diese vereinfachte Bruchdarstellung verwendet feste Muster und modelliert keine Materialermüdung.

Bis zum Reset stehen 16 Brüche mit insgesamt 128 Teilen zur Verfügung. Die Anmeldung reserviert den Platz. Die WASM-Bridge gibt seit dem letzten Abruf entstandene Ereignisse gebündelt aus. Die Darstellung liest sie vor dem Matrixexport. Die Sandbox nutzt 15 Ziele mit beispielhaften Schwellen von 16 N·s für Glas, 54 N·s für Holz und 320 N·s für Beton.

## Phase 88 · Interaktionsparcours

Figur und Fahrzeug teilen sich einen Parcours. Zwei optionale Eingabebits wählen den aktiven Controller. Der andere bleibt physisch in der Szene und erhält neutrale Eingaben. Die Kisten reagieren auf den relativen Anprall und die beteiligten Massen. Außermittige Normalkräfte erzeugen eine Drehung um die Hochachse. Der Solver berücksichtigt bei der Impulsberechnung die Drehgeschwindigkeit am Kontaktpunkt und die Trägheit der Kiste. Beim Fahrzeug schätzt er den Angriffspunkt aus der Überlappung von Stoßfänger und Kiste. Die mitdrehende Karosseriebox gilt auch für neue Fahrten im Playground. Die Replay-Metadaten speichern die Wahl der Fahrzeugform über `carBox`. Fehlt das Feld, bleibt die Kugel für ältere Aufnahmen erhalten.

## Phase 87 · Stapel und Reibung

Bei aktivierter Ruhefunktion behandelt der Core dynamische Körper mit gemeinsamen Kontakten als Gruppe. Nach 30 ruhigen Ticks mit tragendem Kontakt setzt er kleine Restgeschwindigkeiten auf null. Die Kontaktsuche bleibt aktiv, damit ein Treffer die Gruppe wieder aufweckt. Getrennte Stapel auf derselben Bodenfläche bleiben unabhängig. Für drehbare Kisten approximiert der Solver flächige Reibung und dämpft Drehungen am Auflagepunkt. Der Modus verwendet eine engere Toleranz und mehr Durchgänge für die Positionskorrektur. Sein zusätzlicher Aufwand unter Last ist in Phase 90 zu prüfen.

## Phase 86 · Impulsparcours

Die Physik-Sandbox verbindet eine Rampe, zwei Kugeln, ein Fahrzeug und neun drehbare Kisten. Punktstöße verwenden die vorhandene Trägheitsberechnung. Ein radialer Impuls wirkt einmalig auf dynamische Körper und fällt bis zum Radius linear ab. Maßgeblich ist der Abstand zum Körperzentrum. Trigger sind ausgenommen, planare Körper erhalten nur die horizontalen Komponenten. Wände schirmen den Impuls derzeit nicht ab.

## Phase 85 · Highlight-Editor

Die Runtime fasst überlappende oder direkt aneinandergrenzende Highlight-Bereiche einschließlich Vor- und Nachlauf zusammen. Die Dauer der Auswahl ergibt sich aus den Tickbereichen und dem jeweiligen Wiedergabetempo. Der Playground spielt diese Auswahl mit der vorhandenen Replay-Steuerung ab. Das separate JSON-Format `kern-edit` in Version 1 bindet die Schnittliste über SHA-256 an die ursprünglichen Replay-Bytes. Beim Laden muss jeder erkannte Clip genau einmal vorkommen.

## Phase 84 · Replay-Highlights

Die Regie sammelt beim Planen der Schnitte Sprünge und Drifts über Einstellungsgrenzen hinweg. Gleichartige Treffer im Abstand von höchstens 0,35 Sekunden bilden einen Bereich. Sprünge haben bei gleichzeitigen Treffern Vorrang. Der Ausschnitt umfasst zusätzlich je eine Sekunde vor und nach dem Ereignis, begrenzt durch die Aufnahme. Zeitlupe skaliert die zugeführte Zeit bei unveränderter Tickrate.

## Phase 83 · Kameraregie für Racing-Replays

Eine separate Wiedergabe in der Runtime prüft Fahrzeugposition, Sichtlinien, Drift und Radlast etwa zehnmal pro Sekunde. Die Regie plant drei Sekunden lange Einstellungen und hängt einen Rest unter 1,5 Sekunden an die letzte Einstellung an. Die Schnittliste entsteht schrittweise und bleibt außerhalb der Aufnahmedaten. Der Renderer berechnet die Perspektive direkt aus Einstellung und Fahrzeugpose. Bei einem Zeitsprung verwirft der Core den angebrochenen Zeitschritt für die Interpolation.

## Phase 82 · Dynamische Verfolgerkamera

Im Playground steuern Längs- und Quergeschwindigkeit sowie Drehrate die Verfolgerkamera. Bei vier Radkontakten kommen gedämpfte Fahrwerksbewegungen hinzu. Die Kollisionsprüfung berücksichtigt die endgültige Kameraposition nach Überblendung und Erschütterung. Simulationszustand und Replay-Format bleiben unverändert.

## Phase 81 · Motorsynthese

Die Runtime erzeugt Grundton, Zündharmonische und Rückwärtsgang aus einer akustischen Schätzung von Drehzahl, Gang und Last. Grundlage ist die Geschwindigkeit entlang der Fahrzeugachse. Die Darstellung bleibt unabhängig von Simulation und Replays. Der gemeinsame Audioausgang begrenzt Signalspitzen.

## Phase 80 · Reifen und Fahrwerk

Im Racing mit vier Radkontakten mischt die Runtime Rollgeräusche, Wasserrauschen und Quietschen anhand der Radlast, Geschwindigkeit, Oberfläche und des geschätzten Schlupfs. Lastwechsel und die Dauer der Flugphase bestimmen den Fahrwerksimpuls. Web Audio erzeugt die Klänge am vorhandenen räumlichen Fahrzeugemitter. Die Simulation bleibt unverändert.

## Phase 79 · Reifenspuren und Radpartikel

Im Playground nutzt das Racing mit vier Radkontakten die vorhandene Telemetrie für Spuren, Staub und Gischt. Die Runtime schätzt den seitlichen Schlupf für die Darstellung. Der Renderer begrenzt Geometrie und Partikel. Die Effekte verändern keine Simulationsdaten. [Browserprüfung und GPU-Zeiten](docs/benchmarks.md).

## Phase 78 · Material und Nässe

Die Runtime liefert visuelle Materialprofile. Der Renderer verbindet sie mit den vorhandenen Oberflächen im Playground und berechnet die Reflexionsfarbe aus Himmel, Boden und Blickwinkel. Das Wetter beeinflusst die Darstellung unabhängig von den Kontaktwerten der Simulation. [Referenzmessung](docs/benchmarks.md).

## Phase 77 · Tageslicht und Atmosphäre

Die Runtime liefert Lichtfarben, Belichtung und Nebelparameter. Der Three.js-Renderer zeichnet Himmel, stabilisierte Sonnenschatten und optionales Bloom im Playground. [GPU-Messungen](docs/benchmarks.md) erfassen beide Effekte getrennt. Als Nächstes sollen Oberflächen und Nässe auf das Licht reagieren.

## Phase 76 · Gemeinsame Three.js-Darstellung

Das lokale Paket `@kern/renderer-three` übernimmt Kamera, Szenenwechsel, Grafikprofile und die Bündelung von Geometrie. Core und Runtime bleiben rendererfrei. [Messverfahren und Ergebnisse](docs/benchmarks.md) bilden die Grundlage für Licht, Schatten und Atmosphäre in Phase 77.

## Phase 75 · Charakterbewegung und Animation

Im [Character-Parcours](docs/phase-75.md) verbinden sich richtungsabhängige Bewegung, variable Sprunghöhe und Gangmischung. Stufen, Rampe und Fahrplattform sind direkt anwählbar. Rust liefert die Bodenpunkte für die Fußplatzierung.

## Phase 74 · Vier Radkontakte

[Fahrwerk und Prüfszenen](docs/phase-74.md) ergänzen das Einspurmodell um Federung, Dämpfung und dynamische Radlasten. Neue Racing-Fahrten im Playground verwenden Aufbau 6. Forma bietet die Umstellung bei vorhandenem Materialprofil an.

## Phase 73 · Physikalische Materialprofile

[Materialprofile](docs/phase-73.md) verbinden die bestehende Bodenabfrage mit Fahrzeugkräften und Effekten. Auf der Teststrecke ist ein einheitlicher Belag wählbar. Forma-Profile verwenden vorhandene Slots und ergänzen fehlende Koeffizienten.

## Phase 72 · Live-Inspektor und Replay-Debugger

Der [Playground](docs/phase-72.md) verbindet Entity-Auswahl, Zustandsvergleich und Profiler über den Simulationstick. Rücksprünge nutzen den vorhandenen Szenenaufbau und die aufgezeichneten Eingaben.

## Phase 71 · Live-Profiler und reproduzierbare Leistungstests

Der Playground zeigt Bildabstände, CPU-Phasen, optionale GPU-Zeiten und Ressourcen je Bild. Der [Node-Vergleich](docs/benchmarks.md) isoliert Simulation und Transfer mit festen Eingaben. Die SDK-Version bleibt unverändert.

## Phase 70 · Skalierbarkeit beider Spielserver

[Lokale Lasttests](docs/phase-70.md) vergleichen Spielserver mit identischen Eingabefolgen. Racing begrenzt ausstehende Spielstände. Der Shooter verteilt Räume auf unabhängig gesperrte Gruppen und begrenzt gleichzeitige Verbindungen.

## Phase 69 · Multiplayer

[Frühere Eingabeübertragung und adaptive Darstellung](docs/phase-69.md) für beide Spiele. Die Autorität bleibt beim Server.

## Phase 68 · Bildzeiten auf Low

[Statische Sichtprüfungen, aktive Waffenmodelle und Shader](docs/phase-68.md). Die längeren Vergleichsläufe prüfen Simulationstick und Dauer und zählen neue WebGL-Programme während der Spielszene.

## Phase 67 · Arbeit pro Bild verringern

[CPU- und GPU-Messungen](docs/phase-67.md) für beide Spiele. Unveränderte Matrizen wiederverwenden, leere Effektplätze überspringen und nur genutzte Pufferbereiche an die GPU übertragen.

## Phase 66 · Renderer und Bildzeiten

[Renderer beider Spiele](docs/phase-66.md) mit gemeinsamem Taktgeber, Sichtbarkeitsprüfung, lastabhängigen Detailstufen, gebündelter Darstellung und festen Startbedingungen für die Leistungsmessung.

## Phase 65 · Bildzeiten und Simulation

[Racing auf Low und Shooter im Training](docs/phase-65.md) mit getakteten Anzeigeelementen, wiederverwendbaren Puffern, optimierter Kurvenberechnung, Treffer-Vorauswahl in Rust und wiederholten Browsermessungen.

## Phase 64 · GPU-Leistung

[Bildzeiten und Grafiksteuerung](docs/phase-64.md) mit einem gemeinsamen FPS-Zielregler für Racing und Shooter.

## Phase 63 · Grafik und Leistung

[Vier gemeinsame Grafikprofile](docs/phase-63.md) für Racing und Shooter. Kern 0.16.0 liefert die Grenzwerte. Die Spiele übernehmen die Darstellung in Three.js.

## Phase 62 · Klang und visuelle Effekte

[Integration, Prüfungen und Grenzen](docs/phase-62.md) für Racing und Shooter mit Kern 0.15.0.

## Phase 61 · Fahrgefühl und Bewegung

[Änderungen und Prüfergebnisse](docs/phase-61.md) für beide Spiele mit Kern 0.14.0.

## Phase 60 · Multiplayer

[Gemeinsame Netzwerkfunktionen und Integration](docs/phase-60.md) für Racing und Shooter mit Kern 0.13.0.

Racing und Shooter verwenden einen gemeinsamen Rust-Kern und wiederverwendbare Browser-Module. **Beide Spiele bleiben im Browser spielbar.** Forma und Kern bleiben eigenständige Projekte. Beide sollen über kompakte MCP-Schnittstellen für KI-Agenten bedienbar sein. Eine native PC-Version mit demselben Rust-Kern und wgpu bleibt optional.

## Architektur und Zuständigkeiten

| Baustein | Aufgabe |
| --- | --- |
| `core/` · Rust | Spielzustand und gemeinsame Regeln mit festem Zeitschritt berechnen. Später bei Bedarf Physik, Kollisionen, KI und gemeinsame Netzwerksimulation ergänzen. |
| `bridge/` · WASM und Forma | Eingaben gebündelt an Rust übergeben und den aktualisierten Zustand auslesen. Forma-Weltpakete für Darstellung und Simulation erschließen. |
| `runtime/` · TypeScript und Three.js | Szene zeichnen, Eingaben erfassen und Animationen, inverse Kinematik, Kamera, Audio, Effekte und Web-UI bereitstellen. |
| `library/` und `templates/` | Wiederverwendbare Clips und Presets mit stabilen IDs und Versionen anbieten. Spielvorlagen kombinieren passende Module. |
| `testing/` und `mcp/` | Eingaben reproduzierbar abspielen, Leistung messen, Vorschauen erzeugen und Agenten gezielte Abfragen und Änderungen ermöglichen. |
| Racing und Shooter | Spielregeln, Balancing, Gestaltung, Inhalte, spezielle Mechaniken und Auswahl der Module festlegen. Jedes Spiel bindet nur benötigte Module ein. |

## Anbindung an Forma

Forma bleibt die einzige Quelle für statische 3D-Inhalte einschließlich Gelände, Modellen, Materialien, Platzierungen, Licht, Umgebung und Collider-Geometrie. Die Engine berechnet daraus zur Laufzeit Bewegung und Kollisionen und steuert dynamische Objekte, Animationen und Effekte.

1. **Suchen und bearbeiten.** Projektstatus prüfen, vorhandene Assets mit `assets_similar` und `assets_outline` suchen. Welten in Forma als `forma.world` pflegen. Bei Änderungen IDs erhalten und die gelesene Revision als `expectedRevision` mitgeben.
2. **Übernehmen.** Über Formas Game Bridge mit `game_diff` die Änderungen prüfen und mit `game_sync` und `expectedPinned` reproduzierbar exportieren. Jedes Spiel hält seine Weltrevision in `forma.config.json` fest und dokumentiert Welt- und Asset-Revisionen. Bei Konflikten den Stand erneut prüfen. Für die Rückkehr zur vorherigen Version dient `game_rollback`.
3. **Laden.** Die Engine ruft Formas `loadWorld` für das exportierte Paket mit GLB und JSON auf. Sie liest Collider aus `world.colliders` und verknüpft dynamische Funktionen über `world.markers`. Keine parallelen Collider-Listen oder manuellen Änderungen an Exporten.
4. **Prüfen.** Paket, Revision und benötigte Marker vor der Integration validieren. Live Sync bleibt auf die Entwicklung beschränkt und verändert keine Pins.

## Token-Workflow für Agenten

Ab Phase 1 kompakte Schnittstellen vorsehen. Die folgenden Engine-Operationen sind **geplant**. Formas bestehende MCP-Operationen bleiben separat, insbesondere `game_diff` für Weltpakete.

| Schritt | Vorgehen |
| --- | --- |
| 1. Überblick | Mit `engine_outline` nur relevante Module, Versionen und Abhängigkeiten abfragen. Für Welten `world_outline` und `world_region` verwenden. |
| 2. Wiederverwenden | Bibliothek nach passenden Presets durchsuchen, etwa mit `animations_similar`. Über `animation_outline` nur benötigte Parameter und Rig-Anforderungen laden. |
| 3. Ändern | Mit `animation_apply`, `controller_create`, `camera_apply` oder `effect_apply` ein Preset referenzieren und nur abweichende Werte übergeben. Zusammengehörige Änderungen bündeln. |
| 4. Prüfen | `game_validate` liefert eine Kurzfassung mit Fehler-IDs, betroffenen Szenen und Zeitpunkten. `game_preview` zeigt zunächst einen Kontaktbogen der auffälligen Fälle. Einzelbilder und Videos nur bei Bedarf laden. |
| 5. Abschließen | Über `engine_diff` nur geänderte Module und Parameter prüfen. Verwendete Versionen, Testergebnis und offene Punkte für die nächste Sitzung festhalten. |

Antworten mit `max` begrenzen und Details über `more` nachladen. Vollständige Meshes, Base64-Daten, lange Logs und unveränderte Dateien aus dem Agentenkontext heraushalten.

**Einsparungen messen.** Für vergleichbare Aufgaben wie eine Kameraanpassung oder einen Animationswechsel zunächst den bisherigen Ablauf erfassen. Bei gleichen Abnahmekriterien Eingabe-, Cache- und Ausgabetokens, Prüfschleifen und geladene Vorschauen pro abgeschlossener Aufgabe vergleichen. Fehlende Tokenwerte als unbekannt kennzeichnen.

## Umsetzung

1. **Isoliert starten.** Kleinen Rust-Kern mit Tests, WASM-Anbindung und eigener Browser-Demo bauen. Racing und Shooter zunächst unverändert lassen. Messungen und kompakte Ergebnisformate von Beginn an vorsehen.
2. **Racing als Pilot testen.** In der Demo ein Fahrzeug mit festem Zeitschritt simulieren und mit Three.js darstellen. Dieselben aufgezeichneten Eingaben in JavaScript und Rust abspielen. Fahrverhalten und Framezeiten inklusive WASM-Datenaustausch vergleichen. Nur bei passendem Verhalten und überzeugenden Messwerten das Modul in Racing zuschaltbar machen. JavaScript als Rückfalloption behalten.
3. **Forma und Runtime verbinden.** Ein versioniertes Weltpaket in der Demo laden, Collider und Marker prüfen und den gemeinsamen Ladeweg testen.
4. **Bewegung und Animation modularisieren.** Character Controller, Kamera, Animationsbibliothek, Übergänge und inverse Kinematik an einer Testfigur erproben.
5. **Tests und MCP ausbauen.** Gemeinsame Browser-Tests, gezielte Vorschauen und die geplanten Agentenoperationen umsetzen. Tokenverbrauch mit den Ausgangswerten vergleichen.
6. **Weitere Module auslagern.** Audio, Effekte, Eingaben, UI und Multiplayer anhand konkreter Anforderungen beider Spiele schrittweise vereinheitlichen.
7. **Shooter integrieren.** Geeignete Module einzeln zuschalten, Verhalten und Leistung mit dem bisherigen Stand vergleichen und die Rückfalloption bis zur Abnahme erhalten.
8. **Spielvorlagen erstellen.** Bewährte Kombinationen aus Modulen, Presets und Tests für weitere Browsergames bereitstellen.

## Fortschritt

| Plan | Umsetzung im Repo | Stand |
| --- | --- | --- |
| `core/` | `crates/engine-core` | Zeitschritt, Entities, Fahrzeug, Kollision (statisch, Terrain), eigene Physik (Körper, Impulse, Warm Start, Ereignisse), Character-Controller, Replays, Hash |
| `bridge/` | `crates/engine-wasm` und `packages/engine-runtime/src/forma` | gebündelter Export, Forma-Adapter auf `loadWorld` |
| `runtime/` | `packages/engine-runtime` und `examples/web-demo` | Playground mit acht Szenen, Kameras, Animationsgraph, Gangarten, IK, Web Audio und Partikeln |
| `testing/` und `mcp/` | `tools/engine-ops.ts` und `tools/engine-cli.ts` | 21 CLI-Operationen und 22 Werkzeuge im stdio-MCP-Server `tools/engine-mcp.ts` (docs/mcp.md); Qualitätslauf `tools/quality.ts` |
| Umsetzung 1 | isolierter Kern, WASM, Demo, Messungen | erledigt |
| Umsetzung 2 | Fahrzeug in Rust, Rust/JS-Vergleich mit identischen Eingaben | Demo erledigt; Vergleich mit dem echten Racing-Spiel (nur lesend) in docs/racing-compatibility.md, Migration nicht begonnen |
| Umsetzung 3 | versioniertes Forma-Paket laden, Collider und Marker prüfen | erledigt mit momiji r4 und mediterranean-valley r1, inkl. Terrain-Kollision |

Racing, Shooter und Forma wurden nicht verändert.

## Phase 3

[Valley · Erkundung](docs/exploration.md) verbindet zu Fuß und im Auto die Rust-Simulation mit der Forma-Welt. Die Demo umfasst Kontaktrotation, Figurenkollisionen, eine NPC-Patrouille, Animation, räumlichen Ton, Wetter und das Fahrprofil Touring. Das MCP-Werkzeug `explore_check` prüft den vollständigen Fahrzeugwechsel. Der Replay-Export ist seit Phase 5 verfügbar.

## Phase 4

[Gemeinsame Module](docs/shared.md) für beide Spiele umfassen optimierte Kollisionsabfragen, lokale Umplanung und Strecken-Bots, Tastatur, Maus und Controller, 3D-Ton, Wetter, Licht, Partikel, Instancing mit LOD und Sichtprüfung sowie ein gemeinsames Menü und HUD. Drei neue MCP- und CLI-Werkzeuge prüfen Vorgaben, Verhalten und Leistung. Die Integration in die Online-Spiele bleibt getrennt.

## Phase 5 · Umgesetzt

[GameSession und die beiden Demos](docs/integration.md) bilden die gemeinsame Browser-Schnittstelle für Racing und Shooter. Beide Online-Spiele bleiben unangetastet.

| Schritt | Ergebnis in Kern |
|---|---|
| M33 | Gemeinsame API zum Laden, Starten, Pausieren und Freigeben einer Szene |
| M34 | Einheitliche Ereignisse für Kontakte, Triggerzonen und Respawns |
| M35 | Replays mit Eingaben und Zustandsprüfung für Figuren und Fahrzeuge, einschließlich Wechsel in Valley |
| M36 | Automatische Browser-Tests für beide Steuerungsarten bei 30, 60 und 144 FPS |
| M37 | Vollständige Framezeiten, Ladezeiten und Speicherverbrauch messen und mit dem letzten Stand vergleichen |
| M38 | Zwei eigenständige Browser-Beispiele mit derselben API und einer kurzen Integrationsanleitung |

## Phase 6 · Umgesetzt

Die [gemeinsamen Rundenregeln](docs/rounds.md) laufen in Rust. Sprint und Parcours prüfen beide Steuerungsarten. Beide Online-Spiele bleiben unverändert.

| Schritt | Ziel |
|---|---|
| M39 | Spielablauf mit Countdown, Start, Zeitlimit, Ende und Neustart steuern |
| M40 | Forma-Marker als Startpunkte, Zielbereiche und Sperrzonen einlesen und prüfen |
| M41 | Bei einem Respawn einen freien, gültigen Einstiegspunkt für Figur oder Fahrzeug auswählen |
| M42 | Ziele, Punkte und Siegbedingungen über dieselben Regeln konfigurieren |
| M43 | Spielstände, Punkte und Timer in Replays erfassen und auf Abweichungen prüfen |
| M44 | Vollständige Durchläufe samt Neustart in Sprint und Parcours automatisiert testen |

## Phase 7 · Umgesetzt

[Lokale Mehrspieler-Runden](docs/multiplayer.md) laufen mit bis zu vier Teilnehmern in einer Rust-Welt. Sprint und Parcours bieten drei Bots, zwei Spieler an einer Tastatur oder Solo. Die Netzwerkübertragung bleibt offen. Racing und Shooter bleiben unverändert.

| Schritt | Ziel |
|---|---|
| M45 | Spieler und Bots mit eigenen IDs und getrennten Eingaben verwalten |
| M46 | Gleichzeitige Starts und Respawns ohne überlappende Positionen ermöglichen |
| M47 | Ziele und Punkte pro Teilnehmer erfassen und Gleichstände auswerten |
| M48 | Bots über dieselbe Eingabeschnittstelle wie menschliche Spieler steuern |
| M49 | Alle Eingaben und Einzelstände gemeinsam aufzeichnen und im Replay prüfen |
| M50 | Sprint und Parcours mit einem Spieler und drei Bots bei 30, 60 und 144 FPS testen |

## Phase 8 · [Lokaler Spielserver](docs/network.md) · umgesetzt

Sprint und Parcours laufen mit zwei bis vier Browser-Clients auf einem lokalen Spielserver. Racing und Shooter bleiben unverändert. Ein öffentliches Deployment ist nicht vorgesehen.

| Schritt | Ziel |
|---|---|
| M51 | Die Rust-Simulation auf dem Server ausführen und dort den verbindlichen Spielstand berechnen |
| M52 | Räume für bis zu vier Spieler erstellen, per Code beitreten und gemeinsam starten |
| M53 | Eingaben und Spielstände mit Ticknummern über WebSockets übertragen |
| M54 | Eigene Bewegungen sofort anzeigen, mit dem Server abgleichen und fremde Bewegungen glätten |
| M55 | Nach einem Verbindungsabbruch denselben Platz und den aktuellen Spielstand wiederherstellen |
| M56 | Beide Demos mit mehreren Browser-Clients, künstlicher Verzögerung und Verbindungsabbrüchen testen |

## Phase 9 · [Tickraten und Netzwerkdiagnose](docs/network.md) · umgesetzt

Kern unterstützt 60 und 120 Hz pro Raum und passt die Darstellung an schwankende Verbindungen an. Racing und Shooter bleiben unverändert.

| Schritt | Ziel |
|---|---|
| M57 | Server-Tickrate pro Raum vor dem Start wählen, standardmäßig 60 Hz und optional 120 Hz |
| M58 | Countdown, Rundendauer, Eingaben und Vorhersage an die gewählte Tickrate anpassen |
| M59 | Häufigkeit der Spielstandsübertragung unabhängig von der Simulation einstellen |
| M60 | Ping, Verzögerungsschwankungen, Datenverbrauch und Serverlast live anzeigen |
| M61 | Die Glättung fremder Bewegungen automatisch an schwankende Verzögerungen anpassen |
| M62 | Beide Demos mit vier Clients bei 60 und 120 Hz vergleichen und Wiederverbindungen unter Last prüfen |

## Phase 10 · [Mehrere Runden pro Raum](docs/network.md) · umgesetzt

Spieler können im selben Raum mehrere Runden spielen und nach Unterbrechungen weitermachen. Die Umsetzung bleibt in Kern und den beiden lokalen Demos. Racing und Shooter bleiben unverändert.

| Schritt | Ziel |
|---|---|
| M63 | Den lokalen Spielserver unabhängig von Vite starten können |
| M64 | Vor dem Countdown prüfen, ob alle Spieler die Karte geladen und ihre Bereitschaft bestätigt haben |
| M65 | Nach jeder Runde die Ergebnisse anzeigen und eine Revanche mit demselben Raumcode ermöglichen |
| M66 | Bei dauerhaftem Ausstieg des Gastgebers die Raumleitung automatisch übergeben |
| M67 | Nach einem Neuladen im selben Tab Platz und Spielstand wiederherstellen |
| M68 | Mehrere Räume parallel bei 60 und 120 Hz mit Rundenwechseln und Verbindungsabbrüchen testen |

## Phase 11 · [SQLite und Wiederherstellung](docs/network.md) · umgesetzt

Der eigenständige lokale Kern-Server stellt Räume und laufende Runden nach einem Neustart aus SQLite wieder her. Racing und Shooter bleiben unverändert.

| Schritt | Ziel |
|---|---|
| M69 | Raumcode, Einstellungen, Spielerplätze und Raumleitung lokal in SQLite speichern |
| M70 | Laufende Runden regelmäßig mit Ticknummer, Eingabeverlauf und Prüfsumme sichern |
| M71 | Nach einem Serverneustart den letzten gültigen Stand laden und die Runde pausiert halten |
| M72 | Spieler automatisch wieder verbinden und nach Bereitschaft gemeinsam fortsetzen |
| M73 | Beschädigte Sicherungen erkennen, auf den letzten gültigen Stand zurückgreifen und abgelaufene Räume löschen |
| M74 | Neustarts und Abstürze in parallelen Räumen bei 60 und 120 Hz testen und Endstände mit ununterbrochenen Läufen vergleichen |

## Phase 12 · [Profile und Spielverlauf](docs/profiles.md) · umgesetzt

Spieler können ihre Ergebnisse auch nach dem Schließen eines Raums wiederfinden. Die Umsetzung bleibt im lokalen Kern-Server und den beiden Demos. Racing und Shooter bleiben unverändert.

| Schritt | Ziel |
|---|---|
| M75 | Lokale Spielerprofile mit stabiler ID und frei wählbarem Anzeigenamen anlegen |
| M76 | Profile in der Lobby auswählen und Namen in der Rangliste anzeigen |
| M77 | Abgeschlossene Runden mit den vom Server bestätigten Ergebnissen dauerhaft in SQLite speichern |
| M78 | Den persönlichen Spielverlauf nach Spielmodus und Datum filtern |
| M79 | Gespielte Runden, Siege, Punkte und Spielzeit pro Profil und Modus auswerten |
| M80 | Bei Revanchen, Abbrüchen und Neustarts prüfen, dass jede abgeschlossene Runde genau einmal zählt |

## Phase 13 · Mehrspieler-Replays · umgesetzt

Abgeschlossene Mehrspielerrunden direkt aus dem Profilverlauf erneut ansehen. Die Umsetzung bleibt im lokalen Kern-Server und den beiden Demos. Racing und Shooter bleiben unverändert.

| Schritt | Ziel |
|---|---|
| M81 | Bestätigte Eingaben aller Spieler und die Rundenkonfiguration als Replay in SQLite archivieren |
| M82 | Replays aus dem Spielverlauf öffnen und fehlende Aufnahmen kennzeichnen |
| M83 | Wiedergabe pausieren, auf der Zeitleiste springen und das Tempo ändern |
| M84 | Während der Wiedergabe zwischen den Perspektiven der Spieler wechseln |
| M85 | Replays exportieren und einzeln löschen, ohne Ergebnisse und Statistiken zu verändern |
| M86 | Bei 60 und 120 Hz prüfen, dass Replays auch nach einem Serverneustart den ursprünglichen Endstand erreichen und keine zweite Wertung erzeugen |

## Phase 14 · Zuschauer und Kameras

Bis zu acht Zuschauer je Raum können ohne Spielplatz oder Eingaberecht live beitreten, die beobachtete Person wechseln und zwischen Verfolgung, Draufsicht und Seitenansicht wählen. Die Übertragung bleibt bei Revanchen aktiv.

## Phase 15 · Räumlicher Ton und Partikel

Sprint und Parcours nutzen die räumliche Audiowiedergabe für Motor, Schritte und Rundensignale. Lautstärke, drei Klangprofile und abschaltbare Partikel sind verfügbar. Ton startet stumm, reduzierte Bewegung wird berücksichtigt.

## Phase 16 · Asset-Streaming und Ladezeiten

Der gemeinsame Weltlader liest Dateien in Blöcken, priorisiert Metadaten und lädt höchstens vier Dateien parallel. Er zeigt Fortschritt, stoppt wartende Aufträge beim Szenenwechsel und begrenzt den Cache auf 96 MiB. Bereits gestartete Downloads bleiben für andere Szenen nutzbar.

## Phase 17 · Präzisere Boxenkollisionen

Der Rust-Kern prüft achsenparallele Körper gegen gedrehte und geneigte statische Boxen auf bis zu 15 Trennachsen. Tests prüfen freie Ecken, Kontaktnormalen und reproduzierbare Korrekturen.

## Phase 18 · Navigation und Bot-Steuerung

Fußgänger und Fahrzeuge reagieren auf Verkehr im Fahrweg. Die Wegsuche prüft auch schmale Hindernisse zwischen Rasterpunkten. Valley-NPCs planen bei Blockaden neu.

## Phase 19 · Schnellspiel und Raumverwaltung

Das Schnellspiel findet offene Räume mit gleichem Modus, gleicher Tickrate und gleicher Senderate. Private Räume bleiben separat. Die Lobby zeigt auf Abruf die Serverbelegung. Die Leitung kann den Raum vor oder nach einer Runde schließen.

## Phase 20 · Lokale Konten und Sitzungen

Optionale Konten mit Passwort und zwölfstündigen Sitzungen schützen die Profilwahl, den Verlauf und die Wiederverbindung. Gemeinsame Profile und Gastplätze bleiben verfügbar. Details zu geteilten Aufnahmen stehen in der [Anleitung](docs/profiles.md).

## Phase 21 · Versionierte Schnittstelle für Kern

Die gemeinsame API öffnet unabhängige Sitzungen und prüft binäre Replays in einer eigenen Simulation. Die Laufzeit prüft ABI-Version und Transformformat des WASM-Moduls beim Laden.

## Phase 22 · Lokales Paket für Browser und Node

Der Befehl npm run build:sdk in examples/web-demo baut ein privates ESM-Archiv mit WASM, Typen und Prüfsummen. Der Build startet beide Szenen ohne Renderer. [Paket verwenden](docs/sdk.md).

## Phase 23 · Paketprüfung vor der Spielintegration

npm run test:sdk prüft das Archiv, installiert es offline in einem leeren Testprojekt und kompiliert ein TypeScript-Beispiel. Node und Browser vergleichen Replays von Figur und Fahrzeug mit 60 und 120 Hz. Die Integration in die Spiele bleibt offen.

## Phase 24 · [Forma-Kompatibilität](docs/phase-24.md) · umgesetzt

Der Stand umfasst die Kern-Profile für Momiji r4, Frostwerk r5 und Mediterranean Valley r1. Geprüft sind Node, gerenderter Playground, SDK, CLI und MCP. Die Integration in die beiden Spiele bleibt getrennt.

| Schritt | Abnahme |
|---|---|
| M117 | Drei getrennte Kern-Profile zweimal reproduzierbar exportieren und pinnen |
| M118 | Paketdaten und Prüfsummen vor dem Laden prüfen |
| M119 | Kapseln und globales Terrain in Rust und WASM |
| M120 | Marker und deterministische Zonenereignisse |
| M121 | Navigation und Materialabfragen |
| M122 | SDK, Werkzeuge, Playground und Vergleich der drei Welten |

## Phase 25 · Technischer Vergleich

[Bestandsaufnahme](docs/phase-25.md) und reproduzierbare Fahr- und Bewegungsvergleiche sind abgeschlossen. Die Integration beginnt erst nach Freigabe. Zuerst soll Racing sein Fahrmodell mit festem Zeitschritt erproben.

## Phase 26 · Vorbereitung innerhalb von Kern

[Eingaben, Bewegung und SDK](docs/phase-26.md) erlauben den Vergleich mit externer Spiellogik. Racing und Shooter bleiben eigenständig. Die Anbindung eines Spiels bedarf einer separaten Freigabe.

| Meilenstein | Ergebnis |
|---|---|
| M123 | Zeitgestempelte Eingaben und begrenztes Aufholen |
| M124 | Optionales Richtungsprofil für Figuren |
| M125 | Wandkontakt und Eckentests |
| M126 | SDK 0.3.0 mit gemeinsamer Zeitsteuerung |
| M127 | Vergleich auf coast2, Momiji und Frostwerk |
| M128 | Qualität, Leistung und Kompatibilität |

## Phase 27 · Lokale Mehrspieler-Vorbereitung

Der [Raumserver](docs/network.md) prüft Eingaben, speichert historische Kollisionsformen und verhandelt das Übertragungsformat pro Verbindung. Die Kern-Demos prüfen Wiederverbindung und Darstellungsfehler. Spielregeln und Kommunikationsprotokolle der beiden eigenständigen Spiele bleiben unverändert.

| Meilenstein | Ergebnis |
|---|---|
| M129 | Eingabeprüfung nach Platz, Spielmodus, Zeit und Sequenz |
| M130 | Vorhersage mit geglätteter Laufzeit und Positionskorrektur |
| M131 | Rückwirkende Abstands- und Strahlabfragen über 250 ms |
| M132 | Kompakte Befehlsübertragung neben dem bisherigen Format |
| M133 | Verbindungsprüfung, Sitzplatzwiederherstellung und Nachladen fehlender Befehle |
| M134 | Wiederholbare Tests mit verzögerten und ausgelassenen Nachrichten |

## Phase 28 · Gemeinsame Physik

| Meilenstein | Ergebnis |
|---|---|
| M135 | Kontakte von Figuren mit Fahrzeugen und Körpern |
| M136 | Kräfte und Impulse am Weltpunkt mit Drehwirkung |
| M137 | Dynamische Boxen mit eigener Orientierung |
| M138 | Bewegliche Hindernisse und Plattformen mit Mitnahme |
| M139 | Materialabhängige Reibung und Rückprall |
| M140 | Lasttest und Vergleich von Server, Clients und Replay bei 60 und 120 Hz |

## Phase 29 · Gelände und ruhende Körper

| Meilenstein | Ergebnis |
|---|---|
| M141 | Streifkontakte schneller Kugeln mit dünnen Hindernissen |
| M142 | Neigung und Hangabtrieb für Fahrzeuge |
| M143 | Mitnahme auf geneigten Plattformen |
| M144 | Materialabhängige Haftung für Figuren |
| M145 | Ruhezustand und Aufwecken dynamischer Körper |
| M146 | Lasttest und zwölf Mehrspielerszenarien mit Hindernissen |

## Phase 30 · Mehrspielerleistung und Stabilität

| Meilenstein | Ergebnis |
|---|---|
| M147 | Wiederholbares Laufzeitprofil mit Speicherprüfung |
| M148 | Wiederverwendete Eingaben und Posen |
| M149 | Begrenzter Vorhersagepuffer |
| M150 | Kontrolle von Plätzen und Befehlsblöcken |
| M151 | Fehlerhafte Zustände ablehnen und erneut empfangen |
| M152 | Parallele Räume und simulierte Verbindungsstörungen |

## Phase 31 · Kompatibilität und Migrationsvorbereitung

| Meilenstein | Ergebnis |
|---|---|
| M153 | Paket und WASM-Funktionen prüfen |
| M154 | Abschaltbaren Vergleich mit unabhängiger Sitzung bereitstellen |
| M155 | Fehler und Grenzwerte ohne Eingriff ins führende Spiel behandeln |
| M156 | Node und Edge mit drei Forma-Welten vergleichen |
| M157 | Bewegungsproben für Racing und Shooter zusammenführen |
| M158 | Übergabe, Einstieg und Rückfall dokumentieren |

## Phase 32 · Lokale Testintegration beider Spiele

| Meilenstein | Ergebnis |
|---|---|
| M159 | Racing über das geprüfte Kern SDK starten |
| M160 | Fahrzeug im separaten Worker mit 120 Hz simulieren |
| M161 | Fahrbewegung und Laufzeiten vergleichen |
| M162 | Shooter mit dem SDK und den Spielcollidern verbinden |
| M163 | Wandkontakt, Sprint, Sprung, Rutschen und Hochziehen vergleichen |
| M164 | Abschalten, Neustart und Ausfall des Workers prüfen |

## Phase 33 · Bewegungsvergleich im Hintergrund

| Meilenstein | Ergebnis |
|---|---|
| M165 | Fahrzeugparameter und Startzustand in das separate Rust-Fahrmodell übernehmen. |
| M166 | Streckenverlauf, Kurven, Steigung und Untergrund berücksichtigen. |
| M167 | Beschleunigung, Bremsen, Gangwechsel und Drift abgleichen. |
| M168 | Sprint, Rutschen und Ducken im lokalen Controller nachbilden. |
| M169 | Greifbare Kanten prüfen und Hochziehen mit freiem Kopfraum simulieren. |
| M170 | Acht feste Abläufe und beide laufenden Clients mit SDK 0.8.0 prüfen. |

## Phase 34 · Rennen, Hindernisse und Mehrspielerbetrieb

| Meilenstein | Ergebnis |
|---|---|
| M171 | Drei vollständige Solorennen mit je drei Runden im Hintergrund vergleichen. |
| M172 | Nitro, Rampensprung, Seitenkontakt und Auffahren separat prüfen. |
| M173 | Gestapelte, überdachte und schwebende Deckungen auf beiden Karten testen. |
| M174 | Sicht, Treffer und Schulterperspektive mit 733 Teststrahlen vergleichen. |
| M175 | Vier Spieler mit Verzögerung, Ausfall und Respawn simulieren. |
| M176 | Langzeitabweichungen, Laufzeiten und WASM-Speicher messen. |

## Phase 35 · Rennverlauf, animierte Treffer und entfernte Spieler

| Meilenstein | Ergebnis |
|---|---|
| M177 | Ersten Fehler je Strecke anhand von Position und Geschwindigkeit lokalisieren. |
| M178 | Bremslast, Randsteine, Kurvenfahrt, Drift und Erholung im Rust-Modell abgleichen. |
| M179 | Streckenereignisse und Impulse für Fahrzeugpaare und Kettenkontakte testen. |
| M180 | Animierte Trefferflächen und bewegliche Deckung mit der Originalsicht vergleichen. |
| M181 | Entfernte Spieler im Beobachter zeitlich an beide Spielanzeigen angleichen. |
| M182 | Langzeitläufe, sechs Netzprofile, Kontaktfälle, Schüsse und Browserprüfungen wiederholen. |

## Phase 36 · Strecken, KI-Rennen und lokale Duelle

| Meilenstein | Ergebnis |
|---|---|
| M183 | Acht weitere Strecken mit je einem Fahrzeug über drei Runden vergleichen. |
| M184 | Drei Rennen mit je fünf KI-Gegnern, Windschatten und Kontakten prüfen. |
| M185 | Beweglichen Aufzug in Kern testen und Türbewegung mit dem Shooter vergleichen. |
| M186 | Sechs Waffenkombinationen über 30 Duellrunden vergleichen. |
| M187 | Pro Spiel eine lokale Partie mit zwei automatisierten Browserclients abschließen. |
| M188 | Rechenzeiten, WASM-Speicher und Abweichungen getrennt auswerten. |

## Phase 37 · Mehrspieler unter Last

| Meilenstein | Ergebnis |
|---|---|
| M189 | Serverkontakte in Reihenfolge auf die unabhängige Fahrzeugkopie anwenden. |
| M190 | Alpine mit drei Browserclients und drei unterschiedlichen Fahrzeugen fahren. |
| M191 | Bewegtes Ziel gegen die Trefferprüfung des Shooters vergleichen. |
| M192 | Klettern, Schießen und Waffenwechsel in einem Ablauf messen. |
| M193 | Meldungen verzögern, Positionsupdates auslassen und Clients während der Partie schließen. |
| M194 | Langzeitläufe und Abweichungen für beide Spiele auswerten. |

## Phase 38 · Abweichungen eingrenzen und korrigieren

| Meilenstein | Ergebnis |
|---|---|
| M195 | 48 Serverkontakte mit Richtungswechseln und wiederholten Impulsen vergleichen. |
| M196 | Ungültige Kontaktmeldungen ohne Zustandsänderung ablehnen. |
| M197 | Standfläche im Arena-Modus bis zum tatsächlichen Verlassen der Kante erhalten. |
| M198 | Zielzoom und leises Gehen im lokalen Beobachter berücksichtigen. |
| M199 | Die kombinierte Kletterfolge mit einem Millimeter Prüflimit absichern. |
| M200 | Langzeitläufe und Browserprüfungen einschließlich Worker-Ausfall wiederholen. |

## Phase 39 · Lokaler Parallelbetrieb und Übergabe

| Meilenstein | Ergebnis |
|---|---|
| M201 | KI-Positionen und Serverkontakte im lokalen Racing-Beobachter erfassen. |
| M202 | Drei Fahrzeuge mit Kontaktmeldungen über eine Runde vergleichen. |
| M203 | Bewegung und animierte Ziele in beiden Duellclients verbinden. |
| M204 | Schussstrahlen, Waffenwechsel und Punkte unabhängig im Worker vergleichen. |
| M205 | Stoppen, Neustart, überfüllte Warteschlange und fehlenden Worker in beiden Oberflächen testen. |
| M206 | Prüfbericht mit SDK-Prüfsumme erzeugen und Pilotversuch abgrenzen. |

## Phase 40 · Aktive Racing-Zeitfahrt mit Rückfalloption

| Meilenstein | Ergebnis |
|---|---|
| M207 | Eigenen lokalen Pilotserver für Alpine und Coupé einrichten. |
| M208 | SDK, Einzelspielermodus, Fahrzeugparameter und Startzustand prüfen. |
| M209 | Fahrphysik bei 120 Hz übernehmen und nur die Darstellung interpolieren. |
| M210 | Racing synchron weiterrechnen und im Fehlerfall sofort zurückschalten. |
| M211 | Vier Bildraten, vier Fehlerarten und den Wechsel in der Oberfläche prüfen. |
| M212 | Betriebsgrenzen und nächste Fahrtests dokumentieren. |

## Phase 41 · Klassische Rennen mit KI-Gegnern

| Meilenstein | Ergebnis |
|---|---|
| M213 | Elf Strecken und acht Serienfahrzeuge im lokalen Piloten freigeben. |
| M214 | Fünf KI-Gegner auf drei Schwierigkeitsstufen einbinden. |
| M215 | Kontaktpositionen und Windschatten gegen Racing prüfen. |
| M216 | Wandkontakte und Bahnübergang auf Red Mesa korrigieren. |
| M217 | Manuellen Wechsel und automatischen Rückfall mit Gegnern testen. |
| M218 | 176 vollständige Rennen vergleichen und drei Browserfahrten prüfen. |

## Phase 42 · Racing ohne Rückfall auf die alte Fahrphysik

| Meilenstein | Ergebnis |
|---|---|
| M219 | Ein bis drei Runden im lokalen Racing-Server unterstützen. |
| M220 | KI-Fahrentscheidungen und Beschleunigung gemeinsam in Rust berechnen. |
| M221 | Überholen, Windschatten und Kontakte mit dem Spieler über Kern abwickeln. |
| M222 | Action-Modus mit Item-Flugbahnen und Sonderantrieb anbinden. |
| M223 | Umschalter und Parallelfahrt entfernen, bei Fehlern stoppen und Neuladen anbieten. |
| M224 | Alle 320 klassischen Rennen und wiederholte Action-Rennen prüfen. |

## Phase 43 · Offline-Spiellogik für Racing

| Meilenstein | Ergebnis |
|---|---|
| M225 | Sprünge, Flugzustände und Landungen in Rust berechnen. |
| M226 | Streckenereignisse, Hindernisse und Abkürzungen in Kern auswerten. |
| M227 | KI-Routen, Bremsprofile und Fahrzeugkontakte im Feld übernehmen. |
| M228 | Alle fünf Items einschließlich Treffer und Wirkungsdauer verarbeiten. |
| M229 | Rundenzeiten, Platzierungen, Punkte, Stunts und Ghosts übernehmen. |
| M230 | Rennserien und Browser-Zieleinlauf prüfen und gemeinsame Puffer für das Feld verwenden. |

## Phase 44 · Racing-Multiplayer mit Kern

| Meilenstein | Ergebnis |
|---|---|
| M231 | Rennen mit der gemeinsamen Rust/WASM-Simulation serverseitig bei 120 Hz ausführen. |
| M232 | Private Räume, Streckenwahl, Meisterschaften und synchronisierten Start anbinden. |
| M233 | Eingaben bestätigen, lokal vorhersagen und mit Serverzuständen abgleichen. |
| M234 | Spielerkontakte, Windschatten und Item-Wirkung auf dem Server berechnen. |
| M235 | Zielzeiten, Plätze und Punkte serverseitig werten und unzulässige Eingaben verwerfen. |
| M236 | Parallele Räume, sechs Fahrer, Zeitverzögerungen, Ausfälle und Browser-Zieleinlauf prüfen. |

## Phase 45 · Racing für den Online-Testbetrieb

| Nr. | Ziel |
|---|---|
| M237 | Eigenständiges Server- und Browserpaket mit identischem Kern-WASM bauen. |
| M238 | Adresse, HTTPS und WSS konfigurieren und die Browser-Origin prüfen. |
| M239 | Einmaltickets, optionalen Zugangscode, Limits und Prüfung der Eingaben einsetzen. |
| M240 | Startplatz nach Verbindungsabbruch reservieren und Ergebnisse in SQLite sichern. |
| M241 | Bereitschaft, Fehler und kontrolliertes Beenden für Neustarts unterstützen. |
| M242 | Parallele Lobbys, Latenz, fehlende Nachrichten und Wiederverbindung lokal testen. |

## Phase 46 · Geschlossener Racing-Test auf einem PC

Der Auftrag bleibt ausdrücklich lokal. Ein externer Test mit echten Spielern ist ausgeschlossen.

| Nr. | Ziel |
|---|---|
| M243 | Lokale Testinstanz auf Port 5346 mit eigener SQLite-Datei starten. |
| M244 | Anmeldung und private Raumlinks prüfen. |
| M245 | Live-Dashboard mit Ping, Tickrate, Prozesslast und Verbindungen bereitstellen. |
| M246 | Zwei Browserprofile und bis zu sechs simulierte Fahrer pro Raum lokal testen. |
| M247 | Abbrüche, verzögerte Eingaben und parallele Räume prüfen. |
| M248 | Ergebnisse dokumentieren und lokale Freigabe beurteilen. |

## Phase 57 · Riptide

Im Duell berechnet der Server Trefferzonen, Streuung, Magazin und Nachladen. Er misst die Netzlaufzeit, begrenzt den Rückblick und prüft Eingaben. Ein geschlossener Zugang und lokale Tests mit gestörter Nachrichtenfolge bereiten den nächsten Spieltest vor. Das SDK bleibt bei 0.12.0. [Details](docs/phase-57.md)

## Phasen 54–56 · Riptide

Für diese drei Phasen sind lokale Änderungen und Commits im Shooter samt Backend freigegeben. Keine Änderungen an Racing oder Forma, kein Deployment.

- Phase 54 verbindet Bewegung, Ausrüstung, Rückstoß, Sichtprüfung und Trainingsziele mit Kern 0.12.0. Das Spiel liefert Szenengeometrie und übernimmt Darstellung, Kameraeffekte und Audio.
- Phase 55 verwendet dieselben Rust-Module nativ im Duellserver. Die Karten werden aus den gepinnten Forma-Exporten abgeleitet. Eingabebestätigung, Positionshistorie und Wiederverbindung gehören zum neuen Protokoll. Alte Clients sind inkompatibel.
- Phase 56 prüft Laufzeitkosten, Speicher, eigenständige Builds und den lokalen Docker-Start. Die Konfiguration für einen externen Dienst wird dokumentiert.

## Phasen 48–52 · Racing

Startdateien komprimiert, Überholwertung korrigiert, Vorhersage begrenzt und Wiederverbindung abgesichert. Browser- und Serverprüfungen liefen lokal. [Ergebnisse und offene Hardwaretests](docs/phase-52.md) · [Messwerte](docs/benchmarks.md).

- Phase 48 · Startdateien, Minikarte und Instanzdaten optimieren und messen.
- Phase 49 · Überholwertung korrigieren und alle Strecken und Modelle mit drei Bildraten prüfen.
- Phase 50 · Vorhersage, veraltete Eingaben und Wiederverbindungen in mehreren Lobbys testen.
- Phase 51 · WASM-Gleichheit, Testauswahl, Portkonflikte und Kern-Prüfstand absichern.
- Phase 52 · Lokale Generalprobe im Browser und auf dem Server dokumentieren.

## Phase 47 · Direkte Integration in Racing

Für diese Integration ist die Arbeit im Racing-Repo ausdrücklich freigegeben. Keine Änderungen am Shooter und kein Deployment.

| Nr. | Ziel |
|---|---|
| M249 | SDK als versioniertes npm-Archiv in Racing einbinden. |
| M250 | Offline-Rennen, Fahrphysik und KI direkt mit Kern ausführen. |
| M251 | Multiplayer-Client und autoritativen Server in Racing zusammenführen. |
| M252 | Alten Party-Server und ersetzte Integrationskopien entfernen. |
| M253 | Racing eigenständig einschließlich Offline-HTML bauen. |
| M254 | Fahrtests, Browser, Server und Zustände gegenüber Phase 46 prüfen. |

## Pflege

Bei jeder Planänderung aktualisieren wir diese Datei und das Standdatum. Sie beschreibt jeweils den aktuell vereinbarten Weg.

## Phase 59 · Gemeinsame SDK-Updates

Das SDK 0.12.1 mit ABI 1 bündelt Browser-WASM und die nativen Bewegungs- und Waffenmodule. Racing und Shooter bleiben eigenständig baubar. Die Übernahme beider Pins, Prüfungen, Wiederherstellung und MCP-Freigabe beschreibt die [Update-Anleitung](docs/phase-59.md). Die manuelle Online-Abnahme aus Phase 58 übernimmt der Nutzer.
