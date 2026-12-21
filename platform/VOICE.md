# Party-Sprachchat

Die Hoprift-Lobby und das Social-Overlay verwenden POST /api/party/voice über die übliche Spieleranmeldung. Die API vergleicht den angezeigten Profilcode mit dem angemeldeten Konto. Sie ermittelt Party, Beitrittszeit und beidseitige Sperren aus PostgreSQL. Nur angemeldete Mitglieder derselben aktiven Party können einander finden. Eine neue Sprachsitzung ersetzt die alte für dieses Konto.

Die API vermittelt Verbindungsbeschreibungen. Diese können IP-Adressen enthalten. Keine Anfragekörper oder Antworten protokollieren. Die Medien laufen zwischen den Browsern oder über TURN. Der Server speichert keine Audiodaten. Die Signalisierung läuft im Arbeitsspeicher einer API-Instanz. Mehrere Instanzen benötigen eine gemeinsame Vermittlung oder festes Routing pro Party. Nach 15 Sekunden ohne Aktualisierung verfällt ein Eintrag. Der Aufräumprozess läuft alle fünf Sekunden.

## Nähemodus

Die Liste `PROXIMITY_VOICE_GAMES` in [games.rs](api/src/games.rs) schaltet den Nähemodus pro Spiel frei. Nur Castaway ist eingetragen. Apex Rush, Riptide und neue Spiele erhalten standardmäßig ausschließlich Party-Sprachchat. Die API liefert die Freigabe als `party.proximityVoice` und prüft sie bei der Signalisierung erneut. Der Nähemodus setzt eine aktive Partie mit veröffentlichtem Raum und einen Positionsadapter im Spiel voraus. Die Spieler wählen ihn separat aus.

Nur im Nähemodus überträgt der Client Weltkoordinaten in Metern mit der Start-ID des Matches. Die API vergleicht diese mit dem aktuellen Start der Party und setzt einen veröffentlichten Raum voraus. Die Positionen liegen nur im Arbeitsspeicher. Andere Teilnehmer erhalten einen Lautstärkefaktor. Bis fünf Meter gilt volle Lautstärke, danach fällt sie linear bis auf null bei 30 Metern. Nach zwei Sekunden ohne Positionsaktualisierung fällt der Faktor ebenfalls auf null. Normale Partygespräche und Nähemodus sind getrennt. Die Koordinaten stammen vom Spielclient.

## Konfiguration

- Ohne Konfiguration verwendet der Browser direkt erreichbare Kandidaten. Das reicht für den lokalen Test.
- VOICE_STUN_URL nimmt eine stun-URL entgegen.
- VOICE_TURN_URL nimmt eine turn- oder turns-URL entgegen. VOICE_TURN_SECRET ist das gemeinsame TURN-REST-Geheimnis aus der Serverkonfiguration mit mindestens 32 Bytes. Nur zeitlich begrenzte Zugangsdaten gelangen zum Browser. Nach einer Stunde für neue Verbindungen erneut beitreten.
- VOICE_RELAY_ONLY=true erzwingt im offiziellen Client die Vermittlung über TURN. Ohne gültige TURN-Konfiguration schlägt der Beitritt in diesem Modus fehl.

Für öffentliche Nutzung HTTPS, Kapazitätsgrenzen und Netzwerkregeln am TURN-Dienst einrichten. Getrennte Netze, gesperrtes UDP, Abbruch, Moderation und die Proxy-Konfiguration vor der Freigabe prüfen. Eine bestehende Direktverbindung wird vom offiziellen Client bei Verlust der Mitgliedschaft beendet. Die API hat keine direkte Kontrolle über die Medienverbindung zweier modifizierter Clients.
