import { CHARACTER_ACTION, DEFAULT_CHARACTER } from './character.ts'
import { fixedInput, type TickHandler } from './fixed-input.ts'
import type { GameSession, Input } from './session.ts'

// Optional tuning. No change to the default controller or existing recordings.
export const directionalProfile = Object.freeze({
    ...DEFAULT_CHARACTER, radius: .34, step_height: .36, walk_speed: 5.3, run_speed: 8.6,
    crouch_speed: 2.2, jump_speed: 8.4, gravity: 24, jump_buffer: .14,
    ground_accel: 60, ground_decel: 84, air_accel: 34,
})

/** Map local axes to world space before recording. Yaw is in radians. */
export function directionalInput({x, y, actions}: Input, yaw = 0): Input {
    if (![x,y,yaw].every(Number.isFinite) || Math.abs(x)>1 || Math.abs(y)>1 ||
        !Number.isInteger(actions) || actions < 0 || actions > 0xffffffff) throw RangeError('Invalid input')
    const length = Math.hypot(x,y)
    const side = actions & CHARACTER_ACTION.crouch || ((actions & 0x500) === 0x500) ? x : x * .85
    const scale = 1 / Math.max(1,length)
    const cos = Math.cos(yaw), sin = Math.sin(yaw)
    const clamp = (n: number) => Math.max(-1, Math.min(1,n))
    return {
        x: clamp((side*cos-y*sin)*scale), y: clamp((side*sin+y*cos)*scale),
        actions: (actions | CHARACTER_ACTION.directional) >>> 0,
    }
}

/** Local arena capture only. Do not send this extended input over the compact network codec. */
export function arenaInput(input: Input, yaw = 0, aim = 0, silent = false): Input {
    if (!Number.isFinite(aim) || aim < 0 || aim > 1 || (input.actions & ~14) || !Number.isInteger(input.actions) ||
        input.actions < 0 || input.actions > 14) throw RangeError('Invalid arena input')
    const actions = (input.actions | 256 | (input.y > 0 ? 512 : 0) | (silent ? 1024 : 0) |
        (Math.round(aim * 65535) << 16)) >>> 0
    return directionalInput({...input, actions}, yaw)
}

export interface SimulationOptions {
    hz: number
    game?: GameSession
    legacy?: TickHandler
    mapInput?: (input: Readonly<Input>, tick: number) => Input
    budget?: number
}

/** A fresh running Kern session, a caller-owned step function, or both. */
export function bindSimulation({hz,game,legacy,mapInput,budget}: SimulationOptions) {
    if (!legacy && !game) throw Error('Missing simulation')
    if (game && (game.tickRate !== hz || game.tick !== 0 || (hz !== 60 && hz !== 120)))
        throw Error('Session clock mismatch')
    let failed = false
    const clock = fixedInput(hz, (input,tick,dt) => {
        if (failed || (game && game.tick !== tick)) throw Error('Simulation out of sync')
        // Neither endpoint may be retried after a partially committed tick.
        failed = true
        if (game) {
            game.frame(dt, mapInput ? mapInput({...input},tick) : input)
            if (game.tick !== tick+1) throw Error('Session did not advance one tick')
        }
        legacy?.(input,tick,dt)
        failed = false
    },budget)
    return {
        get tick() { return clock.tick },
        enqueue: clock.enqueue, sample: clock.sample, advance: clock.advance,
    }
}
