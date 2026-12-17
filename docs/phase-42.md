# Phase 42 · Racing mit Kern als einziger Fahrphysik

Die weitere Übernahme der Offline-Spielregeln ist in [Phase 43](phase-43.md) dokumentiert.

[Lokales Rennen öffnen](http://127.0.0.1:5340/?track=coast2&opponents=medium). Eine bereits geöffnete Seite neu laden. Unter „Spielen“ lassen sich eine bis drei Runden, Gegner und die Modi „Klassisch“ oder „Action“ auswählen. Die Garage bestimmt das Fahrzeug. Der Parameter `pilot=1` ist entfallen. Alte Links funktionieren weiterhin.

## Was während einer Fahrt passiert

Der lokale Kern-Server bindet die Racing-Module beim Ausliefern im Speicher um. Er ersetzt die bisherige Bewegungsberechnung in `driving.js` und Teile von `action.js`. Der Simulator erhält einen festen Zeitschritt von 1/120 Sekunde. Die Darstellung interpoliert zwischen den Schritten. Der alte Fahrpfad, der Parallelvergleich und der Umschaltknopf entfallen. Die Fassung mit Rückfall ist in [Commit 00f6fe1](https://github.com/mvriu5/kern/commit/00f6fe140968660553963c1dcc6ea2210a7efe0c) erhalten.

| Bereich | Kern in Rust/WASM | Racing und Browser |
|---|---|---|
| Spieler | Antrieb, Schaltung, Bremsen, Drift, Grip, Wandkontakt, Nitro | Streckenabfragen, Sprünge, Landungen, Hindernisse, Belohnungen und Effekte |
| Gegner | Spurwahl, Kurventempo, Überholen, Drift, Beschleunigung, Nitro und Windschatten | Streckenhinweise, Abzweigungen, Startaufstellung und Abstand zwischen KI-Fahrzeugen |
| Kontakte | Stöße zwischen Spieler und KI sowie lokale Verarbeitung eingehender Party-Impulse | Darstellung, Meldungen, Netzwerk und Server |
| Action | Flugbahnen und Geschwindigkeit bei Rakete und Stern | Aufnahme, Auswahl, Zielprüfung, Trefferfolgen und Anzeige |
| Spielablauf | Fester Takt im Kern-Adapter | Rundenzeiten, Wertung, Ghost, Menüs, Ton und Grafik |

Die Strecken- und Fahrzeuglisten stammen direkt aus Racing. Es gibt keine Freigabeliste mehr. Bei einer geänderten Modulstruktur bricht der Server die Transformation ab. Ein fehlendes SDK verhindert den Start. Bei einem Fehler im Simulationsschritt stoppt die Fahrt und „Neu laden“ startet die Anwendung neu. Ein Laufzeitfehler kann den aktuellen Lauf kosten.

## Testen

In `examples/web-demo` nacheinander `npm run build`, `npm run test:migration`, `npm run test:phase42` und für den manuellen Start `npm run pilot:racing` ausführen. Für einen kurzen Lauf im Projektstamm steht `node tools/pilot41.mjs --quick` zur Verfügung. Die Skriptnamen der vorherigen Phasen bleiben als Einstiegspunkte erhalten und testen jetzt den aktuellen Pfad.

Der Node-Test bindet dieselben Transformationen wie der Server ein und gibt feste Eingaben über einen Fahrregler vor. Action-Tests verwenden einen festen Startwert für die Item-Auswahl. Im Browser wird er je Rennen neu gewählt. Die Tests messen Zielankunft, endliche Zustände und reproduzierbare Rundenzeiten bei identischem Szenario. Die frühere Gleichheit zur alten Fahrphysik ist kein Abnahmekriterium mehr.

Die Umstellung betrifft den lokalen Kern-Server. Das eigenständige Racing-Projekt, dessen produktiver Server, Forma und Shooter bleiben unverändert. Eine vollständige Online-Partie und das Fahrgefühl auf echter Grafikhardware sind noch offen.
