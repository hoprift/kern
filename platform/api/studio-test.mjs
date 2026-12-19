// Run after cargo build. Only use a fresh, disposable PostgreSQL cluster.
import { execFileSync, spawn } from 'node:child_process'
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
import pg from 'pg'

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwks = createServer((_, res) =>
    res.end(
        JSON.stringify({
            keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'test', alg: 'RS256' }],
        })
    )
)
async function listen(server) {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    return server.address().port
}
async function port() {
    const server = createServer()
    const value = await listen(server)
    server.close()
    await once(server, 'close')
    return value
}
const bin = process.env.PG_BIN || resolve('../node_modules/@embedded-postgres/windows-x64/native/bin')
const dir = mkdtempSync(resolve('target/studio-test-'))
const data = resolve(dir, 'data')
const run = (name, ...args) =>
    execFileSync(resolve(bin, name + (process.platform === 'win32' ? '.exe' : '')), ['-D', data, ...args], {
        windowsHide: true,
        stdio: 'ignore',
    })
const password = randomUUID()
const billing = randomUUID()
const origin = 'http://127.0.0.1:' + (await listen(jwks))
const dbPort = await port()
const url = 'postgres://tester:' + password + '@127.0.0.1:' + dbPort + '/postgres'
const db = new pg.Client({ connectionString: url })
let api,
    running = false
try {
    writeFileSync(resolve(dir, 'pw'), password + '\n', { mode: 0o600 })
    run(
        'initdb',
        '-U',
        'tester',
        '--locale=C',
        '--encoding=UTF8',
        '--auth=scram-sha-256',
        '--pwfile=' + resolve(dir, 'pw')
    )
    run('pg_ctl', '-l', resolve(dir, 'log'), '-o', '-h 127.0.0.1 -p ' + dbPort, '-w', 'start')
    running = true
    await db.connect()
    await db.query(`CREATE TABLE "user"(id text PRIMARY KEY,name text);
        CREATE TABLE "session"(id text PRIMARY KEY,"userId" text,"expiresAt" timestamptz);
        INSERT INTO "user" VALUES ('a','Alice'),('b','Bob');
        INSERT INTO "session" VALUES ('a','a',now()+interval '1 hour'),('b','b',now()+interval '1 hour')`)
    const PORT = await port()
    const base = 'http://127.0.0.1:' + PORT
    api = spawn(resolve('target/debug/hoprift-api' + (process.platform === 'win32' ? '.exe' : '')), [], {
        windowsHide: true,
        stdio: 'inherit',
        env: {
            ...process.env,
            PORT,
            RENDER: 'true',
            AUTH_INTERNAL_URL: origin,
            HOPRIFT_ORIGIN: origin,
            BILLING_KEY: billing,
            DATABASE_URL: url,
        },
    })
    await once(api, 'spawn')
    for (let i = 0; i < 100; i++) {
        if (api.exitCode !== null) throw Error('API exited')
        if (await fetch(base + '/healthz').catch(() => false)) break
        await wait(100)
    }
    function jwt(sub) {
        const encode = (v) => Buffer.from(JSON.stringify(v)).toString('base64url')
        const input =
            encode({ alg: 'RS256', kid: 'test' }) +
            '.' +
            encode({
                sub,
                sid: sub,
                iss: origin,
                aud: 'hoprift-api',
                exp: Math.floor(Date.now() / 1000) + 600,
            })
        return input + '.' + sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url')
    }
    const a = jwt('a'),
        b = jwt('b')
    async function call(token, path, method = 'GET', body, status = 200) {
        const res = await fetch(base + path, {
            method,
            headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
            body: JSON.stringify(body),
        })
        const raw = await res.text()
        if (status === null) return res.status
        assert.equal(res.status, status, method + ' ' + path + ' ' + res.status + ' ' + raw.slice(0, 200))
        return status === 200 && raw ? (raw === 'artifact' ? raw : JSON.parse(raw)) : null
    }
    const root = '/api/studio/projects',
        path = root + '/old%20id'
    await call('', root, 'GET', undefined, 401)
    assert.equal((await call(a, '/api/me')).studioApi, 1)
    await call(b, '/api/me')
    await db.query("INSERT INTO studio_files VALUES ('mine','a','artifact'),('other','b','secret')")
    const definition = {
        schema: 1,
        game: 'markerRound',
        kern: '0.21.0',
        pin: {
            world: { id: 'switchback', revision: 0 },
            manifestHash: '75ed559f122c741f621daf4b78a72af01a2671946649a9e3a389bc5873830f74',
            sourceHash: 'd4154498287b898455dffe31b5a0dde80e35bd1be1f978930328ac90ab31c2fd',
            assets: {},
        },
        spawn: 'start',
        goals: ['gate1', 'gate2', 'gate3'],
        seconds: 60,
    }
    const project = {
        id: 'old id',
        title: 'One',
        updated: 1,
        runs: 0,
        best: 0,
        theme: 'Ocean',
        difficulty: 'Easy',
        mode: 'collect',
        versions: [],
        definition,
        manifest: { artifacts: ['mine'] },
    }
    const create = { requestId: randomUUID(), project }
    const first = await call(a, root, 'POST', create)
    assert.equal(first.project.version, 1)
    assert.equal(first.project.manifest.sdk, '1.2.0')
    assert.equal(first.project.manifest.kern, '0.21.0')
    assert.deepEqual(await call(a, root, 'POST', create), first)
    assert.deepEqual(await call(b, root), { projects: [] })
    const file = path + '/versions/1/files/mine'
    assert.equal(await call(a, file), 'artifact')
    const change = {
        requestId: randomUUID(),
        baseVersion: 1,
        project: {
            ...project,
            title: 'Two',
            best: 8,
            runs: 2,
            threads: [{ id: 'one', turns: [] }],
            chat: [{ prompt: 'Hi', reply: 'OK' }],
            definition: { ...definition, seconds: 90 },
        },
    }
    for (const url of [path, path + '/versions', path + '/versions/1', file])
        await call(b, url, 'GET', undefined, 404)
    await call(b, path, 'PUT', change, 404)
    const request = (baseVersion, extra = {}) => ({ requestId: randomUUID(), baseVersion, ...extra })
    await call(b, path + '/restore', 'POST', request(1, { version: 1 }), 404)
    await call(b, path + '/duplicate', 'POST', request(1, { newId: 'copy' }), 404)
    await call(b, path + '?' + new URLSearchParams(request(1)), 'DELETE', undefined, 404)
    for (const [patch, status] of [
        [{ manifest: { artifacts: ['other'] } }, 404],
        [{ definition: { ...definition, seconds: 120 } }, 400],
        [{ definition: { ...definition, pin: { ...definition.pin, assets: { bad: 1 } } } }, 400],
        [{ mode: 'bad' }, 400],
    ]) {
        await call(a, path, 'PUT', request(1, { project: { ...project, ...patch } }), status)
        assert.deepEqual(await call(a, path), first)
    }
    const race = await Promise.all(
        [change, { ...change, requestId: randomUUID() }].map((body) => call(a, path, 'PUT', body, null))
    )
    assert.deepEqual(race.sort(), [200, 409])
    const restore = request(2, { version: 1 })
    const [restored, retry] = await Promise.all([1, 2].map(() => call(a, path + '/restore', 'POST', restore)))
    assert.deepEqual(restored, retry)
    assert.equal(restored.project.version, 3)
    assert.deepEqual(restored.project.definition, definition)
    for (const key of ['chat', 'threads', 'runs', 'best'])
        assert.deepEqual(restored.project[key], change.project[key])
    const history = (await call(a, path + '/versions')).versions
    assert.deepEqual(
        history.map((v) => v.version),
        [3, 2, 1]
    )
    assert(history.every((v) => Number.isSafeInteger(v.saved) && !('versions' in v.project)))
    assert.deepEqual((await call(a, path + '/versions/1')).version, history[2])
    await call(a, path + '/restore', 'POST', { ...restore, version: 2 }, 409)
    const copy = await call(a, path + '/duplicate', 'POST', request(3, { newId: 'copy' }))
    assert.equal(copy.project.version, 1)
    assert.equal(copy.project.best, 0)
    assert.equal(copy.project.chat, undefined)
    const del = path + '?' + new URLSearchParams(request(3))
    await call(a, del, 'DELETE')
    assert.deepEqual(await call(a, del, 'DELETE'), { ok: true })
    for (const url of [path, path + '/versions', file]) await call(a, url, 'GET', undefined, 404)
    assert.equal((await call(a, root + '/copy/versions')).versions.length, 1)
    const legacy = await call(a, root, 'POST', {
        requestId: randomUUID(),
        project: { ...project, id: 'legacy', definition: undefined },
    })
    await call(
        a,
        root + '/legacy',
        'PUT',
        request(1, { project: { ...legacy.project, definition: {} } }),
        400
    )
    assert.deepEqual(await call(a, root + '/legacy'), legacy)
    assert.equal((await call(a, root + '/legacy/versions')).versions.length, 1)
    console.log('Studio HTTP tests passed')
    const ledger = '/internal/billing',
        holds = ledger + '/reservations'
    const entry = (delta) => ({ player: 'a', event: randomUUID(), delta, reason: 'test' })
    const reserve = (job, amount) => ({
        player: 'a',
        job,
        action: 'reserve',
        amount,
        expiresAt: Date.now() + 60000,
    })
    const send = (body, status) => call(billing, holds, 'POST', body, status)
    const credits = async () => (await call(a, '/api/me')).credits
    await call(billing, ledger, 'POST', entry(10))
    await call(a, holds, 'POST', reserve('no', 1), 401)
    const jobs = [reserve('first', 10), reserve('second', 10)]
    const results = await Promise.all(jobs.map((job) => send(job, null)))
    const winner = jobs[results.indexOf(200)]
    assert.deepEqual(results.sort(), [200, 409])
    await send(winner)
    await send({ ...winner, player: 'b', action: 'settle' }, 404)
    assert.equal(await credits(), 0)
    await call(billing, ledger, 'POST', entry(-1), 409)
    const finish = { job: winner.job, player: 'a', action: 'settle', amount: 6 }
    await send({ ...finish, amount: 11 }, 409)
    await Promise.all([send(finish), send(finish)])
    await send({ ...finish, amount: 5 }, 409)
    assert.equal(await credits(), 4)
    await send({ ...reserve('past', 4), expiresAt: 1 }, 409)
    await send(reserve('cancel', 4))
    const cancel = { job: 'cancel', player: 'a', action: 'release' }
    await send(cancel)
    await send(cancel)
    await send({ ...finish, job: 'cancel', amount: 4 }, 409)
    await send(reserve('crash', 4))
    await db.query("UPDATE credit_reservations SET expires=now()-interval '1 second' WHERE job='crash'")
    assert.equal(await credits(), 4)
    await send(reserve('next', 4))
    await send({ ...finish, job: 'crash', amount: 4 }, 409)
    assert.equal(await credits(), 0)
    assert.equal((await db.query('SELECT count(*)::int AS n FROM ledger WHERE delta<0')).rows[0].n, 1)
    console.log('Billing HTTP tests passed')
    if (process.argv.includes('--browser')) {
        const { testBrowser } = await import('./studio-browser.mjs')
        await testBrowser(base, b, call)
    }
} finally {
    if (api?.pid && api.exitCode === null) {
        const closed = once(api, 'exit')
        api.kill()
        await closed
    }
    jwks.close()
    await db.end()
    if (running) run('pg_ctl', '-m', 'fast', '-w', 'stop')
    rmSync(dir, { recursive: true })
}
