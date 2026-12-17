# Phase 35 · Abweichungen im Hintergrundvergleich

Kern bleibt lokal und optional. Die [Testserver](phase-32.md) beobachten die Bewegungen und schreiben keine Ergebnisse ins Spiel zurück. Weder normale Spielstarts noch Serverkonfigurationen wurden geändert. Für Rennvergleiche und Trefferprüfungen stehen die lokalen Spielprojekte als Datenquelle bereit.

## M177 bis M179 · Racing

Der Vergleich in `tools/races34.mjs` meldet die erste messbare Abweichung von Position oder Geschwindigkeit. Mit `TRACE=0` erscheinen außerdem die ersten Feldunterschiede oberhalb der numerischen Toleranz. Der Eingabegenerator fährt das Referenzauto. Kern erhält die gleichen Tasten, kennt nur seinen eigenen laufenden Zustand und verwendet die Streckengeometrie, Bremsempfehlungen, Material- und Hindernisdaten des Spiels. Die Rust-Simulation übernimmt keine Zwischenergebnisse des Referenzautos.

Die erste Abweichung kam auf Neon Coast und Red Mesa von Bremsfeldern und auf Glacier Pass von einem Hindernis. Nach deren Korrektur zeigten sich weitere Unterschiede an Randsteinen, beim Gegenlenken, bei der Kurvenausfahrt und auf der erhöhten Route. Auf Red Mesa löschte ein kürzerer Kurvenbonus außerdem die Wirkung des noch laufenden perfekten Drifts. Die Tests prüfen jetzt den maximalen Abstand über das gesamte Rennen sowie die ungerundete Streckendifferenz nach jeder Runde.

Das erweiterte Fahrmodell nutzt die [80 Einträge des SDK](sdk.md). Rust berechnet Bremslast, Driftbeginn und Rückkehr zur Haftung, Eis, Wandkontakt, Kuppen, Fluglage, Landung und Beschleunigungseffekte. Der Adapter ermittelt Streckenereignisse an Kerns berechneter Position. Er liest Hindernisse ohne den Spielzustand zu verändern.

`roadPairs` verarbeitet Fahrzeugpaare in stabiler Reihenfolge. Der Test `tools/contacts35.mjs` kombiniert drei Fahrzeuge, Höhenabstand, Überrundung, seitlichen Kontakt, wiederholte Überlappung und veraltete Meldungen. Die berechneten Impulse gehen ausschließlich an lokale Testfahrzeuge. Diese Prüfung ist getrennt von den Solorennen. Rennen mit echten Gegnern, zusätzliche Strecken und sämtliche Sondermodi sind weiterhin eigene Prüffälle.

## M180 · Shooter

`tools/animated35.mjs` liest die beiden Detailstufen von `createAvatar` und erzeugt Posen für Laufen, Rutschen, Springen, Zielen und Hochziehen. Pro Pose werden die sichtbaren Dreiecke und eine bewegliche Tür im Weltkoordinatensystem erfasst. Der gebündelte Rust-Test prüft die nächste Vorderseite und mögliche Deckung am Auge. Das originale `createSight.trace` liefert separat die Referenz. Verglichen werden freier Schuss, Körper, Kopf, Deckung, Blockierung am Auge und Auftreffpunkt. Der Test entscheidet weder Treffer noch Schaden in laufenden Partien. Die Tür prüft die Sicht, keine bewegliche Kletterplattform.

## M181 · Verzögerte Zustandsmeldungen

Eine ausdrücklich aktivierte `RemoteView` erhält ausschließlich bestätigte Positionen aus der Kern-Replik. Die bisherige Anzeige bleibt separat erhalten. Racing glättet entlang der Bewegungsrichtung und begrenzt die Vorhersage auf 130 ms. Der Shooter verwendet die Sendezeit mit geschätztem Zeitversatz und setzt die Anzeige bei Teleports oder langen Pausen zurück. Die Prüfung misst für dasselbe Paket den Abstand zur Anzeige des jeweiligen Spiels sowie zum aktuellen Serverstand. Die zweiten Werte zeigen die verbleibende Verzögerung.

## M182 · Wiederholung

In `examples/web-demo` nacheinander `npm run build`, `npm run test:migration` und `npm run test:phase35` ausführen. Die letzte Prüfung enthält die Rennen, Kontaktfälle, beide Schusstests, sechs wiederholte Netzprofile, zwei Langzeitläufe und die lokalen Browserprüfungen. Der gesonderte Playground-Test verwendet `node browser-test.mjs --forma-dev --trace-gl`. [Messwerte und Grenzen](benchmarks.md) gelten für die dokumentierten Eingaben. Eine Freigabe zur Übernahme der Steuerung ist damit nicht verbunden.
