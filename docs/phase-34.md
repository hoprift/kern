# Phase 34 · Rennen, Hindernisse und Mehrspielerbetrieb

**Kern bleibt ein lokaler Beobachter.** Die Originalspiele liefern die Referenz. Tests lesen die installierten Nachbarprojekte und schreiben weder Spielergebnisse noch Netzwerkdaten zurück. Der [Start der beiden Testserver](phase-32.md) bleibt gleich. SDK 0.9.0 muss lokal geprüft sein.

## Ablauf

In `examples/web-demo` nacheinander `npm run build`, `npm run test:migration` und `npm run test:phase34` ausführen. Der letzte Befehl startet die fünf folgenden Prüfungen einschließlich lokaler Browserläufe. Ausgabe und [Messwerte](benchmarks.md) unterscheiden zwischen Abweichungen der Vorhersage und Änderungen am Original.

### M171 und M172 · Racing

`tools/races34.mjs` fährt mit dem Originalmodul drei Runden auf Neon Coast, Glacier Pass und Red Mesa. Die Steuerung folgt der Streckenmitte und den Bremsempfehlungen des Spiels. Nur der Originalfahrer entscheidet über Eingaben. Kern erhält dieselben Eingaben, fragt die Strecke an seiner eigenen Position ab und wird nie auf die Referenzposition zurückgesetzt. Die aufgezeichneten Originalwerte für Fortschritt, Spur, Geschwindigkeit und Höhe müssen in den Läufen mit und ohne Beobachter exakt übereinstimmen.

Die [erweiterte Schnittstelle](sdk.md) verarbeitet manuelles Nitro, Rampenflug mit Landung und einzelne frische Kontaktimpulse. Die Tests vergleichen Seitenkontakt und Auffahren mit `partyImpact`. Sie geben beiden Seiten denselben Impuls vor. Eine eigene Erkennung von Fahrzeugpaaren, Botrennen und Kettenkollisionen sind damit nicht geprüft. Die drei Rennen sind Sololäufe. Nitro und Rampen laufen auch im lokalen Worker. Die Kontaktfälle werden separat im Prüfprogramm ausgelöst.

Die langen Rennen zeigen große Rückstände. Kern bildet unter anderem Bremsassistent, automatische Belohnungen, Hindernisse und die Rückkehr aus einem Drift nur teilweise ab. Die Ursache des ersten Unterschieds muss für jede Strecke einzeln eingegrenzt werden. Ein erfolgreicher Testlauf bestätigt den ungestörten Originalablauf und die numerische Stabilität. Er bedeutet keine Freigabe zur Übernahme.

### M173 und M174 · Shooter

Die Browserprüfung ergänzt auf Momiji und Frostwerk jeweils drei Varianten einer vorhandenen Deckung im Arbeitsspeicher. Eine geteilte Kiste bleibt erklimmbar, eine niedrige Decke und eine frei schwebende Kante verhindern das Hochziehen. Beim Sprung nutzt das lokale Bewegungsprofil in reinen Boxwelten einen Zylinder mit flacher Unterseite. Der normale Kapselcontroller bleibt verfügbar.

`tools/shots34.mjs` vergleicht das originale `createSight.trace` mit zwei getrennten Rust-Raycasts für Deckung und Ziele sowie einer Sichtprüfung vom Auge. Ein freies Ziel, eine Wand, eine verdeckte Schulterperspektive und Rundumstrahlen in beiden Karten prüfen Trefferklasse, Blockierung und Auftreffpunkt. Die Körper- und Kopfboxen sind Testgeometrie. Animierte Avatare, Dreiecke dekorativer Objekte, Schaden und Online-Schüsse sind nicht abgedeckt.

### M175 · Netzwerksimulation

`tools/latency34.mjs` erzeugt lokale Kern-Partien mit vier Plätzen, 120 Hz und 20 Zustandsmeldungen pro Sekunde. Die originalen Module für entfernte Spieler und Kern erhalten dieselben Positionen. Für Racing werden Welt-X und negatives Welt-Z als Spur und Fortschritt im Test verwendet. Die angegebene Umlaufzeit parametrisiert die Verzögerung vom Server zum Beobachter. Es gibt keine öffentliche Verbindung. Ausgelassene Meldungen werden über den Eingabeverlauf in der nächsten Zustellung aufgeholt. Zwei Läufe je Profil müssen identische Ergebnisse liefern und der bestätigte Endzustand muss zum Server passen.

Bei einem Respawn konnte die alte Position noch im Anzeigepuffer liegen. `spectate(now, true)` überspringt für den betroffenen Spieler Positionssprünge über fünf Meter. Die Option wird nur im lokalen Charaktervergleich aktiviert. Eine schnelle Bewegung über dieselbe Entfernung kann ebenfalls als Sprung gelten.

### M176 · Dauerlauf und Aufwand

`tools/endurance34.mjs` vergleicht wiederholt Sprint, Richtungswechsel, Rutschen und Sprung in beiden Karten. Die Racing-Dauerläufe sind die drei vollständigen Rennen. Gemessen werden Simulationszeit und Größe des linearen WASM-Speichers. Zusätzliche Browserprüfungen kontrollieren das Abschalten und den Ausfall des Workers. Sämtliche Messergebnisse bleiben lokal.
