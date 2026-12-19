# Spielprofile · Kern 0.29.0

Im [Kern Playground](http://127.0.0.1:5173/?scene=game) unter **Level aus Forma** die Option **Spiel aus Prompt** wählen. Wie bei den [Forma-Missionen](forma-mission.md) arbeitet der Planer lokal mit einem begrenzten Wortschatz. Die Spielidee wird im Paket gespeichert.

| Beispiel | Bedingung für den Sieg |
|---|---|
| Überlebe 30 Sekunden in der Wüste. | Bis zum Zeitlimit überleben. Nach jeder besiegten Gruppe folgt eine neue. |
| Verteidige den Startpunkt in Marea gegen drei Wellen. | Alle Gruppen besiegen, bevor die Basis ihre 100 Lebenspunkte verliert. |
| Überlebe zehn Gegnerwellen mit begrenzter Munition in Marea. | Alle zehn Gruppen innerhalb der Zeit besiegen. Eine Wellenzahl hat Vorrang vor dem Zeitmodus. |
| Schleichspiel in Marea. Sammle unentdeckt drei Dokumente. | Unter 100 Prozent Alarm bleiben und am letzten Fundort erneut E drücken. |
| Zeitrennen im Schnee mit vier Toren und Doppelsprung in 35 Sekunden. | Alle Kontrollpunkte vor Ablauf der Zeit durchlaufen. Die Strecke stammt aus Forma. |
| Besiege zwei Wachen mit Nahkampf und Fernkampf im Schnee. | Beide Wachen besiegen und den Ausgang mit E benutzen. |

```powershell
node tools/engine-cli.ts forma_mission --mode prompt --prompt "Verteidige den Startpunkt in Marea gegen drei Wellen." --save
```

## Steuerung

| Standard | Wirkung |
|---|---|
| P, WASD, E, R | Start, Bewegung, Interaktion und Neustart |
| Shift | Vier Sekunden durchgehender Sprint bei voller Ausdauer. Nach Erschöpfung regeneriert die Figur zuerst ein Viertel. |
| C | Ducken. Im Schleichmodus sinkt die Entfernung für die Entdeckung auf 2,5 Meter. Sichtkontakt erhöht den Alarm. Ein Angriff beendet die Schleichmission sofort. |
| Q | Kurze Ausweichrolle am Boden mit Schadensschutz für die Figur. Kostet 37,5 Prozent Ausdauer. |
| Leertaste | Springen. Im Zeitrennen oder bei angefordertem Doppelsprung ist ein zweiter Tastendruck in der Luft möglich. |
| F, X | Nächstes sichtbares Ziel in Reichweite angreifen, zwischen Fernkampf und Nahkampf wechseln. Nach dem ersten besiegten Gegner steigt der Nahkampfschaden von 60 auf 100. |
| T | Magazin mit bis zu sechs Schuss aus der Reserve auffüllen. Nachladen dauert eine Sekunde und beginnt bei leerem Magazin auch durch Angriff. |
| H, B | Bis zu 40 Lebenspunkte heilen oder sechs Sekunden doppelten Schaden aktivieren. Der Vorrat gilt für die laufende Runde. |

Die Tasten lassen sich in den Einstellungen ändern. Die Bedienhinweise nennen die Standardtasten. Basis und Figur haben getrennte Lebenspunkte. Die Basis ist der exportierte Startpunkt. Ihre Position bleibt auch bei Bewegung der Figur gleich. Wachen verwenden die Zielmarker aus Forma. Sie starten in jeder Welle erneut an denselben Markern und erhalten fünf zusätzliche Lebenspunkte pro Folgewelle, höchstens 60 zusätzlich. Nahkämpfer nähern sich bis auf 1,9 Meter, Fernkämpfer greifen aus 6,5 Metern an. Im offenen Kampf verfolgen Gruppen eine gesichtete Figur gemeinsam. Wellen stürmen direkt auf das jeweilige Ziel zu.

## Schnittstelle und Prüfung

Die optionale Eigenschaft `GameDefinition.kit` enthält mode, waves, ammo, meds, boosts und doubleJump. Die Modi heißen action, survival, defense, stealth, waves und trial. Es sind 1 bis 12 feste Wellen möglich. Im Überlebensmodus entscheidet stattdessen die Zeit von maximal 180 Sekunden. Bei Verteidigung, Wellen und Überleben wertet der Core den Abschluss direkt aus. Die normalen Missionsauslöser bleiben während dieser Modi inaktiv. Ohne kit greifen die bisherigen Regeln.

Das SDK exportiert den Typ Kit und die Eingabebits KIT_ACTION.roll, swap, reload, heal und boost. Die zusätzlichen Bits 16 bis 20 sind nur für dieses Einzelspielerprofil vorgesehen. GameSession.kitStatus() gibt unter anderem Ausdauer, Magazin, Reserve, Gegenstände, Welle, Alarm und Basiszustand zurück. Zeitfelder wie loading und boost zählen Simulationsticks. Der Zustand fließt in den Replay-Hash ein.

Die Botläufe verwenden normale Eingaben bei 30, 60 und 120 Hz. Sie prüfen die Lösbarkeit der Missionen. Die Bewegungsfähigkeiten sind im Zeitrennen optional. Der Bot erzwingt keine Sprünge über nicht vorhandene Hindernisse. `node tools/mission141-browser.mjs --shots` prüft zusätzlich Tasteneingaben, Alarm, Doppelsprung, Paketimport und Replay in Edge mit dem lokalen Entwicklungsserver.
