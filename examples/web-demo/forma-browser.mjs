// Injected only into the local browser test page, before loading the playground.
export async function checkForma() {
    // SwiftShader can fail its default-framebuffer multisample resolve
    // during readback. Only this injected pixel probe requests single sampling.
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (kind, options, ...args) {
        return getContext.call(this, kind, kind === 'webgl2' ? {...options, antialias:false} : options, ...args)
    }
    const errors = []
    const log = console.error
    console.error = (...args) => {
        errors.push(args.join(' ').slice(0, 200))
        log(...args)
    }
    addEventListener('error', (e) => errors.push(e.message ?? e.target.src), true)
    addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)))
    const before = window.fetch
    window.fetch = async (...args) => {
        const res = await before(...args)
        if (!res.ok) errors.push(res.status + ' ' + res.url)
        return res
    }
    const result = { scene: 'forma', ok: false, errors, visits: [] }
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const wait = async (ready) => {
        const start = performance.now()
        while (!ready()) {
            if (performance.now() - start > 30000 || document.querySelector('.section.error'))
                throw Error(document.querySelector('.section.error')?.textContent ?? 'Timeout')
            await frame()
        }
    }
    try {
        await wait(() => window.playground?.scene)
        const pg = window.playground
        const { renderer, scene, camera, debug } = pg.viewport
        const previous = []
        for (const id of [
            'kern-momiji',
            'kern-frostwerk',
            'kern-valley',
            'kern-momiji',
            'kern-frostwerk',
            'kern-valley',
        ]) {
            const rate = document.querySelector('#tick-select')
            rate.value = result.visits.length < 3 ? '60' : '120'
            rate.dispatchEvent(new Event('change'))
            const old = pg.scene
            const select = document.querySelector('#forma-map')
            select.value = id
            select.dispatchEvent(new Event('change'))
            await wait(() => pg.scene && pg.scene !== old)
            if (document.querySelector('#forma-map').value !== id || !pg.scene.source?.layout.profile)
                throw Error('Missing profile ' + id)
            const active = pg.scene
            // The chase camera may still be travelling from the previous map.
            // Wait for the rig at the new spawn, independently of rendering speed.
            await wait(() => !pg.viewport.rig.transitioning &&
                camera.position.distanceTo(active.cameraTarget().position) < 15)
            await frame()
            const root = active.world.root
            if (previous.some((x) => x.parent)) throw Error('World still attached')
            previous.push(root)
            let meshes = 0,
                textures = 0
            root.traverseVisible((o) => {
                if (!o.isMesh || !o.geometry.attributes.position?.count) return
                meshes++
                for (const m of [o.material].flat())
                    if (m.map) {
                        if (!m.map.image) throw Error('Missing texture')
                        textures++
                    }
            })
            renderer.render(scene, camera)
            const gl = renderer.getContext()
            result.antialias = gl.getContextAttributes().antialias
            const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4)
            gl.readPixels(
                0,
                0,
                gl.drawingBufferWidth,
                gl.drawingBufferHeight,
                gl.RGBA,
                gl.UNSIGNED_BYTE,
                pixels
            )
            const colors = new Set(new Uint32Array(pixels.buffer))
            const triangles = renderer.info.render.triangles, error = gl.getError()
            if (!meshes || triangles < 10 || colors.size < 10 || error)
                throw Error('Invalid frame ' + JSON.stringify({id, meshes, triangles, colors:colors.size, error}))
            const car = active.cameraTarget().position,
                spawn = active.source.layout.spawn
            if (Math.hypot(car.x - spawn.x, car.z - spawn.z) > 0.01) throw Error('Spawn mismatch')
            document.querySelector('#debug-toggle').click()
            const toggles = document.querySelectorAll('[data-layer]')
            if (!debug.visible || toggles.length !== 4) throw Error('Debug controls')
            for (const input of toggles) {
                input.click()
                if (debug.getObjectByName(input.dataset.layer)?.visible !== false)
                    throw Error(input.dataset.layer)
                input.click()
            }
            await frame()
            document.querySelector('#debug-toggle').click()
            const raw = active.engine.raw
            if (raw.tick_rate !== Number(rate.value)) throw Error('Tick rate mismatch')
            let contacts = 0
            const initial = raw.state_hash()
            for (let i = 0; i < 600; i++) {
                raw.set_input(
                    i < 200 ? 0.3 : i < 400 ? -0.7 : 0.9,
                    i % 180 < 150 ? 1 : -1,
                    i > 450 && i < 500 ? 1 : 0
                )
                raw.step()
                contacts += raw.contacts
            }
            const end = raw.state_hash()
            active.apply(active.transfer())
            if (!contacts || initial === end) throw Error('No contacts or simulation')
            await frame()
            result.visits.push({
                id,
                loadMs: active.loadMs,
                meshes,
                textures,
                colors: colors.size,
                contacts,
                initial,
                end,
                hz: raw.tick_rate,
                wasm: pg.memory.buffer.byteLength,
                heap: performance.memory?.usedJSHeapSize,
                gpu: { ...renderer.info.memory },
            })
            previous.splice(0, previous.length - 1)
        }
        result.ok = errors.length === 0
    } catch (e) {
        errors.push(String(e) + ' ' + e.stack)
    }
    await fetch('/__kern_result', {
        method: 'POST',
        headers: { 'x-kern-test': new URLSearchParams(location.search).get('kern-test') },
        body: JSON.stringify(result),
    })
}
