import assert from 'node:assert/strict';
import test from 'node:test';
import { FrameProfile } from '../src/profiler.ts';

function sample(frameMs: number, gpuMs: number | null = null) {
  return { frameMs, gpuMs, tick: 1, simMs: 1, transferMs: 2, applyMs: 3, renderMs: 4,
    calls: 10, triangles: 20, wasmBytes: 30 };
}

test('profile keeps chronological frames and ignores late or missing GPU results', () => {
  const profile = new FrameProfile(2);
  const old = sample(80);
  profile.push(old);
  profile.push(sample(20, 7));
  profile.push(sample(10));
  old.gpuMs = 90;
  const report = profile.report(10);
  assert.deepEqual(report.rows.map(r => r.frameMs), [20, 10]);
  assert.equal(report.overBudget, 1);
  assert.equal(report.frame.p99, 20);
  assert.equal(report.gpu.n, 1);
  assert.equal(report.gpu.mean, 7);
  profile.clear();
  assert.equal(profile.report().frame.n, 0);
  profile.push(sample(12));
  assert.equal(profile.report().gpu.n, 0);
  assert.equal(profile.report().frame.mean, 12);
  assert.throws(() => new FrameProfile(0), RangeError);
});
