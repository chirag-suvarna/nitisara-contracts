# Nitisara

Next.js application for drafting contracts from a searchable template catalogue. MongoDB is the runtime source for the active catalogue, pricing plans, promotions, versioned SLA risk pack, profiles, uploaded templates, generated contracts, billing records, and advisor reviews. Supabase authenticates accounts and owns sessions; Cloudflare R2 archives eligible PDFs. The checked-in product data is the canonical seed and offline build/test source. Production does not fall back to it when MongoDB content is missing or invalid. In local development, clicking the SLA or following a valid `/?template=<built-in-id>` link opens the inline paragraph intake directly and returns a preliminary PDF with the generated SLA draft followed by its rule-pack risk review. The PDF is not saved and no email or WhatsApp is sent. Short inline cues keep each answer in the sentence; its full question and guidance stay in the supporting answer dock. Stage actions remain in a persistent footer while longer content scrolls. Mouse and keyboard edits are preserved when switching blanks or continuing. The PDF is an unreviewed local draft; production generation and delivery remain gated on legal sign-off. Production entry points show the legal sign-off gate while the risk pack is unsigned. Built-in SLA draft generation remains blocked until the handover decisions are approved. Billing quotes and opt-in sandbox checkout use the active MongoDB plan content. Postgres migrations stay empty.

The SLA intake uses two stages. Deal details combine role, both party names, all nine contract details, category, customer eligibility, and only the relevant risk questions in one scrollable brief. Eligible deals continue to a concise terms and service-level review before PDF generation; advisor-required deals leave that flow before draft-only questions.

Selecting a customer type other than “None of these” routes to advisor review immediately and lets the user revisit the selection. Eligible answers generate a preliminary PDF followed by the matching risks in local development; answers are not saved or sent. Production generation remains gated until legal sign-off.

The runtime app identity is `PROJECT_SLUG`. Set it to `nitisara` for the Nitisara display name; set it per environment to rename the health service, versioned status name, GraphQL service name, rate-limit prefix, Sentry cron monitor, metadata brand, and app footer. Visible labels derive from the slug (`nitisara-prod` becomes `Nitisara Production`). An illegal value fails closed. The npm package name, Go module path, proto package, and Supabase CLI project id stay fixed. Changing the slug also changes the Redis namespace and creates a new Sentry monitor. `NEXT_PUBLIC_SITE_URL` is the canonical root origin for page metadata and the sitemap; invalid or absent values fall back to `https://nitisara.in`.

## Product interface

The HTML reference defines contract workflows, copy, and document layout. The current application styling uses an editorial, spacious visual direction informed by Hark, with Caffeine and Fish Audio as secondary references. Shared color, type, spacing, motion, radius, shadow, and layout tokens live in `src/app/globals.css`; component layout stays in feature CSS modules. Public SEO routes include the catalogue, published category and built-in template pages, how-it-works, pricing, and FAQ. The library and how-it-works pages include a selectable preview built from the real catalogue wording and risk rules; its CTA opens the inline paragraph intake directly. SLA details are entered in one centered contract paragraph, with suggestions below; underlined answers can be selected again to edit. Their copy is grounded in the actual catalogue and workflow, with page metadata, canonical URLs, JSON-LD for collections, templates, and FAQs, a sitemap, and crawl rules. Optional footer profile links are configured in `src/lib/seo/social-links.ts`; the footer stays free of empty or unverified links until official URLs are added. Desktop, tablet, and phone layouts retain the same authenticated workflows and server-backed data; on phones, the workspace rail moves to a bottom bar and the account dock sits at the lower right.

## Layout

| Path | Role |
| --- | --- |
| `src/app/` | App Router pages, the contract shell, and error boundaries. |
| `src/app/contracts/` | Public template library, category pages, and built-in template detail pages. |
| `src/app/how-it-works/`, `src/app/pricing/`, `src/app/faq/` | Public product information pages grounded in current plan and workflow data. |
| `src/app/sitemap.ts`, `src/app/robots.ts` | Public page sitemap and crawler rules. |
| `src/lib/seo/public-pages.ts` | Catalogue route inventory, category allowlist, canonical URL, and JSON-LD serialization helpers. |
| `src/components/seo/product-showcase.tsx`, `src/lib/seo/showcase.ts` | Interactive public contract preview, backed by actual template wording and risk rules. |
| `src/lib/seo/social-links.ts` | Optional official social profile URLs and their platform host allowlist. |
| `src/components/product/` | Templates, generator, auth, billing, library, and admin UI. |
| `src/components/product/sla-intake-dialog.tsx` | Two-stage SLA intake: one combined deal brief for paragraph details, category, eligibility, and risk checks; then a compact terms review with required service levels. |
| `src/app/api/v1/sla-intake/route.ts` | Rate-limited, 64 KiB validated risk and draft evaluation. Eligible local requests return a PDF followed by its risks; advisor cases return before draft generation. No auth, persistence, model call, or delivery. |
| `src/lib/contracts/sla-intake/` | Fixed SLA rule pack, strict paragraph readers, scope/guard checks, validated draft renderer, and a local PDF that appends the matching risks. |
| `src/lib/contracts/sla-intake/availability.ts` | Production release gates for unsigned risk review and built-in SLA generation. |
| `src/lib/contracts/` | Pure contract decisions, catalogue, PDF, and RTF. |
| `docs/IMPLEMENTATION.md` | Evidence, remaining work, and production blockers. |
| `src/app/api/health/` | Liveness. No upstream calls. |
| `src/app/api/cron/` | Authenticated cron handler. Vercel Cron calls `GET /api/cron`. |
| `src/app/api/v1/` | Versioned API with rate and body limits. Next.js or the hosting provider handles HTTP compression. |
| `src/app/api/graphql/` | Read-only GraphQL status query. |
| `src/app/api/v1/email/` | Cron-authorized transactional email. |
| `src/app/api/v1/turnstile/siteverify/` | Server-side Turnstile siteverify. |
| `src/components/cloudflare/turnstile-widget.tsx` | Turnstile challenge for email and direct SMS OTP requests in the sign-in dialog. |
| `src/lib/config/` | Shared props, project slug, environment-name contract, and pure production readiness rules. No network. |
| `src/lib/supabase/` | Browser client, server client, service-role admin, session proxy. |
| `src/lib/upstash/` | Redis, rate limit, and QStash. |
| `src/lib/cloudflare/` | Turnstile verification and private R2 object storage. |
| `src/lib/billing/` | Sandbox provider adapters, payment matching, and prepaid terms. |
| `src/lib/cron/authorize.ts` | Cron authorization. |
| `src/lib/http/` | Client IP, request body caps, JSON responses, and standalone gzip/Brotli/deflate helpers. |
| `src/lib/perf/latency.ts` | In-process latency ring and ping. No network. |
| `src/lib/perf/static-assets.ts` | Pure client JavaScript budget calculation. |
| `src/lib/mongo/` | Lazy MongoDB client, validated active product release loader, and owner data store. No health probe. |
| `src/lib/contracts/product-release.ts`, `product-release-source.ts` | Validates the immutable active release and builds the canonical development/seed source from the current product and SLA pack. |
| `scripts/seed-product-content.ts` | Verifies rule-pack source hashes and release structure. Defaults to dry-run; `--inspect` reads the active pointer; `--write` inserts without replacing active data; `--activate` performs an explicit compare-and-set switch. |
| `src/lib/graphql/` | GraphQL status schema. |
| `src/lib/email/` | Validated template variables and Resend REST delivery. |
| `scripts/send-email.ts` | Sends one message. Refuses to run when flags or env names are missing. |
| `scripts/check-infra.ts` | Reports required configuration and checks source environment references against `.env.example`; `--live` runs bounded read-only provider checks without creating resources or sending messages. |
| `scripts/env-contract.ts` | Checks TypeScript and JavaScript source under `src/` and `scripts/` for environment names missing from `.env.example`. |
| `scripts/build-preflight.ts` | Checks environment-template drift and blocks incomplete production builds before Next.js compiles. |
| `scripts/check-build-size.ts` | Enforces 2 MiB total and 750 KiB per-file uncompressed client JavaScript budgets. |
| `scripts/final-check.sh` | Runs the Node tests, Vitest stress and load, the email refusal, and the Go tests. |
| `tests/unit/`, `tests/edge/` | Node unit and edge tests (`node:test`). |
| `tests/e2e/` | Playwright tests against the loopback Next.js app with service credentials excluded. Artifacts go to the OS temporary directory, outside the dev server's watched tree. |
| `tests/load/`, `tests/stress/` | Vitest load and stress. Local helpers only. |
| `vitest.config.mjs` | Vitest config for load and stress. |
| `tests/go/` | Go unit and edge tests. |
| `services/go/` | gRPC status service and a gzip/brotli/zlib CLI. Not a Vercel route. |
| `src/proxy.ts` | Next.js 16 request proxy. Refreshes the Supabase session. |
| `src/instrumentation.ts` | Loads Sentry on the Node.js and edge runtimes. |
| `src/instrumentation-client.ts` | Browser Sentry init. |
| `src/sentry.server.config.ts` | Node.js Sentry options. |
| `src/sentry.edge.config.ts` | Edge Sentry options. |
| `supabase/` | Local Supabase CLI project. Migrations are empty. |
| `vercel.json` | Vercel Cron schedule for `/api/cron` (`0 0 * * *`). |
| `next.config.ts` | Next.js and Sentry config, including a disabled floating dev indicator so it does not cover app controls or public navigation. |

## Services

- Supabase refreshes the auth session. The service role client is server-only. Shared config props decide whether each client can be constructed. Load tests time that decision in milliseconds and do not open a connection.
- Upstash Redis rate-limits versioned routes at 60 requests a minute. The key prefix is the project slug plus `:ratelimit`. Request bodies are capped at 64 KiB. GraphQL queries are capped at 8192 characters.
- Route Handlers pass plain JSON to Next.js. The HTTP server or hosting provider can negotiate compression with the client. `POST /api/v1/contracts/file` returns PDF or RTF bytes, or JSON for an error.
- MongoDB connects from server code when `MONGODB_URI` and `MONGODB_DB` are set. `MONGODB_DB` is the database name, never a connection URI. Use a replica set or sharded deployment for signed-in saves and sandbox billing. Collections include `productReleases` and `productSettings` for immutable product content and its active pointer, `staffAccess` for administrator and lawyer reviewer emails, plus `profiles`, `contracts`, `plans`, `promos`, `templates`, `billingCheckouts`, `billingSubscriptions`, `billingPaymentStates`, and `accountDeletions`. Validators and indexes run on first repository use. The seed CLI is non-destructive by default; never reset or drop business data to seed a release.
- Saved contract downloads require the owner's session. Original PDFs use the private R2 archive when available. Legacy files and other versions export stored wording. PDF supports Windows-1252 text and represents the rupee sign as `Rs.`. RTF preserves text that the PDF font cannot display. A draft with that text can still be saved without a PDF archive.
- Contract preview uses the same page layout and line wrapping as PDF export. Readable text is available for all supported document text. The generator moves keyboard focus to the active step heading, including when preview becomes the form. Done shows the saved original and any published advisor version. Same-owner list refreshes keep the current view mounted; account changes reload owner-scoped data before showing it.
- The generator validates party names and custom titles inline, shows accessible progress while the save, risk analysis, and PDF layout run, and returns to the retained draft after a failed save. The final preview is built from the server-returned saved contract and keeps PDF/Word download choices beside the download button. Preview and export share the reference layout; plain-language mode switches to semantic text.
- Guests can browse and preview the catalogue, document layout, and risk notes. The responsive account dock has one avatar button: guests use it to sign in, while signed-in users open a plan and appearance menu with Settings and Log out. Usage and Plans are available inside Settings, and guests do not see a floating account menu. The SLA risk review is guest-accessible; generating from an uploaded template, saving templates, and downloading generated files require sign-in. Uploaded-template generation requires a complete active profile and available plan quota; generated contracts are saved to the signed-in owner's library.
- The template builder accepts UTF-8 text and Markdown files, file drop, or pasted text. Highlight a phrase in the wording step to make it a typed generator question. Preview substitutions before saving. Uploaded templates belong to the signed-in owner; guest templates are not saved.
- Admins manage users and catalogue data. They can set account status, grant a configured plan to an existing user without recording revenue, or request deletion for another account. Plan changes are blocked while billing is active; deletion requires recent login, explicit confirmation, and no active subscription or open checkout. The Admin dashboard has separate Reviews and Access destinations. Lawyer reviewers get a Reviews destination in their workspace, while admins see Reviews only in the Admin dashboard. Reviewer APIs enforce database roles server-side. Reviewers can access only contracts whose owners requested review. Lawyers can replace selected wording from the editor context menu and use the formatting toolbar. Owners send eligible requests from Done and see status or published versions there, without access to the staff queue. Admin > Access stores multiple admin and lawyer email addresses in MongoDB. Existing `ADMIN_EMAILS` and `LAWYER_EMAILS` values are imported only once when the staff record is first created; MongoDB is the source of truth afterward. Owners can view the original and any published advisor version in Done, request a review when eligible, and download each saved version.
- Account deletion requires a login within the previous ten minutes and explicit confirmation. It blocks the account immediately and queues removal of the Supabase identity, MongoDB records, and archived R2 PDFs. The authorized cron resumes cleanup if a provider is unavailable.
- GraphQL answers `{ service { name version } }` and has no mutations. `name` is the project slug. `version` stays `v1`.
- gRPC status lives in `services/go`. `GetStatus` uses the same `PROJECT_SLUG`. It does not listen inside the Next.js app.
- Microsoft OAuth requests the `email` scope Supabase needs for Azure sign-in; every social provider returns through the same callback. The sign-in dialog passes its fresh Turnstile token to Supabase, which validates it before sending email or direct SMS codes. Returning users skip onboarding after the profile read succeeds; a failed profile read stays on the verified code step with a retry. Supabase Auth accepts one native CAPTCHA provider at a time; using hCaptcha instead requires switching the Supabase secret and frontend widget together. It cannot natively require both hCaptcha and Turnstile tokens on one Auth request. Both the Supabase Confirm sign up and Magic link or OTP templates must contain `{{ .Token }}` and omit `{{ .ConfirmationURL }}` so signup and sign-in send a code. The canonical signup template is `supabase/templates/confirm-sign-up.html`. Resend sends app transactional email. R2 stores a generated PDF in the configured private bucket.
- Resend sends one recipient through the configured published `RESEND_TEMPLATE_ID`. `/api/v1/email` accepts a subject, eyebrow, title, and plain-text message, then escapes content variables and fixes sender/app links from server configuration. It requires the same authorization as cron. The daily cron does not send mail.
- Sentry reports errors and the cron monitor. The monitor slug is the project slug plus `-cron`. A rename creates a new monitor. Source maps upload only when `SENTRY_AUTH_TOKEN` is set.
- Vercel hosts the app. cron-job.org can call `/api/cron` with `CRON_SECRET`.
- For QStash delivery, set both signing keys and the application's canonical origin in `NEXT_PUBLIC_SITE_URL`. Publish to the exact `/api/cron` or `/api/v1/email` URL on that origin.

## Setup

The app supports Node.js 22, 24, and 26 or newer. Use Node.js 22.20 or newer on the Node 22 line if you also run the skills CLI.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Fill values only in `.env.local`. Leave `.env.example` empty.

### Sandbox billing

Set `BILLING_MODE=sandbox`, point `NEXT_PUBLIC_SITE_URL` to the HTTPS app origin used for payment returns and webhooks, and use a dedicated sandbox MongoDB database. Stripe accepts a test secret key, Razorpay accepts test credentials, and PayPal uses its sandbox API. Displayed and quoted prices come from the active MongoDB product release plus its stored admin overlays; one-time and recurring checkout re-read the plan price on the server. The public quote response's `stored` flag is true only when a validated active release was read; the local source fallback reports false, while production without a valid release returns `503`. The initial seed uses ₹499 and ₹4,990 for Stripe and Razorpay, and USD 499 and USD 4,990 for PayPal. Settled one-time payments grant one prepaid month or year. Promo codes are validated and reserved in the MongoDB transaction. Settings shows payment history and receipts, and supports recurring subscriptions when that provider's webhook secret or ID and monthly and annual plan configuration are present. Buyers can check, cancel, or refresh a subscription; verified charges update access and signed provider events reconcile cancellation, refunds, and reversals.

For asynchronous confirmation, register each provider's sandbox webhook at `/api/v1/billing/webhook/<provider>` on the same HTTPS origin. Configure `STRIPE_WEBHOOK_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `PAYPAL_WEBHOOK_ID` for the corresponding registrations. Recurring checkout additionally needs provider-specific monthly and annual plan IDs for Razorpay and PayPal; Stripe recurring uses the configured INR price. The return page also lets a signed-in user check provider-confirmed status. Checkout remains unavailable unless sandbox mode, canonical origin, provider credentials, and the replica-set database are configured.

| Provider | Sandbox events |
| --- | --- |
| Stripe | `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired` |
| Razorpay | `payment_link.paid`, `payment_link.expired`, `payment_link.cancelled` |
| PayPal | `CHECKOUT.ORDER.APPROVED`, `CHECKOUT.PAYMENT-APPROVAL.REVERSED`, `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.DENIED`, `PAYMENT.CAPTURE.DECLINED` |

Next.js loads `.env.local` from the repository root. Names that start with `NEXT_PUBLIC_` are exposed to the browser. Every other name is server-only.

App transactional email uses the published Resend template configured by `RESEND_TEMPLATE_ID`. It must be published with the `SUBJECT`, `EYEBROW`, `TITLE`, `MESSAGE`, `APP_NAME`, and `APP_URL` variables and the same sender configured by `RESEND_FROM`. The route accepts plain text and renders it through that template; Supabase Auth continues to deliver OTP and account-security mail with its own dashboard templates.

`requirements.txt` lists no Python packages. Application dependencies belong in `package.json`.

## Commands

```bash
npm test
npm run test:load
npm run test:stress
npm run test:perf
npm run check
npm run dev
npm run build
npm run typecheck
npx playwright install --only-shell chromium
npm run test:e2e
npm run test:visual
npm run infra:check
npm run infra:check:live
```

`npm test` runs the Node unit and edge files under `tests/` with `node:test`, then Vitest stress and load. `npm run test:perf` runs Vitest only. `npm run test:e2e` runs the guest suite and the protected owner, advisor, and admin scenarios. `npm run test:visual` checks the protected views at desktop and phone sizes with local API fixtures. Both Playwright servers use separate ignored Next output directories, and traces/reports stay in the OS temporary directory; this keeps CI's build-then-browser-test sequence isolated. `npm run check` runs `npm test`, confirms `scripts/send-email.ts` exits before the network when flags and env names are missing, and runs the Go tests. It does not run Vitest a second time.

`npm run infra:check` loads `.env.local`, reports missing variable names and generic format errors without showing values, and fails if source reads an environment variable missing from `.env.example`. `MONGODB_DB` must be a database name, not a connection URI. `npm run infra:check:live` additionally checks configured Supabase Auth, Redis, MongoDB transaction topology, private R2 access, the verified Resend sender domain and published template contract, sandbox payment credentials, Stripe and PayPal webhook registration, the configured app health route, and Sentry when management credentials are available. The health check requires HTTP success, `application/json`, and the exact `{ ok: true, service: expectedSlug }` body; an HTML fallback is not healthy. Razorpay webhook registration remains a dashboard check. These live checks are read-only; they do not create cloud resources, send email or OTP, or start a payment. Builds do not provision external infrastructure. Missing settings and template drift warn for local/Preview builds and block when `VERCEL_ENV=production`. After a successful Next.js build, the JavaScript budget checks uncompressed `.next/static` client files; it does not measure the whole deployment artifact.

Supabase still owns OAuth, email OTP, and phone OTP. Configure provider credentials, SMTP, SMS, redirect URLs, and Turnstile CAPTCHA in Supabase Auth. The app's Resend path covers product transactional email. Builds never mutate hosted Supabase settings; Auth templates and provider settings must be configured on the hosted project.

Go 1.27.4 tests the library and the test module from the repository root:

```bash
go test ./services/go/... ./tests/go/...
```

Send one transactional message only when a real send is intended and `RESEND_FROM`, `RESEND_API_KEY`, `RESEND_TEMPLATE_ID`, and a canonical `NEXT_PUBLIC_SITE_URL` are set. The script prints missing names and does not print secret values:

```bash
npx tsx scripts/send-email.ts --to person@example.com --subject Status --eyebrow "Account update" --title "A secure account update" --message "Review your account activity."
```

CI runs `npm ci`, `npm test`, `bash scripts/final-check.sh email`, `npm run build`, the Playwright suite, and `bash scripts/final-check.sh go`. `npm run typecheck` can use the route types generated by `next build` or `next dev`.

The live Stripe readiness check requires an enabled test-mode endpoint at the app URL, pinned to `STRIPE_API_VERSION`, with every checkout, renewal, and reversal event handled by the webhook route.

## Agent skills

Official skills are locked in `skills-lock.json`. Every agent, including Grok, reads them from `.agents/skills/`.

| Need | Skill | Source |
| --- | --- | --- |
| Upstash Redis | `upstash-redis-js`, `redis-best-practices` | [upstash/skills](https://github.com/upstash/skills) |
| Rate limits | `upstash-ratelimit-js` | [upstash/skills](https://github.com/upstash/skills) |
| Cron, queues, schedules | `upstash-qstash-js` | [upstash/skills](https://github.com/upstash/skills) |
| Other Upstash products | `upstash` | [upstash/skills](https://github.com/upstash/skills) |
| Sentry on Next.js | `sentry-nextjs-sdk`, `sentry-sdk-setup`, `sentry-get-started` | [getsentry/sentry-for-ai](https://github.com/getsentry/sentry-for-ai) |
| Sentry releases and crons | `sentry-setup-releases`, `sentry-instrument` | [getsentry/sentry-for-ai](https://github.com/getsentry/sentry-for-ai) |
| Fix a Sentry issue | `sentry-debug-issue` | [getsentry/sentry-for-ai](https://github.com/getsentry/sentry-for-ai) |
| Vercel CLI | `vercel-cli` | [vercel/vercel](https://github.com/vercel/vercel) |
| Deploy and token CLI | `deploy-to-vercel`, `vercel-cli-with-tokens` | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) |
| React and Next.js UI | `vercel-react-best-practices`, `vercel-composition-patterns`, `vercel-react-view-transitions`, `vercel-optimize` | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) |
| CodeRabbit review | `code-review` | [coderabbitai/skills](https://github.com/coderabbitai/skills) |

cron-job.org does not publish an official agent skill. Callers still authenticate with `CRON_SECRET`.

Refresh locked skills with:

```bash
npx skills@1.8.1 update -p -y
```

## Checks

GitHub Actions runs `.github/workflows/ci.yml` on push and pull request. It checks file placement and environment examples, runs Node and Go tests, checks the email refusal, builds the Next.js app, and exercises the credential-free browser and HTTP flows.

Deploy is not automated. Link a Vercel project before adding a deploy job.

## Docs

- `AGENTS.md` — agent map. Update it in the same change that alters behavior, routes, limits, commands, tests, or environment.
- `CONTRIBUTING.md` — how to change the repo
- `SECURITY.md` — secrets and reporting
