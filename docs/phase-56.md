# Shooter-Umstellung · Phasen 54–56

Stand 18.12.2026. **Lokal spielbar und getestet.** Keine Veröffentlichung. Client und Server gemeinsam aktualisieren, da das alte Duellprotokoll inkompatibel ist.

## Umfang

- **54** · Kern-SDK 0.12.0 übernimmt Bewegung, Klettern, Sprünge, Ducken, Ausrüstung, Munition, Rückstoß, Streuungsberechnung, Schadenskurven und Trainingsziele. Three.js liefert die Dreiecksabfragen der dargestellten Geometrie, Kern entscheidet über Deckung und Trefferreihenfolge. Kamera und Animationen verwenden die Zustände des Kern-Adapters. Cala Sol enthält 20 Hologramme und sechs Scheiben. Autonome Gegner gab es im Shooter nicht.
- **55** · Der Rust-Server berechnet aus Eingaben die Position mit denselben Kern-Modulen wie der Browser. Er bestätigt sie pro Block. Der Client wiederholt offene Eingaben ohne doppelte Geräusche. Frostwerk und Momiji liefern 104 und 135 Kollisionsboxen aus den gepinnten Forma-Exporten. Der Server prüft Schussrichtung, Frequenz, Magazin, Deckung, Treffer und Wertung. Positionsrückblick bis 200 ms, Platzreservierung für 20 Sekunden. Eine Wiederverbindung erneuert das Sitzungstoken.
- **56** · Vorbereitete Kollisionspuffer im Produktionsbuild, Live-Aktualisierung in der Entwicklung, Paket- und Kartenprüfungen, Docker-Build mit nativem Kern, zwei Clients im lokalen Container und eigenständiger Frontend-Build.

## Ergebnisse und Grenzen

Die bisherigen JS-Regeln für Bewegung, Waffen und Trainingswertung wurden ersetzt. JavaScript steuert weiter Eingaben, Framezeiten, Darstellung, Ton, Effekte und Netzwerk. Der Server verwendet vereinfachte Kopf- und Körperboxen und kann an Kanten von der Darstellung abweichen. Er prüft die vom Client übermittelte Richtung, erzeugt die Streuung nicht selbst und leitet das Nachladen aus der Feuerpause ab. Vor einem öffentlichen Wettkampfbetrieb sollten diese Regeln weiter gehärtet werden.

In Edge wurden der Schießstand, Einstellungen, Waffenwechsel, Dauerfeuer, Nachladen, Sprünge und Pause geprüft. Das Duell mit zwei Profilen umfasste zwei Frostwerk-Runden, Wiederverbindung, Revanche, Hostwechsel, Momiji-Nahkampf und Rückkehr zum Solospiel. Der lokale Docker-Test prüfte den abweichenden Port, Status, WebSockets, Positionskorrektur und den Wiedereinstieg mit neuem Token. Der Server besitzt keinen geschlossenen Zugang wie Racing. Reale Internetbedingungen und ein Render-Deployment wurden nicht getestet.

[Messungen](benchmarks.md) · [SDK](sdk.md). Start und Wiederholung der Tests stehen in `docs/KERN.md` im Shooter-Repo. Lokal das Frontend mit `npm run dev` und den Server mit `npm run party` starten.

## Lokale Commits und Prüfungen

Shooter e633f12, f16ae79 und 5a1c7d2 auf Basis von e496f4d. Keine Änderungen an Racing oder Forma durch diese Migration.

- Kern bestand 181 Rust-Tests einschließlich Doku, beide Clippy-Läufe, den SDK- und Playground-Build, 155 Node-Tests, 39 Validierungen, den kurzen Qualitätslauf und den Forma-Browserlauf. Der Modulgraph enthält keine Zyklen.
- Shooter bestand 72 Node-Tests und 18 native Rust-Tests einschließlich sechs Tests aus dem eingebundenen Kern. Die vollständige Forma-Validierung lieferte bytegleiche Re-Exporte für Momiji r4, Frostwerk r5 und Hafen r2.
- In einer frischen Kopie der versionierten Shooter-Dateien funktionierten npm ci mit lokalem Offline-Cache, der Vite-Build und alle 72 Node-Tests ohne benachbarte Projekte.
