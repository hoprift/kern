import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNodeRuntime } from '../../../tools/node-runtime.ts';
import { EngineBridge } from '../src/engine-bridge.ts';
import { coefficients, MATERIALS, materialFor, isMaterial } from '../src/materials.ts';
import { buildSandbox } from '../src/physics.ts';
import { setupRacing, testTrack, RACING_SETUP } from '../src/track.ts';
import { encodeMeta, runReplay } from '../src/replay.ts';
import { ReferenceVehicles } from '../src/vehicle-reference.ts';
import { defaultParamArray } from '../src/vehicle-params.ts';

const runtime = await loadNodeRuntime();

test('Forma overrides each coefficient independently, including zero', () => {
  assert.deepEqual(coefficients({ id: 'grass', friction: 0 }, true), [0, MATERIALS.grass.rollingResistance]);
  assert.deepEqual(coefficients({ id: 'sand', rollingResistance: 0 }, true), [MATERIALS.sand.friction, 0]);
  assert.deepEqual(coefficients({ id: 'grass' }), [-1, -1]);
  assert.deepEqual(coefficients({ id: 'unknown' }, true), [-1, -1]);
  assert.equal(isMaterial('constructor'), false);
  assert.equal(materialFor('steel_dark'), MATERIALS.metal);
  assert.equal(materialFor('parquet'), MATERIALS.wood);
});

test('all track materials match reference acceleration, turning, braking and replay', () => {
  for (const material of Object.keys(MATERIALS).filter(isMaterial)) {
    const track = testTrack();
    const engine = new EngineBridge(runtime, track.halfExtent, 60);
    try {
      const id = setupRacing(engine, track, undefined, RACING_SETUP, material);
      const ref = new ReferenceVehicles(1, defaultParamArray());
      ref.place(0, track.spawn.x, track.spawn.z, track.spawn.yaw);
      engine.raw.start_recording(encodeMeta({ format: 'engine-replay', version: 1, scene: 'racing',
        tickRate: 60, setup: RACING_SETUP, material }), 30);
      for (let i = 0; i < 100; i++) {
        const y = i < 70 ? 1 : -1;
        const x = i > 50 ? 0.18 : 0;
        ref.step(x, y, 0, 1 / 60, MATERIALS[material]);
        engine.raw.set_input(x, y, 0);
        engine.raw.step();
        const pos = engine.raw.entity_info(id);
        assert.ok(Math.hypot(pos[0] - ref.x[0], pos[2] - ref.z[0]) < 0.001, material + ' tick ' + i);
      }
      const result = runReplay(runtime, engine.raw.stop_recording());
      assert.equal(result.ok, true, material);
      assert.equal(result.finalHash, engine.raw.state_hash());
    } finally { engine.dispose(); }
  }
});

test('same drop height gives distinct rebounds for sand, wood and metal', () => {
  const engine = new EngineBridge(runtime, 0, 60);
  try {
    const { entities } = buildSandbox(engine.raw, 'materials');
    const rebound = [0, 0, 0];
    for (let i = 0; i < 120; i++) {
      engine.raw.step();
      for (let j = 0; j < 3; j++) rebound[j] = Math.max(rebound[j], engine.raw.entity_info(entities[j].id)[11]);
    }
    assert.ok(rebound[0] < rebound[1] && rebound[1] < rebound[2], String(rebound));
  } finally { engine.dispose(); }
});
