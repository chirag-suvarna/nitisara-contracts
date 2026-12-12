# Contract creation and recovery

## Creation lifecycle

`POST /api/v1/contracts` is same-origin gated, rate limited, body capped, and session authenticated before request data is used. The route validates the contract input and built-in SLA release gate, reads the signed-in owner's viewer and billing catalogue, checks generation eligibility, loads uploaded templates with the owner ID, validates clause answers, and assembles the document.

Before the operation ledger, the route generated a random contract ID, optionally rendered and uploaded its PDF to R2, and then entered `insertContract`. The MongoDB transaction serialized quota checks by updating the owner's profile, counted that owner's existing contracts, rechecked profile/account/quota gates, and inserted the contract. The Node driver's `withTransaction` callback API handles transient transaction retries and retries commit for unknown commit results. A returned store error could still leave the commit outcome unknown; the old route retained the R2 object in that case, which avoided deleting a PDF for a possibly committed contract but left no durable recovery record. There is no separate contract-generation audit event; `profiles.contractWriteId` is the existing quota-write serialization field, not an audit log.

## Durable operation ledger

Schema v3 adds `contractOperations`. Each record stores the random contract/operation ID, authenticated owner ID, SHA-256 of the owner-scoped idempotency key, normalized request digest, state, timestamps, attempt count, lease, retry metadata, and the derived R2 key when one may exist. It never stores the request body or contract contents. The unique `{ userId, keyHash }` index prevents duplicate operations for the same owner and key. Terminal success/failure rows expire after 180 days; unresolved reconciliation rows do not expire. The caller must use a new idempotency key after that retention window.

The browser keeps the key in component memory for a given serialized draft and reuses it when the HTTP result is lost or retryable. The server rejects reuse of a key for a different request digest with `409 idempotency_conflict`. A concurrent request with the same key receives `409 operation_in_progress` and a bounded `Retry-After`. Replaying a committed key returns the contract through the owner-scoped read before quota is checked again.

| State | Meaning and allowed next steps |
| --- | --- |
| `CREATED` | Durable row claimed; proceed to PDF work or directly to Mongo commit when no archive is configured. |
| `PDF_GENERATING` | PDF worker is rendering in memory; a retry re-renders the same validated request. |
| `PDF_READY` | Bytes exist only in the current request; retry re-renders if that process ended. |
| `OBJECT_UPLOAD_PENDING` | Derived object key is recorded before R2 PUT. A retry may PUT the same owner/operation key again. |
| `OBJECT_UPLOADED` | R2 PUT acknowledged; proceed to Mongo commit. |
| `DB_COMMIT_PENDING` | Contract insert and operation commit marker are pending in one Mongo transaction. |
| `COMMITTED` | Contract and operation marker committed atomically. This is terminal. |
| `FAILED` | The transaction definitively rejected or a pre-upload process ended. The same key can retry within the retry/retention policy. |
| `RECONCILIATION_REQUIRED` | A PDF or transaction outcome may be uncertain, retry budget was exhausted, or existing cleanup was not confirmed. This is terminal until an authorized operator resolves it. |

Every transition is compare-and-set against owner, operation ID, previous state, and lease ID. A five-minute lease fences concurrent requests and recovery claims. Retry backoff is exponential with jitter, capped at 15 minutes, with at most eight claims; a lost claim compare-and-set re-evaluates a retryable `FAILED` row through the same attempt limit. Recovery terminalizes an already exhausted stale row without incrementing that count. Pre-upload work becomes `FAILED`, while work that may have uploaded becomes `RECONCILIATION_REQUIRED`. The automatic recovery batch is at most 25 records. The operation and contract rows are marked committed in the same majority-acknowledged snapshot transaction. The transaction first checks for the same owner/operation contract, so a replay does not count or insert it twice. An unknown transaction outcome is classified from MongoDB error labels, then the route performs an owner-scoped contract read. It returns success only if that contract is visible; otherwise it keeps the durable operation unresolved and never deletes the potentially committed PDF.

## Crash recovery and object boundary

The existing daily authenticated `/api/cron` calls a MongoDB-only recovery sweep. Its indexed query uses state and update time, has a 5-second query deadline, and claims at most 25 stale rows. It checks for a contract with both the stable operation ID and recorded owner. If found, it marks the operation committed. If the operation was before the recorded upload boundary and no contract exists, it marks the attempt failed and retryable. If an upload may have happened or commit outcome remains uncertain, it marks `RECONCILIATION_REQUIRED` and preserves the key.

The worker does not call R2, list objects, inspect object metadata, or delete objects. The existing request path still calls the existing `deleteContractObject` only after MongoDB returns a definitive transaction rejection; it clears the ledger's key only when that deletion reports success. An unconfirmed deletion moves the operation to `RECONCILIATION_REQUIRED`. No `CLEANUP_PENDING`/`CLEANED` workflow or object lifecycle reconciler is enabled; any future implementation still needs reviewed fencing/ownership semantics, retention approval, and isolated R2/Mongo recovery tests. Never resolve an uncertain transaction by deleting its PDF.

## Failure handling

| Boundary | Durable outcome | Retry/recovery behavior |
| --- | --- | --- |
| Auth, body, template, or legal gate | No operation row | Request is rejected before side effects. |
| Quota/profile rejection in Mongo transaction | `FAILED` after definitive abort | Existing uploaded PDF follows the existing deletion path; deletion failure remains for operator review. |
| PDF worker busy/unavailable | Active stage released with bounded backoff | Same operation ID and key retry; no R2 write has occurred. |
| R2 PUT failure/acknowledgment loss | `OBJECT_UPLOAD_PENDING` with key | Retry may PUT to the same derived key; stale recovery never deletes it. |
| Transient/unknown Mongo transaction result | `DB_COMMIT_PENDING` with classified low-cardinality error | Mongo driver applies its callback/commit retry rules; owner-scoped lookup confirms visible commit; absent evidence returns unavailable and preserves the object. |
| HTTP response lost after commit | `COMMITTED` with the contract row | Same-key request returns the stored owner-scoped contract without another quota write. |
| Process ends before upload | Stale recovery sets retryable `FAILED` | Same key can reclaim the operation. |
| Process ends after possible upload | Stale recovery sets `RECONCILIATION_REQUIRED` | Object is retained; authorized security-reviewed operator action is required. |

## Validation and operational status

The unit tests use deterministic in-memory Mongo-shaped fixtures for key hashing, concurrent claims, leases, backoff, state transitions, schema indexes, and stale recovery outcomes. They do not prove MongoDB transaction retries, MongoDB failover, R2 behavior, cross-instance deployment behavior, function timeouts, quota contention, object cleanup, or production performance. Those require the controlled staging plan and approved isolated data. No Production or provider call was made as part of this implementation. Production remains **NO-GO** and staging remains **BLOCKED**.

The preceding reliability task separately reported 11 scenarios passing against a disposable three-member MongoDB 8.0 replica set using the cached image and `--pull=never`; the 48-test contract-operation unit suite also passed. The reported scenario scope included committed writes with lost application responses, process/client interruption, application recovery, primary interruption, unknown commit results, duplicate requests, quota contention, and recovery-lease interruption/expiry. A dropped HTTP response after an actual commit and a driver-level `UnknownTransactionCommitResult` are distinct cases and must remain separately labeled. These are local-only results, not staging evidence. This handoff did not repeat those completed MongoDB scenarios; the repository does not contain a per-scenario transcript, so retain the preceding task's command/output record with release evidence before relying on individual failure-injection details.

The code now requires schema version 3. Before the application serves traffic on a target, an authorized operator must inspect and back up that target, then run `pnpm mongo:migrate` in the approved controlled window and verify schema v3 plus the three operation indexes. Request handlers fail closed on the old schema; this work did not run the migration against local staging or Production.

## Browser idempotency and auditability designs

**Design only.** No browser persistence, operation-status endpoint, audit collection, or audit event has been implemented. The current client keeps its idempotency key in component memory. A reload loses that key, while the server retains terminal operation markers for 180 days and keeps unresolved reconciliation records without expiry. There is no owner-scoped status lookup endpoint.

### Browser key persistence proposal

If implementation is approved, IndexedDB may store only an opaque idempotency key, a local fingerprint of the exact serialized request, a pseudonymous owner scope derived from the authenticated subject, timestamps, and a small local state. Do not persist contract content, contact data, access tokens, cookies, provider secrets, or response bodies. The server remains authoritative: its owner-scoped key and normalized request digest checks decide replay and conflict behavior.

- Partition every record by the authenticated subject; never use email, a browser role flag, or a token as the owner key. Keep the record inaccessible when signed out or when another subject is active.
- Use an IndexedDB transaction with one pending owner-scope/request-fingerprint reservation. Use `navigator.locks` only as an additional optimization; IndexedDB uniqueness is the cross-tab correctness boundary. The server's unique owner/key index remains the final concurrent-request boundary. Release the active reservation after the server confirms a terminal result so a deliberate later submission can receive a fresh random key; keep an uncertain reservation pending until its result is resolved.
- Retry a network-uncertain submission only with the same key and byte-equivalent serialized request. A changed request must never inherit that key; the server must continue to return `409 idempotency_conflict`.
- After reload, the UI can safely reuse the key only if the user recreates the same request and the local fingerprint matches. Since the body is not persisted, the browser cannot reconstruct the request automatically. If the outcome is uncertain and the user cannot recreate it, block a new key until an authorized owner-scoped operation-status contract exists or an operator resolves it; do not guess that the earlier request failed.
- Never recycle an idempotency key. Do not delete a pending or uncertain record on logout, account switch, or local expiry. A terminal record may be removed only under an approved retention policy after the server's 180-day terminal retention plus a safety margin; unresolved operations remain until explicit resolution. Server TTL deletion is asynchronous, so elapsed time alone does not make a key safe to reuse.
- A future status endpoint would need verified session ownership, a query constrained by both owner and key, minimal response fields, no contract contents, rate limits, and a defined retention contract. This document does not authorize or define a new route.

The owner-approved `code-review-security` source review is complete as recorded in [the security review report](../security/SECURITY_REVIEW.md). Implementation remains **BLOCKED** on privacy approval for browser persistence, owner pseudonyms, retention, and account-switch behavior; no browser persistence or owner-status endpoint is authorized by this design note.

### Durable generation-event proposal

`profiles.contractWriteId` serializes quota writes; it is not an audit log. A future event record should contain a random event ID, schema version, owner ID, operation ID, contract ID, event type, resulting operation state, UTC occurrence time, and a bounded reason code. It must exclude request/contract bodies, names, email addresses, filenames, tokens, and provider responses. The collection name, indexes, reader roles, and retention period remain subject to security, privacy, and storage-owner approval.

Create the committed event in the same MongoDB transaction as the contract and `COMMITTED` operation marker. Use one canonical event type for the logical commit whether it is first completed by the request or by recovery, and enforce uniqueness on operation ID plus event type so transaction retries and repeated recovery cannot duplicate it. A definitively aborted transaction writes no committed event. An unknown commit outcome is resolved from the durable operation and contract rows; retry/recovery must create the event exactly once. If atomic event persistence cannot be guaranteed, the contract transaction must not claim audit completion, and a separately reviewed outbox/recovery protocol is required. Account deletion, legal holds, access logging, retention expiry, and operator access must have explicit approved rules before implementation.

Audit-event implementation remains **BLOCKED** on the official security review and written retention/privacy approval.
