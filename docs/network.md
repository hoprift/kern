# Phase 8 · Sprint und Parcours über lokale WebSockets

## Eine Runde starten

1. Aus dem Projektordner `cd examples/web-demo`, nach dem Update einmal `npm ci`, dann `npm run dev -- --host 127.0.0.1` ausführen. Für den Produktionsbuild funktionieren `npm run build` und danach `npm run preview -- --host 127.0.0.1`.
2. Im selben lokalen Server zwei bis vier Fenster mit `/sprint.html?net` oder `/parcours.html?net` öffnen. Alternativ im Spiel **Lokaler Server** wählen. Alle müssen dieselbe Strecke und denselben Port verwenden.
3. In einem Fenster **Raum erstellen** wählen, den sechsstelligen Raumcode in den anderen Fenstern eingeben und **Beitreten** wählen. P1 startet alle gemeinsam. Nach dem Countdown bleiben 30 Sekunden für die vier Tore.
4. WASD steuert das aktive Fenster. Die Leertaste bremst im Sprint und springt im Parcours. Shift beschleunigt die Figur, F setzt den eigenen Teilnehmer zurück. Die Rangliste markiert getrennte Teilnehmer blasser. Für die nächste Runde **Verlassen** wählen und einen neuen Raum erstellen.

Nur der aktive Tab bekommt Tastatureingaben. Mehrere Fenster auf einem Rechner dienen vor allem zum Testen. Die lokale WebSocket-Verbindung akzeptiert ausschließlich Loopback und denselben HTTP-Ursprung. Eine reine statische Kopie von dist enthält keinen Server. Racing, Shooter und Forma bleiben eigenständig.

## M51–M53 · Server und Protokoll

- Der [Server](../examples/web-demo/rooms.ts) hängt an Vite für Entwicklung und Vorschau. Node lädt über loadNodeRuntime denselben Rust/WASM-Build wie der Browser. Jeder laufende Raum besitzt eine GameSession. Der Server taktet mit 60 Hz und begrenzt das Nachholen bei Überlast auf 250 ms. Die Rust-Runde bestimmt Start, Punkte, Rang und Ende.
- Der Browser sendet über `/kern-room` nur Steuerbefehle. JSON wird für Raumverwaltung und Start verwendet. Binärdaten sind Little Endian. Ein Eingabepaket enthält Sequenznummer und zuletzt bestätigten Tick als u32 sowie digitale Achsen und erlaubte Aktionen als u16. Der Socket bestimmt den Platz. Eine ältere Sequenz, ein zukünftiger oder über 120 Ticks zurückliegender Bezugstick und unbekannte Aktionen werden verworfen. Nach 500 ms ohne Eingabe wird neutral gesteuert.
- Alle drei Ticks, beim Start, beim Wiedereinstieg und am Ende sendet der Server den Tick, den Basistick, den 64-Bit-Zustandshash, je Platz die bestätigte Sequenznummer, dann Position und Quaternion als sieben f32 je Teilnehmer sowie die seit dem Basistick ausgeführten Befehle. Der Befehlsverlauf ist auf die kurze Runde begrenzt. Es gibt keine freie Übertragung von Positionen oder Punkten vom Client an den Server.

## M54–M55 · Darstellung und Wiederverbindung

Die [Replica](../packages/engine-runtime/src/network.ts) spielt bestätigte Eingaben in Rust nach und prüft den Hash jedes Pakets. Nur dieser bestätigte Stand liefert die Rangliste. Für die eigene Bewegung übernimmt eine zweite Rust-Instanz bei jedem Abgleich den bestätigten Zustand und simuliert noch offene Eingaben für höchstens 30 Ticks voraus. Fremde Bewegungen werden zwischen zwei Serverständen interpoliert. Große Positionssprünge und der Endstand erscheinen direkt.

Der private Platzschlüssel bleibt im offenen Tab. Nach einem Socket-Abbruch versucht der Client bis zu achtmal, denselben Platz zu übernehmen. Der Server liefert dann den vollständigen Verlauf ab Tick null. In der Lobby wird ein getrennter Platz nach 15 Sekunden freigegeben. In einer laufenden Runde bleibt die Zuordnung erhalten. Sind alle getrennt, verfällt die Runde nach 60 Sekunden. Ein Neuladen der Seite, ein Serverneustart oder ein geschlossener Tab beendet die Möglichkeit zur automatischen Rückkehr. Räume liegen nur im Arbeitsspeicher. Lokale Pause und Replay-Export stehen im Netzwerkmodus nicht zur Verfügung.

## M56 · Wiederholbare Tests

- `npm test` prüft unter anderem die Vorhersage, Korrektur und Interpolation, Wiederaufbau über 1.920 Ticks, vier echte Socket-Verbindungen, Ablehnung eines fünften Platzes, Startrechte, Eingabeprüfung und Rückkehr mit privatem Schlüssel.
- `npm run test:browser` nach dem Build lädt die echten Produktionsseiten als getrennte Browserkontexte in einem temporären Chromium-Profil. Jeder Kontext hat eine eigene WASM-Instanz und einen eigenen WebSocket. Das Testprogramm verzögert beide Richtungen um jeweils 60 ms und trennt P2 nach dem Start. Geprüft werden Bewegung, Rückkehr, Zielanzeige, Endtick und identische Serverprüfsummen. Ergebnisse stehen lokal in `.engine/browser-last.json`.
