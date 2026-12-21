export * from './client.ts'
import {teamMatch,type MatchRules} from './team.ts'
export {teamModes,type MatchRules,type Contacts} from './team.ts'
export {fixedView,bindZones,movementConfig,GRIP_ACTION,type Experience} from './experience.ts'
export {capabilities,blueprintSchema,inspectBlueprint,blueprintFromPrompt,campBlueprint,type Blueprint} from './blueprint.ts'
export type {NPC,Awareness,Squad,NPCState} from './npcs.ts'
import {gameplay,type GameplayDefinition,type GameplayOptions,type GameplaySave} from './gameplay.ts'
export {GAMEPLAY_VERSION,type GameplayDefinition,type GameplayOptions,type GameplaySave,type Gameplay,type GameplayState,type GameplayEvent,type GameplayFrame,type MarkerGame} from './gameplay.ts'
export {reviseMission,reviseBundle,compareMissions} from './mission-edits.ts'
export {presentationFor,palettes,type Presentation} from './presentation.ts'
import { EngineBridge, loadRuntime, type WasmModule } from './engine-bridge.ts'
import { GameSession, type SceneOptions, type WorldSource } from './session.ts'

export { KERN_ABI, TRANSFORM_STRIDE, ACTION_HANDBRAKE, type Snapshot } from './engine-bridge.ts'
export { RESPAWN, RESTART, type Role, type RoundRules, type Standing, type RoundState } from './round.ts'
export type { Input, GameEvent, SceneOptions, Zone, WorldSource, GameSession } from './session.ts'
export type { TrackLayout } from './track.ts'

export { terrainMaterial, type Agent, type GroundQueries } from './forma/ground.ts'
export type { Profile, Material } from './forma/profile.ts'
import { AssetCache, inspectFormaPackage } from './forma/loader.ts'
import { pins, worldKey } from './forma/profile.ts'
import { formaTrackLayout } from './forma/track.ts'
import { arenaInput, bindSimulation, directionalInput, directionalProfile } from './integration.ts'
export { arenaInput, bindSimulation, directionalInput, directionalProfile, type SimulationOptions } from './integration.ts'
export { fixedInput, type TickHandler } from './fixed-input.ts'
export { CHARACTER_ACTION } from './character.ts'
import { observeSimulation, type ShadowOptions } from './shadow.ts'
export type { ShadowOptions } from './shadow.ts'
export { rigFromPreset } from './camera/presets.ts'
export type { CameraRig, RigOptions } from './camera/rig.ts'
export type { CameraSubject, CameraInput, Pose as CameraPose } from './camera/types.ts'
import {prepareGame,playtest} from './game-playtest.ts'
import type {GamePlan} from './game-plan.ts'
export {planGame,generateGame,type GamePlan} from './game-plan.ts'
export type {GameReport,GameAttempt,Playtest} from './game-playtest.ts'
import {prepareMission,type MissionOptions} from './forma-mission.ts'
export type {MissionOptions} from './forma-mission.ts'
export {planMission,type MissionPlan} from './mission-plan.ts'
/** Fetch the matching binary once during boot. The caller owns retry and UI. */
export async function fetchWasm(url:string|URL,timeout=20000){
    const response=await fetch(url,{signal:AbortSignal.timeout(timeout)})
    if(!response.ok)throw Error('Kern WASM HTTP '+response.status)
    return response.arrayBuffer()
}
export const KERN_VERSION = '0.50.0'
export * from './systems.ts'
export {ABILITY,PROGRESSION_ACTION,type Inventory,type Story,type StoryRule} from './story.ts'
export {parseGame,type GameDefinition,type GameObject,type Trigger} from './game-definition.ts'
export type {Kit} from './game-definition.ts'
export {USE,ATTACK,KIT_ACTION} from './game.ts'
export type {Combat,Enemy,Weapon} from './game-definition.ts'

export interface FormaPin {
    world: { id: string; revision: number }
    manifestHash: string
    sourceHash?: string
    assets?: Record<string, number>
}
/** Load verified simulation data without executing package scripts. */
export async function loadForma(
    base: string,
    pin: FormaPin,
    options: { fetch?: typeof fetch; spawnId?: string; signal?: AbortSignal } = {}
): Promise<WorldSource> {
    if (!pin.manifestHash) throw Error('MANIFEST_PIN_REQUIRED')
    const data = await inspectFormaPackage(base, new AssetCache(options.fetch), pins(pin), options)
    if (!data.validation.ok || !data.profile)
        throw Error(data.validation.errors[0]?.message ?? 'PROFILE_REQUIRED')
    return {
        revision: worldKey(pin) + (options.spawnId ? ':spawn=' + options.spawnId : ''),
        layout: formaTrackLayout(
            data.conversion,
            data.markers,
            'spawn',
            data.profile.terrain,
            options.spawnId,
            data.profile
        ),
    }
}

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
    function physics(hz = 60) {
        if (hz !== 60 && hz !== 120) throw Error('Invalid physics rate')
        return new EngineBridge(runtime, 0, hz)
    }
    function shadow(options: ShadowOptions | false) { return observeSimulation(open, options) }
    function game(definition:import('./game-definition.ts').GameDefinition,tickRate=60,world?:WorldSource) {
        return GameSession.game(runtime,definition,tickRate,world)
    }
    return Object.freeze({ version: KERN_VERSION, open, game, replay, verify, loadForma, physics, shadow,
        gameplay:(definition:GameplayDefinition,options?:GameplayOptions)=>gameplay(runtime,KERN_VERSION,definition,options),
        restoreGameplay:(save:GameplaySave,world?:WorldSource)=>gameplay(runtime,KERN_VERSION,save.definition,{world,tickRate:save.tickRate},save),
        prepareGame:(idea:string|GamePlan)=>prepareGame(runtime,idea),
        match:(rules:MatchRules,restore?:Uint32Array)=>teamMatch(runtime,rules,restore),
        prepareBlueprint:(world:WorldSource,blueprint:import('./blueprint.ts').Blueprint)=>prepareMission(runtime,world,{blueprint}),
        prepareMission:(world:WorldSource,options?:MissionOptions)=>prepareMission(runtime,world,options),
        playtest:(definition:unknown,hz=60)=>playtest(runtime,definition,hz),
        shooter_motion: (packet: Float64Array, boxes: Float64Array) => runtime.wasm.shooter_motion(packet, boxes),
        shooter_weapon: (op: number, packet: Float64Array) => runtime.wasm.shooter_weapon(op, packet),
        shooter_sight: (op: number, packet: Float64Array) => runtime.wasm.shooter_sight(op, packet),
        shooter_training: (op: number, packet: Float64Array) => runtime.wasm.shooter_training(op, packet),
        duelTick: (packet: Float64Array) => runtime.wasm.duel_tick(packet),
        traffic: (car: Float64Array, bots: Float64Array, lap: number) => runtime.wasm.traffic(car,bots,lap),
        shotBatch: (triangles: Float64Array, rays: Float64Array) => runtime.wasm.shot_batch(triangles,rays),
        roadPairs: (pairs: Float64Array, lap: number, dt: number) => runtime.wasm.road_pairs(pairs,lap,dt),
        roadEvents: (packet: Float64Array) => runtime.wasm.road_events(packet),
        partyImpact: (packet: Float64Array, event: Float64Array) => runtime.wasm.party_impact(packet,event),
        raceStage: (stage: number, packet: Float64Array) => runtime.wasm.race_stage(stage,packet),
        raceMotion: (packet: Float64Array) => runtime.wasm.race_motion(packet),
        raceGrid: (rows: Float64Array) => runtime.wasm.race_grid(rows),
        raceItems: (rows: Float64Array) => runtime.wasm.race_items(rows),
        raceContacts: (packet: Float64Array, rows: Float64Array, lap: number) => runtime.wasm.race_contacts(packet,rows,lap),
        roadTick: (packet: Float64Array) => runtime.wasm.road_tick(packet),
        arenaInput, bindSimulation, directionalInput, directionalProfile })
}
export type Kern = Awaited<ReturnType<typeof createKern>>

export { encodeControls, networkLink, playbackClock, retryDelay, correctionWeight } from './network60.ts'

export { graphicsProfile, detailCount, frameBudget, presentationClock, framePacer, detailScale, shadowClock } from './graphics.ts'
export { effectPool, roomResponse, soundPath, surfaceEffect } from './feedback.ts'
export {missionSource,type MissionBundle} from './forma-bundle.ts'
export * from './style.ts'
export * from './lagoon.ts'
export * from './landscape.ts'
export * from './components.ts'
export * from './terrain-traversal.ts'
export * from './mechanics.ts'
export * from './adaptive.ts'
export * from './balance.ts'
export * from './npc-mind.ts'
export * from './missions.ts'
export * from './motion-layers.ts'
export * from './material-reactions.ts'
export * from './shooter-traversal.ts'
export * from './race-action.ts'
export * from './building.ts'
export * from './targeting.ts'
export * from './playability.ts'
export * from './race-events.ts'
export * from './shooter-tools.ts'
export * from './navigation.ts'
export * from './replication.ts'
export * from './bag.ts'
