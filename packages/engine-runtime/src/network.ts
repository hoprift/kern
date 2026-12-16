import type { EngineRuntime, Snapshot } from './engine-bridge.ts'
import { GameSession, type Input } from './session.ts'
import { multiplayerCourse } from './trials.ts'
import { RESPAWN } from './round.ts'

export type Trial = 'racing' | 'character'
export function rates(hz: unknown = 60, updates: unknown = 20) {
    if ((hz !== 60 && hz !== 120) || (updates !== 10 && updates !== 20 && updates !== 30 && updates !== 60))
        throw Error('Invalid room rates')
    return { hz, updates }
}
export function trialRules(scene: Trial, hz: number) {
    rates(hz)
    const { rules } = multiplayerCourse(scene)
    rules.countdownTicks *= hz / 60
    rules.limitTicks *= hz / 60
    return rules
}
export const finished = (game: GameSession) =>
    game.standings.every((r) => r.phase !== 'countdown' && r.phase !== 'running')

// Digital axes encoded as two bits each, plus a whitelist of gameplay buttons.
export function pack(input: Input) {
    return (input.x + 1) | ((input.y + 1) << 2) | (input.actions << 4)
}
export const neutral = pack({ x: 0, y: 0, actions: 0 })
export function validCommand(word: number) {
    return (word & ~(((RESPAWN | 7) << 4) | 15)) === 0 && (word & 3) < 3 && ((word >> 2) & 3) < 3
}
function unpack(word: number) {
    return { x: (word & 3) - 1, y: ((word >> 2) & 3) - 1, actions: word >> 4 }
}
export function command(seq: number, tick: number, word: number) {
    const data = new DataView(new ArrayBuffer(10))
    data.setUint32(0, seq, true)
    data.setUint32(4, tick, true)
    data.setUint16(8, word, true)
    return data.buffer
}

export function trialSession(runtime: EngineRuntime, scene: Trial, count: number, hz = 60) {
    if (!Number.isInteger(count) || count < 2 || count > 4) throw Error('Invalid seats')
    const game = GameSession.load(runtime, {
        scene,
        players: Array(count).fill('human'),
        tickRate: hz,
        rules: trialRules(scene, hz),
    })
    game.start()
    return game
}
export function step(game: GameSession, words: Uint16Array) {
    const others = new Map<number, Input>()
    for (let i = 1; i < words.length; i++) others.set(game.actors[i], unpack(words[i]))
    return game.frame(1 / game.tickRate, unpack(words[0]), others)
}
function poses(game: GameSession, s: Snapshot) {
    const out = new Float32Array(game.actors.length * 7)
    game.actors.forEach((id, i) => {
        const start = s.ids.indexOf(id) * s.stride
        out.set(s.data.subarray(start, start + 7), i * 7)
    })
    return out
}

// LE: confirmed tick, history base, hash, then per-seat ack and xyz/xyzw.
// The authoritative inputs after base reconstruct all hidden Rust state, including on resume.
export class Match {
    readonly game: GameSession
    readonly history: Uint16Array
    readonly ack: Uint32Array
    positions: Float32Array
    done = false
    constructor(runtime: EngineRuntime, scene: Trial, count: number, hz = 60) {
        this.game = trialSession(runtime, scene, count, hz)
        const rules = trialRules(scene, hz)
        this.history = new Uint16Array((rules.countdownTicks + rules.limitTicks + 2) * count)
        this.ack = new Uint32Array(count)
        this.positions = poses(this.game, this.game.frame(0))
    }
    advance(words: Uint16Array, seq: Uint32Array) {
        if (this.done) return
        this.history.set(words, this.game.tick * words.length)
        this.ack.set(seq)
        this.positions = poses(this.game, step(this.game, words))
        this.done = finished(this.game)
    }
    packet(base: number) {
        const tick = this.game.tick,
            n = this.ack.length
        const data = new DataView(new ArrayBuffer(16 + n * 32 + 2 * n * (tick - base)))
        data.setUint32(0, tick, true)
        data.setUint32(4, base, true)
        data.setBigUint64(8, BigInt('0x' + this.game.hash), true)
        this.ack.forEach((v, i) => data.setUint32(16 + i * 4, v, true))
        this.positions.forEach((v, i) => data.setFloat32(16 + n * 4 + i * 4, v, true))
        for (let i = base * n; i < tick * n; i++)
            data.setUint16(16 + n * 32 + (i - base * n) * 2, this.history[i], true)
        return data.buffer
    }
}

export class Replica {
    readonly confirmed: GameSession
    readonly predicted: GameSession
    readonly seat: number
    private words: Uint16Array
    private frames: { ms: number; poses: Float32Array }[] = []
    private cursor = 0
    private lastDisplay = -Infinity
    private readonly maxTicks: number
    jitter = 0
    get bufferMs() {
        return this.interval + Math.min(150, 2 * this.jitter)
    }
    private current?: Float32Array
    private arrival = 0
    private interval = 0
    private pending: { seq: number; word: number; time: number; target: number }[] = []
    private seq = 0
    private sent = -Infinity
    private last = neutral
    private lead = 3
    done = false
    constructor(runtime: EngineRuntime, scene: Trial, count: number, seat: number, hz = 60) {
        const rules = trialRules(scene, hz)
        this.maxTicks = rules.countdownTicks + rules.limitTicks
        this.lead = hz / 20
        this.seat = seat
        this.confirmed = trialSession(runtime, scene, count, hz)
        this.predicted = trialSession(runtime, scene, count, hz)
        this.words = new Uint16Array(count).fill(neutral)
    }
    dispose() {
        this.confirmed.dispose()
        this.predicted.dispose()
    }
    receive(packet: ArrayBuffer, now: number) {
        const hz = this.confirmed.tickRate
        const data = new DataView(packet),
            n = this.words.length
        const tick = data.getUint32(0, true),
            base = data.getUint32(4, true)
        if (
            base !== this.confirmed.tick ||
            tick < base ||
            tick > this.maxTicks ||
            packet.byteLength !== 16 + n * 32 + 2 * n * (tick - base)
        )
            throw Error('Invalid state packet')
        const ack = data.getUint32(16 + 4 * this.seat, true)
        this.seq = Math.max(this.seq, ack)
        while (this.pending.length && this.pending[0].seq <= ack) {
            const cmd = this.pending.shift()!
            if (cmd.seq === ack)
                this.lead = Math.min(hz * 0.4, Math.max(hz / 30, Math.round(((now - cmd.time) * hz) / 1000)))
        }
        for (let t = base; t < tick; t++) {
            for (let i = 0; i < n; i++)
                this.words[i] = data.getUint16(16 + n * 32 + 2 * ((t - base) * n + i), true)
            step(this.confirmed, this.words)
        }
        if (this.confirmed.hash !== data.getBigUint64(8, true).toString(16).padStart(16, '0'))
            throw Error('Simulation weicht vom Server ab')
        this.done = finished(this.confirmed)

        this.current = Float32Array.from({ length: 7 * n }, (_, i) =>
            data.getFloat32(16 + n * 4 + i * 4, true)
        )
        const ms = (tick * 1000) / hz
        if (this.frames.length && tick > base) {
            this.interval = ((tick - base) * 1000) / hz
            const deviation = Math.min(200, Math.abs(now - this.arrival - this.interval))
            this.jitter += (deviation - this.jitter) / 8
        }
        this.frames.push({ ms, poses: this.current })
        if (this.frames.length > 20) this.frames.shift()
        this.cursor = ms - this.bufferMs
        this.arrival = now
        this.predicted.restorePrediction(this.confirmed)
    }
    sample(input: Input, now: number, send: (buffer: ArrayBuffer) => void) {
        if (!this.current) throw Error('Missing initial state')
        if (this.done) return this.current
        const word = pack(input)
        if ((word !== this.last || now - this.sent >= 100) && this.pending.length < 64) {
            this.sent = now
            this.last = word
            this.pending.push({ seq: ++this.seq, word, time: now, target: this.predicted.tick + 1 })
            send(command(this.seq, this.confirmed.tick, word))
        }
        const age = Math.max(0, now - this.arrival)
        const hz = this.confirmed.tickRate
        const ahead = Math.min(hz / 2, this.lead + Math.floor((age * hz) / 1000))
        const result = this.current.slice()
        const own = 7 * this.seat
        let local: Float32Array | undefined
        while (this.predicted.tick < this.confirmed.tick + ahead) {
            const offset = this.predicted.tick - this.confirmed.tick
            const cmds = this.words.slice()
            for (const cmd of this.pending) {
                if (this.predicted.tick + 1 < cmd.target) break
                cmds[this.seat] = cmd.word
            }
            if (offset >= this.lead - 1) cmds[this.seat] = word
            local = poses(this.predicted, step(this.predicted, cmds))
        }
        local ??= poses(this.predicted, this.predicted.frame(0))
        result.set(local.subarray(own, own + 7), own)
        return this.interpolate(result, own, age)
    }
    spectate(now: number) {
        if (!this.current) throw Error('Missing initial state')
        return this.done
            ? this.current
            : this.interpolate(this.current.slice(), -1, Math.max(0, now - this.arrival))
    }
    private interpolate(result: Float32Array, own: number, age: number) {
        // Move monotonically through buffered server time, even when packets arrive in bursts.
        this.lastDisplay = Math.max(
            this.lastDisplay,
            Math.min(this.frames[this.frames.length - 1].ms, this.cursor + age)
        )
        while (this.frames.length > 2 && this.frames[1].ms <= this.lastDisplay) this.frames.shift()
        if (this.frames.length >= 2) {
            const [left, right] = this.frames
            const f = Math.min(1, Math.max(0, (this.lastDisplay - left.ms) / Math.max(1, right.ms - left.ms)))
            for (let j = 0; j < result.length; j += 7) {
                if (j === own) continue
                const a = left.poses
                result.set(right.poses.subarray(j, j + 7), j)
                if (Math.hypot(a[j] - result[j], a[j + 1] - result[j + 1], a[j + 2] - result[j + 2]) > 5)
                    continue
                let dot = 0
                for (let k = j + 3; k < j + 7; k++) dot += a[k] * result[k]
                for (let k = j; k < j + 7; k++)
                    result[k] = a[k] * (1 - f) + result[k] * f * (k >= j + 3 && dot < 0 ? -1 : 1)
                const len = Math.hypot(...result.subarray(j + 3, j + 7)) || 1
                for (let k = j + 3; k < j + 7; k++) result[k] /= len
            }
        }
        return result
    }
}
