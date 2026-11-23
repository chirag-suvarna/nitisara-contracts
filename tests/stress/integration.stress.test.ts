import { expect, it } from "vitest";

import { toMilliseconds } from "../../src/lib/perf/latency";
import { EMPTY_ENV, EMPTY_PLAN, P99_LIMIT_MS, P99_LIMIT_NS, READY_ENV, READY_PLAN } from "../fixtures/integration-env";
import { measurePlan } from "../fixtures/measure-plan";

it("keeps both integration plans correct across a larger in-process run", async () => {
  const report = await measurePlan({
    ops: 8000,
    concurrency: 32,
    capacity: 8192,
    env: READY_ENV,
    expected: READY_PLAN,
    alternate: { env: EMPTY_ENV, expected: EMPTY_PLAN },
  });
  const milliseconds = toMilliseconds(report);

  expect(report.count).toBe(8000);
  expect(report.min).toBeLessThanOrEqual(report.p50);
  expect(report.p50).toBeLessThanOrEqual(report.p95);
  expect(report.p95).toBeLessThanOrEqual(report.p99);
  expect(report.p99).toBeLessThanOrEqual(report.max);
  expect(Number.isFinite(milliseconds.mean)).toBe(true);
  expect(report.p99).toBeLessThan(P99_LIMIT_NS);
  expect(milliseconds.p99).toBeLessThan(P99_LIMIT_MS);
});
