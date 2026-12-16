// Compare the previous and current setup on the same verified static geometry.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { cpus } from 'node:os'
import { loadNodeRuntime } from './node-runtime.ts'
import { EngineBridge } from '../packages/engine-runtime/src/engine-bridge.ts'
import { setupRacing } from '../packages/engine-runtime/src/track.ts'
import { loadForma } from '../packages/engine-runtime/src/sdk.ts'
import { fsFetch } from '../packages/engine-runtime/test/fs-fetch.ts'

const root = fileURLToPath(new URL('../examples/web-demo/', import.meta.url))
const maps = JSON.parse(readFileSync(root + 'forma.config.json', 'utf8')).maps.filter((m) => m.manifestHash)
const runtime = await loadNodeRuntime()
const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
console.log(process.version, process.platform, cpus()[0].model)
for (const pin of maps) {
    const costs = [[], []],
        loads = []
    const heaps = []
    for (let i = 0; i < 9; i++) {
        const start = performance.now()
        const { layout } = await loadForma(pin.pack, pin, { fetch: fsFetch(root) })
        loads.push(performance.now() - start)
        for (const mode of i % 2 ? [1, 0] : [0, 1]) {
            const e = new EngineBridge(runtime, layout.halfExtent, 60)
            try {
                setupRacing(e, layout, undefined, 3 + mode)
                const begin = performance.now()
                for (let t = 0; t < 600; t++) {
                    e.raw.set_input(
                        t < 200 ? 0.3 : t < 400 ? -0.7 : 0.9,
                        t % 180 < 150 ? 1 : -1,
                        t > 450 && t < 500 ? 1 : 0
                    )
                    e.raw.step()
                }
                if (i >= 2) costs[mode].push(((performance.now() - begin) * 1000) / 600)
                heaps.push(runtime.memory.buffer.byteLength)
            } finally {
                e.dispose()
            }
        }
    }
    const [oldUs, newUs] = costs.map(median)
    console.log(
        JSON.stringify({
            id: pin.id,
            loadMs: median(loads.slice(2)),
            oldUs,
            newUs,
            percent: (newUs / oldUs - 1) * 100,
            wasm: heaps.at(-1),
            stable: new Set(heaps.slice(4)).size === 1,
        })
    )
}
