import assert from "node:assert/strict";
import test from "node:test";

import { cacheAside, cacheBypass, cacheMetricsSnapshot, invalidateCache, type CacheStore } from "../../src/lib/upstash/cache-core";

test("cache metrics aggregate excess names in a bounded other bucket", () => {
  for (let index = 0; index < 32; index += 1) cacheBypass(`bounded-metric-${index}`);

  const snapshot = cacheMetricsSnapshot();
  assert.equal(Object.keys(snapshot).length, 17);
  assert.equal(snapshot["bounded-metric-15"]?.bypasses, 1);
  assert.equal(snapshot["bounded-metric-16"], undefined);
  assert.equal(snapshot.other?.bypasses, 16);
});

test("failed cache invalidation keys stay bounded and evicted keys resume normal reads", async () => {
  let reads = 0;
  const store: CacheStore = {
    async get() {
      reads += 1;
      return null;
    },
    async set() {
      return "OK";
    },
    async del() {
      throw new Error("cache unavailable");
    },
  };
  const keys = Array.from({ length: 129 }, (_, index) => `failed-invalidation-${index}`);
  for (const key of keys) assert.equal(await invalidateCache(store, key, "bounded-invalidation"), false);

  const result = await cacheAside(store, keys[0]!, {
    name: "bounded-invalidation-read",
    ttlSeconds: 30,
  }, async () => ({ value: "source" }));
  assert.deepEqual(result, { value: "source" });
  assert.equal(reads, 1);
});
