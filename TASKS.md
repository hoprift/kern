# TASKS

- [x] [Regressionsaufnahmen](docs/regression.md) der Simulation nativ und in WASM gegen gemeinsame Referenzwerte prüfen.
- [ ] Den erweiterten CI-Job `engine` (WASM-Paket und Aufnahmen) nach dem nächsten Push auf GitHub prüfen.

- [x] SDK 0.50.0 in allen vier Spielen, Forma, Studio und Sandbox einbinden und neue Marker-Runden in der Plattform-API zulassen.

- [x] 0.50.0 mit kombinierbaren Regionen, Klima, Lebenswerten, Fraktionen, Lasten, Bewegung und Spielregeln über SDK, CLI und MCP prüfen.

- [x] Studio-Spielpläne beim Speichern mit dem Sandbox-Katalog und Kern prüfen.
- [ ] Freigabe mit zwei echten Konten und Sprachchat im Zielnetz prüfen.

- [x] Party-Sprachchat mit Mitgliedschaftsprüfung, Sperrlisten und kurzlebigen TURN-Zugangsdaten integrieren.
- [ ] TURN im Zielnetz einrichten und zwischen Mobilfunk und WLAN prüfen.

- [x] Kern 0.42.0 verbindet [Spielmechaniken und Ressourcen](docs/mechanics.md), [NPCs und Missionen](docs/minds-missions.md), [Geräteprofile und Balancing](docs/adaptive-balance.md), Bewegungsebenen und Materialreaktionen. WASM-ABI 1 bleibt kompatibel.

- [x] Kern 0.41.0 ergänzt [Bauprüfung, Nahkampf, Effekte und Serienrezepte](docs/components.md), gemeinsame Renn- und Shooter-Funktionen sowie checkPlayability für Arenen und Weltmissionen. Die öffentliche WASM-ABI bleibt bei 1.

- [x] Kern 0.40.0 ergänzt [Komponenten und Inventar](docs/components.md), [Forma-Navigation](docs/navigation.md) und [Zustandsreplikation](docs/component-replication.md). Die neuen Module sind optionale Exporte von @kern/runtime. WASM-ABI 1 bleibt erhalten.

- [x] Hoprift-Zugangsseite für Apex Rush, Riptide und Castaway auf Desktop und Mobilgeräten prüfen.

- [x] Kern 0.39.1 mit Client-Modulen, gemeinsamen Sprintprofilen und Studio-Kompatibilität ausliefern und gegen Node und Browser prüfen.

- [x] Umgebungsprofile, Qualitätsstufen und Shader für Spiel und Vorschau im Runtime-SDK bereitstellen.

- [x] Studio-Galerie für explizit freigegebene 2D- und Switchback-Versionen mit getrennten Konten prüfen.

## Blöcke 15 bis 24 · Kern 0.37

- [x] 15–17 · Bewegungsprofile, Objektgriff, wiederholbare Ereignisse.
- [x] 18–21 · Kamerazonen, Spielmodi, Zielkarte, Themes und Musik.
- [x] 22–24 · Host-Spielstände, Textplanung, Testbericht und Auflösungsbudget.
- [x] Sensoren und Teamziele gemeinsam als Wurfrätsel bei 30, 60 und 120 Hz geprüft. Siehe [Grenzen und Beispiele](docs/extensions.md).

## Block 14 · Fortschritt

- [x] 187–189 · Inventar, Herstellung, Waffen und Rüstung.
- [x] 190–192 · Erfahrung, Stufen, Fähigkeiten und Händler.
- [x] 193–194 · Situationsabhängige Beute und Vergleichstests mit zwei Ausrüstungspfaden und ohne Ausgaben.

## Block 13 · Spielpläne

- [x] 179–180 · Fähigkeiten und versioniertes Schema für generierte Pläne.
- [x] 181–183 · Kombinierbare Ziele, Konfliktprüfung und Anforderung an Forma.
- [x] 184–185 · Gehen und Sprint mit Replays, Korrekturen an Zeitlimit und Schaden.
- [x] 186 · SDK, CLI, MCP und Browserprüfung der Nachtwache.

## Block 12 · NPCs und Eskorten

- [x] 171–173 · Rollen, Beitritt, Sichtkegel und Geräusche im Rust-Kern.
- [x] 174–177 · Dynamisch ausweichen, Deckung suchen, Gruppen führen und Wachen alarmieren.
- [x] 178 · SDK, Exportpuffer, Verhaltensprüfungen, Replays und Playground-Aufnahmen.

## Block 11 · Missionsregeln

- [x] 163–165 · Variablen, Bedingungen und mehrstufige Aufgaben.
- [x] 166–168 · Gegenstandstypen, Fähigkeiten, Effekte und Gegnerprofile.
- [x] 169–170 · Ereignisketten, statische Prüfung, Spielstände, Bot-Läufe und Browserprüfung.

## Block 10 · Gameplay für die Sandbox

- [x] 155–156 · Spieldefinition und Studio-Markerrunde über ein gemeinsames Sitzungsmodell öffnen.
- [x] 157–158 · Ereignisse einschließlich wiederholter Auslösungen und kombinierbare Bedingungen in Rust bereitstellen.
- [x] 159–160 · Spielstände, Fortsetzung und gebündelte Zustände im SDK anbieten.
- [x] 161–162 · Unabhängige Verbraucher prüfen und Kompatibilitätsgrenzen dokumentieren.

## Block 9 · Folgeprompts

- [x] 149–150 · Ausgangsversion auswerten und einzelne Regeln, Ziele, Gegner und Darstellung anpassen.
- [x] 151–152 · Forma-Layout fortschreiben und lokale Projektversionen mit Verzweigungen sichern.
- [x] 153–154 · Siege und Replays vergleichen, Vorschau und Wiederherstellung im Browser prüfen.

- [x] Freie Forma-Karten im Studio-Konto anlegen, bearbeiten, wiederherstellen und kopieren.

- [x] Studio-Konten mit Forma-Insel, Projektkopie und PostgreSQL-Wiederherstellung testen.

- [x] Englische README und aktuelle Playground-Aufnahmen für Valley, Physik-Sandbox und Character-Controller.

- [x] Kern 0.22.0 · Verfolgerkamera im installierten SDK exportieren, Spielerpose und Reset dokumentieren und im isolierten Verbraucher unter Node und im Browser testen.

- [x] Hoprift SDK 1.1 anbinden und Beitrittsfehler, Reload, Offline-Speicherung und direkten Spielwechsel im Zwei-Spieler-Test prüfen.

Stand 18.12.2026. Erledigtes ist abgehakt, Offenes nach Priorität sortiert.

Offen bleiben die Streuung bei Racing Low während der Fahrt und die 1%-Lows des Shooters im Stand. [Phase 68](docs/benchmarks.md) zeigt verbesserte Werte im aktiven Schießstand. Den Einfluss der Radbündelung bei gleicher GPU-Last erneut prüfen.

Offen aus Phase 70 bleiben die Wartezeiten bei voller Rennbelegung sowie die CPU-Streuung beider Server. [Lastmessungen](docs/benchmarks.md)

## Hoprift

- [x] Spielerwahl in der Studio-API erhalten und Einladungen, Spielwechsel, Beitritte und Räume serverseitig prüfen.
- [ ] Gemeinsame Studio-Starts erst nach Integration einer geprüften Runtime und ihrer Kapazitätsgrenzen freigeben.

- [x] Render-Port und HTTP-Healthcheck für Auth und API ergänzen, JWKS-Adresse konfigurierbar machen.

- [x] Hoprift mit öffentlicher Spielauswahl, Anmeldung, Profil, Favoriten, Freunden und Start in neuen Tabs testen.
- [x] PostgreSQL, Better Auth und Rust-API für Spielstände, Ergebnisse, Ranglisten, Belohnungen, Warteschlange und Guthaben lokal integrieren.
- [x] Lokale Spielstarts und Party-Räume an das Konto binden, Spielstände synchronisieren und bestätigte Ergebnisse übertragen.
- [ ] Für den öffentlichen Betrieb getrennte HTTPS-Adressen und private Netze konfigurieren, Ergebnisse bei längeren Ausfällen puffern und die automatische Warteschlange mit den Räumen verbinden.
- [ ] Vor öffentlichem Betrieb OAuth-Zugänge und Mailversand einrichten. Für echte Käufe Zahlungsanbieter verbinden.

## Erledigt

- [x] [Phase 70](docs/phase-70.md) · Serverlast messen, Rückstau bei Racing begrenzen, Duellräume unabhängig sperren und Verbindungsplätze zurückgeben.

- [x] [Phase 69](docs/phase-69.md) · Eingabeversand, verlustfreie Bewegungspakete, adaptive Gegnerdarstellung und lokale Duelltests.

- [x] [Phase 68](docs/phase-68.md) · Kamerazustand wiederverwenden, inaktive Waffen aus der Szene entfernen, Effektmaterialien vorbereiten und längere Low-Vergleiche ermöglichen.

- [x] [Phase 67](docs/phase-67.md) · Renderabschnitte messen, Radtransformationen und Weltmatrizen wiederverwenden, Effektpools und Pufferübertragungen begrenzen.

- [x] [Phase 66](docs/phase-66.md) · Sichtbarkeit, gebündelte Räder und Zielscheiben, Detailsteuerung, Shader, Taktung und reproduzierbare Startaufstellung.

- [x] [Phase 65](docs/phase-65.md) · Minikarte und HUD, KI-Kurven, Bewegungs- und Kontaktpuffer, Trainingsziele, A/B-Vergleich und automatische Auswertung.

- [x] [Phase 64](docs/phase-64.md) · GPU-Zeitmessung, Instancing, Schatten, Shader, Texturen, Nachbearbeitung, adaptive Auflösung und Bildvergleich.

- [x] [Phase 63](docs/phase-63.md) · Beleuchtung, Schatten, Reflexionen, Nachbearbeitung, Atmosphäre, Detailstufen, Grafikprofile und Browservergleich.

- [x] [Phase 62](docs/phase-62.md) · Räumlicher Klang, Materialreaktionen, dynamische Effekte, Leistungsgrenzen und Integration beider Spiele.

- [x] Phase 61 · Fahrgefühl, Bewegung, Kollisionen und Integration in Racing und Shooter.

- [x] Phase 60 · Multiplayer-Optimierung, Netzprofile und Integration in Racing und Shooter.
- [x] Phase 59 · Gemeinsame SDK-Version, Paketbau, Update, Serverabgleich, Regressionstests, lokale Rückkehr und MCP. Siehe [Update-Ablauf](docs/phase-59.md).
- [x] README mit eigenem Kern-Banner, Playground-Screenshots und Schnellstart für Valley gestalten.
- [x] Namen **Kern** in Dokumentation, Playground und MCP-Anzeige übernehmen.
- [x] M1 Foundation: Workspace, Core (fester Zeitschritt, Entities, Transform/Velocity, Eingabe, Reset, Tick/Sim-Zeit), WASM-Bridge mit gebündeltem Export, Three.js-Demo, Tests, Doku
- [x] M2 Simulation: Render-Interpolation, Tickrate 1–1000 Hz, Pause/Step/Reset, Spawn/Despawn, wiederverwendete Puffer, Matrix-Export, Seed und State-Hash, Stresstest 100/1k/10k mit InstancedMesh, Messungen
- [x] M3 Racing: Arcade-Fahrzeugmodell in Rust (17 Parameter), Rückwärtsfahrt, Drift, Reset, Verfolgerkamera, Tacho, Live-Parameter
- [x] M4 Replay & Benchmark: Binärformat mit Checkpoints, Divergenzerkennung, 7 Fahrtests, TS-Referenz, Rust/JS-Benchmark (Median/P95, Transferkosten)
- [x] M5 Forma: Validierung (Version, Revision, Assets, Collider, Marker), Adapter auf `loadWorld` mit Hash-Prüfung, AssetCache, Fehlercodes, Collider- und Marker-Debug, echte Karte momiji r4
- [x] M6 Kollision: Kugeln und gedrehte Boxen, Queries, Raycast, Auflösung mit Restitution und Planar-Modus, Grid nach gemessenem Bedarf, Debug-Wireframes, Anbindung an Racing und Forma
- [x] M7 Playground: 4 Szenen, Play/Pause/Step/Reset, Perf-Overlay, Inspector (inkl. Collider), Kameras, Collider-Debug, Replay-Steuerung, robuster Szenenwechsel
- [x] M8 Agenten-Operationen: `engine_outline`, `engine_status`, `engine_diff`, `game_validate`, `benchmark_run`, `replay_run` (JSON, `max`/`more`, `--detail`)
- [x] QA: State-Hash vollständig (Collider, Player, exakte Static-Formen), `nlerp`-Interpolation (−30 % Export), HUD-Drosselung, Abbruch veralteter Szenenladungen

- [x] M9 Forma-Kollisionen: Heightfield, Höhe/Normale, Zylinder, Konvex, gedrehte Boxen, Terrain-Raycast, Debug, Fehlercodes, echte Karte valley r1

## Phase 2 (M9–M16)
- [x] M10 Dynamische Physik + Sandbox (eigene Physik, Rapier-Bewertung in docs/physics.md)
- [x] M11 Character Controller (docs/controllers.md)
- [x] M12 Kamerasystem (docs/cameras.md)
- [x] M13 Animationssystem (docs/animations.md)
- [x] M14 Engine-MCP-Server (docs/mcp.md)
- [x] M15 Racing-Kompatibilität (docs/racing-compatibility.md)
- [x] M16 Qualität, Benchmarks (docs/benchmarks.md, tools/quality.ts)

## Phase 3 · [Valley](docs/exploration.md)

- [x] M17 Kontaktrotation und Figurenkollisionen
- [x] M18 Räumliche Geräusche
- [x] M19 Partikel und Regen
- [x] M20 Gangarten mischen und Hand-IK einsetzen
- [x] M21 Lokale Pfadsuche und NPC-Patrouille
- [x] M22 Optionales Fahrprofil Touring
- [x] M23 MCP-Werkzeug explore_check und Test über stdio
- [x] M24 Spielbare Erkundung mit Fahrzeugwechsel

## Phase 4 · [Gemeinsame Module](docs/shared.md)

- [x] M25 Indexierte Strahl- und Kugelabfragen
- [x] M26 Lokale Navigation, dynamische Umplanung und Strecken-Bot
- [x] M27 Eingabeprofile, Maus und Standard-Gamepad
- [x] M28 Räumliche Soundbibliothek und Mischprofile
- [x] M29 Wetter, Partikel und Beleuchtung
- [x] M30 LOD, Instancing und Frustum Culling
- [x] M31 Gemeinsames HUD und gespeicherte Einstellungen
- [x] M32 MCP, Leistungsmessung und Regressionstests

## Phase 5 · [Browser-Integration](docs/integration.md)

- [x] M33 Gemeinsame GameSession
- [x] M34 Ereignisse und Triggerzonen pro Tick
- [x] M35 Parcours- und Valley-Replays mit Export
- [x] M36 Browser-Tests für 30, 60 und 144 FPS
- [x] M37 Messung und Vergleich mit dem letzten erfolgreichen Lauf
- [x] M38 Sprint und Parcours als eigenständige Seiten

## Phase 6 · [Gemeinsame Spielregeln](docs/rounds.md)

- [x] M39 Countdown, Spielzeit, Ende und Neustart
- [x] M40 Forma-Startpunkte und explizite Zuordnung von Zonen
- [x] M41 Freie Startpunkte für Figuren und Fahrzeuge
- [x] M42 Zielreihenfolge, Punkte und Siegbedingungen
- [x] M43 Rundenstatus in Replay-Prüfpunkten
- [x] M44 Zwei Durchläufe samt Neustart in beiden Demos

## Phase 7 · [Lokale Mehrspieler-Runden](docs/multiplayer.md)

- [x] M45 Eigene IDs und unabhängige Eingaben für bis zu vier Teilnehmer
- [x] M46 Startplätze reservieren und gleichzeitige Respawns prüfen
- [x] M47 Ziele und Punktestand je Spieler mit Rang und Gleichständen
- [x] M48 Figuren und Fahrzeuge mit Bot-Eingaben steuern
- [x] M49 RPLY v3 mit allen Eingaben und Einzelständen
- [x] M50 Drei Bots und ein Spieler in Sprint und Parcours bei 30, 60 und 144 FPS

## Phase 8 · [Lokaler Spielserver](docs/network.md)

- [x] M51 Verbindliche Rust-Simulation mit 60 Hz je Raum
- [x] M52 Räume, Codebeitritt und gemeinsamer Start für zwei bis vier Plätze
- [x] M53 Binäre WebSocket-Eingaben und Spielstände mit Ticknummern
- [x] M54 Lokale Vorhersage, Abgleich und Interpolation anderer Teilnehmer
- [x] M55 Rückkehr auf denselben Platz mit bestätigtem Spielstand
- [x] M56 Sprint und Parcours im Browser mit Verzögerung und Verbindungsabbruch

## Phase 9 · [Tickraten und Netzwerkdiagnose](docs/network.md)

- [x] M57 60 oder 120 Hz pro Raum
- [x] M58 Zeitwerte, Eingaben und Vorhersage auf die gewählte Frequenz abstimmen
- [x] M59 10, 20, 30 oder 60 Spielstände pro Sekunde
- [x] M60 Ping, Jitter, Puffer, Datenrate und Last pro Raum anzeigen
- [x] M61 Bewegungen anderer Teilnehmer abhängig vom Jitter glätten
- [x] M62 Vier Clients mit Wiederverbindung je Strecke und Tickrate sowie Lastvergleich

## Phase 10 · [Mehrere Runden pro Raum](docs/network.md)

- [x] M63 Eigenständiger lokaler Spielserver
- [x] M64 Ladebestätigung und Bereitschaft vor dem Start
- [x] M65 Ergebnisanzeige und Revanche mit gleichem Code
- [x] M66 Übergabe der Raumleitung bei dauerhaftem Ausstieg
- [x] M67 Rückkehr nach Neuladen im selben Tab
- [x] M68 Parallele Räume bei 60 und 120 Hz mit Abbrüchen und Rundenwechseln

## Phase 11 · [SQLite und Wiederherstellung](docs/network.md)

- [x] M69 Raumdaten, Einstellungen und Platzzuordnung in SQLite speichern
- [x] M70 Spielstände mit Tick, Befehlen und Prüfsumme sichern
- [x] M71 Gesicherte Runden pausiert wiederherstellen
- [x] M72 Nach Wiederverbindung und Bereitschaft gemeinsam fortsetzen
- [x] M73 Fehlerhafte Sicherungen überspringen und abgelaufene Räume entfernen
- [x] M74 Parallele Neustart- und Abbruchtests gegen durchgehende Läufe bei 60 und 120 Hz

## Phase 12 · [Profile und Spielverlauf](docs/profiles.md)

- [x] M75 Lokale Profile mit stabiler ID und Anzeigename
- [x] M76 Auswahl beim Raumbeitritt und Namen in beiden Ranglisten
- [x] M77 Bestätigte Ergebnisse dauerhaft im SQLite-Archiv
- [x] M78 Spielverlauf mit Modus- und Datumsfilter
- [x] M79 Runden, Siege, Punkte und Spielzeit nach Profil und Modus
- [x] M80 Eindeutige Rundenwertung bei Revanche, Abbruch und Wiederherstellung

## Phase 13 · Mehrspieler-Replays

- [x] M81–M86 · Serverrunden mit Profil im Verlauf prüfen, abspielen, spulen, aus anderen Perspektiven ansehen, als JSON exportieren und unabhängig von der Wertung löschen.

## Phase 14 · Zuschauer und Kameras

- [x] M87–M89 · Bis zu acht Zuschauer je Raum können ohne Spielplatz oder Eingaberecht live beitreten, die beobachtete Person wechseln und zwischen Verfolgung, Draufsicht und Seitenansicht wählen. Die Übertragung bleibt bei Revanchen aktiv.

## Phase 15 · Räumlicher Ton und Partikel

- [x] M90–M92 · Sprint und Parcours nutzen die räumliche Audiowiedergabe für Motor, Schritte und Rundensignale. Lautstärke, drei Klangprofile und abschaltbare Partikel sind verfügbar. Ton startet stumm, reduzierte Bewegung wird berücksichtigt.

## Phase 16 · Asset-Streaming und Ladezeiten

- [x] M93–M95 · Der gemeinsame Weltlader liest Dateien in Blöcken, priorisiert Metadaten und lädt höchstens vier Dateien parallel. Er zeigt Fortschritt, stoppt wartende Aufträge beim Szenenwechsel und begrenzt den Cache auf 96 MiB. Bereits gestartete Downloads bleiben für andere Szenen nutzbar.

## Phase 17 · Präzisere Boxenkollisionen

- [x] M96–M98 · Der Rust-Kern prüft achsenparallele Körper gegen gedrehte und geneigte statische Boxen auf bis zu 15 Trennachsen. Tests prüfen freie Ecken, Kontaktnormalen und reproduzierbare Korrekturen.

## Phase 18 · Navigation und Bot-Steuerung

- [x] M99–M101 · Fußgänger und Fahrzeuge reagieren auf Verkehr im Fahrweg. Die Wegsuche prüft auch schmale Hindernisse zwischen Rasterpunkten. Valley-NPCs planen bei Blockaden neu.

## Phase 19 · Schnellspiel und Raumverwaltung

- [x] M102–M104 · Das Schnellspiel findet offene Räume mit gleichem Modus, gleicher Tickrate und gleicher Senderate. Private Räume bleiben separat. Die Lobby zeigt auf Abruf die Serverbelegung. Die Leitung kann den Raum vor oder nach einer Runde schließen.

## Phase 20 · Lokale Konten und Sitzungen

- [x] M105–M107 · Optionale Konten mit Passwort und zwölfstündigen Sitzungen schützen die Profilwahl, den Verlauf und die Wiederverbindung. Gemeinsame Profile und Gastplätze bleiben verfügbar. Details zu geteilten Aufnahmen stehen in der [Anleitung](docs/profiles.md).

## Phase 21 · Versionierte Schnittstelle für Kern

- [x] M108–M110 · Die gemeinsame API öffnet unabhängige Sitzungen und prüft binäre Replays in einer eigenen Simulation. Die Laufzeit prüft ABI-Version und Transformformat des WASM-Moduls beim Laden.

## Phase 22 · Lokales Paket für Browser und Node

- [x] M111–M113 · Der Befehl npm run build:sdk in examples/web-demo baut ein privates ESM-Archiv mit WASM, Typen und Prüfsummen. Der Build startet beide Szenen ohne Renderer. [Paket verwenden](docs/sdk.md).

## Phase 23 · Paketprüfung vor der Spielintegration

- [x] M114–M116 · npm run test:sdk prüft das Archiv, installiert es offline in einem leeren Testprojekt und kompiliert ein TypeScript-Beispiel. Node und Browser vergleichen Replays von Figur und Fahrzeug mit 60 und 120 Hz. Die Integration in die Spiele bleibt offen.

## Phase 24 · Forma-Kompatibilität

- [x] M117 · Reproduzierbare Forma-Pakete

- [x] M118 · Profil- und Integritätsprüfung

- [x] M119 · Gedrehte Kapseln und Terrainabgleich

- [x] M120 · Spawn-Auswahl und durchquerte Trigger

- [x] M121 · Navigation und Bodeneigenschaften

- [x] M122 · SDK, Werkzeuge und Drei-Welten-Abnahme

## Phase 25

- [x] Racing und Shooter technisch untersuchen, Vergleichswerte erfassen und Integrationsrisiken dokumentieren.

## Phase 26

- [x] M123 · Eingaben mit festem Zeitschritt
- [x] M124 · Beschleunigung, Bremsen und Richtungswechsel
- [x] M125 · Wandkontakt und Innenecken
- [x] M126 · SDK mit paralleler Ausführung
- [x] M127 · Fahr- und Kartenvergleiche
- [x] M128 · Stabilität, Zeitmessungen, Browser und SDK-Kompatibilität

## Phase 27

- [x] M129 · Eingabeprüfung am Server
- [x] M130 · Vorhersage und Positionskorrektur
- [x] M131 · Historische Kollisionsformen für Figuren und Fahrzeuge
- [x] M132 · Kompakte Zustandspakete
- [x] M133 · Verbindungsausfälle und Lücken in der Historie
- [x] M134 · Mehrspielertests bei 60 und 120 Hz

## Phase 28

- [x] M135 · Figuren und Fahrzeuge mit dynamischen Körpern koppeln
- [x] M136 · Kräfte und Impulse am Angriffspunkt anwenden
- [x] M137 · Gedrehte dynamische Boxen unterstützen
- [x] M138 · Bewegliche Plattformen und Hindernisse ergänzen
- [x] M139 · Reibung und Rückprall je Oberfläche bestimmen
- [x] M140 · Physik unter Last und Mehrspieler-Determinismus prüfen

## Phase 29

- [x] M141 · Streifkontakte schneller Kugeln mit dünnen Hindernissen
- [x] M142 · Neigung und Hangabtrieb für Fahrzeuge
- [x] M143 · Mitnahme auf geneigten Plattformen
- [x] M144 · Materialabhängige Haftung für Figuren
- [x] M145 · Ruhezustand und Aufwecken dynamischer Körper
- [x] M146 · Lasttest und zwölf Mehrspielerszenarien mit Hindernissen

## Phase 30

- [x] M147 · Wiederholbares Laufzeitprofil mit Speicherprüfung
- [x] M148 · Wiederverwendete Eingaben und Posen
- [x] M149 · Begrenzter Vorhersagepuffer
- [x] M150 · Kontrolle von Plätzen und Befehlsblöcken
- [x] M151 · Fehlerhafte Zustände ablehnen und erneut empfangen
- [x] M152 · Parallele Räume und simulierte Verbindungsstörungen

## Phase 31

- [x] M153 · Paket und WASM-Funktionen prüfen
- [x] M154 · Abschaltbaren Vergleich mit unabhängiger Sitzung bereitstellen
- [x] M155 · Fehler und Grenzwerte ohne Eingriff ins führende Spiel behandeln
- [x] M156 · Node und Edge mit drei Forma-Welten vergleichen
- [x] M157 · Bewegungsproben für Racing und Shooter zusammenführen
- [x] M158 · Übergabe, Einstieg und Rückfall dokumentieren

## Phase 32

- [x] M159 · Racing über das geprüfte Kern SDK starten
- [x] M160 · Fahrzeug im separaten Worker mit 120 Hz simulieren
- [x] M161 · Fahrbewegung und Laufzeiten vergleichen
- [x] M162 · Shooter mit dem SDK und den Spielcollidern verbinden
- [x] M163 · Wandkontakt, Sprint, Sprung, Rutschen und Hochziehen vergleichen
- [x] M164 · Abschalten, Neustart und Ausfall des Workers prüfen

## Phase 33

- [x] M165 · Fahrzeugparameter und Startzustand in das separate Rust-Fahrmodell übernehmen.
- [x] M166 · Streckenverlauf, Kurven, Steigung und Untergrund berücksichtigen.
- [x] M167 · Beschleunigung, Bremsen, Gangwechsel und Drift abgleichen.
- [x] M168 · Sprint, Rutschen und Ducken im lokalen Controller nachbilden.
- [x] M169 · Greifbare Kanten prüfen und Hochziehen mit freiem Kopfraum simulieren.
- [x] M170 · Acht feste Abläufe und beide laufenden Clients mit SDK 0.8.0 prüfen.

## Phase 34

- [x] M171 · Drei vollständige Solorennen mit je drei Runden im Hintergrund vergleichen.
- [x] M172 · Nitro, Rampensprung, Seitenkontakt und Auffahren separat prüfen.
- [x] M173 · Gestapelte, überdachte und schwebende Deckungen auf beiden Karten testen.
- [x] M174 · Sicht, Treffer und Schulterperspektive mit 733 Teststrahlen vergleichen.
- [x] M175 · Vier Spieler mit Verzögerung, Ausfall und Respawn simulieren.
- [x] M176 · Langzeitabweichungen, Laufzeiten und WASM-Speicher messen.

## Phase 35

- [x] M177 · Ersten Fehler je Strecke anhand von Position und Geschwindigkeit lokalisieren.
- [x] M178 · Bremslast, Randsteine, Kurvenfahrt, Drift und Erholung im Rust-Modell abgleichen.
- [x] M179 · Streckenereignisse und Impulse für Fahrzeugpaare und Kettenkontakte testen.
- [x] M180 · Animierte Trefferflächen und bewegliche Deckung mit der Originalsicht vergleichen.
- [x] M181 · Entfernte Spieler im Beobachter zeitlich an beide Spielanzeigen angleichen.
- [x] M182 · Langzeitläufe, sechs Netzprofile, Kontaktfälle, Schüsse und Browserprüfungen wiederholen.

## Phase 36

- [x] M183 · Acht weitere Strecken mit je einem Fahrzeug über drei Runden vergleichen.
- [x] M184 · Drei Rennen mit je fünf KI-Gegnern, Windschatten und Kontakten prüfen.
- [x] M185 · Beweglichen Aufzug in Kern testen und Türbewegung mit dem Shooter vergleichen.
- [x] M186 · Sechs Waffenkombinationen über 30 Duellrunden vergleichen.
- [x] M187 · Pro Spiel eine lokale Partie mit zwei automatisierten Browserclients abschließen.
- [x] M188 · Rechenzeiten, WASM-Speicher und Abweichungen getrennt auswerten.

## Phase 37

- [x] M189 · Serverkontakte in Reihenfolge auf die unabhängige Fahrzeugkopie anwenden.
- [x] M190 · Alpine mit drei Browserclients und drei unterschiedlichen Fahrzeugen fahren.
- [x] M191 · Bewegtes Ziel gegen die Trefferprüfung des Shooters vergleichen.
- [x] M192 · Klettern, Schießen und Waffenwechsel in einem Ablauf messen.
- [x] M193 · Meldungen verzögern, Positionsupdates auslassen und Clients während der Partie schließen.
- [x] M194 · Langzeitläufe und Abweichungen für beide Spiele auswerten.

## Phase 38

- [x] M195 · 48 Serverkontakte mit Richtungswechseln und wiederholten Impulsen vergleichen.
- [x] M196 · Ungültige Kontaktmeldungen ohne Zustandsänderung ablehnen.
- [x] M197 · Standfläche im Arena-Modus bis zum tatsächlichen Verlassen der Kante erhalten.
- [x] M198 · Zielzoom und leises Gehen im lokalen Beobachter berücksichtigen.
- [x] M199 · Die kombinierte Kletterfolge mit einem Millimeter Prüflimit absichern.
- [x] M200 · Langzeitläufe und Browserprüfungen einschließlich Worker-Ausfall wiederholen.

## Phase 39

- [x] M201 · KI-Positionen und Serverkontakte im lokalen Racing-Beobachter erfassen.
- [x] M202 · Drei Fahrzeuge mit Kontaktmeldungen über eine Runde vergleichen.
- [x] M203 · Bewegung und animierte Ziele in beiden Duellclients verbinden.
- [x] M204 · Schussstrahlen, Waffenwechsel und Punkte unabhängig im Worker vergleichen.
- [x] M205 · Stoppen, Neustart, überfüllte Warteschlange und fehlenden Worker in beiden Oberflächen testen.
- [x] M206 · Prüfbericht mit SDK-Prüfsumme erzeugen und Pilotversuch abgrenzen.

## Phase 40

- [x] M207 · Eigenen lokalen Pilotserver für Alpine und Coupé einrichten.
- [x] M208 · SDK, Einzelspielermodus, Fahrzeugparameter und Startzustand prüfen.
- [x] M209 · Fahrphysik bei 120 Hz übernehmen und nur die Darstellung interpolieren.
- [x] M210 · Racing synchron weiterrechnen und im Fehlerfall sofort zurückschalten.
- [x] M211 · Vier Bildraten, vier Fehlerarten und den Wechsel in der Oberfläche prüfen.
- [x] M212 · Betriebsgrenzen und nächste Fahrtests dokumentieren.

## Phase 41

- [x] M213 · Elf Strecken und acht Serienfahrzeuge im lokalen Piloten freigeben.
- [x] M214 · Fünf KI-Gegner auf drei Schwierigkeitsstufen einbinden.
- [x] M215 · Kontaktpositionen und Windschatten gegen Racing prüfen.
- [x] M216 · Wandkontakte und Bahnübergang auf Red Mesa korrigieren.
- [x] M217 · Manuellen Wechsel und automatischen Rückfall mit Gegnern testen.
- [x] M218 · 176 vollständige Rennen vergleichen und drei Browserfahrten prüfen.

## Phase 42

- [x] M219 · Ein bis drei Runden im lokalen Racing-Server unterstützen.
- [x] M220 · KI-Fahrentscheidungen und Beschleunigung gemeinsam in Rust berechnen.
- [x] M221 · Überholen, Windschatten und Kontakte mit dem Spieler über Kern abwickeln.
- [x] M222 · Action-Modus mit Item-Flugbahnen und Sonderantrieb anbinden.
- [x] M223 · Umschalter und Parallelfahrt entfernen, bei Fehlern stoppen und Neuladen anbieten.
- [x] M224 · Alle 320 klassischen Rennen und wiederholte Action-Rennen prüfen.

## Phase 43

- [x] M225 · Sprünge, Flugzustände und Landungen in Rust berechnen.
- [x] M226 · Streckenereignisse, Hindernisse und Abkürzungen in Kern auswerten.
- [x] M227 · KI-Routen, Bremsprofile und Fahrzeugkontakte im Feld übernehmen.
- [x] M228 · Alle fünf Items einschließlich Treffer und Wirkungsdauer verarbeiten.
- [x] M229 · Rundenzeiten, Platzierungen, Punkte, Stunts und Ghosts übernehmen.
- [x] M230 · Rennserien und Browser-Zieleinlauf prüfen und gemeinsame Puffer für das Feld verwenden.

## Phase 44

- [x] M231 · Rennen mit der gemeinsamen Rust/WASM-Simulation serverseitig bei 120 Hz ausführen.
- [x] M232 · Private Räume, Streckenwahl, Meisterschaften und synchronisierten Start anbinden.
- [x] M233 · Eingaben bestätigen, lokal vorhersagen und mit Serverzuständen abgleichen.
- [x] M234 · Spielerkontakte, Windschatten und Item-Wirkung auf dem Server berechnen.
- [x] M235 · Zielzeiten, Plätze und Punkte serverseitig werten und unzulässige Eingaben verwerfen.
- [x] M236 · Parallele Räume, sechs Fahrer, Zeitverzögerungen, Ausfälle und Browser-Zieleinlauf prüfen.

## Phase 45 · Racing für den Online-Testbetrieb

- [x] M237 · Eigenständiges Server- und Browserpaket mit identischem Kern-WASM bauen.
- [x] M238 · Adresse, HTTPS und WSS konfigurieren und die Browser-Origin prüfen.
- [x] M239 · Einmaltickets, optionalen Zugangscode, Limits und Prüfung der Eingaben einsetzen.
- [x] M240 · Startplatz nach Verbindungsabbruch reservieren und Ergebnisse in SQLite sichern.
- [x] M241 · Bereitschaft, Fehler und kontrolliertes Beenden für Neustarts unterstützen.
- [x] M242 · Parallele Lobbys, Latenz, fehlende Nachrichten und Wiederverbindung lokal testen.

## Phase 46 · Geschlossener Racing-Test auf einem PC

- [x] M243 · Lokale Testinstanz auf Port 5346 mit eigener SQLite-Datei starten.
- [x] M244 · Anmeldung und private Raumlinks prüfen.
- [x] M245 · Live-Dashboard mit Ping, Tickrate, Prozesslast und Verbindungen bereitstellen.
- [x] M246 · Zwei Browserprofile und bis zu sechs simulierte Fahrer pro Raum lokal testen.
- [x] M247 · Abbrüche, verzögerte Eingaben und parallele Räume prüfen.
- [x] M248 · Ergebnisse dokumentieren und lokale Freigabe beurteilen.

## Phase 47 · Direkte Integration in Racing

- [x] M249 · SDK als versioniertes npm-Archiv in Racing einbinden.
- [x] M250 · Offline-Rennen, Fahrphysik und KI direkt mit Kern ausführen.
- [x] M251 · Multiplayer-Client und autoritativen Server in Racing zusammenführen.
- [x] M252 · Alten Party-Server und ersetzte Integrationskopien entfernen.
- [x] M253 · Racing eigenständig einschließlich Offline-HTML bauen.
- [x] M254 · Fahrtests, Browser, Server und Zustände gegenüber Phase 46 prüfen.

- [x] Phase 48 · Startdateien, Minikarte und Instanzdaten optimieren und messen.
- [x] Phase 49 · Überholwertung korrigieren und alle Strecken und Modelle mit drei Bildraten prüfen.
- [x] Phase 50 · Vorhersage, veraltete Eingaben und Wiederverbindungen in mehreren Lobbys testen.
- [x] Phase 51 · WASM-Gleichheit, Testauswahl, Portkonflikte und Kern-Prüfstand absichern.
- [x] Phase 52 · Lokale Generalprobe im Browser und auf dem Server dokumentieren.

## Phasen 54–56 · Shooter

- [x] Phase 54 · SDK, Bewegung, Waffen, Treffer, Trainingsziele und Vergleichstests.
- [x] Phase 55 · Native Serveranbindung, Eingabeabgleich, Lag-Kompensation und Wiederverbindung.
- [x] Phase 56 · Statische Kollisionspuffer, Messungen, Docker und isolierter Build.

## Phase 57 · Shooter

- [x] M261 · Gedrehte Trefferboxen für Kopf, Rumpf, Arme und Beine.
- [x] M262 · Streuung, Schrot, Magazin und Nachladen auf dem Server.
- [x] M263 · Gemessene Laufzeit, interpolierte Trefferprüfung und Kamerakorrektur.
- [x] M264 · Eingabeblöcke, Sequenzen und weitergegebene Felder prüfen.
- [x] M265 · Geschlossener Zugang für Duelle mit Passwort und Origin-Prüfung.
- [x] M266 · Verzögerungen, Auslassungen, alte Nachrichten und Wiederverbindung lokal testen.

## Phase 71

- [x] Live-Profiler mit Verlauf, CPU-Phasen, optionalen GPU-Zeiten und JSON-Export im Browser prüfen.
- [x] Wiederholbare Schwarm- und Fahrzeugmessung mit Vergleich und dokumentierter Referenz.

## Phase 72

- [x] Bestehenden Inspektor um ID-Suche, Bewegungs- und Kontaktpfeile und den Vergleich einer ausgewählten Entity erweitern.
- [x] Im Replay zu einem auffälligen Bild springen und den Zustand gegen die lineare Wiedergabe prüfen.

## Phase 73

- [x] Sieben Materialprofile, Forma-Vorrangregeln und explizite Belagwahl für die Teststrecke.
- [x] Traktion und Bremsen in Rust und Referenz abgleichen, Replay-Hashes und Rückprall prüfen.
- [x] Materialabhängige Schritte, Fahrgeräusche und Partikeleffekte im Playground.

## Phase 74

- [x] Vier Kontaktstellen auf ebenem und geneigtem Boden sowie an Belaggrenzen abfragen.
- [x] Federweg, Dämpfung und Radlasten für Bremsen, Beschleunigen und Kurvenfahrt modellieren.
- [x] Radkontakte im Playground darstellen und gemischte Beläge, Rampen und Replays prüfen.

## Phase 75

- [x] Anfahren, Abbremsen und Richtungswechsel der Spielfigur mit den Animationsübergängen abstimmen.
- [x] Bodenkontakt, Stufen, variable Sprunghöhe und eine bewegliche Plattform im Controller prüfen.
- [x] Fußplatzierung über inverse Kinematik an Gefälle und Stufen anpassen und mit Replays testen.

## Phase 76

- [x] Feste Referenzansichten für Bildzeiten, Draw Calls und Ressourcenverbrauch sowie Kamerafahrt im Stresstest.
- [x] Gemeinsame Three.js-Darstellung in ein eigenes Paket auslagern. Core und Runtime bleiben rendererfrei.
- [x] Playground anbinden und Szenenwechsel, Größenänderungen, Ressourcen und Replay-Hashes prüfen.

## Phase 77

- [x] Referenzläufe auf RTX 4060 Ti und getrennte Zeitmessungen für Schatten und Bloom.
- [x] Sonnenlicht und Schatten am Blickziel ausrichten und die Schattenmatrix bei kleinen Kamerabewegungen prüfen.
- [x] Nebel und Wetter mit Lichtprofilen abstimmen und Bloom ab Hoch abschaltbar anbieten.

## Phase 78

- [x] Visuelle Profile für Asphalt, Erde, Gras, Metall und weitere Beläge ergänzen. Forma-Pakete unverändert lassen.
- [x] Bei Regen Oberflächen schrittweise abdunkeln und Rauheit anpassen. Reflexionen nach Grafikprofil begrenzen.
- [x] Trockene und nasse Strecken bei Mittag und Abend vergleichen. Bildzeiten, Ressourcen und Replay-Hashes prüfen.

## Phase 79

- [x] Reifenspuren aus vorhandenen Radkontakten und geschätztem Schlupf ableiten. Bei Sprüngen und Teleports die Spur unterbrechen.
- [x] Gischt, Staub und Spuren je nach Belag und Nässe an den Rädern platzieren.
- [x] Speicher für Spuren begrenzen und bei Reset, Szenenwechsel und Replay-Sprüngen leeren. GPU-Kosten und Hashes auf Rampe und Mischbelag prüfen.

## Phase 80

- [x] Aus Radlast und Geschwindigkeit ein Rollgeräusch für Asphalt, Gras und Sand ableiten.
- [x] Schlupf und Nässe für Kurvenquietschen und Wasserrauschen nutzen. In der Luft ausblenden und Landungen akustisch absetzen.
- [x] Vorhandene 3D-Ton- und Mischprofile einbinden. Pegel, Übergänge, Pause, Replay-Sprünge und Freigabe der Audioknoten prüfen.

## Phase 81

- [x] Motorgeräusch aus Leerlauf, Last und Drehzahl aufbauen. Akustische Schätzungen vom Fahrmodell trennen.
- [x] Beschleunigen, Schalten, Ausrollen und Rückwärtsfahrt hörbar unterscheiden. Motorlautstärke separat regelbar machen.
- [x] Motor und Reifen zusammen prüfen. Fahrtests, Replay-Hashes und Hörprobe im Browser durchführen.

## Phase 82

- [x] Verfolgerkamera bei höherem Tempo sanft zurücknehmen und Sichtfeld moderat erweitern.
- [x] Blick in Kurven vorausführen und Landungen mit gedämpfter Kamerabewegung begleiten. Intensität regelbar und abschaltbar machen.
- [x] Kamerakollisionen, enge Passagen, Rückwärtsfahrt und Replay-Sprünge prüfen. Kamera mit unterschiedlichen Zeitschritten testen.

## Phase 83

- [x] Im Racing-Replay zwischen Verfolger, Motorhaube und festen Streckenkameras wechseln.
- [x] Geeignete Perspektiven nach Sichtlinie und Fahrzeugposition wählen. Mindestdauer pro Einstellung und manuelle Übernahme anbieten.
- [x] Kameraschnitte an Replay-Ticks binden. Bei Sprüngen den Blickwinkel wiederherstellen und unveränderte Simulations-Hashes prüfen.

## Phase 84

- [x] Sprünge und Drifts als Zeitbereiche erkennen und zusammengehörige Ereignisse bündeln.
- [x] Markierungen auf der Zeitleiste anzeigen und mit Vor- und Nachlauf anspringen.
- [x] Ausschnitte in Zeitlupe und als Schleife abspielen. Schnittfolge und Endzustand bei 60 und 120 Hz prüfen.

## Phase 85

- [x] Aus Highlights eine Schnittliste erstellen und überlappende Ausschnitte zusammenführen.
- [x] Auswahl, Reihenfolge und Tempo pro Clip bearbeiten und die Gesamtdauer anzeigen.
- [x] Die Liste als zusammenhängende Vorschau abspielen und separat zur Aufnahme speichern und laden. Zuordnung zum Replay prüfen.

## Phase 86 · Physik und Interaktion

- [x] Impulsparcours mit Rampe, drehbaren Kisten, Kugeln und Fahrzeug ergänzen.
- [x] Gezielte Stöße und radiale Impulse mit Richtung bzw. Reichweite anzeigen.
- [x] Masse, Drehung und Determinismus bei 60 und 120 Hz sowie Bedienung im Browser prüfen.

## Phase 87 · Stapel und Reibung

- [x] Stapel mit verschiedenen Massen und Reibwerten prüfen. Drift, Einsinken und Restbewegung messen. Aufwecken durch Stöße und Kollisionen testen.

## Phase 88 · Interaktionsparcours

- [x] Nachtrag zum Playground. Kisten nach versetztem Stoß zur Ruhe bringen, Front, Heck und Seiten der Karosserie prüfen und die Reifen am Brunnen in Kern Valley auf das Pflaster setzen.

- [x] Figur und Fahrzeug getrennt steuern und im selben Parcours Kisten verschiedener Massen bewegen.
- [x] Gehen, Sprint, mittige und seitliche Fahrzeugtreffer sowie Drehrichtung bei 60 und 120 Hz prüfen.

## Phase 89 · Zerstörbare Objekte

- [x] Eine Bruchschwelle pro Material festlegen und den Aufprallimpuls von Figur und Fahrzeug auswerten.
- [x] Beim Bruch den Ursprungskörper einmalig durch vordefinierte Fragmente ersetzen.
- [x] Masse und Impuls auf Bruchstücke verteilen und die Anzahl aktiver Fragmente begrenzen.
- [x] Im Parcours leichte und harte Treffer zeigen. Bruchereignisse und Fragmente bei Reset und wiederholten Läufen prüfen.

## Phase 90 · Physik unter Last

- [x] Physiklast bei vielen ruhenden und bewegten Körpern messen und Engpässe reduzieren.
- [x] Kistenwand, dichte Kontakte, vollständige Ruhe und Aufwecken im Playground testen.
- [x] Zeitmessungen, Szenen und Umgebung in `docs/benchmarks.md` festhalten.

## Phase 91 · KI-Wahrnehmung

- [x] Sichtfeld, Entfernung, statische und bewegliche Deckung für Figuren und Fahrzeuge prüfen.
- [x] Schritte, Fahrzeuge, Aufpralle und Brüche mit eigener Position und Reichweite hören.
- [x] Letzte Sichtung und letzte Geräuschquelle getrennt speichern und nach Ablauf vergessen.
- [x] Sichtfeld und Geräusche im Playground anzeigen und Deckung, Bruch, Reset sowie Szenenwechsel prüfen.

## Phase 92 · Taktische Entscheidungen und Gruppenverhalten

- [x] Drei Wachen auf eigenen Routen patrouillieren lassen und hörbare Ablenkungen untersuchen.
- [x] Sichtungen per Funk teilen, verfolgen, nach Sichtverlust suchen und zur Patrouille zurückkehren.
- [x] Schleichen, Zielstatus und Debug-Anzeige für Aufträge und Bewegungsziele integrieren.
- [x] Getrennte Sicht- und Funkinformationen, Abschluss ohne Entdeckung, Reset und wiederholbare Läufe prüfen.

## Phase 93 · Dynamische Navigation

- [x] Körper auf dem Patrouillenraster erfassen, Umwege und wieder freie Abkürzungen planen.
- [x] Anderen Wachen ausweichen, Stillstand erkennen und unerreichbare Ziele anzeigen.
- [x] Drei Durchgänge mit Kiste, Auto und Holzsperre bei 60 und 120 Hz und im Browser prüfen.

## Phase 94 · Terrain-Streaming

- [x] Geländedetails in kern-valley bei Bedarf laden, vor der Dekodierung prüfen und entfernte Detailgeometrie freigeben.
- [x] Basisgelände, Detailkarte, Speicheranzeige und LOD-Regler in beiden Valley-Ansichten einbauen.
- [x] Kamerasprünge, identische Eingaben, Szenenwechsel und fehlerhafte Dateien testen.

## Phase 95

- [x] Schnelle Quader gegen dünne statische Boxen prüfen, einschließlich seitlicher Streiftreffer.
- [x] Verbundkörper mit Schwerpunkt, Trägheitstensor und mehreren Auflagepunkten einbauen.
- [x] Materialregeln, Kontaktdaten und isolierten Prüfstand bei 60 und 120 Hz testen.

## Phase 96

- [x] Fünf Verbindungsarten mit lokalen Ankern und optionaler Bruchlast im Core umsetzen.
- [x] Zustände gebündelt auslesen und Seilbruch, Reset sowie Szenenwechsel im Playground prüfen.
- [x] Verhalten und Wiederholbarkeit bei 60 und 120 Hz testen.

## Phase 97

- [x] Mehrfachtreffer, Kugel- und Boxabfragen sowie Überlappungen mit Filtern im Rust-Core umsetzen.
- [x] Abfragen gebündelt ausführen und Treffer samt Normalen im Playground anzeigen.
- [x] Verbundkörper, Kanten, Ebenen, Trigger, unveränderten Simulationszustand und Szenenwechsel testen.

## Phase 98

- [x] Kamera mit räumlichen Abfragen vor Hindernissen abfangen und nach freier Sicht weich zurückführen.
- [x] Verfolgtes Objekt und Trigger ausnehmen, Kontakt und Kameraweg im Playground anzeigen.
- [x] Wechsel des Ziels, Kamerawackeln, Decke, Höhenfeld und bewegliches Hindernis prüfen.

## Phase 99

- [x] Kugelabfragen gegen Höhenfelder mit Kanten, Gefällen und Löchern ergänzen und in die Kamera integrieren.
- [x] Treffer auf Dreiecken, Kanten und Spitzen sowie Überlappungen und Durchgänge testen.
- [x] Kontakte und Normalen im Playground sichtbar machen.

## Phase 100

- [x] Core, WASM und Instanzdatenübernahme messen und optimieren.
- [x] GPU-Zeit, Szenenwechsel, Langzeitstabilität, Wiedergabe und Modulgrenzen prüfen.
- [x] Produktionsreife einschätzen und Phasen 101 bis 110 priorisieren.

## Phase 101

- [x] Kandidaten, Kontakte, Solver und Positionskorrektur messen. Rasterspitzen reduzieren und p95 bei Bewegung in drei Vergleichsläufen prüfen.
- [x] Kontaktfolgen, Ereignisse und Replays gegen Phase 100 prüfen.

## Phase 102

- [x] Wiederholte Lastvergleiche mit Hash-Prüfpunkten, Streuung und konfigurierbaren Warnschwellen automatisieren.

## Phase 103

- [x] WASM-Speicher, JS-Heap und Renderer-Ressourcen über viele Szenenwechsel erfassen und dauerhaftes Wachstum eingrenzen.
- [x] Renderressourcen beim Zurücksetzen der Sandbox freigeben und mit dem Browserprüflauf absichern.

## Phase 104

- [x] Große Instanzgruppen räumlich aufteilen, Sichtbarkeit und Detailstufen prüfen sowie GPU-Zeit und Bildqualität vergleichen.

## Phase 105

- [x] Die Zuordnung von Entities zu Instanzen aus der Sandbox lösen und bei Spawn, Entfernen, Bruch und Reset einschließlich Objektauswahl prüfen.

## Phase 106

- [x] Räumliche Abfragen mit vielen dynamischen Zielen messen. Trefferreihenfolge und Filter bei gleichzeitigen Abfragen, Bewegung und Entfernen prüfen.

## Phase 107

- [x] Schnelle Körper und rotierende Boxen gegen dünne Wände und Kanten prüfen. Grenzfälle als reproduzierbare Regressionstests sichern.

## Phase 108

- [x] Bei Replay-Abweichungen den ersten fehlerhaften Tick ermitteln, betroffene Entities und Komponenten mit Soll- und Istwerten ausgeben und durch gezielte Abweichungen testen.

## Phase 109

- [x] Getrennte Clients mit Verzögerung, Paketverlust und Wiederverbindung prüfen. Nach dem Aufholen den Zustand mit Server und Replay vergleichen und Abweichungen reproduzierbar melden.

## Phase 110

- [x] Freigabekriterien automatisieren, lokale Messungen mit Versionsstand und Umgebung zusammenführen und offene Risiken bewerten.
- [ ] Zielgerätematrix verbindlich festlegen und Messungen auf den vereinbarten Geräten und über echte Netzverbindungen ergänzen.

## Block 1 · Spiele aus Daten

- [x] Phase 111 · [Spieldefinition](docs/game-definition.md), Validierung, CLI, MCP, SDK und drei Beispiele im Playground.
- [x] Phase 112 · Gesundheit, Schaden, Heilung, Punkte, Ressource und Respawn.
- [x] Phase 113 · Betreten, Verlassen, Benutzung, Abhängigkeiten und Ergebnis im Replay prüfen.
- [x] Phase 114 · Sammelobjekte, Schalter und physische Tür mit Ressourcenverbrauch.

## Block 2 · Gegner und Kampf

- [x] Phase 115 · Gegnerdefinitionen, Waffen und Prüfung in SDK, CLI und MCP.
- [x] Phase 116 · Patrouillen um Hindernisse und Neuberechnung bei geöffneten Türen.
- [x] Phase 117 · Sichtkontakt, Verfolgung, Suche und Rückkehr im Rust-Core.
- [x] Phase 118 · [Kampf und Zielfreigabe](docs/combat.md) mit Replay und Browsertest.

## Block 3 · Vom Prompt zum spielbaren Game

- [x] Phase 119 · Plan für Spieler, Ziele, Schwierigkeit und Zeitlimit aus Text oder strukturierten Angaben erstellen.
- [x] Phase 120 · Spieldefinitionen aus einem gemeinsamen Plan generieren.
- [x] Phase 121 · Bot-Läufe und Replays bei 30, 60 und 120 Hz auswerten.
- [x] Phase 122 · [Begrenzte Korrekturen](docs/game-generation.md), erneute Prüfung, Bericht und revisionsgeschütztes Speichern.

## Block 8 · Spielgefühl

- [x] Phase 142 · Skelettreaktionen und Weltkoordinaten für die Fußstützen.
- [x] Phase 143 · Schulterkamera, Sichtfeld und Erschütterung.
- [x] Phase 144 · Rückstoß, Trefferpause, Funken und Schadensanzeige.
- [x] Phase 145 · Materialabhängige Schritte, räumliche Signale und Umgebungsgeräusche.
- [x] Phase 146 · Missionsanzeige mit Lebensbalken und Ausrüstung.
- [x] Phase 147 · Himmel, Licht, Nebel, Wetter und Farbstimmung.
- [x] Phase 148 · [Darstellungsprofile für Prompt, SDK und Replay](docs/darstellung.md).

## Block 7 · Fähigkeiten und Spielmodi

- [x] Phase 136 · Bewegung mit Ausdauer und Ausweichrolle sowie optionalem Doppelsprung.
- [x] Phase 137 · Nahkampf und Fernkampf mit Waffenwechsel und Nachladen.
- [x] Phase 138 · Wachen mit unterschiedlichen Reichweiten und Gruppenverfolgung.
- [x] Phase 139 · Verbrauchsgegenstände, temporärer Bonus und stärkerer Schlag.
- [x] Phase 140 · Fünf zusätzliche Spielmodi für Forma-Welten.
- [x] Phase 141 · [Prompt-Auswahl, Botläufe und Browserprüfungen](docs/spielprofile.md).

## Block 6 · Spielideen für Forma-Welten

- [x] Phase 131 · Spielauftrag lokal interpretieren und vorab anzeigen.
- [x] Phase 132 · Passende Welt und Marker bei Forma anfordern.
- [x] Phase 133 · Sammeln, Fliehen und Kämpfen mit alternativen oder gemeinsamen Siegbedingungen verbinden.
- [x] Phase 134 · Einführung, Zielhinweise und Ergebnis aus dem Auftrag ableiten.
- [x] Phase 135 · [Regeln nach Botläufen korrigieren und erneut testen](docs/forma-mission.md).

## Block 5 · Missionen in Forma-Welten

- [x] Phase 127 · Props über die exportierte ID bedienen, ausblenden und wiederherstellen.
- [x] Phase 128 · Wachen auf Forma-Gelände patrouillieren und kämpfen lassen.
- [x] Phase 129 · Schlüssel, Punkte und zwei Siegbedingungen für die Infiltration.
- [x] Phase 130 · [Beide Abschlüsse und Replays](docs/forma-mission.md) prüfen.

## Block 4 · Level aus Forma

- [x] Phase 123 · Lokal den bestehenden Forma-Worker für Welt und Props verwenden.
- [x] Phase 124 · Spielregeln an Zielgrößen, Start und Reihenfolge aus Forma binden.
- [x] Phase 125 · Geprüfte Pakete und Spielrunden in Playground, SDK, CLI und MCP integrieren.
- [x] Phase 126 · [Boden, Wege, Alternativen und Zeitreserve](docs/forma-mission.md) prüfen und Läufe als Replay sichern.

## Spätere Speicheranalyse

- [ ] Heap-Aufnahmen nach dem Aufwärmen und nach längeren Szenenwechselreihen vergleichen. Langsame Bilder mit Ressourcenaufbau und Speicherbereinigung abgleichen. Nachgewiesene Ursachen beheben und mit identischen Prüfständen nachmessen.

## Offen
- [ ] Fahrgefühl, Sprünge, Trefferfolgen und Bildzeiten auf echter Grafikhardware beurteilen. Multiplayer über getrennte Rechner mit realen Netzbedingungen prüfen.
- WebGL-Fehler 1282 mit Multisampling auf SwiftShader und auf echter Hardware vergleichen.
- Variable Eingabezeiten und die abweichende Bodenprüfung im Shooter untersuchen. Weitere Strecken, bewegliche Kletterkanten und Mehrspielerpartien außerhalb der lokalen Testumgebung bleiben offen. Der lokale Racing-Pilot ist separat verfügbar. Vor einer Ausweitung Fahrgefühl und Bildzeiten auf echter Hardware prüfen.
- Hardware-Test mit Controller und Hörprobe für die Mischprofile.
1. Fahrzeugneigung ist optional. Vor einer Spielintegration Rampenübergänge und Brücken in echten Strecken prüfen.
2. Flächenfreigaben für die beiden Karten ohne Navigationsboden mit den Weltverantwortlichen klären. Wasser bleibt eine Navigationsgrenze ohne feste Kollision.
3. Bildzeiten ergänzend auf einem Rechner mit Hardwarebeschleunigung messen.
