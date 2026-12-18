# Kern Multiplayer

Dieses Rust-Paket enthält gemeinsame WebSocket-Grenzen, ein Nachrichtenbudget pro Verbindung, Versand mit Zeitlimit und Timer mit übersprungenen verpassten Ticks. Die Simulation bleibt in engine-core. Die Spiele verwalten ihre Raumregeln und Eingabeformate selbst.

Die getrennten Docker-Builds lesen jeweils backend/vendor/kern-multiplayer. Bei Änderungen die Bibliothek src/lib.rs und die Abhängigkeiten aus Cargo.toml in beiden Kopien aktualisieren. Der leere Abschnitt [workspace] gilt nur für die eigenständige Quelle hier. Anschließend die Cargo-Tests beider Spiele sowie die Racing-Multiplayer-Tests ausführen.
