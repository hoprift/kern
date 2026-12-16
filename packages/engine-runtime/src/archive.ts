import { Match, validCommand, type Trial } from './network.ts'
import type { EngineRuntime } from './engine-bridge.ts'
export interface Film {
    version: 1
    scene: Trial
    hz: number
    names: string[]
    words: number[]
    hash: string
}
export class Playback {
    match: Match
    readonly film: Film
    private runtime: EngineRuntime
    private inputs: Uint16Array
    private seq: Uint32Array
    get length() {
        return this.inputs.length / this.seq.length
    }
    constructor(runtime: EngineRuntime, film: Film) {
        const n = film.names.length
        if (
            film.version !== 1 ||
            !['character', 'racing'].includes(film.scene) ||
            n < 2 ||
            n > 4 ||
            !film.words.length ||
            film.words.length % n ||
            film.words.length > 32 * film.hz * n ||
            !film.words.every((v) => Number.isInteger(v) && v >= 0 && v < 65536 && validCommand(v))
        )
            throw Error('Ungültiges Replay')
        this.film = film
        this.runtime = runtime
        this.inputs = Uint16Array.from(film.words)
        this.seq = new Uint32Array(n)
        this.match = new Match(runtime, film.scene, n, film.hz)
        try {
            this.seek(this.length)
            this.seek(0)
        } catch (e) {
            this.dispose()
            throw e
        }
    }
    seek(target: number) {
        if (!Number.isFinite(target)) throw Error('Ungültiger Tick')
        target = Math.min(this.length, Math.max(0, Math.floor(target)))
        const f = this.film,
            n = this.seq.length
        if (target < this.match.game.tick) {
            this.dispose()
            this.match = new Match(this.runtime, f.scene, n, f.hz)
        }
        while (this.match.game.tick < target && !this.match.done) {
            const offset = this.match.game.tick * n
            this.match.advance(this.inputs.subarray(offset, offset + n), this.seq)
        }
        if (
            target === this.length &&
            (!this.match.done || this.match.game.tick !== target || this.match.game.hash !== f.hash)
        )
            throw Error('Replay stimmt nicht mit dem Endstand überein')
        return this.match.positions
    }
    dispose() {
        this.match.game.dispose()
    }
}
