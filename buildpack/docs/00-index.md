# NitiSara Legal AI: SLA app build documentation

Version 2.1 · Rule pack 2.1.0 (draft, unsigned)

## What the app does

A small Indian service business answers four questions, then describes its deal in a short chat. The app returns a free service level agreement and a risk screen: the three most serious ways the other side can legally hurt them on this deal, worked out from their own answers, with the rest of the list locked. Paid tiers unlock the full list (₹200), a consultation with an advocate (₹999) or a reviewed contract with two revisions (₹5,000), and what a client pays counts towards a higher tier for 30 days.

The legal content (risks, wording, triggers, values, the SLA template) is a versioned **rule pack**, rendered by deterministic code. The LLM runs the chat and extracts facts; it never writes risk text.

## How to read this pack

Start with 01 and 02, then 03 (the core). A developer building the engine needs 03, the rule pack and the fixtures; one building the chat needs 04; one building payments needs 05 and 06.

| File | Contents |
|---|---|
| [01-prd.md](01-prd.md) | Problem, users, tiers, scope, requirements, user stories with acceptance criteria |
| [02-architecture.md](02-architecture.md) | Code versus LLM boundary and guardrails, components, sequence diagrams, non-functional requirements |
| [03-rule-pack-spec.md](03-rule-pack-spec.md) | Facts, values, risk records, ranking, conduct slots, rendering, SLA template |
| [04-chat-spec.md](04-chat-spec.md) | Pre-chat questions, deal slots, probes P1 to P10, conduct questions, state machine, prompts |
| [05-data-model-and-api.md](05-data-model-and-api.md) | ERD, tables, API summary (full contract in `api/openapi.yaml`) |
| [06-payments-and-credit.md](06-payments-and-credit.md) | Cashfree flows, credit rules, order and credit state machines, edge cases |
| [07-lawyer-console.md](07-lawyer-console.md) | Queue, matter states, turnaround, case file, delivery |
| [08-audit-and-versioning.md](08-audit-and-versioning.md) | Audit record, pinning, replay, pack releases |
| [09-privacy-and-security.md](09-privacy-and-security.md) | DPDP notice and consent, data to the model provider, retention, threat model |
| [10-test-plan.md](10-test-plan.md) | Golden fixtures, unit, extraction evaluation, payments, end to end, lint |
| [11-analytics.md](11-analytics.md) | Funnel events |
| [12-decision-records.md](12-decision-records.md) | ADR-01 to ADR-16 |
| [13-open-issues.md](13-open-issues.md) | OI-01 to OI-20, with owners |
| [14-sources-and-provenance.md](14-sources-and-provenance.md) | What each part was built from, and how much was read |

## Machine-readable parts

```
api/openapi.yaml                 OpenAPI 3.1 contract
schemas/*.schema.json            JSON Schemas (intake answers, derived facts, risk, slots, SLA clauses, manifest, eval case)
rulepack/                        the rule pack: 38 risks, values, intake, conduct slots, SLA template, manifest
prompts/                         extraction and next-question prompts (v2), scope prompt (v1); prior versions retained
fixtures/golden/                 30 trigger profiles and 3 golden free screens
eval/extraction_cases.jsonl      32 extraction evaluation cases
tools/                           reference engine and the checks
src/                             source snapshots (doc tab exports, v2 entries, prototype)
```

## Check it

```
pip install pyyaml jsonschema cel-python openapi-spec-validator
python3 tools/check_fixtures.py      # trigger parity 30/30, golden screens
python3 tools/lint_and_validate.py   # ALL CHECKS PASS
```

## Conventions

- **ASSUMPTION** marks anything the sources leave undecided; each is listed in 13-open-issues.md.
- Rohan's own words are quoted where they set a requirement.
- Rupee figures: Indian digit grouping, nearest rupee.
- No em dashes anywhere (lint L1).
