import assert from "node:assert/strict";
import test from "node:test";

import {
  cacheAside,
  cacheBypass,
  cacheMetricsSnapshot,
  cacheTtlSeconds,
  invalidateCache,
  type CacheStore,
} from "../../src/lib/upstash/cache-core";

class MemoryCache implements CacheStore {
  values = new Map<string, string>();
  expires = new Map<string, number>();
  reads = 0;
  writes = 0;
  deletes = 0;
  failRead = false;
  failWrite = false;
  failDelete = false;
  beforeWrite?: () => Promise<void>;

  async get(key: string): Promise<unknown> {
    this.reads += 1;
    if (this.failRead) throw new Error("unavailable");
    return this.values.get(key) ?? null;
  }

  async set(key: string, value: string, options: { ex: number }): Promise<unknown> {
    this.writes += 1;
    if (this.failWrite) throw new Error("unavailable");
    await this.beforeWrite?.();
    this.values.set(key, value);
    this.expires.set(key, options.ex);
    return "OK";
  }

  async del(key: string): Promise<unknown> {
    this.deletes += 1;
    if (this.failDelete) throw new Error("unavailable");
    return Number(this.values.delete(key));
  }
}

const isRecord = (value: unknown): value is { value: number } =>
  typeof value === "object" && value !== null && "value" in value && typeof value.value === "number";

test("cache-aside stores bounded values with jittered TTL and serves cache hits", async () => {
  const store = new MemoryCache();
  let computations = 0;
  const options = { name: "cache-test-hit", ttlSeconds: 100, random: () => 0, validate: isRecord };
  const first = await cacheAside(store, "nitisara:v1:test:item", options, async () => {
    computations += 1;
    return { value: 7 };
  });
  const second = await cacheAside(store, "nitisara:v1:test:item", options, async () => {
    computations += 1;
    return { value: 8 };
  });

  assert.deepEqual(first, { value: 7 });
  assert.deepEqual(second, first);
  assert.equal(computations, 1);
  assert.equal(store.reads, 2);
  assert.equal(store.writes, 1);
  assert.equal(store.expires.get("nitisara:v1:test:item"), 90);
  assert.equal(cacheMetricsSnapshot()["cache-test-hit"]?.hits, 1);
  assert.equal(cacheMetricsSnapshot()["cache-test-hit"]?.misses, 1);
});

test("cache observations report source computation duration and unavailable results", async () => {
  const store = new MemoryCache();
  const observations: { operation: string; outcome: string; durationMs?: number }[] = [];
  const result = await cacheAside(store, "source-unavailable-observation", {
    name: "cache-test-compute-observation",
    ttlSeconds: 30,
    validate: (value): value is { ok: boolean } => typeof value === "object" && value !== null
      && "ok" in value && typeof value.ok === "boolean",
    computeAvailable: (value) => value.ok,
    cacheable: (value) => value.ok,
    observe: (observation) => observations.push(observation),
  }, async () => ({ ok: false }));

  assert.deepEqual(result, { ok: false });
  assert.deepEqual(observations.map(({ operation, outcome }) => [operation, outcome]), [
    ["get", "miss"], ["compute", "unavailable"],
  ]);
  const compute = observations[1];
  assert.ok(typeof compute?.durationMs === "number" && Number.isFinite(compute.durationMs) && compute.durationMs >= 0);
  assert.equal(store.writes, 0);
});

test("cache source failures are observed and continue to reject the caller", async () => {
  const observations: { operation: string; outcome: string; durationMs?: number }[] = [];
  await assert.rejects(cacheAside(new MemoryCache(), "source-error-observation", {
    name: "cache-test-compute-error",
    ttlSeconds: 30,
    observe: (observation) => observations.push(observation),
  }, async () => { throw new Error("source unavailable"); }), /source unavailable/u);
  assert.equal(observations.at(-1)?.operation, "compute");
  assert.equal(observations.at(-1)?.outcome, "error");
  assert.ok(Number.isFinite(observations.at(-1)?.durationMs));
});

test("concurrent misses share one computation and one cache write", async () => {
  const store = new MemoryCache();
  let computations = 0;
  const options = { name: "cache-test-singleflight", ttlSeconds: 60, validate: isRecord };
  const results = await Promise.all(Array.from({ length: 20 }, () => cacheAside(
    store,
    "nitisara:v1:test:singleflight",
    options,
    async () => {
      computations += 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return { value: 11 };
    },
  )));

  assert.equal(computations, 1);
  assert.ok(results.every((result) => result.value === 11));
  assert.equal(store.reads, 1);
  assert.equal(store.writes, 1);
  assert.equal(cacheMetricsSnapshot()["cache-test-singleflight"]?.coalesced, 19);
});

test("cache work stays bounded and bypasses Redis when all flight slots are occupied", async () => {
  const store = new MemoryCache();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let started = 0;
  const options = { name: "cache-test-flight-bound", ttlSeconds: 30, validate: isRecord };
  const pending = Array.from({ length: 128 }, (_, index) => cacheAside(
    store,
    `bounded-flight-${index}`,
    options,
    async () => {
      started += 1;
      await gate;
      return { value: index };
    },
  ));
  while (started < 128) await new Promise((resolve) => setTimeout(resolve, 0));

  const readsBeforeOverflow = store.reads;
  const overflow = await cacheAside(store, "bounded-flight-overflow", options, async () => ({ value: 129 }));
  assert.deepEqual(overflow, { value: 129 });
  assert.equal(store.reads, readsBeforeOverflow);
  assert.equal(store.values.has("bounded-flight-overflow"), false);
  assert.ok((cacheMetricsSnapshot()[options.name]?.bypasses ?? 0) >= 1);

  release();
  const values = await Promise.all(pending);
  assert.equal(values.length, 128);
  assert.equal(store.values.size, 128);
});

test("invalidation fences an active computation and blocks new reads until deletion", async () => {
  const store = new MemoryCache();
  let releaseOld!: () => void;
  let markOldStarted!: () => void;
  const oldStarted = new Promise<void>((resolve) => { markOldStarted = resolve; });
  const oldComputation = new Promise<void>((resolve) => { releaseOld = resolve; });
  const options = { name: "cache-test-invalidation-fence", ttlSeconds: 30, validate: isRecord };

  const oldRead = cacheAside(store, "fenced-key", options, async () => {
    markOldStarted();
    await oldComputation;
    return { value: 1 };
  });
  await oldStarted;
  const invalidation = invalidateCache(store, "fenced-key", options.name);
  const freshRead = cacheAside(store, "fenced-key", options, async () => ({ value: 2 }));
  releaseOld();

  assert.deepEqual(await oldRead, { value: 1 });
  assert.equal(await invalidation, true);
  assert.deepEqual(await freshRead, { value: 2 });
  assert.deepEqual(await cacheAside(store, "fenced-key", options, async () => ({ value: 3 })), { value: 2 });
  assert.equal(store.writes, 1);
});

test("invalidation waits for an active Redis write before deleting the old value", async () => {
  const store = new MemoryCache();
  let releaseWrite!: () => void;
  let markWriteStarted!: () => void;
  const writeStarted = new Promise<void>((resolve) => { markWriteStarted = resolve; });
  const writeGate = new Promise<void>((resolve) => { releaseWrite = resolve; });
  store.beforeWrite = async () => {
    markWriteStarted();
    await writeGate;
  };
  const options = { name: "cache-test-invalidation-write", ttlSeconds: 30, validate: isRecord };
  const oldRead = cacheAside(store, "write-fenced-key", options, async () => ({ value: 1 }));
  await writeStarted;
  const invalidation = invalidateCache(store, "write-fenced-key", options.name);
  const freshRead = cacheAside(store, "write-fenced-key", options, async () => ({ value: 2 }));
  releaseWrite();

  assert.deepEqual(await oldRead, { value: 1 });
  assert.equal(await invalidation, true);
  assert.deepEqual(await freshRead, { value: 2 });
  assert.deepEqual(await cacheAside(store, "write-fenced-key", options, async () => ({ value: 3 })), { value: 2 });
  assert.equal(store.writes, 2);
  assert.equal(store.deletes, 1);
});

test("invalid, oversized, and unavailable cache entries never block the source of truth", async () => {
  const store = new MemoryCache();
  store.values.set("invalid", "not-json");
  let computations = 0;
  const options = { name: "cache-test-failures", ttlSeconds: 30, maxPayloadBytes: 8, validate: isRecord };
  const value = await cacheAside(store, "invalid", options, async () => {
    computations += 1;
    return { value: 12 };
  });
  assert.deepEqual(value, { value: 12 });
  assert.equal(computations, 1);

  const oversized = await cacheAside(store, "oversized", options, async () => ({ value: 123456 }));
  assert.deepEqual(oversized, { value: 123456 });
  assert.equal(store.values.has("oversized"), false);

  store.failRead = true;
  store.failWrite = true;
  const failed = await cacheAside(store, "unavailable", { ...options, maxPayloadBytes: 100 }, async () => ({ value: 13 }));
  assert.deepEqual(failed, { value: 13 });
  // Invalid cached JSON is a cache miss; only the failed Redis read/write count as errors.
  assert.equal(cacheMetricsSnapshot()["cache-test-failures"]?.errors, 2);
  assert.ok((cacheMetricsSnapshot()["cache-test-failures"]?.oversized ?? 0) >= 1);
});

test("cache payload limit accepts an exact-size value and bypasses an over-limit value", async () => {
  const store = new MemoryCache();
  const value = { value: 7 };
  const exactSize = Buffer.byteLength(JSON.stringify(value), "utf8");
  const options = { name: "cache-test-size-boundary", ttlSeconds: 30, maxPayloadBytes: exactSize };
  assert.deepEqual(await cacheAside(store, "payload-exact-limit", options, async () => value), value);
  assert.equal(store.values.get("payload-exact-limit"), JSON.stringify(value));

  const overLimit = await cacheAside(store, "payload-over-limit", { ...options, maxPayloadBytes: exactSize - 1 }, async () => value);
  assert.deepEqual(overLimit, value);
  assert.equal(store.values.has("payload-over-limit"), false);
});

test("serialization failures are distinct from payload-size bypasses", async () => {
  const store = new MemoryCache();
  const circular: { self?: unknown } = {};
  circular.self = circular;
  const result = await cacheAside(store, "serialization-failure", {
    name: "cache-test-serialization",
    ttlSeconds: 30,
  }, async () => circular);
  assert.equal(result, circular);
  assert.equal(store.writes, 0);
  assert.equal(cacheMetricsSnapshot()["cache-test-serialization"]?.serializationErrors, 1);
  assert.equal(cacheMetricsSnapshot()["cache-test-serialization"]?.oversized, 0);
});

test("explicit invalidation reports failure without throwing", async () => {
  const store = new MemoryCache();
  store.values.set("key", "value");
  assert.equal(await invalidateCache(store, "key", "cache-test-invalidate"), true);
  assert.equal(store.values.has("key"), false);
  store.failDelete = true;
  assert.equal(await invalidateCache(store, "key", "cache-test-invalidate"), false);
  assert.equal(cacheMetricsSnapshot()["cache-test-invalidate"]?.errors, 1);
});

test("concurrent invalidations share one deletion operation", async () => {
  const store = new MemoryCache();
  store.values.set("concurrent-delete", "stale");
  let release!: () => void;
  let markStarted!: () => void;
  const started = new Promise<void>((resolve) => { markStarted = resolve; });
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const originalDelete = store.del.bind(store);
  store.del = async (key) => {
    markStarted();
    await gate;
    return originalDelete(key);
  };

  const first = invalidateCache(store, "concurrent-delete", "cache-test-concurrent-delete");
  await started;
  const second = invalidateCache(store, "concurrent-delete", "cache-test-concurrent-delete");
  release();

  assert.deepEqual(await Promise.all([first, second]), [true, true]);
  assert.equal(store.deletes, 1);
  assert.equal(store.values.has("concurrent-delete"), false);
});

test("cache observer failures cannot change source-of-truth reads", async () => {
  const store = new MemoryCache();
  let computations = 0;
  const value = await cacheAside(store, "observer-failure", {
    name: "cache-test-observer-failure",
    ttlSeconds: 30,
    validate: isRecord,
    observe: () => { throw new Error("telemetry unavailable"); },
  }, async () => {
    computations += 1;
    return { value: 17 };
  });

  assert.deepEqual(value, { value: 17 });
  assert.equal(computations, 1);
  assert.equal(store.values.get("observer-failure"), JSON.stringify({ value: 17 }));
});

test("failed invalidation bypasses a stale local Redis value and coalesces source reads", async () => {
  const store = new MemoryCache();
  const key = "failed-invalidation-stale-value";
  store.values.set(key, JSON.stringify({ value: 1 }));
  store.failDelete = true;
  assert.equal(await invalidateCache(store, key, "cache-test-invalidation-failure"), false);
  store.failDelete = false;

  let computations = 0;
  const options = { name: "cache-test-invalidation-failure", ttlSeconds: 30, validate: isRecord };
  const results = await Promise.all(Array.from({ length: 10 }, () => cacheAside(store, key, options, async () => {
    computations += 1;
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { value: 2 };
  })));

  assert.equal(computations, 1);
  assert.ok(results.every((result) => result.value === 2));
  assert.equal(store.reads, 0);
  assert.equal(store.writes, 0);
  assert.equal(store.values.get(key), JSON.stringify({ value: 1 }));
});

test("a failed invalidation bypass is scoped to its key and expires after the recovery window", async () => {
  const store = new MemoryCache();
  const failedKey = "failed-invalidation-isolated-key";
  const unrelatedKey = "unrelated-cache-key";
  store.values.set(failedKey, JSON.stringify({ value: 1 }));
  store.values.set(unrelatedKey, JSON.stringify({ value: 9 }));

  const originalNow = Date.now;
  let now = originalNow();
  Date.now = () => now;
  try {
    store.failDelete = true;
    assert.equal(await invalidateCache(store, failedKey, "cache-test-invalidation-failure"), false);
    store.failDelete = false;

    const options = { name: "cache-test-invalidation-failure", ttlSeconds: 30, validate: isRecord };
    let computations = 0;
    assert.deepEqual(await cacheAside(store, failedKey, options, async () => {
      computations += 1;
      return { value: 2 };
    }), { value: 2 });
    assert.deepEqual(await cacheAside(store, unrelatedKey, options, async () => {
      computations += 1;
      return { value: 10 };
    }), { value: 9 });
    assert.equal(computations, 1);
    assert.equal(store.reads, 1);
    assert.equal(store.values.get(failedKey), JSON.stringify({ value: 1 }));

    now += 15 * 60 * 1000 + 1;
    store.values.delete(failedKey); // Redis TTL expires the old value while bypass is active.
    assert.deepEqual(await cacheAside(store, failedKey, options, async () => {
      computations += 1;
      return { value: 3 };
    }), { value: 3 });
    assert.equal(computations, 2);
    assert.equal(store.reads, 2);
    assert.equal(store.writes, 1);
  } finally {
    Date.now = originalNow;
  }
});

test("non-cacheable failures are returned but never stored", async () => {
  const store = new MemoryCache();
  let computations = 0;
  const options = { name: "cache-test-non-cacheable", ttlSeconds: 30, cacheable: (value: { ok: boolean }) => value.ok };
  for (let index = 0; index < 2; index += 1) {
    const result = await cacheAside(store, "source-unavailable", options, async () => {
      computations += 1;
      return { ok: false };
    });
    assert.deepEqual(result, { ok: false });
  }
  assert.equal(computations, 2);
  assert.equal(store.values.has("source-unavailable"), false);
});

test("a repeated public read workload coalesces source reads and reports hit ratio", async () => {
  const store = new MemoryCache();
  let uncachedSourceCalls = 0;
  for (let index = 0; index < 1_000; index += 1) uncachedSourceCalls += 1;

  let cachedSourceCalls = 0;
  const options = { name: "cache-test-workload", ttlSeconds: 600, validate: isRecord };
  for (let index = 0; index < 1_000; index += 1) {
    await cacheAside(store, "public-catalog-workload", options, async () => {
      cachedSourceCalls += 1;
      return { value: 42 };
    });
  }

  const metric = cacheMetricsSnapshot()["cache-test-workload"];
  assert.equal(uncachedSourceCalls, 1_000);
  assert.equal(cachedSourceCalls, 1);
  assert.equal(metric?.hits, 999);
  assert.equal(metric?.misses, 1);
  assert.equal(store.reads + store.writes, 1_001);
});

test("TTL jitter stays within the configured bound and samples once", () => {
  let calls = 0;
  assert.equal(cacheTtlSeconds(100, 0.1, () => { calls += 1; return 0; }), 90);
  assert.equal(calls, 1);
  assert.equal(cacheTtlSeconds(100, 0.1, () => 0.999999), 110);
  assert.equal(cacheTtlSeconds(1, 0.1, () => 0), 1);
  assert.equal(cacheTtlSeconds(0, 0.1, () => 0), 1);
  assert.equal(cacheTtlSeconds(100, Number.NaN, () => 0), 90);
  assert.equal(cacheTtlSeconds(100, -1, () => 0), 100);
  assert.equal(cacheTtlSeconds(100, 1, () => 0), 50);
  assert.equal(cacheTtlSeconds(100, 0.1, () => Number.NaN), 100);
});

test("explicit cache bypass reports bounded metrics and a safe observation", () => {
  const name = "cache-test-flight-bound";
  const observations: unknown[] = [];
  cacheBypass(name, (observation) => observations.push(observation));

  assert.ok((cacheMetricsSnapshot()[name]?.bypasses ?? 0) >= 1);
  assert.deepEqual(observations, [{ cache: name, operation: "flight", outcome: "bypass" }]);
});
