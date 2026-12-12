# Background jobs and retries

## Current jobs

Vercel Cron invokes `GET /api/cron` daily at `0 0 * * *` UTC. `POST` is also accepted for manually triggered authorized calls. Authorization accepts `CRON_SECRET` through `x-cron-secret` or Bearer authorization, or a verified QStash signature for the exact canonical destination. If both configured methods fail, the route returns `401` before maintenance work.

The route runs bounded prepaid-order settlement review, account erasure, and contract-operation recovery concurrently. Prepaid orders use persistent review claims to prevent concurrent settlement attempts; provider state and MongoDB transactions remain authoritative. Account erasure examines at most four queued accounts per sweep and removes at most 20 archived PDFs per account per run. A tombstone blocks the identity before external and MongoDB deletion so later cron calls can resume.

Contract-operation recovery scans the indexed `contractOperations` state/update order, considers at most 25 stale rows per run, and claims each candidate with an atomic five-minute lease. It checks only MongoDB for a contract matching both operation ID and owner. A found contract completes the ledger row; a pre-upload interruption becomes retryable; a possible upload or uncertain commit becomes `RECONCILIATION_REQUIRED`. The sweep never calls R2 or deletes objects. This path requires schema v3 and has deterministic unit coverage only; no staging or provider transaction-failure qualification has been run.

Sentry records the daily cron monitor when configured. Failure returns `503 maintenance_unavailable`. The job does not send email. The QStash receiver supports signed inbound requests; `getQStash()` exists as a client helper but no publisher or queue scheduling path uses it.

## Webhook retry ledger

The billing webhook handler verifies the provider signature, extracts its provider event ID, and claims an atomic lease in `billingWebhookEvents`. It records event identity, first-received time, expiry, state, attempt count, lease, bounded error code, and completion time. It does not store payloads. The two-minute lease allows another delivery to claim work after a crashed handler; failed processing may retry; completed duplicate events return success. A TTL index expires records after 180 days. Provider redelivery is the retry source; there is no independent worker or dead-letter queue.

Settlement and reversal operations remain idempotent in MongoDB transactions and recheck provider state. The event ledger is deduplication/recovery metadata, not payment authority.

## Operational limits

The cron is daily, and no per-provider queue, lock spanning the full run, or dead-letter workflow exists. External payment requests use bounded fetch timeouts. Run duration, overlap, queue age, retry counts, and dead-letter metrics are not collected by application code. A future cadence or concurrency change should use observed backlog and must preserve per-order and contract-operation idempotency and bounded batches.
