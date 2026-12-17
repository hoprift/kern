import type { GameSession, Input, SceneOptions } from './session.ts'

export interface ShadowOptions {
    scene: SceneOptions
    toleranceM: number
    mapInput?: (input: Readonly<Input>, tick: number) => Input
}
type Reason = 'disabled' | 'setup' | 'sequence' | 'sample' | 'simulation' | 'distance' | 'stopped'

// The caller already committed the legacy tick. This observer never writes back to it.
export function observeSimulation(open: (scene: SceneOptions) => GameSession, options: ShadowOptions | false) {
    let game: GameSession | undefined
    let reason: Reason | null = null
    let checked = 0, maxDeltaM = 0
    function close(code: Reason) {
        if (reason) return
        reason = code
        game?.dispose()
        game = undefined
    }
    const hz = options ? options.scene.tickRate ?? 60 : 60
    const limit = options ? options.toleranceM : 0
    const map = options ? options.mapInput : undefined
    if (!options) close('disabled')
    else if (!Number.isFinite(limit) || limit < 0 || (hz !== 60 && hz !== 120)) close('setup')
    else {
        try {
            game = open(options.scene)
            game.start()
        } catch { close('setup') }
    }
    return Object.freeze({
        get active() { return !!game },
        report() { return { checked, maxDeltaM, reason, tickRate: hz } },
        stop() { close('stopped') },
        observe(tick: number, input: Readonly<Input>, position: readonly number[]) {
            if (!game) return false
            if (tick !== checked + 1) { close('sequence'); return false }
            try {
                if (position.length !== 3 || !position.every(Number.isFinite)) {
                    close('sample')
                    return false
                }
                const cmd = map ? map({...input},tick-1) : input
                if (![cmd.x,cmd.y].every(v=>Number.isFinite(v) && Math.abs(v)<=1) ||
                    !Number.isInteger(cmd.actions) || cmd.actions < 0 || cmd.actions > 0xffffffff) {
                    close('sample')
                    return false
                }
                game.frame(1/hz,cmd)
                const p = game.actorPosition()
                const d = Math.hypot(p[0]-position[0],p[1]-position[1],p[2]-position[2])
                if (!Number.isFinite(d) || game.tick !== tick) throw Error('Invalid simulation')
                checked++
                maxDeltaM = Math.max(maxDeltaM,d)
                if (d > limit) close('distance')
            } catch { close('simulation') }
            return !!game
        },
    })
}
