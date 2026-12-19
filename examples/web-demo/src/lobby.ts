import { profilePicker, request, session } from './profiles.ts'
import type { EngineRuntime } from '../../../packages/engine-runtime/src/engine-bridge.ts'
import { Replica, type Trial } from '../../../packages/engine-runtime/src/network.ts'
import type { Input } from '../../../packages/engine-runtime/src/session.ts'

export function lobby(runtime: EngineRuntime, scene: Trial) {
    const panel = document.createElement('form')
    panel.className = 'rooms'
    panel.innerHTML = `<small>LOKAL · 2–4 SPIELER</small>
 <h2>Gemeinsam starten</h2>
 <div><div class="rates">
 <label>Simulation<select id="hz"><option value="60">60 Hz</option><option value="120">120 Hz</option></select></label>
 <label>Spielstände<select id="updates"><option value="10">10/s</option><option value="20" selected>20/s</option><option value="30">30/s</option><option value="60">60/s</option></select></label></div>
 <button type="button" id="quick">Schnellspiel</button> <button type="button" id="capacity">Serverstatus</button>
 <button type="button" id="create">Raum erstellen</button>
 <p>Oder denselben Modus in einem zweiten Fenster öffnen und den Code eingeben.</p>
 <input aria-label="Raumcode" maxlength="6" placeholder="Raumcode" required pattern="[a-fA-F0-9]{6}" autocomplete="off">
 <button id="join">Beitreten</button> <button type="button" id="watch">Zusehen</button></div>
 <output></output>
 <div id="results" hidden></div>
 <button type="button" id="closeRoom" hidden>Raum schließen</button>
 <button type="button" id="ready" hidden>Bereit</button>
 <button type="button" id="rematch" hidden>Revanche</button><button type="button" id="start" hidden>Alle starten</button>`
    document.body.append(panel)
    const stats = document.createElement('div')
    stats.id = 'netstats'
    stats.hidden = true
    stats.title = 'Bestätigter Tick · Vorhersage in Ticks · sanfte und direkte Korrekturen · abgeschlossene und angeforderte Neuabgleiche'
    document.body.append(stats)
    let hz = 60,
        updates = 20,
        stamp = 0,
        bytes = 0,
        ping = 0,
        load = 0,
        traffic = 0
    const controls = panel.querySelector('div')!
    const code = panel.querySelector('input')!
    panel.querySelector<HTMLButtonElement>('#watch')!.onclick = () => {
        if (code.reportValidity()) location.search = '?net&watch=' + code.value.toUpperCase()
    }
    const status = panel.querySelector('output')!
    const start = panel.querySelector<HTMLButtonElement>('#start')!
    const closeRoom = panel.querySelector<HTMLButtonElement>('#closeRoom')!
    const create = panel.querySelector<HTMLButtonElement>('#create')!
    const exit = document.querySelector<HTMLButtonElement>('#pause')!
    exit.textContent = 'Zurück'
    exit.disabled = false
    const ready = panel.querySelector<HTMLButtonElement>('#ready')!
    const rematch = panel.querySelector<HTMLButtonElement>('#rematch')!
    const results = panel.querySelector<HTMLDivElement>('#results')!
    // Separate same-origin frames share sessionStorage. Each history entry gets its own key.
    const key = history.state?.kernSeat ?? 'kern:' + scene + ':' + crypto.randomUUID()
    const profile = profilePicker(controls, key + ':profile')
    let names: string[] = []
    history.replaceState({ ...history.state, kernSeat: key }, '')
    let round = 0,
        received = false,
        isReady = false
    function remember() {
        try {
            if (ticket) sessionStorage.setItem(key, JSON.stringify(ticket))
            else sessionStorage.removeItem(key)
        } catch {
            /* storage disabled */
        }
    }
    exit.onclick = () => {
        stopped = true
        ticket = undefined
        remember()
        socket?.close(4000)
        location.reload()
    }
    for (const b of document.querySelectorAll<HTMLButtonElement>('footer button')) b.hidden = true
    const title = panel.querySelector('h2')!
    let socket: WebSocket | undefined, replica: Replica | undefined
    let ticket: { token: string; index: number; code: string } | undefined
    let connected: boolean[] = []
    let retries = 0,
        stopped = false
    let retry: number | undefined
    const emptyStats = () => ({ reconnects:0, corrections:0, snaps:0, recoveries:0, resyncs:0 })
    let prior = emptyStats()
    function showNetwork(r:Replica) {
        stats.hidden = false
        stats.dataset.state = r.done ? 'done' : r.recovering ? 'gap' : 'live'
        stats.dataset.tick = String(r.confirmed.tick)
        const state = r.done ? 'Endstand geprüft' : r.recovering ? 'Hole Spielstand nach' : received ? 'Synchron' : 'Warte auf Spielstand'
        stats.textContent = state + ' · Tick ' + r.confirmed.tick + ' · ' + hz + ' Hz · ' + updates +
            '/s · Ping ' + (ping ? Math.round(ping) + ' ms' : '–') + ' · Jitter ' + Math.round(r.jitter) +
            ' ms · Puffer ' + Math.round(r.bufferMs) + ' ms · ' + traffic.toFixed(1) + ' kB/s · Server ' +
            load.toFixed(2) + ' %\nVorlauf ' + r.predictionTicks + ' Ticks · Korrekturen ' + (prior.corrections+r.corrections) +
            ' sanft / ' + (prior.snaps+r.snaps) + ' direkt · Neuabgleich ' + (prior.recoveries+r.recoveries) +
            '/' + (prior.resyncs+r.resyncs) + ' · Wieder verbunden ' + prior.reconnects
    }
    // Independent of rendering: the first packet may be missing, or the game may have ended.
    const watchdog = window.setInterval(()=>{
        if (!replica || replica.done || socket?.readyState!==WebSocket.OPEN) return
        replica.pollStream(performance.now(),base=>socket!.send(JSON.stringify({type:'resync',round,base})))
        showNetwork(replica)
    },250)
    function reset(error: string) {
        prior = emptyStats()
        ticket = undefined
        remember()
        received = false
        ready.hidden = rematch.hidden = results.hidden = true
        socket?.close()
        socket = undefined
        replica?.dispose()
        replica = undefined
        stats.hidden = true
        status.textContent = error
        panel.hidden = controls.hidden = false
        closeRoom.hidden = start.hidden = true
        title.textContent = 'Gemeinsam starten'
    }
    function connect(type: 'quick' | 'create' | 'join' | 'resume') {
        if (stopped) return
        controls.hidden = true
        status.textContent = type === 'resume' ? 'Verbindung wird wiederhergestellt …' : 'Verbinde …'
        const ws = new WebSocket('ws://' + location.host + '/kern-room')
        let accepted = false,
            loadRound = 0
        socket = ws
        ws.binaryType = 'arraybuffer'
        ws.onopen = () =>
            ws.send(
                JSON.stringify({
                    type,
                    scene,
                    compact: 1,
                    profile: profile.value,
                    session: session(),
                    ...(type === 'create' || type === 'quick'
                        ? {
                              hz: Number(panel.querySelector<HTMLSelectElement>('#hz')!.value),
                              updates: Number(panel.querySelector<HTMLSelectElement>('#updates')!.value),
                          }
                        : {}),
                    code: ticket?.code ?? code.value.toUpperCase(),
                    token: ticket?.token,
                })
            )
        ws.onclose = () => {
            if (stopped || socket !== ws) return
            if (replica) {
                prior.corrections += replica.corrections
                prior.snaps += replica.snaps
                prior.recoveries += replica.recoveries
                prior.resyncs += replica.resyncs
            }
            received = false
            ready.hidden = rematch.hidden = results.hidden = true
            replica?.dispose()
            replica = undefined
            stats.hidden = true
            panel.hidden = false
            closeRoom.hidden = start.hidden = true
            if (!ticket || retries >= 150) return reset('Lokaler Server nicht erreichbar')
            status.textContent = 'Verbindung unterbrochen · neuer Versuch …'
            retry = window.setTimeout(
                () => connect('resume'),
                Math.min(4000, 400 * 2 ** Math.min(retries++, 4))
            )
        }
        ws.onmessage = (e) => {
            if (ws !== socket) return
            try {
                if (e.data instanceof ArrayBuffer) {
                    const now = performance.now()
                    bytes += e.data.byteLength
                    if (e.data.byteLength === 13) {
                        const reply = new DataView(e.data)
                        ping = now - reply.getFloat64(1, true)
                        load = reply.getFloat32(9, true)
                        return
                    }
                    if (!replica!.receiveStream(e.data, now, base =>
                        ws.send(JSON.stringify({type:'resync',round,base})))) return
                    received = true
                    panel.hidden = !replica!.done
                    if (replica!.done) {
                        showNetwork(replica!)
                        stats.dataset.hash = replica!.confirmed.hash
                        results.hidden = false
                        results.replaceChildren(
                            ...replica!.confirmed.standings
                                .sort((a, b) => a.rank - b.rank)
                                .map((row) => {
                                    const line = document.createElement('div')
                                    const index = replica!.confirmed.actors.indexOf(row.actor)
                                    const time =
                                        row.phase === 'won'
                                            ? (row.elapsed / hz).toFixed(2) + ' s'
                                            : row.phase === 'timeout'
                                              ? 'Zeit aus'
                                              : 'Blockiert'
                                    line.textContent =
                                        row.rank +
                                        '. ' +
                                        names[index] +
                                        (index === ticket!.index ? ' (Du)' : '') +
                                        ' · ' +
                                        row.score +
                                        ' Pkt. · ' +
                                        time
                                    return line
                                })
                        )
                    }
                    return
                }
                const msg = JSON.parse(e.data)
                if (msg.type === 'closed') return reset('Raum geschlossen')
                if (msg.type === 'error') {
                    if (accepted) {
                        status.textContent = msg.error
                        return
                    }
                    return reset(msg.error)
                }
                if (msg.type === 'seat') {
                    if (type==='resume') prior.reconnects++
                    accepted = true
                    ticket = msg
                    remember()
                    retries = 0
                    title.textContent = 'Raum ' + msg.code
                    exit.textContent = 'Verlassen'
                    return
                }
                if (msg.type !== 'lobby' || !ticket) return
                hz = msg.hz
                updates = msg.updates
                connected = msg.connected
                names = msg.names
                const n = connected.filter(Boolean).length
                if (round && round!==msg.round) prior = emptyStats()
                round = msg.round
                const host = ticket.index === msg.host
                closeRoom.hidden = !host || msg.paused || (msg.started && !msg.done)
                start.hidden = msg.started || !host
                start.textContent = msg.paused ? 'Runde fortsetzen' : 'Alle starten'
                start.disabled = msg.paused
                    ? !msg.canContinue
                    : n < 2 || n !== connected.length || !msg.ready.every(Boolean)
                rematch.hidden = !msg.done || !host
                ready.hidden = msg.started
                ready.disabled = !msg.loaded[ticket.index]
                isReady = msg.ready[ticket.index]
                ready.textContent = isReady ? 'Bereit ✓ · Zurücknehmen' : 'Bereit'
                if (!msg.started) {
                    if (replica) {
                        replica.dispose()
                        replica = undefined
                        received = false
                        stats.hidden = true
                    }
                    panel.hidden = false
                    results.hidden = true
                    if (!msg.loaded[ticket.index] && loadRound !== round) {
                        loadRound = round
                        ws.send(JSON.stringify({ type: 'loaded', scene, round }))
                    }
                }
                status.textContent =
                    (msg.paused ? 'Wiederhergestellt · Pause bei Tick ' + msg.checkpoint + ' · ' : '') +
                    'Du bist P' +
                    (ticket.index + 1) +
                    (names[ticket.index] === 'P' + (ticket.index + 1) ? '' : ' · ' + names[ticket.index]) +
                    ' · ' +
                    n +
                    '/4 verbunden · ' +
                    hz +
                    ' Hz · ' +
                    updates +
                    '/s' +
                    ' · Runde ' +
                    round +
                    (msg.listed ? ' · Schnellspiel' : '') +
                    (host ? ' · Du leitest' : ' · Leitung P' + (msg.host + 1)) +
                    (msg.started
                        ? ''
                        : ' · ' +
                          msg.ready.filter(Boolean).length +
                          '/' +
                          (msg.paused ? n : connected.length) +
                          ' bereit')
                if (msg.started && !replica) {
                    delete stats.dataset.hash
                    stamp = performance.now()
                    bytes = ping = load = traffic = 0
                    replica = new Replica(runtime, scene, connected.length, ticket.index, hz)
                }
            } catch (err) {
                reset((err as Error).message)
            }
        }
    }
    panel.querySelector<HTMLButtonElement>('#quick')!.onclick = () => connect('quick')
    panel.querySelector<HTMLButtonElement>('#capacity')!.onclick = async () => {
        try {
            const info = await request<{ rooms: number; players: number; watchers: number; open: number }>(
                'status'
            )
            if (!controls.hidden)
                status.textContent =
                    info.rooms +
                    '/16 Räume · ' +
                    info.open +
                    ' offen für Schnellspiel · ' +
                    info.players +
                    ' Spieler · ' +
                    info.watchers +
                    ' Zuschauer'
        } catch {
            if (!controls.hidden) status.textContent = 'Server nicht erreichbar'
        }
    }
    closeRoom.onclick = () => {
        if (confirm('Raum für alle schließen?')) socket?.send(JSON.stringify({ type: 'closeRoom', round }))
    }
    create.onclick = () => connect('create')
    panel.onsubmit = (e) => {
        e.preventDefault()
        connect('join')
    }
    ready.onclick = () => {
        ready.disabled = true
        socket?.send(JSON.stringify({ type: 'ready', round, ready: !isReady }))
    }
    rematch.onclick = () => socket?.send(JSON.stringify({ type: 'rematch', round }))
    start.onclick = () => {
        start.disabled = true
        socket?.send(JSON.stringify({ type: 'start', round }))
    }
    try {
        const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null')
        if (saved?.code && saved?.token) {
            ticket = saved
            connect('resume')
        }
    } catch {
        /* fresh lobby */
    }
    addEventListener('pagehide', (e) => {
        if (e.persisted) return
        stopped = true
        clearTimeout(retry)
        clearInterval(watchdog)
        socket?.close()
        replica?.dispose()
    })
    return {
        get ready() {
            return received && !!replica
        },
        get seat() {
            return ticket!.index
        },
        get names() {
            return names
        },
        get connected() {
            return connected
        },
        get game() {
            return replica!.confirmed
        },
        sample(input: Input) {
            const now = performance.now()
            if (now - stamp >= 500 && socket?.readyState === WebSocket.OPEN && !replica!.done) {
                traffic = bytes / (now - stamp)
                stamp = now
                const echo = new DataView(new ArrayBuffer(9))
                echo.setUint8(0, 1)
                echo.setFloat64(1, now, true)
                socket.send(echo.buffer)
                bytes = 9
            }
            return replica!.sample(input, now, (data) => {
                if (socket?.readyState === WebSocket.OPEN) {
                    socket.send(data)
                    bytes += data.byteLength
                }
            })
        },
    }
}
