# Phase 5 · Eine API für zwei Browser-Demos

Im Ordner `examples/web-demo` startet `npm run dev` den Playground. Hänge an die ausgegebene Adresse `/sprint.html` für das Auto oder `/parcours.html` für die Figur an. Beide Seiten starten unabhängig vom Playground. Sie nutzen dieselbe Sitzungslogik, die Darstellung der Modelle und vorhandene Testwelten. An den Online-Spielen wurde nichts geändert.

W startet die Uhr, WASD steuert, die Leertaste bremst oder springt. Links-Shift lässt die Figur rennen. P pausiert und R startet neu. Nach vier Toren spielt Replay den letzten abgeschlossenen Lauf ab und vergleicht den Endzustand.

Seit Phase 7 starten die Seiten mit drei Bots. [Mehrspieler-API und Eingaben](multiplayer.md) beschreiben auch den Modus für zwei Personen. Ab Phase 6 verwenden beide Seiten die [Rundenregeln](rounds.md). F setzt die Spielfigur oder das Fahrzeug zurück. Export speichert die letzte abgeschlossene Runde als .rply.

## Paketprüfung vor der Spielintegration

Für die Phasen 21 bis 23 gibt es zusätzlich das [lokale SDK](sdk.md). Die Demos verwenden weiterhin die Quellen aus dem Workspace. Der Pakettest ist unabhängig davon.

1. Im Ordner `examples/web-demo` den Befehl `npm run test:sdk` ausführen. Für abweichende Browserpfade kann `KERN_BROWSER` auf die ausführbare Chromium-Datei zeigen.
2. Nach dem Build vergleicht der Test die SHA-512-Prüfsumme des Archivs mit `latest.json`, installiert das Paket offline ohne Installationsskripte im temporären Verzeichnis und prüft die enthaltenen Dateien gegen die SHA-256-Liste. Diese Prüfungen erkennen Übertragungsfehler. Sie bestätigen keine Herausgeberidentität.
3. Ein externes TypeScript-Modul nutzt ausschließlich die öffentlichen Typen. Es steuert Figur und Fahrzeug mit je 60 und 120 Hz drei simulierte Sekunden lang. Node und Browser prüfen die Aufnahme getrennt. Die jeweilige Tickzahl und der Endzustands-Hash müssen übereinstimmen.
4. Bei Erfolg steht der Bericht in `.engine/sdk/verified.json`. Er gilt nur für die dort genannte Archivprüfsumme. Ein älterer Bericht kann nach einem fehlgeschlagenen Lauf bestehen bleiben. Maßgeblich ist der Exitcode des aktuellen Tests.

Der Test bestätigt den Paketbetrieb im isolierten Beispiel. Spielregeln, Rendering und Eingaben der beiden Online-Spiele sind nicht Teil dieser Prüfung.

## M33 und M34 · Eine Szene einbinden

Das folgende Beispiel gehört in ein Modul unter `examples/web-demo/src`. Die Vite-Konfiguration löst den Alias für das gebaute WASM-Paket auf.

```ts
import * as wasm from '@engine-wasm';
import { loadRuntime } from '../../../packages/engine-runtime/src/engine-bridge.ts';
import { GameSession } from '../../../packages/engine-runtime/src/session.ts';

const runtime = await loadRuntime(wasm);
const game = GameSession.load(runtime, { scene: 'character' });
game.watch({ id: 1, center: [0, 1, 1], half: [2, 2, 0.75] });
const off = game.onEvent(e => {
  if (e.type === 'enter') console.log(e.tick, e.actor, e.value);
});
game.record();
game.start();
for (let frame = 0; frame < 60; frame++) {
  const view = game.frame(1 / 60, { x: 0, y: 1, actions: 0 });
  // Position und Rotation direkt aus view.data übernehmen.
}
game.pause();
const bytes = game.save();
off();
game.dispose();
const replay = GameSession.replay(runtime, bytes);
replay.start();
while (!replay.finished) replay.frame(1 / 60);
console.log(replay.hash, replay.divergence);
replay.dispose();
```

- [GameSession](../packages/engine-runtime/src/session.ts) startet pausiert. In einem Spiel liefert requestAnimationFrame die Zeitdifferenz in Sekunden. [trial.ts](../examples/web-demo/src/trial.ts) zeigt den vollständigen Ablauf. Verwende die Transformdaten unmittelbar vor dem nächsten WASM-Aufruf. Die Arrays verweisen auf gemeinsam genutzten Speicher.
- `racing` lädt das Kern-Testoval, `character` den Parcours. Für `forma` und `explore` übergib zusätzlich `world: { revision, layout }` aus dem geladenen Forma-Paket. Erkundung verwendet genau `mediterranean-valley@1`. Die aktive Figur und das Auto haben getrennte IDs. Registriere bei Bedarf je eine Zone mit `actor: game.character` und `actor: game.car`.
- Die Zonen prüfen den Ursprung eines Objekts pro Tick gegen eine achsenparallele Box mit halben Ausdehnungen in Metern. `enter` und `exit` melden Wechsel. Bei sehr dünnen Zonen kann der Ursprung zwischen zwei Ticks darüber springen. `contact` meldet statische Fahrzeugkontakte sowie Landungen und blockierte Bewegung einer Figur. Für einzelne dynamische Körperpaare gibt es weiterhin die Physik-Ereignisse. `jump` und `respawn` melden Aktionen. Bit 64 setzt die Spielfigur oder das Fahrzeug zurück.
- Rust sammelt Ereignisse in Tick-Reihenfolge. Die Sitzung liest sie pro Bild gebündelt. Bis zu 256 Zonen und 8.192 Ereignisse zwischen zwei Abfragen sind möglich. Bei Überlauf enthält `overflow.value` die Anzahl verworfener Meldungen.

## M35 · Replays

Im Playground eine unterstützte Szene wählen. Rec lädt sie frisch und startet die Aufnahme. Mit dem Quadrat stoppen, mit dem Abwärtspfeil exportieren und mit dem Aufwärtspfeil eine Datei laden. Während der Aufnahme und Wiedergabe bleiben Szenenparameter und Tickrate gesperrt. Zum Freigeben die Wiedergabe stoppen. Szenenwechsel verwerfen laufende Aufnahmen.

Die .rply-Datei enthält die Szenendaten, Eingaben pro Tick und Prüfsummen alle 30 Ticks sowie am Ende. Die passende Welt muss vorhanden sein. Grafik, Kamerabewegungen, Ton und externe Spielregeln werden nicht gespeichert. Zonen werden beim Abspielen erneut registriert. Vom Projektstamm aus prüft `node tools/engine-cli.ts replay_run --file pfad/zur/datei.rply` die Simulation.

## M36 bis M38 · Automatischer Browserlauf

Im Ordner `examples/web-demo` zuerst `npm run build`, dann `npm run test:browser` ausführen. Der Test verwendet Edge oder Chrome mit einem eigenen temporären Profil auf einem lokalen Vorschau-Server. Falls nötig setzt man `KERN_BROWSER` auf die ausführbare Chromium-Datei. Der Test benötigt keine zusätzliche npm-Abhängigkeit.

Der Test speist in beiden Szenen sechs Sekunden identische Eingaben mit Zeitschritten von 1/30, 1/60 und 1/144 Sekunde ein. Er verlangt 360 Ticks, identische Ereignisfolgen und Endzustände sowie zwölf erfolgreiche Replay-Prüfpunkte. Beide Seiten durchlaufen zusätzlich die Tore und spielen die Aufnahme mit anderer Bildaufteilung ab. Für Valley prüft der Lauf die Aufnahme- und Wiedergabeschaltflächen sowie die lokale Speicherung. Die Eingaben werden im Test vorgegeben und die restlichen Wiedergabeticks beschleunigt berechnet.

[Messwerte](benchmarks.md) stammen aus echten Browserbildern. Der Test speichert den letzten erfolgreichen Lauf in `.engine/browser-last.json`. Bei gleichem Browser und gleicher Fenstergröße zeigt `deltaPercent` die relative Änderung. Zeitwerte sind Hinweise und keine festen Bestehensgrenzen.
