# NPC-Entscheidungen und Missionsketten

`decideNpc(nav, profile, input, prior)` arbeitet auf den Zellen aus `createNavigation`. Zeit und Gedächtnis verwenden ganzzahlige Simulationsticks. Das Spiel liefert geprüfte Wahrnehmungen, Fraktionen, Geräuschquellen, blockierte Zellen und geeignete Deckungen. Die nächste Entscheidung erhält `result.state` als viertes Argument. `warning` ist die Zelle des sichtbaren Feinds und kann an Verbündete über `allyWarning` weitergegeben werden.

Gefahr hat Vorrang vor Gegnerverfolgung, Erinnerung, Bedürfnissen und Dienstplan. Gleich weit entfernte Ziele werden nach Zellnummer geordnet. Das Spiel führt Bewegung, Handel und Angriffe aus. `scanNpcTargets`, `wildlifeStep` und `localDetour` unterstützen Höhenfilter, gestaffelte Tierbewegung und lokale Hindernisse.

`createMissions(plan, save?)` nimmt einen endlichen verzweigten Graphen mit eindeutigen IDs an. Mit jeder Regeländerung muss die Revision steigen. Der autoritative Host ordnet bestätigten Eingaben fortlaufende Sequenznummern ab 1 zu. Er prüft Absender, Reichweite, Gegenstände und erlaubte Mengen. Der Spielstand ist ein Ereignisprotokoll und gehört in einen vertrauenswürdigen Speicher.

```ts
const session = createMissions({
    revision: 'harbor.1', party: ['lea', 'tom'], start: 'pier',
    steps: [
        { id: 'pier', objectives: [{ event: 'arrive', count: 1, each: true }],
          rewards: { coin: 2 }, next: 'ferry' },
        { id: 'ferry', dialogue: { speaker: 'Kapitän', text: 'Überfahrt?' },
          choices: [{ id: 'yes', label: 'Mitfahren', cost: { coin: 1 }, next: 'sea' },
                    { id: 'no', label: 'Bleiben', next: 'land' }] },
        { id: 'sea', objectives: [{ event: 'sail', count: 1 }], ending: 'island' },
        { id: 'land', objectives: [{ event: 'walk', count: 1 }], ending: 'home' },
    ]
})
session.dispatch({ sequence: 1, actor: 'lea', type: 'event', id: 'arrive' })
session.dispatch({ sequence: 2, actor: 'tom', type: 'event', id: 'arrive' })
session.dispatch({ sequence: 3, actor: 'lea', type: 'choice', id: 'yes' })
```

Ohne `each` teilen sich alle Mitglieder den Fortschritt. Die bestätigte Wahl eines Mitglieds gilt für die ganze Gruppe. Nur diese Person bezahlt den Preis aus dem Missionsguthaben. Beim Abschluss erhalten alle Mitglieder die Belohnung einmal. `read()` liefert eine Kopie des aktuellen Zustands. `save()` sichert die Eingaben, die Wiederherstellung spielt sie mit derselben Regelrevision und Gruppe erneut ab.

Bei unabhängigen Aufgaben aktualisiert `advanceMilestones(flags, checks, implies)` eine vorhandene Liste direkt. Bereits erledigte Schritte bleiben bestehen. Die Rückgabe ist der Index des ersten offenen Schritts oder −1.

`createTraversal` verbindet die vorhandene native Bewegung mit Vektoradaptern, dynamischen Hindernissen und den 34 Zustandswerten für die Vorhersage. `createRaceAction` verbindet Inventar, Würfe und Treffer mit den nativen Rennfunktionen. Der feste Schritt beträgt 1/120 Sekunde. Beide Adapter behalten die übergebenen Objektidentitäten für die Darstellung bei.
