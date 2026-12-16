import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { engine_outline, engine_status, replay_run, benchmark_run } from '../../../tools/engine-ops.ts';
import { fsFetch } from './fs-fetch.ts';

const WEB = fileURLToPath(new URL('../../../examples/web-demo/', import.meta.url));

test('engine_outline: stable unique ids, bounded lists', async () => {
  const r = await engine_outline({ module: 'engine-core', detail: true, max: 1000 });
  assert.equal(r.ok, true);
  const mod = (r.modules as { items: { items: { items: { id: string }[] } }[] }).items[0];
  const ids = mod.items.items.map((i) => i.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes('engine-core:collision::StaticColliders::resolve'));
  assert.ok(ids.includes('engine-core:engine::Engine::step'));
  const small = await engine_outline({ module: 'engine-core', detail: true, max: 3 });
  const m = (small.modules as { items: { items: { items: unknown[]; more: number } }[] }).items[0];
  assert.equal(m.items.items.length, 3);
  assert.equal(m.items.more, ids.length - 3);
  assert.equal((await engine_outline({ module: 'nope' })).ok, false);
});

test('engine_status: wasm smoke run', async () => {
  const r = await engine_status();
  assert.equal((r.smoke as { ok: boolean }).ok, true);
});

test('replay_run: drive script round trip, unknown script is an error', async () => {
  const r = await replay_run({ script: 'slalom' });
  assert.equal(r.ok, true, JSON.stringify(r));
  const bad = await replay_run({ script: 'does-not-exist' });
  assert.equal(bad.ok, false);
});

test('benchmark_run: unknown suite is an error', async () => {
  assert.equal((await benchmark_run({ suite: 'x' as never })).ok, false);
});

test("Forma's verifyPack rejects a modified package file", async () => {
  const pack = 'worlds/sh-momiji-r4/';
  const { verifyPack } = (await import(pathToFileURL(WEB + pack + 'forma-world.js').href)) as { verifyPack: (b: string, m: unknown, f: typeof fetch) => Promise<void> };
  const manifest = JSON.parse(readFileSync(WEB + pack + 'manifest.json', 'utf8'));
  await verifyPack(pack, manifest, fsFetch(WEB));
  await assert.rejects(verifyPack(pack, manifest, fsFetch(WEB, { corrupt: ['colliders.json'] })), /colliders\.json/);
});
