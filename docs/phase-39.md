# Phase 39 · Übergabe zur schrittweisen Umstellung

**Empfehlung für Phase 40** – Zuerst eine einzelne lokale Zeitfahrt auf Alpine mit dem Coupé erproben. Kern kann dafür nach ausdrücklicher Freigabe den Fahrzeugzustand liefern. Bis dahin stammen alle Entscheidungen aus Racing und Shooter.

## Was parallel läuft

| Bereich | Vergleich | Grenze |
|---|---|---|
| Racing im Browser | Eingaben, Fahrzeug, Streckeneffekte, KI-Positionen vor dem Kontakt und Serverimpulse | Die KI wird weiterhin von Racing gesteuert. Gegenstände und Sondermodi sind nicht freigegeben. |
| Racing im lokalen Netz | Drei Fahrer, verschiedene Fahrzeugparameter, eine Runde, Kontakte und Zieleinlauf | Automatisierte Testclients und lokaler Originalserver |
| Shooter im Browser | Bewegung, Kanten, Sprint, Rutschen, Zielzoom und leises Gehen | Bei variablen Bildzeiten treffen Eingaben nicht immer im selben Tick ein. |
| Shooter im lokalen Netz | Beide Clients bewegen sich seitwärts, wechseln Waffen und verfolgen die Kopftrefferflächen der animierten Figur. Ein Worker wertet die Dreiecke und Schussstrahlen aus. Ein weiterer simuliert die Bewegung. | Kontrollierte freie Schussbahn über 34 m. Die Originalmodule bestimmen die tatsächlich gesendeten Treffer. Keine Prüfung menschlichen Zielverhaltens. |

Der Parallelbetrieb deckt diese Abläufe in der lokalen Testumgebung ab. In den veröffentlichten Spielen ist kein Beobachter installiert. Die Testserver lesen die Spielmodule und ändern den ausgelieferten Code nur im Arbeitsspeicher. Es gibt keinen Rückkanal von den Kern-Ergebnissen in die Spielzustände.

## Reproduzieren

Unter Windows in `examples/web-demo` mit benachbarten Projekten, Edge, Playwright und lokalem Cargo-Cache ausführen.

```powershell
npm run test:migration
npm run test:phase39
```

Die Prüfung startet mit einem unvollständigen Bericht in `.engine/review39.json`, prüft die SDK-Prüfsumme und beendet zuerst Racing, danach Shooter. Nur ein erfolgreicher Prozess mit `complete: true` belegt einen vollständigen Lauf. `cutover` bleibt immer falsch. Ein Skriptfehler, eine falsche Reihenfolge oder fehlende Ergebnisse verhindern den Abschluss. Die Werte einzelner Läufe stehen in [Benchmarks](benchmarks.md).

Die Beobachtung lässt sich über `npm run shadow:racing` und `npm run shadow:shooter` mit der ausgegebenen lokalen Adresse und `?kern=1` wiederholen. Ohne Parameter bleibt sie aus. `kernProbe.stop()` beendet den Worker und verwirft ausstehende Nachrichten. Ein Neustart mitten in der Partie ist ein Funktionstest. Er stellt keinen vollständigen internen Spielstand wieder her.

## Kriterien für den ersten Pilotversuch

1. Eingaben an einen gemeinsamen Takt von 120 Hz binden und nur die Anzeige interpolieren. Zuerst Zeitfahrt, kein Online-Rennen. Die bisherige Logik während des Versuchs synchron weiterrechnen.
2. Vor dem Start gleiche Strecke, Fahrzeugparameter, Anfangszustand und Paketprüfsumme verifizieren. Bei einem Fehler in der bisherigen Simulation bleiben.
3. Die lokale Prüfung markiert über 1 cm Abweichung im interaktiven Lauf zur Untersuchung. Das ist ein vorläufiger Diagnosewert. Für die kontrollierten Läufe bleiben 1 mm maßgeblich. Eine abweichende Rundenwertung oder ein falscher Treffer sperrt die jeweilige Funktion.
4. Vor einer echten Übernahme einen Ausfall nach dem Start testen. Den letzten bestätigten Zustand der bisherigen Logik verwenden. Keine Eingabe zweimal anwenden und keine Servermeldung doppelt senden. Bisher ist nur das Abschalten des Beobachters geprüft.
5. Mit menschlichen Fahrern auf einem hardwarebeschleunigten Rechner Fahrgefühl und Bildzeiten messen. Shooter separat beurteilen, insbesondere Deckungskanten, Ziele in Bewegung und Bodenkontakt.

Für die erste Änderung an einem Spiel ist eine ausdrückliche Freigabe erforderlich. Die aktuelle Projektgrenze erlaubt nur Änderungen in Kern.
