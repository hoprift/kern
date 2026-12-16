import { loadRuntime, type WasmModule } from './engine-bridge.ts'
import { GameSession, type SceneOptions, type WorldSource } from './session.ts'

export { KERN_ABI, TRANSFORM_STRIDE, ACTION_HANDBRAKE, type Snapshot } from './engine-bridge.ts'
export { RESPAWN, RESTART, type Role, type RoundRules, type Standing, type RoundState } from './round.ts'
export type { Input, GameEvent, SceneOptions, Zone, WorldSource, GameSession } from './session.ts'
export type { TrackLayout } from './track.ts'

export {terrainMaterial,type Agent,type GroundQueries} from './forma/ground.ts'
export type {Profile,Material} from './forma/profile.ts'
export const KERN_VERSION = '0.1.0'

/** One shared WASM instance. Each successful open or replay owns an independent session. */
export async function createKern(module: WasmModule, source?: BufferSource) {
    const runtime = await loadRuntime(module, source)
    function open(options: SceneOptions) {
        return GameSession.load(runtime, options)
    }
    function replay(bytes: Uint8Array, world?: WorldSource) {
        return GameSession.replay(runtime, bytes, world)
    }
    /** Check recordings without modifying an active scene. Never loop on a stalled replay. */
    function verify(bytes: Uint8Array, world?: WorldSource) {
        const game = replay(bytes, world)
        try {
            game.start()
            while (!game.finished) {
                const tick = game.tick
                game.frame(1 / game.tickRate)
                if (game.divergence) throw Error('Replay mismatch at tick ' + game.tick)
                if (game.tick <= tick && !game.finished) throw Error('Replay stalled at tick ' + tick)
            }
            return { tick: game.tick, hash: game.hash }
        } finally {
            game.dispose()
        }
    }
    return Object.freeze({ version: KERN_VERSION, open, replay, verify })
}
export type Kern = Awaited<ReturnType<typeof createKern>>
