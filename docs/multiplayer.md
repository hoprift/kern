# Phase 7 · Lokale Mehrspieler-Runden

[Sprint](../examples/web-demo/sprint.html) und [Parcours](../examples/web-demo/parcours.html) starten mit einer Person und drei Bots. Unten lässt sich zwischen **3 Bots**, **Zu zweit** und **Solo** wechseln. Ein Wechsel lädt die Seite neu. Eine Aufnahme vorher über **Export** sichern. Für das Duell kann man direkt `?duo` und für einen Einzellauf `?solo` an die Adresse anhängen.

| Aktion | Spieler 1 | Spieler 2 |
|---|---|---|
| Lenken oder gehen | WASD | Pfeiltasten |
| Bremsen oder springen | Leertaste | Enter |
| Rennen im Parcours | Linke Umschalttaste | Rechte Strg-Taste |
| Wiedereinstieg | F | M |

P pausiert die gesamte Sitzung. R startet eine frische Aufnahme. Die gemeinsame Kamera im Duell richtet sich nach dem Abstand beider Objekte. Farbmarkierungen in der Rangliste entsprechen den Autos und Figuren. Die Liste zeigt Rang, Punkte sowie Torfortschritt oder Zielzeit.

## M45 bis M48 · Einbindung

Der [Rust-Kern](../crates/engine-core/src/round.rs) verwaltet eine Welt, einen Zeitschritt und je Teilnehmer eine eigene Runde. Die [Runtime](../packages/engine-runtime/src/session.ts) liefert die stabilen Objekt-IDs in `game.actors`. Der erste Eintrag gehört zur lokalen Hauptsteuerung. Die übrigen Eingaben werden nach Objekt-ID zugeordnet und pro Bild gebündelt übertragen. Die Rangliste liefert die Einträge in Teilnehmerreihenfolge. Für eine sortierte Anzeige steht `rank` zur Verfügung.

Beispiel für ein Modul unter `packages/engine-runtime/src` mit bereits initialisierter WASM-Runtime und zwei Menschen sowie zwei Bots.

```ts
import { GameSession } from './session.ts'
import { multiplayerCourse } from './trials.ts'

const scene = 'character'
const { rules } = multiplayerCourse(scene)
const game = GameSession.load(runtime, {
    scene, rules, players: ['human', 'human', 'bot', 'bot']
})
game.record()
game.start()
const secondary = new Map([[game.actors[1], { x: 0, y: 1, actions: 0 }]])
const snapshot = game.frame(1 / 60, { x: 0, y: 0, actions: 0 }, secondary)
// Transformdaten vor dem nächsten WASM-Aufruf an die Darstellung übergeben.
console.table(game.standings)
game.dispose()
```

- Ohne `players` gilt das bisherige Einzelspielerprofil. Mit `players` sind zwei bis vier Teilnehmer möglich. Die erste Position ist menschlich. Unbekannte IDs und direkte Eingaben für Bots werden abgewiesen. Fehlende Eingaben weiterer Menschen sind neutral. Der Host löst mit dem Aktionsbit RESTART den Neustart aller aus. RESPAWN betrifft nur die eigene Figur oder das eigene Fahrzeug.
- Die Engine prüft bei der Einrichtung alle benötigten Plätze vor Übernahme der Gruppe. Bei gleichzeitig angefordertem Wiedereinstieg reserviert sie Plätze in Teilnehmerreihenfolge. Sie berücksichtigt dabei frei werdende Plätze. Scheitert die Gruppe, bleiben die bisherigen Positionen erhalten und die betroffenen Runden melden `blocked`.
- Pro Person werden Ziele, Punkte und Zeit separat gezählt. Erfolgreiche Teilnehmer liegen vorn, danach entscheiden mehr Punkte und bei erfolgreichem Abschluss die kürzere Zeit. Gleiche Werte teilen sich den Platz. Zwei zweite Plätze ergeben danach Platz vier. Die Sitzung läuft bis zum Ende aller Einzelrunden.
- Bots steuern über denselben Eingabetyp wie Menschen. Sie verfolgen das nächste Ziel und halten auf breiten geraden Abschnitten ihre Startspur. Das Verhalten ist auf die beiden Teststrecken ausgelegt. Die Platzreservierung schützt Start und Wiedereinstieg. Eine Fahrzeugphysik für Zusammenstöße während der Fahrt ist weiterhin offen.
- Alle Teilnehmer verwenden denselben Objekttyp. Die API arbeitet lokal im Browser oder in Node. Netzwerktransport, Serverbetrieb und der Mischmodus mit Fahrzeugwechsel sind außerhalb dieser Phase.

## M49 · Replays

Über **Laden** eine Datei in derselben Demo und im selben Modus öffnen. Alternativ prüft `node tools/engine-cli.ts replay_run --file datei.rply` die Datei. Die CLI gibt die Einzelstände mit dem Endzustand aus.

RPLY v3 verwendet das reservierte u16 im Kopf als Teilnehmerzahl. Die Eingabeanzahl zählt Ticks. Jeder Tick enthält je Teilnehmer zwei Achsen als f32 und ein u32 für Aktionen. Auch die erzeugten Bot-Eingaben werden gespeichert. Die Wiedergabe liest sie direkt. Pro Prüfpunkt stehen nach Tick und Hash je acht u32 für den [Rundenstand](rounds.md). Aus den Einzelständen ergeben sich die Platzierungen. Bei einer Abweichung kann die CLI z. B. `player3.score` und den betroffenen Tick ausgeben. Die Versionsformate 1 und 2 bleiben für die bisherigen Sitzungen erhalten.

## M50 · Prüfen

- Im Projektstamm prüft `node tools/engine-cli.ts game_validate --rust` die vollständigen Läufe unter `multiplayer.racing` und `multiplayer.character`. Für die Einzelwerte `--detail` ergänzen.
- In `examples/web-demo` prüfen `npm run build`, `npm test` und `npm run test:browser` den Produktionsstand. Die vorgegebenen Bildschritte für 30, 60 und 144 FPS prüfen die Simulation unabhängig von der Monitorfrequenz. Der gerenderte Browserlauf vergleicht den Ergebnis-Hash zusätzlich mit dem des direkten Tests.
- Die Duellprüfung sendet zuerst ausschließlich die Pfeiltaste nach oben, dann zusätzlich W und prüft Platzierung und importierte Aufnahme. Der Test verwendet synthetische Tastenereignisse.
