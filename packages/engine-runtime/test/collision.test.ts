import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadNodeRuntime } from '../../../tools/node-runtime.ts';
import { EngineBridge } from '../src/engine-bridge.ts';
import { AssetCache, inspectFormaPackage } from '../src/forma/loader.ts';
import { formaTrackLayout } from '../src/forma/track.ts';
import { encodeMeta, runReplay, type ReplayMeta } from '../src/replay.ts';
import { RACING_SETUP, setupRacing, testTrack } from '../src/track.ts';
import { fsFetch } from './fs-fetch.ts';

const WEB = fileURLToPath(new URL('../../../examples/web-demo/', import.meta.url));
const config = JSON.parse(readFileSync(WEB + 'forma.config.json', 'utf8'));
const runtime = await loadNodeRuntime();

async function momijiTrack() {
  const r = await inspectFormaPackage(config.maps[0].pack + '/', new AssetCache(fsFetch(WEB)));
  return formaTrackLayout(r.conversion, r.markers);
}

test('test track: obstacles become engine statics, car stops at a pillar', () => {
  const track = testTrack();
  const engine = new EngineBridge(runtime, track.halfExtent, 60);
  try {
    const id = setupRacing(engine, track);
    assert.equal(engine.raw.static_count, track.obstacles.length);
    engine.raw.reset_vehicle(id, 60, 0.5, 0, -Math.PI / 2); // towards the pillar at x = 48
    engine.raw.set_input(0, 1, 0);
    let contacts = 0;
    for (let i = 0; i < 180; i++) {
      engine.raw.step();
      contacts += engine.raw.contacts;
    }
    const x = engine.raw.entity_info(id)[0];
    assert.ok(contacts > 0);
    assert.ok(x > 49.9 && x < 50.1, `x=${x}`); // 48 + 0.8 pillar + 1.2 car
  } finally {
    engine.dispose();
  }
});

test('forma world: 135 colliders block the car, replay is bit-identical', async () => {
  const track = await momijiTrack();
  assert.equal(track.obstacles.length, 135);
  const engine = new EngineBridge(runtime, track.halfExtent, 60);
  let bytes: Uint8Array;
  try {
    const id = setupRacing(engine, track);
    assert.equal(engine.raw.static_count, 135);
    const meta: ReplayMeta = { format: 'engine-replay', version: 1, scene: 'forma', setup: RACING_SETUP, tickRate: 60, world: 'sh-momiji@4' };
    engine.raw.start_recording(encodeMeta(meta), 30);
    engine.raw.set_input(0, 1, 0);
    for (let i = 0; i < 240; i++) engine.raw.step();
    // Spawn A at z = 17 facing +Z; the wall's inner face is at z = 20.63.
    const z = engine.raw.entity_info(id)[2];
    assert.ok(Math.abs(z - (21 - 0.37 - 1.2)) < 0.05, `z=${z}`);
    bytes = engine.raw.stop_recording();
  } finally {
    engine.dispose();
  }
  const ok = runReplay(runtime, bytes, track);
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.equal(ok.finalHash, ok.expectedFinalHash);
  // Without the package the replay is refused instead of diverging silently.
  const missing = runReplay(runtime, bytes);
  assert.equal(missing.ok, false);
  // A modified world (one collider less) is detected by the initial hash.
  const changed = { ...track, obstacles: track.obstacles.slice(1) };
  const bad = runReplay(runtime, bytes, changed);
  assert.equal(bad.ok, false);
});

test('replays without `setup` (phase 1) are rebuilt with the phase-1 vehicle collider', () => {
  const track = testTrack();
  const record = (setup: number | undefined) => {
    const engine = new EngineBridge(runtime, track.halfExtent, 60);
    try {
      setupRacing(engine, track, undefined, setup ?? 1);
      const meta: ReplayMeta = { format: 'engine-replay', version: 1, scene: 'racing', tickRate: 60, ...(setup ? { setup } : {}) };
      engine.raw.start_recording(encodeMeta(meta), 30);
      for (let t = 0; t < 240; t++) {
        engine.raw.set_input(t < 120 ? 0.4 : -0.4, 1, 0);
        engine.raw.step();
      }
      return { bytes: engine.raw.stop_recording(), hash: engine.raw.state_hash() };
    } finally {
      engine.dispose();
    }
  };
  const old = record(undefined);
  const cur = record(RACING_SETUP);
  // The span is part of the state, so the two setups hash differently …
  assert.notEqual(old.hash, cur.hash);
  // … and each replay is rebuilt with the setup it was recorded with.
  assert.equal(runReplay(runtime, old.bytes).ok, true);
  assert.equal(runReplay(runtime, cur.bytes).ok, true);
});
