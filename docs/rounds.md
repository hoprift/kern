# Phase 6 · Gemeinsame Rundenregeln

[Startanleitung](../README.md) · [Rust-Kern](../crates/engine-core/src/round.rs) · [TypeScript-API](../packages/engine-runtime/src/round.ts) · [Demo-Vorgaben](../packages/engine-runtime/src/trials.ts)

## Sprint und Parcours ausprobieren

W oder Start löst zwei Sekunden Countdown aus. Danach bleiben 30 Sekunden für vier Tore in der vorgegebenen Reihenfolge. Jedes Tor bringt einmalig 100 Punkte. Die rote Fläche hinter dem Start setzt das Objekt zurück. F hat dieselbe Wirkung. Bereits erreichte Tore bleiben erhalten, die Uhr läuft weiter. P pausiert und R startet eine frische Sitzung mit einer neuen Aufnahme. Replay und Export verwenden die letzte abgeschlossene Runde.

## M39 bis M42 · Runden konfigurieren

```ts
import { GameSession } from './session.ts'
import { RESPAWN, RESTART } from './round.ts'

const game = GameSession.load(runtime, {
    scene: 'character',
    tickRate: 60,
    rules: {
        countdownTicks: 120,
        limitTicks: 1800,
        ordered: true,
        spawns: [{ feet: [0, 0, 4], yaw: Math.PI }],
        goals: [{ center: [0, 1, -1], half: [2, 2, 0.75], points: 100 }],
        forbidden: [{ center: [0, 1, 7], half: [10, 3, 0.5] }]
    }
})
game.record()
game.start()
game.frame(1 / 60, { x: 0, y: 1, actions: 0 })
console.log(game.round)
```

Die Imports sind relativ zum Runtime-Ordner. Für die Demo siehe [trial.ts](../examples/web-demo/src/trial.ts). Für einen manuellen Wiedereinstieg oder einen Neustart innerhalb derselben Aufnahme sende jeweils einmal RESPAWN (64) oder RESTART (128) als Aktionsbit und lasse es anschließend los. Bei 144 FPS die Eingabe bis zum nächsten Simulationstick puffern. Ein Neustart über das Aktionsbit setzt den Teilnehmer und die Runde zurück. Die fortlaufende Ticknummer bleibt für die Aufnahme bestehen.

- Das Einzelspielerprofil steuert jeweils eine Figur oder ein Fahrzeug in `character`, `racing` oder `forma`. Der Mischmodus `explore` behält seine eigenen Wechselregeln. Ohne Rundenregeln bleibt die bisherige Simulation aktiv.
- Im Countdown ruht die Physik. Danach zählen nur aktive Ticks zur Spielzeit. Die Sitzung liefert die Phasen `countdown`, `running`, `won`, `timeout` und `blocked`. Die Restzeit in Sekunden ist (limitTicks − elapsed) geteilt durch die Tickrate. Ein Sieg im letzten Tick zählt.
- Ohne positive `targetPoints` müssen alle Ziele erreicht werden. Eine positive Schwelle erlaubt einen früheren Sieg. Mit `ordered: false` ist die Reihenfolge frei. Rust prüft pro Tick den Ursprung des Objekts gegen die Boxen. Sehr dünne Zonen können bei hoher Geschwindigkeit übersprungen werden.
- Einheiten sind Meter und Radiant um die Y-Achse. Bis zu 64 Startpunkte und insgesamt 64 Ziel- und Sperrzonen sind möglich. Startpunkte bezeichnen den Boden. Rust kontrolliert in Listenreihenfolge die Arena, Bodenhöhe, Geländelöcher, statische Hindernisse, Sperrzonen und andere Figuren oder Körper. Fahrzeuge verwenden ihren planaren Collider, Figuren mehrere Kugeln entlang der Körperhöhe. Bei der Belegung durch andere Körper gilt eine konservative Abstandsprüfung. Gibt es keine gültige Position, scheitert das Laden oder die laufende Runde meldet `blocked`.
- Ein Wiedereinstieg setzt Bewegung und Blickrichtung zurück. Er verbraucht einen Spieltick. Sperrzonen haben Vorrang vor Treffern auf Ziele.

## Forma-Marker

Die realen Pakete liefern Startpunkte. Momiji hat zwei, Valley einen. Eine Spielrolle ist eine Konfiguration von Kern. Das folgende Beispiel ordnet den zweiten Startpunkt in Momiji einem Ziel zu. Die angegebene Größe gehört zu diesem Beispiel.

```ts
const session = GameSession.load(runtime, {
    scene: 'forma',
    world: { revision: 'sh-momiji@4', layout },
    markerRound: {
        countdownTicks: 120, limitTicks: 1800,
        bindings: [{ id: 'spawn-b', role: 'goal', size: [6, 3, 6], points: 100 }]
    }
})
```

`layout` stammt aus `formaTrackLayout`. Nicht zugeordnete Marker der Art `spawn` werden automatisch Startpunkte. Andere Marker bleiben ohne ausdrückliche Zuordnung ungenutzt. Die Rollen heißen `spawn`, `goal` und `forbidden`. Die Reihenfolge der Bindungen bestimmt die Zielreihenfolge. Boxen benötigen volle Abmessungen als `size` im Marker oder in der Bindung. Kern übernimmt die Drehung und halbiert die Abmessungen. Doppelte IDs, fehlende Marker, ungültige Maße und unerreichbare Punktschwellen führen zu Fehlern. Die Demo-Zonen sind in Kern definiert. Kein Forma-Paket wurde bearbeitet.

## M43 und M44 · Replays und Tests

Einzelaufnahmen mit Rundenregeln verwenden RPLY v2. [Mehrspieler-Runden](multiplayer.md) ergänzen RPLY v3. Die Metadaten enthalten die aufgelösten Regeln und gegebenenfalls die Weltrevision. Jeder Prüfpunkt enthält zusätzlich 32 Byte für Phase, Countdown, verstrichene Spielticks, Punktestand, Anzahl erreichter Ziele, Startindex und zwei 32-Bit-Masken der erreichten Ziele. Rust vergleicht diese Felder und den Zustands-Hash. Die CLI meldet beim ersten abweichenden Feld Tick, Feldname, Soll- und Istwert. Aufnahmen ohne Runde bleiben bei RPLY v1.

- `node tools/engine-cli.ts replay_run --file datei.rply` prüft einen Export und zeigt den errechneten Endstand.
- `node tools/engine-cli.ts game_validate --rust` prüft in beiden Demos zwei vollständige Durchläufe mit einem Neustart innerhalb derselben Aufnahme.
- `npm test` im Demo-Ordner prüft unter anderem die Bildschritte für 30, 60 und 144 FPS, das Zeitlimit, blockierte Startpunkte, gedrehte Sperrzonen sowie manipulierte Punkte und Timer.
- `npm run build` und `npm run test:browser` im Demo-Ordner prüfen außerdem die gerenderten Seiten, Pause, Replay und den Neustart über den Button. Die vorgegebenen Bildschritte testen die Simulation unabhängig von der tatsächlich erreichten Bildrate.
