# Komponenten über das Netzwerk beobachten

Ein autoritativer Server veröffentlicht den Zustand von `createComponents` pro Sichtbarkeitsgruppe. Die bestehenden Eingabe- und Replay-Protokolle bleiben unverändert. Der Host akzeptiert über diesen Kanal keine Spielzustände von Clients. Bewegung und Befehle muss der Server weiterhin selbst prüfen.

```ts
import {createReplicaHost, createReplicaClient} from '@kern/runtime'

const fields = {attributes:['health'], effects:['burn']}
const stream = 'arena.match42.round2'
const host = createReplicaHost(stream, fields)
const client = createReplicaClient(stream, fields)

// Server, nach der Simulation im Netzwerktakt
const update = host.publish(tick, components.read())
broadcast(update)

// Server, bei Beitritt oder Nachforderung nach der ersten Veröffentlichung
sendToSeat(seat, host.snapshot())

// Client, beim Empfang eines Pakets
const result = client.receive(packet)
if (result === 'gap') requestSnapshot()
if (result === 'applied') render(client.sample(client.tick - 1))
```

Der Server verwendet pro Runde eine neue Stream-ID. Der Transport muss den Absender authentifizieren, Nachrichten begrenzen und Nachforderungen drosseln. Die Stream-ID trennt Runden und dient nur der Zuordnung. Für ein privates Inventar einen eigenen Stream nur an den berechtigten Sitz senden. Als Daten dafür ausschließlich die sichtbaren Entitäten übergeben, etwa `{hero: components.read().hero}`. Die Position ist immer sichtbar. Alle anderen Felder brauchen eine Freigabe auf beiden Seiten.

Der erste Aufruf veröffentlicht ein Vollbild. Danach überträgt jedes Paket neue und entfernte Entitäten, geänderte Positionen und je geänderter Gruppe alle freigegebenen Werte. Auch leere Änderungen übertragen den Basistick. Die Empfängerseite ignoriert veraltete Pakete (`stale`), weist fehlerhafte Pakete atomar zurück (`invalid`) und erkennt fehlende Basisticks (`gap`). Ein Vollbild ersetzt beide Interpolationsstände. `sample` interpoliert nur Positionen zwischen den letzten beiden Ticks. Ohne Parameter liefert es den neuesten Stand.

Grenzen pro Stream sind 512 Entitäten und 32 Feldnamen pro Gruppe. Die Anbindung nutzt JSON-kompatible Objekte. Ticks müssen streng steigen. Bei einem Respawn mit Teleport ein Vollbild senden, um die Zwischenbewegung zu vermeiden. Die API enthält weder Spielerprognose noch Raumverwaltung.

Prüfung mit `node --test packages/engine-runtime/test/replication.test.ts`.
