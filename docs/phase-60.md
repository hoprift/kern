# Phase 60 · Multiplayer mit Kern 0.13.0

- **Messung.** Beide Spiele zählen je Verbindung gesendete und empfangene Nutzdaten in Bytes und glätten die Ping-Anzeige. Die lokalen Messwerte und die Grenzen der Tests stehen in [benchmarks.md](benchmarks.md).
- **Übertragung.** Nach der Bestätigung `controls: 1` im Pong sendet Racing Steuerwerte als `i1` und der Shooter Bewegungsdaten als `p1`. Bis dahin bleibt das bisherige Objektformat aktiv. Jede Nachricht ist einzeln lesbar. Die Server erweitern Arrays vor der bisherigen Prüfung. Schüsse, Beitritt und Spielereignisse behalten ihr Format. Die Server entscheiden weiterhin über Treffer, Bewegung und Ergebnisse.
- **Korrekturen.** Kleine Abweichungen werden abhängig von ihrer Größe geglättet. Große Positionssprünge bleiben unmittelbar sichtbar. Die Simulation übernimmt den bestätigten Stand direkt und verarbeitet offene Eingaben erneut.
- **Wiedergabe.** Nach sechs Stützwerten reagiert die Wiedergabeuhr auf schwankende Ankunftszeiten. Grundverzögerung 50 ms für Racing und 55 ms für den Shooter. Bei gleichmäßiger Zustellung sinkt der Zuschlag wieder.
- **Wiederverbindung.** Der erste Versuch erfolgt nach 153 bis 207 ms. Weitere Versuche werden zeitlich gestreut. Beide Spiele verwerfen alte Bewegungsdaten. Racing sendet bei mehr als 2.048 wartenden Bytes keine weiteren Steuerstände und bestätigt eine Aktion lokal erst nach dem Senden.
- **Tests.** Die Netzprofile, das alte und neue Nachrichtenformat, die Eingabeprüfung und der Neustart nach einem Abbruch sind automatisiert geprüft. Die Browserläufe umfassten ein Rennen mit Wiedereinstieg sowie ein Duell mit Wiederverbindung, Rückspiel, Kartenwechsel und Hostwechsel.
- **Integration.** Der zentrale Update-Prozess hat das Paket für beide Spiele erzeugt und geprüft. Beide neuen Spielclients importieren Funktionen aus 0.13.0. Für eine Rückkehr zu Phase 59 müssen auch die Clientänderungen zurückgenommen werden. Die letzten gemeinsamen Stände sind Racing a9c893b und Shooter fac2d46. Ein reiner SDK-Rollback auf 0.12.1 reicht hier nicht aus.

Tests über getrennte Internetanschlüsse gehören weiterhin zur manuellen Abnahme.
