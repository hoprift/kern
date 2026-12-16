import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AssetCache, streamPackage } from '../src/forma/loader.ts';
test('bounded loading prioritizes metadata and shares inflight requests', async () => {
  let active = 0,
    peak = 0;
  const order: string[] = [];
  const cache = new AssetCache(async (url) => {
    order.push(String(url));
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setTimeout(resolve, 2));
    active--;
    return new Response('1234');
  }, 8);
  let bytes = 0;
  await streamPackage(['a.glb', 'b.glb', 'c.json', 'd.glb', 'd.glb'], cache, {
    concurrency: 2,
    progress: (_, __, size) => (bytes = size),
  });
  assert.equal(bytes, 16);
  assert.equal(order[0], 'c.json');
  assert.equal(peak, 2);
  assert.equal(cache.retainedBytes, 8);
  await Promise.all([cache.fetch('a.glb'), cache.fetch('a.glb')]);
  assert.equal(order.length, 5);
  cache.clear();
  assert.equal(cache.retainedBytes, 0);
});
test('cancelled scene drops queued loads and failed downloads retry', async () => {
  const signal = new AbortController();
  let reads = 0;
  const cache = new AssetCache(async () => new Response('ok', { status: ++reads === 1 ? 404 : 200 }));
  await assert.rejects(
    streamPackage(['1', '2', '3'], cache, {
      signal: signal.signal,
      concurrency: 1,
      progress: () => signal.abort(),
    })
  );
  assert.equal(reads, 1);
  assert.ok((await cache.fetch('1')).ok);
});
