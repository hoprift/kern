# CHANGELOG

## Kern 0.50.0

Der Updater erkennt die Versionsprüfung über `runtimeLoader` und gleicht abweichende native Paketversionen anhand beider Cargo-Dateien ab. Die Studio-API erzeugt neue Marker-Runden mit 0.50.0 und akzeptiert weiterhin archivierte Versionen.

Die [Agentenmodule](docs/agent-systems.md) verbinden Objektkomponenten, Wetter, Lebenswerte, Ökosysteme, Statik und gespeicherte Regionen. Neue SDK-Funktionen ergänzen Fraktionsbeziehungen, Gruppenrollen, Auftrieb, Fahrzeugschäden, Motion Matching und Posenübergänge. CLI und MCP erhalten `game_assemble` und `region_simulate`. Die WASM-ABI bleibt bei 1.

Studio prüft strukturierte Projektstände beim Speichern mit dem versionierten Sandbox-Bundle und Kern.

Die Plattform-API vermittelt WebRTC-Sprachverbindungen für Party-Mitglieder. Audio wird nicht in der API gespeichert.

Kern 0.42.0 verbindet [Spielmechaniken und Ressourcen](docs/mechanics.md), [NPCs und Missionen](docs/minds-missions.md), [Geräteprofile und Balancing](docs/adaptive-balance.md), Bewegungsebenen und Materialreaktionen. WASM-ABI 1 bleibt kompatibel.

Kern 0.41.0 ergänzt [Bauprüfung, Nahkampf, Effekte und Serienrezepte](docs/components.md), gemeinsame Renn- und Shooter-Funktionen sowie checkPlayability für Arenen und Weltmissionen. Die öffentliche WASM-ABI bleibt bei 1.

Kern 0.40.0 ergänzt [Komponenten und Inventar](docs/components.md), [Forma-Navigation](docs/navigation.md) und [Zustandsreplikation](docs/component-replication.md). Die neuen Module sind optionale Exporte von @kern/runtime. WASM-ABI 1 bleibt erhalten.

## Unveröffentlicht

[Regressionsaufnahmen](docs/regression.md) halten Fahrzeuge, Bewegung, Kollisionen, Treffer, Projektile, KI, Vorhersage und Mehrspieler-Stände gegen gespeicherte Referenzwerte. Dieselben Skripte laufen in `cargo test` und gegen das WASM-Paket. Das Verhalten der Engine bleibt unverändert.

Beim direkten Spielaufruf ohne gültige Sitzung zeigt Hoprift eine Anmeldeseite mit Spielmotiv und einem Button zum Start über die Lobby.

## Kern 0.39.1
- Gemeinsame Client-Funktionen für Grafik, Spielschleife, Eingabefokus, Audio, Messwerte, Zeitfenster und Netzwerkbestätigungen. Die WASM-ABI bleibt bei 1.
- Die Sprintprofile für Riptide sind Teil des gemeinsamen nativen und WASM-Builds. Der bisherige Standardwert bleibt erhalten.
- Studio erzeugt neue Definitionen für Kern 0.39.1 und Hoprift 1.6.0. Die Validierung unterstützt ältere Definitionen mit dem bisherigen Pin.

## Kern 0.38.0
- Das Runtime-SDK enthält gemeinsame Umgebungsprofile für Beleuchtung, Atmosphäre, Wasser und Wind. Farbkorrektur, Lagunen-, Gelände- und Vegetationsshader stehen als wiederverwendbare Bausteine bereit. Die WASM-ABI bleibt unverändert.

## Hoprift-Plattform
- Die Studio-API unterstützt das Freigeben und Zurückziehen einzelner Spielversionen. Chats und Spielstände bleiben privat.


- Die API speichert die Spielerwahl pro Studio-Projekt und behandelt ältere Stände als Einzelspieler. Partys und Warteschlangen prüfen die serverseitige Raumfreigabe. Alte Einladungen zu gesperrten Spielen bleiben unwirksam.

## Kern 0.37.0 · Blöcke 15 bis 24

- [Spielprofile und Teamregeln](docs/extensions.md) erweitern den SDK-Einstieg. Die WASM-Datei muss mit dem SDK aktualisiert werden.
- Kern unterstützt Greifen, Werfen und wiederholbare Regeln. Der Playground ergänzt Bewegungsprofile, Kamerazonen, Minikarte, Musik und adaptive Auflösung.

## Kern 0.36.0 · Block 14 · 19.12.2026

- [Fortschritt](docs/progression.md) ergänzt Spielpläne um Beute, Herstellung, Handel, Waffen- und Rüstungsränge, Erfahrung und Fähigkeiten.
- Die Spieltests prüfen zwei Ausrüstungspfade und einen Vergleichslauf ohne Ausgaben. SDK und Playground zeigen den Bestand während der Partie.

## Kern 0.35.0 · Block 13 · 19.12.2026

- [Spielpläne](docs/blueprint.md) verbinden sieben Zieltypen mit Forma-Marken. SDK, CLI und MCP liefern Schema und Testbericht.
- Eskorten können eine Zwischenphase abschließen. Vorräte und gerettete Personen unterstützen die Verteidigung im Nachtfinale.
- Zwei Bot-Strategien testen Zeitlimit und Sieg bei 30, 60 und 120 Hz samt Replay.

## Kern 0.34.0 · Block 12 · 19.12.2026

- [NPCs und Eskorten](docs/npcs.md) ergänzen neutrale Personen, Verbündete, Flucht, Deckung und Gruppenabstände.
- Wachen können ihr Sichtfeld, Geräusche und Meldungen aus derselben Gruppe auswerten.
- Das SDK liefert `state.npcs` sowie Ereignisse für Rollenwechsel, Verhalten, Gesundheit und Wahrnehmung. Die Marea-Eskorte wird bei 30, 60 und 120 Hz geprüft.

## Kern 0.33.0 · Block 11 · 19.12.2026

- [Missionen mit mehreren Phasen](docs/story.md) unterstützen eigene Werte, Inventar, Zeitziel, Fähigkeiten und Gegnerprofile.
- Das SDK liefert Phasenwechsel, Regelaktivierungen und Bestandsänderungen. Die Spielstände erfassen auch laufende Effekte und Abklingzeiten.
- Der lokale Planer versteht Rettungsaufträge mit Schlüsseln, Befreiung und zeitlich begrenztem Schutz. Die Positionen liefert Forma.

## Kern 0.32.0 · Block 10 · 19.12.2026

- [Gameplay-Schnittstelle](docs/gameplay.md) für GameDefinition 1 und Studio-Markerrunden mit Kern-Kennung 0.21.0. Zustände, Ereignisse und Transformationen pro Tick abrufen.
- Neue Triggerbedingungen `anyOf` und `minHealth` sowie wiederholte Auslösungen im Rust-Kern. Bestehende Regeln behalten ihre bisherige Hash-Berechnung.
- Spielstand mit Eingabefolge sichern, beim Laden prüfen und weiterspielen. Öffentliche Paketprüfung in Node und Browser erweitert.

## Kern 0.31.0 · Block 9 · 19.12.2026

- [Folgeprompts](docs/mission-edits.md) für Forma-Spiele im Playground, SDK und über `forma_mission` mit `base`.
- Vorschau mit Regeländerungen, Spieltests, Restleben und Zeitreserve. Projekte lokal erneut öffnen und von früheren Versionen weiterarbeiten.
- Der lokale Forma-Worker bearbeitet vorhandene Studio-Layouts. Änderungen an Regeln und Darstellung verwenden das bisherige Weltpaket.

## Kern 0.30.0 · Block 8 · 19.12.2026

- [Darstellungsprofile](docs/darstellung.md) für Forma-Missionen mit Tageszeit, Wetter, Schulterkamera und abgestimmten Anzeigen.
- Der Playground zeigt Reaktionen auf Treffer und Landungen, blendet Schaden ein und spielt räumliche Signale ab. Die Fußstützen verwenden die Weltposition auch unter einem beweglichen Drehpunkt.
- Das SDK exportiert presentationFor, palettes und den Typ Presentation. Das Feld presentation ist optional.

## Kern 0.29.0 · Block 7 · 19.12.2026

- Optionale Fähigkeiten in Einzelspieler-Missionen mit Ausdauer, Rolle und Doppelsprung. Belegungen lassen sich im Playground ändern.
- Waffenwechsel, Munition, Heilung und doppelte Schadenswirkung. Neue Gruppentaktik für Wachen.
- Fünf neue [Spielprofile](docs/spielprofile.md) mit Bot- und Replay-Prüfung. Das SDK bietet KIT_ACTION und kitStatus().

## Kern 0.28.0 · Block 6 · 19.12.2026

- Neuer Modus prompt für Forma-Missionen in Playground, SDK, CLI und MCP. Der vorhandene Ziellauf bleibt voreingestellt.
- Missionsvorschau, Einführung und Ergebnis mit aufgabenbezogenen Hinweisen. Spielpakete enthalten im neuen Modus die eingegebene Idee.
- Nachvollziehbare Anpassung von Zeit, Wachschaden und Patrouillen mit erneuter Prüfung der Siegbedingungen.

## Kern 0.27.0 · Block 5 · 19.12.2026

- Infiltration als zusätzlicher Missionsmodus im Playground, SDK, CLI und MCP. Der Ziellauf bleibt voreingestellt.
- Aktionen an Forma-Props, Wachen mit Geländehöhe und Sichtprüfung, Schlüssel und alternativer Kampfsieg.
- Getrennte Prüfberichte und 60-Hz-Replays für beide Siege. Das bisherige Kampfpufferformat bleibt lesbar.

## Kern 0.26.0 · Block 4 · 19.12.2026

- [Level aus Forma](docs/forma-mission.md) nutzt den vorhandenen Forma-Worker zur Erstellung. Kern wertet dessen Zielmarker und Bodenprofil für Runden zu Fuß aus.
- Der Playground kann Pakete importieren und geprüfte Läufe speichern. SDK, CLI und MCP ergänzen die Weg- und Replay-Prüfung.

## Kern 0.25.0 · Block 3 · 19.12.2026

- [Spiele aus Text und Plänen](docs/game-generation.md) im Playground, in CLI und MCP über game_generate und im SDK über kern.prepareGame.
- Ein Bot prüft Sieg und Replay bei drei Tickraten. Die Korrekturschleife dokumentiert geänderte Parameter. Fehlgeschlagene Läufe ersetzen kein gespeichertes Spiel.

## Kern 0.24.0 · Block 2 · 19.12.2026

- [Gegner und Kampf](docs/combat.md) für Spieldefinitionen in der Arena. Gegner patrouillieren, verfolgen und kündigen Angriffe an. Deckung und Ausweichen schützen vor Treffern.
- Das SDK ergänzt ATTACK und combatStatus(). Die Wächterhalle demonstriert die Regeln. Bestehende Tastenbelegungen werden um die Angriffstaste ergänzt.

## Kern 0.23.0 · Block 1 · 19.12.2026

- Phasen 111 bis 114 ergänzen [Spieldefinitionen](docs/game-definition.md) in CLI, MCP, Playground und SDK. Drei spielbare Beispiele unterstützen JSON-Import und Export.
- Der Core verwaltet Leben, Punkte, Ressourcen, Auslöser, Türen, Sieg, Niederlage und Zeitlimit. Aufzeichnungen enthalten die Regeln und prüfen den Spielzustand mit.

## Studio-Karten · 19.12.2026

- Validierte Kartenentwürfe und reproduzierbare Kern-Pakete für Studio-Prompts.

## Studio · 19.12.2026

- Projektgebundene Marea-Archive und Kern-Pakete in PostgreSQL mit Kopie, Versionsverlauf, Zugriffsschutz und Wiederherstellungstest.

## Dokumentation · 19.12.2026

Englische README mit SDK-Einstieg und neuen Bildern aus Valley, Physik-Sandbox und Character-Controller.

## Kern 0.22.0 · 19.12.2026

Das private npm-Archiv exportiert `rigFromPreset` und Kameratypen bei unveränderter ABI. Das [SDK-Beispiel](docs/sdk.md) zeigt eine Verfolgerkamera mit Spielerpose und Neustart. Der Archivtest prüft das Verhalten in Node und im Browser.

## Hoprift-Plattform · 19.12.2026

Die API prüft die Kontozuordnung offener Spielstände und verwaltet Spielwechsel und Beitrittsfehler pro Party-Start. Der lokale Server verwendet den Speicheradapter des Game SDK.

## Phase 110 · 19.12.2026

- Die [Freigabeprüfung](docs/release110.md) führt Build, SDK-Archiv, Langläufe, Browser und Netzwerk in einem maschinenlesbaren Bericht zusammen. Lokale Ergebnisse und noch ausstehende Geräteprüfungen sind getrennt ausgewiesen.
- Der Playground misst bewegte Körper und dichtes Raster getrennt. Der erste Physiktick wird unabhängig von den späteren Bildabständen ausgewertet.

## Phase 109 · 19.12.2026

- Sprint und Parcours fordern fehlende Updates auch bei ausbleibender Erstlieferung, verlorenem Endstand oder verlorener Ersatzlieferung nach.
- Die Netzwerkansicht zeigt den bestätigten Tick, Vorhersage, Korrekturen und Wiederverbindungen. Zähler bleiben beim automatischen Wiedereinstieg in die Runde erhalten.
- Zwei getrennte Browserkontexte prüfen die empfangenen Befehlsfolgen mit der Replay-Diagnose. Der Lasttest lässt auch Reparaturanfragen und Antworten ausfallen.

## Phase 108 · 19.12.2026

- Der A/B-Vergleich zeigt im Playground den ersten abweichenden Tick, Entity-IDs und Bewegungswerte. Eigene Dateien, die letzte Aufnahme und Fahrskripte sind kombinierbar.
- CLI und MCP liefern denselben strukturierten Bericht. Unterschiedliche Längen und abweichende gespeicherte Endwerte werden separat ausgewiesen.
- Escape schließt den aktiven Dialog, ohne zusätzlich die Einstellungen zu öffnen.

## Phase 107 · 19.12.2026

- Schnelle planare Boxen erfassen schmale Hindernisse auch an den Außenkanten. Anfangsüberlappungen werden vor schnellen Bewegungen korrigiert.
- Schnell rotierende Boxen prüfen Zwischenwinkel gegen statische Formen. Bei zusammengesetzten Körpern bleiben Öffnungen frei.
- Der Kontaktprüfstand zeigt den Stoppwinkel und die Körperpositionen zum Zeitpunkt der Kontaktmessung.

## Phase 106 · 19.12.2026

- Räumliche Abfragen teilen sich bei größeren Paketen ein Raster für dynamische Ziele.
- Der Lasttest zeigt für 128 Abfragen die Laufzeit, Kandidaten, Teilprüfungen, Treffer und Normalen.
- Vergleich gegen Phase 105 sowie Tests für Filter, Trefferreihenfolge und entfernte Ziele ergänzt.

## Phase 105 · 19.12.2026

- Instanzen lassen sich über ihre Entity-ID hinzufügen, entfernen und auswählen. Die Verwaltung übernimmt Matrizen und Farben beim Platzwechsel.
- Der Kugelregen verwendet vorhandene Puffer weiter. Ein zweiter Knopf entfernt die ältesten 50 hinzugefügten Kugeln.
- Beim Bruch ersetzt die Sandbox nur die betroffenen Instanzen durch ihre Teile. Der Browser prüft Auswahl, Pufferwachstum und Reset.

## Phase 104 · 19.12.2026

- Der Physik-Lasttest bietet drei Darstellungsmodi und zeigt die Anzahl gezeichneter und vereinfachter Instanzen sowie eingesparte Dreiecke an.
- Räumliche Gruppen, Sichtfeldprüfung und bildgrößenabhängige Detailstufen für einfarbige Instanzen ergänzt. Entfernte Instanzen werfen im automatischen Modus keine eigenen Schatten.
- Browservergleich für GPU-Zeit, Bildabweichung, Matrizen und Objektauswahl hinzugefügt.

## Phase 103 · 19.12.2026

- Die Sandbox gibt beim Reset Geometrien und Materialien von Fahrzeugen, Wänden und Debug-Objekten sowie ersetzte Instanzpuffer frei.
- Browserprüfung für WASM, JS-Heap, Renderer-Ressourcen, DOM und Listener bei wiederholten Szenenwechseln und Resets ergänzt.

## Phase 102 · 19.12.2026

- Automatischer Vergleich zweier WASM-Pakete mit sechs Replayprüfungen und wiederholten Lastmessungen für Bewegung, Ruhe und dichtes Kontaktraster.
- Markdown- und JSON-Berichte mit Streuung, konfigurierbaren Grenzwerten und optionalem Fehlerstatus für automatisierte Builds.

## Phase 101 · 19.12.2026

- Physikprofil für einzelne Ticks in Kistenwand und Lasttest ergänzt.
- Räumlich getrennte Gruppen früher aussortiert, Boxkontakte direkt berechnet und den Positionspuffer wiederverwendet. Der Solver kann bei unveränderten Impulsen ohne Gelenke früher stoppen.
- Vergleich mit Phase 100 für Kontaktreihenfolge, Ereignisse, Zustands-Hashes und Replays ergänzt.

## Phase 100 · 19.12.2026

- Die Physik sortiert Kollisionskandidaten im vorhandenen Speicher, überspringt redundante Achsentests und verwendet konstante Rotationswerte pro Kontakt erneut.
- WASM reserviert die Exportpuffer für alle Entities. Die Sandbox überträgt Instanzmatrizen ohne temporäre Sicht pro Körper.
- Neue Vergleichswerkzeuge, Messprotokolle und ein technischer Bericht dokumentieren Verbesserungen und offene Lastspitzen.

## Phase 99 · 19.12.2026

- Kugelabfragen prüfen Höhenfelder entlang der gesamten Strecke und liefern Kontaktpunkt, Normale und Weg bis zum ersten Treffer. Auch Ränder von Öffnungen zählen.
- Die Kamera verwendet für Gelände und Objekte dieselbe Kugelabfrage. Im Playground lassen sich Radius und Abstand zum Lochrand verändern.

## Phase 98 · 19.12.2026

- Die Kamera prüft den Weg zur gewünschten Position mit einer Kugel. Bewegliche Objekte können die Sicht blockieren, Trigger und das eigene Ziel bleiben ausgenommen.
- Schulter- und Verfolgerkamera berücksichtigen Übergänge und Kamerawackeln. Die Rückkehr lässt sich einstellen. Ein Prüfstand zeigt Kontakt und Kamerapositionen.

## Phase 97 · 19.12.2026

- Räumliche Abfragen liefern sortierte Treffer für Strahlen, Kugeln und achsenparallele Boxen. Filter berücksichtigen Ebenen, Trigger und eine auszuschließende Entity.
- Die Runtime bündelt mehrere Abfragen in einem WASM-Aufruf. Der Playground zeigt die Treffer und Normalen auf drei Vergleichsbahnen.

## Phase 96 · 19.12.2026

- Der Physiksolver unterstützt starre Verbindungen, begrenzte Scharniere, gedämpfte Federn, feste Abstände und Seile mit optionaler Bruchlast.
- Der Playground zeigt Winkel, Kräfte, Längen und Seilbruch im neuen Gelenkprüfstand. Die Runtime liest alle Zustände über einen gemeinsamen WASM-Puffer.

## Phase 95 · 19.12.2026

- Dynamische Körper können bis zu 16 Teilquader mit unterschiedlicher Gewichtsverteilung besitzen. Öffnungen bleiben für andere Körper frei.
- Schnelle Quader erkennen auch seitliche Treffer an dünnen statischen Boxen. Der Solver berücksichtigt mehrere Auflagepunkte von Verbundkörpern.
- Der Kontaktprüfstand zeigt Schwerpunkt, Kontaktproben und Impulse. Reibung und Rückprall lassen sich getrennt kombinieren.

## Phase 94 · 19.12.2026

- In „Valley · Erkundung“ und auf der Forma-Karte „kern-valley“ lädt die Kamera Geländedetails abschnittsweise nach. Ein grobes Basisgelände bleibt auch bei Ladefehlern sichtbar.
- Die Detailkarte zeigt Kameraposition, Auflösungen und Speicher der Geländegeometrie. Die LOD-Reichweite lässt sich während der Erkundung ändern.
- Kern prüft nachgeladene Abschnitte vor der Verwendung. Kollisionen und Replays greifen weiterhin auf die vollständigen Profildaten zu.

## Phase 93 · 19.12.2026

- Wachen umgehen bewegte Kisten, Autos und Bruchstücke. Bei einer kompletten Sperre warten sie am erreichbaren Ende ihres Weges und nutzen wieder geöffnete Durchgänge.
- Im Playground zeigt „Dynamische Wege“ die berechneten Routen und das begehbare Raster. Drei Aktionen verschieben Kiste und Auto und brechen die Holzsperre auf.
- Im Schleichparcours schützen zwei zusätzliche Kistenstapel den Startplatz vor der veränderten Blickrichtung bei der Rückkehr.

## Phase 92 · 18.12.2026

- Im Schleichparcours patrouillieren drei Wachen, untersuchen Geräusche und unterstützen sich nach einer Sichtung. Nach Sichtverlust suchen sie am letzten bekannten Ort und kehren anschließend zurück.
- Der Ausgang zeigt an, ob der Durchlauf unentdeckt gelungen ist. Sichtfelder, Ziele und Funkmeldungen lassen sich im Playground verfolgen.
- Die KI hört auch Aufpralle, die der Solver bereits kurz vor der geometrischen Berührung abfängt. Geduckte Schritte bleiben leise.

## Phase 91 · 18.12.2026

- Die neue Szene „KI · Sicht und Gehör“ zeigt eine Wache hinter zerstörbarer Deckung. Sie erkennt Figuren und Fahrzeuge und hört Schritte, Fahrgeräusche, Aufpralle und Brüche.
- Die Wache unterscheidet zwischen ruhig, aufmerksam und alarmiert. Sichtfeld, Geräuschradius und letzte Sichtung lassen sich einblenden.
- Tests prüfen Verdeckung, Sichtverlust, getrennte Erinnerungen, Zeitablauf und wiederholbare Zustände bei 60 und 120 Hz.

## Phase 90 · 18.12.2026

- Die Physik-Sandbox bietet eine Wand mit 240 Kisten und einen Lasttest mit bis zu 5.000 Testkörpern. Die Anzeige zeigt aktive und ruhende Körper, Kandidatenpaare und WASM-Speicher.
- Neue Kontakte erhalten ihre Impulse über eine sortierte Suche. Vollständig ruhende Szenen überspringen die Kontaktsuche. Im Lasttest entfällt dann auch der wiederholte Matrixtransfer.
- Reproduzierbare Messläufe im Browser und mit Node sind in [docs/benchmarks.md](docs/benchmarks.md) beschrieben.

## Phase 89 · 18.12.2026

- Neuer Bruchtest mit Glas, Holz und Beton für Figur, Fahrzeug und Mausimpulse.
- Der Core ersetzt einen zerstörten Körper einmalig durch acht bewegliche Teile. Der Playground zeigt die Anzahl der Brüche und den letzten auslösenden Impuls an.
- Tests für Masse, linearen Gesamtimpuls, Obergrenze, Reset und wiederholbare Treffer bei 60 und 120 Hz.

## Korrekturen nach Phase 88 · 18.12.2026

- Angestoßene Kisten verlieren am Boden Drehgeschwindigkeit und kommen zur Ruhe.
- Neue Fahrten im Playground verwenden eine mitdrehende Karosseriebox für Front, Heck und Seiten. Ältere Aufnahmen behalten ihre bisherige Kollisionsform.
- In Kern Valley folgen die Reifen am Brunnen der Höhe des Pflasters.

## Phase 88 · 18.12.2026

- Der Interaktionsparcours in der Physik-Sandbox bietet eine animierte Figur und ein steuerbares Fahrzeug. Beide können dieselben Kisten schieben und anstoßen.
- Seitliche Treffer drehen Kisten um ihre Hochachse. Im Parcours folgt der Kollisionskörper des Fahrzeugs den Abmessungen der Karosserie.

## Phase 87 · 18.12.2026

- Die Physik-Sandbox enthält drei Kistenstapel und zwei Gleitstrecken mit unterschiedlichen Reibwerten.
- Bei aktivierter Ruhefunktion schlafen abgestützte Körper gemeinsam ein. Ein Impuls oder eine Kollision weckt den betroffenen Stapel. Drehbare Kisten gleiten und verlieren auf der Auflagefläche Drehgeschwindigkeit.

## Phase 86 · 18.12.2026

- Die Physik-Sandbox startet im Impulsparcours mit Fahrzeug, Rampe, Kugeln und farblich nach Masse gekennzeichneten Kisten.
- Gezielte Stöße zeigen die Richtung, radiale Impulse zeigen die Reichweite. Stärke und Radius sind einstellbar. Core und WASM bieten dafür `radial_impulse` an.
- Die Sandbox zählt Kollisionsereignisse im Pausenzustand nur einmal pro Tick.

## Phase 85 · 18.12.2026

- Der Highlight-Editor verbindet überlappende Ausschnitte. Clips lassen sich auswählen, verschieben und mit individuellem Tempo als Folge abspielen.
- Schnittlisten lassen sich separat speichern und für die passende Aufnahme wieder laden. Die Originalaufnahme bleibt unverändert.

## Phase 84 · 18.12.2026

- Racing-Einzelreplays markieren Sprünge und Drifts auf der Zeitleiste. Ein Klick spielt den Ausschnitt mit Vor- und Nachlauf ab.
- Die Wiedergabe unterstützt halbes und Vierteltempo sowie eine Schleife für den gewählten Ausschnitt.

## Phase 83 · 18.12.2026

- Die Regie wechselt in Racing-Einzelreplays automatisch zwischen Streckenkamera, Verfolger und Motorhaube und wählt für Sprünge und Drifts bevorzugt seitliche Ansichten.
- Mit V oder der Kameraauswahl lässt sich die Regie übernehmen. Ein Klick auf „Regie“ setzt den Schnittplan fort.
- Vorwärts- und Rückwärtssprünge auf denselben Replay-Tick liefern jetzt denselben Interpolationsstand.

## Phase 82 · 18.12.2026

- Verfolgerkamera mit tempoabhängigem Abstand und Sichtfeld, Kurvenvorschau, Driftausrichtung und gedämpften Fahrwerksimpulsen.
- Sofortiges Heranziehen bei Hindernissen und sanfte Rückkehr. Kameraverlauf bei Reset und Replay-Sprüngen zurücksetzen.
- Gespeicherter Intensitätsregler und Browserprüfungen für verschiedene Kamerazeitschritte.

## Phase 81 · 18.12.2026

- Dreischichtiger Motorsound mit Leerlauf, Lastwechseln, akustischen Gangwechseln und Rückwärtsgang im Playground und Sprint.
- Eigener Motorregler im Playground, gemeinsame Spitzenbegrenzung und Ausblenden bei Pause und Replay-Sprüngen.
- Browserprüfung mit lokaler Hörprobe und Tests der Schaltübergänge bei 60 und 120 Hz.

## Phase 80 · 18.12.2026

- Synthetische Rollgeräusche für Asphalt, Gras und Sand im Racing mit vier Radkontakten. Bei Mischbelag bestimmt die Radlast die Anteile.
- Dynamische Schlupf- und Wassergeräusche, Fahrwerksimpulse und Ausblenden der Rollgeräusche in der Luft.
- Separater Regler für Reifen und Fahrwerk im 3D-Ton-Menü. Signalprüfung in Edge und Tests der Kontaktübergänge bei 60 und 120 Hz.

## Phase 79 · 18.12.2026

- Radlast, Lenkung und Bewegung steuern Bremsspuren, Driftspuren, Staub und Gischt im Racing mit vier Radkontakten.
- Eigener Schalter für Reifenspuren. Bis zu 1.024 Spursegmente und 512 Radpartikel. Reset, Teleport und Replay-Sprung leeren beide Puffer.
- Browserprüfungen für Asphalt und Gras, Flugphase, Regen, Puffergrenzen und Simulations-Hashes.

## Phase 78 · 18.12.2026

- Acht visuelle Oberflächenprofile für Racing und Parcours. Sieben vorhandene Forma-Materialnamen zugeordnet.
- Regen verändert Farbe und Rauheit mit örtlichen Unterschieden. Vereinfachte Umgebungsreflexionen ab Mittel, separat abschaltbar.
- Vergleich bei Mittag und Abend, Materialtests und Wiedergabe einer trockenen Rampenaufnahme im Regen.

## Phase 77 · 18.12.2026

- Tageszeit und Wetter steuern im Playground Sonnenfarbe, Himmelsverlauf, Umgebungslicht, Belichtung und Sichtweite.
- Kamerageführte Schattenkarte, separat zuschaltbares Bloom und gespeicherte Einstellungen. GPU-Prüfung mit getrennten Zeitmessungen für Schatten und Bloom.
- Fehlenden Ergebnistyp im MCP-Test aus Phase 76 ergänzt.

## Phase 76 · 18.12.2026

- Gemeinsames Three.js-Paket für Viewport, Kamera, Instanzen und Ressourcenfreigabe. Racing und Parcours bündeln statische Hindernisse.
- Vier gespeicherte Grafikprofile steuern Auflösung, Schatten und die Detaildistanz im Stresstest.
- Browservergleich mit Referenzbildern und Simulations-Hashes. Die Modulprüfung erkennt relative TypeScript-Importe auch bei abschließendem Verzeichnistrenner und lässt reine Typdeklarationen aus.

## Phase 75 · 18.12.2026

- Der [Character-Parcours](docs/phase-75.md) unterstützt variable Sprunghöhe, geschwindigkeitsabhängige Gangübergänge und eine getrennte Fußplatzierung für beide Beine.
- Treppe, Rampe und Fahrplattform haben eigene Startpunkte. Replays stellen den Start und die Plattformbewegung wieder her.

## Phase 74 · 18.12.2026

- [Vier Radkontakte](docs/phase-74.md) mit Federung, Dämpfung, Lastwechseln und Flugphasen. Der Playground zeigt die Werte je Rad und bietet eine geteilte Fahrbahn und eine Sprungrampe.
- Aufbau 6 speichert den gewählten Radtest im Replay und berücksichtigt den Fahrwerkszustand beim Hashvergleich.

## Phase 73 · 18.12.2026

- [Sieben Materialprofile](docs/phase-73.md) für die Teststrecke, Forma-Boden und Effekte. Ein Falltest in der Physik-Sandbox zeigt das unterschiedliche Rückprallverhalten von Sand, Holz und Metall.
- Die Fahrzeugreibung begrenzt jetzt auch Antrieb und Bremsen. Für ältere eigene Karten mit expliziter Reibung unter 1 kann sich dadurch die Fahrbahn eines Replays ändern.

## Phase 72 · 18.12.2026

- Der Live-Inspektor bietet eine ID-Suche, Vergleichspunkte für Position und Geschwindigkeit sowie Pfeile für Bewegung und Kontaktbeginn.
- Einzelspieler-Replays unterstützen Tickauswahl, Schritte in beide Richtungen und Sprünge aus dem Profiler. [Bedienung und Grenzen](docs/phase-72.md)

## Phase 71 · 18.12.2026

- Der Kern Playground zeigt die letzten 240 Bilder im Live-Profiler und exportiert Messungen als JSON.
- `node tools/profile71.ts` misst Schwarm und Fahrzeuge. Eine gespeicherte Referenz als Argument aktiviert den Vergleich.

## Hoprift · 18.12.2026

- Auth und API verwenden auf Render den zugewiesenen Port und bieten `/healthz` an. Die API lädt Signaturschlüssel vom konfigurierten Auth-Dienst.

- Hoprift im Night-Drive-Design mit öffentlicher Spielauswahl, Suche und kontogebundenen Favoriten. Nach Anmeldung öffnen sich Apex Rush und Riptide in eigenen Tabs. Karte und Modus bleiben im Spiel.
- Better Auth und eine eigenständige Rust-API mit PostgreSQL verwalten Profile, Freundschaften und Spieldaten. Schnittstellen für Spielserver, Warteschlange und Guthaben sind lokal getestet. [Betrieb und Grenzen](platform/README.md)
- Die lokalen Versionen von Racing und Shooter prüfen Hoprift-Sitzungen. Bestätigte Online-Ergebnisse, Erfolge und persönliche Einstellungen erscheinen im gemeinsamen Konto.

## Phase 70 · Serverleistung

- Racing kodiert Spielstände im Renn-Worker, begrenzt Rückstau und gibt alte Spielstände nach Rennende frei.
- Der Shooter verwaltet Räume in 16 Gruppen und begrenzt gleichzeitige WebSocket-Verbindungen. Ausgehende Posen kopieren nur freigegebene Felder.
- Der [gemeinsame Lasttest](docs/phase-70.md) erfasst Antwortzeiten, Bestätigungen, Speicher und CPU-Zeit.

## Phase 69 · Kern 0.21.0

- Racing sendet gehaltene Eingaben seltener und reagiert früher auf Richtungswechsel. Die Glättung gegnerischer Fahrzeuge passt sich der Verbindung an.
- Der Shooter bündelt wiederholte Eingaben verlustfrei und sendet Tastenwechsel früher. Die neue Kodierung wird pro Verbindung ausgehandelt. [Protokoll und Messungen](docs/phase-69.md)

## Phase 68 · Bildzeiten auf Low

- Racing verwendet bei identischer Kamera die Sichtbarkeit der statischen Kulisse erneut und bereitet die Materialien der Startaufstellung beim Countdown vor.
- Der Shooter aktualisiert nur ausgerüstete Modelle in der aktiven Perspektive und berücksichtigt beim Vorbereiten die Effekte der Zielszene.
- Die [Messwerkzeuge](docs/phase-68.md) unterstützen Phase 67 als Referenz, einstellbare Messdauer und die Zählung neuer Shader-Programme. Die SDK-Version bleibt bei 0.20.0.

## Phase 67 · Kern 0.20.0

- Der Effektpool stellt die exklusive Obergrenze belegter Plätze als `end` bereit. Bestehende IDs und die bisherige Schnittstelle bleiben erhalten.
- Racing aktualisiert Radmatrizen abhängig von Lenkung und Drehung. Der Shooter spart doppelte Welttransformationen. Beide Spiele übertragen kleinere Ausschnitte der Instanzpuffer.
- Die lokalen [Grafikwerkzeuge](docs/phase-67.md) messen einzelne CPU-Abschnitte, GPU-Pässe und Pufferupdates. Der Vergleich unterstützt Phase 66 als Referenz.

## Phase 66 · Kern 0.19.0

- Ein gemeinsamer Taktgeber steuert die Bildausgabe. Der Shooter bietet ein separates FPS-Limit.
- Racing bündelt Räder und Dekore, der Shooter die Zielscheiben im Training. Neue Detailstufen reagieren auf Last und lassen die Trefferprüfung unverändert.
- [Browsertests](docs/phase-66.md) mit fester Startaufstellung, Mehrfachaufrufen und Prüfung der Bildbegrenzung. [Messwerte](docs/benchmarks.md)

## Phase 65 · Kern 0.18.0

- Gemeinsamer Takt für optische Updates, Rust-Vorauswahl für Treffer im Training und wiederverwendbare Puffer in beiden Spielen.
- Racing berechnet Kurvenrichtungen direkt und zeichnet die Minikarte bei Änderungen. Shooter bündelt die Vorauswahl der Trainingsziele und berechnet Winkeldifferenzen beim Empfang.
- [Messanleitung](docs/phase-65.md) und [Vergleich](docs/benchmarks.md) mit 1%-Lows, Callback-Zeiten und Prüfung der Messstreuung.

## Phase 64 · Kern 0.17.0

- Gemeinsame Regelung für adaptive Auflösung, FPS-Ziel und die Wiederverwendung von Schattenkarten.
- Racing bündelt Reifenpartikel. Der Shooter bündelt Trainingsfiguren und Mündungsfunken.
- Beide Spiele bereiten Shader vor und vermeiden unnötige Kopien des Tiefenpuffers.
- [GPU-Vergleich und Bildprüfung](docs/phase-64.md) mit WebGL-Zeitmessung und optionalem Hardwarebetrieb in den lokalen Mehrspielertests.

## Phase 63 · Kern 0.16.0

- Vier gemeinsame Grafikprofile, Entfernungsstufen und Browservergleich für beide Spiele.
- Racing erhält gerichtete Schatten, Licht bei Boost und Bremsen, Glanz auf Lack und nasser Fahrbahn sowie Bloom im Geschwindigkeitseffekt.
- Im Shooter steuern die Profile Schatten, Waffenreflexionen, Mündungslicht, Raumnebel und Bloom. Die Darstellung blendet entfernte Objekte außerhalb des Sichtfelds vorübergehend aus.
- [Details und Grenzen](docs/phase-63.md)

## Phase 62 · Kern 0.15.0

- Gemeinsame SDK-Funktionen für Schallwege, Raumklang, Oberflächen und wiederverwendbare Partikel.
- Racing nutzt sie für Vorbeifahrten, Tunnel, Reifen, Boost und Landungen.
- Der Shooter dämpft Geräusche hinter Deckung und bündelt materialabhängige Einschläge. [Prüfungen und Grenzen](docs/phase-62.md)

## Phase 61 · Kern 0.14.0

Fahrzeugkontakte, Hindernisprüfung, Federung, Kamera, Bewegungsauflösung, Animation und Rückstoß aktualisiert. [Details](docs/phase-61.md)

## Phase 60 · Kern 0.13.0

Kompakte Steuerdaten, adaptive Wiedergabe und stabilere Wiederverbindungen in Racing und Shooter. [Messwerte](docs/benchmarks.md)

## Phase 59 · Kern 0.12.1

Das SDK bündelt WASM und native Shooter-Module. Ein gemeinsamer Befehl aktualisiert beide Spiele, prüft die Builds und sichert den vorherigen Stand lokal. MCP unterstützt Vorschau und freigeschaltete Updates. [Anleitung](docs/phase-59.md)

## Phase 57 · Shooter

Der Duellserver entscheidet über Trefferzonen, Streuung und Nachladen. Er misst die Netzlaufzeit selbst. Für geschlossene Tests unterstützt Riptide eine feste Frontend-Origin und ein gemeinsames Testpasswort. [Prüfungen und Grenzen](docs/phase-57.md)

## Phasen 54–56 · Shooter

Riptide verwendet Kern 0.12.0 für Bewegung, Waffen, Treffer und Training. Der native Duellserver bestätigt Eingaben und prüft Treffer. Die lokale Docker-Prüfung mit zwei Spielern und der eigenständige Build bestanden. [Übergabe und Einschränkungen](docs/phase-56.md) · [Messungen](docs/benchmarks.md).

## Phasen 48–52 · Racing

Startdateien komprimiert, Überholwertung korrigiert, Vorhersage begrenzt und Wiederverbindung abgesichert. Browser- und Serverprüfungen liefen lokal. [Ergebnisse und offene Hardwaretests](docs/phase-52.md) · [Messwerte](docs/benchmarks.md).

## Phase 47 · Direkte Integration in Racing

Racing verwendet das lokal versionierte Kern-SDK 0.11.0 für Einzelspieler und Multiplayer. [Start und Prüfbericht](docs/phase-47.md). Die neue geschlossene Racing-Instanz läuft auf Port 5347. Der Shooter blieb unverändert. Kein Deployment.

## Phase 46 · Geschlossener Racing-Test auf einem PC

Die [lokale Testinstanz](docs/phase-46.md) auf Port 5346 verwendet eine eigene Datenbank, Passwortanmeldung, private Raumlinks und ein Dashboard. Zwei automatisierte Browserprofile und simulierte Fahrer wurden lokal geprüft. Kein Deployment und keine Änderungen an den Nachbarprojekten.

## Phase 45 · Racing für den Online-Testbetrieb

Das [eigenständige Racing-Paket](docs/phase-45.md) enthält Browser, Server, Worker und SDK. Der Server unterstützt HTTPS/WSS, Zugangstickets, automatische Wiederverbindung, SQLite-Ergebnisse und kontrolliertes Herunterfahren. Standardmäßig nur Loopback. Kein Deployment und keine Änderungen an den Nachbarprojekten.

## Phase 44 · Racing-Multiplayer mit Kern

Der [lokale Racing-Party-Server](docs/phase-44.md) läuft mit dem Piloten auf Port 5340. Der Server simuliert mit 120 Hz und überträgt 20 Zustände pro Sekunde sowie Zielmeldungen. Zwei bis sechs Fahrer können auf derselben lokalen Instanz spielen. Kein Deployment und keine Änderungen an den Nachbarprojekten.

## Phase 43 · Offline-Spiellogik für Racing

Im [lokalen Racing-Server](docs/phase-43.md) verarbeitet Rust die Offline-Rennregeln einschließlich KI, Streckenereignissen, Items und Wertung. Der Browser liefert Streckendaten, Eingaben, Darstellung, Ton, Bildschirmwechsel und Speicherung. Beim Replay endet die Item-Sitzung und das restliche Feld fährt bei 120 Hz ins Ziel.

## Phase 42 · Racing ohne Rückfall auf die alte Fahrphysik

Der [lokale Racing-Server](docs/phase-42.md) verwendet Kern ohne Parallelfahrt und ohne Umschalter. Rust übernimmt die Fahrbewegung, KI-Entscheidungen, Kontakte mit dem Spieler und Item-Bewegungen. Streckenereignisse, Trefferfolgen und Wertung bleiben im Spiel. Der frühere Rückfall ist in Git unter `00f6fe1` erhalten.

## Phase 41 · Klassische Rennen mit KI-Gegnern

Der [lokale Racing-Pilot](docs/phase-41.md) unterstützt elf Strecken und acht Fahrzeuge, jeweils allein oder mit fünf KI-Gegnern. Kern berechnet die Spielerbewegung einschließlich Kontakten und Windschatten. Racing behält die KI-Steuerung und bleibt als Rückfalloption verfügbar. Alle 176 Vergleichsrennen erreichten das Ziel mit Kern.

## Phase 40 · Aktive Racing-Zeitfahrt mit Rückfalloption

Korrektur für Wandkontakt, Anfahren mit gezogener Handbremse, Rückwärtsfahrt und Flugphasen. 13 zusätzliche Fahrtests. Manueller Wechsel in beide Richtungen mit laufender Prüfung. Automatische Rückfälle bleiben bis zum Neustart gesperrt für eine erneute Übernahme.

Der [Racing-Pilot](docs/phase-40.md) ist über `npm run pilot:racing` in `examples/web-demo` verfügbar. Nur die lokale Einzelzeitfahrt kann die Fahrphysik von Kern nutzen. Racing bleibt als Rückfalloption erhalten. Keine Änderung der Spielprojekte oder der produktiven Server.

## Phase 39 · Lokaler Parallelbetrieb und Übergabe

Der [Übergabebericht](docs/phase-39.md) beschreibt den begrenzten Racing-Pilotversuch. `npm run test:phase39` nach `npm run test:migration` schreibt `.engine/review39.json`. Die Spiele behalten die Kontrolle. Interaktive Abweichungen und ein Unterschied beim Bodenkontakt bleiben offen.

## Phase 38 · Abweichungen eingrenzen und korrigieren

Der kombinierte Kantentest bleibt jetzt unter 0,03 mm. Der lokale Arena-Eingabepfad nutzt 32 Bit. Variable Bildzeiten bleiben eine eigene Fehlerquelle.

## Phase 37 · Mehrspieler unter Last

Lokale Belastungstests mit originalen Servern über `npm run test:phase37` nach `npm run test:migration`. Die Kontaktmeldungen kommen vom Server. Die Trefferprüfung mit bewegtem Ziel läuft separat in Node.

## Phase 36 · Strecken, KI-Rennen und lokale Duelle

SDK 0.11.0 erweitert die Hintergrundsimulation um KI-Kontakte, bewegte Boxen und Duelle. Die lokalen Serverpartien nutzen automatisierte Testclients. Beide Spiele bleiben unverändert und behalten die Steuerung. [Vergleich](docs/phase-36.md).

## Phase 35 · Rennverlauf, animierte Treffer und entfernte Spieler

Im [lokalen Vergleich](docs/phase-35.md) mit SDK 0.10.0 bleiben alle drei Solorennen über jeweils drei Runden unter 1 mm Positionsabweichung. 5 040 Schüsse auf animierte Originalfiguren stimmen in der Trefferklasse überein. Kern bleibt im Hintergrund.

## Phase 34 · Rennen, Hindernisse und Mehrspielerbetrieb

Der [lokale Vergleich](docs/phase-34.md) mit SDK 0.9.0 zeigt erhebliche Rückstände über drei Rennrunden. Alle 733 Teststrahlen stimmten bei Trefferklasse und Blockierung überein. Beide Spiele behalten die Kontrolle.

## Phase 33 · Bewegungsvergleich im Hintergrund

Im [Bewegungsvergleich](docs/phase-33.md) blieb Kern bei allen acht festen Abläufen unter 1 mm Positionsabweichung. Beide Spiele behalten die Kontrolle. Der Vergleich läuft ausschließlich über die lokalen Testserver mit `?kern=1`.

## Phase 32 · Lokale Testintegration beider Spiele

Die [lokale Testintegration](docs/phase-32.md) beobachtet Racing und Shooter in getrennten Testinstanzen. Die Spiele steuern weiterhin alle Zustände. Die normalen Spielstarts, alle drei Nachbarprojekte und die Produktionsserver bleiben unverändert.

## Phase 31 · Kompatibilität und Migrationsvorbereitung

SDK 0.7.0 enthält einen abschaltbaren Beobachter. `npm run test:migration` prüft das lokale Paket und beide Bewegungsvergleiche. [Übergabe und Grenzen](docs/phase-31.md). Keine Integration, kein Deployment.

## Phase 30 · Mehrspielerleistung und Stabilität

Kern prüft eintreffende Befehle und Zustände vor der Übernahme in die bestätigte Sitzung. Die Vorhersage nutzt feste Puffer. [Netzwerkvertrag](docs/network.md) und [Messung](docs/benchmarks.md).

## Phase 29 · Gelände und ruhende Körper

Das lokale SDK 0.6.0 unterstützt optional Bodenanpassung und Ruhezustände. Bewegliche Plattformen tragen Figuren bis zur konfigurierten Steigungsgrenze. [Details](docs/physics.md).

## Phase 28 · Dynamische Physik

Figuren können Kisten verschieben, von Fahrzeugen angestoßen werden und auf beweglichen Plattformen mitfahren. Drehbare Boxen folgen ihrer Ausrichtung bei Kollisionen. Kern unterstützt Kräfte und Impulse am Angriffspunkt sowie Materialwerte für statische Flächen. Das lokale [SDK 0.5.0](docs/sdk.md) ergänzt Physikszenen und optionale Testhindernisse mit Replay-Unterstützung.

## Phase 27 · Lokale Mehrspieler-Simulation

Kern prüft Befehle pro Verbindung und Spielmodus. Das SDK 0.4.0 bietet historische Kollisionsabfragen. Sprint und Parcours verwenden kompakte Zustände, gleichen fehlende Eingaben ab und glätten kleine Positionskorrekturen. Das bisherige Speicherformat bleibt erhalten. [Protokoll und Prüfungen](docs/network.md).

## Phase 26 · Feste Eingaben und optionales Bewegungsprofil

Das lokale SDK 0.3.0 kann eine Kern-Sitzung und eine externe Schrittfunktion mit demselben Takt betreiben. Der Rust-Controller unterstützt richtungsabhängige Beschleunigung und Wandkontakt. Die Vergleichswerkzeuge prüfen Bildpausen in Racing und zusätzliche Wege auf Momiji und Frostwerk. [Übergabe](docs/phase-26.md).

## Phase 25 · Vergleich vor der Integration

Racing spielt dieselben Befehle im Vergleichswerkzeug mit variablen und festen Schritten ab. Der neue Shooter-Vergleich prüft sechs Bewegungen und zwölf Kartenläufe. [Auswertung und Aufwand](docs/phase-25.md).

## M122 · SDK, Werkzeuge und Drei-Welten-Abnahme

Kern 0.2.0 lädt alle drei Profile im isoliert installierten SDK. Der Playground stimmt mit Node und Edge bei 60 und 120 Hz überein. 140 Rust- und 113 Node-Tests, 39 Validierungen und elf Browserfälle bestanden. Details in [Phase 24](docs/phase-24.md).

## M121 · Navigation und Bodeneigenschaften

Profilaufbau 4 ergänzt Geländeproben, Raumgraph, lokale Rust-Wegsuche und eine gebündelte Materialtabelle. Tests unterscheiden Umwege und unpassierbare Ziele, Durchfahrtshöhen, Fahrbahnbreite, Nullwerte und fehlende Werte. Der Fahrzeugvergleich prüft die tatsächliche Wirkung des Rollwiderstands.

## M120 · Spawn-Auswahl und durchquerte Trigger

Der Rust-Beobachter prüft Segmente und liefert bei vollständiger Durchquerung Eintritt und Austritt im selben Tick. Vier Zonen der isolierten Forma-Welt erzeugen acht Ereignisse, die nach Szenenneustart und Replay unverändert sind. Punkt-Checkpoints bleiben Marker bis zur expliziten Volumenbindung.

## M119 · Gedrehte Kapseln und Terrainabgleich

32 Kollisions- und sieben Terrainprüfungen erfolgreich. Kapseln verwenden das lokale Achsensegment und Radius, Hash-Tag 5. Die Lochmaske ist separat von der Terrainhöhe abfragbar. Chunk-Heightfields mit stride und Trimeshes werden ausdrücklich abgelehnt.

## M118 · Profil- und Integritätsprüfung

17 Prüfungen zu Import und Terrain bestanden. Kern prüft externe Pins und originale V2-Bytes vor der Szene und liefert für Profilfehler PackError mit code, file und id. Negativtests erneuern die betroffenen Dateihashes.

## M117 · Reproduzierbare Forma-Pakete

Alle sechs Exporte wurden ohne Warnungen verifiziert und sind je Paar bytegleich. Momiji und Frostwerk liefern mit den Laufzeitmodulen je 11 Dateien, Valley 90. Die 19, 17 und 8 Bibliotheksrevisionen sind separat gepinnt. Valley enthält zusätzlich fünf Presets.

## Phase 23 · Paketprüfung vor der Spielintegration

npm run test:sdk prüft das Archiv, installiert es offline in einem leeren Testprojekt und kompiliert ein TypeScript-Beispiel. Node und Browser vergleichen Replays von Figur und Fahrzeug mit 60 und 120 Hz. Die Integration in die Spiele bleibt offen.

## Phase 22 · Lokales Paket für Browser und Node

Der Befehl npm run build:sdk in examples/web-demo baut ein privates ESM-Archiv mit WASM, Typen und Prüfsummen. Der Build startet beide Szenen ohne Renderer. [Paket verwenden](docs/sdk.md).

## Phase 21 · Versionierte Schnittstelle für Kern

Die gemeinsame API öffnet unabhängige Sitzungen und prüft binäre Replays in einer eigenen Simulation. Die Laufzeit prüft ABI-Version und Transformformat des WASM-Moduls beim Laden.

## Phase 20 · Lokale Konten und Sitzungen

Optionale Konten mit Passwort und zwölfstündigen Sitzungen schützen die Profilwahl, den Verlauf und die Wiederverbindung. Gemeinsame Profile und Gastplätze bleiben verfügbar. Details zu geteilten Aufnahmen stehen in der [Anleitung](docs/profiles.md).

## Phase 19 · Schnellspiel und Raumverwaltung

Das Schnellspiel findet offene Räume mit gleichem Modus, gleicher Tickrate und gleicher Senderate. Private Räume bleiben separat. Die Lobby zeigt auf Abruf die Serverbelegung. Die Leitung kann den Raum vor oder nach einer Runde schließen.

## Phase 18 · Navigation und Bot-Steuerung

Fußgänger und Fahrzeuge reagieren auf Verkehr im Fahrweg. Die Wegsuche prüft auch schmale Hindernisse zwischen Rasterpunkten. Valley-NPCs planen bei Blockaden neu.

## Phase 17 · Präzisere Boxenkollisionen

Der Rust-Kern prüft achsenparallele Körper gegen gedrehte und geneigte statische Boxen auf bis zu 15 Trennachsen. Tests prüfen freie Ecken, Kontaktnormalen und reproduzierbare Korrekturen.

## Phase 16 · Asset-Streaming und Ladezeiten

Der gemeinsame Weltlader liest Dateien in Blöcken, priorisiert Metadaten und lädt höchstens vier Dateien parallel. Er zeigt Fortschritt, stoppt wartende Aufträge beim Szenenwechsel und begrenzt den Cache auf 96 MiB. Bereits gestartete Downloads bleiben für andere Szenen nutzbar.

## Phase 15 · Räumlicher Ton und Partikel

Sprint und Parcours nutzen die räumliche Audiowiedergabe für Motor, Schritte und Rundensignale. Lautstärke, drei Klangprofile und abschaltbare Partikel sind verfügbar. Ton startet stumm, reduzierte Bewegung wird berücksichtigt.

## Phase 14 · Zuschauer und Kameras

Bis zu acht Zuschauer je Raum können ohne Spielplatz oder Eingaberecht live beitreten, die beobachtete Person wechseln und zwischen Verfolgung, Draufsicht und Seitenansicht wählen. Die Übertragung bleibt bei Revanchen aktiv.

## Phase 13 · Mehrspieler-Replays

Serverrunden mit Profil im Verlauf prüfen, abspielen, spulen, aus anderen Perspektiven ansehen, als JSON exportieren und unabhängig von der Wertung löschen.

## Phase 12 · 16.12.2026

- [Lokale Profile](docs/profiles.md) mit freier Namenswahl, Gastzugang und Namen in Ranglisten und Ergebnissen.
- Dauerhafter Spielverlauf im eigenständigen SQLite-Server mit Datums- und Modusfilter sowie Runden, Siegen, Punkten und Spielzeit.
- Eindeutige Runden-IDs und gemeinsame Transaktion für letzten Spielstand und Wertung. Tests für Revanchen, Abbrüche, Neustarts und Filter im Browser.

## Phase 11 · 16.12.2026

- [SQLite-Sicherungen](docs/network.md) für den eigenständigen lokalen Spielserver über das eingebaute Node-Modul. Gespeichert werden Raumdaten, gehashte Platzschlüssel und der bestätigte Spielverlauf.
- Pausierte Rückkehr nach Neustart mit erneuter Bereitschaft. Prüfung der Sicherungen über SHA-256 und erneute Rust-Simulation. Automatischer Rückgriff auf ältere gültige Stände derselben Raumkonfiguration.
- Tests mit beschädigten Daten, Serverneustart und erzwungenem Prozessabbruch in vier parallelen Räumen sowie Wiederverbindung im Browser.

## Phase 10 · 16.12.2026

- [Eigenständiger Spielserver](docs/network.md) für die beiden lokalen Demos mit `npm run server`.
- Ladebestätigung und Bereitschaft pro Runde, Rangliste mit Ergebniszeiten, Revanche unter demselben Code, Übergabe der Raumleitung und Rückkehr nach Neuladen.
- Parallele Raumtests mit `npm run test:rooms` und erweiterte Mehrspielerprüfungen im Browser.

## Phase 9 · 16.12.2026

- [Netzwerkmodus](docs/network.md) mit 60 oder 120 Hz und unabhängig wählbarer Übertragung von 10 bis 60 Spielständen pro Sekunde. Die Standardwerte bleiben bei 60 Hz und 20 Spielständen pro Sekunde.
- Live-Anzeige für Ping, Jitter, Pufferdauer, Datenrate und Serverlast pro Raum. Bewegungen der anderen Teilnehmer werden bei schwankenden Paketabständen länger gepuffert.
- Vier-Client-Prüfungen mit Verbindungsabbruch und schwankender Verzögerung für beide Tickraten sowie [reproduzierbarer Lastvergleich](docs/benchmarks.md).

## Phase 8 · 16.12.2026

- [Lokaler Spielserver](docs/network.md) für Sprint und Parcours. Zwei bis vier Browser-Clients treten per Raumcode bei. Rust berechnet den gemeinsamen Spielstand auf dem Server.
- Binäre Eingaben und Bestätigungen, lokale Vorhersage, geglättete Bewegungen anderer Teilnehmer und Wiederverbindung mit dem bisherigen Platz.
- WebSocket-Transport über ws, neue Node- und Browserprüfungen mit künstlicher Verzögerung und unterbrochener Verbindung.

## Phase 7 · 16.12.2026

- [Lokale Mehrspieler-Runden](docs/multiplayer.md) mit bis zu vier Teilnehmern in einem gemeinsamen Rust-Takt. Startplätze, Wiedereinstieg, Eingaben, Zielzeiten und Platzierungen werden pro Teilnehmer verwaltet.
- Sprint und Parcours bieten drei Bots, einen Tastaturmodus für zwei Menschen mit gemeinsamer Kamera und weiterhin Solo.
- RPLY v3 speichert alle Eingaben und Einzelstände. CLI und Browser prüfen Mehrspieler-Runden und ältere Formate. Die Browser-Tests prüfen zusätzlich getrennte Tastatureingaben und den Dateiimport.

## Phase 6 · 16.12.2026

- [Runden in Rust](docs/rounds.md) mit Countdown, Zeitlimit, Neustart, Zielen, Punkteschwelle und Sperrzonen. Freie Startpunkte werden bei jedem Wiedereinstieg neu geprüft.
- Forma-Marker lassen sich über ihre ID einer Spielrolle zuordnen. Sprint und Parcours zeigen Zeit und Punkte an und exportieren den letzten abgeschlossenen Lauf.
- RPLY v2 ergänzt acht Zustandsfelder pro Prüfpunkt für Runden. Aufnahmen ohne Regeln verwenden weiterhin v1.
- Browser und game_validate prüfen vollständige Runden in beiden Demos einschließlich Neustart.

## Phase 5 · 16.12.2026

- [GameSession](docs/integration.md) mit Start, Pause, Ereignissen, Triggerzonen und Replays. Sprint und Parcours verwenden dieselbe API.
- Der Playground kann den Parcours und die Erkundung in Valley einschließlich Fahrzeugwechsel als .rply speichern und wiedergeben. Die CLI prüft beide Szenen.
- Ein Rundungsfehler an Tickgrenzen bei 144 FPS und das Weiterlaufen am Replay-Ende wurden behoben.
- Der lokale Browser-Test vergleicht Eingaben, Ereignisse und Zustands-Hashes. Er protokolliert Ladezeiten, Framezeiten und Speicher und vergleicht sie mit dem letzten erfolgreichen Lauf.

## Phase 4 · 16.12.2026

- [Gemeinsame Module](docs/shared.md) für Steuerung, HUD, Einstellungen, Geräusche, Wetter, Licht und Partikel. Die Belegung und die Anzeigeoptionen werden pro Browser gespeichert.
- Beschleunigte Sichtabfragen, lokale Neuplanung bei blockierter Patrouille und zuschaltbarer Bot für das Testoval. Setup 3 ergänzt eine Fahrspur und behält ältere Aufbauten bei.
- Stresstest mit zwei Detailstufen und Sichtprüfung pro Instanz. MCP 0.4.0 und CLI mit drei neuen Prüf- und Abfragewerkzeugen.

## Phase 3 · 16.12.2026

- Die [README](README.md) führt mit einem illustrierten Banner, drei Playground-Aufnahmen und direkten Szenenlinks durch den ersten Start.

- [Valley · Erkundung](docs/exploration.md) mit Fahrzeugwechsel, NPC-Patrouille, Gangarten, IK, Geräuschen, Wetter und Touring-Profil.
- Reibung versetzt Körper in Drehung. Physik-Hashes können sich dadurch ändern. Figuren trennen sich bei Kontakt.
- MCP 0.3.0 stellt das lesende Werkzeug explore_check bereit.

## 0.2.0 – Phase 2

### Projektname
- Die Engine heißt **Kern**. Im Browser erscheint **Kern Playground**, im MCP-Client **Kern**. Bestehende Konfigurationen bleiben gültig.

### M16 – Qualität und Benchmarks
- Physik: **Warm Start** für ruhende Kontakte. Ein 4er-Kistenstapel hatte zuvor dauerhaft 3 cm/s Restgeschwindigkeit, jetzt 0. Der Cache ist Teil des Zustands-Hashs; keine messbare Mehrzeit, +10 KB WASM. Neuer Rust-Test `stack_of_four_comes_fully_to_rest`.
- `tools/quality.ts`: Langläufe über 100.000 Ticks (Racing, große Forma-Welt, 100 Körper, 10 Figuren), Szenenwechsel/Lecks, Typed-Array-Views nach Speicherwachstum, Fehleingaben, Stabilität, Tickraten, Fernab-Ursprung-Genauigkeit, Build-Größe.
- `packages/engine-runtime/test/quality.test.ts` (5 Regressionstests).
- `benchmark_run` mit neuer Suite `characters` und P99. Playground stellt `benchPhysics`, `benchCharacters` und `benchCollision` bereit.
- Alle Benchmarks neu gemessen (Node und Browser); die veraltete M2-Browser-Tabelle ist ersetzt (docs/benchmarks.md).
- Doku: README, Architektur, ENGINE-PLAN, AGENTS auf den Stand von Phase 2.

### M15 – Racing-Kompatibilitätsanalyse
- `tools/racing-compare.ts`: isolierte Vergleichsumgebung. Racing wird nur importiert, nicht verändert. Gleiche Eingaben für Beschleunigung, Bremsweg, Kurvenfahrt, Drift, Wandkontakt und Bildratenabhängigkeit; CPU-Zeit Median/P95/P99 über 100 000 Ticks; WASM-Aufrufkosten.
- `docs/racing-compatibility.md`: Gemeinsamkeiten, Abweichungen, fehlende Funktionen, Risiken, Migrationsplan, JS-Fallback.

### M14 – Engine-MCP-Server
- `tools/engine-mcp.ts`: stdio-MCP-Server (2025-06-18), 18 Werkzeuge mit Schemas, Annotationen, Fehlercodes, Revisionsprüfung und Dry-Run. Ohne Abhängigkeiten.
- `tools/engine-ops-ext.ts`: engine_modules, engine_dependencies, game_preview (PNG-Kontaktbogen), replay_compare, controller_*, camera_*, animation*; dazu `glb.ts` und `png.ts`.
- `npm run mcp`; Integrationstest über einen echten Kindprozess (5 Tests).
- Zyklen in engine-core behoben: `hash.rs` (Fnv1a), `Body`/`BodyKind` nach `components.rs`.
- Fix: `replay_run` lud für Forma-Replays kein Terrain (`formaTrackFor`).

### M13 – Animationssystem
- `engine-runtime/src/animation/`: State Machine mit deklarativen Bedingungen, linearem Crossfade, Tempo nach Parameter, Clip-Events, Validierung (`ANIM_*`), Rig-Check und analytischer Zwei-Knochen-IK.
- Preset `character.locomotion` v1 (Idle/Walk/Run/Jump/Fall/Land/Crouch) mit Zuordnung aus dem Rust-Controller.
- Eigenes Mannequin-GLB (CC0) aus `tools/make-mannequin.ts`, deterministisch.
- three-Adapter (`anim-three.ts`): `GraphPlayer` auf `AnimationMixer`, IK-Helfer.
- Playground „Animation“; die Character-Szene nutzt jetzt das animierte Mannequin.
- Fix: `el(tag, 'klasse')`-Aufrufe in Sandbox/Character setzten keine Klasse. `el` verlangt jetzt ein Objekt.

### M12 – Kamerasystem
- `engine-runtime/src/camera/`: Modi Third/First Person, Verfolger, Orbit, Frei; Rig mit Übergängen, dynamischem FOV und Shake; Kollision über Engine-Raycasts; 9 versionierte Presets.
- Playground: Kamera-Presets in der Kopfzeile, Taste V, Maus-Look und Zoom. Der alte Follow/Top-Code ist ersetzt.
- Ohne three.js-Abhängigkeit. Minimaler Import 1,7 KB gzip, alles 3,7 KB gzip.

### M11 – Character Controller
- `engine-core::controller`: Kapsel, Gehen/Rennen/Ducken, Sprung mit Coyote Time und Puffer, Schwerkraft, Beschleunigung, Luftkontrolle, Boden-Snapping, Step-up, Hanglimit, Wall Sliding, Kopffreiheit beim Aufstehen, Spawn/Respawn und Kill-Plane. Deterministisch und im State-Hash.
- Input-Bits `ACTION_JUMP/RUN/CROUCH`; Bridge: `spawn_character`, `character_state` und weitere (docs/controllers.md).
- `character.ts`: Config, State-Leser, kamerarelative Eingabe, gemeinsamer Testparcours.
- Playground „Character-Controller“: Treppen, Rampen, Wände, Tunnel, Säulen, Sprunglücke, Terrain, Testfigur und Regler.
- Tests: Rust +8, WASM +1, Node +4. WASM 192 KB (78 KB gzip).

### M10 – Dynamische Physik
- **Eigene lineare Rigid-Body-Physik** (`engine-core::physics`): `Body` (dynamisch, kinematisch, statisch, Masse, Reibung, Restitution, Schwerkraft-Skala, Dämpfung, Layer und Mask, Trigger), Sweep-and-Prune, Sequential Impulses mit Coulomb-Reibung, iterative Positionskorrektur, Stützkontakte zu Statics und Terrain, spekulative Kontakte und CCD-Teilschritte samt Strahl-Schutz gegen Tunneling, Begin/End/Trigger-Events.
- **Entscheidung gegen Rapier** auf Basis von Messungen, siehe docs/physics.md: Rapier bringt +923 KB WASM und braucht für 1000 Körper 1,3 ms, die eigene Physik 0,36 ms (nativ).
- **Bridge:** `set_body`, `set_body_filter`, `clear_body`, `apply_impulse`, `set_gravity`, `sync_events`/`events_ptr`, `pair_candidates`. `entity_info` meldet Body- und Trigger-Flags.
- **Runtime:** `physics.ts` mit 9 Sandbox-Szenarien, `benchmark_run --suite physics`, P99 in allen Zeitstatistiken.
- **Playground:** Szene „Physik-Sandbox“ mit Grube (10/100/1000), Frontal- und Seitenaufprall, Massenvergleich, Karambolage, Hochgeschwindigkeit, Ruhe, Kugelregen und Event-Log.
- WASM: 153 → 179 KB (73 KB gzip).

### M9 – Forma-Kollisionen vollständig
- **Neue statische Formen:** `OrientedBox` (für Forma `tilt`/`q`), `Cylinder`, `Convex` (Hülle) und `Heightfield` (Terrain). Kontakt, Raycast und Punkttest sind exakt, siehe docs/physics.md.
- **Terrain:** dieselbe Mathematik wie Formas `TerrainData` (geprüft gegen Formas Code: Höhe und Normale < 1e-4). Dazu `height_at`, `normal_at`, Raycasts gegen das Terrain, Löcher. Fahrzeuge fahren auf der Oberfläche.
- **Ungültige Collider** werden mit stabilen Codes gemeldet (`ShapeError`, Bridge `last_error`, TS `conversion.skipped[].code`).
- **Forma-Umwandlung** ist jetzt exakt statt angenähert. Neu ist die Forma-Form `sphere`, das Terrain kommt aus `world.terrain` bzw. `loadTerrainHeights`.
- **Debug:** Wireframes für alle Formen (Export-Stride 12 mit Quaternion), exakte Hüllenkanten, Terrain-Dreiecke um das Fahrzeug.
- **Echte Karte** `mediterranean-valley r1` (1915 Collider + Terrain 513²) als unveränderte Kopie, mit Node-Tests und `game_validate`.
- **Fahrzeug-Band `PlanarSpan`:** Bodenplatten bis 0,3 m werden überfahren, Teile ab 2 m Höhe ignoriert.
- **Replay-Versionierung:** Das Binärformat RPLY v1 ist unverändert. Neu ist `ReplayMeta.setup` (Racing-Setup 2). Replays ohne `setup` werden mit dem Phase-1-Aufbau abgespielt und bleiben gültig, alte State-Hashes bleiben unverändert.
- `engine_outline` benennt Rust-Module nach ihrem Pfad (`collision::convex`), `collision.rs` ist jetzt `collision/{mod,convex,heightfield}.rs`.
- WASM: 114 → 153 KB (unkomprimiert, 64 KB gzip).

## 0.1.0 – 16.12.2026

### Neu
- **Core:** fester Zeitschritt mit Akkumulator und Begrenzung, Entities mit stabilen IDs, Transform, Velocity, PlayerController, Render-Interpolation, Tickrate 1–1000 Hz, Seed-RNG (SplitMix64), FNV-State-Hash.
- **Fahrzeug:** Arcade-Modell mit Lenkung abhängig von der Geschwindigkeit, Roll- und Luftwiderstand, Seitenhaftung, Handbremsen-Drift und Rückwärtsbegrenzung, dazu 17 validierte Parameter.
- **Replay:** Binärformat RPLY v1 mit Initial-Hash und Checkpoints sowie Divergenzerkennung. Aufnahme, Wiedergabe, Speichern und Laden im Playground.
- **Kollision:** statische Kugeln und Y-gedrehte Boxen, dynamische Kugel- und AABB-Collider, Restitution, Planar-Modus, Queries und Raycast, uniformes Grid ab 64 Statics mit bitgleichen Ergebnissen zu Brute Force.
- **WASM-Bridge:** gebündelte Aufrufe und kopierfreier Export (Transforms, Matrizen, Statics, Telemetrie).
- **Runtime (TS):** Strecken-Setup, Fahrtests, TS-Referenzsimulation, Benchmarks (Stress, Fahrzeuge, Kollision), Forma-Adapter (Validierung, Collider-Umwandlung, AssetCache, Fehlercodes, Layout aus Markern).
- **Playground:** Szenen Foundation, Stress, Racing und Forma-Welt; Perf-Overlay, Inspector, Kameras, Collider- und Marker-Debug, Replay-Steuerung.
- **Werkzeuge:** `tools/engine-cli.ts` mit sechs Operationen und JSON-Ausgabe; npm-Skripte `test`, `validate`, `engine`.

### Geändert (QA)
- Der State-Hash deckt jetzt auch Entity-Collider, PlayerController und die exakten Formen der Statics ab. **Replays, die vor dieser Änderung aufgenommen wurden, werden mit „Initial-Hash stimmt nicht“ abgelehnt.**
- Die Rotation in der Render-Interpolation läuft per `nlerp` statt `slerp`, der Export wird dadurch etwa 30 % schneller.
- Das Racing-HUD aktualisiert sich höchstens 20× pro Sekunde und nur bei geänderter Anzeige.
- Szenenwechsel brechen ältere, noch ladende Szenen über ein `AbortSignal` ab. Vorher konnten Reste im Viewport zurückbleiben.
- Der Boden wird beim Szenenwechsel entfernt.
- Forma-Pakete werden byte-genau unter `/forma-packs/` ausgeliefert. Vorher veränderte die Vite-Transformation `forma-terrain.js`, und die Hash-Prüfung schlug zu Recht fehl.

### Entfernt
- `tools/bench-smoke.ts`, `tools/drive-smoke.ts`, `tools/bench-vehicles.ts`, ersetzt durch `engine-cli.ts`.
