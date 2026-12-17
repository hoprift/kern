# Phase 32 · Kern als lokaler Beobachter

Dieser Bericht beschreibt den Stand vor Phase 33. Die Startbefehle gelten weiterhin. Für das aktuelle [Vergleichsmodell](phase-33.md) wird SDK 0.8.0 verwendet.

**Beide Spiele behalten die Kontrolle.** Kern berechnet parallel eine zweite Bewegung. Es gibt keinen Rückkanal für Positionskorrekturen, Spielbefehle, Treffer, Punkte oder Netzwerkdaten. Die Messergebnisse bleiben lokal.

## Start

Im Verzeichnis `examples/web-demo` startet jeder Befehl eine eigene Testinstanz. Auf diesem Rechner ist das geprüfte SDK 0.7.0 vorhanden. In einem frischen Checkout zuerst die Abhängigkeiten installieren und `npm run test:sdk` ausführen. Die beiden Spiele liegen als installierte Nachbarprojekte neben Kern. Der Server benötigt außerdem `tar` zum Lesen des lokalen Archivs.

| Spiel | Befehl | Adresse |
|---|---|---|
| Racing | `npm run shadow:racing` | [Neon Coast und Streckenauswahl](http://127.0.0.1:5332/?kern=1) |
| Shooter | `npm run shadow:shooter` | [Schießstand](http://127.0.0.1:5333/?kern=1) |

Die Testserver binden nur an die lokale Adresse. Sie verwenden die echten Spielmodule. Ein Vite-Plugin fügt beim Ausliefern zwei Messpunkte vor und nach dem jeweiligen Bewegungsschritt ein. Fehlt der erwartete Quelltext oder ist er mehrdeutig, bleibt das Modul unverändert und der Server warnt. Das Paket wird anhand der Prüfsumme des zuvor getesteten Archivs kontrolliert. Für beide Tests wird ein eigener Vite-Cache unter `.engine` verwendet.

Die Spielordner bleiben gemäß den Kern-Projektregeln schreibgeschützt. Reguläre Spielstarts und bestehende Online-Versionen enthalten keinen Beobachter. Die Testserver starten weder Party-Dienste noch die Forma-Synchronisierung und verwenden keine produktiven Netzwerkverbindungen für die Messung. Zum Beenden im jeweiligen Terminal Strg+C drücken.

## Bedienung

Ohne `?kern=1` bleibt der Worker aus. Die Konsole zeigt eine Meldung beim ersten und bei jedem 240. Messwert. In der Browserkonsole stehen folgende Funktionen bereit.

| Aufruf | Wirkung |
|---|---|
| `kernProbe.report()` | Kopie des letzten Berichts einschließlich Status und ausstehender Nachrichten |
| `kernProbe.stop()` | Worker sofort beenden und bisherigen Bericht behalten |
| `kernProbe.start()` | Unabhängigen Worker mit neuer Messung starten |

Ein Start während der Bewegung rekonstruiert keine verborgenen Zustände wie Getriebe, Sprungpuffer oder aktive Rutschphase. Für den Vergleich am besten vor Rennstart oder aus dem Stand einschalten. Eine neue Fahrer- oder Spielerinstanz startet eine neue Messung. Beim Shooter löst auch ein Positionssprung zwischen den Aufrufen über einen Meter eine neue Übernahme der Kollisionsdaten aus.

## Messverfahren

- **Racing** liefert Gas, Bremse, Lenkung und Handbremse. `roadPoint` wandelt die Position auf der Strecke in Weltkoordinaten um. Das SDK startet das Rust-Fahrzeug mit der Anfangsrichtung der Straße. Verglichen wird die horizontale Position. `alongM` und `acrossM` sind die Komponenten entlang und quer zur aktuellen Straßenrichtung. Kern fährt frei, ohne nachgebildete Streckenführung, Streckenobjekte, Bots, Itemeffekte oder die fahrzeugspezifische Abstimmung des Spiels. Die Abweichung ist daher kein isolierter Fehler des Integrators.
- **Shooter** übergibt eine Kopie der vom Spiel verwendeten Kollisionsboxen beim Start der Messung. Der Worker ergänzt die implizite Bodenebene und Grenzen des Controllers. Er verwendet `directionalProfile` und die Kameradrehung für Gehen, Sprint, Sprung und Ducken. Rutschen, Hochziehen, leises Gehen und Zielen werden als besondere Situationen gezählt. Ihr Bewegungsverhalten ist noch nicht vollständig in Kern nachgebildet. Die Boxen sind eine Momentaufnahme. Änderungen während des Spiels erfordern einen Neustart der Messung.
- **Zeit** läuft in Kern mit 120 Hz. Bei abweichenden Schrittweiten wird die Referenzposition zwischen den gemessenen Endpunkten linear interpoliert. `maxDeltaM` und `rmsM` beschreiben den größten und den quadratischen mittleren Abstand in Metern. `firstOver10cm` nennt den ersten Tick über zehn Zentimetern. Das ist eine Diagnosegrenze, kein automatisches Umschaltkriterium. `features` zählt betroffene Spielschritte. `groundDifferences` zählt unterschiedliche Bodenmeldungen am letzten Vergleichstick eines beobachteten Shooter-Schritts.
- **Fehler** beim Laden, bei der Erfassung oder im Worker stoppen nur den Beobachter. Nach 30 Sekunden ohne Startmeldung oder bei 64 ausstehenden Nachrichten wird ebenfalls abgeschaltet. Der Hauptthread wartet nie auf ein Ergebnis. Der Vergleich benötigt CPU-Zeit, auch wenn Kern keine Positionen zurückschreibt.

## Prüfung und Entscheidung

`npm run test:shadow` startet zuerst Racing, dann den Shooter in temporären Edge-Profilen. Der Test nutzt Playwright aus der lokalen Shooter-Installation. Ein anderer Chromium-Pfad kann über `KERN_BROWSER` gesetzt werden. Die automatisierten Läufe beenden ihre Server selbst.

Im echten Racing-Client wurde ein klassisches Rennen gestartet und gelenkt. Im echten Shooter-Client wurden Sprint, Rutschen, Ducken und Sprung ausgelöst. Die isolierten Zusatzläufe verwendeten die originalen Spielmodule mit identischen Eingaben bei ein- und ausgeschalteter Beobachtung. Die geprüften Zustandsfelder waren in jedem Schritt gleich. Bei blockiertem Worker lief die Rennuhr weiter und im Shooter änderte sich der Munitionsstand beim Schießen. Die Prüfungen auf Momiji und Frostwerk verwendeten lokale Kartenexporte ohne Online-Duell.

[Messdaten](benchmarks.md) zeigen klare Unterschiede beim Fahren und bei Sonderbewegungen. Vor einer Übernahme zuerst Streckenführung und Fahrparameter sowie Rutschen und Hochziehen angleichen. Danach dieselben Vergleichsläufe wiederholen. Tests unter echter Netzlast und auf Hardware-GPUs stehen aus.
