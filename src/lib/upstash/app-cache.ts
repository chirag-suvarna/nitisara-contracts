import "server-only";

import * as Sentry from "@sentry/nextjs";
import type { Redis } from "@upstash/redis";

import { projectSlug } from "@/lib/config/slug";

import { cacheAside, cacheBypass, invalidateCache, type CacheObservation, type CacheStore } from "./cache-core";
import { cacheEnvironment, publicProductContentCacheKey } from "./cache-keys";
import { getRedis } from "./redis";
import { createCacheMetricObserver } from "../perf/cache-telemetry";

const PUBLIC_PRODUCT_CACHE = "public-product-content";
const observeCache = createCacheMetricObserver(Sentry.metrics);

function observePublicCache(event: CacheObservation): void {
  observeCache(event);
}

function currentPublicProductKey(): string | null {
  const slug = projectSlug(process.env.PROJECT_SLUG);
  return slug
    ? publicProductContentCacheKey(slug, cacheEnvironment(process.env.VERCEL_ENV, process.env.NODE_ENV))
    : null;
}

function asCacheStore(redis: Redis): CacheStore {
  return {
    get: (key) => redis.get<unknown>(key),
    set: (key, value, options) => redis.set(key, value, options),
    del: (key) => redis.del(key),
  };
}

export async function cachedPublicProductContent<T>(
  compute: () => Promise<T>,
  validate: (value: unknown) => value is T,
): Promise<T> {
  const redis = getRedis();
  const key = currentPublicProductKey();
  if (!redis || !key) {
    cacheBypass(PUBLIC_PRODUCT_CACHE, observePublicCache);
    return compute();
  }
  return cacheAside(asCacheStore(redis), key, {
    name: PUBLIC_PRODUCT_CACHE,
    ttlSeconds: 600,
    maxPayloadBytes: 128 * 1024,
    jitterRatio: 0.1,
    validate,
    computeAvailable: (value) => validate(value) && (value as { ok?: unknown }).ok === true,
    observe: observePublicCache,
    cacheable: (value) => validate(value) && (value as { ok?: unknown }).ok === true,
  }, compute);
}

export async function invalidatePublicProductContentCache(): Promise<boolean> {
  const redis = getRedis();
  const key = currentPublicProductKey();
  if (!redis || !key) return false;
  return invalidateCache(asCacheStore(redis), key, PUBLIC_PRODUCT_CACHE, observePublicCache);
}
