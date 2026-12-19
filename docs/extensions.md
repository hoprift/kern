# Kern 0.37 · Bestandsprüfung und Erweiterungen

| Block | Bestehende Basis | Neuer Anschluss |
|---|---|---|
| 15 | controller.rs mit Beschleunigung, Sprungpuffer, Coyote Time, Slide und Klettern. kit.rs mit Ausweichstoß und Doppelsprung. controls.ts für Gamepad. | Spielprofile für Figuren, Parameter und Parkour-Eingaben im Playground |
| 16 | Kontakte, bewegte Plattformen, Seile, Bruch, Materialien und Zonen | Greifen, Tragen, Ziehen und Werfen dynamischer Körper |
| 17 | Auslöser, Bedingungen, alternative Pfade, Phasen und Variablen | Wiederholbare Ereignisse und periodische Regeln |
| 18 | Perspektiven, Kollisionsabfrage, Zoom und Übergänge | Schräge und seitliche Kamera mit objektgebundenen Zonen |
| 19 | Runden, Parcours, Sammelziele, Zeitrennen | Fünf zusätzliche Teamregeln |
| 20 | Start, Pause, Ergebnisse, Kompass, Inventar | Optionale Zielkarte und Farbschemata |
| 21 | Räumliche Stimmen, Schritte, Umgebung und Materialien | Dynamische Tonfolge mit Zonenlautstärke und Echo |
| 22 | Räume, Eingaben, Vorhersage, Reconnect | Reproduzierbare Teamstände und gemeinsame Aktionen |
| 23 | Spielplanschema, Prüfung, Reparatur und Botläufe | Weitere lokale Textmuster und Qualitätsbericht |
| 24 | LOD, Sichtbarkeit, Speicherprüfung, Grafikprofile | Anpassung der Auflösung an das gemessene Bildbudget |

## Beispiel

Unter „Spiel aus Prompt“ einfügen oder als plan an game_blueprint übergeben.

```json
{
  "version":1,"title":"Nachtwache","world":"Marea","features":[],
  "difficulty":"hard","guards":2,"seconds":90,"duration":25,"night":true,
  "objectives":["collect","rescue","return","defend"],"progression":true,
  "experience":{"movement":"agile","map":true,"music":true,"view":"isometric",
    "theme":"ember","zones":[{"object":"camp","radius":4,"view":"side","volume":0.5,"echo":true}]}
}
```

Die erste passende Zone gewinnt. Der Radius bezieht sich auf das Zentrum des gebundenen Spielobjekts. Ziele heißen goal-1, goal-2 usw., der Rückkehrpunkt camp. Die Seitenansicht lässt alle Bewegungsachsen offen. Die Schrägansicht nutzt eine perspektivische Kamera mit festem Winkel. Das Musikprofil steuert eine synthetische Begleitung. Die Karte zeigt die Figur und offene Ziele relativ zu Norden. Der Grafikregler verändert ausschließlich die Renderauflösung. Für die Textplanung liefert blueprintFromPrompt einen begrenzten lokalen Wortschatz. Bei komplexen Wünschen ist das JSON maßgeblich. report.quality nennt Zeitreserve, Restleben, Replayanzahl und Hinweise auf Engstellen.

## Regeln, Interaktion und Physik

- movement akzeptiert standard, heavy, agile und parkour. speed und jump sind Faktoren von 0,5 bis 1,5. Für Klettern im Parkour vorwärts springen und halten. Im Sprint ducken startet den Slide. Die Ausweichrolle dient als kurzer Bewegungsschub.
- Story-Regeln mit repeat und after feuern in jedem vollständigen Intervall ab Phasenstart. Mit on allein reagiert die Regel bei jedem passenden Ereignis. Auch der Auslöser muss erneute Aktivierungen zulassen. Wiederholungen sind mit Phasenabschlüssen und Fähigkeitstasten unvereinbar.
- Vor Tick eins im Physik-SDK raw.configure_grip(actor, ids) mit einer Figur und bis zu 64 dynamischen Körpern bis 40 kg aufrufen. GRIP_ACTION.grab greift oder lässt los, pull zieht den Körper näher an den Boden, throw wirft ihn. raw.carried() liefert die ID oder null als Zahl 0. Für Druckplatten den Körper mit watch_zone an eine Zone binden. Das Spiel liefert den Kontakt an seine Regeln. Geometrie und Platzierung bleiben bei Forma.

Ein ausführbares Beispiel steht im Test `packages/engine-runtime/test/extension.test.ts`. Die beiden Sensorbeiträge eines Wurfrätsels sind jeweils einem Bit zugeordnet. Die Physik registriert den Eintritt der geworfenen Objekte, der Host übergibt die Maske an die gemeinsame Regel. Erst beide Beiträge zusammen ergeben einen Sieg.

## Host-Schnittstelle

```ts
const rules = {mode:'coop', teamA:1, teamB:2, limit:3600, target:1} as const
const match = kern.match(rules)
match.step({interact:1}, 1)
const resumed = kern.match(rules, match.snapshot())
resumed.step({interact:2}, 2)
```

Der Host setzt die Kontaktmasken aus validierten Spielereignissen. Pro Sitz steht ein Bit zur Verfügung, maximal 16 Sitze. Nur vertrauenswürdige Host-Snapshots wiederherstellen. Der Tick steigt genau um eins. Das Netzwerk transportiert die Zustände über die bestehende Anwendung. Die Engine liefert die Regeln, keine zusätzliche Lobby oder Auslieferung.

- flag nutzt homeA, homeB und tagged. Eine Markierung bringt die Flagge zurück.
- hill zählt unangefochtene Ticks im Gebiet hill.
- hide wertet tagged als vom Suchteam A gefundene Spieler aus. Team B gewinnt bei Zeitablauf.
- ball zählt steigende Torflanken in goal, Bit 0 für A und Bit 1 für B. Die Ballphysik liefert die Sensorereignisse.
- coop sammelt einmalige Beiträge aller Sitze über interact. inactive maskiert ausgefallene Spieler, ohne das erforderliche Team zu verkleinern.

Die Modi sind SDK-Regeln für Hosts, keine fünf mitgelieferten Spielwelten. Der Browser-Test tools/mission204-browser.mjs nutzt die bestehende Marea-Welt.
