# Optionale MCP-Telemetrie für Hoprift Ops

Der Server `node tools/engine-mcp.ts` sendet nur dann Daten, wenn der
Serverprozess sowohl `OPS_INGEST_URL` (vollständige HTTPS-Adresse mit
`/api/ops/ingest`, lokal auch HTTP) als auch `OPS_INGEST_TOKEN` erhält.
Den Token ausschließlich auf dem Server setzen. Pro Erstellungssitzung einen
eigenen Prozess mit den optionalen und undurchsichtigen Kennungen
`OPS_GAME_ID`, `OPS_PLAYER_ID` und `OPS_SESSION_ID` starten. Ein W3C-Trace
kann über `params._meta.traceparent` je Werkzeugaufruf oder als Vorgabe über
`OPS_TRACEPARENT` weitergeführt werden.

Unter dem Dienst `Kern` enthält jeder Werkzeugaufruf ein Ereignis
`mcp.<Werkzeug>` mit Dauer und Fehlerstatus. Unbekannte Namen werden als
`mcp.unknown` erfasst. Untergeordnete Ereignisse wie `requested.road` und
`requested.collect` benennen ausgewählte, fest definierte Merkmale aus
strukturierten Anfragen oder den von Kern ermittelten Spielplänen.
Ein Merkmal wird pro Aufruf höchstens einmal gezählt. Reine Freitexte
ohne ermittelten Plan liefern keine Merkmale. Prompts, Argumente,
Ergebnisse und Fehlertexte werden nicht übertragen.

Der Versand erfolgt gepuffert und kann bei Überlast oder Ausfall Einträge
verlieren. Beim Schließen der Standardeingabe wird die Warteschlange nach
dem letzten Aufruf geleert. Der Test `node --test tools/mcp-telemetry.test.mjs`
prüft den Protokollstrom und den Versand ohne Netzwerkzugriff.
