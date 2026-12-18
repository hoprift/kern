import { summarize } from './stats.ts';

export interface FrameSample {
  tick: number;
  frameMs: number;
  simMs: number;
  transferMs: number;
  applyMs: number;
  renderMs: number;
  gpuMs: number | null;
  calls: number;
  triangles: number;
  wasmBytes: number;
}

// A pending GPU result holds its original sample, even after ring wrap.
export class FrameProfile {
  private readonly rows: FrameSample[] = [];
  private next = 0;
  private readonly capacity: number;

  constructor(capacity = 240) {
    if (!Number.isSafeInteger(capacity) || capacity < 1) throw RangeError('Invalid capacity');
    this.capacity = capacity;
  }

  push(sample: FrameSample): void {
    this.rows[this.next] = sample;
    this.next = (this.next + 1) % this.capacity;
  }

  clear(): void {
    this.rows.length = this.next = 0;
  }

  report(budgetMs = 1000 / 60) {
    const rows = this.rows.slice(this.next).concat(this.rows.slice(0, this.next));
    const timings = (key: keyof FrameSample) => summarize(rows.map(r => r[key]).filter(v => v !== null));
    return {
      rows, budgetMs, overBudget: rows.filter(r => r.frameMs > budgetMs).length,
      frame: timings('frameMs'), simulation: timings('simMs'), transfer: timings('transferMs'),
      apply: timings('applyMs'), render: timings('renderMs'), gpu: timings('gpuMs'),
    };
  }
}
