# Phase 47 · Direkte Integration in Racing

## Lokal starten

In Racing mit Node ab Version 24 und npm zunächst `npm ci` und `npm run build` ausführen. Die Versionsbindung liegt in `package.json`, `package-lock.json`, `vendor/kern-runtime-0.11.0.tgz` und `kern.js`. Die Git-Repositories bleiben getrennt. Das Spiel benötigt zur Laufzeit und beim Build keinen Checkout von Kern, Shooter oder Forma.

| Befehl in Racing | Zweck |
|---|---|
| `npm run party:closed` | [Spiel](http://127.0.0.1:5347/) und [Dashboard](http://127.0.0.1:5347/test) mit Anmeldung. Passwort in `.local/zugang.txt` und Ergebnisse in `.local/results.sqlite` |
| `npm run party` | Normaler lokaler Spielserver auf 5345. Ergebnisse in `.local/racing.sqlite` |
| `npm run dev` | Vite auf 5173. Für Party zusätzlich den normalen Spielserver starten |
| `npm run build` | Web-Build in dist, Offline-Version Apex-Rush.html mit eingebetteter WASM-Datei und Vorschauen |

Die bisherige Testinstanz auf Port 5346 hat eigene Zugangsdaten und Daten. Ein bestehender Prozess behält seinen geladenen Build. Keine Datenübernahme und kein Deployment.

## Umfang

- **M249** · Das lokale npm-Archiv enthält SDK 0.11.0 mit ABI 1. npm prüft dessen Integrität beim Installieren. Bedingte Modulimporte laden dieselbe WASM-Datei über das Dateisystem in Node und als Vite-Asset im Browser.
- **M250** · Die Rennmodule importieren Kern direkt. Der Controller führt feste Schritte mit 120 Hz aus. Die JavaScript-Module übergeben Streckendaten, Eingaben und Zustände an Rust, verbinden die Spielfunktionen und übernehmen Darstellung, Audio und lokale Speicherung.
- **M251** · Der Node-Server von Racing startet je Rennen einen eigenen Worker. Er wertet Eingaben, Kontakte und Zieleinläufe aus. Die bisherige Party-Funktion einschließlich Tickets, Wiederverbindung, geschlossener Räume, Dashboard und SQLite ist im Spielprojekt verfügbar.
- **M252** · Die alte Party-Implementierung unter backend und die Laufzeitkopien aus dem Kern-Piloten wurden entfernt. Die Daten für Items sowie die Prüfdateien für Strecken und Item-Reihen befinden sich im Racing-Projektstamm. Der Kern-Build für den Testbetrieb verwendet dieselben Racing-Quellen ohne nachträgliche Änderungen an der Spiellogik.
- **M253** · Eine frische Kopie der Racing-Dateien ohne Nachbarprojekte bestand die Offline-Installation, den vollständigen Build und den Sechs-Fahrer-Test auf drei Strecken. Für die Offline-Installation war ein gefüllter npm-Cache vorhanden.
- **M254** · In Racing nach dem Build `npm test`, `npm run test:forma`, `npm run test:party` und `npm run test:browser` ausführen. Die letzten beiden Befehle brauchen für die lokalen Tests OpenSSL und Edge oder einen Chromium-Pfad in KERN_BROWSER. Die Browserprüfung nutzt eigene Playwright-Abhängigkeiten.

## Vergleich und Grenzen

`node tools/parity47.mjs PFAD_ZUM_PHASE_46_PAKET` vergleicht die direkte Serverintegration mit einem erhaltenen lokalen Build der Phase 46. Der Vergleich lädt die frühere Simulation in einem eigenen Modul, verwendet dieselben Eingaben und prüft die für das Netz serialisierten Zustände alle sechs Ticks sowie am Rennende. [Messwerte und Prüfumfang](benchmarks.md).

Die Host-Anwendung und der alte Party-Server sprechen verschiedene Protokolle. Eine spätere Veröffentlichung muss Client und Server gemeinsam berücksichtigen. Externe Netzbedingungen und menschliche Teilnehmer waren kein Bestandteil dieses lokalen Tests. Vite weist auf die Größe des gemeinsamen JavaScript-Bundles hin. Die Offline-Ausgabe benötigt ein einzelnes eingebettetes Skript.
