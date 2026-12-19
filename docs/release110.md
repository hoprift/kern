# Kern · Freigabeprüfung

Die Prüfung setzt den [Audit aus Phase 100](audit100.md) fort. [Messwerte und Umgebung](benchmarks.md#phase-110) stehen getrennt von den Freigabekriterien.

**Stand 19.12.2026 · Lokal Grün, Gesamtstatus Gelb.** Der vollständige Lauf bestand alle acht lokalen Prüfgruppen mit Kern 0.22.0, darunter 287 Node-Tests und 39 Engine-Prüfungen. Auch die Netzwerksitzungen und der erneute Vergleich der Einzelprotokolle bestanden. Ein früherer Parcours-Versuch während eines weiteren Builds verlor den Nachweis der Wiederverbindung. Der Heap lag in einem Vorversuch knapp über der Warnschwelle und im vollständigen Lauf knapp darunter. Das bleibt ein Untersuchungsauftrag. Die allgemeine Freigabe steht aus.

## Ausführung

Im Ordner `examples/web-demo` den Playground mit `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` starten. Danach vom Projektstamm aus ausführen.

```powershell
node tools/release110.mjs
```

Der Lauf benötigt das Rust- und WASM-Werkzeugset, die installierten Demo-Abhängigkeiten, Edge oder ein Chromium über `KERN_BROWSER` sowie das vorhandene Playwright im benachbarten Shooter-Projekt. Die Tests nutzen den lokalen Raumserver. Während der Browserprüfung keine weiteren Builds starten. Vite kann sonst laufende Sitzungen neu laden.

Jeder Aufruf erhält einen eigenen Ordner unter `.engine/release110/`. Die Konsole nennt den Pfad. `report.json` enthält den lokalen Status, den Gesamtstatus und die einzelnen Ergebnisse. `checks.json` enthält die Prozesscodes. Die Protokolle, Messreihen und Bilder liegen daneben. Das Werkzeug veröffentlicht kein Paket.

Mit `node tools/release110.mjs --compare <Ordner-A> <Ordner-B>` werden die Kriterien aus den Einzeldateien erneut ausgewertet. Das Werkzeug lehnt unterschiedliche Git-Revisionen, lokale Quelländerungen mit verschiedenem Fingerabdruck und unterschiedliche WASM-Artefakte ab. Die Ausgaben bleiben pro Umgebung getrennt. Nur vollständige Laufordner aus vertrauenswürdiger Quelle verwenden.

## Entscheidung

| Prüfung | Lokales Kriterium |
|---|---|
| Werkzeugkette | Formatprüfung, Clippy für Host und WASM, Produktionsbuild und Node-Tests erfolgreich. Identischer Versionsstand zu Beginn und Ende. |
| Funktion | Alle Prüfungen von `game_validate --rust` bestanden, keine Modulzyklen. |
| SDK | Das neu gepackte Archiv mit ABI 1 besteht den unabhängigen Installations- und Vergleichstest in Node und Browser. |
| Simulation | Fünf Szenen je zweimal 100.000 Ticks mit identischen End-Hashes, endlichen Werten und stabilem WASM-Puffer. Drei Stabilitätsfälle mit 20.000 Ticks, 200 Wechselzyklen und gültige neue Pufferansichten nach Wachstum. |
| Speicher | Je 50 Zyklen für Szenenwechsel und Resets. Die Prüfung berechnet die Trends mit den Grenzwerten aus Phase 103 erneut. Eine Überschreitung blockiert die lokale Abnahme bis zur Klärung. |
| Bildzeiten | Je drei Läufe mit 5.000 Testkörpern. Median der drei p95-Bildabstände bei laufender Simulation und Median des ersten Physikticks müssen jeweils ins 60-Hz-Budget passen. Bildabstände werden auf 0,1 ms verglichen, der erste Tick ungerundet mit 1.000/60 ms. |
| Netzwerk | Vier-Client-Stresstest mit und ohne Interaktionen sowie Sprint bei 60 Hz und Parcours bei 120 Hz in getrennten Browserkontexten mit [Wiederverbindung und Replay](network.md#phase-109). |

Rot (Code 1) blockiert die Freigabe. Dazu zählen fehlgeschlagene Prozesse, unvollständige Pflichtmessungen und Grenzwertverletzungen. Gelb (Code 2) kennzeichnet offene externe Nachweise. Grün (Code 0) wäre eine vollständig bestandene Prüfung. Der lokale Lauf kann für die lokalen Kriterien Grün erreichen. Die Gesamtbewertung bleibt mindestens Gelb, da das Werkzeug keine Abnahme von Zielgeräten oder realen Netzbedingungen erteilen kann.

## Noch ausstehende Abnahme

1. Zielgeräte, Browser, Auflösungen und Qualitätsstufen für das ausliefernde Projekt festlegen. Pro Kombination mindestens einen vollständigen Lauf desselben Builds dokumentieren. Eine Überschreitung darf sich nicht durch Mittelung über andere Geräte aufheben.
2. Getrennte Rechner mit echten Netzwerkunterbrechungen testen. Wiederverbindung muss denselben Platz herstellen. Bestätigter Endzustand und Replay müssen mit dem Server übereinstimmen.
3. Auffällige Ressourcenverläufe mit längeren Läufen und Heap-Aufnahmen prüfen. Ein einzelnes Überschreiten der Warnschwelle belegt noch kein Speicherleck.
