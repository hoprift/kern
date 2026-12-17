import { cue } from '../../packages/engine-runtime/src/cues.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { WebSocket } from 'ws'
import { attachRooms } from './rooms.ts'
import { loadNodeRuntime } from '../../tools/node-runtime.ts'
import { rates, Match, Replica, neutral, pack, command } from '../../packages/engine-runtime/src/network.ts'

test('room rates validate independent simulation and snapshot choices', () => {
    assert.deepEqual(rates(), { hz: 60, updates: 20 })
    for (const hz of [60, 120])
        for (const updates of [10, 20, 30, 60]) assert.deepEqual(rates(hz, updates), { hz, updates })
    for (const invalid of [0, null, '120', 75, Infinity]) {
        assert.throws(() => rates(invalid))
        assert.throws(() => rates(60, invalid))
    }
})
test('audio cues fire once per transition at both rates', () => {
    for (const hz of [60, 120]) {
        const a = { phase: 'countdown', countdown: hz + 1, elapsed: 0, goals: 0 }
        const b = { ...a, countdown: hz }
        const c = { ...b, phase: 'running', countdown: 0 }
        const d = { ...c, goals: 1, elapsed: 4 }
        assert.equal(cue(a, b, hz), 'countdown')
        assert.equal(cue(b, c, hz), 'start')
        assert.equal(cue(c, d, hz), 'gate')
        assert.equal(cue(d, d, hz), undefined)
        assert.equal(cue(d, { ...d, phase: 'won' }, hz), 'victory')
    }
})
const runtime = await loadNodeRuntime()
const move = { x: 0, y: 1, actions: 0 },
    idle = { ...move, y: 0 }
for (const scene of ['character', 'racing']) {
    test(scene + ' finish times stay within one 60 Hz tick across rates', () => {
        const times = [60, 120].map((hz) => {
            const match = new Match(runtime, scene, 4, hz)
            const words = new Uint16Array(4).fill(pack(move))
            const seq = new Uint32Array(4)
            while (!match.done) match.advance(words, seq)
            const rows = match.game.standings
            match.game.dispose()
            assert.ok(rows.every((row) => row.phase === 'won' && row.goals === 4))
            return rows.map((row) => row.elapsed / hz)
        })
        assert.ok(times[0].every((time, i) => Math.abs(time - times[1][i]) <= 1 / 60))
    })
    for (const hz of [60, 120])
        test(scene + ' ' + hz + ' Hz: time, jitter, reconnect and timeout', () => {
            const match = new Match(runtime, scene, 4, hz)
            const client = new Replica(runtime, scene, 4, 0, hz)
            const words = new Uint16Array(4).fill(neutral),
                seq = new Uint32Array(4)
            let now = 0
            client.receive(match.packet(0), 0)
            const publish = (delay = 50) => {
                const base = match.game.tick
                for (let i = 0; i < hz / 20; i++) match.advance(words, seq)
                client.receive(match.packet(base), (now += delay))
                assert.equal(client.confirmed.hash, match.game.hash)
            }
            for (let i = 0; i < 20; i++) publish()
            assert.equal(client.confirmed.round.countdown, hz)
            assert.equal(client.bufferMs, 50)
            for (let i = 0; i < 20; i++) publish(i % 2 ? 15 : 85)
            assert.equal(match.game.tick, 2 * hz)
            assert.equal(client.confirmed.round.countdown, 0)
            const peak = client.bufferMs
            assert.ok(peak > 50 && peak <= 200)
            words[1] = pack(move)
            for (let i = 0; i < 20; i++) publish()
            assert.ok(client.bufferMs < peak)
            assert.equal(client.confirmed.round.elapsed, hz)
            assert.ok(Math.abs(match.positions[9] - (scene === 'character' ? 4 : 0)) > 0.5)
            for (let i = 0; i < 580; i++) publish()
            assert.equal(match.game.tick, 32 * hz)
            assert.ok(client.done)
            const restored = new Replica(runtime, scene, 4, 1, hz)
            restored.receive(match.packet(0), now)
            assert.deepEqual(restored.confirmed.standings, match.game.standings)
            restored.dispose()
            client.dispose()
            match.game.dispose()
        })
    test(scene + ' prediction, server correction, interpolation and full recovery', () => {
        const match = new Match(runtime, scene, 4)
        const client = new Replica(runtime, scene, 4, 1)
        const seq = new Uint32Array(4)
        const words = new Uint16Array(4).fill(neutral)
        const advance = (n) => {
            for (let i = 0; i < n; i++) match.advance(words, seq)
        }
        advance(125)
        client.receive(match.packet(0), 0)
        const z = match.positions[9]
        let sent
        client.sample(move, 0, (data) => (sent = data))
        assert.equal(new DataView(sent).getUint32(4, true), 125)
        assert.notEqual(client.sample(move, 80, () => {})[9], z)
        assert.equal(match.positions[9], z)
        // Ignore the speculative command. New authoritative commands move only P1.
        words[0] = pack(move)
        advance(9)
        seq[1] = 2
        client.receive(match.packet(125), 150)
        const start = client.sample(idle, 150, () => {})[2]
        const middle = client.sample(idle, 225, () => {})[2]
        const end = client.sample(idle, 300, () => {})
        assert.equal(end[9], z)
        assert.notEqual(start, end[2])
        assert.ok(Math.abs((start + end[2]) / 2 - middle) < 1e-5)
        assert.equal(client.confirmed.hash, match.game.hash)
        assert.throws(() => client.receive(match.packet(125), 300))
        const base = match.game.tick
        advance(2000)
        assert.equal(match.game.tick, 1920)
        client.receive(match.packet(base), 32000)
        assert.ok(client.done)
        assert.deepEqual(
            client.sample(move, 32000, () => assert.fail()),
            match.positions
        )
        const restored = new Replica(runtime, scene, 4, 1)
        restored.receive(match.packet(0), 32000)
        assert.equal(restored.confirmed.hash, match.game.hash)
        assert.deepEqual(restored.confirmed.standings, match.game.standings)
        restored.dispose()
        client.dispose()
        match.game.dispose()
    })
}
test(
    'real sockets: four slots, host start, invalid commands and private resume',
    { timeout: 12000 },
    async (t) => {
        const http = createServer()
        await attachRooms(http)
        http.listen(0, '127.0.0.1')
        await once(http, 'listening')
        const host = '127.0.0.1:' + http.address().port
        const sockets = []
        t.after(() => {
            for (const socket of sockets) socket.terminate()
            http.close()
        })
        async function connect() {
            const ws = new WebSocket('ws://' + host + '/kern-room', { origin: 'http://' + host })
            sockets.push(ws)
            await once(ws, 'open')
            const inbox = []
            const signal = new EventTarget()
            ws.on('message', (data, binary) => {
                inbox.push(binary ? { type: 'state', data } : JSON.parse(data))
                signal.dispatchEvent(new Event('data'))
            })
            return {
                send: (msg) =>
                    ws.send(
                        typeof msg.type === 'string'
                            ? JSON.stringify({ scene: 'character', round: 1, ...msg })
                            : msg
                    ),
                close: () => ws.close(),
                async read(type) {
                    while (!inbox.some((m) => m.type === type)) await once(signal, 'data')
                    return inbox.splice(
                        inbox.findIndex((m) => m.type === type),
                        1
                    )[0]
                },
            }
        }
        const rpc = async (action, fields = {}, expected = undefined) => {
            const client = await connect()
            client.send({ type: 'profiles', action, ...fields })
            return client.read(expected)
        }
        const { profile, token: session } = (
            await rpc('register', { name: 'Ada', password: crypto.randomUUID() })
        ).data
        for (const action of ['history', 'film', 'erase'])
            assert.match((await rpc(action, { id: profile.id }, 'error')).error, /Anmeldung/)
        assert.deepEqual((await rpc('history', { id: profile.id, session })).data.rows, [])
        const secured = await connect()
        for (const type of ['create', 'quick']) {
            secured.send({ type, profile: profile.id })
            assert.match((await secured.read('error')).error, /Anmeldung/)
        }
        secured.send({ type: 'create', profile: profile.id, session })
        const loginSeat = await secured.read('seat')
        secured.send({ type: 'closeRoom' })
        await secured.read('closed')
        assert.ok(loginSeat.token)
        await rpc('logout', { session })
        await rpc('history', { id: profile.id, session }, 'error')
        const privateRoom = await connect()
        privateRoom.send({ type: 'create' })
        const hidden = await privateRoom.read('seat')
        const quick = async (settings = {}) => {
            const client = await connect()
            client.send({ type: 'quick', ...settings })
            return { ...client, ...(await client.read('seat')) }
        }
        const first = await quick(),
            second = await quick()
        assert.notEqual(hidden.code, first.code)
        assert.equal(second.code, first.code)
        assert.equal(second.index, 1)
        for (const settings of [{ hz: 120 }, { updates: 30 }, { scene: 'racing' }])
            assert.notEqual((await quick(settings)).code, first.code)
        const status = await connect()
        status.send({ type: 'profiles', action: 'status' })
        assert.deepEqual((await status.read(undefined)).data, { rooms: 5, players: 6, watchers: 0, open: 4 })
        second.send({ type: 'closeRoom' })
        await second.read('error')
        first.send({ type: 'closeRoom' })
        await second.read('closed')
        const late = await connect()
        late.send({ type: 'join', code: first.code })
        await late.read('error')
        const hostClient = await connect()
        hostClient.send({ type: 'create', hz: 61 })
        await hostClient.read('error')
        hostClient.send({ type: 'create', hz: 120, updates: 30 })
        const config = await hostClient.read('lobby')
        assert.equal(config.hz, 120)
        assert.equal(config.updates, 30)
        const { code } = await hostClient.read('seat')
        hostClient.send({ type: 'start' })
        await hostClient.read('error')
        const players = [hostClient]
        let guest, token
        for (let i = 1; i < 4; i++) {
            guest = await connect()
            guest.send({ type: 'join', code })
            const seat = await guest.read('seat')
            assert.equal(seat.index, i)
            players.push(guest)
            token = seat.token
        }
        const extra = await connect()
        for (const msg of [
            { type: 'join', code },
            { type: 'resume', code, token },
            { type: 'resume', code, token: 'wrong' },
        ]) {
            extra.send(msg)
            await extra.read('error')
        }
        guest.send({ type: 'ready', ready: true })
        await guest.read('error')
        for (const client of players) client.send({ type: 'loaded' })
        hostClient.send({ type: 'start' })
        await hostClient.read('error')
        for (const client of players) client.send({ type: 'ready', ready: true })
        let roster
        do {
            roster = await hostClient.read('lobby')
        } while (!roster.ready.every(Boolean))
        guest.send({ type: 'start' })
        await guest.read('error')
        hostClient.send({ type: 'start' })
        await guest.read('state')
        guest.send(command(2, 0, pack(move)))
        guest.send(command(1, 0, neutral))
        guest.send(command(3, 9999, neutral))
        guest.send(command(4, 0, pack({ ...move, actions: 128 })))
        let state
        do {
            state = (await guest.read('state')).data
        } while (state.readUInt32LE(0) < 9)
        assert.equal(state.readUInt32LE(0) - state.readUInt32LE(4), 4)
        assert.equal(state.readUInt32LE(28), 2)
        assert.equal(state.readUInt16LE(state.length - 2), pack(move))
        guest.send({type:'resync',base:1})
        let repair
        do {
            repair = (await guest.read('state')).data
        } while (repair.readUInt32LE(4)!==1)
        assert.ok(repair.readUInt32LE(0)>=state.readUInt32LE(0))
        guest.close()
        let lobby
        do {
            lobby = await hostClient.read('lobby')
        } while (lobby.connected[3] !== false)
        assert.ok(!JSON.stringify(lobby).includes(token))
        extra.send({ type: 'resume', code, token, compact:1 })
        assert.equal((await extra.read('seat')).index, 3)
        const packet = (await extra.read('state')).data
        assert.equal(packet.readUInt32LE(4), 0x80000000)
        const resumed = new Replica(runtime,'character',4,3,roster.hz)
        try {
            resumed.receive(packet.buffer.slice(packet.byteOffset,packet.byteOffset+packet.length),0)
            assert.equal(resumed.confirmed.tick,packet.readUInt32LE(0))
        } finally {resumed.dispose()}
        assert.ok(packet.readUInt32LE(0) >= 9)
    }
)
