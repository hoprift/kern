import test from 'node:test'
import assert from 'node:assert/strict'
import { engineRuntime, formaTrackFor } from '../../../tools/engine-ops.ts'
import { GameSession } from '../src/session.ts'
import { type RoundRules, RESPAWN, RESTART, roundFromMarkers } from '../src/round.ts'
import { runReplay } from '../src/replay.ts'
import type { FormaMarker } from '../src/forma/package.ts'

const rt = await engineRuntime()
const move = { x: 0, y: 1, actions: 0 }
function setup(car = false): RoundRules {
    return {
        countdownTicks: 30,
        limitTicks: 360,
        spawns: [{ feet: car ? [60, 0, 0] : [0, 0, 4] }],
        goals: (car ? [4, 14] : [2, -2]).map((z, i) => ({
            center: [car ? 60 : 0, 1, z],
            half: [2, 2, 0.75],
            points: (i + 1) * 25,
        })),
    }
}
for (const scene of ['character', 'racing'] as const) {
    test(scene + ' full rounds at 30, 60 and 144, restart and cross-rate replay', () => {
        const hashes = new Set<string>()
        for (const fps of [30, 60, 144]) {
            const rules = setup(scene === 'racing')
            const g = GameSession.load(rt, { scene, rules })
            g.record()
            g.start()
            for (let f = 0; f < fps / 2; f++) g.frame(1 / fps, move)
            assert.equal(g.round?.elapsed, 0)
            assert.equal(g.round?.phase, 'running')
            for (let f = 0; f < 6 * fps && g.round?.phase === 'running'; f++) g.frame(1 / fps, move)
            assert.equal(g.round?.phase, 'won')
            assert.equal(g.round?.score, 75)
            hashes.add(g.hash)
            g.frame(1 / 60, { ...move, actions: RESTART })
            assert.equal(g.round?.phase, 'countdown')
            assert.equal(g.round?.score, 0)
            assert.equal(g.round?.elapsed, 0)
            for (let i = 0; i < 80 && g.round?.phase !== 'won'; i++) g.frame(0.1, move)
            assert.equal(g.round?.score, 75)
            const bytes = g.save()
            assert.equal(bytes[4], 2)
            const run = runReplay(rt, bytes)
            assert.ok(run.ok)
            assert.deepEqual(run.round, g.round)
            const playback = GameSession.replay(rt, bytes)
            playback.start()
            while (!playback.finished) playback.frame(1 / 30)
            assert.equal(playback.hash, g.hash)
            playback.dispose()
            g.dispose()
        }
        assert.equal(hashes.size, 1)
    })
}
test('corrupted score, timer, tick sequence and rule changes are detected', () => {
    const g = GameSession.load(rt, { scene: 'character', rules: setup() })
    g.record()
    g.start()
    for (let i = 0; i < 61; i++) g.frame(1 / 60, move)
    const bytes = g.save()
    const first = bytes.length - 3 * 48
    for (const [field, offset] of [
        ['score', 12],
        ['elapsed', 8],
        ['countdown', 4],
    ] as const) {
        const copy = bytes.slice()
        copy[first + 16 + offset] ^= 1
        const res = runReplay(rt, copy)
        assert.equal(res.ok, false)
        assert.equal(res.divergence?.field, field)
        assert.equal(res.divergence?.tick, 30)
    }
    const badTick = bytes.slice()
    badTick[first] ^= 1
    assert.equal(runReplay(rt, badTick).ok, false)
    const changed = bytes.slice()
    const pos = Buffer.from(changed).indexOf('"points":25')
    assert.ok(pos > 0)
    changed[pos + 10] = 54
    assert.equal(runReplay(rt, changed).ok, false)
    assert.equal(runReplay(rt, bytes.slice(0, -1)).ok, false)
    g.dispose()
})
test('ordered and unordered goals, win on last tick, timeout, invalid settings', () => {
    const r = setup()
    r.countdownTicks = 0
    r.limitTicks = 1
    r.goals[1].center = [0, 1, 4]
    r.targetPoints = 50
    for (const ordered of [true, false]) {
        const g = GameSession.load(rt, { scene: 'character', rules: { ...r, ordered } })
        g.start()
        g.frame(0.1)
        assert.equal(g.round?.phase, ordered ? 'timeout' : 'won')
        assert.equal(g.round?.elapsed, 1)
        assert.equal(g.round?.maskLow, ordered ? 0 : 2)
        g.dispose()
    }
    for (const patch of [
        { limitTicks: 0 },
        { targetPoints: 76 },
        { countdownTicks: -1 },
        { spawns: [] },
        { goals: [] },
        { ordered: 1 },
        { limitTicks: NaN },
    ]) {
        assert.throws(() =>
            GameSession.load(rt, { scene: 'character', rules: { ...r, ...patch } as RoundRules })
        )
    }
})
test('blocked starts, rotated exclusion, one respawn per press, no repeat score', () => {
    const rules = setup()
    rules.countdownTicks = 0
    rules.spawns.unshift({ feet: [16, 0, -10] }, { feet: [0, 0, 100] })
    rules.forbidden = [{ center: [1, 1, 0], half: [0.25, 2, 2], yaw: Math.PI / 2 }]
    const game = GameSession.load(rt, { scene: 'character', rules })
    assert.equal(game.round?.spawn, 2)
    game.start()
    let resets = 0
    game.onEvent((e) => {
        if (e.type === 'respawn') resets++
    })
    for (let i = 0; i < 4; i++) game.frame(1 / 60, { ...move, actions: RESPAWN })
    assert.equal(resets, 1)
    for (let i = 0; i < 140; i++) game.frame(1 / 60, move)
    assert.ok(resets >= 3)
    assert.equal(game.round?.score, 25)
    game.dispose()
    rules.spawns.pop()
    assert.throws(() => GameSession.load(rt, { scene: 'character', rules }))
})
test('real Momiji markers supply a playable spawn and a bound goal, Valley spawn loads', async () => {
    for (const revision of ['sh-momiji@4', 'mediterranean-valley@1']) {
        const layout = (await formaTrackFor(revision))!
        const bindings =
            revision === 'sh-momiji@4'
                ? [{ id: 'spawn-b', role: 'goal' as const, size: [6, 3, 6] as [number, number, number] }]
                : []
        const rules =
            revision === 'sh-momiji@4'
                ? undefined
                : {
                      ...setup(true),
                      spawns: layout
                          .markers!.filter((m) => m.kind === 'spawn')
                          .map((m) => ({ feet: m.position, yaw: m.yaw })),
                  }
        const game = GameSession.load(rt, {
            scene: 'forma',
            world: { revision, layout },
            rules,
            markerRound: rules ? undefined : { bindings, countdownTicks: 0, limitTicks: 120 },
        })
        game.record()
        game.start()
        game.frame(0.1, move)
        assert.ok(runReplay(rt, game.save(), layout).ok)
        game.dispose()
    }
})
test('marker bindings reject ambiguous, invalid and missing geometry', () => {
    const mk: FormaMarker[] = [
        { id: 'a', kind: 'spawn', position: [0, 0, 0] },
        { id: 'b', kind: 'marker', position: [1, 0, 0], size: [8, 2, 1], yaw: 1 },
        { id: 'c', kind: 'marker', position: [0, 0, 2] },
    ]
    const time = { countdownTicks: 0, limitTicks: 100 }
    const good = roundFromMarkers(
        mk,
        [
            { id: 'b', role: 'goal' },
            { id: 'c', role: 'forbidden', size: [1, 2, 3] },
        ],
        time
    )
    assert.deepEqual(good.goals[0].half, [4, 1, 0.5])
    assert.equal(good.goals[0].yaw, 1)
    assert.equal(good.forbidden?.length, 1)
    for (const id of ['c', 'missing']) assert.throws(() => roundFromMarkers(mk, [{ id, role: 'goal' }], time))
    assert.throws(() => roundFromMarkers([...mk, mk[1]], [{ id: 'b', role: 'goal' }], time))
})
