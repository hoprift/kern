import type { Profile } from './profiles.ts'
import { SQLiteRooms, credential, type RoomStore } from './room-store.ts'
import { randomBytes, randomUUID } from 'node:crypto'
import type { Server } from 'node:http'
import { WebSocketServer, WebSocket } from 'ws'
import { loadNodeRuntime } from '../../tools/node-runtime.ts'
import { Match, neutral, CommandGate, rates, type Trial } from '../../packages/engine-runtime/src/network.ts'

const graceMs = 15000
interface Seat {
    compact?: boolean
    profile?: Profile
    loaded: boolean
    ready: boolean
    key: string
    token: string
    socket?: WebSocket
    pulse: number
    word: number
    seq: number
    last: number
    base: number
}
interface Room {
    listed: boolean
    observers: Set<{ socket: WebSocket; base: number; compact: boolean }>
    gameId?: string
    code: string
    saveAt: number
    paused: boolean
    waitingUntil: number
    host?: Seat
    round: number
    config: ReturnType<typeof rates>
    load: number
    samples: number
    scene: Trial
    seats: Seat[]
    match?: Match
    next: number
    expires: number
}

export async function attachRooms(http: Server, store: RoomStore = new SQLiteRooms(':memory:')) {
    const runtime = await loadNodeRuntime()
    const rooms = new Map<string, Room>()
    let stopped = false
    const start = performance.now()
    for (const saved of store?.restore(runtime) ?? []) {
        const seats: Seat[] = saved.keys.map((key, i) => ({
            key,
            profile: store.profiles.get(saved.players?.[i]),
            token: '',
            word: neutral,
            seq: saved.match?.ack[i] ?? 0,
            base: 0,
            pulse: 0,
            loaded: false,
            ready: false,
            last: start,
        }))
        rooms.set(saved.code, {
            listed: saved.listed === true,
            observers: new Set(),
            code: saved.code,
            gameId: saved.gameId ?? (saved.match ? randomUUID() : undefined),
            config: saved.config,
            round: saved.round,
            scene: saved.scene,
            seats,
            host: seats[saved.host],
            match: saved.match,
            paused: !!saved.match && !saved.match.done,
            waitingUntil: start + graceMs,
            expires: start + Math.max(0, saved.expires - Date.now()),
            next: 0,
            load: 0,
            samples: 0,
            saveAt: Infinity,
        })
    }
    function save(room: Room) {
        if (!store || stopped) return
        const now = performance.now()
        if (!room.seats.some((s) => s.key)) {
            store.remove(room.code)
            return
        }
        store.save({
            listed: room.listed,
            code: room.code,
            scene: room.scene,
            round: room.round,
            config: room.config,
            host: Math.max(
                0,
                room.seats.findIndex((s) => s === room.host)
            ),
            gameId: room.gameId,
            players: room.seats.map((s) => s.profile?.id ?? null),
            keys: room.seats.map((s) => s.key),
            match: room.match,
            expires: Math.ceil(
                Date.now() + (Number.isFinite(room.expires) ? Math.max(0, room.expires - now) : 600000)
            ),
        })
        room.saveAt = now + (room.match && !room.match.done && !room.paused ? 1000 : 30000)
    }
    const server = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false })
    http.on('upgrade', (req, socket, head) => {
        if (req.url !== '/kern-room') return
        const host = req.headers.host ?? ''
        if (
            !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') ||
            !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) ||
            req.headers.origin !== 'http://' + host ||
            server.clients.size >= 64
        ) {
            socket.destroy()
            return
        }
        server.handleUpgrade(req, socket, head, (ws) => server.emit('connection', ws, req))
    })
    function available(room: Room) {
        return (
            room.listed &&
            !room.match &&
            room.seats.length < 4 &&
            room.host?.socket?.readyState === WebSocket.OPEN
        )
    }
    function canContinue(room: Room) {
        return (
            room.paused &&
            room.seats.some((s) => s.socket?.readyState === WebSocket.OPEN) &&
            room.seats.every((s) =>
                s.socket?.readyState === WebSocket.OPEN
                    ? s.ready && s.loaded
                    : !s.key || performance.now() >= room.waitingUntil
            )
        )
    }
    function lobby(room: Room) {
        const connected = room.seats.map((s) => s.socket?.readyState === WebSocket.OPEN)
        const message = JSON.stringify({
            type: 'lobby',
            listed: room.listed,
            ...room.config,
            connected,
            names: room.seats.map((s, i) => s.profile?.name ?? 'P' + (i + 1)),
            started: !!room.match && !room.paused,
            paused: room.paused,
            checkpoint: room.paused ? room.match?.game.tick : undefined,
            canContinue: canContinue(room),
            done: !!room.match?.done,
            round: room.round,
            host: room.seats.findIndex((s) => s === room.host),
            loaded: room.seats.map((s) => s.loaded),
            ready: room.seats.map((s) => s.ready),
        })
        for (const seat of [...room.seats, ...room.observers]) seat.socket?.send(message)
    }
    function publish(room: Room) {
        const match = room.match!
        const cache = new Map<number, ArrayBuffer>()
        for (const seat of [...room.seats, ...room.observers]) {
            const ws = seat.socket
            if (ws?.readyState !== WebSocket.OPEN) continue
            if (ws.bufferedAmount > 65536) {
                ws.terminate()
                continue
            }
            const key = seat.compact ? ~seat.base : seat.base
            if (!cache.has(key)) cache.set(key, match.packet(seat.base, seat.compact))
            ws.send(cache.get(key)!)
            seat.base = match.game.tick
        }
    }
    server.on('connection', (ws) => {
        let room: Room | undefined, seat: Seat | undefined
        let gate = new CommandGate(), gatedRound = -1, lastEcho = -Infinity
        let observing = false
        let lastSync = -Infinity
        let alive = true
        ws.on('pong', () => { alive = true })
        const heartbeat = setInterval(() => {
            if (!alive) return ws.terminate()
            alive = false
            if (ws.readyState === WebSocket.OPEN) ws.ping()
        }, 5000)
        const timeout = setTimeout(() => ws.terminate(), 5000)
        ws.on('error', () => ws.terminate())
        ws.on('close', (code) => {
            clearTimeout(timeout)
            clearInterval(heartbeat)
            if (stopped || !room || !seat || seat.socket !== ws) return
            seat.socket = undefined
            seat.ready = seat.loaded = false
            if (code === 4000) seat.token = seat.key = ''
            seat.pulse = 0
            seat.word = neutral
            seat.seq = room.match?.ack[room.seats.indexOf(seat)] ?? 0
            seat.last = performance.now()
            if (room.seats.every((s) => !s.socket)) room.expires = seat.last + 60000
            save(room)
            lobby(room)
        })
        const reject = (error: string) => ws.send(JSON.stringify({ type: 'error', error }))
        let rpc = false
        ws.on('message', async (raw, binary) => {
            if (rpc || stopped) return
            if (observing) return ws.close(1008)

            if (binary) {
                // Ignore commands still in flight after returning to the lobby.
                if (seat && room && (!room.match || room.paused)) return
                if (
                    room?.match &&
                    seat?.socket === ws &&
                    Buffer.isBuffer(raw) &&
                    raw.length === 9 &&
                    raw[0] === 1
                ) {
                    const now = performance.now()
                    if (!Number.isFinite(raw.readDoubleLE(1)) || now - lastEcho < 100) return
                    lastEcho = now
                    const reply = Buffer.alloc(13)
                    raw.copy(reply)
                    reply.writeFloatLE(room.load, 9)
                    ws.send(reply)
                    return
                }
                if (!room?.match || !seat || seat.socket !== ws || !Buffer.isBuffer(raw) || raw.length !== 10)
                    return ws.close(1008)
                const seq = raw.readUInt32LE(0),
                    tick = raw.readUInt32LE(4),
                    word = raw.readUInt16LE(8)
                if (gatedRound !== room.round) {
                    gate = new CommandGate()
                    gatedRound = room.round
                }
                const now = performance.now()
                if (room.match.done || !gate.accept(room.scene, room.config.hz, room.match.game.tick,
                    seat.base, seat.seq, seq, tick, word, now)) return
                seat.pulse |= word & ((64 | 2) << 4)
                seat.seq = seq
                seat.word = word
                seat.last = now
                return
            }
            let msg
            try {
                msg = JSON.parse(raw.toString())
            } catch {
                return ws.close(1008)
            }
            if (!msg || typeof msg !== 'object') return ws.close(1008)
            if (seat && room) {
                if (seat.socket !== ws) return
                if (msg.round !== room.round) return reject('Runde nicht aktuell')
                if (msg.type === 'resync') {
                    const now = performance.now()
                    if (!room.match || room.paused || now-lastSync < 250 ||
                        !Number.isInteger(msg.base) || msg.base < 0 || msg.base > seat.base) return
                    if (ws.bufferedAmount > 65536) return ws.terminate()
                    lastSync = now
                    ws.send(room.match.packet(msg.base,seat.compact))
                    seat.base = room.match.game.tick
                    return
                }
                if (msg.type === 'closeRoom') {
                    if (room.host !== seat || (room.match && !room.match.done))
                        return reject('Schließen nicht möglich')
                    store.remove(room.code)
                    rooms.delete(room.code)
                    room.match?.game.dispose()
                    for (const member of [...room.seats, ...room.observers]) {
                        const peer = member.socket
                        if ('key' in member) member.socket = undefined
                        peer?.send(JSON.stringify({ type: 'closed' }))
                        peer?.close(1000)
                    }
                    return
                }
                if (msg.type === 'loaded' && (!room.match || room.paused) && msg.scene === room.scene) {
                    seat.loaded = true
                    lobby(room)
                    return
                }
                if (
                    msg.type === 'ready' &&
                    (!room.match || room.paused) &&
                    seat.loaded &&
                    typeof msg.ready === 'boolean'
                ) {
                    seat.ready = msg.ready
                    lobby(room)
                    return
                }
                if (msg.type === 'start' && seat === room.host && canContinue(room)) {
                    room.paused = false
                    room.next = performance.now() + 1000 / room.config.hz
                    save(room)
                    lobby(room)
                    publish(room)
                    return
                }
                if (msg.type === 'rematch' && seat === room.host && room.match?.done) {
                    room.match.game.dispose()
                    room.match = undefined
                    for (const viewer of room.observers) viewer.base = 0
                    room.round++
                    room.gameId = undefined
                    room.samples = room.load = 0
                    for (const s of room.seats) {
                        s.loaded = s.ready = false
                        s.pulse = s.seq = s.base = 0
                        s.word = neutral
                    }
                    save(room)
                    lobby(room)
                    return
                }
                if (
                    msg.type !== 'start' ||
                    seat !== room.host ||
                    seat.socket !== ws ||
                    room.match ||
                    room.seats.length < 2 ||
                    room.seats.some((s) => !s.loaded || !s.ready || s.socket?.readyState !== WebSocket.OPEN)
                )
                    return reject('Start nicht möglich')
                room.gameId = randomUUID()
                room.match = new Match(runtime, room.scene, room.seats.length, room.config.hz)
                room.next = performance.now() + 1000 / room.config.hz
                save(room)
                lobby(room)
                publish(room)
                return
            }
            if (msg.type === 'watch') {
                const target = rooms.get(msg.code)
                if (!target || target.scene !== msg.scene || target.observers.size >= 8)
                    return reject('Raum nicht verfügbar')
                clearTimeout(timeout)
                observing = true
                const viewer = { socket: ws, base: 0, compact: msg.compact === 1 }
                target.observers.add(viewer)
                ws.once('close', () => target.observers.delete(viewer))
                lobby(target)
                if (target.match && !target.paused) {
                    ws.send(target.match.packet(0,viewer.compact))
                    viewer.base = target.match.game.tick
                }
                return
            }
            if (msg.type === 'profiles') {
                rpc = true
                try {
                    const profiles = store.profiles
                    let data
                    const auth = profiles.accounts
                    if (
                        ['history', 'film', 'erase'].includes(msg.action) &&
                        !auth.allows(msg.id, msg.session)
                    )
                        throw Error('Anmeldung erforderlich')
                    if (msg.action === 'register' || msg.action === 'login')
                        data = await auth.signIn(
                            msg.action === 'register',
                            msg.name,
                            msg.password,
                            (n) => profiles.create(n),
                            () => !stopped && ws.readyState === WebSocket.OPEN
                        )
                    else if (msg.action === 'logout') data = auth.logout(msg.session)
                    else if (msg.action === 'status') {
                        const all = [...rooms.values()]
                        data = {
                            rooms: all.length,
                            players: all
                                .flatMap((r) => r.seats)
                                .filter((s) => s.socket?.readyState === WebSocket.OPEN).length,
                            watchers: all.reduce((n, r) => n + r.observers.size, 0),
                            open: all.filter(available).length,
                        }
                    } else if (msg.action === 'list') data = profiles.list(msg.session)
                    else if (msg.action === 'create') data = profiles.create(msg.name)
                    else if (msg.action === 'film' || msg.action === 'erase')
                        data = profiles.film(msg.id, msg.game, msg.action === 'erase')
                    else if (msg.action === 'history')
                        data = profiles.history(msg.id, msg.mode, msg.from, msg.until, msg.page)
                    else throw Error('Unbekannte Aktion')
                    ws.send(JSON.stringify({ data }))
                } catch (error) {
                    reject(
                        error instanceof Error && !('code' in error)
                            ? error.message
                            : 'Profil nicht verfügbar'
                    )
                }
                ws.close()
                return
            }
            const profile = msg.type === 'resume' ? undefined : store.profiles.get(msg.profile)
            if (msg.type !== 'resume' && msg.profile && !profile) return reject('Profil nicht gefunden')
            if (profile && !store.profiles.accounts.allows(profile.id, msg.session))
                return reject('Anmeldung erforderlich')
            const scene = msg.scene
            if (scene !== 'character' && scene !== 'racing') return ws.close(1008)
            let code = msg.code
            const quick = msg.type === 'quick'
            let config
            if (msg.type === 'create' || quick) {
                try {
                    config = rates(msg.hz, msg.updates)
                } catch {
                    return reject('Ungültige Frequenz')
                }
                if (quick) {
                    const { hz, updates } = config
                    code = [...rooms.values()].find(
                        (r) =>
                            available(r) &&
                            r.scene === scene &&
                            r.config.hz === hz &&
                            r.config.updates === updates &&
                            (!profile || !r.seats.some((s) => s.profile?.id === profile.id))
                    )?.code
                }
            }
            if (config && (!quick || !code)) {
                if (rooms.size >= 16) return reject('Alle Räume belegt')
                do {
                    code = randomBytes(3).toString('hex').toUpperCase()
                } while (rooms.has(code))
                rooms.set(code, {
                    listed: quick,
                    observers: new Set(),
                    code,
                    paused: false,
                    saveAt: 0,
                    waitingUntil: 0,
                    round: 1,
                    config,
                    load: 0,
                    samples: 0,
                    scene,
                    seats: [],
                    next: 0,
                    expires: Infinity,
                })
            } else if (!quick && msg.type !== 'join' && msg.type !== 'resume') return ws.close(1008)
            const target = rooms.get(code)
            if (!target || target.scene !== scene) return reject('Raum oder Strecke stimmt nicht')
            if (msg.type === 'resume') {
                const key = typeof msg.token === 'string' ? credential(msg.token) : ''
                seat = target.seats.find((s) => s.key && s.key === key)
                if (
                    !seat ||
                    seat.socket ||
                    (seat.profile && !store.profiles.accounts.allows(seat.profile.id, msg.session))
                ) {
                    seat = undefined
                    return reject('Platz nicht verfügbar')
                }
                seat.token = msg.token
                seat.pulse = 0
                seat.word = neutral
                // Discard inputs that never reached a simulation tick.
                seat.seq = target.match?.ack[target.seats.indexOf(seat)] ?? 0
            } else {
                if (target.match || target.seats.length >= 4)
                    return reject('Raum voll oder bereits gestartet')
                if (profile && target.seats.some((s) => s.profile?.id === profile.id))
                    return reject('Profil spielt bereits in diesem Raum')
                const token = randomUUID()
                seat = {
                    profile,
                    key: credential(token),
                    ready: false,
                    loaded: false,
                    token,
                    pulse: 0,
                    word: neutral,
                    seq: 0,
                    last: 0,
                    base: 0,
                }
                target.seats.push(seat)
            }
            clearTimeout(timeout)
            room = target
            room.host ??= seat
            if (room.paused && Number.isFinite(room.expires)) room.waitingUntil = performance.now() + graceMs
            if (room.saveAt === Infinity) for (const s of room.seats) s.last = performance.now()
            room.expires = Infinity
            seat.socket = ws
            seat.compact = msg.compact === 1
            seat.base = 0
            save(room)
            ws.send(
                JSON.stringify({ type: 'seat', code, token: seat.token, index: room.seats.indexOf(seat) })
            )
            lobby(room)
            if (room.match && !room.paused) {
                ws.send(room.match.packet(0,seat.compact))
                seat.base = room.match.game.tick
            }
        })
    })
    const timer = setInterval(() => {
        const now = performance.now()
        for (const [code, room] of rooms) {
            const match = room.match
            if (now >= room.expires) {
                match?.game.dispose()
                store?.remove(code)
                for (const viewer of room.observers) viewer.socket.close(1000)
                rooms.delete(code)
                continue
            }
            if (room.paused && room.waitingUntil && now >= room.waitingUntil) {
                room.waitingUntil = 0
                lobby(room)
            }
            if (now >= room.saveAt) save(room)
            const departed = (s: Seat) => !s.socket && (!s.key || now - s.last > graceMs)
            if (!room.host || departed(room.host)) {
                const next = room.seats.find((s) => s.socket?.readyState === WebSocket.OPEN)
                if (next && next !== room.host) {
                    room.host = next
                    save(room)
                    lobby(room)
                }
            }
            if (!match) {
                if (room.saveAt === Infinity) continue
                // Reserve disconnected seats briefly in the lobby; never renumber a running match.
                if (room.seats.some(departed)) {
                    room.seats = room.seats.filter((s) => !departed(s))
                    if (!room.seats.length) {
                        store?.remove(code)
                        for (const viewer of room.observers) viewer.socket.close(1000)
                        rooms.delete(code)
                        continue
                    }
                    save(room)
                    room.seats.forEach((s, index) =>
                        s.socket?.send(JSON.stringify({ type: 'seat', code, token: s.token, index }))
                    )
                    lobby(room)
                }
                continue
            }
            if (match.done || room.paused) continue
            if (now - room.next > 250) room.next = now - 250
            while (now >= room.next && !match.done) {
                const begin = performance.now()
                room.next += 1000 / room.config.hz
                match.advance(
                    Uint16Array.from(room.seats, (s) => (now - s.last > 500 ? neutral : s.word | s.pulse)),
                    Uint32Array.from(room.seats, (s) => s.seq)
                )
                for (const s of room.seats) s.pulse = 0
                if (match.done) save(room)
                if (match.done || match.game.tick % (room.config.hz / room.config.updates) === 0)
                    publish(room)
                if (match.done) lobby(room)
                // Wall time spent in this room relative to the available tick budget.
                const usage = ((performance.now() - begin) * room.config.hz) / 10
                room.load += (usage - room.load) / Math.min(++room.samples, room.config.hz)
            }
        }
    }, 8)
    function stop() {
        if (stopped) return
        clearInterval(timer)
        for (const room of rooms.values()) save(room)
        stopped = true
        store?.close()
        for (const ws of server.clients) ws.terminate()
        server.close()
        for (const room of rooms.values()) room.match?.game.dispose()
        rooms.clear()
    }
    http.once('close', stop)
    return stop
}
