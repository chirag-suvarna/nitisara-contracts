# System architecture

## Runtime shape

```mermaid
flowchart LR
  Browser --> Proxy[Next.js proxy]
  Proxy --> App[App Router pages and route handlers]
  App --> Auth[Supabase Auth]
  App --> Mongo[(MongoDB)]
  App --> R2[Private Cloudflare R2]
  App --> Redis[Upstash Redis rate limits and public product cache]
  App --> TS[Cloudflare Turnstile]
  App --> Pay[Sandbox payment providers]
  App --> Email[Resend]
  App --> Sentry[Sentry]
  Cron[Vercel Cron / signed caller] --> App
  Pay -->|signed webhook| App
  QStash[Optional QStash verifier] -->|signed delivery| App
```

The target runtime is a Next.js 16 App Router application on Vercel. A historical provider snapshot reported a Vercel deployment on `main`, DNS-only Cloudflare records, a Hobby team, and degraded data-backed pages. Current deployment, DNS, and provider state are NOT REVERIFIED; these observations are not operational instructions. See [the final production deployment report](../operations/FINAL_PRODUCTION_DEPLOYMENT.md) for evidence limits and release gates. Server code owns MongoDB, R2, provider credentials, billing decisions, and administrative checks. The browser receives the Supabase publishable key, but never the Supabase service role key, MongoDB URI, R2 credentials, payment secrets, Resend key, or cron secrets. Environment names and configuration requirements are listed in [`.env.example`](../../.env.example).

## Subsystems

| Component | Entry points | Dependencies and data flow | Authentication and security | Performance and evidence |
| --- | --- | --- | --- | --- |
| Public product and catalogue | App Router pages under `src/app/`; `src/lib/seo/product-content.ts` | Discovery pages and anonymous/unavailable home sessions read the validated active release from a Redis cache-aside layer backed by MongoDB; authenticated home sessions read the billing catalog directly to preserve live account-store status; local source data is used for builds, tests, and seeding | Public content only; server validates release digest/schema; no account or authorization state is cached | Redis cache has 10-minute ±10% TTL jitter, 128 KiB payload bound, single-flight source reads, and explicit release/plan invalidation. Failure falls back to MongoDB. Fixed-label Sentry cache metrics include source-compute duration and availability; identifiers and payloads are excluded. Cache counters are process-local. |
| Session and staff authorization | `src/proxy.ts`, `src/lib/auth/session.ts`, `src/lib/auth/admins.ts`, `src/lib/supabase/` | Supabase SSR cookie session -> verified JWT claims -> MongoDB deletion tombstone and staff roles as required | Admin/advisor roles use JWT email plus MongoDB `staffAccess`; `user_metadata` is not authoritative | Proxy refresh and protected handlers each read claims; no hosted latency or token-refresh race measurement is available |
| Contract and template APIs | `/api/v1/contracts`, `/templates`, `/contracts/review` | Owner-scoped MongoDB reads/writes; contract creation may render a PDF and write R2 | Session required; role and ownership predicates are server-derived; advisor edits compare revisions | Cursor reads fetch compact contract list DTOs; detail is loaded through an owner/advisor-scoped read when the user opens a record |
| MongoDB store | `src/lib/mongo/`, `scripts/migrate-mongo.ts` | Module-level client and shared in-flight connection; all store calls check the exact schema version | Strict collection validators; transactions for billing, deletion, and selected profile operations | Pool max is 5 per instance; API query deadlines are 5 s and overview deadlines 10 s. Disposable local plans are recorded in the MongoDB architecture and performance report; production pool telemetry is unavailable |
| Rate limiting and public cache | `src/lib/upstash/` | Upstash Redis sliding-window limiter and public active product content cache | Production limiter fails closed; only public catalogue/pricing/release content is cached. Sessions, staff roles, ownership, account deletion, and billing remain authoritative reads | Cache-aside uses versioned environment/slug keys, bounded payloads, TTL jitter, in-process single-flight and explicit invalidation. Metrics are process-local and not exported. |
| Object storage and documents | `src/lib/cloudflare/objects.ts`, `src/lib/contracts/pdf.ts`, `/api/v1/contracts/file` | PDF bytes are generated in process and optionally stored in private R2; downloads are streamed from the R2 body when present | File lookup is owner-scoped before key validation and object read | PDF is assembled as an in-memory `Uint8Array`; no large-document memory or R2 latency benchmark is available |
| Billing | `/api/v1/billing/*`, `src/lib/billing/`, webhook route | Sandbox checkout adapters, MongoDB state, signature-verified webhook events, and idempotent transactions | Owner session for checkout/history; provider-specific raw-body verification for callbacks | Provider calls use bounded fetch timeouts. Hosted payment credentials and production settlement flows were not exercised |
| Email and browser verification | `/api/v1/email`, `/api/v1/turnstile/siteverify`, `src/lib/email/`, `src/lib/cloudflare/` | Resend template delivery and Turnstile siteverify; Supabase Auth OTP delivery remains separate | Email requires cron secret or verified QStash request; Turnstile tokens are not returned in errors or logs | External calls have bounded timeouts; no provider latency was collected |
| Maintenance | `/api/cron`, `src/lib/cron/`, account deletion, prepaid settlement, and contract-operation recovery | Daily bounded sweeps of due sandbox orders, account erasure, and stale contract-operation metadata | Constant-time cron secret comparison or QStash signature verification | Four account deletions, up to 20 R2 objects per account, and at most 25 contract operations per run. Contract recovery is MongoDB-only and does not inspect/delete R2; schema v3 and staging qualification are still required. No standalone worker is deployed |
| Go utilities | `services/go/cmd/`, `services/go/compress`, `services/go/statusrpc` | Compression CLI and gRPC status service are separate from the Next.js runtime | No production caller/deployment is configured in this repository | Unit tests exist; no service deployment or end-to-end performance benefit is evidenced |

## Data ownership

MongoDB is the source of truth for profile, product release, template, contract, plan, promo, billing, deletion, and staff records. Supabase owns identity and sessions. R2 contains private PDF archives only. Redis holds rate-limit state; it does not decide authorization, payment, or account status. Webhook event records suppress duplicate delivery but do not replace billing checkout/payment state.

## Current release constraints

The built-in SLA renderer and risk pack remain production-gated by the unresolved legal handover. Sandbox payment configuration is required for checkout. The repository has no production deploy workflow or QStash publisher. The PDF worker is an in-process per-runtime pool, not a separate service. Current deployment, configured Mongo identity, backup gap, and provider evidence are documented in [the final deployment report](../operations/FINAL_DEPLOYMENT_REPORT.md).
