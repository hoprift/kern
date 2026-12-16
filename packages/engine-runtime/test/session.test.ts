import test from 'node:test'
import assert from 'node:assert/strict'
import { engineRuntime, formaTrackFor } from '../../../tools/engine-ops.ts'
import { GameSession } from '../src/session.ts'
import { checkCadence } from '../src/session-check.ts'
import { runReplay, VALLEY } from '../src/replay.ts'

for (const scene of ['character', 'racing'] as const) {
    test(scene + ' cadence, events and binary replay', async () => {
        assert.equal(checkCadence(await engineRuntime(), scene).length, 3)
    })
    test(scene + ' lifecycle, respawn and short replay freeze', async () => {
        const rt = await engineRuntime()
        const game = GameSession.load(rt, { scene })
        const zone = {
            id: 1,
            center: [0, 0, 0] as [number, number, number],
            half: [100, 100, 100] as [number, number, number],
        }
        game.watch(zone)
        assert.throws(() => game.watch(zone))
        assert.throws(() => game.watch({ ...zone, id: 2, half: [0, 1, 1] }))
        const received: string[] = []
        const off = game.onEvent((e) => received.push(e.type))
        game.record()
        game.frame(1)
        assert.equal(game.tick, 0)
        game.start()
        game.frame(1 / 60, { x: 0, y: 1, actions: 0 })
        game.pause()
        game.frame(1)
        assert.equal(game.tick, 1)
        game.start()
        game.frame(1 / 60, { x: 0, y: 0, actions: 64 })
        assert.ok(received.includes('enter') && received.includes('respawn'))
        off()
        const bytes = game.save()
        assert.throws(() => game.record())
        const playback = GameSession.replay(rt, bytes)
        playback.start()
        playback.frame(0.2)
        assert.equal(playback.tick, 2)
        assert.equal(playback.hash, game.hash)
        assert.equal(playback.status, 'paused')
        assert.throws(() => playback.start())
        playback.dispose()
        game.dispose()
        game.dispose()
        assert.throws(() => game.frame(0))
    })
}

test('Valley record on foot, enter car, brake, exit, continue and verify', async () => {
    const runtime = await engineRuntime()
    const layout = (await formaTrackFor(VALLEY))!
    const world = { layout, revision: VALLEY }
    const game = GameSession.load(runtime, { scene: 'explore', world })
    const run = (n: number, y = 0, actions = 0) => {
        for (let i = 0; i < n; i++) game.frame(1 / 60, { x: 0, y, actions })
    }
    game.record()
    game.start()
    run(10)
    run(5, 0, 16)
    assert.ok(game.riding)
    run(45, 1)
    run(1, 0, 16)
    assert.ok(game.riding)
    run(100, 0, 1)
    run(1, 0, 16)
    assert.ok(!game.riding)
    run(30, 1)
    const bytes = game.save()
    assert.throws(() => GameSession.replay(runtime, bytes, { ...world, revision: 'other' }))
    assert.equal(runReplay(runtime, bytes).ok, false)
    const report = runReplay(runtime, bytes, layout)
    assert.equal(report.ok, true)
    assert.equal(report.checkpointsChecked, 7)
    const replay = GameSession.replay(runtime, bytes, world)
    replay.start()
    for (let i = 0; i < 96; i++) replay.frame(1 / 30)
    assert.equal(replay.divergence, '')
    assert.equal(replay.hash, game.hash)
    assert.equal(replay.finished, true)
    game.dispose()
    replay.dispose()
})
