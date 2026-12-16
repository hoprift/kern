import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { AssetCache, FormaLoadError, inspectFormaPackage, loadFormaWorld, type FormaWorld } from '../src/forma/loader.ts';
import { convertColliders, markerPose, validateWorldPackage, type FormaManifest } from '../src/forma/package.ts';
import { fsFetch } from './fs-fetch.ts';

const WEB = fileURLToPath(new URL('../../../examples/web-demo/', import.meta.url));
const MOMIJI = 'worlds/sh-momiji-r4/';
const config = JSON.parse(readFileSync(WEB + 'forma.config.json', 'utf8'));
const pin = config.maps[0].world;

const manifest = (over: Partial<FormaManifest> = {}): FormaManifest => ({
  format: 'forma.world.pack', version: 2, world: { id: 'w', revision: 3 },
  files: ['colliders.json', 'markers.json'], dependencies: { assets: [{ id: 'a', revision: 2, key: 'a@2' }] }, ...over,
});

test('real momiji package validates against the pin in forma.config.json', async () => {
  const cache = new AssetCache(fsFetch(WEB));
  const r = await inspectFormaPackage(MOMIJI, cache, { worldId: pin.id, revision: pin.revision, requiredMarkers: ['spawn'] });
  assert.deepEqual(r.missing, []);
  assert.equal(r.validation.ok, true, JSON.stringify(r.validation.errors));
  assert.equal(r.validation.summary.colliders, 135);
  assert.equal(r.validation.summary.assetsPinned, r.validation.summary.assets);
  assert.equal(r.conversion.statics.length, 135);
  assert.ok(markerPose(r.markers, 'spawn'));
});

test('revision mismatch is an error', async () => {
  const cache = new AssetCache(fsFetch(WEB));
  const r = await inspectFormaPackage(MOMIJI, cache, { worldId: pin.id, revision: pin.revision + 1 });
  assert.equal(r.validation.ok, false);
  assert.ok(r.validation.errors.some((e) => e.code === 'WORLD_REVISION_MISMATCH'));
});

test('asset revision checks', () => {
  const pkg = { manifest: manifest(), colliders: [], markers: [] };
  assert.equal(validateWorldPackage(pkg, { assets: [{ id: 'a', revision: 2 }] }).ok, true);
  const bad = validateWorldPackage(pkg, { assets: [{ id: 'a', revision: 3 }, { id: 'b', revision: 1 }] });
  assert.deepEqual(bad.errors.map((e) => e.code).sort(), ['ASSET_MISSING', 'ASSET_REVISION_MISMATCH']);
  const v1 = validateWorldPackage({ manifest: manifest({ version: 1, dependencies: { assets: [{ id: 'x' }] } }), colliders: [], markers: [] });
  assert.equal(v1.ok, true);
  assert.ok(v1.warnings.some((w) => w.code === 'ASSET_REVISION_UNPINNED'));
  const key = validateWorldPackage({ manifest: manifest({ dependencies: { assets: [{ id: 'a', revision: 2, key: 'a@1' }] } }), colliders: [], markers: [] });
  assert.ok(key.errors.some((e) => e.code === 'ASSET_KEY_INCONSISTENT'));
});

test('format, markers and collider checks', () => {
  const r = validateWorldPackage(
    { manifest: manifest({ format: 'x', version: 9 }), colliders: [{ id: 'c', shape: 'box', c: [0, 0, 0], s: [1, -1, 1] }, { id: 'c', shape: 'box', c: [0, 0, 0], s: [1, 1, 1] }], markers: [{ id: 'm', kind: 'spawn', position: [0, Number.NaN, 0] }] },
    { requiredMarkers: ['spawn', 'finish'] },
  );
  const codes = r.errors.map((e) => e.code);
  for (const c of ['PACK_FORMAT', 'PACK_VERSION', 'COLLIDER_INVALID', 'COLLIDER_DUPLICATE_ID', 'MARKER_INVALID', 'MARKER_MISSING']) assert.ok(codes.includes(c), c);
});

test('collider conversion: exact shapes, terrain, triggers, invalid entries', () => {
  const conv = convertColliders([
    { id: 'b', shape: 'box', c: [1, 2, 3], s: [2, 4, 6], yaw: 0.5 },
    { id: 't', shape: 'box', c: [0, 0, 0], s: [2, 2, 4], tilt: Math.PI / 2 },
    { id: 'v', shape: 'convex', points: [[0, 0, 0], [2, 1, 0], [0, 3, 4], [1, 1, 1]] },
    { id: 'c', shape: 'cylinder', c: [0, 1, 0], s: [2, 2, 2], yaw: 1 },
    { id: 's', shape: 'sphere', c: [0, 1, 0], s: [0.5, 0.5, 0.5] },
    { id: 'h', shape: 'heightfield', file: 'terrain/heights.bin', nx: 3, nz: 3, cell: 1, origin: [0, 0] },
    { id: 'g', shape: 'box', c: [0, 0, 0], s: [1, 1, 1], trigger: true },
    { id: 'q', shape: 'capsule' },
    { id: 'n', shape: 'box', c: [0, Number.NaN, 0], s: [1, 1, 1] },
    { id: 'z', shape: 'cylinder', c: [0, 0, 0], s: [0, 1, 0] },
    { id: 'p', shape: 'convex', points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]] },
    { id: 'h2', shape: 'heightfield', nx: 3 },
  ]);
  assert.deepEqual(conv.statics[0], { kind: 'box', center: [1, 2, 3], half: [1, 2, 3], yaw: 0.5, source: 'b' });
  const tilted = conv.statics[1];
  assert.equal(tilted.kind, 'obb');
  // Rx(90°): [sin 45°, 0, 0, cos 45°]
  assert.ok(tilted.kind === 'obb' && Math.abs(tilted.rotation[0] - Math.SQRT1_2) < 1e-12 && Math.abs(tilted.rotation[3] - Math.SQRT1_2) < 1e-12);
  assert.equal(conv.statics[2].kind, 'convex');
  const cyl = conv.statics[3];
  assert.ok(cyl.kind === 'cylinder' && cyl.radius === 1 && cyl.halfHeight === 1 && Math.abs(cyl.rotation[1] - Math.sin(0.5)) < 1e-12);
  assert.deepEqual(conv.statics[4], { kind: 'sphere', center: [0, 1, 0], radius: 0.5, source: 's' });
  assert.deepEqual(conv.terrain, { id: 'h', file: 'terrain/heights.bin', nx: 3, nz: 3, cell: 1, origin: [0, 0] });
  assert.deepEqual(conv.triggers, ['g']);
  assert.deepEqual(
    conv.skipped.map((s) => `${s.id}:${s.code}`),
    ['q:COLLIDER_UNSUPPORTED', 'n:COLLIDER_NON_FINITE', 'z:COLLIDER_INVALID_SIZE', 'p:COLLIDER_DEGENERATE', 'h2:COLLIDER_INVALID_SIZE'],
  );
  assert.deepEqual(conv.approximated, []);
});

test('missing files abort before loadWorld is called', async () => {
  let called = false;
  const loadWorld = async () => ((called = true), {} as FormaWorld);
  const cache = new AssetCache(fsFetch(WEB, { missing: ['props.glb'] }));
  await assert.rejects(loadFormaWorld({}, MOMIJI, { loadWorld, cache }), (e: FormaLoadError) => e.code === 'FILE_MISSING' && String(e.details).includes('props.glb'));
  assert.equal(called, false);
  const noManifest = new AssetCache(fsFetch(WEB, { missing: ['manifest.json'] }));
  await assert.rejects(loadFormaWorld({}, MOMIJI, { loadWorld, cache: noManifest }), (e: FormaLoadError) => e.code === 'MANIFEST_MISSING');
});

test('loadWorld errors are mapped; results come from Forma; cache dedupes', async () => {
  const cache = new AssetCache(fsFetch(WEB));
  const hashFail = async () => { throw new Error('Forma pack file world.glb does not match manifest.hashes (modified after export?)'); };
  await assert.rejects(loadFormaWorld({}, MOMIJI, { loadWorld: hashFail, cache }), (e: FormaLoadError) => e.code === 'HASH_MISMATCH');
  const missesAfterFirst = cache.stats.misses;
  let opts: Record<string, unknown> = {};
  const fake = async (_s: unknown, base: string, o: Record<string, unknown>) => {
    opts = o;
    const f = o.fetch as typeof fetch;
    const colliders = (await (await f(base + 'colliders.json')).json()).colliders;
    return { manifest: {} as FormaManifest, colliders, markers: [], root: null, spawn: () => null, dispose() {} } as FormaWorld;
  };
  const loaded = await loadFormaWorld({}, MOMIJI, { loadWorld: fake, cache });
  assert.equal(opts.verify, true);
  assert.equal(loaded.conversion.statics.length, 135);
  assert.equal(cache.stats.misses, missesAfterFirst, 'second load served from cache');
  assert.ok(cache.stats.hits > 0);
});

