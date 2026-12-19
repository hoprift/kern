import { availableParallelism, totalmem } from 'node:os'
import { createEmitter } from '../tools/emitter.mjs'

const env = process.env
export const collector = createEmitter('Game bridge')
const url = URL.canParse(env.OPS_INGEST_URL) ? new URL(env.OPS_INGEST_URL) : undefined
export const enabled = !!(
    url &&
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash &&
    (url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) &&
    env.OPS_INGEST_TOKEN?.length >= 32
)
const latest = new Map()
export function serverReadings(game, data) {
    if (
        Number.isSafeInteger(data?.active) &&
        data.active >= 0 &&
        Number.isSafeInteger(data.clients) &&
        data.clients >= 0
    )
        latest.set(game, { data, time: Date.now() })
}
export function monitor(game, sessions) {
    if (!enabled) return
    const started = Date.now()
    const sockets = new Map()
    let disconnects = 0,
        bytes = 0,
        last = started
    function count(socket) {
        const current = socket.bytesRead + socket.bytesWritten
        bytes += Math.max(0, current - (sockets.get(socket) ?? 0))
        sockets.set(socket, current)
    }
    setInterval(async () => {
        const reading = latest.get(game),
            now = Date.now()
        if (!reading || now - reading.time > 20_000) return
        const { data } = reading
        const players = new Set()
        let connected = 0
        const clients = []
        for (const entry of sessions.values()) {
            const recent = entry.reading && now - entry.reading.at < 45_000
            if (entry.sockets.size || recent) {
                players.add(entry.player)
                connected++
            }
            if (recent) clients.push(entry.reading)
        }
        for (const socket of sockets.keys()) count(socket)
        const server = {
            id: game + '-' + (env.OPS_INSTANCE ?? 'local'),
            gameId: game,
            region: env.OPS_REGION ?? 'Unspecified',
            status: 'healthy',
            uptimeSeconds: Math.floor((now - started) / 1000),
            players: players.size,
            sessions: connected,
            matches: data.active,
            networkMbps: (bytes * 8) / Math.max(1, now - last) / 1000,
            disconnects: Number.isSafeInteger(data.disconnects)
                ? Math.max(disconnects, data.disconnects)
                : disconnects,
        }
        bytes = 0
        last = now
        for (const key of ['fps', 'lossPct']) {
            const values = clients.map((client) => client[key]).filter(Number.isFinite)
            if (values.length) server[key] = values.reduce((n, value) => n + value, 0) / values.length
        }
        if (Number.isFinite(data.ping) && data.ping >= 0) server.pingMs = data.ping
        if (Number.isFinite(data.hz) && data.hz >= 0) server.tickRate = data.hz
        if (Number.isFinite(data.cpu) && data.cpu >= 0)
            server.cpu = Math.min(100, data.cpu / availableParallelism())
        if (Number.isFinite(data.rss) && data.rss >= 0)
            server.memory = Math.min(100, (data.rss * 104857600) / totalmem())
        try {
            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    authorization: 'Bearer ' + env.OPS_INGEST_TOKEN,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({ servers: [server] }),
                signal: AbortSignal.timeout(3000),
                redirect: 'error',
            })
            await res.body?.cancel()
            if (!res.ok) throw Error()
        } catch {
            console.error('Game readings unavailable for ' + game)
        }
    }, 10_000).unref()
    return {
        opened(socket) {
            count(socket)
            socket.once('close', () => {
                count(socket)
                sockets.delete(socket)
                disconnects++
            })
        },
    }
}
