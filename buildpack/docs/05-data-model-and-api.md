# 05 · Data model and API

The API contract is `api/openapi.yaml` (OpenAPI 3.1, validated by lint L7). This document gives the database model behind it.

## 1. Entity relationship diagram

```mermaid
erDiagram
  CLIENT ||--o{ SESSION : starts
  SESSION ||--o{ MESSAGE : has
  SESSION ||--o{ SLOT_VALUE : settles
  SESSION ||--o| RESULT : produces
  RESULT ||--o{ RESULT_RISK : lists
  RESULT ||--|| FILE : "free draft"
  CLIENT ||--o{ ORDER : places
  ORDER ||--o{ PAYMENT : "Cashfree attempts"
  ORDER ||--o{ REFUND : may_have
  ORDER ||--o| CREDIT : creates
  CREDIT ||--o{ CREDIT_APPLICATION : "used by"
  ORDER ||--o{ CREDIT_APPLICATION : uses
  ORDER ||--o| ENTITLEMENT : grants
  RESULT ||--o{ ENTITLEMENT : unlocks
  ORDER ||--o| MATTER : opens
  MATTER ||--o{ MATTER_EVENT : history
  MATTER ||--o{ FILE : deliveries
  STAFF ||--o{ MATTER : assigned
  CLIENT ||--o{ CONSENT : gives
  RESULT ||--|| AUDIT_RECORD : "pinned by"
```

## 2. Tables

Types are Postgres. Every table has `id uuid primary key default gen_random_uuid()` and `created_at timestamptz not null default now()` unless stated.

**client**: `email citext unique not null`, `phone text null` (collected at first checkout; Cashfree requires it), `display_name text`, `deleted_at timestamptz null`.

**consent**: `client_id`, `notice_version text not null`, `purposes text[] not null` (draft_and_risks, payments, marketing), `accepted_at timestamptz`, `withdrawn_at timestamptz null`, `ip inet`, `user_agent text`.

**session**: `client_id`, `role text check (role in ('provider','customer'))`, `user_name text`, `other_name text`, `state text` (docs/04 §6), `answers jsonb not null default '{}'` (intake answers so far, schema intake_answers), `conduct_answers jsonb not null default '{}'`, `prompt_versions jsonb`, `utm jsonb`, `last_activity_at timestamptz`.

**message**: `session_id`, `from text check (from in ('user','assistant'))`, `text text`, `question_id text null`, `llm_call_id text null`.

**slot_value**: `session_id`, `slot text`, `value jsonb`, `source text check (source in ('free_text','chips','typed','default'))`, `confidence numeric null`, `superseded_by uuid null`. Unique active row per (session_id, slot).

**result**: `session_id unique`, `pack_version text`, `pack_sha256 text`, `engine_version text` (git commit), `input_hash text` (sha256 of canonical JSON of answers and conduct answers), `facts jsonb`, `values jsonb`, `free_three text[]`, `routed_to_review boolean`, `draft_file_id uuid`. Immutable after insert (enforce with a trigger that rejects UPDATE).

**result_risk**: `result_id`, `risk_id text`, `rank int`, `group text`, `tier text null`, `severity text`, `slot text null`, `slot_state text`, `ranking_rupees numeric`, `title text`, `text text`. Primary key (result_id, risk_id). Immutable.

**file**: `kind text` (free_draft, delivered_contract, revision, other_side_paper, upload), `storage_key text`, `sha256 text`, `bytes int`, `mime text`, `uploaded_by uuid null`.

**order**: `id text primary key` (NS-YYYYMMDD-xxxxx; also the Cashfree order_id), `client_id`, `result_id`, `product text check (product in ('RISK_LIST','CONSULTATION','REVIEWED_CONTRACT'))`, `list_price int`, `credit_applied int`, `amount_payable int`, `status text` (see docs/06), `cf_order_id text null`, `payment_session_id text null`, `idempotency_key text unique`, `expires_at timestamptz`, `paid_at timestamptz null`.

**payment**: `order_id`, `cf_payment_id text unique not null`, `status text`, `amount int`, `method text`, `raw jsonb`, `received_at timestamptz`.

**refund**: `order_id`, `refund_id text unique not null` (ours; sent to Cashfree), `amount int`, `status text`, `reason text`, `requested_by uuid`, `raw jsonb`.

**credit**: `client_id`, `source_order_id text`, `amount_original int`, `amount_remaining int`, `expires_at timestamptz`, `status text check (status in ('LIVE','PARTLY_USED','USED','EXPIRED','REVOKED'))`.

**credit_application**: `credit_id`, `order_id`, `amount int`, `state text check (state in ('RESERVED','CONSUMED','RELEASED'))`. A reservation is released if the order fails or expires.

**entitlement**: `client_id`, `result_id`, `product text`, `order_id`, `revoked_at timestamptz null`.

**matter**: `order_id unique`, `result_id`, `product text`, `status text` (docs/07), `assignee uuid null`, `due_at timestamptz`, `revisions_used int default 0`, `scheduled_at timestamptz null`, `conflict_checked_at timestamptz null`.

**matter_event**: `matter_id`, `from_status text`, `to_status text`, `actor uuid`, `note text`, `file_id uuid null`.

**staff**: `email citext unique`, `name text`, `role text check (role in ('advocate','admin'))`, `enrolment_no text null`, `active boolean`.

**audit_record**: see docs/08.

**event**: analytics events (docs/11): `name text`, `session_id uuid null`, `client_id uuid null`, `props jsonb`, `occurred_at timestamptz`.

## 3. API summary

| Method and path | Purpose | Auth |
|---|---|---|
| POST /v1/sessions | Four answers and consent; starts the chat | none |
| POST /v1/sessions/{id}/messages | Free-text message | session |
| POST /v1/sessions/{id}/answers | One-tap answer | session |
| POST /v1/sessions/{id}/scope-confirmation | Accept or edit Part A | session |
| POST /v1/sessions/{id}/complete | Run engine, create result | session |
| GET /v1/results/{id} | Free screen | session or magic link |
| GET /v1/results/{id}/risks | Full list (needs RISK_LIST entitlement) | session or magic link |
| GET /v1/results/{id}/draft | .docx | session or magic link |
| POST /v1/quotes | Price after credit | session |
| POST /v1/orders | Create order and Cashfree order | session |
| GET /v1/orders/{id} | Poll status | session |
| POST /v1/webhooks/cashfree | Payment and refund webhooks | signature |
| GET /v1/credits | Client's credits | session or magic link |
| GET /v1/matters/{id} | Client matter view | session or magic link |
| POST /v1/matters/{id}/revision-requests | Revision request | session or magic link |
| GET /v1/console/matters | Queue | staff |
| GET /v1/console/matters/{id} | Case file | staff |
| POST /v1/console/matters/{id}/transitions | State change | staff |
| POST /v1/console/refunds | Refund | staff (admin) |
| GET /v1/rulepack | Active pack version | none |

**Return visits:** the email with the draft contains a magic link (single-use token, 15 minutes, exchanged for a 30-day session cookie). There are no passwords for clients.

**Errors:** every 4xx has `{code, message}`. Codes: invalid_input, wrong_state, not_found, not_unlocked, rate_limited, signature_invalid, already_paid.

**Rate limits (ASSUMPTION):** 20 chat messages per minute per session; 5 sessions per hour per IP; 10 orders per hour per client.
