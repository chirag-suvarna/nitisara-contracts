import assert from "node:assert/strict";
import test from "node:test";

import { LatencyRing, ping, toMilliseconds } from "../../src/lib/perf/latency";

test("nearest-rank percentiles of 1 through 100 are 50, 95, and 99", () => {
  const ring = new LatencyRing(128);
  for (let value = 1; value <= 100; value++) ring.record(value);
  const report = ring.report();
  assert.equal(report.count, 100);
  assert.equal(report.min, 1);
  assert.equal(report.max, 100);
  assert.equal(report.mean, 50.5);
  assert.equal(report.p50, 50);
  assert.equal(report.p95, 95);
  assert.equal(report.p99, 99);
});

test("percentile order does not depend on insertion order", () => {
  const ascending = new LatencyRing(128);
  const descending = new LatencyRing(128);
  for (let value = 1; value <= 100; value++) ascending.record(value);
  for (let value = 100; value >= 1; value--) descending.record(value);
  assert.deepEqual(ascending.report(), descending.report());
});

test("a full ring keeps the newest samples and a fixed capacity", () => {
  const ring = new LatencyRing(16);
  for (let value = 1; value <= 20; value++) ring.record(value);
  const report = ring.report();
  assert.equal(ring.capacity, 16);
  assert.equal(report.count, 16);
  assert.equal(report.min, 5);
  assert.equal(report.max, 20);
  assert.equal(report.mean, 12.5);
  assert.equal(report.p50, 12);
  assert.equal(report.p95, 20);
  assert.equal(report.p99, 20);
});

test("capacity clamps to a power of two between 16 and 65536", () => {
  assert.equal(new LatencyRing(0).capacity, 16);
  assert.equal(new LatencyRing(Number.NaN).capacity, 16);
  assert.equal(new LatencyRing(17).capacity, 32);
  assert.equal(new LatencyRing(1024).capacity, 1024);
  assert.equal(new LatencyRing(1_000_000).capacity, 65_536);
});

test("an empty ring reports zeros", () => {
  assert.deepEqual(new LatencyRing(16).report(), {
    count: 0,
    min: 0,
    max: 0,
    mean: 0,
    p50: 0,
    p95: 0,
    p99: 0,
  });
});

test("ping times one synchronous call in this process", () => {
  const sample = ping(() => 7);
  assert.equal(sample.value, 7);
  assert.equal(typeof sample.ns, "number");
  assert.equal(Number.isFinite(sample.ns), true);
  assert.equal(sample.ns >= 0, true);
  assert.equal(sample.ms, sample.ns / 1_000_000);
  assert.throws(
    () => ping(() => {
      throw new Error("ping-failed");
    }),
    /ping-failed/,
  );
});

test("toMilliseconds divides a nanosecond report and leaves the original", () => {
  const ring = new LatencyRing(16);
  ring.record(1_000_000);
  ring.record(3_000_000);
  const report = ring.report();
  const milliseconds = toMilliseconds(report);
  assert.equal(milliseconds.count, 2);
  assert.equal(milliseconds.min, 1);
  assert.equal(milliseconds.max, 3);
  assert.equal(milliseconds.mean, 2);
  assert.equal(milliseconds.p50, 1);
  assert.equal(milliseconds.p99, 3);
  assert.equal(report.min, 1_000_000);
  assert.equal(report.max, 3_000_000);
  assert.deepEqual(toMilliseconds(new LatencyRing(16).report()), {
    count: 0,
    min: 0,
    max: 0,
    mean: 0,
    p50: 0,
    p95: 0,
    p99: 0,
  });
});
