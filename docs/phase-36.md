# Phase 36 · Vergleich im Hintergrund

Die Spiele bleiben maßgeblich. Alle Testadapter liegen in Kern. Weder Fahrzeugzustand noch Treffer oder Punkte aus Kern werden an ein Spiel zurückgegeben. Die Mehrspielertests nutzen allein lokale Server und automatisierte Browserclients.

## M183 und M184 · Racing

Acht weitere Strecken mit jeweils einem Fahrzeugtyp über drei Runden geprüft. Die Abweichungen auf Hawaii, Savanna und Moon ließen sich auf die Landung nach einer Kuppe, Streckeneffekte und die Schwerkraft zurückführen. Rust und die TypeScript-Referenz berücksichtigen diese Fälle jetzt gemeinsam.

Auf Coast2, Alpine und Mesa fährt das Coupé jeweils drei Runden gegen fünf KI-Fahrer. Kern liest die Positionen der Original-KI vor der Kontaktauflösung und berechnet die Reaktion des eigenen Fahrzeugs, Windschatten und Überholvorgänge. Der Lauf endet nach der letzten Runde des Testfahrers. Ein zweiter Durchgang ohne Beobachter prüft, ob der Beobachter den Verlauf verändert. Die KI selbst läuft weiterhin im Spiel.

## M185 und M186 · Shooter

Ein Aufzug in Kern prüft Mitfahren, Absprung, erneute Landung und einen Stopp an der Decke. Der Test wiederholt 240 Schritte und prüft ungültige Bewegungen und veraltete IDs. Unterstützt sind achsenparallele Boxen mit höchstens 12,5 cm Bewegung pro Schritt. Für die Tür gibt es zusätzlich einen direkten Vergleich mit der Bewegung aus dem Shooter über 300 Schritte. Bewegliche Kletterkanten sind offen.

Sechs Kombinationen aus Primär- und Zweitwaffe spielen je fünf Runden bis 3 zu 2. Die Tests vergleichen Waffenwechsel, Schussintervalle, Munition, Nachladen, Fehlschüsse, Körper- und Kopftreffer auf fünf Distanzen sowie Schild, Leben und Punkte mit der Spiellogik. Insgesamt wurden 240 Schüsse, 120 Wechsel und 60 Nachladevorgänge geprüft.

## M187 · Lokale Partien

Zwei isolierte Edge-Kontexte verbinden sich pro Spiel mit dem jeweiligen Originalserver auf der Loopback-Adresse. Testseiten laden die Spielmodule ohne vollständige Spieloberfläche.

- Racing fährt eine Runde Alpine mit zwei Coupés und verschiedenen Nitrozeitpunkten. Beide Clients erreichen das Ziel. Spielerkollisionen sind für diesen Vergleich ausgeschaltet.
- Im Shooter wechseln die Angreifer pro Runde. Bei 34 m Abstand folgen auf einen AK-Treffer zwei Deagle-Treffer. Das Spiel endet nach drei Runden 2 zu 1. Der Worker erhält Waffenwerte und Aktionen. Erst nach dem Duell vergleicht der Test seine Prognosen mit den neun Treffermeldungen und den Rundenständen des Servers. Die Treffermeldungen sind vorgegeben, das Zielen und die Treffererkennung sind hier nicht Gegenstand der Prüfung.

## M188 · Reproduktion und Grenzen

Unter Windows in `examples/web-demo` zuerst `npm run build` und `npm run test:migration`, dann `npm run test:phase36`. Die Teilprüfungen liefen einzeln in dieser Reihenfolge. Die Party-Tests bauen beide Server offline aus den benachbarten Projekten nach `.engine/party36`. Sie benötigen den lokalen Cargo-Cache, Edge und Playwright aus dem Shooter-Projekt.

[Messwerte und Umgebung](benchmarks.md) dokumentieren die kontrollierten Läufe. Für eine Umstellung fehlen unter anderem Tests mit menschlichen Spielern, Spielerkollisionen im Netz und Messungen auf echter Grafikhardware. Es gab keine Freigabe zur Übernahme der Steuerung.
