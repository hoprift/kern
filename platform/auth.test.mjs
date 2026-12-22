// Cold start of the auth service on an empty database. Needs a disposable PostgreSQL server:
//   TEST_DATABASE_URL=postgres://postgres:secret@127.0.0.1:5432/postgres node --test platform/auth.test.mjs
import { after, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const admin = process.env.TEST_DATABASE_URL
const options = { skip: admin ? false : 'TEST_DATABASE_URL is not set' }
const origin = 'http://127.0.0.1:5189'
const secret = randomBytes(32).toString('hex')
const services = []
const databases = []

async function query(connectionString, sql) {
    const client = new pg.Client({ connectionString })
    await client.connect()
    try {
        return (await client.query(sql)).rows
    } finally {
        await client.end()
    }
}
async function freePort() {
    const server = createServer().listen(0, '127.0.0.1')
    await once(server, 'listening')
    const { port } = server.address()
    server.close()
    await once(server, 'close')
    return port
}
async function start(url, variables = {}) {
    const port = await freePort()
    const child = spawn(process.execPath, [fileURLToPath(new URL('auth.ts', import.meta.url))], {
        env: {
            PATH: process.env.PATH,
            SystemRoot: process.env.SystemRoot,
            RENDER: 'true',
            PORT: String(port),
            DATABASE_URL: url,
            HOPRIFT_ORIGIN: origin,
            BETTER_AUTH_SECRET: secret,
            ...variables,
        },
        stdio: ['ignore', 'ignore', 'pipe'],
    })
    const service = { child, base: 'http://127.0.0.1:' + port, log: '', exit: once(child, 'exit') }
    child.stderr.on('data', (part) => (service.log += part))
    services.push(service)
    return service
}
/** The first answer counts. Nothing here waits for a warm service. */
async function ready(service) {
    for (const end = Date.now() + 60000; Date.now() < end; ) {
        if (service.child.exitCode !== null) throw Error('auth ended: ' + service.log)
        const response = await fetch(service.base + '/healthz').catch(() => null)
        if (response?.ok) return
        await new Promise((resolve) => setTimeout(resolve, 10))
    }
    throw Error('auth not ready: ' + service.log)
}
async function register(service, n) {
    // Sign-ups are limited per address. Every test player gets one.
    const headers = { origin, 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.' + n }
    const body = JSON.stringify({ name: 'p' + n, email: `p${n}@example.com`, password: secret })
    const created = await fetch(service.base + '/api/auth/sign-up/email', { method: 'POST', headers, body })
    assert.equal(created.status, 200, await created.text())
    const cookie = created.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
    const issued = await fetch(service.base + '/api/auth/token', { headers: { ...headers, cookie } })
    assert.equal(issued.status, 200)
    return JSON.parse(Buffer.from((await issued.json()).token.split('.')[0], 'base64url')).kid
}

async function database() {
    const name = 'auth_test_' + randomBytes(6).toString('hex')
    await query(admin, 'CREATE DATABASE ' + name)
    databases.push(name)
    const url = new URL(admin)
    url.pathname = '/' + name
    return url.href
}
const published = async (service) =>
    (await (await fetch(service.base + '/api/auth/jwks')).json()).keys.map((key) => key.kid)
const range = (length) => Array.from({ length }, (_, i) => i + 1)

after(async () => {
    for (const { child } of services) child.kill()
    await Promise.all(services.map((s) => s.exit))
    for (const name of databases) await query(admin, `DROP DATABASE ${name} WITH (FORCE)`)
})

// Each test has its own database and services.
describe('cold start', { concurrency: true }, () => {
    test('parallel first players share one signing key', options, async () => {
        const service = await start(await database())
        await ready(service)
        const kids = await Promise.all(range(8).map((n) => register(service, n)))
        assert.equal(new Set(kids).size, 1)
        assert.deepEqual(await published(service), [kids[0]])
    })
    test('two instances can start together and a restart keeps the key', options, async () => {
        const url = await database()
        const pair = await Promise.all([start(url), start(url)])
        await Promise.all(pair.map(ready))
        const kids = await Promise.all(range(8).map((n) => register(pair[n % 2], n)))
        const next = await start(url)
        await ready(next)
        kids.push(await register(next, 50))
        assert.equal(new Set(kids).size, 1)
        for (const service of [...pair, next]) assert.deepEqual(await published(service), [kids[0]])
    })
    test('readiness follows the database, liveness does not', options, async () => {
        const url = await database()
        const service = await start(url)
        await ready(service)
        const status = async (path) => (await fetch(service.base + path)).status
        assert.equal(await status('/readyz'), 200)
        await query(url, 'ALTER TABLE jwks RENAME TO hidden')
        assert.equal(await status('/readyz'), 503)
        assert.equal(await status('/healthz'), 200)
        await query(url, 'ALTER TABLE hidden RENAME TO jwks')
        assert.equal(await status('/readyz'), 200)
    })
    test('a secret that cannot open the key stops the start', options, async () => {
        const url = await database()
        await ready(await start(url))
        const service = await start(url, { BETTER_AUTH_SECRET: randomBytes(32).toString('hex') })
        const late = setTimeout(() => service.child.kill(), 60000)
        const [code] = await service.exit
        clearTimeout(late)
        assert.equal(code, 1, 'expected the service to refuse to start')
        assert.match(service.log, /decrypt private key/)
    })
})
