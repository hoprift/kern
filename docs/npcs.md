# NPCs und Eskorten · Kern 0.34.0

## Beispiel im Playground

Unter **Spiele · Definitionen → Level aus Forma → Spiel aus Prompt** eingeben

> Befreie drei Gefangene aus einem bewachten Hafen. Sie sollen mir folgen, bei Gefahr Schutz suchen und gemeinsam mit mir den Evakuierungspunkt erreichen.

E befreit die Person am markierten Ziel. F greift Wachen an. Die Gruppe folgt auf dem Rückweg zum Start. Am Evakuierungspunkt warten, bis alle Personen angekommen sind, dann E drücken. Stirbt ein Gruppenmitglied, scheitert die Eskorte.

Der lokale Planer erkennt ausgewählte deutsche Formulierungen für Gefangene, Geiseln, Zivilisten und Begleiter. Marea hat drei Zielmarker. Für größere Gruppen bis zehn Personen ist ein entsprechendes Studio-Layout erforderlich. Die Rettung mit festem Schutzpunkt bleibt als eigener Auftrag verfügbar.

## Konfiguration im SDK

```ts
import type {Squad, Awareness} from '@kern/runtime'

const squad: Squad = {
  exit: 'deliver',
  people: [
    {id:'guest',at:'goal-1',join:'goal-1',faction:'neutral',health:100,speed:5.5},
    {id:'friend',at:'goal-2',faction:'ally',health:100,speed:5}
  ]
}
const awareness: Awareness = {yaw:0,fov:110,hearing:15,group:1}
```

`GameDefinition.squad` unterstützt bis zu zwölf Personen. `at` referenziert ein Objekt mit Trigger. Bei Forma folgt die Position dessen Marker oder Prop. `join` benennt den Auslöser, der eine neutrale Person zum Verbündeten macht. Ohne Beitritt bleibt sie neutral. Bereits verbündete Personen folgen ab Start. Die Geschwindigkeit ist in Metern pro Sekunde angegeben.

Für einen Eskortauftrag verweist `exit` auf den einzigen Siegauslöser. Alle neutralen Gruppenmitglieder brauchen dann einen Beitritt. Der Ausgang bleibt gesperrt, bis alle Personen sicher sind. Dafür muss sich der Spieler bis auf 2,4 Meter und der Begleiter bis auf 3,2 Meter dem Evakuierungspunkt nähern. Der Weg zum Punkt muss frei sein. Bei sichtbarer Gefahr wartet die Evakuierung. Sichere Personen verlassen die Szene und blockieren niemanden mehr.

## Wahrnehmung und Bewegung

`Enemy.awareness` konfiguriert die Wachen. Die Blickrichtung `yaw` ist in Radiant relativ zu +Z angegeben, `fov` in Grad. Die Reichweite folgt `sight`. Sehr nahe Ziele im Abstand unter 1,2 Metern sind auch außerhalb des Sichtkegels sichtbar, solange die Sichtlinie frei ist. `hearing` gibt den Hörradius für Angriffe in Metern an. Laufen erzeugt 70 Prozent, Gehen 25 Prozent der Reichweite. Geduckte Bewegung ist leise. Geräusche verwenden eine Distanzprüfung ohne akustische Raumsimulation.

Wachen mit derselben positiven Gruppennummer melden direkte Wahrnehmungen über höchstens 20 Meter. Gruppe 0 empfängt keine Meldungen. Die Wachen suchen am letzten gemeldeten Ort. Angriffe erfordern freie Sicht. Ohne Gruppe von Begleitern und ohne Wahrnehmungsprofil bleibt das bisherige Kampfverhalten erhalten.

Auf freier Fläche folgt die Gruppe versetzt. Bei Hindernissen nutzt sie die bestehende Wegsuche und weicht anderen Figuren aus. Bei sichtbaren Feinden innerhalb von sieben Metern bewerten Begleiter erreichbare Fluchtpositionen und bevorzugen Deckung. Sie können bei gegnerischen Treffern in Reichweite Schaden nehmen. Diese lokale Entscheidung garantiert auf beliebigen Karten keinen freien Fluchtweg.

## Zustände und Tests

`state.npcs.people` enthält Position, Richtung, Tempo, Leben, Fraktion und Verhalten. Mögliche Zustände sind `wait`, `follow`, `flee`, `cover`, `safe` und `down`. `state.npcs.guards` meldet die feindliche Fraktion, Blickrichtung und Wahrnehmung als `none`, `seen`, `heard` oder `alerted`. Änderungen erscheinen als `npc` und `perception` in den [Gameplay-Ereignissen](gameplay.md). Die Sandbox kann diese Zustände direkt darstellen.

Die Tests in `packages/engine-runtime/test/npcs.test.ts` prüfen unter anderem frühe Ankunft, Gruppenalarm und Fortsetzung bei drei Tickraten. Mit lokalem Forma-Worker prüfen sie zusätzlich die Hafenmission. Bei laufendem Playground erzeugt `node tools/mission178-browser.mjs --shots` Aufnahmen des geprüften Replays.
