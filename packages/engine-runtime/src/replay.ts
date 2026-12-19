// Replay helpers shared by the playground and the Node tools.
// The binary format lives in Rust (engine_core::replay); here we only add
// the frontend metadata needed to rebuild a scene before playback.
import { EngineBridge, type EngineRuntime } from './engine-bridge.ts';
import { parseGame,type GameDefinition } from './game-definition.ts';
import { buildGame } from './game.ts';
import { addCourse, buildCourse, characterArray, type CharacterConfig } from './character.ts';
import { explorationLayout } from './forma/track.ts';
import { touringParams } from './vehicle-params.ts';
import { addPlayers, standings, type Standing,type Role, installRound, readRound, type RoundRules, type RoundState } from './round.ts';
import { DRIVE_SCRIPTS } from './drive-tests.ts';
import { RACING_SETUP, setupRacing, testTrack, WHEEL_SETUP, type WheelCourse, type TrackLayout } from './track.ts';
import { isMaterial, type MaterialId } from './materials.ts';
import { COURSE_STARTS, type CourseStart } from './character.ts';

export interface ReplayMeta {
  format: 'engine-replay';
  version: 1;
  /** Scene that must be rebuilt before playback (see `buildReplayScene`). */
  scene: 'racing' | 'drive' | 'forma' | 'character' | 'explore' | 'game';
  game?:GameDefinition;
  character?: CharacterConfig;
  courseStart?: CourseStart;
  rules?:RoundRules;
  interactions?:true;
  players?:readonly Role[];
  /** Forma world (`id@revision`) for scene `forma`. */
  world?: string;
  tickRate: number;
  /** Racing setup version (`RACING_SETUP`); missing = 1 (phase 1). */
  setup?: number;
  /** Absent in legacy recordings using the circular vehicle footprint. */
  carBox?: true;
  material?: MaterialId;
  wheelCourse?: WheelCourse;
  /** Vehicle parameters used during recording. */
  vehicleParams?: number[];
  note?: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function encodeMeta(meta: ReplayMeta): Uint8Array {
  return encoder.encode(JSON.stringify(meta));
}

export function decodeMeta(runtime: EngineRuntime, bytes: Uint8Array): ReplayMeta {
  const raw = runtime.wasm.replay_meta(bytes);
  if (!raw) throw new Error('Keine gültige Replay-Datei');
  const meta = JSON.parse(decoder.decode(raw)) as ReplayMeta;
  if (meta.carBox!==undefined && (meta.carBox!==true || !['racing','forma','explore'].includes(meta.scene)))
    throw Error('Ungültige Fahrzeugform');
  if (meta.courseStart !== undefined && (meta.scene !== 'character' || typeof meta.courseStart !== 'string' ||
      !Object.hasOwn(COURSE_STARTS, meta.courseStart))) throw Error('Ungültiger Parcoursstart');
  if (meta.wheelCourse !== undefined && (meta.scene !== 'racing' || meta.setup !== WHEEL_SETUP ||
      meta.material !== undefined || !['split', 'ramp'].includes(meta.wheelCourse))) throw Error('Ungültiger Radtest');
  if (meta.material !== undefined && (meta.scene !== 'racing' || !isMaterial(meta.material)))
    throw Error('Ungültiger Testbelag');
  if (meta.format !== 'engine-replay' || meta.version !== 1) throw new Error('Unbekanntes Replay-Format');
  if(meta.scene==='game') {
    const game=parseGame(meta.game);
    if(meta.rules || meta.players || meta.interactions || meta.world!==(game.world==='arena'?undefined:game.world))
      throw Error('Widersprüchliche Spieldefinition');
  }
  if (!['racing','drive','forma','character','explore','game'].includes(meta.scene) ||
      !Number.isFinite(meta.tickRate) || meta.tickRate < 1 || meta.tickRate > 1000 ||
      (meta.scene === 'explore' && !isValley(meta.world))) throw new Error('Ungültige Replay-Szene');
  return meta;
}

export const VALLEY = 'mediterranean-valley@1';
export function isValley(world?: string) {
  return world === VALLEY || (typeof world === 'string' && world.startsWith(VALLEY + '#') &&
    /^[a-f0-9]{64}$/.test(world.slice(VALLEY.length + 1)));
}

export function setupValley(engine: EngineBridge, layout: TrackLayout, setup = RACING_SETUP, carBox=false) {
  const vehicleId = setupRacing(engine, explorationLayout(layout), touringParams(), setup,undefined,carBox);
  const ids = engine.raw.start_exploring(vehicleId);
  if (ids.length !== 2) throw new Error('Kein freier Einstieg oder Patrouillenweg.');
  return { vehicleId, ids };
}

/**
 * Builds the world a replay was recorded in. Returns the engine (state
 * equal to the recording start if the scene setup is unchanged).
 */
export function buildReplayScene(
  runtime: EngineRuntime,
  meta: ReplayMeta,
  /** Required for `forma` replays: the layout built from the same package. */
  formaTrack?: TrackLayout,
): { engine: EngineBridge; vehicleId: number; characterId?: number } {
  if(meta.players!==undefined&&!meta.rules) throw Error('Participants require round rules');
  if(meta.scene==='game') return buildGame(runtime,meta.game,meta.tickRate,formaTrack);
  if(meta.interactions !== undefined && (meta.interactions !== true || !meta.players ||
      (meta.scene !== 'character' && meta.scene !== 'racing'))) throw Error('Invalid interaction course');
  const scene=buildActors(runtime,meta,formaTrack);
  if(meta.rules!==undefined) {
    try {
      if(!['racing','character','forma'].includes(meta.scene))throw Error('Unsupported round scene');
      installRound(scene.engine.raw,scene.characterId??scene.vehicleId,meta.rules);
      if(meta.players!==undefined)addPlayers(scene.engine.raw,meta.players);
      if(meta.interactions && meta.players) {
        const raw = scene.engine.raw;
        const cars = meta.scene === 'racing';
        const seats = standings(raw, new Uint32Array(11 * meta.players.length));
        if (cars) for (const seat of seats) {
          if (!raw.set_body(seat.actor, 0, 1200, 0.5, 0.15, 0, 0)) throw Error('Invalid vehicle body');
        }
        // Fixed recipe shared by prediction, replay and the authoritative test room.
        const x = cars ? 60 : 0;
        const z = cars ? 7 : 1;
        for (const dx of [-2, 0, 2]) {
          const box = raw.spawn(x + dx, 0.5, z, 1);
          if (!raw.set_collider_obb(box, [0.6, 0.5, 0.4, 0, 0.28, 0, 0.96]) ||
              !raw.set_body(box, 0, cars ? 80 : 8, 0.45, 0.15, 0, 0.6))
            throw Error('Invalid dynamic obstacle');
        }
        const mover = raw.spawn(x, cars ? 0.5 : -0.25, cars ? 14 : 4, 1);
        if (!raw.set_collider_obb(mover, [3, cars ? 0.5 : 0.25, 1, 0, 0, 0, 1]) ||
            !raw.set_body(mover, 1, 1, 0.6, 0, 0, 0) ||
            !raw.set_velocity(mover, 0.25, 0, 0) || !raw.set_angular_velocity(mover, 0, 0.12, 0))
          throw Error('Invalid moving obstacle');
      }
    } catch(e){scene.engine.dispose();throw e;}
  }
  return scene;
}

function buildActors(runtime:EngineRuntime,meta:ReplayMeta,formaTrack?:TrackLayout):{engine:EngineBridge;vehicleId:number;characterId?:number}{
  if (meta.scene === 'character') {
    const engine = new EngineBridge(runtime, 0, meta.tickRate);
    try {
      const course = buildCourse(meta.courseStart);
      if (addCourse(engine.raw, course)) throw new Error('Parcours ungültig');
      const characterId = engine.raw.spawn_character(...course.spawn, Math.PI, characterArray(meta.character));
      if (!characterId) throw new Error('Ungültiges Figurenprofil');
      return {engine, vehicleId:0, characterId};
    } catch (e) { engine.dispose(); throw e; }
  }
  if (meta.scene === 'explore') {
    if (!formaTrack || !isValley(meta.world)) throw new Error('Valley r1 fehlt');
    const engine = new EngineBridge(runtime, formaTrack.halfExtent, meta.tickRate);
    try {
      const {vehicleId,ids} = setupValley(engine, formaTrack, meta.setup, meta.carBox);
      return {engine,vehicleId,characterId:ids[0]};
    } catch (e) { engine.dispose(); throw e; }
  }
  if (meta.scene === 'racing' || meta.scene === 'forma') {
    if (meta.scene === 'forma' && !formaTrack) throw new Error('Forma-Replay braucht das Weltpaket (formaTrack)');
    const track = meta.scene === 'forma' ? formaTrack! : testTrack(meta.wheelCourse);
    const engine = new EngineBridge(runtime, track.halfExtent, meta.tickRate);
    try {
      const vehicleId = setupRacing(engine, track, meta.vehicleParams, meta.setup ?? 1, meta.material,meta.carBox);
      return { engine, vehicleId };
    } catch (e) { engine.dispose(); throw e; }
  }
  const engine = new EngineBridge(runtime, 0, meta.tickRate);
  const vehicleId = engine.raw.spawn_vehicle(0, 0.5, 0, 0);
  if (meta.vehicleParams) engine.raw.set_vehicle_params(vehicleId, Float32Array.from(meta.vehicleParams));
  return { engine, vehicleId };
}

export interface ReplayRunResult {
  ok: boolean;
  error?: string;
  ticks: number;
  checkpointsChecked: number;
  round?:RoundState;
  standings?:Standing[];
  divergence: { tick: number; expected: string; actual: string; field?:string } | null;
  finalHash: string;
  expectedFinalHash: string;
  ms: number;
}

/** Rebuilds the scene and plays the replay as fast as possible. */
export function runReplay(runtime: EngineRuntime, bytes: Uint8Array, formaTrack?: TrackLayout): ReplayRunResult {
  const summary = JSON.parse(runtime.wasm.replay_summary(bytes)) as { ok: boolean; error?: string; final_hash?: string; ticks?: number };
  const empty = { ticks: 0, checkpointsChecked: 0, divergence: null, finalHash: '', expectedFinalHash: summary.final_hash ?? '', ms: 0 };
  if (!summary.ok) return { ok: false, error: summary.error, ...empty };
  let meta: ReplayMeta;
  try {
    meta = decodeMeta(runtime, bytes);
  } catch (e) {
    return { ok: false, error: String((e as Error).message), ...empty };
  }
  let engine: EngineBridge;
  try {
    engine = buildReplayScene(runtime, meta, formaTrack).engine;
  } catch (e) {
    return { ok: false, error: (e as Error).message, ...empty };
  }
  try {
    const error = engine.raw.start_playback(bytes);
    if (error) return { ok: false, error, ...empty };
    const t0 = performance.now();
    engine.raw.run_playback_to_end();
    const ms = performance.now() - t0;
    const s = engine.raw.playback_status();
    const div = engine.raw.playback_divergence();
    const [tick, expected, actual,field] = div ? div.split(' ') : [];
    const finalHash = engine.raw.state_hash();
    return {
      ok: !div && finalHash === summary.final_hash,
      ticks: s[2],
      checkpointsChecked: s[4],
      ...(meta.rules ? {round:readRound(engine.raw)}:{}),
      ...(meta.players?{standings:standings(engine.raw,new Uint32Array(11*meta.players.length))}:{}),
      divergence: div ? { tick: Number(tick), expected, actual,...(field?{field}:{}) } : null,
      finalHash,
      expectedFinalHash: summary.final_hash ?? '',
      ms,
    };
  } finally {
    engine.dispose();
  }
}

/** Records a drive script as replay (used by tests and `replay_run`). */
export function recordDriveScript(runtime: EngineRuntime, scriptId: string, scene: ReplayMeta['scene'] = 'drive'): Uint8Array {
  const script = DRIVE_SCRIPTS.find((s) => s.id === scriptId);
  if (!script) throw new Error(`unknown drive script ${scriptId}`);
  const meta: ReplayMeta = { format: 'engine-replay', version: 1, scene, setup: RACING_SETUP, tickRate: 60, note: `drive script ${scriptId}` };
  const { engine } = buildReplayScene(runtime, meta);
  try {
    engine.raw.start_recording(encodeMeta(meta), 30);
    for (let t = 0; t < script.ticks; t++) {
      const [x, y, a] = script.input(t);
      engine.raw.set_input(x, y, a);
      engine.raw.step();
    }
    return engine.raw.stop_recording();
  } finally {
    engine.dispose();
  }
}
