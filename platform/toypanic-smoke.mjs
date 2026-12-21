import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { account, call, origin } from './test-account.mjs'

// Run only against the isolated local stack. Four temporary accounts play
// one private round through the same HTTP and WebSocket gateways as the SDK.
const game = 'http://127.0.0.1:5196'
const path = '/api/games/toypanic'
const users = []
let party
async function refresh(u) {
    u.token = (await (await call('/api/auth/token', u.cookie)).json()).token
}
async function request(u, route, options = {}, status = 200) {
    const res = await fetch(game + route, {
        ...options,
        redirect: 'manual',
        headers: { origin: game, cookie: u.gameCookie || '', ...options.headers },
    })
    assert.equal(res.status, status, route + ' status ' + res.status)
    return res
}
// Use ordinary movement and pickup inputs to run the three batteries to the train.
function play(u, state) {
    if (!u.joined || u.joined.kind === 'kid' || state.phase === 'end') return
    const toys = state.players.filter((p) => !p.bot && p.kind !== 'kid')
    const index = toys.findIndex((p) => p.id === u.joined.id)
    const p = toys[index]
    if (!p || p.heldBy) return
    const target = state.batteries[index]
    let { x, z } = target
    if (p.holding || target.heldBy || target.delivered) {
        if (index === 0 && p.x < 3.12) {
            x = 3.35
            z = 3.55
        } else {
            x = 3.28
            z = -3
        }
    } else if (index === 0 && p.z < 2.8) {
        x = -1
        z = 3
    } else if (index === 2 && p.z < 2.8) {
        x = 1
        z = 3
    }
    const d = Math.hypot(x - p.x, z - p.z)
    const use = !p.holding && Math.hypot(target.x - p.x, target.z - p.z) < 0.65
    u.send({
        type: 'input',
        sprint: true,
        x: d > 0.18 ? (x - p.x) / d : 0,
        z: d > 0.18 ? (z - p.z) / d : 0,
        use,
    })
}
async function connect(u) {
    await refresh(u)
    const entry = u.me.games.find((g) => g.id === 'toypanic')
    assert.equal(entry?.maxPlayers, 9)
    assert.equal(entry.playerMode, 'multiplayer')
    const { url, ticket } = await (await call(path + '/launch', u.token, {})).json()
    assert.equal(url, game)
    const options = { method: 'POST', headers: { origin }, body: new URLSearchParams({ ticket }) }
    const start = await request(u, '/hoprift/start', options, 303)
    u.gameCookie = start.headers.get('set-cookie').split(';')[0]
    await request(u, '/hoprift/start', options, 401)
    await request(u, '/hoprift/session', {}, 204)
    const html = await (await request(u, '/')).text()
    assert.ok(
        html.indexOf('globalThis.hopriftBoot') > 0 &&
            html.indexOf('globalThis.hopriftBoot') < html.indexOf('game.js')
    )
    const boot = html.match(/JSON\.parse\(("(?:[^"\\]|\\.)*")\)\)<\/script>/)
    assert.ok(!!boot)
    const [progress, nonce] = JSON.parse(JSON.parse(boot[1]))
    assert.equal(progress.revision, 0)
    const save = {
        method: 'PUT',
        headers: { 'content-type': 'application/json', 'x-hoprift-tab': nonce },
        body: JSON.stringify({ revision: 0, owner: progress.owner, state: { smoke: u.me.name } }),
    }
    await request(u, '/hoprift/progress', { ...save, headers: {} }, 403)
    await request(u, '/hoprift/progress', save)
    await request(u, '/hoprift/progress', save, 409)
    const cloud = await (await call(path, u.token)).json()
    assert.equal(cloud.state.smoke, u.me.name)
    const protocol = await (
        await request(u, '/party-ticket', { method: 'POST', headers: { 'x-kern': '45' } })
    ).text()
    u.ws = new WebSocket('ws://127.0.0.1:5196/party-ws', protocol, {
        origin: game,
        headers: { cookie: u.gameCookie },
        handshakeTimeout: 8000,
    })
    u.send = (msg) => u.ws.send(JSON.stringify(msg))
    u.ws.on('message', (raw) => {
        const msg = JSON.parse(raw)
        if (msg.type) u[msg.type] = msg
        if (msg.phase) play(u, msg)
        if (msg.phase === 'end') u.final = msg
    })
    await once(u.ws, 'open')
}
async function until(predicate, seconds = 10) {
    const deadline = Date.now() + seconds * 1000
    while (!predicate()) {
        assert.ok(!users.some((u) => u.error || u.ws?.readyState === WebSocket.CLOSED), 'private room closed')
        if (Date.now() > deadline) throw Error('timeout ' + predicate.toString())
        await sleep(100)
    }
}
async function state(u) {
    return (await (await call('/api/party', u.token)).json()).party
}
const cmd = (u, action, value, launch, status = 200) =>
    call('/api/party', u.token, { party, action, value, launch }, status)
try {
    await request({}, '/', {}, 401)
    for (const name of ['Bear', 'Car', 'Robot', 'Bunny']) {
        users.push(await account('Toy' + name))
        console.log('Testkonto', users.length, 'bereit')
    }
    await Promise.all(users.map(connect))
    console.log('Einmaltickets, Session, Boot, Cloud, Versionskonflikt und WebSockets OK')
    const [host, ...guests] = users
    await cmd(host, 'create')
    party = (await state(host)).id
    await cmd(host, 'game', 'toypanic')
    for (const user of guests) await cmd(user, 'join')
    await cmd(host, 'start', 'toypanic')
    const { launch, proximityVoice } = await state(host)
    assert.equal(proximityVoice, true)
    const join = { type: 'join', mode: 'party', social: true, size: 4 }
    host.send({ ...join, name: host.me.name, kind: 'teddy' })
    await until(() => host.welcome)
    const { code, invite } = host.welcome
    await cmd(host, 'room', code, launch, 400)
    await cmd(host, 'room', code + ':' + invite, launch)
    for (const [i, user] of guests.entries()) {
        const [room, secret] = (await state(user)).room.split(':')
        assert.ok(room === code && secret === invite)
        user.send({ ...join, room, invite: secret, name: user.me.name, kind: ['car', 'robot', 'bunny'][i] })
    }
    await until(() => users.every((u) => u.lobby?.players.length === 4))
    guests.forEach((u) => u.send({ type: 'ready', ready: true }))
    await until(() => host.lobby.players.filter((p) => p.ready).length >= 3)
    host.send({ type: 'start' })
    await until(() => users.every((u) => u.joined))
    assert.equal(users.filter((u) => u.joined.kind === 'kid').length, 1)
    console.log('Viererparty OK, warte auf reguläres Rundenende')
    await until(() => users.every((u) => u.final), 370)
    await Promise.all(users.map(refresh))
    for (const u of users) {
        let stats
        for (let i = 0; i < 20; i++) {
            stats = (await (await call(path, u.token)).json()).stats
            if (stats.played) break
            await sleep(400)
        }
        const kid = u.joined.kind === 'kid'
        const won = kid === (u.final.winner === 'kid')
        assert.equal(stats.played, 1)
        assert.equal(stats.wins, Number(won))
        assert.ok(stats.best >= Number(won) * 100)
    }
    console.log('Vier getrennte Ergebnisbuchungen OK')
} finally {
    for (const u of users) {
        u.ws?.terminate()
        if (party) await cmd(u, 'leave').catch(() => {})
        await call('/api/auth/sign-out', u.cookie, {})
        if (u.gameCookie) await request(u, '/hoprift/session', {}, 401)
    }
}
