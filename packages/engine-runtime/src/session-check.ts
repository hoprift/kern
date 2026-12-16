import type { EngineRuntime } from './engine-bridge.ts'
import { GameSession, type GameEvent } from './session.ts'
import { runReplay } from './replay.ts'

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
