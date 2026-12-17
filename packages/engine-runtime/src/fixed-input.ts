import type { Input } from './session.ts'

export type TickHandler = (input: Readonly<Input>, tick: number, dt: number) => void

// Absolute elapsed microseconds avoid drift from repeatedly rounded frame deltas.
export function fixedInput(hz: number, step: TickHandler, budget = 32) {
    if (!Number.isInteger(hz) || hz < 1 || hz > 1000 ||
        !Number.isSafeInteger(budget) || budget < 1 || budget > 4096) throw RangeError('Invalid tick settings')
    const pending = new Map<number, Input & { pressed: number }>()
    const neutral = () => ({ x: 0, y: 0, actions: 0 })
    let held = neutral(), tick = 0, time = 0, busy = false
    function units(us: number) {
        if (!Number.isSafeInteger(us) || us < 0 || !Number.isSafeInteger(us * hz))
            throw RangeError('Invalid timestamp')
        return us * hz / 1e6
    }
    function enqueue(at: number, input: Input) {
        if (busy || !Number.isSafeInteger(at) || at < tick || at > tick + 65535)
            throw RangeError('Invalid input tick')
        const { x, y, actions } = input
        if (![x,y].every(v => Number.isFinite(v) && Math.abs(v) <= 1) ||
            !Number.isInteger(actions) || actions < 0 || actions > 0xffffffff)
            throw RangeError('Invalid input')
        const earlier = pending.get(at)
        // Keep a short press even if released within the same tick.
        pending.set(at, { x, y, actions, pressed: ((earlier?.pressed ?? 0) | actions) >>> 0 })
    }
    return {
        hz,
        get tick() { return tick },
        enqueue,
        sample(us: number, input: Input) { enqueue(Math.ceil(units(us)), input) },
        advance(us: number) {
            if (busy || us < time) throw RangeError('Clock must be monotonic')
            const target = units(us)
            time = us
            const stop = Math.min(tick + budget, Math.floor(target))
            busy = true
            try {
                while (tick < stop) {
                    const next = pending.get(tick)
                    const state = next ?? held
                    step({ x: state.x, y: state.y, actions: next?.pressed ?? held.actions }, tick, 1 / hz)
                    if (next) {
                        held = next
                        pending.delete(tick)
                    }
                    tick++
                }
            } finally { busy = false }
            return { tick, backlog: Math.floor(target) - tick, alpha: target - Math.floor(target) }
        },
        reset() {
            if (busy) throw Error('Tick in progress')
            pending.clear()
            held = neutral()
            time = tick = 0
        },
    }
}
