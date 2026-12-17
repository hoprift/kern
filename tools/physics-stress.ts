// Run after build:wasm. Time only the WASM step, not setup or state inspection.
import assert from 'node:assert/strict'
import { cpus } from 'node:os'
import { loadNodeRuntime } from './node-runtime.ts'
import { EngineBridge } from '../packages/engine-runtime/src/engine-bridge.ts'

const runtime = await loadNodeRuntime()
function run(hz: number) {
    const sim = new EngineBridge(runtime, 0, hz)
    try {
        const w = sim.raw
        assert.ok(w.set_static_material(w.add_static_box(0,-0.5,0,50,0.5,50,0), 0.6, 0.1))
        for (let i = 0; i < 100; i++) {
            const id = w.spawn(i % 10 - 4.5, 1 + Math.floor(i / 50), Math.floor(i / 10) % 5 - 2, 1)
            assert.ok(w.set_collider_obb(id, [0.46, 0.42, 0.38, 0, (i % 7) / 10, 0, 1]))
            assert.ok(w.set_body(id, 0, 1 + i % 4, 0.5, 0.1, 1, 0.25))
            assert.ok(w.set_angular_velocity(id, 0, i % 3 - 1, 0))
        }
        const samples: number[] = [], hashes: string[] = []
        for (let tick = 1; tick <= 12 * hz; tick++) {
            const start = performance.now()
            w.step()
            const elapsed = performance.now() - start
            if (tick > 2 * hz) samples.push(elapsed)
            if (tick % hz === 0) {
                const s = sim.syncTransforms()
                assert.equal(s.count, 100)
                assert.ok(s.data.every(Number.isFinite))
                hashes.push(w.state_hash())
            }
        }
        return { hashes, samples }
    } finally { sim.dispose() }
}
console.log(process.platform, process.arch, cpus()[0].model, process.version)
for (const hz of [60, 120]) {
    const a = run(hz), b = run(hz)
    assert.deepEqual(a.hashes, b.hashes)
    const times = a.samples.concat(b.samples).sort((x,y) => x-y)
    const n = times.length
    console.log({ hz, n, medianMs: (times[n/2-1] + times[n/2])/2, p95Ms: times[Math.ceil(n*0.95)-1],
        hash: a.hashes.at(-1) })
}
