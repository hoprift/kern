// Executed only by the preview test harness. Each iframe loads the production app,
// its own WASM instance and a real socket. Delay is injected outside the client.
export async function checkNetwork() {
    const query = new URLSearchParams(location.search)
    const scene = query.get('scene')
    const hz = query.has('network120') ? 120 : 60
    const updates = 20
    const result = { scene, hz, updates, ok: false }
    const clients = []
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    const wait = async (test, label, ms = 12000) => {
        const deadline = performance.now() + ms
        while (!test()) {
            if (performance.now() > deadline)
                throw Error(
                    label +
                        ' ' +
                        JSON.stringify(
                            clients.map((c) => [
                                c.tick,
                                c.errors,
                                c.doc.querySelector('output')?.textContent,
                                c.doc.querySelector('aside')?.textContent,
                            ])
                        )
                )
            await sleep(50)
        }
    }
    try {
        for (let i = 0; i < 4; i++) {
            const iframe = document.createElement('iframe')
            iframe.width = 445
            iframe.height = 245
            iframe.src = (scene === 'racing' ? '/sprint' : '/parcours') + '.html?net'
            document.body.append(iframe)
            await new Promise((resolve) => (iframe.onload = resolve))
            const w = iframe.contentWindow
            const c = { doc: w.document, w, errors: [], seats: [], tick: 0 }
            clients.push(c)
            w.addEventListener('error', (e) => c.errors.push(e.message))
            w.WebSocket = class extends w.WebSocket {
                constructor(...args) {
                    super(...args)
                    c.ws = this
                }
                send(data) {
                    if (typeof data === 'string') {
                        const message = JSON.parse(data)
                        // Keep one legacy peer for the independent position check.
                        if (i === 0 && message.compact === 1) {
                            delete message.compact
                            data = JSON.stringify(message)
                        }
                        if (message.type === 'resync') c.resync = true
                    }
                    setTimeout(() => {
                        if (this.readyState === 1) super.send(data)
                    }, 60)
                }
                set onmessage(handler) {
                    let queue = Promise.resolve(),
                        index = 0
                    super.onmessage = (e) => {
                        // WebSocket preserves message order, including packets due together.
                        const ready = sleep([40, 80, 60][index++ % 3])
                        queue = queue
                            .then(() => ready)
                            .then(() => {
                                if (this !== c.ws || this.readyState !== 1) return
                                if (typeof e.data === 'string') {
                                    const msg = JSON.parse(e.data)
                                    if (msg.type === 'lobby' && (msg.hz !== hz || msg.updates !== updates))
                                        c.errors.push('rate')
                                    if (msg.type === 'seat') c.seats.push([msg.code, msg.index])
                                } else {
                                    const data = new DataView(e.data)
                                    if (data.byteLength === 13) {
                                        c.load = data.getFloat32(9, true)
                                        return handler(e)
                                    }
                                    const compact = !!(data.getUint32(4,true) >>> 31)
                                    if (compact !== (i !== 0)) c.errors.push('packet format')
                                    if (i === 3 && !c.dropped && data.getUint32(0,true) >= hz) {
                                        c.dropped = true
                                        return
                                    }
                                    c.tick = data.getUint32(0, true)
                                    c.hash = data.getBigUint64(8, true).toString(16)
                                    if (!compact) c.z = data.getFloat32(16 + 16 + 28 + 8, true)
                                }
                                handler(e)
                            })
                    }
                }
            }
            await wait(() => c.doc.querySelector('#create'), 'lobby')
        }
        const [a, b] = clients
        a.doc.querySelector('#hz').value = String(hz)
        a.doc.querySelector('#updates').value = String(updates)
        a.doc.querySelector('#create').click()
        await wait(() => a.seats.length, 'create')
        for (const guest of clients.slice(1)) {
            guest.doc.querySelector('.rooms input').value = a.seats[0][0]
            guest.doc.querySelector('#join').click()
            await wait(() => guest.seats.length, 'join')
        }
        async function confirm(group) {
            await wait(
                () =>
                    group.every((c) => {
                        const btn = c.doc.querySelector('#ready')
                        return btn && !btn.hidden && !btn.disabled
                    }),
                'loaded'
            )
            for (const c of group) c.doc.querySelector('#ready').click()
        }
        if (!a.doc.querySelector('#start').disabled) throw Error('premature start')
        await confirm(clients)
        await wait(
            () =>
                !a.doc.querySelector('#start').disabled &&
                a.doc.querySelector('output').textContent.includes('4/4'),
            'full room'
        )
        a.doc.querySelector('#start').click()
        await wait(() => clients.every((c) => c.tick >= 2 * hz + 3), 'countdown')
        const initial = a.z
        for (const c of clients) c.w.dispatchEvent(new c.w.KeyboardEvent('keydown', { code: 'KeyW' }))
        await wait(() => Math.abs(a.z - initial) > 0.3, 'movement')
        const before = b.tick
        b.ws.close()
        await wait(
            () => b.seats.length === 2 && b.tick > before && b.doc.querySelector('.rooms').hidden,
            'resume'
        )
        if (JSON.stringify(b.seats[0]) !== JSON.stringify(b.seats[1])) throw Error('seat changed')
        for (const c of clients) c.w.dispatchEvent(new c.w.KeyboardEvent('keydown', { code: 'KeyW' }))
        await wait(
            () => clients.every((c) => c.doc.querySelector('aside').textContent.startsWith('Platz ')),
            'finish',
            42000
        )
        if (
            !a.hash || !clients[3].resync ||
            clients.some(
                (c) =>
                    a.hash !== c.hash ||
                    a.tick !== c.tick ||
                    !Number.isFinite(c.load) ||
                    !c.doc.querySelector('#netstats').textContent.includes(hz + ' Hz') ||
                    c.errors.length ||
                    c.doc.querySelector('#results').children.length !== 4
            )
        )
            throw Error('final state')
        const endTick = a.tick,
            endHash = a.hash
        const originalCode = a.seats[0][0]
        // A permanent departure must transfer control without restarting the server.
        a.doc.querySelector('#pause').click()
        await wait(() => !b.doc.querySelector('#rematch').hidden, 'host transfer')
        b.doc.querySelector('#rematch').click()
        await wait(
            () =>
                b.doc.querySelector('output').textContent.includes('3/4') &&
                b.doc.querySelector('output').textContent.includes('Runde 2'),
            'next lobby'
        )
        await confirm(clients.slice(1))
        await wait(() => !b.doc.querySelector('#start').disabled, 'new host start')
        b.doc.querySelector('#start').click()
        await wait(() => b.tick > 0 && b.tick < endTick && b.doc.querySelector('.rooms').hidden, 'rematch')
        const guest = clients[2]
        await wait(() => guest.doc.querySelector('.rooms').hidden, 'guest rematch')
        const oldDoc = guest.doc
        guest.w.location.reload()
        await wait(
            () => guest.w.document !== oldDoc && guest.w.document.querySelector('.rooms')?.hidden,
            'reload'
        )
        guest.doc = guest.w.document
        await wait(
            () =>
                guest.doc.querySelector('output').textContent.includes('Du bist P2') &&
                guest.doc.querySelector('h2').textContent.includes(originalCode) &&
                guest.doc.querySelector('aside').textContent.includes('Tor'),
            'restore seat and game'
        )
        Object.assign(result, {
            mixedFormats: true,
            repairedGap: true,
            rematch: true,
            hostTransfer: true,
            reload: true,
            ok: true,
            clients: clients.length,
            outboundMs: 60,
            inboundMs: [40, 80, 60],
            stats: a.doc.querySelector('#netstats').textContent,
            before,
            resumed: b.seats[1][1] + 1,
            tick: endTick,
            hash: endHash,
        })
    } catch (err) {
        result.error = String(err)
    }
    await fetch('/__kern_result', {
        method: 'POST',
        headers: { 'x-kern-test': query.get('kern-test') },
        body: JSON.stringify(result),
    })
}
