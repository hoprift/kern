import type { EngineRuntime } from '../../../packages/engine-runtime/src/engine-bridge.ts'
import { Replica, type Trial } from '../../../packages/engine-runtime/src/network.ts'

export function observe(runtime: EngineRuntime, code: string, scene: Trial) {
    const ws = new WebSocket('ws://' + location.host + '/kern-room')
    const footer = document.querySelector('footer')!
    footer.innerHTML =
        '<b>LIVE</b><span>Verbinde …</span><select id="pov" aria-label="Spieler"></select><select id="speed" aria-label="Kamera"><option value="follow">Verfolgen</option><option value="top">Von oben</option><option value="side">Seite</option></select>'
    const info = footer.querySelector('span')!,
        pov = footer.querySelector('select')!,
        camera = footer.querySelector<HTMLSelectElement>('#speed')!
    const back = document.querySelector<HTMLButtonElement>('#pause')!
    back.textContent = 'Zurück'
    back.onclick = () => (location.search = '?net')
    let replica: Replica | undefined,
        names: string[] = [],
        connected: boolean[] = [],
        received = false
    ws.binaryType = 'arraybuffer'
    ws.onopen = () => ws.send(JSON.stringify({ type: 'watch', code, scene, compact: 1 }))
    ws.onmessage = (e) => {
        try {
            if (e.data instanceof ArrayBuffer) {
                replica!.receive(e.data, performance.now())
                received = true
                return
            }
            const msg = JSON.parse(e.data)
            if (msg.type === 'error') {
                info.textContent = msg.error
                return
            }
            if (msg.type !== 'lobby') return
            connected = msg.connected
            names = msg.names
            const index = pov.selectedIndex
            pov.replaceChildren(...names.map((name) => new Option(name)))
            pov.selectedIndex = Math.min(names.length - 1, Math.max(0, index))
            info.textContent =
                code +
                ' · ' +
                (msg.done ? 'Endstand' : msg.started ? 'Runde ' + msg.round : 'Warte auf Start')
            if (msg.started) replica ??= new Replica(runtime, scene, names.length, 0, msg.hz)
            else {
                replica?.dispose()
                replica = undefined
                received = false
            }
        } catch {
            info.textContent = 'Übertragung fehlerhaft'
            ws.close()
        }
    }
    ws.onclose = () => {
        info.textContent = 'Übertragung beendet'
    }
    addEventListener('pagehide', (e) => {
        if (!e.persisted) {
            ws.close()
            replica?.dispose()
        }
    })
    return {
        get ready() {
            return received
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
        get seat() {
            return pov.selectedIndex
        },
        get camera() {
            return camera.value
        },
        sample() {
            return replica!.spectate(performance.now())
        },
    }
}
