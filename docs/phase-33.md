# Phase 33 · Bewegungsvergleich im Hintergrund

Die beiden Originalspiele bestimmen weiterhin sämtliche Spielzustände. Nur die [lokalen Testserver](phase-32.md) laden Kern mit `?kern=1`. Der Worker berechnet eine eigene Bewegung bei 120 Hz. Nach dem Startzustand dienen die gemessenen Positionen dem Vergleich. Sie korrigieren die Vorhersage nicht. Der normale Spielstart bleibt unverändert.

## Racing

- **M165** Beim Start übernimmt der Worker Fahrzeugparameter und Fahrzustand. Die zusätzliche Rust-Funktion `road_tick` ist über SDK 0.8.0 als `roadTick` erreichbar. Das Standardfahrzeug im Playground bleibt unverändert.
- **M166** Der Worker fragt Streckenverlauf, Neigung, Grenzen und Untergrund aus den lokalen Racing-Modulen an seiner selbst berechneten Position ab. Rust integriert den Fortschritt entlang der Strecke und den seitlichen Versatz. Die Projektion in die Spielwelt liefert den Abstand in Metern.
- **M167** Antrieb, Gangwechsel, Bremsen, Rückwärtsfahrt, Haftung, Handbremse und Drift greifen im selben Schritt ineinander. Ein separater TypeScript-Vergleich prüft 800 Schritte. Im Browser prüfen wir die Originalfahrt und eine zweite Fahrt mit Kurveneinstieg.

## Shooter

- **M168** Der lokale Controller wertet Sprinttempo, Ducken und Bewegungsrichtung aus. Rutschen hat einen begrenzten Antritt, Verzögerung, eingeschränkte Lenkung und eine erneute Wartezeit. Die Zusatzaktionen ändern das Netzwerkprotokoll nicht.
- **M169** Beim Vorwärtssprung sucht Kern eine erreichbare Kante an statischen, achsenparallelen Boxen. Er prüft Platz über dem Kopf und auf der Oberseite, hebt die Figur an und bewegt sie über die Kante. Die Tests enthalten auch blockierte und ungeeignete Kanten.

## M170 · Prüfung

In `examples/web-demo` zuerst `npm run test:sdk`, dann `npm run test:shadow` ausführen. Die festen Abläufe vergleichen die aufgezeichneten Bewegungswerte des Originalspiels mit und ohne Beobachter. Alle acht Abläufe lieferten jeweils identische Originalwerte. Die Abweichung der unabhängigen Kern-Simulation steht in den [Messwerten](benchmarks.md). Die laufenden Clients prüfen zusätzlich den manuellen Stopp und einen blockierten Worker.

Offen bleiben komplette Rennen mit Gegnerkontakten, Sprüngen und Spezialeffekten sowie bewegliche oder schräge Kletterflächen, Sicht und Online-Duelle. Die Tests belegen das Verhalten in den geprüften Situationen. Eine Übernahme der Steuerung ist weiterhin ausgeschlossen, bis sie gesondert freigegeben wird.
