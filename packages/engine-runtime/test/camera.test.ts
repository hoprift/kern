// M12: camera modes, transitions, collision, fov, shake, presets.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadNodeRuntime } from '../../../tools/node-runtime.ts';
import {
  CAMERA_PRESETS, CameraRig, applyPreset, chase, dist3, engineCollide, firstPerson, free, orbit,
  rigFromPreset, thirdPerson, validatePreset, type CameraSubject, type V3,
} from '../src/camera/index.ts';
import { EngineBridge } from '../src/engine-bridge.ts';

const subject = (x = 0, z = 0, yaw = 0, height = 1.6): CameraSubject => ({ position: [x, 0, z], yaw, height });
const near = (a: V3, b: V3, eps = 1e-3) => dist3(a, b) < eps;
const run = (rig: CameraRig, s: CameraSubject, frames: number, input = { lookX: 0, lookY: 0, zoom: 0 }) => {
  for (let i = 0; i < frames; i++) rig.update(1 / 60, s, input);
  return rig.pose;
};

test('third person: boom distance, pitch limits, zoom clamp, look input', () => {
  const mode = thirdPerson({ distance: 5, pitch: -0.3 });
  const rig = new CameraRig(mode);
  const p = run(rig, subject(), 120);
  const pivot: V3 = [0, 1.6, 0];
  assert.ok(Math.abs(dist3(p.position, pivot) - 5) < 1e-3);
  assert.ok(p.position[1] > pivot[1], 'above the pivot when pitched down');
  run(rig, subject(), 1, { lookX: 0, lookY: 10, zoom: 0 });
  assert.equal(mode.pitch, -1.2);
  run(rig, subject(), 30, { lookX: 0, lookY: 0, zoom: 100 });
  assert.equal(mode.distance, 12);
  const before = mode.yaw;
  run(rig, subject(), 1, { lookX: 0.5, lookY: 0, zoom: 0 });
  assert.ok(Math.abs(mode.yaw - (before - 0.5)) < 1e-9);
});

test('first person sits at eye height; vehicle hood locks to heading', () => {
  const rig = new CameraRig(firstPerson());
  const p = run(rig, subject(2, 3), 1);
  assert.ok(near(p.position, [2, 1.6, 3]));
  const hood = new CameraRig(firstPerson({ lockYaw: true, eyeHeight: 1.2 }));
  const h = run(hood, { position: [0, 0, 0], yaw: Math.PI / 2, height: 1.6 }, 1);
  assert.ok(near(h.position, [0, 1.2, 0]));
  assert.ok(h.look[0] - h.position[0] > 0.99, 'looks along +X');
});

test('chase: settles behind the vehicle and lags on turns', () => {
  const mode = chase({ distance: 8, height: 3 });
  const rig = new CameraRig(mode);
  const p = run(rig, subject(0, 0, 0), 300);
  assert.ok(near(p.position, [0, 3, -8], 1e-2), `${p.position}`);
  // Sudden 90° heading change: after 0.1 s the camera has not snapped.
  run(rig, subject(0, 0, Math.PI / 2), 6);
  assert.ok(mode.yaw > 0.1 && mode.yaw < Math.PI / 2 - 0.3, `yaw ${mode.yaw}`);
  run(rig, subject(0, 0, Math.PI / 2), 300);
  assert.ok(Math.abs(mode.yaw - Math.PI / 2) < 1e-3);
});

test('orbit and free', () => {
  const rig = new CameraRig(orbit({ distance: 10, pitch: -0.5, center: [1, 2, 3] }));
  const p = run(rig, null as never, 1);
  assert.ok(Math.abs(dist3(p.position, [1, 2, 3]) - 10) < 1e-6);
  const f = free({ speed: 10 });
  const r2 = new CameraRig(f);
  r2.setMode(f, 0);
  f.position = [0, 0, 0];
  f.yaw = 0;
  f.pitch = 0;
  for (let i = 0; i < 60; i++) r2.update(1 / 60, null, { lookX: 0, lookY: 0, zoom: 0, move: [0, 0, 1] });
  assert.ok(near(r2.pose.position, [0, 0, 10], 1e-6), `${r2.pose.position}`);
});

test('transitions blend continuously and end on the new mode', () => {
  const rig = new CameraRig(chase());
  run(rig, subject(), 120);
  const start: V3 = [...rig.pose.position];
  const target = new CameraRig(firstPerson());
  run(target, subject(), 1);
  rig.setMode(firstPerson(), 0.5, subject());
  let last: V3 = start;
  let maxStep = 0;
  for (let i = 0; i < 30; i++) {
    rig.update(1 / 60, subject());
    maxStep = Math.max(maxStep, dist3(last, rig.pose.position));
    last = [...rig.pose.position];
  }
  assert.ok(!rig.transitioning);
  assert.ok(near(rig.pose.position, target.pose.position), `${rig.pose.position}`);
  // Smoothstep over 0.5 s: no frame jumps more than ~1/10 of the way.
  assert.ok(maxStep < dist3(start, target.pose.position) * 0.1, `step ${maxStep}`);
});

test('dynamic fov follows speed; shake is deterministic and decays', () => {
  const rig = new CameraRig(chase(), { fov: { boost: 10, speed: 40 } });
  for (let i = 0; i < 240; i++) rig.update(1 / 60, subject(0, i * (40 / 60)));
  assert.ok(Math.abs(rig.pose.fov - 70) < 0.2, `fov ${rig.pose.fov}`);
  // Teleport does not count as speed.
  rig.update(1 / 60, subject(0, 5000));
  assert.equal(rig.speed, 0);

  const shaken = () => {
    const r = new CameraRig(orbit({ center: [0, 0, 0] }), { shake: { seed: 3 } });
    r.update(1 / 60, null);
    r.shake(1);
    const out: number[] = [];
    for (let i = 0; i < 90; i++) out.push(...r.update(1 / 60, null).position, r.pose.roll);
    return { out, trauma: r.trauma, pose: [...r.pose.position] as V3 };
  };
  const a = shaken();
  assert.deepEqual(a.out, shaken().out);
  assert.equal(a.trauma, 0);
  const calm = new CameraRig(orbit({ center: [0, 0, 0] }));
  assert.ok(near(a.pose, run(calm, null as never, 1).position, 1e-9), 'back at rest after decay');
  assert.ok(Math.max(...a.out.map(Math.abs)) > 0);
});

test('camera collision against engine statics pulls the boom in', async () => {
  const runtime = await loadNodeRuntime();
  const engine = new EngineBridge(runtime, 0, 60);
  try {
    // Wall 3 m behind the subject (subject faces +Z, camera behind at −Z).
    engine.raw.add_static_box(0, 2, -3, 5, 3, 0.25, 0);
    const mode = thirdPerson({ distance: 6, pitch: 0, collisionRadius: 0.3 });
    const rig = new CameraRig(mode, { collide: engineCollide(engine.raw) });
    mode.enter?.(rig.pose, subject());
    mode.yaw = 0;
    const p = run(rig, subject(), 30);
    // Wall face at z = −2.75; camera stays radius in front of it.
    assert.ok(Math.abs(p.position[2] - (-2.75 + 0.3)) < 0.02, `${p.position}`);
    // Wall removed: the boom eases back out, not instantly.
    rig.collide = undefined;
    run(rig, subject(), 3);
    assert.ok(rig.pose.position[2] > -6 + 0.5, 'eases out');
    run(rig, subject(), 300);
    assert.ok(Math.abs(rig.pose.position[2] + 6) < 1e-2);
  } finally {
    engine.dispose();
  }
});

test('presets: stable ids, versions, all valid and constructible', () => {
  const ids = CAMERA_PRESETS.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const p of CAMERA_PRESETS) {
    assert.deepEqual(validatePreset(p), [], p.id);
    const rig = rigFromPreset(p.id);
    const pose = run(rig, subject(), 10);
    assert.ok([...pose.position, ...pose.look, pose.fov].every(Number.isFinite), p.id);
  }
  assert.deepEqual(validatePreset({ id: 'Bad Id', version: 0, label: '', mode: 'x' as never }), ['CAMERA_ID_INVALID', 'CAMERA_VERSION_INVALID', 'CAMERA_MODE_UNKNOWN']);
  assert.throws(() => rigFromPreset('nope'), /CAMERA_PRESET_UNKNOWN/);
  const rig = rigFromPreset('third-person');
  applyPreset(rig, CAMERA_PRESETS.find((p) => p.id === 'vehicle.chase')!, subject());
  assert.equal(rig.mode.kind, 'chase');
  assert.equal(rig.fov.boost, 14);
});
