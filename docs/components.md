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

Der Host ruft advance mit dem aktuellen absoluten Simulationstick auf. Timer enden beim angegebenen Tick. Aktive Effekte sind zeitlich begrenzte Markierungen. Ihre spielabhängige Auswirkung wendet der Verbraucher an. Die Reichweite ist eine räumliche Distanz, keine Sichtprüfung. Ein Stationsrezept verlangt ein erreichbares Objekt mit passender Aktion. Jede erfolgreiche Transaktion liefert ihr Ereignis zurück. Fehler werfen vor der Zustandsänderung. Der Host prüft Eigentum, Berechtigungen und Sichtkontakt und übernimmt Positionen per move ausschließlich aus seiner autoritativen Sitzung. Befehle und Spielstände niemals ungeprüft vom Netzwerk übernehmen.

read liefert einen unabhängigen Zustandsabzug für [Replikation](component-replication.md). save ist JSON-kompatibel. Zur Wiederherstellung dient createComponents(definition, save). Bei Änderungen an Regeln oder Welt die Definitions-ID ändern. Die ID ist ein Versionsmerkmal und kein Integritätsnachweis. canPlace prüft achsenparallele Volumen mit erlaubtem Flächenkontakt. Gelände, Statik und Drehungen benötigen ergänzende Abfragen. [Navigation](navigation.md) verarbeitet den Forma-Zellgraphen.

Das Komponenten-Inventar zählt Item-Arten als Plätze. Für konkrete Stapel, Werkzeugverschleiß, geteilte Stapel und Tausch nutzt Castaway alternativ createBagTools(items, recipes). Die Factory kopiert den Katalog und die Rezepte. Externe Taschen vor jeder Übernahme mit validBag(value, size) prüfen. Die Werkzeuge bearbeiten gültige Taschen direkt. craft und canCraft prüfen Platz nach Verbrauch der Zutaten und Werkzeugverschleiß mit derselben Transaktion.
