# Phase 57 · Riptide im geschlossenen Test

Stand 18.12.2026. Nur lokal geprüft. Die Implementierung liegt im Shooter-Repo, die Kern-Schnittstelle bleibt bei 0.12.0. Client und Server gemeinsam aktualisieren.

## Spielverhalten

- Sechs Trefferboxen folgen Drehung und Ducken. Kopf und Körper haben unterschiedliche Schadenswerte. Gliedmaßen nutzen den Körperwert. Einzelne Animationsposen und sichtbare Kanten können abweichen.
- Eine Schussanforderung löst serverseitig alle Projektile aus. Der Server prüft Blickrichtung, Ausrüstung, Munition, Feuerrate und Deckung. Er berechnet die Streuung mit Kern. Lokale Effekte zeigen eine Vorschau. Ein Waffenwechsel unterbricht das Nachladen.
- Die Trefferprüfung interpoliert die Zielposition anhand der serverseitig gemessenen Laufzeit mit maximal 200 ms Rückblick. Bei kleinen Positionskorrekturen bis 18 cm glättet der Browser die Kamera. Die Simulation übernimmt die Korrektur sofort.
- Der Server begrenzt Eingabezeit, Nachrichtenrate und Paketgröße. Nur ausgewählte Felder gelangen zum Gegner. Das ist kein vollständiger Schutz gegen automatisiertes Zielen.

## Lokale Abnahme

75 Node-Tests, 17 Server-Tests und 6 Tests der eingebundenen Rust-Module bestanden. Formatierung, Clippy, Produktionsbuild und Kartenabgleich für Momiji, Frostwerk und Hafen bestanden. Edge prüfte den Build, den Schießstand und das Duell mit zwei Profilen gegen den Docker-Container.

Der Docker-Test wies eine fremde Origin und ein falsches Passwort ab. Von 30 geplanten Eingabeblöcken wurden 24 bestätigt und sechs absichtlich ausgelassen. Sechs alte Pakete wurden erneut gesendet. Der Clienttest prüfte zusätzlich verzögerte, fehlende und vertauschte Bestätigungen. Das sind simulierte Störungen auf Nachrichtenebene. Ein Test über zwei echte Internetanschlüsse steht aus.

## Betrieb

Die lokale Standardinstanz auf Loopback bleibt ohne Passwort spielbar. Der geschützte Testcontainer wird nach der Prüfung entfernt. Bei externer Bindung verlangt der Server RIPTIDE_ACCESS und RIPTIDE_ORIGIN. Das Passwort gehört ausschließlich in die Serverumgebung und ins Duellfenster. Für externe Tests HTTPS und WSS verwenden. Bei einem Neustart gehen aktive Räume verloren.

Im Shooter-Repo beschreibt `docs/KERN.md` die Konfiguration. Dort mit `npm run test:docker` das Image bauen und prüfen. Anschließend mit `node tools/check-kern-docker.mjs --browser` den Test mit zwei Browserprofilen ausführen.
