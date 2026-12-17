// Real sockets against a temporary standalone server, two complete rounds per room.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { localServer } from './server.mjs'
import { command, pack, Replica } from '../../packages/engine-runtime/src/network.ts'
import { loadNodeRuntime } from '../../tools/node-runtime.ts'
const server = await localServer(0)
const runtime = await loadNodeRuntime()
const origin = 'http://127.0.0.1:' + server.address().port
const clients = new Set()
const codes = new Set()
const forward = pack({ x: 0, y: 1, actions: 0 })
let failure
async function wait(condition, context) {
    const until = performance.now() + 22000
    while (!condition()) {
        if (failure) throw failure
        if (performance.now() > until) throw Error('Timeout ' + context)
        await delay(15)
    }
}
async function connect(scene, hz, request) {
    const socket = new WebSocket(origin.replace('http:', 'ws:') + '/kern-room', { origin })
    const c = {
        socket,
        observing: request.type === 'watch',
        seat: request.type === 'watch' ? { index: 0 } : undefined,
        seq: 0,
        tick: 0,
        send(type, fields = {}) {
            socket.send(JSON.stringify({ type, scene, compact:1, round: c.lobby?.round, ...fields }))
        },
    }
    clients.add(c)
    socket.on('error', (err) => {
        failure = err
    })
    socket.on('message', (data, binary) => {
        try {
            if (binary) {
                const packet = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
                c.replica.receive(packet, performance.now())
                c.tick = c.replica.confirmed.tick
                c.seq = Math.max(c.seq, data.readUInt32LE(16 + c.seat.index * 4))
                return
            }
            const msg = JSON.parse(data)
            if (msg.type === 'error') throw Error(msg.error)
            if (msg.type === 'seat') c.seat = msg
            if (msg.type !== 'lobby') return
            assert.equal(msg.hz, hz)
            c.lobby = msg
            if (!msg.started && c.replica) {
                c.replica.dispose()
                c.replica = undefined
                c.tick = c.seq = 0
            }
            if (msg.started && !c.replica)
                c.replica = new Replica(runtime, scene, msg.connected.length, c.seat.index, hz)
        } catch (err) {
            failure = err
        }
    })
    await once(socket, 'open')
    c.send(request.type, request)
    await wait(() => c.seat && c.lobby, 'join')
    return c
}
const inputs = setInterval(() => {
    for (const c of clients)
        if (!c.observing && c.replica && !c.replica.done && c.socket.readyState === 1)
            c.socket.send(command(++c.seq, c.tick, forward))
}, 80)
async function checkGrace() {
    const owner = await connect('character', 60, { type: 'create' })
    const guest = await connect('character', 60, { type: 'join', code: owner.seat.code })
    const start = performance.now()
    owner.socket.close()
    await wait(() => guest.lobby.connected[0] === false, 'disconnected host')
    assert.equal(guest.lobby.host, 0)
    await wait(() => guest.lobby.connected.length === 1 && guest.seat.index === 0, 'expired host')
    assert.equal(guest.lobby.host, 0)
    assert.ok(performance.now() - start >= 15000)
    console.log('Lobby host transferred after grace period')
}
async function profileRequest(action, fields) {
    const ws = new WebSocket(origin.replace('http:', 'ws:') + '/kern-room', { origin })
    await once(ws, 'open')
    ws.send(JSON.stringify({ type: 'profiles', action, ...fields }))
    const [raw] = await once(ws, 'message')
    const msg = JSON.parse(raw)
    assert.ok(!msg.error, msg.error)
    return msg.data
}
async function run(scene, hz) {
    const profile = await profileRequest('create', { name: scene + ' ' + hz })
    const host = await connect(scene, hz, { type: 'create', hz })
    const code = host.seat.code
    assert.ok(!codes.has(code))
    codes.add(code)
    const group = [host]
    for (let i = 1; i < 4; i++)
        group.push(
            await connect(scene, hz, { type: 'join', code, profile: i === 1 ? profile.id : undefined })
        )
    let viewer
    const ticks = []
    for (const round of [1, 2]) {
        await wait(
            () =>
                group.every(
                    (c) =>
                        c.lobby.round === round &&
                        !c.lobby.started &&
                        c.lobby.connected.length === group.length
                ),
            'lobby'
        )
        for (const c of group) {
            c.send('loaded')
            c.send('ready', { ready: true })
        }
        const lead = group[0]
        await wait(() => lead.lobby.ready.every(Boolean), 'ready')
        assert.equal(lead.lobby.host, 0)
        lead.send('start')
        await wait(() => group.every((c) => c.tick >= hz * 2.5), 'countdown')
        viewer ??= await connect(scene, hz, { type: 'watch', code })
        const old = group[round === 1 ? 0 : 1]
        const index = old.seat.index
        old.socket.close()
        await once(old.socket, 'close')
        await delay(250)
        const back = await connect(scene, hz, { type: 'resume', code, token: old.seat.token })
        group[index] = back
        await wait(() => back.tick > old.tick, 'catch-up')
        assert.equal(back.seat.index, index)
        assert.equal(back.lobby.host, 0)
        await wait(() => group.every((c) => c.lobby.done && c.replica?.done), 'finish')
        for (const c of group) {
            assert.equal(c.replica.confirmed.hash, back.replica.confirmed.hash)
            assert.ok(c.replica.confirmed.standings.every((r) => r.phase === 'won'))
        }
        await wait(() => viewer.replica?.done, 'spectator finish')
        assert.equal(viewer.replica.confirmed.hash, back.replica.confirmed.hash)
        ticks.push(back.tick)
        if (round === 1) {
            group.shift().socket.close(4000)
            await wait(() => group[0].lobby.host === 1, 'transfer')
            group[0].send('rematch')
        }
    }
    const history = await profileRequest('history', { id: profile.id })
    assert.deepEqual(
        history.rows.map((row) => row.round),
        [2, 1]
    )
    assert.equal(history.summary[0].rounds, 2)
    assert.equal(history.summary[0].points, 800)
    console.log({ scene, hz, ticks, scored: history.rows.length })
}
try {
    for (const page of ['sprint', 'parcours']) {
        const res = await fetch(origin + '/' + page + '.html?net')
        assert.equal(res.status, 200)
        assert.match(await res.text(), /Lokaler Server/)
    }
    const model = await fetch(origin + '/assets/mannequin.glb')
    assert.equal(model.headers.get('content-type'), 'model/gltf-binary')
    assert.equal((await fetch(origin + '/rooms.ts')).status, 404)
    await Promise.all([
        checkGrace(),
        ...['racing', 'character'].flatMap((scene) => [60, 120].map((hz) => run(scene, hz))),
    ])
    if (failure) throw failure
    assert.equal(codes.size, 4)
} finally {
    clearInterval(inputs)
    for (const c of clients) {
        c.socket.terminate()
        c.replica?.dispose()
    }
    server.close()
}
