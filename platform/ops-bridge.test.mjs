import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'

const endpoint = 'http://127.0.0.1:5196/api/ops/ingest'
const token = 'synthetic-only-'.repeat(3)

async function bridge(t, url = endpoint) {
    const original = process.env
    t.after(() => { process.env = original })
    process.env = { OPS_INGEST_URL: url, OPS_INGEST_TOKEN: token, OPS_REGION: 'test', OPS_INSTANCE: 'one' }
    let now = 100_000
    t.mock.method(Date, 'now', () => now)
    const send = t.mock.method(globalThis, 'fetch', async () => ({ ok: true }))
    const timer = t.mock.method(globalThis, 'setInterval', () => ({ unref() {} }))
    const api = await import('./ops-bridge.mjs?' + t.name)
    async function tick() {
        const [sample, interval] = timer.mock.calls[0].arguments
        assert.equal(interval, 10_000)
        now += interval
        await sample()
    }
    return { ...api, send, tick, timer }
}

test('only fresh, anonymous aggregates leave the bridge', async (t) => {
    const { monitor, serverReadings, send, tick } = await bridge(t)
    const socket = Object.assign(new EventEmitter(), { bytesRead: 500, bytesWritten: 750 })
    const sessions = new Map([
        ['private-key', { player: 'alice', session: 'secret', sockets: new Set(), reading: { at: Date.now(), fps: 60, lossPct: 2 } }],
        ['second', { player: 'alice', sockets: new Set(), reading: { at: Date.now(), fps: 40 } }],
        ['third', { player: 'bob', sockets: new Set([socket]), reading: { at: Date.now() - 40_000, fps: 90 } }],
        ['expired', { player: 'carol', sockets: new Set(), reading: { at: Date.now() - 40_000, fps: 1 } }],
    ])
    monitor('apex', sessions).opened(socket)
    serverReadings('apex', { active: 2, clients: 1, ping: 24, hz: 30, ticket: 'secret' })
    await tick()
    const [url, options] = send.mock.calls[0].arguments
    assert.equal(url.href, endpoint)
    assert.equal(options.method, 'POST')
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers.authorization, 'Bearer ' + token)
    assert.deepEqual(JSON.parse(options.body), { servers: [{
        id: 'apex-one', gameId: 'apex', region: 'test', status: 'healthy', uptimeSeconds: 10,
        players: 2, sessions: 3, matches: 2, networkMbps: 0.001, disconnects: 0,
        fps: 50, lossPct: 2, pingMs: 24, tickRate: 30,
    }] })
    socket.bytesWritten += 2500
    socket.emit('close')
    for (const session of sessions.values()) session.sockets.delete(socket)
    await tick()
    const [next] = JSON.parse(send.mock.calls[1].arguments[1].body).servers
    assert.equal(next.networkMbps, 0.002)
    assert.equal(next.disconnects, 1)
    assert.equal(next.sessions, 2)
    assert.equal(next.players, 1)
    await tick()
    assert.equal(send.mock.callCount(), 2)
})

test('malformed telemetry cannot invalidate a server sample', async (t) => {
    const { monitor, serverReadings, send, tick } = await bridge(t)
    monitor('apex', new Map())
    serverReadings('apex', null)
    serverReadings('apex', { active: -1, clients: 2 })
    await tick()
    assert.equal(send.mock.callCount(), 0)
    serverReadings('apex', { active: 0, clients: 0, disconnects: 'invalid', ping: -1, hz: -1, cpu: -1, rss: -1 })
    await tick()
    const [sample] = JSON.parse(send.mock.calls[0].arguments[1].body).servers
    assert.equal(sample.disconnects, 0)
    for (const field of ['pingMs', 'tickRate', 'cpu', 'memory', 'fps', 'lossPct']) assert.ok(!(field in sample))
})

test('cleartext remote ingest disables collection', async (t) => {
    const { monitor, enabled, timer } = await bridge(t, 'http://example.invalid/ingest')
    assert.equal(enabled, false)
    assert.equal(monitor('apex', new Map()), undefined)
    assert.equal(timer.mock.callCount(), 0)
})
