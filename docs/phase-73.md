# Phase 73 · Materialprofile

Im [Playground](http://127.0.0.1:5173/?scene=racing) unter **Teststrecke → Belag** wählen. Die Änderung startet die Szene neu. Standard lässt die bisherige Strecke unverändert. Der Belag ist während Aufnahme und Replay gesperrt. Die Physik-Sandbox bietet zusätzlich einen Falltest mit drei gleich großen Kugeln aus derselben Höhe.

## Abstimmung

Die Werte in `packages/engine-runtime/src/materials.ts` sind Spielparameter. Sie stammen aus keiner physikalischen Messreihe. Die Reibung skaliert Seitenführung, Antrieb und Bremsen. Für Längskräfte liegt die Obergrenze beim normalen Fahrzeugwert. Rollwiderstand wirkt zusätzlich als Verzögerung mit dem Faktor 9,81 m/s². Der Rückprallwert gilt für dynamische Körper im Falltest.

| Profil | Reibung | Rollwiderstand | Rückprall |
|---|---:|---:|---:|
| Asphalt | 1,00 | 0,015 | 0,18 |
| Nasser Asphalt | 0,62 | 0,018 | 0,16 |
| Eis | 0,10 | 0,004 | 0,12 |
| Sand | 0,55 | 0,160 | 0,03 |
| Gras | 0,65 | 0,070 | 0,07 |
| Metall | 0,78 | 0,012 | 0,55 |
| Holz | 0,85 | 0,030 | 0,28 |

## Forma und Replays

Bei Karten mit Profil wie **kern-valley** verwendet der Playground Aufbau 5. Der Adapter ergänzt fehlende Werte einzeln. Explizite Werte einschließlich 0 haben Vorrang. Gleichnamige Slots werden direkt erkannt. Zusätzlich verwendet Kern für `steel_dark` Metall, für `parquet` Holz und für `dry_grass` Gras. Unbekannte IDs behalten die bisherigen Vorgaben. Die originalen Forma-Pakete bleiben unverändert.

Der Boden unter der Fahrzeugmitte bestimmt das Fahrverhalten. Für die Spielfigur in Valley beeinflusst der Boden Schritte und Landung. Der Playground passt Tonhöhe, Staub, Spritzwasser und Funken an. Beim Aufprall dient der Untergrund als Näherung für die Klangwahl. Das getroffene Hindernis kann aus einem anderen Material bestehen. Regen in den Anzeigeoptionen bleibt ein visueller und akustischer Effekt. Nasser Asphalt als physikalischer Belag ist ausdrücklich wählbar.

Für `GameSession.load` aktiviert `material: 'forma'` die Profile einer entsprechend ausgestatteten Welt. Bei Racing akzeptiert die Option eine einzelne Profil-ID wie `'ice'`. Ohne Option bleibt der bisherige Szenenaufbau erhalten. Replays speichern die Belag-ID oder die Weltkennung einschließlich Manifest-Hash. Alte Valley-Aufnahmen ohne Hash verwenden weiter das ursprüngliche Paket. Bei eigenen früheren Paketen mit expliziter Reibung unter 1 können Antrieb und Bremse vom früheren Modell abweichen.

## Prüfung

Die Rust-Tests prüfen die Reihenfolge der Bremswege. Die Node-Tests vergleichen alle sieben Beläge mit der TypeScript-Referenz und prüfen Endhash, Materialpriorität und Rückprall. Bei laufendem Entwicklungsserver führt `node tools/materials73-browser.mjs` die Browserprüfung aus. Wie bei Phase 72 stammt Playwright aus der benachbarten Shooter-Installation.
