// This test-only HTTP wrapper is never registered in the production server.
import { localServer } from './server.mjs'
import { once } from 'node:events'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

async function exercise() {
    const clients = []
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    const headers = { 'x-kern-test': new URLSearchParams(location.search).get('kern-test') }
    const wait = async (test, label) => {
        const until = performance.now() + 15000
        while (!test()) {
            if (performance.now() > until)
                throw Error(label + ' ' + clients.map((c) => c.querySelector('output')?.textContent))
            await sleep(50)
        }
    }
    const result = { scene: 'character', ok: false }
    try {
        for (let i = 0; i < 2; i++) {
            const frame = document.createElement('iframe')
            frame.width = 435
            frame.height = 460
            frame.src = '/parcours.html?net'
            document.body.append(frame)
            await new Promise((resolve) => (frame.onload = resolve))
            clients.push(frame.contentDocument)
        }
        const [a, b] = clients
        await wait(() => clients.every((c) => c.querySelector('#create')), 'init')
        a.querySelector('#new-profile').click()
        const action = a.querySelector('#account-action')
        action.value = 'register'
        action.dispatchEvent(new Event('change'))
        a.querySelector('#password').value = crypto.randomUUID()
        a.querySelector('#nickname').value = 'Ada'
        a.querySelector('#save-profile').click()
        await wait(() => a.querySelector('#profile').value, 'profile')
        const id = a.querySelector('#profile').value
        a.querySelector('#hz').value = '120'
        a.querySelector('#quick').click()
        await wait(() => a.querySelector('h2').textContent.startsWith('Raum '), 'create')
        const title = a.querySelector('h2').textContent
        b.querySelector('#hz').value = '120'
        b.querySelector('#quick').click()
        async function start() {
            await wait(
                () =>
                    clients.every(
                        (c) => !c.querySelector('#ready').hidden && !c.querySelector('#ready').disabled
                    ),
                'ready'
            )
            clients.forEach((c) => c.querySelector('#ready').click())
            await wait(() => !a.querySelector('#start').disabled, 'start')
            a.querySelector('#start').click()
            await wait(
                () =>
                    clients.every(
                        (c) =>
                            c.querySelector('.rooms').hidden &&
                            c.querySelector('aside').textContent.startsWith('Tor ')
                    ),
                'run'
            )
            clients.forEach((c) =>
                c.defaultView.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }))
            )
        }
        await start()
        await wait(() => clients.every((c) => c.querySelector('progress').value >= 1), 'goal')
        await fetch('/restart', { method: 'POST', headers })
        await wait(
            () => clients.every((c) => c.querySelector('output').textContent.includes('Pause bei Tick')),
            'auto resume'
        )
        const tick = (c) => Number(c.querySelector('output').textContent.match(/Tick (\d+)/)?.[1])
        const saved = tick(a)
        await sleep(600)
        if (
            !(saved > 240) ||
            clients.some((c) => c.querySelector('h2').textContent !== title || tick(c) !== saved) ||
            !a.querySelector('#start').disabled
        )
            throw Error('wrong restored lobby')
        const observer = document.createElement('iframe')
        observer.src = '/parcours.html?net&watch=' + title.split(' ')[1]
        document.body.append(observer)
        await wait(() => observer.contentDocument.querySelector('#pov')?.options.length === 2, 'spectator')
        observer.contentDocument.querySelector('#pov').selectedIndex = 1
        observer.contentDocument.querySelector('#speed').value = 'top'
        await start()
        await wait(() => observer.contentDocument.querySelector('progress')?.value >= 1, 'live progress')
        observer.remove()
        await wait(
            () =>
                clients.every(
                    (c) =>
                        c.querySelector('#results').children.length === 2 &&
                        c.querySelector('progress').value === 4
                ),
            'finish'
        )
        const standings = (c) =>
            Array.from(c.querySelector('#results').children, (row) =>
                row.textContent.replace(' (Du)', '')
            ).join('|')
        if (clients.some((c) => standings(c) !== standings(a))) throw Error('different standings')
        if (!a.querySelector('#ranking').textContent.includes('Ada') || !standings(b).includes('Ada'))
            throw Error('name lost')
        const w = a.defaultView
        a.querySelector('#pause').click()
        await wait(
            () => w.document !== a && w.document.querySelector('#profile')?.value === id,
            'selected profile'
        )
        const page = w.document
        page.querySelector('#history').click()
        await wait(() => page.querySelectorAll('tbody tr').length === 1, 'one saved result')
        if (!page.querySelector('#summary').textContent.includes('400 Punkte')) throw Error('points')
        const replayUrl = page.querySelector('tbody a').href
        const mode = page.querySelector('#filter-mode')
        mode.value = 'racing'
        mode.dispatchEvent(new Event('change'))
        await wait(() => page.querySelector('[role=status]').textContent.includes('Keine Runden'), 'mode')
        mode.value = 'character'
        mode.dispatchEvent(new Event('change'))
        await wait(() => page.querySelectorAll('tbody tr').length === 1, 'history')
        const from = page.querySelector('#from')
        from.value = '2099-01-01'
        from.dispatchEvent(new Event('change'))
        await wait(() => page.querySelector('[role=status]').textContent.includes('Keine Runden'), 'date')
        w.location.href = replayUrl
        await wait(() => w.document.querySelector('#seek'), 'open replay')
        const doc = w.document
        doc.querySelector('#toggle').click()
        doc.querySelector('#pov').selectedIndex = 1
        const seek = doc.querySelector('#seek')
        seek.value = seek.max
        seek.dispatchEvent(new Event('input'))
        await wait(
            () =>
                doc.querySelector('#toggle').textContent === 'Nochmal' &&
                doc.querySelector('progress').value === 4,
            'verified replay'
        )
        Object.assign(result, {
            ok: true,
            saved,
            spectator: true,
            account: true,
            profile: true,
            playback: true,
        })
    } catch (err) {
        result.error = String(err)
    }
    await fetch('/result', { method: 'POST', headers, body: JSON.stringify(result) })
}

export async function recoveryBrowser(profile, token, receive) {
    const path = join(profile, 'recovery.sqlite')
    let server
    async function launch(port) {
        server = await localServer(port, path)
        const [serve] = server.listeners('request')
        server.removeListener('request', serve)
        server.on('request', (req, res) => {
            if (req.url.startsWith('/recovery.html?')) {
                res.setHeader('Content-Type', 'text/html; charset=utf-8')
                return res.end('<!doctype html><body><script>(' + exercise.toString() + ')()</script>')
            }
            if (!['/restart', '/result'].includes(req.url)) return serve(req, res)
            if (req.method !== 'POST' || req.headers['x-kern-test'] !== token) return res.writeHead(403).end()
            if (req.url === '/result') {
                let body = ''
                req.on('data', (data) => {
                    if (body.length < 5000) body += data
                })
                req.on('end', () => {
                    res.end('ok')
                    receive(body)
                })
                return
            }
            const previousPort = server.address().port
            res.end('ok')
            const closed = once(server, 'close')
            server.shutdown()
            closed
                .then(() => delay(750))
                .then(() => launch(previousPort))
                .catch((error) => receive(JSON.stringify({ error: String(error) })))
        })
    }
    await launch(0)
    return { port: server.address().port, stop: () => server.shutdown() }
}
