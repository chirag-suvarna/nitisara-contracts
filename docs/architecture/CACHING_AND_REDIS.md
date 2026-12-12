# Caching and Redis

## What exists

Upstash Redis is used for a sliding-window request limiter in `src/lib/upstash/ratelimit.ts` and a cache-aside layer in `src/lib/upstash/cache-core.ts` / `app-cache.ts`. The limit is 60 requests/minute. Limiter keys use the current `PROJECT_SLUG` prefix plus `:ratelimit`; the limiter is rebuilt when the slug changes and receives a fresh in-process `ephemeralCache` map. The SDK's local blocked-key map can avoid Redis calls for requests already known to be limited during the window. Analytics are disabled to avoid an extra command. Each Upstash HTTP attempt has a 3-second abort deadline and the client permits one retry after a 50 ms delay; the retry budget is bounded, but a request can spend up to roughly two attempt deadlines plus the delay.

Redis configuration is required in production for rate-limited endpoints. A missing client or command failure returns `503 rate_limit_unavailable`; development may skip the Redis limit. Application caching is limited to public active product catalogue and pricing/release content. Cache keys use `nitisara:v1:<environment>:<project-slug>:public:product-content`, with a 10-minute TTL and bounded ±10% jitter. Payloads are limited to 128 KiB. Concurrent requests for the same key share one in-process source computation; this single-flight is process-local, not a distributed lock.

## Other reuse that is not a distributed cache

- `React.cache` wraps public product content loading for a single server render/request context; it is not a persistent cross-request cache policy.
- The SLA rule engine caches compiled pack objects in process.
- PayPal's access token is retained in a module variable until shortly before expiry; it is provider-token reuse, not user/account state.
- MongoDB and R2 clients are module-level instances, reused per server process.

## Invalidation and stale-data policy

The cached object contains only validated public product release content and its public risk-review availability flag. Session validity, ownership, staff permissions, account deletion, checkout/payment/subscription state, private user data, and authorization decisions are never cached. Plan and release writes invalidate the public product-content key; contract, template, profile, promotion, and staff writes do not affect this cache. Cache reads and writes fail open to the authoritative MongoDB read; source failures still return their normal unavailable result. The cache stores only successful content results, validates decoded payloads, and bypasses oversized or malformed values. Invalidation marks any active local computation stale, waits for an in-flight Redis `SET` before issuing `DEL`, and blocks local reads until the delete resolves. If `DEL` fails, that process bypasses Redis reads and writes for the affected key for 15 minutes while coalescing source reads. This is a local fence, not a cross-instance invalidation protocol; another warm instance can serve an old public value until its Redis TTL expires (at most about 11 minutes for the current jittered TTL). The write's authoritative MongoDB result is not rolled back if cache invalidation fails.

## Metrics and decision

Cache metrics include bounded process-local counters/timers exposed by `cacheMetricsSnapshot()` and centralized Sentry count/distribution events with only fixed cache, operation, and outcome labels. The Sentry metric hook strips scope attributes for these two cache metric names so user identity, keys, and payloads are not sent. Metrics include hit, miss, coalesced, error, write, oversized, serialization error, bypass, invalidation, and get/set/delete duration. In a deterministic in-memory test simulating 1,000 repeated public-content requests, the source was read once and the cache recorded 999 hits and one miss (99.9% hit ratio); the cache path issued 1,000 simulated `GET`s and one simulated `SET` (1,001 commands total). The uncached control performed 1,000 source reads and no Redis commands. This is not a Redis or production measurement. A disposable Upstash-compatible service was unavailable; the configured remote endpoint was not contacted. Do not infer cross-instance hit ratio from the local counters. Any future cache expansion must preserve the public-only boundary and add explicit invalidation tests.
