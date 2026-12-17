# Phase 31 · Übergabe für den Parallelbetrieb

**Entscheidung vom 17.12.2026**

Kern ist für einen begrenzten, abschaltbaren Vergleich in der nächsten Phase vorbereitet. Beide Spiele führen weiterhin ihre eigene Simulation aus. Es gab weder Änderungen an ihren Dateien noch einen Wechsel ihrer Server. Die Prüfung erteilt keine Freigabe zur Übernahme der Spielsteuerung.

## Prüfungen wiederholen

In `examples/web-demo` mit installierter Toolchain und lokal vorhandenen Nachbarprojekten ausführen.

```powershell
npm run test:migration
```

Der Befehl baut das lokale SDK, installiert das Archiv isoliert und prüft Typen, Prüfsummen, Browser und Node. Danach lesen die beiden Vergleichswerkzeuge die vorhandenen Spielmodule. Der Bericht in `.engine/sdk/migration.json` gehört zur dort angegebenen SHA-512-Prüfsumme. Nur ein erfolgreicher aktueller Lauf zählt. Schlägt bereits der Paketbau fehl, kann die Datei noch vom vorherigen Lauf stammen.

| Prüfung | Ergebnis | Grenze |
|---|---|---|
| SDK 0.7.0 und WASM | Node und Edge stimmen für beide Szenen bei 60 und 120 Hz überein | Lokales Paket, kein Test der Hosting-Konfiguration der Spiele |
| Forma | Momiji, Frostwerk und Mediterranean Valley stimmen bei beiden Tickraten in Anfangs- und Endhash sowie Kontaktzahl überein | Keine Aussage über die Erreichbarkeit jeder Kartenfläche |
| Racing | Fester 120-Hz-Takt im bisherigen Fahrmodell liefert bei 30, 60 und 144 FPS auch nach einer Sekunde Pause denselben Endstand | Das Rust-Fahrmodell bleibt separat |
| Shooter | 16 Wege mit Richtungsprofil auf Momiji und Frostwerk bestanden | Sonderbewegungen, Sicht, Treffer und bewegliche Deckung bleiben offen |
| Rückfall | Zeitlücke, unzulässiger Messwert, Fehler im Eingabeadapter, manuelles Abschalten und Grenzwertüberschreitung beenden die Vergleichssitzung | Keine Rückschaltung einer produktiven Sitzung getestet |

[Messwerte](benchmarks.md) und [Netzwerkvertrag](network.md) ergänzen den Bericht. Die Belastungsprüfung nutzt lokale Räume und simulierte Verbindungsstörungen.

## Beobachter im SDK

Die bestehende Simulation liefert nach jedem abgeschlossenen Tick eine Position in Metern im Kern-Koordinatensystem. Y zeigt nach oben. Der Vergleich nutzt den physischen Zustand vor der Darstellungsinterpolation. Ticknummern starten bei 1. `mapInput` erhält den nullbasierten Befehlsindex. Das für den jeweiligen Versuch gewählte Limit wird nicht als allgemeines Freigabekriterium verwendet.

```ts
const observer = kern.shadow(enabled ? {
    scene: { scene: 'character', tickRate: 120, character: kern.directionalProfile },
    toleranceM: 0.001,
    mapInput: input => kern.directionalInput(input, 0)
} : false)

try {
    for (const sample of capturedTicks) {
        if (!observer.observe(sample.tick, sample.input, sample.position)) break
    }
    console.log(observer.report())
} finally {
    observer.stop()
}
```

Dieses Beispiel setzt passende Startposition, Geometrie und Blickrichtung auf dem Testparcours voraus. Der Vergleich einer Weltposition mit einer Streckendistanz ist unzulässig. Der Aufrufer kann den SDK-Import und die Initialisierung bei abgeschaltetem Vergleich ganz auslassen. Bei einem Ladefehler bleibt die bestehende Schleife aktiv. Im laufenden Spiel nur die Beobachtung abbrechen, niemals die Hauptschleife. Der Beobachter besitzt seine Sitzung und schreibt keine Ergebnisse ins Spiel zurück.

## Reihenfolge ab Phase 32 nach Freigabe

1. **Racing** zuerst auf einer lokalen Teststrecke mit aufgezeichneten Befehlen vergleichen. Streckendistanz, Querposition und Geschwindigkeit im bisherigen Modell mit festem Takt prüfen. Für einen späteren Positionsvergleich einen gemeinsamen Weltbezug herstellen. Drift, Abzweigungen, Items, Sprünge, Bots und Zieleinlauf separat abnehmen.
2. **Shooter** auf identischer Kollisionsgeometrie mit synchronen Startpunkten und Blickwinkeln vergleichen. Beide Startseiten sowie Sprung, Rutschen, Klettern, Lift, Deckung und Sichtlinien prüfen. Treffer und Schaden bleiben beim bestehenden Server.
3. **Beide Spiele** zunächst ohne zusätzliche Netzwerkpakete beobachten. Bei Fehlern den Beobachter stoppen und den Vergleich deaktivieren. Beim Sitzungswechsel neu initialisieren. Vor einer Übernahme müssen die bekannten Unterschiede bewertet, ein Test auf echter GPU und unter realer Netzlast durchgeführt sowie die Rückkehr zum bisherigen Ablauf im Spiel nachgewiesen sein.

Die früheren Phasennummern in den [Überlegungen aus Phase 25](phase-25.md) beschreiben den damaligen Planungsvorschlag. Maßgeblich ist der [aktuelle Entwicklungsplan](../ENGINE-PLAN.md).
