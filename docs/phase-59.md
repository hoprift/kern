# Kern gemeinsam aktualisieren

Racing und Shooter verwenden ab Phase 59 dasselbe lokale npm-Archiv mit ABI 1. Racing lädt dessen WASM im Browser und auf dem Node-Server. Der Shooter kompiliert zwei Rust-Module aus demselben Paket für den nativen Server. Beide Spiele bleiben ohne Kern-Checkout baubar.

## Ablauf

Im Kern-Stamm arbeiten. Die vertrauenswürdigen Checkouts müssen als `../racing` und `../shooter` vorliegen. Vor dem ersten Update die Abhängigkeiten in beiden Spielen und in `examples/web-demo` mit `npm ci` installieren. Node ab 24, Rust mit WASM-Ziel, wasm-pack, tar, Git und Chromium werden benötigt. Bei Bedarf `KERN_BROWSER` setzen.

1. Bei geänderten SDK-Inhalten `KERN_VERSION` in `packages/engine-runtime/src/sdk.ts` erhöhen. Bestehende Versionen mit anderer Prüfsumme werden abgelehnt.
2. `npm run kern:status` zeigt die beiden Pins, das zuletzt geprüfte Paket und die vorherigen lokalen Versionen.
3. `npm run kern:update` benötigt saubere Spiel-Repos. Der Befehl baut das Paket, prüft es in Node und im Browser und aktualisiert beide Spiele. Für einen reinen Paketbau mit Tests genügt `npm run kern:release`.
4. Die geänderten Dateien und die neuen Archive in beiden Repos prüfen und gemeinsam mit dem jeweiligen Spiel committen. Die Befehle führen weder Git-Push noch Deployment aus. Bestehende Hosting-Automatik kann nach einem separaten Push starten.
5. Mit `npm run kern:check` die installierten Versionen erneut prüfen. `npm test` im Kern-Stamm prüft den Update-Ablauf in zwei temporären Projekten.

## Prüfungen und Rückkehr

- SHA-512 im Lockfile und SHA-256 im SDK-Manifest prüfen die Pakete. Die bisherigen Versionen und ABI 1 bleiben explizite Voraussetzungen für die jeweilige Integration.
- Racing erzeugt sein Render-Archiv neu. Nach dem Build prüfen Fahr- und Servertests auch die Übereinstimmung des ausgelieferten WASM mit dem Server. Der Shooter gleicht die nativen Quellen und Cargo-Versionen ab. Die Spielbalance bleibt unverändert. Build, Forma-Prüfung, Node- und Rust-Tests folgen.
- Bei einem abgefangenen Fehler stellt der Befehl die betroffenen Dateien und npm-Installationen wieder her. Generierte Builds in `dist` und lokale HTML-Exporte bei Bedarf neu bauen. Ein harter Prozessabbruch ist kein automatischer Rollback. Dann beide Git-Diffs kontrollieren und die Sperre `.engine/kern-update.lock` erst nach Ende des Prozesses entfernen.
- Nach dem Commit erlaubt `npm run kern:rollback` bei sauberen Repos die Rückkehr zum letzten lokal gesicherten Stand beider Spiele. Änderungen an den gesicherten Dateien blockieren die Rückkehr. Die Tests laufen erneut. Bei Erfolg die Rückkehr als neue Änderung committen. Die Sicherung `.engine/previous-kern.json` ist lokal und einstufig. Auf anderen Rechnern steht die Git-Historie zur Verfügung.

## MCP

`kern_status` liefert die Revision. Für `kern_update` die Felder `expectedRevision` und `action` mit `update` oder `rollback` übergeben. Standard ist die Vorschau. Ein tatsächlicher Lauf verlangt `dryRun: false` und einen mit `KERN_ALLOW_GAME_UPDATES=1` gestarteten Server. Nur für vertrauenswürdige Nachbarprojekte aktivieren, da deren lokale Skripte ausgeführt werden. Für Updates übernimmt MCP das bereits mit `npm run kern:release` geprüfte Archiv. Es werden keine freien Pfade entgegengenommen.
