# API gateway and route contracts

## Request path

`src/proxy.ts` normalizes path separators and encoded path layers, applies a same-origin check to internal API paths, then calls the Supabase SSR session refresh helper. The origin gate is a CSRF defense, not authorization. Each route performs its own session, admin/advisor, cron, or provider-signature check. Route handlers export only supported HTTP methods; Next.js rejects unsupported methods.

## Request and data flow

```mermaid
flowchart LR
  Browser --> Proxy["src/proxy.ts: normalize path, gate internal origins, refresh session cookies"]
  Proxy --> Router["Next.js App Router page or route handler"]
  Router --> Input["route-specific body cap and runtime validation"]
  Input --> Guards["rate limit, session/role, ownership, or provider signature"]
  Guards --> Domain["src/lib domain and provider modules"]
  Domain --> Mongo["MongoDB: owner-scoped records and transactions"]
  Domain --> Redis["Upstash: limiter state or public-content cache"]
  Domain --> Worker["PDF worker pool: 2 active, up to 48 queued"]
  Worker --> Domain
  Domain --> R2["Private R2: archived PDF reads/writes"]
  Domain --> Outbound["bounded provider request: Turnstile, billing, or email"]
  Domain --> Response["JSON or document response with route-specific cache policy"]
  Response --> Browser
```

The sequence is route-specific: protected handlers verify claims and roles before accessing owner-scoped data; webhooks verify the provider request before claiming an event in the MongoDB ledger; the email route authenticates its cron/QStash caller before rate-limit and body work. The PDF worker receives only an already validated document model and cannot authorize, access R2, or persist records. Public catalogue reads may use the Redis cache-aside path; private sessions, roles, ownership, and billing decisions remain authoritative server reads.

Product API bodies are read through the streamed 64 KiB cap and checked at runtime. GraphQL has a separate 64 KiB cap plus query-size, lexical-token, field, alias, and depth limits. JSON responses default to `Cache-Control: no-store`. Authenticated history and downloads are private and uncached. Next.js/platform owns HTTP compression.

The shared product limiter uses Upstash Redis at 60 requests per minute and the first `x-forwarded-for` hop as its key (with `x-real-ip` fallback when that value is absent). Later XFF hops are ignored. Production fails closed if Redis is missing or throws. `/api/health` and `/api/cron` do not use this limiter. A historical DNS/provider snapshot recorded apex and www pointing directly to Vercel and a publicly reachable stable alias; current DNS, ingress, and origin reachability are NOT REVERIFIED. Do not treat the observed forwarding-header chain or WAF state as current. Forwarding-header trust and spoof resistance remain unverified; do not treat those values as trusted client identity until the ingress procedure below passes on an isolated deployment.

## Route inventory

| Route | Surface | Authentication / authorization | Input protection and result |
| --- | --- | --- | --- |
| `GET /api/health` | Public liveness | None | No upstream probe; returns service slug or unavailable |
| `GET /api/v1` | Internal same-origin status | No user session required | 60/minute; returns service slug and `v1` |
| `POST /api/graphql` | Internal same-origin | No application role check | 60/minute, 64 KiB, query and complexity limits; read-only status schema |
| `POST /api/v1/sla-intake` | Guest product API | Same-origin gate; no account session | 60/minute, 64 KiB, strict intake validation; local-only preview uses the bounded PDF worker; production release gate; saturation keeps `503 sla_review_unavailable` and `Retry-After: 1` |
| `POST /api/v1/billing/quote` | Public quote | None | 60/minute, 64 KiB; no write |
| `GET, POST /api/v1/billing/checkout` | Product API | Session for history, receipt, and enabled checkout | 60/minute; history is owner-scoped and cursor-paginated; POST body 64 KiB |
| `GET, POST /api/v1/billing/subscriptions` | Product API | Session | 60/minute; body 64 KiB for writes; provider status is rechecked |
| `POST /api/v1/billing/webhook/[provider]` | Inbound provider | Stripe/Razorpay signature or PayPal verification API | Raw streamed body capped at 64 KiB; signature before event-ledger claim; event ID deduplication |
| `GET, POST /api/v1/contracts` | Product API | Session; current user is query scope | GET cursor pagination; POST body 64 KiB and generation/profile/quota checks; optional archived PDF uses a bounded worker pool and returns retryable `503 pdf_busy`/`pdf_unavailable` before upload or persistence when saturated/unavailable |
| `POST /api/v1/contracts/file` | Product API | Session and owner-scoped contract lookup | Body cap and strict file request parser; private PDF/RTF attachment; generated PDF fallbacks use the bounded worker pool, while archived originals stream from private R2 |
| `GET, POST /api/v1/contracts/review` | Product API | Advisor for queue/decisions; paid owner for request | Cursor-bound advisor queue; revisions prevent stale updates; body cap on POST |
| `GET, POST, DELETE /api/v1/templates` | Product API | Session and owner-scoped template operations | Cursor GET; 64 KiB write body; delete id is validated |
| `GET, POST, DELETE /api/v1/profile` | Product API | Session; recent login and same-origin for deletion | 64 KiB writes; deletion rejects open billing and is tombstoned |
| `GET /api/v1/admin/overview` | Administrative | Admin from MongoDB staff record | Streams projected profiles in bounded 200-row batches; contract counts use the existing userId index. The response retains `truncated` for compatibility and reports whether the profile scan was incomplete. |
| `GET, POST /api/v1/admin/plans` | Administrative | Admin | 64 KiB writes; validated plan decisions |
| `GET, POST /api/v1/admin/promos` | Administrative | Admin | 64 KiB writes; validated promo decisions and transactions |
| `GET, PATCH, DELETE /api/v1/admin/users` | Administrative | Admin | GET keyset pagination; writes validate inputs; deletion has recent-login, same-origin, self-delete, and billing guards |
| `GET, PUT /api/v1/admin/access` | Administrative | Admin | Same-origin writes, schema validation, revision check, self-removal guard |
| `POST /api/v1/email` | Inbound cron | Cron secret or QStash signature | Auth before rate-limit/body work; 60/minute, 64 KiB, plain text only, fixed sender/template |
| `POST /api/v1/turnstile/siteverify` | Product verification | Same-origin gate; no user role | 60/minute; capped JSON/urlencoded/multipart parsing; server sends only secret and response token to Siteverify; result codes normalized |
| `GET, POST /api/cron` | Inbound cron | Constant-time secret or verified QStash signature | No route rate limit; bounded daily maintenance; no-op email behavior |
| `GET /auth/callback` | OAuth callback | Supabase PKCE code exchange | Redirect target allowlisted to same origin; failure returns generic auth error |

## Pagination envelope

Paged APIs return `items` and `pageInfo: { hasNextPage, nextCursor, limit }` and keep legacy fields during the consumer transition. Contract list items are compact summaries; opening a row fetches its full record through the scoped `contractId` read. The default is 25 rows and general maximum is 100; payment history retains its established maximum of 20. Cursors are scope-bound and validated, and every query still applies server-derived owner or role predicates. See [MongoDB and pagination](MONGODB_AND_PAGINATION.md).

## PDF admission control

Server-side PDF rendering runs after the relevant route validation and authorization in a Node worker pool with two active jobs and at most 48 pending jobs per runtime. Capacity rejection is a retryable `503` with `Retry-After: 1`; worker startup failure returns `pdf_unavailable`. The guest SLA preview maps both to its existing `sla_review_unavailable` error. Pool bounds are per process and do not establish hosted capacity. The worker receives only the validated document model and cannot authorize, access R2, or persist records.

## Security and observability gaps

- App responses have no application-generated request correlation ID. Vercel's request identifier is available in deployment logs, but route-level correlation propagation is not implemented.
- No custom Content Security Policy is set. The global headers cover MIME sniffing, framing, referrer policy, and unused device permissions; CSP needs a dedicated nonce and inline-script review.
- Production route latency and dependency spans have not been measured. Sentry captures runtime errors and cron monitor status; cache count/duration metrics are emitted with bounded labels, but no Mongo command metrics are currently emitted by application code.
- Source inspection confirms the app uses only the first `x-forwarded-for` hop as the limiter subject, with `x-real-ip` fallback; arbitrary later hops are ignored. Both are forwarding headers whose trust depends on ingress overwriting or sanitizing them. A historical provider snapshot recorded DNS-only CNAMEs and a directly reachable stable Vercel alias. Current DNS, proxy, WAF, and direct-origin state are NOT REVERIFIED. Client-IP spoof resistance and origin restriction are unverified and block production security acceptance. See [the consolidated deployment evidence and release gates](../operations/FINAL_PRODUCTION_DEPLOYMENT.md).

### Manual staging ingress verification

1. In Cloudflare and Vercel dashboards, record whether the application hostname is proxied through Cloudflare, the configured Vercel origin, any trusted-proxy settings, and whether the Vercel origin can be reached directly. Do not copy secret bypass tokens into notes.
2. From one controlled staging client, call a public rate-limited endpoint repeatedly while sending different forged `X-Forwarded-For` and `X-Real-IP` values. Confirm those values do not create distinct limiter subjects. Then repeat from a second controlled egress address and confirm its bucket differs. Use staging and stop before sending more than the endpoint's expected test volume.
3. Repeat through the public Cloudflare hostname and, only if direct origin access is intended, through the Vercel origin. Verify host, scheme, `Origin`, and `Sec-Fetch-Site` behavior for same-origin, cross-origin, missing-Origin, and forged-Host requests. Do not add a public debug endpoint or log raw forwarding headers.
4. Confirm the effective limiter address from provider request metadata or a temporary staging-only privacy-reviewed hashed diagnostic; remove the diagnostic immediately after the test. Do not log the raw IP beside tokens, authorization headers, or cookies.
5. If the origin accepts spoofed forwarding values or bypasses Cloudflare unexpectedly, do not release until the ingress is restricted or a verified trusted-proxy scheme is configured and the route tests are updated.

Vercel documents that it sets/overwrites `X-Forwarded-For` for proxied requests and its Verified Proxy Lite supports Cloudflare's `CF-Connecting-IP`; Cloudflare documents that header as the client IP forwarded from its edge to an origin. These provider behaviors do not prove this project is deployed on that exact path. See [Vercel request headers](https://vercel.com/docs/headers/request-headers), [Vercel reverse proxy](https://vercel.com/docs/security/reverse-proxy), and [Cloudflare HTTP headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/).
