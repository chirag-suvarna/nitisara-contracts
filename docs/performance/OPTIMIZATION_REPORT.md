# Optimization report

## Current hosted performance qualification

Production observations are now available for the Vercel deployment but do not establish healthy application behavior: three homepage samples had TTFB of about 10.55–11.51 seconds; catalogue, pricing, and FAQ returned temporary-unavailability content at about 6.7–7.0 seconds. Vercel runtime/request telemetry queries are blocked by the current plan's observability requirement, so CPU, memory, error rate, database latency, and worker saturation are not measured. These are production observations, not estimates. The local PDF measurements below remain local only. See [the consolidated deployment report](../operations/FINAL_PRODUCTION_DEPLOYMENT.md).

## Changes with direct evidence

| Change | Expected effect | Evidence available |
| --- | --- | --- |
| Cursor pagination for contracts, templates, advisor queue, admin users, and payment history | Avoid loading a bounded prefix as though it were the full dataset; avoid large skip/offset queries | Cursor/scope/insertion unit cases and protected desktop/phone Playwright scenarios passed in the local final check |
| Contract list summary DTO and scoped detail read | Avoid fetching complete contract/review bodies before a row is opened | 12-row fixture: 21,656 BSON bytes full vs 3,572 summary bytes (−83.5%); owner/advisor detail reads remain scoped |
| Admin overview projected cursor and contract-count pipeline | Remove the 2,000-profile truncation and avoid fetching contract documents for counts | Synthetic 30,000-contract explain: 0 docs examined, 30,000 keys, 2,500 owner groups; profiles stream in 200-row batches |
| Mongo query deadlines and local index verification | Bound API/overview query execution and verify current declared index shapes | Routine `maxTimeMS` 5 s; overview 10 s; 19 indexes/options checked in disposable DB; production pool and query latency unavailable |
| Exact Mongo schema-version gate and explicit provisioning | Avoid request-time collection/validator/index work and fail closed on unprovisioned stores | Schema v2 tested on disposable replica set and legacy-shaped profile; Int32/Long BSON versions decode correctly; no production migration |
| Public-only Redis cache-aside | Reduce repeat Mongo reads for active catalogue/pricing without caching authority | In-memory 1,000-read scenario: one source read, 999 hits; not an Upstash/production measurement |
| Reused validated GraphQL AST and bounds | Avoid duplicate parse/validation and bound query traversal work | GraphQL unit/edge tests; no production load comparison |
| Production-secure Supabase cookie option and global browser headers | Reduce cookie interception and common browser content/framing risks | Pure unit tests and local build; no hosted browser-header probe |
| Durable webhook event claims | Suppress duplicate work and permit retry after failed/expired lease | Fake-Db provider/signature tests plus disposable local replica-set exercise: 32 concurrent duplicate claims yielded one winner; expired lease was reclaimed and stale lease fencing rejected completion; failed event retried with attempt count 3; distinct providers retained separate event identity |
| Bounded PDF glyph metrics | Avoid repeated WinAnsi width lookups and temporary glyph-width arrays without changing document output | Warm 48-section fixture remained 307,710 bytes; one local timing 147.86 ms before / 92.59 ms after; max RSS unchanged and heap delta noisy |
| pnpm dependency overrides | Use patched Sentry build-tool and CLI dependency versions in the active pnpm lock | Full `pnpm audit` passes with no known vulnerabilities; lock resolves `glob@14.0.7`, `minimatch@11.0.10`, and `cross-spawn@7.1.2`; local build passes after a frozen install |

## Measured post-change results

First-pass verification and current second-pass verification are separated in [the performance baseline](PERFORMANCE_BASELINE.md). The latest local production build emitted 2,079,297 client-JavaScript bytes across 40 files; the largest file was 481,808 bytes, leaving 17,855 bytes under the 2 MiB total limit. This is 228 bytes below the prior final build; the working-tree comparison does not isolate a single change or prove runtime speedup. These results do not demonstrate production latency or cost changes.

The current client JavaScript budget is strict: 2 MiB total and 750 KiB per file. Initial local build headroom was about 10.8 KiB, so further client dependency additions require bundle evidence.

## Third-pass hardening evidence

| Change / check | Evidence | Limit |
| --- | --- | --- |
| Mongo v1-to-v2 historical profile compatibility | Disposable MongoDB 8 replica set: missing/null/malformed-short/ISO-string values preserved; wrong BSON type and over-40-character values stopped before v2; repair/retry and repeated run passed | No hosted records inspected; preflight may scan all profiles and has a 30-second deadline |
| Schema restart and concurrency | Interrupted after v1, repaired fixture, resumed; re-run returned `current`; two concurrent runs produced one row per version; all 14 collection validators passed `validate` | Local disposable replica only |
| Admin overview scale | 100,000 projected profiles streamed in 1,101 ms; one million contract counts grouped into 20,000 owners in 413 ms; overview facet took 7,964 ms of 10,000 ms on one million distinct template IDs | Synthetic local data; facet has little margin; million-row aggregate explain was not captured |
| Owner cursor query plan | 25 returned, 0 docs examined, 25 index keys examined, `LIMIT` winning stage | One synthetic Mongo plan, not hosted query behavior |
| Public cache hit workload | Direct control: 1,000 source reads. Cache-aside: 1 source read, 999 hits, 1,001 simulated Redis commands; stale local value bypassed after failed invalidation | In-memory store only; no Upstash-compatible disposable service available |
| PDF memory | 48-section PDF 307,722 bytes; latest p50/p95 29.22/46.48 ms; 10/25/50/100 large-document bursts took 249.95/815.66/1,499.24/2,966.03 ms on one Node event loop; peak RSS 180.1 MiB | Local synthetic, one observation per burst level, no R2; the synchronous renderer blocks the event loop under bursts |
| Sentry cache metrics | Cache events and durations emit through Sentry metrics with fixed labels; sanitizer strips scope attributes | Build/type/test evidence only; hosted metric delivery unverified |

The 30,000-contract group-before-sort and sort-before-group measurements remain the only like-for-like Mongo plan comparison: the old shape examined 30,000 documents in 21 ms; the new shape examined 0 documents and 30,000 keys in 18 ms. The current million-contract workload has no matching before measurement, so no change percentage is claimed. The third-pass PDF profile uses a different 48-section document than the prior glyph-cache comparison and is not mixed with that before/after result. No production or hosted performance values are available.

## Follow-up benchmark plan

After an approved sandbox environment is available, run a credentialed but non-production benchmark with realistic read/write mixes and concurrency 1, 10, 25, 50, and 100. Capture p50/p95/p99, throughput, error rate, heap/RSS, event-loop delay, Mongo command count and examined/returned counts, pool wait, Redis commands/latency, R2 duration, and PDF generation memory. Keep load traffic inside the approved sandbox; current repository stress tests intentionally call only local helpers.

## Final focused pass

### Node 22 PDF worker profile

The source worker imports explicit `.ts` specifiers so Node 22 worker threads can resolve the source-mode entry. A synthetic 48-section PDF was profiled locally with Node 22.18.0. Each offered request completed; there were no failures, capacity rejections, or worker restarts. Pool concurrency remains two workers per runtime.

| Offered concurrency | Success / rejected | p50 / p95 / p99 latency | RSS peak | Event-loop p99 | CPU user / system | Peak queue |
| ---: | --- | --- | ---: | ---: | ---: | ---: |
| 1 | 1 / 0 | 51.36 / 51.36 / 51.36 ms | 300,072,960 B | 10.63 ms | 81.36 / 13.38 ms | 1 |
| 2 | 2 / 0 | 49.28 / 55.55 / 55.55 ms | 315,834,368 B | 10.94 ms | 171.42 / 32.46 ms | 1 |
| 5 | 5 / 0 | 91.43 / 135.94 / 135.94 ms | 349,929,472 B | 11.91 ms | 395.64 / 50.19 ms | 3 |
| 10 | 10 / 0 | 131.13 / 232.93 / 232.93 ms | 349,962,240 B | 10.88 ms | 758.41 / 76.06 ms | 8 |
| 25 | 25 / 0 | 306.63 / 540.87 / 576.89 ms | 422,592,512 B | 10.89 ms | 1,970.06 / 119.30 ms | 23 |

These are local process measurements, not Vercel function metrics. They do not establish platform memory fit, warm/cold worker lifetime, host autoscaling, or aggregate capacity across instances. The direct source-mode worker now uses a `.mts` entry with `--experimental-default-type=module` for imported TypeScript modules, avoiding Node 22 package-type detection warnings without changing package module mode. Worker parity/cancellation tests and the production build pass on Node 22. Hosted worker lifecycle and aggregate capacity remain unverified.

### PDF event-loop isolation

Archived contract PDFs, generated-PDF fallbacks, and eligible local SLA previews now use a two-worker Node pool with a 48-job per-runtime queue. The shared renderer and legal wording are unchanged. Saturation is bounded: the 100-request production-bundle fixture admitted 50 and returned retryable `503` for 50. Across the same local 48-section fixture, worker event-loop p99 stayed at 10.83–14.52 ms for offered loads 10–100; the synchronous renderer reached 360.71–3,397.39 ms. At concurrency 50, worker completion p99 was 1,255.95 ms versus 1,703.58 ms synchronous. At concurrency 100, successful worker p99 was 1,073.43 ms for the 50 admitted jobs, while 50 were rejected. Peak sampled process RSS reached 669 MiB at 50 and 673 MiB at 100 in the local Next server. At concurrency 1, worker latency was higher (49.84 ms versus 37.48 ms). These results show main-loop isolation and bounded admission, not hosted capacity or production improvement; worker memory and queue size require authorized Vercel staging verification.

The compiled worker chunk passed a local `next start` smoke request. Regression tests compare exact PDF bytes with the synchronous renderer and cover unsupported glyphs, queue limits, active/queued cancellation, and worker restart. API response text is tested separately. The full benchmark table and measurement methodology are in [the performance baseline](PERFORMANCE_BASELINE.md).

### Admin overview and external service qualification

No aggregation or index change was accepted. In local MongoDB 8, `$topN` improved the 256-template distribution but increased the one-million-distinct-template p50 from 9.56 seconds to 12.35 seconds, beyond the existing 10-second bound. Both plans scanned one million documents and zero index keys. The current pipeline's 7.964-second single run still has insufficient demonstrated margin for production qualification; capture staging `executionStats` and representative cardinality before changing the pipeline or considering maintained counters.

The configured Upstash endpoint returned PONG. A unique namespaced test key passed SET/GET/TTL/delete; observed local-runner round trips were 325.43 ms, 319.42 ms, and 319.52 ms, with a 59-second TTL. This does not measure application cache hits, stampede behavior, or Vercel-to-Redis latency. R2 had public `r2.dev` access disabled; one synthetic object passed upload, HEAD, streamed read, signed URL expiry, deletion, and absence verification. These provider calls are not application telemetry. Cloudflare-to-Vercel ingress, hosted billing events, Sentry artifacts, and deployed worker metrics remain unverified. Atlas backup and schema migration plus legal sign-off still block production release. Current measured provider and app results are in [the final deployment report](../operations/FINAL_DEPLOYMENT_REPORT.md).

## Public route latency remediation and qualification status

The only hosted route measurements currently available are the historical Production observations in `FINAL_PRODUCTION_DEPLOYMENT.md`. No engineering Preview was deployed during this task because the connected Vercel team is Hobby and the Preview environment has no isolated variables. Therefore there is no valid hosted after-measurement. No local route timing is substituted for hosted evidence.

| Route | Rendering/data path in engineering source | Prior Production observation | Current local Playwright fixture | Post-change Preview / Production observation |
| --- | --- | --- | --- | --- |
| `/` | Dynamic server page. It resolves the Supabase session first; anonymous or unavailable sessions use the public Redis cache-aside catalogue, while authenticated sessions use the direct billing catalog and live store checks. | HTTP 200; TTFB 10.55–11.51 s, total 11.3–12.0 s across three samples. This was the prior deployed commit, not the current engineering source. | Landing/auth/section/carousel and local intake scenarios passed. No response status, TTFB, total duration, or provider timing was recorded. | NOT MEASURED. The source-path change has local branch-selection coverage; no Preview deploy was permitted. |
| `/contracts` | Dynamic server-rendered catalogue; shared React request memo, validated Redis cache-aside, MongoDB source on a miss or cache outage. | HTTP 200 with explicit temporary-unavailability content; TTFB about 6.7–7.0 s in the sampled group. | Public discovery rendering and crawl-directive scenarios passed with provider variables blank. No Mongo/Redis status or timing was measured. | NOT MEASURED. |
| `/pricing` | Dynamic server-rendered plans using the shared public product content loader. | HTTP 200 with explicit temporary-unavailability content; TTFB about 6.7–7.0 s in the sampled group. | Pricing CTA/plan-flow and discovery-route scenarios passed locally. No backend availability or timing was measured. | NOT MEASURED. |
| `/faq` | Dynamic server-rendered content; risk-review availability comes from the shared public product loader. | HTTP 200 with explicit temporary-unavailability content; TTFB about 6.7–7.0 s in the sampled group. | Public discovery rendering passed in the local route suite; no status/timing sample was retained. | NOT MEASURED. |
| `/how-it-works` | Dynamic server-rendered product showcase using the shared public product loader. | HTTP 200 and no generic unavailable marker in the sampled body; a route-specific timing was not retained. | Product preview and responsive route assertions passed locally; no backend or timing measurement. | NOT MEASURED. |
| `/contracts/category/[slug]`, `/contracts/[id]` | Dynamic server-rendered pages; metadata and page share the React-memoized loader during one request, then use the Redis/Mongo source path. | NOT TESTED. | Independent public-route and template-query scenarios passed locally; provider values were blank, so this is not catalogue-data qualification. | NOT MEASURED. |
| `/sitemap.xml` | Dynamic metadata route using the shared public product loader to enumerate current categories/templates. | HTTP 200; no duration was retained. | Crawl-directive scenario passed locally; no response timing or current Mongo catalogue measured. | NOT MEASURED. |
| `/robots.txt` | Static metadata response; no provider or database dependency. | HTTP 200; no duration was retained. | Crawl-directive scenario passed locally; no response timing was recorded. | NOT MEASURED. |
| Products/store routes | No separate `/products` or `/store` page exists; public catalogue entry points are `/` and `/contracts`. | NOT APPLICABLE as a separate route. | Covered through the home/catalogue fixture routes. | NOT APPLICABLE. |

The engineering source has no static-generation/revalidation path for these discovery pages: `src/app/layout.tsx` is `force-dynamic`; sitemap is also `force-dynamic`; public data is cached explicitly in Redis with its existing environment/slug namespace, 10-minute jittered TTL, 128 KiB bound, source coalescing, and release/plan invalidation. `robots.txt` is independent of product data. Cache read/write errors fall back to MongoDB. Store failures are surfaced as explicit unavailability and are not cached as valid catalogue content.

The previous Production body and timing establish degraded responses, but not the dependency root cause. Engineering code makes active-release/schema availability a prerequisite for public product content; the previously inspected configured database candidate lacked schema v2, but the Vercel environment target was not independently proven to be that same database. The Hobby observability API returned HTTP 402, so historical MongoDB, Redis, auth-provider, and server-render durations cannot be separated.

The source now emits fixed-label Sentry cache events for Redis operations and public-source computation duration/outcome. Only the bounded cache name, operation, and outcome labels leave the process; cache keys, users, sessions, and payloads are excluded. These metrics have local unit coverage but were not ingested by a hosted Sentry project in this task. Playwright passed local route rendering scenarios but did not record route HTTP status or latency, and the provider variables were blank. There is no local or hosted after-change route benchmark. Use the cache metrics in an eligible isolated Preview before attributing latency or accepting a performance improvement. Capture route status, TTFB, total duration, cache results, Mongo query timings, and request spans there with cold and warm samples.
