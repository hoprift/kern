# Phase 45 · Racing für den Online-Testbetrieb

## M237 · Eigenständiges Paket

In `examples/web-demo` mit Node 25.8.1 getestet. Die Bauumgebung braucht die bisherige Toolchain und den benachbarten Racing-Checkout mit installierten Abhängigkeiten. `npm run build:racing` baut und prüft das SDK, bündelt die Racing-Module für Browser und Worker und gibt den neuen Ordner unter `.engine/racing-…` aus. Die SDK-Prüfsumme und die Binärdatei werden abgeglichen. Der Browser und der Worker verwenden dieselbe WASM-Datei. Ein laufender Server behält seinen bisherigen Ordner.

`npm run start:racing` wählt den letzten Build. Für einen unabhängigen Start den gesamten Paketordner inklusive node_modules übernehmen und darin `node online45.mjs` ausführen. Dafür werden nur Node mit integriertem SQLite und ein beschreibbarer Datenpfad benötigt. Der alte Entwicklungspilot auf Port 5340 ist separat.

## M238 · Konfiguration

Standard ist [Loopback](http://127.0.0.1:5345/?track=alpine). Im Browser über „Party“ einen Raum anlegen und den Link in einem zweiten Fenster öffnen. HTTPS und WSS verwenden dieselbe Adresse. Für eine andere Bindung vor dem Start konfigurieren.

| Variable | Verwendung |
|---|---|
| KERN_HOST | Bindeadresse, standardmäßig 127.0.0.1 |
| KERN_PORT | Port, standardmäßig 5345 |
| KERN_ORIGIN | Exakte Browser-Origin inklusive Schema und ggf. Port, ohne abschließenden Schrägstrich |
| KERN_CERT und KERN_KEY | Pfade zur PEM-Zertifikatskette und zum Schlüssel für direktes TLS |
| KERN_DB | Dauerhafter SQLite-Dateipfad außerhalb des Pakets. Bei lokaler Ausführung standardmäßig racing.sqlite im Arbeitsverzeichnis |
| KERN_ACCESS | Optionales gemeinsames Passwort für einen geschlossenen Test. Ohne Passwort kann jeder Besucher ein Ticket anfordern |

Außerhalb von localhost und 127.0.0.1 verlangt der Start HTTPS und einen expliziten Datenpfad. Schlüssel und Datenbank getrennt vom Webverzeichnis halten. Direkte TLS-Verbindungen sind vorgesehen. Die Limits verwenden die IP der Verbindung. Ein vorgeschalteter Proxy würde Clients zusammenfassen. Kein automatisches Vertrauen in weitergeleitete Header.

## M239 · Zugang und Fairness

Ein Ticket aus POST /party-ticket gilt einmalig für 15 Sekunden und ist an die IP gebunden. Der Browser überträgt es als WebSocket-Subprotokoll. Weder Authorization noch Sec-WebSocket-Protocol protokollieren. Der Server prüft Host und Origin. 60 Einheiten pro IP, eine pro Sekunde nachgefüllt. Ticket, Upgrade und Beitrittsversuch kosten 2, 1 und 2 Einheiten. Maximal 128 WebSockets und 16 Räume. Unangemeldete Verbindungen schließen nach zehn Sekunden. Lobby und Eingaben haben getrennte Limits je Verbindung. Leerlauf in der Lobby endet nach 20 Minuten.

Nur der Server bestimmt Bewegung, Treffer, Zieleinlauf und Wertung. Er verwirft veraltete oder ungültige Fahrbefehle und ignoriert vom Client vorgegebene Ergebnisse. Keine Erkennung von Bots oder Abwehr verteilter Überlastung. Das Passwort begrenzt den Multiplayer-Zugang, die statischen Dateien sind frei abrufbar.

## M240 · Verbindungsabbruch und Ergebnisse

Der Server reserviert einen Platz nach Verbindungsverlust für 20 Sekunden. Derselbe Tab versucht die Rückkehr mit einem privaten, bei erfolgreicher Wiederaufnahme erneuerten Schlüssel. Er übernimmt die letzte Eingabenummer und den aktuellen Rennzustand. Ein bewusstes Verlassen gibt den Platz sofort frei. Neuladen und Serverneustart verlieren die Sitzung.

SQLite speichert je abgeschlossenem Rennen eine Zeile in races mit eindeutiger ID, Zeitpunkt, Strecke, Runden, Modus und Ergebnisliste. Pro Fahrer bleiben die Sitzungs-ID, Platz, Zeit, Rennpunkte und Gesamtpunkte erhalten. Keine Namen, Zugangsdaten oder IP-Adressen. Kein dauerhaftes Benutzerkonto. Eine identische Renn-ID wird nur einmal gespeichert. Bei Schreibfehlern bleibt das Ergebnis im Raum sichtbar, der Server meldet den Fehler und sperrt neue Starts. Keine automatische Nachschreibung.

## M241 · Betrieb

GET /healthz liefert JSON mit Bereitschaft, Verbindungen, Räumen, aktiven Rennen, gespeicherten Ergebnissen, Wiederaufnahmen, abgewiesenen Upgrades bzw. Ticketlimits und ungültigen Eingaben. Die Zähler gelten seit Prozessstart. Bei Datenbankfehlern oder beim Herunterfahren kommt HTTP 503. Ereignisse erscheinen als JSON auf stdout.

SIGINT oder SIGTERM sperrt neue Tickets und Starts. Laufende Rennen haben bis zu 16 Minuten Zeit. Anschließend schließen Worker, Verbindungen und SQLite. Für einen Neustart den Prozess erst nach seinem Ende erneut starten. Für eine Rückkehr zum vorherigen Build dessen Paket mit derselben kompatiblen Datenbank starten. Vor Versionswechseln SQLite im gestoppten Zustand sichern. Eine einzelne Instanz verwaltet die Räume im Speicher.

## M242 · Freigabeprüfung

Nach dem Build in examples/web-demo `npm run test:phase45` ausführen. Die Tests verwenden lokales OpenSSL, Edge und die bestehende Playwright-Installation. Prüfungen umfassen HTTPS/WSS, Einmaltickets, falsche Zugangsdaten, Limits, Wiederaufnahme und Ablauf, SQLite nach erneutem Öffnen, unabhängige Räume, verzögerte und ausgelassene Eingaben, Rennabschluss, zwei Browser und kontrolliertes Beenden. Siehe [Messwerte](benchmarks.md).

Vor einem öffentlichen Test auf der vorgesehenen Hardware mit getrennten Rechnern und echten Internetverbindungen prüfen. Zertifikatswechsel, Backup und Wiederherstellung erproben, Aufbewahrung festlegen und die zulässige Raumzahl mit längerem Lasttest bestätigen. Keine Veröffentlichung in Phase 45.
