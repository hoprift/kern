# Hoprift einrichten und spielen

Diese Anleitung gilt für den lokalen Betrieb mit den beiden angepassten Spielprojekten. Die öffentlich gehosteten Versionen laufen unabhängig davon weiter.

## 1. Projektordner prüfen

Die drei Repositories liegen nebeneinander. Verwende die zusammengehörigen Änderungen aus allen vier Projekten. Die Spiele bringen ihre Kern-Version und die bereits exportierten Forma-Inhalte mit.

```text
Projects/
├── gameengine/     Hoprift, Konten, API, Datenbank und Startskript
├── hoprift/        Website und eingebettetes Social-Menü
├── racing/         Apex Rush mit Rust-Spielserver und Node-Gateway
└── shooter/        Riptide mit Rust-Spielserver
```

Unter Windows x64 brauchst du Node.js mit npm (getestet mit Node 25.8), eine aktuelle stabile Rust-Toolchain mit Cargo und die C++-Buildtools für Rust/MSVC. Prüfe in PowerShell mit `node -v`, `npm -v` und `cargo -V`. Für die erste Installation ist Internet nötig. PostgreSQL wird unter Windows x64 mitinstalliert.

## 2. Einmalig installieren

Auf dem bereits eingerichteten Rechner kannst du direkt zu Abschnitt 3 springen. Bei einer frischen Installation im Ordner `gameengine` ausführen.

```powershell
Set-Location "$HOME\OneDrive\Desktop\Projects\gameengine"
npm run hoprift:setup
```

Der Befehl installiert die festgelegten npm-Abhängigkeiten für die Plattform, die Webseite und beide Spiele. Er baut die Spiele und den Rust-Duellserver. Er ersetzt dabei vorhandene `node_modules` der vier Pakete. Vorher laufende Entwicklungsserver beenden.

## 3. Gemeinsam starten

```powershell
npm run hoprift
```

Das Terminal offen lassen. Sobald die API bereit ist und beide Spieladressen im Terminal stehen, [Hoprift öffnen](http://127.0.0.1:5189/). Der erste Start erzeugt Schlüssel, startet PostgreSQL, legt Tabellen an und kompiliert die Plattform-API. Du musst keine Schlüssel zwischen Ordnern kopieren. Für den lokalen Betrieb sind keine zusätzlichen Konten bei Hosting-Anbietern nötig.

| Adresse | Aufgabe |
| --- | --- |
| [127.0.0.1:5189](http://127.0.0.1:5189/) | Lobby, Registrierung und Profil |
| 127.0.0.1:5190 | Better Auth für Konten und Sitzungen |
| 127.0.0.1:5191 | Rust-API für Spiel- und Profildaten |
| 127.0.0.1:5192 | Geschützter Start von Apex Rush |
| 127.0.0.1:5193 | Geschützter Start von Riptide |
| 127.0.0.1:55439 | Lokales PostgreSQL |

Die beiden Party-Server verwenden intern freie Loopback-Ports. Der gemeinsame Start verbindet sie automatisch mit den Spieladressen. Benutze durchgehend **127.0.0.1**. Ein Wechsel zu `localhost` ändert die Browser-Origin und kann die Anmeldung unterbrechen.

## 4. Mit zwei Konten ausprobieren

1. Öffne die Lobby und wähle **Anmelden → Registrieren**. Gib Spielername, Test-E-Mail und ein Passwort mit mindestens zehn Zeichen ein.
2. Öffne **Browse Games** und starte ein Spiel. Die Auswahl von Karte und Modus bleibt im Spiel. Stelle beispielsweise die Garage oder das Waffenpaar ein. Lade den Tab neu und prüfe, ob die Einstellung erhalten bleibt.
3. Öffne die Lobby in einem privaten Browserfenster oder einem zweiten Browserprofil. Registriere ein zweites Konto. Zwei normale Tabs desselben Profils teilen sich den Login.
4. Starte dort dasselbe Spiel. Erstelle mit dem ersten Konto im Spiel eine Online-Party und tritt mit dem zweiten über den Raumcode bei. Beide Spieler müssen sich bereit melden. Der Gastgeber startet die Partie.
5. Beende ein Rennen oder ein komplettes Duell. Öffne anschließend in der Lobby **Spielername → Spiele → Spieltitel**. Hier stehen Partien, Siege, bestes Ergebnis, Erfolge und Rangliste. Zum Aktualisieren erneut auf **Spiele** klicken.
6. Melde dich ab. Ein erneuter Seitenaufruf oder Spielstandzugriff wird abgewiesen. Geöffnete Spielseiten und laufende WebSockets prüfen die Sitzung zusätzlich alle 15 Sekunden.

| Spiel | Im Konto gespeicherte Daten | Gewertetes Ergebnis |
| --- | --- | --- |
| Apex Rush | Garage, Designs, Optionen, Kurs, Runden, Gegner, Audio, Fahrername und klassische Solo-Bestzeiten | Punkte des einzelnen abgeschlossenen Online-Rennens. Platz eins zählt als Sieg. |
| Riptide | Waffenpaar, Einstellungen und Spielername | Gewonnene Runden des abgeschlossenen Online-Duells. Der Duellsieger erhält einen Sieg. |

Die Rangliste verwendet den höchsten einzelnen Punktwert je Konto und Spiel. Solo-Training, abgebrochene Partien und lokal aufgezeichnete Ghost-Fahrten erzeugen keine Online-Punkte. Ghost-Aufnahmen bleiben im Browser. Vorhandene lokale Einstellungen aus den eigenständigen Spielen werden nicht automatisch importiert. Ein Spielstand speichert persönliche Daten, keine laufende Simulation.

## 5. Stoppen, aktualisieren und testen

Strg+C beendet den gemeinsamen Start. Nach Änderungen an den Spielprojekten bei gestoppten Servern neu bauen und starten.

```powershell
npm run hoprift:games
npm run hoprift
```

Die lokale Datenbank läuft unabhängig weiter. Um sie ebenfalls zu stoppen, aus dem Ordner `gameengine` in PowerShell ausführen.

```powershell
& .\platform\node_modules\@embedded-postgres\windows-x64\native\bin\pg_ctl.exe -D .engine/hoprift/postgres -w stop
```

Der nächste gemeinsame Start verwendet die vorhandenen Daten. Unter `.engine/hoprift/` liegen der PostgreSQL-Cluster, das lokale Rennprotokoll und die Datei `local.json` mit privaten Schlüsseln. Diesen Ordner weder teilen noch in die Cloud synchronisieren. Nur Testdaten verwenden.

| Befehl im Ordner gameengine | Zweck |
| --- | --- |
| `npm run hoprift:build` | TypeScript prüfen, Lobby und Rust-API bauen |
| `npm run hoprift:test` | Bei laufendem Hoprift in einem zweiten Terminal API, WebSocket, Login, Spielstart, Speichern und Logout mit Edge testen |
| `npm run hoprift:matches` | Bei laufendem Hoprift mit zwei automatischen Spielern ein Rennen und ein Duell austragen und die Ergebnisse aus PostgreSQL über die API prüfen |

Die Integrationstests legen Testkonten und Ranglisteneinträge an. Nur mit der lokalen Entwicklungsdatenbank ausführen. Für einzelne Spieltests funktionieren `node platform/matches.mjs apex` und `node platform/matches.mjs riptide`.

## So greifen die Dienste ineinander

```mermaid
flowchart TD
    L[Lobby] -->|Login| A[Better Auth]
    A --> DB[(PostgreSQL)]
    L -->|JWT und Spiel-ID| R[Hoprift Rust-API]
    R --> DB
    R -->|Einmalticket| L
    L -->|POST im neuen Tab| G[Spielzugang]
    G -->|Ticket einlösen und Spielstand lesen| R
    G <-->|WebSocket| F[Apex Rush]
    G <-->|WebSocket| S[Riptide]
    F -->|Platzierung und Punkte| G
    S -->|Rundensiege und Gewinner| G
    G -->|Bestätigte Ergebnisse| R
```

[Better Auth](auth.ts) stellt kurzlebige JWTs aus. Die [Rust-API](api/src/main.rs) prüft Signatur und aktive Sitzung. Beim Start sendet die Lobby im Nachbarprojekt hoprift ein einmalig verwendbares Ticket per POST an den [Spielzugang](games.mjs). Das Ticket gilt 60 Sekunden. Der Browser erhält ein HttpOnly-Cookie für das jeweilige Spiel. Die Spielsitzung gilt höchstens zwei Stunden und endet spätestens mit dem Widerruf der Hoprift-Sitzung. Nach einem Neustart der Spielserver das Spiel über die Lobby neu öffnen.

Der [lokale Startcode](storage.js) übergibt Spielstand und Tab-Kennung an das Game SDK 1.1. Das SDK übernimmt Offline-Speicherung, Versionskonflikte und Synchronisierung. Die API prüft die Kontozuordnung der Änderungen. Für den Party-Status ist Migration 0006_party_join.sql erforderlich. Die API begrenzt den Anfragekörper auf 128 KiB. Der [optionale Kern-Client](../packages/engine-runtime/src/hoprift.ts) hält Netzwerkzugriffe aus der Simulation heraus.

Nur der jeweilige Spielserver liefert Ergebnisse. Der Zugang identifiziert das Konto beim Verbindungsaufbau und beim Wiederverbinden. Racing meldet abgeschlossene Rennen über einen internen Aufruf. Der Rust-Duellserver sendet seine Ergebnisse über die lokale Prozessleitung. Die API zählt jede Kombination aus Spiel, Partie und Konto höchstens einmal. Die Spielclients erhalten weder Datenbankzugang noch Dienstschlüssel.

## Optionale Konfiguration

- Für ein installiertes PostgreSQL vor dem Start `PG_BIN` auf dessen Binärordner setzen. Alternativ `DATABASE_URL` für eine eigene leere Entwicklungsdatenbank setzen. Die Migrationen laufen automatisch. Die Start- und Stoppbefehle der eingebauten Datenbank gelten dann nicht für einen externen Server.
- Für Google, GitHub und Discord jeweils Client-ID und Secret des Anbieters als Umgebungsvariablen setzen, etwa `GOOGLE_CLIENT_ID` und `GOOGLE_CLIENT_SECRET`. Für die anderen Anbieter entsprechend `GITHUB_` oder `DISCORD_`. Die Rücksprungadresse ist die Lobby-Adresse plus `/api/auth/callback/google`, `/api/auth/callback/github` oder `/api/auth/callback/discord`. Nur konfigurierte Anbieter erscheinen in der Oberfläche.
- Die lokalen Werte für `BETTER_AUTH_SECRET`, `APEX_KEY`, `RIPTIDE_KEY` und `BILLING_KEY` werden automatisch erzeugt. Produktionsschlüssel getrennt verwalten. Keine Schlüssel in Browsercode oder Git ablegen.

## Häufige Probleme

| Symptom | Abhilfe |
| --- | --- |
| Port belegt | Bereits laufendes Hoprift verwenden oder die frühere Instanz mit Strg+C beenden. |
| Spiel fehlt oder der Duellserver startet nicht | Ordnernamen prüfen. Nach der Erstinstallation `npm run hoprift:games` ausführen und Hoprift neu starten. |
| 401 oder abgelaufenes Ticket | Über die Lobby neu anmelden und das Spiel dort erneut starten. |
| PostgreSQL startet nicht | `.engine/hoprift/postgres.log` prüfen. Zum bestehenden Cluster gehört das Passwort aus der zugehörigen `local.json`. |
| Keine neuen Punkte | Partie vollständig online beenden, dann den Reiter **Spiele** erneut öffnen. Die separaten Entwicklungsserver und öffentlichen Altversionen übertragen keine Punkte. |

## Hoprift Ops lokal anbinden

Starte den privaten Ops-Dienst separat im Staging-Modus. Setze vor `npm run hoprift` die folgenden Variablen in der Prozessumgebung. Verwende für beide Dienste dieselben Werte pro Token, aber zwei verschiedene Token mit jeweils mindestens 32 Zeichen. Außerhalb von Loopback ist HTTPS Pflicht. Token gehören weder ins Spiel noch in `VITE_*`.

| Variablen | Lokales Ziel und Wirkung |
| --- | --- |
| `OPS_INGEST_URL`, `OPS_INGEST_TOKEN` | `http://127.0.0.1:5196/api/ops/ingest` für API und Spiel-Bridge |
| `OPS_POLICY_URL`, `OPS_POLICY_TOKEN` | `http://127.0.0.1:5196/api/ops/policy` für Berechtigungsprüfungen der API |
| `OPS_INSTANCE`, `OPS_REGION` | Eindeutige Instanzkennung und Region der Bridge, standardmäßig `local` und `Unspecified` |

Jedes URL-Token-Paar lässt sich unabhängig weglassen. Eine fehlerhafte Ingest-Konfiguration verhindert den API-Start. Bei konfigurierter Richtlinienprüfung führen eine unvollständige Konfiguration oder ein Dienstausfall zu HTTP 503 für betroffene API-Anfragen. Die API prüft Kontosperren, filtert den Katalog und prüft Spielzugriffe erneut. Die Einschränkung `creation` umfasst neue Projekte, Kopien und Updates mit `forma`. Bestehende Verbindungen werden erst bei erneuter Prüfung erfasst. Direkte Zugänge an der Bridge vorbei bleiben außerhalb dieser Kontrolle.

Die API führt beim Start [Migration 0010](api/migrations/0010_result_duration.sql) aus. Alte Ergebnisse behalten `NULL` für `duration_ms`. Apex liefert die individuelle Zielzeit, Riptide die Dauer des Duells. Mit aktivem Ingest sendet die API Spiele und Profile beim Start und alle 60 Sekunden. Die Bridge kombiniert alle zehn Sekunden frische Serverwerte mit Sitzungsdaten und optionalen FPS-Stichproben des SDK. Prüfe nach einem Online-Spiel die Instanz und das nächste Profilupdate in Ops. Fehlende Messungen bedeuten keinen Nullwert.

Angemeldete Nutzer können über `POST /api/reports` ein Spiel oder Profil melden. Sende `targetType` (`game` oder `player`), `targetId`, `reason` und `detail`. Die API ergänzt die Melder-ID und bestätigt erst nach Annahme durch Ops. Ohne erreichbares Ingest-Ziel antwortet sie mit HTTP 503. Pro Konto und API-Prozess sind fünf Versuche pro Minute möglich.

Studio-Speichervorgänge können gefilterte Prompts und Antworten enthalten. Die gemeldete lokale Bearbeitungszeit ergänzt die serverseitige Speicherdauer ohne Netzwerkzeit. Alle fünf Sekunden übermittelt die API Anfrageprotokolle und bei erfolgreicher Datenbankprobe auch Last, Latenz, Fehlerquote und Dauer von `SELECT 1`. Ein gültiger `traceparent` verknüpft die Anfrage mit dem aufrufenden Dienst. Bei Überlast oder Ausfall können Telemetriedaten verloren gehen. Für Werkzeugaufrufe gibt es eine [separate MCP-Konfiguration](../tools/mcp-telemetry.md).

## Vor einer öffentlichen Freigabe

Auf Render starten Auth und API als getrennte Web Services. Beide verwenden bei `RENDER=true` automatisch `0.0.0.0` und den von Render gesetzten `PORT` (Standard 10000). Als Health Check Path jeweils `/healthz` eintragen. Der Pfad bestätigt den HTTP-Start, überprüft aber keine abhängigen Dienste.

- Auth im Verzeichnis `platform` mit `npm ci` bauen und mit `node auth.ts` starten. `DATABASE_URL`, `BETTER_AUTH_SECRET` und `HOPRIFT_ORIGIN` setzen. Zuerst Auth starten, damit die Kontotabellen existieren.
- API im Verzeichnis `platform/api` mit `cargo build --release --locked` bauen und mit `./target/release/hoprift-api` starten. Dieselbe Datenbank und Lobby-Origin verwenden. `AUTH_INTERNAL_URL` auf die Basisadresse des Auth-Dienstes setzen, bei einem öffentlichen Dienst dessen HTTPS-Adresse. Die API ergänzt `/api/auth/jwks`. Für Spielstarts zusätzlich `APEX_ORIGIN` und `RIPTIDE_ORIGIN` setzen.

Der gemeinsame Start ist für den lokalen Rechner ausgelegt. Die bestehenden öffentlichen Spieladressen wurden nicht verändert. Für den Online-Betrieb braucht ihr einen produktiven Webserver für die gebaute Lobby, getrennte HTTPS-Adressen für Lobby und Spiele sowie einen Proxy mit WebSocket-Unterstützung. Die Adressen müssen zu `HOPRIFT_ORIGIN`, `APEX_ORIGIN` und `RIPTIDE_ORIGIN` passen. Nur die vorgesehenen öffentlichen Routen freigeben. PostgreSQL, `/internal/` und die Party-Server bleiben privat. Die bisherigen direkten Spielzugänge müssen dann ersetzt oder gesperrt werden.

Die automatische Hoprift-Warteschlange verteilt bisher Raum-IDs. Online-Partien starten über die Party-Funktion der Spiele. Bei längeren API-Ausfällen fehlt nach vier Übertragungsversuchen eine dauerhafte Warteschlange für Ergebnisse. Vor dem öffentlichen Betrieb außerdem Backups, vertrauenswürdige Proxy-IP-Weitergabe, E-Mail-Wiederherstellung und gegebenenfalls Zahlungsabwicklung einrichten.
