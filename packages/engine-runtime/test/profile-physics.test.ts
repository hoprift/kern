import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { readFileSync } from 'node:fs'
import { EngineBridge } from '../src/engine-bridge.ts'
import { loadNodeRuntime } from '../../../tools/node-runtime.ts'
import { AssetCache, inspectFormaPackage } from '../src/forma/loader.ts'
import { addStatics, setTerrain } from '../src/collision.ts'
import { fsFetch } from './fs-fetch.ts'
import { convertColliders } from '../src/forma/package.ts'

const runtime = await loadNodeRuntime()
const web = fileURLToPath(new URL('../../../examples/web-demo/', import.meta.url))
const valley = web + 'worlds/kern-valley-r1/'
const fixture = JSON.parse(readFileSync(web + '../../.engine/fixture.json', 'utf8'))
const { loadTerrain } = await import(pathToFileURL(valley + 'forma-terrain.js').href)
for (const [name, path] of [
    ['Valley', valley],
    ['fixture', fixture],
]) {
    test('Kern ' + name + ' edges, triangles, chunk boundaries, controllers and holes', async () => {
        const get = fsFetch(path)
        const reference = await loadTerrain('terrain/', get)
        const { profile, conversion } = await inspectFormaPackage('/', new AssetCache(get))
        const t = profile!.terrain!
        const e = new EngineBridge(runtime, 0, 60)
        try {
            setTerrain(e.raw, t)
            const min = t.origin[0]
            for (const [x, z] of [
                [min, min],
                [-min, -min],
                [min, 1],
                [0, 0],
                [16, 16],
                [1.75, 1.25],
                [1.25, 1.75],
                [4, 4],
                [4.5, 4.75],
            ]) {
                const h = e.raw.height_at(x, z),
                    hole = reference.isHole(x, z)
                assert.equal(e.raw.terrain_hole(x, z), hole)
                assert.ok(Math.abs(h - reference.heightAt(x, z)) < 1e-4)
                const hit = e.raw.raycast(x, 120, z, 0, -1, 0, 500)
                if (hole) {
                    assert.equal(hit.length, 0)
                    continue
                }
                assert.ok(Math.abs(h - reference.heightAt(x, z)) < 1e-4)
                const n = e.raw.normal_at(x, z),
                    normal = reference.normalAt(x, z)
                assert.ok(n.every((v, i) => Math.abs(v - normal[i]) < 1e-4))
                assert.ok(Math.abs(hit[1] - reference.raycast([x, 120, z], [0, -1, 0], 500).distance) < 0.01)
            }
            assert.deepEqual(conversion.skipped, [])
            assert.deepEqual(addStatics(e.raw, conversion.statics).rejected, [])
            if (name === 'fixture') {
                assert.equal(conversion.statics.find((c) => c.source === 'shear')?.kind, 'convex')
                assert.equal(conversion.statics.find((c) => c.source === 'cap')?.kind, 'capsule')
                assert.equal(conversion.triggers.length, 4)
                assert.ok(e.raw.raycast(12, 5, 0, 0, -1, 0, 10)[1] < 4)
            }
            const player = e.raw.spawn_character(0, reference.heightAt(0, 0) + 0.1, 0, 0, new Float32Array())
            assert.ok(player)
            e.raw.set_input(0, 1, 0)
            for (let i = 0; i < 60; i++) e.raw.step()
            assert.ok(e.raw.character_state(player).every(Number.isFinite))
        } finally {
            e.dispose()
        }
    })
}
test('legacy chunks and triangle meshes report unsupported geometry', () => {
    const result = convertColliders([
        {
            id: 'chunk',
            shape: 'heightfield',
            nx: 3,
            nz: 3,
            cell: 1,
            origin: [0, 0],
            file: 'chunk.bin',
            ...{ stride: 9 },
        },
        { id: 'tri', shape: 'trimesh' },
    ])
    assert.deepEqual(
        result.skipped.map((x) => x.code),
        ['CHUNK_UNSUPPORTED', 'COLLIDER_UNSUPPORTED']
    )
})
