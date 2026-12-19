# Benchmarks

## Phase 110

19.12.2026 · [Freigabeprüfung](release110.md) · Kern 0.22.0 auf Basis von `1fb2f98` mit den lokalen Prüfwerkzeugen der Phase 110. Windows 10.0.26300 x64, Ryzen 7 5700X, RTX 4060 Ti, ANGLE D3D11, Edge 159.0.4402.55, Node 25.8.1. Release-WASM im lokalen Vite-Playground. Start mit `node tools/release110.mjs`. Die Zahlen gelten für diesen Rechner und diese Lastfälle.

### Bildzeiten

Zeichenpuffer 1300 × 862, automatische Detailstufen, Simulation bei 60 Hz. Pro Versuch Reset und zehn pausierte Bilder, dann Messung des ersten Physikticks per `performance.now()`. Anschließend 30 laufende Bilder zum Aufwärmen und 720 laufende Bilder pro Messung. Die Spalten enthalten alle drei Versuche in Ausführungsreihenfolge. Der Vorversuch mit nur 120 Bildern wurde wegen der zu kurzen simulierten Zeit ausgeschlossen.

| Szene | Erster Tick in ms | p95 Bildabstand in ms | Größter Bildabstand in ms |
|---|---|---|---|
| 5.000 bewegte Körper und Auto | 15,545 / 1,870 / 1,990 | 8,335 / 8,350 / 12,480 | 12,540 / 12,535 / 24,730 |
| Dichtes Raster mit 5.000 Boxen | 16,295 / 11,605 / 11,575 | 4,230 / 4,210 / 4,215 | 12,495 / 20,855 / 16,640 |

Die Mediane erfüllen die lokalen Kriterien. Einzelne Bilder überschreiten 16,67 ms. Der erste Tick im dichten Raster hatte jeweils 24.577 Kontakte. Die Boxen kommen danach zur Ruhe. Die niedrigen p95-Werte der späteren Bilder erlauben daher keine Aussage über dauerhaft hohe Kontaktdichte. Gemessen sind Abstände zwischen Browser-Frames, keine isolierten GPU-Zeiten.

### Langläufe

`node --expose-gc tools/quality.ts` führte Racing, Forma, 100 Physikkörper sowie zwei Figurenprofile je zweimal über 100.000 Ticks aus. Alle fünf Paare hatten gleiche End-Hashes und endliche Stichproben. Kein Wachstum des linearen WASM-Speichers in diesen Läufen oder bei 200 Zyklen mit je fünf Szenen. Der Node-Heap nach GC lag am Ende um 220,5 KiB höher. Die drei Stabilitätsfälle blieben über 20.000 Schritte endlich.

### Browser-Heap

Zwei getrennte Edge-Sitzungen nach dem Verfahren aus Phase 103 mit Zeichenpuffer 660 × 531. Pro Lauf 200 Szenenwechsel und anschließend 50 Resets. Angegeben ist die Differenz zwischen dem Median der letzten und der ersten drei Stichproben nach Speicherbereinigung.

| Lauf | Heap nach Wechseln | Heap nach Resets | Änderung WASM |
|---|---:|---:|---:|
| Vorversuch | +1.056.424 Byte | +192.688 Byte | 0 Byte |
| Vollständiger Lauf | +1.021.600 Byte | +211.968 Byte | 0 Byte |

Die unveränderte Toleranz von 1.048.576 Byte wurde beim ersten Wechseltest um 7.848 Byte überschritten, beim zweiten um 26.976 Byte unterschritten. Renderer-Zähler und Listener blieben in beiden stabil. Die Ergebnisse reichen weder für den Nachweis eines Lecks noch für eine Entwarnung. Für die nächste Untersuchung sind Objektgruppen nach der Aufwärmphase und am Ende einer längeren Sitzung zu vergleichen.

## Phase 106 · Gebündelte räumliche Abfragen am 19.12.2026

Windows 10.0.26300 x64, Ryzen 7 5700X, Node 25.8.1, rustc 1.100.1, wasm-pack 0.15.1, WASM Release. [Einzelläufe](queries106.json) für drei Aufrufe von `node tools/queries106.ts .engine/ref106`. Die Referenz ist das separat archivierte WASM-Paket aus Phase 105 (`f77e0e5`). Beide Versionen erhalten dieselben vorbereiteten Anfragen, die Messreihenfolge wechselt pro Tick.

Der Lasttest bewegt je Szene 100, 1.000 oder 5.000 Körper plus Fahrzeug bei 60 Hz. Nach zwölf Aufwärmticks folgen 60 Messticks. Jeder Tick prüft einen Strahl und zwei Pakete mit je gleichen Anteilen Strahl, Kugel, Box und Kugelüberlappung. Gemessen wird ein Aufruf von `query_batch` inklusive Übergabe, Rasteraufbau, Treffertests, Sortierung und Schreiben des Ausgabepuffers. Simulation, Vorbereiten der Anfragen, Umwandlung in JS-Objekte, Ergebnisvergleich und Rendering liegen außerhalb der Messung. Die Werte sind Mediane der drei jeweiligen Laufwerte in ms.

| Körper | Abfragen | Median vorher | Median danach | p95 vorher | p95 danach |
|---:|---:|---:|---:|---:|---:|
| 100 | 1 | 0,0089 | 0,0101 | 0,0139 | 0,0135 |
| 100 | 8 | 0,0573 | 0,0372 | 0,0743 | 0,0507 |
| 100 | 128 | 0,8478 | 0,5060 | 1,0769 | 0,6157 |
| 1.000 | 1 | 0,0477 | 0,0628 | 0,0617 | 0,0722 |
| 1.000 | 8 | 0,3491 | 0,0956 | 0,3957 | 0,1175 |
| 1.000 | 128 | 5,5666 | 1,2088 | 6,2151 | 1,5121 |
| 5.000 | 1 | 0,3148 | 0,3017 | 0,4138 | 0,4033 |
| 5.000 | 8 | 1,6797 | 0,1777 | 2,0796 | 0,2818 |
| 5.000 | 128 | 24,4622 | 1,3377 | 29,4584 | 1,7156 |

Alle Trefferpuffer stimmten bytegenau überein, die Zustands-Hashes waren nach jedem Tick identisch. Bei 5.000 Körpern und 128 Abfragen wurden pro Lauf 651.945 dynamische Kandidaten statt 38.407.680 möglicher Paarungen betrachtet. Gezählt wird vor der Filterung. Genaue Teilprüfungen zählen einzelne Collider nach dem Test ihrer Begrenzungsbox. Statische Geometrie ist in den Zeiten enthalten und von beiden Zählern ausgenommen.

Der Vorteil hängt von der räumlichen Verteilung ab. Einzelstrahlen durchsuchen weiterhin die ganze Szene und waren bei 100 und 1.000 Körpern langsamer. Ein erster Versuch mit Raster ab 128 Entities ergab bei 100 Körpern und 128 Abfragen 1,1392 ms statt 0,8730 ms. Für die Vergleichsreihe wurde die Schwelle auf 64 Entities gesenkt. Die Anzeige im Browser umfasst zusätzlich das Packen und Dekodieren der Treffer.

## Phase 104 · Sichtbarkeit und Detailstufen am 19.12.2026

Windows 10.0.26300, Ryzen 7 5700X, RTX 4060 Ti, ANGLE D3D11, Edge 159.0.4402.55, Zeichenpuffer 1300 × 862. Playground mit Release-WASM über `npm run dev` auf Port 5173. Drei separate Aufrufe von `node tools/visibility104-browser.mjs .engine/visibility104.json` mit Playwright aus dem benachbarten Shooter-Projekt. [Alle drei Einzelberichte](visibility104.json).

5.000 Testkörper und ein Fahrzeug, pausiert nach 31 Ticks. Kameras bei (15, 9, 21) und (0, 105, 124) mit Blick auf den Ursprung. Reihenfolge pro Ansicht wie in der Tabelle. Nach zwölf Aufwärmbildern wurden 65 Bilder erfasst. GPU-Zeit als Median der drei Laufmediane aus jeweils 62 bis 63 verfügbaren WebGL-Zeitabfragen. Bildfehler als mittlere absolute Abweichung pro RGB-Kanal von der vollen Darstellung im selben Lauf auf einer Skala von 0 bis 255. Ohne verfügbare GPU-Zeitabfrage steht im Bericht `null`.

| Ansicht | Modus | Instanzen | Dreiecke | Draw Calls | GPU in ms | Bildfehler |
|---|---|---:|---:|---:|---:|---:|
| Nah | Alle Details | 5.000 | 1.176.506 | 24 | 2,173 | 0 |
| Nah | Nur Sichtfeld | 1.815 | 411.554 | 24 | 2,090 | 0 |
| Nah | Automatisch | 1.815 | 182.918 | 26 | 2,169 | 0,195 |
| Übersicht | Alle Details | 5.000 | 1.176.914 | 30 | 2,376 | 0 |
| Übersicht | Nur Sichtfeld | 5.000 | 1.176.914 | 30 | 2,507 | 0 |
| Übersicht | Automatisch | 5.000 | 332.914 | 29 | 2,030 | 0,803 |

Die Nahansicht spart rund 84 % der Dreiecke, benötigt aber zwei weitere Draw Calls. Die GPU-Zeit zeigt hier keinen belastbaren Gewinn. In der Übersicht war die Automatik in allen drei Läufen schneller. Die Zahlen beschreiben diese zwei Kamerapositionen bei ruhender Simulation. Sie enthalten keine Aussage über die CPU-Kosten bei ständigem Neuaufbau des Rasters oder die Bildrate auf anderen Geräten. Der mittlere Bildfehler kann kleine lokale Änderungen verdecken.

Der Browser prüft die ausgegebenen Matrizen, dieselbe Auswahl je Ansicht, den identischen Simulations-Hash und den Reset im Ruhemodus. Die Anzeige im Lasttest zählt nur die direkt eingesparten Modelldreiecke. Die Tabelle verwendet die Renderzähler der gesamten Szene.

## Phase 103 · Speicher über Szenenwechsel und Resets am 19.12.2026

Windows 10.0.26300, Ryzen 7 5700X, RTX 4060 Ti über ANGLE D3D11, Edge 159.0.4402.55, Zeichenpuffer 660 × 531. Kern Playground mit Release-WASM über `npm run dev` in `examples/web-demo` auf Port 5173. Im Projektverzeichnis mit dem vorhandenen Playwright aus dem benachbarten Shooter-Projekt ausführen. Für einen anderen Chromium-Pfad dient `KERN_BROWSER`.

```powershell
node tools/memory103-browser.mjs 50 .engine/memory103.json
```

Jeder Zyklus lädt Gelände, Gelenke, Abfragen und den Lasttest mit 5.000 Körpern. Danach folgt eine getrennte Reihe von Resets der Kistenwand. Je Reihe zwei Aufwärmrunden und ein Ausgangspunkt vor den 50 Wiederholungen. Die Simulation ist pausiert, jede Szene wird gerendert. Edge räumt vor jeder Stichprobe über das DevTools-Protokoll den Heap auf. Verglichen werden die Mediane der ersten und letzten drei Stichproben. Der Test meldet Wachstum ab einem zusätzlichen Rendererobjekt, Listener oder einer zusätzlichen WASM-Seite. Für den JS-Heap gilt eine Toleranz von 1 MiB, für DOM-Knoten 32. Das sind gewählte Warnschwellen. Code 2 meldet eine Überschreitung, Code 1 einen Testfehler.

| Prüfpunkt | JS-Heap in Bytes | WASM in Bytes | Geometrien | Texturen | Programme | Materialien |
|---|---:|---:|---:|---:|---:|---:|
| Nach 200 Szenenwechseln | 8.214.416 → 8.981.148 | 11.665.408 → 11.665.408 | 16 → 16 | 3 → 3 | 14 → 14 | 22 → 22 |
| Nach 50 Resets | 8.466.568 → 8.685.472 | 11.665.408 → 11.665.408 | 19 → 19 | 6 → 6 | 18 → 18 | 25 → 25 |

Im [Vorversuch mit Phase 102](memory103-before.json) stieg der Geometriezähler zwischen Ausgangspunkt und sechstem Reset von 40 auf 82. Nach expliziter Freigabe der entfernten Objekte blieb er im [Langzeittest](memory103.json) durchgehend bei 19. Die Heap-Differenz beim Szenenwechsel lag bei 766.732 Bytes. Das Verfahren kann langsameres Wachstum unterhalb der Schwelle übersehen. Es misst die Länge des linearen WASM-Speichers, die V8-Heap-Belegung, Three.js-Zähler und eindeutige Materialien im Szenengraphen. GPU-Speicher in Bytes und die tatsächliche Belegung innerhalb des WASM-Puffers bleiben offen.

## Phase 102 · Automatischer Physikvergleich am 19.12.2026

Im Projektverzeichnis nach dem Release-Build ausführen. Die Referenz muss ein separates, vertrauenswürdiges und ABI-kompatibles WASM-Paket mit `engine_wasm.js` und `engine_wasm_bg.wasm` sein. Vor einer Änderung lässt sich der Inhalt von `crates/engine-wasm/pkg` dafür in ein neues Verzeichnis unter `.engine` kopieren. Das Werkzeug lädt beide JS-Module lokal und verwendet für beide denselben aktuellen Szenenaufbau.

```powershell
node tools/regression102.ts .engine/ref101 --strict
```

Die Suite prüft zuerst sechs Szenarien mit einem Zustandsvergleich je Tick, bytegleicher Kontakt- und Ereignisfolge sowie Replay. Die Zeitmessungen laufen separat in frischen Node-Prozessen, mit Aufwärmphase und wechselnder Messreihenfolge wie in Phase 101. Die Endzustände müssen in jedem Paar und über alle Wiederholungen übereinstimmen. Änderungen der Paketdateien zwischen den Läufen brechen den Vergleich ab.

| Option | Standard | Bedeutung |
|---|---:|---|
| `--runs` | 3 | 3 bis 31 Wiederholungen |
| `--median` | 5 | zulässiger Anstieg des Medians in Prozent |
| `--p95` | 10 | zulässiger Anstieg von p95 in Prozent |
| `--floor-ms` | 0,01 | absolute Toleranz in ms, Eingabe mit Dezimalpunkt |
| `--out` | `.engine/regression102` | Ziel für report.md und report.json |
| `--strict` | aus | bei Warnungen mit Code 2 beenden |

Eine Warnung erfordert, dass sowohl der relative als auch der absolute Grenzwert in mehr als der Hälfte der Paare überschritten werden. Eine Referenzzeit von null wird über die absolute Differenz ausgewertet. Änderungen sind Mediane der paarweisen Differenzen. Die Spalten beider Versionen zeigen jeweils den Median und die Spannweite der Einzelwerte. Ein einzelner starker Ausreißer bleibt sichtbar. Fehler einschließlich Abweichungen der Simulation führen unabhängig von den Grenzwerten zu Code 1. Nur nach einem vollständigen Lauf werden die Berichte im Ziel ersetzt.

**Messung** auf Windows 10.0.26300 x64, Ryzen 7 5700X, Node 25.8.1, rustc 1.100.1, wasm-pack 0.15.1, WASM Release. [Bericht](physics102.md) und [JSON mit Einzelläufen](physics102.json) vergleichen Phase 100 (`f4c7af8`) mit dem unveränderten Physikstand von Phase 101 (`f7d83ab`). Die SHA-256-Werte je Paket stehen in der Reihenfolge JS, WASM. Drei Läufe mit den Standardgrenzen ergaben keine Warnung. Ein separater Funktionstest mit allen Toleranzen auf null löste im strengen Modus Code 2 aus. Die Messung erfasst weder Rendering noch eine garantierte Bildrate.

## Phase 101 · Kontaktphysik am 19.12.2026

Windows 10.0.26300 x64, Ryzen 7 5700X, Node 25.8.1, rustc 1.100.1, wasm-pack 0.15.1, WASM Release bei 60 Hz. Drei Läufe mit `node tools/compare100.ts .engine/ref101` gegen das WASM-Paket von `f4c7af8`. Die Reihenfolge beider Versionen wechselt pro Stichprobe. Die Tabelle zeigt für jede Spalte den Median der drei Laufwerte in ms für einen normalen Tick ohne Profiler, Matrixtransfer oder Rendering.

| 5.000 Körper | Median vorher | Median danach | p95 vorher | p95 danach |
|---|---:|---:|---:|---:|
| Erster Tick im dichten Raster | 21,796 | 14,192 | 24,261 | 15,259 |
| Bewegung | 5,896 | 5,801 | 7,238 | 7,073 |
| Ruhe | 0,040 | 0,039 | 0,045 | 0,045 |

Pro Lauf 8 Aufwärm- und 32 Messticks mit jeweils neuem Raster. Bei Bewegung und Ruhe jeweils 240 fortlaufende Messticks nach 30 bzw. 90 Aufwärmticks. Der Raster-Median sank in allen drei Läufen um 31 bis 35 Prozent. Das Raster-p95 schwankte danach zwischen 14,13 und 27,04 ms. Das Zeitbudget von 16,67 ms ist damit weiterhin nicht zuverlässig eingehalten. Bei Bewegung lag p95 in allen Paaren etwas niedriger. Die geringe Differenz ist angesichts der Streuung vorsichtig zu bewerten.

[Einzelläufe samt Matrixtransfer und Phasenprofilen](physics101.json). Die separaten Diagnoseläufe mit `node tools/profile101.ts` enthalten Messaufwand. Die erste Diagnose entstand bereits mit aufgeteilter Kontaktsuche vor den Optimierungen. Im Raster war die Impulslösung mit 5,70 ms Median der teuerste Schritt. Im abschließenden Profil lag sie bei 2,28 ms und die Positionskorrektur bei 3,51 ms. Die Diagnoseläufe waren ungepaart.

`node tools/parity101.ts .engine/ref101` prüfte 424 Ticks mit Raster, Bewegung, Kistenwand, Gelenken und Stapeln. Zustands-Hashes sowie die Bytefolgen von 254.667 Kontaktproben und 31.261 Ereignissen stimmten überein. Alle fünf Aufzeichnungen der Referenz liefen mit einem Prüfpunkt pro Tick ohne Abweichung durch.

## Phase 100 · Vergleich mit Phase 99 am 19.12.2026

**Umgebung** Windows 10.0.26300 x64, Ryzen 7 5700X, Node 25.8.1, rustc 1.100.1, wasm-pack 0.15.1, Release. Referenz `5faef9e`, gleicher Szenenaufbau und 60 Hz. [Messprotokolle](audit100.json) enthalten die aggregierten Einzelläufe. Alle Zeitangaben in ms. p95 ist die Grenze für die schnellsten 95 Prozent der Stichproben.

### Physik und Matrixexport

Drei getrennte Läufe je Version von `node tools/physics-load.ts` lieferten dieselben Endzustandshashes in allen 13 Fällen. Die Zeiten streuten stark. Beim dichten Raster lagen die drei Mediane der neuen Version zwischen 14,77 und 34,35 ms. Deshalb folgt ein zweiter Vergleich mit beiden WASM-Versionen im selben Prozess. Die erste Serie bleibt unter `physics` im Protokoll.

Für `paired` den Quellstand der Referenz mit `git archive 5faef9e Cargo.toml Cargo.lock crates` separat entpacken und dort `wasm-pack build crates/engine-wasm --target web --release` ausführen. Die aktuelle Version mit `npm run build` in `examples/web-demo` bauen. Anschließend im Projekt dreimal `node tools/compare100.ts <Referenzordner>/crates/engine-wasm/pkg` starten. Jeder Schritt läuft abwechselnd zuerst auf der einen und dann auf der anderen Version. Je Spalte steht der Median der drei Laufstatistiken. Das Werkzeug bricht bei ungleichen Endzuständen ab.

| 5.000 Körper | Schritt vorher | Schritt danach | p95 vorher | p95 danach | Matrixexport vorher | Matrixexport danach |
|---|---:|---:|---:|---:|---:|---:|
| Bewegt, zusätzlich ein Auto | 5,530 | 5,282 | 7,459 | 7,946 | 0,153 | 0,147 |
| Ruhend | 0,0284 | 0,0278 | 0,0425 | 0,0412 | 0,135 | 0,132 |
| Dichtes Raster, erster Tick | 15,073 | 13,895 | 20,031 | 18,295 | 0,141 | 0,137 |

Bewegt und ruhend jeweils 240 Messungen nach 30 bzw. 90 Aufwärmschritten. Dichtes Raster mit 32 Wiederholungen nach acht Aufwärmrunden und Neuaufbau außerhalb der Zeitmessung. Das Raster erzeugt 19.577 Kandidaten. Der Median sinkt um 7,8 %, doch der p95 überschreitet das gesamte 60-Hz-Budget von 16,67 ms. In einem der drei Läufe lag auch der Median über der Referenz. Bei bewegten Körpern sinkt der Median um 4,5 %, der p95 steigt um 6,5 %. Die Einzelmessungen erlauben keine Zusage für schwächere Geräte. Die Änderungen wurden gemeinsam gemessen.

Der native Vergleich mit `cargo run --release -p engine-core --example physics_bench` umfasst pro Stand einen Lauf mit 60 Aufwärm- und 300 Messschritten. Die Kugelgrube hat einen anderen Aufbau als die WASM-Sandbox. Die drei Hashes stimmen jeweils überein.

| Kugeln | Median vorher | Median danach | p95 vorher | p95 danach |
|---|---:|---:|---:|---:|
| 10 | 0,0051 | 0,0052 | 0,0084 | 0,0080 |
| 100 | 0,0696 | 0,0789 | 0,0841 | 0,0922 |
| 1.000 | 0,7779 | 0,7312 | 1,0237 | 0,9910 |

### Playground und GPU

`node tools/audit100-browser.mjs` mit lokalem Vite-Server auf Port 5173. Edge 159.0.4402.55 headless, ANGLE D3D11 auf RTX 4060 Ti, Fenster 1360 × 900, Zeichenpuffer 1060 × 862. Ein Browserlauf je Version. Bei Tick 75 pausiert, 40 Aufwärmbilder und drei Blöcke zu 120 Bildern. Die Szene exportiert und überträgt die Instanzen weiter. Der Zustands-Hash war jeweils `341fc526b40b5913`. Im neuen Stand wurden zusätzlich alle 5.000 Instanzmatrizen außerhalb der Messung elementweise gegen den Export geprüft.

| Median der drei Blöcke | Vorher | Danach |
|---|---:|---:|
| WASM-Transfer | 0,285 | 0,225 |
| Übernahme in Three.js | 0,475 | 0,270 |
| Übernahme p95 | 0,620 | 0,375 |
| Bildintervall | 4,165 | 4,165 |

Die Übernahme kostet hier 43 % weniger Zeit. Bei laufender Simulation zeichnete der Profiler 185 bzw. 183 Bilder auf. Das Bildintervall p95 betrug 8,340 bzw. 8,320 ms. WebGL-Timer lieferten 183 bzw. 181 GPU-Stichproben mit 1,057 bzw. 0,848 ms Median und 2,664 bzw. 2,873 ms p95. Die letzte Stichprobe beider Läufe hatte 30 Zeichenaufrufe und 1.176.914 Dreiecke. Das sind GPU-Zeiten, keine prozentuale GPU-Auslastung. Die Geometrie blieb unverändert. Ein belastbarer FPS-Gewinn lässt sich daraus nicht ableiten.

### Dauerlauf und Speicher

`node --expose-gc tools/quality.ts` prüfte Racing, mediterranean-valley@1, die 100er-Grube sowie zwei Controller-Szenen mit je zehn Figuren. Je zweimal 100.000 Ticks, identische Endzustände pro Szene, endliche Stichproben und kein Wachstum des linearen WASM-Speichers. Bei 200 Zyklen mit jeweils fünf Szenen nach fünf Aufwärmzyklen blieb dieser Speicher bei 3.866.624 Bytes. Der Node-Heap stieg nach Garbage Collection um 218,2 KiB. Zwei Messpunkte reichen für eine Aussage über ein Leck nicht aus. Während des Dauerlaufs liefen zeitweise weitere Build-Aufgaben. Seine Zeitmessungen dienen deshalb keinem Geschwindigkeitsvergleich.

Im Browser blieben nach vier Runden über Gelände, Gelenke, Abfragen und Lasttest jeweils 16 Geometrien, drei Texturen, 14 Programme und 11.665.408 Bytes WASM-Speicher sichtbar. Drei weitere Stabilitätstests liefen je 20.000 Ticks mit endlichen Werten. Nach erzwungenem Speicherwachstum funktionierte die neu bezogene WASM-Sicht. Das Release-Modul änderte sich von 529.349 auf 529.017 Bytes.

## Phase 94 · Terrain im Playground am 19.12.2026

Windows x64 10.0.26300, Ryzen 7 5700X, Node 25.8.1, Edge 159.0.4402.55 im Headless-Modus mit D3D11-Startoption, 1360 × 900, lokaler Vite-Server, WASM-Release. Ein Lauf von `node tools/stream94-browser.mjs` mit aktiver Detailkarte und pausierter Simulation. Zwischen Seitenaufruf und erstem aktiven Detailabschnitt vergingen 11.047 ms einschließlich Anwendung und Kartenaufbau. Je Position 16 Aufwärmframes und 45 Messframes.

| Kameraposition X/Z bei Y = 50 m | Aktiv | Detailmeshes im Speicher | Geländegeometrie | Frame p95 |
|---|---:|---:|---:|---:|
| Dorf 0/6 | 16 | 21 | 8,60 MiB | 4,26 ms |
| Kartenrand 220/210 | 8 | 10 | 5,01 MiB | 4,24 ms |
| Gegenüber −210/−210 | 9 | 9 | 7,65 MiB | 4,23 ms |
| Zurück 0/6 | 16 | 18 | 8,75 MiB | 4,29 ms |
| Gleiche Position, 50 % Reichweite | 16 | 18 | 5,12 MiB | 4,29 ms |

Gezählt werden Formas Geometriepuffer einschließlich Basisgelände. Texturen, Physikdaten und Dateicache sind separat. Bis zum ersten Messpunkt wurden 45 der 64 verschiedenen Abschnittsdateien angefordert, nach der Rückkehr insgesamt 54. Die Frameintervalle gelten für diesen Browserlauf. Ein Vergleich mit einer früheren Version oder ein GPU-Zeitprofil liegt nicht vor.

## Phase 90 · Physik unter Last am 18.12.2026

Windows x64 10.0.26300, Ryzen 7 5700X, Node 25.8.1, WASM-Release mit 60 Hz. `node tools/physics-load.ts` misst den Aufruf von `step` und separat `syncMatrices` in Millisekunden. Für den Vergleich lief derselbe Szenenaufbau zuerst mit dem WASM von Phase 89 (d26d0bf), danach mit Phase 90. Die Endzustandshashes aller 13 Fälle stimmen überein. Je ein Lauf pro Version, ohne Renderer. Kleine Unterschiede sind kein verlässlicher Geschwindigkeitsgewinn.

Das dichte Raster startet mit 1 cm Überlappung. Gemessen wird jeweils nur der erste Tick nach dem Neuaufbau, zwei Aufwärmdurchläufe und neun Messungen. Bei 5.000 Kisten entstehen dabei 19.577 neue Kontaktpaare. Für die anderen Szenen folgen 120 Messticks auf 90 Aufwärmticks in Ruhe bzw. 30 bei Bewegung. Die Zahl der Testkörper schließt das zusätzliche Fahrzeug bei Kugelregen und Kistenwand aus. Die Wandfahrt erzeugte acht Brüche. Die Matrixmessung exportiert auch schlafende Körper vollständig. Der Playground spart sich diesen Export bei vollständig ruhendem Lasttest nach dem letzten Interpolationsschritt.

| Aufbau | Anzahl | Tick vorher p50 | vorher p95 | Tick nachher p50 | nachher p95 | Export nachher p50 |
|---|---:|---:|---:|---:|---:|---:|
| Dichtes Raster | 100 | 0,4722 | 1,3714 | 0,4682 | 0,6179 | 0,0166 |
| Dichtes Raster | 500 | 5,7861 | 7,4077 | 1,2431 | 1,6375 | 0,0257 |
| Dichtes Raster | 1000 | 8,8344 | 9,9798 | 2,3898 | 3,0161 | 0,0418 |
| Dichtes Raster | 5000 | 266,1750 | 278,8854 | 13,9465 | 16,9848 | 0,1524 |
| Ruhe | 100 | 0,0127 | 0,0190 | 0,0006 | 0,0007 | 0,0030 |
| Ruhe | 500 | 0,0759 | 0,0839 | 0,0020 | 0,0022 | 0,0131 |
| Ruhe | 1000 | 0,1680 | 0,1885 | 0,0044 | 0,0047 | 0,0258 |
| Ruhe | 5000 | 1,1533 | 1,7134 | 0,0279 | 0,0356 | 0,1337 |
| Kugelregen | 100 | 0,0578 | 0,0763 | 0,0610 | 0,0953 | 0,0030 |
| Kugelregen | 500 | 0,3350 | 0,4191 | 0,3448 | 0,3965 | 0,0133 |
| Kugelregen | 1000 | 0,6726 | 0,7265 | 0,7054 | 0,9310 | 0,0265 |
| Kugelregen | 5000 | 4,2556 | 5,3203 | 4,3149 | 4,7920 | 0,1329 |
| Kistenwand | 240 | 0,2587 | 0,4390 | 0,1750 | 0,2673 | 0,0068 |

Die größte Änderung betrifft den ersten Tick mit vielen Kontaktanfängen. Beim Kugelregen mit 5.000 Körpern ist der Median leicht gestiegen, während p95 sank. Ein einzelner dichter Tick kann auch nach der Optimierung das Zeitbudget von 16,67 ms überschreiten.

### Playground in Edge

`node tools/load90-browser.mjs` bei laufendem Vite-Server, gleiche CPU und Betriebssystem, Edge 159.0.4402.55 über Playwright im Headless-Modus, RTX 4060 Ti über ANGLE D3D11, Fenster 1360 × 900, Zeichenfläche 1060 × 862. Die Bildabstände stammen aus requestAnimationFrame. Die Simulation läuft mit 60 Hz. Die Bildrate beschreibt die Browseraufrufe und ist keine Messung der tatsächlichen Bildausgabe am Monitor. Die Messung der Wand startet ab Tick 60 mit gedrücktem W, der Kugelregen beim Start der Simulation.

| Szene | Frames | Ø FPS | Bildabstand p95 ms | p99 ms | Simulation p95 ms/Frame | Transfer p95 ms/Frame |
|---|---:|---:|---:|---:|---:|---:|
| Kistenwand | 180 | 240 | 4,265 | 4,315 | 0,255 | 0,030 |
| Kugelregen 100 | 180 | 240 | 4,260 | 4,305 | 0,090 | 0,030 |
| Kugelregen 500 | 180 | 240 | 4,265 | 4,315 | 0,380 | 0,055 |
| Kugelregen 1.000 | 180 | 240 | 4,250 | 4,290 | 0,670 | 0,075 |
| Kugelregen 5.000 | 720 | 235,1 | 4,275 | 8,340 | 5,345 | 0,265 |

Im kurzen 5.000er-Lauf lag der größte gemessene Bildabstand bei 8,39 ms. Die Ergebnisse gelten für diese Hardware und die genannten Szenen.

## Phase 87 · Stapel und Reibung am 18.12.2026

Windows x64 10.0.26300, AMD64 Family 25 Model 33, Node 25.8.1, WASM-Release ohne Renderer. Fünf simulierte Sekunden mit Ruhefunktion, Erdschwere und ebenem Boden. Gemessen wurde die Absenkung der obersten Kiste gegenüber der Anfangsposition.

| Vier drehbare Würfel mit je 1 m Kantenlänge bei 60 Hz | Phase 86 | Phase 87 |
|---|---:|---:|
| Je 1 kg | 25,7 mm | 5,1 mm |
| 9, 6, 3, 1 kg von unten | 21,8 mm | 4,1 mm |
| 1, 2, 4, 8 kg von unten | 42,0 mm | 10,3 mm |

Die Würfel standen anfangs zentriert aufeinander, Reibwert 0,65, Rückprall 0. Bei 60 und 120 Hz schlief zuvor je eine Kiste, danach jeweils der ganze Stapel.

Im Playground-Szenario `stacks` mit 1,2 m Kantenlänge betrug die größte Absenkung 10,3 mm bei 60 Hz und 5,5 mm bei 120 Hz. Alle 14 Körper blieben in den nächsten fünf Sekunden unverändert. Zwei Kisten mit 4 m/s Anfangsgeschwindigkeit glitten bei 60 Hz mit Reibwert 0,15 rund 5,47 m und mit 0,8 rund 1,05 m. Die Tests unter `node --test packages/engine-runtime/test/physics.test.ts` prüfen das Szenario bei beiden Tickraten. Die Messung betrifft die Stabilität und lässt keine Aussage zur Rechenzeit zu.

## Phase 79 · Radeffekte am 18.12.2026

Windows x64, Ryzen 7 5700X, GeForce RTX 4060 Ti über ANGLE D3D11, Edge 159.0.4402.55, Node 25.8.1. Produktionsbuild, feste Kamera in Racing, Fenster 1100 × 660, Zeichenfläche 800 × 591 ohne MSAA, Profil Hoch. Nach 60 beschleunigten Ticks pausiert und acht Bilder aufgewärmt. GPU-Zeit der ganzen Szene mit ausgeblendeten und eingeblendeten Radeffekten. WebGL-Zeitabfragen über je acht Renderdurchläufe in wechselnder Reihenfolge, pro Bild umgerechnet, Median aus 15 Gruppen.

| Szene | Spursegmente | Radpartikel | GPU aus / an in ms | Draw Calls mit Effekten |
|---|---:|---:|---:|---:|
| Mischbelag trocken | 79 | 12 | 0,372 / 0,386 | 34 |
| Mischbelag Regen | 75 | 47 | 0,387 / 0,378 | 34 |
| Rampe trocken | 0 | 0 | keine aktiven Effekte | 32 |
| Rampe Regen | 0 | 50 | 0,150 / 0,215 | 33 |

Die Streuung begrenzt die Aussagekraft kleiner Differenzen. Der Test misst die Darstellung eines festen Zustands. Die CPU-Aktualisierung der Partikel ist ausgeklammert. Nach 220 Ticks waren die Hashes bei Trockenheit und Regen je Strecke gleich. Auf der Rampe entstanden während 52 unbelasteter Ticks keine Segmente. Auf dem Mischbelag lagen die ersten Spuren nur auf Gras. Nach längerem Drift war der Ringpuffer mit 1.024 Segmenten gefüllt. Ein Positionssprung um 20 m leerte beide Puffer.

Nach dem Demo-Build aus dem Projektstamm in PowerShell `$env:KERN_GPU="1"` setzen und `node examples/web-demo/renderer76.mjs tyres` starten. Ergebnisse unter `.engine/renderer79`. Der Modus `tyres-dev` prüft mit laufendem Playground zusätzlich die beiden Schalter. `node tools/wheels74-browser.mjs` prüft den Replay-Sprung und die Fahrt in Kern Valley.

## Phase 78 · Oberflächen am 18.12.2026

Windows x64, Ryzen 7 5700X, GeForce RTX 4060 Ti über ANGLE D3D11, Edge 159.0.4402.55, Node 25.8.1. Produktionsbuild, Fenster 1100 × 660, Zeichenfläche 800 × 591 ohne MSAA. Racing mit fester Kamera, Profil Hoch, Schatten an, Bloom und Partikel aus. Nach 12 Aufwärmbildern 30 Bildabstände in der pausierten Szene. In allen Varianten 19 Geometrien und 3 Texturen.

| Licht und Wetter | Bildabstand p50 / p95 in ms | Draw Calls | GPU trocken in ms | GPU nass in ms | GPU nass mit Reflexion in ms |
|---|---:|---:|---:|---:|---:|
| Mittag klar | 4,160 / 4,220 | 30 | 0,286 | 0,274 | 0,298 |
| Mittag Regen | 4,165 / 4,215 | 30 | 0,236 | 0,227 | 0,282 |
| 17.30 Uhr klar | 4,165 / 4,290 | 31 | 0,235 | 0,194 | 0,253 |
| 17.30 Uhr Regen | 4,165 / 4,270 | 31 | 0,218 | 0,256 | 0,250 |

Die drei GPU-Spalten zeigen die gesamte Szene bei jeweils festem Wetter. Nur Nässe und Reflexion im Shader wurden für diese Messung gezielt überschrieben. WebGL-Zeitabfragen über je acht Renderdurchläufe, auf ein Bild umgerechnet, Median aus 15 Gruppen mit rotierender Reihenfolge. Die Schwankungen erlauben keine verlässliche Aussage über kleine Mehrkosten. Die vier Fahrproben mit identischer Eingabe erreichten nach 180 Ticks jeweils `692a5962c45411cf`.

Im Projektstamm nach dem Demo-Build in PowerShell `$env:KERN_GPU="1"` setzen und `node examples/web-demo/renderer76.mjs materials` ausführen. Bilder und JSON landen in `.engine/renderer78`. Mit laufendem Playground prüft `dev` die Beläge, Wetterwechsel, Profilgrenzen und die Zuordnung in Kern Valley. `node tools/wheels74-browser.mjs` vergleicht die trockene Aufnahme und die Wiedergabe im Regen am selben Flugtick.

## Phase 77 · Tageslicht auf der RTX 4060 Ti am 18.12.2026

Windows x64, Ryzen 7 5700X, NVIDIA GeForce RTX 4060 Ti über ANGLE D3D11, Edge 159.0.4402.55, Node 25.8.1. Produktionsbuild, Fenster 1100 × 660, Zeichenfläche 800 × 591 ohne MSAA, Hoch, klare Sicht, feste Kameras wie in Phase 76. Vergleich mit dem Build von `c714cd2` auf derselben GPU. Je 12 Aufwärmbilder und 30 Messbilder in pausierter Szene mit Schatten und ohne Bloom. Alle drei Start-Hashes identisch.

| Szene | Bildabstand p50 vorher → jetzt in ms | p95 jetzt in ms | Draw Calls ohne Effekte / mit Schatten / zusätzlich Bloom | Schattenpass in ms | Bloom-Pässe in ms |
|---|---:|---:|---:|---:|---:|
| Racing | 4,165 → 4,170 | 4,270 | 23 / 37 / 39 | 0,232 | 0,063 |
| Parcours | 4,170 → 4,165 | 4,245 | 17 / 26 / 28 | 0,043 | 0,029 |
| Stress mit 1000 Objekten | 4,165 → 4,160 | 4,415 | 9 / 10 / 12 | 0,082 | 0,050 |

Die letzten beiden Spalten sind Mediane aus je 30 separaten WebGL-Zeitabfragen mit beiden Effekten aktiv. Gemessen wurden der Aufruf der Schattenkarte und die beiden Vollbildpässe. Das Zeichnen der Szene in den HDR-Puffer ist im Bloom-Wert nicht enthalten. Die Gesamtläufe schwankten selbst bei 15 Gruppen mit je zwölf Renderdurchläufen. Aus Differenzen der Gesamtzeiten lässt sich kein verlässlicher Geschwindigkeitsgewinn ableiten. Die Bildabstände unterliegen dem Takt des Browsers.

Zum Nachmessen in PowerShell im Projektstamm `$env:KERN_GPU="1"` setzen. Mit dem Phase-76-Build in `examples/web-demo/dist` zuerst `node examples/web-demo/renderer76.mjs before` ausführen. Nach dem neuen Build mit `effects` messen. Der Modus `dev` prüft auf Port 5173 die Profilgrenzen, die Projektion bei fünf Kameraschritten um je 0,0005 m und die Nebeldistanzen für alle Wetterlagen. Die Dateien liegen in `.engine/renderer77-gpu`. Für Hardwaremessungen die gemeldete GPU prüfen.

## Phase 76 · Three.js vor und nach der Umstellung am 18.12.2026

Windows x64, AMD Ryzen 7 5700X, Node 25.8.1, Edge 159.0.4402.55 mit SwiftShader ohne MSAA für die Bildauslese. Produktionsbuild, Fenster 1100 × 660, Zeichenfläche 800 × 591, Profil Hoch, pausierter Startzustand mit festen Kameras. Je ein Lauf mit 12 Aufwärmbildern und 30 Messbildern. Links steht Phase 75 (`d021f6d`), rechts Phase 76.

| Szene | Draw Calls | Dreiecke | Geometrien | Texturen | Bildzeit p50 in ms | p95 in ms | CPU für Renderaufruf p50 in ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| Racing | 82 → 36 | 21850 → 21850 | 42 → 19 | 3 → 3 | 33,34 → 41,67 | 37,51 → 45,84 | 1,04 → 1,36 |
| Parcours | 76 → 25 | 5888 → 5900 | 42 → 16 | 4 → 4 | 37,50 → 41,67 | 37,51 → 45,85 | 1,16 → 1,27 |
| Stress mit 1000 Objekten | 10 → 10 | 193106 → 193106 | 10 → 10 | 4 → 3 | 54,17 → 62,51 | 58,34 → 66,68 | 0,83 → 0,91 |

Die Zähler stammen aus `renderer.info` einschließlich Schattenpass. Die Ressourcen sind Objektzahlen. Gruppierte Objekte werden gemeinsam auf Sichtbarkeit geprüft, im Parcours kamen zwölf Dreiecke hinzu. Alle drei Start-Hashes stimmen überein. Mittlere absolute Abweichung pro RGB-Kanal auf der Skala 0–255 in Tabellenreihenfolge rund 0,028 / 0,0006 / 0. Die Bildzeiten stiegen auch in der bereits instanzierten Stressszene. Der Einzelvergleich mit Software-Rendering belegt weniger Zeichenaufrufe, ein FPS-Gewinn auf der GPU bleibt offen.

Aus dem Projektstamm `node examples/web-demo/renderer76.mjs before` mit dem alten Demo-Build in `dist` ausführen. Anschließend in `examples/web-demo` mit `npm run build` neu bauen und aus dem Stamm das Skript mit `after` starten. PNGs und JSON liegen lokal in `.engine/renderer76`. Der Modus `dev` prüft mit laufendem `npm run dev` auf Port 5173 zusätzlich Profilwechsel, Neuladen, Fenstergröße, Kamerafahrt, Szenenwechsel und Abbau. Nach drei Runden Racing → Parcours → Stress jeweils zehn Geometrien und drei Texturen. Der Test nutzt wie die Fahrtests das lokal installierte Playwright aus dem benachbarten Shooter-Projekt lesend.

## Phase 71 · Live-Profiler und Referenzlauf am 18.12.2026

In `examples/web-demo` mit `npm run dev` starten. Im [Playground](http://127.0.0.1:5173/?run) rechts den Live-Profiler öffnen. Die weiße Linie markiert 1000/60 ms. Orange Balken liegen darüber. Ein einzelner Überschritt kann durch die Taktung des Browsers entstehen. Der Verlauf umfasst bis zu 240 sichtbare Bilder. Anhalten friert nur die Messung ein. Szenenwechsel, Wechsel zwischen Play und Pause, Reset und Tickratenwechsel leeren sie. JSON enthält Einzelbilder mit Tick und Zusammenfassung.

Bildabstand misst den Abstand der Animationscallbacks. Die CPU-Spalten erfassen Update, Transfer, Anwendung auf die Szene und Renderaufruf. Eingabe, Kamera, UI und Wartezeit sind darin nicht vollständig enthalten. GPU-Zeiten kommen asynchron über WebGL-Timerabfragen. Bis zu acht Abfragen bleiben offen. Fehlende Ergebnisse bleiben im Export `null` und fehlen in den Perzentilen. WASM bezeichnet die Größe des linearen Speichers. Draw Calls, Dreiecke und Speicher zeigen das letzte Bild. Der Profiler selbst erzeugt Messaufwand.

Browserprüfung bei laufendem Entwicklungsserver aus dem Projektstamm mit `node tools/profile71-browser.mjs` (Playwright aus dem benachbarten Shooter-Projekt, nur lesend). Edge mit SwiftShader prüfte Aufnahme, Anhalten, JSON, Leeren, Fortsetzen und Reset. Für Aussagen über Hardware-GPUs ist ein eigener Lauf erforderlich.

### Node-Referenz

Nach dem Release-Build im Projektstamm mit PowerShell ausführen. Für spätere Vergleiche die erste Datei aufbewahren.

```powershell
node tools/profile71.ts | Out-File -Encoding utf8 kern-referenz.json
node tools/profile71.ts kern-referenz.json
```

Windows x64, Ryzen 7 5700X, Node 25.8.1, Release-WASM mit SHA-256 `f7605cec7ccdd8880de69d236f3edf2354ac9b9749d136e58ace6ba8d9ef8b67`. Separater Lauf nach den Tests. Ein vollständiger Vorlauf, dann fünf Durchläufe mit je 300 Aufwärm- und 1.200 Messticks bei 60 Hz. Jede Spalte ist der Median der fünf jeweiligen Laufperzentile. Stichproben sind Mittelwerte aus zehn Aufrufen. Einheiten in ms pro Aufruf.

| Messung | p50 | p95 | p99 |
|---|---:|---:|---:|
| 1.000 Schwarmobjekte, Simulation | 0,0554 | 0,0701 | 0,0805 |
| Schwarm, Matrizen synchronisieren | 0,0388 | 0,0476 | 0,0690 |
| 64 Fahrzeuge, Eingabe und Simulation | 0,0076 | 0,0105 | 0,0159 |
| Fahrzeuge einschließlich Transfer und Positionszugriff | 0,0105 | 0,0156 | 0,0241 |

Schwarm mit Seed 71 und Endhash `e14552c8cb0a8f96`. Fahrzeuge verwenden die feste Lenk-, Gas- und Bremsfolge aus `benchVehicles`. Nur der Schwarm prüft den Endhash. Der Vergleich verlangt gleiche Konfiguration, Plattform, Architektur, CPU, Node-Version und Schwarmhash. Positive Prozentwerte bedeuten längere Laufzeiten. Die WASM-Prüfsumme darf sich ändern. Die Tests messen weder Bildrate noch komplette Spielszenen.

## Phase 70 · Serverleistung am 18.12.2026

Windows, AMD Ryzen 7 5700X, Node 25.8.1 und lokaler Rust-Release-Build. Racing 5dfc3d7 → e03fe17, Shooter 568406c → 5757444. [Testaufbau und Befehle](phase-70.md). Alle Clients und der jeweilige Server liefen auf derselben Maschine. Je Lauf 120 Nachrichten pro Client über rund sechs Sekunden nach dem Countdown. Drei Durchläufe pro Version in der Reihenfolge alt/neu, neu/alt, alt/neu. Die Tabelle zeigt Mediane der Laufwerte.

| Messwert | Racing, 4 Räume, 12 Clients | Shooter, 64 Räume, 128 Clients |
|---|---:|---:|
| Bestätigung p50 | 31,20 → 31,43 ms | 3,21 → 3,00 ms |
| Bestätigung p95 | 33,41 → 33,47 ms | 4,71 → 4,38 ms |
| Bestätigung p99 | 34,22 → 46,89 ms | 5,55 → 5,50 ms |
| CPU-Zeit pro Messfenster | 1.906 → 1.578 ms | 1.594 → 1.688 ms |
| Arbeitsspeicher am Ende | 244,8 → 243,9 MiB | 26,0 → 26,5 MiB |
| Einzeln bestätigte Sequenzen über alle Läufe | 4.093 → 4.248 von 4.320 | 46.080 → 46.080 von 46.080 |

**Racing.** 120 Hz in allen sechs Läufen. CPU-Zeit und Speicher umfassen Server, Worker und synthetische Clients im selben Node-Prozess. Die CPU-Zeit streute stark (1.062–1.984 ms vorher). Die gemessene Einsparung von 17,2 % im Median lässt sich deshalb nicht allein dem Server zuordnen. Das p99 stieg trotz annähernd gleicher p95-Zeit. Die Eingaben und die regulären Spielstände haben denselben Takt von 50 ms, weshalb die zeitliche Lage der Sendungen die Wartezeit beeinflusst. Bestätigt wird jeweils die neueste Eingabe. Überholte Sequenzen zählen nicht als Einzelbestätigungen. Alle Clients erreichten die letzte Sequenz und alle Räume wurden freigegeben.

**Shooter.** Der Windows-Prozesszähler erfasst nur den Rust-Server. Jede Nachricht enthielt fünf Bewegungsschritte mit neutraler Steuerung, ohne Schüsse. Die mittlere Last betrug rund 2.560 Nachrichten pro Sekunde. Alle Eingaben erhielten eine Bestätigung. Bei um 7,0 % kürzerem p95 stieg die CPU-Zeit im Median um 5,9 % und der Arbeitsspeicher um 0,5 MiB. Ein neuer Lauf erreichte 7,54 ms p95. Die CPU-Zeiten von 1.016–1.953 ms vorher und 1.078–2.219 ms nachher überlappen deutlich.

### Racing mit allen 16 Räumen

Vier Läufe pro Version mit je 48 Clients über den lokalen Raumserver, ohne öffentliche Ticketvergabe. Alle acht Läufe erreichten 120 Hz. Die CPU-Zeit im Testprozess sank im Median von 8.368 auf 5.039 ms (−39,8 %), der Speicher von 742,7 auf 719,2 MiB (−23,4 MiB anhand der ungerundeten Werte). Die CPU-Spanne war mit 2.156–12.454 ms bzw. 2.407–7.530 ms groß. Die Messung belegt keinen festen Faktor für die Serverkapazität.

Die Bestätigungszeiten stiegen von 33,16 auf 34,21 ms im Median, von 53,87 auf 57,86 ms beim p95 und von 65,53 auf 66,43 ms beim p99. Von 23.040 Eingaben je Version wurden 21.996 bzw. 22.212 einzeln bestätigt. Alle Clients erreichten die letzte Sequenz. Nach dem Verlassen waren alle Räume frei.

Diese kurzen Lastfenster prüfen weder eine mehrstündige Speicherentwicklung noch reale Internetlatenzen. Die Grenze von 512 Duellräumen wurde mit einem Belegungstest geprüft. Die aktive Lastmessung umfasste 64 Duelle. Die höhere Bestätigungszeit bei voller Rennbelegung und die Streuung der CPU-Zeit bleiben offen.

## Phase 69 · Multiplayer am 18.12.2026

Windows, AMD Ryzen 7 5700X, Node 25.8.1. Lokale Tests mit Edge und zwei Clients je Spiel über Loopback. [Methodik und Kompatibilität](phase-69.md). Alle Byteangaben betreffen die JSON-Nutzdaten des jeweiligen Nachrichtentyps vor WebSocket-Framing, TLS und eventueller Kompression.

### Racing

`node tools/network69.mjs` simuliert zehn Sekunden mit 120 Eingabeabfragen pro Sekunde, gehaltenem Gas und wechselnder Lenkung alle 61 Schritte. Referenz ist der bisherige Sendeabstand von 32 ms. Das Modell nimmt an, dass der Transport Pakete sofort annimmt.

| Messgröße | Phase 68 | Phase 69 |
|---|---:|---:|
| Eingabepakete | 300 | 109 |
| Eingabedaten | 9.562 Byte | 3.404 Byte (−64,4 %) |
| Mittlere Wartezeit bis zum Versand bei 20 Lenkzuständen | 12,5 ms | 4,2 ms |
| Maximale Wartezeit in dieser Folge | 25,0 ms | 8,3 ms |
| Darstellungsverzug bei konstanten 20 m/s | 71,6 ms | 63,3 ms |

Der letzte Wert nutzt 100 Aktualisierungen pro Sekunde über zehn Sekunden mit einer Sekunde Aufwärmzeit und alle 50 ms einer neuen Position ohne Transportzeit. Der Vergleichswert verwendet die alte exponentielle Glättung. Eine Verkürzung des Puffers auf 38 ms hätte bei 1.160 von 5.800 Abfragen eine Vorhersage erfordert. Die ausgelieferte Version behält deshalb 50 ms bei. Der Browserlauf mit Wiederverbindung erfasste 107 Eingabepakete mit 3.299 Byte. Die prozentuale Einsparung stammt ausschließlich aus der reproduzierbaren Eingabefolge.

### Shooter

Im lokalen Duell wurden alle 1.245 Bewegungspakete im neuen Format übertragen. Dieselben Daten nach Rekonstruktion im bisherigen kompakten Format belegten 1.114.352 Byte gegenüber 631.420 Byte auf der neuen Verbindung (−43,3 %). Die Einsparung hängt von der Anzahl und Ähnlichkeit der Eingaben ab. Sie gilt weder für die gesamte Verbindung noch für Serverantworten.

Bei 50 ms Paketabstand sinkt der Wiedergabepuffer nach dem Einlaufen auf einer gleichmäßigen Testverbindung von 55 auf 51 ms. Im synthetischen Test mit 20 bzw. 60 ms variabler Verzögerung blieb er im Mittel bei 72,0 bzw. 106,4 ms wie zuvor. Bei jeweils 5.800 Abfragen lagen unverändert null bzw. eine hinter der letzten verfügbaren Position. Die Messungen treffen keine Aussage über den Internet-Ping.

## Phase 68 · Bildzeiten auf Low am 18.12.2026

Windows, AMD Ryzen 7 5700X, GeForce RTX 4060 Ti, Edge 159.0.4402.55 Headless mit ANGLE und Direct3D 11. Lokales Vite, 1920 × 1080, intern 1440 × 810. Ohne VSync und Browserlimit. Racing 6a9b83b → 4643be7, Shooter 5484d63 → c953663. [Versuchsaufbau und Befehle](phase-68.md)

### Arbeit bei gleicher Darstellung

`node tools/render-visibility.mjs` mit Node 25.8.1. In der Testszene mit 1.000 Instanzen eines bestehenden Alpine-Modells und 120 Bildern wechselte die Kamera jedes zweite Bild. 120.720 → 60.360 Kugelprüfungen, bei exakt gleichen sichtbaren Instanzmatrizen. Die Einsparung hängt von der Zahl wiederholter Kamerapositionen ab. Bei durchgehend bewegter Kamera greift diese Wiederverwendung nicht.

Beim Shooter wurden die lokalen Matrixberechnungen im Teilbaum der Ego-Waffen inklusive Szenenwurzel gezählt. Mit den Modellen 0, 1 und Messer sank die Zahl für die aktive erste Waffe von 138 auf 10. Das ist nur ein Ausschnitt der gesamten Szene. Die Tests messen keine GC-Pausen.

### Aktive Szenen

Pro Spiel drei Messpaare mit je zehn Sekunden pro Version, Reihenfolge alt/neu, neu/alt, alt/neu. Glacier Pass ab Tick 600 mit fünf festen KI-Gegnern und Gas, Schießstand nach fünf Sekunden mit Seitwärtsbewegung und Schießen. Die Tabelle vergleicht Mediane je Version. Der 1%-Low ist der Kehrwert der mittleren Dauer des langsamsten Prozents der Bilder. CPU-Zeiten umfassen Wartezeiten des Zeichen-Callbacks. Die Messfenster sind länger als die in Phase 67 dokumentierten vier Sekunden. Für den Vergleich wurde die Referenz erneut gemessen.

| Median | Racing | Shooter |
|---|---:|---:|
| FPS | 316,0 → 320,3 (+1,4 %) | 1596,3 → 1777,2 (+11,3 %) |
| 1%-Low in FPS | 131,1 → 150,3 (+14,6 %) | 443,0 → 491,4 (+10,9 %) |
| Bildzeit p95 | 4,8 → 4,8 ms | 0,9 → 0,8 ms |
| CPU-Median | 2,7 → 2,6 ms | 0,3 → 0,2 ms |
| CPU p95 | 4,2 → 4,2 ms | 0,4 → 0,4 ms |
| GPU-Median | 1,452 → 1,468 ms | 0,233 → 0,229 ms |
| Automatische Prüfung | REPEAT | OK |

**Racing.** Die FPS änderten sich innerhalb der Messpaare um +1,62 %, +1,37 % und −2,67 %. Gleichzeitig reichte die Referenz von 214 bis 387 FPS. Das überschreitet die erlaubte Streuung von 15 %. Die Änderungen der 1%-Lows je Paar betrugen −0,90 %, +14,64 % und +2,53 %. Ein stabiler Vorteil ist nicht belegt.

**Shooter.** Innerhalb der Paare änderten sich die FPS um −2,60 %, +17,19 % und +11,33 %. Die 1%-Lows änderten sich um −13,43 %, +17,15 % und +4,45 %. Das erste Paar fiel schlechter aus. Der Schießstand erlaubt keine Hochrechnung auf eine Online-Partie. Die CPU-Mediane sind nahe der Zeitauflösung von 0,1 ms.

Bei Racing wurden vor der Messung 40 → 42 WebGL-Programme verknüpft, beim Shooter jeweils 27. In keinem der zwölf aktiven Messfenster kam eine weitere Verknüpfung hinzu. Späte Verknüpfungen erklären die Schwankungen in diesen Szenen daher nicht. Andere Effekte, Karten und Treiber können abweichen.

### Stand und Bildvergleich

Drei Fenster zu je 1.200 Bildern pro Version. Racing ohne Gegner erreichte 518 → 573 FPS (+10,6 %), 233 → 232 beim 1%-Low und 2,7 → 2,6 ms p95. Der Rückgang aus dem letzten Standtest trat hier nicht erneut auf. Der Shooter erreichte 2172 → 2360 FPS (+8,7 %), 1333 → 1165 beim 1%-Low (−12,6 %) und 0,6 → 0,6 ms p95. Beide Prüfungen bestanden die Grenzwerte. Beim Shooter bleibt der niedrigere 1%-Low im Stand offen.

Im Bildvergleich auf Low überschritten 0,32 % der Racing-Pixel und 0,035 % der Shooter-Pixel eine mittlere Kanalabweichung von 32. Die Grenze liegt bei 8 %. Geprüft wurde eine Ansicht je Spiel.

## Phase 67 · Puffer und Transformationen am 18.12.2026

Windows, AMD Ryzen 7 5700X, GeForce RTX 4060 Ti, Edge 159.0.4402.55 Headless mit ANGLE und Direct3D 11. Vite lokal, 1920 × 1080, Low intern 1440 × 810. Ohne VSync und Browserlimit. Racing f5e70e1 → 6a9b83b, Shooter 9990cc7 → 5484d63. [Versuchsaufbau](phase-67.md)

### Einzelvergleich der Grafikprofile

Je vier Sekunden ab Tick 600 auf Glacier Pass mit fünf KI-Fahrzeugen und gleicher Startaufstellung. Im Shooter nach fünf Sekunden im Schießstand seitwärts gelaufen und geschossen. Die Werte sind jeweils ein Paar pro Profil. Die Reihenfolge wechselt pro Profil. 1%-Low ist der Kehrwert der mittleren Dauer des langsamsten Prozents der Bilder. Die CPU-Spalte misst die Dauer des Zeichen-Callbacks inklusive Wartezeiten. GPU-Zeiten stammen aus WebGL-Timerabfragen. Keine ungültigen Abfragen in diesen 16 Läufen.

| Spiel und Profil | FPS | 1%-Low | p95 Bild in ms | CPU Median in ms | GPU Median in ms |
|---|---:|---:|---:|---:|---:|
| Racing Low | 279 → 217 | 173 → 132 | 4,6 → 6,5 | 3,2 → 4,1 | 2,02 → 2,44 |
| Racing Medium | 169 → 210 | 82 → 130 | 8,9 → 6,7 | 5,0 → 4,1 | 3,27 → 2,76 |
| Racing High | 289 → 309 | 155 → 137 | 5,1 → 4,4 | 3,0 → 2,8 | 1,97 → 1,77 |
| Racing Ultra | 261 → 289 | 153 → 153 | 5,2 → 5,1 | 3,4 → 2,9 | 2,11 → 1,87 |
| Shooter Low | 1782 → 1838 | 608 → 637 | 0,8 → 0,7 | 0,2 → 0,2 | 0,24 → 0,24 |
| Shooter Medium | 1677 → 1703 | 574 → 563 | 0,8 → 0,8 | 0,3 → 0,3 | 0,39 → 0,39 |
| Shooter High | 1249 → 1708 | 379 → 361 | 1,2 → 0,8 | 0,4 → 0,3 | 0,49 → 0,47 |
| Shooter Ultra | 1562 → 1693 | 542 → 546 | 0,9 → 0,8 | 0,3 → 0,3 | 0,49 → 0,48 |

Die Einzelwerte schwanken stark. Auf High fällt in beiden Spielen der 1%-Low trotz höherer durchschnittlicher FPS. Der Schießstand ist eine einfache Szene. Diese Werte lassen keine Aussage zu vollen Online-Partien oder der Bildwiederholfrequenz eines Monitors zu.

### Getrennte Messungen der Renderarbeit

Beim Abschalten der Radbündelung auf Racing Low stiegen die Zeichenaufrufe von rund 384 auf 439, ohne gebündeltes Dekor auf 425. Ohne Sichtprüfung waren es 385, ohne Shader-Vorbereitung ebenfalls 385. Die Bildraten der beiden instrumentierten Referenzläufe lagen bei 179 und 206 FPS, ohne Radbündelung einmalig bei 302 FPS. Eine geringere Zahl von Aufrufen belegt hier keinen Zeitgewinn. Die beiden Bündelungen bleiben aktiv. Die Simulation kostete im ersten Referenzlauf im Mittel 0,20 ms gegenüber 3,92 ms im Welt-Zeichenaufruf. Fahrmodell und KI blieben unverändert.

Node 25.8.1, `node tools/render-workloads.mjs`, Median aus neun Durchgängen nach drei Aufwärmrunden mit wechselnder Reihenfolge. Je 12.000 Fahrzeuganimationen und 100.000 Aktualisierungen der leeren Trefferwolke. Während der lokalen Testserie gemessen, daher nur als Größenordnung zu lesen.

| Funktion | Vorher in µs | Nachher in µs |
|---|---:|---:|
| Lenken und Rollen | 2,83 | 1,48 |
| Unveränderte Radstellung | 2,96 | 0,78 |
| Leere Trefferwolke | 0,31 | 0,04 |

240 Fahrzustände ergaben identische Instanzmatrizen. Die über Teilupdates rekonstruierten Reifenspuren entsprachen über 810 Schritte mit zwei Pufferumläufen, Sprung und Reset der Referenz. Für sieben Trefferpartikel sank der zur Aktualisierung markierte Bereich der Matrix- und Farbpuffer von 4.864 auf 532 Byte.

### Pufferupdates im Browser

Mit separater Instrumentierung auf Low sank die Datenmenge pro Bild bei Racing von 52.877 und 52.666 auf 26.090 Byte (rund −51 %). Im Shooter sank sie von 5.570 auf 3.077 Byte (−45 %), auf High von 5.850 auf 3.321 Byte (−43 %). Das sind WebGL-Teilupdates ohne Texturen und Erstbelegung. Die Datenmenge hängt auch vom sichtbaren Bildausschnitt ab. Für Racing High liegt nur der neue Wert von 26.137 Byte vor.

### Wiederholungen auf Low

Die erste Messung aus der Tabelle und zwei weitere Durchläufe ergeben pro Version drei Werte. Reihenfolge alt/neu, alt/neu, neu/alt. Der automatische Vergleich meldet bei beiden Spielen **REPEAT**, weil einzelne FPS-Werte um mehr als 15 % vom Median abweichen. Die Mediane zeigen eine Tendenz, keinen gesicherten Effekt.

| Aktiv, Median | Racing | Shooter |
|---|---:|---:|
| FPS | 236,8 → 255,0 (+7,7 %) | 1321,8 → 1286,4 (−2,7 %) |
| 1%-Low | 125,3 → 160,1 (+27,8 %) | 438,4 → 389,2 (−11,2 %) |
| Bildzeit p95 | 6,9 → 5,4 ms | 1,0 → 1,0 ms |
| Callback-Median | 3,5 → 3,5 ms | 0,3 → 0,3 ms |
| GPU-Median | 2,235 → 2,088 ms | 0,243 → 0,244 ms |
| FPS-Spanne | 158–279 → 217–278 | 1300–1782 → 1118–1838 |

Die angestrebten 10–20 % weniger Zeit für den gesamten CPU-Callback sind nicht nachgewiesen. Beim Shooter bleibt der Rückgang der 1%-Lows zu prüfen. Beim stehenden Fahrzeug ohne Gegner ergab der erste Vergleich mit drei Fenstern zu je 1.200 Bildern 673 → 659 FPS, 355 → 256 FPS beim 1%-Low und unverändert 2,1 ms p95. Auch hier war die Streuung zu groß (REPEAT).

Beim zweiten Standvergleich ohne feste Fahrzeugstile kam Racing auf 522 → 444 FPS (−14,9 %), 317 → 275 beim 1%-Low und 2,6 → 3,2 ms p95. Die GPU-Zeit stieg von 0,859 auf 1,096 ms bei unverändert 262 Zeichenaufrufen. Die Prüfung meldet erneut REPEAT. Ein Rückgang im Stand ist damit möglich und bleibt offen. Der Shooter erreichte im Stand 1616 → 1657 FPS, 984 → 952 beim 1%-Low und 0,8 → 0,9 ms p95 (OK).

Die Standbilder auf Low bestanden den Bildvergleich. Bei Racing lagen 0,43 % und beim Shooter 0,18 % der Pixel über einer mittleren Kanalabweichung von 32. Die Grenze liegt bei 8 %. Der Vergleich deckt nur jeweils eine Ansicht ab.

## Phase 66 · Renderer am 18.12.2026

Windows, AMD Ryzen 7 5700X, GeForce RTX 4060 Ti, Edge 159.0.4402.55 Headless mit ANGLE und Direct3D 11. Lokales Vite, 1920 × 1080, Low intern 1440 × 810. Ohne VSync und Browserlimit außer beim separaten Limittest. Vergleich Racing 4ceac66 → f5e70e1 und Shooter b80f0e3 → a02ea84. Für die Shooter-Messung lief ein eigener Export des Phase-66-Commits, damit parallel entwickelte Änderungen an Bewegung und Menü den Vergleich nicht beeinflussen. [Anleitung](phase-66.md)

### Vier Sekunden unter Bewegung

Drei Messungen pro Version und Szene, Reihenfolge alt/neu, neu/alt, alt/neu. Mediane, keine Hochrechnung auf andere Hardware. Die Spalte 1%-Low ist der Kehrwert der mittleren Dauer des langsamsten Prozents der Bilder. Die Callback-Zeit umfasst auch Wartezeiten des Browsers. Die GPU-Zeit stammt aus WebGL-Timerabfragen.

| Messgröße | Racing mit fünf Gegnern | Shooter im Schießstand |
| --- | ---: | ---: |
| WebGL-Zeichenaufrufe pro Bild | 481,50 → 385,01 (−20,0 %) | 32,58 → 27,55 (−15,4 %) |
| FPS | 276,3 → 259,0 (−6,3 %) | 904,5 → 947,3 (+4,7 %) |
| 1%-Low in FPS | 153,3 → 150,7 (−1,7 %) | 214,2 → 258,2 (+20,5 %) |
| Bildzeit p95 | 5,2 → 5,2 ms | 1,6 → 1,5 ms |
| Callback-Median | 3,1 → 3,4 ms | 0,5 → 0,5 ms |
| GPU-Median | 1,589 → 1,905 ms | 0,254 → 0,255 ms |
| Automatische Prüfung | REPEAT | OK |

**Racing.** Auf Glacier Pass ab Tick 600 mit identischer Fahrzeugauswahl und KI-Stilen Gas gegeben. Einzelwerte vor der Änderung 319 / 276 / 138 FPS und danach 259 / 310 / 127 FPS. Die Abweichung vom Median überschreitet die festgelegten 15 %. Der geringere Aufwand bei den API-Aufrufen ist reproduzierbar. Eine bessere Bildrate oder eine Beseitigung der früheren Low-Schwankungen ist damit nicht belegt.

**Shooter.** Nach fünf Sekunden in Cala Sol vier Sekunden seitwärts bewegt und die Feuertaste gehalten. Sechs Zielscheiben belegen zusammen einen Mehrfachaufruf. Die deutlich geringere Zahl von Aufrufen lässt die GPU-Zeit praktisch unverändert. Die Werte gelten für den lokalen Schießstand. Online-Duelle und vollständige Rennen wurden funktional getestet.

### Racing Low im Stand

Nach fünf Sekunden und weiteren 480 Aufwärmbildern je Messfenster, drei Fenster mit jeweils 1.200 Bildern, keine Gegner. Vergleich ohne parallel laufende Builds. Im Median 381,3 → 558,1 FPS, 1%-Low 192,0 → 248,4 FPS, p95 4,0 → 2,7 ms und 272 → 262 Zeichenaufrufe. Auch hier meldete die Prüfung REPEAT. Ein früherer Durchgang während paralleler Tests ergab 216,4 → 177,4 FPS. Die gegensätzlichen Ergebnisse erlauben keine verlässliche Aussage zur Wiederherstellung der früheren 640 FPS.

### Bildbegrenzung und Bildvergleich

Bei normaler Synchronisation lieferte Edge rund 239 bis 240 Animationscallbacks pro Sekunde. Jeweils 1,8 Sekunden pro Einstellung, Wechsel über das gespeicherte Grafikmenü. In **beiden** Spielen rund 60,0 / 120,0 / 143,9 FPS, unbegrenzt 240,0 FPS. Die Bildzeiten p95 lagen bei 16,8 / 8,5 / 8,4 bzw. 4,3 ms. 144 FPS teilen die 240-Hz-Ausgabe nicht gleichmäßig. Einzelne Bilder bleiben darum unterschiedlich lange sichtbar. Ein Vorlauf mit deaktivierter Synchronisation und parallelen Builds lieferte nur 44–56 FPS mit aktivem Limit. Der reguläre Lauf wurde ohne parallele Builds und mit Erfassung der tatsächlich verfügbaren Callbacks wiederholt.

Bei der Bildprüfung im Stand lagen 0,225 % der Racing-Pixel und weniger als 0,001 % der Shooter-Pixel über der Differenzschwelle von 32 Farbwerten. Beide Werte liegen unter der Prüfschwelle von 8 %. Der Vergleich deckt die ausgewählten Kamerapositionen ab.

## Phase 65 · CPU und Bildzeiten am 18.12.2026

Windows, AMD Ryzen 7 5700X, GeForce RTX 4060 Ti, Edge 159.0.4402.55 Headless mit ANGLE und Direct3D 11, lokales Vite, 1920 × 1080, Low intern 1440 × 810. Ohne VSync und Browserlimit. Vergleich gegen Racing 48e6087 und Shooter fc5788c. [Aufbau und Kommandos](phase-65.md).

### Einzelne Berechnungen

Node 25.8.1. Median der mittleren Laufzeit pro Vorgang aus neun abwechselnd ausgeführten Durchgängen nach einem Aufwärmdurchgang. Die summierten Ergebnisse stimmten jeweils überein. Das sind isolierte Messungen ohne Zeichnen und Netzverkehr.

| Vorgang | Umfang pro Durchgang | Phase 64 | Phase 65 | Zeitersparnis |
| --- | ---: | ---: | ---: | ---: |
| Kurve auf Glacier Pass | 50.000 Abfragen | 2,67 µs | 1,20 µs | 55,1 % |
| Fahrer und fünf KI-Fahrzeuge | 960 Ticks, alle 240 Ticks Neustart | 73,39 µs | 49,94 µs | 32,0 % |
| Strahl gegen 20 Trainingsziele | 10.000 Abfragen, abwechselnd Treffer und Fehlschuss | 47,48 µs | 44,38 µs | 6,5 % |

### Browser

Je drei Messungen pro Stand, Reihenfolge alt/neu, neu/alt, alt/neu. Die FPS sind gezeichnete Bilder pro Sekunde. Das 1%-Low ist der Kehrwert der mittleren Dauer des langsamsten Prozents der Bilder. Callback-Zeiten enthalten Wartezeiten des Browsers. GPU-Zeiten stammen aus WebGL-Timerabfragen. Jede Tabellenspalte zeigt den jeweiligen Median.

| Szene | FPS | 1%-Low | Callback in ms | GPU in ms | Bewertung |
| --- | ---: | ---: | ---: | ---: | --- |
| Racing im Stand | 418,6 → 408,3 | 148,9 → 167,4 | 1,9 → 2,0 | 1,172 → 1,132 | hohe Streuung |
| Racing mit fünf KI-Fahrzeugen | 113,5 → 147,5 | 82,6 → 103,3 | 7,6 → 6,0 | 4,094 → 3,351 | hohe Streuung |
| Shooter im Training | 869,0 → 868,6 | 221,9 → 227,7 | 0,5 → 0,5 | 0,270 → 0,258 | hohe Streuung |

Die Einzelwerte der Racing-Fahrten reichten von 111,7 bis 202,2 FPS in Phase 64 und von 113,7 bis 218,1 FPS in Phase 65. Die sechs Fahrten endeten zwischen Tick 1084 und 1087. Die Medianwerte der aktiven Szenen beschreiben diese Stichprobe. Wegen der Streuung lässt sich daraus keine sichere FPS-Steigerung für Spieler ableiten.

Im Stand nach 480 Aufwärmbildern jeweils 1.200 Bilder ohne Gegner. 272 Zeichenaufrufe je Bild bei beiden Versionen. Beim Bildvergleich überschritten 0,32 % der Pixel die Differenzschwelle von 32 Farbwerten. Das liegt unter der vorab festgelegten Grenze von 8 %. Animierte Inhalte und HUD sind eingeschlossen.

Mit Bewegung jeweils vier Sekunden ab Tick 600 mit fünf Gegnern und gedrücktem Gas auf Glacier Pass bzw. nach fünf Sekunden im Schießstand mit Seitwärtsbewegung und gedrückter Feuertaste. Ein Vorlauf mit 480 Aufwärmbildern statt festem Startzeitpunkt endete in Racing zwischen Tick 750 und 1045 und verglich damit unterschiedliche Streckenabschnitte. Er wurde verworfen. Die gemessenen Szenen decken weder ein komplettes Rennen noch ein Online-Duell ab.

### Racing Low im Detail

Beim A/B-Test innerhalb einer geladenen Szene wurde nur das Zeichnen der Minikarte umgeschaltet. Mit erzwungenem Neuzeichnen in jedem Bild lagen die Mediane bei 609,8 FPS und 0,849 ms GPU-Zeit. Mit der neuen Logik waren es 618,1 FPS und 0,755 ms. Die 1%-Lows lagen bei 330,6 bzw. 280,4 FPS. Auch diese Reihe überschritt die Streuungsgrenze. Die Minikarte ist ein vermeidbarer Aufwand. Eine alleinige Ursache für den früheren Unterschied von 640 zu 483 FPS lässt sich daraus nicht ableiten.

Ein ergänzender Standvergleich nach fünf Sekunden Wartezeit verwendete je eine geladene Szene mit drei Fenstern zu 1.200 Bildern. Reihenfolge Phase 63 (78ca759), 65, 64. Die Mediane lagen bei 203,7 / 222,6 / 251,8 FPS, die 1%-Lows bei 133,6 / 151,1 / 131,7 FPS. Die neue Version lag in diesem Versuch 9,3 % über Phase 63 und 11,6 % unter Phase 64. Schon ihre drei Fenster streuten von 195 bis 300 FPS. Beide Vergleiche meldeten REPEAT. Der alte absolute Wert von 640 FPS wurde in dieser Reihe auch mit Phase 63 nicht erreicht. Die Behebung des früheren Rückgangs ist damit offen.

## Phase 64 · GPU-Messungen am 18.12.2026

Windows, AMD Ryzen 7 5700X, NVIDIA GeForce RTX 4060 Ti, Edge 159.0.4402.55 Headless mit ANGLE und Direct3D 11. Vite lokal, jeweils leerer Browserkontext. Glacier Pass an der Startlinie ohne Gegner und Cala Sol am Start im Einzelspiel. Vorgängerversionen 78ca759 und e3348e5. [Reproduktion](phase-64.md).

Alle Tabellen zeigen vorher → nachher. GPU-Zeit ist der Median der verfügbaren WebGL-Zeitabfragen pro Zeichen-Callback in ms. FPS bezeichnet die Rate der Animationscallbacks mit Zeichenausgabe. Bei deaktivierter Synchronisation kann diese weit über der Monitorfrequenz liegen. Die Werte hängen auch von GPU-Takt, Scheduling und der Browserlast ab. Kurze Standbilder messen weder ein volles Rennen noch ein Gefecht. Insbesondere spart Racing im Stand mehr Schattenberechnungen als bei hoher Geschwindigkeit.

### Full HD · Hauptlauf mit 1.200 Bildern

Fenster 1920 × 1080, intern auf Low 1440 × 810. Ohne Browserlimit, 480 Aufwärmbilder. Reihenfolge Phase 64 vor Phase 63, jeweils High, Ultra, Medium und Low. Auf Ultra im Shooter lagen 281 gültige GPU-Abfragen für Phase 63 und 1.194 für Phase 64 vor. Der kurze Kontrolllauf zeigt dieselbe Tendenz. Die Messwerte stammen aus jeweils einem Durchlauf pro Profil.

| Szene | GPU ms | GPU p95 ms | FPS | Aufrufe je Bild |
|---|---:|---:|---:|---:|
| Racing Low | 0,721 → 0,915 | 1,198 → 1,708 | 640 → 483 | 272 → 272 |
| Racing Medium | 1,509 → 1,254 | 2,266 → 2,075 | 424 → 424 | 321 → 272 |
| Racing High | 1,414 → 1,191 | 1,961 → 1,974 | 488 → 499 | 322 → 273 |
| Racing Ultra | 1,382 → 1,163 | 1,931 → 1,936 | 501 → 520 | 323 → 274 |
| Shooter Low | 0,229 → 0,241 | 0,679 → 0,577 | 1619 → 1803 | 69 → 31 |
| Shooter Medium | 0,435 → 0,403 | 0,733 → 0,484 | 1424 → 1590 | 83 → 32 |
| Shooter High | 0,612 → 0,505 | 0,732 → 0,607 | 1329 → 1618 | 84 → 33 |
| Shooter Ultra | 0,851 → 0,510 | 0,982 → 0,618 | 1226 → 1574 | 84 → 33 |

Die GPU-Zeit sinkt im Median auf High und Ultra bei Racing um 15,8 und 15,9 Prozent. Die langsamen GPU-Bilder bleiben dort ähnlich teuer. Beim Shooter sinken die Mediane um 17,6 und 40,1 Prozent. Das angestrebte Einsparziel von mindestens 20 Prozent wird im Hauptlauf damit nur beim Shooter auf Ultra erreicht.

**Nachtest für Racing Low und Medium.** Für diese zwei Zeilen wurde nach der letzten Anpassung der Shader-Vorbereitung ein eigener Durchlauf mit 1.200 Bildern durchgeführt, zuerst Phase 63, dann Phase 64. Auf Low bleibt ein Rückgang von 24,6 Prozent bei den FPS. Die Zahl der Aufrufe ist unverändert. Die Ursache ist offen. Medium blieb bei den FPS im Nachtest gleich.

Im ersten langen Lauf mit kompletter Shader-Vorbereitung waren es auf Low 623 → 439 und auf Medium 481 → 437 FPS. Die isolierte Wiederholung ergab 639 → 449 und 496 → 417 FPS. Eine Beschränkung auf das Fahrzeug lieferte zunächst 561 und 486 FPS. Ein zusätzlicher Versuch, den Asphaltfilter auf Low zu reduzieren und die Vorbereitung dort auszulassen, erreichte nur 358 FPS und wurde verworfen. Die folgenden kurzen Kontrollmessungen stammen aus der ersten Fassung mit vollständiger Vorbereitung.

### Full HD · Kontrolllauf mit 180 Bildern

Fenster 1920 × 1080, intern auf Low 1440 × 810. Keine Browserbegrenzung. Erst Phase 63, dann Phase 64. 150 Aufwärmbilder. Auf High im Shooter waren nachher nur 50 Zeitabfragen verfügbar. Bei den übrigen Messungen waren es 146 bis 179. Der längere Lauf unten ist für den Vergleich aussagekräftiger.

| Szene | GPU ms | FPS |
|---|---:|---:|
| Racing Low | 1,057 → 0,999 | 499 → 487 |
| Racing Medium | 1,585 → 0,937 | 458 → 561 |
| Racing High | 1,540 → 1,416 | 479 → 419 |
| Racing Ultra | 1,448 → 1,200 | 461 → 513 |
| Shooter Low | 0,227 → 0,242 | 1422 → 1632 |
| Shooter Medium | 0,446 → 0,406 | 1144 → 1567 |
| Shooter High | 0,706 → 0,511 | 1152 → 1365 |
| Shooter Ultra | 0,859 → 0,516 | 1213 → 1331 |

### Gegenprobe mit normalem Browserlimit und Bildprüfung

Fenster 960 × 600, intern auf Low 720 × 450. 150 Aufwärmbilder und 180 gemessene Bilder. Die FPS lagen meist am Limit von 240. Die GPU-Zeit fiel in mehreren Profilen höher aus, obwohl weniger Zeichenaufrufe nötig waren. Aus dieser Konfiguration lässt sich kein allgemeiner Zeitgewinn ableiten.

| Szene | GPU ms | FPS | Aufrufe je Bild |
|---|---:|---:|---:|
| Racing Low | 1,817 → 2,289 | 236 → 240 | 267 → 267 |
| Racing Medium | 2,353 → 1,902 | 212 → 239 | 316 → 268 |
| Racing High | 1,776 → 2,651 | 233 → 230 | 317 → 269 |
| Racing Ultra | 2,203 → 2,700 | 237 → 240 | 318 → 270 |
| Shooter Low | 1,849 → 2,975 | 240 → 240 | 69 → 31 |
| Shooter Medium | 1,875 → 0,233 | 240 → 240 | 83 → 35 |
| Shooter High | 2,288 → 2,849 | 240 → 240 | 84 → 36 |
| Shooter Ultra | 2,304 → 3,053 | 240 → 240 | 84 → 36 |

Alle acht Bildpaare bestanden den Vergleich. Die mittlere absolute RGB-Abweichung lag auch beim Nachtest unter 2,7 von 255. Bei weniger als 0,6 Prozent der Pixel lag die mittlere Abweichung über 32. Die Prüfung deckt nur die aufgenommenen Ansichten ab.

## Phase 63 · Browsergrafik am 18.12.2026

Windows, AMD Ryzen 7 5700X, Edge 159.0.4402.55 im Headless-Modus mit ANGLE SwiftShader, lokaler Vite-Server, Fenster 960 × 600. Die CPU übernimmt hier die Grafik. Die Werte sind keine Prognose für einen PC mit Hardwarebeschleunigung.

Mit `node tools/graphics-bench.mjs before` wurden zunächst die Clients 00bbffc und 4a1aa01 geprüft, danach die Profile von Kern 0.16.0. Jeweils 20 Aufwärmframes und 60 Bilder mit WebGL-Zeichenaufrufen. FPS aus der gesamten Zeit, p95 als 57. von 60 sortierten Bildzeiten. Zeichenaufrufe umfassen auch Schatten und Nachbearbeitung. Die Auflösung ist der Stand am Ende des Laufs. Je Profil eine kurze Stichprobe mit laufender Animation, wechselnder Hintergrundlast und ohne gesteuerte Bewegung. Kleine Unterschiede sind unsicher.

### Racing · Glacier Pass, Start ohne Gegner

| Profil | Bildpuffer | FPS | p95 in ms | Zeichenaufrufe je Bild |
|---|---|---:|---:|---:|
| Vorher | 576 × 360 | 9,99 | 112,5 | 267 |
| Low | 432 × 270 | 10,17 | 112,5 | 267 |
| Medium | 576 × 360 | 9,26 | 116,7 | 267 |
| High | 576 × 360 | 7,15 | 154,2 | 317 |
| Ultra | 576 × 360 | 6,24 | 170,8 | 318 |

Die erste Medium-Fassung lieferte 7,12 FPS bei 316 Aufrufen. Die adaptive Abschaltung dynamischer Schatten unter Last brachte die Anzahl wieder auf 267. Die geringere Auflösung in Low brachte am Start kaum einen Vorteil. Das Ergebnis bei hoher Geschwindigkeit kann abweichen.

### Shooter · Cala Sol, Startansicht im Solospiel

| Profil | Bildpuffer | FPS | p95 in ms | Zeichenaufrufe je Bild |
|---|---|---:|---:|---:|
| Vorher | 960 × 600 | 3,38 | 312,5 | 83 |
| Low | 720 × 450 | 6,43 | 162,6 | 69 |
| Medium | 960 × 600 | 3,42 | 316,8 | 83 |
| High | 960 × 600 | 1,83 | 583,4 | 84 |
| Ultra | 960 × 600 | 1,65 | 633,3 | 84 |

Medium lag mit zusätzlicher Beleuchtung für die ganze Karte bei 1,78 FPS. Mit Beleuchtung des Waffenmodells liegt die Leistung in dieser Ansicht wieder ungefähr auf dem Ausgangsniveau. Low gewinnt bei geringerer Auflösung und deaktivierten dynamischen Schatten. Die Einzelmessung trennt die Beiträge dieser Änderungen nicht. Der Test umfasst keine Schusswechsel.

Mit `node tools/graphics-compare.mjs` entsteht nach beiden Messläufen ein lokaler Bildvergleich in `.engine/grafikvergleich.html`.

## Phase 62 · Partikel und Klang am 18.12.2026

Windows, AMD Ryzen 7 5700X, Node 25.8.1. Lokaler CPU-Test mit dem Shooter-Modul `impactCloud`, je Durchlauf 1.000 Aufrufe von emit und update, neun angeforderte Metallpartikel am Kamerastandort je Schritt, dt 1/120 s. Median aus elf Durchläufen nach einem Aufwärmdurchlauf.

| Render-Skalierung | Aktive Instanzen | Millisekunden je 1.000 Schritte |
|---|---:|---:|
| 1,0 | 64 | 14,53 |
| 0,6 | 25 | 5,67 |

Enthalten sind Berechnung und Befüllen der Instanzdaten. GPU, Materialsuche und restliches Spiel wurden nicht gemessen. Daraus lässt sich kein FPS-Gewinn ableiten.

Edge im Headless-Modus, Web Audio OfflineAudioContext, Shooter `node check-audio.mjs --check`. Die simulierte Quelle in fünf Metern Entfernung erreichte im freien Profil 0,1052 und im gedämpften Profil 0,0414 lineare Spitzenaussteuerung. Die vollständige Vorschau erreichte 0,5683. Zufällige Klanganteile verändern Einzelwerte. Die Geometrieabfrage für Deckung wird separat getestet.

## Phasen 54–56 · Shooter am 18.12.2026

Windows x64, Ryzen 7 5700X, Node 25.8.1, Kern 0.12.0 Release. `node --expose-gc tools/benchmark-kern.mjs` im Shooter-Repo, zwei Aufwärmpaare und sieben wechselnd angeordnete Messpaare. Median für je 10.000 Bewegungsaufrufe einschließlich WASM-Übergabe, gleicher Endzustand in jedem Paar.

| Karte | Boxen | Pro Schritt neu gepackt | Statisch vorbereitet |
|---|---:|---:|---:|
| Frostwerk r5 | 104 | 26,447 ms | 18,157 ms |
| Momiji r4 | 135 | 29,820 ms | 20,153 ms |

Die Reduktion um 31–32 % bezieht sich ausschließlich auf die gemessenen Bewegungsaufrufe. Die statischen Puffer vermeiden das erneute Auslesen der Three.js-Boxen. Die Übergabe an WASM bleibt erhalten. Der kurze Speichertest erzeugte 250 Controller mit je 120 Schritten ohne Boxen. Nach erzwungener Speicherbereinigung 9.934.672 B vor und 9.939.120 B nach dem Lauf. Keine Langzeitaussage oder GPU-Messung.

Vergleich mit Shooter e496f4d vor der Umstellung im selben Windows-Arbeitsbereich. Bei 14.040 Bewegungsframes über Frostwerk und Momiji (30, 60 und 144 FPS) blieben Ereignisse und Flags gleich, maximale Vektorabweichung unter 1e-12. Bei 6.000 Vergleichsschritten stimmten Rückstoß, Munition, Schaden und Streuungswinkel überein. Bei 5.000 Strahlen stimmten Deckungs- und Scheibenentscheidungen überein. Alle Vergleiche gelten für die geprüften Eingaben.

## Phasen 48–52 · Racing am 17.12.2026

Windows x64, Ryzen 7 5700X, Node 25.8.1, Kern-SDK 0.11.0 Release. Edge 159.0.4402.55 headless, SwiftShader, 960 × 600. Die Startmessungen vergleichen Racing 5e5d28b und 118fe15 in getrennten Builds. Je drei neue Browserprofile, Median bis Startknopf und Kern bereit sind. Die Bytes umfassen nur Hauptskript, CSS, WASM und Flotten-JSON (encodedBodySize), keine vollständige Strecke. Effektsounds werden nach der ersten Interaktion geladen.

| Messung | Phase 47 | Phase 48 |
|---|---:|---:|
| Vier Startdateien, übertragen | 4.244.960 B | 953.161 B |
| Hauptskript, entpackt | 2.327.117 B | 1.710.212 B |
| WASM, übertragen | 395.944 B | 148.964 B |
| Menü lokal | 2.020 ms | 2.686 ms |
| Menü mit simulierter Verbindung | 4.642 ms | 2.917 ms |

Lokal schwankten die Zeiten von 2.011 bis 2.188 bzw. 2.089 bis 3.316 ms. Der lokale Median wurde schlechter. Bei 2.000.000 B/s Download, 1.000.000 B/s Upload und 35 ms Latenz wurden 4.775/4.622/4.642 und 3.136/2.906/2.917 ms gemessen. Keine allgemeine Ladezeitgarantie. Reproduktion im Racing-Repo nach dem Build mit `node browser-benchmark.mjs [Verzeichnis des Vergleichsbuilds]`, für die zweite Reihe mit `$env:RACING_SHAPED='1'`.

- `node render-benchmark.mjs` vergleicht den Sole-Code aus 5e5d28b mit dem neuen Code. 2.000 Lampen, 600 Kameraschritte, Median aus neun Durchläufen nach Aufwärmen. CPU-Zeit 22,30 → 15,81 ms insgesamt. Angeforderte Matrix- und Farbbereiche 76.830.720 → 7.791.216 B bei gleichem sichtbarem Inhalt. Ohne Erstbelegung, kein gemessener GPU-Transfer.
- `node drive-benchmark.mjs` für sechs Plätze, zweimal aufgewärmt, je sieben Messungen mit 30.000 Aufrufen. Die beiden Mediane der kompletten Auswertung lagen bei 1,429/1,262 µs vor und 0,799/0,787 µs nach Phase 49. Der isolierte WASM-Aufruf inklusive Übergabe lag bei 0,457/0,446 bzw. 0,394/0,352 µs. Das WASM blieb gleich.
- `npm run test:party` mit vier parallelen Räumen und zwölf Clients erreichte im kurzen Lasttest 120 Hz. Die Testclients verzögern, überspringen und vertauschen Eingaben. Im abschließenden Lauf wurden 168 Eingaben übersprungen und 168 als ungültig gezählt. Das ist eine lokale Simulation.
- `node browser-cycles.mjs` im finalen Build auf Alpine. Vier Starts mit Rückkehr ins Menü im selben Tab, je 20 Bildintervalle während der Fahrt. SwiftShader lieferte 6,5 / 9,7 / 10,9 / 10,6 FPS. Die Werte beschreiben Software-Rendering und erlauben keine Aussage zur Grafikkarte. Nach erzwungener Speicherbereinigung jeweils drei Canvas-Elemente, 24.592.867 B Pufferspeicher und 37.932.540 / 38.193.624 / 38.318.200 / 38.403.564 B belegter JS-Heap. Der Anstieg um 471.024 B bleibt zu beobachten. Kein Langzeittest.

## Phase 47 · Direkte Integration in Racing

Windows x64, Ryzen 7 5700X, Node 25.8.1, SDK 0.11.0 mit Release-WASM, lokal. `tools/parity47.mjs` verglich die Netzwerkzustände der direkten Integration mit dem aufbewahrten Phase-46-Build racing-iSx1WQ. Sechs Fahrer, Seed 42 und identische Eingaben. Die JSON-Zustände stimmten an jedem sechsten Schritt und am Rennende überein. Das ist ein Vergleich der übertragenen Werte, kein Vergleich des vollständigen WASM-Speichers.

| Strecke | Modus | Runden | Schritte | Kontakte | Item-Einsätze |
|---|---|---:|---:|---:|---:|
| Alpine | Klassisch | 1 | 6.673 | 571 | 0 |
| Mesa | Action | 2 | 20.843 | 605 | 75 |
| Coast2 | Action | 3 | 26.795 | 822 | 109 |

Im Racing-Serverlauf erreichten vier Räume mit zwölf simulierten Fahrern die Lastprüfung. Im separaten Rennen auf Alpine verließ ein Fahrer den Raum, 172 Eingaben wurden vor dem Versand ausgelassen und beide verbliebenen Clients meldeten dieselbe Wertung. Edge prüfte die lokale HTML ohne HTTP-Anfragen, die geschlossene Party mit zwei Browserprofilen, das Dashboard und die Wiederverbindung. Zwei beschleunigte Rennen mit automatischer Eingabe erreichten die Wertung, eines mit fünf KI-Gegnern.

## Phase 46 · Geschlossener Racing-Test auf einem PC

Windows x64, Ryzen 7 5700X, Node 25.8.1, Release-WASM, Loopback. Die folgenden Werte stammen aus lokalen Einzelversuchen.

- `load45.mjs --closed` mit vier Räumen und je drei Clients erreichte bei allen Fahrern mindestens Tick 600. Die Sender verzögerten Eingaben um 230 bis 298 ms und ließen 168 Nachrichten vor dem Versand aus. Der Server verwarf außerdem 168 Eingaben. Die kleinste bestätigte Eingabenummer war 95. Momentaufnahme am Ende des Lasttests mit 120 Hz, 1 ms Ping, 174 MiB Prozessspeicher und 22 % eines logischen CPU-Kerns.
- `network44.mjs --closed` startete drei Fahrer. Nach dem Ausstieg eines Teilnehmers erreichten beide anderen dieselbe Wertung mit 10 und 8 Punkten. 176 Eingaben wurden ausgelassen. Ein Ergebnis wurde gespeichert.
- `browser44.mjs --closed` prüfte zwei getrennte Edge-Profile, das Dashboard mit zwei Verbindungen und einem aktiven Rennen sowie die Wiederaufnahme mit weiteren bestätigten Eingaben. `rooms44.mjs --closed` prüfte parallel eine volle Sechser-Lobby und ein Zweier-Rennen.

## Phase 45 · Racing für den Online-Testbetrieb

Windows x64, Ryzen 7 5700X, Node 25.8.1, Release-WASM, Loopback. `npm run test:phase45` prüft das gebündelte Paket mit 120 Simulationsschritten und regulär 20 Zustandsmeldungen pro Sekunde.

- `load45.mjs` startete vier Action-Rennen mit jeweils drei WebSocket-Clients auf Alpine, Mesa, Coast2 und erneut Alpine. Alle zwölf erreichten mindestens Tick 600. Die Sender verzögerten Nachrichten um 60 bis 88 ms und ließen jede siebte aus. Insgesamt entfielen 168 Nachrichten. Die kleinste bestätigte Sequenznummer war 97. Beim Herunterfahren wechselte die Bereitschaft auf HTTP 503. Nach dem Verlassen aller Fahrer blieben null aktive Räume.
- `network44.mjs --online` startete drei Fahrer auf Alpine. Einer verließ das Rennen. Bei einem weiteren wurden 165 Eingaben vor dem Versand ausgelassen. Beide verbleibenden Clients meldeten dieselbe Wertung mit 10 und 8 Punkten. SQLite nahm genau ein Ergebnis an.

Das sind kurze Funktionstests auf einem Rechner. Die fehlenden Eingaben simulieren Ausfälle vor dem Versand. TCP-Paketverlust, regionale Latenz und die maximale Serverkapazität wurden nicht gemessen.

## Phase 44 · Racing-Multiplayer

Windows x64, Ryzen 7 5700X, Node 25.8.1 und lokales Release-WASM bei 120 Hz. `shadow/test44.mjs` fuhr drei Szenarien mit je sechs simulierten Fahrern zweimal. Die Endzustände einschließlich aller Fahrzeugdaten stimmten pro Szenario überein. Kontakte zählen ausgelöste Paarreaktionen einschließlich wiederholter Korrekturen.

| Strecke | Modus | Runden | Schritte | Kontakte | Item-Einsätze |
|---|---|---:|---:|---:|---:|
| Alpine | Klassisch | 1 | 6.673 | 571 | 0 |
| Red Mesa | Action | 2 | 20.843 | 605 | 75 |
| Coast2 | Action | 3 | 26.795 | 822 | 109 |

Im Echtzeittest mit drei WebSocket-Clients verließ ein Fahrer das Rennen. Bei einem weiteren wurden Eingaben um 65 bis 89 ms verzögert und jede siebte Nachricht ausgelassen, insgesamt 168. Die verbleibenden Clients erhielten dieselben Zielzeiten von 57,003 und 59,020 Sekunden, zehn und acht Punkte und den nächsten Kurs. Die Verzögerung betraf die Eingaben vor dem Versand im lokalen Netz.

Zwei getrennte Edge-Kontexte mit SwiftShader erreichten im automatisierten Action-Rennen auf Alpine den Ergebnisbildschirm mit Platz eins und zwei. Der Test begrenzte die Grafikaktualisierung und steuerte über die reguläre Eingabeschnittstelle. Ein weiterer Lauf prüfte den Start mit Tastatureingaben. Die Tests erlauben keine Aussage über Bildraten auf echter Hardware oder die Kapazität eines öffentlichen Servers.

## Phase 43 · Offline-Spielregeln

Windows x64, Ryzen 7 5700X, Node 25.8.1, Release-WASM, fester 120-Hz-Schritt. Vier lokale Node-Prozesse in `tools/offline43.mjs` verteilten die 20 Strecken untereinander. Pro Strecke fuhren acht Fahrzeuge je eine Runde allein und mit fünf Gegnern auf mittlerer Stufe.

| Gegner | Zielankünfte | Schritte | Median der mittleren Zeiten pro Schritt |
|---|---:|---:|---:|
| 0 | 160 | 1.619.196 | 0,0282 ms |
| 5 | 160 | 1.615.050 | 0,1460 ms |

Die Zeiten enthalten Fahrregler, JavaScript-Adapter, WASM, Ghost-Aufzeichnung, Wertung und Zustandsprüfungen. Die nachlaufende Simulation der übrigen Gegner, Darstellung und Speicherung sind ausgeschlossen. Wegen der parallelen Ausführung und der erweiterten Prüfungen ist ein direkter Leistungsvergleich mit Phase 42 nicht belastbar.

Sechs zusätzliche Action-Rennen auf Alpine waren paarweise reproduzierbar. Rundenzeiten, Punkte, Platz und alle KI-Zielzeiten stimmten pro Schwierigkeitsstufe überein. Nach der Korrektur des Replay-Übergangs lief die Kurzserie erneut. Edge mit SwiftShader bestätigte in zwei beschleunigten Rennen über je zwei Runden den Ergebnisbildschirm, die Speicherung eines klassischen Ghosts und die Zielzeiten aller fünf Action-Gegner.

## Phase 42 · Racing ohne Parallelfahrt

Windows x64, Ryzen 7 5700X, Node 25.8.1, Release-WASM, fester 120-Hz-Schritt. Für jede der 20 Strecken und jedes der acht Fahrzeuge fuhr `node tools/pilot41.mjs` eine Runde allein und mit fünf Gegnern auf mittlerer Stufe. Alle 320 Läufe erreichten das Ziel.

| Gegner | Rennen | Schritte | Median der mittleren Zeiten pro Schritt |
|---|---:|---:|---:|
| 0 | 160 | 1.619.196 | 0,0194 ms |
| 5 | 160 | 1.614.820 | 0,1130 ms |

Die Zeit je Lauf enthält Eingaberegler, Spielcode, WASM und Zustandsprüfungen. Andere Tests liefen zeitweise parallel. Die Zahlen erlauben keine Aussage über Grafikleistung oder einen Geschwindigkeitsgewinn gegenüber Phase 41.

Sechs zusätzliche Action-Rennen auf Alpine mit dem Rallyefahrzeug ergaben je Schwierigkeitsstufe identische Rundenzeiten in beiden Durchläufen. Leicht und mittel liefen mit zwei Runden, schwer mit drei. Edge mit SwiftShader prüfte drei Rennstarts, einen Stopp bei Schritt 64, Neuladen und einen blockierten SDK-Import.

## Phase 41 · Klassische Rennen

Windows x64, Ryzen 7 5700X, Node 25.8.1, lokales Release-WASM bei 120 Hz. `node tools/pilot41.mjs` fuhr jede Kombination aus elf Strecken und acht Serienfahrzeugen eine Runde allein und eine Runde mit fünf Gegnern auf mittlerer Stufe.

Alle 176 Rennen endeten unter Kern. Über 1.699.245 Schritte betrug die größte Positionsabweichung des Spielers gegenüber Racing 3,56 × 10⁻¹¹ m (aufgerundet). In 851.934 Schritten mit Gegnern gab es 5.823 Heck- und 1.369 Seitenkontakte, gezählt je Fahrzeugpaar und Schritt. In 53.072 Schritten lag der Windschattenwert über 0,04.

Zusätzlich wurden auf Alpine mit dem Rally-Fahrzeug auf jeder der drei Stufen der manuelle Wechsel und drei Fehlerfälle geprüft. Bei allen neun Fehlerläufen stimmten die erfassten Endwerte mit Racing überein. Drei kurze Browserfahrten in Edge 159 (headless, SwiftShader) prüften Start, Eingabe und Umschaltung. Die vollständigen Runden wurden in Node gefahren.

## Phase 40 · Nachprüfung der Fahrphysik

Gleiche Umgebung und gleicher Grenzwert wie im ersten Lauf. Vor der Korrektur wechselte der Slalom in Schritt 3536 wegen 0,006109 Schlupfdifferenz zu Racing. Mit gehaltener Handbremse und Linkseinschlag lag die Differenz der Seitengeschwindigkeit in Schritt 581 bei 1,11 m/s. Beim Anfahren mit Gas und Handbremse betrug der Geschwindigkeitsfehler im ersten Schritt 0,0625 m/s.

Nach der Korrektur blieben alle 13 Eingabefolgen mit je 5000 Schritten unter 6e-12 m maximalem Positionsfehler. Alle 65.000 Schritte wurden von Kern übernommen. Die vier kompletten Runden ergaben wieder jeweils 56,204392 s. Edge bestätigte den manuellen Wechsel in beide Richtungen, den Neustart und beide automatischen Ausfalltests. Die ursprüngliche Nutzerfahrt wurde nicht aufgezeichnet.

## Phase 40 · 17.12.2026

Windows x64, Ryzen 7 5700X, Node 25.8.1, Edge 159 headless mit SwiftShader, lokales Release-WASM. Einzelner Aufruf von `npm run test:phase40` in `examples/web-demo`. Automatisierte Zeitfahrt Alpine, eine Runde im Coupé ohne Gegner mit Nitro. Simulierte Bildraten betreffen nur die Schrittverteilung in Node. Die Rechenzeit umfasst Eingabegenerator, Original, Vergleich, Darstellungstest und Prüfungen, ohne GPU.

| Simulierte FPS | Physikschritte | Rundenzeit in s | Rechenzeit gesamt in ms |
|---:|---:|---:|---:|
| 30 | 6745 | 56,204392 | 256,9 |
| 60 | 6745 | 56,204392 | 155,4 |
| 120 | 6745 | 56,204392 | 158,7 |
| 144 | 6745 | 56,204392 | 166,2 |

Die Referenzfahrt allein bei 60 FPS benötigte 150,1 ms und ergab dieselbe Rundenzeit. Über die vier vollständigen Kern-Läufe betrug der größte Positionsfehler 1,45e-13 m oder weniger. Eine Ausnahme, NaN, 1 cm Versatz und eine falsche Zielüberfahrt wurden separat in Schritt 211 ausgelöst. Alle vier Läufe endeten mit exakt dem Referenzwert für Schrittzahl, Rundenzeit, Distanz, Spur und Geschwindigkeit.

In Edge waren vor dem manuellen Wechsel 126 Schritte bestätigt. Ein zweiter Test erzwang in Schritt 64 einen Fehler. Die Uhr lief nach beiden Wechseln weiter. Auch ohne ladbares SDK startete Racing. Keine Messung des menschlichen Fahrgefühls oder der Bildzeiten auf echter Grafikhardware.

## Phase 39 · 17.12.2026

Ein Durchlauf von `npm run test:phase39` nach `test:migration`. Windows x64, Ryzen 7 5700X, Node 25.8.1, Edge 159 headless, WASM Release. Lokale Spieloberflächen mit SwiftShader und automatisierter Tastatur. Die interaktiven Ausschnitte erfassen variable Schrittzeiten. Die Mehrspielerclients verwenden 120 Hz und übernehmen die Verzögerung und Auslassungen aus Phase 37.

| Interaktiver Ausschnitt | Ticks | Größter Abstand | Besonderheit |
|---|---:|---:|---|
| Racing | 141 | 1,604 cm | 141 Schritte mit KI-Daten |
| Shooter | 409 | 4,756 cm | 1 von 69 Bodenprüfungen abweichend |

Die entsprechenden Spitzen des vorigen Browserlaufs in Phase 38 lagen bei 3,118 cm und 9,194 cm. Die kurzen, unterschiedlich langen Eingabefolgen erlauben keine Aussage über einen Geschwindigkeitsgewinn oder eine dauerhafte Verbesserung.

Im lokalen Rennen auf Alpine erreichten Coupé, Muscle und Rally nach 6744, 6809 und 6825 Schritten das Ziel. Die Worker verarbeiteten 19, 73 und 72 Kontaktmeldungen. Maximaler Positionsfehler unter 1e-10 m. Die Worker benötigten insgesamt 428,2 / 465,6 / 413,6 ms. Der zusätzliche Aufwand im Hauptthread lag bei 293,9 / 262,4 / 263,4 ms über das gesamte Rennen.

Im Duell verglich jeder Client 540 Bewegungsschritte, neun Strahlen und neun Treffer. Neun Positionsmeldungen je Client wurden ausgelassen, 81 zugestellt. Der maximale Bewegungsfehler betrug 0,00357 mm. Bei Schaden, Leben, Schild und Punkten gab es keine Abweichung. Die Duell-Worker benötigten insgesamt 6,5 bzw. 6,3 ms für Strahlprüfung und Schadenssimulation ohne Geometrieaufbereitung und Transport.

## Phase 38 · 17.12.2026

Gleiche Umgebung wie Phase 37. `tools/fire37.mjs` meldete bei 360 Schritten nach der Korrektur 0,029 mm statt 165,64 mm maximale Positionsabweichung. Alle 120 Zielprüfungen stimmten überein. `tools/parity38.mjs` prüfte 48 Kontaktreaktionen einschließlich Rückwärtsfahrt und wiederholter Berührung. Die drei Bewegungsfolgen mit Zielzoom, Schleichen und Sprint blieben bei 0, 0,45 und −1,7 Radiant unter 0,015 mm (je 300 Schritte). Für alle kontrollierten Bewegungsvergleiche gilt ein Prüflimit von 1 mm. Variable Renderzeiten werden gesondert beurteilt.

## Phase 37 · 17.12.2026

Wie Phase 36 unter Windows x64, Ryzen 7 5700X, Node 25.8.1 und Edge 159 headless, WASM Release. Einzelne Läufe der Teilbefehle aus `test:phase37`. 60 ms Empfangsverzögerung auf Anwendungsebene, jede zehnte Positionsmeldung verworfen. WebSocket selbst bleibt zuverlässig.

| Alpine | Schritte | verworfen | Kontaktmeldungen | Worker ms gesamt |
|---|---:|---:|---:|---:|
| Coupé | 6728 | 226 | 40 | 256,2 |
| Muscle | 6764 | 226 | 95 | 260,1 |
| Rally | 6836 | 225 | 73 | 254,6 |

Alle drei kamen mit weniger als 1e-10 m maximaler Positionsabweichung ins Ziel. Das Duell lieferte pro Client 33 empfangene und drei verworfene Positionen, neun identische Schadensmeldungen. Beim Schließen eines Tabs im separaten Abbruchtest fuhren zwei Spieler weiter, der verbleibende Shooter-Client kehrte in die Lobby zurück. Sechs simulierte Netzprofile von 40 bis 300 ms RTT einschließlich einer 500-ms-Unterbrechung in den Verlustprofilen lieferten pro Spiel denselben Endhash.

Der kombinierte Shooter-Test prüfte 120 Strahlen, sechs Schüsse, drei Treffer und zwei Wechsel in 164,4 ms einschließlich Referenz und Geometrieaufbereitung. Maximale Abweichung beim Herunterlaufen von der Deckung 0,165637 m. Die separaten 120.000 Schritte auf Momiji und Frostwerk lagen bei 0,0111 bzw. 0,0096 mm oder weniger. WASM-Speicher an beiden Messpunkten jeweils 1.179.648 Byte.

## Phase 36 · 17.12.2026

Windows x64, Ryzen 7 5700X, Node 25.8.1, Edge 159.0.4402.55 headless, WASM Release mit SDK 0.11.0. Lokale Rust-Server im Debug-Build. Je ein Messlauf, teilweise parallele Tests. [Aufbau und Befehle](phase-36.md).

### Drei Runden bei 120 Hz in Node

Summierte Zeiten in ms. Bei den letzten drei Rennen enthält das Original auch die KI und das Erfassen ihrer Positionen. Kern nutzt diese Positionen als Eingabe. Die Zeiten erlauben daher keine Aussage über einen Geschwindigkeitsgewinn.

| Strecke | Fahrzeug | Ticks | Max. Abstand in m | Original ms | Kern ms |
|---|---|---:|---:|---:|---:|
| port | coupe | 19662 | 1,15e-13 | 334,1 | 299,4 |
| sakura | muscle | 35909 | 6,23e-9 | 541,5 | 502,4 |
| lava | rally | 19112 | 1,27e-13 | 229,6 | 222,3 |
| hawaii | roadster | 26026 | 1,27e-13 | 251,3 | 256,9 |
| savanna | pickup | 37728 | 4,02e-7 | 316,8 | 337,4 |
| moon | hyper | 27850 | 1,17e-13 | 283,4 | 302,9 |
| vegas | safari | 29733 | 1,27e-13 | 368,0 | 385,9 |
| rio | surf | 38630 | 2,27e-13 | 639,3 | 665,9 |
| coast2 | coupe + KI | 24979 | 1,71e-11 | 2052,4 | 483,3 |
| alpine | coupe + KI | 19217 | 1,27e-13 | 1890,5 | 394,0 |
| mesa | coupe + KI | 29974 | 1,66e-7 | 2385,1 | 514,9 |

Der lineare WASM-Speicher lag bei Tick 1200 und am Ende jeweils bei 1.179.648 Byte. Dies erfasst weder JS-Heap noch GPU-Speicher. Bei fünf Gegnern wurden insgesamt 962 Heck- und 76 Seitenkontakte gezählt. Ein anhaltender Kontakt zählt pro Paar und Tick erneut. Beim Shooter betrug der maximale Positionsfehler an der bewegten Tür über 300 Schritte 0,0141 mm.

### Browser

| Alpine | Ticks | Empfangene Positionen | Original ms | Worker ms | Zusatzaufwand im Hauptthread ms |
|---|---:|---:|---:|---:|---:|
| Client 1 | 6745 | 1152 | 212,3 | 247,2 | 165,5 |
| Client 2 | 6908 | 1125 | 216,6 | 252,6 | 172,4 |

Die Zeiten sind Summen für eine Runde. Beide Clients blieben unter 1e-10 m Abweichung. Im lokalen Shooter-Duell kosteten neun Treffer insgesamt 6,9 bzw. 2,9 ms Worker-Rechenzeit. Bei Schaden, Leben, Schild und Punkten betrug die größte Abweichung auf beiden Clients 0.

Separater interaktiver Test mit Tastatureingaben im Browser und variablen Bildzeiten unter SwiftShader. Racing erreichte maximal 1,61 cm Abweichung über 139 Ticks, der Shooter 2,63 cm über 414 Ticks. Diese Werte hängen vom Eingabezeitpunkt und der Systemlast ab.

## Phase 35 · 17.12.2026

Windows x64, Ryzen 7 5700X, Node 25.8.1, Edge 159.0.4402.55 headless mit SwiftShader, lokales Release-SDK 0.10.0. Messungen mit `npm run test:phase35` in `examples/web-demo`. Je ein Durchlauf, jedes Netzprofil zweimal. [Methode und Grenzen](phase-35.md).

### Racing · drei Solorunden bei 120 Hz

| Strecke | Erste Ursache in Phase 34 | Rückstand Phase 34 am Ziel | Maximaler X/Z-Abstand Phase 35 | Schritte |
|---|---|---:|---:|---:|
| Neon Coast | Bremsfeld bei Schritt 539 | 2 564 m | < 0,001 m | 24 524 |
| Glacier Pass | Hindernis bei Schritt 1 089 | 2 030 m | < 0,001 m | 19 109 |
| Red Mesa | Bremsfeld bei Schritt 656 | 3 519 m | < 0,001 m | 29 110 |

Die erste Geschwindigkeitsabweichung ging dem Positionsfehler voraus. Bei allen neun Rundenübergängen blieb die ungerundete Differenz des Streckenfortschritts unter 1 mm. In den festen Browserfahrten einschließlich Nitro und Drift blieb der maximale Positionsabstand ebenfalls unter 1 mm. Die Tests verwenden dieselben Tasten und dieselben Streckendaten. Die Originalfahrten ergaben mit und ohne Beobachter identische aufgezeichnete Bewegungswerte.

In den laufenden Browserclients mit zeitlich variablen Tastatureingaben betrug der maximale Abstand 1,60 cm bei Racing (143 Ticks) und 5,28 cm im Schießstand (396 Ticks). Diese Läufe sind von den festen Eingabefolgen oben zu unterscheiden. Beide Spiele liefen nach abgeschaltetem und absichtlich blockiertem Worker weiter.

### Shooter · animierte Trefferflächen und Deckung

| Detailstufe | Posen | Frei | Körper | Kopf | Tür | Am Auge blockiert |
|---|---:|---:|---:|---:|---:|---:|
| Hoch | 40 | 1 125 | 546 | 91 | 360 | 398 |
| Reduziert | 40 | 1 067 | 583 | 121 | 360 | 389 |

Alle 5 040 Kategorien stimmten mit dem Original überein. Der größte Abstand der Auftreffpunkte lag unter 0,001 mm. Die 733 statischen Teststrahlen aus Phase 34 bestanden ebenfalls.

### Lokale Mehrspielersimulation · 120 Hz, vier Plätze, 20 Meldungen pro Sekunde

P95 der horizontalen Positionsabstände in Metern. Die ersten beiden Messspalten vergleichen die jeweilige Anzeige mit dem Originalspiel. Die letzte Spalte misst die neue Anzeige gegen den aktuellen Stand des simulierten Servers. In beiden Verlustprofilen fehlen zusätzlich 500 ms lang alle Meldungen.

| Spiel | Umlaufzeit / Verlust | Bisherige Anzeige | Neue Beobachteransicht | Abstand zum Server |
|---|---:|---:|---:|---:|
| Racing | 40 ms / 0 % | 0,332 | < 0,001 | 1,607 |
| Racing | 160 ms / 5 % | 2,258 | < 0,001 | 1,971 |
| Racing | 300 ms / 10 % | 3,780 | < 0,001 | 3,076 |
| Shooter | 40 ms / 0 % | 0,099 | < 0,001 | 0,295 |
| Shooter | 160 ms / 5 % | 0,332 | < 0,001 | 0,600 |
| Shooter | 300 ms / 10 % | 0,474 | < 0,001 | 0,983 |

Auch das Maximum gegenüber der Originalanzeige blieb in allen sechs Profilen unter 1 mm. Die Endzustände entsprachen dem jeweiligen Server-Hash. Die Verzögerung gegenüber der tatsächlichen Bewegung bleibt messbar.

### Laufzeiten unter Node

Kumulierte Zeiten in ms einschließlich Messaufwand, ohne Darstellung oder Worker-Transport. Wie in Phase 34 misst Racing auch Abfragen und Projektion, der Shooter auch das Auslesen des Zustands.

| Ablauf | Original | Kern |
|---|---:|---:|
| Neon Coast | 222,4 | 235,4 |
| Glacier Pass | 201,3 | 169,3 |
| Red Mesa | 292,0 | 307,3 |
| Momiji, 120 000 Schritte | 293,7 | 313,1 |
| Frostwerk, 120 000 Schritte | 286,7 | 259,2 |

Der maximale Abstand im Shooter-Dauerlauf blieb auf beiden Karten unter 0,012 mm. Der lineare WASM-Speicher lag in allen fünf Läufen nach der Aufwärmphase und am Ende bei 1 179 648 Bytes. Aus diesen Einzelmessungen folgt kein allgemeiner Geschwindigkeitsvorteil.

## Phase 34 · 17.12.2026

Windows x64, Ryzen 7 5700X, Node 25.8.1, Edge 159.0.4402.55 headless mit SwiftShader, lokales Release-SDK 0.9.0. Ein Durchlauf von `npm run test:phase34` in `examples/web-demo`, Netzwerkprofile jeweils zweimal. [Methode und Grenzen](phase-34.md).

### Node · je drei Solorunden bei 120 Hz

| Strecke | Ticks | Erstmals über 10 cm bei Tick | Größter Abstand in X/Z | Rückstand entlang der Strecke nach Runde 1 / 2 / 3 |
|---|---:|---:|---:|---:|
| Neon Coast | 24 524 | 541 | 858,65 m | 595 / 1 444 / 2 564 m |
| Glacier Pass | 19 109 | 1 090 | 990,30 m | 386 / 1 315 / 2 030 m |
| Red Mesa | 29 110 | 657 | 911,30 m | 1 000 / 2 338 / 3 519 m |

Der Abstand auf der Karte kann auf einer Rundstrecke viel kleiner sein als der fehlende Streckenfortschritt. Die Ziellinie bezieht sich auf das Original. Im isolierten Rampentest dauerte der Flug 87 Schritte, der Scheitel lag bei 2,318 m und der Höhenfehler unter 1 mm. Nitro wurde vollständig verbraucht. Frische Seiten- und Auffahrimpulse bestanden die Zustandsprüfung mit 0,001 Toleranz.

### Node · Simulationsaufwand

Kumulierte Laufzeiten der einzelnen Schritte mit `performance.now()` einschließlich Messaufwand. Bei Racing enthält der Kern-Wert die Streckenabfragen und Projektion, beim Shooter den Zustandsabruf. Kein Rendering oder Worker-Transport. Die verglichenen Modelle decken unterschiedlich viele Funktionen ab.

| Test | Original gesamt | Kern gesamt |
|---|---:|---:|
| Neon Coast | 221,0 ms | 195,0 ms |
| Glacier Pass | 183,2 ms | 142,9 ms |
| Red Mesa | 198,8 ms | 184,9 ms |
| Momiji, 120 000 Schritte | 287,4 ms | 294,8 ms |
| Frostwerk, 120 000 Schritte | 306,3 ms | 272,1 ms |

Der lineare WASM-Speicher blieb ab 1 200 Schritten bis zum Ende in allen fünf Läufen bei 1 179 648 Bytes. Im wiederholten Bewegungsablauf lag der maximale Abstand auf Momiji bei 0,0111 mm und auf Frostwerk bei 0,0096 mm (aufgerundet). Alle 733 Teststrahlen lieferten dieselbe Trefferklasse und Blockierung wie im Spiel. Der größte Abstand der Auftreffpunkte blieb unter 0,004 mm.

### Node · Vier Spieler und 20 Zustandsmeldungen pro Sekunde

Abstand der angezeigten X/Z-Positionen von drei entfernten Spielern zwischen Kern und den Originalpuffern. P95 bezeichnet den Wert, den 95 % der Stichproben nicht überschreiten. Beide Verlustprofile enthalten zusätzlich eine Unterbrechung von 500 ms. Die Verzögerung pro Zustellung liegt zwischen einem Viertel und drei Vierteln der nominalen Umlaufzeit.

| Umlaufzeit / Verlust | Racing P95 / Maximum | Shooter P95 / Maximum |
|---|---:|---:|
| 40 ms / 0 % | 0,332 / 0,723 m | 0,099 / 0,220 m |
| 160 ms / 5 % | 2,258 / 6,387 m | 0,332 / 2,071 m |
| 300 ms / 10 % | 3,780 / 6,063 m | 0,474 / 2,071 m |

Vor der optionalen Respawn-Korrektur lag das Shooter-Maximum bei 40 ms bei 85,328 m. Alle sechs Profile endeten nach der Korrektur reproduzierbar mit dem jeweiligen Server-Hash.

### Browser · Lokaler Beobachter

Die drei Racing- und zwölf Shooter-Abläufe ließen die gemessenen Originalzustände unverändert. Im kombinierten Nitro- und Drifttest betrug der maximale Abstand 3,47 cm. Alle zwölf Shooter-Fälle blieben unter 1 mm ohne abweichende Bodenmeldungen. Beim interaktiven Tastaturtest erreichte Racing über 131 Ticks maximal 1,29 cm und der Schießstand über 396 Ticks maximal 5,39 cm. Zeitpunkte der Tastendrücke schwanken.

## Phase 33 · 17.12.2026

Windows x64, Ryzen 7 5700X, Node 25.8.1, Edge 159.0.4402.55 headless mit SwiftShader, lokales Release-SDK 0.8.0. Je ein Lauf mit `npm run test:shadow` in `examples/web-demo`. [Aufbau und Grenzen](phase-33.md). Die Tabelle zeigt den größten Positionsabstand zum Original bei fest vorgegebenen Eingaben und 120 Hz.

| Ablauf | Schritte je Lauf | Phase 32 | Phase 33 |
|---|---:|---:|---:|
| Racing, Neon Coast, Gas, Lenken, Handbremse und Bremsen | 480 | 15,345 m | < 1 mm |
| Racing, Neon Coast, Kurveneinstieg | 128 | – | < 1 mm |
| Shooter, Momiji und Frostwerk, Wandkontakt | je 60 | < 1 mm | < 1 mm |
| Shooter, Momiji und Frostwerk, Hochziehen | je 60 | 0,751 m | < 1 mm |
| Shooter, Momiji und Frostwerk, Sprint und Rutschen | je 60 | – | < 1 mm |

Beim Hochziehen sank die Zahl abweichender Bodenmeldungen pro Karte von 16 auf 0. Auch bei Wandkontakt und Rutschen stimmten alle Bodenmeldungen überein. Im 480-Schritte-Test blieb die Geschwindigkeitsabweichung unter 0,001 m/s.

Separater Durchlauf mit Tastatureingaben im laufenden Client. Racing erreichte bei 141 Ticks maximal 0,24 mm Abstand, der Schießstand bei 397 Ticks maximal 4,86 cm mit Sprint, Rutschen, Ducken und Sprung. Eingabezeitpunkte und Tickzahl schwanken. Diese Einzelwerte sind nicht direkt mit anderen Läufen vergleichbar und erlauben keine Aussage zur Bildrate.

## Phase 32 · 17.12.2026

Windows x64, Ryzen 7 5700X, Node 25.8.1, Edge 159.0.4402.55 im Headless-Betrieb mit SwiftShader, lokales Release-SDK 0.7.0. Ausgeführt mit `npm run test:shadow` in `examples/web-demo`. Die Tests nutzten die Bewegungsmodule der Nachbarprojekte über den lokalen Vite-Server. Jede Messung stammt aus einem Testlauf. [Methode und Bedienung](phase-32.md).

| Vergleich | Kern-Ticks bei 120 Hz | Größter Positionsabstand |
|---|---:|---:|
| Racing, Neon Coast, Gas, Lenkung, Handbremse und Bremsen | 480 | 15,345 m |
| Shooter, Momiji, Wandkontakt | 60 | unter 0,001 m |
| Shooter, Frostwerk, Wandkontakt | 60 | unter 0,001 m |
| Shooter, Momiji, Hochziehen | 60 | 0,751 m |
| Shooter, Frostwerk, Hochziehen | 60 | 0,751 m |
| Shooter, Schießstand mit Sprint, Rutschen, Ducken und Sprung im laufenden Client | 360 | 2,467 m |

Im festen Racing-Lauf betrug der größte Geschwindigkeitsunterschied 7,60 m/s. Die erste Abweichung über 10 cm trat bei Tick 19 auf. Das im Spiel verwendete Modell folgte der Strecke. Kern nutzte den frei fahrenden Standardwagen. Der Abstand allein belegt daher keinen Fehler in der Zeitsteuerung.

Für 480 Racing-Schritte summierten sich die gemessenen Zeiten des bisherigen Fahrmodells auf 9,0 ms, der Worker-Verarbeitung auf 10,1 ms und der Erfassung auf dem Hauptthread auf 8,2 ms. Am Schießstand waren es für 61 Spielschritte 12,2 ms, 23,8 ms und 7,3 ms. Der Worker läuft parallel. Die Werte werden nicht addiert. Die Worker-Messung umfasst den Vergleich und schließt das Laden und den Szenenaufbau aus. Die Messung im Hauptthread beinhaltet das Senden, aber weder das Empfangen noch die Anzeige in der Konsole. Die Zeitauflösung im Browser und die Last durch Software-Rendering begrenzen die Aussagekraft. Dies ist kein FPS-Vergleich.

In den fünf festen Versuchen stimmten die verglichenen Felder des Originalspiels mit und ohne Beobachter pro Schritt überein. Beim Hochziehen unterschied sich die Bodenmeldung in beiden Karten in jeweils 16 von 60 Schritten. Die Eingaben am Schießstand wurden im Browser ausgelöst und können zwischen Läufen leicht variieren.

## Phase 31 · 17.12.2026

Windows x64, Ryzen 7 5700X, Node 25.8.1 und Release-WASM. Der [Migrationscheck](phase-31.md) prüfte die unveränderten Bewegungsmodule der Nachbarprojekte. Bei 16 Shooter-Vergleichen mit Richtungsprofil betrug die größte gemeldete Abweichung 0,00016 m. Beide Startseiten, zwei Wege, Momiji und Frostwerk sowie 60 und 120 Hz sind enthalten. Bei Racing erreichte das bisherige Modell mit 120 Hz nach 30 Sekunden bei 30, 60 und 144 FPS jeweils 1 077,2525 m Streckendistanz, 1,331 m Querposition und 65,586 km/h. Auch eine Sekunde ohne Bilder änderte die Werte nach dem Aufholen nicht. Die separate Rust-Fahrt ergab über alle drei Bildraten denselben Hash.

## Phase 30 · 17.12.2026

`node tools/network-profile.ts` unter Windows x64, Ryzen 7 5700X, Node 25.8.1, Release-WASM. Vier Plätze mit Hindernissen auf dem Figurenparcours, ein lokaler Client mit Vorhersage, fünf simulierte Sekunden, kompakte Pakete mit 20 Hz. Median aus neun Durchläufen nach zwei Aufwärmläufen. Gemessen wurde der gesamte Ablauf ab dem ersten Paket ohne Sitzungsaufbau, Socket oder Grafik.

| Tickrate | Vorher | Nachher | Endhash vorher und nachher |
|---|---:|---:|---|
| 60 Hz | 22,78 ms | 16,49 ms | `c32aac7a62ecc0e4` |
| 120 Hz | 37,36 ms | 27,99 ms | `19e23a6255d89efd` |

Der lineare WASM-Speicher blieb in allen vier Messreihen nach dem Aufwärmen bei 1 245 184 Byte. Das ist keine Messung des JavaScript-Heaps. Die Laufzeiten gelten für diesen lokalen Ablauf und schwanken mit der Systemlast.

## Phase 29 · 17.12.2026

Unter Windows x64, Ryzen 7 5700X, Node 25.8.1 und Release-WASM erreichte derselbe 100-Boxen-Test wie in Phase 28 bei 60 Hz 0,165 ms Median und 0,262 ms P95, bei 120 Hz 0,218 ms und 0,310 ms. Die Endhashes blieben gleich. Die beiden optionalen Bewegungseinstellungen waren aus. Unterschiedliche Parallelbelastung lässt daraus keinen Geschwindigkeitsgewinn ableiten.

`npm run test:lag -- --physics` prüft vier Plätze mit beweglichen Hindernissen in beiden Testkursen bei 60 und 120 Hz. Alle zwölf Kombinationen aus Szene, Tickrate und simulierten Netzbedingungen (40/160/300 ms mit 0/5/10 Prozent Nachrichtenverlust) lieferten in zwei Durchläufen übereinstimmende Ergebnisse.

## Phase 28 · 17.12.2026

`node tools/physics-stress.ts` unter Windows x64, Ryzen 7 5700X, Node 25.8.1, Release-WASM. 100 dynamische OBBs in zwei Lagen über einer statischen Materialfläche. Je Frequenz zwei Läufe mit jeweils zwei Sekunden Aufwärmzeit und zehn Sekunden Messzeit in Simulationszeit. Gemessen wurde nur `step()`. Die lokalen Browserprüfungen liefen parallel.

| Hz | Gemessene Schritte | Median (ms) | P95 (ms) | Endhash je Lauf |
|---|---:|---:|---:|---|
| 60 | 1 200 | 0,242 | 0,339 | `78f9f3fcd64cfbc6` |
| 120 | 2 400 | 0,254 | 0,364 | `b2914145cef152fd` |

Alle zwölf sekündlichen Vergleiche je Tickrate ergaben gleiche Hashes und endliche Transformwerte. Im separaten Mehrspielertest simulierten vier Plätze sechs Sekunden pro Szene und Tickrate. Zwei lokale Replikate bestätigten alle sechs Ticks den Serverhash. Das Replay erreichte denselben Endhash. Der Test umfasst keine WAN-Verbindung und keine Renderzeit.

## Phase 27 · 17.12.2026

Windows x64, Ryzen 7 5700X, Node 25.8.1, WASM-Release mit wasm-opt. Aus `examples/web-demo` mit `node network-bench.mjs` und `npm run test:lag` wiederholbar. Der Messlauf fand nach den übrigen Tests statt. Vier Plätze, drei bewegen sich vorwärts, ein Platz wartet. Jeweils 32 simulierte Sekunden mit 20 Zustandsnachrichten pro Sekunde. Nach zwei Aufwärmläufen folgt der Median aus elf Läufen. Das Zeitfenster schließt die Simulation und das Erzeugen beider Formate ein.

| Szene | Takt | Bisher in B/s | Kompakt in B/s | Ersparnis | Rechenzeit pro simulierter Sekunde |
|---|---:|---:|---:|---:|---:|
| Sprint | 60 Hz | 3360 | 880 | 73,8 % | 0,429 ms |
| Sprint | 120 Hz | 3840 | 1120 | 70,8 % | 0,595 ms |
| Parcours | 60 Hz | 3360 | 880 | 73,8 % | 0,783 ms |
| Parcours | 120 Hz | 3840 | 1120 | 70,8 % | 2,234 ms |

Die Bytezahlen gelten pro Empfänger für reguläre Zustandsnachrichten vom Server. Netzwerkheader, Steuerbefehle in Gegenrichtung, Nachlieferungen und Raumverwaltung sind ausgenommen. Das kompakte Format setzt die deterministische Rekonstruktion auf dem Client voraus.

### Verzögerung und Nachrichtenausfälle

Zwei Szenen, zwei Taktraten und drei Netzprofile ergeben zwölf Bedingungen. Jede lief zweimal mit identischem Seed 27134. Die einfache Verzögerung schwankt zwischen der Hälfte und dem Anderthalbfachen des Sollwerts und wird auf Ticks gerundet. Die Reihenfolge bleibt je Richtung erhalten. Verlustwahrscheinlichkeiten gelten für Eingaben und reguläre Zustandsnachrichten. Das ist eine Simulation auf Anwendungsebene. Die Reparaturanforderungen, ihre Antworten und der Endstand laufen zuverlässig. Die Prüfsummen aller vier Clients stimmten am Ende in jedem Lauf mit dem jeweiligen Server überein.

| Nominale Hin- und Rückzeit | Verlustwahrscheinlichkeit | Ausgelassen bei 60 / 120 Hz | Neuabgleiche bei 60 / 120 Hz |
|---|---:|---:|---:|
| 40 ms | 0 % | 0 / 0 | 0 / 0 |
| 160 ms | 5 % | 188 / 191 | 181 / 227 |
| 300 ms | 10 % | 375 / 370 | 290 / 329 |

Diese Zähler sind je Raum und Durchlauf über vier Clients summiert. Beide Szenen lieferten dieselben Zähler. Bei 300 ms überlappten Anfragen teilweise, daher kann der Neuabgleich zusätzliche Bandbreite beanspruchen. Der Test belegt die Übereinstimmung der Zustände, keine Aussage über das Spielgefühl bei hohem Ping.

### Lokale Abnahme

`npm run test:rooms` prüfte vier parallele Räume mit je zwei Runden, Wechsel der Leitung, Zuschauer und Wiederverbindung. In Edge mit SwiftShader liefen elf Produktionsfälle und zusätzlich sechs Kartenbesuche im Entwicklungsserver. Der erste Browservergleich las noch feste Positionsfelder aus kompakten Paketen und brach ab. Die aktualisierte Prüfung benutzt für diese unabhängige Messung einen bisherigen Empfänger und drei kompakte Empfänger. In allen vier Kombinationen aus Szene und Taktrate wurde eine Nachricht gezielt ausgelassen und der Neuabgleich vor der Endprüfung angefordert. Das separat installierte SDK 0.4.0 prüfte auch den historischen Abstand und die Strahlabfrage in Node und Edge.

## Phase 26 · 17.12.2026

Windows x64, Ryzen 7 5700X, Node 25.8.1, WASM-Release mit wasm-opt. Kern auf Basis von 24ba59c, Racing a51195f, Shooter d354efc. Dieselben isolierten Bewegungsversuche und dieselbe Geometrie wie in Phase 25. Reproduktion im Kern-Stamm mit `node tools/shooter-compare.mjs`, `node tools/racing-compare.ts --json` und `node --expose-gc tools/quality.ts --quick`.

| Test in m | Shooter bei 60 FPS | Kern mit Richtungsprofil bei 60 und 120 Hz |
|---|---:|---:|
| Gehen | 10,53918 | 10,53916 |
| Sprint | 17,02999 | 17,03001 |
| Seitwärts | 8,96789 | 8,96790 |
| Geduckt | 4,39401 | 4,39404 |
| Sprunghöhe | 1,47000 | 1,47000 |
| Wand | 5,66000 | 5,66000 |

Die folgende Tabelle zeigt den größten räumlichen Abstand während der gesamten vier Sekunden, einschließlich des Endpunkts. Die Werte sind auf 0,01 mm gerundet. Beide Startseiten sowie beide neuen Tickraten ergaben jeweils denselben gerundeten Wert. Das Vergleichsprofil der Phase 25 läuft weiterhin bei 60 Hz.

| Karte und Weg | Phase 25, angepasst | Phase 26, Richtungsprofil |
|---|---:|---:|
| Momiji gerade | 76,48 mm | 0,01 mm |
| Momiji diagonal | 1036,29 mm | 0,01 mm |
| Frostwerk gerade | 76,48 mm | 0,01 mm |
| Frostwerk diagonal | 5065,14 mm | 0,16 mm |

Die zwölf Vergleichsläufe und 16 neuen Kartenläufe verwenden dieselben statischen Boxen aus den Shooter-Karten. Der Shooter läuft mit der jeweiligen Vergleichsfrequenz. Der Abstand beschreibt Positionen zu den gemessenen Ticks. Daraus folgt keine Gleichheit bei kontinuierlicher Kameraänderung, Netzeingaben oder anderen Bewegungsabläufen.

Der zweite vollständige Vergleich nach Abschluss der Browsertests lieferte dieselben Bewegungsdaten und Hashes. Bei 60 Hz und Richtungswechseln auf ebener Fläche ergeben sich für 100 Blöcke mit je 1.200 Updates nach zehn Aufwärmblöcken folgende Zeiten. Kern enthält den Transformtransfer. Die Steuerbefehle liegen für diesen Zeitvergleich bereits in Weltachsen vor.

| Einzelfigur | Median in µs pro Update | P95 der Blockmittel in µs |
|---|---:|---:|
| Shooter | 0,361 | 0,997 |
| Kern mit Werten der Phase 25 | 0,541 | 0,864 |
| Kern mit Richtungsprofil und zwei Teilschritten | 0,910 | 1,276 |

Auf coast2 erreichte das originale Fahrmodell über die SDK-Uhr nach 30 Sekunden bei 30, 60 und 144 FPS jeweils 1077,2525 m, eine Querposition von 1,331 m und 65,586 km/h. Auch nach einer simulierten Sekunde ohne Bilder ab Sekunde zehn waren die ungerundeten Endwerte nach dem Aufholen exakt identisch. Der variable Kontrolllauf erreichte bei 144 FPS 1086,5648 m. Der historische CPU-Test aus Phase 25 ergab 55,1 µs Median und 107,9 µs P95. Die Einschränkung zur Anzahl der Bot-Aufrufe gilt weiterhin.

Die Kurzprüfung lief parallel zu Browserprüfungen. Fünf Szenen einschließlich zehn Figuren im neuen Profil liefen jeweils zweimal 10.000 Ticks mit endlichen Werten und wiederholbaren Hashes. 200 Szenenwechsel ergaben 0 Byte WASM-Wachstum und +116,6 KiB gemessene JS-Heap-Differenz nach GC. Die optimierte WASM-Datei ist 288.194 Byte groß.

Edge mit SwiftShader meldete in einzelnen Läufen bei aktivem Multisampling einen WebGL-Fehler 1282 beim Kopieren des Bildpuffers. Farbwerte und Geometrie waren vorhanden. Der isolierte Forma-Pixeltest wartet nun auf die Verfolgerkamera und verwendet für den Softwaretest einen WebGL2-Kontext ohne Multisampling. Alle elf Produktionsfälle und der Entwicklungstest liefen damit durch. Die Kamera, die reguläre Kantenglättung und die beiden Spiele wurden nicht umgestellt. Die Ursache des sporadischen Fehlers mit Multisampling und das Verhalten auf echter Hardware bleiben offen.

## Phase 25 · 17.12.2026

Windows x64, Ryzen 7 5700X, Node 25.8.1, WASM-Release mit wasm-opt, Kern fd7d40b plus Vergleichswerkzeuge. Racing a51195f, Shooter 0b42b56. Im Shooter waren sight.js und sight.test.js lokal geändert. Die Messung importiert beide Dateien nicht. Aus dem Kern-Stamm nach dem Playground-Build mit `node tools/racing-compare.ts --json` und `node tools/shooter-compare.mjs` wiederholbar. Keine Messung der gesamten Spiele, Grafik oder Netzlaufzeit.

### Racing auf coast2

30 Sekunden bei simulierten Bildraten. Die erste Zeile berechnet Lenkung und Gas aus dem jeweiligen Fahrzeugzustand pro Bild neu. Für die folgenden Zeilen wurde der 60-Hz-Autopilot einmal aufgezeichnet und exakt dieselbe Folge aus 1.800 Befehlen abgespielt. Beim variablen Versuch teilen Befehlsgrenzen die Bilder zusätzlich, jeder Abschnitt wird in gleich lange Schritte bis 1/120 s geteilt. Das ist ein kontrollierter Versuch, keine Aufnahme einer echten Partie.

| Strecke in m mit originalem driveCar | 30 FPS | 60 FPS | 144 FPS |
|---|---:|---:|---:|
| Bisheriger Autopilotvergleich | 1075,753 | 1077,252 | 1077,449 |
| Gleiche Befehle, variable Schritte | 1077,2525 | 1077,2525 | 1086,5648 |
| Gleiche Befehle, feste 120 Hz | 1077,2525 | 1077,2525 | 1077,2525 |

Der feste Versuch prüft zusätzlich Querposition und Geschwindigkeit vor dem Runden exakt gegen den Referenzlauf. Der eigene Kern-Wagen mit Sinuslenkung erreichte bei allen drei Bildraten nach 1.800 Ticks denselben Hash 61b28595289d6675. Andere Fahrzeugtests ergaben für Racing und Kern jeweils 217,3 und 119,5 km/h Spitze nach 40 s, 24,00 und 12,85 m Bremsweg ab 100 km/h, 1,83 und 1,13 s Drift. Die Geschwindigkeit beim Drift änderte sich um +38,1 und −10,3 km/h.

Der historische CPU-Test über 50.000 Stichproben nach 1.000 Aufwärmrunden ergab für zwei Fahrerschritte und ein Update für fünf Bots 54,3 µs Median und 137,6 µs P95. Racing ruft offline die Bots tatsächlich pro Teilschritt auf. Der Test unterschätzt daher den Umfang. Kern mit einem Wagen, Eingabe, Schritt, Transfer und Telemetrie erreichte 0,4 und 0,9 µs. Daraus lässt sich kein Beschleunigungsfaktor für Racing ableiten.

### Shooter

Sechs Einzelversuche auf flachem Boden. Eine Sekunde einpendeln, zwei Sekunden Taste halten, eine Sekunde auslaufen. Gemessen wird der horizontale Endabstand oder die höchste beobachtete Sprungposition. Beim Shooter erfolgt die Abtastung pro Bild, bei Kern pro Tick. Die Anpassung übernimmt nur Controllerwerte im Test, siehe `matched`. Kern liefert je Konfiguration und Tickrate bei 30, 60 und 144 FPS denselben Hash.

| Meter | Shooter 60 FPS | Kern Standard 60 Hz | angepasst 60 Hz | angepasst 120 Hz |
|---|---:|---:|---:|---:|
| Gehen | 10,539 | 7,961 | 10,533 | 10,533 |
| Sprint | 17,030 | 13,878 | 17,023 | 17,024 |
| Seitwärts | 8,968 | 7,961 | 10,533 | 10,533 |
| Geduckt | 4,394 | 3,992 | 4,390 | 4,388 |
| Sprunghöhe | 1,470 | 0,850 | 1,400 | 1,435 |
| Wand | 5,660 | 5,650 | 5,660 | 5,660 |

Auf den Shooter-Exporten Momiji r4 und Frostwerk r5 wurden die 135 bzw. 104 ungedrehten Boxen für beide Controller gleich aufgebaut. Auf beiden Startseiten drei Sekunden vorwärts sprinten, dann eine Sekunde anhalten. Im Ausweichversuch zusätzlich in Sekunde zwei rechts drücken. Alle zwölf Läufe bei 60 Hz. Der Faktor 0,85 verändert ausschließlich die seitliche Eingabe in Kern. Beide Seiten lieferten auf fünf Nachkommastellen dieselben Abstände.

| Abstand der Positionen in m, Ende / Maximum | Gerade | Diagonal | Diagonal mit Faktor 0,85 |
|---|---:|---:|---:|
| Momiji | 0 / 0,076 | 1,036 / 1,036 | 0,499 / 0,499 |
| Frostwerk | 0 / 0,076 | 4,355 / 5,065 | 2,061 / 4,319 |

CPU auf freier Fläche mit Richtungswechsel jede Sekunde bei 60 Hz. Je 100 Blöcke à 1.200 Updates nach zehn Aufwärmblöcken. Median und P95 der Blockmittel in µs pro Update betrugen 0,389 und 0,797 für Shooter sowie 0,531 und 0,810 für Kern inklusive Transformtransfer. Die Unterschiede liegen unter einer Mikrosekunde. Die Messung enthält weder Sichtprüfung noch Waffen oder Kartenboxen.

## Phase 24 · 17.12.2026

Windows x64, Ryzen 7 5700X, Node 25.8.1, WASM-Release mit wasm-opt. `node tools/forma-bench.mjs` lädt jedes geprüfte Profil neunmal über das lokale Dateisystem mit neuem Anwendungscache. Nach zwei Aufwärmdurchläufen folgt der Median aus sieben Läufen. Die Simulation verwendet 600 Ticks bei 60 Hz. Pro Lauf wird dieselbe Geometrie in wechselnder Reihenfolge mit Setup 3 (ohne Materialtabelle) und Setup 4 getestet. Die Tickzeit umfasst Eingabe und WASM-Schritt. Kein Rendern und kein Szenenaufbau im Zeitfenster.

| Welt | Import ms | Setup 3 µs/Tick | Setup 4 µs/Tick | Differenz |
|---|---:|---:|---:|---:|
| Momiji | 76,53 | 1,598 | 1,235 | −22,7 % |
| Frostwerk | 35,37 | 1,109 | 1,149 | +3,6 % |
| Valley | 157,80 | 1,917 | 2,008 | +4,8 % |

Die drei Pakete enthalten keine für den Fahrversuch wirksamen individuellen Fahrkoeffizienten. Rust überspringt deshalb die zusätzliche Kontaktsuche. Die kleinen absoluten Differenzen unter 0,4 µs pro Tick belegen keinen allgemeinen Vorteil. Die Tests der isolierten Forma-Welt messen die Wirkung der Koeffizienten getrennt. Der WASM-Speicher blieb nach dem Aufwärmen je Welt konstant.

Edge 159 im Headless-Modus mit SwiftShader, 960 × 640 Fenster, Produktionsbuild. Zwei Besuche pro Karte mit derselben Sitzung, zuerst 60 Hz, dann 120 Hz. Die angegebene Ladezeit reicht vom Manifestabruf bis zur Rückgabe von Formas Lader. Sie schließt die erste GPU-Darstellung aus. Besuche mit bereits gefülltem Cache stehen in der zweiten Spalte der Zeitpaare. Die Heap-Stichproben hängen von der Speicherbereinigung ab.

| Welt | Laden ms erster / zweiter Besuch | JS-Heap Bytes erster / zweiter Besuch | WASM Bytes erster / zweiter Besuch | sichtbare Meshes |
|---|---:|---:|---:|---:|
| Momiji | 252 / 25 | 31 673 287 / 84 122 487 | 1 179 648 / 4 653 056 | 19 / 19 |
| Frostwerk | 274 / 88 | 30 012 935 / 101 587 429 | 1 179 648 / 4 653 056 | 19 / 19 |
| Valley | 1152 / 551 | 105 422 332 / 109 105 670 | 4 653 056 / 4 653 056 | 59 / 63 |

Der WASM-Speicher wuchs beim ersten Valley-Laden auf 4 653 056 Bytes und blieb anschließend konstant. Frühere Weltwurzeln waren beim Wechsel aus der Szene entfernt. Bei Valley meldete der Renderer jeweils 102 Geometrien und 3 Texturen einschließlich interner Renderer-Ressourcen. Das ist eine kurze Wechselprüfung. Eine Aussage über Langzeitlecks und Hardwareleistung erfordert längere Messungen mit Hardwarebeschleunigung.


**Regressionsprüfung der bisherigen Demos.** In zwei erfolgreichen Gesamtläufen lag der CPU-Median des Parcours bei 1,92 und 1,69 ms. Im ersten Lauf liefen weitere Tests, der Wert war 30,2 % über dem gespeicherten Vergleich. Der zweite Lauf ohne parallele Prüfläufe verringerte diese Differenz, zugleich stieg das 95. Perzentil der Framezeit von 41,675 auf 58,34 ms. Der Frame-Median blieb bei rund 37,5 ms. Sprint lag bei 1,825 und 1,88 ms CPU-Median sowie rund 33,34 ms Frame-Median. Beide Demos verwenden weiterhin den Aufbau ohne Forma-Materialtabelle. Die Ursache der Frame-Ausreißer lässt sich aus zwei Software-Rendering-Läufen nicht ableiten. Zur Nachprüfung `npm run test:browser` isoliert wiederholen und ergänzend im sichtbaren Playground mit Hardwarebeschleunigung messen.

Alle Werte sind echte Messungen. Sie gelten nur für die angegebene Umgebung.
Neu messen mit `node tools/engine-cli.ts benchmark_run [--suite stress|vehicles|collision]` (Node) oder im Playground über **Werkzeuge → Stress-Bench / Fahrzeug-Bench** (Browser).

## Phase 9 · Vergleich der Server-Tickraten am 16.12.2026

Windows, AMD Ryzen 7 5700X, Node 25.8.1, Rust/WASM im Release-Build. `node examples/web-demo/network-bench.mjs` simuliert vier Plätze, davon drei mit Vorwärtseingabe und ein ruhender Teilnehmer für die volle Dauer von 32 Sekunden. Median aus elf Läufen nach zwei Aufwärmläufen. Gemessen wird die Rechenzeit für Simulation und Erzeugung eines gemeinsamen Pakets bei 20 Spielständen pro Sekunde. Socket-Versand, Rendering und Betriebssystemplanung sind ausgeklammert.

| Szene | 60 Hz · ms je simulierter Sekunde | 120 Hz · ms je simulierter Sekunde |
|---|---:|---:|
| Sprint | 0,666 | 1,135 |
| Parcours | 0,909 | 1,597 |

Pro Client stiegen die regelmäßigen Spielstandsdaten von 3.360 auf 3.840 Byte/s durch die zusätzlichen Eingaben im Verlauf. Die Werte enthalten weder Protokollheader noch Pings. In einem separaten Vergleich mit vier dauerhaft vorwärts gesteuerten Teilnehmern betrug die Zielzeit bei beiden Tickraten 4,15 s im Sprint und 7,367 s im Parcours. Die Zwischenpositionen können sich durch die Schrittweite geringfügig unterscheiden.

## Phase 7 · Lokale Mehrspieler-Runden am 16.12.2026

Windows, Node 25.8.1, Edge 159 headless, SwiftShader, 936 × 548 CSS-Pixel. Produktions-Build mit je einer menschlichen Steuerung und drei Bots. Die automatisierte Eingabe hält vorwärts gedrückt. Die Simulation läuft mit 60 Ticks pro Sekunde, davon 120 für den Countdown. 30, 60 und 144 vorgegebene Bildschritte pro Sekunde führten jeweils zu denselben Platzierungen, Tickzahlen und Endzuständen.

| Demo | Ticks | Plätze in Teilnehmerreihenfolge | Prüfpunkte | Endzustand |
|---|---:|---|---:|---|
| Sprint | 428 | 1, 4, 3, 2 | 15 | `910f9e5cb0da8130` |
| Parcours | 611 | 2, 1, 2, 4 | 21 | `ee7fd66b18bedcb8` |

Alle vier Teilnehmer erzielten in beiden Läufen je 400 Punkte. Die CLI bestätigte beide Dateien. Die separate Messung über jeweils 40 echte Browserbilder nach zehn Aufwärmbildern ergab bei Sprint 37,50 ms Median und 37,51 ms p95, bei Parcours 37,505 ms und 41,675 ms. Der Software-Renderer erlaubt keine Aussage zur Bildrate auf einer Grafikkarte. [Testanleitung](multiplayer.md)

## Phase 5 · Browserlauf vom 16.12.2026

Windows, Node 25.8.1, Edge 159 im Headless-Modus mit SwiftShader und 936 × 548 CSS-Pixeln. Lokaler Produktions-Build mit frischem Profil je Seite. [Testanleitung](integration.md). Pro Szene folgen auf zehn Aufwärmbilder 40 gemessene Abstände zwischen requestAnimationFrame-Aufrufen. Der Startwert reicht vom Navigationsbeginn bis zum ersten Callback nach dem initialen Render-Aufruf. Die CPU-Spalte enthält die Zeit in der Zeichenfunktion einschließlich Simulation und Übergabe an WebGL.

| Szene | Start ms | Frame-Median ms | Frame p95 ms | CPU-Median ms | JS-Heap vorher → nachher in MB |
|---|---:|---:|---:|---:|---:|
| Sprint | 1089,56 | 25,005 | 29,175 | 1,11 | 5,97 → 7,06 |
| Parcours | 1001,52 | 29,170 | 33,340 | 1,15 | 6,53 → 8,08 |

Der vorherige erfolgreiche Lauf derselben Demos ergab 29,17 und 33,335 ms Median. Die Unterschiede von −14,3 % und −12,5 % können durch die Systemlast entstehen. Für Phase 4 gibt es keine vergleichbare vollständige Messung dieser Seiten. Die WASM-Speichergröße blieb in beiden Demos vor und nach Lauf und Replay bei 1.179.648 Byte. Heap-Stichproben hängen von der Speicherbereinigung ab. Die Messung erfasst weder GPU-Speicher noch die gesamte Prozessgröße.

Separat prüft der Browser die Simulation mit vorgegebenen Bildschritten für 30, 60 und 144 FPS. Jeweils 360 Ticks ergeben für das Fahrzeug `0e0ba9ebc61748aa` und für die Figur `a7bd82c45144e966`. Alle Ereignisse und zwölf Replay-Prüfpunkte stimmen je Szene überein. Diese Prüfung setzt keine tatsächlich erreichte Bildrate voraus.

## Testumgebung

| | |
| --- | --- |
| CPU | AMD Ryzen 7 5700X (8 Kerne) |
| RAM | 32 GB |
| GPU | NVIDIA GeForce RTX 4060 Ti (ANGLE / D3D11) |
| OS | Windows 11 Pro 10.0.26300 |
| Browser | Chromium 156 (Browser-Pane der Claude-Desktop-App), Viewport 1280×760, DPR 1, `crossOriginIsolated = true` |
| Node | v25.8.1 |
| Rust | 1.100.1, `wasm32-unknown-unknown`, Release + LTO, wasm-opt (wasm-pack 0.14) |
| Datum | 16.12.2026 |

## M2 – Entity-Stresstest

Würfel prallen in einer Arena ab (Integration von Position und Rotation, Arena-Grenzen) und werden über **ein** `InstancedMesh` gezeichnet.
Rust exportiert interpolierte 4×4-Matrizen (64 B + 4 B ID pro Entity), JavaScript kopiert den Block mit einem `Float32Array.set()`.

### Pro Tick bzw. Frame (`benchStress`, 600 Ticks, 120 Warm-up, Batches à 10)

Median / P95 / P99 in Millisekunden. **Neu gemessen in M16** (16.12.2026, aktueller Build mit `nlerp`, Browser cross-origin-isolated). Die alte Tabelle stammte aus der `slerp`-Zeit und ist ersetzt.

| Entities | Simulation/Tick (Browser) | Transfer/Frame (Browser) | Simulation/Tick (Node) | Transfer/Frame (Node) |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 0.0055 / 0.0070 / 0.0105 | 0.0035 / 0.0060 / 0.0225 | 0.0038 / 0.0045 / 0.0059 | 0.0028 / 0.0042 / 0.0048 |
| 1.000 | 0.0245 / 0.0325 / 0.0790 | 0.0245 / 0.0315 / 0.0345 | 0.0255 / 0.0428 / 0.0588 | 0.0250 / 0.0435 / 0.1379 |
| 10.000 | 0.2475 / 0.2950 / 0.3210 | 0.2470 / 0.3030 / 0.3265 | 0.2562 / 0.2748 / 0.4471 | 0.2502 / 0.2729 / 0.2939 |

Gegenüber Phase 1 ist der Transfer bei 10.000 Entities von 0,345 auf 0,247 ms (Browser, Median) gesunken (`nlerp`). Die Simulation ist unverändert.

„Transfer“ = `sync_matrices()` in Rust (Interpolation – zum Messzeitpunkt `slerp`, seit QA `nlerp` – + Matrixaufbau + Pufferschreiben) plus Erzeugen der Typed-Array-Views in JS.
Der Datentransfer selbst ist kopierfrei. Die Kosten entstehen fast vollständig beim Interpolieren und Matrixaufbau in Rust.

State-Hashes nach dem Lauf sind in Browser und Node identisch (`9d43508a…`, `dfb85e72…`, `6a14ebab…` für Seed 1) und in M16 unverändert gegenüber Phase 1.

### Gesamter Frame im Playground (300 Frames, 60 Frames Warm-up; Phase 1)

In M16 nicht neu gemessen: Der Browser-Pane war während des Laufs verdeckt, `requestAnimationFrame` lief nicht. Werte aus einem verdeckten Fenster wären ungültig.

Der Monitor läuft mit 240 Hz. Alle drei Varianten erreichen das vsync-Limit: **240 FPS, Frame-Median 4,2 ms, P95 4,3 ms**.
Render-CPU-Zeit (Median) ≈ 0,1 ms. Diese Messung lief ohne Cross-Origin-Isolation (Timer-Auflösung 0,1 ms), daher stehen hier keine Teilwerte unter 0,1 ms.
Schatten werden ab mehr als 1.000 Instanzen bewusst abgeschaltet.

### Bewertung

- 10.000 dynamische Entities kosten bei 60 Hz etwa 0,6 ms pro Frame in WASM. Das sind rund 3,5 % eines 16,7-ms-Budgets.
- Der Export ist teurer als die Simulation. Optimierungsansatz: `nlerp` statt `slerp` bei der Interpolation (siehe QA-Abschnitt unten).

## M4 – Fahrzeugmodell: Rust/WASM vs. TypeScript-Referenz

Gleiches Fahrmodell, gleiche Eingabesequenz (Lenk-Sinus, Gas/Bremse, Handbremse). Methodik (`benchVehicles`):
300 Ticks Warm-up, 600 gemessene Ticks, 5 Durchläufe mit abwechselnder Reihenfolge, Messung in Batches à 10 Ticks.
Angegeben: Median / P95 in ms pro Tick über alle Batches.

- **Rust**: `set_input` + `step` (2 WASM-Aufrufe pro Tick).
- **Rust + Transfer**: zusätzlich `sync()` (Interpolation + Export, Stride 10) und Lesen aller Positionen in JS.
- **JS**: TypeScript-Referenz (Struct-of-Arrays, `Float64Array`); der Zustand liegt bereits in JS, es gibt keinen Transfer.

### Browser (Chromium 156, cross-origin-isolated, Timer 5 µs)

| Fahrzeuge | Rust | Rust + Transfer | JS | JS / (Rust+Transfer) |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0.0000 / 0.0005 | 0.0005 / 0.0010 | 0.0010 / 0.0025 | 2.0 |
| 10 | 0.0010 / 0.0015 | 0.0015 / 0.0025 | 0.0025 / 0.0035 | 1.7 |
| 100 | 0.0060 / 0.0080 | 0.0095 / 0.0140 | 0.0140 / 0.0185 | 1.5 |
| 1.000 | 0.0595 / 0.0685 | 0.0950 / 0.1200 | 0.1440 / 0.1770 | 1.5 |

Bei 1 und 10 Fahrzeugen liegen die Werte nahe der Timer-Auflösung (Batch-Auflösung 0,5 µs). Sie taugen nur als grobe Größenordnung.

### Node v25.8.1

| Fahrzeuge | Rust | Rust + Transfer | JS | JS / (Rust+Transfer) |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0.0003 / 0.0008 | 0.0005 / 0.0018 | 0.0008 / 0.0037 | 1.53 |
| 10 | 0.0011 / 0.0014 | 0.0019 / 0.0023 | 0.0026 / 0.0035 | 1.34 |
| 100 | 0.0061 / 0.0091 | 0.0108 / 0.0231 | 0.0099 / 0.0153 | **0.92** |
| 1.000 | 0.0613 / 0.0903 | 0.1051 / 0.1404 | 0.0903 / 0.1200 | **0.86** |

### Bewertung (ehrlich)

- Die reine Rust-Simulation ist überall schneller als die JS-Referenz, im Browser etwa 2,4× bei 1.000 Fahrzeugen.
- **In Node ist JS ab ~100 Fahrzeugen schneller als Rust + Transfer.** V8 in Node optimiert die SoA-Schleife besser als Chromiums V8 in diesem Build. Der Export kostet hier etwa 40 % der WASM-Zeit.
- Der Transfer enthält Arbeit, die JS nicht leistet: Render-Interpolation mit `slerp` und das Packen von Quaternionen. Ein Export ohne Interpolation oder nur mit Positionen wäre billiger. Er wird erst gebaut, wenn ein Spiel ihn braucht.
- Für ein einzelnes Spielerfahrzeug (Racing-Pilot) sind beide Varianten mit < 1 µs pro Tick vernachlässigbar. Für die Entscheidung zählen Determinismus, gemeinsame Logik mit nativen Builds und Replays, nicht Geschwindigkeit.

### Genauigkeit Rust ↔ JS (Fahrtests, identische Eingaben)

Maximale Positionsabweichung über den ganzen Test: 0,00002–0,0031 m (größter Wert: 43 s Ausrollen).
Rust rechnet in f32, JS in f64, und `sin/cos/tan/exp` unterscheiden sich in den letzten Bits. Bit-Gleichheit zwischen Rust und JS ist deshalb **nicht** das Ziel.
Bit-Gleichheit gilt zwischen Rust-Läufen: Replays reproduzieren alle Checkpoint-Hashes exakt (Browser, Node, native Tests).

### Replay-Kosten

Slalom-Replay mit 600 Ticks: 7.665 Bytes (12 B pro Tick + Header + 20 Checkpoints). Die Wiedergabe im Schnelldurchlauf dauert 0,07–0,11 ms.

## M6 – Kollision (statische Collider)

`benchCollision` in Node v25.8.1 (Release-WASM): 300 Ticks, 60 Warm-up, Batches à 10, Median ms pro Tick. Szenario: zufällig verteilte, gedrehte Boxen und Kugeln als Statics. Die Dynamics sind planare Kugeln (r = 1,2 m), die mit bis zu 15 m/s fahren. „ohne“ ist dieselbe Welt ohne Statics.

| Statics | Dynamics | Brute Force | mit Grid | ohne Statics | Kontakte/Tick |
|--:|--:|--:|--:|--:|--:|
| 135 | 1 | 0,0009 | 0,0013 | 0,0004 | 0,01 |
| 135 | 100 | 0,018 | 0,030 | 0,004 | 4,3 |
| 135 | 1000 | 0,269 | 0,283 | 0,011 | 61,9 |
| 1000 | 1 | 0,0012 | 0,0003 | 0,0001 | 0,01 |
| 1000 | 100 | 0,318 | 0,024 | 0,003 | 18,6 |
| 1000 | 1000 | **3,35** | **0,30** | 0,019 | 91,4 |
| 5000 | 100 | 1,95 | 0,019 | 0,001 | 6,5 |
| 5000 | 1000 | **19,1** | **0,32** | 0,010 | 80,9 |

**Bewertung**
- Der reale Fall ist ein Fahrzeug in einer Forma-Welt mit 135 Collidern. Er kostet unter 2 µs pro Tick, egal ob mit oder ohne Grid.
- Brute Force wird erst bei vielen dynamischen *und* vielen statischen Collidern zum Problem: 1000 × 5000 braucht 19 ms pro Tick und sprengt damit das 16,7-ms-Budget bei 60 Hz. Das ist der nachgewiesene Bedarf für die räumliche Unterteilung.
- Das uniforme XZ-Grid greift ab 64 Statics und bringt in diesen Fällen Faktor 11 bis 60. Bei 135 Statics mit vielen Dynamics ist es leicht langsamer (Hash-Lookups); das ist bei 0,03 ms bedeutungslos.
- Grid und Brute Force liefern **identische** Ergebnisse: gleiche Kontaktzahlen in der Tabelle, und der Test `grid_matches_brute_force` prüft 4.000 Zufallsfälle bitgenau. Replays bleiben daher unabhängig vom Index gültig.

## QA – Interpolation `nlerp` statt `slerp`

Die Render-Interpolation (`Transform::lerp`) nutzt für die Rotation jetzt normalisiertes lineares Lerp auf dem kürzesten Weg statt `slerp`. Zwischen zwei Ticks sind die Winkel klein. Ein Test sichert ab, dass die Abweichung zu `slerp` bei 0,25 rad pro Tick unter 0,001 rad bleibt. Die Simulation und die State-Hashes sind davon nicht betroffen.

Messung mit `benchmark_run --suite stress` in Node, je zwei Läufe, Median des Transfers pro Frame:

| Entities | vorher (`slerp`) | nachher (`nlerp`) |
|--:|--:|--:|
| 1.000 | 0,036–0,051 ms | 0,025–0,031 ms |
| 10.000 | 0,376–0,382 ms | 0,264–0,266 ms |

Das spart rund 30 % beim Export. Die Browser-Tabelle oben stammt noch aus der Messung vor dieser Änderung.

## Phase 2 (M16): alle Suites neu gemessen

Gemessen am 16.12.2026. Node: `benchmark_run --suite all`; Browser: Chromium 156, cross-origin-isolated, über `window.playground.bench*`. Werte in ms pro Tick als Median / P95 / P99. Der Browser-Timer löst 5 µs auf, deshalb stehen dort Vielfache von 0,005.

### Physik (M10, eigene Engine; ab M16 mit Warm Start)

| Szenario | Körper | Node | Browser | Kontakte/Tick |
|---|--:|---|---|--:|
| pit-10 | 11 | 0.0039 / 0.0040 / 0.0048 | 0.005 / 0.015 / 0.015 | 10,8 |
| pit-100 | 101 | 0.0438 / 0.0479 / 0.0560 | 0.045 / 0.070 / 0.100 | 119,7 |
| pit-1000 | 1001 | 0.368 / 0.401 / 0.471 | 0.385 / 0.420 / 0.505 | 994,7 |
| pileup | 8 | 0.0013 / 0.0026 / 0.0030 | – | 2,0 |
| resting | 10 | 0.0031 / 0.0032 / 0.0033 | – | 9,0 |

Gegenüber M10 ohne Warm Start (pit-1000: 0,3875 / 0,5486 / 0,6836) ist der Wert gleich oder leicht besser. Warm Start kostet also keine messbare Zeit. Hashes sind in Browser und Node gleich.

### Character-Controller (mehrere Figuren auf dem Testparcours)

| Figuren | Node | Browser |
|--:|---|---|
| 1 | 0.0021 / 0.0032 / 0.0067 | 0.005 / 0.010 / 0.015 |
| 10 | 0.0201 / 0.0257 / 0.0288 | 0.025 / 0.035 / 0.045 |
| 100 | 0.2104 / 0.2711 / 0.2823 | 0.255 / 0.315 / 0.335 |

Die Kosten wachsen linear mit etwa 2 µs pro Figur. Figuren kollidieren nicht untereinander (nur mit Statics).

### Fahrzeuge (Rust vs. TS-Referenz)

| Fahrzeuge | Rust (Node) | Rust+Transfer (Node) | JS (Node) | Rust+Transfer (Browser) | JS (Browser) |
|--:|---|---|---|---|---|
| 1 | 0.0002 / 0.0005 / 0.0012 | 0.0004 / 0.0010 / 0.0022 | 0.0006 / 0.0028 / 0.0050 | 0.0005 / 0.0010 / 0.0015 | 0.0005 / 0.0025 / 0.0040 |
| 10 | 0.0007 / 0.0009 / 0.0013 | 0.0011 / 0.0015 / 0.0020 | 0.0015 / 0.0020 / 0.0024 | 0.0010 / 0.0020 / 0.0025 | 0.0020 / 0.0035 / 0.0100 |
| 100 | 0.0060 / 0.0062 / 0.0065 | 0.0086 / 0.0092 / 0.0106 | 0.0079 / 0.0100 / 0.0141 | 0.0085 / 0.0125 / 0.0145 | 0.0155 / 0.0205 / 0.0255 |
| 1000 | 0.0601 / 0.0625 / 0.0736 | 0.0851 / 0.0960 / 0.1020 | 0.0775 / 0.0975 / 0.1066 | 0.0850 / 0.0910 / 0.0960 | 0.1565 / 0.1640 / 0.1700 |

Wie in Phase 1: Im Browser ist Rust+Transfer etwa 1,8× schneller als JS. In Node ist JS ab 100 Fahrzeugen gleichauf (V8 optimiert die Referenz dort besser).

### Kollision (Node)

| Statics | Dynamics | mit Statics | ohne | Kontakte/Tick |
|--:|--:|---|---|--:|
| 135 | 1 | 0.0009 / 0.0017 / 0.0019 | 0.0001 | 0,01 |
| 1000 | 100 | 0.0219 / 0.0238 / 0.0240 | 0.0030 | 18,6 |
| 1000 | 1000 | 0.269 / 0.277 / 0.277 | 0.016 | 91,4 |
| 5000 | 1000 | 0.320 / 0.341 / 0.344 | 0.017 | 80,9 |

### Langläufe (Node, `node --expose-gc tools/quality.ts`, je 100.000 Ticks)

| Szene | Entities | ms/Tick Median / P95 / P99 (max) | deterministisch | WASM-Wachstum |
|---|--:|---|---|--:|
| Racing (Skript-Fahrt) | 1 | 0.0005 / 0.0009 / 0.0016 (1,68) | ja | 0 B |
| Große Forma-Welt (mediterranean-valley) | 1 | 0.0016 / 0.0017 / 0.0024 (0,51) | ja | 0 B |
| Physik pit-100 | 101 | 0.0462 / 0.0482 / 0.0622 (0,31) | ja | 0 B |
| 10 Figuren | 10 | 0.0247 / 0.0330 / 0.0398 (0,26) | ja | 0 B |

Die Maxima sind einzelne Ausreißer durch GC oder das Betriebssystem. Ein Szenenwechsel (aufbauen, 30 Ticks, abbauen) kostet 0,85 ms. Nach 800 Wechseln ist der WASM-Speicher nicht gewachsen; der JS-Heap wuchs um 162 KB (nach 160 Wechseln 92 KB, also nicht linear; kein Leck erkennbar).

### Build und Laden

| | Größe | gzip |
|---|--:|--:|
| WASM (Phase 1 / M11 / M16) | 179 KB / 192.033 B / 202.216 B | 79.063 → 83.390 B |
| Playground `index.js` | 488 KB | 129 KB |
| GLTFLoader (eigener Chunk, nur Character- und Animations-Szene) | 291 KB | 78 KB |
| Kamera-Modul allein (esbuild) | 9,8 KB | 3,7 KB |

- `WebAssembly.compile` in Node dauert 0,28 ms (Median über 20 Läufe; V8 kompiliert lazy).
- Im Dev-Server ist `DOMContentLoaded` nach 85 ms erreicht (lokal, Cache warm). Das ist kein Produktionswert.
- Der WASM-Zuwachs in M16 (+10 KB) kommt vom Warm-Start-Cache, vor allem vom Sortieren. Akzeptiert als Abwägung für ruhende Stapel ohne Restgeschwindigkeit.

## Phase 4 · Kurze Sichtabfragen und Instanzen

16.12.2026, Windows x64, Node 25.8.1, WASM-Release, `node tools/engine-cli.ts shared_bench`. Gleiche lokale Maschine, getrennte Messläufe mit schwankender Hintergrundlast. Angaben in Millisekunden je Durchlauf.

| Messung | Median | P95 | P99 |
| --- | ---: | ---: | ---: |
| 256 Valley-Rays vor M25 | 12,891 | 19,443 | 19,760 |
| 256 Valley-Rays nach M25 | 1,202 | 1,997 | 2,003 |
| 10.000 Instanzen nach Sichtbarkeit und LOD sortieren | 0,224 | 0,240 | 0,247 |

Bei den Strahlen gab es fünf Aufwärmrunden und 30 Messungen inklusive WASM-Aufruf und Ergebnisübertragung. Karte mediterranean-valley@1, Länge 12 m. Beide Läufe ergaben 256 Treffer mit ID-Summe 468151632511. Zusätzlich vergleicht der Rust-Test 1.500 Strahlen und Kugelabfragen mit der linearen Suche.

Die Instanzmessung verwendet zehn Aufwärmrunden und 30 Messungen, Seed 1, Arena-Halbausdehnung 120 m und sechs feste Sichtflächen. 880 Instanzen lagen nah, 1.753 fern und 7.367 außerhalb. Die Messung erfasst ausschließlich die CPU-Klassifizierung. Upload, GPU, Gesamtframe und die Online-Spiele sind ausgenommen.

## Phase 60 · Netzwerk

Windows x64, Node 25.8.1, Edge headless mit Software-Rendering, lokale WebSockets. Die Browserläufe mit zwei Profilen nutzten den Racing-Produktionsbuild und den Shooter-Entwicklungsserver mit nativem Rust-Debugserver. Messung am 18.12.2026.

| Steuerdaten zum Server | Nachrichten | Gleichwertiges JSON in Bytes | Kompakt in Bytes | Ersparnis |
|---|---:|---:|---:|---:|
| Racing | 282 | 27.420 | 8.808 | 67,9 % |
| Shooter | 1.249 | 1.318.038 | 1.141.929 | 13,4 % |

Die Browserproben `browser-test.mjs` und `check-party.mjs` zählen die tatsächlichen WebSocket-Nutzdaten des kompakten Formats. Als Vergleich serialisieren sie die identischen Werte mit Feldnamen. Beim Shooter fehlen im Vergleich die inzwischen entfallenen, serverseitig berechneten Felder. Die Ersparnis gilt nur für diese Nachrichten. WebSocket-Header, TLS und Serverantworten sind ausgeschlossen.

`node tools/network60.mjs` mit installiertem Racing und gebautem Shooter-Debugserver misst je 30 lokale Ping/Pong-Runden nach zwei Aufwärmrunden. Racing erreichte im Median 0,603 ms und im P95 0,752 ms. Beim Shooter waren es 0,578 ms und 0,724 ms. Die Werte hängen von der lokalen Last ab. Zeitabstände aus Playwright-Ereignissen schwankten während des Ladens bis über zehn Sekunden und wurden deshalb nicht als Netzlaufzeiten gewertet. Eine Verbesserung des Internet-Pings ist nicht belegt.

### Synthetische Wiedergabe

`node --test packages/engine-runtime/test/network60.test.ts` simuliert 20 Updates pro Sekunde, geordnete Zustellung und 2.900 Abtastungen pro Profil nach einer Sekunde Vorlauf. Gezählt werden Zeitpunkte, zu denen der gewünschte Wiedergabezeitpunkt hinter dem neuesten verfügbaren Wert in Richtung Zukunft liegt. Der Vergleich nutzt 55 ms Grundpuffer und eine bekannte Grundlaufzeit. Das Modell misst fehlende Stützwerte für die Interpolation. Sichtbare Ruckler, echte TCP-Verluste und die individuelle Spielphysik erfasst es nicht.

| Profil | Einfache Laufzeit und Schwankung | Ausgelassene Updates | Fest | Adaptiv |
|---|---|---|---:|---:|
| LAN | 2 ms | keine | 0 | 0 |
| WLAN | 35 bis 70 ms | keine | 747 | 0 |
| Mobil | 90 bis 165 ms | jedes 11. | 1.843 | 182 |
| Stoßweise | 55 bis 165 ms | jedes 7. | 2.529 | 728 |

Der zusätzliche Puffer kostet bei unregelmäßiger Zustellung bis zu 60 ms Darstellungsverzögerung für andere Spieler. Die lokale Steuerung und die Server-Tickrate bleiben unverändert.

## Phase 61 · Fahr- und Bewegungsphysik

Windows x64, Ryzen 7 5700X, Node 25.8.1. `node tools/physics61.mjs` lädt die geprüften Archive 0.13.0 und 0.14.0 aus `.engine/sdk`. Je Szenario wechseln die Versionen ihre Reihenfolge. Nach drei Aufwärmläufen folgt der Median aus neun Läufen mit jeweils 10.000 Aufrufen inklusive WASM-Übergabe. Die Fahrprobe variiert Lenken, Handbremse und Gas. In den Duellkarten läuft eine Figur mit wechselnder Blickrichtung. Gemessen wird nur der jeweilige Bewegungsschritt.

| 10.000 Aufrufe | 0.13.0 | 0.14.0 |
|---|---:|---:|
| Racing | 10,093 ms | 10,017 ms |
| Frostwerk | 23,520 ms | 25,547 ms |
| Momiji | 26,837 ms | 29,070 ms |

Die Tabelle zeigt den abschließenden Lauf. In den fünf lokalen Durchläufen schwankte Racing mit 0.14.0 zwischen 7,342 und 11,214 ms. Ein Geschwindigkeitsgewinn ist daraus nicht ableitbar. Im Shooter stieg der Zeitbedarf in allen fünf Läufen. Im letzten Lauf waren es rund 0,20 bis 0,22 Mikrosekunden zusätzlich pro Figur und Schritt. Änderungen an der Laufbahn beeinflussen ebenfalls die Zahl der geprüften Kontakte.

Im separaten Extremtest startet die Figur bei x = −1 m mit 240 m/s quer vor einer 2 cm dünnen Wand um x = 0. Nach einem Schritt von 1/120 s lag sie früher bei +0,994 m und jetzt bei −0,350 m. Das ist ein künstlicher Korrekturfall weit oberhalb des Sprinttempos. Bei einem einzelnen Rückstoß von 0,02 rad betrug die vertikale Abweichung nach 0,5 s zwischen 30 und 144 FPS früher 0,00008944 rad und jetzt rund 1,08 × 10⁻¹⁸ rad.
