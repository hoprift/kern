import type { EngineRuntime } from '../../../packages/engine-runtime/src/engine-bridge.ts'
import { Replica, type Trial } from '../../../packages/engine-runtime/src/network.ts'
import type { Input } from '../../../packages/engine-runtime/src/session.ts'

export function lobby(runtime: EngineRuntime, scene: Trial) {
    const panel = document.createElement('form')
    panel.className = 'rooms'
    panel.innerHTML = `<small>LOKAL · 2–4 SPIELER</small>
 <h2>Gemeinsam starten</h2>
 <div><button type="button" id="create">Raum erstellen</button>
 <p>Oder denselben Modus in einem zweiten Fenster öffnen und den Code eingeben.</p>
 <input aria-label="Raumcode" maxlength="6" placeholder="Raumcode" required pattern="[a-fA-F0-9]{6}" autocomplete="off">
 <button id="join">Beitreten</button></div>
 <output></output><button type="button" id="start" hidden>Alle starten</button>`
    document.body.append(panel)
    const controls = panel.querySelector('div')!
    const code = panel.querySelector('input')!
    const status = panel.querySelector('output')!
    const start = panel.querySelector<HTMLButtonElement>('#start')!
    const create = panel.querySelector<HTMLButtonElement>('#create')!
    const exit = document.querySelector<HTMLButtonElement>('#pause')!
    exit.textContent = 'Zurück'
    exit.disabled = false
    exit.onclick = () => location.reload()
    for (const b of document.querySelectorAll<HTMLButtonElement>('footer button')) b.hidden = true
    const title = panel.querySelector('h2')!
    let socket: WebSocket | undefined, replica: Replica | undefined
    let ticket: { token: string; index: number; code: string } | undefined
    let connected: boolean[] = []
    let retries = 0,
        stopped = false
    let retry: number | undefined
    function reset(error: string) {
        ticket = undefined
        socket?.close()
        socket = undefined
        replica?.dispose()
        replica = undefined
        status.textContent = error
        panel.hidden = controls.hidden = false
        start.hidden = true
        title.textContent = 'Gemeinsam starten'
    }
    function connect(type: 'create' | 'join' | 'resume') {
        if (stopped) return
        controls.hidden = true
        status.textContent = type === 'resume' ? 'Verbindung wird wiederhergestellt …' : 'Verbinde …'
        const ws = new WebSocket('ws://' + location.host + '/kern-room')
        socket = ws
        ws.binaryType = 'arraybuffer'
        ws.onopen = () =>
            ws.send(
                JSON.stringify({
                    type,
                    scene,
                    code: ticket?.code ?? code.value.toUpperCase(),
                    token: ticket?.token,
                })
            )
        ws.onclose = () => {
            if (stopped || socket !== ws) return
            replica?.dispose()
            replica = undefined
            panel.hidden = false
            start.hidden = true
            if (!ticket || retries >= 8) return reset('Lokaler Server nicht erreichbar')
            status.textContent = 'Verbindung unterbrochen · neuer Versuch …'
            retry = window.setTimeout(() => connect('resume'), Math.min(4000, 400 * 2 ** retries++))
        }
        ws.onmessage = (e) => {
            if (ws !== socket) return
            try {
                if (e.data instanceof ArrayBuffer) {
                    replica!.receive(e.data, performance.now())
                    panel.hidden = true
                    return
                }
                const msg = JSON.parse(e.data)
                if (msg.type === 'error') return reset(msg.error)
                if (msg.type === 'seat') {
                    ticket = msg
                    retries = 0
                    title.textContent = 'Raum ' + msg.code
                    exit.textContent = 'Verlassen'
                    return
                }
                if (msg.type !== 'lobby' || !ticket) return
                connected = msg.connected
                const n = connected.filter(Boolean).length
                start.hidden = msg.started || ticket.index !== 0
                start.disabled = n < 2 || n !== connected.length
                status.textContent =
                    'Du bist P' +
                    (ticket.index + 1) +
                    ' · ' +
                    n +
                    '/4 verbunden' +
                    (ticket.index ? ' · Warte auf P1' : '')
                if (msg.started && !replica)
                    replica = new Replica(runtime, scene, connected.length, ticket.index)
            } catch (err) {
                reset((err as Error).message)
            }
        }
    }
    create.onclick = () => connect('create')
    panel.onsubmit = (e) => {
        e.preventDefault()
        connect('join')
    }
    start.onclick = () => {
        start.disabled = true
        socket?.send(JSON.stringify({ type: 'start' }))
    }
    addEventListener('pagehide', (e) => {
        if (e.persisted) return
        stopped = true
        clearTimeout(retry)
        socket?.close()
        replica?.dispose()
    })
    return {
        get ready() {
            return panel.hidden && !!replica
        },
        get seat() {
            return ticket!.index
        },
        get connected() {
            return connected
        },
        get game() {
            return replica!.confirmed
        },
        sample(input: Input) {
            return replica!.sample(input, performance.now(), (data) => {
                if (socket?.readyState === WebSocket.OPEN) socket.send(data)
            })
        },
    }
}
