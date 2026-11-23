# Security

The app is a Next.js shell on Vercel. Secrets live in the environment. Do not print them from routes, logs, docs, or CI.

## Reporting

Report a secret leak, auth bypass, or workflow permission problem privately to the repository owner. Do not open a public issue, and do not paste live secret values into chat, commits, or logs.

## Secrets

`.env.local` is gitignored. `.env.example` is the only env file that may be committed, and its values stay empty.

These values are server-only:

- `SUPABASE_SERVICE_ROLE_KEY`
- `UPSTASH_REDIS_REST_TOKEN`
- `TURNSTILE_SECRET_KEY`
- `RESEND_API_KEY`
- `CLOUDFLARE_R2_ACCESS_KEY_ID`
- `CLOUDFLARE_R2_SECRET_ACCESS_KEY`
- `CRON_SECRET`
- `QSTASH_TOKEN`
- `QSTASH_CURRENT_SIGNING_KEY`
- `QSTASH_NEXT_SIGNING_KEY`
- `SENTRY_DSN`
- `SENTRY_AUTH_TOKEN`
- `MONGODB_URI`
- `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`
- `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`
- `PAYPAL_CLIENT_SECRET` and `PAYPAL_WEBHOOK_ID`
- `PAYPAL_MONTHLY_PLAN_ID` and `PAYPAL_ANNUAL_PLAN_ID` are provider identifiers, not credentials; keep their configuration server-side with the provider setup.

`NEXT_PUBLIC_*` values are visible in the browser. Do not put a server secret behind that prefix. The Supabase service role key stays in `src/lib/supabase/admin.ts` and must never reach the browser. Do not use `user_metadata` for authorization.

The public contract library, category and template pages, pricing, workflow, FAQ, sitemap, and robots routes expose the single built-in SLA catalogue and public plan terms. The product showcase uses that same catalogue and existing risk rules; it does not render owner data. Category slugs and template IDs resolve by exact match against known values; a valid root `template` query opens the guided SLA intake when its local release gate is available, while production shows the sign-off notice. Uploaded templates, saved contracts, and account data are not included. Optional footer links accept only HTTPS URLs on the configured platform host allowlist and open with `noopener noreferrer`; keep `PUBLIC_SOCIAL_LINKS` empty until exact official profiles are available. Canonical origins come from validated `NEXT_PUBLIC_SITE_URL` configuration, with `https://nitisara.in` as a fixed fallback; request input does not choose the host. JSON-LD strings are escaped before embedding. `robots.txt` disallows API and OAuth callback paths as crawler guidance, not as an access control.

Rotate a credential if it was copied into a chat, a log, a screenshot, or a shared disk. Replace it in the provider, then update `.env.local`. Providers: Supabase, Upstash, Cloudflare, Turnstile, and Sentry.

## Cron

`/api/cron` fails closed. A request is authorized only when one of these is true:

- `CRON_SECRET` is set and matches `Authorization: Bearer <CRON_SECRET>` or `x-cron-secret: <CRON_SECRET>`.
- Both `QSTASH_CURRENT_SIGNING_KEY` and `QSTASH_NEXT_SIGNING_KEY` are set, `NEXT_PUBLIC_SITE_URL` is the canonical origin, and the signature verifies the body and exact destination URL.

An unset `CRON_SECRET` does not allow an anonymous call. QStash verification reads at most 64 KiB and checks the signed subject against the fixed route. Each route requires its own signed destination.

`POST /api/v1/email` uses the same authorization. It is not a public relay. The daily cron does not send mail. `RESEND_FROM` is the sender address, not a secret. `PROJECT_SLUG` is the runtime app name, not a secret. An illegal slug fails closed as `503` `{ error: "unavailable" }` and the response does not echo the value. Cron checks the slug after authorization, so a missing secret is still `401`. Do not log the message or provider credentials, and do not return provider error details to the client. `npm run infra:check` and `npm run infra:check:live` print service names, readiness states, missing variable names, and generic format reasons; they do not print secret values or provider response bodies. The live health probe only passes when the configured origin returns HTTP success and JSON `{ ok: true, service: expectedSlug }`. They also check source environment references against `.env.example` without reading or displaying environment values.

The route accepts one recipient, a bounded subject, an eyebrow, a title, and plain-text message. It ignores caller-provided HTML, sender, and extra recipients. The server uses `RESEND_FROM`, `RESEND_TEMPLATE_ID`, the configured app origin, and the runtime app name; HTML-rendered variables are escaped before they reach the published Resend template. `RESEND_TEMPLATE_ID` is a non-secret identifier. Infrastructure checks only read the template and confirm its published state, configured sender, and required variable names; they do not send email.

The live Stripe readiness check compares the test-mode webhook URL, API version, and enabled events without printing endpoint data.

## Limits

Versioned API routes, GraphQL, email, and Turnstile siteverify allow 60 requests a minute for each client IP. The Redis prefix follows `PROJECT_SLUG`. An illegal slug is rejected before that bucket is touched. Bodies over 64 KiB are rejected. GraphQL query text over 8192 characters is rejected. `/api/health` and `/api/cron` are not rate limited. Production fails closed when Redis is not configured. That missing-Redis response is separate from an illegal slug.

`POST /api/v1/sla-intake` uses the same 60/minute product gate and 64 KiB streamed body cap. In local development it strictly validates party names, the nine paragraph answers, fixed quick-tap values, standard options, and explicit service-level terms. Eligible requests return an unreviewed PDF followed by deterministic risk text; customer types outside the free review are routed to an advisor before draft-only terms are requested. The build pack is unsigned, so production returns `503 sla_review_unavailable` until legal sign-off is recorded. The browser sends business names and deal terms to this same-origin route so the server can calculate the local review. It does not request contact details, persist the request, log the body, call a model, or call an external delivery provider. The local PDF is not saved; production returns an unavailable response until legal sign-off. Do not add storage, logging, model calls, or delivery without a separate privacy and security review.

## Tests

Unit, edge, load, stress, and browser tests live under `tests/`. They use fake tokens and `example.invalid`. Do not put live credentials in fixtures. Load and stress run in-process. Playwright starts a credential-free loopback server and tests guarded endpoints. `bash scripts/final-check.sh email` unsets the send environment names and calls the script without flags to verify refusal before the network.

Review a trust-boundary change with the local `security-review` skill. Fail closed on missing configuration, a bad signature, and an over-limit body. Do not log tokens, authorization headers, or message bodies.

## Automation

CI permissions stay at `contents: read`. Do not store provider tokens in the repository. When deploy is added, keep Vercel and Sentry tokens in the host's secret store. `SENTRY_AUTH_TOKEN` is build-time only. An empty token skips the source map upload.

Official skills run with the agent's permissions. The locked set is in `skills-lock.json`. Do not add skills from unofficial repositories.

## Contract product

Admin routes compare the email on the Supabase JWT with the administrator list in MongoDB `staffAccess`; if that database read fails, access is denied with `503`. The first read may import the legacy `ADMIN_EMAILS` and `LAWYER_EMAILS` values when no staff record exists; subsequent authorization reads use MongoDB only. The Admin > Access route is administrator-only, same-origin for writes, validates email lists, uses revision checks to avoid overwriting concurrent edits, prevents self-removal, and requires at least one administrator. Lawyer reviewer access is stored separately, uses the JWT email, and is limited to submitted review requests; it does not grant user or billing administration. Lawyer reviewers get the Reviews navigation in their workspace, while administrators see Reviews only inside the Admin dashboard. Both roles are derived from database-managed staff access, and server routes enforce the same role checks. Regular owners cannot access the queue through the UI or API; they can submit eligible requests and see their own review status and published version in Done. Owner contract and template queries include the authenticated user id. Saved file retrieval scopes the lookup to that owner before accessing R2. Advisor updates compare a stored revision. New contract requests cannot publish reviewed wording. Guests may preview but cannot generate contracts, save templates, or download generated files. Suspended, blocked, and unknown account states cannot generate. The built-in `service-level-agreement` is currently release-gated: after session and request validation, `POST /api/v1/contracts` returns `503 sla_draft_unavailable` before store configuration checks, MongoDB writes, or R2 operations. Generation from an owner-uploaded template remains owner-scoped. Profile writes allow only first name, last name, phone, and date of birth; clients cannot choose their own plan. The separate admin user route accepts only validated account status or plan updates. The admin overview marks the current row using the authenticated user ID. A plan grant applies only to an existing profile with no active paid term, subscription, or open checkout, is attributed to the admin, and creates no payment or revenue record.

One-time checkout, recurring subscription management, and manual confirmation require the owner's session and explicit sandbox configuration. Provider webhook handlers authenticate the raw body before looking up a checkout or subscription. The application rechecks the stored reference, amount, currency, and settlement at the provider. MongoDB transactions make receipt and recurring-charge handling idempotent. Return parameters and client-supplied amounts cannot grant access. Store sandbox orders and entitlements in an isolated database. Keep payment credentials, receipts, and hosted payment URLs out of logs.

Self-service account deletion requires a same-origin request, explicit `DELETE` confirmation, and a supported Supabase login within ten minutes. Admin deletion of another account uses the same guards and rejects deleting the current admin. Active subscriptions and open checkouts block either flow. The app writes an account-deletion tombstone and blocks the profile before deleting archived R2 files, the Supabase identity, and account-owned MongoDB records. The authorized cron resumes queued erasure after temporary provider failures. Preserve the tombstone after cleanup so previously issued JWTs cannot restore access to the deleted identity.

Payment history and receipt downloads use the authenticated owner and paid status for their lookups. The history response omits private provider references. Receipt attachments and history use private, uncached responses. Uploaded template deletion matches the session owner. Saved-contract generation resolves a stored template under that same owner before applying question answers. After a successful save, the generator renders the server-returned contract record and its persisted sections; client draft text is not treated as the saved document.

Email and phone OTP go through Supabase. The Confirm sign up and Magic link or OTP email templates must use `{{ .Token }}` without `{{ .ConfirmationURL }}` because the latter sends a link instead of a code. Keep the hosted Confirm sign up template synchronized with `supabase/templates/confirm-sign-up.html`. Phone OTP fails closed when no SMS provider is configured. The theme boot script is a constant. Do not put request data in it. Do not log a MongoDB URI, an object key, or a request body. A missing store is `store_unavailable` and is not sent to Sentry. A connect failure is reported as `store_unavailable`, not the driver error.

## Turnstile

Every initial and resent email or direct SMS OTP requires a fresh challenge token when configured. Missing widget configuration blocks passwordless code requests in production. Supabase validates auth tokens against Turnstile. Supabase Auth accepts one native CAPTCHA provider at a time; a second widget alone does not add protection to direct Auth API requests. The standalone siteverify route remains available for its separate server-side verification flow. Do not log tokens or expose provider error codes.

## Product content trust boundary

Production public product data is loaded from a digest-validated MongoDB release pointer. The release parser checks schema, IDs, field bounds, SLA rule expression syntax and budgets, and the active pointer's digest before any catalogue, pricing, promo, or SLA rule data is used. A missing or invalid release fails closed; bundled content is only the canonical local build/test/seed source. Product releases are immutable after insertion. Seed writes are insert-only by default, while activation requires an explicit compare-and-set. The risk endpoint additionally requires `status: signed_off` and a non-empty signer; the current handover remains unsigned. This gate does not approve the separate SLA draft or delivery workflow.
