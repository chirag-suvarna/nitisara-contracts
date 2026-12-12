import type { CacheObservation } from "../upstash/cache-core";

type CacheMetricSink = {
  count(name: string, value: number, options: { attributes: Record<string, string> }): void;
  distribution(
    name: string,
    value: number,
    options: { unit: "millisecond"; attributes: Record<string, string> },
  ): void;
};

type MetricEnvelope = {
  name: string;
  attributes?: Record<string, unknown>;
};

const CACHE_NAMES = new Set(["public-product-content"]);
const OPERATIONS = new Set(["get", "set", "delete", "flight", "compute"]);
const OUTCOMES = new Set([
  "hit", "miss", "error", "write", "oversized", "serialization_error", "coalesced", "bypass", "invalidated",
  "complete", "unavailable",
]);

export function createCacheMetricObserver(sink: CacheMetricSink): (event: CacheObservation) => void {
  return (event) => {
    if (!CACHE_NAMES.has(event.cache) || !OPERATIONS.has(event.operation) || !OUTCOMES.has(event.outcome)) return;
    const attributes = { cache: event.cache, operation: event.operation, outcome: event.outcome };
    sink.count("nitisara.cache.events", 1, { attributes });
    if (event.durationMs !== undefined && Number.isFinite(event.durationMs) && event.durationMs >= 0) {
      sink.distribution("nitisara.cache.duration", event.durationMs, { unit: "millisecond", attributes });
    }
  };
}

export function sanitizeCacheMetric<T extends MetricEnvelope>(metric: T): T | null {
  if (metric.name !== "nitisara.cache.events" && metric.name !== "nitisara.cache.duration") return metric;
  const attributes = metric.attributes ?? {};
  const cache = attributes.cache;
  const operation = attributes.operation;
  const outcome = attributes.outcome;
  if (
    typeof cache !== "string" || !CACHE_NAMES.has(cache)
    || typeof operation !== "string" || !OPERATIONS.has(operation)
    || typeof outcome !== "string" || !OUTCOMES.has(outcome)
  ) return null;

  // Sentry adds active-scope attributes to metrics. Whitelist the cache's bounded labels so
  // user identity and any accidental key or payload attributes cannot leave this process.
  return { ...metric, attributes: { cache, operation, outcome } } as T;
}
