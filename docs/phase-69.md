# Phase 69 · Multiplayer mit Kern 0.21.0

## Eingaben und Wiedergabe

- Racing priorisiert Richtungswechsel, Gas- und Bremswechsel, Handbremse und Nitro ab 14 ms Abstand. Veränderte analoge Werte werden spätestens bei der nächsten Abfrage nach 32 ms fällig. Unveränderte Zustände werden nach 100 ms erneuert. Die serverseitige Gültigkeit bleibt bei 300 ms. Aktionen dürfen sofort gesendet werden. Nur erfolgreiche Übertragungen verschieben den Zeitgeber. Ein Neustart und eine Wiederverbindung setzen ihn zurück.
- Die Rennfahrzeuge behalten den vollen Interpolationspuffer. Die zusätzliche Glättung reagiert bei gleichmäßiger Zustellung schneller. Bei größeren Schwankungen und ausbleibenden Daten sinkt die Reaktionsgeschwindigkeit auf das bisherige Niveau.
- Im Shooter lösen Änderungen an Bewegungsachsen und Tasten einen frühen Versand aus, sobald der Eingabestapel mindestens 16 ms Spielzeit umfasst. Bei Rückstau bleibt die Änderung bis zum erfolgreichen Versand vorgemerkt. Der Server prüft weiterhin alle einzelnen Schritte, Reihenfolge und Zeitbudget.
- Der gemeinsame Wiedergabezeitgeber ignoriert ungültige und rückläufige Beobachtungen. Der Shooter spart bei stabiler Verbindung bis zu 4 ms Puffer. Schwankungen nehmen diesen Vorsprung automatisch zurück.

## Kompatibilität

Der Shooter-Server sendet in seiner Pong-Antwort zusätzlich zu `controls: 1` die Zusage `packedInputs: true`. Erst wenn beides vorliegt, verwendet der Client `p2`. Nach einer Wiederverbindung beginnt die Aushandlung erneut. Alte Clients können weiter `p1` oder JSON verwenden. Ein neuer Client verwendet bei alten Servern weiterhin deren Format. Racing behält das bisherige Protokoll.

Bei `p2` unterscheidet sich nur die Liste der Bewegungsschritte. Ein vollständiger Schritt enthält Zeitdelta, Blickrichtung, Zielwert und einen ganzzahligen Code von 0 bis 143 für zwei dreistufige Achsen und vier Tasten. Eine einzelne Zahl erneuert das Zeitdelta des vorherigen Schritts im selben Paket. Keine Referenz überschreitet die Paketgrenze. Ungültige Codes, fehlende Vorgänger und mehr als 24 Schritte werden verworfen. Die Rekonstruktion erfolgt vor der bestehenden Autoritätsprüfung.

## Prüfung

- Kern mit `node tools/network69.mjs` neben Racing testen. Die Referenz für das Sendeintervall und die Glättung ist im Messskript enthalten.
- Racing mit `npm test`, `npm run test:party` und `npm run test:browser` prüfen.
- Shooter mit `npm test` und `cargo test --locked --manifest-path backend/Cargo.toml` prüfen. Für den Zwei-Client-Test `check-party.mjs` gegen lokalen Vite- und Rust-Server starten. Das Skript rekonstruiert aus den tatsächlich gesendeten Schritten die Vergleichsgröße von `p1`.
- Die Browserprüfungen decken lokale Wiederverbindungen, Rückspiel und Hostwechsel ab. Sie ersetzen keinen Test über das öffentliche Netz. [Messwerte](benchmarks.md)
