// Compares polling with the event stream on a disposable database: node platform/api/load.mjs [clients ...]
// It starts its own PostgreSQL and API container with one random port on 127.0.0.1 and never uses an existing one.
//   IMAGE=hoprift-local-api node platform/api/load.mjs 100 500 1000
// Every client is a party member in a group of four. In each group one player writes every eight seconds.
import { execFileSync, spawnSync } from 'node:child_process'
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { Agent, createServer, request } from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'

const image = process.env.IMAGE || 'hoprift-local-api'
const postgres = 'postgres:16-alpine'
const sizes = process.argv.slice(2).map(Number).filter(Boolean)
if (!sizes.length) sizes.push(100, 500, 1000)
const seconds = Number(process.env.SECONDS || 16)
const run = 'hoprift-load-' + randomBytes(4).toString('hex')
const docker = (args, input) => execFileSync('docker', args, { input, encoding: 'utf8', maxBuffer: 1e8, stdio: ['pipe', 'pipe', 'pipe'] })
const sql = (text) => docker(['exec', '-i', run + '-db', 'psql', '-qAtU', 'postgres', '-v', 'ON_ERROR_STOP=1'], text).trim()

// The harness is the auth service. Only this disposable API trusts its key.
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'load', alg: 'RS256', use: 'sig' }
const auth = createServer((_, response) => response.end(JSON.stringify({ keys: [jwk] }))).listen(0)
await new Promise((done) => auth.once('listening', done))
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
function token(player) {
    const now = Math.floor(Date.now() / 1000)
    const body = encode({ alg: 'RS256', kid: 'load' }) + '.' + encode({ sub: 'u' + player, sid: 's' + player, iss: 'http://load.test', aud: 'hoprift-api', iat: now, exp: now + 900 })
    return body + '.' + sign('sha256', body, privateKey).toString('base64url')
}
const agent = new Agent({ keepAlive: true, maxSockets: Infinity })
let port
function call(player, method, path, body, onData) {
    return new Promise((done, fail) => {
        const headers = { authorization: 'Bearer ' + player.token, 'content-type': 'application/json' }
        const outgoing = request({ port, host: '127.0.0.1', path, method, headers, agent: onData ? new Agent() : agent }, (response) => {
            let text = ''
            response.setEncoding('utf8')
            response.on('data', (part) => (onData ? onData(part) : (text += part)))
            if (onData) done({ status: response.statusCode, close: () => outgoing.destroy() })
            else response.on('end', () => done({ status: response.statusCode, text }))
            response.on('error', () => {})
        })
        outgoing.on('error', fail)
        outgoing.end(body && JSON.stringify(body))
    })
}
const percentile = (values, p) => (values.length ? Math.round(values.toSorted((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))]) : null)
const cpu = (name) => Number(docker(['exec', name, 'cat', '/sys/fs/cgroup/cpu.stat']).match(/usage_usec (\d+)/)[1]) / 1e6
const memory = (name) => Math.round(Number(docker(['exec', name, 'cat', '/sys/fs/cgroup/memory.current'])) / 1e6)
const transactions = () => Number(sql('SELECT xact_commit FROM pg_stat_database WHERE datname=current_database()'))

async function measure(mode, count) {
    const players = Array.from({ length: count }, (_, id) => ({ id, group: Math.floor(id / 4), token: token(id), seen: new Set() }))
    const sent = new Map()
    const delays = []
    let requests = 0
    let errors = 0
    let active = true
    const receive = (player, text) => {
        const now = performance.now()
        for (const [body] of text.matchAll(/load-\d+-\d+/g)) {
            if (player.seen.has(body)) continue
            player.seen.add(body)
            const at = sent.get(body)
            if (at !== undefined) delays.push(now - at)
        }
    }
    const streams = []
    const loops = []
    const begin = async (player) => {
        // Real clients do not start in the same moment.
        await sleep(Math.random() * 2500)
        if (mode === 'events') {
            let rest = ''
            const stream = await call(player, 'GET', '/api/party/events', undefined, (part) => {
                rest += part
                const end = rest.lastIndexOf('\n\n')
                if (end < 0) return
                receive(player, rest.slice(0, end))
                rest = rest.slice(end)
            })
            requests++
            if (stream.status !== 200) errors++
            streams.push(stream)
            return
        }
        loops.push(
            (async () => {
                while (active) {
                    const { status, text } = await call(player, 'GET', '/api/party').catch(() => ({ status: 0 }))
                    requests++
                    if (status === 200) receive(player, text)
                    else errors++
                    await sleep(2500)
                }
            })()
        )
    }
    await Promise.all(players.map(begin))
    await sleep(1500)
    const before = { requests, errors, db: transactions(), api: cpu(run + '-api'), pg: cpu(run + '-db'), at: performance.now() }
    let writes = 0
    let expected = 0
    const writer = async (player) => {
        await sleep(Math.random() * 8000)
        while (active) {
            const body = `load-${player.id}-${writes++}`
            sent.set(body, performance.now())
            const { status } = await call(player, 'POST', '/api/party', { action: 'chat', party: 'p' + player.group, value: body }).catch(() => ({ status: 0 }))
            if (status === 200) expected += 4
            else errors++
            await sleep(8000)
        }
    }
    const writing = players.filter((player) => player.id % 4 === 0).map(writer)
    await sleep(seconds * 1000)
    const elapsed = (performance.now() - before.at) / 1000
    const result = {
        mode,
        clients: count,
        'requests/s': +((requests - before.requests) / elapsed).toFixed(1),
        'transactions/s': +((transactions() - before.db) / elapsed).toFixed(1),
        'API CPU %': +(((cpu(run + '-api') - before.api) / elapsed) * 100).toFixed(1),
        'DB CPU %': +(((cpu(run + '-db') - before.pg) / elapsed) * 100).toFixed(1),
        'API MB': memory(run + '-api'),
    }
    active = false
    await Promise.all([...writing, ...loops])
    await sleep(400)
    for (const stream of streams) stream.close()
    return { ...result, 'p50 ms': percentile(delays, 0.5), 'p95 ms': percentile(delays, 0.95), 'p99 ms': percentile(delays, 0.99), delivered: delays.length + '/' + expected, errors }
}

try {
    docker(['network', 'create', run])
    docker(['run', '-d', '--name', run + '-db', '--network', run, '--cpus', '4', '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', postgres])
    while (spawnSync('docker', ['exec', run + '-db', 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']).status) await sleep(300)
    // Only the columns of the auth service that the API reads.
    sql(`CREATE TABLE "user"(id text PRIMARY KEY,name text NOT NULL,"createdAt" timestamptz NOT NULL DEFAULT now());
        CREATE TABLE "session"(id text PRIMARY KEY,"userId" text NOT NULL REFERENCES "user" ON DELETE CASCADE,"expiresAt" timestamptz NOT NULL)`)
    docker([
        'run', '-d', '--name', run + '-api', '--network', run, '--cpus', '4', '--add-host', 'host.docker.internal:host-gateway', '-p', '127.0.0.1::5191',
        '-e', 'RENDER=true', '-e', 'PORT=5191', '-e', 'HOPRIFT_ORIGIN=http://load.test', '-e', `DATABASE_URL=postgres://postgres@${run}-db/postgres`,
        ...(process.env.DB_POOL ? ['-e', 'DB_POOL=' + process.env.DB_POOL] : []),
        '-e', `AUTH_INTERNAL_URL=http://host.docker.internal:${auth.address().port}`, image,
    ])
    port = Number(docker(['port', run + '-api', '5191']).trim().split(':').at(-1))
    for (let i = 0; !(await fetch(`http://127.0.0.1:${port}/readyz`).then((r) => r.ok, () => false)); i++) {
        if (i > 100) throw Error(docker(['logs', run + '-api']))
        await sleep(300)
    }
    const most = Math.max(...sizes)
    sql(`INSERT INTO "user"(id,name) SELECT 'u'||i,'Player '||i FROM generate_series(0,${most - 1}) i;
        INSERT INTO "session" SELECT 's'||i,'u'||i,now()+interval '1 day' FROM generate_series(0,${most - 1}) i;
        INSERT INTO profiles(id,name) SELECT id,name FROM "user";
        INSERT INTO parties(id,leader) SELECT 'p'||i,'u'||i*4 FROM generate_series(0,${Math.ceil(most / 4) - 1}) i;
        INSERT INTO party_members(party,player) SELECT 'p'||(i/4),'u'||i FROM generate_series(0,${most - 1}) i; ANALYZE`)
    const results = []
    for (const count of sizes)
        for (const mode of (process.env.MODES || 'polling,events').split(',')) {
            results.push(await measure(mode, count))
            sql('DELETE FROM party_messages')
        }
    console.table(results)
    if (process.env.PLANS) console.log(sql(process.env.PLANS))
} finally {
    auth.close()
    agent.destroy()
    spawnSync('docker', ['rm', '-fv', run + '-api', run + '-db'], { stdio: 'ignore' })
    spawnSync('docker', ['network', 'rm', run], { stdio: 'ignore' })
}
