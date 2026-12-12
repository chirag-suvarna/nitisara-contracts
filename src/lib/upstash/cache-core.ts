export type CacheStore = {
  get(key: string): Promise<unknown>;
  set(key: string, value: string, options: { ex: number }): Promise<unknown>;
  del(key: string): Promise<unknown>;
};

export type CacheMetric = {
  hits: number;
  misses: number;
  coalesced: number;
  errors: number;
  writes: number;
  oversized: number;
  serializationErrors: number;
  bypasses: number;
  invalidations: number;
  readMs: number;
  writeMs: number;
};

export type CacheObservation = {
  cache: string;
  operation: "get" | "set" | "delete" | "flight" | "compute";
  outcome: "hit" | "miss" | "error" | "write" | "oversized" | "serialization_error" | "coalesced" | "bypass" | "invalidated" | "complete" | "unavailable";
  durationMs?: number;
};

export type CacheOptions<T> = {
  name: string;
  ttlSeconds: number;
  maxPayloadBytes?: number;
  jitterRatio?: number;
  random?: () => number;
  validate?: (value: unknown) => value is T;
  cacheable?: (value: T) => boolean;
  computeAvailable?: (value: T) => boolean;
  observe?: (observation: CacheObservation) => void;
};

const DEFAULT_MAX_PAYLOAD_BYTES = 128 * 1024;
const MAX_METRIC_NAMES = 17;
const MAX_IN_FLIGHT = 128;
const MAX_FAILED_INVALIDATIONS = 128;
const FAILED_INVALIDATION_BYPASS_MS = 15 * 60 * 1000;

const metrics = new Map<string, CacheMetric>();
type CacheFlight = { promise: Promise<unknown>; invalidated: boolean; writePromise?: Promise<unknown> };
const inFlight = new Map<string, CacheFlight>();
const invalidations = new Map<string, Promise<boolean>>();
const failedInvalidations = new Map<string, number>();

function metricName(name: string): string {
  return /^[a-z0-9:_-]{1,64}$/u.test(name) ? name : "invalid";
}

function emptyMetric(): CacheMetric {
  return {
    hits: 0, misses: 0, coalesced: 0, errors: 0, writes: 0,
    oversized: 0, serializationErrors: 0, bypasses: 0, invalidations: 0, readMs: 0, writeMs: 0,
  };
}

function otherMetric(): CacheMetric {
  let metric = metrics.get("other");
  if (metric) return metric;
  if (metrics.size >= MAX_METRIC_NAMES) {
    const oldest = metrics.keys().next().value;
    if (oldest !== undefined) metrics.delete(oldest);
  }
  metric = emptyMetric();
  metrics.set("other", metric);
  return metric;
}

function metricFor(name: string): CacheMetric {
  const key = metricName(name);
  let metric = metrics.get(key);
  if (metric) return metric;
  if (key === "other" || metrics.size >= MAX_METRIC_NAMES - 1) return otherMetric();
  metric = emptyMetric();
  metrics.set(key, metric);
  return metric;
}

function observe(observer: CacheOptions<unknown>["observe"], observation: CacheObservation): void {
  try {
    observer?.(observation);
  } catch {
    // Telemetry must not change cache or source-of-truth behavior.
  }
}

export function cacheMetricsSnapshot(): Readonly<Record<string, CacheMetric>> {
  return Object.fromEntries([...metrics].map(([name, metric]) => [name, { ...metric }]));
}

export function cacheBypass(name: string, observer?: CacheOptions<unknown>["observe"]): void {
  metricFor(name).bypasses += 1;
  observe(observer, { cache: metricName(name), operation: "flight", outcome: "bypass" });
}

export function cacheTtlSeconds(ttlSeconds: number, jitterRatio = 0.1, random = Math.random): number {
  const ttl = Number.isSafeInteger(ttlSeconds) ? Math.max(1, ttlSeconds) : 1;
  const ratio = Number.isFinite(jitterRatio) ? Math.min(0.5, Math.max(0, jitterRatio)) : 0.1;
  const spread = Math.floor(ttl * ratio);
  if (spread === 0) return ttl;
  const value = random();
  const sample = Number.isFinite(value) ? Math.min(0.999999999, Math.max(0, value)) : 0.5;
  return Math.max(1, ttl - spread + Math.floor(sample * (spread * 2 + 1)));
}

function decode<T>(raw: unknown, validate?: (value: unknown) => value is T): { hit: true; value: T } | { hit: false } {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw) as unknown;
    } catch {
      return { hit: false };
    }
  }
  if (value === null || value === undefined || (validate && !validate(value))) return { hit: false };
  return { hit: true, value: value as T };
}

export async function cacheAside<T>(
  store: CacheStore,
  key: string,
  options: CacheOptions<T>,
  compute: () => Promise<T>,
): Promise<T> {
  const metric = metricFor(options.name);
  const pendingInvalidation = invalidations.get(key);
  if (pendingInvalidation) {
    await pendingInvalidation;
    return cacheAside(store, key, options, compute);
  }

  const failedUntil = failedInvalidations.get(key);
  const bypassCache = failedUntil !== undefined && failedUntil > Date.now();
  if (failedUntil !== undefined && !bypassCache) failedInvalidations.delete(key);

  const existing = inFlight.get(key);
  if (existing) {
    metric.coalesced += 1;
    observe(options.observe, { cache: metricName(options.name), operation: "flight", outcome: "coalesced" });
    return existing.promise as Promise<T>;
  }
  if (inFlight.size >= MAX_IN_FLIGHT) {
    metric.bypasses += 1;
    observe(options.observe, { cache: metricName(options.name), operation: "flight", outcome: "bypass" });
    return compute();
  }

  const flight: CacheFlight = { promise: Promise.resolve(), invalidated: false };
  flight.promise = (async () => {
    if (bypassCache) {
      metric.bypasses += 1;
      observe(options.observe, { cache: metricName(options.name), operation: "flight", outcome: "bypass" });
    } else {
      const readStart = performance.now();
      try {
        const cached = decode<T>(await store.get(key), options.validate);
        const readMs = performance.now() - readStart;
        metric.readMs += readMs;
        if (cached.hit) {
          metric.hits += 1;
          observe(options.observe, { cache: metricName(options.name), operation: "get", outcome: "hit", durationMs: readMs });
          return cached.value;
        }
        metric.misses += 1;
        observe(options.observe, { cache: metricName(options.name), operation: "get", outcome: "miss", durationMs: readMs });
      } catch {
        const readMs = performance.now() - readStart;
        metric.readMs += readMs;
        metric.errors += 1;
        metric.misses += 1;
        observe(options.observe, { cache: metricName(options.name), operation: "get", outcome: "error", durationMs: readMs });
        observe(options.observe, { cache: metricName(options.name), operation: "get", outcome: "miss" });
      }
    }
    const computeStart = performance.now();
    let value: T;
    try {
      value = await compute();
    } catch (error) {
      observe(options.observe, {
        cache: metricName(options.name), operation: "compute", outcome: "error",
        durationMs: performance.now() - computeStart,
      });
      throw error;
    }
    observe(options.observe, {
      cache: metricName(options.name), operation: "compute",
      outcome: options.computeAvailable && !options.computeAvailable(value) ? "unavailable" : "complete",
      durationMs: performance.now() - computeStart,
    });
    if (bypassCache) return value;
    if (options.cacheable && !options.cacheable(value)) return value;
    let encoded: string | undefined;
    try {
      encoded = JSON.stringify(value);
    } catch {
      metric.serializationErrors += 1;
      observe(options.observe, { cache: metricName(options.name), operation: "set", outcome: "serialization_error" });
      return value;
    }
    if (encoded === undefined || Buffer.byteLength(encoded, "utf8") > (options.maxPayloadBytes ?? DEFAULT_MAX_PAYLOAD_BYTES)) {
      metric.oversized += 1;
      observe(options.observe, { cache: metricName(options.name), operation: "set", outcome: "oversized" });
      return value;
    }

    if (flight.invalidated) {
      metric.bypasses += 1;
      observe(options.observe, { cache: metricName(options.name), operation: "set", outcome: "bypass" });
      return value;
    }

    const writeStart = performance.now();
    try {
      const writePromise = store.set(key, encoded, { ex: cacheTtlSeconds(options.ttlSeconds, options.jitterRatio, options.random) });
      flight.writePromise = writePromise;
      await writePromise;
      metric.writes += 1;
      const writeMs = performance.now() - writeStart;
      observe(options.observe, { cache: metricName(options.name), operation: "set", outcome: "write", durationMs: writeMs });
    } catch {
      metric.errors += 1;
      const writeMs = performance.now() - writeStart;
      observe(options.observe, { cache: metricName(options.name), operation: "set", outcome: "error", durationMs: writeMs });
    } finally {
      metric.writeMs += performance.now() - writeStart;
    }
    return value;
  })();

  inFlight.set(key, flight);
  try {
    return await flight.promise as T;
  } finally {
    if (inFlight.get(key) === flight) inFlight.delete(key);
  }
}

export async function invalidateCache(
  store: CacheStore,
  key: string,
  name: string,
  observer?: CacheOptions<unknown>["observe"],
): Promise<boolean> {
  const metric = metricFor(name);
  const pending = invalidations.get(key);
  if (pending) return pending;

  const flight = inFlight.get(key);
  if (flight) {
    flight.invalidated = true;
    inFlight.delete(key);
  }

  const task = (async () => {
    if (flight?.writePromise) {
      try { await flight.writePromise; } catch { /* the delete below is still required */ }
    }
    const started = performance.now();
    try {
      await store.del(key);
      failedInvalidations.delete(key);
      metric.invalidations += 1;
      observe(observer, { cache: metricName(name), operation: "delete", outcome: "invalidated", durationMs: performance.now() - started });
      return true;
    } catch {
      if (failedInvalidations.size >= MAX_FAILED_INVALIDATIONS && !failedInvalidations.has(key)) {
        const oldest = failedInvalidations.keys().next().value;
        if (oldest !== undefined) failedInvalidations.delete(oldest);
      }
      failedInvalidations.delete(key);
      failedInvalidations.set(key, Date.now() + FAILED_INVALIDATION_BYPASS_MS);
      metric.errors += 1;
      observe(observer, { cache: metricName(name), operation: "delete", outcome: "error", durationMs: performance.now() - started });
      return false;
    }
  })();
  invalidations.set(key, task);
  try {
    return await task;
  } finally {
    if (invalidations.get(key) === task) invalidations.delete(key);
  }
}
