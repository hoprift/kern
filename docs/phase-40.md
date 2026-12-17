# Phase 40 · Racing mit aktiver Kern-Fahrphysik

[Phase 41](phase-41.md) erweitert den Piloten auf weitere Strecken, Fahrzeuge und KI-Gegner.

[Lokale Zeitfahrt öffnen](http://127.0.0.1:5340/?pilot=1&track=alpine). „Spielen“ und „Klassisch“ wählen. Vorgesehen sind Alpine, Coupé, eine Runde und keine Gegner. Bei gespeicherter Fahrzeugwahl gegebenenfalls das Coupé in der Garage auswählen. Die Schaltfläche unten links zeigt an, wer die Fahrt berechnet.

## Umfang

Nur der eigene Pilotserver von Kern ergänzt die ausgelieferte Racing-Seite im Speicher. Die Quelldateien von Racing und Shooter bleiben unverändert. Ohne den Parameter `pilot=1`, im Mehrspielerbetrieb, im Actionmodus, mit Gegnern oder außerhalb der Testkombination bleibt die ursprüngliche Fahrphysik aktiv.

Kern liefert pro bestätigtem Schritt Distanz, Spurposition, Geschwindigkeit, seitliche Geschwindigkeit, Gierwinkel und -rate, Lenkwert, Schlupf und Höhe. Das Spiel liefert die Eingaben, Streckenabfragen, Nitro- und Turbovorräte einschließlich eingesammelter Ringe. Es verarbeitet Rundenzeiten, Punkte, Ton und Effekte einmal. Beide Berechnungen laufen synchron im Hauptthread bei 120 Hz. Nur die Darstellung interpoliert zwischen den letzten Zuständen.

## Zurück zu Racing

- Während der Fahrt auf „Kern aktiv · Zu Racing wechseln“ klicken. Die bisherige Logik hat den aktuellen Schritt bereits berechnet. Kern rechnet im Hintergrund weiter. Über „Racing aktiv · Zu Kern wechseln“ kann man während derselben Fahrt zurückwechseln, solange die Prüfung erfolgreich bleibt. Der feste Takt bleibt für diese Runde bestehen.
- Bei ungültigen Werten, einer Ausnahme, abweichendem Gang oder Flugstatus, über 1 mm Positionsfehler oder über 0,001 Differenz eines ausgegebenen Einzelwerts bleibt der Originalzustand desselben Schritts erhalten. Bei einer Abweichung zeigt die Schaltfläche Messgröße und Streckenposition. Danach bleibt Racing bis zum Neustart aktiv. Die Zielüberfahrt muss im gleichen Schritt und die Rundenzeit innerhalb einer Mikrosekunde übereinstimmen.
- Fehler beim SDK-Start oder bei der Paketprüfung lassen Racing aktiv. Den Pilotserver stoppen oder die Seite ohne Pilotparameter öffnen, um wieder den ursprünglichen Zeitablauf zu verwenden.

## Start und Prüfung

Aus `examples/web-demo` mit vorhandenem, geprüftem SDK und den lokalen Nachbarprojekten ausführen. Für ein neues SDK zuerst die Paketprüfung aus Phase 31 wiederholen.

```powershell
npm run test:phase40
npm run pilot:racing
```

Der Browserlauf testet die originale Oberfläche, den manuellen Wechsel in beide Richtungen, einen Neustart, einen Laufzeitfehler und ein fehlendes SDK. Die vollständigen Runden und vier Fehlerfälle laufen automatisiert in Node. Der aktive Pilot benutzt das lokale Release-Paket. [Messwerte](benchmarks.md) und `kernPilot.status()` in der Browserkonsole helfen bei der Auswertung.

Offen bleiben menschliches Fahrgefühl und Bildzeiten auf echter Grafikhardware. Vor der Erweiterung auf weitere Kombinationen insbesondere Kurven, Landungen, Drift, den Blitzstart und den Wechsel während eines Manövers beurteilen. Keine Freigabe für eine produktive Umstellung.
