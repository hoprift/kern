import test from 'node:test'
import assert from 'node:assert/strict'
import { engineRuntime } from '../../../tools/engine-ops.ts'
import { GameSession } from '../src/session.ts'
import { multiplayerCourse, lineup } from '../src/trials.ts'
import { checkMultiplayer } from '../src/session-check.ts'
import { runReplay } from '../src/replay.ts'
import { RESPAWN, RESTART } from '../src/round.ts'

const rt = await engineRuntime()
const human = ['human', 'human', 'human', 'human'] as const
const move = { x: 0, y: 1, actions: 0 }
const idle = { x: 0, y: 0, actions: 0 }
const reset = { ...idle, actions: RESPAWN }

for (const scene of ['character', 'racing'] as const) {
    test(scene + ' multiplayer replay at 30, 60 and 144 FPS', () => {
        const result = checkMultiplayer(rt, scene)
        assert.ok(result.ok)
        assert.equal(result.runs.length, 3)
        assert.ok(result.runs[0].ranks.includes(1))
        assert.ok(result.runs.every((r) => r.checkpoints === Math.ceil(r.tick / 30)))
    })
    test(scene + ' separate human inputs, simultaneous respawn and host restart', () => {
        const { rules } = multiplayerCourse(scene)
        rules.countdownTicks = 0
        const game = GameSession.load(rt, { scene, rules, players: human })
        try {
            const ids = game.actors
            assert.equal(new Set(ids).size, 4)
            assert.deepEqual(
                game.standings.map((s) => s.rank),
                [1, 1, 1, 1]
            )
            const events: number[] = []
            game.onEvent((e) => {
                if (e.type === 'respawn') events.push(e.actor)
            })
            const start = game.frame(0).data.slice()
            game.record()
            game.start()
            for (let i = 0; i < 110; i++) game.frame(1 / 60, idle, new Map([[ids[2], move]]))
            assert.deepEqual(
                game.standings.map((s) => s.score > 0),
                [false, false, true, false]
            )
            assert.deepEqual(
                game.standings.map((s) => s.rank),
                [2, 2, 1, 2]
            )
            const other = new Map(ids.slice(1).map((id) => [id, reset]))
            const snap = game.frame(1 / 60, reset, other)
            for (let i = 0; i < 4; i++) {
                const k = i * snap.stride
                assert.deepEqual(snap.data.slice(k, k + 3), start.slice(k, k + 3))
            }
            game.frame(1 / 60, reset, other)
            assert.deepEqual(events, ids)
            assert.equal(new Set(game.standings.map((s) => s.spawn)).size, 4)
            game.frame(1 / 60, idle, new Map([[ids[1], { ...idle, actions: RESTART }]]))
            assert.ok(game.standings[2].score > 0)
            game.frame(1 / 60, { ...idle, actions: RESTART })
            assert.ok(game.standings.every((s) => !s.score && !s.elapsed))
            const bytes = game.save()
            const playback = GameSession.replay(rt, bytes)
            try {
                playback.start()
                for (let n = 0; n < 40 && !playback.finished; n++) playback.frame(0.1, move)
                assert.ok(playback.finished)
                assert.equal(playback.hash, game.hash)
                assert.deepEqual(playback.standings, game.standings)
            } finally {
                playback.dispose()
            }
        } finally {
            game.dispose()
        }
    })
}
test('reject invalid roles, forged commands and too few independent spawns', () => {
    const scene = 'racing'
    const { rules } = multiplayerCourse(scene)
    assert.throws(() => GameSession.load(rt, { scene, players: lineup }))
    assert.throws(() => GameSession.load(rt, { scene, players: ['bot', 'human'], rules }))
    assert.throws(() =>
        GameSession.load(rt, {
            scene,
            players: lineup,
            rules: { ...rules, spawns: rules.spawns.slice(0, 3) },
        })
    )
    const g = GameSession.load(rt, { scene, players: lineup, rules })
    try {
        g.start()
        assert.throws(() => g.frame(0.1, idle, new Map([[g.actors[2], move]])))
        assert.throws(() => g.frame(0.1, { ...idle, x: NaN }))
        assert.equal(g.tick, 0)
    } finally {
        g.dispose()
    }
})
test('v3 stores all commands and identifies a corrupt player checkpoint', () => {
    const scene = 'racing'
    const { rules } = multiplayerCourse(scene)
    rules.countdownTicks = 0
    const g = GameSession.load(rt, { scene, players: lineup, rules })
    g.record()
    g.start()
    for (let i = 0; i < 31; i++) g.frame(1 / 60, move)
    const bytes = g.save()
    g.dispose()
    assert.equal(bytes[4], 3)
    assert.equal(bytes[6], 4)
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const firstInput = 44 + view.getUint32(36, true)
    assert.equal(view.getUint32(firstInput - 4, true), 31)
    for (let i = 0; i < 4; i++) assert.ok(view.getFloat32(firstInput + 12 * i + 4, true) > 0)
    const changed = bytes.slice()
    changed[bytes.length - 2 * (16 + 4 * 32) + 16 + 2 * 32 + 12] ^= 1
    const run = runReplay(rt, changed)
    assert.equal(run.ok, false)
    assert.equal(run.divergence?.field, 'player3.score')
    assert.equal(run.divergence?.tick, 30)
    for (const n of [0, 1, 5, 255]) {
        const copy = bytes.slice()
        copy[6] = n
        assert.equal(runReplay(rt, copy).ok, false)
    }
    assert.equal(runReplay(rt, bytes.slice(0, -1)).ok, false)
})
