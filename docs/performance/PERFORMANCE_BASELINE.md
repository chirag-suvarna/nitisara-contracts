# Performance baseline

## Current execution measurements

These results are from the engineering worktree. The public Production samples are still serving `main`; do not combine local and hosted values into a single latency trend. The page timings below are individual observations, not p50/p95/p99 distributions.

### Local development application

The disposable MongoDB-backed development runner started the Next app on loopback, applied schema v2 to its own RAM-backed replica set, and exercised the public pages and status APIs. The catalogue seed remained blocked by its existing release checks, so the development-only canonical fallback supplied page content. Measurements are elapsed time through the complete response body.

| Route | Status | First checked (ms) | Warm sample (ms) |
| --- | ---: | ---: | ---: |
| `/` | 200 | 1,589 | 282 |
| `/contracts` | 200 | 1,473 | 168 |
| `/contracts/service-level-agreement` | 200 | 1,863 | 338 |
| `/pricing` | 200 | 1,124 | 168 |
| `/faq` | 200 | 931 | 152 |
| `/how-it-works` | 200 | 853 | 172 |
| `/sitemap.xml` | 200 | 890 | 148 |
| `/robots.txt` | 200 | 153 | 36 |

These checks did not reproduce the reported `MaxListenersExceededWarning` or the Node module-type warning. Playwright still emits its separate Node `NO_COLOR`/`FORCE_COLOR` warning. The worker entry now uses `.mts` with `--experimental-default-type=module`; no package module-mode change was made.

### Built production server without hosted configuration

`pnpm build` passed on Node 22.18.0. The built server also started locally; provider variables and MongoDB URI were blank, so it could validate runtime boot and fail-closed handling but could not load the product release.

| Path | Status | Elapsed to body (ms) | Bytes | Result |
| --- | ---: | ---: | ---: | --- |
| `/` | 200 | 743 | 61,263 | Unavailable product content shown |
| `/contracts` | 200 | 52 | 16,819 | Unavailable product content shown |
| `/pricing` | 200 | 29 | 17,147 | Unavailable product content shown |
| `/faq` | 200 | 36 | 23,599 | Unavailable product content shown |
| `/how-it-works` | 200 | 45 | 20,720 | Unavailable product content shown |
| `/contracts/service-level-agreement` | 200 | 36 | 16,886 | Unavailable product content shown |
| `/sitemap.xml` | 500 | 161 | 0 | Failed closed; no partial sitemap |
| `/robots.txt` | 200 | 21 | 106 | Crawl rules served |
| `/api/health` | 200 | 14 | 32 | Liveness response served |
| `/api/v1` | 503 | 19 | 34 | Redis-dependent endpoint failed closed |
| `/api/graphql` | 503 | 194 | — | Provider-dependent endpoint failed closed |
| `/api/v1/billing/quote` | 503 | 17 | — | MongoDB-backed plan data unavailable |

This production-mode run confirms server startup, health, and failure boundaries. It is not a passing production-content test: the active product release and live service configuration are missing from this isolated run. The development-only SLA endpoint generated a valid 21,925-byte PDF in 568 ms in the full app smoke; the response did not persist a contract. The advisor-required input returned before PDF generation.

### Current Production route sample

These low-rate anonymous GETs were made against `https://www.nitisara.in` while it continued to serve the existing `main` deployment. Each is a single full response sample; cache state and user-region effects are not controlled.

| Path | Status | TTFB (ms) | Observation |
| --- | ---: | ---: | --- |
| `/robots.txt` | 200 | 2,399 | Vercel cache HIT |
| `/contracts` | 200 | 8,749 | Unavailable catalogue marker |
| `/contracts/service-level-agreement` | 404 | 8,773 | Main may conflate outage with not found |
| `/pricing` | 200 | 8,770 | Unavailable product marker |
| `/sitemap.xml` | 200 | 8,960 | 366-byte partial sitemap |
| `/contracts/category/business` | 404 | 9,159 | Main may conflate outage with not found |
| `/faq` | 200 | 9,175 | Unavailable product marker |
| `/how-it-works` | 200 | 9,185 | No generic unavailable marker detected |
| `/` | 200 | 14,151 | Unavailable product marker |

The engineering source's category/template outage handling and fail-closed sitemap fix have not been deployed to Production. The configured live MongoDB read-only probe failed with a generic connection/ping failure; no server-side root cause is established. No production setting was changed.

### Production client bundle

The latest local `pnpm build` emitted 2,079,297 JavaScript bytes across 40 files; the largest file was 481,808 bytes. This is 17,855 bytes below the 2 MiB aggregate budget and 286,192 bytes below the per-file limit. The earlier Chromium comparison in [`PERF.md`](../../PERF.md) measured 37.2% fewer encoded JavaScript bytes on the logged-out home first load than the baseline, while total emitted JavaScript was slightly larger due to interaction-loaded chunks. Do not claim additional savings without an analyzer after-snapshot.

## Local build/test baseline

The initial checks were run locally on the pre-existing dirty working tree before this audit's pagination, schema, webhook-ledger, cookie, and response-header changes. They are not a clean checkout comparison and are not production telemetry.

| Check | Initial result | Scope and limit |
| --- | --- | --- |
| Node and Vitest tests | 416 `node:test` cases passed; Vitest reported 4 files and 5 tests passed | Existing working tree; local process only |
| TypeScript | `pnpm typecheck` passed | Strict project configuration |
| Next production build | Passed; client JavaScript was 2,086,307 bytes against the 2,097,152-byte total budget; largest file 482,011 bytes | Local build; roughly 10.8 KiB total-budget headroom |
| Playwright | Guest/API suite reported 30 passing and protected visual suite 22 passing | Credential-free loopback app; emitted `NO_COLOR`/`FORCE_COLOR` warning |
| Go tests and vet | `go test ./...` passed for 3 packages; `go vet ./...` passed | Local Go workspaces |
| Go benchmarks | `go test -bench . -benchmem ./...` passed but emitted no benchmark cases | No numeric Go baseline exists |
| Race detector | Initial run status was not conclusively collected | Re-run `go test -race ./...` and record the result |

The repository also contains an untracked `PERF.md` with a GraphQL microbenchmark and browser resource figures. Those figures are not treated as audit evidence until their exact command and baseline source are reproducible and checked. Preserve that file as existing working-tree content.

## Build asset comparison

| Metric | Initial local baseline | First-pass build | Second-pass build | Initial-to-second-pass difference | Evidence |
| --- | ---: | ---: | ---: | ---: | --- |
| Client JavaScript total | 2,086,307 bytes | 2,081,455 bytes | 2,079,127 bytes | −7,180 bytes (−0.34%) | Repository build-size checker |
| Largest client file | 482,011 bytes | 481,808 bytes | 481,808 bytes | −203 bytes (−0.04%) | Repository build-size checker |

The initial baseline was measured on a pre-existing dirty tree and the later values follow multiple code and dependency changes. Treat this as a local output comparison only; it does not isolate the contribution of any one change or establish a runtime speedup.

## First-pass local verification

| Check | Result | Scope and limit |
| --- | --- | --- |
| `bash scripts/final-check.sh` | Passed: 435 Node unit/edge cases, 5 Vitest tests across 4 files, email refusal before network, and Go tests | Local working tree; includes stress/load helper scenarios |
| `pnpm typecheck` | Passed | Strict project TypeScript check |
| `SENTRY_AUTH_TOKEN= pnpm build` | Passed; client JavaScript 2,081,455 bytes across 40 files, largest 481,808 bytes | Local production build, Sentry upload disabled; 15,697 bytes below the 2 MiB total cap and 286,192 bytes below the per-file cap |
| `pnpm test:e2e` | Passed: 30 guest/API/prototype scenarios and 22 protected desktop/phone scenarios | Credential-free loopback; Playwright printed a harmless `NO_COLOR`/`FORCE_COLOR` warning |
| Go race and vet | `go test -race ./...` and `go vet ./...` passed in both `services/go` and `tests/go` | Local workspaces; race tests had no reported races |
| Go benchmarks | `go test -bench . -benchmem ./...` passed in both workspaces, but no benchmark cases emitted numeric results | No comparable Go throughput or allocation baseline exists |
| GitHub Actions lint | actionlint v1.7.12 passed against `.github/workflows/ci.yml` | Tool was run through `go run`; no repository dependency was added |
| `pnpm audit` | Passed: no known vulnerabilities in production or development dependencies | Registry advisory data is time-dependent; re-run during releases |
| `pnpm test:mutation` | First-pass result: 730 mutants; 574 killed, 100 survived, 15 timed out, 41 uncovered; 80.68% overall; webhook ledger 92.86% | Superseded by the second-pass result below |

## Second-pass controlled local synthetic measurements

These are local measurements against a disposable loopback MongoDB database populated with 2,501 profiles, 30,000 contracts, and 100 templates. The MongoDB request-shape run issued 200 operations per concurrency level. It did not invoke Next route handlers, Redis, R2, payment providers, or hosted services. Numbers describe one local run and are not production SLOs.

| Concurrency | Full contract page p50/p95/p99 (ms) | Compact summary page p50/p95/p99 (ms) | Mixed local Mongo request shapes p50/p95/p99 (ms) |
| ---: | ---: | ---: | ---: |
| 1 | 2.050 / 4.558 / 6.797 | 1.148 / 2.042 / 2.320 | 0.956 / 1.869 / 2.444 |
| 10 | 4.420 / 8.384 / 11.656 | 2.700 / 4.319 / 5.492 | 3.328 / 7.045 / 8.612 |
| 25 | 13.977 / 18.535 / 19.801 | 11.339 / 19.674 / 22.565 | 9.836 / 23.564 / 26.781 |
| 50 | 29.352 / 36.235 / 37.495 | 23.264 / 28.885 / 29.915 | 15.135 / 31.489 / 33.825 |
| 100 | 43.522 / 50.031 / 51.425 | 24.873 / 39.213 / 40.313 | 31.486 / 58.911 / 68.172 |

The 12-row BSON fixture encoded full contract rows at 21,656 bytes and compact summaries at 3,572 bytes, an 83.5% reduction. Synthetic `explain("executionStats")` results were: owner contracts 12 returned / 12 docs examined / 12 keys; advisor queue 26 / 26 / 26; admin users 26 / 26 / 26; templates 1 / 1 / 1. For 30,000 contracts, the prior group-before-sort pipeline was 21 ms / 30,000 documents / 0 keys / 2,500 owners; the revised covered sort-before-group pipeline was 18 ms / 0 documents / 30,000 keys / 2,500 owners. These explain timings are single-run local values.

Across the synthetic Mongo request workload, process user CPU was 1,920.4 ms, system CPU 251.1 ms, RSS delta 100.43 MiB, heap delta 42.86 MiB, and event-loop delay p99 13.951 ms. These process-wide deltas include the benchmark runtime and are not per-request peak memory. Throughput and per-concurrency CPU/RAM were not captured.

The cache fixture repeated public product-content reads 1,000 times against an in-memory cache: one source read, 999 cache hits, one miss (99.9% hit ratio). It measured neither Redis network latency nor MongoDB load and is not an Upstash result.

The PDF fixture used the same warm 48-section input before and after the glyph-metrics optimization. Output remained 307,710 bytes. One local run recorded 147.86 ms before and 92.59 ms after; heap delta was 17.64 MiB before and 14.82 MiB after. Process max RSS was unchanged at 415.05 MiB. This is noisy single-process evidence, not a peak-memory or concurrency guarantee.

The index plans, migration checks, request-shape data, cache fixture, and PDF fixture do not establish production API latency, Redis command count/latency, R2 latency, provider errors, database pool utilization, or production CPU/RAM.

## Third-pass local synthetic qualification

These measurements used a disposable local MongoDB 8 replica set on loopback and generated records. The benchmark did not call Next route handlers or any hosted provider. Mongo results are a single local run and cannot be compared directly with the earlier 30,000-contract fixture because the data volume and request mix differ.

| Workload / metric | Result | Scope |
| --- | ---: | --- |
| Insert profiles | 10,000 in 138 ms; 100,000 cumulative in 1,033 ms | Synthetic local MongoDB |
| Insert contract records | 1,000,000 in 8,282 ms | Synthetic local MongoDB |
| Stream profile overview | 100,000 projected records in 1,101 ms | Cursor batch size 200 |
| Admin per-owner contract count | 1,000,000 contracts grouped into 20,000 owners in 413 ms | Sort/group index path; one local run |
| Admin overview facets | 7,964 ms | 1,000,000 contracts and 1,000,000 distinct template IDs; 10-second `maxTimeMS` |
| Split top-template alternative | 12,047 ms | Same 1,000,000-contract fixture; slower than the facet shape |
| Owner page `explain("executionStats")` | 25 returned, 0 documents examined, 25 index keys examined; winning stage `LIMIT` | Index-covered synthetic page |
| Connection pool | High-water 5 of configured 5 | Local benchmark client with `maxPoolSize: 5` |
| Mongo command duration | p95 12 ms | Commands in the mixed synthetic benchmark, not route latency |
| API-shaped local request mix, concurrency 1 | p50/p95/p99 0.50 / 0.99 / 1.09 ms; 1,788 req/s; 0% errors | 200 indexed cursor reads |
| API-shaped local request mix, concurrency 10 | 2.76 / 4.76 / 7.34 ms; 3,183 req/s; 0% errors | Same local request shape |
| API-shaped local request mix, concurrency 25 | 7.46 / 9.82 / 10.84 ms; 3,083 req/s; 0% errors | Same local request shape |
| API-shaped local request mix, concurrency 50 | 12.53 / 15.61 / 17.09 ms; 3,579 req/s; 0% errors | Same local request shape |
| API-shaped local request mix, concurrency 100 | 24.05 / 27.41 / 27.66 ms; 3,994 req/s; 0% errors | Same local request shape |
| Process memory high-water | RSS 218.60 MiB; heap used 91.83 MiB; external 39.17 MiB; array buffers 35.97 MiB | Includes benchmark runtime and Mongo driver; sampled peak RSS was 216.25 MiB |
| Process CPU and event loop | User 7,080 ms; system 487 ms; event-loop p99 16.28 ms | Whole 1m-record benchmark, not per request |

The profile cursor plan returned its page by index. The earlier 30,000-contract aggregate comparison remains the closest same-fixture before/after evidence: group-before-sort examined 30,000 documents in 21 ms; sort-before-group examined 0 documents and 30,000 keys in 18 ms. No current 1,000,000-record aggregate `explain()` was captured, so documents/keys examined for the million-record count pipeline are not reported here. The million-record overview facet took 79.6% of its configured deadline; this remains a scale-up risk pending representative data.

### PDF memory and CPU profile

The local Node process generated PDFs from deterministic in-memory documents. It was not an R2 upload/download test. In the latest run, sizes and p50/p95/p99 generation times were: small 4,895 bytes, 0.52/0.92/0.93 ms over 30 samples; 48 sections at 4,000 characters each 307,722 bytes, 29.22/46.48/46.48 ms over 12 samples; and 48 Unicode-heavy Latin/WinAnsi sections 352,921 bytes, 20.60/25.75/25.75 ms over 12 samples. Unsupported Devanagari/emoji input was rejected by the renderer.

The latest large-document burst profile queued 10, 25, 50, and 100 requests through one Node event loop; the synchronous renderer serialized the CPU work. Elapsed times were 249.95 ms, 815.66 ms, 1,499.24 ms, and 2,966.03 ms respectively. The 100-request run produced a 2,967.47 ms event-loop p99. This confirms that a large synchronous PDF burst can stall unrelated work on that event loop. Across the profiling process, start RSS was 86.6 MiB, sampled peak RSS 180.1 MiB, peak heap used 65.2 MiB, peak external memory 6.4 MiB, and peak array buffers 3.8 MiB; `ru_maxrss` also reported 180.1 MiB. Each burst level had one sample, so the elapsed values are not burst latency percentiles. Results include warm-up, repeated generation, and held output buffers; they are local synthetic values, not endpoint capacity or a memory guarantee. No streaming renderer was introduced because replacing the document writer would change a correctness-sensitive path without a comparable integrated benchmark.

### Cache source-read comparison

The deterministic 1,000-read fixture compared a direct source-read control with public cache-aside: 1,000 source reads and zero cache commands versus one source read, 999 hits, one miss, and 1,001 simulated Redis commands (1,000 `GET`, one `SET`). Cache-hit ratio was 99.9%. No Redis server was available; no configured Upstash endpoint was called, so Redis network latency, server command accounting, and hosted hit ratio remain unavailable.

## Final-focused PDF and admin qualification

### PDF worker production-bundle profile (local only)

The original third-pass direct-renderer run used a 307,722-byte 48-section PDF and measured one 100-request synchronous burst at 2,966 ms total, 2,967 ms event-loop p99, and sampled peak RSS 180.1 MiB. For this pass, a temporary local route inside a production `next build` / `next start` bundle compared the synchronous renderer with the compiled worker pool using the same fixed 48-section model. The server process was restarted for each offered concurrency. The route used the same-origin local proxy, fixed test data, no authentication/provider/database/R2 calls, and was removed before the final build. Worker count/queue were the source defaults: 2 active and 48 queued. Request latency percentiles include only successfully rendered documents; error percentage includes immediate admission rejections.

| Offered concurrency | Mode | Completed / rejected | p50 / p95 / p99 completion latency (ms) | Completed req/s | Event-loop p99 (ms) | CPU user / system (ms) | Sampled peak RSS / process maxRSS (MiB) | Peak heap / external / array buffers (MiB) | Max observed single-worker heap (MiB) |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | Synchronous | 1 / 0 | 37.48 / 37.48 / 37.48 | 17.58 | 48.04 | 112 / 9 | 333 / 514 | 102 / 49 / 19.6 | — |
| 1 | Worker pool | 1 / 0 | 49.84 / 49.84 / 49.84 | 14.14 | 10.60 | 116 / 3 | 414 / 514 | 98 / 49 / 19.3 | 24 |
| 10 | Synchronous | 10 / 0 | 165.72 / 350.31 / 350.31 | 26.99 | 360.71 | 691 / 94 | 421 / 514 | 200 / 49.7 / 20.4 | — |
| 10 | Worker pool | 10 / 0 | 166.33 / 238.20 / 238.20 | 38.68 | 12.19 | 725 / 84 | 496 / 514 | 102 / 52.2 / 19.3 | 43 |
| 25 | Synchronous | 25 / 0 | 440.10 / 799.42 / 827.95 | 29.24 | 839.39 | 1,798 / 137 | 488 / 604 | 185 / 50.3 / 21.0 | — |
| 25 | Worker pool | 25 / 0 | 289.55 / 514.95 / 535.73 | 44.88 | 10.83 | 1,666 / 169 | 604 / 604 | 94 / 56.9 / 19.7 | 91 |
| 50 | Synchronous | 50 / 0 | 834.87 / 1,638.48 / 1,703.58 | 28.88 | 1,714.42 | 3,752 / 238 | 637 / 637 | 137 / 49.6 / 20.3 | — |
| 50 | Worker pool | 50 / 0 | 580.26 / 1,220.19 / 1,255.95 | 39.15 | 14.52 | 3,950 / 261 | 669 / 669 | 104 / 64.3 / 19.8 | 106 |
| 100 | Synchronous | 100 / 0 | 1,752.65 / 3,203.68 / 3,348.36 | 29.36 | 3,397.39 | 7,257 / 288 | 648 / 648 | 330 / 51.4 / 22.2 | — |
| 100 | Worker pool | 50 / 50 | 520.93 / 1,034.93 / 1,073.43 | 45.66 | 12.21 | 3,654 / 218 | 673 / 673 | 90 / 64.3 / 19.5 | 141 |

The process maxRSS column is Node's per-process `resourceUsage().maxRSS` high-water value; sampled RSS is a 5 ms polling high-water during the route. Worker heap is the highest worker-isolate `heapUsed` reported after one render, not the sum of all worker heaps. The exact raw local outputs are not production telemetry. In this workload the pool removed the multi-second main-loop stall and improved accepted-job tail latency at 10–50 concurrent requests, at a memory and single-request latency cost. The 100-request result deliberately rejected half the offered jobs at the queue boundary; it demonstrates bounded admission, not 100-request success capacity. Hosted function memory, route authentication overhead, R2 upload retention, and actual provider ingress remain unverified. Do not extrapolate these local values to Vercel.

The source-level repeatable profile is `pnpm exec tsx scripts/profile-pdf-worker.ts <sync|worker> <1|10|25|50|100>`. It exercises the same renderer/pool but runs under the `tsx` source loader, so its worker memory and throughput are recorded separately from the production-bundle table above. A separate local production build smoke request returned a valid PDF from Turbopack's emitted worker chunk. No hosted deployment was used.

### Admin overview query alternatives

The unchanged overview still streams projected profiles and uses the existing owner-indexed contract counts. The local MongoDB 8 comparison in `docs/architecture/MONGODB_AND_PAGINATION.md` found that `$topN` improved the 256-template distribution (five-run p50 516 ms versus 1,440 ms), but degraded one-million-distinct-template cardinality (three-run p50 12,355 ms versus 9,562 ms; p95 15,716 ms versus 10,221 ms). Both shapes examined one million documents and zero index keys. Since production cardinality and server version are unknown, and the alternative exceeded the 10-second deadline in the high-cardinality fixture, no pipeline or index change was accepted. Existing 7,964 ms single-run facet, 12,047 ms split-pipeline, 413 ms owner-count and 1,101 ms 100k-profile results remain local synthetic evidence only.

## Second-pass mutation testing

The full configured run covered 17 source files and 12 focused Node test files. It completed in 10m24s with no Stryker threshold configured. The overall Stryker score counts timeout mutants as detected; runtime/compile errors are invalid mutants and excluded from the score denominator.

| Scope | Mutants | Killed | Survived | Timed out | Uncovered | Errors | Score |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Entire configured scope | 3,508 | 1,906 | 1,293 | 16 | 292 | 1 runtime error | 54.80% |
| Mongo schema migration | 886 | 257 | 626 | 0 | 2 | 1 runtime error | 29.04% |
| BSON data migration helper | 285 | 231 | 50 | 2 | 2 | 0 | 81.75% |
| Provider webhook validation | 329 | 236 | 92 | 0 | 1 | 0 | 71.73% |
| Durable webhook event ledger | 98 | 91 | 7 | 0 | 0 | 0 | 92.86% |
| Sentry CLI helper | 109 | 30 | 37 | 14 | 28 | 0 | 40.37% |

The schema scenario verifies all 19 declared index keys/options, strict/error validator policy for all 14 collections, additive profile v1-to-v2 fields, contract ownership fields, and webhook ledger state fields. The low schema mutation score reflects many individual validator literals not asserted field-by-field. One runtime error is an invalid generated arrow-function mutant that makes `Object.fromEntries` receive `undefined`; it is not a failure in the unmutated code. The schema migration itself passed against a disposable replica set with the legacy profile fixture, but production record compatibility was not checked.

The two BSON data migration timeouts prevent parser cursor progress. Two uncovered data migration mutants are the post-loop `cursor !== end - 1` guard, which is unreachable for accepted parser states. The seven durable ledger survivors only change values in MongoDB `$unset` specifications; MongoDB ignores those values. Sentry CLI's 28 uncovered mutants are concentrated in the Windows-only `taskkill` path and stderr overflow handling; 14 process-termination mutants timed out. These classifications are limited to the inspected changes; remaining survivors in billing reversal, webhook validation, access, review, plans, R2-copy, and configuration are not presumed equivalent.

After the full run, focused tests were added for same-origin OAuth callback redirects, the seven-day activity boundary, and review state transitions. A focused Stryker run against access/review/plans (486 mutants, using `tests/unit/contracts-domain.test.ts`) then scored 51.44% overall: 250 killed, 145 survived, 91 uncovered, no timeouts/errors. `access.ts` improved to 93.06% (67/72 killed, no uncovered mutants); `review.ts` scored 70.34% (83/118 killed, 11 uncovered); `plans.ts` remained 33.78% (100/296 killed, 80 uncovered, mainly plan display and fallback branches). The full-suite score above predates those two additional test scenarios. No mutation threshold was raised.

## Full Stryker mutation qualification

The full configured run covered 19 source files and 14 focused Node test files, with 3,856 mutants, and completed in 15m12s. This run preceded the final focused additions to recent-login and plan scenarios below. Stryker's score counts timeouts as detected, counts uncovered mutants as undetected, and excludes generated compile/runtime errors. No break threshold is configured.

| Module | Mutants | Killed | Timed out | Survived | Uncovered | Errors | Score |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Entire configured scope | 3,856 | 3,089 | 24 | 628 | 114 | 1 runtime error | 80.75% |
| Authentication recency | 58 | 44 | 0 | 13 | 1 | 0 | 75.86% |
| Stripe checkout session | 223 | 171 | 0 | 47 | 5 | 0 | 76.68% |
| R2 key-copy helper | 49 | 42 | 0 | 6 | 1 | 0 | 85.71% |
| Admin list policy | 23 | 19 | 0 | 3 | 1 | 0 | 82.61% |
| Plan display and quota rules | 296 | 100 | 0 | 116 | 80 | 0 | 33.78% |
| Contract review transitions | 118 | 83 | 0 | 24 | 11 | 0 | 70.34% |
| Staff access | 119 | 74 | 0 | 43 | 2 | 0 | 62.18% |
| Mongo BSON migration | 287 | 238 | 2 | 45 | 2 | 0 | 83.62% |
| Redis cache core | 254 | 136 | 5 | 102 | 11 | 0 | 55.51% |
| Sentry CLI process handling | 109 | 53 | 17 | 39 | 0 | 0 | 64.22% |
| Billing reversal | 632 | 532 | 0 | 100 | 0 | 0 | 84.18% |
| Provider webhook validation | 329 | 294 | 0 | 35 | 0 | 0 | 89.36% |
| Infrastructure names | 157 | 154 | 0 | 3 | 0 | 0 | 98.09% |
| Sentry configuration checks | 51 | 49 | 0 | 2 | 0 | 0 | 96.08% |
| Contract ownership | 72 | 67 | 0 | 5 | 0 | 0 | 93.06% |
| Mongo pool options | 3 | 3 | 0 | 0 | 0 | 0 | 100.00% |
| Mongo schema and validators | 975 | 936 | 0 | 38 | 0 | 1 runtime error | 96.10% |
| Durable webhook ledger | 98 | 91 | 0 | 7 | 0 | 0 | 92.86% |
| Redis timeout options | 3 | 3 | 0 | 0 | 0 | 0 | 100.00% |

The schema test now fingerprints the effective validators for all 14 collections and separately asserts required fields, ownership, enums, nested bounds, validation mode/action, and all 19 declared indexes. The one schema runtime error is a generated arrow-function mutant that makes `Object.fromEntries` receive `undefined`; it does not represent an executable source change. The 38 survivors are in BSON conversion and migration retry/error branches, not unasserted validator literals.

The two migration timeouts mutate BSON parser cursor progress at lines 94/96 and cause the mutated scanner to loop on malformed input; raw malformed/unsupported BSON tests pass against the unmutated parser. Two no-coverage mutants change the post-loop cursor consistency guard at lines 157/158. The loop bound plus `bsonBounds` means accepted states end exactly at `end - 1`; malformed states throw before that guard, so this branch is unreachable for current inputs.

The billing reversal suite now asserts successful full reversal and lost-dispute outputs, malformed nested provider payloads, strict provider IDs, exact amounts/currencies, terminal statuses, and PayPal certificate/link URL boundaries. Its 100 surviving mutants still include provider branch and defensive-field variants; local coverage is not a substitute for the blocked provider sandbox matrix. Webhook verification has 35 surviving mutants but no uncovered or timed-out cases; provider-specific delivery and replay still require sandbox verification.

The cache suite covers single-flight, invalidation fencing/waiting/coalescing, failed-delete stale bypass, byte ceiling equality, TTL jitter, bounded active flights, and observer failures. The 5 cache timeouts alter pending invalidation completion/cleanup; 11 no-coverage mutants are in the bounded failure-suppression eviction and metric-cap fallback branches. The 102 survivors are mostly telemetry counters/labels and arithmetic, plus cache boundary conditions not all represented by the public catalogue workload. No Redis server was available.

The Sentry tests now exercise stderr overflow, Windows `taskkill` invocation, missing CLI spawn, timeout and forced termination. Its 17 timed-out mutants alter termination/cleanup and cause mutated child processes to remain alive; 39 process-option/cleanup/branch mutants survive, with no uncovered mutants. This is diagnostic coverage; no threshold was raised. The final JSON is `.stryker-tmp/mutation.json`.

### Focused auth and plan retest after added assertions

The recent-login suite now covers missing `method`/`timestamp`, `null` and primitive entries, all three supported methods, exact-now and fractional timestamps, and a mixed list where one fresh supported method is sufficient. The focused run scored `recent.ts` 98.28% (57 killed, one survivor, zero timed out, zero uncovered). The survivor replaces `typeof entry.timestamp !== "number"` with `false`; it is equivalent under the adjacent `!Number.isSafeInteger(entry.timestamp)` check because `Number.isSafeInteger` returns false for every non-number, making the disjunction reject the same values. The previous missing-property uncovered branch is now killed.

Plan tests assert built-in price/period/allowance tuples, zero-price rendering, free/pro/yearly/custom paid fallback allowances, comma-separated and whitespace-trimmed limits, unsafe numeric fallback, and usage labels. A new clone-isolation scenario mutates the merged built-in, stored overlay, and custom feature arrays and confirms their source arrays remain unchanged. The final focused `plans.ts` run scored 81.42% (241 killed, 54 survived, one no-coverage mutant, zero timed out/errors). The no-coverage mutant changes the defensive `"this plan"` fallback for a missing name; the Mongo plan schema requires `name`. Most remaining survivors alter built-in display copy, tags/colors, or defensive branches; no billing or product wording was changed.

## Second-pass quality gates

| Check | Result | Scope and limit |
| --- | --- | --- |
| `bash scripts/final-check.sh` | Passed: 458 `node:test` cases, 5 Vitest tests across 4 files, email refusal before network, and Go tests | Local working tree; stress/load helpers remain in-process |
| `pnpm typecheck` | Passed | Strict TypeScript check |
| `go test -race ./services/go/... ./tests/go/...` | Passed | Both Go workspaces; no race reports |
| `go vet ./services/go/... ./tests/go/...` | Passed | Both Go workspaces |
| `pnpm test:e2e` | Passed: 30 guest/API/prototype and 22 protected desktop/phone scenarios | Credential-free loopback suites; emitted existing `NO_COLOR`/`FORCE_COLOR` warning |
| `SENTRY_AUTH_TOKEN= pnpm build` | Passed; 2,079,127 client JavaScript bytes across 40 files, largest file 481,808 bytes | Local production build with external source-map upload disabled; 18,025 bytes under total budget |

## Third-pass final local checks

| Check | Result | Scope and limit |
| --- | --- | --- |
| `pnpm typecheck` | Passed | Strict TypeScript check over application and tests |
| `bash scripts/final-check.sh` | Passed: 490 Node unit/edge tests, 5 Vitest tests, email refusal, and Go tests | Local working tree; no network-backed stress/load tests |
| `pnpm test:e2e` | Passed: 30 guest/API/prototype and 22 protected desktop/phone scenarios | Credential-free loopback; Playwright printed the existing `NO_COLOR`/`FORCE_COLOR` warning |
| `SENTRY_AUTH_TOKEN= pnpm build` | Passed; 2,079,127 client JavaScript bytes across 40 files, largest 481,808 bytes | Empty token disables source-map upload; 18,025 bytes under total limit |
| Go race and vet | `go test -race ./services/go/... ./tests/go/...` and `go vet ./services/go/... ./tests/go/...` passed | Local modules; no race reports |
| `pnpm audit --audit-level=low` | Passed: no known vulnerabilities | Advisory database is time-dependent |
| `git diff --check` | Passed | Worktree whitespace validation |

## Production measurements unavailable

No production credentials or database/provider access were used. The following values are unavailable and must not be inferred from the local tests or build:

| Metric | Result |
| --- | --- |
| API p50/p95/p99 and throughput at concurrency 1/10/25/50/100 | Not measured |
| Production MongoDB query time, index use, pool utilization | Not measured; local synthetic plans and timings are recorded above, configured production database not contacted |
| Production Redis latency, commands/request, rate-limit result ratio | Not measured; only a deterministic in-memory cache hit/miss fixture was run |
| R2 upload/download duration, object verification, orphan rate | Not measured; configured bucket not contacted |
| Hosted PDF duration, peak heap/RSS, event-loop delay under concurrency | Not measured; the local synthetic Node profile is recorded above |
| Production CPU, memory, and provider error rates | Not measured |

See [optimization report](OPTIMIZATION_REPORT.md) for the locally measured post-change checks and limits.

## Final focused local qualification

| Check | Result | Scope and limit |
| --- | --- | --- |
| `bash scripts/final-check.sh` | Passed: 496 Node unit/edge tests, 5 Vitest tests, email refusal, and Go tests | Local; stress/load tests remain in-process and credential-free |
| `pnpm typecheck` | Passed | Includes application, scripts, tests, and current Next route types |
| `pnpm test:e2e` | Passed: 30 guest/API/prototype and 22 protected desktop/phone scenarios | Credential-free loopback; existing `NO_COLOR`/`FORCE_COLOR` warning |
| `SENTRY_AUTH_TOKEN= pnpm build` | Passed; 2,079,297 client JavaScript bytes across 40 files, largest 481,808 bytes | Local production build with external source-map upload disabled; 17,855 bytes below the total cap |
| Go race and vet | `go test -race ./services/go/... ./tests/go/...` and `go vet ./services/go/... ./tests/go/...` passed | Local modules |
| Dependency audit | `pnpm audit --audit-level=low` reported no known vulnerabilities | Registry advisory data may change |
| GitHub Actions lint | `go run github.com/rhysd/actionlint/cmd/actionlint@latest .github/workflows/ci.yml` passed | Workflow syntax only; hosted Actions execution not run |

The preceding provider-access note records an earlier local-only pass and is superseded by the latest infrastructure qualification below. Those later synthetic probes used existing provider configuration from a local runner, but did not exercise a deployed application or inspect customer records.

## Latest qualification evidence

The results here are local build/test output or local-runner measurements against bounded synthetic provider objects/keys. They are not measurements from a Vercel application runtime.

| Check | Result | Scope and limit |
| --- | --- | --- |
| Node.js / pnpm | Node 22.18.0 / pnpm 12.23.0 | Versions used for the final local checks. |
| `bash scripts/final-check.sh` | Passed: 498 Node unit/edge tests, 5 Vitest stress/load tests, email refusal guard, and Go tests | Local working tree; network-free test fixtures. |
| `pnpm typecheck` | Passed | Local strict TypeScript check. |
| `pnpm test:e2e` | Passed: 30 public/API/local prototype plus 22 protected desktop/phone scenarios | Credential-free loopback fixtures, not hosted authentication. |
| Production build | Passed: 2,079,332 client JavaScript bytes across 40 files; largest file 481,843 bytes | `NEXT_DIST_DIR=.next-verification`; build budget is 2,097,152 total / 768,000 per file. Worker entry asset and contract-file function trace were present. This does not qualify Vercel worker runtime resources. |
| PDF worker profile | Concurrency 1/2/5/10/25 all completed with 0 failures, rejections, and restarts; RSS peak rose from 300,072,960 B to 422,592,512 B; p95 rose from 51.36 ms to 540.87 ms | Synthetic 48-section PDF with shared renderer on Node 22.18.0. Queue peak was 23; event-loop p99 stayed 10.63–11.91 ms. This source-loader profile is local, not hosted function telemetry. |
| Upstash Redis | PING PONG; synthetic namespaced SET/GET/DEL verified; observed TTL 59 sec; SET/GET/DEL 325.43/319.42/319.52 ms | Local-runner provider round trips. No production app cache hit ratio, Vercel-to-Redis latency, or customer keys were measured. Test key was deleted and absence verified. |
| Cloudflare R2 | Synthetic PUT/HEAD/stream GET 1,894/527/813 ms; signed read succeeded, unsigned read returned 400, expired URL returned 403 | Local-runner measurements. Synthetic object was deleted and absence verified; no customer object was read or removed. |
| MongoDB Atlas | Configured target connection succeeded; cluster topology is a 3-node M0 replica set in Mumbai | Read-only control-plane and database checks. No schema migration/write was run; backup is disabled and no snapshot exists. |
| `pnpm test:mutation` | Completed, exit 0: 84.77% total / 85.53% covered; 3,237 killed, 553 survived, 31 timed out, 34 uncovered, 1 generated-mutant runtime error | 3,856 mutants across 19 files; source test suite completed, but survivors/timeouts/runtime mutant are reported rather than classified as killed. |
| Go race/vet, actionlint, package audit | Supported workspace-scoped `go test -race` and `go vet` passed; actionlint passed; `pnpm audit --audit-level=low` found no known vulnerabilities | Root `go test -race ./...` and `go vet ./...` are not valid workspace-root invocations. |

Sentry API access was rejected; no event ingestion or release artifact was confirmed. No hosted Next.js runtime exists in the visible Vercel project, so application API latency, function CPU/memory, queue saturation, auth, billing webhooks, cron, and production error rates remain unmeasured. See [the final deployment report](../operations/FINAL_DEPLOYMENT_REPORT.md) for deployment identity and release blockers.

## Final NO-GO remediation qualification

The local checks below ran on Node.js 22.18.0 and pnpm 12.23.0 with inherited environment values cleared. For the build, names found in root `.env*` files were set to empty values before invoking the repository build script, so production provider credentials were not available to the process. These results qualify local source and fixtures only.

| Check | Result | Scope and limit |
| --- | --- | --- |
| `pnpm install --frozen-lockfile` | Passed, exit 0 | Lockfile remained unchanged; no provider access. |
| `bash scripts/final-check.sh` | Passed, exit 0: 505 `node:test` unit/edge cases, 5 Vitest tests in 4 files, email refusal guard, and Go package tests | Credential-free local suite; stress/load tests run in process. |
| `pnpm typecheck` | Passed, exit 0 | Strict application, script, test, and generated route-type check. |
| `pnpm test:e2e` | Passed, exit 0: 30 functional and 22 protected desktop/phone scenarios | Local loopback app with blank provider environment and fixture accounts; no hosted identity or data-store qualification. |
| `pnpm build` | Passed, exit 0: 2,079,297 JavaScript bytes across 40 files; largest file 481,808 bytes | Repository preflight, Next production build, and size budget all passed. The aggregate is 17,855 bytes below the 2,097,152-byte cap. Local credentials were masked; this is not a Vercel deployment build. |
| `pnpm audit --audit-level=low` | Passed, exit 0: no known vulnerabilities reported | Registry advisory snapshot only. |
| `go test -race ./services/go/... ./tests/go/...` | Passed, exit 0 | Both Go workspaces; no race reports. |
| `go vet ./services/go/... ./tests/go/...` | Passed, exit 0 | Both Go workspaces. |
| `go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.7` | Passed, exit 0 | Workflow syntax check; hosted Actions execution not run. |
| `git diff --check` | Passed, exit 0 | No whitespace errors. No files were staged. |

### Mutation remediation result

The full Stryker run covered 3,915 mutants and exited 0, but exit 0 is not a mutation-quality pass. It reported 3,278 killed, 548 survived, 39 timed out, 49 with no coverage, and one generated-mutant runtime error. A focused rerun of staff authorization and billing checkout/reversal/webhook validation covered 1,303 mutants: 1,127 killed, 174 survived, 2 with no coverage, no timeout, and no runtime error. Replacing those four modules' full-run outcomes with the focused outcomes gives a combined evidence view of 3,323 killed, 508 survived, 39 timed out, 44 with no coverage, and one generated-mutant error across the same 3,915 mutant slots. This combined view is calculated across separate runs, not from one Stryker process.

An initial final-check attempt exited 1 because the sanitized `PATH` omitted Go; rerunning with the installed Go toolchain exited 0. The first typecheck caught an ES2018-only regular-expression flag in the new configuration test; after correction, final typecheck and final-check passed. `actionlint` was not installed globally and passed through the pinned Go invocation.

| Focused module | Killed | Survived | No coverage | Risk and remaining interpretation |
| --- | ---: | ---: | ---: | --- |
| Staff authorization | 95 | 22 | 2 | High risk. Added malformed UUID-segment and email-boundary scenarios; remaining survivors need behavior-level review. |
| Stripe checkout session | 189 | 34 | 0 | High risk. Added invalid ID/currency/amount/status and return-path boundaries. The unanchored path-regex mutant is equivalent because the final path segment is compared exactly. Other survivors are not presumed equivalent. |
| Billing reversal | 546 | 86 | 0 | High risk. Additional provider identifier, amount, state, URL, and malformed-payload cases killed meaningful variants; remaining provider-state branches need sandbox evidence. |
| Provider webhook validation | 297 | 32 | 0 | High risk. Added signature, provider ID, certificate path, refund, and money boundaries. SHA-256 anchor variants are equivalent under the subsequent exact-length and constant-time secret comparison; other survivors remain unresolved. |

The full-run generated error is an invalid `ArrowFunction` mutant in `src/lib/mongo/schema.ts` that replaces a mapping callback with `() => undefined`; `Object.fromEntries` then throws because its iterator item is not a pair. It is not a source failure. Full-run timeouts concentrated in BSON migration parsing/retry handling, Redis invalidation cleanup, and Sentry child-process termination; they are retained as unresolved diagnostics. Additional full-run survivor groups included 43 schema, 45 BSON migration, 103 cache-core, 38 Sentry CLI, 6 R2-copy, and the focused-module survivors above. The focused retest reduced known no-coverage cases in staff/Stripe from 7 to 2. The PayPal integer-money optional-fraction survivor was killed by an explicit valid integer amount scenario. No threshold was raised, and remaining survivors are not classified as equivalent without a proof. Hosted auth, storage, database, and provider sandbox qualification remains outstanding.

The full-run raw artifact is `.stryker-tmp/mutation-full-node22.json` (SHA-256 `92aab430a77321546135ddbd787af386bdb6b5a9a9c92288ad7da1d8caa7d42e`); the final focused artifact is `.stryker-tmp/mutation-focused-final-node22.json` (SHA-256 `a97acc6b5f14d2730cbd5b2c40b09cc1bde8b699b17e84d97cff9a49adc67fd1`). These ignored JSON reports contain mutation metadata, not environment values.

No hosted Preview route measurements were collected. The previous Production route observations remain the only deployment evidence: homepage TTFB 10.55–11.51 seconds and temporary-unavailability copy on `/contracts`, `/pricing`, and `/faq`; the engineering source changes have not been deployed. PDF concurrency and latency values elsewhere in this file are local synthetic measurements, not Vercel runtime capacity.


## Current Production route observations

The following low-rate anonymous GETs were made against the current Production host; the engineering changes are not deployed. All requests redirected to `www.nitisara.in`. The table records individual samples, not a p50/p95 distribution. No request was repeated enough to infer cache warmth, and no `Server-Timing` or `cf-cache-status` header was present.

| Production URL path | Status | TTFB | Total | Vercel cache | Observation |
| --- | ---: | ---: | ---: | --- | --- |
| `/` first sample | 200 | 15.709 s | 16.252 s | MISS | Unavailable-content marker present |
| `/` repeat sample | 200 | 12.320 s | 12.848 s | MISS | Unavailable-content marker present; repeat is not evidence of a warm cache |
| `/contracts` | 200 | 7.522 s | 7.768 s | MISS | Temporary-unavailability marker present |
| `/pricing` | 200 | 7.440 s | 7.691 s | MISS | Temporary-unavailability marker present |
| `/faq` | 200 | 7.389 s | 7.694 s | MISS | Temporary-unavailability marker present |
| `/how-it-works` | 200 | 7.472 s | 7.732 s | MISS | No generic unavailable marker detected; full content validity is not established |
| `/contracts/category/business` | 404 | 7.404 s | 7.452 s | MISS | Current main handler may conflate outage and not-found; the 404 does not prove absence |
| `/contracts/service-level-agreement` | 404 | 7.375 s | 7.418 s | MISS | Same ambiguity under the deployed main handler |
| `/sitemap.xml` | 200 | 9.183 s | 9.183 s | MISS | 366-byte partial sitemap when product content is unavailable |
| `/robots.txt` | 200 | 2.251 s | 2.251 s | HIT | Static crawl rules |

All ten reads were anonymous, low-rate production GETs; requests redirected to `www.nitisara.in`. These are individual observations, not cold/warm guarantees or a latency distribution. `x-vercel-cache` was the only cache signal; no `Server-Timing` or `cf-cache-status` response header was observed. No hosted dependency timing or Vercel function telemetry was available. The repeated homepage sample remained a cache MISS.


### Dependency and failure analysis

Source inspection shows the root request resolves a Supabase session, then reads public release/plans for anonymous or unavailable sessions; the proxy also invokes `getClaims()`. Public discovery/category/template/sitemap paths use a Redis cache-aside read over MongoDB active-release content and plans. Redis cache operations and the compute envelope emit bounded Sentry metric attributes (`cache`, `operation`, `outcome`), but the Mongo query is not independently timed and Production Sentry telemetry was unavailable. No Vercel request/function logs were available because the account's observability endpoint returned a plan limitation. Therefore long TTFB is confirmed; the root cause is not. Do not claim a database, Redis, auth-provider, or cold-start cause without Preview traces.

The live main sitemap returned HTTP 200 with a 366-byte partial list while other catalogue routes showed unavailability. Engineering source now throws when the product release is unavailable so the sitemap will fail rather than silently omit category/template URLs. Category and template routes now distinguish backend outage from a true unknown route and render an explicit non-indexable unavailable message. The source fixes pass local tests but have not been deployed, so no after-performance or hosted availability improvement is claimed.

The production request cache signal was `x-vercel-cache`: MISS for all sampled routes except `robots.txt` HIT. It does not report Redis cache state. The public cache has 600-second TTL and 10% jitter; only valid successful product content is written. An unavailable result is not cached. No shared cache contains sessions, permissions, ownership, payment state, or private contracts.

### Current qualification status

- Production latency budget: **FAIL** on measured individual samples; homepage TTFB 12.320–15.709 s, catalogue/pricing/FAQ 7.389–7.522 s.
- Cold/warm comparison: **NOT TESTED**; the first and repeat homepage were both Vercel cache MISS.
- Backend dependency timing and error rate: **BLOCKED** by unavailable Vercel telemetry and unconfigured Preview.
- Preview before/after route comparison: **BLOCKED**; no Preview variables or hosted engineering deployment.
- Local optimization evidence: local source/build/tests only; do not use it as hosted performance proof.

### Final mutation run

`pnpm test:mutation` completed the latest full configured run in the sanitized qualification copy on Node 22.18.0 / pnpm 12.23.0. Scope: 19 source files, 15 focused `node:test` files, concurrency 2, `.env*` ignored. The JSON result contains 3,999 mutants and is at `/tmp/nitisara-qualification.HQbNjr/.stryker-tmp/mutation-final-no-go-node22.json`, outside the repository worktree. A scan of the final sandbox found no `.env*`, staging environment file, PEM, key, or Mongo keyfile. No mutation threshold is configured; runner exit 0 does not make mutation quality a pass.

| Source file | Killed | Survived | Timed out | Uncovered | Invalid/error |
| --- | ---: | ---: | ---: | ---: | ---: |
| `scripts/sentry-cli.ts` | 54 | 39 | 16 | 0 | 0 |
| `src/lib/auth/recent.ts` | 57 | 1 | 0 | 0 | 0 |
| `src/lib/billing/reversal.ts` | 559 | 73 | 0 | 0 | 0 |
| `src/lib/billing/stripe-session.ts` | 199 | 24 | 0 | 0 | 0 |
| `src/lib/billing/webhook-events.ts` | 311 | 18 | 0 | 0 | 0 |
| `src/lib/cloudflare/r2-copy.ts` | 45 | 4 | 0 | 0 | 0 |
| `src/lib/config/infra-names.ts` | 154 | 3 | 0 | 0 | 0 |
| `src/lib/config/sentry-check.ts` | 49 | 2 | 0 | 0 | 0 |
| `src/lib/contracts/access.ts` | 67 | 5 | 0 | 0 | 0 |
| `src/lib/contracts/admins.ts` | 21 | 2 | 0 | 0 | 0 |
| `src/lib/contracts/plans.ts` | 241 | 54 | 0 | 1 | 0 |
| `src/lib/contracts/review.ts` | 99 | 19 | 0 | 0 | 0 |
| `src/lib/contracts/staff-access.ts` | 112 | 7 | 0 | 0 | 0 |
| `src/lib/mongo/migration.ts` | 235 | 45 | 5 | 2 | 0 |
| `src/lib/mongo/options.ts` | 3 | 0 | 0 | 0 | 0 |
| `src/lib/mongo/schema.ts` | 1,026 | 53 | 5 | 0 | 1 |
| `src/lib/mongo/webhook-events.ts` | 91 | 7 | 0 | 0 | 0 |
| `src/lib/upstash/cache-core.ts` | 172 | 103 | 6 | 6 | 0 |
| `src/lib/upstash/redis-options.ts` | 3 | 0 | 0 | 0 | 0 |
| **Total** | **3,498** | **459** | **32** | **9** | **1** |

The category sum is 3,999. The Stryker report records 88.29% overall and 88.49% for covered mutants; its score counts timeouts as detected, includes uncovered mutants in the overall denominator, and excludes the one invalid generated mutant. The mutation gate remains FAIL because 459 mutants survived, 32 timed out, 9 were uncovered, and 1 mutant errored; no threshold or exclusion was weakened.

#### Survivor and timeout classification

- **Billing and settlement (115 survivors):** 73 in reversal mapping, 24 in Stripe session validation, and 18 in provider webhook targeting. The added webhook scenarios cover Razorpay expiry/cancellation without settlement, PayPal denial as observe-only, and missing nested provider payloads. The full run killed 13 additional webhook mutants; conditional, logical, optional-chain, provider-routing and event-state variants remain and must not be presumed equivalent. Complete the isolated sandbox event matrix before release.
- **Authorization and review (34 survivors):** 5 ownership-access, 2 admin, 7 staff-access, 19 review, and 1 recent-auth survivor. The recent-auth survivor is equivalent under the adjacent safe-integer check; the rest remain for behavior-level review. Hosted account-isolation checks are still untested.
- **MongoDB migration/schema/ledger (105 survivors, 2 uncovered, 10 timeouts, 1 invalid):** migration has 45 survivors, 2 uncovered and 5 timeouts; schema has 53 survivors and 5 timeouts; the ledger has 7 `$unset` string-literal survivors. Migration timeouts affect BSON cursor progress and migration retry options. Schema timeouts affect collection creation/repair and retry branches. The invalid `schema.ts` arrow-function mutant at line 233 makes `Object.fromEntries` receive `undefined` entries; it fails during module initialization and is a generated invalid mutant, not a source failure. Keep Production migration blocked without a verified backup and isolated restore.
- **Redis cache (103 survivors, 6 uncovered, 6 timeouts):** survivors span cache payload validation, boundaries, metrics and invalidation state. The uncovered mutants are in bounded failure-suppression eviction/metric-cap paths. Timeouts cluster around pending invalidation/coalescing cleanup. Keep these behaviors unresolved where no equivalence proof exists.
- **Sentry CLI (39 survivors, 16 timeouts):** survivors and timeouts cluster in child-process termination, stream capture and Windows tree-kill behavior. Windows behavior is not exercised on this host; keep the process cleanup cases unresolved.
- **R2 key copy (4 survivors):** conditional and optional-input behavior remains to review; hosted ownership/privacy checks are untested.
- **Other survivors:** plans (54, including one uncovered schema-constrained display fallback), infra-name strings (3), and Sentry configuration (2). The plan survivors include display strings and fallback/quota variants; do not assume all are equivalent.

The added live-index readiness and failed-cache-invalidation tests reduced uncovered cases from 10 to 9 and killed additional schema/cache mutants. The final webhook scenarios also killed 13 more provider-event mutants. The report path above points to the sanitized qualification copy; its final sandbox scan found no `.env*`, local staging environment file, PEM, key, or Mongo keyfile. The invalid mutant and timeouts remain recorded; no threshold or mutation exclusion was weakened.

#### Remaining survivor owners and closure actions

| Group | Owner | Required action |
| --- | --- | --- |
| Billing, Stripe sessions, reversal, and webhook state | Billing engineer | Use isolated provider sandbox outcomes to add tests for every meaningful surviving branch; verify signature, order, settlement, reversal, and duplicate effects. Keep survivors open until mutant-by-mutant behavior is reviewed. |
| Authentication, owner access, staff access, and review | Security/release owner | The owner-authorized `code-review-security` source review is complete locally. Continue mapping each survivor to its authorization outcome and prove tests fail against the relevant mutant. Hosted ownership remains separately blocked. |
| Mongo migration, schema, and webhook ledger | Database owner | Triage all migration/schema survivors, two uncovered migration paths, ten timeouts, and the invalid generated mutant. Verify equivalent behavior only with evidence; run idempotency/partial-failure cases on isolated staging, never Production. |
| Redis cache and invalidation | Cache/platform owner | Add deterministic outcome tests for surviving payload/boundary/invalidation cases; investigate all six uncovered and six timed-out mutants, including bounded eviction and coalescing cleanup. |
| Sentry CLI process cleanup | Release tooling owner | Exercise child termination and stream handling on supported Windows and Unix runners; resolve 16 timeouts and 39 survivors without weakening process cleanup. |
| R2 key copy | Storage owner | Test optional-input and conditional copy behavior and separately close private-object ownership tests against isolated R2. |
| Plans and entitlements | Billing/product owner | Review 54 surviving plan mutations and the uncovered fallback against visible entitlement/quote outcomes; do not dismiss display or quota changes as equivalent without proof. |
| Infrastructure names | Infrastructure owner | Determine whether each of three surviving name mutations changes target isolation or only presentation, then add an outcome test if behavior changes. |
| Sentry configuration | Observability owner | Verify the two remaining configuration mutations against controlled staging configuration and fail-safe startup/reporting behavior. |

This is the same single full run recorded above (3,999 mutants; 88.29% overall, 88.49% covered). The release-preflight edits did not change any Stryker-targeted source or test files, so the full mutation suite was not rerun.


### Latest local command verification

| Command | Result |
| --- | --- |
| `pnpm install --frozen-lockfile` | PASS, Node 22.18.0 / pnpm 12.23.0 |
| `mise exec node@22.18.0 -- bash scripts/final-check.sh` | PASS, exit 0: 558 Node tests, 5 Vitest tests across 4 files, email refusal guard, Go package tests; `FINAL_CHECK_OK` |
| `mise exec node@22.18.0 -- pnpm test` (run by final-check) | PASS, exit 0: 558/558 Node tests and 5/5 Vitest tests |
| `mise exec node@22.18.0 -- pnpm typecheck` | PASS, exit 0 |
| `mise exec node@22.18.0 -- node --version` | PASS, `v22.18.0`; the default interactive shell is Node `v26.13.1`, so qualification commands use the repository's explicit Node 22 selector. |
| Playwright E2E and visual runs | PASS, 30 functional and 22 desktop/phone scenarios using credential-free loopback fixtures; no hosted authentication or provider access |
| `pnpm build` | PASS, sanitized production build and size check: 2,078,955 JavaScript bytes across 40 files; largest file 481,748 bytes; dotenv keys were blanked so no configured provider was contacted |
| `pnpm audit --audit-level=low` | PASS, exit 0: no known vulnerabilities |
| `go test -race ./services/go/... ./tests/go/...` | PASS, exit 0 |
| `go vet ./services/go/... ./tests/go/...` | PASS, exit 0 |
| `go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.7 .github/workflows/ci.yml` | PASS, exit 0; standalone `actionlint` binary is not installed |
| `pnpm infra:check` | PASS, static local/source name and format checks only; no provider calls |
| `pnpm staging:check` | FAIL, `local staging environment file structure is invalid`; do not restart persistent staging from the current private env file |
| `pnpm infra:check:live` | FAIL, exit 1; individual configured-target read-only results are reported separately in `FINAL_PRODUCTION_DEPLOYMENT.md`; this does not qualify staging |
| `pnpm --silent release:qualify --inputs-only --json` | BLOCKED, exit 1; required pack/trust/legal/recovery/deployment inputs remain absent; provider format PASS states do not prove staging isolation |
| `git diff --check` | PASS, exit 0 |

These are local checks; they do not qualify hosted Preview or Production behavior. The production measurements in this report remain the only hosted route observations.

## Previous disposable running-app qualification

An earlier qualification served the engineering worktree in Next development mode with a RAM-backed MongoDB replica set and a sanitized production snapshot with a draft release. Both modes had external provider values disabled. These measurements are historical and are superseded by the persistent production-mode container results below. Exact current route/API tables, build size, and gate statuses are in [FINAL_PRODUCTION_DEPLOYMENT.md](../operations/FINAL_PRODUCTION_DEPLOYMENT.md).

The local production build measured homepage TTFB/total at 684.0/690.5 ms on the first direct loopback request and 14.6–29.5/15.8–31.5 ms over four repeats. `/contracts` was 42.5/44.3 ms initially and 12.4–17.6/13.9–18.5 ms over four repeats. The other tested routes returned 200 in 15.8–132.9 ms TTFB. The environment had no edge, Vercel function cold start, Redis cache, Supabase, or provider call. There was no `server-timing` or `x-vercel-cache` header, and Mongo duration was not separated from application time. These results demonstrate correct local rendering only; they do not establish a Production improvement over the earlier 12.320–15.709 second homepage and 7.389–7.522 second catalogue/pricing/FAQ samples.

The running local development API generated synthetic 21,925-byte PDF previews at concurrency 1, 2, 5, 10, and 25, with 100% valid responses and no 503 rejections. Total request latency p50/p95/p99 at concurrency 25 was 366.6/459.8/463.6 ms. The HTTP run did not expose pool queue depth, worker restarts, event-loop delay, or reliable server CPU/RSS. The local worker-bundle profile earlier in this report is still the only source for those direct-pool measurements; neither is hosted capacity evidence. The production-mode built artifact contains the worker entry/chunk, but its PDF endpoint was not executed because absent Upstash correctly stopped the request at the rate-limit gate.

The production-mode public pages loaded from a local MongoDB release in unsigned `draft` status. The local development mode instead used the documented development-catalogue fallback. In both cases, failure or a valid empty catalogue remains distinct in code/tests; the local smoke did not inject a database outage. The sitemap generated completely from local content. Production still shows the previously measured unavailable-content routes until a hosted build is deployed and retested.

## Persistent Docker staging measurements

The current production-mode Docker image builds on Node 22.18.0 / pnpm 12.23.0. Its client bundle is 2,079,322 bytes across 40 files; the largest file is 481,787 bytes. A separate local production build passed at 2,079,297 bytes. Both stay below the 2,097,152-byte total and 768,000-byte per-file limits. Source-map upload was disabled for the local build, and no provider was called.

MongoDB has a persistent named volume. An isolated production-mode process on loopback port 3143 served against that database; the existing health-only web container on port 3000 was not changed. The stale generated pack metadata has been corrected: `values.yaml`, manifest, and runtime projection agree on 2.1.0, and `pnpm pack:check` passes. Normal Compose startup and `pnpm staging:qualify` remain BLOCKED because the 2.1.0 pack is legally unsigned and no authorized signature verifier/key or signer is available. The live process returned liveness 200 and readiness 503. Fresh three-sample route timings follow; public content is still unavailable without a valid release.

The public route smoke made three sequential loopback requests per route against the separate production-mode process and persistent MongoDB. `cold` is the first sample and `warm` is the third; these are observations, not percentile estimates. Public routes returning 200 with unavailable content are failures. The first request includes process/module initialization effects; these values are not hosted or Production measurements.

| Route | HTTP status | Cold TTFB / total | Warm TTFB / total | Bytes | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| `/api/health` | 200 | 282.7 / 293.7 ms | 12.8 / 16.6 ms | 40 | PASS; liveness only |
| `/api/ready` | 503 | 759.3 / 761.5 ms | 208.8 / 210.9 ms | 2,079 | FAIL; required release/provider configuration unavailable |
| `/` | 200 | 952.8 / 958.3 ms | 40.7 / 45.2 ms | 61,779 | FAIL; unavailable product content |
| `/contracts` | 200 | 79.0 / 81.6 ms | 26.6 / 28.5 ms | 16,923 | FAIL; unavailable catalogue |
| `/contracts/category/business` | 200 | 49.1 / 51.1 ms | 31.8 / 34.5 ms | 17,487 | FAIL; unavailable catalogue |
| `/contracts/service-level-agreement` | 200 | 32.6 / 34.7 ms | 22.9 / 24.7 ms | 17,034 | FAIL; unavailable catalogue |
| `/how-it-works` | 200 | 31.6 / 33.8 ms | 23.2 / 25.3 ms | 20,828 | FAIL; unavailable product content |
| `/pricing` | 200 | 32.2 / 34.9 ms | 18.1 / 20.2 ms | 17,255 | FAIL; unavailable product content |
| `/faq` | 200 | 24.0 / 26.3 ms | 21.9 / 23.9 ms | 23,703 | FAIL; unavailable product content |
| `/sitemap.xml` | 500 | 31.7 / 32.0 ms | 13.1 / 13.5 ms | 0 | FAIL; correctly fails closed without a release |
| `/robots.txt` | 200 | 20.7 / 23.7 ms | 9.3 / 10.6 ms | 108 | PASS; crawl rules |

No MongoDB query, Redis, cache-status, or external-provider timing was exposed. The rate-limited `/api/v1`, GraphQL, quote, and same-origin protected API requests returned `503 rate_limit_unavailable` with Redis absent. This is fail-closed behavior, not an integration pass. No owner session or private file was retrieved. The route timings do not establish a hosted performance improvement.

### PDF worker in the production-mode container

The actual source worker pool was invoked inside the production-mode web container using synthetic documents. The normal document had eight synthetic sections; the largest had 52 sections and passed the 60,000-character review-document validator. The pool used two workers and a 48-job queue. Latencies below include the cold worker-start sample in the first batch; later batches used the warm pool.

| Workload | Requested / succeeded | Throughput | p50 / p95 / p99 latency | Largest PDF |
| --- | ---: | ---: | ---: | ---: |
| Normal, concurrency 1 | 1 / 1 | 4.08/s | 245.3 / 245.3 / 245.3 ms | 9,073 B |
| Normal, concurrency 2 | 2 / 2 | 8.59/s | 2.4 / 232.8 / 232.8 ms | 9,073 B |
| Normal, concurrency 5 | 5 / 5 | 724.54/s | 3.2 / 6.8 / 6.8 ms | 9,073 B |
| Normal, concurrency 10 | 10 / 10 | 1,020.32/s | 5.2 / 9.6 / 9.6 ms | 9,073 B |
| Normal, concurrency 25 | 25 / 25 | 1,779.23/s | 7.6 / 13.2 / 14.0 ms | 9,073 B |
| Largest, concurrency 1 | 1 / 1 | 87.82/s | 11.4 / 11.4 / 11.4 ms | 85,366 B |
| Largest, concurrency 2 | 2 / 2 | 214.32/s | 9.2 / 9.3 / 9.3 ms | 85,366 B |

Admission control accepted 50 jobs (2 active plus 48 queued) and rejected the next 8 with the capacity error. Cancelling one active and one queued render produced the expected cancellations; the pool restarted the terminated worker and rendered a subsequent request. Across the completed pool, 46 renders succeeded with zero worker-unavailable errors or restarts. The separate cancellation pool recorded one restart and recovered.

The sampled peak was 490.2 MiB in the web container's cgroup against its 1.5 GiB limit; the worker's highest reported heap and external memory were 22.1 MiB and 14.7 MiB. Parent RSS was 92.3 MiB before and 327.4 MiB after the run. Event-loop delay was p95 10.65 ms and max 59.97 ms. CPU time was not separately measured. This was an in-container direct worker test, not an authenticated HTTP save/download, R2 upload, Vercel function test, or hosted capacity result. The pool has cancellation but no separate fixed render-timeout test was run; crash injection and long-duration memory soak were not run.

### Latest single-request loopback sample

A separate production-mode build ran from an isolated sanitized workspace on loopback port 3143 and used the persistent Docker MongoDB. The values below are one sample after process startup, not cold/warm distributions. Milliseconds are converted from the `curl` transfer timings. No database, Redis, R2, Supabase, or external-provider sub-timing was available.

| Route | HTTP status | TTFB | Total | Product content result |
| --- | ---: | ---: | ---: | --- |
| `/` | 200 | 35.7 ms | 36.5 ms | Explicit catalogue-unavailable content; no fixture marker |
| `/contracts` | 200 | 41.5 ms | 41.7 ms | Explicit catalogue-unavailable content; no fixture marker |
| `/pricing` | 200 | 23.2 ms | 23.5 ms | Explicit unavailable-plan content; no fixture marker |
| `/faq` | 200 | 22.7 ms | 22.8 ms | Explicit unavailable catalogue content; no fixture marker |
| `/how-it-works` | 200 | 25.5 ms | 25.7 ms | Explicit unavailable-release content; no fixture marker |
| `/contracts/category/services` | 200 | 36.7 ms | 37.0 ms | Explicit catalogue-unavailable content; no fixture marker |
| `/contracts/not-a-real-template` | 200 | Not measured | Not measured | Outage content is returned while the catalogue is unavailable; unit scenarios distinguish this state from a genuine unknown template after a valid release loads. |
| `/sitemap.xml` | 500 | 129.4 ms | 129.4 ms | Fails closed without a validated active release |
| `/robots.txt` | 200 | 48.7 ms | 49.5 ms | Crawl rules served |
| `/api/health` | 200 | 5.9 ms | 6.5 ms | Process liveness only |
| `/api/ready` | 503 | 119.2 ms | 119.7 ms | Database/schema/indexes and PDF worker passed; required product gates remain unresolved |

These local response times do not qualify route content or establish a Production performance improvement. The public routes returned HTTP 200 where appropriate but did not contain approved catalogue data. The app process was stopped after the probe; the separate Docker web container and port 3000 were left unchanged.

## 2026-12-05 anonymous Production route sample

These direct anonymous GETs used the configured public site origin and did not send authentication or cookies. Every request redirected to the canonical host and returned HTTP 200. Values are two isolated samples (first request / subsequent warm request), not a distribution or a Production improvement claim. The sample continued to show slow public responses; no database, Redis, or provider timing was available.

| Route | TTFB first / warm | Total first / warm | Bytes first / warm | Cache first / warm |
| --- | ---: | ---: | ---: | --- |
| `/` | 13,017 / 3,014 ms | 13,181 / 3,260 ms | 66,146 / 66,146 | MISS / MISS |
| `/contracts` | 1,731 / 1,823 ms | Not retained / not retained | 21,068 / 21,106 | MISS / MISS |
| `/pricing` | 1,563 / 1,546 ms | Not retained / not retained | 23,171 / 23,172 | MISS / MISS |
| `/faq` | 1,667 / 1,637 ms | Not retained / not retained | 24,497 / 24,497 | MISS / MISS |
| `/how-it-works` | 1,756 / 1,817 ms | Not retained / not retained | 26,357 / 26,401 | MISS / MISS |
| `/sitemap.xml` | 10,801 / 2,784 ms | Not retained / not retained | 516 / 516 | MISS / MISS |
| `/robots.txt` | 629 / 418 ms | Not retained / not retained | 106 / 106 | MISS / HIT |

The `/contracts` total-time samples were not retained in the redacted capture and are intentionally not reconstructed. The sitemap's first-request delay remains a failure signal. Product content was still reported degraded in the current release evidence; status 200 is not catalogue qualification.

## 2026-12-05 infrastructure-check performance scope

No route TTFB, Mongo query latency, Redis cache hit rate, or R2 object throughput benchmark was run as part of the R2 safety fix. The only fresh provider evidence is a read-only `infra:check:live` pass/fail sample: Redis `PING`, MongoDB `ping`/`hello`, and R2 bucket HEAD. No object upload/read/delete occurred, and no staging target identity was established. These checks do not change the historical Production route samples above and do not support a Production performance-improvement claim.

| Measurement gate | Status | Evidence |
| --- | --- | --- |
| Current R2 bucket metadata connectivity | PASS | Bucket HEAD returned successfully; object permissions and environment identity are separately `NOT TESTED`. |
| Staging Redis application/cache performance | NOT TESTED | Existing staging provider config is contaminated and was not loaded. |
| Staging R2 streaming/throughput | NOT TESTED | No approved staging bucket or write qualification target exists. |
| Public route performance after this change | NOT TESTED | This task changed infrastructure checks, not the product route runtime; no new route benchmark ran. |

The final read-only `infra:check:live` sample exited 1 overall. Upstash PING and MongoDB topology checks completed, and R2 bucket HEAD succeeded; Supabase OAuth completeness and Sentry access failed, and Razorpay webhook readiness remained unverified. These are configuration/connectivity samples only. No route latency, Redis cache hit rate, or object throughput measurement was taken; no Production performance claim follows from this run.

## Current staging performance gate

No staging performance sample was collected. Prior dashboard observations recorded Production Redis and MongoDB resources, but current staging identities are UNVERIFIED. Cache hit/miss, TTL, invalidation, request concurrency, source database reads, provider latency, R2 streaming, and authenticated route performance remain NOT TESTED for staging. Prior infra:check and infra:check:staging results are HISTORICAL and were not rerun for this correction. Do not interpret Production-configured PING, ping/hello, or bucket HEAD results as staging performance evidence. Resume measurements only after owners approve dedicated resources and the staging gates in [the consolidated qualification report](../operations/FINAL_PRODUCTION_DEPLOYMENT.md#staging-resource-identity-and-release-gate-disposition) pass.

## Credential-free build and PDF worker profile

The sanitized local production build completed on Node 22.18.0 with the fixture catalogue and no dotenv or provider credentials. It emitted 2,079,322 client JavaScript bytes across 40 files; the largest file was 481,787 bytes. Against the 2,097,152-byte total limit, the remaining margin is 17,830 bytes. This is a build-size measurement, not a runtime or hosted performance result.

The PDF comparison used the current synchronous renderer and worker pool, not a before/after code revision. Each of two runs per path rendered 50 concurrent copies of the same synthetic 48-section document; the PDF was 307,722 bytes. The local host reported x86_64, AMD Ryzen 7 6800H, 8 cores/16 threads, and Node 22.18.0. Values below are medians of the two per-run measurements; each run's latency percentiles were calculated from 50 completed renders.

| Current path | Elapsed (ms) | Throughput (renders/s) | Latency p50 / p95 / p99 (ms) | Event-loop delay p95 (ms) | Process CPU user+system (ms) | Peak RSS (bytes) | Errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Synchronous renderer | 2,061.56 | 24.26 | 1,051.87 / 1,966.65 / 2,040.50 | 2,052.59 | 3,856.44 | 231,387,136 | 0/50 |
| Worker pool, 2 active + 48 queued | 1,343.18 | 37.27 | 686.50 / 1,265.00 / 1,322.99 | 10.80 | 4,713.84 | 469,770,240 | 0/50 |

The worker path reduced median burst elapsed time by about 35% and kept event-loop delay near 11 ms in this synthetic run, while its median peak RSS was about twice the synchronous path. The profile therefore supports the existing bounded worker pool for responsiveness, with a clear memory trade-off. These measurements do not establish production request latency, memory limits, or deployment-wide capacity.

## Test-count reconciliation and prior safe rerun

The 496 Node-test entry in the earlier final-check section and the later 558 Node-test entry in “Latest local command verification” are separate historical full-check records, not conflicting counts for one command. The earlier audit text repeats the 496 result. The original console logs, wall-clock timestamps, and exact working-tree fingerprints for those runs are not retained, so their test inventories and source snapshots cannot be independently reconstructed or attributed to the base commit alone. Do not add the counts together or use either as a current clean-commit result.

A fresh run against the current dirty worktree used the repository-supported Node 22.18.0 and pnpm 12.23.0. The `tests/unit/local-qualification.test.ts` file was deliberately omitted because it invokes `scripts/local-qualification.sh --check`, which inspects local qualification/environment-file state. The normal full-check wrapper was therefore not run in this qualification. The safe Node command, Vitest, typecheck, and focused browser regression passed as follows:

```sh
mise exec node@22.18.0 -- bash -c 'set -o pipefail; node --version; pnpm --version; node -e '\''const script=require("./package.json").scripts.test.split(" && ")[0]; for (const path of script.match(/tests\/[A-Za-z0-9_./-]+/g) ?? []) if (path !== "tests/unit/local-qualification.test.ts") console.log(path)'\'' | xargs -r pnpm exec tsx --test'
mise exec node@22.18.0 -- pnpm exec vitest run
mise exec node@22.18.0 -- pnpm typecheck
mise exec node@22.18.0 -- pnpm exec playwright test --config tests/visual/playwright.config.ts --grep 'uploaded-template refresh discards an older page response'
mise exec node@22.18.0 -- pnpm audit --audit-level=low
git diff --check
```

Results: Node `v22.18.0`, pnpm `12.23.0`; 575/575 Node tests passed; 5/5 Vitest tests across 4 files passed; typecheck passed; the Playwright regression passed in desktop and phone projects (2/2); package audit exited 0 with no known vulnerabilities; `git diff --check` passed. The package audit queried the registry advisory service but installed or downloaded no packages. No production provider was called by these checks. The stress/load Vitest cases remained in-process and did not receive provider URLs.

An initial test attempt used a PATH override that resolved Node `v26.13.1`, not Node 22.18.0. The runtime-sensitive PDF-worker probe failed and the command was interrupted with exit 123. That attempt is not qualification evidence and is not included in the 575/575 result; the successful rerun used `mise exec node@22.18.0`.

These results apply to the current uncommitted worktree at base `HEAD` `ef76db9382f83c945ef2590048bb75992b68a052`, not to that commit in isolation. The old logs did not preserve a source-tree hash. The current safe rerun did not include the local-qualification test, the email-refusal guard, or Go tests; those remain represented only by the separate historical full-check entries above.

## Remaining provider and recovery limits

The existing Redis tests exercise bounded request options, mocked timeout/retry, cache single-flight/invalidation, and fail-closed configuration decisions. The runtime readiness model distinguishes process liveness from database/dependency/product readiness. No live Upstash outage/recovery, multi-instance coherence, or rate-limiter recovery test was run. Mongo options and page cursors have local coverage, but live pool exhaustion, interrupted-connection recovery, transaction failure against isolated infrastructure, and Atlas restore are unqualified. The in-memory stress/load suites do not connect to Redis, MongoDB, R2, or a hosted app.

The contract route has no reconciliation worker for R2 objects whose database outcome is indeterminate or whose compensating delete fails. No application-level R2 partial-failure/cross-tenant integration scenario was executed. Resend delivery mocks do not test provider event receipt or idempotency; no Resend webhook route was found. Sentry SDK wiring and local redaction tests do not prove hosted event receipt, scrubbing, alert routing, or source-map availability. GTM/GA4 is not active in source and consent gating is absent. Staging remains blocked, so these items require isolated, owner-approved resources rather than local benchmark extrapolation.

## Mongo connection lifecycle recovery qualification

The initial Mongo connection failure path reset the module references but did not close the discarded client. A failed driver startup could therefore leave cleanup implicit. The pure `createMongoConnectionLifecycle` helper now shares one connect promise, clears only the failed current instance, calls `close()` best-effort without replacing the original connection error, and permits a fresh client on the next request. A healthy client is not closed during normal request handling. No pool values, query behavior, schema, or migration changed.

Files changed for the implementation: `src/lib/mongo/connection-lifecycle.ts`, `src/lib/mongo/client.ts`, and the existing `tests/unit/mongo-options.test.ts` scenario file. The test list already includes `mongo-options.test.ts`; no package or lockfile change was needed. `AGENTS.md`, `README.md`, and `docs/architecture/MONGODB_AND_PAGINATION.md` now describe the lifecycle. The six qualification/handoff reports record the same change and blockers. Rollback is limited to reversing this helper integration and its test, while preserving other existing edits in the dirty files; no database migration or data rollback is involved.

Validation used Node `v22.18.0` and pnpm `12.23.0`:

```sh
mise exec node@22.18.0 -- pnpm exec tsx --test tests/unit/mongo-options.test.ts
mise exec node@22.18.0 -- pnpm typecheck
mise exec node@22.18.0 -- bash -c 'set -o pipefail; node --version; pnpm --version; node -e '\''const script=require("./package.json").scripts.test.split(" && ")[0]; for (const path of script.match(/tests\/[A-Za-z0-9_./-]+/g) ?? []) if (path !== "tests/unit/local-qualification.test.ts") console.log(path)'\'' | xargs -r pnpm exec tsx --test'
mise exec node@22.18.0 -- pnpm exec vitest run
mise exec node@22.18.0 -- bash scripts/final-check.sh email
GOPROXY=off GOSUMDB=off bash scripts/final-check.sh go
```

Results: focused Mongo tests 8/8; safe Node unit/edge tests 578/578; Vitest 5/5 across 4 files; typecheck passed; email refusal guard passed with no send; Go tests passed with module proxy and checksum network access disabled. Every command exited 0. The complete `bash scripts/final-check.sh` wrapper was not run: its normal Node list includes `tests/unit/local-qualification.test.ts`, which invokes a script that reads `.env*` files to mask their keys. That private-file inspection is excluded by the preservation rule. The remaining wrapper components were run individually as listed. No dependency audit was rerun because dependency files did not change; no package installation or network request occurred. No Playwright run was needed for this server-only change.

No live Mongo connection, pool saturation, interrupted established connection, transaction failure, or provider recovery was tested. No performance percentile or capacity result is claimed. Staging remains blocked, and Production remains NO-GO.

## Final local qualification and toolchain

The repository-required Go toolchain was available locally as Go 1.27.4, matching the CI pin. No toolchain or dependency was installed or downloaded. The following checks were run with Node.js 22.18.0 / pnpm 12.23.0 and Go 1.27.4:

| Check | Command | Result |
| --- | --- | --- |
| Node unit/edge | `mise exec node@22.18.0 -- node -e 'const { readFileSync } = require("node:fs"); const { spawnSync } = require("node:child_process"); const pkg = JSON.parse(readFileSync("package.json", "utf8")); const files = (pkg.scripts.test.match(/tests\/[A-Za-z0-9_./-]+/g) || []).filter((file) => file !== "tests/unit/local-qualification.test.ts"); const result = spawnSync("pnpm", ["exec", "tsx", "--test", ...files], { stdio: "inherit" }); process.exit(result.status ?? 1);'` | PASS, 628/628. The one excluded test invokes local environment-file qualification; private `.env*` files were not read. |
| Vitest | `mise exec node@22.18.0 -- pnpm exec vitest run` | PASS, 5/5 in 4 files. |
| TypeScript | `mise exec node@22.18.0 -- pnpm typecheck` | PASS, exit 0. The pnpm pre-hook reported the ignored `node_modules` directory needed re-creation for its virtual-store layout; 439 packages were reused, 0 downloaded, and no lockfile changed. |
| Email refusal | `mise exec node@22.18.0 -- bash scripts/final-check.sh email` | PASS; refusal occurred before any send because required command flags and env names were absent. No private env file was read. |
| Go tests | `go test ./services/go/... ./tests/go/...` | PASS, 3 test packages; remaining Go packages reported no test files. |
| Go race | `go test -race ./services/go/... ./tests/go/...` | PASS, 3 test packages; no race reported. |
| Go vet | `go vet ./services/go/... ./tests/go/...` | PASS, exit 0. |
| Go build | `go build ./services/go/...` | PASS, exit 0. |
| Go formatting | `gofmt -l $(rg --files services/go tests/go -g '*.go')` | PASS; no files listed. |

All Go commands ran with `GOTOOLCHAIN=local`, `GOPROXY=off`, `GOSUMDB=off`, `GOFLAGS=-mod=readonly`, and absolute `GOWORK=/home/chirag-suvarna/GIT /contractgenerate/go.work`; therefore module and toolchain network fallback was disabled. The commands were executed as `env -i HOME=/home/chirag-suvarna PATH=/home/chirag-suvarna/.local/share/mise/installs/go/1.27.4/bin:/usr/bin:/bin GOTOOLCHAIN=local GOPROXY=off GOSUMDB=off GOFLAGS=-mod=readonly GOWORK='/home/chirag-suvarna/GIT /contractgenerate/go.work' /bin/bash -c '<command>'`.

The complete `bash scripts/final-check.sh` wrapper was not run because its default list includes the private-file qualification test. Playwright and mutation suites were not repeated because this handoff changed no application/UI code or mutation-targeted logic; prior results are historical and do not close hosted gates. No package audit was repeated because dependency files were unchanged. No provider, staging, or Production call was made. The `node_modules` re-creation was the only ignored local environment change caused by validation; it was not cleaned or reverted.

This local result qualifies only code and local test tooling. It does not establish staging connectivity, staging isolation, Production configuration, security review, SLA legal approval, performance under hosted load, or Production readiness. **Staging remains BLOCKED; Production remains NO-GO.**

## Contract-operation replica-set evidence from the preceding task

The preceding reliability task reported 11/11 scenarios completed against an isolated, disposable three-member MongoDB 8.0 replica set using the locally cached image with `--pull=never`; the focused `tests/unit/contract-operations.test.ts` suite reported 48/48 passing. The scope covered response loss after commit, client/application interruption and restart, primary interruption, driver-level unknown-commit handling, duplicate replay, quota contention, and recovery-worker lease interruption/expiry. Treat an actual lost HTTP response after commit as separate evidence from a driver error labeled `UnknownTransactionCommitResult`; they prove different behavior. These results were not repeated in this handoff. The detailed scenario transcript is not stored in the repository, so this summary is historical local evidence and does not independently attest each injection method. No hosted staging or Production evidence follows from it.
