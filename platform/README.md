# Hoprift einrichten und spielen

Diese Anleitung gilt für den lokalen Betrieb mit den angepassten Spielprojekten. Die öffentlich gehosteten Versionen laufen unabhängig davon weiter.

## 1. Projektordner prüfen

Die Repositories liegen nebeneinander. Verwende die zusammengehörigen Änderungen aus allen Projekten. Die Spiele bringen ihre Kern-Version und die bereits exportierten Forma-Inhalte mit.

```text
Projects/
├── gameengine/     Hoprift, Konten, API, Datenbank und Startskript
├── hoprift/        Website und eingebettetes Social-Menü
├── racing/         Apex Rush mit Rust-Spielserver und Node-Gateway
├── shooter/        Riptide mit Rust-Spielserver
└── castaway/       Castaway mit Node-Partyserver
```

Unter Windows x64 brauchst du Node.js mit npm (getestet mit Node 25.8), eine aktuelle stabile Rust-Toolchain mit Cargo und die C++-Buildtools für Rust/MSVC. Prüfe in PowerShell mit `node -v`, `npm -v` und `cargo -V`. Für die erste Installation ist Internet nötig. PostgreSQL wird unter Windows x64 mitinstalliert.

## 2. Einmalig installieren

Auf dem bereits eingerichteten Rechner kannst du direkt zu Abschnitt 3 springen. Bei einer frischen Installation im Ordner `gameengine` ausführen.

```powershell
Set-Location "$HOME\OneDrive\Desktop\Projects\gameengine"
npm run hoprift:setup
```

Der Befehl installiert die festgelegten npm-Abhängigkeiten für die Plattform, die Webseite, Apex Rush und Riptide. Er baut die Spiele und den Rust-Duellserver. Er ersetzt dabei vorhandene `node_modules` der vier Pakete. Vorher laufende Entwicklungsserver beenden.

Für Castaway zusätzlich im Ordner `castaway` die Abhängigkeiten installieren und `npm run build` ausführen. Das Gateway benötigt `dist/index.html`, `server/main.ts` und das lokale Paket `tsx`. Fehlen die Spieldateien, starten die übrigen Spiele weiterhin.

## 3. Gemeinsam starten

```powershell
npm run hoprift
```

Das Terminal offen lassen. Sobald die API bereit ist und die gewünschten Spieladressen im Terminal stehen, [Hoprift öffnen](http://127.0.0.1:5189/). Der erste Start erzeugt Schlüssel, startet PostgreSQL, legt Tabellen an und kompiliert die Plattform-API. Du musst keine Schlüssel zwischen Ordnern kopieren. Für den lokalen Betrieb sind keine zusätzlichen Konten bei Hosting-Anbietern nötig.

| Adresse | Aufgabe |
| --- | --- |
| [127.0.0.1:5189](http://127.0.0.1:5189/) | Lobby, Registrierung und Profil |
| 127.0.0.1:5190 | Better Auth für Konten und Sitzungen |
| 127.0.0.1:5191 | Rust-API für Spiel- und Profildaten |
| 127.0.0.1:5192 | Geschützter Start von Apex Rush |
| 127.0.0.1:5193 | Geschützter Start von Riptide |
| 127.0.0.1:5195 | Geschützter Start von Castaway für bis zu sechs Spieler |
| 127.0.0.1:55439 | Lokales PostgreSQL |

Die Party-Server verwenden intern freie Loopback-Ports. Der gemeinsame Start verbindet sie automatisch mit den Spieladressen. Benutze durchgehend **127.0.0.1**. Ein Wechsel zu `localhost` ändert die Browser-Origin und kann die Anmeldung unterbrechen.

Für einen isolierten Probelauf in einem eigenen PowerShell-Fenster ohne gesetzte `DATABASE_URL` vor dem Start einen neuen leeren Ordner und einen freien PostgreSQL-Port wählen. Die Webports bleiben gleich.

```powershell
$env:HOPRIFT_STATE_DIR = ".engine/hoprift-castaway-test"
$env:HOPRIFT_PG_PORT = "55449"
node platform/dev.mjs
```

Die lokale Spieladresse kommt aus `CASTAWAY_ORIGIN`. Bei einer vorhandenen `local.json` ohne `CASTAWAY_KEY` teilen sich API und Gateway automatisch einen temporären Schlüssel für diesen Start.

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

Der [lokale Startcode](storage.js) übergibt Spielstand und Tab-Kennung an das Game SDK 1.6.0. Das SDK übernimmt Offline-Speicherung, Versionskonflikte und Synchronisierung. Die API prüft die Kontozuordnung der Änderungen. Für den Party-Status ist Migration 0006_party_join.sql erforderlich. Die API begrenzt den Anfragekörper auf 128 KiB. Die Plattform nutzt den Host-Client aus dem Hoprift SDK für Spielstände, Bestenlisten und Spielstarts.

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

## Vor einer öffentlichen Freigabe

Auf Render starten Auth und API als getrennte Web Services. Beide verwenden bei `RENDER=true` automatisch `0.0.0.0` und den von Render gesetzten `PORT` (Standard 10000). Als Health Check Path jeweils `/healthz` eintragen. Der Pfad bestätigt den HTTP-Start, überprüft aber keine abhängigen Dienste.

- Auth im Verzeichnis `platform` mit `npm ci` bauen und mit `node auth.ts` starten. `DATABASE_URL`, `BETTER_AUTH_SECRET` und `HOPRIFT_ORIGIN` setzen. Zuerst Auth starten, damit die Kontotabellen existieren.
- API im Verzeichnis `platform/api` mit `cargo build --release --locked` bauen und mit `./target/release/hoprift-api` starten. Dieselbe Datenbank und Lobby-Origin verwenden. `AUTH_INTERNAL_URL` auf die Basisadresse des Auth-Dienstes setzen, bei einem öffentlichen Dienst dessen HTTPS-Adresse. Die API ergänzt `/api/auth/jwks`. Für Spielstarts zusätzlich `APEX_ORIGIN` und `RIPTIDE_ORIGIN` setzen.

Der gemeinsame Start ist für den lokalen Rechner ausgelegt. Die bestehenden öffentlichen Spieladressen wurden nicht verändert. Für den Online-Betrieb braucht ihr einen produktiven Webserver für die gebaute Lobby, getrennte HTTPS-Adressen für Lobby und Spiele sowie einen Proxy mit WebSocket-Unterstützung. Die Adressen müssen zu `HOPRIFT_ORIGIN`, `APEX_ORIGIN` und `RIPTIDE_ORIGIN` passen. Nur die vorgesehenen öffentlichen Routen freigeben. PostgreSQL, `/internal/` und die Party-Server bleiben privat. Die bisherigen direkten Spielzugänge müssen dann ersetzt oder gesperrt werden.

Die automatische Hoprift-Warteschlange verteilt bisher Raum-IDs. Online-Partien starten über die Party-Funktion der Spiele. Bei längeren API-Ausfällen fehlt nach vier Übertragungsversuchen eine dauerhafte Warteschlange für Ergebnisse. Vor dem öffentlichen Betrieb außerdem Backups, vertrauenswürdige Proxy-IP-Weitergabe, E-Mail-Wiederherstellung und gegebenenfalls Zahlungsabwicklung einrichten.

## Toy Panic lokal

Für Toy Panic allein genügen die eingerichtete Plattform, die Website in `../hoprift` und das Spiel in `../agent-threejs-os/demo/toy-panic` mit installierten Abhängigkeiten. Im Ordner `gameengine` startet `node platform/dev.mjs toypanic` diese Komponenten ohne die anderen Spielserver. Im Browser über [Hoprift](http://127.0.0.1:5189) anmelden und Toy Panic auswählen.

Das Gateway auf Port 5196 löst das einmalige Startticket ein und liefert den kontogebundenen Spielstand. Der private Spielserver bindet einen freien lokalen Port und erhält nur die Bridge-Kennung. Der separate Entwicklungsserver auf Port 4321 ist unabhängig davon. Die Plattform verwaltet den Dienstschlüssel `TOYPANIC_KEY` lokal. Bereits vorhandene lokale Konfigurationen bleiben unverändert.

Der Integrationstest `node platform/toypanic-smoke.mjs` benötigt eine laufende lokale Plattform mit **isolierter Testdatenbank**. Er registriert vier lokale Testkonten, prüft Spielstand, Versionskonflikt und privaten Partybeitritt und spielt eine vollständige Runde. Die Registrierung ist auf drei Anmeldungen pro Minute begrenzt. Nach dem Test sind die Konten abgemeldet, die Testdaten verbleiben in der Testdatenbank.
