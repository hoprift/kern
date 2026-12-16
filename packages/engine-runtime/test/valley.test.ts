// M9: the real Forma valley package (unchanged copy in examples/web-demo/worlds)
// against the engine – collider conversion, terrain heights/normals/raycasts
// compared with Forma's own TerrainData, and simulation on the terrain.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadNodeRuntime } from '../../../tools/node-runtime.ts';
import { addStatics, setTerrain, TERRAIN_COLLIDER_ID } from '../src/collision.ts';
import { EngineBridge } from '../src/engine-bridge.ts';
import { AssetCache, inspectFormaPackage, loadTerrainHeights } from '../src/forma/loader.ts';
import { formaTrackLayout } from '../src/forma/track.ts';
import { encodeMeta, runReplay, type ReplayMeta } from '../src/replay.ts';
import { RACING_SETUP, setupRacing } from '../src/track.ts';
import { fsFetch } from './fs-fetch.ts';

const WEB = fileURLToPath(new URL('../../../examples/web-demo/', import.meta.url));
const PACK = 'worlds/mediterranean-valley-r1/';
const runtime = await loadNodeRuntime();
const cache = new AssetCache(fsFetch(WEB));
const pre = await inspectFormaPackage(PACK, cache, { worldId: 'mediterranean-valley', revision: 1, requiredMarkers: ['spawn'] });
const terrain = await loadTerrainHeights(PACK, pre.conversion.terrain!, cache);
// Forma's own terrain implementation from the package (imports three).
const { loadTerrain } = await import(pathToFileURL(WEB + PACK + 'forma-terrain.js').href);
const forma = await loadTerrain(PACK + 'terrain/', fsFetch(WEB));

/** Small deterministic PRNG for sample points. */
function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

test('valley: all colliders convert exactly, none rejected by the engine', () => {
  assert.equal(pre.validation.ok, true, JSON.stringify(pre.validation.errors.slice(0, 3)));
  const c = pre.conversion;
  assert.deepEqual(c.skipped, []);
  assert.deepEqual(c.approximated, []);
  const kinds: Record<string, number> = {};
  for (const s of c.statics) kinds[s.kind] = (kinds[s.kind] ?? 0) + 1;
  assert.deepEqual(kinds, { box: 1885, obb: 12, convex: 18 });
  assert.equal(c.terrain?.nx, 513);
  const engine = new EngineBridge(runtime, 0, 60);
  try {
    const r = addStatics(engine.raw, c.statics);
    assert.deepEqual(r.rejected, []);
    assert.equal(engine.raw.static_count, 1915);
    setTerrain(engine.raw, terrain);
    assert.equal(engine.raw.has_terrain, true);
  } finally {
    engine.dispose();
  }
});

test('valley: engine terrain height, normal and raycast match Forma TerrainData', () => {
  const engine = new EngineBridge(runtime, 0, 60);
  try {
    setTerrain(engine.raw, terrain);
    const rand = rng(42);
    let maxDh = 0;
    let maxDn = 0;
    for (let k = 0; k < 5000; k++) {
      const x = -256 + rand() * 512;
      const z = -256 + rand() * 512;
      maxDh = Math.max(maxDh, Math.abs(engine.raw.height_at(x, z) - forma.heightAt(x, z)));
      const n = engine.raw.normal_at(x, z);
      const f = forma.normalAt(x, z);
      maxDn = Math.max(maxDn, Math.hypot(n[0] - f[0], n[1] - f[1], n[2] - f[2]));
    }
    // f32 (engine) vs f64 (Forma) arithmetic on heights up to ~94 m.
    assert.ok(maxDh < 1e-4, `height diff ${maxDh}`);
    assert.ok(maxDn < 1e-4, `normal diff ${maxDn}`);
    assert.ok(Number.isNaN(engine.raw.height_at(300, 0)));
    let compared = 0;
    for (let k = 0; k < 300; k++) {
      const o = [-200 + rand() * 400, 120, -200 + rand() * 400];
      const d = [rand() - 0.5, -1, rand() - 0.5];
      const len = Math.hypot(d[0], d[1], d[2]);
      const dir = d.map((v) => v / len);
      const hit = engine.raw.raycast(o[0], o[1], o[2], dir[0], dir[1], dir[2], 1000);
      const ref = forma.raycast(o, dir, 1000);
      assert.equal(hit.length > 0, ref !== null);
      if (!ref) continue;
      assert.equal(hit[0], new Float32Array([TERRAIN_COLLIDER_ID])[0]);
      // Forma marches at half a cell and bisects; the engine intersects triangles exactly.
      assert.ok(Math.abs(hit[1] - ref.distance) < 1e-2, `ray ${k}: ${hit[1]} vs ${ref.distance}`);
      compared++;
    }
    assert.ok(compared > 250);
  } finally {
    engine.dispose();
  }
});

test('valley: a sphere moving into a slope is stopped by the surface (no gravity before M10)', () => {
  const engine = new EngineBridge(runtime, 0, 60);
  try {
    setTerrain(engine.raw, terrain);
    // Find a sloped spot.
    let x = 0, z = 0;
    for (let k = 0; k < 400; k++) {
      x = -100 + (k % 20) * 10;
      z = -100 + Math.floor(k / 20) * 10;
      const n = engine.raw.normal_at(x, z);
      if (n[1] < 0.95 && n[1] > 0.8) break;
    }
    const ground = engine.raw.height_at(x, z);
    const id = engine.raw.spawn(x, ground + 2, z, 1);
    assert.ok(engine.raw.set_collider_sphere(id, 0.5, 0, false));
    assert.ok(engine.raw.set_velocity(id, 0, -6, 0));
    let contacts = 0;
    let minGap = Infinity;
    for (let i = 0; i < 120; i++) {
      engine.raw.step();
      contacts += engine.raw.contacts;
      const info = engine.raw.entity_info(id);
      const [px, py, pz] = [info[0], info[1], info[2]];
      // True distance centre → surface, sampled on Forma's own heightAt (2 cm grid).
      let gap = Infinity;
      for (let dx = -0.7; dx <= 0.7; dx += 0.02) {
        for (let dz = -0.7; dz <= 0.7; dz += 0.02) {
          const y = forma.heightAt(px + dx, pz + dz);
          gap = Math.min(gap, Math.hypot(dx, py - y, dz));
        }
      }
      minGap = Math.min(minGap, gap);
    }
    // It hit the slope and never sank in (without gravity it slides off afterwards).
    assert.ok(contacts > 0);
    assert.ok(minGap > 0.5 - 0.02 && minGap < 0.5 + 0.1, `min gap ${minGap}`);
  } finally {
    engine.dispose();
  }
});

test('valley: vehicle rides on the terrain and the replay is deterministic', () => {
  const track = formaTrackLayout(pre.conversion, pre.markers, 'spawn', terrain);
  const engine = new EngineBridge(runtime, track.halfExtent, 60);
  const meta: ReplayMeta = { format: 'engine-replay', version: 1, scene: 'forma', setup: RACING_SETUP, world: 'mediterranean-valley@1', tickRate: 60 };
  try {
    const id = setupRacing(engine, track);
    engine.raw.start_recording(encodeMeta(meta), 30);
    for (let i = 0; i < 300; i++) {
      engine.raw.set_input(i < 150 ? 0.3 : -0.4, 1, 0);
      engine.raw.step();
    }
    const info = engine.raw.entity_info(id);
    const h = engine.raw.height_at(info[0], info[2]);
    assert.ok(Math.abs(info[1] - (h + 0.5)) < 1e-4, `y=${info[1]} h=${h}`);
    const bytes = engine.raw.stop_recording();
    const result = runReplay(runtime, bytes, track);
    assert.ok(result.checkpointsChecked >= 10);
    assert.equal(result.ok, true, JSON.stringify(result));
  } finally {
    engine.dispose();
  }
});
