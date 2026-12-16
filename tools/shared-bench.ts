import { engineRuntime, formaTrackFor, timed } from './engine-ops.ts';
import { EngineBridge } from '../packages/engine-runtime/src/engine-bridge.ts';
import { setupRacing } from '../packages/engine-runtime/src/track.ts';
import { Visibility } from '../packages/engine-runtime/src/visibility.ts';
import { summarize } from '../packages/engine-runtime/src/stats.ts';

// CPU classification only, excluding GPU uploads and scene simulation.
export function visibilityBench(snapshot: ReturnType<EngineBridge['syncMatrices']>) {
  const v = new Visibility(snapshot.count);
  const planes = [
    { normal: { x: 1, y: 0, z: 0 }, constant: 60 },
    { normal: { x: -1, y: 0, z: 0 }, constant: 60 },
    { normal: { x: 0, y: 0, z: 1 }, constant: 60 },
    { normal: { x: 0, y: 0, z: -1 }, constant: 60 },
    { normal: { x: 0, y: 1, z: 0 }, constant: 150 },
    { normal: { x: 0, y: -1, z: 0 }, constant: 150 },
  ];
  const eye = { x: 0, y: 45, z: 0 };
  const samples: number[] = [];
  for (let i = -10; i < 30; i++) {
    const start = performance.now();
    v.classify(snapshot, eye, planes, 60, Math.sqrt(3) / 2);
    if (i >= 0) samples.push(performance.now() - start);
  }
  return { near: v.nearCount, far: v.farCount, culled: snapshot.count - v.nearCount - v.farCount, ms: summarize(samples) };
}

export function sharedBench() {
  return timed('shared_bench', async () => {
    const track = await formaTrackFor('mediterranean-valley@1');
    if (!track) return { ok: false, error: 'WORLD_MISSING' };
    const engine = new EngineBridge(await engineRuntime(), track.halfExtent, 60);
    try {
      setupRacing(engine, track);
      const raw = engine.raw;
      raw.step();
      const samples: number[] = [];
      let hits = 0,
        checksum = 0;
      for (let j = -5; j < 30; j++) {
        const start = performance.now();
        let count = 0,
          sum = 0;
        for (let i = 0; i < 256; i++) {
          const hit = raw.raycast((i % 16) - 8, 1.35, Math.floor(i / 16), 0.6, -0.18, 1, 12);
          if (hit.length) {
            count++;
            sum += hit[0];
          }
        }
        if (j >= 0) samples.push(performance.now() - start);
        if (j !== -5 && (hits !== count || sum !== checksum)) throw Error('RAY_MISMATCH');
        hits = count;
        checksum = sum;
      }
      raw.reset();
      raw.spawn_swarm(10000, 1, 120);
      const visibility = visibilityBench(engine.syncMatrices());
      return {
        ok: hits > 0 && visibility.near > 0 && visibility.far > 0 && visibility.culled > 0,
        hits,
        checksum,
        rays: 256,
        batchMs: summarize(samples),
        visibility,
      };
    } finally {
      engine.dispose();
    }
  });
}
