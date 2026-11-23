# AGENTS.md

This is the map for coding agents working in `contractgenerate`. Human setup is in `README.md`. Contribution rules are in `CONTRIBUTING.md`. Secret handling is in `SECURITY.md`. There is no second `AGENT.md`.

## How to change this repository

Before you implement a change:

1. Read this file.
2. Read the matching skill under `.agents/skills/` and the current implementation, including the tests that already cover it. Prefer a skill named in `skills-lock.json` when one matches. Also read a local skill that matches the task, including `security-review` before auth, limits, headers, email, GraphQL, or other untrusted input. Do not install a new skill for a task this file already describes.
3. Follow the language practice and the security rules below. Do not invent screens, collections, or endpoints beyond the contract product and this map. Do not add a second agent guide.

After a change that alters behavior, routes, limits, commands, tests, environment, or this map:

1. Update this file in the same change so the next run is not working from an old description.
2. Update `README.md`, `CONTRIBUTING.md`, and `SECURITY.md` where they state the same fact.
3. Add or extend a scenario test for the branch you changed. Register a new `node:test` file on the `tsx --test` list in `package.json`. Vitest discovers `tests/stress` and `tests/load` from `vitest.config.mjs`. Do not put those files on the `tsx` list.
4. Run `bash scripts/final-check.sh`.

Do not put a date or a "last verified" line in these docs. The files themselves are the current map.

## Language practice

TypeScript and Node stay strict. Validate request data at runtime. A TypeScript type is not a security boundary. Keep helpers pure when they do not need a secret. Tests import those helpers with a relative path. Do not import a module that imports `server-only` from `tests/`. Inside `src/lib/http/`, import siblings with relative paths. Do not silence a type error with `any`. Unit and edge tests stay on `node:test`. Stress and load tests use Vitest and stay in-process. Playwright uses the credential-free loopback app. Do not add `"type": "module"` to `package.json`.

Public prop functions take the `NEXT_PUBLIC_*` strings the caller already read, so Next can inline those member expressions. Server prop functions take an env record. A client module must not import `src/lib/config/server-props.ts`. `envText` treats a value as present only when it is a string whose length is greater than 0. It does not trim, so `""` is absent and `" "` is present.

Go library code lives in `services/go` and returns errors. Tests live in `tests/go` and run through `go.work`. Format with `gofmt`. Do not panic in the library for an unknown codec or a bad payload. Do not listen on a port except inside a `bufconn` test. Generated protobuf stays generated.

Shell scripts start with `set -euo pipefail` and `cd` to the repository root from their own path. GitHub Actions YAML keeps `permissions: contents: read` and pins every `uses:` to a commit SHA. After a workflow edit, run actionlint until it is clean.

Python application packages do not belong here. `requirements.txt` stays comment-only.

## Security

Use `.agents/skills/security-review/SKILL.md` when you review or change a trust boundary. It follows the OWASP Cheat Sheet Series. Report only a high-confidence issue after you trace where the data comes from. Do not flag server-controlled environment values, React text escaping, or test fixtures as vulnerabilities.

This shell fails closed:

- Missing Redis in production, a limiter throw, a bad cron secret, a failed QStash verify, a missing email env name, an illegal `PROJECT_SLUG`, and an over-limit body deny the request. An illegal slug returns `503` `{ error: "unavailable" }` and is not echoed.
- Compare secrets with a length check, then `timingSafeEqual`.
- Cap the body before `JSON.parse`. A missing, blank, or unreadable `Content-Length` is not proof that the body is small. A non-numeric, infinite, or negative length is over the limit.
- The client IP is only the rate-limit key. Take the first `x-forwarded-for` hop. Do not log it beside a token or an `Authorization` header.
- Do not render email HTML in the app. Do not return Cloudflare or Turnstile error codes to the client.
- Do not use `user_metadata` for authorization. Do not send the Supabase service role key to the browser.
- Do not build a shell command, a Mongo filter, or a URL from request input. GraphQL accepts one query string, validates it, and has no mutations.
- Do not merge request JSON into an existing object in a way that walks `__proto__`.
- Do not put a live token, a connection string, or a signing key in a fixture, a doc, or a log. Fake values stay `token-for-test` and `example.invalid`.
- Stress and load tests call local helpers only. Do not give them a URL, and do not send them at Redis, MongoDB, Cloudflare, Turnstile, or the email API.

## What this repository is

This is a Next.js 16 App Router app for Vercel. It wires Supabase auth sessions, Cloudflare Turnstile, R2, and transactional email, Sentry, Upstash Redis, Ratelimit, and QStash, MongoDB, a read-only GraphQL status query, and versioned JSON routes. gRPC and a compression CLI live in Go under `services/go`.

The home page is the contract product. The active MongoDB product release provides the single-SLA public catalogue; uploaded templates and historical generated contracts remain owner scoped. The SLA catalogue image, primary action, and `/?template=<built-in-id>` links open the guided intake directly when the local risk review is available; no document-preview modal comes first. On production, these entry points show the legal sign-off notice while the risk pack remains unsigned. The SLA intake combines nine inline paragraph details with work category, customer type, and relevant risk checks in one first step, followed by a compact terms review. In local development, eligible input returns an unreviewed generated PDF with its preliminary risk review; advisor-required cases exit before draft-only service-level terms. The underlined answers stay in the sentence and can be reopened by mouse or keyboard; edits preserve the current draft. Answers are not saved or sent. The unsigned pack is blocked from production by `503 sla_review_unavailable`. The UI only enables local preview generation; `POST /api/v1/contracts` remains gated until handover decisions are resolved, while the signed-in editor remains available for owner-uploaded templates and historical contracts. The build-pack's complete legal draft and outbound delivery remain disabled until the handover decisions are resolved. The public `/contracts` and `/how-it-works` pages show a selectable product preview built from the real catalogue wording and `risksFor()` rules; the preview stays on those pages and its CTA opens the guided intake. Production copy explains the sign-off gate. Optional social profiles live in `src/lib/seo/social-links.ts`; only HTTPS profiles on the platform host allowlist render, and an empty list renders no social block. The dock has a separate guest account-options button and a user-avatar button; clicking the avatar opens sign-in, and the menu remains available for appearance settings. On phone widths, the workspace rail becomes a bottom navigation and the account dock sits at the lower right. `/contracts`, its category and built-in template pages, `/how-it-works`, `/pricing`, and `/faq` are public discovery pages rendered from the active MongoDB release and documented product behavior. A valid template query starts the intake when available; `/?plans=1` opens the existing plan flow. Generated contracts persist in MongoDB. Owner-scoped contract and template lists reload when the signed-in owner or store state changes; same-owner background refreshes keep the current list visible. Auth is Supabase email OTP, Google, Microsoft (`azure`, requesting the required `email` scope), and Apple, plus optional phone OTP through Supabase. A local one-time code is never accepted. App transactional email uses Resend; Supabase Auth OTP delivery remains configured separately in Supabase Auth. Profiles, plans, promo codes, uploaded templates, generated contracts, and sandbox billing records persist in MongoDB. Billing quotes are public. Sandbox checkout requires a canonical app origin, provider configuration, and a signed-in user with an active, complete profile. Settings shows payment history, receipts, and configured recurring subscriptions. `ADMIN_EMAILS` is a comma-separated list of administrators; `LAWYER_EMAILS` is a comma-separated list of advisors. Both are configuration, not secrets. An empty admin list means nobody is an administrator. Authorization uses the JWT email from `getClaims()`, never `user_metadata`. Browser role flags are display only.

Admin Contracts accepts UTF-8 TXT and Markdown files and pasted text. Blank lines split the introduction and clauses. A highlighted span can become a typed question anchored to one occurrence in one paragraph. Preview, saves, and exports validate the anchors and answers. MongoDB stores uploaded templates for their signed-in owner, including optional fields and settings. The owner can delete a template without deleting previously generated contracts. Guests can preview built-in catalogue templates but do not save guest templates or contracts. `supabase/migrations/` stays empty. Do not invent a Postgres schema. Do not run `supabase link`, start Docker for Supabase, or rewrite `supabase/config.toml`.

`Contract PDF Generator.html` remains the product reference for workflow, copy, template content, and the document itself. The current visual direction follows the Hark design reference, with Caffeine and Fish Audio as secondary references: airy composition, editorial Newsreader display type, restrained Jakarta Sans controls, a cool neutral canvas, and selective atmospheric color. Shared visual tokens live in `src/app/globals.css`; feature-specific composition stays in the corresponding CSS module. Keep the contract paper legible and stable rather than applying app surfaces to the exported document. React renders the catalogue, accessible native dialogs, and three generator steps. Generator focus follows both step changes and preview-to-form transitions. Party and custom-title validation is inline and surfaced before advancing. Generation has an accessible progress view tied to the real save, risk calculation, and PDF layout work; failures return to the retained draft for retry. The final preview uses the saved contract returned by the server, with its persisted sections, risks, and PDF pages; download options stay anchored to their trigger. Preview and export share a Times-based layout with a centered category and title, accent rule, page footer, and paired signature lines. Plain-language mode selects the semantic text preview and expands risk explanations. The catalogue chart counts real templates. Built-ins use a curated default order. Newest sorting puts real upload dates first. Plus Jakarta Sans and Newsreader load from `src/app/fonts/`. The billing dialog in Settings exposes the quote and payment availability. App transactional email uses Resend; Supabase Auth email OTP and phone OTP remain Supabase Auth features.

The SLA intake follows the handed-over nine-blank workflow inside the existing product shell and shared visual system. It has two stages: a single scrollable deal brief with the paragraph, category, customer eligibility, and relevant risk checks; then a concise terms review. Advisor-required customer types exit before draft-only service-level questions. In local development eligible answers generate an unreviewed PDF followed by deterministic risks; answers are not saved, logged, or sent to an external provider. The risk pack is unsigned, so the endpoint returns `503 sla_review_unavailable` in production until legal sign-off is recorded. The result is provisional when eligible after-result questions have not been asked. Do not present its text as a completed legal draft. Production drafting remains blocked by the handover's unresolved service-hour defaults, exclusion wording, consent language, and approval of the v3 RL2-13 patch; do not bypass `renderSlaDraft` validation to get around those decisions. The built-in SLA save route returns `503 sla_draft_unavailable` so it cannot fall through to the generic renderer.

Email OTP and direct phone OTP create sessions through Supabase. The sign-in dialog uses Turnstile action `auth_otp` and sends the single-use token in Supabase's `captchaToken` option. Each initial or resent sign-in code needs a fresh token. Supabase Auth accepts one native CAPTCHA provider at a time; switching to hCaptcha requires changing the Supabase secret and frontend widget together. Missing site-key configuration blocks production OTP requests. After email verification, optional phone linking uses `auth.updateUser({ phone })` and verifies `phone_change` on that session. Direct phone OTP verifies `sms`. Returning users with a complete profile skip onboarding after a successful profile read; if that read fails after OTP verification, the dialog keeps the verified session on the code step and offers a retry. The shell refreshes after sign-in or onboarding. Both Supabase Auth's `Confirm sign up` and `Magic link or OTP` email templates must use `{{ .Token }}` and omit `{{ .ConfirmationURL }}`; the latter sends a link instead of the code. The signup template source is `supabase/templates/confirm-sign-up.html` and must stay synchronized with the hosted template. Supabase Auth SMTP and templates are configured with Resend; verify delivery on a hosted sandbox before release.

`PROJECT_SLUG` is the runtime app identity. It is configuration, like `RESEND_FROM` and `MONGODB_DB`, and it is not a secret. Leave it empty to use the code default `contractgenerate`. A present value must match `^[a-z0-9]+(?:-[a-z0-9]+)*$` and be at most 40 characters. `projectSlug` does not trim, lowercase, or strip. Null, undefined, and `""` use the default. A space, uppercase letter, underscore, slash, colon, a leading, trailing, or doubled hyphen, or a longer string is illegal and returns null. Visible labels derive from the slug (`nitisara-prod` becomes `Nitisara Production`); service identifiers keep the raw slug. Read `process.env.PROJECT_SLUG` on each request as a direct member expression. Do not cache the resolved string in a module constant. The root layout sets `dynamic = "force-dynamic"` so the heading and title are not frozen at build time. Root and route titles use that visible label; canonical URLs and the sitemap use `NEXT_PUBLIC_SITE_URL` after origin validation, with `https://nitisara.in` as the documented fallback.

These identities follow that slug: the health `service` field, the `/api/v1` `service` field (version stays `v1`), GraphQL `service.name` (version stays `v1`), the Redis prefix `${slug}:ratelimit`, the Sentry monitor slug `${slug}-cron`, the document title and metadata brand, the service name in the home footer, and the Go `GetStatus` service string. Changing the slug changes the Redis key namespace and creates a new Sentry monitor. The limiter keeps the prefix it was built with and is rebuilt, with a fresh `ephemeralCache` map, only when the slug string changes.

These identities stay fixed: the npm package name in `package.json`, the Go module path `contractgenerate/services`, the proto package `contractgenerate.v1` and its generated files, `project_id` in `supabase/config.toml`, and compression fixture bytes. Do not rename them to follow `PROJECT_SLUG`.

Do not call production Supabase, Cloudflare, Upstash, Sentry, MongoDB, or the email API unless the user asks. Do not deploy. Do not commit.

## Layout

| Path | Role |
| --- | --- |
| `src/app/` | App Router. Home loads the contract shell and accepts only built-in template/plan deep links. The layout is `force-dynamic`; metadata branding derives from `PROJECT_SLUG`. |
| `src/app/contracts/` | Public contract library, category pages, and one detail page per built-in template. Templates and descriptions come from `src/lib/contracts/catalog.ts`. |
| `src/app/how-it-works/`, `src/app/pricing/`, `src/app/faq/` | Public product information based on existing workflow, `CYCLE_META`, plan features, and FAQ copy. No account or provider data is exposed. |
| `src/app/sitemap.ts`, `src/app/robots.ts` | Sitemap of public discovery pages and crawl rules. `NEXT_PUBLIC_SITE_URL` supplies the canonical origin; `https://nitisara.in` is the fallback. Robots disallows `/api/` and `/auth/callback`. |
| `src/app/auth/callback/route.ts` | Exchanges an OAuth `code`. Failure redirects to `/?auth=error`. |
| `src/components/product/` | Contract UI. Dialogs use `showModal()`. Menus use the Popover API. |
| `src/components/product/sla-intake-dialog.tsx` and its CSS module | Two-stage SLA intake: one scrollable deal brief with paragraph details, category, eligibility, and relevant risk checks, followed by terms/service-level review. Eligible local requests show a preliminary PDF with risks; advisor cases exit before draft-only details. |
| `src/lib/contracts/sla-intake/` | Pure paragraph readers, fixed quick-tap rules, guard/scope checks, strict card verification, and deterministic build-pack risk evaluator/renderer. The renderer stays disabled until the handover's unresolved draft decisions are settled. |
| `src/lib/contracts/sla-intake/submission.ts` | Strict runtime validation and risk-answer mapping for the public SLA intake. Does not persist the request or emit contact details. |
| `src/lib/contracts/sla-intake/availability.ts` | Production release gates for unsigned risk review and built-in SLA generation. |
| `src/app/api/v1/sla-intake/route.ts` | `POST` SLA intake with a product rate limit and 64 KiB body cap. Eligible local requests return an unreviewed PDF and risks; advisor-required requests return before draft generation. No auth, persistence, or outbound provider call. |
| `src/components/seo/product-showcase.tsx` and its CSS module | Interactive public preview, selecting real built-in templates and showing their actual wording and risk notes. |
| `src/lib/seo/showcase.ts` | Pure, curated selection of catalogue entries and their existing risk rules for public product previews. |
| `src/lib/seo/social-links.ts` | Empty-by-default public profile config and HTTPS host allowlist for footer links. |
| `src/lib/contracts/` | Pure catalogue, documents, PDF, RTF, quotes, and decisions. No `server-only`. |
| `src/lib/mongo/store.ts` | Profiles, contracts, plans, promos, templates, sandbox checkout records, subscriptions, payment states, and deletion tombstones. `server-only`. |
| `src/lib/billing/` | Sandbox provider adapters, webhook verification, and prepaid entitlement rules. |
| `src/lib/cloudflare/objects.ts` | R2 put, read, and delete for archived PDFs. `server-only`. |
| `docs/IMPLEMENTATION.md` | Checklist of evidence, remaining work, and production blockers. |
| `src/app/api/health/route.ts` | `GET` liveness `{ ok: true, service }` where `service` is the project slug. No upstream probes and no compression. An illegal slug is `503` `{ error: "unavailable" }`. |
| `src/app/api/cron/route.ts` | `GET` and `POST`. Authorized no-op. Sentry cron monitor when `SENTRY_DSN` is set. |
| `src/app/api/v1/route.ts` | Rate-limited versioned status JSON. Next.js owns transport compression. |
| `src/app/api/graphql/route.ts` | `POST` status query. No mutations. |
| `src/app/api/v1/email/route.ts` | Cron-authorized send of one recipient through the configured Resend template. |
| `src/app/api/v1/turnstile/siteverify/route.ts` | Server-side siteverify. Fails closed. |
| `src/components/cloudflare/turnstile-widget.tsx` | Explicit Turnstile rendering in the sign-in dialog. |
| `src/proxy.ts` | Next.js 16 `proxy` export. Session refresh. Not `middleware.ts`. |
| `src/lib/config/` | Shared public and server props, slug identity, environment-name contract, and readiness rules. No SDK client and no network. |
| `src/lib/supabase/` | Browser client, cookie server client, service-role admin, session proxy. |
| `src/lib/upstash/` | Lazy Redis, sliding-window rate limit, QStash client and receiver. |
| `src/lib/cloudflare/` | Turnstile verify and lazy R2 client. |
| `src/lib/cron/authorize.ts` | `CRON_SECRET` or a verified QStash signature. |
| `src/lib/http/` | Client IP, 64 KiB body cap, JSON responses, standalone gzip/Brotli/deflate helpers. |
| `src/lib/perf/latency.ts` | In-process latency ring and `ping`. No network and no route. |
| `src/lib/perf/static-assets.ts` | Pure client-JavaScript size budget calculation. |
| `src/lib/mongo/` | Pool options, a lazy client, and the contract store. No health probe. |
| `src/lib/graphql/schema.ts` | `service { name version }` only. |
| `src/lib/email/` | Validated template variables and Resend REST delivery. `send.ts` is `server-only`. |
| `scripts/send-email.ts` | CLI send. Exits before the network when flags or env names are missing. |
| `scripts/check-infra.ts` | Static readiness report and source-to-`.env.example` reference check; optional `--live` read-only provider checks. Never provisions resources or sends mail/OTP. |
| `scripts/env-contract.ts` | Scans TypeScript and JavaScript in `src/` and `scripts/` for environment names missing from `.env.example`. |
| `scripts/build-preflight.ts` | Loads local env files, checks env-template drift, and blocks incomplete `VERCEL_ENV=production` builds. No network or resource changes. |
| `scripts/check-build-size.ts` | Checks emitted `.next/static` JavaScript against 2 MiB total and 750 KiB per-file budgets. |
| `scripts/final-check.sh` | Runs Node tests, Vitest stress and load, the email refusal, and Go tests. `perf` runs Vitest only. |
| `next.config.ts` | Disables the floating dev indicator so it cannot cover public navigation or the responsive account dock; uses `.next` normally and honors `NEXT_DIST_DIR` for isolated Playwright servers so tests do not reuse production build output. |
| `tests/unit/`, `tests/edge/` | Node unit and edge tests on `node:test`. They stay out of `src/`. |
| `tests/e2e/` | Playwright guest, accessibility interaction, HTTP refusal, and two-stage SLA flow checks through local PDF-plus-risk generation on loopback. Public sitemap routes include a 768px tablet overflow regression. Artifacts go to the OS temporary directory, outside the Next dev tree. |
| `playwright.config.ts`, `tests/visual/playwright.config.ts` | Credential-free loopback browser suites; output directories stay outside the app tree to avoid dev-server reloads. |
| `tests/load/`, `tests/stress/` | Vitest load and stress. Local helpers only. |
| `vitest.config.mjs` | Vitest include for `tests/load` and `tests/stress`. |
| `tests/go/` | Go unit and edge tests. Separate module with a replace onto `services/go`. |
| `services/go/` | gRPC `StatusService`, compress library, and CLIs. Generated protobuf is committed. |
| `go.work` | Workspace that joins `services/go` and `tests/go`. |
| `src/instrumentation.ts` | Sentry `register` and `onRequestError`. |
| `supabase/` | Local CLI config. Leave migrations empty until a schema is requested. |
| `vercel.json` | Cron path `/api/cron`, schedule `0 0 * * *`. |
| `.env.example` | Committed names only. Values stay empty. |
| `.env.local` | Local secrets. Never print, commit, or paste into docs. |
| `skills-lock.json` | Official skills for this project. |
| `.agents/skills/` | Shared skill files for every agent, including Grok. Prefer the names in the lockfile. |
| `requirements.txt` | Comment-only. Application dependencies belong in `package.json`. |
| `.github/workflows/ci.yml` | Hygiene, `npm test`, the email refusal, `npm run build`, Playwright, and Go tests. No deploy job. |

Skills under `.agents/skills/` that are not listed in `skills-lock.json` stay as local reference. Read one when the task matches it. Do not add skills from unofficial sources, and do not treat an unlocked skill as a required install. Do not create `.grok/skills` or any other agent-specific skills directory.

## Request path

`src/proxy.ts` exports `proxy`. The matcher skips `monitoring`, `_next/static`, `_next/image`, `favicon.ico`, `api/health`, `api/cron`, and common image extensions. GraphQL, `/api/v1`, email, and Turnstile siteverify stay behind the proxy. The proxy refreshes the Supabase session with `getClaims()` inside try/catch. It does not redirect to `/login`.

Health and cron are excluded from the matcher on purpose. Do not rate-limit them. Do not add them to the daily email path.

## Routes

| Route | Methods | Auth | Limit | Success |
| --- | --- | --- | --- | --- |
| `/api/health` | GET | none | none | `{ ok: true, service }` where `service` is the project slug. An illegal slug is `503` `{ error: "unavailable" }` before any upstream. |
| `/api/cron` | GET, POST | cron | none | Bounded prepaid-order and account-erasure sweeps, then `{ ok: true }`. Auth is `401` first. An illegal slug is then `503` `{ error: "unavailable" }` and does not call `withMonitor`. |
| `/api/v1` | GET | session proxy only | 60/min | `{ service, version: "v1" }` where `service` is the project slug. An illegal slug is `503` `{ error: "unavailable" }` before the limiter. |
| `/api/graphql` | POST | session proxy only | 60/min, 64 KiB, query 8192 | GraphQL result, HTTP 200 |
| `/api/v1/email` | POST | cron, then rate limit | 60/min, 64 KiB | `{ ok: true, queued }` |
| `/api/v1/turnstile/siteverify` | POST | session proxy only | 60/min, 64 KiB | `{ ok: true }` |
| `/api/v1/sla-intake` | POST | none | 60/min, 64 KiB | Local development validates the paragraph, category, customer type, fixed quick taps, and explicit service levels. Eligible answers return an unreviewed PDF followed by ranked risks; advisor-required customer types return before draft-only terms. Production returns `503 sla_review_unavailable` until the pack is signed off. No intake is saved and no delivery is sent. |
| `/` | GET | session when present | none | Contract shell. `?auth=error` is a generic sign-in failure. |
| `/contracts`, `/contracts/category/[slug]`, `/contracts/[id]` | GET | none | none | Public contract discovery pages from the validated active MongoDB release. Category and template segments resolve only against that catalogue. |
| `/how-it-works`, `/pricing`, `/faq` | GET | none | none | Product facts and prices from the active MongoDB release plus documented workflow answers. |
| `/sitemap.xml`, `/robots.txt` | GET | none | none | Search sitemap for public pages and crawl rules. |
| `/?template=<built-in-id>` | GET | session when present | none | Opens the built-in SLA paragraph intake when local risk review is available; otherwise shows the production sign-off notice. Invalid IDs are ignored. |
| `/?plans=1` | GET | session when present | none | Opens the existing plan/settings flow, requesting sign-in when needed. |
| `/auth/callback` | GET | OAuth `code` | none | Safe next path, or `/?auth=error`. |
| `/api/v1/billing/quote` | POST | none | 60/min, 64 KiB | Quote from the active MongoDB plans/promos; `stored` is true only when a validated active release was read. No write. |
| `/api/v1/billing/checkout` | GET, POST | session for history, receipts, and enabled POST | 60/min, 64 KiB for POST | Available sandbox providers, owner payment history or receipt, hosted URL, or verified payment status. Missing sandbox config returns `503 payments_unavailable` for valid POSTs. |
| `/api/v1/billing/subscriptions` | GET, POST | session | 60/min, 64 KiB for POST | Configured recurring providers, owner subscription status, checkout, refresh, or cancellation. Recurring providers require a webhook secret or ID; Razorpay and PayPal also require monthly and annual plan IDs. |
| `/api/v1/billing/webhook/[provider]` | POST | provider signature | 60/min, 64 KiB | Verifies and reconciles settlement or acknowledges an irrelevant event. |
| `/api/v1/contracts` | GET, POST | session | 60/min, 64 KiB | GET lists the session user's contracts. POST saves from an owner-uploaded template; the built-in SLA returns `503 sla_draft_unavailable` until its renderer is approved. |
| `/api/v1/contracts/file` | POST | session | 60/min, 64 KiB | PDF or RTF attachment from an owned generated contract. |
| `/api/v1/contracts/review` | GET, POST | advisor for queue and decisions, paid owner for requests | 60/min, 64 KiB for POST | Queue or review result. Advisors are configured through `LAWYER_EMAILS` or `ADMIN_EMAILS` and can access only requested contracts. Unpaid requests are `403` `advisor_locked`. A stale review revision is `409` `review_conflict`. |
| `/api/v1/profile` | GET, POST, DELETE | session, recent login for DELETE | 60/min, 64 KiB | Read or create the session profile, or confirm account deletion. Active subscriptions or open checkouts must be closed first. Deletion first blocks the account, removes archived PDFs and account-owned records, then removes the Supabase identity. A bounded daily sweep resumes incomplete erasure, processing at most 4 queued accounts and 20 archived PDFs per account per run. |
| `/api/v1/templates` | GET, POST, DELETE | session | 60/min, 64 KiB for POST | List, save, or delete uploaded templates for the session user. DELETE accepts the uploaded template ID in `?id=`. |
| `/api/v1/admin/overview` | GET | admin | 60/min | `{ report, users, truncated }`; the signed-in administrator's row is marked `isYou`. |
| `/api/v1/admin/plans` | GET, POST | admin | 60/min, 64 KiB | Plans from the active release plus stored overlays. |
| `/api/v1/admin/promos` | GET, POST | admin | 60/min, 64 KiB | Promo codes from the active release plus stored overlays. |
| `/api/v1/admin/users` | PATCH, DELETE | admin | 60/min, 64 KiB | PATCH sets account status or an administrator plan grant on an existing profile. Grants require no active billing term, subscription, or checkout and do not record revenue. DELETE rejects self-deletion and requires a same-origin request, recent login, explicit `DELETE`, and no open billing; it queues and starts the existing bounded account-erasure workflow. |

Email statuses: `401` `{ error: "unauthorized" }` before the rate-limit bucket is touched; `413` `payload_too_large`; `400` `invalid_message` or `email_rejected`; `503` `email_unavailable`. The route accepts `to`, `subject`, `eyebrow`, `title`, and plain-text `message`. It ignores caller `from`, `html`, `text`, `cc`, and `bcc`; `RESEND_FROM` and the published `RESEND_TEMPLATE_ID` come from server configuration. HTML characters in variables are escaped before passing them to Resend.

An illegal `PROJECT_SLUG` on `/api/graphql` is `503` `{ error: "unavailable" }` before the limiter. `service.name` is the slug and `version` stays `v1`. GraphQL rejects invalid JSON, an invalid query, and bad variables with `400` `{ error: "invalid_query" }`. `prepareGraphql` rejects mutations, syntax errors, and validation errors before execution. Execution errors still use HTTP 200. Introspection stays on because the schema has no secrets. Compare result fields with `assert.equal`. graphql-js data objects use a null prototype, so `assert.deepEqual` against a plain object fails.

Turnstile siteverify copies rate-limit headers onto `400`, `413`, and `200`. JSON, urlencoded, and multipart bodies are stream-capped. Multipart also requires a usable `Content-Length` and fails closed as `413` otherwise. Its parser only receives the capped bytes.

Sandbox billing uses `BILLING_MODE=sandbox`, a canonical app origin in `NEXT_PUBLIC_SITE_URL`, provider credentials, and MongoDB. One-time checkout accepts `{ action: "start", id, provider, cycle, code, expectedAmountMinor }`; manual verification accepts `{ action: "confirm", id }`. IDs are UUIDs. The server fixes currency and amount. Stripe and Razorpay use INR. PayPal uses the same numeric prices in USD. Promo codes are checked at quote time and reserved atomically when checkout starts. Verified one-time payments grant a prepaid term. Optional recurring subscriptions use `/api/v1/billing/subscriptions`; they require provider webhook configuration and, for Razorpay and PayPal, monthly and annual plan IDs. Signed webhooks and authenticated return flows recheck provider state. Idempotent MongoDB transactions record charges, update access, and reconcile cancellation or payment reversals. Expired terms and sandbox terms outside sandbox mode resolve to Free. Analytics exclude sandbox payments from revenue.

Settings uses `GET /api/v1/billing/checkout?history=1` with an optional owner-scoped `before` UUID for older payments. `?receipt=<uuid>` downloads the signed-in owner's paid record as a sandbox PDF receipt. The list omits provider receipt IDs. Both responses are private and uncached. Receipt timestamps record settlement confirmation. Older rows show checkout creation with a separate label. Built-in plan access is derived from the plan identity even when admin edits its catalogue price.

Versioned JSON routes, GraphQL, and product JSON routes use `jsonResponse`. Product routes check `PROJECT_SLUG` first and return `503` `{ error: "unavailable" }` before the limiter. Next.js strips manually assigned `Content-Encoding` in Route Handlers. Leave the bytes plain and let the HTTP server or platform negotiate compression. Files use `Content-Disposition`. A saved file body uses `{ contractId, format, version }`, where `version` is `original` or `reviewed`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
