# Nitisara final production deployment and qualification

**Evidence-log status:** This report preserves historical snapshots. The [controlled blocker register](CONTROLLED_BLOCKER_CLOSURE.md) owns the current Vercel access outcome and owner actions alongside the [staging qualification plan](STAGING_DEPLOYMENT_AND_QUALIFICATION.md). The last recorded Vercel snapshot reported Production Ready from `main` at the expected SHA and a Node `26.x` deployment because that deployed SHA's `package.json` range allowed Node 26 and overrode the project Node `22.x` setting. Those deployment, runtime, and project-setting observations are historical and were not reverified on 2026-12-11 because the authenticated session could not access the linked team/project. The dirty local Node 22 engine change remains undeployed. The exact closure plan is in [Vercel runtime and deployment closure](CONTROLLED_BLOCKER_CLOSURE.md#vercel-runtime-and-deployment-closure). Other provider observations below remain historical unless explicitly identified as current.

## Release decision

**NO-GO — one or more critical checks remain.** The last recorded Vercel snapshot reported Production Ready on `main`, a deployed Node `26.x` runtime, and a Preview view without custom app variables or a custom domain. None of those Vercel details was reverified on 2026-12-11: the authenticated session showed only a personal Hobby scope, and the linked Nitisara team/project were inaccessible. The dirty local Node 22 engine change remains undeployed. Atlas and other provider observations retain the evidence scope and dates recorded in their sections. Staging isolation, hosted authentication, ownership, document generation, provider events, ingress controls, backup/restore, and rollback have not been qualified. Historical reports about the old Pages placeholder remain unverified and are not a rollback target.

This report distinguishes production observations from local tests and provider-level synthetic probes. Presence of a variable name does not prove its value is valid or that the deployed app can use it.

## A. Deployment identity (recorded observations; not current verification)

| Check | Status | Evidence |
| --- | --- | --- |
| Vercel project | HISTORICAL / NOT REVERIFIED | The last recorded observation identified `nitisara-contracts`, project ID `prj_4H0U4VcjRh36RC00YGxFUaS4zTXO`, under the visible `nitisara` team. |
| Vercel plan suitability | HISTORICAL / NOT REVERIFIED | The last recorded observation described the team as Hobby. Vercel's linked plan terms require an owner-approved eligible plan for commercial use; no paid change was made in that recorded review. [Plan terms](https://vercel.com/docs/plans/hobby), [fair use](https://vercel.com/docs/limits/fair-use-guidelines). |
| GitHub integration | HISTORICAL / NOT REVERIFIED | The last recorded observation showed the project connected to `chirag-suvarna/nitisara-contracts` with Production branch `main`. |
| Active production deployment | HISTORICAL / NOT REVERIFIED | The last recorded observation identified deployment `dpl_2UMuySn3F9WkEzugburcv5ixRDXH`, `https://nitisara-contracts-u4a1t876z-nitisara.vercel.app`, state READY. |
| Actual deployed revision | HISTORICAL / NOT REVERIFIED | The last recorded observation identified branch `main`, commit `ef76db9382f83c945ef2590048bb75992b68a052`. It described only the committed tree; current deployment identity is not reverified. |
| Engineering revision deployed | HISTORICAL / NOT REVERIFIED | The last recorded review found the engineering worktree dirty and not deployed, with Production configured for `main`; current deployment configuration was not rechecked. |
| Project build settings | HISTORICAL / NOT REVERIFIED | The last recorded observation showed Next.js, repository root, `pnpm install --frozen-lockfile`, `pnpm build`, and project Node setting `22.x`. |
| Active function runtime/region | HISTORICAL / NOT REVERIFIED | The last recorded inspection reported Node `22.x` and function builds in `iad1`; exact patch, memory, and duration were unavailable. The current engineering `vercel.json` requests Mumbai `bom1`, but is not evidence of deployed settings. Atlas primary was reported in Mumbai; current region alignment is not reverified. |
| Production environment entries | HISTORICAL / NOT REVERIFIED | A prior local `.env.local` check passed name/format checks and limited provider probes; Supabase and Sentry checks failed. This did not establish deployed Vercel settings. See the historical owner-authorized probe table below. |
| Preview environment | HISTORICAL / NOT REVERIFIED | The last recorded inspection found no user-defined Preview variables. Current Preview configuration is not reverified; Preview cannot safely share Production credentials. |
| Missing expected configuration names | HISTORICAL / NOT REVERIFIED | Prior local `.env.local` validation passed; an earlier Vercel environment-name inspection omitted several runtime names. Neither observation establishes current deployed entries. |
| Observability access | BLOCKED BY CREDENTIALS | Vercel request/function log commands return HTTP 402 “Observability plan required.” Error rates, function CPU/RSS and runtime telemetry could not be inspected. |

### Historical CLI and account observations (NOT REVERIFIED)

| Tool/access | Status | Notes |
| --- | --- | --- |
| Vercel CLI | HISTORICAL / NOT REVERIFIED | A prior session was recorded as authenticated to account `nitisara` with a visible Hobby team. On 2026-12-11, the authenticated scope was personal Hobby `rohangarje333-6077`; no Nitisara team was visible and `/nitisara` returned 404. |
| Cloudflare cf CLI | VERIFIED | Authenticated to the intended zone/account; no credential or account email is included. Wrangler is not installed. |
| MongoDB Atlas CLI | VERIFIED | Authenticated, version 1.60.1. mongosh is not installed; the earlier read-only database connection used the Node driver. |
| GitHub CLI and Git transport | VERIFIED (read-only) | `gh` is authenticated as `chirag-suvarna` through the OS keyring with ADMIN repository access. `gh auth setup-git` configured GitHub CLI as the Git credential helper without a plaintext token. `git ls-remote` confirms only remote `main` at `ef76db9382f83c945ef2590048bb75992b68a052`; the engineering branch is absent. No commit or push was made. |
| Supabase CLI | VERIFIED (read-only) | Supabase CLI 3.4.0 lists active/healthy project Nitisara-Production, ref `hdbutqhllxxgrdvlqyqn`, region `ap-northeast-1`. The local repository is not linked; `supabase link` was not run. |
| Sentry CLI/API | FAILED | The installed `sentry` CLI/API access was rejected; `sentry-cli` is not installed and no release artifact was uploaded. |
| Resend CLI | NOT INSTALLED | Sender and template configuration were checked through provider access; no email was sent. |
| Upstash CLI | NOT TESTED | The `upstash` executable is installed, but its CLI login was not used; REST connectivity and a synthetic key lifecycle were verified separately. |
| Payment-provider CLIs | NOT INSTALLED | Stripe, Razorpay and PayPal CLI binaries are absent; read-only/sandbox API credential checks were used. No checkout or transaction was created. |

### Historical Production environment key inventory

The earlier 42-name listing and completeness claim have been superseded by the latest name-only inventory in the task-scoped matrix at the end of this report. In particular, do not treat an older row showing Upstash present as current: the latest listing lacks both required Upstash REST names. Production values and target scopes were not inspected or used in that snapshot. A prior listing reported no user-defined Preview variable names; current Preview configuration is NOT REVERIFIED.

## B. Domain, Cloudflare and ingress (historical observations; NOT REVERIFIED)

| Check | Status | Evidence |
| --- | --- | --- |
| Authoritative zone | VERIFIED | `nitisara.in` is active on Cloudflare nameservers. Public and authoritative DNS agree. |
| Apex and `www` records | VERIFIED | Both are DNS-only CNAMEs to `c5269b0f01d81eb1.vercel-dns-017.com`; this is the target reported by Vercel. Vercel marks both custom domains configured correctly. |
| HTTPS and redirect | VERIFIED | Apex and `www` certificates validate. Apex redirects to `www` with HTTP 308; no redirect loop was observed. Vercel serves the app because Cloudflare proxying is disabled. |
| Email and verification records | VERIFIED | MX, SPF, DKIM, DMARC, CAA and unrelated TXT verification records were preserved. No DNS change was made in this run. |
| Cloudflare CDN/WAF on app traffic | FAILED | DNS-only records bypass Cloudflare’s HTTP proxy, CDN and WAF. The zone has no custom firewall/rate-limit phase entrypoint configured for the application path. Cloudflare proxy state must not be enabled until the supported Cloudflare-to-Vercel forwarding and client-IP configuration is validated. [Vercel proxy guidance](https://vercel.com/kb/guide/can-i-use-a-proxy-on-top-of-my-vercel-deployment), [request headers](https://vercel.com/docs/headers/request-headers), [Cloudflare headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/). |
| Direct-origin restriction | FAILED | The stable `nitisara-contracts.vercel.app` alias is publicly reachable. Unique deployment aliases are protected, but the stable alias bypasses the custom-domain path. No origin allowlist or trusted-proxy enforcement was demonstrated. |
| Forwarded-IP spoof resistance | NOT TESTED | The actual Cloudflare-proxied chain is not active. Do not assume `X-Forwarded-For`, `X-Real-IP` or `CF-Connecting-IP` trust without testing the deployed chain. Vercel’s proxy-specific client IP forwarding has plan/configuration constraints. |
| Old Pages project | REQUIRES APPROVAL | `nitisara-preview` remains. `https://d5d0e419.nitisara-preview.pages.dev` still returns the old static placeholder and `/api/health` returns 404. Public application domains no longer point to it. Do not delete until the replacement passes the full cutover checklist. |
| Cloudflare account security | FAILED | Cloudflare account-level two-factor enforcement is disabled. Enable it through the account owner’s security process. |

The records below preserve two chronological DNS observations from prior provider checks. Their ordering records what those checks reported; no DNS/provider check was performed for this documentation update, and the later row is not a claim about current configuration.

| State | Name | Type | Target | Proxy | TTL |
| --- | --- | --- | --- | --- | --- |
| Previously recorded | `nitisara.in` | CNAME | `nitisara-preview.pages.dev` | Proxied | Auto |
| Previously recorded | `www.nitisara.in` | CNAME | `nitisara-preview.pages.dev` | Proxied | Auto |
| Later recorded snapshot | `nitisara.in` | CNAME | `c5269b0f01d81eb1.vercel-dns-017.com` | DNS only | Auto |
| Later recorded snapshot | `www.nitisara.in` | CNAME | `c5269b0f01d81eb1.vercel-dns-017.com` | DNS only | Auto |

A prior Cloudflare report listed Full SSL mode, Universal SSL, Always HTTPS, and minimum TLS 1.2. Those settings were not rechecked. If the app records remain DNS-only, TLS terminates at Vercel; the historical settings do not establish the current app-origin TLS path.

## C. Live application checks (historical observations; NOT REVERIFIED)

| Route/check | Status | Production observation |
| --- | --- | --- |
| `/api/health` | VERIFIED | HTTP 200 and `{ ok: true, service: "nitisara" }`. This route is liveness-only and does not prove database/provider readiness. |
| `/api/v1` | VERIFIED | HTTP 200 with service `nitisara`, version `v1`. |
| Homepage | FAILED | HTTP 200, but three `www` observations had TTFB about 10.55–11.51 seconds and total time about 11.3–12.0 seconds. The response is not evidence of a healthy product workflow. |
| `/contracts`, `/pricing`, `/faq` | FAILED | HTTP 200, but responses contain temporary-unavailability content; observed TTFB was about 6.7–7.0 seconds. |
| `/how-it-works` | NOT TESTED | HTTP 200 and no generic temporary-unavailability marker in the sampled response; route content and SEO behavior were not exhaustively reviewed. |
| Sitemap and robots | VERIFIED | `/sitemap.xml` and `/robots.txt` returned HTTP 200. Canonical/SEO correctness was not fully validated. |
| Login, logout, OTP and OAuth callback | NOT TESTED | No approved hosted test account was available. No production OTP or OAuth flow was exercised. |
| Profile, contract create/edit/list/pagination, preview/download | NOT TESTED | No production account or synthetic account workflow was exercised. |
| Advisor/admin authorization, cross-account isolation | NOT TESTED | No hosted authorization workflow was exercised. |
| Rate limits, request bounds and API error behavior | NOT TESTED | Source/local tests pass, but no hosted request matrix was run. |
| API latency/error rate | BLOCKED BY CREDENTIALS | Vercel telemetry endpoints returned HTTP 402. Public route timings above are direct observations, not a full latency distribution. |

The observed temporary-unavailability responses establish a production defect but not its root cause. Database connectivity is a candidate because these pages read the active catalogue, but the hidden environment values and unavailable function logs prevent attributing the failure to MongoDB or another dependency.

## D. MongoDB (historical provider observations; current state NOT REVERIFIED)

| Check | Status | Evidence |
| --- | --- | --- |
| Configured target identity | VERIFIED | Existing configured environment resolves to Atlas cluster `Nitisara`, M0, AWS Mumbai (`AP_SOUTH_1`), three-member replica set, MongoDB 8.0.39, database `nitisara-production`. Credentials and URI are intentionally omitted. |
| Local configured-driver connectivity | VERIFIED | A previous read-only Node driver probe connected to the configured target. This does not prove connectivity from the Vercel function. |
| Vercel-to-Mongo connectivity | NOT TESTED | Production pages are degraded and deployment telemetry is inaccessible; no authenticated app operation established the deployed connection. |
| Backup / restore path | FAILED | Atlas automated backups and PITR are disabled; snapshot count is zero. No restore was verified. Optional M0 backup is a paid Atlas feature and requires owner approval/payment configuration. [MongoDB M0 backup documentation](https://www.mongodb.com/docs/atlas/backup/cloud-backup/free-cluster-backup/). |
| Schema version and ledger | FAILED — HISTORICAL V2 OBSERVATION | That target check reported `schemaMigrations` version 2 and missing ledger evidence. Current source requires schema v3 and `contractOperations`; the historical v2 result does not qualify the current schema or target. |
| Migration | REQUIRES APPROVAL | No migration was run. Do not run `pnpm mongo:migrate` until an owner-approved restorable backup is complete, target identity is reconfirmed, and preflight passes. |
| Historical profile preflight | VERIFIED | Prior read-only preflight found no incompatible `subEnd` values. This is not a backup or migration authorization substitute. |
| Validators, indexes and query plans | NOT TESTED | Production schema declarations and representative production `executionStats` have not been validated. Local disposable MongoDB tests are not production proof. |
| Connections, CPU and utilization | NOT TESTED | No provider/application telemetry was available for production pool utilization or database resource measurements. |

An engineering fix was made in `src/lib/mongo/schema.ts`: listCollections validator metadata can contain BSON numeric wrappers when `promoteValues:false`; comparison now normalizes only those numeric values for schema equality. A regression test covers that exact decoding mode. This does not alter the production database.

## E. Redis, R2 and other integrations

| Integration | Status | Evidence |
| --- | --- | --- |
| Upstash Redis | VERIFIED (provider probe) | Authenticated PING and namespaced synthetic SET/GET/TTL/DEL passed. TTL was 59 seconds; local-runner round trips were about 319–325 ms. Test key was deleted. This is not Vercel latency or app cache-hit/invalidation testing. |
| Application cache and rate limiter | NOT TESTED | No deployed authenticated application path was used to verify cache hit/miss, invalidation, single-flight, limiter outage handling or identity spoof resistance. |
| Cloudflare R2 privacy | VERIFIED (configuration) | Public `r2.dev` access is disabled. Synthetic upload, HEAD, streamed read, signed URL checks and delete passed; the synthetic object was removed and absence verified. |
| R2 app ownership and download paths | NOT TESTED | Deployed owner isolation, cross-user denial, and PDF response streaming were not exercised. Customer objects were not read or deleted. |
| Supabase configuration | PARTIALLY VERIFIED | Hosted project Nitisara-Production (`hdbutqhllxxgrdvlqyqn`, `ap-northeast-1`) is active/healthy; Google OAuth and SMS are enabled, while Microsoft `azure` and Apple are absent. Production URL/callback/template/session behavior and app session refresh were not end-to-end tested. |
| Turnstile | PARTIALLY VERIFIED | A synthetic invalid token was rejected. No real challenge or approved test account was used. Source sends only `secret` and `response`; no `remoteip` is sent. |
| Stripe / PayPal / Razorpay | PARTIALLY VERIFIED | Sandbox configuration/credential checks passed for Stripe and PayPal; Razorpay API sandbox credentials passed. No checkout or event was created. Razorpay webhook registration is unverified. The value of production `BILLING_MODE` was not inspected. |
| Webhook ledger and provider delivery | NOT TESTED | Production ledger is absent. No sandbox event, duplicate, retry, reversal, signature or subscription transition was exercised against the deployment. |
| QStash | FAILED | Provider API returned no configured destinations or schedules. Signed delivery, retry and idempotency were not tested. |
| Vercel Cron | PARTIALLY VERIFIED | Deployment configuration contains `/api/cron` at `0 0 * * *`. No scheduled execution or authorized invocation was observed. |
| Resend | VERIFIED (configuration only) | Sender domain and published template variables matched the app contract. No email was sent. |
| Sentry | NOT TESTED | Earlier access was rejected. The latest name-only inventory shows `SENTRY_AUTH_TOKEN` by name but lacks `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, and `SENTRY_RELEASE`; no runtime event or source-map upload was verified. |

## F. PDF worker and performance

| Check | Status | Evidence |
| --- | --- | --- |
| Deployed worker entry/lifecycle | NOT TESTED | No production PDF request was run. The deployment metadata reports Node 22.x in `iad1`; the exact patch, worker bundle execution, function memory and worker lifecycle were not verified. Engineering source pins Node 22.18.0 and contains a bounded two-worker pool with up to 48 queued jobs per runtime. |
| Local worker load profile | VERIFIED (local only) | Node 22.18.0, synthetic 48-section documents, concurrency 1/2/5/10/25: no failures, rejections or restarts; max observed RSS `422,592,512` bytes at concurrency 25; p99 latency `576.89 ms`. This is not a Vercel measurement. |
| Aggregate serverless capacity | NOT TESTED | Pool limits are per runtime and multiply with instance count. Instance count, worker memory, CPU, queue saturation and event-loop delay in Vercel are unknown. |
| Production worker load test | REQUIRES APPROVAL | Perform only after an isolated staging environment, approved test account and actual function memory limit are confirmed. Stop at the requested gradual concurrency stages if resource/error thresholds are exceeded. |
| Database query performance | NOT TESTED | Production query plans and execution times were not collected. The local high-cardinality overview benchmark remains near its timeout budget and should not be treated as production evidence. |

## G. Security findings

| Finding | Status | Remediation |
| --- | --- | --- |
| Commercial service on Hobby team | FAILED | Move/transfer the project to an owner-approved Pro or Enterprise team before production service. |
| Production branch is `main`; engineering source is not deployed | FAILED | Review the engineering diff, re-authenticate GitHub CLI, then push only the reviewed engineering branch after a safe preview environment is prepared. Do not change `main`. |
| Node runtime mismatch | FAILED | Keep `engines.node` restricted to `^22.18.0`, redeploy reviewed source and verify the actual function runtime reports Node 22. |
| Cloudflare WAF/CDN bypass | FAILED | Establish a supported Cloudflare proxy-to-Vercel configuration and test client-IP handling, or obtain explicit acceptance of DNS-only exposure. Do not blindly proxy traffic. |
| Direct Vercel alias remains reachable | FAILED | Restrict/retire the stable alias or enforce host/origin policy after verifying Vercel-supported controls. Test bypass from outside the custom domains. |
| Forwarded headers and rate-limit identity | NOT TESTED | Test spoofed XFF/X-Real-IP/Origin/Host through the actual trusted ingress chain before relying on them. |
| Cloudflare account 2FA enforcement disabled | FAILED | Enable account-level MFA through the owner’s Cloudflare security administration. |
| Sentry sensitive-field scrubbing | NOT TESTED | Confirm production Sentry filters with controlled staging events before release. |
| SLA legal approval | REQUIRES APPROVAL | Keep unsigned SLA drafting and persistence gates enabled until documented legal sign-off resolves the outstanding handover decisions. |

No real payment/refund, customer email, customer-document read/delete, migration, DNS write or Pages deletion was performed in this verification.

## H. Tests and build

This is the initial local test snapshot. Its counts are superseded by the current local verification and persistent-staging evidence in the task-scoped section at the end of this report.

| Command | Result |
| --- | --- |
| `bash scripts/final-check.sh` | PASS — 517 Node unit/edge tests; Vitest 4 files / 5 tests; Go test packages passed; final script returned `FINAL_CHECK_OK`. |
| `pnpm typecheck` | PASS. |
| `pnpm test:e2e` | PASS — 30 Playwright scenarios and 22 visual/protected scenarios (52 total), local loopback only. |
| `pnpm test:mutation` | EXIT 0 WITH SURVIVORS — 3,900 mutants across 19 files: 3,253 killed, 558 survived, 39 timed out, 49 uncovered, 1 generated-mutant runtime error. The Stryker configuration has no break threshold; survivors/timeouts remain review debt and are not evidence of hosted correctness. |
| `pnpm audit --audit-level=low` | PASS — no known vulnerabilities. |
| `go test -race ./services/go/... ./tests/go/...` | PASS — all Go test packages passed; packages without tests were reported as such. |
| `go vet ./services/go/... ./tests/go/...` | PASS. |
| `go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.7` | PASS — no workflow diagnostics. |
| `git diff --check` | PASS after the final documentation and working-tree snapshot edits. |
| `pnpm build` | PASS locally with Node 22.18.0 and frozen dependencies. The required preflight passed. Client JavaScript measured 2,079,297 bytes / 2,097,152-byte total budget; largest chunk 481,808 / 768,000 bytes. Output was isolated under ignored `.next-verification/release`. This is not the deployed build. |

## I. Git state

The current branch is `codex/nitisara-contracts-engineering`. `HEAD`, `main` and `origin/main` remain `ef76db9382f83c945ef2590048bb75992b68a052`. GitHub CLI authentication is invalid, so no branch push was possible. No files are staged; no commit, push, merge or main change was made. The exact final status is listed in the Git section below.

## J. Required release blockers and remediation

1. **Vercel plan:** owner moves the project to a commercial Pro/Enterprise team; confirm the project owner and billing authorization.
2. **Reviewed source:** complete code/document review, restore GitHub CLI authentication, and push only the engineering branch. Verify Vercel builds that exact commit; do not deploy the current dirty worktree.
3. **Safe preview:** configure isolated preview MongoDB, Redis namespace, R2 bucket/prefix, Supabase test project/host allowlist, Turnstile hostname, payment sandbox, Sentry environment, cron secrets and site URL. The last recorded review found zero Preview variables; current state is **NOT REVERIFIED**.
4. **Runtime and region:** deploy the pinned Node 22 branch, confirm the actual runtime and use Mumbai `bom1` only after matching the database primary and function requirements.
5. **MongoDB recovery:** owner approves backup cost/configuration, create and verify a restorable backup, then rerun migration preflight and apply the existing additive migration. Verify schema v3, its validators/indexes, the `contractOperations` ledger, and the webhook ledger afterward.
6. **Production application health:** enable authorized Vercel telemetry access and resolve slow/degraded catalogue/pricing responses before claiming readiness.
7. **Ingress:** configure supported Cloudflare proxy/WAF and origin restrictions, then prove trusted client identity and rate-limit behavior through both the custom domain and direct origin.
8. **Hosted workflows:** use approved test accounts and synthetic records to qualify OTP/OAuth/session, ownership, contract CRUD, pagination, PDF preview/download, admin/advisor, account deletion, and private R2.
9. **Providers:** verify sandbox checkout and webhook signatures/idempotency/reversals, QStash delivery, cron execution, Resend test recipient configuration and Sentry release/source-map ingestion.
10. **PDF capacity:** run the gradual 1/2/5/10/25 staging test within real platform memory limits; record worker restarts, queue depth, RSS, heap, CPU, event-loop delay and p50/p95/p99.
11. **Legal/rollback:** obtain legal SLA sign-off and exercise the Vercel rollback procedure. Keep the old Pages project until every cutover gate passes; then remove only `nitisara-preview`.

## Release recommendation

**NO-GO — one or more critical checks remain.** A healthy liveness endpoint and local test suite do not satisfy the missing commercial-plan, database-recovery, hosted-auth/authorization, ingress, document, webhook, PDF-capacity, legal-approval and rollback gates.

### Exact `git status --short --branch --untracked-files=all` output

```text
## codex/nitisara-contracts-engineering
 M .env.example
 M .github/workflows/ci.yml
 M .gitignore
 M AGENTS.md
 M CONTRIBUTING.md
 M README.md
 M SECURITY.md
 M docs/IMPLEMENTATION.md
 M next.config.ts
 D package-lock.json
 M package.json
 M playwright.config.ts
 M pnpm-lock.yaml
 M pnpm-workspace.yaml
 M scripts/check-infra.ts
 M scripts/final-check.sh
 M scripts/seed-product-content.ts
 M scripts/sentry-cli.ts
 M src/app/api/graphql/route.ts
 M src/app/api/v1/admin/overview/route.ts
 M src/app/api/v1/admin/users/route.ts
 M src/app/api/v1/billing/checkout/route.ts
 M src/app/api/v1/billing/webhook/[provider]/route.ts
 M src/app/api/v1/contracts/file/route.ts
 M src/app/api/v1/contracts/review/route.ts
 M src/app/api/v1/contracts/route.ts
 M src/app/api/v1/sla-intake/route.ts
 M src/app/api/v1/templates/route.ts
 M src/app/api/v1/turnstile/siteverify/route.ts
 M src/app/page.tsx
 M src/components/product/admin-overview.tsx
 M src/components/product/admin-ui.tsx
 M src/components/product/admin-users.tsx
 M src/components/product/admin-views.tsx
 M src/components/product/app-shell.tsx
 M src/components/product/client-api.ts
 M src/components/product/library-filters.ts
 M src/components/product/library-views.tsx
 M src/components/product/payment-history.tsx
 M src/components/product/templates-view.tsx
 M src/components/seo/nitisara-landing.tsx
 M src/lib/billing/webhook-events.ts
 M src/lib/cloudflare/turnstile.ts
 M src/lib/config/public-props.ts
 M src/lib/config/sentry-check.ts
 M src/lib/contracts/document.ts
 M src/lib/contracts/overview.ts
 M src/lib/contracts/pdf.ts
 M src/lib/contracts/records.ts
 M src/lib/graphql/schema.ts
 M src/lib/mongo/migration.ts
 M src/lib/mongo/options.ts
 M src/lib/mongo/store.ts
 M src/lib/seo/product-content.ts
 M src/lib/supabase/client.ts
 M src/lib/supabase/proxy.ts
 M src/lib/supabase/server.ts
 M src/lib/upstash/redis.ts
 M src/sentry.server.config.ts
 M stryker.config.mjs
 M tests/edge/integration-props.test.ts
 M tests/unit/auth-recent.test.ts
 M tests/unit/billing-webhooks.test.ts
 M tests/unit/contracts-domain.test.ts
 M tests/unit/graphql-schema.test.ts
 M tests/unit/integration-props.test.ts
 M tests/unit/library-views.test.ts
 M tests/unit/mongo-migration.test.ts
 M tests/unit/mongo-options.test.ts
 M tests/unit/playwright-dist-dir.test.ts
 M tests/unit/pnpm-store-layout.test.ts
 M tests/unit/production-readiness.test.ts
 M tests/unit/project-slug.test.ts
 M tests/unit/sentry-cli-fallback.test.ts
 M tests/visual/playwright.config.ts
 M tests/visual/protected.spec.ts
 M tsconfig.json
 M vercel.json
?? PERF.md
?? docs/architecture/API_GATEWAY.md
?? docs/architecture/AUTHENTICATION_AND_COOKIES.md
?? docs/architecture/BACKGROUND_JOBS.md
?? docs/architecture/CACHING_AND_REDIS.md
?? docs/architecture/MONGODB_AND_PAGINATION.md
?? docs/architecture/STORAGE_AND_PDF.md
?? docs/architecture/SYSTEM_ARCHITECTURE.md
?? docs/audits/NITISARA_ENGINEERING_AUDIT.md
?? docs/implementation/IMPLEMENTATION_TRACKER.md
?? docs/operations/DEPLOYMENT_AND_ROLLBACK.md
?? docs/operations/DOMAIN_AND_ORIGIN_VERIFICATION.md
?? docs/operations/FINAL_DEPLOYMENT_REPORT.md
?? docs/operations/FINAL_PRODUCTION_DEPLOYMENT.md
?? docs/operations/FINAL_RELEASE_HANDOVER.md
?? docs/operations/PRODUCTION_ENVIRONMENT_IDENTITY.md
?? docs/operations/PRODUCTION_READINESS.md
?? docs/operations/PRODUCTION_VERIFICATION_REPORT.md
?? docs/operations/STAGING_DEPLOYMENT_AND_QUALIFICATION.md
?? docs/performance/OPTIMIZATION_REPORT.md
?? docs/performance/PERFORMANCE_BASELINE.md
?? docs/security/SECURITY_REVIEW.md
?? scripts/clean-playwright-types.d.mts
?? scripts/clean-playwright-types.mjs
?? scripts/migrate-mongo.ts
?? scripts/playwright-dist.cjs
?? scripts/playwright-dist.d.cts
?? scripts/profile-pdf-worker.ts
?? src/components/product/app-shell-loader.tsx
?? src/lib/cloudflare/turnstile-request.ts
?? src/lib/contracts/overview-stream.ts
?? src/lib/contracts/pdf-worker-entry.mts
?? src/lib/contracts/pdf-worker.ts
?? src/lib/http/security-headers.ts
?? src/lib/mongo/contract-list.ts
?? src/lib/mongo/overview-projection.ts
?? src/lib/mongo/pagination.ts
?? src/lib/mongo/schema.ts
?? src/lib/mongo/webhook-events.ts
?? src/lib/perf/cache-telemetry.ts
?? src/lib/supabase/cookie-options.ts
?? src/lib/upstash/app-cache.ts
?? src/lib/upstash/cache-core.ts
?? src/lib/upstash/cache-keys.ts
?? src/lib/upstash/redis-options.ts
?? tests/unit/auth-cookie-options.test.ts
?? tests/unit/cache-aside.test.ts
?? tests/unit/cache-keys.test.ts
?? tests/unit/cache-metrics.test.ts
?? tests/unit/client-api.test.ts
?? tests/unit/mongo-pagination.test.ts
?? tests/unit/mongo-schema.test.ts
?? tests/unit/mongo-webhook-events.test.ts
?? tests/unit/overview-projection.test.ts
?? tests/unit/redis-timeout.test.ts
?? tests/unit/security-headers.test.ts
?? tests/unit/typescript-inputs.test.ts
```


## Follow-up NO-GO remediation state

### Starting tree and path inventory

At task start, the branch was `codex/nitisara-contracts-engineering` at `ef76db9382f83c945ef2590048bb75992b68a052`; `main` and `origin/main` were at the same SHA. The unstaged inventory contained 77 modified tracked paths, one deleted tracked path (`package-lock.json`), 57 untracked paths, and no staged paths. Those changes predated this task. The path-level inventory above records every tracked and untracked path; classification was: application source and UI, tests/CI, build and environment configuration, operations/architecture/security/performance documentation, and migration/performance/test tooling. The deleted npm lockfile was part of the pre-existing pnpm transition. No ignored files were staged or opened for value inspection. Existing ignored local state (`.env.local`, `.vercel`, `.next*`, `.stryker-tmp`, `node_modules`, Supabase temp state, and TypeScript build info) was preserved.

Follow-up changes include the session-aware public home content selector, bounded cache/source-compute telemetry, staff and provider-input boundary scenarios, Stryker sandbox secret-file exclusions, and the corresponding existing guidance/operations/performance documentation. None of the source changes is deployed. No environment values were printed or modified. During an early mutation attempt, Stryker copied `.env.local` into two temporary sandboxes before the exclusion was added. Neither copy was opened or printed. The two exact `.env.local` copies were removed; the original `.env.local` was untouched. Subsequent mutation runs used the exclusion and a task-specific output directory. The regression test checks that configuration.

### GitHub and Vercel recheck

| Check | Status | Evidence / next step |
| --- | --- | --- |
| GitHub CLI authentication | VERIFIED | Current CLI identity is `chirag-suvarna`; repository access is ADMIN. No credential material was displayed. |
| Remote branch | BLOCKED | `origin` has `main` only at the shared starting SHA; the engineering branch does not exist remotely and has not diverged. |
| Vercel account/team | ACCESS UNAVAILABLE | Local `.vercel/project.json` links this repository to `nitisara-contracts`, team ID `team_H6n6ODTwl6ryU066MJy5CEMq`, and project ID `prj_4H0U4VcjRh36RC00YGxFUaS4zTXO`; prior documents identify repository `chirag-suvarna/nitisara-contracts` and team name `nitisara`. These are local/historical identifiers, not current provider confirmation. The 2026-12-11 authenticated session showed only personal Hobby scope `rohangarje333-6077`; `/nitisara` returned 404. |
| Vercel Preview | INACCESSIBLE / UNVERIFIABLE | The earlier zero-variable Preview observation is historical. Current Preview settings, deployment metadata, and logs could not be accessed. Preview cannot reuse Production credentials or stores. |
| Commercial plan eligibility | OWNER CONFIRMATION REQUIRED | Historical documentation described the Nitisara team as Hobby, but current plan eligibility could not be verified because the linked project was inaccessible. The owner must confirm an eligible commercial plan before any hosted action. No purchase or upgrade was made. [Hobby plan](https://vercel.com/docs/plans/hobby), [fair-use limits](https://vercel.com/docs/limits/fair-use-guidelines). |
| Push/deployment | NOT DONE | Pushing the connected engineering branch would invoke the Preview Git integration. It was withheld until the commercial-plan gate and isolated Preview environment are resolved. No commit, push, deployment, production change, or `main` modification occurred. |

### Public-page remediation

Historical Production response timings remain as recorded in section C and `docs/performance/OPTIMIZATION_REPORT.md`. The specific runtime root cause is still unconfirmed: the deployed environment’s database identity was not proven to match the previously inspected local Atlas candidate, and Vercel observability returned HTTP 402. Engineering source now resolves session state before choosing product content. Anonymous/unavailable sessions use the already validated public Redis cache-aside path; authenticated sessions continue to use direct billing-store reads so cached public data cannot make the account store appear healthy. Public cache telemetry now records bounded Redis operation and source-compute durations/outcomes with fixed labels. These changes have focused local tests/typecheck but no hosted before/after measurement.

| Route group | Prior Production evidence | Current local Playwright result | Engineering Preview after-change evidence |
| --- | --- | --- | --- |
| `/` | HTTP 200; TTFB 10.55–11.51 s; total 11.3–12.0 s | Guest landing, auth states, sections, carousel, and local intake scenarios passed; no HTTP timing sample recorded | NOT TESTED — Preview blocked |
| `/contracts`, `/pricing`, `/faq` | HTTP 200 with explicit unavailable copy; sampled TTFB about 6.7–7.0 s | Public discovery rendering and pricing-flow assertions passed with provider values blank; no Mongo/Redis health or timing measured | NOT TESTED — Preview blocked |
| `/how-it-works` | HTTP 200, no generic unavailable marker in one sampled body; route latency not retained | Public product preview and responsive route assertions passed locally; no timing sample recorded | NOT TESTED — Preview blocked |
| Category/template detail routes | No qualifying Production samples retained | Independent public-route and template-query scenarios passed in local fixtures; no backend dependency measured | NOT TESTED — Preview blocked |
| `/sitemap.xml`, `/robots.txt` | Both HTTP 200; timing/SEO assertions not retained | Crawl-directive scenario passed locally; no route timing recorded | NOT TESTED — Preview blocked |

The application’s public discovery pages are dynamic server-rendered routes. The shared loader uses a request memo and a Redis cache with its existing namespace, jittered TTL, payload limit and invalidation; failed cache reads fall back to MongoDB, and unavailable source data is not cached as a valid catalogue. Sitemap uses the same content loader; robots is independent and has no database dependency. No dedicated `/products` or `/store` page exists. The observed Production response-time group did not retain route-by-route percentiles or dependency spans.

### Database gate and hosted qualification

The earlier Atlas observation identified the configured target and reported no verified backup/PITR snapshot; current provider state is **NOT REVERIFIED**. No billable option, migration, or Production data operation was performed in the qualification described by that historical entry. The schema-v2 result is historical; current source requires v3 and a `contractOperations` ledger. The v3 target migration, validators/indexes, restore, and transaction behavior remain unqualified pending an owner-approved restorable backup and isolated test.

Hosted auth/OAuth, document ownership, PDF worker resources, Redis app behavior, R2 authorization, sandbox checkout/webhook delivery, Resend test-recipient delivery, QStash, cron and Sentry ingestion remain NOT TESTED or BLOCKED as scoped above. Previous provider-level synthetic checks do not substitute for hosted application workflows. No Production DNS change, Pages deletion, real payment/refund, customer email, or customer-document operation occurred.

### Release decision

**NO-GO — one or more critical checks remain.** Remediation must first obtain an owner-approved Vercel plan eligible for this commercial app and isolated Preview environment; then review and publish the engineering branch, deploy and prove the exact Preview commit, run hosted workflows/telemetry, obtain and validate a restorable Atlas backup before migration, and exercise rollback. Production stays on the existing `main` deployment.

### Final local qualification

These checks ran with Node.js 22.18.0 and pnpm 12.23.0. Provider credentials were absent from test processes; the build wrapper masked all variable names found in root `.env*` files before running `pnpm build`.

| Check | Result |
| --- | --- |
| `pnpm install --frozen-lockfile` | PASS, exit 0 |
| `bash scripts/final-check.sh` | PASS, exit 0 — 551 Node unit/edge tests, 5 Vitest tests in 4 files, email refusal guard, Go package tests |
| `pnpm typecheck` | PASS, exit 0 |
| `pnpm test:e2e` | PASS, exit 0 — 30 functional and 22 protected desktop/phone scenarios on the credential-free loopback app |
| `pnpm build` | PASS, exit 0 — 2,079,322 bytes across 40 JavaScript files; largest file 481,787 bytes; aggregate budget headroom 17,830 bytes |
| `pnpm audit --audit-level=low` | PASS, exit 0 — no known vulnerabilities reported |
| `go test -race ./services/go/... ./tests/go/...` | PASS, exit 0 |
| `go vet ./services/go/... ./tests/go/...` | PASS, exit 0 |
| `go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.7` | PASS, exit 0 |
| `git diff --check` | PASS, exit 0 |

The first credential-minimized `scripts/final-check.sh` attempt exited 1 because Go was not on its explicit `PATH`; it was rerun with the installed Go toolchain and exited 0. The first typecheck caught an ES2018-only regex flag in the new config test while the project targets ES2017; that assertion was corrected, and the final typecheck and final-check both passed. `actionlint` was not installed as a standalone binary; the pinned Go invocation above passed.

These are local code and fixture results. They do not establish Preview/Production response status, TTFB, total duration, cache-hit rate, MongoDB query timing, application-to-Redis/R2 connectivity, hosted authentication, or Vercel worker limits. The only measured deployed route samples remain the historical Production observations in the table above. No valid before/after hosted comparison exists.

### Mutation analysis

The latest complete Stryker run exited 0 across 3,999 mutants: 3,498 killed, 459 survived, 32 timed out, 9 uncovered, and one invalid generated mutant. The Stryker report records 88.29% overall and 88.49% among covered mutants; mutation quality remains FAIL because survivors, timeouts, uncovered cases, and an invalid mutant remain. Per-module counts and survivor/timeout classifications are in [the performance baseline](../performance/PERFORMANCE_BASELINE.md). No threshold or exclusion was weakened.

### Terminal Git state

At this earlier recorded snapshot, the worktree contained 81 modified tracked paths, one deleted tracked path, and 59 untracked paths. The later final inventory below supersedes that snapshot. All paths remained unstaged.

```text
## codex/nitisara-contracts-engineering
 M .env.example
 M .github/workflows/ci.yml
 M .gitignore
 M AGENTS.md
 M CONTRIBUTING.md
 M README.md
 M SECURITY.md
 M docs/IMPLEMENTATION.md
 M next.config.ts
 D package-lock.json
 M package.json
 M playwright.config.ts
 M pnpm-lock.yaml
 M pnpm-workspace.yaml
 M scripts/check-infra.ts
 M scripts/final-check.sh
 M scripts/seed-product-content.ts
 M scripts/sentry-cli.ts
 M src/app/api/graphql/route.ts
 M src/app/api/v1/admin/overview/route.ts
 M src/app/api/v1/admin/users/route.ts
 M src/app/api/v1/billing/checkout/route.ts
 M src/app/api/v1/billing/webhook/[provider]/route.ts
 M src/app/api/v1/contracts/file/route.ts
 M src/app/api/v1/contracts/review/route.ts
 M src/app/api/v1/contracts/route.ts
 M src/app/api/v1/sla-intake/route.ts
 M src/app/api/v1/templates/route.ts
 M src/app/api/v1/turnstile/siteverify/route.ts
 M src/app/page.tsx
 M src/components/product/admin-overview.tsx
 M src/components/product/admin-ui.tsx
 M src/components/product/admin-users.tsx
 M src/components/product/admin-views.tsx
 M src/components/product/app-shell.tsx
 M src/components/product/client-api.ts
 M src/components/product/library-filters.ts
 M src/components/product/library-views.tsx
 M src/components/product/payment-history.tsx
 M src/components/product/templates-view.tsx
 M src/components/seo/nitisara-landing.tsx
 M src/lib/auth/shell.ts
 M src/lib/billing/webhook-events.ts
 M src/lib/cloudflare/turnstile.ts
 M src/lib/config/public-props.ts
 M src/lib/config/sentry-check.ts
 M src/lib/contracts/document.ts
 M src/lib/contracts/overview.ts
 M src/lib/contracts/pdf.ts
 M src/lib/contracts/records.ts
 M src/lib/graphql/schema.ts
 M src/lib/mongo/migration.ts
 M src/lib/mongo/options.ts
 M src/lib/mongo/store.ts
 M src/lib/seo/product-content.ts
 M src/lib/supabase/client.ts
 M src/lib/supabase/proxy.ts
 M src/lib/supabase/server.ts
 M src/lib/upstash/redis.ts
 M src/sentry.server.config.ts
 M stryker.config.mjs
 M tests/edge/integration-props.test.ts
 M tests/unit/auth-intent.test.ts
 M tests/unit/auth-recent.test.ts
 M tests/unit/billing-stripe.test.ts
 M tests/unit/billing-webhooks.test.ts
 M tests/unit/contracts-domain.test.ts
 M tests/unit/graphql-schema.test.ts
 M tests/unit/integration-props.test.ts
 M tests/unit/library-views.test.ts
 M tests/unit/mongo-migration.test.ts
 M tests/unit/mongo-options.test.ts
 M tests/unit/playwright-dist-dir.test.ts
 M tests/unit/pnpm-store-layout.test.ts
 M tests/unit/production-readiness.test.ts
 M tests/unit/project-slug.test.ts
 M tests/unit/sentry-cli-fallback.test.ts
 M tests/unit/staff-access.test.ts
 M tests/visual/playwright.config.ts
 M tests/visual/protected.spec.ts
 M tsconfig.json
 M vercel.json
?? PERF.md
?? docs/architecture/API_GATEWAY.md
?? docs/architecture/AUTHENTICATION_AND_COOKIES.md
?? docs/architecture/BACKGROUND_JOBS.md
?? docs/architecture/CACHING_AND_REDIS.md
?? docs/architecture/MONGODB_AND_PAGINATION.md
?? docs/architecture/STORAGE_AND_PDF.md
?? docs/architecture/SYSTEM_ARCHITECTURE.md
?? docs/audits/NITISARA_ENGINEERING_AUDIT.md
?? docs/implementation/IMPLEMENTATION_TRACKER.md
?? docs/operations/DEPLOYMENT_AND_ROLLBACK.md
?? docs/operations/DOMAIN_AND_ORIGIN_VERIFICATION.md
?? docs/operations/FINAL_DEPLOYMENT_REPORT.md
?? docs/operations/FINAL_PRODUCTION_DEPLOYMENT.md
?? docs/operations/FINAL_RELEASE_HANDOVER.md
?? docs/operations/PRODUCTION_ENVIRONMENT_IDENTITY.md
?? docs/operations/PRODUCTION_READINESS.md
?? docs/operations/PRODUCTION_VERIFICATION_REPORT.md
?? docs/operations/STAGING_DEPLOYMENT_AND_QUALIFICATION.md
?? docs/performance/OPTIMIZATION_REPORT.md
?? docs/performance/PERFORMANCE_BASELINE.md
?? docs/security/SECURITY_REVIEW.md
?? scripts/clean-playwright-types.d.mts
?? scripts/clean-playwright-types.mjs
?? scripts/migrate-mongo.ts
?? scripts/playwright-dist.cjs
?? scripts/playwright-dist.d.cts
?? scripts/profile-pdf-worker.ts
?? src/components/product/app-shell-loader.tsx
?? src/lib/auth/shell-content.ts
?? src/lib/cloudflare/turnstile-request.ts
?? src/lib/contracts/overview-stream.ts
?? src/lib/contracts/pdf-worker-entry.mts
?? src/lib/contracts/pdf-worker.ts
?? src/lib/http/security-headers.ts
?? src/lib/mongo/contract-list.ts
?? src/lib/mongo/overview-projection.ts
?? src/lib/mongo/pagination.ts
?? src/lib/mongo/schema.ts
?? src/lib/mongo/webhook-events.ts
?? src/lib/perf/cache-telemetry.ts
?? src/lib/supabase/cookie-options.ts
?? src/lib/upstash/app-cache.ts
?? src/lib/upstash/cache-core.ts
?? src/lib/upstash/cache-keys.ts
?? src/lib/upstash/redis-options.ts
?? tests/unit/auth-cookie-options.test.ts
?? tests/unit/cache-aside.test.ts
?? tests/unit/cache-keys.test.ts
?? tests/unit/cache-metrics.test.ts
?? tests/unit/client-api.test.ts
?? tests/unit/mongo-pagination.test.ts
?? tests/unit/mongo-schema.test.ts
?? tests/unit/mongo-webhook-events.test.ts
?? tests/unit/overview-projection.test.ts
?? tests/unit/redis-timeout.test.ts
?? tests/unit/security-headers.test.ts
?? tests/unit/stryker-config.test.ts
?? tests/unit/typescript-inputs.test.ts
```

**NO-GO.** Local checks pass, but production route health, eligible Preview deployment, hosted auth/ownership/PDF/webhooks, verified Atlas backup/restore and schema migration, ingress security, legal approval, and rollback proof remain unresolved.


## Recorded qualification evidence — provider state NOT REVERIFIED

### Branch and hosted deployment

- Local branch: `codex/nitisara-contracts-engineering`; local HEAD remains `ef76db9382f83c945ef2590048bb75992b68a052`.
- GitHub CLI authentication is available through the OS keyring. The remote currently exposes `main` only; the engineering branch does not exist remotely. No files were staged, committed, or pushed.
- The last recorded Vercel inspection reported project `nitisara-contracts` connected to the repository and production branch `main`, with a Hobby team; current state is **NOT REVERIFIED**. Confirm team eligibility and deployment settings through a separately authorized review before relying on this snapshot. No plan change was made in the recorded qualification.
- The last recorded Vercel inspection identified deployment `dpl_2UMuySn3F9WkEzugburcv5ixRDXH` serving `main` at `ef76db9382f83c945ef2590048bb75992b68a052`. It reported project/function region `iad1`, Preview with zero user-defined variables, and no engineering Preview deployment. Current deployment, region, and Preview state are **NOT REVERIFIED**.
- Production environment entry count is 42/47. The 33 required readiness names (32 group names plus `BILLING_MODE`) are present by name, but values and runtime connectivity were not verified. Missing optional/internal names are listed in the matrix; `SENTRY_AUTH_TOKEN` is not configured. It should be a minimum-scope CI build secret only if the release process uses source-map upload, not a Vercel runtime secret.

### Environment variable presence matrix

Statuses are key presence only; values are neither shown nor validated. The last recorded inventory reported Preview as unconfigured; current Preview settings are inaccessible and unverified. Local configuration contains 54 names overall; 45 example-contract names are nonempty. Production contains 42 of 47 example-contract names. No Production values are copied into Preview.

| Variable | Required | Local | Preview | Production | Sensitive |
| --- | --- | --- | --- | --- | --- |
| `ADMIN_EMAILS` | No / conditional | Present by name | Absent | Present by name | Yes |
| `BILLING_MODE` | Yes | Present by name | Absent | Present by name | No |
| `CLOUDFLARE_R2_ACCESS_KEY_ID` | Yes | Present by name | Absent | Present by name | Yes |
| `CLOUDFLARE_R2_BUCKET_NAME` | Yes | Present by name | Absent | Present by name | No |
| `CLOUDFLARE_R2_ENDPOINT` | Yes | Present by name | Absent | Present by name | No |
| `CLOUDFLARE_R2_SECRET_ACCESS_KEY` | Yes | Present by name | Absent | Present by name | Yes |
| `CLOUDFLARE_R2_TOKEN_NAME` | No / conditional | Present by name | Absent | Absent | No |
| `CRON_SECRET` | Yes | Present by name | Absent | Present by name | Yes |
| `LAWYER_EMAILS` | No / conditional | Absent / empty | Absent | Absent | Yes |
| `MONGODB_DB` | Yes | Present by name | Absent | Present by name | No |
| `MONGODB_URI` | Yes | Present by name | Absent | Present by name | Yes |
| `NEXT_DIST_DIR` | No / conditional | Absent / empty | Absent | Absent | No |
| `NEXT_PUBLIC_SENTRY_DSN` | Yes | Present by name | Absent | Present by name | No |
| `NEXT_PUBLIC_SITE_URL` | Yes | Present by name | Absent | Present by name | No |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | No / conditional | Present by name | Absent | Present by name | No |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Present by name | Absent | Present by name | No |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Present by name | Absent | Present by name | No |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Yes | Present by name | Absent | Present by name | No |
| `PAYPAL_ANNUAL_PLAN_ID` | Yes | Present by name | Absent | Present by name | No |
| `PAYPAL_CLIENT_ID` | Yes | Present by name | Absent | Present by name | No |
| `PAYPAL_CLIENT_SECRET` | Yes | Present by name | Absent | Present by name | Yes |
| `PAYPAL_MONTHLY_PLAN_ID` | Yes | Present by name | Absent | Present by name | No |
| `PAYPAL_WEBHOOK_ID` | Yes | Present by name | Absent | Present by name | No |
| `PROJECT_SLUG` | No / conditional | Present by name | Absent | Present by name | No |
| `QSTASH_CURRENT_SIGNING_KEY` | No / conditional | Present by name | Absent | Present by name | Yes |
| `QSTASH_NEXT_SIGNING_KEY` | No / conditional | Present by name | Absent | Present by name | Yes |
| `QSTASH_TOKEN` | No / conditional | Present by name | Absent | Present by name | Yes |
| `RAZORPAY_ANNUAL_PLAN_ID` | Yes | Present by name | Absent | Present by name | No |
| `RAZORPAY_KEY_ID` | Yes | Present by name | Absent | Present by name | No |
| `RAZORPAY_KEY_SECRET` | Yes | Present by name | Absent | Present by name | Yes |
| `RAZORPAY_MONTHLY_PLAN_ID` | Yes | Present by name | Absent | Present by name | No |
| `RAZORPAY_WEBHOOK_SECRET` | Yes | Present by name | Absent | Present by name | Yes |
| `RESEND_API_KEY` | Yes | Present by name | Absent | Present by name | Yes |
| `RESEND_FROM` | Yes | Present by name | Absent | Present by name | No |
| `RESEND_TEMPLATE_ID` | Yes | Present by name | Absent | Present by name | No |
| `SENTRY_AUTH_TOKEN` | No / conditional | Present by name | Absent | Absent | Yes |
| `SENTRY_DSN` | Yes | Present by name | Absent | Present by name | Yes |
| `SENTRY_ENVIRONMENT` | No / conditional | Present by name | Absent | Present by name | No |
| `SENTRY_ORG` | No / conditional | Present by name | Absent | Present by name | No |
| `SENTRY_PROJECT` | No / conditional | Present by name | Absent | Present by name | No |
| `SENTRY_RELEASE` | No / conditional | Present by name | Absent | Absent | No |
| `STRIPE_SECRET_KEY` | Yes | Present by name | Absent | Present by name | Yes |
| `STRIPE_WEBHOOK_SECRET` | Yes | Present by name | Absent | Present by name | Yes |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Present by name | Absent | Present by name | Yes |
| `TURNSTILE_SECRET_KEY` | Yes | Present by name | Absent | Present by name | Yes |
| `UPSTASH_REDIS_REST_TOKEN` | Yes | Present by name | Absent | Present by name | Yes |
| `UPSTASH_REDIS_REST_URL` | Yes | Present by name | Absent | Present by name | No |

### Public Production route probe

The last recorded Production observation was on `main`; these historical measurements do not cover the engineering source or a Preview deployment, and the current Production source SHA is not reverified.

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


Source trace: `/` resolves the Supabase session and then reads public product content for anonymous/unavailable sessions; the proxy also calls `getClaims()`. Public discovery, category/template pages, and the sitemap use the Redis cache-aside path for the active MongoDB product release and plans. Cache TTL is 600 seconds with 10% jitter; only validated successful content is cacheable. Redis operation and compute durations are emitted through bounded Sentry metric labels in source, but hosted Sentry telemetry was unavailable. Mongo work is included inside the cache `compute` duration, not separately timed. No Sentry request trace or per-dependency Production measurement was obtained. This makes the long TTFB a confirmed symptom, not a confirmed MongoDB, Redis, Supabase, or cold-start root cause.

The source had collapsed category/template catalogue failure into `notFound()` and the sitemap returned only fixed URLs when product content failed. Engineering-only changes now show a non-indexable unavailable state for category/template outages and make sitemap generation fail closed rather than publish a partial catalogue. Unit scenarios cover outage versus unknown route and sitemap failure. These fixes are local and are not deployed to Production. They do not claim latency improvement.

### Cloudflare and database gates

- Cloudflare zone `nitisara.in` is active. Apex and `www` CNAMEs point to the Vercel DNS target and are DNS-only, so Cloudflare proxy/CDN/WAF do not see application traffic. No DNS setting changed. `cf` authenticated, but WAF ruleset and Pages inventory commands did not yield usable machine-readable evidence in this inspection. The old Pages project remains; no resource was deleted.
- Prior read-only evidence identified an Atlas candidate; that target identity and backup/PITR state were not freshly verified. No backup/export, Production data read, migration, or database write was performed in that qualification. The reported schema-v2 result is historical; current source requires v3 and the target remains unqualified.
- Redis/R2/provider connectivity, hosted authentication, ownership isolation, PDF workers, sandbox webhook delivery, QStash, email, and Sentry ingestion were not retested against an isolated Preview because the last recorded Preview view lacked configuration and described the team plan as ineligible. Current project access and eligibility are inaccessible/unverified.

### Local verification

- Node `22.18.0`, pnpm `12.23.0`.
- `bash scripts/final-check.sh`: PASS, 551 Node unit/edge tests, 5 Vitest tests across 4 files, email safety refusal, Go library/tests.
- `pnpm typecheck`: PASS.
- `pnpm test:e2e`: PASS, 30 loopback guest/API/prototype scenarios and 22 local-fixture protected desktop/phone scenarios. This is not hosted account qualification.
- `pnpm build`: PASS; 2,079,322 client JavaScript bytes across 40 files, largest file 481,787 bytes, within configured total/per-file budgets. This is not deployment evidence.
- The latest complete mutation run finished with exit 0 but is not a quality pass: 3,498 killed, 459 survived, 32 timed out, 9 uncovered, and 1 invalid generated mutant (3,999 mutants; 88.29% Stryker score). Per-module evidence and risk classification are in `PERFORMANCE_BASELINE.md`.

### Release decision

**NO-GO.** The engineering branch is not published or deployed. Historical Vercel observations described an ineligible commercial hosting plan and Preview without isolated variables; current access and plan eligibility are unverified. Historical Production measurements showed slow/degraded pages. The MongoDB recovery gate is unmet, and hosted auth/ownership/PDF/webhook/security/rollback checks are not qualified. Production DNS, database, payment, email and Cloudflare Pages resources were not changed.

## Final local recheck and exact worktree inventory

## Final local recheck and exact worktree inventory

This section supersedes older snapshots elsewhere in this report. It records the current local qualification and exact Git state. No file was staged, committed, pushed, deployed, or written to a provider.

### Local checks

The latest focused follow-up ran under Node 22.18.0 / pnpm 12.23.0. Older 551-test rows elsewhere in this report describe earlier runs and are superseded for the final-check count below; browser/build/audit/actionlint evidence remains from the earlier full qualification and was not rerun here.

| Command | Result |
| --- | --- |
| `mise exec node@22.18.0 -- bash scripts/final-check.sh` | PASS, exit 0: 558/558 Node tests, 5/5 Vitest tests, email refusal guard, and Go tests; `FINAL_CHECK_OK` |
| `mise exec node@22.18.0 -- pnpm typecheck` | PASS, exit 0 (`tsc --noEmit`) under Node 22.18.0. |
| `mise exec node@22.18.0 -- pnpm --silent release:qualify --inputs-only --json` | BLOCKED, exit 1: pack integrity PASS; signature, legal, security-skill, backup, deployment, and rollback inputs BLOCKED. `.staging/providers.env` passes allowlist parsing with 37 entries, but its targets do not meet the staging bucket/sender/environment constraints. Staging R2 configuration FAILs on bucket naming; Resend sender and Sentry environment formats also FAIL. Supabase/Turnstile/Upstash formats PASS but connectivity is NOT TESTED. Application probes were skipped; this command made no provider calls. |
| Earlier full local qualification | PASS for its recorded 551 Node tests, Playwright, build, audit, Go, actionlint, and related checks; those results were not repeated in this focused handoff. |
| Latest complete `pnpm test:mutation` | FAIL, unchanged raw result: 3,498 killed, 459 survived, 32 timed out, 9 uncovered, 1 invalid/error; 3,999 mutants; 88.29% overall and 88.49% covered. Mutation targets did not change, so no full rerun was made. |
| `mise exec node@22.18.0 -- pnpm infra:check:live` | FAIL overall, exit 1: application health now PASS; Upstash, MongoDB topology, R2 access, Resend metadata, Stripe test-mode metadata, and PayPal sandbox metadata PASS at connectivity level. Supabase provider settings remain incomplete; Sentry API returned HTTP 403; Razorpay webhook setup is not verified. |
| `pnpm staging:db-start` alias | PASS, source-to-script alias assertion in the focused staging test; no database restart/restore was repeated because existing persistent-staging proof remains current. |
| `git diff --check` | PASS after final documentation and source review. |

These are local checks only. The final-check and build were run on the current worktree, not a staged snapshot; there is no staged snapshot. Hosted Production observations remain the route table above. No hosted Preview was available, so no hosted after-measurement, workflow result, or Vercel rollback proof exists.

### Git and release states

- Branch: `codex/nitisara-contracts-engineering`.
- Local HEAD: `ef76db9382f83c945ef2590048bb75992b68a052`; `main` still points to the same SHA.
- Remote `main`: `ef76db9382f83c945ef2590048bb75992b68a052`; remote engineering branch: absent.
- GitHub authentication: available through the existing keyring-backed `gh` login; no credential material was read from the credential store or exposed.
- Worktree: 104 modified tracked paths, 1 deleted tracked path, 94 untracked paths; 199 total status entries; 0 staged paths. The path-level table below reflects an earlier snapshot and is superseded by this current count; the complete current path list was inspected before these report-only edits.
- Commit/push/merge/deployment: none. Main untouched.
- Path ownership: all changes predated this resumed qualification; the available starting point did not include a clean baseline identifying individual authors. The inventory below classifies files by type and explicitly preserves existing user work; it does not claim all paths were authored in this turn.
- No tracked/untracked local secret file or generated build/test output appears in the Git inventory. `.env.example` is a non-secret template only. Ignored paths were retained: `.env.local` (sensitive local config, not read), `.next-playwright-e2e/`, `.next-verification/`, `.next/`, `.stryker-tmp/`, `.vercel/`, `node_modules/`, `supabase/.temp/`, `tests/visual/.next/`, and `tsconfig.tsbuildinfo`.

### Exact path-level inventory

| Status | Path | Classification |
| --- | --- | --- |
| `Modified` | `.env.example` | Non-secret environment contract template |
| `Modified` | `.github/workflows/ci.yml` | CI configuration |
| `Modified` | `.gitignore` | Build, package, test, deployment, or repository configuration |
| `Modified` | `AGENTS.md` | Repository instructions/documentation |
| `Modified` | `CONTRIBUTING.md` | Repository instructions/documentation |
| `Modified` | `README.md` | Repository instructions/documentation |
| `Modified` | `SECURITY.md` | Repository instructions/documentation |
| `Modified` | `docs/IMPLEMENTATION.md` | Documentation; existing dirty work preserved |
| `Modified` | `next.config.ts` | Build, package, test, deployment, or repository configuration |
| `Deleted` | `package-lock.json` | Deleted npm lockfile in pnpm transition; review before any future stage |
| `Modified` | `package.json` | Build, package, test, deployment, or repository configuration |
| `Modified` | `playwright.config.ts` | Build, package, test, deployment, or repository configuration |
| `Modified` | `pnpm-lock.yaml` | Build, package, test, deployment, or repository configuration |
| `Modified` | `pnpm-workspace.yaml` | Build, package, test, deployment, or repository configuration |
| `Modified` | `scripts/check-infra.ts` | Engineering tooling/migration/profile scripts; existing dirty work preserved |
| `Modified` | `scripts/final-check.sh` | Engineering tooling/migration/profile scripts; existing dirty work preserved |
| `Modified` | `scripts/seed-product-content.ts` | Engineering tooling/migration/profile scripts; existing dirty work preserved |
| `Modified` | `scripts/sentry-cli.ts` | Engineering tooling/migration/profile scripts; existing dirty work preserved |
| `Modified` | `src/app/api/graphql/route.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/app/api/v1/admin/overview/route.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/app/api/v1/admin/users/route.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/app/api/v1/billing/checkout/route.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/app/api/v1/billing/webhook/[provider]/route.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/app/api/v1/contracts/file/route.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/app/api/v1/contracts/review/route.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/app/api/v1/contracts/route.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/app/api/v1/sla-intake/route.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/app/api/v1/templates/route.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/app/api/v1/turnstile/siteverify/route.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/app/contracts/[id]/page.tsx` | Application implementation; existing dirty work preserved |
| `Modified` | `src/app/contracts/category/[slug]/page.tsx` | Application implementation; existing dirty work preserved |
| `Modified` | `src/app/page.tsx` | Application implementation; existing dirty work preserved |
| `Modified` | `src/app/sitemap.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/components/product/admin-overview.tsx` | Application implementation; existing dirty work preserved |
| `Modified` | `src/components/product/admin-ui.tsx` | Application implementation; existing dirty work preserved |
| `Modified` | `src/components/product/admin-users.tsx` | Application implementation; existing dirty work preserved |
| `Modified` | `src/components/product/admin-views.tsx` | Application implementation; existing dirty work preserved |
| `Modified` | `src/components/product/app-shell.tsx` | Application implementation; existing dirty work preserved |
| `Modified` | `src/components/product/client-api.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/components/product/library-filters.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/components/product/library-views.tsx` | Application implementation; existing dirty work preserved |
| `Modified` | `src/components/product/payment-history.tsx` | Application implementation; existing dirty work preserved |
| `Modified` | `src/components/product/templates-view.tsx` | Application implementation; existing dirty work preserved |
| `Modified` | `src/components/seo/nitisara-landing.tsx` | Application implementation; existing dirty work preserved |
| `Modified` | `src/components/seo/public-discovery-pages.tsx` | Application implementation; existing dirty work preserved |
| `Modified` | `src/components/seo/public-site.tsx` | Application implementation; existing dirty work preserved |
| `Modified` | `src/lib/auth/shell.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/lib/billing/webhook-events.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/lib/cloudflare/turnstile.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/lib/config/public-props.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/lib/config/sentry-check.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/lib/contracts/document.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/lib/contracts/overview.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/lib/contracts/pdf.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/lib/contracts/records.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/lib/graphql/schema.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/lib/mongo/migration.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/lib/mongo/options.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/lib/mongo/store.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/lib/seo/product-content.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/lib/seo/public-pages.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/lib/supabase/client.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/lib/supabase/proxy.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/lib/supabase/server.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/lib/upstash/redis.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `src/sentry.server.config.ts` | Application implementation; existing dirty work preserved |
| `Modified` | `stryker.config.mjs` | Build, package, test, deployment, or repository configuration |
| `Modified` | `tests/edge/integration-props.test.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tests/unit/auth-intent.test.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tests/unit/auth-recent.test.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tests/unit/billing-stripe.test.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tests/unit/billing-webhooks.test.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tests/unit/contracts-domain.test.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tests/unit/graphql-schema.test.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tests/unit/integration-props.test.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tests/unit/library-views.test.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tests/unit/mongo-migration.test.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tests/unit/mongo-options.test.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tests/unit/playwright-dist-dir.test.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tests/unit/pnpm-store-layout.test.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tests/unit/production-readiness.test.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tests/unit/project-slug.test.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tests/unit/public-pages.test.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tests/unit/sentry-cli-fallback.test.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tests/unit/staff-access.test.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tests/visual/playwright.config.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tests/visual/protected.spec.ts` | Test code/configuration; existing dirty work preserved |
| `Modified` | `tsconfig.json` | Build, package, test, deployment, or repository configuration |
| `Modified` | `vercel.json` | Build, package, test, deployment, or repository configuration |
| `Untracked` | `PERF.md` | Existing user/documentation work; claims not independently qualified |
| `Untracked` | `docs/architecture/API_GATEWAY.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/architecture/AUTHENTICATION_AND_COOKIES.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/architecture/BACKGROUND_JOBS.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/architecture/CACHING_AND_REDIS.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/architecture/MONGODB_AND_PAGINATION.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/architecture/STORAGE_AND_PDF.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/architecture/SYSTEM_ARCHITECTURE.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/audits/NITISARA_ENGINEERING_AUDIT.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/implementation/IMPLEMENTATION_TRACKER.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/operations/DEPLOYMENT_AND_ROLLBACK.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/operations/DOMAIN_AND_ORIGIN_VERIFICATION.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/operations/FINAL_DEPLOYMENT_REPORT.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/operations/FINAL_PRODUCTION_DEPLOYMENT.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/operations/FINAL_RELEASE_HANDOVER.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/operations/PRODUCTION_ENVIRONMENT_IDENTITY.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/operations/PRODUCTION_READINESS.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/operations/PRODUCTION_VERIFICATION_REPORT.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/operations/STAGING_DEPLOYMENT_AND_QUALIFICATION.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/performance/OPTIMIZATION_REPORT.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/performance/PERFORMANCE_BASELINE.md` | Documentation; existing dirty work preserved |
| `Untracked` | `docs/security/SECURITY_REVIEW.md` | Documentation; existing dirty work preserved |
| `Untracked` | `scripts/clean-playwright-types.d.mts` | Engineering tooling/migration/profile scripts; existing dirty work preserved |
| `Untracked` | `scripts/clean-playwright-types.mjs` | Engineering tooling/migration/profile scripts; existing dirty work preserved |
| `Untracked` | `scripts/migrate-mongo.ts` | Engineering tooling/migration/profile scripts; existing dirty work preserved |
| `Untracked` | `scripts/playwright-dist.cjs` | Engineering tooling/migration/profile scripts; existing dirty work preserved |
| `Untracked` | `scripts/playwright-dist.d.cts` | Engineering tooling/migration/profile scripts; existing dirty work preserved |
| `Untracked` | `scripts/profile-pdf-worker.ts` | Engineering tooling/migration/profile scripts; existing dirty work preserved |
| `Untracked` | `src/components/product/app-shell-loader.tsx` | Application implementation; existing dirty work preserved |
| `Untracked` | `src/lib/auth/shell-content.ts` | Application implementation; existing dirty work preserved |
| `Untracked` | `src/lib/cloudflare/turnstile-request.ts` | Application implementation; existing dirty work preserved |
| `Untracked` | `src/lib/contracts/overview-stream.ts` | Application implementation; existing dirty work preserved |
| `Untracked` | `src/lib/contracts/pdf-worker-entry.mts` | Application implementation; existing dirty work preserved |
| `Untracked` | `src/lib/contracts/pdf-worker.ts` | Application implementation; existing dirty work preserved |
| `Untracked` | `src/lib/http/security-headers.ts` | Application implementation; existing dirty work preserved |
| `Untracked` | `src/lib/mongo/contract-list.ts` | Application implementation; existing dirty work preserved |
| `Untracked` | `src/lib/mongo/overview-projection.ts` | Application implementation; existing dirty work preserved |
| `Untracked` | `src/lib/mongo/pagination.ts` | Application implementation; existing dirty work preserved |
| `Untracked` | `src/lib/mongo/schema.ts` | Application implementation; existing dirty work preserved |
| `Untracked` | `src/lib/mongo/webhook-events.ts` | Application implementation; existing dirty work preserved |
| `Untracked` | `src/lib/perf/cache-telemetry.ts` | Application implementation; existing dirty work preserved |
| `Untracked` | `src/lib/supabase/cookie-options.ts` | Application implementation; existing dirty work preserved |
| `Untracked` | `src/lib/upstash/app-cache.ts` | Application implementation; existing dirty work preserved |
| `Untracked` | `src/lib/upstash/cache-core.ts` | Application implementation; existing dirty work preserved |
| `Untracked` | `src/lib/upstash/cache-keys.ts` | Application implementation; existing dirty work preserved |
| `Untracked` | `src/lib/upstash/redis-options.ts` | Application implementation; existing dirty work preserved |
| `Untracked` | `tests/unit/auth-cookie-options.test.ts` | Test code/configuration; existing dirty work preserved |
| `Untracked` | `tests/unit/cache-aside.test.ts` | Test code/configuration; existing dirty work preserved |
| `Untracked` | `tests/unit/cache-keys.test.ts` | Test code/configuration; existing dirty work preserved |
| `Untracked` | `tests/unit/cache-metrics.test.ts` | Test code/configuration; existing dirty work preserved |
| `Untracked` | `tests/unit/client-api.test.ts` | Test code/configuration; existing dirty work preserved |
| `Untracked` | `tests/unit/mongo-pagination.test.ts` | Test code/configuration; existing dirty work preserved |
| `Untracked` | `tests/unit/mongo-schema.test.ts` | Test code/configuration; existing dirty work preserved |
| `Untracked` | `tests/unit/mongo-webhook-events.test.ts` | Test code/configuration; existing dirty work preserved |
| `Untracked` | `tests/unit/overview-projection.test.ts` | Test code/configuration; existing dirty work preserved |
| `Untracked` | `tests/unit/redis-timeout.test.ts` | Test code/configuration; existing dirty work preserved |
| `Untracked` | `tests/unit/security-headers.test.ts` | Test code/configuration; existing dirty work preserved |
| `Untracked` | `tests/unit/stryker-config.test.ts` | Test code/configuration; existing dirty work preserved |
| `Untracked` | `tests/unit/typescript-inputs.test.ts` | Test code/configuration; existing dirty work preserved |

## Previous disposable local execution and release gate update

This section records an earlier local run against the dirty engineering worktree. It does not replace or improve any Production result above. Its RAM-backed MongoDB and public-route results are superseded by the persistent staging evidence below. The source snapshot is based on HEAD `ef76db9382f83c945ef2590048bb75992b68a052` plus uncommitted engineering changes; it is not a published or deployed commit.

### Running application

At that historical snapshot, `bash scripts/local-qualification.sh` completed startup, migration, health, route, API, and transient PDF checks and applied then-current schema v2. This does not qualify current schema v3. The script intentionally masked variables declared in dotenv files and provider variables inherited by its process, then set only its loopback URL, test project slug, sandbox billing mode, and isolated MongoDB configuration. It started a RAM-backed MongoDB 8 replica set in Docker on loopback port 27127 and the Next.js development app at `http://127.0.0.1:3000`. The command remained attached so the local app and disposable database stayed available; Ctrl+C stopped the app and removed the temporary MongoDB container. There is no Docker Compose file or production application Dockerfile in this repository.

The script repaired an unexpected pnpm virtual-store layout by running `pnpm install --frozen-lockfile`; the frozen install completed successfully with pnpm 12.23.0. Runtime checks used Node.js 22.18.0. No Supabase, Upstash, Cloudflare, R2, Resend, payment, QStash, or Sentry credentials were passed to the local application.

A separate production build and `next start` smoke ran from a sanitized `/tmp` snapshot with an isolated loopback MongoDB replica set on port 27027 and database `nitisara_local_qualification`. It used the code-defined product release in unsigned `draft` status solely to exercise production-mode public reads. The seed was guarded by exact loopback host, port, replica-set, database-name, draft-status, and digest checks. It did not modify the legal pack or represent legal approval. `build-preflight.ts`, `next build`, and `check-build-size.ts` passed. The emitted bundle contained the PDF worker entry and its worker-thread chunk. The build reported 2,079,322 JavaScript bytes across 40 files, with the largest at 481,787 bytes, within the 2,097,152-byte total and 768,000-byte per-file budgets.

### Route measurements

The following are direct loopback measurements of that local production build, with local MongoDB and no Redis, Cloudflare edge, Vercel cold start, or production credentials. The first request is a single initial sample, not a percentile; `fetch` header arrival is used as TTFB and the completed body as total time. `server-timing` and `x-vercel-cache` were absent. Dynamic page responses had private/no-store cache headers; sitemap and robots were public. Redis cache behavior and per-dependency timings were not available.

| Route | Status | TTFB | Total | Body | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| `/` | 200 | 684.0 ms | 690.5 ms | 64,850 B | Nitisara landing content |
| `/contracts` | 200 | 42.5 ms | 44.3 ms | 20,152 B | Catalogue content |
| `/contracts/category/business` | 200 | 42.8 ms | 44.6 ms | 21,369 B | Category content |
| `/contracts/service-level-agreement` | 200 | 29.3 ms | 30.5 ms | 24,405 B | Built-in template content |
| `/how-it-works` | 200 | 28.7 ms | 29.7 ms | 25,459 B | Product content |
| `/pricing` | 200 | 22.2 ms | 23.7 ms | 22,272 B | Pricing content |
| `/faq` | 200 | 21.4 ms | 22.9 ms | 23,486 B | FAQ content |
| `/sitemap.xml` | 200 | 132.9 ms | 133.6 ms | 607 B | Complete local-draft sitemap |
| `/robots.txt` | 200 | 15.8 ms | 17.7 ms | 119 B | Crawl rules |

Four subsequent homepage TTFB/total samples were 29.5/31.5, 26.1/27.9, 28.4/30.1, and 14.6/15.8 ms. Four subsequent `/contracts` samples were 15.5/16.1, 12.5/14.0, 17.6/18.5, and 12.4/13.9 ms. These local repeat samples are not hosted cache measurements and cannot be compared directly to the earlier Production samples of 12.320–15.709 seconds for `/` and 7.389–7.522 seconds for catalogue/pricing/FAQ. The Production routes remain a **FAIL** until measured after a real hosted deployment.

The local development smoke route results were also successful: `/`, `/contracts`, `/pricing`, `/faq`, `/how-it-works`, the SLA detail, sitemap, and robots all returned 200 without temporary-unavailability copy. The first home request took 2,030 ms while Next compiled it; the SLA detail took 1,104 ms and the other routes 149–286 ms. These development-mode totals are not production timings.

### API and PDF execution

| Check | Local development result | Local production-mode result |
| --- | --- | --- |
| `/api/health` | PASS, 200, service `nitisara` | PASS, 200, service `nitisara-local` |
| GraphQL status query | PASS, 200 | BLOCKED, 503 `rate_limit_unavailable` because Upstash REST was deliberately absent; fail-closed behavior |
| Billing quote | PASS, 200, `stored: false` using local catalogue | BLOCKED, 503 from the same missing-Redis rate-limit gate |
| Owner contracts API | BLOCKED, 503 `auth_unavailable` because Supabase was deliberately absent | BLOCKED, 503 at the missing-Redis gate before authentication |
| SLA preview PDF | PASS, 200, valid 21,925-byte PDF; synthetic answers were transient | Worker was present in the production artifact, but production-mode API execution stopped at the missing-Redis gate |
| Persistence check | PASS, generated preview left contract count at zero | Not applicable to the non-persisting preview path |

A local HTTP ramp against the running development app sent synthetic SLA requests in gradual concurrency groups. Each successful response contained a valid 21,925-byte PDF. The table gives client-observed per-request TTFB and total percentiles; it is local app evidence only.

| Concurrency | Success / rejected | TTFB p50/p95/p99 | Total p50/p95/p99 |
| ---: | ---: | ---: | ---: |
| 1 | 1 / 0 | 106.4 / 106.4 / 106.4 ms | 110.7 / 110.7 / 110.7 ms |
| 2 | 2 / 0 | 47.4 / 146.4 / 146.4 ms | 48.7 / 148.0 / 148.0 ms |
| 5 | 5 / 0 | 80.1 / 96.7 / 96.7 ms | 94.0 / 99.0 / 99.0 ms |
| 10 | 10 / 0 | 122.0 / 165.0 / 165.0 ms | 147.6 / 166.3 / 166.3 ms |
| 25 | 25 / 0 | 341.1 / 454.3 / 460.5 ms | 366.6 / 459.8 / 463.6 ms |

This HTTP ramp did not expose the worker pool's internal queue depth, restart counter, or worker heap, and did not provide a reliable CPU or event-loop measurement. The source-level and local production-bundle profile in [PERFORMANCE_BASELINE.md](../performance/PERFORMANCE_BASELINE.md) remains the available local worker-resource evidence. No result here establishes Vercel worker capacity.

### Recorded external and release gates — provider state NOT REVERIFIED

The last recorded read-only control-plane snapshot identified Vercel alias deployment `dpl_2UMuySn3F9WkEzugburcv5ixRDXH`, state `READY`, target `production`, on commit `ef76db9382f83c945ef2590048bb75992b68a052` from branch `main`. It described the `nitisara` team as Hobby and Preview as having no user-defined variables. These provider and remote-branch observations are **NOT REVERIFIED** by this documentation update.

The last recorded Cloudflare view described the `nitisara.in` zone on the Free Website plan; apex and `www` were CNAMEs to `c5269b0f01d81eb1.vercel-dns-017.com`, DNS-only, TTL Auto, with SSL Full, Always HTTPS on, and minimum TLS 1.2. It described the `nitisara-preview` Pages project on branch `main` without Git source and with an ad-hoc production record `d5d0e419.nitisara-preview.pages.dev` without a commit hash. Managed ruleset resources were listed, but active WAF/rate-limit entrypoint state could not be verified. Current state is **NOT REVERIFIED**; this documentation update made no DNS, Pages, Vercel, or Atlas change.

Atlas CLI is authenticated and its read-only control-plane inventory shows the `Nitisara` M0 cluster in `AP_SOUTH_1` at MongoDB `8.0.39-patch-a3d00565977`; automated backup and PIT are disabled and the snapshot list is empty. This does not prove which cluster or database is in the configured Production URI, which was not read or connected to.

### Git state and inventory supplement

The earlier porcelain snapshot was **90 modified tracked files, 1 deleted tracked file, 62 untracked files, and 0 staged files** (153 path entries). The latest current inventory is recorded at the end of this report; the engineering branch still has no published commit. The path-level inventory above predates the current snapshot and omitted these five then-dirty paths; all remain unstaged:

| Status | Path | Classification |
| --- | --- | --- |
| Modified | `next-env.d.ts` | Generated Next.js route type reference change; present in the worktree at task start |
| Modified | `tests/unit/r2-copy.test.ts` | Test code; present in the worktree at task start |
| Untracked | `scripts/local-qualification.sh` | Local startup and smoke-test procedure |
| Untracked | `tests/unit/cache-bounds.test.ts` | Unit test |
| Untracked | `tests/unit/local-qualification.test.ts` | Startup-script regression test |

No commit, push, deployment, DNS change, migration to Production, or `main` modification occurred. The earlier assessment that a push would trigger the connected Preview path under a Hobby project without isolated variables is historical and was not reverified on 2026-12-11. The worktree was preserved; verify exact project access and Preview state before any separately authorized hosted action.

| Gate | Status | Evidence and next action |
| --- | --- | --- |
| Local development startup and public/API smoke | PASS | `scripts/local-qualification.sh`; running at loopback port 3000 with a disposable RAM-backed MongoDB replica set. No external integrations were called. |
| Local production build and public pages | PASS | Sanitized snapshot, local draft release, production build/start; build budget passed and all nine public routes returned 200. |
| Historical local MongoDB schema v2 | PASS — HISTORICAL | A disposable database migration reported `applied`, and a separate RAM-backed database reported `current`. This does not qualify current schema v3, Production migration, or backup/restore. |
| Production MongoDB identity / backup / restore | BLOCKED | Atlas read-only control plane shows the `Nitisara` M0 cluster in `AP_SOUTH_1`, MongoDB 8.0.39, automated backup and PIT disabled, and zero snapshots. A later owner-authorized `.env.local` check only ran `ping`/`hello`; exact environment-to-cluster identity and recoverability are still not proven. Provide an approved restorable backup path and test restore on an isolated target before any migration. |
| Preview deployment and exact SHA | BLOCKED | The last recorded view identified `nitisara-contracts` on a Hobby team and Preview without user-defined variables. Current team/project access, Preview settings, and deployment metadata are inaccessible and unverified (Outcome C in the controlled blocker register). Repository instructions prohibit commit/deploy. No Preview or Production deployment was made. |
| Authentication and two-account isolation | BLOCKED | Local app intentionally has no Supabase credentials or test accounts. Protected API fails closed; use isolated hosted/test accounts when a permitted Preview is available. |
| Redis / rate limiting | BLOCKED | No local Upstash REST-compatible service or isolated Preview credentials. Production-mode API routes correctly return 503 when the limiter is unavailable. |
| R2, payment sandboxes, webhooks, email, QStash, Sentry | NOT TESTED | Provider values were masked/absent; no provider call, real email, payment, object, or webhook was made. Configure isolated sandbox resources before qualification. |
| Cloudflare DNS / old Pages | PASS (read-only state) | Apex and `www` remain DNS-only CNAMEs to Vercel; Cloudflare proxy/WAF is bypassed. `nitisara-preview` still exists on `main`, with ad-hoc deployment history and no Git source. No DNS or project changes were made. |
| Cloudflare WAF/rate-limit activation | NOT TESTED | Managed ruleset resources exist, but active entrypoint state was not retrieved; DNS-only application records bypass Cloudflare regardless. Preserve the old project until a separately authorized cutover. |
| Release rollback | NOT TESTED | No Preview deployment was made and no rollback was exercised. |
| SLA legal approval | BLOCKED | Product release remains an unsigned draft; no legal approval was inferred or added. |
| Mutation quality | FAIL / unresolved | That earlier disposable-app snapshot did not repeat the mutation run. The later final run and current counts are recorded in the persistent-staging matrix below. |
| Git publication | BLOCKED |

**Release decision: NO-GO.** Local execution is demonstrated, but the last recorded Production observation was the old `main` deployment; current deployment identity is not reverified. Production route failures, Preview isolation, authentication/ownership, real Redis/storage/provider behavior, restorable database recovery, legal approval, security ingress, and rollback remain unresolved.

## Recorded persistent staging execution (historical; provider state NOT REVERIFIED)

This task-scoped update supersedes earlier local qualification entries that describe a disposable RAM-backed MongoDB instance. The engineering worktree was recorded dirty at `ef76db9382f83c945ef2590048bb75992b68a052`; no Production/provider configuration was changed in that qualification. The last recorded Vercel observation said Production served `main`, but current deployment identity was not reverified on 2026-12-11. Following the owner's explicit authorization, a later read-only `infra:check:live` probe loaded `.env.local`; the configured MongoDB received only `ping` and `hello`, with no document reads/writes or migration.

### Persistent infrastructure and product startup

At the time of that local Docker execution, MongoDB 8 ran as an authenticated loopback replica set with database-scoped app and migrator users; resource limits were recorded as 2 CPU and 1.5 GiB for MongoDB and the web container. A harmless marker, index, and schema-v2 state survived a Mongo restart; a second marker survived a web-container restart, and CRUD/cleanup passed. This historical v2 evidence does not qualify schema v3 or backup/restore. The Compose web image observation is also historical and was not reverified in this documentation update.

A prior local `pnpm staging:backup` run created a mode-0600 compressed archive and content-free manifest. `pnpm staging:restore-check` restored it into a distinct temporary MongoDB target and matched 14 collections, document digests, validators, schema migration state, and 33 indexes. This demonstrates local restore mechanics only. The archive is not encrypted or off-machine, and the volume and archive share this machine's failure domain. A limited check did not confirm an authorized remote target: `rclone`, `restic`, `aws`, `gcloud`, and `az`, plus their known configuration paths, were absent. Other tools and shell environment names were not exhaustively inspected; no remote destination was used.

The pack mismatch root cause was stale generated runtime projection: `buildpack/rulepack/values.yaml` and `manifest.yaml` both define 2.1.0, while `src/lib/contracts/sla-intake/pack-data.json` still contained 1.0.0. The projection was regenerated and build ordering now runs `pack:check` before Next compilation; the test confirms generated output equals the authoritative manifest inputs and rejects stale versions. The final production build passed with all pack source checksums and 2.1.0 version agreement. The signature/legal gate was preserved: the manifest is still an unsigned draft, SHA-256 source checksums are not a cryptographic signature, and no approved signature envelope, trusted public key, verifier, or authorized signer/tool is present. The seed refuses before database connection or writes. Full Compose startup and `pnpm staging:qualify` therefore remain BLOCKED for this exact legal/signing capability, not for version mismatch.

A separate production-mode process started on loopback port 3143 against the persistent MongoDB. It was stopped after smoke testing; the current Compose web container and port 3000 were left untouched. `/api/health` returned 200. `/api/ready` returned 503 with database, schema, required indexes, and PDF worker checks true, and configuration, authentication, product release, storage configuration, and API configuration false. Missing names were reported without values. This proves the built HTTP process can serve liveness and fail-closed readiness against the local data store; it does not prove normal product initialization or product readiness because the legal pack and mandatory provider configuration were unavailable.

The production-mode route smoke exercised the built process against persistent MongoDB. Public routes `/`, `/contracts`, `/pricing`, `/faq`, `/how-it-works`, `/contracts/category/business`, and `/contracts/service-level-agreement` returned HTTP 200 but rendered explicit unavailable-content/catalogue messaging because there was no valid active release. `/sitemap.xml` returned 500, correctly failing closed; `/robots.txt` and liveness returned 200. Same-origin rate-limited APIs returned `503 rate_limit_unavailable` with Redis absent. A protected API returned `503 auth_unavailable` without Supabase. Unit tests distinguish catalogue outage from genuine unknown routes; Playwright route scenarios also passed, but those use local fixtures. Three-sample first/third TTFB and total timings are in [PERFORMANCE_BASELINE.md](../performance/PERFORMANCE_BASELINE.md); Mongo/Redis/provider timing was not separately exposed.

No hosted staging region or dependency round-trip was available to measure. The previously inspected Production function region was `iad1` while the Atlas primary was recorded in `AP_SOUTH_1`; the engineering branch requests `bom1`, but it is not deployed. The Compose app and MongoDB share the local host and use loopback, so those timings do not establish cloud-region latency. No Production region or provider setting changed.

### Variable names and environment scope

This is a name/presence inventory only. Values were not copied into this report. Persistent staging does not read `.env.local`; its private ignored config supplies only the isolated MongoDB connection and non-secret app identity/site settings. No Supabase, Upstash, R2, payment, Resend, QStash, or Sentry credentials were passed to the staging container. `pnpm infra:check` is a static local/source-name and format check, not a provider connectivity test. Provider scopes and production target identities are not inferred from variable presence.

| Variable name(s) | Required | Local persistent staging | Vercel Preview | Vercel Production | Validation / remaining action |
| --- | --- | --- | --- | --- | --- |
| `PROJECT_SLUG`, `NEXT_PUBLIC_SITE_URL` | Yes | Present in Compose | No user variables | Present by name | Source format check passed; no hosted value or origin request was validated. |
| `NITISARA_LOCAL_STAGING` | Optional, local HTTP staging only | Set to `1` in Compose | No user variables | Not configured in latest name-only record | Allowed only for `localhost`/`127.0.0.1` and non-Production; unit tests reject Production HTTP even when set. |
| `MONGODB_URI`, `MONGODB_DB` | Yes | Existing container's inspected target is loopback; a later check reported private configuration failed validation | No user variables | `.env.local` remote Atlas target received only `ping` and `hello`; no document reads/writes or migration | Historical local replica-set persistence/restore passed. A prior check reported `.staging/staging.env` failed `pnpm staging:check` and included a generic URI classified as remote Atlas. Current private-file state is NOT REVERIFIED; do not use it without fresh owner-approved isolation evidence. Production backup/restore remains unverified. |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Auth required | Absent from container | No user variables | Names present | No hosted auth calls or users. Verify an isolated project, redirect allowlist, OTP/OAuth, refresh, and two-user ownership. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Yes for rate-limited APIs/cache | Absent | No user variables | Absent by name in latest name-only listing | Same-origin APIs fail closed. Provide isolated staging Redis credentials, then test cache and limiter behavior. |
| `CLOUDFLARE_R2_ENDPOINT`, `CLOUDFLARE_R2_BUCKET_NAME`, `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY` | For private file workflows | Absent | No user variables | Names present | Bucket HEAD passed. One synthetic object round-trip was later performed and confirmed absent, outside the permitted Production read-only scope; no staging object or owner-scoped application operation was qualified. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | For OTP challenge flow | Absent | No user variables | Names present | Siteverify rejected a synthetic invalid token; the browser loaded the script but could not render a widget/token because the challenge host was IPv6-only from this runner. Configure an isolated site pair and verify the full challenge/OTP flow on a working network. |
| `BILLING_MODE`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_MONTHLY_PLAN_ID`, `RAZORPAY_ANNUAL_PLAN_ID`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID`, `PAYPAL_MONTHLY_PLAN_ID`, `PAYPAL_ANNUAL_PLAN_ID` | Required for configured billing flows | Sandbox mode selected; all provider keys/IDs absent | No user variables | Names present; mode/value not validated | No checkout or webhook ran. Provide isolated provider sandbox credentials/IDs and run signature, duplicate, replay, ordering, fencing, settlement, and reversal scenarios. |
| `RESEND_API_KEY`, `RESEND_FROM`, `RESEND_TEMPLATE_ID` | Required for transactional mail | Absent | No user variables | Names present | No email was sent. Configure provider-approved test recipients and verify refusal/retry/template behavior. |
| `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY`, `CRON_SECRET` | Required for configured jobs | Absent | No user variables | Names present | No signature or scheduled-job test ran. Configure isolated harmless jobs and verify authorization, idempotency, and retry bounds. |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | Runtime DSNs optional; upload config conditional | Absent from container/build upload | No user variables | Public DSN, upload token, org, and project names present; server DSN/environment/release absent by name | No event or source-map upload was verified. Confirm minimum token scope, staging project, source-map privacy, and exact-build mapping. |
| `ADMIN_EMAILS`, `LAWYER_EMAILS` | Optional staff configuration | Absent | No user variables | Admin list present by name; lawyer list absent | No hosted staff role test. Authorization uses verified JWT claims; configure only approved synthetic staff identities. |
| `CLOUDFLARE_R2_TOKEN_NAME`, `NEXT_DIST_DIR`, `STAGING_ORIGIN` | Conditional/internal | Not needed by product container | No user variables | Absent or not configured | Build/output and local smoke configuration only; not provider credentials. Confirm downstream consumers before adding. |
| Legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` | No source reference | Not used | No user variables | Present by name | Removed from `.env.example`; confirm no external consumer, then remove the stale hosted entry. |
| Legacy Vercel Postgres/Supabase and Sentry-generated names | No source reference | Not used | No user variables | Several names present outside the app contract | Confirm integration ownership before removal; do not copy them into staging. |

The source `.env.example` has 48 entries, including the local-only `NITISARA_LOCAL_STAGING` switch. The earlier `.env.local` inventory reported provider-name entries from prior local work, but those values and scopes were not consumed or validated by persistent staging. Names not referenced by app source were also found locally: `CLOUDFLARE_ACCOUNT_ID`, `PAYPAL_SANDBOX_ACCOUNT_EMAIL`, `PAYPAL_SANDBOX_ACCOUNT_PASSWORD`, `PAYPAL_SANDBOX_DASHBOARD_URL`, `QSTASH_URL`, `STRIPE_PUBLISHABLE_KEY`, and `VERCEL_AI_GATEWAY_API_KEY`. Preserve the existing local file; verify external consumers before removing any names.

### Owner-authorized `.env.local` live probe

On 2026-12-05, under Node 22.18.0 and pnpm 12.23.0, `mise exec node@22.18.0 -- pnpm infra:check:live` loaded `.env.local` and exited 1. This was a Production-configured provider check, not staging qualification. It performed MongoDB `ping`/`hello`, provider metadata reads, a PayPal Sandbox OAuth token request, and one synthetic R2 object round-trip that was deleted and verified absent. The R2 write exceeded the current Production read-only scope and is excluded from accepted qualification. No MongoDB documents were read or written, no migration ran, and no email, payment, deployment, or DNS operation occurred.

| Probe | Status | Evidence and limit |
| --- | --- | --- |
| Environment names/formats and store naming | PASS | Static configuration checks passed. This does not prove every configured target belongs to isolated staging. |
| Supabase Auth settings | FAIL | Settings endpoint was reachable; Google OAuth was enabled and SMS was configured. Azure and Apple OAuth were not enabled; email delivery was not verified. No registration, OTP, session, or user-isolation flow ran. |
| Upstash Redis | PASS | Authenticated `PING` returned `PONG`; no cache behavior, key isolation, invalidation, or limiter workflow was tested. |
| Configured MongoDB | PASS | `ping` and `hello` succeeded and reported replica-set or sharded transaction topology. No collection was read or written; exact Atlas target identity, backup/restore, schema state, and migration readiness remain unverified. |
| Cloudflare R2 | PASS | Configured bucket `HEAD` succeeded. A random synthetic object was uploaded, metadata-checked, read back byte-for-byte, deleted, and confirmed absent; managed public access was disabled and no custom domains were attached. This was the owner-authorized `.env.local` target, not isolated staging; cross-user authorization was not tested. |
| Resend | PASS | Sender domain and published template metadata matched the app's required shape. No email was sent. |
| Stripe | PASS | The configured key was accepted as test-mode and webhook API version/events matched. No checkout/payment was initiated and no webhook event was delivered. |
| PayPal | PASS | Sandbox OAuth token was issued and configured webhook URL/event subscriptions matched. No transaction or webhook delivery was triggered. |
| Razorpay | NOT TESTED | Plans API accepted the configured credentials; the webhook is not visible through this probe and still requires Dashboard verification. No payment or webhook event ran. |
| QStash | PASS | Authenticated read-only list-queues and list-schedules calls returned HTTP 200 with zero entries. No message was published or job executed; retry and idempotency remain untested. |
| Turnstile | PASS | A server-side Siteverify request accepted the configured secret and rejected a synthetic invalid token. Headless Chromium loaded the configured site and Turnstile script but received no widget callback within 45 seconds. A valid browser token, expiration, replay, and the OTP flow remain NOT TESTED. |
| Sentry | FAIL | The configured project API returned HTTP 403. No Sentry event was sent. |
| Configured public `/api/health` | PASS | The live check follows one same-host/www-apex HTTPS redirect restricted to `/api/health`, then validates project JSON liveness. The prior `redirect: error` behavior caused a false failure. This does not qualify public product content or readiness. |

These limited probes update only connectivity evidence for the configured targets. They do not clear staging gates, pack/legal approval, app readiness, product workflows, security review, recovery, rollback, or hosting gates.

### Historical operational status matrix

| Gate | Status | Environment | Evidence | Remaining action |
| --- | --- | --- | --- | --- |
| Local startup | BLOCKED | Local persistent staging | Pack/runtime mismatch was fixed and the build passed. The separate production-mode HTTP process served liveness, but readiness was 503; normal Compose product startup still stops at seeding because pack 2.1.0 is an unsigned legal draft with no authorized signature verifier/key/signer. | Obtain an approved signed artifact and the authorized signature format, trusted public key, verifier, and signing capability; do not bypass the seed gate. |
| Process liveness | PASS | Production-mode local process | `/api/health` returned HTTP 200 and reports process liveness only. The older Compose web container remains health-only and was not restarted. | Keep liveness separate from readiness; replace the old container only during controlled staging qualification. |
| Dependency readiness | BLOCKED | Production-mode local process | `/api/ready` returned 503. MongoDB, schema, indexes, and PDF worker were ready; mandatory configuration, auth, product release, storage, and API gates were not. | Supply the approved release and isolated mandatory dependency configuration; require readiness 200 before product use. |
| Pack version and compiled projection | PASS | Local source/build | `pnpm pack:check` confirms authoritative values, manifest, generated version projection 2.1.0, compatibility rules, and source checksums agree; build rejects stale output. | Re-run after pack source changes; this is integrity/version validation, not signature authenticity or legal approval. |
| Persistent MongoDB staging | PASS | Local Docker staging | Authenticated replica set, scoped users, named persistent volumes, and healthy status. | None for local persistence; separately protect backups against machine loss. |
| Database restart and persistence proof | PASS | Local Docker staging | Synthetic marker/index/schema state survived Mongo restart; a second marker survived web restart; CRUD and cleanup passed. | Run again after any Mongo image/configuration change. |
| Staging backup and restore | PASS | Local Docker staging | Fresh mode-0600 compressed backup restored into a distinct temporary target; 14 collection digests/counts, validators, schema state, and 33 indexes matched. | Configure an authorized encrypted off-machine destination before treating this as disaster recovery; current archive and volume share one host. |
| Authentication | BLOCKED | Local/hosted staging | No isolated Supabase project or staging users were connected. The separate `.env.local` settings read was reachable but lacked Azure and Apple OAuth; email delivery and actual auth flows were not tested. Invalid synthetic Turnstile token rejection passed, but no real browser-issued token was tested. | Provide isolated staging auth configuration, enable the approved providers, verify OTP delivery, and run two-user session/ownership flows. |
| Turnstile | BLOCKED | Local/hosted staging | A synthetic invalid token was rejected by Siteverify. Headless Chromium loaded the configured site and Turnstile script but received no callback within 45 seconds; no browser token, expiration, replay, or OTP submission was verified. | Complete a browser challenge on the approved staging hostname and verify server acceptance plus invalid, expired, and replay rejection. |
| Two-user ownership isolation | BLOCKED | Hosted staging | No two synthetic users or authenticated APIs/storage were available. | Run REST, GraphQL, document, attachment, download, preview, and job isolation scenarios. |
| Redis | BLOCKED | Local/hosted staging | No isolated Upstash credentials; APIs returned `503 rate_limit_unavailable`. A separate configured target returned PONG, but staging cache and limiter workflows were not exercised. | Provide isolated Redis and verify cache, TTL, invalidation, limiter, outage, and recovery. |
| R2 and private files | BLOCKED | Local/hosted staging | No isolated bucket credentials were qualified. A separate configured bucket passed HEAD and synthetic upload/read/metadata/delete plus public-access checks; owner-scoped application access and cross-user isolation were not tested. | Verify owner-scoped synthetic upload, streaming, metadata, size, denial, cache headers, and deletion against isolated staging. |
| Contract/document workflows | BLOCKED | Local/hosted staging | Fixture browser flows and local transient SLA preview passed. No authenticated persistent create/save/file workflow ran; provider gates and signed catalogue are absent. | Complete a two-user end-to-end workflow after approved release, auth, Redis, and R2 gates are ready. |
| PDF capacity | PASS | Production-mode local web container | 46 direct worker renders succeeded; 2 workers/48 queue accepted 50 and rejected 8; cancellation recovered; peak container sample 490.2 MiB/1.5 GiB. | Still qualify authenticated route, hosted memory, hard timeout, crash injection, and soak. |
| Payment sandbox and webhooks | BLOCKED | Local/hosted staging | Stripe test-mode and PayPal sandbox read-only metadata checks passed against `.env.local`; Razorpay webhook configuration remains indeterminate. No checkout, payment, or webhook event ran. | Configure isolated staging sandbox endpoints and execute signature, duplicate, replay, ordering, fencing, settlement, reversal, and retry cases. |
| Email and QStash | BLOCKED | Local/hosted staging | Resend sender/template metadata passed against `.env.local`, but no message was sent. QStash read-only queue/schedule listings returned HTTP 200 with zero entries; no job was published or executed. | Use approved isolated test recipients/jobs; verify refusal, signatures, idempotency, retries, and recovery. |
| Sentry | BLOCKED | Local/hosted staging | Staging Sentry format fails, no staging event/source-map upload was verified, and the configured project API returned HTTP 403. | Supply a scoped staging project credential and verify redacted events and build-matched private maps. |
| Catalogue readiness | BLOCKED | Production-mode local process | No signed active release was available. Public content pages showed unavailable-content copy and sitemap failed closed with HTTP 500. | Load only an authorized signed and legally approved catalogue release; verify discovery, filtering, pagination, sitemap, and outage behavior. |
| Full product readiness | BLOCKED | Production-mode local process | Release qualification exited non-zero; required release, configuration, auth, storage, and API gates remain unmet. | Clear every mandatory readiness gate and rerun `pnpm release:qualify` until all required states pass. |
| Public route performance | FAIL | Production-mode local process / persistent MongoDB | Public routes returned HTTP 200 with unavailable catalogue/content copy; sitemap returned 500 without a validated release. Robots/liveness returned 200; exact local timings are in `PERFORMANCE_BASELINE.md`. No provider timings were available. | Activate only an approved signed release and isolated Redis, then rerun content, failure, and latency checks with dependency timings. |
| Deployment and exact commit SHA | BLOCKED | Vercel/GitHub | Last recorded provider observations reported Production on `main` at `ef76db9382f83c945ef2590048bb75992b68a052`, Preview without user variables, and a Hobby team; current identity, deployment, Preview, and plan state are inaccessible/unverified (see controlled blocker register). Prior Production runtime was reported in `iad1` vs the Atlas primary in `AP_SOUTH_1`; no staging cross-region RTT was measured. | Obtain authorized read-only access to the exact team/project, verify current state, confirm an eligible isolated Preview path, and measure dependency RTTs before publishing only a reviewed engineering SHA. |
| Cloudflare security | FAIL | Public ingress | Apex and `www` remain DNS-only to Vercel; Cloudflare HTTP proxy/WAF is bypassed. No ingress setting changed. | Validate a supported proxy/origin and forwarded-IP policy before any owner-authorized change. |
| Production MongoDB backup and migration readiness | BLOCKED | Production | The owner-authorized checker connected only for `ping`/`hello`; no documents were read/written and no migration ran. Existing control-plane evidence reports no enabled backup/PITR or snapshot. | Owner-approved recoverable backup, isolated restore, exact target identity confirmation, then separately approved migration. |
| Mutation testing | FAIL | Local code | Final full Node 22 run: 3,498 killed, 459 survived, 32 timed out, 9 uncovered, and 1 invalid generated mutant across 3,999 mutants (88.29% overall; 88.49% covered score). Per-file evidence is in `PERFORMANCE_BASELINE.md`. | Review remaining meaningful survivors, timeouts, uncovered and invalid mutants; do not weaken thresholds or exclude meaningful mutants. |
| Rollback | NOT TESTED | Hosted Preview/Production | No eligible Preview deployment or rollback target exists; no Production change was made. | Test provider rollback on an isolated Preview and separately document data/external side effects. |
| SLA legal approval | BLOCKED | Product release | Manifest remains unsigned; approval and unresolved drafting decisions are still outstanding. | Obtain recorded legal approval and reconcile the compiled pack/release version without bypassing validation. |
| Pack signature verification readiness | BLOCKED | Product release | Unsigned packs are rejected; source/checksum validation is not authenticity. A test-vector harness is ready, but no approved signature specification, verifier, trust anchor, or authorized signed test vectors exist. | Pack/security authority must approve signature format, verifier, key trust/lifecycle, failure policy, and positive/negative vectors; supply the authorized artifact and trust anchor. |
| Security-review skill availability | HISTORICAL BLOCKED; COMPLETE LOCALLY | Repository | The earlier checkpoint lacked `.agents/skills/security-review/SKILL.md`. The owner later approved the pinned `code-review-security` bundle; release qualification verifies its hashes and the local source review is recorded in [the security review report](../security/SECURITY_REVIEW.md). Independent hosted security acceptance remains pending. | Review the local findings and perform separately authorized hosted security qualification on verified staging; do not represent this local review as an independent formal audit. |
| Environment-aware preflight | FAIL — SOURCE LIMIT | Local source and historical test evidence | The input-only preflight reports configuration names/formats but does not establish provider identity or last-success verification. A prior run reported Production-matching private staging values; current private state was not inspected or reverified, and that historical PASS is not staging isolation. | Add tested environment classification and distinct configuration/connectivity/functionality/workflow fields without exposing values; retain provider identity as unverified until owner-approved checks pass. |
| Live probe side-effect boundary | SOURCE BOUNDARY PASS; HOSTED QUALIFICATION PENDING | Current source and local regression tests; prior live run is historical | The current live checker is limited to allowlisted read-only operations, including R2 bucket HEAD; object writes are isolated to a separate staging checker. A prior configured-target run performed a synthetic R2 object round-trip, a recorded scope deviation excluded from qualification evidence. | Preserve the read-only source boundary. Run the separate object-write flow only after its exact staging target, credential scope, operation, and cleanup receive owner approval. |
| External release inputs | BLOCKED | Local/hosted staging | Signed pack and signature metadata/specification, trusted key/legal record, isolated mandatory provider scopes, off-machine backup, and deployment/rollback inputs are absent; the release preflight reports them without values. | See `RELEASE_INPUTS_REQUIRED.md` for exact owner, scope, and validation steps. |
| Final Git inventory | HISTORICAL SNAPSHOT | Engineering worktree | This earlier report recorded 104 modified tracked, 1 deleted tracked, 97 collapsed untracked entries, and 0 staged at the same engineering SHA. The accepted current inventory is recorded in [release inputs](../../RELEASE_INPUTS_REQUIRED.md): 110 modified tracked, 1 deleted tracked, 184 individual untracked files (94 collapsed entries), 0 staged. The path/provenance of one earlier staged entry remains unknown. | Preserve all existing work. No commit, push, or deployment occurred during this documentation reconciliation. |

### Startup and recovery commands

Run these commands from the repository root with Docker, Node 22.18.0+, and pinned pnpm available:

```bash
pnpm staging:init
pnpm staging:check
pnpm staging:db-start
pnpm staging:start
pnpm staging:status
curl -fsS http://127.0.0.1:3000/api/health
# Compose healthcheck performs the authenticated /api/ready request.
pnpm staging:backup
pnpm staging:restore-check
pnpm staging:stop
```

`staging:start` currently stops at product seeding, as documented above. `staging:stop` preserves named volumes. Do not run `docker compose down -v`. The backup and restore commands operate only on synthetic local staging and do not touch Production.

## Final Git path inventory

The current full porcelain inventory contains 199 paths: 104 modified tracked, 1 deleted tracked, 94 untracked, and 0 staged. The detailed classification and path list immediately below describe the earlier 191-path snapshot (104 modified, 1 deleted, 86 untracked), not the current complete inventory. The worktree was already dirty at task start; all existing work remains in place. No path was reset or discarded. Git status classifies tracked/untracked state but cannot establish authorship; ignored local configuration, backup, and database files are excluded.

| Classification | Count |
| --- | ---: |
| Build, deployment, infrastructure, or tooling configuration | 42 |
| Documentation | 30 |
| Product release metadata | 1 |
| Generated build types | 1 |
| Application source | 73 |
| Tests and test configuration | 44 |
| Unknown paths | 0 |

The 160 implementation, infrastructure, release-metadata, and test paths are separated from 30 documentation paths and one generated type file above. Git status cannot establish which dirty paths were authored by the user before this qualification; all existing dirty work was preserved and no unknown path was overwritten. The non-ignored inventory contains no credential file or local database/backup artifact. `.env.local`, `.staging/staging.env`, the Mongo key file, and local backups remain ignored local state; values were not copied into this report.

### Build, deployment, infrastructure, or tooling configuration (42)

-  M .env.example
-  M .github/workflows/ci.yml
-  M .gitignore
- ?? .node-version
- ?? .nvmrc
-  M next.config.ts
-  D package-lock.json
-  M package.json
-  M playwright.config.ts
-  M pnpm-lock.yaml
-  M pnpm-workspace.yaml
- ?? buildpack/tools/README.md
-  M scripts/check-infra.ts
-  M scripts/final-check.sh
-  M scripts/seed-product-content.ts
-  M scripts/sentry-cli.ts
-  M stryker.config.mjs
-  M tsconfig.json
-  M vercel.json
- ?? .dockerignore
- ?? Dockerfile
- ?? compose.yaml
- ?? docker/staging/init-replica.js
- ?? docker/staging/mongo-health.js
- ?? docker/staging/mongo-users.js
- ?? docker/staging/persistence-proof.js
- ?? docker/staging/restore-verify.js
- ?? scripts/clean-playwright-types.d.mts
- ?? scripts/clean-playwright-types.mjs
- ?? scripts/compile-rulepack.ts
- ?? scripts/local-qualification.sh
- ?? scripts/migrate-mongo.ts
- ?? scripts/playwright-dist.cjs
- ?? scripts/playwright-dist.d.cts
- ?? scripts/profile-pdf-worker.ts
- ?? scripts/require-node-runtime.d.mts
- ?? scripts/require-node-runtime.mjs
- ?? scripts/staging-config.ts
- ?? scripts/staging-data-manifest.ts
- ?? scripts/staging-smoke.mjs
- ?? scripts/staging.sh
- ?? scripts/test-mutation.sh

### Documentation (30)

-  M AGENTS.md
-  M CONTRIBUTING.md
-  M README.md
-  M SECURITY.md
-  M buildpack/docs/03-rule-pack-spec.md
-  M buildpack/docs/08-audit-and-versioning.md
-  M buildpack/docs/13-open-issues.md
-  M docs/IMPLEMENTATION.md
- ?? PERF.md
- ?? docs/architecture/API_GATEWAY.md
- ?? docs/architecture/AUTHENTICATION_AND_COOKIES.md
- ?? docs/architecture/BACKGROUND_JOBS.md
- ?? docs/architecture/CACHING_AND_REDIS.md
- ?? docs/architecture/MONGODB_AND_PAGINATION.md
- ?? docs/architecture/STORAGE_AND_PDF.md
- ?? docs/architecture/SYSTEM_ARCHITECTURE.md
- ?? docs/audits/NITISARA_ENGINEERING_AUDIT.md
- ?? docs/implementation/IMPLEMENTATION_TRACKER.md
- ?? docs/operations/DEPLOYMENT_AND_ROLLBACK.md
- ?? docs/operations/DOMAIN_AND_ORIGIN_VERIFICATION.md
- ?? docs/operations/FINAL_DEPLOYMENT_REPORT.md
- ?? docs/operations/FINAL_PRODUCTION_DEPLOYMENT.md
- ?? docs/operations/FINAL_RELEASE_HANDOVER.md
- ?? docs/operations/PRODUCTION_ENVIRONMENT_IDENTITY.md
- ?? docs/operations/PRODUCTION_READINESS.md
- ?? docs/operations/PRODUCTION_VERIFICATION_REPORT.md
- ?? docs/operations/STAGING_DEPLOYMENT_AND_QUALIFICATION.md
- ?? docs/performance/OPTIMIZATION_REPORT.md
- ?? docs/performance/PERFORMANCE_BASELINE.md
- ?? docs/security/SECURITY_REVIEW.md

### Product release metadata (1)

-  M buildpack/rulepack/manifest.yaml

### Generated build types (1)

-  M next-env.d.ts

### Application source (73)

-  M src/app/api/graphql/route.ts
-  M src/app/api/v1/admin/overview/route.ts
-  M src/app/api/v1/admin/users/route.ts
-  M src/app/api/v1/billing/checkout/route.ts
-  M src/app/api/v1/billing/webhook/[provider]/route.ts
-  M src/app/api/v1/contracts/file/route.ts
-  M src/app/api/v1/contracts/review/route.ts
-  M src/app/api/v1/contracts/route.ts
-  M src/app/api/v1/sla-intake/route.ts
-  M src/app/api/v1/templates/route.ts
-  M src/app/api/v1/turnstile/siteverify/route.ts
- ?? src/app/api/ready/route.ts
-  M src/app/contracts/[id]/page.tsx
-  M src/app/contracts/category/[slug]/page.tsx
-  M src/app/page.tsx
-  M src/app/sitemap.ts
-  M src/components/product/admin-overview.tsx
-  M src/components/product/admin-ui.tsx
-  M src/components/product/admin-users.tsx
-  M src/components/product/admin-views.tsx
-  M src/components/product/app-shell.tsx
-  M src/components/product/client-api.ts
-  M src/components/product/library-filters.ts
-  M src/components/product/library-views.tsx
-  M src/components/product/payment-history.tsx
-  M src/components/product/templates-view.tsx
-  M src/components/seo/nitisara-landing.tsx
-  M src/components/seo/public-discovery-pages.tsx
-  M src/components/seo/public-site.tsx
-  M src/lib/auth/shell.ts
-  M src/lib/billing/webhook-events.ts
-  M src/lib/cloudflare/turnstile.ts
-  M src/lib/config/public-props.ts
-  M src/lib/config/production-readiness.ts
- ?? src/lib/config/runtime-readiness.ts
-  M src/lib/config/sentry-check.ts
-  M src/lib/contracts/document.ts
-  M src/lib/contracts/overview.ts
-  M src/lib/contracts/pdf.ts
-  M src/lib/contracts/product-release-source.ts
-  M src/lib/contracts/product-release.ts
-  M src/lib/contracts/records.ts
-  M src/lib/contracts/sla-intake/availability.ts
-  M src/lib/contracts/sla-intake/pack-data.json
-  M src/lib/graphql/schema.ts
-  M src/lib/mongo/migration.ts
-  M src/lib/mongo/options.ts
-  M src/lib/mongo/store.ts
-  M src/lib/seo/product-content.ts
-  M src/lib/seo/public-pages.ts
-  M src/lib/supabase/client.ts
-  M src/lib/supabase/proxy.ts
-  M src/lib/supabase/server.ts
-  M src/lib/upstash/redis.ts
-  M src/sentry.server.config.ts
- ?? src/components/product/app-shell-loader.tsx
- ?? src/lib/auth/shell-content.ts
- ?? src/lib/cloudflare/turnstile-request.ts
- ?? src/lib/contracts/overview-stream.ts
- ?? src/lib/contracts/pdf-worker-entry.mts
- ?? src/lib/contracts/pdf-worker.ts
- ?? src/lib/http/security-headers.ts
- ?? src/lib/mongo/contract-list.ts
- ?? src/lib/mongo/overview-projection.ts
- ?? src/lib/mongo/pagination.ts
- ?? src/lib/mongo/schema.ts
- ?? src/lib/mongo/webhook-events.ts
- ?? src/lib/perf/cache-telemetry.ts
- ?? src/lib/supabase/cookie-options.ts
- ?? src/lib/upstash/app-cache.ts
- ?? src/lib/upstash/cache-core.ts
- ?? src/lib/upstash/cache-keys.ts
- ?? src/lib/upstash/redis-options.ts

### Tests and test configuration (44)

-  M tests/edge/integration-props.test.ts
-  M tests/unit/api-gate.test.ts
-  M tests/unit/auth-intent.test.ts
-  M tests/unit/auth-recent.test.ts
-  M tests/unit/billing-stripe.test.ts
-  M tests/unit/billing-webhooks.test.ts
-  M tests/unit/contracts-domain.test.ts
-  M tests/unit/env-contract.test.ts
-  M tests/unit/graphql-schema.test.ts
-  M tests/unit/integration-props.test.ts
-  M tests/unit/library-views.test.ts
-  M tests/unit/mongo-migration.test.ts
-  M tests/unit/mongo-options.test.ts
-  M tests/unit/playwright-dist-dir.test.ts
-  M tests/unit/product-release.test.ts
-  M tests/unit/pnpm-store-layout.test.ts
-  M tests/unit/production-readiness.test.ts
-  M tests/unit/project-slug.test.ts
-  M tests/unit/public-pages.test.ts
-  M tests/unit/r2-copy.test.ts
-  M tests/unit/sentry-cli-fallback.test.ts
-  M tests/unit/staff-access.test.ts
-  M tests/unit/sla-availability.test.ts
-  M tests/visual/playwright.config.ts
-  M tests/visual/protected.spec.ts
- ?? tests/unit/auth-cookie-options.test.ts
- ?? tests/unit/cache-aside.test.ts
- ?? tests/unit/cache-bounds.test.ts
- ?? tests/unit/cache-keys.test.ts
- ?? tests/unit/cache-metrics.test.ts
- ?? tests/unit/client-api.test.ts
- ?? tests/unit/local-qualification.test.ts
- ?? tests/unit/mongo-pagination.test.ts
- ?? tests/unit/mongo-schema.test.ts
- ?? tests/unit/mongo-webhook-events.test.ts
- ?? tests/unit/overview-projection.test.ts
- ?? tests/unit/pack-release.test.ts
- ?? tests/unit/pdf-worker-probe.test.ts
- ?? tests/unit/redis-timeout.test.ts
- ?? tests/unit/security-headers.test.ts
- ?? tests/unit/staging-config.test.ts
- ?? tests/unit/runtime-readiness.test.ts
- ?? tests/unit/stryker-config.test.ts
- ?? tests/unit/typescript-inputs.test.ts

### Previously recorded local and ignored-state snapshot (historical; NOT REVERIFIED)

The earlier inventory reported `.env.local`, `.staging/staging.env`, the Mongo key file, and local backup archives as Git-ignored; current private-file presence and ignore status were not checked in this documentation update. The prior report described `.env.example` as a tracked names/placeholders template and said Compose and staging scripts reference private local configuration without embedding values; those statements were not independently rechecked here. A prior Git inventory reported no credential file, database volume, backup archive, or runtime build output; this documentation update did not check those paths. The regenerated buildpack/rulepack/manifest.yaml change is limited to the source checksum for sla/placeholders.yaml.



### Backup destination check correction

A prior check found no authorized remote destination and reported that `rclone`, `restic`, `aws`, `gcloud`, and `az`, plus their known local config paths, were absent. Other tools or shell environment names were not exhaustively inspected; no remote destination was used.

## Historical environment-aware qualification snapshot

### Environment files and scope

| File | Presence and handling | Assignments | Classification and current disposition |
| --- | --- | ---: | --- |
| `.env.local` | HISTORICAL: reported present, mode `0600`, Git-ignored | 53 | Mixed Production-configured and sandbox settings. Its Supabase URL identifies the known Production project; MongoDB points to remote Atlas; R2 bucket name is not the staging bucket; Resend sender is on the Production domain. Stripe and Razorpay key formats are test mode, and the PayPal check used Sandbox. The Upstash target identity was not independently established. |
| `.staging/providers.env` | HISTORICAL: reported present, mode `0600`, Git-ignored | 37 | Not isolated. All 37 names shared with `.env.local` had exactly matching values in the in-memory comparison. Do not treat the preflight's file-shape PASS as staging qualification. |
| `.staging/staging.env` | HISTORICAL: reported present, mode `0600`, Git-ignored | 62 | Not valid for the staging procedure: `pnpm staging:check` fails its structure check. All 53 names shared with `.env.local` had exactly matching values, including the generic Mongo URI classified as remote Atlas. The running container's previously inspected Mongo target is loopback, but it was not restarted; do not use this invalid file to recreate or restart staging. |
| `.env` | Absent | — | No configuration loaded from this file. |
| `.env.example`, `staging.providers.env.example` | Present, tracked templates | 49 / 34 | Names-only templates; not credentials. |

The prior inventory reported no matching provider/Mongo names in the inherited process environment. File names, modes, assignment counts, and comparisons were inspected without printing or recording values. Do not replace or rewrite the existing private files as part of this qualification.

### Credential-variable presence inventory

`present` means only that the variable name is assigned; it does not mean that the target is isolated, valid, or authorized for staging.

| Service | Variables present | `.env.local` | `.staging/providers.env` | `.staging/staging.env` |
| --- | --- | --- | --- | --- |
| App origin | `NEXT_PUBLIC_SITE_URL`, `PROJECT_SLUG` | present | absent | present |
| Supabase | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | present | present | present |
| Turnstile | `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | present | present | present |
| MongoDB | `MONGODB_URI`, `MONGODB_DB` | present | absent | present |
| Upstash | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | present | present | present |
| R2 | `CLOUDFLARE_R2_ENDPOINT`, `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY`, `CLOUDFLARE_R2_BUCKET_NAME` | present | present | present |
| Stripe | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | present | present | present |
| Razorpay | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_MONTHLY_PLAN_ID`, `RAZORPAY_ANNUAL_PLAN_ID` | present | present | present |
| PayPal | `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID`, `PAYPAL_MONTHLY_PLAN_ID`, `PAYPAL_ANNUAL_PLAN_ID` | present | present | present |
| Resend | `RESEND_API_KEY`, `RESEND_FROM`, `RESEND_TEMPLATE_ID` | present | present | present |
| QStash | `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY` | present | present | present |
| Sentry | `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | present | present | present |
| Cron | `CRON_SECRET` | present | present | present |

### Provider and infrastructure qualification

| Service | Environment classification | Configuration | Connectivity | Functionality | Security / full workflow | Evidence and remaining gate |
| --- | --- | --- | --- | --- | --- | --- |
| Supabase Auth | Production project | PASS | PASS | NOT TESTED | BLOCKED | Read-only Auth settings were reachable; Google OAuth was enabled and SMS configured, while Azure/Apple were not enabled and email delivery was unverified. No user or session flow ran. Isolated staging project and two synthetic users are still required. |
| Turnstile | Production-site configuration; no isolated staging pair | PASS | PASS | BLOCKED | BLOCKED | Siteverify responded and rejected a synthetic invalid token. The browser loaded the site key/script, but the challenge iframe/token did not appear: `brunhild.challenges.cloudflare.com` has AAAA resolution only in these checks, and this runner has no usable IPv6 route. No valid, expired, or replayed token was tested. Use an isolated staging pair and a browser network with IPv6 reachability. |
| Upstash | Configured hosted target; account/environment identity unverified | PASS | PASS | NOT TESTED | BLOCKED | Three read-only PINGs returned PONG at 1,330, 740, and 324 ms (median 740 ms). No Production cache writes, expiry, invalidation, or limiter test was run. Staging isolation remains unproven. |
| R2 | Configured non-staging bucket | PASS | PASS | NOT TESTED | BLOCKED | Bucket HEAD passed; public `r2.dev` access was disabled. The application ownership path and private-download controls were not qualified. **Scope deviation:** the earlier live checker also PUT/HEAD/GET/DELETEd one unique synthetic object on the configured `.env.local` bucket and confirmed it absent. That write was outside this task's Production read-only allowance and is excluded from all PASS evidence. Do not repeat without an isolated staging bucket. |
| Stripe | Sandbox key format | PASS | PASS | NOT TESTED | BLOCKED | Read-only account/webhook metadata accepted the test-mode credential and expected event metadata. No payment or webhook event ran; use an isolated staging endpoint for event verification. |
| Razorpay | Sandbox key format | PASS | PASS | NOT TESTED | BLOCKED | Read-only plans request succeeded. The merchant webhook registration was not verified. No payment or webhook event ran. |
| PayPal | Sandbox | PASS | PASS | NOT TESTED | BLOCKED | Sandbox authentication and configured webhook metadata passed. No transaction or webhook event ran. |
| Resend | Production-domain sender configuration | PASS | PASS | NOT TESTED | BLOCKED | Sender/domain and published template metadata were readable. No message was sent; staging delivery requires an isolated test recipient. |
| QStash | Configured account; isolation unverified | PASS | PASS | NOT TESTED | BLOCKED | Read-only queue and schedule list calls returned HTTP 200 with zero entries. No message was published or executed. Local signature tests are not hosted job qualification. |
| Sentry | Configured API token; project target access insufficient | PASS | FAIL | NOT TESTED | BLOCKED | The current-credentials endpoint returned HTTP 200 with `org:ci`; organization/project metadata calls returned HTTP 403 because `org:read` and `project:read` are absent. No event or source map was sent. Request the minimum project metadata access or provide the correct staging project credentials, then test a redacted synthetic event. |
| Production MongoDB | Remote Atlas | PASS | PASS | NOT TESTED | BLOCKED | `ping` and `hello` verified connectivity/topology only. No documents, collections, schema, or migration state were read; no write or migration ran. Restorable backup and isolated restore are still missing. |
| Local persistent MongoDB | Existing loopback container | FAIL | PASS | NOT TESTED | BLOCKED | The current process/container answered liveness and an earlier read-only replica-set check succeeded. The private staging env file now fails `pnpm staging:check`; do not restart it until the owner repairs that file to contain only validated local staging values. Previous persistence/restore evidence is local and same-machine only. |
| Cloudflare zone | Production zone; Free plan | PASS | PASS | NOT TESTED | FAIL | Read-only zone/DNS/TLS checks found apex and `www` DNS-only; TLS was Full, Always HTTPS on, minimum TLS 1.2. Ruleset API inspection failed, and DNS-only app records bypass Cloudflare proxy/WAF. No change was made. |
| Vercel | Production project | HISTORICAL / NOT REVERIFIED | HISTORICAL / NOT REVERIFIED | NOT TESTED | BLOCKED | The last recorded metadata reported a READY deployment on `main` at `ef76db9382f83c945ef2590048bb75992b68a052` and Preview without user-defined configuration except the commit variable. Current state is not reverified; no deployment or plan change was made in that recorded check. |

The live checker is not a staging qualification tool: it loaded `.env.local` and exited 1. The input-only preflight exited 1. Although it reported several provider `configurationStatus: PASS` results, those values are not isolated, and its JSON does not prove environment identity. `pnpm staging:check` also exited 1. Product release readiness remains BLOCKED; the older running web container's `/api/ready` returns 404, while the separate sanitized build compiled the readiness route. Do not call the container ready or restart it from the invalid env file.

### Current command results

| Check | Status | Evidence |
| --- | --- | --- |
| Node/pnpm and frozen install | PASS | Node `v22.18.0`, pnpm `12.23.0`; frozen install completed without lockfile changes. |
| Typecheck | PASS | `pnpm typecheck` exit 0. |
| Unit/edge/Vitest | PASS | 558 Node tests plus 5 Vitest tests passed. |
| Playwright | PASS | 30 functional and 22 desktop/phone fixture scenarios passed; no hosted auth/provider calls. |
| Sanitized production build | PASS | `pnpm build` compiled with dotenv values blanked; 2,078,955 JavaScript bytes across 40 files, largest 481,748 bytes, within the configured bundle budget. |
| Dependency audit | PASS | `pnpm audit --audit-level=low` reported no known vulnerabilities. |
| Go race / vet | PASS | Both required Go commands exited 0. |
| Actionlint | PASS | Pinned `go run .../actionlint@v1.7.7 .github/workflows/ci.yml` exited 0; standalone binary is absent. |
| Final check | PASS | `bash scripts/final-check.sh` exited 0, including tests, email refusal, and Go tests. |
| Static infra check | PASS | Name/format checks only; no provider call. |
| Live infra check | FAIL | Exit 1; provider results are separated above. |
| Staging live probe | FAIL | `pnpm infra:check:staging` exited 1 during private staging configuration loading, before provider probes; no staging connectivity was attempted. |
| Staging config check | FAIL | Private local staging env structure invalid. |
| Input-only release preflight | BLOCKED | Exit 1; unsigned pack, legal/trust inputs, isolated credentials, off-machine recovery, deployment/rollback, and skill remain unresolved. |
| Full mutation suite | FAIL | Not rerun: no mutation-target code changed in this turn. Latest complete run remains 3,999 total, 3,498 killed, 459 survived, 32 timed out, 9 uncovered, 1 invalid; 88.29% overall / 88.49% covered. |

No commit, push, deployment, DNS change, Production payment, email, migration, or MongoDB application-data mutation occurred. The temporary R2 object operation is documented above and was confirmed absent. Production remains NO-GO.

## 2026-12-05 R2 probe and staging-isolation remediation

The current source separates the read-only live check from a dedicated staging write qualification. `infra:check:live` uses only approved metadata reads, MongoDB `ping`/`hello`, Redis `PING`, PayPal sandbox token exchange, and the unauthenticated health route. The R2 path issues only `HeadBucket`; its result reports configuration, credential acceptance, connectivity, and bucket HEAD separately, while environment identity and object upload/download remain `NOT TESTED`. Authenticated HTTP calls use `redirect: error`; the existing health probe keeps its one-redirect canonical-host rule. The previous synthetic R2 object round-trip remains a historical scope deviation and was not repeated.

| Gate | Status | Evidence | Remaining action |
| --- | --- | --- | --- |
| Read-only live infrastructure checker | HISTORICAL: PASS | Source allowlist and unit tests constrain fetch calls to metadata GETs, Redis `PING`, and PayPal token exchange; custom ports and unexpected queries are rejected. R2 uses only `HeadBucketCommand`; no queue/email/payment/database writes are in this checker. Provider output reports configuration, environment identity, credentials, connectivity, metadata, write qualification, and cleanup separately. | Keep these operation allowlists and tests when changing provider checks. |
| Selected configured-target read-only probes | HISTORICAL: PASS | The latest `infra:check:live` run reached Upstash `PING`, MongoDB `ping`/`hello`, R2 bucket HEAD, Resend metadata, Stripe test-mode metadata, PayPal Sandbox metadata, and application liveness. This run used `.env.local` and does not qualify staging. |
| Overall live infrastructure qualification | HISTORICAL: FAIL | Exit 1: Supabase settings were reachable but Azure/Apple OAuth were absent; Sentry project access was rejected; Razorpay plans were reachable but webhook registration remains unverified. |
| R2 live target identity | HISTORICAL: NOT TESTED | R2 bucket HEAD succeeded. The result explicitly labels environment identity `NOT TESTED`; no staging allowlist was used. | Approve a distinct staging account/bucket and dedicated key before staging writes. |
| R2 upload/download permission | HISTORICAL: NOT TESTED | Live checker issues no object PUT, GET, or DELETE. | Use `pnpm infra:check:r2:staging-write` only after the pending allowlist and scoped staging credential are approved. |
| Staging local Mongo configuration | HISTORICAL: FAIL | `pnpm staging:check` rejected `.staging/staging.env` as invalid structure; unknown generic database settings are rejected. | Owner replaces the malformed file with freshly generated loopback-only `STAGING_MONGO_*` settings. Preserve the current file until owner replacement. |
| Staging provider isolation | HISTORICAL: BLOCKED | A prior inventory reported the private provider file as Git-ignored/owner-private and its values as Production-matching; current private-file state was not reverified. No values were loaded into staging provider clients in that recorded run. | Supply genuinely isolated credentials and a `STAGING_ENVIRONMENT=staging` marker, then pass the production-reuse comparison. |
| Staging R2 resource approval | BLOCKED | The target path is recorded as untracked and not ignored. A prior metadata-only observation reported a regular file with mode 0664; current mode was not rechecked. Group/other read bits would create a potential exposure concern if still present, but secret exposure is not established. Contents, owner, classification, and approval status were not inspected or verified. The prior run reported no staging write; private credential state was not rechecked. | The repository maintainer and authorized R2 owner must establish ownership, intended Git status, classification, inspection authorization, and approved storage model. Then verify a staging-only account, bucket, prefix, and least-privilege key. No permission change or deletion is authorized. |
| Staging R2 write workflow | BLOCKED | No authorized staging target is established in the approval record. A previous command stopped before client construction; this correction did not execute it or inspect private credential files. Fake-client tests cover create-only upload, per-run metadata, exact readback, conditional delete, no overwrite, and refusing cleanup when provenance does not match. | Obtain separate target and operation approvals, then run only against the independently verified isolated target. |
| Staging provider live probes | HISTORICAL: BLOCKED | `pnpm infra:check:staging` stopped during staging configuration/isolation validation; it made no provider calls. | First repair staging files and complete provider target approval. |
| Previously recorded code tests | HISTORICAL: PASS | Node 22.18.0 / pnpm 12.23.0: `bash scripts/final-check.sh` passed 573 Node tests, 5 Vitest tests, the email refusal guard, and Go tests. `pnpm typecheck` passed; focused infrastructure/staging tests passed 23/23. |

Previously recorded command evidence (HISTORICAL; NOT REVERIFIED): pnpm infra:check passed static checks. Earlier staging checks reported invalid local configuration and Production-value reuse; no private files were inspected for this correction. The earlier staging infrastructure and R2 write commands stopped before provider requests. The earlier live check used Production-configured inputs and did not qualify staging. These results are retained as history, not current resource verification.

Older procedure text described the target map as a tracked approval record. Git metadata for this worktree instead reports infra/staging-r2-target.json as untracked and not ignored. Its contents, owner, classification, and approval status have not been verified; do not describe it as checked in or claim its fields are unset. Earlier command notes describe the R2 workflow inputs, but this correction did not execute scripts or inspect private configuration. The same-machine backup and volume evidence is historical local recovery, not disaster recovery. Legal, authentication, provider, edge-protection, backup, and rollback gates remain open. The owner-approved local security source review is recorded below. Production remains NO-GO.

## Staging resource identity and release gate disposition

No staging-only resource identity is currently VERIFIED in the available evidence. Statuses below describe the repository record, not live provider state. MISSING means no staging identity is established in approved evidence; it does not prove that no resource exists. Prior dashboard and local-configuration observations are HISTORICAL and NOT REVERIFIED. This correction did not access providers, dashboards, staging, Production, or private configuration. Role labels name responsibilities only; every named individual owner remains OWNER UNKNOWN.

| Required staging service | Status | Evidence classification | Owner and next action |
| --- | --- | --- | --- |
| MongoDB | MISSING | Prior Atlas observations described the Production cluster. No staging cluster/database identity is verified. A local fixture is not a cloud staging target. | DBA: provide an isolated target, least-privilege roles, and approved connection limits. |
| Supabase Auth | MISSING | Prior records described a Production project. No dedicated staging project or approved test tenant is verified. | Supabase owner: establish an isolated project or approved tenant and synthetic test accounts. |
| Turnstile | MISSING | Prior records described one widget; current staging widget identity is UNVERIFIED. | Cloudflare owner: establish a staging-only widget and approved hostname. |
| Upstash Redis | MISSING | Prior Production database observations are HISTORICAL. No staging database or isolated namespace is verified. | Upstash owner: provide a separate database or explicitly approved isolated namespace and quotas. |
| Cloudflare R2 | BLOCKED | The target-map file is present locally, untracked and not ignored, mode 0664. Group and other-user read bits create a potential exposure concern, but its contents were not inspected and secret exposure is not established. Owner, classification, approval, bucket identity, and Production separation remain UNKNOWN or UNVERIFIED. | Repository maintainer and R2 owner: approve file classification/storage and a sanitized target map, then verify a separate account/bucket/prefix and least-privilege key. Do not change permissions or delete the file without authorization. |
| Payments | MISSING | Prior sandbox/test-mode observations are HISTORICAL. No isolated staging credentials or webhook target are verified. | Payment owner: provide sandbox credentials and a staging webhook destination. |
| Resend | MISSING | Prior sender observations are HISTORICAL. No approved staging sender and test recipient are verified. | Email owner: approve a staging sender/recipient pair. |
| QStash | MISSING | Prior queue metadata observations are HISTORICAL. No isolated destination or signing credentials are verified. | QStash owner: establish separate signing credentials and a harmless staging destination. |
| Sentry and monitoring | MISSING | Prior Production project observations are HISTORICAL. No staging project, alert route, or on-call receipt is verified. | Observability owner: provide a staging project, redacted event plan, and alert route. |
| Deployment | MISSING | Prior Vercel observations are HISTORICAL. No isolated Preview/staging target, domain, or rollback target is verified. | Platform owner: establish an eligible isolated target and immutable release/rollback evidence. |
| Signed product pack and legal approval | BLOCKED | The release record identifies an unsigned draft and missing legal/signature approvals. | Legal and release owners: approve and sign the exact immutable pack before activation. |
| Off-machine recovery | MISSING | Recorded local archive/restore evidence is same-machine only. No isolated off-machine target or approved RPO/RTO is recorded. | Backup owner: approve encrypted storage, retention, RPO/RTO, and isolated restore acceptance. |
| Owner-approved security source review | COMPLETE / LOCAL ONLY | Local OWASP source review is documented in [Security review](../security/SECURITY_REVIEW.md#current-skill-driven-source-review). It is not an independent hosted audit. | Independent security reviewer: assess the exact deployed SHA and isolated target after access and resource approvals. |
| Readiness token and monitor | UNVERIFIED / BLOCKED | Source requires NITISARA_READINESS_TOKEN. No deployed token or monitor configuration was inspected for this correction. | Platform and monitoring owners: approve a named read-only target, token handling, monitor, and rotation evidence. |

No A01–A13 operation is authorized by this inventory.

### Previously recorded command results (historical; not reverified)

| Command | Status | Exact outcome |
| --- | --- | --- |
| `mise exec node@22.18.0 -- pnpm staging:check` | HISTORICAL: FAIL | Local staging file structure is invalid; its separate provider-isolation gate is BLOCKED because values reuse Production. Git-ignore protection passes. No provider values were loaded. |
| `mise exec node@22.18.0 -- pnpm infra:check` | HISTORICAL: PASS | Static resource naming and format checks only; no provider call. |
| `mise exec node@22.18.0 -- pnpm infra:check:live` | HISTORICAL: FAIL | Read-only/metadata probes used `.env.local`, which is Production-configured. Supabase OAuth completeness and Sentry metadata access failed; Razorpay webhook readiness remains unverified. This does not qualify staging. |
| `mise exec node@22.18.0 -- pnpm infra:check:staging` | HISTORICAL: BLOCKED | Exited during staging isolation validation before provider calls. |
| `mise exec node@22.18.0 -- pnpm infra:check:r2:staging-write` | HISTORICAL: BLOCKED | Exited before R2 client construction because target approval is pending and the dedicated private file is absent. No R2 request or object operation occurred. |
| `pnpm typecheck`, `pnpm test`, `bash scripts/final-check.sh` | NOT RUN for this correction | Earlier Node 22.18.0 / pnpm 12.23.0 results are historical. No application test ran for this correction. |
| Whitespace | HISTORICAL: PASS | `git diff --check` passed for tracked changes, and a trailing-whitespace scan of all six updated report files found none. |

At the time of that recorded command set, the checkout was on `codex/nitisara-contracts-engineering`; the pre-existing dirty tree and private staging files were preserved. Production remains NO-GO, staging integration remains BLOCKED, and no new provider-backed product workflow or performance result is claimed.

### Documentation correction validation

| Check | Result | Scope |
| --- | --- | --- |
| Markdown headings and hierarchy | PASS | Reviewed the edited operational documents. |
| Internal paths and anchors | PASS | Changed headings and cross-references were checked together. |
| R2 and security status wording | PASS | Target content remains uninspected; ownership and approval remain unknown/pending; historical security status is marked superseded. |
| Whitespace | PASS | Direct before/after document diffs contain no added trailing whitespace. |
| Application tests and staging/provider scripts | NOT RUN | The task was documentation-only and prohibited staging and provider execution. |

## Current qualification reconciliation and owner evidence

Detailed remediation procedures and checklists are maintained in [CONTROLLED_BLOCKER_CLOSURE.md](CONTROLLED_BLOCKER_CLOSURE.md). The procedures do not authorize provider changes or Production operations.

This section supersedes older status summaries where they differ; earlier observations remain historical. No provider setting, Production secret, deployment, or customer record was changed in this qualification.

### Historical safe-suite evidence

The earlier report entry of 496 Node tests and the later full-check entry of 558 Node tests describe separate historical runs. Their raw output logs, run timestamps, and source-tree fingerprints are unavailable, so they cannot be pinned to an exact uncommitted snapshot. The 575-test result below was the preceding safe rerun; the later 578-test result after the Mongo connection-lifecycle fix is recorded at the end of this document.

The focused **205/205 PASS** result is a separate local-only qualification; its category breakdown and scope limits are recorded in the [staging qualification plan](STAGING_DEPLOYMENT_AND_QUALIFICATION.md). It must not be added to or used to replace the historical 558/578/628 safe-suite counts.

| Check | Result | Scope |
| --- | --- | --- |
| Node unit/edge suite | PASS, 578/578 in the later run | Node 22.18.0 / pnpm 12.23.0; current `package.json` test-file list except `tests/unit/local-qualification.test.ts`, which invokes local qualification environment-file handling. |
| Vitest | PASS, 5/5 in 4 files | In-process helper tests only; no provider URLs. |
| Typecheck | PASS | `mise exec node@22.18.0 -- pnpm typecheck`. |
| Uploaded-template pagination regression | PASS, 2/2 | `mise exec node@22.18.0 -- pnpm exec playwright test --config tests/visual/playwright.config.ts --grep 'uploaded-template refresh discards an older page response'`; desktop and phone projects, credential-free loopback. |
| Dependency advisory check | PASS, exit 0 | `mise exec node@22.18.0 -- pnpm audit --audit-level=low`; registry advisory metadata only, no package install/download. |
| Full `final-check.sh` | NOT RUN | It would invoke the excluded local-qualification test. Its other components are present only in the separate historical full-check record. |
| `git diff --check` | PASS | Exit 0 after the current documentation changes. |

The current tree contains tests for PDF byte parity, bounded worker queue/capacity rejection, cancellation and recovery, cache invalidation failure and recovery windows, Mongo pool settings, body limits, and cursor stability when newer rows are inserted. Those are local fixtures. Mongo pool exhaustion against a running target, cross-instance cache coherence, R2/database partial-failure workflows, live ownership, and production-scale behavior remain untested. No provider-backed load test was performed.

### Historical provider observations and disposition — NOT REVERIFIED

The following provider observations are retained as history. Where an individual observation has no recorded date, its current state is **NOT REVERIFIED**. Do not use this section as evidence of present provider configuration.

- **Vercel/Upstash:** The read-only Production variable-name listing and dashboard pass found neither `UPSTASH_REDIS_REST_URL` nor `UPSTASH_REDIS_REST_TOKEN` in Vercel Production. This supersedes an older inventory row that showed them present. The Upstash Production database exists in Mumbai, but its endpoint identity cannot be matched to the Vercel project while both required names are absent. Production rate-limited APIs fail closed without Redis; this is a release blocker. No value was revealed, copied, or added.
- **MongoDB Atlas:** No current authenticated Atlas dashboard view was available. Historical read-only topology checks do not establish a verified backup, restore point, production application identity, indexes, or transaction behavior. No document query, migration, or write was performed in this qualification.
- **Cloudflare R2:** The visible Cloudflare account showed no buckets while the Vercel endpoint remains masked; whether they are the same account is unresolved. Historical `HeadBucket` evidence is metadata connectivity only. No upload/read/delete or owner-isolation test was run in this qualification. The earlier synthetic Production-configured object round-trip is documented as a scope deviation in the historical section; it was not repeated.
- **Resend:** The dashboard aggregate showed two bounces in the displayed period (one transient and one permanent). Individual recipients and message records were not opened, so the causes cannot be classified as test-address or operational failures here. The email owner must review those records privately and establish an approved staging sender/recipient before a delivery test.
- **Sentry:** A filtered 14-day issue view showed no unresolved matches. It does not prove zero runtime faults or complete event/source-map ingestion; project access and controlled staging telemetry remain unverified.
- **Search Console / GTM / GA4:** Search Console showed a processed sitemap with seven discovered pages, two indexed and one redirect, no manual action/security issue, and no Core Web Vitals data. GTM exists but reports no recent data and requests installation; no GTM loader is in app source. GA4 stream/events could not be verified, and consent-gated tracking/withdrawal is not implemented. No measurement IDs or provider settings were changed.
- **SLA / legal:** The product pack is unsigned and lacks an authorized signature specification, trust anchor, verifier, and legal approval record. The source constant `SLA_DRAFT_GENERATION_ENABLED` remains `false`; the runtime route also retains its signed-release/legal gate. No feature gate was enabled.
- **Security review:** The earlier checkpoint reported that `.agents/skills/security-review/SKILL.md` was unavailable and that review had not started. That statement is HISTORICAL and is superseded by the owner-approved local source review in [Security review](../security/SECURITY_REVIEW.md#current-skill-driven-source-review). Local source review is complete; independent hosted security acceptance is pending; real staging security qualification is blocked; privacy and retention approval remain pending. No formal independent security audit is claimed.

### Blocker owner and evidence checklist

| Blocker | Owner | Evidence required to close |
| --- | --- | --- |
| Independent hosted security acceptance | Independent security reviewer and release owner | Written review evidence bound to the exact deployed SHA and independently verified staging target; findings, severity, remediation or accepted risk, and final acceptance. Local source review is complete but does not satisfy hosted acceptance. |
| Production Redis wiring | Vercel project owner and Upstash owner | Authorized Production environment configuration of both required names without placing values in chat or repo; prove endpoint identity without exposing the token; verify fail-closed and recovered limiter behavior in an approved isolated environment. Any Production settings change requires its own explicit authorization. |
| Isolated staging and hosted app workflows | Database, Supabase, Cloudflare, payments, email, queue, observability and deployment owners | Dedicated non-Production targets and per-provider credentials; target identity, access scope and rollback plan; then run approved auth/ownership, Redis, R2, billing/webhook, email, QStash, Sentry, and failure-recovery scenarios only on those targets. |
| MongoDB production recovery and schema | Atlas/database owner and release operator | Restorable backup identifier plus isolated restore evidence; approved migration window; schema-v3 validators/indexes and transaction behavior verified against the intended isolated target before any Production migration. |
| R2 ownership and partial failures | Cloudflare/R2 owner and application owner | Confirm bucket/account identity; isolated bucket/prefix and least-privilege key; test create/read/delete ownership plus database/object-storage partial-failure recovery and orphan reconciliation. |
| Resend bounces | Email operations owner | Private review of the two bounce records and causes; approved non-customer staging sender/recipient; successful delivery, refusal, and retry evidence without exposing recipient data in reports. |
| Analytics consent | Product/privacy owner and application owner | Approved measurement IDs/configuration; consent-before-load and withdrawal tests; documented event allowlist proving no contract text, contact, or unnecessary identifiers are sent. |
| Signed SLA release | Legal approver, pack owner, release owner | Signed immutable pack; approved signature/canonicalization spec and trusted-key lifecycle; legal record bound to that digest; positive/negative verification vectors and explicit release authorization. |
| Release platform and rollback | Vercel/project owner and release owner | Eligible isolated Preview/staging target, environment separation, reviewed immutable source, readiness evidence and a tested non-Production rollback. |

### Final state for this qualification

At the preceding qualification, starting and final status were 105 tracked entries, 85 untracked entries, and zero staged. The current implementation-pass counts are recorded below. The exact file-path inventory is larger because `git status --short` groups untracked directories. Branch is `codex/nitisara-contracts-engineering`; `HEAD`, `main`, and `origin/main` remain `ef76db9382f83c945ef2590048bb75992b68a052`. Existing tracked/untracked/ignored work was preserved. No staging credential was read by the current tests, no provider setting changed, and no Production API operation was run. Production **NO-GO** and staging **BLOCKED** remain the decisions.

### Remaining remediation implementation evidence

This pass made a contained Mongo initial-connection lifecycle change and did not call providers. Current implementation evidence and limits are synchronized in [CONTROLLED_BLOCKER_CLOSURE.md](CONTROLLED_BLOCKER_CLOSURE.md). Redis has bounded REST request/retry settings, fail-closed Production limiter behavior, and reason-coded readiness; those do not remedy the absent Production names or prove outage recovery. Mongo now explicitly discards failed initial clients and starts best-effort close while allowing a fresh retry; live pool saturation/recovery and restore remain unqualified. Contract creation has a compensating R2 delete on definite database rejection, but no durable retry/reconciler for failed cleanup or indeterminate transaction outcomes. Resend has outbound delivery result classification and mock tests, but no Resend event receiver or durable event dedupe. Sentry code instrumentation/local redaction tests do not establish hosted receipt or alert coverage. GTM/GA4 loading and consent handling remain absent. The SLA source constant remains `SLA_DRAFT_GENERATION_ENABLED=false`; pack signing and legal approval are outstanding.

The latest safe validation after the Mongo code and test changes passed 578/578 Node tests (excluding the private-file qualification test), 5/5 Vitest tests, typecheck, the email refusal guard, and Go tests. The all-mode wrapper was not run because that test reads private `.env*` files; its safe components were run individually. The earlier Playwright and package-audit results remain from prior runs. No local synthetic result closes a staging or Production gate.

## Latest local engineering validation

The failed Mongo initial-connection path previously discarded its module references without explicitly closing the failed client. The new pure lifecycle helper shares concurrent connection attempts, closes a failed current client best-effort, preserves the connection error if cleanup fails, and permits a fresh retry. It does not alter pool sizes, migrations, queries, authorization, or healthy-client lifetime. The focused file passed 8/8 tests; the safe Node unit/edge set passed 578/578; Vitest passed 5/5 across 4 files; typecheck, email refusal guard, and Go tests all passed. Commands and counts are listed in [PERFORMANCE_BASELINE.md](../performance/PERFORMANCE_BASELINE.md#mongo-connection-lifecycle-recovery-qualification).

The `all` form of `bash scripts/final-check.sh` was not run because its Node list invokes `tests/unit/local-qualification.test.ts`, which reads `.env*` files while masking their keys. That private-file access is outside the task. The safe Node set excludes only that test, and the email and Go wrapper modes were run individually. Initial/final Git status was 105/106 tracked entries, 85/86 untracked entries, and zero staged; branch `codex/nitisara-contracts-engineering`, `HEAD`, `main`, and `origin/main` remain at `ef76db9382f83c945ef2590048bb75992b68a052`. No provider, staging, or Production request was made. No hosted pool, connection-interruption, transaction-retry, or performance measurement was performed.

## Final local qualification and readiness handoff

The broader local run used Node.js 22.18.0, pnpm 12.23.0, and the existing Go 1.27.4 toolchain. It passed 628/628 safe Node unit/edge tests, 5/5 Vitest tests, typecheck, the pre-network email refusal guard, Go tests and race tests in all three test packages, Go vet/build, and Go formatting. Go module/toolchain downloads were disabled. The Node `tests/unit/local-qualification.test.ts` case and full `bash scripts/final-check.sh` wrapper were excluded because that case reads private environment-file state. The typecheck pre-hook recreated ignored `node_modules` layout using 439 reused packages and zero downloads; this ignored directory was left as produced. Exact commands and results are in [the performance baseline](../performance/PERFORMANCE_BASELINE.md#final-local-qualification-and-toolchain). This is distinct from the focused 205/205 result linked above.

The preceding task reported 11 local MongoDB 8.0 replica-set scenarios and 48/48 operation-unit tests passing. They were not repeated here. A dropped HTTP response after a committed transaction is distinct from the MongoDB driver's `UnknownTransactionCommitResult`; preserve that separation in evidence. The individual scenario command/output transcript is not stored in this repository, so the result remains prior local evidence and cannot be independently reproduced from this report alone. No Production or hosted staging provider was called.

IndexedDB browser idempotency and durable contract-generation audit events remain design-only in [the recovery architecture](../architecture/CONTRACT_CREATION_RECOVERY.md#browser-idempotency-and-auditability-designs). The owner-approved local source review is complete; browser persistence remains blocked by privacy approval, and audit events remain blocked by retention approval. `SLA_DRAFT_GENERATION_ENABLED=false` remains required; the deployed setting is unverified. The legal pack remains unsigned and legal approval is outstanding.

**LOCAL QUALIFICATION: PASS (local code/test scope only). STAGING: BLOCKED. PRODUCTION: NO-GO.** The earlier handoff recorded 108 tracked status entries, 89 untracked entries, and 0 staged; that Git snapshot is historical. The ten handoff documents were already untracked user files and remained untracked in that task; they were not staged. No application code changed in that task. The typecheck pre-hook re-created ignored `node_modules` layout and it was left untouched afterward. No commit, push, merge, deployment, Production configuration change, or provider operation occurred in that task.

## Owner-approved security review update

The repository owner authorized OWASP `code-review-security` from `OWASP/secure-agent-playbook` at immutable commit `dbcb8b1a4d046afe879da3d55362dda39254d748`. It is installed under its original name at `.agents/skills/code-review-security/`, with CC-BY-4.0 license and the included third-party notices retained. The GitHub API reported the commit signature valid; signer-key identity was not independently verified. The local integrity manifest verified all 69 upstream files plus the Nitisara supplement; `SKILL.md` SHA-256 is `a95dbecda4100e39b81fd7480fd76c228149b786ea5e66888044e9addf4abdd3`, and supplement SHA-256 is `12791dc1b8fe9b75e31677ff9e8abe29e4ecb1a61c738dbdff4f3adf1bc24ab5`.

The skill and Nitisara supplement were invoked for local source review across auth/session and staff authorization, API gates and input controls, GraphQL, cron/QStash, contract idempotency/transactions/recovery, MongoDB ownership/schema, R2, PDF workers, billing/webhooks, account deletion, Redis/cache, outbound calls, headers, CI, and deployment configuration. One high-confidence MEDIUM issue was confirmed: `/api/ready` used forgeable browser-origin headers as its only access control before MongoDB/index and PDF-worker probes. It now requires `NITISARA_READINESS_TOKEN` (minimum 32 bytes) on every request, checks it with `timingSafeEqual` before probes, and returns generic 404 on failure. The original review used a public local probe token; that historical wiring was replaced by the readiness preflight follow-up below. The deployed token and monitor have not been configured or verified.

Local validation on Node.js 22.18.0 and pnpm 12.23.0 passed 23/23 focused Node tests with `MISE_AUTO_INSTALL=0 mise exec node@22.18.0 -- pnpm exec tsx --test tests/unit/readiness-access.test.ts tests/unit/api-gate.test.ts tests/unit/runtime-readiness.test.ts tests/unit/release-qualification.test.ts`; `MISE_AUTO_INSTALL=0 mise exec node@22.18.0 -- pnpm typecheck` and `git diff --check` passed. Full `bash scripts/final-check.sh` was skipped because its Node suite runs `tests/unit/local-qualification.test.ts`, whose script reads every `.env*` file; that would violate the no-private-environment-access rule. No dependencies or images were installed, and this review/change made no network, provider, dashboard, staging, Production, or deployment calls.

This source review is not a claim that the application has no vulnerabilities. Owner approval and local skill review are complete, but hosted readiness-token setup, staging qualification, privacy/retention approvals, legal pack signing, provider isolation, Production Redis wiring, and rollback evidence remain open. **LOCAL SOURCE REVIEW: COMPLETE. STAGING: BLOCKED. PRODUCTION: NO-GO.** At this task's start the current branch had 109 tracked modifications, 91 untracked status entries, and 0 staged; at completion it has 109 tracked modifications, 93 untracked status entries, and 0 staged. Branch remains `codex/nitisara-contracts-engineering`; `HEAD`, `main`, and `origin/main` remain `ef76db9382f83c945ef2590048bb75992b68a052`. Existing user work was preserved; nothing was staged, committed, pushed, merged, reset, cleaned, or deployed.

## Readiness security and staging preflight follow-up

The targeted source review confirmed authorization occurs before MongoDB and PDF-worker probes. Missing, empty, short, and mismatched tokens fail closed; unequal UTF-8 byte lengths are rejected before `timingSafeEqual`, which avoids a length exception, while equal-length comparisons use the constant-time primitive. Unauthorized responses are generic 404 with `Cache-Control: no-store`; authorized diagnostics contain configuration names/categories and gate states, not values. The route exports `GET` only. `/api/health` remains liveness-only.

The fixed loopback token had been reused in Compose, the local qualifier, and the release-qualification fallback. It was local-only in current wiring, so no hosted exposure was established; the configuration nevertheless weakened separation and could be copied into another scope. The local qualifier now creates a fresh token per run; a newly initialized persistent local stack gets a different random token in ignored mode-0600 `.staging/staging.env`; release qualification sends a readiness header only when explicitly given `NITISARA_READINESS_TOKEN`. Existing private staging files were not read or changed. Readiness client deadlines are now 10 seconds because the PDF worker probe itself allows up to 5 seconds; liveness keeps its 4-second deadline.

Focused evidence under Node `v22.18.0` and pnpm `12.23.0`: 24/24 readiness/API-gate/runtime/release-qualification tests and 3/3 selected staging-token/config-wiring tests passed; typecheck, `bash -n scripts/local-qualification.sh`, and the task-scoped whitespace check passed. The staging provider-template test, full suite, local qualification runner, Docker/Compose, private-file preflight, and hosted checks were not run. No dependency/image download or external/provider call was attempted.

This paragraph's earlier claim that every request starts a fresh worker probe and that readiness callers are uncapped is superseded by [Readiness admission and deadline qualification follow-up](#readiness-admission-and-deadline-qualification-follow-up) below. Monitoring still needs an approved bounded interval; token rotation must update the runtime and monitor together. There is no distributed fleet-wide coordination guarantee. Platform ingress throttling, deployed secret availability, staging route behavior, and recovery/rollback remain unverified. Staging is still **BLOCKED** pending separately authorized isolated targets, signed/legal-approved product release, and execution of the staging qualification matrix. Production remains **NO-GO**; `SLA_DRAFT_GENERATION_ENABLED=false` is the required setting and deployed state remains unverified.

## Readiness probe hardening and HTTP security follow-up

The route now coalesces concurrent authorized readiness evaluations within one process and never caches completed results. Unauthorized requests are rejected before MongoDB and PDF-worker checks. The proxy keeps its internal-origin gate, returns 405 with `Cache-Control: no-store` for non-GET readiness methods (including HEAD, which Next would otherwise map to GET), and skips Supabase session refresh for this token-authenticated route. The PDF initialization probe has a 5-second deadline and awaits worker termination. Compose's web healthcheck now runs every 30 seconds. External monitors should use an interval of at least 60 seconds and keep the token out of URLs, logs, metric labels, and alerts.

Local evidence used Node `v22.18.0` and pnpm `12.23.0`:

- `MISE_AUTO_INSTALL=0 mise exec node@22.18.0 -- pnpm exec tsx --test tests/unit/readiness-access.test.ts tests/unit/pdf-worker-probe.test.ts tests/unit/runtime-readiness.test.ts tests/unit/api-gate.test.ts tests/unit/release-qualification.test.ts` — 35 tests passed, 0 failed.
- `MISE_AUTO_INSTALL=0 mise exec node@22.18.0 -- pnpm exec tsx --test --test-name-pattern='persistent staging uses isolated volumes, current Mongo auth results, and the pinned container package manager' tests/unit/staging-config.test.ts` — 1 selected static Compose test passed.
- `MISE_AUTO_INSTALL=0 mise exec node@22.18.0 -- pnpm typecheck` — passed.
- `bash -n scripts/local-qualification.sh && bash -n scripts/staging.sh` — passed.
- `git diff --check -- . ':(exclude).env*'` and the task-file trailing-whitespace scan — passed.
- `MISE_AUTO_INSTALL=0 mise exec node@22.18.0 -- node --version` returned `v22.18.0`; `MISE_AUTO_INSTALL=0 mise exec node@22.18.0 -- pnpm --version` returned `12.23.0`. The source scan found only server-side `process.env.NITISARA_READINESS_TOKEN`; no `NEXT_PUBLIC_*READINESS*` name exists in the checked route/proxy files.

The HTTP tests construct `Request` objects and exercise the same handler factory delegated to by the route; they do not start Next.js or execute its proxy in a server process. A timed-out real local worker thread was observed to exit before the handler returned 503. The concurrency test sent 32 simultaneous authorized requests, observed one dependency evaluation, then confirmed the next request ran a fresh evaluation. MongoDB failure, worker construction failure, worker timeout, error redaction, token rotation, no-store responses, and subsequent recovery were covered. No live MongoDB, Docker/Compose startup, staging, Production, provider, or dashboard request was performed. The full qualification suite was not run because its broader test set reads `.env*`/private staging state. No package/image install or download was attempted.

The earlier checkpoint's statement that there was no aggregate deadline and no caller cap is **SUPERSEDED** by [Readiness admission and deadline qualification follow-up](#readiness-admission-and-deadline-qualification-follow-up). The current handler has a shared 7.5-second evaluation deadline and admits up to eight authorized callers per process; per-process admission does not provide fleet-wide coordination. Network ingress limits and independent monitor configuration still require verification. **LOCAL TARGETED READINESS TESTS: PASS. STAGING: BLOCKED. PRODUCTION: NO-GO.** `SLA_DRAFT_GENERATION_ENABLED=false` remains required.

The earlier readiness-admission task recorded 109 tracked modifications, 93 untracked entries (untracked directories collapsed), and 0 staged at start; its final count was 111 tracked and 94 untracked entries. Those are historical snapshots, not the current worktree baseline. `HEAD`, `main`, and `origin/main` were recorded at `ef76db9382f83c945ef2590048bb75992b68a052` for that task. No user work was intentionally discarded.

## Readiness admission and deadline qualification follow-up

This follow-up supersedes the earlier readiness limits recorded at the preceding checkpoint; older test and status entries remain historical evidence.

The handler now admits up to eight authorized request callers total per process, including the request running the shared evaluation. Excess callers receive generic 503/no-store and `Retry-After: 5`. The shared response deadline is 7.5 seconds and the per-caller deadline is 9 seconds. A shared timeout notifies callers and aborts the PDF worker; the active evaluation remains tracked until database work and worker cleanup settle, preventing overlapping evaluations or workers. MongoDB query/command limits are 5 seconds; server selection, connect, socket inactivity, and pool wait remain 5/10/20/5 seconds. MongoDB cancellation is not claimed. If a worker termination promise rejects without a confirmed exit, the process retains the slot and fails closed.

Local Node `v22.18.0` / pnpm `12.23.0` validation passed 42 focused readiness, worker, API-gate, runtime-readiness, and release-qualification tests; typecheck passed. The selected Compose static test passed 1/1; `bash -n scripts/local-qualification.sh`, `bash -n scripts/staging.sh`, and `git diff --check -- . ':(exclude).env*'` passed. No containers or staging databases were started.

The requested Next.js server integration was not completed. An isolated temporary copy was prepared without `.env*`, but invoking `pnpm exec` there caused pnpm to resolve packages through npm and begin downloading tarballs before Next started. The command was terminated; pnpm reported `added 0`. The temporary app copy was removed; the shared pnpm store was not cleaned afterward and may contain downloaded artifacts. This is a package-download attempt and is recorded as a deviation from the no-download constraint. Direct Turbopack development hit the host file-watcher limit. A direct Webpack development server served `/api/health`, but failed to compile the readiness route's `.mts` worker entry; its readiness request timed out before assertions. A temporary Turbopack production build could not resolve Next.js through the `node_modules` symlink outside its configured filesystem root. No readiness HTTP assertion passed. Handler-factory tests are not represented as server integration. No provider, dashboard, staging, or Production endpoint was accessed.

The source review found no high-confidence issue in the narrowed admission/deadline changes. Residual risks are per-process scope, MongoDB work continuing under driver bounds after the response deadline, and a process-local readiness slot staying latched if worker exit cannot be confirmed. No fleet-wide protection or hosted behavior is claimed. Existing release blockers remain: **STAGING BLOCKED / PRODUCTION NO-GO**. `SLA_DRAFT_GENERATION_ENABLED=false` remains unchanged.
