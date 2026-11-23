import { expect, it } from "vitest";

import { integrationPlan } from "../../src/lib/config/server-props";
import { toMilliseconds } from "../../src/lib/perf/latency";
import { EMPTY_ENV, EMPTY_PLAN, P99_LIMIT_MS, P99_LIMIT_NS, READY_ENV, READY_PLAN } from "../fixtures/integration-env";
import { measurePlan, samePlan } from "../fixtures/measure-plan";

it("measures integration prop resolution in milliseconds without a connection", async () => {
  expect(samePlan(integrationPlan(EMPTY_ENV), EMPTY_PLAN)).toBe(true);

  const report = await measurePlan({
    ops: 2000,
    concurrency: 8,
    capacity: 2048,
    env: READY_ENV,
    expected: READY_PLAN,
  });
  const milliseconds = toMilliseconds(report);

  expect(report.count).toBe(2000);
  expect(report.min).toBeLessThanOrEqual(report.p50);
  expect(report.p50).toBeLessThanOrEqual(report.p95);
  expect(report.p95).toBeLessThanOrEqual(report.p99);
  expect(report.p99).toBeLessThanOrEqual(report.max);
  expect(Number.isFinite(report.mean)).toBe(true);
  expect(report.p99).toBeLessThan(P99_LIMIT_NS);
  expect(milliseconds.count).toBe(2000);
  expect(milliseconds.p99).toBeLessThan(P99_LIMIT_MS);
  expect(milliseconds.p99).toBe(report.p99 / 1_000_000);
});
