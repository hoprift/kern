import { Playback } from '../../packages/engine-runtime/src/archive.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { DatabaseSync } from 'node:sqlite'
import { WebSocket } from 'ws'
import { SQLiteRooms, credential } from './room-store.ts'
import { Match, pack, command } from '../../packages/engine-runtime/src/network.ts'
import { loadNodeRuntime } from '../../tools/node-runtime.ts'
const runtime = await loadNodeRuntime()
test('accounts persist only derived credentials, reject collisions and expire sessions', async (t) => {
    let store
    t.after(() => store?.close())
    const file = temporary(t)
    store = new SQLiteRooms(file)
    const password = crypto.randomUUID()
    const auth = (register, name = 'Ada', secret = password) =>
        store.profiles.accounts.signIn(
            register,
            name,
            secret,
            (n) => store.profiles.create(n),
            () => true
        )
    store.profiles.create('Shared')
    await assert.rejects(auth(true, 'shared'), /vergeben/)
    await assert.rejects(auth(true, 'Ada', 'short'), /Passwort/)
    const { profile, token } = await auth(true)
    assert.equal(store.profiles.list().length, 1)
    assert.equal(store.profiles.list(token).length, 2)
    store.close()
    store = new SQLiteRooms(file)
    const accounts = store.profiles.accounts
    assert.ok(accounts.allows(profile.id, token))
    await assert.rejects(auth(true, 'ADA'), /vergeben/)
    await assert.rejects(auth(false, 'ada', crypto.randomUUID()), /fehlgeschlagen/)
    const again = await auth(false, 'ada')
    assert.notEqual(again.token, token)
    assert.equal(again.profile.id, profile.id)
    accounts.logout(token)
    assert.ok(!accounts.allows(profile.id, token))
    assert.ok(accounts.allows(profile.id, again.token))
    const db = new DatabaseSync(file)
    try {
        const row = db.prepare('SELECT * FROM accounts').get()
        assert.equal(row.salt.length, 16)
        assert.equal(row.verifier.length, 32)
        assert.notEqual(db.prepare('SELECT digest FROM sessions').get().digest, again.token)
        db.exec('UPDATE sessions SET expires=0')
        assert.ok(!accounts.allows(profile.id, again.token))
    } finally {
        db.close()
    }
})

const forward = pack({ x: 0, y: 1, actions: 0 })

function temporary(t) {
    const dir = mkdtempSync(join(tmpdir(), 'kern-recovery-'))
    t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }))
    return join(dir, 'test.sqlite')
}
test('SQLite: expiry, corrupt checkpoint fallback, seat revocation and no plaintext keys', (t) => {
    const path = temporary(t)
    const db = new SQLiteRooms(path)
    const meta = {
        code: 'ACED01',
        keys: [credential('private-seat'), credential('guest')],
        host: 1,
        config: { hz: 120, updates: 30 },
        round: 3,
        scene: 'character',
        expires: Date.now() + 60000,
    }
    db.save({ ...meta, code: 'ACED02', expires: Date.now() - 1 })
    db.save({ ...meta, code: 'ACED03' })
    const match = new Match(runtime, meta.scene, 2, 120)
    const hashes = []
    for (let i = 0; i < 5; i++) {
        match.advance(Uint16Array.of(forward, forward), Uint32Array.of(i, i))
        db.save({ ...meta, match })
        hashes.push(match.game.hash)
    }
    const sql = new DatabaseSync(path)
    const rows = sql.prepare('SELECT * FROM snapshots WHERE code=? ORDER BY id DESC').all(meta.code)
    assert.equal(rows.length, 3)
    assert.ok(!rows[0].meta.includes('private-seat'))
    sql.prepare("UPDATE snapshots SET packet=x'00' WHERE id=?").run(rows[0].id)
    const rooms = db.restore(runtime)
    assert.equal(rooms.length, 2)
    const restored = rooms.find((r) => r.code === meta.code)
    assert.equal(restored.host, 1)
    assert.equal(restored.round, 3)
    assert.equal(restored.match.game.hash, hashes[3])
    assert.deepEqual(restored.config, meta.config)
    assert.equal(sql.prepare("SELECT count(*) n FROM snapshots WHERE code='ACED02'").get().n, 0)
    restored.match.game.dispose()
    db.save({ ...meta, match, keys: ['', meta.keys[1]] })
    assert.equal(sql.prepare('SELECT count(*) n FROM snapshots WHERE code=?').get(meta.code).n, 1)
    sql.prepare("UPDATE snapshots SET checksum='bad' WHERE code=?").run(meta.code)
    assert.deepEqual(
        db.restore(runtime).map((r) => r.code),
        ['ACED03']
    )
    db.remove('ACED03')
    assert.equal(db.restore(runtime).length, 0)
    match.game.dispose()
    sql.close()
    db.close()
})

test('local history: names, cancelled rounds, atomic scoring, filters and pagination', (t) => {
    const path = temporary(t)
    const db = new SQLiteRooms(path)
    const p = db.profiles
    const alice = p.create('  Alice  ')
    const bob = p.create('Bob')
    assert.equal(alice.name, 'Alice')
    assert.throws(() => p.create('ALICE'))
    for (const invalid of ['', '  ', 'x'.repeat(25), 'A\nB', null]) assert.throws(() => p.create(invalid))
    assert.equal(p.list().length, 2)
    const meta = {
        code: 'AA1100',
        scene: 'racing',
        config: { hz: 60, updates: 20 },
        keys: [credential('a'), credential('b')],
        players: [alice.id, bob.id],
        gameId: 'first',
        host: 0,
        round: 1,
        expires: Date.now() + 10000,
    }
    const match = new Match(runtime, 'racing', 2)
    db.save({ ...meta, match })
    db.remove(meta.code)
    assert.equal(p.history(alice.id).rows.length, 0)
    const seq = new Uint32Array(2)
    const inputs = Uint16Array.of(forward, forward)
    while (!match.done) match.advance(inputs, seq)
    assert.throws(() => db.save({ ...meta, players: [alice.id, alice.id], match }))
    assert.equal(p.completed('first'), false)
    for (let i = 1; i <= 11; i++) {
        const save = { ...meta, match, gameId: 'game-' + i, round: i }
        db.save(save)
        db.save(save)
    }
    db.remove(meta.code)
    const history = p.history(alice.id)
    assert.equal(history.rows.length, 10)
    assert.equal(p.history(alice.id, '', 0, Date.now() + 1, 1).rows.length, 1)
    assert.equal(history.summary[0].rounds, 11)
    assert.equal(history.summary[0].wins, 11)
    assert.equal(history.summary[0].points, 4400)
    assert.ok(Math.abs(history.summary[0].seconds - (11 * match.game.standings[0].elapsed) / 60) < 1e-6)
    const ended = history.rows[0].ended
    assert.ok(p.history(bob.id, 'racing', ended, ended + 1).rows.length)
    assert.equal(
        p
            .history(bob.id, 'racing', 0, history.rows[9].ended)
            .rows.every((r) => r.ended < history.rows[9].ended),
        true
    )
    assert.equal(p.history(alice.id, 'character').rows.length, 0)
    assert.throws(() => p.history(alice.id, 'other'))
    assert.throws(() => p.history(alice.id, '', 10, 5))
    assert.throws(() => p.history('not-found'))
    match.game.dispose()
    db.close()
})

test('four rooms survive clean shutdown and process loss at both rates', { timeout: 50000 }, async (t) => {
    const database = temporary(t)
    const setup = new SQLiteRooms(database)
    const player = setup.profiles.create('Noa')
    setup.close()
    let processHandle, origin, failure
    const sessions = []
    const clients = new Set()
    const interval = setInterval(() => {
        for (const c of clients)
            if (c.socket.readyState === 1 && c.tick >= 0 && !c.lobby.done)
                c.socket.send(command(++c.seq, c.tick, forward))
    }, 60)
    async function stop(crash) {
        const child = processHandle
        if (!child || child.exitCode !== null || child.signalCode) return
        const exit = once(child, 'exit')
        if (crash) child.kill('SIGKILL')
        else child.send('shutdown')
        const [code] = await exit
        if (!crash) assert.equal(code, 0)
        processHandle = undefined
    }
    async function wait(fn, label) {
        const deadline = performance.now() + 14000
        while (!fn()) {
            if (failure) throw failure
            if (performance.now() > deadline) throw Error('Timeout ' + label)
            await delay(15)
        }
    }
    async function start() {
        const child = fork(new URL('./server.mjs', import.meta.url), ['0'], {
            windowsHide: true,
            env: { ...process.env, KERN_ROOM_DB: database },
        })
        processHandle = child
        const [message] = await Promise.race([once(child, 'message'), once(child, 'exit').then(() => [null])])
        assert.ok(message?.port)
        origin = 'http://127.0.0.1:' + message.port
    }
    async function connect(room, index) {
        const previous = room.players[index]
        const socket = new WebSocket(origin.replace('http:', 'ws:') + '/kern-room', { origin })
        const c = {
            socket,
            tick: -1,
            seq: 0,
            errors: [],
            send(type, extra = {}) {
                socket.send(JSON.stringify({ type, scene: room.scene, round: 1, ...extra }))
            },
        }
        clients.add(c)
        socket.on('error', () => {})
        socket.on('message', (bytes, binary) => {
            try {
                if (!binary) {
                    const msg = JSON.parse(bytes)
                    if (msg.type === 'error') c.errors.push(msg.error)
                    if (msg.type === 'seat') c.seat = msg
                    if (msg.type === 'lobby') c.lobby = msg
                    return
                }
                const tick = bytes.readUInt32LE(0),
                    base = bytes.readUInt32LE(4)
                assert.equal(base, Math.max(0, c.tick))
                if (c.tick < 0 && previous) assert.equal(tick, c.checkpoint)
                c.tick = tick
                c.seq = Math.max(c.seq, bytes.readUInt32LE(16 + 4 * index))
                c.hash = bytes.readBigUInt64LE(8).toString(16).padStart(16, '0')
                if (index === 0) {
                    const delta = bytes.subarray(80)
                    if (previous && base === 0) {
                        const overlap = Math.min(delta.length, room.history.length)
                        assert.deepEqual(delta.subarray(0, overlap), room.history.subarray(0, overlap))
                    }
                    room.history = Buffer.concat([room.history.subarray(0, base * 4), delta])
                }
            } catch (err) {
                failure = err
            }
        })
        await once(socket, 'open')
        if (previous) c.send('resume', { code: previous.seat.code, token: previous.seat.token })
        else if (!index) c.send('create', { hz: room.hz, profile: player.id })
        else c.send('join', { code: room.players[0].seat.code })
        await wait(() => c.seat && c.lobby, 'join')
        assert.equal(c.seat.index, index)
        assert.equal(c.lobby.host, 0)
        assert.equal(c.lobby.hz, room.hz)
        assert.equal(c.lobby.names[0], player.name)
        if (previous) {
            assert.equal(c.seat.code, previous.seat.code)
            assert.ok(c.lobby.paused)
            c.checkpoint = c.lobby.checkpoint
            assert.ok(c.checkpoint > 0)
        }
        room.players[index] = c
    }
    try {
        for (const scene of ['character', 'racing'])
            for (const hz of [60, 120]) sessions.push({ scene, hz, players: [], history: Buffer.alloc(0) })
        for (let cycle = 0; cycle < 3; cycle++) {
            await start()
            await Promise.all(
                sessions.map(async (room) => {
                    await connect(room, 0)
                    await connect(room, 1)
                    const [a, b] = room.players
                    if (cycle) {
                        if (cycle === 1) assert.ok(a.checkpoint >= room.before)
                        else assert.ok(Math.abs(a.checkpoint - room.before) <= room.hz * 1.3)
                        a.send('start')
                        await wait(() => a.errors.length, 'premature start')
                        await delay(150)
                        assert.equal(a.tick, -1)
                        assert.equal(b.tick, -1)
                    }
                    for (const player of room.players) {
                        player.send('loaded')
                        player.send('ready', { ready: true })
                    }
                    await wait(() => a.lobby.ready.length === 2 && a.lobby.ready.every(Boolean), 'ready')
                    a.send('start')
                    await wait(() => a.tick >= 0 && b.tick >= 0, 'resume')
                })
            )
            if (cycle < 2) {
                await wait(
                    () => sessions.every((r) => r.players[0].tick >= r.hz * (cycle === 0 ? 2.5 : 4)),
                    'play'
                )
                for (const r of sessions) r.before = r.players[0].tick
                await stop(cycle === 1)
            }
        }
        await wait(() => sessions.every((r) => r.players.every((c) => c.lobby.done)), 'finish')
        if (failure) throw failure
        for (const room of sessions) {
            const ref = new Match(runtime, room.scene, 2, room.hz)
            const seq = new Uint32Array(2)
            for (let i = 0; i < room.history.length; i += 4)
                ref.advance(
                    Uint16Array.of(room.history.readUInt16LE(i), room.history.readUInt16LE(i + 2)),
                    seq
                )
            assert.ok(ref.done && ref.game.standings.every((r) => r.phase === 'won'))
            for (const c of room.players) {
                assert.equal(c.tick, ref.game.tick)
                assert.equal(c.hash, ref.game.hash)
            }
            ref.game.dispose()
        }
        // Crash immediately after all four final broadcasts. The scores must already be durable.
        await stop(true)
        await start()
        await stop(false)
        const archive = new SQLiteRooms(database)
        const history = archive.profiles.history(player.id)
        assert.equal(history.rows.length, 4)
        assert.equal(new Set(history.rows.map((r) => r.id)).size, 4)
        assert.deepEqual(
            history.summary.map((r) => r.rounds),
            [2, 2]
        )
        assert.ok(history.summary.every((r) => r.points === 800))
        for (const row of history.rows) {
            const film = archive.profiles.film(player.id, row.id)
            const replay = new Playback(runtime, film)
            replay.seek(20)
            replay.seek(4)
            replay.seek(replay.length)
            assert.equal(replay.match.game.hash, film.hash)
            replay.dispose()
            archive.profiles.film(player.id, row.id, true)
            assert.throws(() => archive.profiles.film(player.id, row.id))
        }
        assert.equal(archive.profiles.history(player.id).rows.length, 4)
        archive.close()
    } finally {
        clearInterval(interval)
        for (const c of clients) c.socket.terminate()
        await stop(true)
    }
})
