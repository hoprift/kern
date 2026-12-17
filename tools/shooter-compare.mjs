// Read-only movement probe. No browser, renderer, game bootstrap or network.
import assert from 'node:assert/strict';
import { cpus } from 'node:os';
import { readFileSync } from 'node:fs';
import { createMovement } from '../../shooter/movement.js';
import { EngineBridge } from '../packages/engine-runtime/src/engine-bridge.ts';
import { CHARACTER_ACTION as action, characterArray } from '../packages/engine-runtime/src/character.ts';
import { loadNodeRuntime } from './node-runtime.ts';
import { directionalInput, directionalProfile } from '../packages/engine-runtime/src/sdk.ts';

const runtime = await loadNodeRuntime();
const wall = { min: { x: -3, y: 0, z: 11 }, max: { x: 3, y: 3, z: 12 } };
const matched = {
  radius: .34, step_height: .36, walk_speed: 5.3, run_speed: 8.6, crouch_speed: 2.2,
  jump_speed: 8.4, gravity: 24, jump_buffer: .14, ground_accel: 60, ground_decel: 84,
};
const cases = {
  walk: ['KeyW'], sprint: ['KeyW', 'ShiftLeft'], strafe: ['KeyD'],
  crouch: ['KeyW', 'ControlLeft'], jump: ['Space'], wall: ['KeyW'],
};
const round = x => +x.toFixed(5);

function run(name, model, fps, hz) {
  const keys = new Set(cases[name]);
  const player = createMovement(name === 'wall' ? [wall] : []);
  const engine = new EngineBridge(runtime, 0, hz);
  const raw = engine.raw;
  try {
    raw.add_static_box(0, -.5, 0, 40, .5, 40, 0);
    if (name === 'wall') raw.add_static_box(0, 1.5, 11.5, 3, 1.5, .5, 0);
    const profile = model === 'directional';
    raw.spawn_character(0, 0, 18, 0, characterArray(profile ? directionalProfile : model === 'matched' ? matched : {}));
    const flags = (keys.has('Space') ? action.jump : 0) |
      (keys.has('ShiftLeft') ? action.run : 0) | (keys.has('ControlLeft') ? action.crouch : 0);
    const step = active => {
      const input = {x:+(active && keys.has('KeyD')), y:+(active && keys.has('KeyW')), actions:active ? flags : 0};
      const cmd = profile ? directionalInput(input) : input;
      raw.set_input(cmd.x, cmd.y, cmd.actions);
      raw.step();
    };
    // Settle both controllers before the two-second input and one-second coast.
    for (let i = 0; i < hz; i++) step(false);
    const empty = new Set();
    for (let i = 0; i < fps; i++) player.update(1 / fps, empty, 0);
    let peak = 0, ticks = 0;
    for (let f = 1; f <= 3 * fps; f++) {
      if (model === 'shooter') {
        player.update(1 / fps, f <= 2 * fps ? keys : empty, 0);
        peak = Math.max(peak, player.position.y);
      } else {
        while ((ticks + 1) * fps <= f * hz) {
          step(ticks++ < 2 * hz);
          peak = Math.max(peak, engine.syncTransforms().data[1]);
        }
      }
    }
    if (model === 'shooter') return { m: round(name === 'jump' ? peak : Math.hypot(player.position.x, 18 - player.position.z)) };
    assert.equal(ticks, 3 * hz);
    const hash = raw.state_hash();
    // At alpha zero sync exposes the previous transform. Flush after hashing.
    step(false);
    const { data, count } = engine.syncTransforms();
    assert.equal(count, 1);
    return { m: round(name === 'jump' ? peak : Math.hypot(data[0], 18 - data[2])), hash };
  } finally { engine.dispose(); }
}

const fps = [30, 60, 144];
const results = {};
for (const name of Object.keys(cases)) {
  const row = results[name] = {};
  for (const [model, hz] of [['shooter', 60], ['default', 60], ['matched', 60], ['matched', 120], ['directional',60], ['directional',120]]) {
    const runs = fps.map(rate => run(name, model, rate, hz));
    for (const { m } of runs) {
      assert.ok(Number.isFinite(m) && m > 0, name);
      if (name === 'wall') assert.ok(Math.abs(m - 5.66) < .02);
    }
    if (model !== 'shooter') assert.equal(new Set(runs.map(r => r.hash)).size, 1);
    row[model === 'shooter' ? model : model + hz] = model === 'shooter' ? runs.map(r => r.m) : runs[0];
    if (model === 'directional') assert.ok(Math.abs(row.shooter[1] - runs[0].m) < .001, name);
  }
}
// One character on a flat floor. Reverse direction every second to avoid bounds.
function time(model) {
  const engine = new EngineBridge(runtime, 0, 60);
  const raw = engine.raw;
  const player = createMovement([]);
  const keys = [new Set(['KeyW']), new Set(['KeyS'])];
  try {
    raw.add_static_box(0, -.5, 0, 40, .5, 40, 0);
    const directional = model === 'directional';
    raw.spawn_character(0, 0, 18, 0, characterArray(directional ? directionalProfile : matched));
    const samples = [];
    for (let batch = 0; batch < 110; batch++) {
      const start = performance.now();
      for (let i = 0; i < 1200; i++) {
        const side = i % 120 < 60 ? 0 : 1;
        if (model === 'shooter') player.update(1 / 60, keys[side], 0);
        else {
          raw.set_input(0, side ? -1 : 1, directional ? action.directional : 0);
          raw.step();
          engine.syncTransforms();
        }
      }
      const us = (performance.now() - start) * 1000 / 1200;
      if (batch >= 10) samples.push(us);
      const z = model === 'shooter' ? player.position.z : engine.syncTransforms().data[2];
      assert.ok(Math.abs(z - 18) < 2);
    }
    samples.sort((a, b) => a - b);
    return { medianUs: round((samples[49] + samples[50]) / 2), p95Us: round(samples[94]) };
  } finally { engine.dispose(); }
}
const timings = { shooter: time('shooter'), matched60: time('matched'), directional60: time('directional') };

// Use the game's pinned geometry on both sides to isolate controller changes.
function arena(map, side, lateralScale, hz = 60, directional = false) {
  const load = name => JSON.parse(readFileSync(new URL(
    '../../shooter/public/worlds/' + map + '/' + name + '.json', import.meta.url), 'utf8'));
  const { colliders } = load('colliders');
  const engine = new EngineBridge(runtime, 0, hz);
  const raw = engine.raw;
  try {
    raw.add_static_box(0, -.5, 0, 20, .5, 25, 0);
    const boxes = colliders.map(({ shape, c, s, trigger, yaw, q, tilt }) => {
      assert.ok(shape === 'box' && !trigger && !yaw && !q && !tilt);
      const [x,y,z] = c, [a,b,d] = s.map(n => n / 2);
      raw.add_static_box(x, y, z, a, b, d, 0);
      return { min: {x:x-a,y:y-b,z:z-d}, max: {x:x+a,y:y+b,z:z+d} };
    });
    const player = createMovement(boxes, -21);
    player.position.z = 17 * side;
    raw.spawn_character(0, 0, 17 * side, 0, characterArray(directional ? directionalProfile : matched));
    const keys = new Set(['KeyW', 'ShiftLeft']);
    let maxDeltaM = 0;
    let firstDifference = null;
    let previous = player.position.clone();
    for (let i = 0; i < 4*hz; i++) {
      const right = lateralScale > 0 && i >= hz && i < 2*hz;
      if (right) keys.add('KeyD'); else keys.delete('KeyD');
      if (i >= 3*hz) keys.clear();
      player.update(1 / hz, keys, side === 1 ? 0 : Math.PI);
      const input = {x:right ? side * lateralScale : 0, y:i < 3*hz ? side : 0, actions:i < 3*hz ? action.run : 0};
      const cmd = directional ? directionalInput(input) : input;
      raw.set_input(cmd.x,cmd.y,cmd.actions);
      raw.step();
      const p = engine.syncTransforms().data;
      if (!firstDifference && previous.distanceTo({x:p[0], y:p[1], z:p[2]}) > .001)
        firstDifference = { tick:i, shooter:previous.toArray(), kern:Array.from(p.slice(0,3)) };
      maxDeltaM = Math.max(maxDeltaM, previous.distanceTo({x:p[0], y:p[1], z:p[2]}));
      previous.copy(player.position);
    }
    // Include the last position after flushing the interpolation buffer.
    const hash = raw.state_hash();
    raw.step();
    const end = Array.from(engine.syncTransforms().data.slice(0, 3));
    const distance = player.position.distanceTo({x:end[0], y:end[1], z:end[2]});
    assert.ok(Number.isFinite(distance + maxDeltaM));
    if (!lateralScale) assert.ok(distance < .001);
    if (directional) assert.ok(Math.max(distance, maxDeltaM) < .001,
      JSON.stringify({map, side, hz, lateralScale, distance, maxDeltaM, firstDifference}));
    return {map, side, lateralScale, hz, directional, boxes: boxes.length, shooter: player.position.toArray().map(round),
      kern: end.map(round), deltaM: round(distance), maxDeltaM: round(Math.max(distance, maxDeltaM)), firstDifference, hash};
  } finally { engine.dispose(); }
}
const arenas = [];
for (const map of ['momiji','frostwerk']) for (const side of [1,-1]) {
  for (const scale of [0,1,.85]) arenas.push(arena(map,side,scale));
  for (const hz of [60,120]) for (const scale of [0,1]) arenas.push(arena(map,side,scale,hz,true));
}
console.log(JSON.stringify({ node: process.version, cpu: cpus()[0].model.trim(), fps, results, timings, arenas }, null, 2));
