import { expect, it } from "vitest";

import { clientIp } from "../../src/lib/http/client-ip";
import { negotiateEncoding } from "../../src/lib/http/compress";
import { type LatencyReport, LatencyRing, ping } from "../../src/lib/perf/latency";

const P99_LIMIT_NS = 100_000_000;

function assertOrder(report: LatencyReport): void {
  expect(report.min).toBeLessThanOrEqual(report.p50);
  expect(report.p50).toBeLessThanOrEqual(report.p95);
  expect(report.p95).toBeLessThanOrEqual(report.p99);
  expect(report.p99).toBeLessThanOrEqual(report.max);
  expect(Number.isFinite(report.mean)).toBe(true);
}

it("drops the oldest samples once the ring is full", () => {
  const capacity = 1024;
  const total = 8000;
  const ring = new LatencyRing(capacity);
  for (let value = 1; value <= total; value++) ring.record(value);
  const report = ring.report();
  expect(ring.capacity).toBe(capacity);
  expect(report.count).toBe(capacity);
  expect(report.min).toBe(total - capacity + 1);
  expect(report.max).toBe(total);
  assertOrder(report);
});

it("times local helpers under stress without leaving the process", async () => {
  const ops = 8000;
  const concurrency = 32;
  const request = new Request("https://example.invalid/api/v1", {
    headers: { "x-forwarded-for": "203.0.113.9, 198.51.100.2" },
  });
  const ring = new LatencyRing(8192);
  const share = Math.ceil(ops / concurrency);

  await Promise.all(
    Array.from({ length: concurrency }, async (_, index) => {
      const begin = index * share;
      const end = Math.min(ops, begin + share);
      for (let step = begin; step < end; step++) {
        const sample = ping(() => {
          if (clientIp(request) !== "203.0.113.9") throw new Error("client ip");
          if (negotiateEncoding("gzip;q=0, br;q=0.4, identity;q=0.4") !== "br") {
            throw new Error("negotiate");
          }
        });
        ring.record(sample.ns);
        if ((step & 31) === 0) await Promise.resolve();
      }
    }),
  );

  const report = ring.report();
  expect(report.count).toBe(ops);
  assertOrder(report);
  expect(report.p99).toBeLessThan(P99_LIMIT_NS);
});
