# Phase 25 · Entscheidung zur Spielintegration

Stand 17.12.2026. [Messwerte und Reproduktion](benchmarks.md#phase-25--17122026). Beide Browser-Spiele behalten ihre Darstellung, Regeln und bestehenden Server. Alle Experimente laufen in Kern.

## Racing zuerst

Der Vergleich zeigt, dass feste 120 Hz bei identischen Befehlen mit dem vorhandenen Fahrmodell ausreichen, um die beobachtete Streuung zu beseitigen. Das lässt sich unabhängig von einer Rust-Portierung umsetzen. 120 Hz betreffen hier die lokale Simulation. Die Serverrate bleibt offen.

- In Phase 26 zunächst Eingaben an Tickgrenzen erfassen und das bestehende `driving.js` mit `chassis.js` im Vergleich parallel ausführen. Die Darstellung aus `main.js` interpoliert zwischen Zuständen. Die bisherige Schleife bleibt per Schalter verfügbar.
- Streckenkoordinaten, Abzweigungen, Driftbonus, Windschatten, Sprünge, Items und Bots erhalten. Der planare Standardwagen von Kern bildet diese Kombination nicht ab. Auch der Forma-Assetimport ersetzt die Streckengeometrie aus `route.js` nicht.
- Vor einer Freigabe mit identischen Eingaben bei 30, 60 und 144 FPS Fahrspur, Bremsweg, Driftbonus, Rundenzeiten und Zieleinlauf prüfen. Zusätzlich mit echten Zeitspitzen und menschlicher Eingabe testen. Der isolierte Versuch deckt nur den Fahrer ab.

## Shooter

`main.js` übergibt die Zeit pro Bild an `movement.js`, das intern mit Teilschritten arbeitet. Die Grundgeschwindigkeiten passen nach Anpassung gut. Die größte Abweichung tritt beim Richtungswechsel zwischen Hindernissen auf. Der Versuch mit reduzierter Seiteneingabe erklärt nur einen Teil davon.

- In Phase 27 zuerst Beschleunigung längs und quer, diagonale Normierung und Gleiten an Ecken getrennt vergleichen. Die erste abweichende Berührung pro Tick protokollieren. Sprungintegration, Rutschen, Hochziehen, leises Gehen und Zielen benötigen eigene Tests.
- Der Shooter verwendet die Boxen aus `forma-map.js` für Bewegung und Sicht. Beide müssen dieselben Deckungskanten verwenden. Die zwölf Kartenläufe testen nur Bewegung. Der Frostwerk-Lift und visuelle Effekte waren nicht Teil der Prüfung.
- Als vorgeschlagene Freigabekriterien gelten gleiche Seite eines Hindernisses, gleiche erreichbare Plattformen und höchstens 5 cm Endabweichung bei den Kartenläufen. Der diagonale Versuch verfehlt das aktuell deutlich.

## Multiplayer und Aufwand

Beide Projekte besitzen eigene Rust-Backends. Racing sendet streckenbezogene Zustände mit zehn Werten an den Server. Der Shooter meldet Posen und Treffer, der Server entscheidet über Schaden, Punkte und Runden. Kern übernimmt diese Protokolle nicht automatisch. In Phase 28 zunächst Spielregeln und Nachrichten erhalten, dann Eingaben und Zustandskorrekturen parallel prüfen. Serverseitige Trefferprüfung benötigt zusätzlich zeitlich passende Positionen und Sichtabfragen. Phase 29 umfasst Lasttests, reale Browser-Bildzeiten und die Rückfallprobe.

Grobe Planung für eine Person bei weiterverwendeten Spielregeln und Servern, ohne vollständige Rust-Portierung oder Veröffentlichung. Die Spannen sind Schätzungen.

| Arbeit | Arbeitstage |
|---|---:|
| Gemeinsame SDK-Anbindung und Umschaltung | 1–2 |
| Racing mit bestehendem Fahrmodell | 3–6 |
| Shooter mit Bewegungsabgleich | 5–9 |
| Netzwerkanbindung an bestehende Server | 3–5 |
| Vergleich, Spieltests und Rückfallprüfung | 3–5 |
| Gesamt | 15–27 |

Ein Umbau auf vollständig serverseitig simulierte Partien mit Trefferhistorie ist separat zu planen. Für keine der beiden Anwendungen ist ein FPS-Gewinn nachgewiesen.
