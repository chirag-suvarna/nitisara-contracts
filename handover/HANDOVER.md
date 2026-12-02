# NitiSara SLA intake v3: developer handover

For Chirag. Written 17 Nov 2026. Start here; every other file in this zip is referenced from this page.

## 1. What you are building

The free-draft intake for the service level agreement. A visitor from an Instagram ad gives four details, fills a nine-blank paragraph, answers up to four quick taps, approves one card, gives an email and WhatsApp number, and sees their three biggest risks.

The rule that shapes everything: **code decides, the model only reads.** The model turns the user's description of the work into structured lines. It never writes risk text, never decides whether a risk fires, and never invents a term. Every deterministic step is specified below with a reference implementation and tests.

**Status.** This is a specification with reference tools and a clickable prototype. There is no production code. Nothing has advocate sign-off and no user has tested it. Section 12 lists what Rohan still has to decide; build those parts behind placeholders.

## 2. What is in the zip

| Path | What it is |
|---|---|
| `prototype/intake-prototype.html` | The clickable prototype. Open it in a browser. It is the reference for behaviour and wording |
| `spec/intake.yaml` | The intake definition: paragraph, follow-ups, slots, quick taps, card, delivery, after-result questions |
| `spec/conduct_slots.yaml` | Conduct questions asked after the result (labels fixed in v2) |
| `spec/04-chat-spec.md` | The v2 chat spec, still the base document |
| `spec/04-chat-spec-v3-delta.md` | What v3 changes in that spec |
| `spec/engine_v3.diff` | The only change to the pack's `tools/engine.py` |
| `spec/schema_additions.json` | Fields to add to the two JSON schemas |
| `prompts/intake_card_v3.md` | The card prompt and tool schema |
| `prompts/clarify_question_v1.md` | The clarification-question prompt and its guard |
| `tools/scope_verify.py` | Rejects any scope line the user did not say |
| `tools/scope_check.py` | Marks the scope specific or vague |
| `tools/guards_detect.py` | Detects security guards in the work description |
| `tools/scenario_v3.py`, `ledger_run.py`, `replay_intake.py` | The test-deal run that measures how often the free three change |
| `tools/js/` | A JavaScript port of the engine, including invoice-cadence exposure and annual-count-based per-milestone billing, its exporter and a parity test |
| `tools/extract.py` | Unpacks the single-file build pack into a folder |
| `eval/` | Test cases for the three tools, and the model eval cases |
| `reports/` | Background: the v2 report, the paragraph report, the fact matrix workbook, the sign-off packet |

You also need the build pack itself (`NitiSara-SLA-Build-Pack.md`, v1.0.0) from Rohan. It holds the 38 risk files, the SLA template, the engine and the schemas. Unpack it with `python3 tools/extract.py <pack.md> <folder>`.

## 3. The flow

`PRE_CHAT -> PARAGRAPH -> (CLARIFY, at most once) -> QUICK_TAPS -> CARD + DELIVERY -> RESULT -> AFTER_RESULT`

| Step | What the user does | What the system does |
|---|---|---|
| Pre-chat | Role, own business name, other side's name, email | Unchanged from v1 |
| Paragraph | Fills nine blanks, in any order | Code fills eight slots directly. Section 4 |
| Model call | Nothing | One call reads the work blank. Three tools run on the reply. Section 5 |
| Clarify | Answers one question, or skips | Only when the scope is vague, and only once. Section 6 |
| Quick taps | Up to four chip rows | Rows chosen by rule. Section 7 |
| Card | Two ticks, email, WhatsApp, one button | Section 8 |
| Result | Reads three risks | The engine ranks; the top three "other side" risks are shown in full. Section 9 |
| After result | Optional questions | Section 10 |

## 4. The paragraph

Wording for both roles is in `spec/intake.yaml` under `paragraph`. The two names are fixed text from pre-chat, not blanks. The whole paragraph is visible from the start.

Every blank has an edit box first and its options as chips beside it. A typed answer is always accepted and stored word for word.

| # | Blank | Slot | Chips | "Not sure" |
|---|---|---|---|---|
| 1 | City | `user_city` | City suggestions | No |
| 2 | The work | `service_description` | None. Free text, up to 600 characters | No |
| 3 | Not included | `exclusions` | "Nothing specific" | Yes |
| 4 | Where the work happens | `onsite` | Their premises, own place, online (wording flips by role) | No |
| 5 | Amount, before GST | `fee_amount` | None | No |
| 6 | Per | `fee_unit` | month (preselected), year, milestone | No |
| 7 | Payment due | `payment_days` | 15, 30, 45 days | Yes |
| 8 | Term | `initial_term_months` | 6, 12, 24, 36 months | Yes |
| 9 | Notice | `termination_notice_days` | 30, 60, 90 days. Nothing preselected | Yes |

**Reading typed answers.** These rules are implemented in the prototype (`numDays`, `numMonths`, `unitRead`, `onsiteRead`, `parseINR`). Port them exactly.

If `fee_unit` is milestone, ask a follow-up for the expected number of milestones per year (integer 1–52) before showing risk values. There is no fallback count; the annual value is the per-milestone fee multiplied by the user's answer.

| Blank | Rule |
|---|---|
| Amount | Strip the rupee sign, "Rs", "INR", commas and spaces. Accept a number with an optional suffix: k or thousand, l or lac or lakh, cr or crore. Reject anything else and ask again |
| Payment, notice | First number in the text. "month" multiplies by 30, "week" by 7. Otherwise days |
| Term | First number in the text. "year" or "yr" multiplies by 12. Otherwise months |
| Per | month, year or annual, quarter (yearly amount is four times), week (52 times), and milestone, project, phase, stage, deliverable, piece, video, post or item (all milestone; ask the separate annual count from 1 to 52) |
| Place | A chip sets `onsite` directly. Typed text sets it true when it names the customer's premises: for a provider the words their, client, customer, site, both or hybrid; for a recipient our, my, site, both or hybrid |

If code cannot read a typed answer, keep the user's words, mark the slot **open**, show the flag on the card, and do not use a guessed value. Never guess.

**Provenance.** Store one of three marks with every slot value.

| Mark | When |
|---|---|
| `stated` | The user typed or tapped it |
| `proposed` | The user said "Not sure", a standard value exists, and they ticked the second box on the card |
| `open` | "Not sure" with no accepted proposal, or a typed answer code could not read |

Proposed values are 30 days to pay, 12 months and 60 days' notice. A proposed value must never be stored or shown as stated. Pass the list of open slots to the engine as `open_terms`.

## 5. The model call and the three tools

Full prompt, tool schema and size are in `prompts/intake_card_v3.md`.

- **Input:** the work blank, and the exclusions blank only when typed. No other blank goes to the model.
- **Output:** a `record_card` tool call with `category`, `deliverables` (each with `src`, `text`, `kind`, optional `people_count`), `exclusions` and `legal_question`.
- **Model:** Claude Fable 5.2 at low effort. The system text and tool schema never change, so cache both.
- **Names:** replace both party names with `[USER]` and `[OTHER]` before the call.

Run these on the reply, in this order.

1. **Schema validation.** Drop anything invalid.
2. **`scope_verify.verify(user_messages, card)`.** It rejects a line whose quote is not in the user's text, whose numbers or frequency differ from the quote, or that uses banned wording. On reject, call the model once more with the errors appended. On a second reject, use the user's own words split by `scope_check.split_plain`.
3. **`guards_detect.detect(work_text)`.** Pass the work blank only, never the exclusions. `yes` sets `guards` true and returns the matched words for the card. `no` sets it false. `not_established` leaves it unset.
4. **`scope_check.classify(deliverables, fee_unit, category)`.** Returns `specific` or `vague`. Store it as `scope_state`.
5. If `category` is missing, ask the fixed category chips.

One behaviour to expect from the verifier: items that share a frequency must stay in one line. "12 posts and 4 reels a month" is one deliverable whose quote contains "a month". If the model splits it and gives "12 posts" a monthly frequency, the verifier rejects it, correctly.

When the user types a change on the card, call the same prompt in edit mode with the card so far, then run steps 1 to 4 again.

## 6. The clarification

Enter this step only when `scope_state` is `vague` and it has not been shown before in the session.

1. Build the fallback question in code first (`codeQuestion` in the prototype). It quotes the user's own unclear words.
2. Call the model with `prompts/clarify_question_v1.md`.
3. Accept the model's question only if it passes the guard: 10 to 200 characters, ends with a question mark and has exactly one, contains none of liab, indemn, terminat, penalt, legal, lawyer, clause, contract, risk, fee, price, pay, and has no angle brackets.
4. On reject, error or a nine-second timeout, show the code-built question.
5. Render the question as plain text. Append the answer to the work blank and run section 5 again. If the scope is still vague, carry on; do not ask twice.
6. Log which source was used and the exact question shown.

This is the only place a model writes words the user reads. A question that suggests an answer would put the model's guess into a contract, and code cannot detect that, so Rohan will read these logs.

## 7. Quick taps

All rows, their `ask_when` conditions (CEL), options and priorities are in `spec/intake.yaml` under `probes` with `stage: quick_taps`.

Selection rule, implemented in `replay_intake.v2`:

1. Keep the rows whose `ask_when` is true.
2. Sort required rows first, then by `priority`, lowest first.
3. Show the first four. P2 (firm registration) appears inline under P1 when the answer is "partnership" and does not count as a row.
4. Rows that do not fit move to the after-result step.

Two v3 changes: group companies (P8) and the vendor's Udyam status for recipients (P3c) are now quick taps, and the old on-site row is gone because the paragraph asks it.

## 8. The card and delivery

One screen, in this order:

1. **The work.** Each verified deliverable in formal wording beside the user's own words. If guards were detected, show the matched words.
2. **Terms you stated.** Every slot with provenance `stated`.
3. **Standard terms we suggest.** Open slots that have a proposed value, plus the card defaults (monthly billing after the period, court city equal to the user's city, support by email and phone). Each row can be changed.
4. **Not settled yet.** Open slots with no proposed value, and typed answers code could not read.
5. **Two ticks.** "This is the work and these are the terms I stated." and "I accept the suggested standard terms for now."
6. **Declaration line** (probe P5): the other side is not a bank, insurer, government body, a business outside India or an individual consumer. "It is one of these" routes to paid review.
7. **Delivery.** Email, prefilled from pre-chat, and WhatsApp number. Both required.
8. **Button:** "Approve and send me the Basic Contract". Enabled only when both ticks are set and both fields are valid.

Validation: email by a simple pattern. WhatsApp: strip spaces, hyphens and a leading plus sign. If 12 digits remain and they start with 91, drop the 91. If 11 remain and they start with 0, drop the 0. Then require ten digits starting with 6 to 9. A ten-digit number that itself starts with 91 is valid and must not be shortened.

On the button: send the Basic Contract to both, then show the result. Editing any blank from the card returns to the paragraph and clears both ticks.

## 9. The engine and the result

Apply `spec/engine_v3.diff` to the pack's `tools/engine.py` (`patch <pack>/tools/engine.py < spec/engine_v3.diff`) and add the fields in `spec/schema_additions.json`. The patch does two things: `scope_short` now follows `scope_state` when it is present, and `open_terms` is passed through. Answers without `scope_state` behave exactly as before.

`engine.evaluate(answers)` returns the ranked risks and `free_three`. Show the three in full (title and text) and the rest by title only.

The engine is Python and uses CEL for triggers. If the product runs in another language, port it and keep a parity test. `tools/js/` is an example: a JavaScript port that matches the Python engine on all 2,003 test deals. That port ignores conduct-slot answers, so it is correct only before the after-result step. Treat it as prototype code.

## 10. After the result

Optional, never required. Order and wording are in `spec/intake.yaml` under `after_result` and the probes with `stage: after_result`.

- Quick-tap rows that did not fit, then P9a (guards, only when not established on a facility deal), P4 (the other side's paper) and P10 (GST registration).
- C1 (what counts as completed) and C2 (outside costs). These two are **stored only**. No clause and no risk reads them.
- Conduct questions from `spec/conduct_slots.yaml`, only for risks that fired.

**A question for you, open since v2.** These answers can change the risk list, but a result's `session_id` is unique today. Can a second result supersede the first? If yes, this step sits on the result screen. If not, it sits as an optional section under the card. Tell Rohan which is feasible.

## 11. Events to log

The live test depends on these. Log them from day one.

| Event | Fields |
|---|---|
| Blank opened, blank committed | blank id, seconds since opened, how answered (typed, chip, not sure) |
| Paragraph completed | total seconds, list of open terms |
| Typed answer not readable | blank id |
| Clarification shown | source (model or code), the question, answered or skipped |
| Card call | rejected by verifier (count), fell back to the user's words (yes or no) |
| Quick tap answered | probe id |
| Card approved | seconds on card |
| Delivery | reached, completed, which field failed validation |
| Result shown | the three risk ids |

Never log the WhatsApp number or email in analytics. Mask them in application logs.

## 12. Blocked on Rohan

Build each of these behind a placeholder or a flag.

| Item | Placeholder until decided |
|---|---|
| WhatsApp consent and privacy line | An empty string in `delivery.consent_line` |
| "Terms still open" sentence under the free three | Hide the line |
| How the draft marks proposed and open terms | Carry provenance to the renderer; mark nothing yet |
| How "Nothing specific" and an open exclusions answer render in the Schedule (D-2) | Do not release the draft renderer without this |
| Category defaults for support hours, service hours and response times (D-1) | Three extra one-tap rows on the card |
| Approval of the RL2-13 engine patch | Keep the patch behind a flag |
| The eight pending guard words (watchman, bouncer and so on) | They are detected but do nothing; see `PENDING` in `guards_detect.py` |
| Corrected labels for the 40 scope descriptions | The current labels are drafts |
| The rule for typed answers code cannot read | As in section 4 |

## 13. Tests to keep green

Run from the zip's root. `<pack>` is the unpacked build pack with the engine patch applied.

```
python3 tools/guards_detect.py eval/guards_cases.jsonl          # 24 of 24 pass
python3 tools/scope_check.py eval/scope_state_cases.jsonl       # 40 of 40 agree with the draft labels
python3 tools/scope_verify.py eval/verifier_cases.jsonl         # ALL PASS (16 cases)
python3 tools/scenario_v3.py <pack> tools spec/intake.yaml      # free three differ on 87 of 2,003 (4.3%)
python3 tools/js/export_engine.py <pack> tools <out_dir>        # writes engine.js and parity.json
node tools/js/parity.js <out_dir>                               # 2003 of 2003 identical
```

`scenario_v3.py` also checks that the patched engine reproduces the pack's three golden screens from the old sample answers. The Python tools need `pyyaml` and `cel-python`.

Not run by anyone yet: the model evals. `eval/scope_cases.jsonl` (10 cases) and the pack's 32 extraction cases need adapting to the v3 tool schema and running on Fable 5.2.

## 14. Traps

- **Quote every yes and no in YAML.** A bare `yes` loads as a boolean. In v1 that gave the wrong three risks on 73% of test deals. Every such value in `intake.yaml` is quoted; keep it that way and validate answers against the schema.
- **Do not send the exclusions blank to the guards detector.** "Not included: guards" would be read as guards deployed.
- **The prototype guesses the kind of work from keywords.** That is a stand-in. In the product, `category` comes from the model call, with the category chips as fallback.
- **The prototype's D1 row is single-select.** The real row is multi-select; see `fills_rule` in `intake.yaml`.
- **Do not let a default become a fact.** A proposed value is stored as proposed until the second tick, and stays marked as proposed afterwards.
- **Risk text is never generated.** It comes only from the risk files, filled with computed values.
- **The golden screens will change** in their lower lists once the engine patch is approved (RL2-13 drops out for the agency and facility samples). Do not regenerate them until Rohan signs.

## 15. Numbers behind the design

From the 2,003-deal run, for context when you make trade-offs.

| Measure | v2 | v3 |
|---|---|---|
| Free three differ from a full interview when the optional step is skipped | 10.8% | 4.1% |
| The same, with every card default left untouched | 35.2% | 10.6% |
| The same, with "Not sure" on payment, term and notice | n/a | 29.9% |

The first v3 figure assumes every paragraph blank was answered with a value. The reasoning, the 25 decided cases behind the blanks, and the test plan are in `reports/`.
