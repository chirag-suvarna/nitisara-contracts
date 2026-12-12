# Nitisara Security Review Supplement

This is repository-maintained guidance for OWASP `code-review-security`; it is not upstream OWASP content. Read it together with `SKILL.md`, `plays/code-review-security.md`, and `templates/finding.md` before a Nitisara trust-boundary review.

## Scope and evidence rules

- Review only the local source, tests, and documentation authorized for this task. Do not read `.env*`, private staging files, credentials, tokens, or deployment configuration. Do not contact providers, staging, or Production.
- Trace each potential issue from its input or trust boundary through validation, authorization, state transition, storage/provider abstraction, and response. Check both allow and deny paths and the tests that exercise them.
- Report a vulnerability only when the attack path is demonstrated and confidence is HIGH. Include exact file and line, prerequisites, reproducible evidence or a precise local verification procedure, impact, remediation, and a regression test where practical.
- Keep MEDIUM/LOW leads and unverified design questions in a separate investigation backlog. Do not count them as vulnerabilities or release findings. Record positive controls separately.
- Prefer local tests and bundled reference data. Do not call OpenCRE or install/run optional scanners without separate authorization. Never send Nitisara source, user data, secrets, or tokens to an external service.
- Do not infer deployed behavior from code, local tests, a provider configuration name, or historical qualification. Label local, mocked, and hosted evidence separately. Do not claim staging or Production readiness from this review.

## Nitisara-specific review checks

### MongoDB transaction and recovery behavior

Trace contract creation through the route, store, operation ledger, schema, and migration. Verify the contract and COMMITTED marker share the intended transaction; distinguish unknown commit results from a committed transaction with a lost HTTP response; preserve objects after uncertain database outcomes; and check retry/recovery behavior against the actual implementation. Do not assume a transaction can atomically include R2.

### Idempotency and quota

Verify owner-scoped idempotency keys, canonical validated request digests, changed-digest rejection, duplicate replay behavior, and concurrent quota reservation. Check that request identity cannot be changed by normalization or owner/account switching, and that no owner predicate is supplied only by a cursor or client field.

### Recovery leases and concurrency

Inspect compare-and-set filters, allowed state transitions, lease ownership and expiration, fencing against stale workers, retry limits, interruption after claim, and repeated recovery. Confirm the maximum attempt count from source; do not infer it from documentation. Look for two-worker races and uncertain outcomes that must remain for review.

### R2 storage and reconciliation

Trace authenticated owner and contract identity to derived object keys, upload/download/delete calls, signed URL scope and lifetime, compensation after definite failure, and preservation after unknown outcomes. Do not list or delete real objects. Distinguish a confirmed failed upload from an acknowledgement-loss case; verify any cleanup is owner-scoped and authorized.

### Upstash Redis and cache boundaries

Check limiter namespace, request subject, timeouts, outage behavior, and fail-closed production behavior. Review cache keys, TTLs, bounds, invalidation, cross-instance behavior, and whether session, ownership, authorization, account deletion, or billing data could enter shared cache entries.

### PDF worker and untrusted documents

Trace source text/template input to parsing and PDF rendering. Check body/file limits, CPU/memory/queue bounds, cancellation, worker termination, malformed text, error reporting, and whether untrusted template content can reach HTML, filesystem, shell, or network operations. Do not run adversarial payloads against hosted systems.

### QStash, cron, and webhooks

Verify signature checks before state changes, exact route/method binding, timestamp/replay behavior where supported, constant-time secret comparison, durable event identity, idempotent transitions, and deny behavior on verification/configuration failure. Do not invoke live cron routes or deliver real webhooks.

### Tenant isolation and publication boundaries

Trace session claims to every contract, template, payment, review, admin, and file query. Check cross-owner IDs, pagination/detail lookups, advisor/admin roles, stale revisions, deleted/suspended accounts, public catalogue versus private uploads, and attempts to publish owner-specific or unreviewed content.

### Deletion, retention, backup, and restoration

Compare account deletion, tombstone and retry behavior with actual stored collections, object ownership and retention rules. Check operation-ledger TTLs, nonterminal reconciliation records, legal holds, backup access and restore procedures as documented. Local source review cannot establish that a hosted backup exists or that a restore succeeded.

### SSRF, outbound requests, and secret exposure

Trace request-controlled URLs and outbound fetches, webhook destinations, redirect handling, DNS/host allowlists, and server-side network clients. Check logs, errors, Sentry attributes, email content, and audit metadata for tokens, contact data, contract text, or secret-bearing headers. Never inspect private environment files; report only code paths or variable names already present in public source/docs.

### Privacy and audit integrity

Check data minimization, purpose, access controls, retention and deletion behavior for analytics, logs, audit events, and recovery records. Do not treat profiles.contractWriteId as an audit log. Do not implement browser persistence, audit events, tracking, retention changes, or legal workflow changes as part of the review without separate approval.

## Report format

Use the upstream finding template, with Nitisara's high-confidence threshold. Each confirmed finding must have a concrete attack path and evidence. List lower-confidence leads under `Investigation backlog — unconfirmed`, never in severity counts. State explicitly which areas were reviewed, which were not, all commands actually run, and any reliance on historical local evidence. A review completion does not close staging or Production release gates.
