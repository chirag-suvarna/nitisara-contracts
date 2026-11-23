import type { EnvProps } from "../../src/lib/config/env";
import { integrationPlan, type IntegrationPlan } from "../../src/lib/config/server-props";
import { LatencyRing, ping, type LatencyReport } from "../../src/lib/perf/latency";

export function samePlan(actual: IntegrationPlan, expected: IntegrationPlan): boolean {
  const keys = Object.keys(expected) as (keyof IntegrationPlan)[];
  if (keys.length !== Object.keys(actual).length) return false;
  for (const key of keys) {
    if (actual[key] !== expected[key]) return false;
  }
  return true;
}

export async function measurePlan(input: {
  ops: number;
  concurrency: number;
  capacity: number;
  env: EnvProps;
  expected: IntegrationPlan;
  alternate?: { env: EnvProps; expected: IntegrationPlan };
}): Promise<LatencyReport> {
  const ring = new LatencyRing(input.capacity);
  let cursor = 0;

  async function worker(): Promise<void> {
    for (;;) {
      const step = cursor;
      cursor += 1;
      if (step >= input.ops) return;

      const alternate = input.alternate !== undefined && (step & 1) === 1;
      const env = alternate ? input.alternate!.env : input.env;
      const expected = alternate ? input.alternate!.expected : input.expected;
      const sample = ping(() => integrationPlan(env));
      if (!samePlan(sample.value, expected)) {
        throw new Error("integration plan drifted");
      }
      ring.record(sample.ns);
      if ((step & 31) === 0) await Promise.resolve();
    }
  }

  const workers = Array.from({ length: input.concurrency }, () => worker());
  await Promise.all(workers);
  return ring.report();
}
