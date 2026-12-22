# HANDOFF – Arbeitsstand von Kern

[Regressionsaufnahmen](docs/regression.md) liegen in `crates/engine-wasm/regression`. `cargo test` und `npm test` vergleichen sie mit denselben Referenzwerten. Vor `npm test` das WASM-Paket neu bauen. Nach einer gewollten Änderung der Simulation die Referenz mit `node tools/regression-fixtures.ts --update <name>` neu schreiben und den Diff prüfen.

Kern 0.50.0 ist lokal als SDK mit ABI 1 gebaut. [Agentenmodule](docs/agent-systems.md) über `game_capabilities`, `game_assemble` und `region_simulate` nutzen. Apex Rush, Riptide, Castaway, Toy Panic, Forma und Studio verwenden dasselbe geprüfte Archiv. Sandbox bezieht es aus Studio. Neue Marker-Runden verwenden 0.50.0. Archivierte Runden behalten 0.39.1 oder 0.21.0.

Die 0.42.0-Archive bleiben bei den Verbrauchern erhalten. Die abschließende Installation erfolgte nach einem automatischen Rollback über die verifizierten Pins und die nativen Sync-Skripte. Der ältere lokale Updater-Snapshot gehört nicht zu diesem Wechsel.

Für strukturierte Studio-Projekte benötigt die Plattform-API Node und STUDIO_SCOPE_ROOT mit dem passenden Sandbox-Live-Bundle. Alte Skripte bleiben lesbar. Neue Pläne werden beim Speichern gegen die gesperrte Basisrevision geprüft.

[Party-Sprachchat](platform/VOICE.md) läuft über die Plattform-API. Für den Betrieb über getrennte Netze müssen STUN und TURN eingerichtet werden.

Kern 0.42.0 verbindet [Spielmechaniken und Ressourcen](docs/mechanics.md), [NPCs und Missionen](docs/minds-missions.md), [Geräteprofile und Balancing](docs/adaptive-balance.md), Bewegungsebenen und Materialreaktionen. WASM-ABI 1 bleibt kompatibel.

Kern 0.41.0 ergänzt [Bauprüfung, Nahkampf, Effekte und Serienrezepte](docs/components.md), gemeinsame Renn- und Shooter-Funktionen sowie checkPlayability für Arenen und Weltmissionen. Die öffentliche WASM-ABI bleibt bei 1.

Kern 0.40.0 ergänzt [Komponenten und Inventar](docs/components.md), [Forma-Navigation](docs/navigation.md) und [Zustandsreplikation](docs/component-replication.md). Die neuen Module sind optionale Exporte von @kern/runtime. WASM-ABI 1 bleibt erhalten.

Die Zugangsseite der Spiele liegt in `platform/access.mjs`. Der Gateway benötigt dazu `platform/access/` mit den Hoprift-Panoramen, dem Logo und den beiden Schriften. Der Button öffnet die Lobby mit `?play=<Spiel-ID>`.

Kern 0.39.1 und Hoprift SDK 1.6.0 sind in Apex, Riptide und Castaway eingebunden. [Client-Module](docs/sdk.md) und Studio-API nutzen die neuen Versionen. Gespeicherte Marker-Runden mit Kern 0.21.0 behalten ihre Laufzeit. Für die Zähler im Browser dient der URL-Parameter `?kernStats`.

Das SDK 0.38.0 stellt die [Umgebungsprofile](docs/environment.md) für Forma und Castaway bereit. Der Playground behält seine eigenen Szeneneinstellungen.

Studio lädt freigegebene Spielversionen über [die Galerie-API](platform/studio-api.md#freigegebene-spiele). Beim API-Start wird Migration 0011 angewendet.

Die [Studio-API](platform/studio-api.md) verlangt bei neuen Projekten die Spielerwahl. Alte Stände bleiben solo. Studio-Multiplayer läuft bis zur Anbindung einer geprüften Raum-Runtime als lokale Vorschau. Tests in `platform/api` mit `cargo build` und `node studio-test.mjs` verwenden eine temporäre Datenbank.

Studio erstellt und ändert Welten per Prompt. Die Konto-API übergibt den gespeicherten Stand an Forma. Die Tests umfassen Marea, Frostpine Pass und Copper Bend.

Die separate Plattform-API speichert Marea im Studio-Konto. Einrichtung und Test stehen in [Studio-API](platform/studio-api.md). Für neue Inselstände benötigt sie FORMA_ROOT und Node.

Die englische README zeigt drei aktuelle Playground-Szenen. Die UI und die Detailanleitungen bleiben deutsch.

Hoprift-Plattform · SDK 1.1 benötigt die API mit Migration 0006_party_join.sql und die benachbarte Website hoprift. Lokal wurde der gemeinsame Spielwechsel mit zwei Spielern inklusive Offline-Speicherung und Reload getestet.

**Stand:** Blöcke 15 bis 24 · Kern 0.37.0

[Erweiterungen](docs/extensions.md) mit Teamregeln in team.rs, Objektinteraktion in engine/grip.rs und Profilen in experience.ts. Browserprüfung über tools/mission204-browser.mjs bei laufendem Playground. Das installierte SDK und die Integrationstests verwenden die neue WASM-Schnittstelle.

Apex Rush und Riptide verwenden das geprüfte Archiv 0.37.0. Beide führen `npm run kern:check` aus. Die native Teilmenge für Racing stammt aus road.rs, race.rs, traffic.rs und offline. Vor den Serverprüfungen den Browserbuild abschließen, da die Tests die ausgelieferte WASM-Datei mit dem SDK vergleichen.

## Block 14 · Phasen 187 bis 194

[Fortschritt](docs/progression.md) ist über progression im Spielplan aktivierbar. game/progression.rs verarbeitet Eingaben und Beute. story.ts übersetzt das Paket. Der Playground zeigt die Aktionen im Inventar. Mit laufendem Playground auf 127.0.0.1:5173 prüft `node tools/mission194-browser.mjs --shots` den Lauf. Bilder liegen in .engine/phase194.

## Block 13 · Phasen 179 bis 186

[Spielpläne](docs/blueprint.md) beginnen bei game_capabilities und game_blueprint. blueprint.ts prüft die Eingabe, mission-rules.ts bindet Phasen an Forma-Marker, forma-mission.ts spielt beide Strategien. Der Rust-Kern sperrt den Rückkehrpunkt bis zur Evakuierung. Mit laufendem Playground auf 127.0.0.1:5173 prüft `node tools/mission186-browser.mjs --shots` den vollständigen Lauf in Edge. Aufnahmen liegen lokal in .engine/phase186.

## Block 12 · Phasen 171 bis 178

[NPCs und Eskorte](docs/npcs.md) verwenden `squad` und `awareness`. Die Simulation steht in game/combat/squad.rs, die Paketübersetzung in npcs.ts. Die Web-Demo nutzt game-npcs.ts. Bei laufendem Playground auf 127.0.0.1:5173 prüft `node tools/mission178-browser.mjs --shots` den Marea-Lauf und schreibt die Aufnahmen nach .engine/phase178. Das externe Sandbox-Projekt bleibt unabhängig.

## Block 11 · Phasen 163 bis 170

[Mehrstufige Missionen](docs/story.md) nutzen das optionale Feld `story`. story.ts prüft und übersetzt die Regeln, game/story.rs wertet sie aus. Bei laufendem Playground auf 127.0.0.1:5173 spielt `node tools/mission170-browser.mjs --shots` den geprüften Rettungslauf in Marea ab. Die Bilder liegen unter .engine/phase170. Die Rettung schützt einen festen Punkt. Die Sandbox erhält Zustände und Ereignisse aus dem SDK.

## Block 10 · Phasen 155 bis 162

[Gameplay-Vertrag](docs/gameplay.md) für Einzelspieler. Einstieg über `kern.gameplay` und `kern.restoreGameplay`. Der Adapter liest Studio-Markerrunden. Die Konto-API behält ihre bestehende Freigabeliste. Spielstände benötigen die gleiche Kern-Version und die passende Welt. Ladedauer steigt mit der Tickzahl. Die Sandbox ist separat anzubinden. Tests in gameplay.test.ts und check-sdk.mjs. Bei geänderten Triggerbedingungen das WASM-Modul gemeinsam mit dem SDK neu bauen.

## Block 9 · Phasen 149 bis 154

[Folgeprompts](docs/mission-edits.md) laufen über mission-edits.ts. Der Playground hält Projektversionen in IndexedDB. Der lokale Worker benötigt für räumliche Änderungen das zugehörige Layout unter .engine/forma-layouts. Marea unterstützt nur Änderungen ohne Umbau. Bei laufendem Playground auf 127.0.0.1:5173 prüft `node tools/mission154-browser.mjs --shots` Vorschau, Versionswechsel, Neuladen und Forma-Änderung. Aufnahmen liegen in .engine/phase154.

## Block 8 · Phasen 142 bis 148

[Darstellung](docs/darstellung.md) wird über presentation in der Spieldefinition gewählt. Reaktionen im Playground liegen in game-feel.ts, die Profilauswahl im SDK in presentation.ts. Der Ton bleibt pro Sitzung optional. `node tools/mission148-browser.mjs --shots` prüft die Spielszene im laufenden Playground auf 127.0.0.1:5173. Aufnahmen liegen lokal in .engine/phase148.

## Block 7 · Phasen 136 bis 141

[Spielprofile](docs/spielprofile.md) sind optional. Im Playground **Spiele · Definitionen → Level aus Forma → Spiel aus Prompt** wählen. Das SDK exportiert KIT_ACTION und Kit. Die Logik läuft in engine/game/kit.rs und combat.rs, der Zustand wird als Block über kit_state übertragen. Prüfen mit `node tools/mission141-browser.mjs --shots` bei laufendem Entwicklungsserver auf 127.0.0.1:5173. Die Bilder liegen lokal in .engine/phase141.

## Block 6 · Phasen 131 bis 135

Im Playground unter Spiele · Definitionen im Abschnitt Level aus Forma **Spiel aus Prompt** auswählen. Der ältere Arena-Generator bleibt getrennt. [Anleitung und Grenzen](docs/forma-mission.md). Der lokale Planer verwendet die bisherigen Zahlwörter und Spielregeln. Forma liefert die Marker und alle räumlichen Daten. Der Prüfbericht nennt Anpassungen und Restleben. Mit laufendem IPv4-Entwicklungsserver prüft `node tools/mission135-browser.mjs --shots` vier Spielideen, den Paketimport und ein Replay. Bilder unter .engine/phase135.

## Block 5 · Phasen 127 bis 130

[Infiltration](docs/forma-mission.md) im Playground unter Spiele · Definitionen wählen. Frostpine Pass eignet sich mit dem optionalen Zaunsegment object28 für die Prop-Prüfung. Wachen verwenden vorhandene Zielmarker. Die beiden Siege lassen sich über separate Replays prüfen. Das Paket enthält die Optionen für die erneute Vorbereitung. Für den Browsertest mit laufendem IPv4-Entwicklungsserver `node tools/mission130-browser.mjs --shots` ausführen. Die Bilder bleiben lokal unter .engine/phase130.

## Block 4 · Phasen 123 bis 126

[Level aus Forma](docs/forma-mission.md) unter Spiele · Definitionen oder über forma_mission. Für die Erstellung lokal das benachbarte Forma-Projekt oder FORMA_ROOT verwenden. Die Spielrunde nutzt den exportierten Start, die Zielmarker und das Bodenprofil. Die Spielwelt und sämtliche Props kommen ausschließlich aus Forma. Der Playground hält das aktuelle Paket im Speicher. Für die spätere Wiedergabe das Paket gemeinsam mit dem Replay sichern. Vier Exportbeispiele sind im Browserprüfskript tools/forma126-browser.mjs enthalten.

## Block 3 · Phasen 119 bis 122

[Spiel aus Text](docs/game-generation.md) im Playground unter Spiele · Definitionen. Die regelbasierte Texteingabe und der strukturierte MCP-Plan erzeugen lineare Arena-Spiele. game_generate prüft Bot-Siege und Replays bei 60, 30 und 120 Hz vor der Übernahme. Im SDK stellt kern.prepareGame denselben Ablauf bereit. Der Bot-Lauf kann als Replay gespeichert werden. Die Studio-Plattform und Forma-Pakete bleiben unabhängig.

Die frühere Arena bleibt als separater Testaufbau verfügbar.

## Block 2 · Phasen 115 bis 118

[Wächterhalle](docs/combat.md) im Playground unter Spiele · Definitionen oder als sentinels in CLI und MCP. F halten, bei rotem Ring ausweichen. Das SDK liefert combatStatus() und ATTACK. Maximal zwölf kinematische Gegner für die Figur in der Arena. Spieler und Gegner können einander durchqueren. Die Wegsuche ist auf den horizontalen Arenaboden beschränkt. Keine Gegner auf Forma-Karten oder für Fahrzeugspiele.


## Block 1 · Phasen 111 bis 114

[Spieldefinitionen](docs/game-definition.md) über game_definition in CLI und MCP lesen, prüfen oder revisionsgesichert speichern. Im Playground mit ?scene=game starten. Neon-Sprint, Kristallkammer und Glutpfad nutzen dieselbe Rust-Simulation. Die SDK-Sitzung kern.game unterstützt Statusabfrage und Replay. Die drei Beispiele sind bei 30, 60 und 120 Hz geprüft. Die Browserprüfung lädt zusätzlich eine Definition mit Forma-Marker in Momiji.

Version 1 unterstützt einen Spieler, eine Ressource und bis zu 32 Objekte. Forma nutzt den Fahrzeugstart. Die Übersetzung freier Prompts in Spielregeln im Studio bleibt separat.

Das private SDK stellt die [Verfolgerkamera](docs/sdk.md) über `rigFromPreset('vehicle.chase')` bereit. Der Archivtest prüft Bewegung und Neustart einer Figur in Node und im Browser. Die Einbindung und fachliche Abnahme im Studio-Player bleiben separat.

## Phase 110

Bei laufendem Playground mit node tools/release110.mjs die [Freigabeprüfung](docs/release110.md) starten. [Messwerte](docs/benchmarks.md#phase-110) für den lokalen Rechner liegen vor. Die Speicherläufe lagen beiderseits der Warnschwelle. Zielgeräte und reale Netzbedingungen bleiben offen. Nächster Vorschlag ist die Untersuchung der Speicherbelegung und einzelner langsamer Bilder beim Szenenwechsel.

## Phase 109

Die Spieleransicht fordert ausbleibende Spielstände auch ohne weitere Pakete nach. [Netzwerkprüfung](docs/network.md#phase-109) beschreibt den Zwei-Client-Browsertest, die Replay-Prüfung und die Vier-Client-Simulation. Geprüft wurde lokal mit simulierten Nachrichtenausfällen. Für Phase 110 bleiben reale Geräte und Netze offen.

## Phase 108

Im Playground oben „A/B“ wählen und „Geradeaus“ mit „Rechtskurve“ vergleichen. Die erste Abweichung liegt bei Tick 61. Die beiden Läufe haben eigene Engine-Instanzen. Für Forma und Valley zuerst die passende Weltrevision öffnen. Browserprüfung bei laufendem Playground mit `node tools/replay108-browser.mjs`. CLI und MCP siehe [Replay-Vergleich](docs/mcp.md#replay-vergleich). Als Nächstes folgt der Netzwerktest mit getrennten Clients.

## Phase 107

Im Kontaktprüfstand der Physik-Sandbox pausieren, zurücksetzen und mit N einen Tick ausführen. Bei 60 Hz stoppt der Balken am Pfosten bei rund 40°. Markierungen und Körper zeigen denselben Tick. Browserprüfung mit node tools/contacts95-browser.mjs auf Port 5173. Die neun Fälle in ccd107.test.ts prüfen Rotation, Fahrzeugkanten und anfängliche Überlappungen bei 30, 60 und 120 Hz. Grenzen der Winkelprüfung siehe ENGINE-PLAN.md. Als Nächstes folgt die Replay-Diagnose.

## Phase 106

Im Lasttest der Physik-Sandbox „128 Abfragen messen“ wählen. Bei pausierter Simulation bleiben die Wege, Trefferpunkte und Normalen sichtbar. Mit `node tools/queries106-browser.mjs` bei laufendem Playground auf Port 5173 prüfen. [Messverfahren und Ergebnisse](docs/benchmarks.md) erklären die Unterschiede zwischen Einzelstrahlen und Paketen. Phase 107 untersucht schnelle und rotierende Körper an schmalen Hindernissen.

## Phase 105

In der Physik-Sandbox zweimal „Kugelregen (+50)“ und danach „Kugeln entfernen (−50)“ wählen. Die Anzeige nennt zusätzliche Kugeln und belegte Plätze im Kugelpuffer. Entfernt wird jeweils die älteste hinzugefügte Gruppe. Ein Reset stellt die Ausgangsszene wieder her.

Bei laufendem Playground auf Port 5173 mit `node tools/instances105-browser.mjs` prüfen. Der Test deckt Pufferwachstum, Wiederverwendung, Auswahl nach einem Platzwechsel, 128 Bruchstücke und Reset ab. `node tools/visibility104-browser.mjs` prüft die Sichtbarkeit. Phase 106 soll viele gleichzeitige räumliche Abfragen gegen dynamische Ziele untersuchen.

## Phase 104

Im Physik-Lasttest unter „Darstellung“ zwischen voller Darstellung, Sichtfeldprüfung und automatischen Detailstufen wechseln. Bei laufendem Playground auf Port 5173 mit `node tools/visibility104-browser.mjs .engine/visibility104.json` prüfen. [Messwerte und Grenzen](docs/benchmarks.md) enthalten den Bildvergleich. Phase 105 soll die Zuordnung zwischen Entity und Instanz aus der Sandbox lösen.

## Phase 103

Bei laufendem Playground auf Port 5173 im Projektverzeichnis `node tools/memory103-browser.mjs 50 .engine/memory103.json` ausführen. [Messwerte und Grenzen](docs/benchmarks.md) dokumentieren den behobenen Anstieg der Geometriezahl beim Reset. Phase 104 soll Sichtbarkeit und Detailstufen großer Instanzgruppen untersuchen.

## Phase 102

Nach dem Release-Build im Projektverzeichnis `node tools/regression102.ts .engine/ref101 --strict` mit einem separat archivierten Referenzpaket ausführen. [Parameter, Messbedingungen und Exitcodes](docs/benchmarks.md) sowie [Beispielbericht](docs/physics102.md). Nächster Schritt ist der Speichertest über längere Sitzungen.

## Phase 101

Im Playground bei Kistenwand und Lasttest „Nächsten Tick messen“ wählen. Der Einzelschritt pausiert die Simulation und zeigt neun Zeitanteile. Kleine Werte können wegen der Browserauflösung als null erscheinen. Browserprüfung mit `node tools/physics101-browser.mjs` auf Port 5173.

Für den Versionsvergleich das WASM-Paket von Phase 100 separat aufbewahren. [Messverfahren und Ergebnisse](docs/benchmarks.md) beschreiben Profil, Vergleich und Replayprüfung. Phase 102 soll die Auswertung automatisieren.

## Phase 100

[Technischer Bericht und Roadmap](docs/audit100.md) · [Messbedingungen und Ergebnisse](docs/benchmarks.md) · [Einzelläufe](docs/audit100.json)

Für den Vergleich `node tools/compare100.ts <Referenz-Paket>` ausführen. Für die Browserprüfung den Playground auf Port 5173 starten und `node tools/audit100-browser.mjs` aufrufen. Der Test vergleicht alle 5.000 Instanzmatrizen, liest das Profil und wiederholt vier Szenenwechselzyklen. Phase 101 soll die Zeitspitzen beim ersten Kontakt und unter Bewegung getrennt untersuchen.

## Phase 99

In der Sandbox „Physik · Geländeabfragen“ öffnen. Bei 0,78 m Radius trifft die dritte Kugel mit 0,42 m Randabstand die Kante. Mit 1,50 m Randabstand bleibt die Öffnung frei. Die Regler aktualisieren die Abfragen auch bei pausierter Simulation.

Nach dem Build mit `node --test packages/engine-runtime/test/terrain99.test.ts` und bei laufendem Playground mit `node tools/terrain99-browser.mjs` prüfen.

## Phase 98

In der Sandbox „Kamera · Hindernisse“ wählen. Im Orbit zeigt Türkis die erreichte Position, Weiß die weiter entfernte Wunschposition und Rot den blockierten Abschnitt. Play bewegt den Block zur Seite. Mit „Verfolger“ die Fahrt der Kamera aus ihrer Perspektive ansehen. Die drei Regler gelten lokal für diesen Prüfstand.

Nach dem Build mit `node --test packages/engine-runtime/test/camera98.test.ts` und bei laufendem Playground mit `node tools/camera98-browser.mjs` prüfen.

## Phase 97

In der Sandbox „Physik · Räumliche Abfragen“ öffnen. Bei aktiven Triggern erfasst der Strahl drei Ziele, Kugel und Box je vier. „Überlappung“ prüft nur den gewählten Startpunkt. Dort erfasst der Strahl als Punktprobe die seitlich versetzte Kugel bei der Voreinstellung nicht.

Nach dem Build mit `node --test packages/engine-runtime/test/queries97.test.ts` und bei laufendem Playground mit `node tools/queries97-browser.mjs` prüfen. Die unterstützten Formen stehen im ENGINE-PLAN.

## Phase 96

Im Playground die Sandbox öffnen, „Physik · Gelenke und Seile“ wählen und starten. „Anstoßen“ belastet alle vier Aufhängungen. „Seil überlasten“ löst die rote Last. Mit Reset wird der Aufbau wiederhergestellt.

Nach dem Build mit `node --test packages/engine-runtime/test/joints96.test.ts` und bei laufendem Playground mit `node tools/joints96-browser.mjs` prüfen. Die Tests vergleichen wiederholte Läufe bei jeweils gleicher Tickrate.

## Phase 95

Im Kern Playground unter „Physik-Sandbox“ den „Kontaktprüfstand“ auswählen. N zeigt den ersten Tick mit einem schnellen Kantenstreifer. Play zeigt eine Kugel in der Rahmenöffnung und einen Treffer am rechten Pfosten. Die graue und grüne Platte vergleichen die Materialregeln. Der Wechsel einer Regel setzt den Versuch zurück. Pink markiert den Schwerpunkt, Gelb die Kontaktproben und Rot die Impulsrichtung.

Nach dem Build mit `node --test packages/engine-runtime/test/contacts95.test.ts` und bei laufendem Playground mit `node tools/contacts95-browser.mjs` prüfen. Umfang und Grenzen von Box-Sweeps, Teilformen und Kontaktproben stehen im ENGINE-PLAN.

## Phase 94

Im Kern Playground „Valley · Erkundung“ oder „Forma-Welt“ mit „kern-valley“ öffnen. Unter „Terrain-Streaming“ Detailkarte aktivieren und LOD-Reichweite einstellen. Der weiße Punkt markiert die Kamera. Die Geometrieanzeige umfasst das Basisgelände und alle noch gehaltenen Detailmeshes. Gebäude und Vegetation bleiben als GLB geladen.

Mit `node --test packages/engine-runtime/test/stream94.test.ts` die Dateiprüfung testen. Bei laufendem Playground prüft `node tools/stream94-browser.mjs` den Wechsel zwischen Dorf und Kartenrändern, Speicherfreigabe, beide Szenen und gleiche Simulationshashes bei verschiedenen Kamerafahrten. Messbedingungen stehen in docs/benchmarks.md.

## Phase 93

Im Kern Playground unter Sandbox „Dynamische Wege · Drei Durchgänge“ wählen und starten. Zuerst die Kiste einschieben, nach zwei Sekunden das Auto verschieben und nach weiteren zwei Sekunden das Holz aufbrechen. Wache 1 nimmt erst 01, weicht über 03 aus, meldet dann „blockiert“ und untersucht den Bruch durch 02. R setzt alle Aktionen zurück. Im Schleichparcours decken zwei weitere Kistenstapel den Startplatz beim veränderten Rückweg der Wache.

Nach dem Build mit `node --test packages/engine-runtime/test/navigation93.test.ts` und bei laufendem Playground mit `node tools/navigation93-browser.mjs` prüfen. Die Debugdaten für Wege und Raster kommen optional mit `sync_patrol`. Das Raster bleibt auf die ebene Arena beschränkt.

## Phase 92

**Physik-Sandbox → Schleichparcours · Drei Wachen** wählen. Play starten und mit WASD zum grünen Ausgang gehen. C gedrückt halten zum Schleichen, Umschalt zum Sprinten. „Kugel werfen“ steht einmal pro Versuch zur Verfügung. R setzt die Szene zurück. Der Zielstatus unterscheidet unentdeckte und entdeckte Durchläufe. Bei einer Entdeckung läuft das Spiel weiter.

Die Markierungen zeigen die Nummern der Wachen, ihre Sichtfelder und ihre aktuellen Ziele. Rot zeigt eine direkte Verfolgung, Orange die Unterstützung nach einer Funkmeldung, Gelb die Untersuchung einer Geräuschquelle, Violett die Suche und Blau die Rückkehr. Die Seitenspalte nennt den Absender einer Meldung.

Nach dem WASM-Build prüfen mit `node --test packages/engine-runtime/test/patrol.test.ts` und bei laufendem Playground mit `node tools/patrol92-browser.mjs`. Der Browsertest deckt Ablenkung, Rückkehr, Verfolgung, Funk, unentdeckten Abschluss, Reset und Szenenwechsel ab.

## Phase 91

Im Playground **Physik-Sandbox → KI · Sicht und Gehör** wählen und Play starten. Die Wache blickt entlang +Z mit 104° Sichtfeld und 15 m Reichweite. „Kugel werfen“ erzeugt links beim Aufprall ein Geräusch. Die Wache wird gelb und hört die Kugel, während die Figur verdeckt bleibt. „Deckung sprengen“ öffnet die Sichtlinie. Nach Reset unter „Steuern“ das Fahrzeug wählen und W halten. Sobald das Auto aus dem Blickfeld fährt, bleibt die letzte Sichtung für vier Sekunden markiert.

Prüfen mit `node --test packages/engine-runtime/test/perception.test.ts` bei 60 und 120 Hz und mit laufendem Playground über `node tools/perception91-browser.mjs`. Die Wache bleibt in Phase 91 stationär.

## Phase 90

**Physik-Sandbox → Kistenwand** starten und W halten. Die Wand enthält 40 Spalten mit je sechs Kisten. Die 16 orangefarbenen Ziele in der Mitte können brechen. **Lasttest** bietet 100, 500, 1.000 oder 5.000 Testkörper. Beim Kugelregen fährt zusätzlich ein Auto mit. Das dichte Raster ist für den ersten Einzelschritt gedacht. Bei „Ruhe und Aufwecken“ auf vollständige Ruhe warten und eine Kiste anklicken.

Nach dem WASM-Build mit `node tools/physics-load.ts` messen. Mit laufendem Playground prüft `node tools/load90-browser.mjs` die Szenen, die Anzeige und das Aufwecken. Ergebnisse und Hardware siehe [Messprotokoll](docs/benchmarks.md). Die Begrenzung auf 16 Brüche pro Reset gilt weiterhin.

## Phase 89

Im Playground **Physik-Sandbox → Bruchtest** wählen und Play starten. Mit 36 N·s auf Holz und Glas klicken. Der gleiche Stoß verschiebt Holz und zerlegt Glas. Für mehrere Treffer den radialen Impuls mit 120 N·s wählen. Nach Reset mit der Figur gegen die Scheiben laufen oder auf Fahrzeug wechseln und W halten. Die transparenten Fangflächen über dem Rand sind in der Kollisionsansicht sichtbar.

Der Core verwaltet in `fracture.rs` die Reservierungen und Bruchereignisse. `syncFractures` aktualisiert die Zuordnung der IDs auch über mehrere Ticks pro Frame. Nach Reset beginnt der Leseindex wieder bei null. Die Sandbox hat weiterhin keine Replay-Aufnahme. Prüfen mit `node --test packages/engine-runtime/test/fractures.test.ts` und bei laufendem Playground mit `node tools/physics86-browser.mjs`.

## Phase 88

Nachtrag zum Playground. In Kern Valley lag das Pflaster am Brunnen 8 cm über der Geländeoberfläche. Bei neuen Fahrten berücksichtigt die Bodenabfrage die befahrbare Auflage. Modell und Karosseriebox teilen sich die Maße. Die Box nutzt die vorhandenen Forma-Kollisionsformen. Für alte Replays ohne `carBox` bleibt der bisherige Aufbau aktiv.

Mit laufendem Playground prüft `node tools/wheels74-browser.mjs` nach 37 Schritten in Kern Valley die Front am Brunnen und die Bodenhöhe unter allen vier Rädern. Die Physiktests prüfen zusätzlich die Abbremsung nach einem versetzten Stoß bei 60 und 120 Hz.

WASM neu bauen. Physik-Sandbox → Szenario „Interaktionsparcours“ → Play. Links mit W und dann nach Reset mit Umschalt + W die grüne Kiste treffen. Unter „Steuern“ zum Fahrzeug wechseln und rechts auf die versetzte Kiste zufahren. Beim Wechsel rollt ein fahrendes Auto weiter. Die farbigen Kisten wiegen 6, 60 und 240 kg. Die Box der Fahrzeugkarosserie ist 1,8 m breit und 4,2 m lang. Der neue Kontakt berechnet die Drehung der Kiste um die Hochachse. Die Fahrzeuglenkung bleibt beim Fahrmodell.

Prüfen mit `node --test packages/engine-runtime/test/physics.test.ts` bei 60 und 120 Hz sowie `node tools/physics86-browser.mjs` mit laufendem Playground. Die Sandbox hat weiterhin keine Replay-Aufnahme.

## Phase 87

Im Playground Physik-Sandbox → „Stapel und Reibung“ wählen, Play starten und auf „14 / 14“ warten. Links stehen vier gleich schwere Kisten, in der Mitte liegt die schwerste unten, rechts oben. Mit „Gezielter Stoß“ die oberste Kiste anklicken. Nach einem Tick bleiben zehn Körper in Ruhe. Reset startet auch den Vergleich der beiden Gleitstrecken neu.

Der Modus nutzt `set_motion_options(false,true)`. Ohne Ruhefunktion bleibt der bisherige Solver aktiv. Direkte Änderungen an der Welt oder das Entfernen eines Körpers wecken vorsorglich alle Körper. Prüfen mit `node tools/physics86-browser.mjs` und `node --test packages/engine-runtime/test/physics.test.ts`. [Messwerte](docs/benchmarks.md)

## Phase 86

WASM neu bauen und `/?scene=sandbox` öffnen. Im Impulsparcours mit WASD fahren. Die Kisten wiegen von links nach rechts 2, 6 und 18 kg. Für einen Vergleich pausieren, eine Kiste am Rand anklicken und mit Step weiterschalten. „Auswählen“ lässt den Inspektor ohne Stoß arbeiten. Der Pfeil zeigt den letzten Punktstoß. „Radialer Impuls“ setzt den Ursprung am Boden unter dem Klickpunkt. Die Drahtkugel zeigt die Reichweite des letzten Impulses. Reset stellt den Ausgangszustand wieder her.

Prüfen mit `node tools/physics86-browser.mjs` bei laufendem Playground und `node --test packages/engine-runtime/test/physics.test.ts`. Die Sandbox zeichnet Klicks nicht als Replay auf. Nächster Schritt sind Stapeltests für drehbare Kisten.

## Phase 85

Im Racing-Einzelreplay mit erkannten Highlights „Schnittliste“ aufklappen. Häkchen bestimmen die Auswahl, die Pfeile die Reihenfolge. Das Tempo pro Clip gilt für die Vorschau. Die angezeigte Dauer enthält keine Ladezeiten. Während der Vorschau ist die Einzelschleife ausgesetzt. „Beenden“ stoppt die Vorschau, die normale Pause erlaubt Fortsetzen.

Vor einem Replay-Wechsel die Schnittliste über „Speichern“ als `.edit.json` sichern. Zum Laden zuerst dieselbe `.rply` öffnen. Die Schnittliste enthält keine Aufnahme. Für die Prüfsumme benötigt der Browser einen sicheren Kontext wie localhost oder HTTPS. Bei weiten Sprüngen kann das letzte Bild kurz stehen bleiben. Der Browsertest `node tools/director83-browser.mjs` prüft auch den Editor bei 60 und 120 Hz.

## Phase 84

Nach der Analyse eines Racing-Einzelreplays auf einen Zeitmarker oder auf „Sprung“ bzw. „Drift“ klicken. Der Ausschnitt startet direkt und pausiert am Ende. „Schleife“ wiederholt ihn. Ein manueller Zeitsprung beendet den Ausschnitt. Die Auswahl 1×, 0,5× oder 0,25× gilt bis zum Wechsel oder Stopp des Replays. Zurückspringen baut die Szene neu auf, daher kann der Schleifenanfang bei langen Aufnahmen kurz laden.

Mit laufendem Playground prüft `node tools/director83-browser.mjs` die Regie und Highlights bei 60 und 120 Hz.

## Phase 83

In Racing die Sprungrampe wählen, eine Fahrt aufnehmen und „Replay“ starten. Die Regie zeigt in der Zeitleiste die aktuelle Einstellung und deren Starttick. Mit V zum Verfolger wechseln oder eine Kamera auswählen. „Regie“ schaltet die Automatik wieder ein. Die manuelle Auswahl bleibt beim Zurückspringen erhalten.

Nur Einzelspieler-Replays in Racing. Die Sprungerkennung braucht Radlasten. Bei verdeckter Streckenkamera weicht die Regie auf eine mitfahrende Kamera aus. Sehr kurze Ereignisse zwischen zwei Stichproben können fehlen. Prüfen mit `node tools/director83-browser.mjs` bei laufendem Playground auf Port 5173 und `node --test packages/engine-runtime/test/replay-director.test.ts`.

## Phase 82

Im Playground „Verfolger“ oder „Verfolger weit“ wählen. Einstellungen → Kamera & Controller → Verfolger-Effekte regelt Tempo, Kurvenblick, Drift und Federung gemeinsam. Standard 75 %, bei 0 % bleiben manuelles Zoomen und Kollisionsschutz aktiv. Beim Rückwärtsfahren bleibt die Kamera hinter dem Auto. Landungen und Lastwechsel benötigen die vier Radkontakte. In Kern Valley dafür die Fahrwerksoption aktivieren.

Mit laufendem Playground prüft `node tools/camera82-browser.mjs` die Kamera mit vorgegebenen Zeitschritten bei 30, 60 und 120 Hz, die Speicherung des Reglers und die Simulations-Hashes. Das sind funktionale Tests, keine Messung der erreichbaren Bildrate. `node tools/wheels74-browser.mjs` prüft Vor- und Rücksprung im Replay und Kern Valley. Der Engstellentest mit WASM-Kollidern steht in `packages/engine-runtime/test/chase.test.ts`.

## Phase 81

Im Playground unter Einstellungen → Ton den 3D-Ton aktivieren. „Motor“ und „Reifen und Fahrwerk“ sind separat regelbar. In Racing mit W beschleunigen, loslassen und mit S bis zur Rückwärtsfahrt bremsen. Die drei Klangschichten nutzen den Fahrzeug-Panner. Die fünf Vorwärtsgänge und die Drehzahl sind rein akustische Schätzungen. Sprint leitet die Geschwindigkeit aus dem Positionswechsel entlang der Fahrzeugachse pro Simulationsschritt ab.

Mit laufendem Playground erzeugt `node tools/audio81-browser.mjs` eine lokale Mono-Hörprobe des gemischten Web-Audio-Ausgangs unter `.engine/motor81.wav`. Der Test prüft auch den Motorregler und Sprint. `node tools/audio80-browser.mjs` prüft die Reifen und `node tools/wheels74-browser.mjs` die Stummschaltung beim Replay-Sprung. Die Aufnahme enthält keine Mikrofondaten.

## Phase 80

Im Playground Racing → Einstellungen → Ton den 3D-Ton aktivieren. „Reifen und Fahrwerk“ regelt die neue Mischung unabhängig vom Motor. Der Regler wird gespeichert, die Aktivierung gilt pro Sitzung. Radtest „Asphalt / Gras“ und „Sprungrampe“ bei Regen ausprobieren. Für Kern Valley „Vier Radkontakte“ aktivieren. Fahrzeuge ohne diese Telemetrie verwenden den bisherigen Klang.

Eine Rauschquelle speist sechs wiederverwendbare Filter am gemeinsamen Fahrzeug-Panner. Die Klanganteile folgen den belasteten Rädern, auch bei abgeschalteten Partikeln. Die Landestärke wird aus Flugzeit und Radlast geschätzt. Mit laufendem Playground prüfen `node tools/audio80-browser.mjs` und `node tools/wheels74-browser.mjs` Signal, Pause, Profilwechsel, Knotenfreigabe und Replay-Sprung. Eine subjektive Hörprobe auf Lautsprechern und Kopfhörern bleibt offen.

## Phase 79

Racing → Radtest → Asphalt / Gras wählen, beschleunigen und mit der Leertaste in eine Kurve driften. Unter Einstellungen → Umgebung lassen sich Reifenspuren und Partikel separat schalten. In Kern Valley „Vier Radkontakte“ aktivieren. Ältere Fahrzeugkonfigurationen behalten die bisherigen Partikel.

Spuren und Partikel sind flüchtige Darstellung. Bei Replay-Sprüngen werden sie geleert und ab dem Ziel neu aufgebaut. Die vier Kontaktpunkte verwenden Federweg und Neigung. In Forma liefert eine gemeinsame Bodenabfrage die Materialinformationen für Fahrzeugmitte und Räder. Schlupf und Bremsintensität sind visuelle Schätzungen. [Prüfung und Messwerte](docs/benchmarks.md).

## Phase 78

Im Playground Racing → Belag wählen und in Einstellungen → Umgebung zwischen Klar und Regen wechseln. Der Regen lässt die Oberfläche allmählich nass werden. Das Trocknen dauert länger. Der explizite Belag „Nasser Asphalt“ bleibt nass und hat wie bisher eigene Kontaktwerte. Reflexionen sind ab Mittel unter Anzeige abschaltbar. Sie nähern Himmel und Boden an. Fahrzeuge und Gebäude spiegeln sich dabei nicht.

Die Zuordnung in `finishes.ts` gilt für exakt benannte, undurchsichtige Standardmaterialien der Forma-Welten. Originalfarben und Texturen bleiben erhalten. Unklassifiziertes Mischterrain, Wasser und unbekannte Namen bleiben unverändert. Bei einem Three.js-Upgrade die Shader-Einfügepunkte in `surfaces.ts` prüfen. [Messwerte und Browserprüfung](docs/benchmarks.md).

## Phase 77

Im Playground unter Einstellungen → Umgebung Uhrzeit und Wetter wechseln. Unter Anzeige sind Schatten ab Mittel und Bloom ab Hoch separat schaltbar. Bloom startet aus, braucht renderbare Float-Texturen und nutzt zwei zusätzliche Zeichenaufrufe. Der Zwischenpuffer ist ohne MSAA. Auf Niedrig entfällt die Schattenkarte. Die eigenständigen Spielseiten behalten ihre Beleuchtung.

Der Schattenbereich folgt dem Blickziel mit abgestufter Größe und einem Raster in Lichtkoordinaten. Kleine Kamerabewegungen wurden automatisch geprüft. Große Zoomwechsel und schnelle Fahrten auf ausgedehnten Forma-Karten weiter visuell prüfen. [Messverfahren und Hardware](docs/benchmarks.md).

## Phase 76

Im Playground unter Einstellungen → Anzeige das Grafikprofil wählen. Hoch ist der Standard. Das lokale Quellpaket `packages/renderer-three` nutzt die Three.js-Installation der Demo. Sprint und Parcours teilen Renderer-Erzeugung, Größenanpassung und statische Geometrie mit dem Playground. Ihre eigenen Kameras bleiben erhalten.

`batchStatics` vor dem ersten Zeichnen nur auf eigene, unveränderte Grundformen ohne Einzelauswahl anwenden. Material, Schatten und Raumzelle bestimmen die Gruppe. Die Fahrplattform bleibt einzeln beweglich. Textur-Caches verwaltet weiter der jeweilige Lader. [Browserprüfung und Messwerte](docs/benchmarks.md). Vor weiteren Effekten Bildzeiten auf echter GPU nachmessen.

## Phase 75

[Character-Parcours und Prüfungen](docs/phase-75.md). WASM neu bauen. Im Playground die Bewegungsanalyse öffnen und den Start wählen. Plattformfahrt und Sprungfreigabe sind Teil der Simulation. Die Fußplatzierung bleibt visuell. Keine Änderungen an den externen Spielen, Forma-Paketen oder dem SDK-Archiv. Als Nächstes ist eine getrennte Three.js-Darstellungsschicht vorgeschlagen.

## Phase 74

[Radkontakte und Federung](docs/phase-74.md) im Playground unter Racing → Radtest. WASM neu bauen. In kern-valley lässt sich das Fahrwerk in der Forma-Szene zuschalten. Mehrspieler, Erkundung, externe Spiele und SDK-Archiv bleiben unverändert. Browserprüfung mit Edge und SwiftShader. Eine Fahrprobe auf echter Hardware bleibt offen.

## Phase 73

[Materialprofile und Prüfung](docs/phase-73.md). Für den neuen Stand den WASM-Build aktualisieren. Im Playground unter Racing den Belag wählen, für Forma eine Karte mit Profil wie kern-valley verwenden. Neue Erkundungsaufnahmen enthalten den Manifest-Hash. Keine neuen SDK-Archive, Änderungen in den Spielen oder Änderungen an Weltpaketen.

## Phase 72

[Live-Inspektor und Replay-Debugger](docs/phase-72.md) im Playground. WASM neu bauen, damit `advance_playback` verfügbar ist. Edge mit SwiftShader prüfte die acht Szenen und den Hash nach einem Rücksprung in Racing. SDK-Paket, Racing und Shooter bleiben unverändert.

## Phase 71

Im Playground rechts den Live-Profiler öffnen. Anhalten friert die Messung ein, das Spiel läuft weiter. [Anleitung und Referenzmessung](docs/benchmarks.md). Edge mit SwiftShader geprüft. Messungen auf echter GPU bleiben offen.

## Zustand

Für getrennte Render-Dienste zuerst Better Auth starten. Die API benötigt dort `AUTH_INTERNAL_URL`. Beide Dienste bieten `/healthz`. [Konfiguration](platform/README.md)

Racing `e03fe17` und Shooter `5757444` verwenden Kern 0.21.0. [Serverbetrieb und Lasttest](docs/phase-70.md) · [Leistung und Grenzen](docs/benchmarks.md)

[Hoprift](platform/README.md) läuft lokal mit `npm run hoprift:setup` und dann `npm run hoprift` auf [127.0.0.1:5189](http://127.0.0.1:5189/). Better Auth, Rust-API und PostgreSQL laufen separat von Kern. `npm run hoprift:test` prüft HTTP, WebSocket und Edge. Der Start über die Lobby erfordert eine Anmeldung. Beide lokalen Spielserver verwenden einmalige Starttickets. `npm run hoprift:matches` prüft mit zwei Konten eine Rennrunde und ein Duell einschließlich Datenbankergebnis. Die öffentlichen Versionen bleiben unverändert. Kein Deployment.

## Phase 69

Racing `5dfc3d7` und Shooter `568406c` verwenden Kern 0.21.0. [Multiplayer und Kompatibilität](docs/phase-69.md) · [Leistung und Grenzen](docs/benchmarks.md)

## Phase 68

Racing `4643be7` und Shooter `c953663` verwenden weiterhin Kern 0.20.0. [Phase 68 und Prüfanleitung](docs/phase-68.md) · [Leistung und Grenzen](docs/benchmarks.md)

## Phase 67

Racing `6a9b83b` und Shooter `5484d63` verwenden Kern 0.20.0. [Phase 67 und Prüfanleitung](docs/phase-67.md) · [Leistung und Grenzen](docs/benchmarks.md)

## Phase 66

Racing f5e70e1 und Shooter a02ea84 verwenden Kern 0.19.0. [Phase 66 und Prüfanleitung](docs/phase-66.md) · [Messwerte und Grenzen](docs/benchmarks.md)

## Phase 65

[Bildzeiten und Simulation](docs/phase-65.md)

## Phase 64

[GPU-Optimierungen und Prüfanleitung](docs/phase-64.md)

## Phase 63

[Grafikprofile und Prüfanleitung](docs/phase-63.md)

## Phase 62

[Klang und visuelle Effekte](docs/phase-62.md)

## Phase 61

[Phase 61 und offene Beobachtungen](docs/phase-61.md)

## Phase 60

Phase 60 ist in beiden Spielen integriert. [Übergabe, Prüfungen und Rückkehr](docs/phase-60.md)

## Stand vor Phase 60

Racing und Shooter verwenden Kern 0.12.1 mit ABI 1. Der Shooter benötigt seit dem öffentlichen Release 182acb6 kein Testpasswort mehr. Die folgenden älteren Abschnitte dokumentieren den damaligen Stand. Phase 58 übernimmt der Nutzer. [Anleitung und Grenzen für Updates](docs/phase-59.md)

## Phase 57 · Shooter

Riptide und sein Rust-Server müssen gemeinsam aktualisiert werden. Der lokale Test mit zwei Browserprofilen gegen den geschützten Docker-Server ist bestanden. Für den nächsten Test auf getrennten Geräten sind ein freigegebenes Ziel und TLS erforderlich. [Übergabe](docs/phase-57.md)

## Phasen 54–56 · Shooter

Riptide verwendet Kern 0.12.0 für Bewegung, Waffen, Treffer und Training. Der native Duellserver bestätigt Eingaben und prüft Treffer. Die lokale Docker-Prüfung mit zwei Spielern und der eigenständige Build bestanden. [Übergabe und Einschränkungen](docs/phase-56.md) · [Messungen](docs/benchmarks.md).

## Phasen 48–52 · Racing

Startdateien komprimiert, Überholwertung korrigiert, Vorhersage begrenzt und Wiederverbindung abgesichert. Browser- und Serverprüfungen liefen lokal. [Ergebnisse und offene Hardwaretests](docs/phase-52.md) · [Messwerte](docs/benchmarks.md).

## Phase 47 · Direkte Integration in Racing

Racing verwendet das lokal versionierte Kern-SDK 0.11.0 für Einzelspieler und Multiplayer. [Start und Prüfbericht](docs/phase-47.md). Die neue geschlossene Racing-Instanz läuft auf Port 5347. Der Shooter blieb unverändert. Kein Deployment.

Racing und Kern haben getrennte Git-Verläufe. Bei einer Übernahme beide Arbeitsstände berücksichtigen, einschließlich des SDK-Archivs in Racing. In Racing sind 139 Spieltests, 49 Forma-Tests, sieben Server-Testdateien und die Browserläufe bestanden. In Kern sind 170 Rust-Tests, 155 Node-Tests und 39 Validierungen bestanden.

## Phase 46 · Geschlossener Racing-Test auf einem PC

Die [lokale Testinstanz](docs/phase-46.md) auf Port 5346 verwendet eine eigene Datenbank, Passwortanmeldung, private Raumlinks und ein Dashboard. Zwei automatisierte Browserprofile und simulierte Fahrer wurden lokal geprüft. Kein Deployment und keine Änderungen an den Nachbarprojekten.

In examples/web-demo mit `npm run start:closed` starten. Passwort in `.engine/closed46/zugang.txt`. 170 Rust-Tests, 155 Node-Tests, 39 Validierungen, Build, Clippy, Playground und die lokalen Prüfungen aus Phase 46 bestanden. Keine Modulzyklen.

## Phase 45 · Racing für den Online-Testbetrieb

Das [eigenständige Racing-Paket](docs/phase-45.md) enthält Browser, Server, Worker und SDK. Der Server unterstützt HTTPS/WSS, Zugangstickets, automatische Wiederverbindung, SQLite-Ergebnisse und kontrolliertes Herunterfahren. Standardmäßig nur Loopback. Kein Deployment und keine Änderungen an den Nachbarprojekten.

In examples/web-demo mit `npm run build:racing` bauen, mit `npm run test:phase45` prüfen und mit `npm run start:racing` starten. 170 Rust-Tests, 155 Node-Tests und 39 Validierungen bestanden. [Lokale Messungen](docs/benchmarks.md). Vor einer öffentlichen Freigabe über getrennte Rechner und auf der Zielhardware testen.

## Phase 44 · Racing-Multiplayer mit Kern

Der [lokale Racing-Party-Server](docs/phase-44.md) läuft mit dem Piloten auf Port 5340. Der Server simuliert mit 120 Hz und überträgt 20 Zustände pro Sekunde sowie Zielmeldungen. Zwei bis sechs Fahrer können auf derselben lokalen Instanz spielen. Kein Deployment und keine Änderungen an den Nachbarprojekten.

170 Rust- und 155 Node-Tests, 39 Validierungen, Formatierung, Clippy, Qualitätstest, Build, SDK und Browserprüfungen bestanden. Zwei Browser erreichten den Ergebnisbildschirm. Keine Modulzyklen. [Messwerte](docs/benchmarks.md).

## Phase 43 · Offline-Spiellogik für Racing

Im [lokalen Racing-Server](docs/phase-43.md) verarbeitet Rust die Offline-Rennregeln einschließlich KI, Streckenereignissen, Items und Wertung. Der Browser liefert Streckendaten, Eingaben, Darstellung, Ton, Bildschirmwechsel und Speicherung. Beim Replay endet die Item-Sitzung und das restliche Feld fährt bei 120 Hz ins Ziel.

320 klassische Rennen, sechs Action-Läufe, zwei beschleunigte Browser-Rennen bis zum Ergebnis, 168 Rust- und 155 Node-Tests sowie 39 Validierungen bestanden. Formatierung, Clippy, Qualitätstest, SDK, Build und Playground geprüft. Keine Modulzyklen. [Messwerte](docs/benchmarks.md).

## Phase 42 · Racing ohne Rückfall auf die alte Fahrphysik

Der [lokale Racing-Server](docs/phase-42.md) verwendet Kern ohne Parallelfahrt und ohne Umschalter. Rust übernimmt die Fahrbewegung, KI-Entscheidungen, Kontakte mit dem Spieler und Item-Bewegungen. Streckenereignisse, Trefferfolgen und Wertung bleiben im Spiel. Der frühere Rückfall ist in Git unter `00f6fe1` erhalten.

159 Rust- und 155 Node-Tests, 39 Validierungen, Clippy, Formatierung, Build, SDK, Qualitäts- und Browserprüfungen bestanden. Keine Modulzyklen. [Messwerte](docs/benchmarks.md).

## Phase 41 · Klassische Rennen mit KI-Gegnern

Der [lokale Racing-Pilot](docs/phase-41.md) unterstützt elf Strecken und acht Fahrzeuge, jeweils allein oder mit fünf KI-Gegnern. Kern berechnet die Spielerbewegung einschließlich Kontakten und Windschatten. Racing behält die KI-Steuerung und bleibt als Rückfalloption verfügbar. Alle 176 Vergleichsrennen erreichten das Ziel mit Kern.

157 Rust- und 155 Node-Tests, 39 Validierungen, Formatierung, Clippy, Build, SDK und Browserläufe bestanden. Keine Modulzyklen. [Messwerte](docs/benchmarks.md).

## Phase 40 · Aktive Racing-Zeitfahrt mit Rückfalloption

Nachprüfung mit 65.000 zusätzlichen Schritten bestanden. Bei erstem Wandkontakt wird der Schlupf vom Schrittbeginn gedämpft. Nach manueller Rückgabe läuft Kern weiter mit und kann bei erfolgreicher Prüfung wieder übernehmen. Bei automatischem Rückfall werden Messgröße und Streckenposition für Abweichungen angezeigt.

Der [Racing-Pilot](docs/phase-40.md) ist über `npm run pilot:racing` in `examples/web-demo` verfügbar. Nur die lokale Einzelzeitfahrt kann die Fahrphysik von Kern nutzen. Racing bleibt als Rückfalloption erhalten. Keine Änderung der Spielprojekte oder der produktiven Server.

157 Rust-Tests, 153 Node-Tests, 39 Validierungen, Formatierung, Clippy, Build, drei Forma-Karten und `test:phase40` bestanden. Keine Modulzyklen. [Messwerte](docs/benchmarks.md).

## Phase 39 · Lokaler Parallelbetrieb und Übergabe

Der [Übergabebericht](docs/phase-39.md) beschreibt den begrenzten Racing-Pilotversuch. `npm run test:phase39` nach `npm run test:migration` schreibt `.engine/review39.json`. Die Spiele behalten die Kontrolle. Interaktive Abweichungen und ein Unterschied beim Bodenkontakt bleiben offen.

157 Rust-Tests, 153 Node-Tests, 39 Validierungen, Formatierung, Clippy, Build, SDK, Kurzprüfung, beide lokalen Partien und alle drei Forma-Karten bestanden. Keine Modulzyklen. [Messwerte](docs/benchmarks.md).

## Phase 38 · Abweichungen eingrenzen und korrigieren

Der kombinierte Kantentest bleibt jetzt unter 0,03 mm. Der lokale Arena-Eingabepfad nutzt 32 Bit. Variable Bildzeiten bleiben eine eigene Fehlerquelle.

Die interaktiven Läufe zeigten bis zu 3,12 cm im Rennen und 9,20 cm im Shooter. Kein Übergang zur Steuerung. [Messwerte](docs/benchmarks.md).

## Phase 37 · Mehrspieler unter Last

Lokale Belastungstests mit originalen Servern über `npm run test:phase37` nach `npm run test:migration`. Die Kontaktmeldungen kommen vom Server. Die Trefferprüfung mit bewegtem Ziel läuft separat in Node.

Beim Verlassen einer Plattform wurde ein Positionsfehler von 16,6 cm gemessen. Keine Umstellung. [Messwerte](docs/benchmarks.md).

## Phase 36 · Strecken, KI-Rennen und lokale Duelle

SDK 0.11.0 erweitert die Hintergrundsimulation um KI-Kontakte, bewegte Boxen und Duelle. Die lokalen Serverpartien nutzen automatisierte Testclients. Beide Spiele bleiben unverändert und behalten die Steuerung. [Vergleich](docs/phase-36.md).

156 Rust- und 153 Node-Tests, 39 Validierungen, Formatierung, Clippy, Build, SDK, Migration, Kurzprüfung und Browserläufe bestanden. Keine Modulzyklen. [Messwerte](docs/benchmarks.md).

## Phase 35 · Rennverlauf, animierte Treffer und entfernte Spieler

Im [lokalen Vergleich](docs/phase-35.md) mit SDK 0.10.0 bleiben alle drei Solorennen über jeweils drei Runden unter 1 mm Positionsabweichung. 5 040 Schüsse auf animierte Originalfiguren stimmen in der Trefferklasse überein. Kern bleibt im Hintergrund.

153 Rust- und 153 Node-Tests, 39 Validierungen, Formatierung, Clippy, Build, SDK, Migration, Kurzprüfung, Phase-35-Vergleiche und Browserläufe einschließlich der drei Forma-Karten bestanden. Keine Modulzyklen. [Messwerte](docs/benchmarks.md) unterscheiden zwischen dem Abstand zur Spielanzeige und zum aktuellen Serverstand.

## Phase 34 · Rennen, Hindernisse und Mehrspielerbetrieb

Der [lokale Vergleich](docs/phase-34.md) mit SDK 0.9.0 zeigt erhebliche Rückstände über drei Rennrunden. Alle 733 Teststrahlen stimmten bei Trefferklasse und Blockierung überein. Beide Spiele behalten die Kontrolle.

151 Rust- und 151 Node-Tests, 39 Validierungen, Formatierung, Clippy, Build, SDK, Migration, Kurzprüfung und Browserläufe bestanden. Keine Modulzyklen. Einzelheiten in den [Messwerten](docs/benchmarks.md).

## Phase 33 · Bewegungsvergleich im Hintergrund

Im [Bewegungsvergleich](docs/phase-33.md) blieb Kern bei allen acht festen Abläufen unter 1 mm Positionsabweichung. Beide Spiele behalten die Kontrolle. Der Vergleich läuft ausschließlich über die lokalen Testserver mit `?kern=1`.

151 Rust- und 149 Node-Tests, 39 Validierungen, Clippy, Build, SDK, Migrationscheck, Kurzprüfung und Browserläufe beider Spiele bestanden. Keine Modulzyklen. [Messwerte](docs/benchmarks.md) und offene Grenzen im Bericht beachten.

## Phase 32 · Lokale Testintegration beider Spiele

Die [lokale Testintegration](docs/phase-32.md) beobachtet Racing und Shooter in getrennten Testinstanzen. Die Spiele steuern weiterhin alle Zustände. Die normalen Spielstarts, alle drei Nachbarprojekte und die Produktionsserver bleiben unverändert.

`npm run test:shadow` bestand in Edge für beide Clients. Die Prüfläufe mit und ohne Beobachter ergaben identische Spielzustände für die verglichenen Felder. 149 Rust-Tests, 147 Node-Tests in Kern, 39 Validierungen, 138 Racing- und 66 Shooter-Tests bestanden. Build, Clippy, Modulgraph, Playground und Forma-Prüfung ohne erneuten Export sind grün. Die [Abweichungen](docs/benchmarks.md) sprechen gegen eine Übernahme der Steuerung.

## Phase 31 · Kompatibilität und Migrationsvorbereitung

SDK 0.7.0 enthält einen abschaltbaren Beobachter. `npm run test:migration` prüft das lokale Paket und beide Bewegungsvergleiche. [Übergabe und Grenzen](docs/phase-31.md). Keine Integration, kein Deployment.

149 Rust-Tests einschließlich Doku, 147 Node-Tests, 39 Validierungen und zwölf Browserprüfungen bestanden. Build, Clippy, Formatierung, Qualitätslauf und Modulgraph sind geprüft. Phase 32 beginnt erst mit separatem Auftrag. Die bestehenden Spiele behalten die Kontrolle.

## Phase 30 · Mehrspielerleistung und Stabilität

Kern prüft eintreffende Befehle und Zustände vor der Übernahme in die bestätigte Sitzung. Die Vorhersage nutzt feste Puffer. [Netzwerkvertrag](docs/network.md) und [Messung](docs/benchmarks.md).

Rust und Clippy, Build, 141 Node-Tests, 39 Validierungen, vier parallele Räume sowie je zwölf wiederholte Netzszenarien mit und ohne Physikhindernisse bestanden. Der lokale Test erfasst den linearen WASM-Speicher.

## Phase 29 · Gelände und ruhende Körper

Das lokale SDK 0.6.0 unterstützt optional Bodenanpassung und Ruhezustände. Bewegliche Plattformen tragen Figuren bis zur konfigurierten Steigungsgrenze. [Details](docs/physics.md).

Rust und Clippy, Build, 136 Node-Tests, 39 Validierungen, Kurzläufe und `npm run test:lag -- --physics` bestanden. Bestehende Spielprojekte unverändert.

## Phase 28 · [Dynamische Physik](docs/physics.md)

M135–M140 sind lokal umgesetzt. Das [SDK 0.5.0](docs/sdk.md) bietet eine eigene Physikszene und einen optionalen, replayfähigen Mehrspieler-Testaufbau. Racing, Shooter und Forma bleiben unverändert. Kein Deployment.

135 Core-Tests, 13 Brückentests, ein Doku-Test, 130 Node-Tests und 39 Validierungen bestanden. Formatierung, Clippy nativ und WASM, Build, SDK-Prüfung, Edge im Entwicklungs- und Produktionsbetrieb sowie fünf Kurzläufe über je 10 000 Ticks bestanden. Keine Modulzyklen. [Lasttest und lokale Mehrspielerprüfung](docs/benchmarks.md).

Die Plattformmitnahme setzt eine waagerechte Oberfläche voraus. Die zusätzliche Prüfung schneller Bewegungen zwischen Figur und Fahrzeug gilt für planare Kugelcollider. Die neuen Tests verwenden lokale Replikate. Die Spiele und das Netzwerkprotokoll wurden nicht umgestellt.

## Phase 27 · [Mehrspieler-Vorbereitung](docs/network.md)

M129–M134 wurden in Kern umgesetzt. [SDK 0.4.0](docs/sdk.md) und die lokalen Räume unterstützen historische Abfragen über 250 ms. Die Demos fordern kompakte Zustände an. Das bisherige Protokoll und das SQLite-Format bleiben lesbar. Keine Spielintegration und kein Deployment.

144 Rust-Tests einschließlich Doctest, 124 Node-Tests, 39 Validierungen, Formatierung, Clippy nativ und WASM, Produktionsbuild, Modulgraph, Kurzprüfung und SDK-Test bestanden. [Messwerte und Grenzen](docs/benchmarks.md) dokumentieren zwölf wiederholte Netzszenarien, vier parallele Räume und die gemischte Browsergruppe. Die Abfragen legen keine Spielregel für Treffer oder Fahrzeugimpulse fest. Eine Messung unter echter WAN-Last steht aus.

## Phase 26 · [Vorbereitung der Integration](docs/phase-26.md)

Keine Änderungen an den Spielen. Die neue Bewegung ist über das Richtungsprofil und die entsprechende Eingabefunktion im [SDK](docs/sdk.md) optional. Die Abweichungen der getesteten Wege aus Phase 25 sind damit auf unter einen Millimeter gesunken. Die Spielserver verwenden weiterhin ihr bisheriges Protokoll. Die [Messwerte](docs/benchmarks.md) betreffen isolierte Abläufe.

Abnahme mit 142 Rust-Tests einschließlich Doctest, 117 Node-Tests, 39 Validierungen, beiden Clippy-Zielen, Formatierung, Produktionsbuild, Typprüfung und SDK-Installation bestanden. Keine Modulzyklen. Elf Browserfälle und der zusätzliche Forma-Entwicklungslauf bestanden. Der isolierte Forma-Pixeltest verwendet wegen eines sporadischen WebGL-Fehlers unter SwiftShader kein Multisampling. Details stehen in den Messwerten.

## Phase 25 · [Vergleich beider Spiele](docs/phase-25.md)

Beide Spiele unverändert. `node tools/racing-compare.ts --json` und `node tools/shooter-compare.mjs` benötigen die benachbarten Projekte und das gebaute Kern-WASM. Der feste 120-Hz-Versuch mit Racing besteht. Der Shooter weicht beim Ausweichen auf Frostwerk bis zu 5,07 m während des Laufs ab. Vor dem Austausch die Bewegungsmodelle abgleichen. Keine Integration freigegeben.

Rust-Tests, Clippy, Build, 113 Node-Tests, 39 Validierungen und Typprüfung bestanden. Keine Modulzyklen. Der erste Vite-Browserlauf brach nach zwei Kartenbesuchen ab. Eine vollständige Wiederholung mit allen sechs Besuchen bestand, die Ursache des ersten Abbruchs ist ungeklärt.

## Phase 24 · [Übergabe für die drei Forma-Welten](docs/phase-24.md)

Vor Tests auf einem frischen Checkout zuerst `node tools/prepare-forma.mjs` ausführen. Die Kopien sind absichtlich lokal. Die bisherigen Pakete bleiben unverändert. Kein Schreibzugriff auf Forma, Racing oder Shooter und keine Veröffentlichung. Die beiden Online-Spiele sind nicht integriert.

140 Rust-Tests, 113 Node-Tests inklusive stdio-MCP, 39 Validierungen, 11 Browserfälle sowie die separaten SDK- und Entwicklungsserverläufe bestanden. Clippy für beide Ziele, Format, Typprüfung, Build und kurzer Qualitätstest erfolgreich. Der Modulgraph ist azyklisch. [Grenzen und Diagnose](docs/forma-integration.md) · [SDK 0.2.0](docs/sdk.md) · [Messwerte](docs/benchmarks.md)

## Frühere Abnahmen

Abschlussprüfung für Phase 21–23 · 137 Rust-Tests, 98 Node-Tests, 27 Validierungen, 10 Browserfälle, vier parallele Räume, Produktionsbuild, Clippy und Typprüfung erfolgreich. Kein Modulzyklus. Das installierte Paket 0.1.0 mit ABI 1 liefert in Edge und Node vier übereinstimmende Endzustände. Archiv und Prüfbericht entstehen lokal in `.engine/sdk`. [Test wiederholen](docs/integration.md#paketprüfung-vor-der-spielintegration). Racing und Shooter bleiben bis zur Freigabe außen vor.

## Phase 23 · Paketprüfung vor der Spielintegration

npm run test:sdk prüft das Archiv, installiert es offline in einem leeren Testprojekt und kompiliert ein TypeScript-Beispiel. Node und Browser vergleichen Replays von Figur und Fahrzeug mit 60 und 120 Hz. Die Integration in die Spiele bleibt offen.


## Phase 22 · Lokales Paket für Browser und Node

Der Befehl npm run build:sdk in examples/web-demo baut ein privates ESM-Archiv mit WASM, Typen und Prüfsummen. Der Build startet beide Szenen ohne Renderer. [Paket verwenden](docs/sdk.md).


## Phase 21 · Versionierte Schnittstelle für Kern

Die gemeinsame API öffnet unabhängige Sitzungen und prüft binäre Replays in einer eigenen Simulation. Die Laufzeit prüft ABI-Version und Transformformat des WASM-Moduls beim Laden.


Abschlussprüfung für Phase 13–20 am 16.12.2026 · 137 Rust-Tests, 96 Node-Tests, 27 Validierungen und 10 Browserfälle erfolgreich. Produktionsbuild, Typprüfung, Formatprüfung für Rust, Clippy nativ und für WASM, vier parallele Räume und kurzer Qualitätstest erfolgreich. Der Browserfall mit Neustart prüft Konto, Schnellspiel, Zuschauer und Replay. Die Hörprobe steht aus.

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


- [Phase 12](docs/profiles.md) · Lokale Profile, Ranglisten und filterbarer Verlauf in Sprint und Parcours. Der eigenständige Server auf Port 5190 nutzt dieselbe SQLite-Datei für Sicherungen und das dauerhafte Archiv. Die Vite-Variante ist flüchtig. Gemeinsame Profile sind lokal frei auswählbar. Phase 20 ergänzt getrennte Konten.
- Runden-ID und Besetzung überstehen Wiederherstellungen. Der Server schreibt die abschließende Sicherung und die Ergebnisse gemeinsam, bevor er den Endstand verschickt. Die Archivtabellen bleiben beim Entfernen von Räumen erhalten.
- Rust 119 + 13 + 1, Node 92/92, game_validate 27/27 und zehn Browserprüfungen erfolgreich. Vier parallele Räume mit Revanchen lieferten jeweils zwei Wertungen. Prozessabbruch nach Rundenende, Format, Clippy, TypeScript, Build, Qualitätslauf und Modulgraph geprüft. Racing, Shooter und Forma bleiben unverändert.

## Phase 11

- [Phase 11](docs/network.md) · Der eigenständige Server speichert die Räume über node:sqlite in `.engine/rooms-<Port>.sqlite`. Die lokale Vite-Variante bleibt flüchtig. Nach einem Neustart finden offene Tabs ihren Platz wieder und die Raumleitung kann nach erneuter Bereitschaft fortsetzen.
- Etwa eine Sicherung pro Spielsekunde, bis zu drei kompatible Stände, Ablauf nach zehn Minuten bei Serverausfall. Fehlerhafte Einträge werden geprüft und übersprungen. Die SQLite-Datei selbst benötigt bei einem Defekt eine separate Sicherung.
- Geprüft mit Node 25.8.1. Rust 119 + 13 + 1, Node 91/91, game_validate 27/27 und zehn Browserprüfungen erfolgreich. Format, Clippy, TypeScript, Build, Qualitätslauf und Modulgraph geprüft. Die separaten Paralleltests mit `npm run test:rooms` bestanden ebenfalls.
- Der Prozessabbruchtest verwendet temporäre SQLite-Dateien und eigene Kindprozesse. Vier parallele Räume durchliefen einen geordneten Neustart und einen abrupten Prozessabbruch. Die Endstände stimmten mit den ununterbrochenen Vergleichsläufen überein. Racing, Shooter und Forma bleiben unverändert.

## Phase 10

- [Phase 10](docs/network.md) · `npm run build` und `npm run server` in examples/web-demo starten die beiden lokalen Demos auf Port 5190. Mehrere Runden pro Raum mit Bereitschaft, Revanche, Leitungswechsel und Wiedereinstieg nach Neuladen. Kein öffentliches Deployment. Racing, Shooter und Forma bleiben unverändert.
- `npm run test:rooms` prüft vier parallele Räume bei 60 und 120 Hz über je zwei Runden und eine zusätzliche Lobby für den Ablauf der Rückkehrfrist. Die Edge-Prüfungen testen auch die Rückkehr nach Neuladen in der zweiten Runde.
- Rust 119 + 13 + 1, Node 89/89, game_validate 27/27 und neun Browserprüfungen bestanden. Format, Clippy, TypeScript, Build, Qualitätslauf und Modulgraph geprüft.

## Phase 9

- [Phase 9](docs/network.md) · Tickrate und Übertragung sind pro Raum wählbar. Voreinstellung 60 Hz und 20 Spielstände pro Sekunde. Automatischer Puffer für andere Teilnehmer und Live-Anzeige der Verbindung sowie des verbrauchten Tickbudgets.
- Rust 119 + 13 + 1, Node 89/89, game_validate 27/27 und neun Edge-Prüfungen bestanden. Format, Clippy, TypeScript, Build, Qualitätslauf und Modulgraph geprüft.
- Vier Browserkontexte pro Strecke bei 60 und 120 Hz, jeweils mit künstlichen Schwankungen und Wiederverbindung von P2. [Lastmessung](docs/benchmarks.md) über `node examples/web-demo/network-bench.mjs` wiederholen.
- Der lokale Vite-Server lädt die Raumlogik über den Konfigurationsgraphen. Änderungen können einen Neustart auslösen und damit bestehende Räume beenden. Racing, Shooter und Forma bleiben unverändert.

## Phase 8

- [Phase 8](docs/network.md) · Lokaler WebSocket-Server in Vite für Sprint und Parcours. Rust/WASM simuliert pro Raum mit 60 Hz. Zwei bis vier Fenster auf demselben Rechner können mit Raumcode beitreten. Nach einem Socket-Abbruch stellt der offene Tab seinen Platz automatisch wieder her.
- Nach dem Update in examples/web-demo einmal `npm ci` ausführen. `npm run dev -- --host 127.0.0.1` startet die Demos samt Server. In beiden Fenstern dieselbe Seite mit `?net` wählen. Kein öffentlicher Betrieb, keine Änderungen an Racing, Shooter oder Forma.
- Rust 119 + 13 + 1, Node 82/82, game_validate 27/27 und sieben Edge-Prüfungen bestanden. Format, Clippy nativ und WASM, TypeScript, Produktionsbuild, kurzer Qualitätslauf und Modulgraph ohne Zyklen geprüft.
- Vier getrennte Browserkontexte pro Strecke in einem Edge-Profil mit 60 ms Verzögerung je Richtung. P2 kehrte nach dem Abbruch zurück. Alle vier Clients bestätigten pro Strecke denselben Endtick und Hash. Der Platzschlüssel überlebt kein Neuladen.

## Phase 7

- [Phase 7](docs/multiplayer.md) · Zwei bis vier lokale Teilnehmer, Rangliste, gemeinsame Spawns und RPLY v3. Sprint und Parcours starten mit drei Bots. Zu zweit nutzt eine Tastatur und eine gemeinsame Kamera. Solo bleibt wählbar.
- Rust 119 + 13 + 1, Node 79/79 und game_validate 27/27 bestanden. Format, Clippy nativ und WASM, TypeScript, Produktions-Build, kurzer Qualitätslauf und Modulgraph ohne Zyklen geprüft.
- Fünf Edge-Prüfungen erfolgreich. Beide Strecken mit Bots, beide Duelle mit simulierten Eingaben und importierter Datei sowie Valley. CLI und Browser bestätigen dieselben Endstände. [Messwerte](docs/benchmarks.md)
- Kein Netzwerkbetrieb. Keine Änderungen an den Online-Spielen oder Forma. Der vorübergehende Profilordner des Browsers wird mit Wiederholungen bei Windows-Dateisperren aufgeräumt.

## Phase 6

- [Phase 6](docs/rounds.md) · Gemeinsame Rundenlogik für eine Figur oder ein Fahrzeug. Die Erkundung mit Fahrzeugwechsel bleibt im bisherigen Modus. Die Online-Projekte und die Forma-Pakete blieben unverändert.
- 117 + 13 + 1 Rust-Tests, 73 Node-Tests, 25/25 in game_validate --rust. Format, Clippy nativ und WASM, TypeScript, Produktions-Build, kurzer Qualitätslauf und Abhängigkeitsprüfung erfolgreich. Keine Modulzyklen.
- Browser-Test mit Edge 159 und Software-Rendering. Sprint und Parcours erreichten je 400 Punkte vor und nach Neustart. Die gespeicherten Runden wurden auch lokal mit replay_run geprüft. Valley läuft weiter mit sieben Prüfpunkten.
- Die beiden Forma-Pakete enthalten keine ausgewiesenen Ziel- oder Sperrzonen. Kern kann vorhandene Marker über explizite Regeln zuordnen. Für die Zonenprüfung wurden auch Testdaten eingesetzt.

## Phase 5

- [Phase 5](docs/integration.md) · Gemeinsame GameSession, Ereignisse, Replays für Figur und Valley sowie zwei eigenständige Browser-Demos. Beide Online-Spiele blieben unangetastet.
- Rust 114 + 13 + 1, Node 66/66, game_validate 23/23, Clippy nativ und WASM, Format, TypeScript, Produktions-Build und kurzer Qualitätslauf erfolgreich. Keine Modulzyklen.
- `npm run test:browser` in examples/web-demo prüft den Produktions-Build im lokalen Edge. Sprint und Parcours mit vier Toren und identischen Replays. Valley im Browser mit sieben Prüfpunkten und beschleunigter Wiedergabe. [Messwerte und Grenzen](docs/benchmarks.md).
- Keine zusätzlichen Paketabhängigkeiten. Die Vergleichsdatei .engine/browser-last.json bleibt lokal.

## Phase 4

- [Phase 4](docs/shared.md) · Rust 113 + 13 + 1, Node 61/61, game_validate 23/23, Clippy nativ und WASM, Format, Produktions-Build und kurzer Qualitätslauf erfolgreich. Kein Modulzyklus.
- MCP 0.4.0 mit 22 Werkzeugen. shared_presets, shared_check und shared_bench zusätzlich direkt über stdio getestet. Setup 3 ergänzt die Bot-Linie. Die manuelle Fahrphysik bleibt gleich.
- Browserfunktionen in Valley, Parcours, Stresstest und Testoval geprüft. Gamepad bisher nur simuliert, Audioaktivierung geprüft, keine Hörprobe. Beide Online-Projekte bleiben unverändert.

## Historie
- Die [README](README.md) zeigt den Playground mit Aufnahmen aus Valley, Sandbox und Parcours. Banner und Screenshots liegen in `docs/images/`. Fahrzeugwechsel im Browser und Slalom-Replay per CLI geprüft.
- [Valley · Erkundung](docs/exploration.md) im Browser getestet. Einstieg, Fahren, Bremsen, Aussteigen, Gehen, Regen und Audioaktivierung geprüft. Keine akustische Abnahme. MCP über stdio direkt von Codex geprüft, keine Client-Konfiguration geändert.
- Rust 110 + 13 + 1, Node 55/55, game_validate 21/21, Clippy nativ und WASM, Produktions-Build, kurzer Qualitätslauf und Modulgraph ohne Zyklen.
- Vorherige Angaben unten sind historische Ergebnisse.
- Die Engine heißt **Kern**. Der Playground trägt den Titel **Kern Playground**. Paketnamen, CLI-Befehle und MCP-ID (`gameengine`) bleiben unverändert.
- **M16 (Qualität):** erledigt. Warm Start im Löser (Stapel ruhen exakt), `tools/quality.ts` (100k-Tick-Langläufe deterministisch, kein WASM-Wachstum über 800 Szenenwechsel), 5 Regressionstests, alle Benchmarks neu (Node + Browser). Rust 107 + 13 + 1, `npm test` 52/52, `game_validate` 20/20.
- **M15 (Racing):** erledigt. Vergleichsumgebung `tools/racing-compare.ts`; Kernbefund: Racing ist bildratenabhängig (1,7 m nach 30 s), die Engine deterministisch; Performance ist kein Migrationsgrund.
- **M14 (MCP):** erledigt. `tools/engine-mcp.ts`, 18 Werkzeuge, Integrationstest 5/5, `npm test` 47/47.
- **M13 (Animation):** erledigt. `engine-runtime/src/animation/`, Mannequin-GLB, Szene „Animation“, `npm test` 42/42, im Browser geprüft.
- **M12 (Kamera):** erledigt. `engine-runtime/src/camera/`, `npm test` 35/35, im Browser geprüft (Third Person mit Wandkollision, Verfolger mit FOV).
- **M11 (Character):** erledigt. `controller.rs`, Szene „Character-Controller“, Rust 106 + 14, `npm test` 27/27, im Browser geprüft (Treppe hoch).
- **M10 (Physik):** erledigt. Eigene Physik in `physics.rs`, Entscheidung gegen Rapier in docs/physics.md. Rust 98 + 12 Tests, `npm test` 23/23, `game_validate` 20/20, Szene „Physik-Sandbox“ im Browser geprüft.
- **M9 (Forma-Kollisionen):** erledigt. Rust 85 + 11 Tests, `npm test` 19/19, `game_validate` mit beiden Karten grün, im Browser mit valley geprüft (siehe docs/forma-integration.md).
- Alle Meilensteine M1–M8 sind umgesetzt und getestet. Details: [CHANGELOG.md](CHANGELOG.md), offene Punkte: [TASKS.md](TASKS.md).
- Tests:
  - `cargo test --workspace`: 68 Core-Tests, 10 Bridge-Tests, 1 Doctest
  - clippy nativ und wasm32 ohne Warnungen
  - `npm test`: 15 Node-Tests
  - `game_validate --rust`: 18/18 Prüfungen
  - `npm run build` sowie Preview-Build im Browser getestet
- Echte Forma-Karten: `worlds/sh-momiji-r4` und `worlds/mediterranean-valley-r1` (Terrain, ~30 MB), beide unverändert kopiert, gepinnt in `forma.config.json`.

## Wichtige Einstiege
- Kern: `crates/engine-core/src/engine.rs` (`step`), `vehicle.rs`, `collision/{mod,convex,heightfield}.rs`, `replay.rs`
- Bridge: `crates/engine-wasm/src/lib.rs`
- Forma: `packages/engine-runtime/src/forma/*`, Szene `examples/web-demo/src/scenes/forma.ts`, Plugin `forma-packs` in `vite.config.ts`
- Physik/Controller: `physics.rs`, `controller.rs`; Runtime `camera/`, `animation/`, `character.ts`, `physics.ts`
- Agenten: `node tools/engine-cli.ts list`, MCP `node tools/engine-mcp.ts` (docs/mcp.md)
- Qualität: `node --expose-gc tools/quality.ts`, Racing-Vergleich `node tools/racing-compare.ts`

## Regeln, die leicht übersehen werden
- Änderungen am Fahrmodell immer in `vehicle.rs` **und** `vehicle-reference.ts` nachziehen. Die Fahrtests prüfen die Abweichung (≤ 5 cm).
- Änderungen am Racing-Aufbau versionieren: `RACING_SETUP` in `track.ts` erhöhen und den alten Pfad in `setupRacing` erhalten. Replays speichern `setup`. Neue Formen bekommen neue Hash-Tags, die alten bleiben unverändert.
- Forma-Pakete unter `worlds/` nie verändern, sonst schlägt die Hash-Prüfung fehl. Neue Karten als neuen Ordner anlegen und in `forma.config.json` pinnen.
- Nach Rust-Änderungen `npm run build:wasm` ausführen. `engine_status` meldet ein veraltetes WASM.
- Der Warm-Start-Cache ist Teil des Zustands-Hashs. Physik-Hashes haben sich in M16 geändert; Stress- und Fahrzeug-Hashes nicht.
- Browser-Frame-Messungen nur mit sichtbarem Fenster; im verdeckten Pane läuft `requestAnimationFrame` nicht.

## Nächster sinnvoller Schritt
1. Racing Migrationsschritt 1 (nur nach Freigabe, im Racing-Projekt): fester Zeitschritt statt variablem dt (docs/racing-compatibility.md).
2. Streckenkoordinaten-Modul in der Engine plus Golden Traces aus `racing-compare.ts`.
3. Gesamter-Frame-Messung im Browser mit sichtbarem Fenster nachholen (Playground `measure`).
4. Lokale Wegsuche mit größeren Gebieten testen. Nativer Renderer bleibt zurückgestellt.
