// Micro-benchmarks that run identically in the browser and in Node.
// Timings are taken over batches of ticks so that coarse timers
// (browsers clamp performance.now() to 0.1 ms without cross-origin
// isolation) still give meaningful per-tick numbers.
import { EngineBridge, type EngineRuntime } from './engine-bridge.ts';
import { round, summarize, type TimingSummary } from './stats.ts';
import { buildSandbox, type SandboxScenario } from './physics.ts';
import { addCourse, buildCourse, CHARACTER_ACTION, characterArray, type CourseRaw } from './character.ts';
import { defaultParamArray } from './vehicle-params.ts';
import { ReferenceVehicles } from './vehicle-reference.ts';

export interface StressBenchOptions {
  count: number;
  ticks?: number;
  warmup?: number;
  batch?: number;
  seed?: number;
}

export interface StressBenchResult {
  count: number;
  ticks: number;
  /** Rust simulation, per tick. */
  simMs: TimingSummary;
  /** sync_matrices in Rust + typed-array view in JS, per frame. */
  transferMs: TimingSummary;
  /** Copy of the matrix block into a JS Float32Array (≈ InstancedMesh upload prep). */
  copyMs: TimingSummary;
  /** Bytes per frame crossing the boundary. */
  bytesPerFrame: number;
  stateHash: string;
}

export function stressHalfExtent(count: number): number {
  return Math.max(10, Math.round(Math.sqrt(count) * 1.2));
}

export function benchStress(runtime: EngineRuntime, opts: StressBenchOptions): StressBenchResult {
  const { count, ticks = 600, warmup = 120, batch = 10, seed = 1 } = opts;
  const half = stressHalfExtent(count);
  const engine = new EngineBridge(runtime, half, 60);
  try {
    engine.raw.spawn_swarm(count, seed, half);
    const target = new Float32Array(count * 16);
    for (let i = 0; i < warmup; i++) {
      engine.raw.step();
      target.set(engine.syncMatrices().data);
    }
    const sim: number[] = [];
    const transfer: number[] = [];
    const copy: number[] = [];
    let sink = 0;
    for (let b = 0; b < ticks / batch; b++) {
      const t0 = performance.now();
      for (let i = 0; i < batch; i++) engine.raw.step();
      const t1 = performance.now();
      let snapshot = engine.syncMatrices();
      for (let i = 1; i < batch; i++) snapshot = engine.syncMatrices();
      const t2 = performance.now();
      for (let i = 0; i < batch; i++) target.set(snapshot.data);
      const t3 = performance.now();
      sink += target[12];
      sim.push((t1 - t0) / batch);
      transfer.push((t2 - t1) / batch);
      copy.push((t3 - t2) / batch);
    }
    if (Number.isNaN(sink)) throw new Error('unreachable'); // keep work observable
    return {
      count,
      ticks,
      simMs: roundSummary(summarize(sim)),
      transferMs: roundSummary(summarize(transfer)),
      copyMs: roundSummary(summarize(copy)),
      bytesPerFrame: count * (16 * 4 + 4),
      stateHash: engine.raw.state_hash(),
    };
  } finally {
    engine.dispose();
  }
}

export function roundSummary(s: TimingSummary, digits = 4): TimingSummary {
  return {
    n: s.n,
    mean: round(s.mean, digits),
    median: round(s.median, digits),
    p95: round(s.p95, digits),
    p99: round(s.p99, digits),
    min: round(s.min, digits),
    max: round(s.max, digits),
  };
}

// --- Vehicle model: Rust/WASM vs. TypeScript reference -----------------------

export interface VehicleBenchOptions {
  count: number;
  ticks?: number;
  runs?: number;
  warmup?: number;
  batch?: number;
}

export interface VehicleBenchResult {
  count: number;
  ticks: number;
  runs: number;
  /** Per tick: set_input + step in wasm. */
  rustSimMs: TimingSummary;
  /** Per tick: set_input + step + sync_transforms + reading all positions in JS. */
  rustSimTransferMs: TimingSummary;
  /** Per tick: TypeScript reference step (state already in JS). */
  jsMs: TimingSummary;
  /** Median ratio js / (rust + transfer); > 1 means Rust/WASM is faster. */
  speedup: number;
}

function benchInput(t: number): [number, number, number] {
  return [Math.sin(t * 0.05), t % 400 < 330 ? 1 : -1, t % 300 > 270 ? 1 : 0];
}

export function benchVehicles(runtime: EngineRuntime, opts: VehicleBenchOptions): VehicleBenchResult {
  const { count, ticks = 600, runs = 5, warmup = 300, batch = 10 } = opts;
  const dt = 1 / 60;
  const spacing = 6;
  const side = Math.ceil(Math.sqrt(count));
  const pos = (i: number): [number, number] => [(i % side) * spacing, Math.floor(i / side) * spacing];

  const rustSim: number[] = [];
  const rustFull: number[] = [];
  const js: number[] = [];
  let sink = 0;

  const makeRust = () => {
    const engine = new EngineBridge(runtime, 0, 60);
    for (let i = 0; i < count; i++) {
      const [x, z] = pos(i);
      engine.raw.spawn_vehicle(x, 0.5, z, 0);
    }
    return engine;
  };
  const makeJs = () => {
    const ref = new ReferenceVehicles(count, defaultParamArray());
    for (let i = 0; i < count; i++) ref.place(i, ...pos(i), 0);
    return ref;
  };
  const runRust = (engine: EngineBridge, n: number, transfer: boolean, out: number[] | null, t0Tick: number) => {
    for (let b = 0; b < n / batch; b++) {
      const t0 = performance.now();
      for (let i = 0; i < batch; i++) {
        const [x, y, a] = benchInput(t0Tick + b * batch + i);
        engine.raw.set_input(x, y, a);
        engine.raw.step();
        if (transfer) {
          const s = engine.syncTransforms();
          for (let k = 0; k < s.count; k++) sink += s.data[k * s.stride];
        }
      }
      out?.push((performance.now() - t0) / batch);
    }
  };
  const runJs = (ref: ReferenceVehicles, n: number, out: number[] | null, t0Tick: number) => {
    for (let b = 0; b < n / batch; b++) {
      const t0 = performance.now();
      for (let i = 0; i < batch; i++) {
        const [x, y, a] = benchInput(t0Tick + b * batch + i);
        ref.step(x, y, a, dt);
        for (let k = 0; k < count; k++) sink += ref.x[k];
      }
      out?.push((performance.now() - t0) / batch);
    }
  };

  for (let r = 0; r < runs; r++) {
    // Alternate order per run so JIT/cache effects do not favour one side.
    const order = r % 2 === 0 ? ['js', 'rust', 'full'] : ['full', 'rust', 'js'];
    for (const mode of order) {
      if (mode === 'js') {
        const ref = makeJs();
        runJs(ref, warmup, null, 0);
        runJs(ref, ticks, js, warmup);
      } else {
        const engine = makeRust();
        try {
          runRust(engine, warmup, mode === 'full', null, 0);
          runRust(engine, ticks, mode === 'full', mode === 'full' ? rustFull : rustSim, warmup);
        } finally {
          engine.dispose();
        }
      }
    }
  }
  if (Number.isNaN(sink)) throw new Error('unreachable');
  const full = summarize(rustFull);
  const jsS = summarize(js);
  return {
    count,
    ticks,
    runs,
    rustSimMs: roundSummary(summarize(rustSim)),
    rustSimTransferMs: roundSummary(full),
    jsMs: roundSummary(jsS),
    speedup: round(jsS.median / Math.max(full.median, 1e-9), 2),
  };
}

// --- Collision ---------------------------------------------------------------

export interface CollisionBenchOptions {
  statics: number;
  /** Dynamic sphere colliders (vehicles). */
  dynamics: number;
  ticks?: number;
  warmup?: number;
  batch?: number;
  seed?: number;
}

export interface CollisionBenchResult {
  statics: number;
  dynamics: number;
  /** Per tick with collision resolution. */
  withMs: TimingSummary;
  /** Same world without static colliders (baseline). */
  withoutMs: TimingSummary;
  /** Average contacts per tick in the measured run. */
  contactsPerTick: number;
}

/**
 * Brute-force cost of `StaticColliders::resolve`: every dynamic collider is
 * tested against every static AABB each tick. Measures the same seeded
 * world with and without statics so the difference is the collision cost.
 */
export function benchCollision(runtime: EngineRuntime, opts: CollisionBenchOptions): CollisionBenchResult {
  const { statics, dynamics, ticks = 300, warmup = 60, batch = 10, seed = 7 } = opts;
  const half = Math.max(40, Math.sqrt(statics) * 4);
  const run = (withStatics: boolean) => {
    const engine = new EngineBridge(runtime, half, 60);
    try {
      const raw = engine.raw;
      let s = seed >>> 0;
      const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
      if (withStatics) {
        const boxes = new Float32Array(statics * 7);
        for (let i = 0; i < statics; i++) {
          boxes.set([(rnd() * 2 - 1) * half, 1, (rnd() * 2 - 1) * half, 0.5 + rnd() * 2, 1, 0.5 + rnd() * 2, rnd() * Math.PI], i * 7);
        }
        raw.add_static_boxes(boxes);
      }
      for (let i = 0; i < dynamics; i++) {
        const id = raw.spawn((rnd() * 2 - 1) * half, 0.5, (rnd() * 2 - 1) * half, 1);
        raw.set_velocity(id, (rnd() * 2 - 1) * 15, 0, (rnd() * 2 - 1) * 15);
        raw.set_collider_sphere(id, 1.2, 0.3, true);
      }
      for (let i = 0; i < warmup; i++) raw.step();
      const samples: number[] = [];
      let contacts = 0;
      for (let done = 0; done < ticks; done += batch) {
        const t0 = performance.now();
        for (let i = 0; i < batch; i++) {
          raw.step();
          contacts += raw.contacts;
        }
        samples.push((performance.now() - t0) / batch);
      }
      return { ms: roundSummary(summarize(samples)), contacts: contacts / ticks };
    } finally {
      engine.dispose();
    }
  };
  const without = run(false);
  const withS = run(true);
  return { statics, dynamics, withMs: withS.ms, withoutMs: without.ms, contactsPerTick: round(withS.contacts, 2) };
}

export interface PhysicsBenchOptions {
  scenario: SandboxScenario;
  ticks?: number;
  warmup?: number;
}

/** Physics sandbox scenario: ms per tick (single ticks, not batched) and contacts. */
export function benchPhysics(runtime: EngineRuntime, opts: PhysicsBenchOptions) {
  const { scenario, ticks = 300, warmup = 60 } = opts;
  const engine = new EngineBridge(runtime, 0, 60);
  try {
    const sandbox = buildSandbox(engine.raw, scenario);
    for (let i = 0; i < warmup; i++) engine.raw.step();
    const samples: number[] = [];
    let contacts = 0;
    let candidates = 0;
    for (let i = 0; i < ticks; i++) {
      const t0 = performance.now();
      engine.raw.step();
      samples.push(performance.now() - t0);
      contacts += engine.raw.contacts;
      candidates += engine.raw.pair_candidates;
    }
    return {
      scenario,
      bodies: sandbox.entities.length,
      ms: roundSummary(summarize(samples)),
      contactsPerTick: round(contacts / ticks, 1),
      pairCandidatesPerTick: round(candidates / ticks, 1),
      stateHash: engine.raw.state_hash(),
    };
  } finally {
    engine.dispose();
  }
}

export interface CharacterBenchOptions {
  count: number;
  ticks?: number;
  warmup?: number;
}

/**
 * `count` character controllers on the test course (stairs, ramps, walls,
 * terrain), all running with periodic jumps. Characters do not collide
 * with each other (kinematic against statics only).
 */
export function benchCharacters(runtime: EngineRuntime, opts: CharacterBenchOptions) {
  const { count, ticks = 300, warmup = 60 } = opts;
  const engine = new EngineBridge(runtime, 0, 60);
  try {
    const raw = engine.raw as unknown as CourseRaw & EngineBridge['raw'];
    addCourse(raw, buildCourse());
    const cols = Math.ceil(Math.sqrt(count));
    for (let i = 0; i < count; i++) {
      const x = -24 + (48 * (i % cols)) / Math.max(1, cols - 1 || 1);
      const z = 14 - (40 * Math.floor(i / cols)) / Math.max(1, cols - 1 || 1);
      raw.spawn_character(x, 2, z, (i * 0.7) % (2 * Math.PI), characterArray());
    }
    const input = (t: number) => raw.set_input(Math.sin(t * 0.013), 1, CHARACTER_ACTION.run | (t % 50 === 0 ? CHARACTER_ACTION.jump : 0));
    for (let i = 0; i < warmup; i++) (input(i), raw.step());
    const samples: number[] = [];
    for (let i = 0; i < ticks; i++) {
      input(warmup + i);
      const t0 = performance.now();
      raw.step();
      samples.push(performance.now() - t0);
    }
    return { count, ms: roundSummary(summarize(samples)), stateHash: raw.state_hash() };
  } finally {
    engine.dispose();
  }
}
