// M11: character controller through the real WASM build on the shared course.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadNodeRuntime } from '../../../tools/node-runtime.ts';
import { addCourse, buildCourse, CHARACTER_ACTION, cameraRelativeInput, characterArray } from '../src/character.ts';
import { EngineBridge } from '../src/engine-bridge.ts';

const runtime = await loadNodeRuntime();

function course() {
  const engine = new EngineBridge(runtime, 0, 60);
  const raw = engine.raw;
  assert.equal(addCourse(raw, buildCourse()), 0);
  return { engine, raw };
}

function walk(raw: EngineBridge['raw'], id: number, x: number, y: number, actions: number, ticks: number) {
  raw.set_input(x, y, actions);
  for (let i = 0; i < ticks; i++) raw.step();
  return raw.entity_info(id);
}

test('stairs: 0.15 and 0.25 m climbed, 0.5 m blocked', () => {
  const { engine, raw } = course();
  try {
    const tops: number[] = [];
    for (const x of [-16, -12, -8]) {
      const id = raw.spawn_character(x, 0.05, -2, 0, characterArray());
      const p = walk(raw, id, 0, 1, 0, 125); // ends on the top step (z ≈ −9.4)
      tops.push(p[1]);
      raw.despawn(id);
    }
    assert.ok(Math.abs(tops[0] - 0.9) < 0.01, `0.15: ${tops[0]}`);
    assert.ok(Math.abs(tops[1] - 1.5) < 0.01, `0.25: ${tops[1]}`);
    assert.ok(tops[2] < 0.01, `0.5: ${tops[2]}`);
  } finally {
    engine.dispose();
  }
});

test('ramps: 20° and 35° walkable, 50° not', () => {
  const { engine, raw } = course();
  try {
    const ys = [-2, 2.5, 7].map((x) => {
      const id = raw.spawn_character(x, 0.05, -2, 0, characterArray());
      const y = walk(raw, id, 0, 1, 0, 110)[1]; // still on the ramp
      raw.despawn(id);
      return y;
    });
    assert.ok(ys[0] > 1.5 && ys[1] > 3, `${ys}`);
    assert.ok(ys[2] < 0.5, `50°: ${ys[2]}`);
  } finally {
    engine.dispose();
  }
});

test('tunnel needs crouch; jump gap; terrain; deterministic', () => {
  const hashes: string[] = [];
  for (let run = 0; run < 2; run++) {
    const { engine, raw } = course();
    try {
      // Tunnel ceiling at 1.4 m: standing stops at the entrance, crouching passes.
      const a = raw.spawn_character(21.5, 0.05, 4, 0, characterArray());
      let p = walk(raw, a, 0, 1, 0, 120);
      assert.ok(p[2] > 2 - 0.3, `stood through the tunnel: ${p[2]}`);
      p = walk(raw, a, 0, 1, CHARACTER_ACTION.crouch, 300);
      assert.ok(p[2] < -6.5, `crouch: ${p[2]}`);

      // Platform A → B (1.5 m gap) needs a running jump.
      const b = raw.spawn_character(-20, 1.05, 12, 0, characterArray());
      walk(raw, b, 0, 0, 0, 10);
      walk(raw, b, 1, 0, CHARACTER_ACTION.run, 14);
      p = walk(raw, b, 1, 0, CHARACTER_ACTION.run | CHARACTER_ACTION.jump, 30);
      p = walk(raw, b, 0, 0, 0, 30);
      assert.ok(p[0] > -16.5 && Math.abs(p[1] - 1) < 0.01, `landed on B: ${p.slice(0, 3)}`);

      // Terrain: run across 25 m of hills, always above the surface.
      const c = raw.spawn_character(0, 0.05, -40, 0, characterArray());
      raw.set_input(0.3, 1, CHARACTER_ACTION.run);
      for (let i = 0; i < 240; i++) {
        raw.step();
        const q = raw.entity_info(c);
        const g = raw.height_at(q[0], q[2]);
        if (Number.isFinite(g)) assert.ok(q[1] > g - 0.05, `under terrain ${q.slice(0, 3)} g=${g}`);
      }
      assert.ok(raw.entity_info(c)[2] < -60);
      hashes.push(raw.state_hash());
    } finally {
      engine.dispose();
    }
  }
  assert.equal(hashes[0], hashes[1]);
});

test('camera-relative input', () => {
  const close = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
  // Camera looking along −Z (yaw π): forward stays engine forward (y=1).
  assert.ok(close(cameraRelativeInput(0, 1, Math.PI), [0, 1]));
  assert.ok(close(cameraRelativeInput(1, 0, Math.PI), [1, 0]));
  // Camera looking along +X (yaw π/2): forward → +X → engine x=1.
  assert.ok(close(cameraRelativeInput(0, 1, Math.PI / 2), [1, 0]));
});
