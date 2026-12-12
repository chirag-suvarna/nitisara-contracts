import assert from "node:assert/strict";
import test from "node:test";

import { createCacheMetricObserver, sanitizeCacheMetric } from "../../src/lib/perf/cache-telemetry";

test("cache telemetry emits only fixed low-cardinality events and durations", () => {
  const events: { name: string; value: number; options: { attributes: Record<string, string> } }[] = [];
  const durations: { name: string; value: number; options: { unit: "millisecond"; attributes: Record<string, string> } }[] = [];
  const observe = createCacheMetricObserver({
    count: (name, value, options) => events.push({ name, value, options }),
    distribution: (name, value, options) => durations.push({ name, value, options }),
  });

  observe({ cache: "public-product-content", operation: "get", outcome: "hit", durationMs: 2.5 });
  observe({ cache: "user:someone@example.invalid", operation: "get", outcome: "hit", durationMs: 5 });
  observe({ cache: "public-product-content", operation: "get", outcome: "miss", durationMs: Number.NaN });

  assert.deepEqual(events, [
    { name: "nitisara.cache.events", value: 1, options: { attributes: { cache: "public-product-content", operation: "get", outcome: "hit" } } },
    { name: "nitisara.cache.events", value: 1, options: { attributes: { cache: "public-product-content", operation: "get", outcome: "miss" } } },
  ]);
  assert.equal(durations.length, 1);
  assert.equal(durations[0]?.value, 2.5);
});

test("cache metric scrub drops injected identity, key, and payload attributes", () => {
  const metric = sanitizeCacheMetric({
    name: "nitisara.cache.events",
    value: 1,
    type: "counter",
    attributes: {
      cache: "public-product-content",
      operation: "get",
      outcome: "hit",
      "user.email": "person@example.invalid",
      key: "private-key",
      payload: "private-content",
    },
  });
  assert.deepEqual(metric?.attributes, {
    cache: "public-product-content",
    operation: "get",
    outcome: "hit",
  });
  assert.equal(sanitizeCacheMetric({
    name: "nitisara.cache.events",
    value: 1,
    type: "counter",
    attributes: { cache: "private-user-cache", operation: "get", outcome: "hit" },
  }), null);
  const unrelated = { name: "other.metric", value: 1, type: "counter", attributes: { marker: "kept" } };
  assert.equal(sanitizeCacheMetric(unrelated), unrelated);
});

test("public source-compute telemetry keeps only bounded dependency labels", () => {
  const events: { name: string; value: number; options: { attributes: Record<string, string> } }[] = [];
  const durations: { name: string; value: number; options: { unit: "millisecond"; attributes: Record<string, string> } }[] = [];
  const observe = createCacheMetricObserver({
    count: (name, value, options) => events.push({ name, value, options }),
    distribution: (name, value, options) => durations.push({ name, value, options }),
  });
  observe({ cache: "public-product-content", operation: "compute", outcome: "unavailable", durationMs: 5021.5 });

  const metric = sanitizeCacheMetric({
    name: events[0]?.name ?? "",
    value: events[0]?.value ?? 0,
    attributes: { ...events[0]?.options.attributes, email: "private@example.invalid", key: "private-key" },
  });
  assert.deepEqual(metric?.attributes, {
    cache: "public-product-content", operation: "compute", outcome: "unavailable",
  });
  assert.deepEqual(durations, [{
    name: "nitisara.cache.duration", value: 5021.5,
    options: { unit: "millisecond", attributes: { cache: "public-product-content", operation: "compute", outcome: "unavailable" } },
  }]);
});
