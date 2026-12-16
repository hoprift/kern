import { lineup, multiplayerCourse, trialCourse } from './trials.ts'
import { RESTART } from './round.ts'
import type { EngineRuntime } from './engine-bridge.ts'
import { GameSession, type GameEvent } from './session.ts'
import { runReplay } from './replay.ts'

/** Entire local match including the replayed commands of all bots. */
export function checkMultiplayer(runtime: EngineRuntime, scene: 'character' | 'racing') {
    const { rules } = multiplayerCourse(scene)
    const runs = [30, 60, 144].map((fps) => {
        const game = GameSession.load(runtime, { scene, players: lineup, rules })
        try {
            game.record()
            game.start()
            for (let f = 0; f < fps * 33; f++) {
                game.frame(1 / fps, { x: 0, y: 1, actions: 0 })
                if (game.standings.every((s) => s.phase === 'won')) break
            }
            const rows = game.standings
            const check = runReplay(runtime, game.save())
            return {
                fps,
                tick: game.tick,
                hash: game.hash,
                checkpoints: check.checkpointsChecked,
                ok:
                    check.ok &&
                    check.ticks === game.tick &&
                    rows.length === 4 &&
                    rows.every((s) => s.phase === 'won' && s.score === 400) &&
                    JSON.stringify(check.standings) === JSON.stringify(rows),
                ranks: rows.map((s) => s.rank),
                times: rows.map((s) => s.elapsed),
            }
        } finally {
            game.dispose()
        }
    })
    return { ok: runs.every((r) => r.ok && r.hash === runs[0].hash && r.tick === runs[0].tick), runs }
}

/** Exercise the same courses as the two browser entry points. */
export function checkRound(runtime: EngineRuntime, scene: 'character' | 'racing') {
    const { rules } = trialCourse(scene)
    const game = GameSession.load(runtime, { scene, rules })
    try {
        game.record()
        game.start()
        const finish = (fps: number) => {
            for (let f = 0; f < fps * 33; f++) {
                game.frame(1 / fps, { x: 0, y: 1, actions: 0 })
                if (game.round?.phase === 'won') break
            }
            return game.round!
        }
        const first = finish(30)
        game.frame(1 / 60, { x: 0, y: 0, actions: RESTART })
        const restarted = game.round!
        const second = finish(144)
        const check = runReplay(runtime, game.save())
        return {
            ok:
                first.phase === 'won' &&
                first.score === 400 &&
                restarted.countdown === 120 &&
                restarted.score === 0 &&
                second.phase === 'won' &&
                first.elapsed === second.elapsed &&
                check.ok &&
                check.round?.score === 400,
            first,
            second,
            checkpoints: check.checkpointsChecked,
        }
    } finally {
        game.dispose()
    }
}

/** Use exact frame durations to exercise the accumulator, independent of display refresh. */
export function checkCadence(runtime: EngineRuntime, scene: 'racing' | 'character') {
    const car = scene === 'racing'
    const results = [30, 60, 144].map((fps) => {
        const game = GameSession.load(runtime, { scene })
        const events: GameEvent[] = []
        try {
            game.watch({ id: 1, center: car ? [60, 0, 10] : [0, 0, 1], half: [2, 3, 1] })
            game.onEvent((e) => events.push(e))
            game.record()
            game.start()
            for (let f = 0; f < 6 * fps; f++) {
                game.frame(1 / fps, { x: 0, y: 1, actions: !car && f >= fps && f < 1.5 * fps ? 2 : 0 })
            }
            const jumped = events.some((e) => e.type === 'jump')
            const bytes = game.save()
            const check = runReplay(runtime, bytes)
            if (
                !check.ok ||
                check.ticks !== 360 ||
                check.checkpointsChecked !== 12 ||
                game.tick !== 360 ||
                (!car && !jumped) ||
                !events.some((e) => e.type === 'contact') ||
                events
                    .filter((e) => e.type === 'enter' || e.type === 'exit')
                    .map((e) => e.type)
                    .join() !== 'enter,exit'
            )
                throw new Error(JSON.stringify({ scene, fps, check, jumped, events: events.slice(0, 5) }))
            return { fps, ticks: game.tick, hash: game.hash, events }
        } finally {
            game.dispose()
        }
    })
    if (
        results.some(
            (r) =>
                r.hash !== results[0].hash || JSON.stringify(r.events) !== JSON.stringify(results[0].events)
        )
    )
        throw new Error('Divergent simulation: ' + scene)
    return results.map((r) => ({ ...r, events: r.events.length }))
}
