# Sprint und Parcours über lokale WebSockets

## Phase 109

Die Spieleransicht prüft alle 250 ms mit `Replica.pollStream`, ob ein Update fehlt. Nach 750 ms ohne Fortschritt fordert sie ab dem letzten bestätigten Tick nach. Erkennt ein Paket vorher eine Lücke, reagiert die Replica sofort. Für beide Wege gilt derselbe Mindestabstand von 300 ms zwischen Anfragen. Nach einem geprüften Endstand stoppt die Nachforderung. Der Zuschauerkanal bleibt unverändert.

Die Anzeige zeigt Vorlauf, sanfte und direkte Korrekturen sowie behobene Lücken im Verhältnis zu gesendeten Anfragen. Mehrere Versuche können eine einzige Lücke schließen. Die Zähler bleiben bei automatischer Wiederverbindung innerhalb der Runde erhalten. Ein Neuladen der Seite setzt die lokalen Zähler zurück.

Bei laufendem Playground auf Port 5173 im Projektordner ausführen. Wie die anderen Browserprüfungen verwendet das Skript Playwright aus dem benachbarten Shooter-Projekt und Edge. Mit `KERN_BROWSER` lässt sich ein anderer Chromium-Pfad wählen.

```powershell
node tools/network109-browser.mjs --shots
node tools/network109-browser.mjs --character --120 --shots
node examples/web-demo/network-stress.mjs
node examples/web-demo/network-stress.mjs --physics
```

Zwei getrennte Browserkontexte nutzen echte lokale WebSockets. Der Gast verzögert Nachrichten, verwirft jeden siebten Eingabebefehl und ein Zustandsupdate, trennt die Verbindung und steigt wieder ein. Vom Endstand fehlen die erste Lieferung und die erste Ersatzlieferung. Der Test prüft die Platznummer, die bestätigten Hashes gegen den Server und die aus den empfangenen Befehlen erzeugten Replays Tick für Tick. Die optionalen Bilder liegen in `.engine/phase109/`.

Die zusätzlichen deterministischen Vier-Client-Läufe variieren Laufzeit und Verlust auch bei Reparaturanfragen und Antworten. Beide Tests simulieren Ausfälle auf Nachrichtenebene. Transportverluste auf realen Netzen und getrennte Geräte sind gesondert zu prüfen.

## Phase 30 · Pakete und Puffer

Der Client spielt den empfangenen Abschnitt zuerst in der Vorhersagesitzung ab. Erst nach gültigen Befehlen, passendem Hash und bei älteren Paketen übereinstimmenden Posen übernimmt er den Stand. Ein Fehler verwirft die spekulativen Schritte. Die bestätigte Ticknummer und die ausstehenden Befehle bleiben erhalten. Ein korrektes Paket mit derselben Basis kann anschließend verarbeitet werden. Die Prüfung schützt vor unbeabsichtigten Abweichungen und ersetzt keine Authentifizierung.

Die Vorhersage speichert pro Tick drei Positionswerte in einem Puffer für eine halbe Sekunde. Eingaben und Zwischenposen werden wiederverwendet. `Match.positions` zeigt den aktuellen Stand. Wer ihn aufbewahren will, kopiert ihn mit `.slice()`. Der Raum verwirft unvollständige oder ungültige Befehlsblöcke vor dem Schreiben in die Historie. Das Netzwerkformat bleibt unverändert.

[Lokale Profile, Spielverlauf und Wertung](profiles.md) stehen in beiden Netzwerkdemos zur Verfügung.

## Eine Runde starten

1. Aus dem Projektordner `cd examples/web-demo`, nach dem Update einmal `npm ci`, dann `npm run dev -- --host 127.0.0.1` ausführen. Für den Produktionsbuild funktionieren `npm run build` und danach `npm run preview -- --host 127.0.0.1`.
2. Im selben lokalen Server zwei bis vier Fenster mit `/sprint.html?net` oder `/parcours.html?net` öffnen. Alternativ im Spiel **Lokaler Server** wählen. Alle müssen dieselbe Strecke und denselben Port verwenden.
3. Als Gastgeber die Simulation mit 60 oder 120 Hz und unabhängig davon 10, 20, 30 oder 60 Spielstände pro Sekunde auswählen. Die Vorgabe ist 60 Hz mit 20 Spielständen pro Sekunde. In einem Fenster **Raum erstellen** wählen, den sechsstelligen Raumcode in den anderen Fenstern eingeben und **Beitreten** wählen. Alle wählen nach dem Laden **Bereit**. Die Raumleitung wählt **Alle starten**. Nach dem Countdown bleiben 30 Sekunden für die vier Tore.
4. WASD steuert das aktive Fenster. Die Leertaste bremst im Sprint und springt im Parcours. Shift beschleunigt die Figur, F setzt den eigenen Teilnehmer zurück. Die Rangliste markiert getrennte Teilnehmer blasser. Für die nächste Runde wählt die Raumleitung **Revanche**. Alle bestätigen erneut ihre Bereitschaft.

Nur der aktive Tab bekommt Tastatureingaben. Mehrere Fenster auf einem Rechner dienen vor allem zum Testen. Die lokale WebSocket-Verbindung akzeptiert ausschließlich Loopback und denselben HTTP-Ursprung. Eine reine statische Kopie von dist enthält keinen Server. Racing, Shooter und Forma bleiben eigenständig.

## Phase 27 · Validierung, Vorhersage und Übertragung

**M129 · Eingaben.** Der Server akzeptiert für Sprint die Handbremse und für Parcours Sprung und Sprint. Beide erlauben Respawn. Der Bezugstick darf höchstens zwei Sekunden zurückliegen, nie zurücklaufen und keinen noch nicht gesendeten Stand vorwegnehmen. Die Sequenz darf höchstens um 256 steigen. Ein Guthaben von 32 Befehlen füllt sich pro Sekunde um die doppelte Tickrate auf. Ein verworfener Befehl ändert weder Steuerung noch bestätigte Sequenz. Ping-Antworten sind auf zehn pro Sekunde begrenzt.

**M130 · Vorhersage.** Der Client schätzt den Vorlauf aus den letzten Bestätigungen. Eine neue Messung erhält ein Viertel Gewicht. Der Vergleich benutzt Vorhersage und Serverzustand desselben Ticks. Lokale Abweichungen zwischen einem Millimeter und zwei Metern klingen in der Darstellung über höchstens 120 ms ab. Größere Sprünge, neu geladene Stände und Endstände werden direkt übernommen. Die Anzeige zählt Korrekturen und Neuabgleiche. Nur der bestätigte Rust-Zustand bestimmt Ergebnisse.

**M131 · Historische Kollision.** Der Server hält bei 60 bzw. 120 Hz 16 bzw. 31 Stände samt aktuellem Tick in einem Ringpuffer. Die [SDK-Abfragen](sdk.md) arbeiten mit den Kugeln der Fahrzeuge und den aufrechten Kapseln der Figuren einschließlich Duckhöhe. Die statische Karte bleibt während einer Partie unverändert. Zwischen den Ticks wird keine Kollision rekonstruiert. Die Historie gehört weder zum Zustandshash noch zum SQLite-Format. Die Wiederherstellung simuliert sie erneut.

**M132 · Kompakte Pakete.** Beim Anmelden, Wiedereinsteigen oder Zuschauen wählt `compact: 1` das kompakte Format. Bit 31 im Basistick markiert es. Header und bestätigte Sequenzen bleiben erhalten. Pro Platz und Tick folgt ein Byte mit vier Achsenbits, drei Aktionsbits und dem Respawn-Bit an Position sieben. Jede Replica rekonstruiert die Posen aus den hashgeprüften Befehlen. Alte Empfänger erhalten das bisherige Format. Die Speicherung und der Replay-Export verwenden es weiterhin.

**M133 · Wiederverbindung.** Spieler überspringen Duplikate. Bei einer Lücke fordert der Browser mit `{type:'resync',round,base}` die fehlenden Befehle ab dem lokal bestätigten Tick an. Client und Server begrenzen den Abruf auf einmal je 300 bzw. 250 ms. Die Anzeige verwirft nach der Wiederherstellung den alten Interpolationspuffer. Alle fünf Sekunden prüft der Server die Verbindung per WebSocket-Ping. Fehlt beim nächsten Durchgang das Pong, trennt er die Verbindung. Beim Trennen verwirft er ausstehende Aktionen und übernimmt die zuletzt simulierte Sequenz. Die vorhandene Sitzplatzreservierung bleibt bestehen.

**M134 · Tests.** In `examples/web-demo` simuliert `npm run test:lag` vier Teilnehmer pro Raum bei 60 und 120 Hz. Zwei identische Durchläufe je Bedingung vergleichen Hashes und Zähler. Die künstlichen Ausfälle betreffen Anwendungsnachrichten. Steuerkanal, Reparaturen und Endstand werden zuverlässig zugestellt. `npm run test:rooms` prüft echte lokale Sockets und `npm run test:browser` zusätzlich eine gemischte Gruppe aus einem bisherigen und drei kompakten Empfängern mit einer gezielten Lücke.

## M51–M53 · Server und ursprüngliches Protokoll

- Der [Server](../examples/web-demo/rooms.ts) hängt an Vite für Entwicklung und Vorschau. Node lädt über loadNodeRuntime denselben Rust/WASM-Build wie der Browser. Jeder laufende Raum besitzt eine GameSession. Der Server taktet mit der gewählten Frequenz und begrenzt das Nachholen bei Überlast auf 250 ms. Die Rust-Runde bestimmt Start, Punkte, Rang und Ende.
- Der Browser sendet über `/kern-room` nur Steuerbefehle. JSON wird für Raumverwaltung und Start verwendet. Binärdaten sind Little Endian. Ein Eingabepaket enthält Sequenznummer und zuletzt bestätigten Tick als u32 sowie digitale Achsen und erlaubte Aktionen als u16. Der Socket bestimmt den Platz. Eine ältere Sequenz, ein zukünftiger oder über zwei Sekunden zurückliegender Bezugstick und unbekannte Aktionen werden verworfen. Nach 500 ms ohne Eingabe wird neutral gesteuert.
- Im gewählten Sendeintervall, beim Start, beim Wiedereinstieg und am Ende sendet der Server den Tick, den Basistick, den 64-Bit-Zustandshash, je Platz die bestätigte Sequenznummer, dann Position und Quaternion als sieben f32 je Teilnehmer sowie die seit dem Basistick ausgeführten Befehle. Der Befehlsverlauf ist auf die kurze Runde begrenzt. Es gibt keine freie Übertragung von Positionen oder Punkten vom Client an den Server.

## M54–M55 · Darstellung und Wiederverbindung

Die [Replica](../packages/engine-runtime/src/network.ts) spielt bestätigte Eingaben in Rust nach und prüft den Hash jedes Pakets. Nur dieser bestätigte Stand liefert die Rangliste. Für die eigene Bewegung übernimmt eine zweite Rust-Instanz bei jedem Abgleich den bestätigten Zustand und simuliert noch offene Eingaben für höchstens eine halbe Sekunde voraus. Fremde Bewegungen werden zwischen zwei Serverständen interpoliert. Große Positionssprünge und der Endstand erscheinen direkt.

Der private Platzschlüssel bleibt im offenen Tab. Nach einem Socket-Abbruch versucht der Client bis zu 150-mal mit maximal vier Sekunden Abstand, denselben Platz zu übernehmen. Der Server liefert dann den vollständigen Verlauf ab Tick null. In der Lobby wird ein getrennter Platz nach 15 Sekunden freigegeben. In einer laufenden Runde bleibt die Zuordnung erhalten. Sind alle getrennt, verfällt die Runde nach 60 Sekunden. Neuladen im selben Tab wird unterstützt. Nach einem Neustart des eigenständigen Servers ist eine Rückkehr mit dem bisherigen Zugang möglich. Ein neuer Tab ohne diesen Zugang kann keinen belegten Platz übernehmen. Lokale Pause und Replay-Export stehen im Netzwerkmodus nicht zur Verfügung.

## M56 · Wiederholbare Tests

- `npm test` prüft unter anderem die Vorhersage, Korrektur und Interpolation, Wiederaufbau über 1.920 oder 3.840 Ticks, vier echte Socket-Verbindungen, Ablehnung eines fünften Platzes, Startrechte, Eingabeprüfung und Rückkehr mit privatem Schlüssel.
- `npm run test:browser` nach dem Build lädt die echten Produktionsseiten als getrennte Browserkontexte in einem temporären Chromium-Profil. Jeder Kontext hat eine eigene WASM-Instanz und einen eigenen WebSocket. Das Testprogramm verzögert ausgehende Nachrichten um 60 ms und eingehende Nachrichten abwechselnd um 40, 80 und 60 ms und trennt P2 nach dem Start. Geprüft werden Bewegung, Rückkehr, Zielanzeige, Endtick und identische Serverprüfsummen. Ergebnisse stehen lokal in `.engine/browser-last.json`.

## M57–M59 · Takt und Übertragung

Der Server prüft beide Werte beim Erstellen. Alle Teilnehmer erhalten die Raumkonfiguration auch beim Wiedereinstieg. Sie bleibt bis zum Ende fest. Bei 120 Hz hat jeder Schritt 8,33 ms statt 16,67 ms. Der Countdown dauert zwei Sekunden und die Runde höchstens 30 Sekunden. Auch Vorhersage, Eingabealter und Zeitangaben verwenden die tatsächliche Frequenz. Die eingestellte Übertragungsrate betrifft nur regelmäßige Serverpakete. Änderungen der Eingaben werden sofort gesendet. Bei 20 Paketen pro Sekunde enthält ein Paket drei beziehungsweise sechs Simulationsticks.

## M60–M61 · Anzeige während der Runde

- **Ping** misst die Hin- und Rücklaufzeit eines binären Echos. Der Browser schickt es alle 500 ms. Vor der ersten Antwort zeigt die Anzeige zunächst null.
- **Jitter** ist der geglättete absolute Unterschied zwischen tatsächlichem und erwartetem Paketabstand. Der neueste Wert zählt zu einem Achtel, Ausreißer werden bei 200 ms begrenzt.
- **Puffer** ist der Zielabstand bei der Darstellung anderer Spieler. Er beträgt ein Sendeintervall plus den doppelten Jitter, mit maximal 150 ms Zuschlag. Bis zu 20 Spielstände stehen für die Interpolation bereit. Die Anzeigezeit läuft bei wachsendem Puffer nie rückwärts. Für die eigene Bewegung bleibt die lokale Vorhersage aktiv.
- **kB/s** zählt binäre Nutzdaten in beide Richtungen seit der letzten Anzeige, einschließlich Echo und Eingaben. Transportheader und Lobbytexte sind ausgenommen.
- **Server** misst den geglätteten prozentualen Anteil des Tickbudgets für diesen Raum einschließlich Simulation, Paketbildung und Sendeaufrufen. Die gesamte CPU-Auslastung des Rechners wird nicht erfasst.

## M62 · Lastvergleich

`node examples/web-demo/network-bench.mjs` aus dem Projektordner misst Simulation und Paketbildung mit vier Plätzen. Die Browserprüfung ergänzt diesen Vergleich um echte WebSockets mit vier Clients pro Strecke und Tickrate, variabler Verzögerung und erneutem Beitritt. [Messwerte und Grenzen](benchmarks.md)

## M63 · Spielserver ohne Vite

In `examples/web-demo` zunächst `npm run build` und dann `npm run server` ausführen. [server.mjs](../examples/web-demo/server.mjs) bindet ausschließlich an 127.0.0.1 und liefert die beiden fertigen Demoseiten, deren Assets und den WebSocket-Endpunkt auf Port 5190 aus. Mit `npm run server -- 5191` lässt sich ein anderer Port wählen. Für die Entwicklung mit dem gesamten Playground bleibt Vite verfügbar. Beide Server verwenden dieselbe Raumverwaltung, haben aber getrennte Räume. Nach Codeänderungen neu bauen und den eigenständigen Server neu starten.

## M64–M67 · Start, Ergebnis und Rückkehr

- Nach dem Aufbau der Strecke und der WASM-Instanz meldet der Browser die geladene Szene. Die Bereitschaft lässt sich bis zum Start zurücknehmen. Nur die Raumleitung kann starten, wenn alle zwei bis vier Plätze verbunden, geladen und bereit sind.
- Nach dem Ende zeigt jeder Client Rang, Punkte und Zeit oder Ausfallgrund. **Revanche** verwirft den bisherigen Spielstand, behält Code, Strecke und Frequenzen bei und erhöht die Rundennummer. Die Lobby fordert erneut Lade- und Bereitschaftsbestätigungen an. Befehle zur Raumverwaltung beziehen sich auf die aktuelle Runde.
- **Verlassen** verwirft den eigenen Zugang und übergibt die Leitung an den ersten verbundenen Teilnehmer. Bei Verbindungsverlust bleibt der Leitung 15 Sekunden Zeit für die Rückkehr. In laufenden Runden bleiben auch verwaiste Plätze bis zum Ende reserviert. Erst in der Lobby können sich Platznummern ändern.
- Eine zufällige Kennung im Verlauf des Tabs verweist auf den privaten Zugang in sessionStorage. Bei deaktiviertem Speicher bleibt nur der automatische Wiedereinstieg ohne Neuladen verfügbar. Nach dem Neuladen wird der Spielstand vom Server ab Tick null rekonstruiert. Eine unterbrochene Bereitschaft in der Lobby muss neu bestätigt werden.

## M68 · Parallele Räume

Nach dem Build startet `npm run test:rooms` einen temporären eigenständigen Server. Je eine Sprint- und Parcoursrunde bei 60 und 120 Hz läuft parallel mit vier WebSocket-Clients. Jeder Raum durchläuft zwei vollständige Runden mit Wiederverbindung, Übergabe der Leitung und Prüfung aller Endstände. Eine weitere Lobby prüft den Ablauf der 15 Sekunden. Der Test `npm run test:browser` prüft zusätzlich in Edge den Wechsel in die zweite Runde und echtes Neuladen eines Teilnehmerfensters während der Revanche.

## M69–M70 · Lokale SQLite-Sicherungen

Der eigenständige Server verwendet den [SQLite-Speicher](../examples/web-demo/room-store.ts) über `node:sqlite`. Es ist kein separater Datenbankdienst erforderlich. Die Simulation läuft im Speicher. Für Vite-Entwicklung und Vorschau bleibt die Raumverwaltung flüchtig.

- Standardpfad ist `.engine/rooms-<Port>.sqlite` im Projektordner. Die Variable `KERN_ROOM_DB` überschreibt ihn. Eine Datei ist für einen Serverprozess vorgesehen. SQLite nutzt WAL und synchrone Transaktionen. Datenbank und Begleitdateien im Standardordner sind von Git ausgeschlossen.
- Gespeichert werden Version, Code, Strecke, Tick- und Senderate, Runde, Platzreihenfolge, Raumleitung, Ablaufzeit und SHA-256-Hashes der zufälligen Platzschlüssel. Der eigentliche Zugang bleibt beim Client. Bereitschaft, offene Sockets und Vorhersagen werden nicht wiederhergestellt.
- Im Spiel wird etwa einmal pro Sekunde gesichert, in verbundenen Lobbys und am Rundenende zusätzlich zu Zustandswechseln alle 30 Sekunden. Auch ein kontrollierter Stopp über Strg+C löst eine Sicherung aus. Nach einem abrupten Abbruch fehlen gewöhnlich bis zu etwa einer Sekunde an Eingaben. Bei Überlast kann der Abstand größer sein.
- Der vollständige Verlauf enthält Ticknummer, Rust-Zustandshash, bestätigte Eingabesequenzen, Positionen, Rotationen und den ausgeführten Eingabestrom. Es bleiben bis zu drei Sicherungen pro Raum mit gleicher Konfiguration und Besetzung erhalten. Nach Platzentzug, Leitungs- oder Rundenwechsel werden frühere, damit unvereinbare Stände entfernt.

## M71–M73 · Rückkehr nach Neustart

1. `npm run server` mit demselben Port, Datenbankpfad und kompatiblen Build neu starten. Die bisherigen Fenster geöffnet lassen.
2. Beim Start prüft Kern die SHA-256-Prüfsumme, Struktur und Grenzen jeder Sicherung. Rust führt die gespeicherten Befehle ab Tick null aus. Der vollständige rekonstruierte Zustandspuffer muss bytegenau passen. Bei Fehlern entfernt Kern den ungültigen Eintrag und versucht den nächstälteren Stand. Ohne gültigen Stand entfällt dieser Raum. Eine insgesamt unlesbare SQLite-Datei wird dadurch nicht repariert.
3. Die Clients verbinden sich automatisch. Eine laufende Runde bleibt am angezeigten Tick pausiert. Alle verbundenen Spieler bestätigen **Bereit**, die Raumleitung wählt **Runde fortsetzen**. Für fehlende Plätze wartet Kern nach der ersten Rückkehr 15 Sekunden. Danach dürfen die Anwesenden ohne sie fortsetzen. Fehlende Plätze erhalten neutrale Eingaben. Beendete Runden zeigen direkt das Ergebnis.
4. Eine Sicherung mit verbundenen Spielern verfällt zehn Minuten nach dem letzten Speichern, wenn der Server ausbleibt. Waren bereits alle getrennt, gilt die kürzere Restfrist des Raums. Der Server räumt abgelaufene Räume beim Laden und im Betrieb auf. Bei **Verlassen** des letzten berechtigten Platzes löscht er die Sicherungen. Abgeschlossene Ergebnisse und Profile bleiben im getrennten Archiv erhalten.

## M74 · Prüfungen

`npm test` startet unter anderem vier isolierte Räume für beide Strecken mit 60 und 120 Hz. Derselbe Test fährt den Server kontrolliert herunter und beendet anschließend den neuen Testprozess abrupt. Nach jeder Rückkehr prüft er die Pause, die bestätigten Eingaben und am Ende Hash und Tick gegen eine durchgehende Rust-Simulation mit dem tatsächlich ausgeführten Eingabestrom. Weitere Prüfungen beschädigen einzelne Sicherungen in einer temporären Datenbank und prüfen Ablauf und Platzentzug.

`npm run test:browser` umfasst außerdem zwei eigenständige Browserkontexte im Parcours mit 120 Hz. Der Test startet den Server nach dem ersten Tor am selben Port neu und prüft das automatische Wiederverbinden, die Pause, die gemeinsame Freigabe und das Endergebnis.
