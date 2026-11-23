# Intake v3: sign-off packet

17 Nov 2026. Built on pack v1.0.0 and the v2 intake. Unsigned. No model call has been made and no user has seen it.

## 1. Result

On the same 2,003 test deals as the v2 run, the free three now match a full interview more often, at the cost of more taps.

| Measure | v2 | v3 |
|---|---|---|
| Free three differ when the user answers what is asked and skips the optional step | 217 (10.8%) | 82 (4.1%) |
| The same, with every card default left untouched | 706 (35.2%) | 213 (10.6%) |
| The same, with "Not sure" on payment, term and notice and the proposals accepted | not applicable | 599 (29.9%) |
| Interactions after the four lean inputs: agency, SaaS, facility (today) | 10, 7, 10 | 17, 16, 18 |
| The same once D-1 is decided | 6, 3, 6 | 14, 13, 15 |

Read the last two rows carefully. v3 asks for more interactions than v2. Eight of them are the paragraph (three or four typed, the rest taps), where v2 counted one typed message that had to contain the same facts. Two are the card ticks. Whether the paragraph feels lighter than one free-text message is exactly what your user test has to show; these counts cannot.

The third row is the cost of "Not sure": a user who is unsure of all three terms and accepts the proposals gets a result close to v2's default-heavy case. The draft is still true to what they accepted.

## 2. What I built, and where I departed from your decisions

| Decision | Built | Departure |
|---|---|---|
| D-10 | Per-value provenance (stated, proposed, open); `open_terms` passed to the engine; card in four groups with a second tick for proposed terms | State names are stated / proposed / open, not confirmed_yes / confirmed_no / unknown, because the four "Not sure" blanks are not yes/no. No uncertainty risk exists yet; `open_terms` has no consumer until you write one |
| D-11 | `scope_check.py`: code marks the scope specific or vague from the deliverables the model extracted. One fixed clarification | Two states, not three. The model does not label the scope |
| D-12 | `guards_detect.py`: reads only the work blank, keeps the matched words, handles negation | Only "guards", "security guards" and "security personnel" set the fact. Eight other words (watchman, bouncer and so on) are detected and reported but do nothing until you approve them |
| D-13 | Customer-side Udyam question before the result, with your wording and helper text | None on the question. On priority see below |
| D-14 | Two variables in the schema; two chip questions after the result; stored only | After the result, as chips, not an optional section before it |
| Quick-tap priority | Group companies at 6.5 and customer-side Udyam at 6.6, both below the category rows and above the deposit question | I tested 25 orderings. This one gave the fewest changed free threes (82). Putting group companies first, as I suggested yesterday, gave 87 to 101. I was wrong about the order |

## 3. Every change, by file

"Approval" means it changes legal wording, a risk, a default or a ranking outcome and needs your sign-off before release.

| File | Change | Approval |
|---|---|---|
| `rulepack/chat/intake.yaml` | `opener` replaced by `paragraph` (nine blanks, both roles); follow-ups reduced to scope clarification, category, milestones | No (wording of questions is yours to edit) |
| same | `deal_slots`: term, notice, payment days, exclusions and on-site now come from the paragraph; `proposed_if_open` 30, 12, 60 are the old defaults, unchanged | No |
| same | Probe O1 removed; P8 and P3c moved to quick taps; P9a asked only when guards is not established; C1 and C2 added after the result | Yes: P8 and P3c change which risks reach the free screen |
| same | `card` regrouped with provenance and a second tick; `result.open_terms_line` placeholder | Yes: the open-terms sentence is yours to write |
| `prompts/intake_card_v3.md` | Model reads only the work and typed exclusions; schema cut to category, deliverables, exclusions, legal_question | No |
| `tools/engine_v3.diff` | `scope_short` is true when `scope_state == 'vague'`; the 300-character rule remains only for answers that carry no `scope_state`. `open_terms` passed through | Yes: changes when RL2-13 fires |
| `tools/schema_additions.json` | Five new answer fields and one derived fact | No |
| `tools/guards_detect.py`, `tools/scope_check.py` | New | Yes: the word lists decide when RL2-07 and RL2-13 fire |
| `rulepack/risks/*` | Not touched | |
| `rulepack/sla/template.md` | Not touched | Needed later: how the draft marks proposed and open terms, and D-2 |
| `fixtures/golden/*` | Not touched | Needed: see section 4 |
| `conduct_slots.yaml`, `scope_verify.py`, verifier cases | Carried over from v2 unchanged | |

RL2-13's own note already anticipates this: it says the risk fires when the scope is under 300 characters "or tagged vague_scope". The trigger text is unchanged; only how `scope_short` is derived changes.

## 4. What I verified

| Check | Result |
|---|---|
| Guards detector | 24 of 24 cases pass, including your five examples |
| Scope check | Agrees with all 40 draft labels. The labels are mine, so this shows the code does what I intended, not that the intent is right |
| v2 scope verifier | 16 of 16 still pass |
| Patched engine on the old sample answers | All three golden screens reproduced exactly |
| v3 tools on the three sample deals | Free three unchanged on all three. RL2-13 leaves the full list on the agency and facility deals, because their scopes are specific though under 300 characters |
| Guards on the facility sample | Detected as yes from "12 security guards", matching the sample's own answer |
| Prototype | Provider and recipient runs in a headless phone-sized browser, through clarification, quick taps, card and both ticks, with no script errors |

Limits of the ledger: generated deals have no real text, so the run cannot measure the scope check or the guards detector. It also assumes the paragraph's "where the work happens" answer is always given, which it is, since that blank has no "Not sure".

## 5. Not done

- **Model evals.** The 32 extraction cases need rewriting for the v3 schema and running on Fable 5.2, with the 10 scope cases. I have no API access here.
- **Golden screens.** Two of the three will change in their locked lists once the engine patch is approved. I did not overwrite them.
- **Template.** No wording exists for marking a proposed or open term in the draft.
- **Chat spec.** A delta only (`docs/04-chat-spec-v3-delta.md`), not a rewrite.
- **Production code.** The pack has no `src/`; everything here is specification, reference tools and the prototype.
- **Manifest checksums.**

## 6. What I need from you before release

| | Item |
|---|---|
| 1 | Approve or change the engine patch for RL2-13 |
| 2 | Approve the guard words, and decide the eight pending ones |
| 3 | Correct the 40 scope labels in `eval/scope_state_cases.jsonl` |
| 4 | Write the "terms still open" sentence |
| 5 | Decide D-1 (hours and response defaults) and D-2 (how exclusions render) |
| 6 | Decide how the draft marks proposed and open terms |
| 7 | Review RL2-11, which treats a provider's "not sure" about Udyam the same as "no" |
| 8 | Sign the two changed golden screens after item 1 |

## 7. Last: your real-world tests

Unchanged from the evidence plan in the paragraph report: think-aloud with five to eight owners, the blind-fill test with an independent lawyer, then the live A/B. The prototype's test log now also records the scope reading, whether the clarification was asked, the guards reading, each quick tap and the open terms.

## 8. Files

- `intake-prototype.html`
- `rulepack/chat/intake.yaml`, `rulepack/chat/conduct_slots.yaml`
- `prompts/intake_card_v3.md`
- `tools/guards_detect.py`, `tools/scope_check.py`, `tools/scope_verify.py`, `tools/scenario_v3.py`, `tools/engine_v3.diff`, `tools/schema_additions.json`
- `eval/guards_cases.jsonl`, `eval/scope_state_cases.jsonl`, `eval/verifier_cases.jsonl`, `eval/scope_cases.jsonl`
- `docs/04-chat-spec-v3-delta.md`

## 9. Round two (17 Nov 2026): four changes you asked for

| Change | What was built | What it costs or needs |
|---|---|---|
| Whole paragraph shown first | All nine blanks are visible from the start and can be filled in any order | The one-sentence-at-a-time reveal (hypothesis H2) is gone, so it can no longer be tested |
| Every blank editable | Each blank has an edit box first, with the options as chips beside it. A typed answer is kept word for word | Code reads a number or a period from typed answers. What it cannot read ("whenever we both agree") is kept, marked open and confirmed before drafting. This rule is new and needs your approval |
| Targeted clarification by a model | When the scope is vague, a model writes one question about the user's own words. Code checks it (one sentence, one question mark, no legal or money words) and falls back to a question built by code, then to the fixed one | This is the first question in the intake whose wording a model writes. The prompt forbids suggesting an answer, but code cannot check that. A leading question would put the model's guess into the contract through the user's "yes" |
| Email and WhatsApp before the risk list | The card ends with both fields, both required. Email is prefilled from the lean inputs. The button reads "Approve and send me the Basic Contract". The risk list follows | A WhatsApp consent and privacy line that you must write. It also puts a required field between the user and the result, so watch drop-off at this step in the live test |

The prototype now shows a real risk list. I ported the engine to JavaScript for it and compared it with the Python engine on all 2,003 test deals: rank order, the free three, every title and the free-three text were identical on every deal. The risk text shown is library v1.0.0, which is unsigned.

Verified in a headless phone-sized browser, both roles: nine blanks visible at the start; typed answers in the place, fee period, payment, term and notice blanks; "2 years" read as 24 months and "quarter" converted to a yearly amount; an unreadable notice answer flagged; the send button disabled without a WhatsApp number and with a wrong one; the risk list shown after.

Not verified: the model-written question. The headless run has no model access, so only the code-built fallback ran ("For 'Social media management', how many will there be, or how often?"). The model path needs a run in the published prototype by you.

Still a prototype limit: the kind of work is guessed from keywords, and a wrong guess changes the risk list.

Added to what I need from you: the WhatsApp consent line; approval of the typed-answer rule; and a read of the first model-written questions in the test logs.

New files: `prompts/clarify_question_v1.md`. Changed: `intake-prototype.html`, `rulepack/chat/intake.yaml`, `docs/04-chat-spec-v3-delta.md`.
