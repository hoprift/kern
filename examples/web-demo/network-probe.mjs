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
                                    c.tick = data.getUint32(0, true)
                                    c.hash = data.getBigUint64(8, true).toString(16)
                                    c.z = data.getFloat32(16 + 16 + 28 + 8, true)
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
            !a.hash ||
            clients.some(
                (c) =>
                    a.hash !== c.hash ||
                    a.tick !== c.tick ||
                    !Number.isFinite(c.load) ||
                    !c.doc.querySelector('#netstats').textContent.includes(hz + ' Hz') ||
                    c.errors.length ||
                    !c.doc.querySelector('.rooms').hidden
            )
        )
            throw Error('final state')
        Object.assign(result, {
            ok: true,
            clients: clients.length,
            outboundMs: 60,
            inboundMs: [40, 80, 60],
            stats: a.doc.querySelector('#netstats').textContent,
            before,
            resumed: b.seats[1][1] + 1,
            tick: a.tick,
            hash: a.hash,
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
