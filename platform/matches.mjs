import assert from 'node:assert/strict'
import { WebSocket } from 'ws'
import { account, call, origin } from './test-account.mjs'
import { once } from 'node:events'
import * as road from '../../racing/route.js'
import { loadCourse, brakeSpeed } from '../../racing/driving.js'
const pilots = await Promise.all(['One', 'Two'].map(account))
async function login(game, user) {
    const { url, ticket } = await (await call('/api/games/' + game + '/launch', user.token, {})).json()
    assert.equal((await fetch(url)).status, 401)
    const start = () =>
        fetch(url + '/hoprift/start', {
            method: 'POST',
            headers: { origin },
            body: new URLSearchParams({ ticket }),
            redirect: 'manual',
        })
    const res = await start()
    assert.equal(res.status, 303)
    assert.equal((await start()).status, 401)
    const headers = { cookie: res.headers.get('set-cookie').split(';')[0], origin: url, 'x-kern': '45' }
    const protocol =
        game === 'apex'
            ? await (await fetch(url + '/party-ticket', { method: 'POST', headers })).text()
            : undefined
    return new WebSocket(url.replace('http:', 'ws:') + '/party-ws', protocol, { headers })
}
async function results(game) {
    const scores = []
    for (const user of pilots) {
        const data = await (await call('/api/games/' + game, user.token)).json()
        assert.equal(data.stats.played, 1)
        scores.push([data.stats.best, data.stats.wins])
        console.log(game, data.stats)
    }
    // Other suites may run on the same database, so look for both players by name and score.
    const board = await (await call('/api/games/' + game + '/leaderboard', pilots[0].token)).json()
    for (const [i, user] of pilots.entries())
        assert.ok(
            board.some((row) => row.name === user.me.name && row.score === scores[i][0]),
            'leaderboard'
        )
    assert.deepEqual(
        scores.sort((a, b) => b[0] - a[0]),
        game === 'apex'
            ? [
                  [10, 1],
                  [8, 0],
              ]
            : [
                  [2, 1],
                  [0, 0],
              ]
    )
}
loadCourse(road.courses.find((c) => c.id === 'alpine'))
const clients = [],
    invites = new Map()
const send = (c, m) => {
    if (c.ws.readyState === 1) c.ws.send(JSON.stringify(m))
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function wait(check, ms = 12000) {
    const until = Date.now() + ms
    while (!check()) {
        if (Date.now() > until)
            throw Error(
                'Timeout ' +
                    check +
                    ' ' +
                    clients.map((c) => [c.room?.phase, c.frame?.tick, c.frame?.self.distance, c.error])
            )
        await sleep(20)
    }
}
async function connect(name, code) {
    const ws = await login('apex', pilots[clients.length])
    const c = { ws, seq: 0, frames: 0, lost: 0 }
    clients.push(c)
    ws.on('message', (bytes) => {
        const m = JSON.parse(bytes)
        if (m.type === 'error') c.error = m.message
        if (m.type === 'welcome') invites.set(m.code, m.invite)
        if (m.type === 'welcome') Object.assign(c, { id: m.id, code: m.code })
        if (m.type === 'room') {
            c.room = m
            if (m.phase === 'loading' && !c.loaded) {
                c.loaded = true
                send(c, { type: 'ready', race: m.race })
            }
        }
        if (m.type === 'go') c.go = m
        if (m.type !== 'frame') return
        assert.ok(!c.frame || m.tick > c.frame.tick)
        c.frame = m
        c.frames++
        const { distance: d, x, v, lateral, finish } = m.self
        if (finish || !c.auto) return
        const target = road.forked(d) ? (x > 0 ? 4.75 : -4.75) : road.dirt(d) ? (x < -1.6 ? -4.5 : 2.6) : 0
        const error = road.drivingTurn(d + v * 0.18, x) * v * v * 0.285 + (x - target) * 2.7 + lateral * 0.35
        const brake = +(v > brakeSpeed(d + 9, x))
        const msg = {
            type: 'input',
            race: m.race,
            seq: ++c.seq,
            axis: Math.abs(error) > 1 ? -Math.sign(error) : 0,
            gas: 1 - brake,
            brake,
            hand: false,
            nitro: m.tick > 200 && m.tick < 280,
            fire: m.field.find((f) => f.id === c.id).kind == null ? 0 : 1,
        }
        if (c.lag && c.seq % 7 === 0) {
            c.lost++
            return
        }
        setTimeout(() => send(c, msg), c.lag ? 65 + (c.seq % 4) * 8 : 0)
    })
    await once(ws, 'open')
    send(c, {
        type: code ? 'join' : 'create',
        track: 'alpine',
        laps: 1,
        action: true,
        car: { type: 'coupe' },
        name,
        code,
        invite: invites.get(code),
    })
    await wait(() => c.room || c.error)
    return c
}
if (process.argv[2] !== 'riptide')
    try {
        const a = await connect('Ada'),
            b = await connect('Ben', a.code)
        for (const p of clients) send(p, { type: 'lobbyReady', race: 0, ready: true })
        await wait(() => a.room.players.every((p) => p.lobbyReady))
        send(a, { type: 'start' })
        await wait(() => clients.every((p) => p.go), 30000)
        console.log('Racing started')
        a.auto = b.auto = true
        await wait(() => a.room.phase === 'lobby' && b.room.phase === 'lobby', 180000)
        await sleep(600)
        await results('apex')
    } finally {
        clients.forEach((c) => c.ws.terminate())
    }
import maps from '../../shooter/backend/maps.json' with { type: 'json' }
function pathTo(start, goal) {
    const boxes = maps.frostwerk.boxes
    const free = (x, z) => {
        if (Math.abs(x) > 15.5 || Math.abs(z) > 20.5) return false
        for (let i = 0; i < boxes.length; i += 6)
            if (
                boxes[i + 1] < 1.8 &&
                boxes[i + 4] > 0.36 &&
                x > boxes[i] - 0.43 &&
                x < boxes[i + 3] + 0.43 &&
                z > boxes[i + 2] - 0.43 &&
                z < boxes[i + 5] + 0.43
            )
                return false
        return true
    }
    const queue = [[0, start, []]],
        seen = new Set()
    for (const [x, z, path] of queue) {
        if (x === 0 && z === goal) return path
        for (const [a, b] of [
            [x, z + 0.5],
            [x, z - 0.5],
            [x - 0.5, z],
            [x + 0.5, z],
        ]) {
            const id = a + ',' + b
            if (seen.has(id) || !free(a, b)) continue
            seen.add(id)
            queue.push([a, b, [...path, [a, b]]])
        }
    }
    throw Error('No path')
}
const duel = []
async function join(index, code) {
    const ws = await login('riptide', pilots[index])
    const c = { ws }
    duel.push(c)
    ws.on('message', (raw) => {
        const m = JSON.parse(raw)
        c[m.type] = m
    })
    await once(ws, 'open')
    send(c, { type: code ? 'join' : 'create', name: 'Test' + index, code })
    await wait(() => c.state)
    return c
}
if (process.argv[2] !== 'apex')
    try {
        const a = await join(0),
            b = await join(1, a.state.code)
        send(a, { type: 'plan', goal: 2 })
        await wait(() => b.state.goal === 2)
        for (const c of duel) send(c, { type: 'ready', ready: true })
        await wait(() => a.state.players.every((p) => p.ready))
        send(a, { type: 'start' })
        for (const round of [1, 2]) {
            await wait(() => a.state.phase === 'live' && a.state.round === round)
            const sign = round === 1 ? 1 : -1
            let x = 0,
                z = -17 * sign
            const path = pathTo(z, 13 * sign)
            for (let seq = 1; path.length; seq++) {
                if (seq > 600) throw Error('Stuck ' + [x, z, path[0]])
                const yaw = Math.atan2(x - path[0][0], z - path[0][1])
                send(b, {
                    type: 'pose',
                    round,
                    seq,
                    index: 1,
                    x,
                    y: 0,
                    z,
                    yaw,
                    pitch: 0,
                    inputs: [[0.035, yaw, 0, 0, -1, 0, 0, 0, 0]],
                })
                await sleep(36)
                await wait(() => b.ack?.seq === seq && b.ack.round === round)
                x = b.ack.motion[0]
                z = b.ack.motion[2]
                while (path.length && Math.hypot(path[0][0] - x, path[0][1] - z) < 0.21) path.shift()
            }
            const yaw = Math.atan2(-x, 17 * sign - z)
            send(a, {
                type: 'pose',
                round,
                seq: 1,
                index: 1,
                x: 0,
                y: 0,
                z: 17 * sign,
                yaw,
                pitch: -0.03,
                inputs: [],
            })
            await sleep(350)
            for (let sequence = 1; sequence <= 18 && a.state.phase === 'live'; sequence++) {
                send(a, {
                    type: 'shot',
                    round,
                    index: 1,
                    sequence,
                    direction: [
                        -Math.sin(yaw) * Math.cos(0.03),
                        -Math.sin(0.03),
                        -Math.cos(yaw) * Math.cos(0.03),
                    ],
                })
                await sleep(180)
            }
            console.log('Round', round, a.state.phase, a.hit?.damage)
            assert.notEqual(a.state.phase, 'live')
        }
        await sleep(600)
        await results('riptide')
    } finally {
        duel.forEach((c) => c.ws.terminate())
    }
