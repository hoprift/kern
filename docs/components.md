# Komponenten für generierte Spiele ab Kern 0.40.0

Die zusätzlichen Exporte funktionieren ohne Renderer. Die bisherige GameDefinition und ihre WASM-Simulation bleiben kompatibel. Ein Spiel kann separat Komponenten für die Objekte seiner festgeschriebenen Forma-Revision anlegen.

```ts
import {createComponents} from '@kern/runtime'

const game = createComponents({
  version: 1, id: 'camp.3',
  entities: {
    hero: {position:[0,0,0], slots:4, attributes:{health:10}, abilities:['strike']},
    chest: {position:[1,0,0], inventory:{wood:2}, interaction:{action:'open',range:2}},
    guard: {position:[0,0,-1], attributes:{health:3}}
  },
  recipes: { handle:{cost:{wood:2},output:{handle:1}} },
  abilities: { strike:{range:2,cooldown:30,damage:2,effect:{id:'slow',ticks:10}} }
})
game.advance(1)
game.dispatch({actor:'hero',type:'interact',target:'chest',take:{wood:2}})
game.dispatch({actor:'hero',type:'craft',recipe:'handle'})
game.dispatch({actor:'hero',type:'use',ability:'strike',target:'guard'})
```

Der Host ruft advance mit dem aktuellen absoluten Simulationstick auf. Timer enden beim angegebenen Tick. Effekte ohne periodische Regel sind zeitlich begrenzte Markierungen. Die Reichweite ist eine räumliche Distanz, keine Sichtprüfung. Ein Stationsrezept verlangt ein erreichbares Objekt mit passender Aktion. Jede erfolgreiche Transaktion liefert ihr Ereignis zurück. Fehler werfen vor der Zustandsänderung. Der Host prüft Eigentum, Berechtigungen und Sichtkontakt und übernimmt Positionen per move ausschließlich aus seiner autoritativen Sitzung. Befehle und Spielstände niemals ungeprüft vom Netzwerk übernehmen.

read liefert einen unabhängigen Zustandsabzug für [Replikation](component-replication.md). save ist JSON-kompatibel. Zur Wiederherstellung dient createComponents(definition, save). Bei Änderungen an Regeln oder Welt die Definitions-ID ändern. Die ID ist ein Versionsmerkmal und kein Integritätsnachweis. canPlace prüft achsenparallele Volumen mit erlaubtem Flächenkontakt. Die Optionen für Gelände und Drehung stehen ab 0.41.0 zur Verfügung. [Navigation](navigation.md) verarbeitet den Forma-Zellgraphen.

Das Komponenten-Inventar zählt Item-Arten als Plätze. Für konkrete Stapel, Werkzeugverschleiß, geteilte Stapel und Tausch nutzt Castaway alternativ createBagTools(items, recipes). Die Factory kopiert den Katalog und die Rezepte. Externe Taschen vor jeder Übernahme mit validBag(value, size) prüfen. Die Werkzeuge bearbeiten gültige Taschen direkt. craft und canCraft prüfen Platz nach Verbrauch der Zutaten und Werkzeugverschleiß mit derselben Transaktion.

## Ausbau in Kern 0.41.0

Rezepte mit `tools: {hammer:1}` reservieren einen Hammer zusätzlich zu den Zutaten. `batches` multipliziert Ein- und Ausgabe einer Herstellung. Zutaten, Werkzeuge, Stapelgrenzen und Platz müssen für den gesamten Auftrag reichen. Werkzeugverschleiß pro Gegenstand gehört weiterhin zu `createBagTools`.

```ts
const combat = createComponents({
  version: 1, id: 'forest.4',
  entities: {
    hero: {position:[0,0,0], attributes:{mana:6}, abilities:['spark']},
    guard: {position:[1,0,0], attributes:{health:20, armor:2}}
  },
  periodic: {burn:{every:2,damage:2}},
  abilities: {spark:{
    range:3, cooldown:10, damage:5, armor:'armor', spend:{mana:2},
    blockedBy:'stun', effect:{id:'burn',ticks:6}
  }}
})
combat.dispatch({type:'use',actor:'hero',target:'guard',ability:'spark'})
combat.advance(6)
```

Der direkte Treffer kostet zwei Mana. Die Rüstung reduziert den Schaden von fünf auf drei. Der Effekt zieht bei Tick 2, 4 und 6 zwei Lebenspunkte ab. Es bleiben elf. Ein erneuter Treffer startet die Dauer neu. Pro periodischer Effekt-ID gilt eine feste Dauer, damit ein Spielstand allein aus dem Ablaufzeitpunkt den Fortschritt rekonstruieren kann. Eine geänderte Regel braucht eine neue Definitions-ID.

`selectMeleeTarget` sucht im horizontalen und vertikalen Angriffsbogen, optional mit eigener Sichtprüfung. `clearSegment` tastet die Verbindung vom Spieler zum Ziel horizontal ab. Kleine Hindernisse zwischen den Stichproben erfordern eine genauere Kollisionsabfrage. `segmentHitsBody` prüft das vollständige Projektilsegment gegen einen aufrechten Ellipsoiden.

`canPlace(center, half, obstacles, {yaw, terrain:{height,tolerance}})` prüft aufrechte, um Y gedrehte Quader über vier Trennachsen und die Höhe. Die Geländefunktion liefert Meter an neun Stützpunkten. Für Gitterbau mit Vierteldrehungen erzeugt `createBuildingTools` aus eigenen Abmessungen und Rollen die Rasterpunkte, Wandanschlüsse, Stützen, Belegungsprüfung und Zielwahl für den Abbau. `buildingBox` setzt lokale Teilquader ausgehend vom Bodenpunkt in Weltkoordinaten um. Forma bleibt die Quelle der Abmessungen.

`createShooterTools` bindet den Waffenkatalog an die Kern-WASM-Funktionen, `createShooterPrediction` verarbeitet lokale Eingaben und Bestätigungen. Für Rennen stehen unter anderem `driftBonus`, `updateDriftTransfer`, `collectRaceMoments`, `planRaceDuel` und `racePacket` bereit. Die Spielprojekte liefern weiterhin Balancing und Darstellung.

Mit `checkPlayability(kern, definition, options)` lassen sich Start, Spielfortschritt, Wiederherstellung und Neustart überprüfen. Für Weltmissionen übergibt das Spiel eine festgeschriebene Welt und eine Eingabefolge als `world` und `solution`.
