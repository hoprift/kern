// M16 quality pass: long runs, memory/leaks across scene switches, typed
// array views after memory growth, bad input, physics stability,
// determinism, build size and load time. Prints one JSON object.
//
//   node --expose-gc tools/quality.ts [--quick]
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { EngineBridge, type EngineRuntime } from '../packages/engine-runtime/src/engine-bridge.ts';
import { addCourse, buildCourse, CHARACTER_ACTION, characterArray, type CourseRaw } from '../packages/engine-runtime/src/character.ts';
import { buildSandbox } from '../packages/engine-runtime/src/physics.ts';
import { directionalInput, directionalProfile } from '../packages/engine-runtime/src/integration.ts';
import { summarize } from '../packages/engine-runtime/src/stats.ts';
import { buildReplayScene, recordDriveScript } from '../packages/engine-runtime/src/replay.ts';
import { DRIVE_SCRIPTS } from '../packages/engine-runtime/src/drive-tests.ts';
import { setupRacing } from '../packages/engine-runtime/src/track.ts';
import { formaTrackFor, formaWorlds } from './engine-ops.ts';
import { loadNodeRuntime, ROOT } from './node-runtime.ts';

const quick = process.argv.includes('--quick');
const LONG = quick ? 10_000 : 100_000;
const rt = await loadNodeRuntime();
const gc = (globalThis as { gc?: () => void }).gc;
const r = (v: number, d = 4) => +v.toFixed(d);
const mem = () => rt.memory.buffer.byteLength;
const heap = () => {
  gc?.();
  return process.memoryUsage().heapUsed;
};
const ms = (a: number[]) => {
  const s = summarize(a);
  return { median: r(s.median), p95: r(s.p95), p99: r(s.p99), max: r(s.max ?? Math.max(...a)) };
};
type Raw = EngineBridge['raw'] & CourseRaw;

/** All transform floats finite? */
function finite(e: EngineBridge): boolean {
  const s = e.syncTransforms();
  for (let i = 0; i < s.data.length; i++) if (!Number.isFinite(s.data[i])) return false;
  return true;
}

// --- Scenes -------------------------------------------------------------------

interface Scene {
  id: string;
  build: () => Promise<{ engine: EngineBridge; input: (t: number) => void }>;
}

const script = DRIVE_SCRIPTS.find((d) => d.id === 'slalom')!;
const world = formaWorlds().find((w) => w.startsWith('mediterranean')) ?? formaWorlds()[0];
const formaTrack = world ? await formaTrackFor(world) : undefined;

const SCENES: Scene[] = [
  {
    id: 'racing',
    build: async () => {
      const { engine } = buildReplayScene(rt, { format: 'engine-replay', version: 1, scene: 'racing', tickRate: 60, setup: 2 } as never);
      return { engine, input: (t) => engine.raw.set_input(...(script.input(t % script.ticks) as [number, number, number])) };
    },
  },
  {
    id: 'forma-large',
    build: async () => {
      const engine = new EngineBridge(rt, formaTrack!.halfExtent, 60);
      setupRacing(engine, formaTrack!);
      return { engine, input: (t) => engine.raw.set_input(Math.sin(t * 0.004), 0.8, 0) };
    },
  },
  {
    id: 'physics-pit-100',
    build: async () => {
      const engine = new EngineBridge(rt, 0, 60);
      buildSandbox(engine.raw, 'pit-100');
      return { engine, input: () => engine.raw.set_input(0, 0, 0) };
    },
  },
  {
    id: 'characters-10',
    build: async () => {
      const engine = new EngineBridge(rt, 0, 60);
      const raw = engine.raw as Raw;
      addCourse(raw, buildCourse());
      for (let i = 0; i < 10; i++) raw.spawn_character(-20 + i * 4, 2, 4, i, characterArray());
      return { engine, input: (t) => raw.set_input(Math.sin(t * 0.01), 1, CHARACTER_ACTION.run | (t % 70 === 0 ? CHARACTER_ACTION.jump : 0)) };
    },
  },
  {
    id: 'directional-10',
    build: async () => {
      const engine = new EngineBridge(rt, 0, 60);
      const raw = engine.raw as Raw;
      addCourse(raw, buildCourse());
      for (let i = 0; i < 10; i++) raw.spawn_character(-20 + i * 4, 2, 4, i, characterArray(directionalProfile));
      return { engine, input: (t) => {
        const v = directionalInput({ x: Math.sin(t * 0.01), y: 1,
          actions: CHARACTER_ACTION.run | (t % 70 === 0 ? CHARACTER_ACTION.jump : 0) });
        raw.set_input(v.x, v.y, v.actions);
      } };
    },
  },
];

// --- 1. Long runs: timing, finiteness, memory, determinism ---------------------

async function longRun(scene: Scene) {
  const run = async (timing: boolean) => {
    const { engine, input } = await scene.build();
    const m0 = mem();
    const samples: number[] = [];
    let ok = true;
    for (let t = 0; t < LONG; t++) {
      input(t);
      const t0 = timing ? performance.now() : 0;
      engine.raw.step();
      if (timing) samples.push(performance.now() - t0);
      if (t % 10_000 === 9_999 && !finite(engine)) ok = false;
    }
    ok &&= finite(engine);
    const hash = engine.raw.state_hash();
    const grew = mem() - m0;
    const entities = engine.syncTransforms().count;
    engine.dispose();
    return { samples, ok, hash, grew, entities };
  };
  const a = await run(true);
  const b = await run(false);
  return { scene: scene.id, ticks: LONG, entities: a.entities, ms: ms(a.samples), finite: a.ok, deterministic: a.hash === b.hash, hash: a.hash, wasmGrowthBytes: a.grew };
}

// --- 2. Scene switches: leaks ----------------------------------------------------

async function sceneSwitches() {
  const cycles = quick ? 40 : 200;
  const once = async () => {
    for (const s of SCENES) {
      const { engine, input } = await s.build();
      for (let t = 0; t < 30; t++) (input(t), engine.raw.step());
      engine.syncMatrices();
      engine.dispose();
    }
  };
  // Warm up allocator size classes, then measure.
  for (let i = 0; i < 5; i++) await once();
  const w0 = mem();
  const h0 = heap();
  const t0 = performance.now();
  for (let i = 0; i < cycles; i++) await once();
  const per = (performance.now() - t0) / (cycles * SCENES.length);
  return {
    cycles,
    scenesPerCycle: SCENES.length,
    wasmBytesBefore: w0,
    wasmGrowthBytes: mem() - w0,
    heapGrowthKB: r((heap() - h0) / 1024, 1),
    gcAvailable: !!gc,
    msPerSceneBuildRunDispose: r(per, 2),
  };
}

// --- 3. Typed array views after memory growth ------------------------------------

function viewsAfterGrowth() {
  const e = new EngineBridge(rt, 0, 60);
  const raw = e.raw;
  raw.spawn(1, 2, 3, 0.5);
  raw.step();
  const before = e.syncTransforms();
  const m0 = mem();
  // Force growth: many entities.
  for (let i = 0; i < 50_000; i++) raw.spawn(i % 100, 1, Math.floor(i / 100), 0.5);
  raw.step();
  const grew = mem() > m0;
  const staleDetached = before.data.byteLength === 0; // old buffer is detached after growth
  const after = e.syncTransforms();
  const okAfter = after.count === 50_001 && Number.isFinite(after.data[after.data.length - 1]) && after.data.byteLength > 0;
  e.dispose();
  return { memoryGrew: grew, oldViewDetached: staleDetached, freshViewValid: okAfter, rule: 'Views nach jedem Engine-Aufruf neu holen (EngineBridge.sync* tut das)' };
}

// --- 4. Bad input -------------------------------------------------------------------

function badInput() {
  const e = new EngineBridge(rt, 0, 60);
  const raw = e.raw as Raw;
  const res: Record<string, unknown> = {};
  res.staticBoxNaN = raw.add_static_box(NaN, 0, 0, 1, 1, 1, 0);
  res.staticBoxNegative = raw.add_static_box(0, 0, 0, -1, 1, 1, 0);
  res.staticBoxInf = raw.add_static_box(0, 0, 0, Infinity, 1, 1, 0);
  const car = raw.spawn_vehicle(0, 0.5, 0, 0);
  res.vehicleParamsShort = raw.set_vehicle_params(car, new Float32Array(3));
  res.vehicleParamsNaN = raw.set_vehicle_params(car, new Float32Array(17).fill(NaN));
  res.characterNaN = raw.spawn_character(0, 1, 0, 0, characterArray({ radius: NaN }));
  res.characterNaNError = raw.last_error;
  res.spawnNaN = raw.spawn(NaN, 0, 0, 1);
  res.replayGarbage = raw.start_playback(new Uint8Array([1, 2, 3, 4, 5]));
  res.replaySummaryGarbage = JSON.parse(rt.wasm.replay_summary(new Uint8Array(64).fill(7))).ok;
  const bogusId = 0xdeadbeef;
  res.unknownIdTelemetry = raw.vehicle_telemetry(bogusId);
  res.unknownIdInfoEmpty = raw.entity_info(bogusId).length === 0;
  // Pathological input every tick.
  const values = [NaN, Infinity, -Infinity, 1e30, -1e30, 0];
  for (let t = 0; t < 600; t++) {
    raw.set_input(values[t % 6], values[(t + 3) % 6], 0xffffffff);
    raw.step();
  }
  res.finiteAfter600 = finite(e);
  res.vehicleSpeedFinite = raw.vehicle_telemetry(car) && Number.isFinite(new Float32Array(rt.memory.buffer, raw.telemetry_ptr(), 9)[0]);
  e.dispose();
  return res;
}

// --- 5. Physics stability ---------------------------------------------------------------

function stability() {
  const out: Record<string, unknown> = {};
  for (const scenario of ['resting', 'pileup', 'pit-1000'] as const) {
    const e = new EngineBridge(rt, 0, 60);
    buildSandbox(e.raw, scenario);
    const n = quick ? 3000 : 20_000;
    const speeds: number[] = [];
    for (let t = 0; t < n; t++) e.raw.step();
    // Max linear speed after settling (entity_info[10..12]).
    const s = e.syncTransforms();
    let maxV = 0;
    let minY = Infinity;
    for (let i = 0; i < s.count; i++) {
      const info = e.raw.entity_info(s.ids[i]);
      if (!(info[18] & 8)) continue;
      maxV = Math.max(maxV, Math.hypot(info[10], info[11], info[12]));
      minY = Math.min(minY, info[1]);
      speeds.push(maxV);
    }
    out[scenario] = { ticks: n, bodies: s.count, maxSpeedAfter: r(maxV, 5), minY: r(minY, 3), finite: finite(e) };
    e.dispose();
  }
  return out;
}

// --- 6. Tick rates and numerics ------------------------------------------------------

function tickRates() {
  // Same drive script at 30/60/120 Hz engines: each is deterministic; the
  // trajectories differ only by integration error (documented, not a bug).
  const res = [];
  for (const hz of [30, 60, 120]) {
    const e = new EngineBridge(rt, 0, hz);
    const id = e.raw.spawn_vehicle(0, 0.5, 0, 0);
    const steps = 10 * hz;
    for (let i = 0; i < steps; i++) {
      const t60 = Math.floor((i * 60) / hz);
      e.raw.set_input(...(script.input(t60) as [number, number, number]));
      e.raw.step();
    }
    e.raw.vehicle_telemetry(id);
    const tel = new Float32Array(rt.memory.buffer, e.raw.telemetry_ptr(), 9);
    res.push({ hz, x: r(tel[7], 3), z: r(tel[8], 3), speed: r(tel[0], 3) });
    e.dispose();
  }
  // Far from the origin: f32 precision of positions.
  const e = new EngineBridge(rt, 0, 60);
  const id = e.raw.spawn_vehicle(0, 0.5, 0, 0);
  e.raw.reset_vehicle(id, 50_000, 0.5, 50_000, 0);
  e.raw.set_input(0, 1, 0);
  for (let i = 0; i < 600; i++) e.raw.step();
  e.raw.vehicle_telemetry(id);
  const far = new Float32Array(rt.memory.buffer, e.raw.telemetry_ptr(), 9);
  const farZ = far[8] - 50_000;
  e.dispose();
  const n = new EngineBridge(rt, 0, 60);
  const id2 = n.raw.spawn_vehicle(0, 0.5, 0, 0);
  n.raw.set_input(0, 1, 0);
  for (let i = 0; i < 600; i++) n.raw.step();
  n.raw.vehicle_telemetry(id2);
  const nearZ = new Float32Array(rt.memory.buffer, n.raw.telemetry_ptr(), 9)[8];
  n.dispose();
  return { sameScript10s: res, farFromOrigin: { distanceNear: r(nearZ, 3), distanceAt50km: r(farZ, 3), deviationM: r(Math.abs(farZ - nearZ), 3) } };
}

// --- 7. Replay over a long run ------------------------------------------------------------

function replayLong() {
  const bytes = recordDriveScript(rt, 'slalom');
  const s = JSON.parse(rt.wasm.replay_summary(bytes));
  return { bytes: bytes.length, ticks: s.ticks, checkpoints: s.checkpoints, bytesPerTick: r(bytes.length / s.ticks, 2) };
}

// --- 8. Build size and load time ---------------------------------------------------------

async function buildSize() {
  const wasm = readFileSync(`${ROOT}crates/engine-wasm/pkg/engine_wasm_bg.wasm`);
  const js = readFileSync(`${ROOT}crates/engine-wasm/pkg/engine_wasm.js`);
  const compile: number[] = [];
  for (let i = 0; i < 20; i++) {
    const t0 = performance.now();
    const m = await WebAssembly.compile(wasm);
    compile.push(performance.now() - t0);
    void m;
  }
  return { wasmBytes: wasm.length, wasmGzip: gzipSync(wasm, { level: 9 }).length, glueBytes: js.length, compileMs: ms(compile) };
}

// --- Run --------------------------------------------------------------------------------------

const t0 = performance.now();
const result: Record<string, unknown> = { ok: true, quick, forma: world ?? null };
result.longRuns = [];
for (const s of SCENES) (result.longRuns as unknown[]).push(await longRun(s));
result.sceneSwitches = await sceneSwitches();
result.viewsAfterGrowth = viewsAfterGrowth();
result.badInput = badInput();
result.stability = stability();
result.tickRates = tickRates();
result.replay = replayLong();
result.build = await buildSize();
result.ms = Math.round(performance.now() - t0);
console.log(JSON.stringify(result, null, 2));
void (null as unknown as EngineRuntime);
