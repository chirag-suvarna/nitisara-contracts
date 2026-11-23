# Contributing

## Setup

1. Copy `.env.example` to `.env.local`.
2. Fill secrets only in `.env.local`.
3. Do not commit `.env.local`, `.env.production`, or any filled env file.

```bash
npm install
npm run dev
```

CI runs `npm test`, the email-script refusal, `npm run build`, the Playwright suite, and the Go tests. Run `npx playwright install --only-shell chromium` and `npm run test:e2e` to exercise the credential-free loopback app locally. The guest suite verifies that the avatar opens sign-in without a logged-out menu or a continue-as-guest action, plus direct catalogue-to-intake navigation, inline paragraph answers, public SEO routes, sitemap, and product deep links on desktop and phone. The command also includes protected-page scenarios with local API fixtures for owner, advisor, and administrator workflows, including the signed-in account menu and Settings layout; `npm run test:visual` runs that subset alone. Playwright uses separate ignored Next output directories for each server and writes artifacts to the OS temporary directory so the CI build output is not reused or modified.

Run `npm run infra:check` to inspect required environment names and formats without printing values. It also checks that environment names referenced by application and script source appear in `.env.example`. `MONGODB_DB` must be a database name, not a connection URI. `npm run infra:check:live` performs bounded read-only provider checks and can contact the configured hosted services. The app health check requires HTTP success, JSON content, and the exact `{ ok: true, service: expectedSlug }` response; a static HTML fallback fails. The command never provisions resources, sends messages, or creates payments. Production Vercel builds fail before compilation when required settings are missing, invalid, or absent from `.env.example`; local and Preview builds report readiness issues and continue. A build never mutates provider infrastructure.

App email uses the published Resend template named `Nitisara Transactional Message`. Configure its ID as `RESEND_TEMPLATE_ID`; its sender must match `RESEND_FROM`, and it must publish the `SUBJECT`, `EYEBROW`, `TITLE`, `MESSAGE`, `APP_NAME`, and `APP_URL` variables. The cron-authorized email route accepts plain text only and escapes it before template rendering. Supabase Auth templates remain separate because Supabase sends OTP and account-security email. Keep the hosted Confirm sign up template synchronized with `supabase/templates/confirm-sign-up.html`; both it and Magic link or OTP must use `{{ .Token }}` without `{{ .ConfirmationURL }}` for the app's code-entry flow.

The live Stripe readiness check also requires an enabled test-mode webhook endpoint at the app URL, pinned to `STRIPE_API_VERSION`, with all handled event subscriptions.

## Interface changes

Use the existing product components and feature CSS modules. Keep shared colors, typography, spacing, motion, radius, layer, and shadow values in `src/app/globals.css`; avoid adding one-off global rules when a component module owns the surface. The HTML reference remains the source for contract behavior, wording, templates, and exported pages. Public marketing copy, contract pages, and product demonstrations must derive from the active MongoDB release and documented workflows; local bundled defaults are only for development, build, and seeding. Reuse catalogue wording and risk rules rather than invented examples. Keep template IDs and category slugs allowlisted, and update the sitemap route inventory with new public routes. Official social profiles are optional in `src/lib/seo/social-links.ts`; only supported HTTPS profile hosts render in the footer. Follow the Hark-led visual direction recorded in `AGENTS.md` for app styling. For visual changes, run the guest and protected Playwright suites and check horizontal overflow at phone, tablet, and desktop widths. Preserve keyboard focus, touch targets, and reduced-motion behavior.

## Changes

- Read `AGENTS.md`, the matching skill under `.agents/skills/`, and the current code before you change behavior.
- Branch from the default branch.
- Change only what the task needs.
- In the same change, update `AGENTS.md` and any of `README.md`, `CONTRIBUTING.md`, and `SECURITY.md` that state the fact you changed. Do not add a date stamp.
- Keep server secrets off `NEXT_PUBLIC_*` names.
- Keep application email on the configured Resend template; never accept caller-provided HTML or a caller-selected sender.
- Keep new API routes under `src/app/api/`. Versioned routes go under `src/app/api/v1/`.
- Put shared integration props in `src/lib/config/`. `src/lib/config/slug.ts` is the app-name helper and is safe to import from a server component. Set the runtime name with `PROJECT_SLUG`; use `nitisara` for the Nitisara display name. Do not hard-code a second name. Leave the npm package name, the Go module path, the proto package, and `supabase/config.toml` `project_id` fixed. Put Supabase clients in `src/lib/supabase/`, Upstash in `src/lib/upstash/`, Cloudflare in `src/lib/cloudflare/`, MongoDB in `src/lib/mongo/`, and email in `src/lib/email/`. A client module imports `public-props.ts` only.
- Keep gRPC and the Go compression CLI in `services/go`. Do not expose gRPC as a Next.js route.
- Put Node unit tests in `tests/unit/` and Node edge tests in `tests/edge/`. Put Vitest load tests in `tests/load/` and stress tests in `tests/stress/`. Put Go tests in `tests/go/unit/` or `tests/go/edge/`. Do not add `*.test.ts` under `src/` or `*_test.go` beside the Go implementation.
- Node unit and edge tests use `node:test` through `tsx`, with an explicit file list. Add a new `node:test` file to the `test` script in `package.json`. SLA intake parsing, probes, scope verification, deterministic engine parity, and request validation are covered under `tests/unit/sla-*.test.ts`; the browser scenario in `tests/e2e/routes.spec.ts` covers the combined deal-details and eligibility stage, early advisor routing, and local PDF-plus-risk result. Do not add `tests/load` or `tests/stress` to that list. Vitest includes those trees from `vitest.config.mjs`, and `npm test` runs it after `tsx`. Go tests use `go test ./services/go/... ./tests/go/...` from the repository root.
- Cover the branch you changed with a unit or edge scenario under `tests/`. The Playwright suites use the loopback app with provider credentials excluded. `tests/visual/` exercises Done, review, generator, settings, and admin views at desktop and phone sizes with local API fixtures, including right-click selected-text replacement. The owner generator scenario covers owner-uploaded templates, inline party errors, progress, saved-record preview, risk expansion, anchored download options, and retry after a failed save. Built-in SLA PDFs are available only as unreviewed local previews; production generation stays release-gated until legal sign-off. The guest suite verifies the combined deal-details and category/eligibility/checks stage, advisor routing before draft terms, local PDF-plus-risk generation, sign-in gates, and discovery routes. Local SLA PDF contents are covered by `tests/unit/sla-draft-input.test.ts`. Microsoft OAuth option construction is tested in `tests/unit/auth-oauth.test.ts`; provider redirects use the shared callback. Guests can use the SLA risk intake; generating from uploaded templates, downloading, and saving templates require a signed-in owner. Owner-scoped lists reload on account changes and stay mounted during same-owner refreshes. Contract decisions live in `src/lib/contracts/` and stay free of `server-only`. Checkout needs explicit sandbox configuration and grants access only after provider confirmation. Recurring billing additionally requires provider webhooks and recurring plan configuration. Hosted payments are verified separately against dedicated sandbox services. Staff roles are persisted in MongoDB `staffAccess` and managed from Admin > Access. Existing `ADMIN_EMAILS` and `LAWYER_EMAILS` values are imported only once if the record does not exist; database roles are authoritative after initialization. Lawyer reviewers get the Reviews destination in their workspace, while admins see Reviews only in the Admin dashboard. Server routes enforce database roles. Owners submit eligible requests from Done and see status and published versions there; they cannot open the staff queue. Lawyer access remains limited to contracts with an owner request. Admin plan grants and account deletion must retain route-level billing, same-origin, recent-login, confirmation, and self-deletion guards.
- Account deletion is a state-changing trust boundary: require a recent supported Supabase login, same-origin request, explicit confirmation, and no active subscription or open checkout. Mark the identity blocked before deleting provider or database data so cron can safely retry incomplete erasure.
- Run `bash scripts/final-check.sh` before you finish. It runs the Node tests (including Vitest), the email refusal, and the Go tests. `bash scripts/final-check.sh perf` runs Vitest only. `all` does not run it again.
- The SLA browser flow starts on one combined screen: role, party names, and nine inline blanks share the paragraph step. Keep the progress count and mobile layout aligned with that four-step flow. Cover direct entry, the merged first screen, and the selected customer-type advisor route with its return-to-terms action in `tests/e2e/product.spec.ts` and `tests/e2e/routes.spec.ts`.
- Test signed QStash requests against the exact configured route URL. Exercise payment history, receipts, and uploaded templates with separate signed-in owners to verify data isolation.
- If you add or update an official skill, change `skills-lock.json` through the skills CLI:

```bash
npx skills@1.8.1 add <owner/repo> --skill <name> -a universal -y
```

Install official skills only. Current sources include `upstash/skills`, `getsentry/sentry-for-ai`, `vercel-labs/agent-skills`, `vercel/vercel`, and `coderabbitai/skills`.

- If you add a workflow, pin `uses:` to a commit SHA and run actionlint.
- Python packages do not belong in this repo unless a Python tool is introduced on purpose. `requirements.txt` stays comment-only until then. Node dependencies go in `package.json`.

## Pull requests

Before opening a pull request:

- Confirm `git status` does not list `.env.local` or another secret file.
- Confirm `.env.example` still has empty values.
- Run `npm run check` and `npm run build`.
- `npm run check` includes the Go tests. Go 1.27.4 must be on `PATH`.
- Confirm CI is green.
- Say what changed and how you checked it.

Do not open a public issue for a leaked secret or an auth bypass. Use `SECURITY.md`.

## Product content and seeding

The active public catalogue, plan pricing and features, promotions, and SLA risk rules are loaded from MongoDB. Their checked-in source is used for local development, offline builds, and the seed CLI; production fails closed instead of treating bundled data as live content. The `productReleases` records are immutable and selected by the single `productSettings/active-product-release` pointer. Run `npm run mongo:seed-content` to validate hashes and preview the canonical release; run `npx tsx scripts/seed-product-content.ts --inspect` to check the active pointer without writes. `--write` inserts the release and only creates a pointer when none exists. `--activate` explicitly compare-and-sets a reviewed release. The current pack is unsigned, so production risk review stays unavailable; drafting and delivery stay gated on the handover approvals.
