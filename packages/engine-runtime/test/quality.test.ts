// M16 regression tests: resource release across scene switches, typed
// array views after memory growth, hostile input, long-run determinism and
// resting stability. Long variants: `node --expose-gc tools/quality.ts`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadNodeRuntime } from '../../../tools/node-runtime.ts';
import { EngineBridge } from '../src/engine-bridge.ts';
import { addCourse, buildCourse, CHARACTER_ACTION, characterArray, type CourseRaw } from '../src/character.ts';
import { buildSandbox } from '../src/physics.ts';

const rt = await loadNodeRuntime();
type Raw = EngineBridge['raw'] & CourseRaw;

function finite(e: EngineBridge): boolean {
  const s = e.syncTransforms();
  return s.data.every(Number.isFinite);
}

test('scene switches release wasm memory (no growth after warm-up)', () => {
  const cycle = () => {
    for (const scenario of ['pit-100', 'pileup', 'resting'] as const) {
      const e = new EngineBridge(rt, 0, 60);
      buildSandbox(e.raw, scenario);
      for (let t = 0; t < 20; t++) e.raw.step();
      e.syncMatrices();
      e.dispose();
    }
    const e = new EngineBridge(rt, 0, 60);
    const raw = e.raw as Raw;
    addCourse(raw, buildCourse());
    raw.spawn_character(0, 0.05, 4, 0, characterArray());
    for (let t = 0; t < 20; t++) raw.step();
    e.dispose();
  };
  for (let i = 0; i < 5; i++) cycle();
  const before = rt.memory.buffer.byteLength;
  for (let i = 0; i < 60; i++) cycle();
  assert.equal(rt.memory.buffer.byteLength, before);
});

test('views are re-created after memory growth; stale views are detached, not wrong', () => {
  const e = new EngineBridge(rt, 0, 60);
  try {
    e.raw.spawn(1, 2, 3, 0.5);
    e.raw.step();
    const old = e.syncTransforms();
    const size = rt.memory.buffer.byteLength;
    for (let i = 0; i < 50_000; i++) e.raw.spawn(i % 100, 1, Math.floor(i / 100), 0.5);
    e.raw.step();
    if (rt.memory.buffer.byteLength > size) assert.equal(old.data.byteLength, 0, 'old view must be detached');
    const fresh = e.syncTransforms();
    assert.equal(fresh.count, 50_001);
    assert.ok(Number.isFinite(fresh.data[fresh.data.length - 1]));
  } finally {
    e.dispose();
  }
});

test('hostile input is rejected or neutralised; state stays finite', () => {
  const e = new EngineBridge(rt, 0, 60);
  try {
    const raw = e.raw as Raw;
    assert.equal(raw.add_static_box(NaN, 0, 0, 1, 1, 1, 0), 0);
    assert.equal(raw.add_static_box(0, 0, 0, -1, 1, 1, 0), 0);
    assert.equal(raw.add_static_box(0, 0, 0, Infinity, 1, 1, 0), 0);
    assert.equal(raw.spawn(NaN, 0, 0, 1), 0);
    const car = raw.spawn_vehicle(0, 0.5, 0, 0);
    assert.equal(raw.set_vehicle_params(car, new Float32Array(3)), false);
    assert.equal(raw.set_vehicle_params(car, new Float32Array(17).fill(NaN)), false);
    assert.equal(raw.spawn_character(0, 1, 0, 0, characterArray({ radius: NaN })), 0);
    assert.equal(raw.last_error, 'CHARACTER_INVALID');
    assert.notEqual(raw.start_playback(new Uint8Array([1, 2, 3, 4, 5])), '');
    assert.equal(JSON.parse(rt.wasm.replay_summary(new Uint8Array(64).fill(7))).ok, false);
    assert.equal(raw.vehicle_telemetry(0xdeadbeef), false);
    assert.equal(raw.entity_info(0xdeadbeef).length, 0);
    raw.spawn_character(4, 0.05, 0, 0, characterArray());
    buildSandbox(raw, 'pileup');
    const values = [NaN, Infinity, -Infinity, 1e30, -1e30, 0];
    for (let t = 0; t < 600; t++) {
      raw.set_input(values[t % 6], values[(t + 3) % 6], 0xffffffff);
      raw.step();
    }
    assert.ok(finite(e));
  } finally {
    e.dispose();
  }
});

test('long run is deterministic and finite (20k ticks, bodies + characters)', () => {
  const run = () => {
    const e = new EngineBridge(rt, 0, 60);
    const raw = e.raw as Raw;
    buildSandbox(raw, 'pit-100');
    addCourse(raw, buildCourse());
    for (let i = 0; i < 4; i++) raw.spawn_character(-10 + i * 5, 2, 8, i, characterArray());
    for (let t = 0; t < 20_000; t++) {
      raw.set_input(Math.sin(t * 0.01), 1, CHARACTER_ACTION.run | (t % 90 === 0 ? CHARACTER_ACTION.jump : 0));
      raw.step();
    }
    const out = { hash: raw.state_hash(), finite: finite(e) };
    e.dispose();
    return out;
  };
  const a = run();
  assert.ok(a.finite);
  assert.equal(run().hash, a.hash);
});

test('resting bodies come fully to rest (warm-started solver)', () => {
  const e = new EngineBridge(rt, 0, 60);
  try {
    buildSandbox(e.raw, 'resting');
    for (let t = 0; t < 1200; t++) e.raw.step();
    const s = e.syncTransforms();
    let max = 0;
    for (let i = 0; i < s.count; i++) {
      const info = e.raw.entity_info(s.ids[i]);
      if (info[18] & 8) max = Math.max(max, Math.hypot(info[10], info[11], info[12]));
    }
    assert.ok(max < 1e-4, `residual speed ${max}`);
  } finally {
    e.dispose();
  }
});
