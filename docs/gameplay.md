# Gameplay-Schnittstelle 1 · Kern 0.36.0

[Inventar und Fähigkeiten](progression.md) nutzen die bestehenden Eingaben und Ereignisse.

[Spielpläne für generierende Anwendungen](blueprint.md) erzeugen geprüfte Spieldefinitionen.

Über `squad` und `awareness` lassen sich [Begleiter und Wachgruppen](npcs.md) konfigurieren.

Das optionale Feld `story` ergänzt [mehrstufige Missionen und Inventar](story.md).

Kern stellt die Spiellogik für Einzelspieler bereit. Die Sandbox lädt das SDK, steuert die Uhr, ordnet Tasten und Touch den Eingaben zu, zeichnet die Szene und speichert bei Bedarf den Spielstand. Die Auslieferung bleibt bei der Sandbox. Statische Weltinhalte und Positionen stammen aus Forma.

## Einstieg

Nach `createKern` kann der Host die geprüfte Spieldefinition direkt übergeben. Für Forma lädt er die Welt einmal über `kern.loadForma(base, pin, {fetch})`. Für ein lokales Studio- oder Marea-Paket liefert `missionSource(bundle)` die Werte `base` und `fetch`. Die Simulation führt keine Skripte aus Weltpaketen aus.

```ts
const session = kern.gameplay(definition, {world, tickRate: 60})
session.start()
const frame = session.step({x: 0, y: 1, actions: 0})
draw(frame.transforms, frame.state)
for (const event of frame.events) handle(event)
const checkpoint = session.save()
session.dispose()

const continued = kern.restoreGameplay(checkpoint, world)
try {
    const next = continued.step({x: 0, y: 0, actions: 0})
    draw(next.transforms, next.state)
} finally {
    continued.dispose()
}
```

Für ein Spiel aus einem Prompt liefert `kern.prepareMission(world, {mode:'prompt', idea})` die geprüfte `definition`. Der bestehende Arena-Testmodus benötigt keine Welt. Die Sandbox muss die beiden Definitionstypen beim Spielen nicht getrennt behandeln.

## Eingabe und Lebenszyklus

- Jede Sitzung startet pausiert. `start()` setzt fort, `pause()` hält an. `restart()` öffnet dieselbe Definition wieder bei Tick null und pausiert. Nach `dispose()` eine neue Sitzung öffnen.
- `step(input)` entspricht genau einem Tick bei 30, 60 oder 120 Hz. Standard sind 60 Hz. Pro Darstellung können null bis mehrere Ticks anfallen. Alle Ereignisse der Zwischenticks auswerten. Pausiert liefert der Aufruf die aktuelle Ansicht ohne neue Ereignisse.
- Beide Achsen liegen in [−1, 1]. Positives y bedeutet vorwärts. Aktionen sind eine Bitmaske aus den SDK-Konstanten wie `CHARACTER_ACTION`, `USE`, `ATTACK`, `KIT_ACTION` und `ACTION_HANDBRAKE`. Neustart über die Methode auslösen. Zwischen zwei Benutzungen die Aktion loslassen.
- `state()` liefert den Zustand ohne Fortschritt. `status` beschreibt die Sitzung, `state().phase` den Spielausgang. Nach Spielende pausiert die Sitzung automatisch.

## Ausgabe

`state` umfasst Tick, Phase, Punkte, verstrichene Ticks, Spieler-ID und je nach Spiel Runde, Trigger, Gesundheit, Ressourcen, Gegner, Ausrüstung, Figur und Fahrzeugdaten. Die Triggerbits in `game.fired`, `inside` und `usable` zählen nur Objekte mit Trigger in Definitionsreihenfolge. `game.last` ist einsbasiert, null bedeutet keine Aktivierung. `transforms` enthält IDs und je Objekt Position, Quaternion und Skalierung. Die WASM-Ansicht sofort verwenden oder vor dem nächsten WASM-Aufruf kopieren.

| Ereignis | Bedeutung |
|---|---|
| signal | Eingebettetes Engine-Signal, etwa Kontakt oder Sprung |
| trigger | Jede Aktivierung mit Objekt-ID, auch bei wiederholbarer Aktion |
| goal | Neu erreichtes Ziel einer Studio-Runde |
| enemyDown | Besiegter Gegner, auch beim sofortigen Wellenwechsel |
| score, health, resource, wave, base | Änderung mit vorherigem und neuem Wert am Tickende |
| finished | Einmaliger Abschluss mit Phase |

Das Spiel kann mehrere Ereignisse im selben Tick liefern. Bei einer Erweiterung unbekannte Ereignistypen überspringen. Ein gespeicherter Stand sendet beim Laden keine alten Ereignisse erneut.

## Regeln

```json
{"on":"use","requires":["strom"],"anyOf":["schalter-a","schalter-b"],"minHealth":25,"minScore":50,"cost":1,"end":"win"}
```

Alle Bedingungen gelten gemeinsam. `requires` verlangt alle genannten früheren Trigger. `anyOf` verlangt mindestens einen der genannten früheren Trigger. `minHealth` prüft das Leben vor dem Effekt. Mehrere Abschlussobjekte erlauben alternative Siege. Profile mit eigenem Überlebens-, Wellen- oder Verteidigungsziel akzeptieren diese neuen räumlichen Bedingungen nicht.

## Versionen und Wiederherstellung

- `GameDefinition` Version 1 unterstützt die vorhandenen Figuren-, Fahrzeug- und Missionsprofile. Die APIs `kern.open`, `kern.game` und `kern.replay` bleiben verfügbar.
- Der Adapter für `markerRound` liest Studio-Schema 1 mit Kern-Kennung 0.21.0, Start, Zielen, 60 oder 90 Sekunden und passender Weltrevision einschließlich Manifest-Hash. Er bindet die vorhandenen Marker an die Fahrzeugrunde. Bei fehlender Vorgabe gelten feste Reihenfolge und alle Ziele. Der Adapter ändert keine Studio-Datenbank oder Plattformfreigaben.
- Spielstand Version 1 enthält normalisierte Definition, Kern-Version, Tickrate, Laufstatus, Tick, komprimierte Eingabefolge und Zustands-Hash. Die Sandbox speichert ihn selbst, z. B. als JSON. Dieselbe verifizierte Forma-Welt beim Laden erneut übergeben. Ein anderer Kern-Build mit abweichender Versionsnummer, inkonsistente Eingaben oder ein falscher End-Hash führen zur Ablehnung.
- Die Wiederherstellung spielt die Eingaben synchron bis zum Speicherpunkt nach. Ihre Laufzeit wächst mit der gespielten Tickzahl. Für lange Sitzungen den Ladevorgang außerhalb der Darstellung ausführen. Der Hash dient der Konsistenzprüfung und liefert keinen Manipulationsschutz.
- `npm run test:sdk` in examples/web-demo prüft das gepackte SDK in einem separaten Verbraucher unter Node und Chromium. Weitere Fälle stehen in `packages/engine-runtime/test/gameplay.test.ts`.
