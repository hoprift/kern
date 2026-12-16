import { randomBytes, randomUUID } from 'node:crypto'
import type { Server } from 'node:http'
import { WebSocketServer, WebSocket } from 'ws'
import { loadNodeRuntime } from '../../tools/node-runtime.ts'
import { Match, neutral, validCommand, rates, type Trial } from '../../packages/engine-runtime/src/network.ts'

interface Seat {
    token: string
    socket?: WebSocket
    pulse: number
    word: number
    seq: number
    last: number
    base: number
}
interface Room {
    config: ReturnType<typeof rates>
    load: number
    samples: number
    scene: Trial
    seats: Seat[]
    match?: Match
    next: number
    expires: number
}

export async function attachRooms(http: Server) {
    const runtime = await loadNodeRuntime()
    const rooms = new Map<string, Room>()
    const server = new WebSocketServer({ noServer: true, maxPayload: 512, perMessageDeflate: false })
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
    function lobby(room: Room) {
        const connected = room.seats.map((s) => s.socket?.readyState === WebSocket.OPEN)
        const message = JSON.stringify({ type: 'lobby', ...room.config, connected, started: !!room.match })
        for (const seat of room.seats) seat.socket?.send(message)
    }
    function publish(room: Room) {
        const match = room.match!
        const cache = new Map<number, ArrayBuffer>()
        for (const seat of room.seats) {
            const ws = seat.socket
            if (ws?.readyState !== WebSocket.OPEN) continue
            if (ws.bufferedAmount > 65536) {
                ws.terminate()
                continue
            }
            if (!cache.has(seat.base)) cache.set(seat.base, match.packet(seat.base))
            ws.send(cache.get(seat.base)!)
            seat.base = match.game.tick
        }
    }
    server.on('connection', (ws) => {
        let room: Room | undefined, seat: Seat | undefined
        const timeout = setTimeout(() => ws.terminate(), 5000)
        ws.on('error', () => ws.terminate())
        ws.on('close', () => {
            clearTimeout(timeout)
            if (!room || !seat || seat.socket !== ws) return
            seat.socket = undefined
            seat.pulse = 0
            seat.word = neutral
            seat.last = performance.now()
            if (room.seats.every((s) => !s.socket)) room.expires = seat.last + 60000
            lobby(room)
        })
        const reject = (error: string) => ws.send(JSON.stringify({ type: 'error', error }))
        ws.on('message', (raw, binary) => {
            if (binary) {
                if (
                    room?.match &&
                    seat?.socket === ws &&
                    Buffer.isBuffer(raw) &&
                    raw.length === 9 &&
                    raw[0] === 1
                ) {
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
                const current = room.match.game.tick
                if (
                    room.match.done ||
                    seq <= seat.seq ||
                    tick > current ||
                    current - tick > room.config.hz * 2 ||
                    !validCommand(word)
                )
                    return
                seat.pulse |= word & ((64 | 2) << 4)
                seat.seq = seq
                seat.word = word
                seat.last = performance.now()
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
                if (
                    msg.type !== 'start' ||
                    seat !== room.seats[0] ||
                    seat.socket !== ws ||
                    room.match ||
                    room.seats.length < 2 ||
                    room.seats.some((s) => s.socket?.readyState !== WebSocket.OPEN)
                )
                    return reject('Start nicht möglich')
                room.match = new Match(runtime, room.scene, room.seats.length, room.config.hz)
                room.next = performance.now() + 1000 / room.config.hz
                lobby(room)
                publish(room)
                return
            }
            const scene = msg.scene
            if (scene !== 'character' && scene !== 'racing') return ws.close(1008)
            let code = msg.code
            if (msg.type === 'create') {
                if (rooms.size >= 16) return reject('Alle Räume belegt')
                do {
                    code = randomBytes(3).toString('hex').toUpperCase()
                } while (rooms.has(code))
                let config
                try {
                    config = rates(msg.hz, msg.updates)
                } catch {
                    return reject('Ungültige Frequenz')
                }
                rooms.set(code, { config, load: 0, samples: 0, scene, seats: [], next: 0, expires: Infinity })
            } else if (msg.type !== 'join' && msg.type !== 'resume') return ws.close(1008)
            const target = rooms.get(code)
            if (!target || target.scene !== scene) return reject('Raum oder Strecke stimmt nicht')
            if (msg.type === 'resume') {
                seat = target.seats.find((s) => s.token === msg.token)
                if (!seat || seat.socket) {
                    seat = undefined
                    return reject('Platz nicht verfügbar')
                }
                // Discard inputs that never reached a simulation tick.
                seat.seq = target.match?.ack[target.seats.indexOf(seat)] ?? 0
            } else {
                if (target.match || target.seats.length >= 4)
                    return reject('Raum voll oder bereits gestartet')
                seat = { token: randomUUID(), pulse: 0, word: neutral, seq: 0, last: 0, base: 0 }
                target.seats.push(seat)
            }
            clearTimeout(timeout)
            room = target
            room.expires = Infinity
            seat.socket = ws
            seat.base = 0
            ws.send(
                JSON.stringify({ type: 'seat', code, token: seat.token, index: room.seats.indexOf(seat) })
            )
            lobby(room)
            if (room.match) {
                ws.send(room.match.packet(0))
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
                rooms.delete(code)
                continue
            }
            if (!match) {
                // Reserve disconnected seats briefly in the lobby; never renumber a running match.
                if (room.seats.some((s) => !s.socket && now - s.last > 15000)) {
                    room.seats = room.seats.filter((s) => s.socket || now - s.last <= 15000)
                    if (!room.seats.length) {
                        rooms.delete(code)
                        continue
                    }
                    room.seats.forEach((s, index) =>
                        s.socket?.send(JSON.stringify({ type: 'seat', code, token: s.token, index }))
                    )
                    lobby(room)
                }
                continue
            }
            if (match.done) continue
            if (now - room.next > 250) room.next = now - 250
            while (now >= room.next && !match.done) {
                const begin = performance.now()
                room.next += 1000 / room.config.hz
                match.advance(
                    Uint16Array.from(room.seats, (s) => (now - s.last > 500 ? neutral : s.word | s.pulse)),
                    Uint32Array.from(room.seats, (s) => s.seq)
                )
                for (const s of room.seats) s.pulse = 0
                if (match.done || match.game.tick % (room.config.hz / room.config.updates) === 0)
                    publish(room)
                // Wall time spent in this room relative to the available tick budget.
                const usage = ((performance.now() - begin) * room.config.hz) / 10
                room.load += (usage - room.load) / Math.min(++room.samples, room.config.hz)
            }
        }
    }, 8)
    http.once('close', () => {
        clearInterval(timer)
        for (const ws of server.clients) ws.terminate()
        server.close()
        for (const room of rooms.values()) room.match?.game.dispose()
        rooms.clear()
    })
}
