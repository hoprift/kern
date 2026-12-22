import { createServer, request } from 'node:http'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { serveFiles } from './assets.mjs'
import { startParty, supervise } from './supervise.mjs'
import { accessPage, serveAccessAsset } from './access.mjs'
import { accessPolicy, gamePolicy, permissions, violations } from './policy.mjs'

// Usage: node platform/games.mjs [game ...]. Production runs one container per game, development all of them.
const wanted = process.argv.slice(2)
const known = ['apex', 'riptide', 'castaway', 'toypanic']
for (const game of wanted) if (!known.includes(game)) throw Error('Unknown game ' + game)
const selected = (game) => !wanted.length || wanted.includes(game)

const env = process.env,
    bridge = randomBytes(32).toString('hex')
const storage = readFileSync('platform/storage.js', 'utf8').replace(/^\uFEFF/, '')
// Containers override these. The local defaults keep every listener on loopback.
const apiOrigin = new URL(env.API_INTERNAL_ORIGIN || 'http://127.0.0.1:5191')
if (apiOrigin.protocol !== 'http:' || apiOrigin.pathname !== '/') throw Error('Invalid API_INTERNAL_ORIGIN')
const api = apiOrigin.origin + '/internal/games/'
const bindHost = env.GAMES_BIND_HOST || '127.0.0.1'
function listenPort(game, origin) {
    const port = Number(env[game.toUpperCase() + '_PORT'] || origin.port)
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Set ' + game.toUpperCase() + '_PORT')
    return port
}
const secrets = {
    apex: env.APEX_KEY,
    riptide: env.RIPTIDE_KEY,
    castaway: env.CASTAWAY_KEY,
    toypanic: env.TOYPANIC_KEY,
}
// Racing starts a child using process.env. Keep the game service keys inside this gateway.
delete env.CASTAWAY_KEY
delete env.TOYPANIC_KEY

// Only the internal Ops feed polls this port. Never publish it through the game proxy.
// The feed adds the number of registered party rooms from PostgreSQL; sockets are not rooms.
const heartbeats = new Map()
if (env.OPS_HEARTBEATS === 'true') {
    createServer({ requestTimeout: 5000 }, (req, res) => {
        if (req.method !== 'GET' || req.url !== '/heartbeats' || req.headers.origin)
            return res.writeHead(404).end()
        const now = Date.now()
        const servers = Array.from(heartbeats.values(), (snapshot) => snapshot(now))
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
        res.end(JSON.stringify(servers))
    }).listen(5199, '0.0.0.0')
}

function trackGateway(game, upstream, sessions) {
    const started = performance.now()
    let status = 'degraded'
    // Apex and Toy Panic reject probes without their bridge header. A 403 confirms HTTP reachability only.
    async function probe() {
        const apex = game === 'apex'
        if (!upstream.origin) return void (status = 'offline')
        try {
            const response = await fetch(upstream.origin + (apex ? '/healthz' : '/health'), {
                redirect: 'error',
                signal: AbortSignal.timeout(2000),
            })
            await response.body?.cancel()
            status = response.status === (apex || game === 'toypanic' ? 403 : 200) ? 'healthy' : 'degraded'
        } catch {
            status = 'offline'
        }
    }
    void probe()
    setInterval(probe, 10000).unref()
    heartbeats.set(game, (now) => {
        // The SDK checks in every 30s. Count a minute of activity or an open party socket,
        // never the entire two-hour cookie lifetime. Multiple tabs may share a player.
        const players = new Set()
        let active = 0
        for (const session of sessions.values()) {
            if (session.until <= now || (!session.sockets.size && now - session.lastSeen > 60000)) continue
            active++
            players.add(session.player)
        }
        return {
            id: 'games-' + game,
            gameId: game,
            region: env.OPS_REGION || 'hoprift-vps',
            status,
            uptimeSeconds: Math.floor((performance.now() - started) / 1000),
            players: players.size,
            sessions: active,
        }
    })
}

async function call(game, path, token, body) {
    const res = await fetch(api + game + '/' + path, {
        method: body === undefined ? 'GET' : path === 'progress' ? 'PUT' : 'POST',
        headers: {
            authorization: 'Bearer ' + secrets[game],
            'content-type': 'application/json',
            ...(token ? { 'x-game-session': token } : {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
        redirect: 'error',
    })
    if (!res.ok) throw Object.assign(Error('Hoprift ' + path), { status: res.status })
    return res.json()
}
async function report(game, event) {
    const achievements = [event.won ? 'Sieg' : game === 'toypanic' ? 'Mitgespielt' : 'Im Ziel']
    for (let i = 0; i < 4; i++) {
        try {
            return await call(game, 'result', null, { ...event, achievements })
        } catch (e) {
            if (e.status === 409) return
            if (i === 3) {
                console.error('Ergebnis nicht gespeichert', game, event.match_id, e.message)
                return
            }
            await new Promise((r) => setTimeout(r, 500 * 2 ** i))
        }
    }
}
async function body(req, limit = 128 * 1024) {
    const parts = []
    let size = 0
    for await (const part of req) {
        size += part.length
        if (size > limit) throw Object.assign(Error(), { status: 413 })
        parts.push(part)
    }
    return Buffer.concat(parts).toString()
}
function serve(game, origin, dir, upstream) {
    const url = new URL(origin),
        sessions = new Map()
    // Toy Panic serves an allowlisted subset of its source folder and Three.js.
    // Never use that folder as a public static root.
    const files = dir && serveFiles(dir)
    const html = dir && readFileSync(resolve(dir, 'index.html'), 'utf8')
    // A crashed game answers with 503 until its supervisor has restarted it.
    const backend = () => {
        if (!upstream.origin) throw Object.assign(Error('Game server restarting'), { status: 503 })
        return upstream.origin
    }
    const asset = async (path, s) =>
        fetch(backend() + path, {
            headers: headers(s),
            redirect: 'error',
            signal: AbortSignal.timeout(10000),
        })
    const cookie = 'hoprift_' + game
    const access = accessPage(game, env.HOPRIFT_ORIGIN)
    const violation = violations(game)
    const showAccess = (res) =>
        res
            .writeHead(401, { 'content-type': 'text/html;charset=utf-8', 'content-security-policy': accessPolicy })
            .end(access)
    const get = (req) =>
        sessions.get(
            req.headers.cookie
                ?.split(/;\s*/)
                .find((x) => x.startsWith(cookie + '='))
                ?.slice(cookie.length + 1)
        )
    const headers = (s) => ({
        'x-hoprift-player': s.player,
        'x-hoprift-bridge': bridge,
        origin: game === 'apex' ? backend() : origin,
    })
    function revoke(key, s) {
        sessions.delete(key)
        for (const socket of s.sockets) socket.destroy()
    }
    setInterval(() => {
        for (const [key, s] of sessions) {
            if (Date.now() > s.until) revoke(key, s)
            // An API restart must not end rounds. Only a rejected session does.
            else if (s.sockets.size)
                call(game, 'progress', s.session).catch((e) => {
                    if (e.status >= 400 && e.status < 500) revoke(key, s)
                })
        }
    }, 15000).unref()
    async function handle(req, res) {
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('X-Frame-Options', 'DENY')
        res.setHeader('Referrer-Policy', 'no-referrer')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('Permissions-Policy', permissions)
        if (req.headers.host !== url.host) return res.writeHead(403).end()
        const path = req.url.split('?')[0]
        if ((req.method === 'GET' || req.method === 'HEAD') && serveAccessAsset(path, res)) return
        if (path === '/hoprift/start' && req.method === 'POST') {
            if (req.headers.origin !== env.HOPRIFT_ORIGIN) return res.writeHead(403).end()
            const ticket = new URLSearchParams(await body(req)).get('ticket')
            if (!ticket || ticket.length !== 32) return res.writeHead(400).end()
            const data = await call(game, 'redeem', null, { ticket })
            const previous = get(req)
            if (previous && previous.player !== data.player) {
                for (const [id, entry] of sessions) if (entry === previous) revoke(id, entry)
            }
            const key = randomBytes(32).toString('hex')
            sessions.set(key, {
                ...data,
                nonce: previous?.player === data.player ? previous.nonce : randomBytes(16).toString('hex'),
                until: Date.now() + 7200000,
                lastSeen: Date.now(),
                sockets: new Set(),
            })
            return res
                .writeHead(303, {
                    'set-cookie':
                        cookie +
                        '=' +
                        key +
                        '; Path=/; HttpOnly; SameSite=Lax; Max-Age=7200' +
                        (url.protocol === 'https:' ? '; Secure' : ''),
                    location: '/',
                })
                .end()
        }
        const s = get(req)
        if (!s || Date.now() > s.until) return showAccess(res)
        if (path === '/hoprift/session' && req.method === 'GET') {
            await call(game, 'progress', s.session)
            s.lastSeen = Date.now()
            return res.writeHead(204).end()
        }
        if (path === '/hoprift/csp' && req.method === 'POST') {
            const text = await body(req, 16 * 1024)
            violation(text)
            return res.writeHead(204).end()
        }
        if (path === '/hoprift/progress') {
            const save = req.method === 'PUT'
            if (save && (req.headers.origin !== origin || req.headers['x-hoprift-tab'] !== s.nonce))
                return res.writeHead(403).end()
            if (!save && req.headers['x-hoprift-tab'] && req.headers['x-hoprift-tab'] !== s.nonce)
                return res.writeHead(403).end()
            if (!save && req.method !== 'GET') return res.writeHead(405).end()
            const data = await call(
                game,
                'progress',
                s.session,
                save ? JSON.parse(await body(req)) : undefined
            )
            s.lastSeen = Date.now()
            return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(data))
        }
        if (
            (game === 'apex' || game === 'toypanic') &&
            req.method === 'POST' &&
            path === '/party-ticket' &&
            req.headers.origin === origin &&
            req.headers['x-kern'] === '45'
        ) {
            await call(game, 'progress', s.session)
            const ticket = await fetch(backend() + path, {
                method: 'POST',
                headers: { ...headers(s), 'x-kern': '45' },
                redirect: 'error',
            })
            return res.writeHead(ticket.status).end(await ticket.text())
        }
        if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end()
        if (path === '/' || path === '/index.html') {
            const progress = await call(game, 'progress', s.session)
            const page = html ?? (await (await asset('/', s)).text())
            if (!files && !page.includes('<head>')) return res.writeHead(502).end()
            const args = JSON.stringify([progress, s.nonce]).replaceAll('<', '\\u003c')
            const nonce = randomBytes(16).toString('base64')
            const boot = '<script nonce="' + nonce + '">(' + storage + ')(...JSON.parse(' + JSON.stringify(args) + '))</script>'
            return res
                .writeHead(200, {
                    'content-type': 'text/html;charset=utf-8',
                    'content-security-policy-report-only': gamePolicy(new URL(env.HOPRIFT_ORIGIN).origin, nonce),
                })
                .end(page.replace('<head>', () => '<head>' + boot))
        }
        if (path.endsWith('.html')) return res.writeHead(404).end()
        if (files) return files(path, req, res)
        if (!/^\/[a-zA-Z0-9._@/-]+$/.test(path) || path.includes('..') || path.startsWith('//'))
            return res.writeHead(404).end()
        const response = await asset(path, s)
        if (!response.ok || response.headers.get('content-type')?.includes('text/html')) {
            await response.body?.cancel()
            return res.writeHead(404).end()
        }
        const data = Buffer.from(await response.arrayBuffer())
        res.writeHead(200, {
            'content-type': response.headers.get('content-type') || 'application/octet-stream',
            'content-length': data.length,
        }).end(data)
    }
    const server = createServer((req, res) =>
        handle(req, res).catch((e) => {
            if (!res.headersSent && e.status === 401 && req.headers['sec-fetch-dest'] === 'document')
                return showAccess(res)
            if (!res.headersSent) res.writeHead(e.status ?? (e instanceof SyntaxError ? 400 : 503))
            res.end('Bitte erneut über Hoprift starten.')
        })
    )
    server.on('upgrade', async (req, socket, head) => {
        socket.on('error', () => socket.destroy())
        const s = get(req)
        if (
            !s ||
            (game === 'toypanic' && Date.now() > s.until) ||
            req.headers.host !== url.host ||
            req.headers.origin !== origin ||
            req.url !== '/party-ws' ||
            req.headers.upgrade?.toLowerCase() !== 'websocket'
        )
            return socket.destroy()
        try {
            await call(game, 'progress', s.session)
            if (socket.destroyed) return
            const h = { ...headers(s), connection: 'Upgrade', upgrade: 'websocket' }
            for (const name of ['sec-websocket-key', 'sec-websocket-version', 'sec-websocket-protocol'])
                if (req.headers[name]) h[name] = req.headers[name]
            const proxy = request(backend() + '/party-ws', { headers: h })
            proxy
                .on('error', () => socket.destroy())
                .on('response', (r) => {
                    r.resume()
                    socket.destroy()
                })
            proxy.on('upgrade', (r, peer, rest) => {
                if (socket.destroyed) return peer.destroy()
                s.sockets.add(socket)
                socket.once('close', () => {
                    s.sockets.delete(socket)
                    peer.destroy()
                })
                peer.on('error', () => socket.destroy()).once('close', () => socket.destroy())
                socket.write(
                    'HTTP/1.1 101 Switching Protocols\r\n' +
                        Object.entries(r.headers)
                            .map(([k, v]) => k + ': ' + v)
                            .join('\r\n') +
                        '\r\n\r\n'
                )
                if (head.length) peer.write(head)
                if (rest.length) socket.write(rest)
                socket.pipe(peer).pipe(socket)
            })
            proxy.end()
        } catch {
            socket.destroy()
        }
    })
    server.listen(listenPort(game, url), bindHost, () => {
        if (env.OPS_HEARTBEATS === 'true') trackGateway(game, upstream, sessions)
        console.log(game, origin)
    })
}

process.on('disconnect', () => process.exit(0))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0))

// Each game restarts on its own. Only the variables listed here reach its process.
const system = { PATH: env.PATH ?? env.Path, SystemRoot: env.SystemRoot }
const supervised = []
const run = (game, origin, dir, launch) =>
    supervised.push(
        supervise(game, launch, { started: (upstream) => serve(game, origin, dir, upstream) })
    )
if (env.GAMES_HEALTH_PORT) {
    // Loopback only, for the container health check.
    createServer((req, res) => {
        const down = supervised.filter((game) => !game.origin).map((game) => game.name)
        const games = Object.fromEntries(supervised.map((game) => [game.name, { restarts: game.restarts }]))
        res.writeHead(down.length ? 503 : 200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ down, games }))
    }).listen(Number(env.GAMES_HEALTH_PORT), '127.0.0.1')
}

const toyDir = resolve('../agent-threejs-os/demo/toy-panic')
if (
    selected('toypanic') &&
    env.TOYPANIC_ORIGIN === 'http://127.0.0.1:5196' &&
    secrets.toypanic?.length >= 32 &&
    existsSync(resolve(toyDir, 'server.mjs'))
) {
    run('toypanic', env.TOYPANIC_ORIGIN, null, () =>
        startParty(process.execPath, ['server.mjs'], {
            cwd: toyDir,
            env: {
                ...system,
                PORT: '0',
                HOST: '127.0.0.1',
                HOPRIFT_BRIDGE: bridge,
                GAME_ORIGIN: env.TOYPANIC_ORIGIN,
            },
            ready: /^Toy Panic party on 127\.0\.0\.1:(\d+)$/,
            line(text) {
                if (!text.startsWith('TOYPANIC_RESULT ')) return
                try {
                    const { player, match_id, score, won } = JSON.parse(text.slice('TOYPANIC_RESULT '.length))
                    void report('toypanic', { player, match_id, score, won })
                } catch {
                    console.error('Ungültiges Toy-Panic-Ergebnis')
                }
            },
        })
    )
}

if (selected('apex')) {
    const { listen } = await import('../../racing/server/online.mjs')
    run('apex', env.APEX_ORIGIN, '../racing/dist', () =>
        listen({
            bridge,
            file: resolve(env.HOPRIFT_STATE_DIR || '.engine/hoprift', 'racing.sqlite'),
            report(room) {
                for (const p of room.players)
                    if (p.account && p.place)
                        void report('apex', {
                            player: p.account,
                            match_id: room.run,
                            score: p.earned,
                            won: p.place === 1,
                        })
            },
        })
    )
}
if (selected('riptide')) {
    const riptide = resolve(
        '.engine/hoprift/shooter/debug/riptide-party' + (process.platform === 'win32' ? '.exe' : '')
    )
    run('riptide', env.RIPTIDE_ORIGIN, '../shooter/dist', () =>
        startParty(riptide, [], {
            env: {
                SystemRoot: env.SystemRoot,
                PORT: '0',
                BIND_HOST: '127.0.0.1',
                HOPRIFT_BRIDGE: bridge,
                RIPTIDE_ORIGIN: env.RIPTIDE_ORIGIN,
            },
            ready: /^Riptide party on 127\.0\.0\.1:(\d+)$/,
            line(text) {
                if (!text.startsWith('HOPRIFT_RESULT ')) return
                try {
                    void report('riptide', JSON.parse(text.slice('HOPRIFT_RESULT '.length)))
                } catch {
                    console.error('Ungültiges Riptide-Ergebnis')
                }
            },
        })
    )
}
if (selected('castaway')) {
    // Images contain a bundled server without node_modules.
    const bundled = existsSync('../castaway/server/main.mjs')
    if (existsSync('../castaway/dist/index.html') && (bundled || existsSync('../castaway/server/main.ts'))) {
        run('castaway', env.CASTAWAY_ORIGIN, '../castaway/dist', () =>
            startParty(process.execPath, bundled ? ['server/main.mjs'] : ['--import', 'tsx', 'server/main.ts'], {
                cwd: resolve('../castaway'),
                env: {
                    ...system,
                    PORT: '0',
                    BIND_HOST: '127.0.0.1',
                    HOPRIFT_BRIDGE: bridge,
                    GAME_ORIGIN: env.CASTAWAY_ORIGIN,
                },
                ready: /^Castaway party on 127\.0\.0\.1:(\d+)$/,
            })
        )
    } else if (wanted.length) throw Error('Castaway build missing')
    else {
        console.warn('Castaway fehlt. Spiel in ../castaway mit npm run build vorbereiten.')
    }
}
