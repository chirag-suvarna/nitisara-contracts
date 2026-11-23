const MIN_CAPACITY = 16;
const MAX_CAPACITY = 65_536;
const NS_PER_MS = 1_000_000;

export type LatencyReport = {
  count: number;
  min: number;
  max: number;
  mean: number;
  p50: number;
  p95: number;
  p99: number;
};

const EMPTY_REPORT: LatencyReport = {
  count: 0,
  min: 0,
  max: 0,
  mean: 0,
  p50: 0,
  p95: 0,
  p99: 0,
};

function capacityFor(requested: number): number {
  const floored = Number.isFinite(requested) ? Math.floor(requested) : MIN_CAPACITY;
  const size = floored < MIN_CAPACITY ? MIN_CAPACITY : floored > MAX_CAPACITY ? MAX_CAPACITY : floored;
  let power = MIN_CAPACITY;
  while (power < size) power <<= 1;
  return power > MAX_CAPACITY ? MAX_CAPACITY : power;
}

function nearestRank(sorted: Float64Array, percentile: number): number {
  const count = sorted.length;
  const index = Math.min(count - 1, Math.max(0, Math.ceil((percentile / 100) * count) - 1));
  return sorted[index] ?? 0;
}

export class LatencyRing {
  readonly capacity: number;
  private readonly samples: Float64Array;
  private cursor = 0;
  private filled = 0;

  constructor(requested = 1024) {
    this.capacity = capacityFor(requested);
    this.samples = new Float64Array(this.capacity);
  }

  record(ns: number): void {
    this.samples[this.cursor] = ns;
    this.cursor = (this.cursor + 1) & (this.capacity - 1);
    if (this.filled < this.capacity) this.filled += 1;
  }

  report(): LatencyReport {
    const count = this.filled;
    if (count === 0) return { ...EMPTY_REPORT };

    const occupied = count === this.capacity ? this.samples : this.samples.subarray(0, count);
    const window = new Float64Array(occupied);
    let min = window[0] ?? 0;
    let max = min;
    let sum = 0;
    for (let index = 0; index < count; index++) {
      const value = window[index] ?? 0;
      if (value < min) min = value;
      if (value > max) max = value;
      sum += value;
    }
    window.sort();
    return {
      count,
      min,
      max,
      mean: sum / count,
      p50: nearestRank(window, 50),
      p95: nearestRank(window, 95),
      p99: nearestRank(window, 99),
    };
  }
}

export function toMilliseconds(report: LatencyReport): LatencyReport {
  if (report.count === 0) return { ...EMPTY_REPORT };
  const scale = (value: number) => value / NS_PER_MS;
  return {
    count: report.count,
    min: scale(report.min),
    max: scale(report.max),
    mean: scale(report.mean),
    p50: scale(report.p50),
    p95: scale(report.p95),
    p99: scale(report.p99),
  };
}

export function ping<T>(fn: () => T): { value: T; ns: number; ms: number } {
  const start = process.hrtime.bigint();
  const value = fn();
  const ns = Number(process.hrtime.bigint() - start);
  return { value, ns, ms: ns / NS_PER_MS };
}
