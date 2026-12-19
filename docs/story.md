# Mehrstufige Missionen · Kern 0.33.0

## Ausprobieren

Im Kern Playground unter **Spiele · Definitionen → Level aus Forma → Spiel aus Prompt** eingeben

> Sammle drei Schlüssel, befreie einen Gefangenen und verteidige ihn anschließend zwei Minuten lang gegen angreifende Gegner.

Der lokale Planer erkennt Rettungen über „befreie“ oder „rette“ mit „Gefangener“ oder „Geisel“. Er unterstützt 1 bis 10 Schlüssel und 1 bis 120 Sekunden Schutzzeit. Der Standard sind drei Schlüssel und 30 Sekunden. In Marea stehen drei Zielmarker zur Verfügung. Beim dritten Schlüssel am letzten Marker E loslassen und erneut drücken. Ein Folgeprompt wie „Verteidige 45 Sekunden“ ändert die Schutzdauer.

Mit E Schlüssel nehmen und die Person befreien. Danach bleibt die Person am Rettungspunkt. F greift an. B aktiviert den Schild vier Sekunden lang. Die drei Ladungen haben eine gemeinsame Abklingzeit von zehn Sekunden. Die ersten fünf Sekunden nach der Befreiung verursachen Angriffe doppelten Schaden. Verliert die Schutzperson alle Lebenspunkte, endet der Lauf sofort.

## Eigene Regeln aus der Sandbox

Das SDK exportiert `Story`, `StoryRule` und das Aktionsbit `ABILITY`. Das folgende Beispiel ergänzt eine `GameDefinition` mit einem vorhandenen Trigger namens `button`. Bei einem Ablauf über `story` liegen alle Sieg- und Niederlageaktionen in dessen Regeln. Räumliche Trigger verwenden weiterhin die im Weltpaket angegebenen Marker und Props.

```ts
const story: Story = {
  slots: [{id:'key',kind:'item',initial:0,max:1}],
  stages: [
    {title:'Schlüssel holen',profile:'normal',rules:[
      {id:'collect',on:['button'],actions:[{op:'add',slot:'key',value:1}],end:'next'}
    ]},
    {title:'Zehn Sekunden durchhalten',profile:'normal',rules:[
      {id:'finish',after:10,when:[{slot:'key',min:1}],
       actions:[{op:'add',slot:'key',value:-1},{op:'score',value:100}],end:'win'}
    ]}
  ]
}
```

- Bis zu 16 Werte sind möglich. `global` und `item` bleiben im Lauf erhalten. `local` beginnt in jeder Phase beim Anfangswert. Ein Neustart setzt alle Werte zurück.
- Bis zu 16 Phasen enthalten je 1 bis 32 Regeln. Pro Tick prüft Rust die aktive Phase in Listenreihenfolge. Spätere Regeln sehen die Änderungen früherer Regeln. `next` wechselt in die folgende Phase und beendet die Prüfung für diesen Tick. `win` und `lose` schließen die Mission ab.
- `on` verlangt die Aktivierung eines der genannten Trigger im aktuellen Tick. An eine Phase gebundene Trigger bleiben in anderen Phasen gesperrt. `after` zählt ganze Sekunden ab Phasenbeginn. `kills` verlangt die angegebene Anzahl besiegter Gegner seit Spielbeginn. Alle Wertebereiche unter `when` gelten gleichzeitig und schließen beide Grenzen ein.
- Eine Regel feuert einmal pro Phase. Mit `abilityCooldown` ist sie bei erneutem Drücken von `ABILITY` nach Ablauf der gemeinsamen Wartezeit wieder nutzbar. Die Wartezeit wird in Sekunden angegeben.
- `add` ändert einen Bestand um eine vorzeichenbehaftete Ganzzahl. Würde eine Aktion die Bestandsgrenzen verletzen, entfällt die gesamte Aktionsliste dieser Regel. `heal` und `score` geben Leben und Punkte. `shield` schützt vor gegnerischen Angriffen, `power` verdoppelt den Waffenschaden. Zeitwerte sind Sekunden und wirken ab dem nächsten Kampftick.
- `normal` nutzt das bestehende Verhalten, `passive` pausiert den Kampf, `hunt` lässt Gegner den Spieler verfolgen. Bei `protect` greifen Gegner in wiederkehrenden Wellen den letzten beim Phasenwechsel ausgelösten Punkt an. Ohne Auslöser gilt die aktuelle Spielerposition. Die letzten beiden Profile benötigen Kampf und Aktionsausrüstung.
- `state.story` liefert Phase, Titel, Profil, Zeit und Restzeiten in Ticks sowie Werte unter `values`. Die Ereignisse `rule`, `value` und `stage` melden Regelausführung, Nettoänderungen und Phasenwechsel. [Spielstände](gameplay.md) rekonstruieren diese Zustände mit derselben Kern-Version.

Die statische Prüfung erkennt fehlerhafte Verweise, ungültige Bereiche, fehlende Übergänge und nachweislich unmögliche Bestände. Sie beweist keine allgemeine Lösbarkeit. Für generierte Rettungsmissionen prüft `prepareMission` zusätzlich Wege, Sieg und Replay bei 30, 60 und 120 Hz. Frei kombinierte Abläufe werden über das SDK definiert. Der lokale Sprachparser deckt eine begrenzte Auswahl an Formulierungen ab.
