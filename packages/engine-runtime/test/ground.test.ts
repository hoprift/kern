import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loadNodeRuntime } from '../../../tools/node-runtime.ts'
import { GameSession } from '../src/session.ts'
import { AssetCache, inspectFormaPackage } from '../src/forma/loader.ts'
import { formaTrackLayout } from '../src/forma/track.ts'
import { terrainMaterial } from '../src/forma/ground.ts'
import { fsFetch } from './fs-fetch.ts'

const root = JSON.parse(readFileSync(new URL('../../../.engine/fixture.json', import.meta.url), 'utf8'))
const pre = await inspectFormaPackage('/', new AssetCache(fsFetch(root)))
const profile = pre.profile!
const runtime = await loadNodeRuntime()
test('Forma material setup resolves the road under the vehicle', () => {
    const layout = formaTrackLayout(pre.conversion, pre.markers, 'spawn', profile.terrain, undefined, profile)
    const game = GameSession.load(runtime, { scene: 'forma', material: 'forma', world: { revision: 'kern_probe@0', layout } })
    try {
        const ground = game.ground!
        const y = ground.at([0, 0, 0], { mode: 'drive', radius: 0.4, height: 1.6 }).y
        assert.equal(ground.feedback(0, y, 0)?.label, 'Asphalt')
        assert.equal(ground.feedback(0, y + 20, 0), undefined)
    } finally { game.dispose() }
})
function open(p = profile) {
    const layout = formaTrackLayout(pre.conversion, pre.markers, 'spawn', p.terrain, undefined, p)
    return GameSession.load(runtime, { scene: 'forma', world: { revision: 'kern_probe@0', layout } })
}
test('surface IDs and palette weight threshold, optional and zero', () => {
    const game = open()
    try {
        const g = game.ground!
        assert.equal(g.material('collider', 'cap')?.friction, 0)
        assert.equal(g.material('collider', 'cap')?.rollingResistance, undefined)
        assert.equal(g.material('road', 'rd1')?.id, 'asphalt')
        assert.equal(g.material('material', 'water')?.id, 'water')
        const p = structuredClone(profile),
            t = p.terrain!,
            n = t.nx * t.nz
        t.materials[0] = 0
        t.materials[n] = 3
        t.materials[2 * n] = 127
        assert.equal(terrainMaterial(p, -32, -32)?.id, 'grass')
        t.materials[2 * n] = 128
        assert.equal(terrainMaterial(p, -32, -32)?.id, 'sand')
    } finally {
        game.dispose()
    }
})
test('paths, clearance, mask, dynamic obstruction and no offroad inference', () => {
    const game = open()
    try {
        const g = game.ground!,
            drive = { mode: 'drive' as const, radius: 0.4, height: 1.6 },
            walk = { ...drive, mode: 'walk' as const }
        const y = g.at([0, 0, 0], walk).y
        assert.equal(g.at([0, y, 0], drive).material?.id, 'asphalt')
        assert.equal(g.at([4, 0, 4], walk).reason, 'hole')
        assert.equal(g.at([12, 0, 0], walk).obstruction, 'cap')
        assert.equal(g.at([0, 0, 12], drive).reason, 'no-drive-data')
        assert.ok(g.at([0, 0, 12], walk).ok)
        const path = g.path([0, y, 0], [6, y, 0], drive)
        assert.ok(path.length >= 7, JSON.stringify(g.at([0, y, 0], drive)))
        assert.deepEqual(g.path([0, y, 0], [6, y, 0], drive), path)
        assert.deepEqual(g.path([0, y, 0], [12, y, 0], drive), [])
        assert.ok(
            g.path([0, y, 0], [6, y, 0], {
                ...drive,
                blockers: [{ center: [3, 0, 0], radius: 2.55, height: 3 }],
            }).length > path.length
        )
        assert.deepEqual(
            g.path([-6, y, 0], [6, y, 0], {
                ...drive,
                blockers: [{ center: [0, 0, 0], radius: 3.5, height: 3 }],
            }),
            []
        )
        assert.equal(g.at([0, y, 0], { ...drive, radius: 4 }).ok, false)
        const overhead = { center: [0, 2, 0] as [number, number, number], radius: 1, height: 1 }
        assert.ok(g.at([0, y, 0], { ...drive, blockers: [overhead] }).ok)
        assert.equal(g.at([0, y, 0], { ...drive, height: 2.5, blockers: [overhead] }).ok, false)
        assert.equal(g.portals('outside', 'missing'), null)
    } finally {
        game.dispose()
    }
})
test('contact changes motion and leaves old defaults intact', () => {
    function run(rolling?: number) {
        const p = structuredClone(profile)
        p.surfaces.materials.find((m) => m.id === 'asphalt')!.rollingResistance = rolling
        const game = open(p)
        try {
            game.start()
            let z = 0
            for (let i = 0; i < 30; i++) z = game.frame(1 / 60, { x: 0, y: 1, actions: 0 }).data[2]
            return z
        } finally {
            game.dispose()
        }
    }
    assert.ok(run(0) > run() && run() > run(0.25))
})
