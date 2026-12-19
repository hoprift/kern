import {npcBuffer,npcStatus} from './npcs.ts'
import type { EngineBridge, EngineRuntime, Snapshot } from './engine-bridge.ts'
import {parseGame,type GameDefinition} from './game-definition.ts'
import {kitStatus,combatStatus} from './game.ts'
import {storyStatus} from './story.ts'
import { buildReplayScene, decodeMeta, encodeMeta, isValley, type ReplayMeta } from './replay.ts'
import { GroundQueries } from './forma/ground.ts'
import { MATERIAL_SETUP, PROFILE_SETUP, RACING_SETUP, WHEEL_SETUP, type TrackLayout } from './track.ts'
import { isMaterial, type MaterialId } from './materials.ts'
import { readCharacter } from './character.ts'

import {
    standings,
    type Role,
    readRound,
    roundFromMarkers,
    type MarkerBinding,
    type RoundRules,
} from './round.ts'
type Scene = 'character' | 'racing' | 'explore' | 'forma'
type Vec3 = [number, number, number]
export interface WorldSource {
    revision: string
    layout: TrackLayout
}
export interface SceneOptions {
    suspension?: boolean
    scene: Scene
    /** Uniform racing surface or slot-based presets on a profiled Forma world. */
    material?: MaterialId | 'forma'
    rules?: RoundRules
    interactions?: true
    players?: readonly Role[]
    markerRound?: Pick<RoundRules, 'countdownTicks' | 'limitTicks' | 'targetPoints' | 'ordered'> & {
        bindings: MarkerBinding[]
    }
    tickRate?: number
    world?: WorldSource
    character?: ReplayMeta['character']
    vehicleParams?: number[]
}
export interface Zone {
    id: number
    center: Vec3
    half: Vec3
    actor?: number
}
export interface Input {
    x: number
    y: number
    actions: number
}
const kinds = ['invalid', 'enter', 'exit', 'contact', 'respawn', 'overflow', 'jump'] as const
export interface GameEvent {
    zoneId?: string
    tick: number
    type: (typeof kinds)[number]
    actor: number
    /** Zone id, or the number of lost events on overflow. */
    value: number
}

import { formaQuat, type EngineStaticCollider } from './forma/package.ts'
function volumePacket(s: EngineStaticCollider) {
    if (s.kind === 'convex') return { kind: 4, data: Float32Array.from(s.points.flat()) }
    const q = s.kind === 'box' ? formaQuat(s.yaw, 0) : s.kind === 'sphere' ? [0, 0, 0, 1] : s.rotation
    const dims =
        'half' in s
            ? s.half
            : [s.radius, s.kind === 'capsule' ? s.segment : s.kind === 'cylinder' ? s.halfHeight : 0, 0]
    const kind = { box: 2, obb: 2, cylinder: 3, sphere: 0, capsule: 5 }[s.kind]
    return { kind, data: Float32Array.from([...s.center, ...dims, ...q]) }
}

/** One scene owns one WASM engine. Loading is synchronous after asset fetch. */
export class GameSession {
    private readonly zoneIds = new Map<number, string>()
    readonly ground?: GroundQueries
    readonly actors: readonly number[]
    private readonly commands: Float32Array
    private readonly board: Uint32Array
    readonly actor: number
    readonly car: number
    readonly character: number
    private readonly engine: EngineBridge
    private readonly meta: ReplayMeta
    private mode: 'paused' | 'running' | 'disposed' = 'paused'
    private replayLength: number | null = null
    private handlers = new Set<(event: GameEvent) => void>()

    static load(runtime: EngineRuntime, options: SceneOptions) {
        const { scene, tickRate = 60, world, character, vehicleParams } = options
        const material = options.material
        if (options.suspension && (options.interactions || options.players || (scene !== 'racing' && scene !== 'forma')))
            throw Error('Suspension requires single-player racing')
        if (material === 'forma') {
            if (!world?.layout.profile || (scene !== 'forma' && scene !== 'explore')) throw Error('Missing Forma profile')
        } else if (material !== undefined && (scene !== 'racing' || !isMaterial(material))) {
            throw Error('Invalid racing material')
        }
        let rules = options.rules
        if (options.markerRound) {
            if (scene !== 'forma' || !world?.layout.markers || rules)
                throw Error('Marker rules need a Forma layout and no separate rules')
            const { bindings, ...timing } = options.markerRound
            rules = roundFromMarkers(world.layout.markers, bindings, timing)
        }
        return new GameSession(
            runtime,
            structuredClone({
                format: 'engine-replay',
                version: 1,
                scene,
                rules,
                players: options.players,
                interactions: options.interactions,
                tickRate,
                setup: options.suspension ? WHEEL_SETUP : material === 'forma' ? MATERIAL_SETUP : scene === 'forma' && world?.layout.profile ? PROFILE_SETUP : RACING_SETUP,
                material: material === 'forma' ? undefined : material,
                world: world?.revision,
                character,
                vehicleParams,
            }),
            world
        )
    }

    static game(runtime:EngineRuntime,definition:GameDefinition,tickRate=60,world?:WorldSource) {
        const game=structuredClone(parseGame(definition))
        return new GameSession(runtime,{format:'engine-replay',version:1,scene:'game',game,tickRate,
            world:game.world==='arena'?undefined:game.world},world)
    }

    static replay(runtime: EngineRuntime, bytes: Uint8Array, world?: WorldSource) {
        const meta = decodeMeta(runtime, bytes)
        const game = new GameSession(runtime, meta, world)
        try {
            const error = game.engine.raw.start_playback(bytes)
            if (error) throw new Error(error)
            game.replayLength = game.engine.raw.playback_status()[3]
            return game
        } catch (error) {
            game.dispose()
            throw error
        }
    }

    private constructor(runtime: EngineRuntime, meta: ReplayMeta, world?: WorldSource) {
        if (
            !['racing', 'character', 'forma', 'explore','game'].includes(meta.scene) ||
            !Number.isFinite(meta.tickRate) ||
            meta.tickRate < 1 ||
            meta.tickRate > 1000
        )
            throw new Error('Invalid scene or rate')
        if (
            (meta.scene === 'forma' || meta.scene === 'explore'||(meta.scene==='game'&&meta.world)) &&
            (!world ||
                !meta.world ||
                meta.world !== world.revision ||
                (meta.scene === 'explore' && !isValley(meta.world)))
        )
            throw new Error('World revision mismatch')
        this.meta = meta
        if(meta.game)this.npcPacket=npcBuffer(meta.game)
        const { engine, vehicleId, characterId } = buildReplayScene(runtime, meta, world?.layout)
        this.engine = engine
        this.car = vehicleId
        this.character = characterId ?? 0
        this.actor = this.character || this.car
        const count = meta.players?.length ?? 1
        this.commands = new Float32Array(count * 3)
        this.board = new Uint32Array(count * 11)
        this.actors = Object.freeze(meta.players ? this.standings.map((s) => s.actor) : [this.actor])
        if (world?.layout.profile && (meta.setup ?? 0) >= PROFILE_SETUP)
            this.ground = new GroundQueries(world.layout.profile, () => this.raw)
        engine.raw.enable_signals()
        try {
            if (meta.scene === 'forma')
                for (const [i, s] of (world?.layout.zones ?? []).entries()) {
                    const key = 0xffffffff - i
                    this.zoneIds.set(key, s.source)
                    const packet = volumePacket(s)
                    for (const actor of this.actors)
                        if (!engine.raw.watch_volume(actor, key, packet.kind, packet.data))
                            throw Error('TRIGGER_INVALID ' + s.source)
                }
        } catch (e) {
            this.dispose()
            throw e
        }
    }

    private readonly roundData = new Uint32Array(8)
    get round() {
        return this.meta.rules ? readRound(this.raw, this.roundData) : undefined
    }
    get standings() {
        return this.meta.rules ? standings(this.raw, this.board) : []
    }
    get status() {
        return this.mode
    }
    private get raw() {
        if (this.mode === 'disposed') throw new Error('Session disposed')
        return this.engine.raw
    }
    /** Only for a second live session built from the same trial setup. */
    restorePrediction(source: GameSession) {
        if (
            source === this ||
            this.tickRate !== source.tickRate ||
            this.meta.scene !== source.meta.scene ||
            this.meta.interactions !== source.meta.interactions ||
            this.actors.length !== source.actors.length ||
            this.replayLength !== null ||
            source.replayLength !== null ||
            !this.meta.players
        )
            throw Error('Incompatible prediction')
        this.raw.restore_prediction(source.raw)
    }
    get tickRate() {
        return this.meta.tickRate
    }
    enableRewind() {
        if (!this.raw.enable_rewind(Uint32Array.from(this.actors))) throw Error('Unsupported actor shapes')
    }
    rewindGap(tick: number, a: number, b: number) {
        if (!Number.isInteger(tick) || tick < 0 || tick > this.tick ||
            ![a,b].every(i => Number.isInteger(i) && i >= 0 && i < this.actors.length)) return null
        return this.raw.rewind_gap(tick,a,b) ?? null
    }
    rewindRay(tick: number, seat: number, direction: readonly number[], range: number) {
        if (!Number.isInteger(tick) || tick < 0 || tick > this.tick || !Number.isInteger(seat) ||
            seat < 0 || seat >= this.actors.length || direction.length !== 3 ||
            !direction.every(Number.isFinite) || !(range > 0 && range <= 1000)) return null
        const hit = this.raw.rewind_ray(tick,seat,Float32Array.from(direction),range)
        return hit.length ? { seat:hit[0], distance:hit[1], tick } : null
    }
    get tick() {
        return this.raw.tick
    }
    get hash() {
        return this.raw.state_hash()
    }
    /** Current simulation position, independent of display interpolation. */
    actorPosition(): [number, number, number] {
        if (this.mode === 'disposed') throw Error('Session disposed')
        const info = this.raw.entity_info(this.actor)
        if (info.length < 3) throw Error('Missing actor')
        return [info[0], info[1], info[2]]
    }
    get riding() {
        return this.raw.riding()
    }
    private readonly gamePacket=new Uint32Array(10)
    /** Activation bits from the most recent gameStatus read. */
    get activations(){return this.gamePacket[9]}
    private readonly npcPacket?:Float32Array
    npcStatus(){
        return this.meta.game&&this.npcPacket&&this.raw.npc_state(this.npcPacket)?npcStatus(this.meta.game,this.npcPacket):null
    }
    private readonly storyPacket=new Uint32Array(23)
    storyStatus(){
        const story=this.meta.game?.story
        return story&&this.raw.story_state(this.storyPacket)?storyStatus(this.storyPacket,story):null
    }
    private readonly kitPacket=new Uint32Array(16)
    kitStatus(){
        return this.meta.game?.kit&&this.raw.kit_state(this.kitPacket)?kitStatus(this.kitPacket):null
    }
    private combatPacket?:Float32Array
    combatStatus() {
        const g=this.meta.game
        if(!g?.combat)return null
        const packet=this.combatPacket??=new Float32Array(2+g.combat.enemies.length*7)
        return this.raw.combat_state(packet)?combatStatus(packet,g):null
    }
    gameStatus() {
        const s=this.gamePacket
        if(!this.meta.game||!this.raw.game_state(s)) return null
        return {phase:['running','won','lost','timeout'][s[0]],elapsed:s[1],health:s[2],score:s[3],
            resource:s[4],fired:s[5],inside:s[6],usable:s[7],last:s[8]}
    }
    get finished() {
        if(this.replayLength!==null) return this.tick>=this.replayLength
        return !!this.meta.game && this.raw.game_state(this.gamePacket) && this.gamePacket[0]!==0
    }
    get divergence() {
        return this.raw.playback_divergence()
    }
    vehicleStatus(){
        return this.car ? this.engine.vehicleStatus(this.car) : null
    }
    characterState() {
        return this.character ? readCharacter(this.raw, this.character) : null
    }

    start() {
        if (this.mode === 'disposed' || this.finished) throw new Error('Session ended')
        this.mode = 'running'
    }
    pause() {
        if (this.mode === 'running') this.mode = 'paused'
    }
    dispose() {
        if (this.mode === 'disposed') return
        this.mode = 'disposed'
        this.handlers.clear()
        this.engine.dispose()
    }
    watch(zone: Zone) {
        if (
            !Number.isInteger(zone.id) ||
            zone.id <= 0 ||
            zone.id > 0xffffffff ||
            !this.raw.watch_zone(
                zone.actor ?? this.actor,
                zone.id,
                Float32Array.from([...zone.center, ...zone.half])
            )
        )
            throw new Error('Invalid or duplicate zone')
    }
    onEvent(handler: (event: GameEvent) => void) {
        if (this.mode === 'disposed') throw new Error('Session disposed')
        this.handlers.add(handler)
        return () => this.handlers.delete(handler)
    }

    record() {
        if (this.tick !== 0 || this.replayLength !== null || this.raw.is_recording)
            throw new Error('Record from a fresh scene')
        this.raw.start_recording(encodeMeta(this.meta), 30)
    }
    save() {
        if (!this.raw.is_recording || !this.tick) throw new Error('No recorded ticks')
        return this.raw.stop_recording()
    }
    /** dt in seconds. The returned view is borrowed until the next WASM call. */
    frame(
        dt: number,
        input: Input = { x: 0, y: 0, actions: 0 },
        others?: ReadonlyMap<number, Input>
    ): Snapshot {
        this.advance(dt,input,others)
        return this.transforms()
    }
    transforms(){return this.engine.syncTransforms()}
    advance(dt:number,input:Input,others?:ReadonlyMap<number,Input>){
        const raw = this.raw
        if (this.mode === 'running') {
            if (this.replayLength === null) {
                if (others)
                    for (const id of others.keys()) {
                        if (this.meta.players?.[this.actors.indexOf(id)] !== 'human' || id === this.actor)
                            throw Error('Not a secondary human')
                    }
                if (this.meta.players) {
                    this.commands.fill(0)
                    for (let i = 0; i < this.actors.length; i++) {
                        const cmd = i === 0 ? input : others?.get(this.actors[i])
                        if (!cmd) continue
                        this.commands[i * 3] = cmd.x
                        this.commands[i * 3 + 1] = cmd.y
                        this.commands[i * 3 + 2] = cmd.actions
                    }
                    if (!raw.set_inputs(this.commands)) throw Error('Invalid input batch')
                } else raw.set_input(input.x, input.y, input.actions)
            }
            raw.update(dt)
            if (this.finished) this.pause()
            const batch = raw.drain_signals()
            for (let i = 0; i < batch.length; i += 4) {
                const event = {
                    tick: batch[i],
                    type: kinds[batch[i + 1]],
                    actor: batch[i + 2],
                    value: batch[i + 3],
                    zoneId: batch[i + 1] <= 2 ? this.zoneIds.get(batch[i + 3]) : undefined,
                }
                for (const fn of this.handlers) fn(event)
            }
        }
        if (this.mode === 'disposed') throw new Error('Session disposed')
    }
}
