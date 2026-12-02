# Nitisara

The standalone rule-pack prototype validates invoice fees to two paise decimal places without floating-point rounding errors, keeps accepted paise exact in the draft, gives native inputs accessible question names, moves keyboard focus to the next chip group, and uses the local calendar date. After-period exposure uses the longer of invoice cadence and the average interval between milestone fees; an MSME payment cap is shared by the draft and risk calculation. Its extraction contract never calculates a per-milestone fee by dividing a project total, even when equal installments are confirmed; the exact repeated amount must be stated. Changed or unrepresentable schedules clear stale fees, and uneven or paise-inexact schedules stay unresolved. Local browser and evaluation cases cover these behaviors.

Next.js application for drafting contracts from a searchable template catalogue. MongoDB is the runtime source for the active catalogue, pricing plans, promotions, versioned SLA risk pack, profiles, uploaded templates, generated contracts, billing records, and advisor reviews. Supabase authenticates accounts and owns sessions; Cloudflare R2 archives eligible PDFs. The checked-in product data is the canonical seed and offline build/test source. Production does not fall back to it when MongoDB content is missing or invalid. In local development, clicking the SLA or following a valid `/?template=<built-in-id>` link opens the inline paragraph intake directly and returns the preliminary SLA draft in the shared page-by-page contract layout beside expandable rule-pack risk notes. The preview and downloaded PDF use the same renderer, which fills every collected answer, including delivery location, fees, service hours, and expected annual milestone count (1–52); preliminary credit exposure accounts for invoice cadence and, for milestone fees, the interval between milestones. Signing details the intake does not collect remain blanks. The local SLA PDF is not saved to Done and no email or WhatsApp is sent. The logged-out landing reuses the locally hosted Plus Jakarta Sans and Newsreader fonts, avoiding an external Google Fonts stylesheet on first load. Short inline cues keep each answer in the sentence; its full question and guidance stay in the supporting answer dock. Question labels sit inside their cards, and the day/hour selectors start unselected with a matching custom arrow. Stage actions remain in a persistent footer while longer content scrolls. Mouse and keyboard edits are preserved when switching blanks or continuing. The PDF is an unreviewed local draft; production generation and delivery remain gated on legal sign-off. Production entry points show the legal sign-off gate while the risk pack is unsigned. Built-in SLA draft generation remains blocked until the handover decisions are approved. Billing quotes and opt-in sandbox checkout use the active MongoDB plan content. Postgres migrations stay empty.

The SLA intake uses four panels: Deal details, Quick questions, Money & contact, and Days & hours, followed by a draft and risk result. Deal details places the service-side switch above the paragraph, which collects both party names and all nine contract details. The paragraph copy and emphasis follow the intake specification; it stays muted and disabled until a side is chosen. Underlined blanks open one question at a time in the answer card below, and accepted answers fill the paragraph. The city answer offers searchable worldwide city suggestions with country flags, and accepts a typed place when it is not listed. Its GeoNames index loads only when the city answer is open. Quick questions collects the work category, customer eligibility, and only the relevant risk questions. Switching sides clears role-specific answers and asks for the new service recipient's customer type; valid pending role-independent answers remain in the brief. Revisiting Quick questions and editing or clearing the optional scope clarification replaces or removes its existing suffix in the work description. Money & contact summarizes the deal and collects billing, court city, and support channel. Days & hours asks only for the service schedule, then creates the local draft. Support hours, response targets, resolution targets, and uptime commitments are omitted from the draft. The modal preserves the page background and backdrop; clicking outside does not close it, and its icon close button or Escape opens an accessible discard confirmation. Answers stay in component memory only while the intake is open, are not written to local or session storage, and are cleared when it closes. Advisor-required deals leave that flow before draft-only questions.

Selecting a customer type other than “None of these” immediately opens an advisor-review notice, skips draft-only questions, creates no PDF, and lets the user change the selection. Eligible answers show a preliminary PDF in the shared contract layout beside expandable matching risks in local development; the preview and download use the same renderer. Answers are not saved in browser storage or persisted by the preview route; eligible preview answers go only to the same-origin route for transient evaluation. Production generation remains gated until legal sign-off.

The runtime app identity is `PROJECT_SLUG`; empty uses the code default contractgenerate. Set it to `nitisara` for the Nitisara display name, or set it per environment to rename the health service, versioned status name, GraphQL service name, rate-limit prefix, Sentry cron monitor and project display name, metadata brand, and app footer. Visible labels derive from the slug; illegal values fail closed. MongoDB and R2 use `<PROJECT_SLUG>-<environment>` names. Store sync is dry-run by default, and unknown CLI options are rejected; preflight checks source and destination without writes when names differ. Before a copy, stop writes and run `infra:names:sync:prepare-target` with a temporary account-level R2 token that can create a bucket. Then verify in Cloudflare that `r2.dev` is disabled and no public custom domain is attached, inspect source bucket-lock rules, apply any required rules to the target, and replace the temporary token with `Object Read & Write` credentials scoped to both source and target buckets. Run `infra:names:sync:migrate` only after that review; it requires the target to be empty and explicitly reviewed. The migration uses one MongoDB URI and one R2 endpoint/credential set for both sides, forces primary MongoDB reads, uses majority-durable writes with a bounded write concern, preserves supported BSON values, reads raw BSON and rejects deprecated DBPointer and Undefined values before decoding, retains source stores, and leaves `.env.local` unchanged. R2 calls have bounded connection, request, and socket timeouts. Review the copy, then update and verify local and deployment configuration before resuming writes. The npm package name, Go module path, proto package, and Supabase CLI project id stay fixed. `NEXT_PUBLIC_SITE_URL` is the canonical root origin for page metadata and the sitemap; invalid or absent values fall back to https://nitisara.in.

## Product interface

The HTML reference defines contract workflows, copy, and document layout. The current application styling uses an editorial, spacious visual direction informed by Hark, with Caffeine and Fish Audio as secondary references. Shared color, type, spacing, motion, radius, shadow, and layout tokens live in `src/app/globals.css`; component layout stays in feature CSS modules. The logged-out `/` page follows the supplied Nitisara SLA landing HTML, with embedded Supabase sign-in, a four-clause carousel, interactive product demo, pricing, FAQ, policy dialogs, and footer. Public SEO routes include the catalogue, published category and built-in template pages, how-it-works, pricing, and FAQ. The library and how-it-works pages include a selectable preview built from the real catalogue wording and risk rules; its CTA opens the inline paragraph intake directly. SLA details are entered in one centered contract paragraph, with suggestions below; underlined answers can be selected again to edit. Their copy is grounded in the actual catalogue and workflow, with page metadata, canonical URLs, JSON-LD for collections, templates, and FAQs, a sitemap, and crawl rules. Optional footer profile links are configured in `src/lib/seo/social-links.ts`; the footer stays free of empty or unverified links until official URLs are added. Desktop, tablet, and phone layouts retain the same authenticated workflows and server-backed data; on phones, the workspace rail moves to a bottom bar and the account dock sits at the lower right.

## Layout

| Path | Role |
| --- | --- |
| `src/app/` | App Router pages, the signed-in contract shell, logged-out landing, and error boundaries. |
| `src/app/contracts/` | Independently rendered public template library, category pages, and built-in template detail pages. |
| `src/app/how-it-works/`, `src/app/pricing/`, `src/app/faq/` | Independently rendered public product pages grounded in current plan and workflow data. |
| `src/app/sitemap.ts`, `src/app/robots.ts` | Public page sitemap and crawler rules. |
| `src/lib/seo/public-pages.ts` | Sitemap route inventory, category allowlist, canonical URL, and JSON-LD serialization helpers. |
| `src/components/seo/public-discovery-pages.tsx` | Server-rendered contract library, workflow, pricing, and FAQ pages backed by the active MongoDB product release. |
| `src/components/seo/product-showcase.tsx`, `src/lib/seo/showcase.ts` | Interactive public contract preview, backed by actual template wording and risk rules. |
| `src/components/seo/nitisara-landing.tsx`, `nitisara-markup.tsx`, and `nitisara-landing.css` | Logged-out home page converted from the supplied HTML mockup, with the live embedded sign-in and full landing sections. |
| `src/components/seo/nitisara-hero-carousel.tsx`, `nitisara-policy-modal.tsx` | Four-clause hero carousel and interactive policy dialogs used by the landing. |
| `src/lib/seo/social-links.ts` | Optional official social profile URLs and their platform host allowlist. |
| `src/components/product/` | Templates, generator, auth, billing, library, and admin UI. |
| `src/components/product/sla-intake-dialog.tsx` | Four-panel SLA intake: Deal details, Quick questions, Money & contact, Days & hours, and the generated draft result. The first panel has a service-side switch above a muted, disabled paragraph until a side is chosen, plus a lazy-loaded searchable city picker. Underlined blanks open one question at a time in the answer card below. The service-hours schedule requires an explicit choice. The modal does not change the page background or backdrop; outside clicks do not close it, and the icon close button or Escape opens an accessible discard confirmation. Answers stay in component memory only while open and are cleared when it closes. Eligible local results reuse the shared contract page preview and expandable risk panel; the downloaded PDF shares the same page renderer and includes all collected answers plus a clearly labeled intake and preliminary-risk appendix; uncollected signing details remain blanks. |
| `src/lib/contracts/sla-intake/cities.ts`, `public/data/geonames-cities500.json` | City search, country labels and flags, plus the GeoNames populated-place index loaded on demand; attribution and license are in `public/data/geonames-attribution.txt`. |
| `src/app/api/v1/sla-intake/route.ts` | Rate-limited, 64 KiB validated risk and draft evaluation. Eligible local requests return draft sections and a shared-layout PDF with a data-driven intake and preliminary-risk appendix; the same risks appear in the expandable review. Advisor-required requests return `{ reviewRequired: true }` without draft sections or PDF. No auth, persistence, model call, or delivery. |
| `src/lib/contracts/sla-intake/` | Four-step intake order, fixed SLA rule pack, strict paragraph readers including mixed delivery-location wording, scope/guard checks, validated draft renderer, and a local PDF populated from collected answers and a clearly labeled intake/risk appendix, with matching risks also shown in the expandable review. The service-hours selection appears in the draft; support-hour, response, resolution, and uptime promises are omitted. |
| `src/lib/contracts/sla-intake/availability.ts` | Production release gates for unsigned risk review and built-in SLA generation. |
| `src/lib/contracts/` | Pure contract decisions, catalogue, PDF, and RTF. |
| `src/app/api/health/` | Liveness. No upstream calls. |
| `src/app/api/cron/` | Authenticated cron handler. Vercel Cron calls `GET /api/cron`. |
| `src/app/api/v1/` | Versioned API with rate and body limits. Next.js or the hosting provider handles HTTP compression. |
| `src/app/api/graphql/` | Read-only GraphQL status query. |
| `src/app/api/v1/email/` | Cron-authorized transactional email. |
| `src/app/api/v1/turnstile/siteverify/` | Server-side Turnstile siteverify. |
| `src/components/cloudflare/turnstile-widget.tsx` | Turnstile challenge mounted only while an email, direct SMS, or resend code request checks the browser. |
| `src/lib/config/` | Shared props, project slug, environment-name contract, and pure production readiness rules. No network. |
| `src/lib/supabase/` | Browser client, server client, service-role admin, session proxy. |
| `src/lib/upstash/` | Redis, rate limit, and QStash. |
| `src/lib/cloudflare/` | Turnstile verification and private R2 object storage. |
| `src/lib/billing/` | Sandbox provider adapters, payment matching, and prepaid terms. |
| `src/lib/cron/authorize.ts` | Cron authorization. |
| `src/lib/http/` | Client IP, request body caps, JSON responses, same-origin API gate with percent-encoded path classification, and standalone gzip/Brotli/deflate helpers. |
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
| `scripts/check-build-size.ts` | Loads Next.js env files and enforces 2 MiB total and 750 KiB per-file uncompressed client JavaScript budgets. |
| `scripts/final-check.sh` | Runs the Node tests, Vitest stress and load, the email refusal, and the Go tests. |
| `stryker.config.mjs` | StrykerJS mutation scope for store-migration and Sentry CLI helpers with their direct Node tests. |
| `tests/unit/`, `tests/edge/` | Node unit and edge tests (`node:test`). |
| `tests/e2e/` | Playwright tests for guest flows and independently addressable public routes against the loopback Next.js app with service credentials excluded. Artifacts go to the OS temporary directory, outside the dev server's watched tree. |
| `tests/load/`, `tests/stress/` | Vitest load and stress. Local helpers only. |
| `vitest.config.mjs` | Vitest config for load and stress. |
| `tests/go/` | Go unit and edge tests. |
| `services/go/` | gRPC status service and a gzip/brotli/zlib CLI. Not a Vercel route. |
| `src/proxy.ts` | Next.js 16 request proxy. Normalizes path separators and case, applies the same-origin gate to internal API routes using the most restrictive percent-encoded path classification, defaults unmatched API paths to internal, compares scheme and host in the origin fallback, then refreshes the Supabase session. Route handlers still enforce authentication. |
| `src/instrumentation.ts` | Loads Sentry on the Node.js and edge runtimes. |
| `src/instrumentation-client.ts` | Browser Sentry init. |
| `src/sentry.server.config.ts` | Node.js Sentry options. |
| `src/sentry.edge.config.ts` | Edge Sentry options. |
| `supabase/` | Local Supabase CLI project. Migrations are empty. |
| `vercel.json` | Vercel Cron schedule for `/api/cron` (`0 0 * * *`). |
| `next.config.ts` | Next.js and Sentry config, including a disabled floating dev indicator so it does not cover app controls or public navigation. |

## Services

- The signed-in Templates page searches, filters categories, and sorts the active catalogue with owner uploads. Done adds search and sorting to owner-scoped saved contracts. Reviews adds search, pending/reviewed filters, sorting, and an Overview → Edit agreement → Note & publish workflow while keeping review decisions on the existing API.
- Supabase refreshes the auth session. The service role client is server-only. Shared config props decide whether each client can be constructed. Load tests time that decision in milliseconds and do not open a connection.
- Upstash Redis rate-limits versioned routes at 60 requests a minute. The key prefix is the project slug plus `:ratelimit`. Request bodies are capped at 64 KiB. GraphQL queries are capped at 8192 characters.
- Route Handlers pass plain JSON to Next.js. The HTTP server or hosting provider can negotiate compression with the client. `POST /api/v1/contracts/file` returns PDF or RTF bytes, or JSON for an error.
- MongoDB connects from server code when `MONGODB_URI` and `MONGODB_DB` are set. `MONGODB_DB` is the database name, never a connection URI. Use a replica set or sharded deployment for signed-in saves and sandbox billing. Collections include `productReleases` and `productSettings` for immutable product content and its active pointer, `staffAccess` for administrator and lawyer reviewer emails, plus `profiles`, `contracts`, `plans`, `promos`, `templates`, `billingCheckouts`, `billingSubscriptions`, `billingPaymentStates`, and `accountDeletions`. Validators and indexes run on first repository use. The seed CLI is non-destructive by default; never reset or drop business data to seed a release.
- Saved contract downloads require the owner's session. Original PDFs use the private R2 archive when available. Legacy files and other versions export stored wording. PDF supports Windows-1252 text and represents the rupee sign as `Rs.`. RTF preserves text that the PDF font cannot display. A draft with that text can still be saved without a PDF archive.
- Contract preview uses the same page layout and line wrapping as PDF export. Readable text is available for all supported document text. The generator moves keyboard focus to the active step heading, including when preview becomes the form. Done shows the saved original and any published advisor version. Same-owner list refreshes keep the current view mounted; account changes reload owner-scoped data before showing it.
- The generator validates party names and custom titles inline, shows accessible progress while the save, risk analysis, and PDF layout run, and returns to the retained draft after a failed save. The final preview is built from the server-returned saved contract and keeps PDF/Word download choices beside the download button. Preview and export share the reference layout; plain-language mode switches to semantic text.
- Logged-out visitors see the SLA landing with its embedded sign-in and can explore the product demo, pricing, FAQs, and policies. Signed-in users have a responsive account dock with a user avatar and plan and appearance menu; Usage and Plans are available inside the responsive Settings modal, which keeps profile edits, billing, receipts, subscriptions, logout, and deletion connected to live account flows. The SLA risk review is guest-accessible; generating from an uploaded template, saving templates, and downloading generated files require sign-in. Uploaded-template generation requires a complete active profile and available plan quota; generated contracts are saved to the signed-in owner's library.
- The template builder accepts UTF-8 text and Markdown files, file drop, or pasted text. Highlight a phrase in the wording step to make it a typed generator question. Preview substitutions before saving. Uploaded templates belong to the signed-in owner; guest templates are not saved.
- Admins manage users and catalogue data. They can set account status, grant a configured plan to an existing user without recording revenue, or request deletion for another account. Plan changes are blocked while billing is active; deletion requires recent login, explicit confirmation, and no active subscription or open checkout. The Admin dashboard has separate Reviews and Access destinations. Lawyer reviewers get a Reviews destination in their workspace, while admins see Reviews only in the Admin dashboard. Reviewer APIs enforce database roles server-side. Reviewers can access only contracts whose owners requested review. Lawyers can replace selected wording from the editor context menu and use the formatting toolbar. Owners send eligible requests from Done and see status or published versions there, without access to the staff queue. Admin > Access stores multiple admin and lawyer email addresses in MongoDB. Existing `ADMIN_EMAILS` and `LAWYER_EMAILS` values are imported only once when the staff record is first created; MongoDB is the source of truth afterward. Owners can view the original and any published advisor version in Done, request a review when eligible, and download each saved version.
- Account deletion requires a login within the previous ten minutes and explicit confirmation. It blocks the account immediately and queues removal of the Supabase identity, MongoDB records, and archived R2 PDFs. The authorized cron resumes cleanup if a provider is unavailable.
- GraphQL answers `{ service { name version } }` and has no mutations. `name` is the project slug. `version` stays `v1`.
- gRPC status lives in `services/go`. `GetStatus` uses the same `PROJECT_SLUG`. It does not listen inside the Next.js app.
- Microsoft OAuth requests the `email` scope Supabase needs for Azure sign-in; every social provider returns through the same callback. OAuth opens in a new tab directly from the provider click while the sign-in page shows its loading state; when the callback returns, the original page checks the profile and continues onboarding or closes sign-in. Failures close the tab and return an error on the current page. The logged-out hero fans four clauses from the SLA template; hovering or clicking a card brings that clause forward and pauses the rotation. Its boot status is a compact text skeleton rather than a section-sized placeholder, and login and signup use account-focused headings without repeating the SLA title. The sign-in dialog passes its fresh Turnstile token to Supabase, which validates it before sending email or direct SMS codes. The widget stays unmounted until a code request, and one loading view with compact text skeletons remains through the browser check and OTP request before showing code entry. While sign-in requests are in flight, the current step is replaced by that loading state. The country picker closes after selection, focuses the mobile field, and marks the selected code with a short underline. Returning users skip onboarding after the profile read succeeds; a failed profile read stays on the verified code step with a retry. Supabase Auth accepts one native CAPTCHA provider at a time; using hCaptcha instead requires switching the Supabase secret and frontend widget together. It cannot natively require both hCaptcha and Turnstile tokens on one Auth request. Both the Supabase Confirm sign up and Magic link or OTP templates must contain `{{ .Token }}` and omit `{{ .ConfirmationURL }}` so signup and sign-in send a code. The canonical signup template is `supabase/templates/confirm-sign-up.html`. Resend sends app transactional email. R2 stores a generated PDF in the configured private bucket.
- On the logged-out signup page, choosing a mobile number swaps the email field in place and keeps the provider choices in the same pane. The country menu uses the landing's light paper surface and fused country-code/number control. The section menu closes when returning to signup, keeps section links inactive over the login hero, and uses a short centered yellow underline. Contracts, pricing, FAQ, and footer sections use individual text and card skeletons and reveal near the viewport; `content-visibility` lets the browser defer offscreen rendering while keeping server-rendered content available.
- Resend sends one recipient through the configured published `RESEND_TEMPLATE_ID`. `/api/v1/email` accepts a subject, eyebrow, title, and plain-text message, then escapes content variables and fixes sender/app links from server configuration. It requires the same authorization as cron. The daily cron does not send mail.
- Sentry reports errors and the cron monitor. The monitor slug is the project slug plus `-cron`. A rename creates a new monitor. Source maps upload only when `SENTRY_AUTH_TOKEN` is set.
- Vercel hosts the app. cron-job.org can call `/api/cron` with `CRON_SECRET`.
- For QStash delivery, set both signing keys and the application's canonical origin in `NEXT_PUBLIC_SITE_URL`. Publish to the exact `/api/cron` or `/api/v1/email` URL on that origin.

## Setup

The app and its development tools require Node.js 22.18+, 24.11+, or 26+. Use Node.js 22.20+ on the Node 22 line if you also run the skills CLI.

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

Fill values only in `.env.local`. Leave `.env.example` empty. `pnpm-workspace.yaml` selects pnpm’s hoisted, symlink-free layout so Turbopack resolves dependencies inside the project root even when the machine-wide virtual store is enabled.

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

The reviewed Resend source is `resend/templates/transactional-message.html` with its plain-text alternative in `resend/templates/transactional-message.txt`; set the hosted subject to `{{{SUBJECT}}}`. Supabase code-email sources are `supabase/templates/confirm-sign-up.html` and `supabase/templates/magic-link-or-otp.html`. Builds do not publish these templates; sync the source files to Resend and Supabase Auth before release.

`requirements.txt` lists no Python packages. Application dependencies belong in `package.json`.

## Commands

```bash
pnpm test
pnpm test:load
pnpm test:stress
pnpm test:perf
pnpm check
pnpm dev
pnpm build
pnpm typecheck
pnpm exec playwright install --only-shell chromium
pnpm test:e2e
pnpm test:visual
pnpm infra:check
pnpm infra:check:live
```

`pnpm test` runs the Node unit and edge files under `tests/` with `node:test`, then Vitest stress and load. `pnpm test:mutation` runs StrykerJS against migration/configuration and Sentry CLI helpers with their dedicated Node tests; it runs the configured helpers in isolated sandboxes, excludes generated Next build output, and leaves working files untouched. `pnpm test:perf` runs Vitest only. `pnpm test:e2e` runs the guest suite, protected owner/advisor/admin scenarios, and local HTML prototype scenarios. `pnpm test:visual` checks protected views with local API fixtures at desktop and phone sizes, including Settings modal geometry, account edits, navigation, plan carousel, and close behavior. Both Playwright servers use separate ignored Next output directories; each clears only its own derived output before starting to avoid stale development cache state. Setting NEXT_DIST_DIR to a relative prefix relocates both while keeping them separate, with trailing slashes removed. The servers add the repository node_modules to NODE_PATH so generated files can resolve packages from the workspace. Traces and reports stay in the OS temporary directory; this keeps CI's build-then-browser-test sequence isolated. `pnpm check` runs `pnpm test`, confirms `scripts/send-email.ts` exits before the network when flags and env names are missing, and runs the Go tests. It does not run Vitest a second time.

`pnpm infra:check` loads `.env.local`, reports missing variable names and generic format errors without showing values, and checks source-to-`.env.example` coverage plus MongoDB/R2 naming. `MONGODB_DB` is a database name, not a connection URI. `infra:names:sync` is dry-run only; `infra:names:sync:preflight` checks source and destination state without writes when names differ. If store names already match, `infra:names:sync:prepare-target` reports a no-op and makes no provider changes. Otherwise, stop writes before target preparation; that command creates the private-by-default R2 target after preflight. Review target privacy and source bucket-lock rules, configure required target rules, then replace the temporary account-level R2 token with `Object Read & Write` credentials scoped to source and target. `infra:names:sync:migrate` requires that preparation, stopped writes, `.env.local` as the effective source of migration settings, and explicit `--target-reviewed` confirmation. It rejects empty or unsupported MongoDB source inventories, unsupported collection types, sharded deployments, and non-empty targets. MongoDB migration writes use majority acknowledgment with a 10-minute write-concern timeout and 30-minute socket inactivity timeout; prepared-unique index state is restored with collMod, and deprecated BSON Undefined values fail closed. R2 requests have 10-second connection and 10-minute request/socket timeouts; copies use source ETags and destination no-overwrite checks. The migration retains source stores and leaves `.env.local` unchanged; review the copy, then update and verify local and deployment configuration before resuming writes. Before retrying, remove only verified partial target data and the empty R2 bucket only after confirming this run created it. The maintenance confirmation records operator action; it does not pause writes. `infra:check:live` contacts configured providers, including OAuth and payment endpoints, and is intentionally excluded from credential-free local validation. Builds never provision infrastructure.

Supabase still owns OAuth, email OTP, and phone OTP. Configure provider credentials, SMTP, SMS, redirect URLs, and Turnstile CAPTCHA in Supabase Auth. The app's Resend path covers product transactional email. Builds never mutate hosted Supabase settings; Auth templates and provider settings must be configured on the hosted project.

Go 1.27.4 tests the library and the test module from the repository root:

```bash
go test ./services/go/... ./tests/go/...
```

Send one transactional message only when a real send is intended and `RESEND_FROM`, `RESEND_API_KEY`, `RESEND_TEMPLATE_ID`, and a canonical `NEXT_PUBLIC_SITE_URL` are set. The script prints missing names and does not print secret values:

```bash
pnpm exec tsx scripts/send-email.ts --to person@example.com --subject Status --eyebrow "Account update" --title "A secure account update" --message "Review your account activity."
```

CI runs `npm ci`, `npm test`, `bash scripts/final-check.sh email`, `npm run build`, the Playwright suite, and `bash scripts/final-check.sh go`. `pnpm typecheck` can use the route types generated by `next build` or `next dev`.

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
pnpm dlx skills@1.8.1 update -p -y
```

## Checks

GitHub Actions runs `.github/workflows/ci.yml` on push and pull request. It checks file placement and environment examples, runs Node and Go tests, checks the email refusal, builds the Next.js app, and exercises the credential-free browser and HTTP flows.

Deploy is not automated. Link a Vercel project before adding a deploy job.

## Docs

- `AGENTS.md` — agent map. Update it in the same change that alters behavior, routes, limits, commands, tests, or environment.
- `CONTRIBUTING.md` — how to change the repo
- `SECURITY.md` — secrets and reporting
