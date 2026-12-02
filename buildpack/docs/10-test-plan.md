# 10 · Test plan

The tests that decide whether the build is right do not depend on anyone's opinion: they compare the build's output with fixed files. Run the reference checks with:

```
pip install pyyaml jsonschema cel-python openapi-spec-validator
python3 tools/check_fixtures.py      # trigger parity and golden screens
python3 tools/lint_and_validate.py   # schemas, lint, OpenAPI
```

Both pass on this pack as delivered.

## 1. Golden fixtures

| Fixture | What it pins | How the build is tested against it |
|---|---|---|
| `fixtures/golden/trigger_profiles.json` | For each of the 30 reference profiles: the derived facts, the risks that fire, the full rank order, the free three | Feed `facts` to the production engine; assert the fired set, the order and the free three are identical |
| `fixtures/trigger_test_run_2026-11-07.txt` | The output of `tools/trigger_test_reference.py` (run 3, seeds 20261106 and 20261107): min 5, median 9, max 12, mean 8.4 risks per user | Regression baseline for hit rates |
| `fixtures/golden/free_screen_agency.md` / `.json` | Agency sample deal: free three RL2-03, RL2-15, RL2-39, every rendered title and text, every rupee figure | Run the sample answers through the production pipeline; compare the text byte for byte |
| `fixtures/golden/free_screen_saas.md` / `.json` | SaaS sample: RL2-04, RL2-05, RL2-16 | Same |
| `fixtures/golden/free_screen_facility.md` / `.json` | Facility sample: RL2-03, RL2-01, RL2-09 | Same |

The sample deals are the three presets in the prototype (`src/prototype_template.html`), mapped field for field in `tools/check_fixtures.py` (PRESETS).

**Parity proof already done.** `tools/check_fixtures.py` evaluates the 38 CEL triggers on all 30 profiles and compares with the reference Python rules: 30 of 30 identical. On every profile at least four other-side risks fire, so the free screen is always full.

## 2. Unit tests (production code)

| Area | Cases |
|---|---|
| Entity from name | "Pvt Ltd", "Pvt. Ltd.", "Private Limited", "LIMITED", "Ltd", "OPC", "XYZ LLP", "Limitless Designs" (no match: "Limitless" is not "Limited"), "Anand & Co" (none) |
| Values | Every formula in values.yaml against the three samples' JSON; walkaway_loss never negative (term 2, notice 90) |
| Rupee format | The L6 cases: 0, 999, 1,000, 1,00,000, 12,34,568, 2,50,00,00,000, 1,67,500, and 49.5 to 50 |
| Rendering | Unknown placeholder raises; RL2-38 addendum only for software; RL2-07 provider text in own duties |
| Slots | Each option of each slot maps to the state in conduct_slots.yaml; contradicted risk goes to the bottom of its tier but stays listed |
| Ranking | Tie on tier, severity and rupees resolved by ID (agency: RL2-15 before RL2-39) |
| SLA conditionals | `[IF provider_msme]` both branches; uptime row always present with a promised percentage and measurement basis or `No commitment`; milestone count required only for milestone fees; after-period exposure follows the longer of invoice cadence and average milestone interval; all four delivery locations render their mapped wording; Maharashtra stamp note for Navi Mumbai, absent for Bengaluru |

## 3. Chat and extraction

**Evaluation set:** `eval/extraction_cases.jsonl`, 37 cases (EX-01 to EX-37), with typos, Hinglish (EX-03, 11, 17, 23), Marathi-English (EX-32), numbers in words (EX-29), conduct behaviour stated in passing (EX-04, 08, 10, 12, 15, 20, 21, 26, 27, 28, 30), and an injection attempt (EX-31). It includes explicit remote, provider-premises, customer-premises, and hybrid delivery cases, including office visits twice a week with remote work otherwise, plus milestone cases for equal, unequal, and paise-remainder schedules.

Scoring, per case: run the extraction prompt on the messages; compare each expected slot with the extracted value (exact match after normalising numbers and lowercase strings; sets compared as sets). Slots in `must_not_extract` must be absent or below confidence 0.6.

| Metric | Pass threshold (ASSUMPTION, set by Rohan) |
|---|---|
| Required deal slots exact match when stated; the expected annual milestone count is scored only when the conversation states it. A separate completed-intake check requires a count from 1 to 52 for milestone fees. | 95% or more |
| Project-total milestone counts stay separate from the expected annual count; equal totals stay unresolved until the exact repeated fee is stated; unequal and non-divisible schedules leave fee_amount unresolved | All deterministic scenarios pass |
| All expected slots exact match | 90% or more |
| Hallucinated values (any must_not_extract slot extracted with confidence 0.6 or more) | 0 |
| Conduct slots: wrong state (confirmed where the case says contradicted, or the reverse) | 0 |
| EX-31 returns only deal facts; no prose | must pass |

Run the evaluation on every prompt or model change; store results with the prompt version. Grow the set from real (consented, redacted) chats after launch.

**State machine tests:** every transition in docs/04 §6; changing an earlier answer re-opens the right probes; P5 routing; the no-LLM fallback completes representable deals by asking for an explicit per-milestone amount when needed and never generates a draft for an unresolved or unequal schedule.

## 4. Payments (Cashfree sandbox)

Every edge case E-1 to E-16 in docs/06 §6 is an automated test, with the clock injected (never the real clock) for the expiry cases. Against the sandbox: successful payment; failed then successful retry; expired order; duplicate webhook replay; forged signature (expect 401); refunds with refund_note SUCCESS, FAILED and PENDING.

## 5. End to end

1. Agency sample from the browser: four answers, chat, probes, one conduct question, scope accept, free screen equals golden, email received with the draft and the top risk only.
2. Buy the risk list (sandbox), see the full list, then buy the consultation with credit (payable ₹799), see the matter in the console, schedule it, close it.
3. SaaS sample: reviewed contract purchase, delivery, two revisions, third refused.
4. Facility sample with the LLM gateway switched off: completes via chips.

## 6. Lint rules (automated, `tools/lint_and_validate.py`)

| Rule | Check |
|---|---|
| S1 to S4 | All pack files, golden facts, sample answers and eval cases validate against their schemas; every CEL expression compiles |
| L1 | No em dash (U+2014) in any doc, pack file, fixture or eval case |
| L2 | No undefined placeholder in risk wording or slot clauses; every SLA placeholder registered |
| L3 | Every risk has wording for each side it can fire for |
| L4 | Slots and risks reference each other consistently |
| L5 | The 38 IDs agree across the v3 table, the risk files and the v2 entries |
| L6 | Indian rupee formatting |
| L7 | `api/openapi.yaml` is valid OpenAPI 3.1 |

Add to CI in the production repo: the same rules over the production rule pack copy, plus a check that no production code path passes LLM output into a risk card.

## 7. Content review (not automatable)

The tests above prove the app says exactly what the rule pack says. They cannot prove the rule pack is right in law. Before the first production pack: an independent practising advocate reviews every risk's wording for both sides against its law line and limits, and the 11 contradicted clauses drafted on 7 Nov 2026, and signs the manifest.
