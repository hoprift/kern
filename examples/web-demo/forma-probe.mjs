// Same probe runs in the isolated SDK consumer, in Chromium and with the Node loader.
export function exerciseWorld(kern, world) {
    const { layout } = world
    const rows = []
    for (const tickRate of [60, 120]) {
        const params = { scene: 'forma', tickRate, world }
        const game = kern.open(params),
            second = kern.open(params)
        try {
            const initial = game.hash
            const { x, y, z } = layout.spawn
            const at = game.ground.at([x, y - 0.5, z], { radius: 0.35, height: 1.75, mode: 'walk' })
            const drive = game.ground.at([x, y - 0.5, z], { radius: 0.8, height: 2, mode: 'drive' })
            let contacts = 0,
                first = null
            const events = []
            game.onEvent((e) => {
                if (e.type === 'contact') {
                    contacts++
                    first ??= e.tick
                }
                if (e.zoneId) events.push([e.tick, e.actor, e.zoneId, e.type])
            })
            game.record()
            game.start()
            const start = performance.now()
            let moved = false
            for (let i = 0; i < 600; i++) {
                const frame = game.frame(1 / tickRate, {
                    x: i < 200 ? 0.3 : i < 400 ? -0.7 : 0.9,
                    y: i % 180 < 150 ? 1 : -1,
                    actions: i > 450 && i < 500 ? 1 : 0,
                })
                if (!frame.data.every(Number.isFinite)) throw Error('Non-finite pose')
                if (Math.hypot(frame.data[0] - x, frame.data[2] - z) > 0.1) moved = true
            }
            const ms = performance.now() - start
            const end = game.hash
            const replay = kern.verify(game.save(), world)
            if (
                replay.hash !== end ||
                replay.tick !== 600 ||
                second.hash !== initial ||
                second.tick !== 0 ||
                !moved ||
                !contacts
            )
                throw Error('World mismatch ' + JSON.stringify({ initial, end, contacts, replay, moved }))
            rows.push({
                tickRate,
                initial,
                end,
                contacts,
                first,
                events,
                walk: at.reason,
                drive: drive.reason,
                material: at.material?.id ?? null,
                ms,
            })
        } finally {
            second.dispose()
            game.dispose()
        }
    }
    return rows
}
export async function exerciseMaps(kern, maps, fetch) {
    const results = {}
    for (const pin of maps) {
        const t = performance.now()
        const world = await kern.loadForma('/' + pin.pack + '/', pin, { fetch })
        const loadMs = performance.now() - t
        results[pin.id] = { loadMs, rows: exerciseWorld(kern, world) }
    }
    return results
}
