// M13: animation graph, events, presets, rig check on the real GLB, IK,
// and the mapping from the Rust character controller.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadNodeRuntime } from '../../../tools/node-runtime.ts';
import { ANIMATION_PRESETS, AnimationGraph, LOCOMOTION, MANNEQUIN_RIG, characterParams, checkRig, solveTwoBone, validateGraph, type ClipInfo, type GraphDef } from '../src/animation/index.ts';
import { CHARACTER_ACTION, addCourse, buildCourse, characterArray, readCharacter } from '../src/character.ts';
import { EngineBridge } from '../src/engine-bridge.ts';

/** Bones, clips and rig tag straight from the GLB JSON chunk. */
function readGlb(path: string) {
  const buf = readFileSync(path);
  const len = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + len).toString('utf8'));
  const joints: number[] = json.skins[0].joints;
  const clips: ClipInfo[] = json.animations.map((a: { name: string; samplers: { input: number }[] }) => ({
    name: a.name,
    duration: json.accessors[a.samplers[0].input].max[0],
  }));
  return { bones: joints.map((j) => json.nodes[j].name as string), clips, extras: json.asset.extras, copyright: json.asset.copyright };
}

const GLB = new URL('../../../examples/web-demo/public/assets/mannequin.glb', import.meta.url);
const glb = readGlb(GLB.pathname.replace(/^\/([A-Za-z]:)/, '$1'));

test('mannequin GLB: own CC0 asset, rig and clips match the preset', () => {
  assert.match(glb.copyright, /CC0/);
  const rig = checkRig(MANNEQUIN_RIG, glb.bones, glb.extras);
  assert.deepEqual(rig, { ok: true, missing: [], extra: [], mismatch: null });
  for (const p of ANIMATION_PRESETS) assert.deepEqual(validateGraph(p.graph, glb.clips), [], p.id);
  // A foreign rig is reported, not silently accepted.
  const bad = checkRig(MANNEQUIN_RIG, glb.bones.filter((b) => b !== 'foot_L'), { rig: 'other', rigVersion: 1 });
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.missing, ['foot_L']);
  assert.match(bad.mismatch!, /other@1/);
});

const step = (g: AnimationGraph, p: Record<string, number>, frames: number, dt = 1 / 60) => {
  const events: string[] = [];
  for (let i = 0; i < frames; i++) for (const e of g.update(dt, p)) events.push(`${e.state}:${e.name}`);
  return events;
};

test('crossfade weights sum to 1 and finish after the duration', () => {
  const g = new AnimationGraph(LOCOMOTION.graph, glb.clips);
  step(g, { grounded: 1, speed: 0 }, 10);
  step(g, { grounded: 1, speed: 2 }, 1);
  assert.equal(g.current, 'walk');
  let sawBlend = false;
  for (let i = 0; i < 20; i++) {
    g.update(1 / 60, { grounded: 1, speed: 2 });
    const ls = g.layers();
    const sum = ls.reduce((a, l) => a + l.weight, 0);
    assert.ok(Math.abs(sum - 1) < 1e-9, `sum ${sum}`);
    if (ls.length === 2) sawBlend = true;
  }
  assert.ok(sawBlend);
  assert.equal(g.layers().length, 1, 'idle faded out after 0.2 s');
  // Walk plays at speed/1.65.
  assert.ok(Math.abs(g.layers()[0].timeScale - 2 / 1.65) < 1e-9);
  // Changing state mid-fade keeps the sum at 1.
  step(g, { grounded: 1, speed: 6 }, 3);
  step(g, { grounded: 1, speed: 0.1 }, 2);
  const sum = g.layers().reduce((a, l) => a + l.weight, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
});

test('footstep events: two per walk cycle, exact across loop wraps', () => {
  const g = new AnimationGraph(LOCOMOTION.graph, glb.clips);
  step(g, { grounded: 1, speed: 1.65 }, 1);
  // 1.65 m/s → rate 1 → 1 s cycle; 10 s at 60 Hz.
  const ev = step(g, { grounded: 1, speed: 1.65 }, 600);
  assert.equal(ev.filter((e) => e === 'walk:footstep').length, 20);
});

test('jump → fall → land → idle, one-shots finish, preview via play()', () => {
  const g = new AnimationGraph(LOCOMOTION.graph, glb.clips);
  const ev = step(g, { grounded: 1, jumped: 1 }, 1);
  assert.equal(g.current, 'jump');
  assert.deepEqual(ev, ['jump:takeoff']);
  step(g, { grounded: 0, airTime: 0.1, vy: 3 }, 30);
  assert.equal(g.current, 'fall');
  assert.deepEqual(step(g, { grounded: 1, vy: 0 }, 1), ['land:land']);
  step(g, { grounded: 1 }, 30);
  assert.equal(g.current, 'idle');
  g.play('run', 0.3);
  step(g, { grounded: 1, speed: 0 }, 1);
  assert.equal(g.current, 'run');
  assert.throws(() => g.play('nope'), /ANIM_STATE_UNKNOWN/);
});

test('graph validation codes', () => {
  const bad: GraphDef = { initial: 'x', states: [{ id: 'a', clip: 'Nope', loop: true }, { id: 'a', clip: 'Idle', loop: true }], transitions: [{ from: 'b', to: 'a', duration: -1 }] };
  const p = validateGraph(bad, glb.clips);
  for (const code of ['ANIM_STATE_DUPLICATE', 'ANIM_CLIP_MISSING', 'ANIM_STATE_UNKNOWN: x', 'ANIM_STATE_UNKNOWN: b', 'ANIM_DURATION_INVALID']) {
    assert.ok(p.some((x) => x.startsWith(code)), code);
  }
  assert.throws(() => new AnimationGraph(bad, glb.clips), /ANIM_/);
});

test('two-bone IK reaches, keeps lengths, bends to the pole, clamps out of reach', () => {
  const root: [number, number, number] = [0, 1, 0];
  const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const r = solveTwoBone(root, 0.45, 0.4, [0, 0.4, 0.2], [0, 0.6, 1]);
  assert.ok(r.reached);
  assert.ok(dist(r.end, [0, 0.4, 0.2]) < 1e-6);
  assert.ok(Math.abs(dist(r.mid, root) - 0.45) < 1e-6 && Math.abs(dist(r.mid, r.end) - 0.4) < 1e-6);
  assert.ok(r.mid[2] > 0.2, 'knee bends towards +Z pole');
  const far = solveTwoBone(root, 0.45, 0.4, [0, -5, 0], [0, 0, 1]);
  assert.equal(far.reached, false);
  assert.ok(Math.abs(dist(far.end, root) - 0.85) < 1e-5);
});

test('simulation states drive the graph: run, jump, land on the course', async () => {
  const runtime = await loadNodeRuntime();
  const engine = new EngineBridge(runtime, 0, 60);
  try {
    const raw = engine.raw;
    addCourse(raw, buildCourse());
    const id = raw.spawn_character(0, 0.05, 4, 0, characterArray());
    const g = new AnimationGraph(LOCOMOTION.graph, glb.clips);
    const seen: string[] = [];
    const events: string[] = [];
    const drive = (x: number, y: number, a: number, n: number) => {
      raw.set_input(x, y, a);
      for (let i = 0; i < n; i++) {
        raw.step();
        for (const e of g.update(1 / 60, characterParams(readCharacter(raw, id)!))) events.push(e.name);
        if (seen.at(-1) !== g.current) seen.push(g.current);
      }
    };
    drive(0, 0, 0, 20);
    drive(1, 0, 0, 40);
    drive(1, 0, CHARACTER_ACTION.run, 60);
    drive(1, 0, CHARACTER_ACTION.run | CHARACTER_ACTION.jump, 1);
    drive(1, 0, CHARACTER_ACTION.run, 60);
    drive(0, 0, 0, 60);
    drive(0, 0, CHARACTER_ACTION.crouch, 30);
    assert.equal(seen[0], 'idle');
    assert.equal(seen.at(-1), 'crouch');
    for (const s of ['walk', 'run', 'jump', 'land', 'crouch']) assert.ok(seen.includes(s), `${s} in ${seen}`);
    assert.ok(seen.indexOf('jump') < seen.indexOf('land'));
    assert.ok(events.includes('takeoff') && events.includes('land') && events.filter((e) => e === 'footstep').length > 5);
  } finally {
    engine.dispose();
  }
});
