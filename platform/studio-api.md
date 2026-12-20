# Studio-Projekte und Guthaben

Die Rust-API führt beim Start Migration `0007_studio.sql` aus. Sie setzt die bisherigen Plattformmigrationen sowie die Better-Auth-Tabellen voraus. Die Sitzung bestimmt das Konto über den vorhandenen Player-Extractor. Für alle öffentlichen Aufrufe gelten `Authorization: Bearer <Spieler-JWT>` und bei Schreibzugriffen mit Body `Content-Type: application/json`. Die Studio-Routen akzeptieren bis zu 8 MiB je Anfrage einschließlich verkleinerter Chatbilder. Die übrigen Routen behalten ihr bisheriges Limit.

## Freigegebene Spiele

Migration `0011_studio_gallery.sql` ergänzt eine optionale Versionsnummer. `PUT /api/studio/projects/{id}/visibility` mit `{"baseVersion":3,"published":true}` gibt die gespeicherte Version 3 frei, wenn sie noch aktuell ist. Nur das eigene Konto kann die Freigabe erteilen oder mit `published:false` zurückziehen. Neue Versionen bleiben privat. Das Löschen des Projekts entfernt den Eintrag.

`GET /api/studio/games` liefert angemeldeten Spielern unter `games` die freigegebenen Titel, Versionen, Spielparameter und gegebenenfalls das Zeitlimit für Switchback. Nur bei eigenen Spielen enthält `mine` die Projekt-ID. Chat, Verlauf, Dateien und Spielstände bleiben privat. Studio legt über den regulären Erstellungsweg eine unabhängige Kopie an. Projektspezifische Forma-Pakete sind von der Freigabe ausgeschlossen.

## Welten per Prompt

Studio sendet für **create** und **update** die Eingabe in `project.forma.prompt`. Die Konto-API setzt die gespeicherte Basis und den Eigentümer ein. Forma verarbeitet derzeit feste Befehle, erzeugt den Entwurf und prüft Terrain, Straßen, freigegebene Modellrevisionen und 1 bis 12 Tore. Der Client erhält die spielbare Definition mit Welt-ID `studio`. Die bisherigen Definitionen bleiben ladbar. Ungültige Befehle ergeben HTTP 400. Kopie, Sicherung und Paketabruf nutzen dieselben Abläufe wie Marea.

## Marea im Studio-Konto

Migration `0008_studio_islands.sql` speichert pro Weltrevision das editierbare Forma-Archiv mit Prüfsumme und die Dateien des Kern-Exports. Die API benötigt Node mit `node:sqlite`, ein installiertes Forma-Projekt und `FORMA_ROOT` als absoluten Pfad zu dessen Verzeichnis. Sie startet `node --import tsx tools/studio-account.ts` bei einer Neuanlage oder Änderung der Beleuchtung. Der Worker erhält nur die vom Server ausgewählten Daten über stdin. Ohne Worker-Konfiguration liefern solche Schreibvorgänge 503.

- Bei **create** setzt der Client `project.forma = "marea"` und lässt `definition` weg. Die API erzeugt die Definition mit den geprüften Revisionen.
- Bei **update** bleibt die geladene Definition erhalten. Lediglich 60 oder 90 Sekunden sind frei wählbar. Optional setzt `project.forma = true` die vier Hafenlaternen und `false` entfernt sie. Das Kommando wird vor dem Speichern entfernt. Es gelten weiterhin requestId und baseVersion.
- **island** nimmt `{id,hash}` entgegen. `GET /api/studio/projects/{id}/islands/{manifestHash}` liefert `{files}` mit Base64-Daten für das eigene Projekt. Die API liefert weder das Arbeitsarchiv noch Serverpfade. Kern prüft das Paket gegen die gespeicherte Definition.
- **restore** referenziert den ursprünglichen Export. Eine folgende Bearbeitung erhält eine neue Weltrevision. **duplicate** kopiert den gewählten Stand in einen unabhängigen Projektbereich. **delete** entfernt auch alle zugehörigen Inselarchive und Exporte.
- Die Datenbanktransaktion umfasst Projektversion, Auftragsbeleg und Weltpaket. Aktuell gelten 256 MiB je Konto für die serialisierten Inseldaten und 32 MiB je Worker-Ergebnis. Pro API-Prozess können zwei Worker gleichzeitig arbeiten, jeweils bis zu 30 Sekunden.

Der Test `npm run test:island:account` in Studio erstellt eine temporäre PostgreSQL-Instanz, prüft zwei Konten, startet Auth und API neu und spielt nach pg_dump und pg_restore mit einer neuen Datenbank weiter. Die Sicherung im Test wird verworfen. Für den Betrieb getrennte regelmäßige Sicherungen, Aufbewahrung und Wiederherstellung einrichten. Die Archive enthalten die bisherige Welthistorie. Bei größeren Welten sollte der Speicherbedarf pro Revision reduziert werden.

## REST und Bridge

Die Basis ist `/api/studio/projects`. IDs als einzelnes URL-Segment kodieren. Alle erfolgreichen Antworten haben Status 200.

| Aktion | Methode und Pfad relativ zur Basis | JSON-Body oder Query | Antwort |
| --- | --- | --- | --- |
| list | GET | – | `{projects: Project[]}` |
| create | POST | `{requestId,project}` | `{project}` |
| get | GET /:id | – | `{project}` |
| update | PUT /:id | `{requestId,baseVersion,project}` | `{project}` |
| delete | DELETE /:id | `?baseVersion=3&requestId=<UUID>` | `{ok:true}` |
| duplicate | POST /:id/duplicate | `{requestId,baseVersion,newId}` | `{project}` |
| versions | GET /:id/versions | – | `{versions: Version[]}` |
| restore | POST /:id/restore | `{requestId,baseVersion,version}` | `{project}` |
| Einzelversion | GET /:id/versions/:version | – | `{version: Version}` |
| Privatdatei | GET /:id/versions/:version/files/:file | – | Binärdatei als Download, Cache deaktiviert |

`GET /api/me` enthält `studioApi:1` und das verfügbare Guthaben in `credits`. Die Landing-Bridge übermittelt `studioApi:1` auf oberster Ebene von `hoprift.profile`. Sie übersetzt `{type:"hoprift.studio.request",requestId,action,payload}` in die ersten acht REST-Operationen. Das Payload enthält die Pfad-ID und die jeweiligen Felder ohne requestId. Die Antwort lautet `{type:"hoprift.studio.response",requestId,status,data}` mit REST-JSON oder null. JWT und interne Schlüssel bleiben außerhalb des Studio-Frames.

### Spielerzahl

Vor dem ersten Prompt wählt Studio auf Projektebene `playerMode` mit dem Wert `singleplayer` oder `multiplayer`. Das Feld ist unabhängig von `mode` und vom Chatmodus. POST verlangt die Auswahl. PUT übernimmt bei fehlendem Feld die gespeicherte Wahl. Ungültige Werte, null und Moduswechsel ergeben HTTP 400. Bei bestehenden Versionen ohne Feld liefert die API `singleplayer` aus, auch bei erneutem Abruf eines Auftrags, Restore und Kopie. Alte Snapshots bleiben unverändert.

Für Solo setzt die API `maxPlayers` auf 1. Bei Multiplayer entfernt sie die vom Client angegebene Kapazität. Für Studio gibt es derzeit nur eine lokale Vorschau. Die Projektwahl registriert weder einen Spielserver noch einen gemeinsamen Raum. Projekt-IDs und Manifestangaben erteilen keine Spielberechtigungen.

`GET /api/me` liefert für Katalogspiele `playerMode` und `maxPlayers`. Gemeinsame Starts, Raumfreigaben, Beitritte und die WebSocket-Warteschlange benötigen eine serverseitig freigegebene Runtime. Apex unterstützt sechs, Riptide vier Personen. Der lokale Castaway-Server unterstützt bis zu sechs bei konfiguriertem Schlüssel und lokaler Spieladresse. Ohne Raumfreigabe gilt Solo. Die API prüft beim Beitritt erneut die aktuelle Party unter Datenbanksperre, auch bei älteren Einladungen und geteilten Links. Freunde, Chat und Gruppen ohne Spiel bleiben verfügbar.

Beispiel für ein neues Projekt

```json
{
  "requestId": "898e72fe-7955-4c9f-b0ba-127e57324c70",
  "project": {
    "id": "alt-42", "title": "Meine Runde", "mode": "collect", "playerMode": "singleplayer",
    "difficulty": "Normal", "theme": "Ocean",
    "updated": 1797638400000, "runs": 0, "best": 0
  }
}
```

- Project entspricht dem serialisierten Studio-Modell. Zulässig sind collect/dodge, Easy/Normal/Hard und Sunset/Ocean/Forest. Optional sind chat mit Einträgen `{prompt,reply,images?}`, threads mit `{id,turns}`, definition und manifest. Bilder sind data:image-Strings. PUT ersetzt das Projekt vollständig. Die ID muss mit dem Pfad übereinstimmen. IDs sind nicht leer, höchstens 512 UTF-8-Bytes lang und enthalten keine Pfadtrenner oder Steuerzeichen. Einzelne Punktsegmente sind ausgeschlossen.
- Die API setzt version ab 1 und entfernt das lokale Feld versions. Die Historie liefert absteigend `{version,saved,project}` mit Serverzeit in Unix-Millisekunden. Eine alte lokale Historie wird beim Import nicht rekonstruiert.
- Ohne definition gilt die geprüfte klassische Spielkonfiguration. Für Switchback akzeptiert die API exakt das freigegebene Objekt aus `Studio/player/definition.ts` für markerRound, Schema 1, Switchback Revision 0, die beiden festgelegten Hashes, leere Assetliste, start, gate1 bis gate3 und 60 oder 90 Sekunden. Neue Welten und Assetrevisionen erfordern eine gemeinsame Erweiterung der Freigabeliste. Die API lädt keine Client-URLs.
- Die API setzt `manifest.player` auf die Vertragsversion `markerRound-v1` oder `legacy-v1`, `manifest.kern` auf `0.21.0` und `manifest.sdk` auf `1.2.0`. Diese Player-Kennungen bezeichnen die beiden Konfigurationsformate. Studio hat bislang keine separate Player-Paketversion. Bei einem Versionswechsel müssen die Pins zusammen mit der Freigabeliste aktualisiert werden.
- `manifest.artifacts` enthält eine Liste verschiedener privater Datei-IDs, standardmäßig leer. Ein vertrauenswürdiger Produzent muss unveränderliche Dateien vorab in studio_files unter der jeweiligen Konto-ID ablegen. Es gibt keinen öffentlichen Upload. Ein Download prüft Projekt, Version, Referenz und Dateibesitzer. Duplikate können dieselben Dateien nutzen. Das Löschen entfernt alle Projektsnapshots, lässt die ID gesperrt und erhält unabhängige Dateien und Quittungen. Eine Bereinigung unreferenzierter Dateien obliegt dem Produzenten.
- baseVersion muss unter Kontosperre der aktuellen Version entsprechen. Restore übernimmt die gespeicherte Konfiguration samt Pins in eine neue Version und behält chat, threads, runs, best, save, saves und progress des aktuellen Projekts. Duplikate beginnen mit Version 1 und leerem Verlauf ohne Spielstände. Die Tabelle game_data bleibt unberührt.
- Pro logischer Änderung eine UUID als requestId wählen. Ein Retry mit denselben Daten liefert das ursprüngliche Ergebnis auch nach weiteren Änderungen. Nach Löschung des Ergebnisses folgt 404. Ein wiederholtes DELETE bleibt erfolgreich. Geänderte Nutzdaten mit derselben UUID ergeben 409.

### Fehler

Fachfehler liefern einen leeren Body. Bei Parserfehlern kann Axum Klartext liefern. Clients werten den Status aus und setzen data bei fehlendem JSON auf null.

| HTTP | Bedeutung |
| --- | --- |
| 400 | Ungültige Eingabe, ID, Definition oder Query |
| 401 | Fehlende oder ungültige Sitzung bzw. interner Schlüssel |
| 404 | Fehlende, gelöschte oder fremde Ressource |
| 409 | Veraltete Basis, belegte Ziel-ID, abweichender Retry oder Buchungskonflikt |
| 413 / 415 / 422 | Body zu groß, falscher Medientyp oder falsche JSON-Struktur |
| 500 / 503 | Datenbankfehler oder Auth-Dienst nicht erreichbar |

Bei veralteter Basis den aktuellen Stand laden und die Änderung mit neuer UUID abgleichen.

## Interne Reservierungen

Nur vertrauenswürdige Backend-Dienste senden `POST /internal/billing/reservations` mit `Authorization: Bearer <BILLING_KEY>`. Diesen Schlüssel niemals an Studio, Landing oder Browser ausliefern. Die Schnittstelle definiert weder Tarife noch eine Job-API.

| action | Beispiel-Body | state bei Erfolg |
| --- | --- | --- |
| reserve | `{"action":"reserve","player":"a","job":"job-42","amount":10,"expiresAt":1893456000000}` | held |
| settle | `{"action":"settle","player":"a","job":"job-42","amount":6}` | settled |
| release | `{"action":"release","player":"a","job":"job-42"}` | released |

Antwort jeweils `{state,credits}`. job ist global eindeutig und maximal 120 Bytes lang. amount ist eine positive Ganzzahl, expiresAt ein zukünftiger Unix-Zeitpunkt in Millisekunden. Für einen kostenlosen Abschluss release verwenden. Eine Teilabrechnung gibt den Rest frei. Der Ledger erhält genau ein Ereignis `job:<job>`. Dieser Präfix ist für direkte Buchungen gesperrt.

Aktive Reservierungen mindern das verfügbare Guthaben auch bei direkten Abbuchungen. Nach Ablauf zählt eine Reservierung sofort nicht mehr, auch wenn der gespeicherte Status bis zur expliziten Freigabe held bleibt. Es ist kein Aufräumprozess nötig. Ein später Abschluss nach Ablauf oder Freigabe ergibt 409. Identische Abschlussmeldungen sind idempotent. Abweichende Beträge, Überziehung und erneute Nutzung abgeschlossener Job-IDs ergeben 409.

## Lokaler Integrationstest

Nach Installation der Plattformabhängigkeiten im Verzeichnis `platform/api` ausführen

```powershell
cargo build
node studio-test.mjs
```

Der Test startet ein eigenes PostgreSQL unter target, einen lokalen JWKS-Dienst und die API mit zufälligen Ports und Testschlüsseln. Er verwendet die Windows-Binaries aus der Plattforminstallation oder das über PG_BIN konfigurierte Verzeichnis mit initdb und pg_ctl. Die Datenbank enthält ausschließlich Testkonten. Der Test prüft echte HTTP-Aufrufe, Migrationen, Besitzrechte, Konflikte, Retries, Restore, Dateien und konkurrierende Buchungen. Der Worker-Ausfall wird durch Zurücksetzen des Ablaufzeitpunkts in der Testdatenbank simuliert.

### Optionaler Browsertest

`node studio-test.mjs --browser` nutzt zusätzlich die vorhandenen Builds aus den Geschwisterprojekten `hoprift/dist`, `Studio/dist` und `Studio/dist-player` sowie das dort installierte playwright-core mit Edge oder BRAVE_PATH. Alle Browseranfragen werden lokal abgefangen. Nur der Token-Endpunkt wird durch Test-Auth ersetzt. Die echte Bridge leitet die Anfragen des Studio-Clients an die lokale Rust-API weiter. Der Test legt Switchback an, ändert die Rundendauer von 60 auf 90 Sekunden, stellt Version 1 wieder her und prüft nach dem Neuladen die Vorschau sowie die drei serverseitigen Versionen. Es werden keine Nachbarprojekte gebaut oder verändert.
