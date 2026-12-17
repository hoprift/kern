# Phase 41 · Klassische Rennen mit KI-Gegnern

Historischer Stand in Git unter `00f6fe1`. Ab [Phase 42](phase-42.md) entfällt der Rückwechsel.

[Rennen mit fünf Gegnern öffnen](http://127.0.0.1:5340/?pilot=1&track=coast2&opponents=medium). Im lokalen Piloten „Spielen“ und „Klassisch“ wählen. Bereits offene Tabs neu laden. Das Fahrzeug kommt aus der Garage. Für eine Zeitfahrt den Parameter `opponents` weglassen.

## Umfang

- Eine Runde offline bei 120 Hz, allein oder mit fünf Gegnern auf `easy`, `medium` oder `hard`.
- Strecken über `track` auswählen. Unterstützt sind `alpine`, `coast2`, `mesa`, `port`, `sakura`, `lava`, `hawaii`, `savanna`, `moon`, `vegas` und `rio`.
- Serienfahrzeuge der Garage sind `coupe`, `muscle`, `rally`, `roadster`, `pickup`, `hyper`, `safari` und `surf`.
- Online, Action, weitere Rundenzahlen und unbekannte Kombinationen bleiben bei Racing. Der lokale Server passt die geladenen Module nur im Speicher an.

## Fahrphysik und Rückwechsel

Kern berechnet die Spielerbewegung einschließlich Kontakten und Windschatten. Racing steuert die Gegner und behält die Wertung, Darstellung und Effekte. Der Pilot erfasst die Gegner unmittelbar vor der Kontaktauflösung. Er vergleicht ihre resultierenden Positionen und die Spielerbewegung mit der parallel laufenden Originalphysik. Die KI läuft pro Schritt einmal.

Unten links schaltet „Kern aktiv · Zu Racing wechseln“ auf die Originalphysik. „Racing aktiv · Zu Kern wechseln“ schaltet zurück. Bei einem Fehler, ungültigen Werten oder mehr als einem Millimeter Positionsabweichung bleibt Racing bis zum nächsten Rennstart aktiv. Der Pilot übernimmt dabei den bereits berechneten Originalzustand.

Bei einem Wandkontakt setzt der Verkehrsschritt den Windschatten zurück. Auf Red Mesa berücksichtigen beide Fahrmodelle die Haltelinie und verwenden dieselbe fortgeschriebene Spielzeit für die Schranke.

## Lokal prüfen

In `examples/web-demo` zuerst `npm run build` und `npm run test:migration` ausführen. Anschließend prüft `npm run test:phase41` alle Strecken und Fahrzeuge mit und ohne Gegner sowie Umschaltungen und Fehlerfälle. Die Browserläufe prüfen drei Starts mit Tastatureingabe und Wechsel in beide Richtungen. `npm run test:phase40` prüft zusätzlich die bisherige Zeitfahrt und den SDK-Ausfall. Mit `npm run pilot:racing` startet der lokale Server.

[Messwerte](benchmarks.md) · [Vorheriger Stand](phase-40.md)
