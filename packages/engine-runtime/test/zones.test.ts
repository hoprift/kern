import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loadNodeRuntime } from '../../../tools/node-runtime.ts'
import { GameSession, type GameEvent } from '../src/session.ts'
import { AssetCache, inspectFormaPackage } from '../src/forma/loader.ts'
import { formaTrackLayout } from '../src/forma/track.ts'
import { fsFetch } from './fs-fetch.ts'

test('Forma fixture zones, replay and scene restart', async () => {
    const root = JSON.parse(readFileSync(new URL('../../../.engine/fixture.json', import.meta.url), 'utf8'))
    const pre = await inspectFormaPackage('/', new AssetCache(fsFetch(root)))
    const layout = formaTrackLayout(pre.conversion, pre.markers, 'spawn', pre.profile!.terrain, 'spawn')
    assert.throws(
        () => formaTrackLayout(pre.conversion, pre.markers, 'spawn', null, 'unknown'),
        /SPAWN_UNKNOWN/
    )
    assert.equal(layout.markers!.find((x) => x.id === 'point')!.data, undefined)
    assert.equal(layout.zones!.length, 4)
    assert.equal(layout.obstacles.length, 2)
    const world = { revision: 'kern_probe@0', layout }
    const runtime = await loadNodeRuntime()
    function run(bytes?: Uint8Array) {
        const game = bytes
            ? GameSession.replay(runtime, bytes, world)
            : GameSession.load(runtime, { scene: 'forma', world })
        const events: GameEvent[] = []
        try {
            game.onEvent((e) => {
                if (e.zoneId) events.push(e)
            })
            if (!bytes) game.record()
            game.start()
            for (let i = 0; i < 120; i++) game.frame(1 / 60, { x: 0, y: -1, actions: 0 })
            return { events, bytes: bytes ?? game.save(), hash: game.hash }
        } finally {
            game.dispose()
        }
    }
    const first = run()
    assert.deepEqual(run(first.bytes), first)
    assert.deepEqual(run(), first)
    for (const name of ['manual', 'trigger', 'checkpoint', 'goal'])
        assert.deepEqual(
            first.events.filter((e) => e.zoneId === name).map((e) => e.type),
            ['enter', 'exit'],
            JSON.stringify(first.events)
        )
})
