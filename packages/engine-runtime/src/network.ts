import { RemoteView } from './remote-view.ts'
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
    return Number.isInteger(word) && word >= 0 && word <= 65535 &&
        (word & ~(((RESPAWN | 7) << 4) | 15)) === 0 && (word & 3) < 3 && ((word >> 2) & 3) < 3
}

// Per connection. Only accept ticks the server has actually published to this seat.
export class CommandGate {
    private seen = 0
    private tokens = 32
    private last = 0
    accept(scene: Trial, hz: number, current: number, published: number, previous: number,
        seq: number, tick: number, word: number, now: number) {
        if (!Number.isFinite(now) || now < this.last) return false
        this.tokens = Math.min(32, this.tokens + (now - this.last) * 2 * hz / 1000)
        this.last = now
        const allowed = RESPAWN | (scene === 'racing' ? 1 : 6)
        if (!Number.isInteger(seq) || seq <= previous || seq > previous + 256 || seq > 0xffffffff ||
            !Number.isInteger(tick) || tick < this.seen || tick > published || tick > current ||
            current - tick > hz * 2 || !validCommand(word) || ((word >>> 4) & ~allowed) ||
            this.tokens < 1) return false
        this.tokens--
        this.seen = tick
        return true
    }
}
// Stable command objects for the lifetime of a room. The session consumes them synchronously.
const controls = new WeakMap<GameSession, { inputs: Input[]; others: Map<number, Input> }>()
export function command(seq: number, tick: number, word: number) {
    const data = new DataView(new ArrayBuffer(10))
    data.setUint32(0, seq, true)
    data.setUint32(4, tick, true)
    data.setUint16(8, word, true)
    return data.buffer
}

export function trialSession(runtime: EngineRuntime, scene: Trial, count: number, hz = 60, interactions = false) {
    if (!Number.isInteger(count) || count < 2 || count > 4) throw Error('Invalid seats')
    const game = GameSession.load(runtime, {
        scene,
        players: Array(count).fill('human'),
        tickRate: hz,
        rules: trialRules(scene, hz),
        interactions: interactions ? true : undefined,
    })
    game.start()
    return game
}
export function step(game: GameSession, words: Uint16Array) {
    if (words.length !== game.actors.length) throw Error('Invalid command count')
    let batch = controls.get(game)
    if (!batch) {
        const inputs = game.actors.map(() => ({x:0,y:0,actions:0}))
        const others = new Map<number,Input>()
        for (let i=1;i<inputs.length;i++) others.set(game.actors[i],inputs[i])
        batch = { inputs, others }
        controls.set(game,batch)
    }
    for (let i=0;i<words.length;i++) {
        const word = words[i], cmd = batch.inputs[i]
        cmd.x = (word & 3)-1
        cmd.y = ((word >> 2) & 3)-1
        cmd.actions = word >> 4
    }
    return game.frame(1/game.tickRate,batch.inputs[0],batch.others)
}
function poses(game: GameSession, s: Snapshot, out: Float32Array = new Float32Array(game.actors.length * 7)) {
    game.actors.forEach((id, i) => {
        const start = s.ids.indexOf(id) * s.stride
        for (let j=0;j<7;j++) out[i*7+j]=s.data[start+j]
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
    constructor(runtime: EngineRuntime, scene: Trial, count: number, hz = 60, interactions = false) {
        this.game = trialSession(runtime, scene, count, hz, interactions)
        this.game.enableRewind()
        const rules = trialRules(scene, hz)
        this.history = new Uint16Array((rules.countdownTicks + rules.limitTicks + 2) * count)
        this.ack = new Uint32Array(count)
        this.positions = poses(this.game, this.game.frame(0))
    }
    advance(words: Uint16Array, seq: Uint32Array) {
        if (this.done) return
        if (words.length !== this.ack.length || seq.length !== words.length || !words.every(validCommand))
            throw Error('Invalid command batch')
        this.history.set(words, this.game.tick * words.length)
        this.ack.set(seq)
        poses(this.game, step(this.game, words), this.positions)
        this.done = finished(this.game)
    }
    packet(base: number, compact = false) {
        const tick = this.game.tick,
            n = this.ack.length
        if (!Number.isInteger(base) || base < 0 || base > tick) throw RangeError('Invalid history base')
        const data = new DataView(new ArrayBuffer(16 + n * (compact ? 4 : 32) + (compact ? 1 : 2) * n * (tick - base)))
        data.setUint32(0, tick, true)
        data.setUint32(4, compact ? base | 0x80000000 : base, true)
        data.setBigUint64(8, BigInt('0x' + this.game.hash), true)
        this.ack.forEach((v, i) => data.setUint32(16 + i * 4, v, true))
        if (compact) {
            // Digital axes and three buttons fit in seven bits. Move respawn to bit 7.
            for (let i=base*n; i<tick*n; i++) {
                const word = this.history[i]
                if (!validCommand(word)) throw Error('Unsupported compact command')
                data.setUint8(16 + n*4 + i-base*n, (word & 127) | ((word >> 3) & 128))
            }
            return data.buffer
        }
        this.positions.forEach((v, i) => data.setFloat32(16 + n * 4 + i * 4, v, true))
        for (let i = base * n; i < tick * n; i++)
            data.setUint16(16 + n * 32 + (i - base * n) * 2, this.history[i], true)
        return data.buffer
    }
}

export class Replica {
    private observers?: RemoteView[]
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
    private readonly predictions: Float32Array
    private readonly scratch: Uint16Array
    private readonly local: Float32Array
    private predictionBase = 0
    private predictionCount = 0
    private correction = new Float32Array(3)
    private correctionAt = -Infinity
    private rtt?: number
    corrections = 0
    snaps = 0
    private requested = -Infinity
    private waitingForGap = false
    private firstPoll?: number
    get recovering() { return this.waitingForGap }
    recoveries = 0
    resyncs = 0
    get predictionTicks() { return this.lead }
    done = false
    constructor(runtime: EngineRuntime, scene: Trial, count: number, seat: number, hz = 60, interactions = false, observe = false) {
        if (!Number.isInteger(seat) || seat < 0 || seat >= count) throw Error('Invalid seat')
        const rules = trialRules(scene, hz)
        this.maxTicks = rules.countdownTicks + rules.limitTicks
        this.lead = hz / 20
        this.seat = seat
        if (observe) this.observers = Array.from({length: count},()=>new RemoteView(scene==='racing'))
        this.confirmed = trialSession(runtime, scene, count, hz, interactions)
        this.predicted = trialSession(runtime, scene, count, hz, interactions)
        this.words = new Uint16Array(count).fill(neutral)
        this.scratch = new Uint16Array(count)
        this.local = new Float32Array(count*7)
        this.predictions = new Float32Array(3*(hz/2))
    }
    dispose() {
        this.frames.length = this.pending.length = this.predictionCount = 0
        this.current = undefined
        this.observers = undefined
        this.confirmed.dispose()
        this.predicted.dispose()
    }
    private requestSuffix(now:number, request:(base:number)=>void) {
        this.waitingForGap = true
        if (now - this.requested < 300) return
        this.requested = now
        this.resyncs++
        request(this.confirmed.tick)
    }
    /** A lost initial/final update or repair has no subsequent packet to expose the gap. */
    pollStream(now:number, request:(base:number)=>void) {
        if (!Number.isFinite(now)) throw Error('Invalid stream time')
        if (this.done) return
        this.firstPoll ??= now
        const last = this.current ? this.arrival : this.firstPoll
        if (this.waitingForGap || now - last >= 750) this.requestSuffix(now,request)
    }
    /** Request only the missing input suffix. Ignore late duplicates on a live stream. */
    receiveStream(packet: ArrayBuffer, now: number, request: (base: number) => void) {
        if (packet.byteLength < 16 || !Number.isFinite(now)) throw Error('Invalid state header')
        const view = new DataView(packet)
        const tick = view.getUint32(0,true), base = view.getUint32(4,true) & 0x7fffffff
        if (base > tick || tick > this.maxTicks) throw Error('Invalid state range')
        const confirmed = this.confirmed.tick
        if (this.current && tick <= confirmed) return false
        if (base !== confirmed) {
            this.requestSuffix(now,request)
            return false
        }
        this.receive(packet,now)
        return true
    }
    receive(packet: ArrayBuffer, now: number) {
        const hz = this.confirmed.tickRate
        const data = new DataView(packet),
            n = this.words.length
        if (packet.byteLength < 16 || !Number.isFinite(now)) throw Error('Invalid state header')
        const tick = data.getUint32(0, true), header = data.getUint32(4, true),
            compact = header >= 0x80000000, base = header & 0x7fffffff
        if (
            base !== this.confirmed.tick ||
            tick < base ||
            tick > this.maxTicks ||
            packet.byteLength !== 16 + n * (compact ? 4 : 32) + (compact ? 1 : 2) * n * (tick - base)
        )
            throw Error('Invalid state packet')
        const ack = data.getUint32(16 + 4 * this.seat, true)
        // Stage untrusted history in the prediction engine. No acknowledgement,
        // display data or confirmed tick is committed until the entire suffix verifies.
        const next = new Float32Array(n*7)
        if (!compact) for (let i=0;i<next.length;i++) {
            next[i] = data.getFloat32(16+n*4+i*4,true)
            if (!Number.isFinite(next[i])) throw Error('Invalid server pose')
        }
        this.predicted.restorePrediction(this.confirmed)
        try {
            for (let t=base;t<tick;t++) {
                for (let i=0;i<n;i++) {
                    const j=(t-base)*n+i
                    const b=compact ? data.getUint8(16+n*4+j) : 0
                    const word=compact ? (b & 127) | ((b & 128)<<3) : data.getUint16(16+n*32+2*j,true)
                    if (!validCommand(word)) throw Error('Invalid server command')
                    this.scratch[i]=word
                }
                step(this.predicted,this.scratch)
            }
            if (this.predicted.hash !== data.getBigUint64(8,true).toString(16).padStart(16,'0'))
                throw Error('Simulation weicht vom Server ab')
            const verified = poses(this.predicted,this.predicted.frame(0),this.local)
            if (!compact && !verified.every((value,i)=>value===next[i])) throw Error('Inconsistent server pose')
            next.set(verified)
        } catch (error) {
            this.predicted.restorePrediction(this.confirmed)
            this.predictionCount=0
            throw error
        }
        this.confirmed.restorePrediction(this.predicted)
        if (tick>base) this.words.set(this.scratch)
        this.seq = Math.max(this.seq, ack)
        while (this.pending.length && this.pending[0].seq <= ack) {
            const cmd = this.pending.shift()!
            if (cmd.seq === ack) {
                const sample = Math.max(0, Math.min(400, now - cmd.time))
                this.rtt = this.rtt === undefined ? sample : .75 * this.rtt + .25 * sample
                this.lead = Math.min(hz * .4, Math.max(hz / 30, Math.round(this.rtt * hz / 1000)))
            }
        }
        this.done = finished(this.confirmed)

        this.current = next
        // Compare poses at the same tick, never with the latest speculative head.
        const old = tick-this.predictionBase-1
        if (old>=0 && old<this.predictionCount && !this.waitingForGap) {
            for (let k=0;k<3;k++) this.correction[k] = this.predictions[3*old+k] - this.current[7*this.seat+k]
            const distance = Math.hypot(...this.correction)
            if (distance > 2) this.snaps++
            else if (distance > .001) this.corrections++
            this.correctionAt = distance > .001 && distance <= 2 ? now : -Infinity
        } else this.correctionAt = -Infinity
        const ms = (tick * 1000) / hz
        if (this.waitingForGap) {
            this.recoveries++
            this.frames.length = 0
            this.lastDisplay = -Infinity
            this.interval = this.jitter = 0
            this.waitingForGap = false
        }
        if (this.frames.length && tick > base) {
            this.interval = ((tick - base) * 1000) / hz
            const deviation = Math.min(200, Math.abs(now - this.arrival - this.interval))
            this.jitter += (deviation - this.jitter) / 8
        }
        this.observers?.forEach((view,i)=>view.push(next,i*7,ms,now))
        this.frames.push({ ms, poses: this.current })
        if (this.frames.length > 20) this.frames.shift()
        this.cursor = ms - this.bufferMs
        this.arrival = now
        this.predictionBase=tick
        this.predictionCount=0
    }
    sample(input: Input, now: number, send: (buffer: ArrayBuffer) => void) {
        if (!Number.isFinite(now)) throw Error('Invalid sample time')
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
            const cmds = this.scratch
            cmds.set(this.words)
            for (const cmd of this.pending) {
                if (this.predicted.tick + 1 < cmd.target) break
                cmds[this.seat] = cmd.word
            }
            if (offset >= this.lead - 1) cmds[this.seat] = word
            local = poses(this.predicted, step(this.predicted, cmds), this.local)
            for(let k=0;k<3;k++) this.predictions[3*offset+k]=local[own+k]
            this.predictionCount=offset+1
        }
        local ??= poses(this.predicted, this.predicted.frame(0), this.local)
        result.set(local.subarray(own, own + 7), own)
        const weight = Math.max(0, Math.min(1, 1 - (now - this.correctionAt) / 120))
        for (let k=0;k<3;k++) result[own+k] += weight * this.correction[k]
        return this.interpolate(result, own, age)
    }
    /** Borrowed xyz vector. Never changes the confirmed or predicted state. */
    observePosition(seat: number, now: number, dt: number) {
        const view = this.observers?.[seat]
        if (!view) throw Error('Missing observer')
        return view.sample(now,dt)
    }
    spectate(now: number, snapRespawns = false) {
        if (!Number.isFinite(now)) throw Error('Invalid sample time')
        if (!this.current) throw Error('Missing initial state')
        if (this.done) return this.current
        const view = this.interpolate(this.current.slice(), -1, Math.max(0, now - this.arrival))
        // In the arena the remote avatar resets immediately on teleport. Do not
        // replay queued pre-respawn positions, or discard the other players' history.
        if (snapRespawns) {
            for (let j = 0; j < view.length; j += 7) {
                for (let i = this.frames.length - 1; i > 0 && this.frames[i].ms > this.lastDisplay; i--) {
                    const a = this.frames[i - 1].poses, b = this.frames[i].poses
                    if (Math.hypot(a[j]-b[j], a[j+1]-b[j+1], a[j+2]-b[j+2]) > 5) {
                        view.set(b.subarray(j, j + 7), j)
                        break
                    }
                }
            }
        }
        return view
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
