import { request } from './profiles.ts'
import { Playback, type Film } from '../../../packages/engine-runtime/src/archive.ts'
import type { EngineRuntime } from '../../../packages/engine-runtime/src/engine-bridge.ts'
export async function playFilm(runtime: EngineRuntime, query: URLSearchParams, scene: string) {
    const film = await request<Film>('film', { id: query.get('player'), game: query.get('film') })
    if (film.scene !== scene) throw Error('Falsche Strecke')
    const player = new Playback(runtime, film)
    const footer = document.querySelector('footer')!
    footer.innerHTML =
        '<button id="toggle">Pause</button><input id="seek" aria-label="Zeit" type="range" min="0"><select aria-label="Tempo" id="speed"><option>0.25</option><option>0.5</option><option selected>1</option><option>2</option><option>4</option></select><select id="pov" aria-label="Perspektive"></select><button id="download">Export</button>'
    const pov = footer.querySelector<HTMLSelectElement>('#pov')!
    const speed = footer.querySelector<HTMLSelectElement>('#speed')!
    const seek = footer.querySelector('input')!
    const toggle = footer.querySelector('button')!
    const back = document.querySelector<HTMLButtonElement>('#pause')!
    back.textContent = 'Zurück'
    back.onclick = () => location.assign('?net')
    film.names.forEach((name) => pov.add(new Option(name)))
    let cursor = 0,
        last = performance.now(),
        paused = false
    seek.max = String(player.length)
    seek.oninput = () => {
        cursor = +seek.value
        player.seek(cursor)
    }
    toggle.onclick = () => {
        if (cursor >= player.length) {
            player.seek(0)
            cursor = 0
            paused = false
        } else paused = !paused
        toggle.textContent = paused ? 'Weiter' : 'Pause'
    }
    footer.querySelector<HTMLButtonElement>('#download')!.onclick = () => {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(new Blob([JSON.stringify(film)], { type: 'application/json' }))
        link.download = 'kern-' + query.get('film') + '.json'
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    }
    addEventListener('pagehide', (e) => {
        if (!e.persisted) player.dispose()
    })
    return {
        ready: true,
        names: film.names,
        connected: film.names.map(() => true),
        get seat() {
            return pov.selectedIndex
        },
        get game() {
            return player.match.game
        },
        sample() {
            const now = performance.now()
            if (!paused)
                cursor = Math.min(player.length, cursor + ((now - last) * film.hz * +speed.value) / 1000)
            last = now
            seek.value = String(Math.floor(cursor))
            if (cursor === player.length) {
                paused = true
                toggle.textContent = 'Nochmal'
            }
            return player.seek(cursor)
        },
    }
}
