import { createServer, request } from 'node:http'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { listen } from '../../racing/server/online.mjs'
import sirv from 'sirv'
import { collector, monitor, serverReadings, enabled } from './ops-bridge.mjs'

const env = process.env,
    bridge = randomBytes(32).toString('hex')
const storage = readFileSync('platform/storage.js', 'utf8').replace(/^\uFEFF/, '')
const api = 'http://127.0.0.1:5191/internal/games/'
const secrets = { apex: env.APEX_KEY, riptide: env.RIPTIDE_KEY }
async function call(game, path, token, body, retry = false, traceparent) {
    const span = collector.start('game.' + path, { gameId: game, retry, traceparent })
    try {
        const res = await fetch(api + game + '/' + path, {
            method: body === undefined ? 'GET' : path === 'progress' ? 'PUT' : 'POST',
            headers: {
                traceparent: span.traceparent,
                authorization: 'Bearer ' + secrets[game],
                'content-type': 'application/json',
                ...(token ? { 'x-game-session': token } : {}),
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(5000),
            redirect: 'error',
        })
        span.end({ statusCode: res.status })
        if (!res.ok) throw Object.assign(Error('Hoprift ' + path), { status: res.status })
        return await res.json()
    } catch (error) {
        span.end({ error })
        throw error
    }
}
async function report(game, event) {
    const achievements = [event.won ? 'Sieg' : 'Im Ziel']
    for (let i = 0; i < 4; i++) {
        try {
            return await call(game, 'result', null, { ...event, achievements }, i > 0)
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
async function body(req) {
    const parts = []
    let size = 0
    for await (const part of req) {
        size += part.length
        if (size > 128 * 1024) throw Object.assign(Error(), { status: 413 })
        parts.push(part)
    }
    return Buffer.concat(parts).toString()
}
function serve(game, origin, dir, upstream) {
    const url = new URL(origin),
        sessions = new Map()
    const metrics = monitor(game, sessions)
    const files = sirv(dir, { extensions: [], single: false }),
        html = readFileSync(resolve(dir, 'index.html'), 'utf8')
    const cookie = 'hoprift_' + game
    const get = (req) =>
        sessions.get(
            req.headers.cookie
                ?.split(/;\s*/)
                .find((x) => x.startsWith(cookie + '='))
                ?.slice(cookie.length + 1),
        )
    const headers = (s) => ({
        'x-hoprift-player': s.player,
        'x-hoprift-bridge': bridge,
        origin: game === 'apex' ? upstream : origin,
    })
    function revoke(key, s) {
        sessions.delete(key)
        for (const socket of s.sockets) socket.destroy()
    }
    setInterval(() => {
        for (const [key, s] of sessions) {
            if (Date.now() > s.until) revoke(key, s)
            else if (s.sockets.size) call(game, 'progress', s.session).catch(() => revoke(key, s))
        }
    }, 15000).unref()
    async function handle(req, res) {
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('X-Frame-Options', 'DENY')
        res.setHeader('Referrer-Policy', 'no-referrer')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        if (req.headers.host !== url.host) return res.writeHead(403).end()
        const path = req.url.split('?')[0]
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
        if (!s || Date.now() > s.until)
            return res
                .writeHead(401, { 'content-type': 'text/html;charset=utf-8' })
                .end(
                    '<a href="' +
                        env.HOPRIFT_ORIGIN +
                        '/?play=' +
                        game +
                        '">Über Hoprift anmelden und spielen</a>',
                )
        if (path === '/hoprift/metrics' && metrics) {
            if (
                req.method !== 'POST' ||
                req.headers.origin !== origin ||
                req.headers['x-hoprift-tab'] !== s.nonce
            )
                return res.writeHead(403).end()
            const now = Date.now()
            if (now - (s.reading?.at ?? 0) < 5000) return res.writeHead(429).end()
            const input = JSON.parse(await body(req))
            if (
                !Number.isFinite(input?.fps) ||
                input.fps < 0 ||
                input.fps > 1000 ||
                (input.lossPct !== undefined &&
                    (!Number.isFinite(input.lossPct) || input.lossPct < 0 || input.lossPct > 100))
            )
                return res.writeHead(400).end()
            s.reading = { at: now, fps: input.fps, lossPct: input.lossPct }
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
                save ? JSON.parse(await body(req)) : undefined,
                false,
                req.headers.traceparent,
            )
            return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(data))
        }
        if (
            game === 'apex' &&
            req.method === 'POST' &&
            path === '/party-ticket' &&
            req.headers.origin === origin &&
            req.headers['x-kern'] === '45'
        ) {
            await call(game, 'progress', s.session)
            const ticket = await fetch(upstream + path, {
                method: 'POST',
                headers: { ...headers(s), 'x-kern': '45' },
            })
            return res.writeHead(ticket.status).end(await ticket.text())
        }
        if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end()
        if (path === '/' || path === '/index.html') {
            const progress = await call(game, 'progress', s.session)
            const args = JSON.stringify([progress, s.nonce, enabled]).replaceAll('<', '\\u003c')
            const boot = '<script>(' + storage + ')(...JSON.parse(' + JSON.stringify(args) + '))</script>'
            return res
                .writeHead(200, { 'content-type': 'text/html;charset=utf-8' })
                .end(html.replace('<head>', () => '<head>' + boot))
        }
        if (path.endsWith('.html')) return res.writeHead(404).end()
        files(req, res)
    }
    const server = createServer((req, res) =>
        handle(req, res).catch((e) => {
            if (!res.headersSent) res.writeHead(e.status ?? (e instanceof SyntaxError ? 400 : 503))
            res.end('Bitte erneut über Hoprift starten.')
        }),
    )
    server.on('upgrade', async (req, socket, head) => {
        socket.on('error', () => socket.destroy())
        const s = get(req)
        if (
            !s ||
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
            const proxy = request(upstream + '/party-ws', { headers: h })
            proxy
                .on('error', () => socket.destroy())
                .on('response', (r) => {
                    r.resume()
                    socket.destroy()
                })
            proxy.on('upgrade', (r, peer, rest) => {
                if (socket.destroyed) return peer.destroy()
                s.sockets.add(socket)
                metrics?.opened(socket)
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
                        '\r\n\r\n',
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
    server.listen(Number(url.port), '127.0.0.1', () => console.log(game, origin))
}

const racing = await listen({
    bridge,
    file: resolve('.engine/hoprift/racing.sqlite'),
    readings: enabled ? (stats) => serverReadings('apex', stats) : undefined,
    report(room) {
        for (const p of room.players)
            if (p.account && p.place)
                void report('apex', {
                    player: p.account,
                    match_id: room.run,
                    duration_ms:
                        Number.isFinite(p.time) && p.time > 0 ? Math.round(p.time * 1000) : undefined,
                    score: p.earned,
                    won: p.place === 1,
                })
    },
})
serve('apex', env.APEX_ORIGIN, '../racing/dist', racing.origin)
const shooter = spawn(
    resolve('.engine/hoprift/shooter/debug/riptide-party' + (process.platform === 'win32' ? '.exe' : '')),
    [],
    {
        env: {
            SystemRoot: env.SystemRoot,
            PORT: '0',
            BIND_HOST: '127.0.0.1',
            HOPRIFT_BRIDGE: bridge,
            RIPTIDE_ORIGIN: env.RIPTIDE_ORIGIN,
            HOPRIFT_OPS: enabled ? '1' : '0',
        },
        stdio: ['ignore', 'pipe', 'inherit'],
    },
)
process.on('exit', () => shooter.kill())
process.on('disconnect', () => process.exit(0))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0))
shooter.on('exit', () => process.exit(1))
createInterface({ input: shooter.stdout }).on('line', (line) => {
    const port = /^Riptide party on 127\.0\.0\.1:(\d+)$/.exec(line)?.[1]
    if (port) serve('riptide', env.RIPTIDE_ORIGIN, '../shooter/dist', 'http://127.0.0.1:' + port)
    if (line.startsWith('HOPRIFT_OPS '))
        serverReadings('riptide', JSON.parse(line.slice('HOPRIFT_OPS '.length)))
    if (line.startsWith('HOPRIFT_RESULT '))
        void report('riptide', JSON.parse(line.slice('HOPRIFT_RESULT '.length)))
})
