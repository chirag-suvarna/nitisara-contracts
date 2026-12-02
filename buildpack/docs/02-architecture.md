# 02 · Architecture

## 1. The one boundary that matters

| Done by deterministic code | Done by the LLM |
|---|---|
| Entity type from the name; derived facts | Running the deal chat: deciding what to ask next among unsettled slots, and phrasing the free-text questions |
| Every computed value and rupee figure | Extracting slot values from what the user types (structured output, validated against the schema) |
| Which risks fire (CEL triggers) | Rewriting the service description into Schedule Part A, which the user must confirm |
| Ranking and the free three | Detecting a conduct slot already answered in the user's own words |
| Every word of risk text, titles, limits, fixes | Nothing else |
| Which probes and conduct questions are asked, and their exact wording and chips | |
| The SLA text, conditionals and blanks | |
| Prices, credits, entitlements | |

**Guardrail G-1: the LLM never writes risk text.** Risk wording is rendered only by the engine from `rulepack/risks/*.yaml`. No LLM response is ever shown inside a risk card, and no prompt asks the LLM to describe, summarise or explain a risk. If the user asks a legal question in the chat, the assistant gives a fixed reply offering the consultation. Reason: every risk sentence must be true on the client's facts and backed by a statute or judgment; a model that writes freely cannot guarantee that.

**Guardrail G-2: LLM output is data, not instructions.** Extraction output is parsed against `schemas/intake_answers.schema.json`; anything that does not validate is dropped and the slot stays unsettled. The engine never reads the raw model text.

**Guardrail G-3: the user confirms what the LLM produced.** Every extracted value is played back in the chat ("I have: ₹75,000 a month, billed after the month, 30 days to pay. Right?") and the scope rewrite needs an explicit accept or edit.

## 2. Components

**ASSUMPTION (OI-01):** the stack below is a proposal. The chat leaves stack, hosting and model provider to Chirag. Nothing in the rule pack depends on it: any stack that passes the golden tests is acceptable.

| Component | Responsibility | Proposed technology (ASSUMPTION) |
|---|---|---|
| Web client | Pre-chat form, chat, free screen, checkout, client matter view | Next.js (TypeScript), server-rendered |
| API | Endpoints in `api/openapi.yaml`; session and state machines | Next.js route handlers or a Node service |
| Chat orchestrator | Chat state machine (docs/04), calls the LLM, merges slots | Part of the API |
| LLM gateway | One place for model calls, prompt versions, redaction, logging | Anthropic Claude API (ASSUMPTION) |
| Rules engine | derive, values, triggers, rank, render; pure functions, no I/O | TypeScript port of `tools/engine.py`, CEL via a CEL library |
| Rule pack | Versioned content loaded at boot; checksum verified | Files from `rulepack/`, bundled per release |
| Document generator | SLA .docx from `rulepack/sla/template.md`, watermark | docx generation library |
| Email | Draft and top risk; magic links; receipts | Transactional email provider |
| Payments | Orders, webhooks, refunds | Cashfree PG, API version 2025-01-01 |
| Ledger | Orders, credits, entitlements | Postgres, inside the API |
| Lawyer console | Queue, case file, transitions, uploads | Same web app, staff-only routes |
| Storage | Drafts, delivered contracts, other side's paper | S3-compatible bucket in an Indian region (ASSUMPTION) |
| Database | Everything in docs/05 | Postgres in an Indian region (ASSUMPTION) |
| Analytics | Events in docs/11 | Event table plus a product analytics tool |

```mermaid
flowchart LR
  U[Client browser] -->|HTTPS| API
  A[Advocate browser] -->|staff auth| API
  subgraph Backend
    API[API and state machines]
    ORCH[Chat orchestrator]
    ENG[Rules engine<br/>pure functions]
    PACK[(Rule pack<br/>versioned files)]
    DOC[Docx generator]
    LED[Ledger: orders, credits,<br/>entitlements]
    DB[(Postgres)]
    OBJ[(Object storage)]
  end
  API --> ORCH
  ORCH --> LLMG[LLM gateway] --> LLM[(Model provider)]
  API --> ENG
  ENG --> PACK
  API --> DOC --> OBJ
  API --> LED --> DB
  API --> DB
  API --> MAIL[Email provider]
  API <-->|orders, refunds| CF[Cashfree PG]
  CF -->|webhooks| API
```

## 3. Sequences

### 3.1 Intake to free screen

```mermaid
sequenceDiagram
  participant C as Client
  participant API
  participant O as Orchestrator
  participant L as LLM
  participant E as Engine
  participant D as Docx
  C->>API: POST /sessions (4 answers, consent)
  API-->>C: ChatTurn (CHAT_DEAL)
  loop until required deal slots settled
    C->>API: POST /messages (free text)
    API->>O: message
    O->>L: extraction prompt (names redacted)
    L-->>O: JSON slots + confidence
    O->>O: validate against schema, replace extracted-slot snapshot, play back
    O-->>C: ChatTurn (next question or confirmation)
  end
  loop probes whose ask_when is true
    O-->>C: one-tap question (fixed wording)
    C->>API: POST /answers
  end
  O->>E: derive + evaluate (no conduct answers yet)
  E-->>O: fired risks
  loop at most 3 conduct questions for fired risks
    O-->>C: conduct question
    C->>API: POST /answers
  end
  O->>L: scope rewrite prompt
  L-->>O: Schedule Part A text
  O-->>C: SCOPE_CONFIRM
  C->>API: POST /scope-confirmation
  C->>API: POST /complete
  API->>E: evaluate(answers, slot answers)
  E-->>API: facts, values, ranked, free three
  API->>D: render SLA
  D-->>API: docx file id
  API->>API: write immutable result + audit record
  API-->>C: FreeResult (top 3 text, rest locked)
  API->>C: email: draft + top risk
```

### 3.2 Payment to entitlement

```mermaid
sequenceDiagram
  participant C as Client
  participant API
  participant LED as Ledger
  participant CF as Cashfree
  C->>API: POST /quotes (product)
  API->>LED: live credits for email
  API-->>C: list, credit, payable
  C->>API: POST /orders (Idempotency-Key, phone)
  API->>LED: reserve credits, create order
  alt payable > 0
    API->>CF: POST /pg/orders
    CF-->>API: payment_session_id
    API-->>C: Order (PENDING, session id)
    C->>CF: checkout SDK
    CF->>API: webhook PAYMENT_SUCCESS (signed)
    API->>API: verify signature on raw body, dedupe cf_payment_id
    API->>CF: GET /pg/orders/{id} (confirm PAID)
  else payable == 0
    API->>LED: settle from credit only
  end
  API->>LED: consume credits, create entitlement, create new credit
  API->>API: create matter if CONSULTATION or REVIEWED_CONTRACT
  C->>API: GET /orders/{id}
  API-->>C: PAID
```

### 3.3 Lawyer review

```mermaid
sequenceDiagram
  participant API
  participant Adv as Advocate (console)
  participant C as Client
  API->>Adv: matter NEW in queue (due time set)
  Adv->>API: transition ACCEPTED (after conflict check)
  alt consultation
    Adv->>API: transition SCHEDULED (time)
    API->>C: email with call time
    Adv->>API: transition CLOSED (notes)
  else reviewed contract
    Adv->>API: IN_REVIEW, then DELIVERED (upload .docx)
    API->>C: email: delivered, 2 revisions available
    C->>API: POST /revision-requests
    API->>Adv: matter REVISION_REQUESTED
    Adv->>API: DELIVERED (revision n)
    Adv->>API: CLOSED
  end
```

## 4. Non-functional requirements

| ID | Requirement |
|---|---|
| N-01 | The engine is pure: same facts and pack version in, same output out. No clock, randomness or network inside it. |
| N-02 | Engine evaluation under 50 ms for one deal; free result under 10 s from /complete including the docx. |
| N-03 | LLM calls time out at 30 s; on failure the chat falls back to the fixed chips for the slot. The flow must be completable with no LLM at all, using chips and typed values. |
| N-04 | All personal data stored in India (ASSUMPTION, see docs/09). |
| N-05 | Webhooks are idempotent on cf_payment_id and refund_id. |
| N-06 | Every money amount is an integer number of rupees in storage; no floats in the ledger. Engine values are floats and are rounded only for display. |
| N-07 | Accessibility: WCAG 2.1 AA for the client flow; chips are buttons with labels; the chat works with a keyboard. |
| N-08 | Mobile first: traffic is expected to come mostly from Meta (Instagram) ads, so the flow is designed for a 360 px wide screen. |
