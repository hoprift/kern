/** Summary statistics for timing samples (milliseconds). */
export interface TimingSummary {
  n: number;
  mean: number;
  median: number;
  p95: number;
  p99: number;
  min: number;
  max: number;
}

export function summarize(samples: ArrayLike<number>): TimingSummary {
  const sorted = Array.from(samples).sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) return { n, mean: 0, median: 0, p95: 0, p99: 0, min: 0, max: 0 };
  const sum = sorted.reduce((a, b) => a + b, 0);
  return {
    n,
    mean: sum / n,
    median: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99),
    min: sorted[0],
    max: sorted[n - 1],
  };
}

/** Nearest-rank percentile on an ascending array. */
export function percentile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil(q * sorted.length) - 1;
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank))];
}

/** Fixed-size ring buffer of samples; no allocation after construction. */
export class RollingSamples {
  private readonly values: Float64Array;
  private next = 0;
  private filled = 0;

  constructor(capacity: number) {
    this.values = new Float64Array(capacity);
  }

  push(value: number): void {
    this.values[this.next] = value;
    this.next = (this.next + 1) % this.values.length;
    this.filled = Math.min(this.filled + 1, this.values.length);
  }

  summary(): TimingSummary {
    return summarize(this.values.subarray(0, this.filled));
  }

  clear(): void {
    this.next = 0;
    this.filled = 0;
  }
}

export function round(value: number, digits = 3): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}
