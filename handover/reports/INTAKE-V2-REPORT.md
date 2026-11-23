# NitiSara intake v2: report

16 Nov 2026. Built from the single-file build pack and the Risk Library v4 draft. Scope: the intake flow and the confirmation card only. No risk trigger, risk wording, ranking rule, payment or console file was changed.

## 1. Outcome

After the four pre-chat fields, a user now gives one message, taps at most four chips on one screen, and ticks one card. On the three sample deals that is 6, 3 and 6 answers, against 29, 28 and 31 in the old flow. The free three are unchanged on all three sample deals.

Two things stand between today and those numbers. Until you set category defaults for hours and response times (D-1) and decide how an empty exclusions line renders (D-2), the card needs four extra taps, so today's counts are 10, 7 and 10.

The cost is measured in section 3. In short: on 2,003 test deals, deferring five questions changes the free three for 10.8% of users who skip the optional step, under answer rates I had to assume.

| Sample deal | Old: answers after pre-chat | New, today | New, once D-1 and D-2 are decided | Screens after pre-chat |
|---|---|---|---|---|
| Agency (provider, proprietor) | 29 (18 deal questions, 7 probes, 3 conduct, 1 scope) | 10 | 6 (1 message, 4 taps, 1 tick) | 3 |
| SaaS (customer, company) | 28 (19, 5, 3, 1) | 7 | 3 (1 message, 1 tap, 1 tick) | 3 |
| Facility (provider, partnership) | 31 (18, 9, 3, 1) | 10 | 6 (1 message, 4 taps, 1 tick) | 3 |

Typical provider: 4 to 6 answers. Typical customer: 3 to 6. The old counts are the no-LLM fallback order replayed from `intake.yaml`. The pack does not say whether the LLM mode also walks every slot that has a default, so I could not count that mode exactly.

## 2. Two defects that were making questions wrong

These were fixed first, because they explain much of what looked irrelevant.

**Unquoted yes and no in `intake.yaml`.** YAML reads a bare `yes` or `no` as true or false. The chips for P2, P3, P4, P8 and the personal data slot therefore store booleans where the engine compares strings. Run through the reference engine on 2,003 deals, chip answers gave a wrong free three on 1,462 (73%). The worst effects: answering "No" to the group companies question fired the group company risk (RL2-14) on 1,333 deals, and answering "Registered" to the firm registration question still fired "you cannot sue" (RL2-01) on 115. RL2-04, 05, 11, 12, 27 and 28 went silent when they should have fired. This holds if the production code passes the YAML values through as the reference engine does. If it validates against the schema first, the answers are rejected instead, which is a different failure. Fixed by quoting every such value.

**Swapped button labels in `conduct_slots.yaml`.** Four yes/no slots had the label "Yes" on the value "no" (checked_data_security, checks_contractor_compliance, keeps_own_copy, reviews_before_publishing), and in extra_work_agreed_how two labels were on each other's values. A user who tapped "Yes, I have seen how the vendor stores my data" was told "as you told us, you have not seen". Fixed: labels only, values and states untouched, so the engine output is unchanged.

## 3. What the shorter flow costs

Method: 2,000 generated deals plus the three samples, seed fixed, evaluated by the pack's own `engine.py`. For each deal I compared the free three under full information with the free three under the new flow.

| Scenario | Free three differs from full information | Main causes |
|---|---|---|
| The user's stated terms are captured, the optional step is skipped | 217 of 2,003 (10.8%) | P8 group companies 139, P3c customer-side Udyam 41, P4 other side's paper 16, P7 overflow 16, P9a guards 9 |
| The user states only the five required facts, accepts every card default, skips the optional step | 706 of 2,003 (35.2%) | Notice left at 60 days 419, support channel 95, court city 50, billing timing 27, payment days 24, term 15 |

Reading the second row correctly matters. In that scenario the draft itself says 60 days' notice, because the user approved 60 days. The risk list is true to the draft they hold. It differs from what a longer interview would have produced, and it is shorter: the sample deals list 8, 12 and 8 risks instead of 11, 16 and 10. That is why the notice row is shown first on the card with its chips open.

In no scenario does a deferred question make a rendered sentence false. Section 4 gives the unknown value for each and why.

The percentages depend on answer rates I assumed (for example, that 12% of deals involve a group company). The "flip" column in the ledger does not depend on them. Real rates from the funnel should replace mine.

## 4. Question ledger

"Flip" is the share of applicable deals where changing the answer changes the free three. "Cost if unasked" is the share where the assumed real answer, replaced by the unknown value, changes the free three. Old flow columns show which sample deals were asked it (A agency, S SaaS, F facility).

| Question | Fills in the draft | Risks it decides | Flip | Cost if unasked | Old flow asked | Verdict | When unknown, the app renders |
|---|---|---|---|---|---|---|---|
| Role | Party block, every clause | 26 risks | 100% | n/a | A S F | Keep, pre-chat | n/a |
| Both names, email | Party block, signature block | Entity type from name | n/a | n/a | A S F | Keep, pre-chat | n/a |
| Service description | Schedule Part A | RL2-13 (length test) | 26% | n/a | A S F | Keep: the opener | n/a |
| Category | Breach notice hours | 17 risks | 91% | n/a | A S F | Infer from the opener; chips only if unsure | n/a |
| Fee amount, fee unit | Part C | RL2-13, 16, 23, 24, 25, 30 and every rupee figure | 7%, 20% | n/a | A S F | Keep: the opener | n/a |
| City | Stamp note, default court city | RL2-21 through court city | n/a | n/a | A S F | Keep: the opener | n/a |
| Milestones per year | Rupee figures | Annual value | n/a | n/a | none | Follow-up only when the fee is per milestone and the number was not given | n/a |
| P1 entity type | Party description | RL2-01, 03, 24 | 83% | 12% | A F | Keep, quick tap, required | Cannot be left unknown: the draft would call a partnership a sole proprietorship |
| P2 firm registered | none | RL2-01 | 84% | 33% | F | Keep, inline under P1, required | Cannot be left unknown: RL2-01 would tell a registered firm it cannot sue |
| P3 Udyam, provider | cl. 4.4 branch, 45-day cap | RL2-11 | 66% | 24% | A F | Keep, quick tap, required | Cannot be left unknown: it picks the clause |
| P3 Udyam, customer side | cl. 4.4 branch | RL2-12, 27 | 16% | 6% | S | Defer to after the result | "not sure": cl. 4.4 states 18% interest as a contract term; RL2-12 and 27 are not shown. Nothing false if the vendor is in fact registered |
| P4 other side's paper | none | RL2-22 | 6% | 1% | A S F | Defer | "no": RL2-22 is not shown. The draft is unaffected |
| P5 customer type | Whether any draft is produced | Routing | n/a | n/a | A S F | A line on the card that the tick confirms; asked as chips only if a name or the user's words suggest a regulated customer | Never unknown: the user ticks the statement |
| P6 sensitive data | none | RL2-05 | 100% | 51% | S | Merged with the personal data question into one screen (D1) | See D1 |
| Personal data, customer | none | RL2-04, 05, 28 | 100% | 50% | A S | Keep, quick tap (D1) | Asked whenever the category handles data |
| Personal data, provider | none | RL2-05, 28 | 23% | 23% | A | Quick tap (D1) when a row is free, else after the result | "no": RL2-05 and 28 are not shown. cl. 5.2 is conditional ("Where the Service Provider handles personal data") so it stays true |
| P7 deposit or guarantee | none | RL2-09 | 99% | 12% | A F | Quick tap when a row is free, else after the result; inferred from the user's words | "no": RL2-09 is not shown |
| P8 group companies | none | RL2-14 | 75% | 9% | A S F | Defer; inferred from the user's words | "no": RL2-14 is not shown |
| P9a guards | none | RL2-07 | 7% | 4% | F | Defer; inferred from the deliverables | "no": RL2-07 is not shown |
| P9b freelancers | none | RL2-15 | 95% | 44% | A | Keep, quick tap | Asked whenever it applies |
| P9c core work | none | RL2-17 | 50% | 28% | none | Keep, quick tap | Asked whenever it applies |
| P10 GST | none | RL2-25 (own duty, never on the free screen) | 0% | 0% | F | Defer | "registered": RL2-25 is not shown; cl. 4.1 is neutral |
| On-site, customer | none | RL2-06, 32 | 100% | 57% | none | Keep, quick tap (O1) | Asked whenever it applies |
| On-site, provider | none | none in practice | 0% | 0% | F | Never ask | No effect on any output in the run |
| Termination notice | cl. 6.2 | RL2-20 | 48% | 20% | A S F | Card row, shown first, chips open, default 60 | The draft says 60 days because the user approved it |
| Initial term | cl. 2 | RL2-20, 35 | 23% | 3% | A S F | Card row, default 12 | Same: approved on the card |
| Payment days | cl. 4.3 | RL2-23 | 7% | 1% | A S F | Card row, default 30 | Same |
| Billing frequency, timing | Part C | RL2-23 | 0%, 5% | 0%, 1% | A S F | Card rows, defaults monthly, after the period | Same |
| Court city | cl. 8.3 | RL2-21 | 8% | 2% | A S F | Card row, default the user's city | Same |
| Support channel | cl. 3.2 | RL2-19 | 11% | 3% | A S F | Card row, default email and phone | Same |
| Uptime target | Part B row | RL2-36 | 0% | 0% | S | Card row for IT categories only, default none | The row is left out of Part B |
| Effective date | cl. 2 | none | n/a | n/a | A S F | Collapsed card row | Dotted blank, as today |
| Exclusions | Part A | none | n/a | n/a | A S F | Card row; from the user's words when given | Pending D-2. Until then one tap |
| Support hours, service hours, response times | cl. 3.2, Part A, Part B | none | n/a | n/a | A S F | Card rows | Pending D-1. Until then one tap each |
| Conduct questions (11 slots) | none | Reword the middle clause; "contradicted" moves a risk down its tier | 0% to 100% by slot | n/a | A S F (3 each) | Defer to after the result | The default middle clause, which is a condition, not a statement about the user |
| Scope confirmation | Part A | none | n/a | n/a | A S F | Folded into the card | n/a |

Candidates for "felt irrelevant", for you to confirm: on-site for providers and P10 (no effect on the free screen at all), P4 and guards (6% and 7%), and every conduct question, since none decides whether a risk appears.

## 5. The v4 draft's three new facts

- **Guarantee or deposit.** No new question. P7 keeps one tap, and the model records `security_kind` when the user says "deposit" or "bank guarantee". The engine ignores it until D-4. Today a cash deposit fires the bank guarantee card (the pack's own EX-11 expects that), which is not true for a deposit.
- **Worker headcount.** No new question. Each deliverable line carries `people_count` when the user gave a number ("40 housekeeping staff"). When absent, headcount is unknown, and RL2-06 needs the softer wording the v4 draft asks for (D-3).
- **Deliverable type.** No new question. Each deliverable line carries `kind` (photo, video, design, copy, code, people, other), which is what RL2-02 and RL2-15 need for the section 17(b) carve-out.

## 6. The confirmation card

One card replaces the per-value playback and the scope step. It shows Schedule Part A as a numbered list, the key terms, and the customer-type line. The user ticks once, or types a change in plain language, which costs one model call and re-checks only the card. Part A stays in the Schedule under clause 1.1, so clause 1.2 and RL2-13 work as before.

The model returns each deliverable with the user's exact words (`src`) and the formal wording (`text`). `tools/scope_verify.py` rejects the card when a quote is not in the user's messages, a number or frequency differs, Part A contains liability, payment or termination wording, or a number slot is not a number the user gave. A number the user gave that nothing accounts for is shown as "not included, add it?".

What code cannot catch: a noun added inside a line whose numbers and frequency still match, for example "posts" becoming "posts and stories". The card shows each line beside the words it came from for that reason. One known leniency: Hindi number words that are also English words ("do") are read generously on the user's side.

## 7. Token budget

Estimates only: characters divided by four, and assumed message counts.

| | Model calls per session | Input tokens | Output tokens |
|---|---|---|---|
| v1, 6 free-text messages | 13 (6 extraction, 6 next-question, 1 scope) | about 14,000 | about 960 |
| v1, 10 free-text messages | 21 | about 24,800 | about 1,540 |
| v2, opener only | 1 | about 1,100 | about 190 |
| v2, opener and one typed change | 2 | about 2,400 | about 380 |
| v2, opener, one follow-up, one change | 3 | about 3,700 | about 570 |

Where the saving comes from: no model call to phrase questions, no separate scope call, no per-slot confidence numbers, no conduct enums before the result, and far fewer turns that resend the history. The fixed part of the prompt is about 1,030 tokens. Check the current API documentation for the minimum cacheable length on Fable 5.2 before relying on caching; with one to three calls per session it matters little.

## 8. Evidence, and what I could not verify

Ran:
- The reference engine reproduces all three golden free screens exactly, before and after the changes.
- Ledger: 2,003 deals, every answer flipped. The fast trigger path matched CEL on 303 deals by 38 triggers with 0 mismatches.
- Scenario comparison and the yes/no defect count (section 2 and 3).
- Verifier: 16 hand-written cards, 5 that should pass and 11 that should be rejected. All 16 as expected.
- Lint on the changed files: schemas for risks and conduct slots, 32 eval cases, CEL compile, slot links, rupee format, no em dash. Pass.
- 10 new model eval cases validate against `eval_case.schema.json`.

Could not verify:
- **The 30 reference profiles.** `trigger_profiles.json`, `trigger_test_reference.py` and `src/` are not in the single-file pack, so `check_fixtures.py` parity and the full `lint_and_validate.py` could not run. I cannot list which of those 30 profiles change. The generated set stands in for them.
- **The new prompt against a model.** I had no model API here. The extraction eval and the 10 scope cases have not been run on Fable 5.2. The verifier was tested on hand-written output only.
- **Answer rates.** Assumed, as said.
- **Time on a phone.** Nobody has used it. The script in section 11 is for that.

Run the three scripts yourself from the pack root:
`python3 tools/ledger_run.py . 2000`, `python3 tools/scenario_v2.py . rulepack/chat/intake.yaml`, `python3 tools/scope_verify.py eval/verifier_cases.jsonl`.

## 9. Decisions only you can make

| ID | Decision | What waits on it |
|---|---|---|
| D-1 | Category defaults for support hours, service hours, and the four response and fix times (OI-03) | Three card taps for every user |
| D-2 | How Part A renders when the user names no exclusions: omit the line, or a dotted blank | One card tap for every user |
| D-3 | RL2-06 wording when headcount is unknown or below 50 (v4 draft) | Truth of RL2-06 for small sites |
| D-4 | Split P7 into bank guarantee and cash deposit, and fire RL2-09 only for a guarantee (a trigger change) | A deposit currently gets the guarantee card |
| D-5 | Allow a second result that supersedes the first, so the optional step can sit on the free screen. Otherwise it sits as an optional section under the card. For Chirag to build, for you to choose | Where the deferred questions live |
| D-6 | P5 as a statement the user ticks, not a question (ties to OI-09) | One question for every user |
| D-7 | Whether to promote P8 to a quick tap when a row is free. It is the largest single cause in section 3. One-line change in `intake.yaml` | 6.9% of free screens under my assumed rate |
| D-8 | Check the confirmed clause for "We usually just do it" in extra_work_agreed_how. It prints "extra work is usually agreed on a call or WhatsApp", which is not what that answer says | Truth of RL2-13 for that answer |
| D-9 | Requirements R-02 to R-05 and stories US-04, US-06 and US-13 describe the old flow and need rewording to match | Test plan |

## 10. Files

| File | What it is |
|---|---|
| `rulepack/chat/intake.yaml` | Revised intake: opener, follow-ups, staged probes, card, optional step. Yes/no values quoted |
| `rulepack/chat/conduct_slots.yaml` | Label fixes only |
| `prompts/intake_card_v2.md` | One prompt and one tool, replacing the three v1 prompts |
| `tools/scope_verify.py` | Card verifier, reference implementation |
| `tools/ledger_run.py`, `tools/scenario_v2.py`, `tools/replay_intake.py`, `tools/ledger.json` | The runs behind sections 1 to 4 |
| `eval/verifier_cases.jsonl` | 16 cards for the verifier |
| `eval/scope_cases.jsonl` | 10 model eval cases with must-not-add lists |
| `docs/04-chat-spec.md`, `docs/04-chat-spec.diff` | Revised chat spec and its diff against the original |

The manifest checksums for the two rule pack files must be regenerated at release (`make_manifest.py` is not in the single-file pack).

## 11. Five-user phone test

**Who.** Five owners or managers of small service businesses who have never seen the app. At least two providers and two customers. At least one who writes in Hinglish.

**Setup.** Their own phone, on mobile data, sitting wherever they normally scroll Instagram. Send the ad link by WhatsApp. Screen recording on, with their consent. You say nothing after the task.

**Task, read out once.** "You are about to start work with a client (or hire a vendor). This link came up as an ad. Get whatever it offers for a deal you really have or recently had."

**Time and count.**
1. Seconds from the first tap on the pre-chat form to the free screen.
2. Number of answers given after the pre-chat form.
3. Whether the first message settled the fee, the work and the city without a follow-up.
4. Whether they read the card before ticking (scroll and dwell on the recording), and whether they changed anything.
5. Whether they opened the optional step.

**Afterwards, three questions.** "Was any question pointless for your deal?" "Is anything on the card not what you said?" "Is any of the three risks not true of you?"

**Fails if, for any one user:**
- more than 150 seconds to the free screen, or they abandon;
- more than 8 answers after the pre-chat form;
- they name a question as pointless;
- the card contains work, a quantity or a frequency they did not say and they ticked it anyway;
- any of the three risks is untrue on their facts.

The last two are the ones that matter most. A slow flow loses a lead; an untrue line in a contract or a risk card loses the business.
