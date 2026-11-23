# 04 · Chat specification

The chat learns the deal in three screens after the pre-chat form: one opening message, one screen of quick taps, and one confirmation card. Every question the user sees is fixed wording from the rule pack. The LLM reads what the user types and proposes the card; it never phrases a question.

| Step | Wording | Input | Model calls |
|---|---|---|---|
| Opener | Fixed, `intake.yaml` opener | One free-text message | One |
| Follow-up, only for a required slot still missing | Fixed, `intake.yaml` followups | Number, text or chips | One if the answer is free text, else none |
| Quick taps | Fixed, probes with `stage: quick_taps` | One screen, at most four chip rows | None |
| Confirmation card | Rendered by code | One tick, or a typed change | One per typed change |
| After the result (optional) | Fixed, probes and conduct questions with `stage: after_result` | At most three taps | None |

## 1. Before the chat: four answers

| # | Question shown | Input | Fills |
|---|---|---|---|
| 1 | Are you providing the service or receiving it? | Two buttons | role |
| 2 | Your business's name, exactly as on its PAN or GST certificate | Text | user_name |
| 3 | The other side's name, as on its PAN or GST certificate if you know it | Text | other_name |
| 4 | Email to send the draft to | Email | email; also the user's own email for notices |

Plus the privacy notice and consent checkbox (docs/09). Nothing else. Address, PAN, GSTIN, CIN or LLPIN, DIN and signatory details are never asked: they are signing blanks in the draft. The reason is recorded in the Free intake (lean) tab: none of them is a condition of validity, the GSTIN belongs on each invoice (CGST Rules, 2017, r. 46), and the address matters only for notices.

Entity descriptions in the party block:

| Entity | Description |
|---|---|
| company | a company |
| llp | a limited liability partnership |
| partnership | a partnership firm, acting through the partner who signs below |
| proprietorship | a sole proprietorship carried on by the person who signs below as its proprietor |
| trust_society | a trust or society, acting through the person who signs below |
| unknown | left out, with its comma |

## 2. Opener and deal slots

The opener asks for three things in one message: the work, the fee and the city. Required to reach the card: service_description, category, fee_amount, fee_unit, user_city. If the opener leaves one of these unsettled, its fixed follow-up is asked; nothing else is asked at this stage.

Every other deal slot has `source: card` in `intake.yaml`. It is not a question. It is a row on the confirmation card, filled from the user's words when they gave it and from the default when they did not, and tagged "you said" or "standard". The user changes a row by tapping it or by typing a change. The termination notice row is shown first with its chips open.

Rules:
- A value the user did not state is never inferred. The default is shown as a default.
- payment_days above 45 with provider_msme yes is capped at 45 on the card, with the reason in one sentence (MSMED Act s. 15).
- Until decisions D-1 and D-2 are made, the rows for support hours, service hours, response times and exclusions have no default and each needs one tap.
- `service_description` stored for the engine is the user's quoted words for the deliverables, joined, so that `scope_short` measures the scope and not the fee talk (OI-08 still open).

## 3. Probes

Each probe has a stage. A probe is skipped when its slot is already settled from the user's own words.

| Probe | Stage | Shown when | Drives |
|---|---|---|---|
| P1 Entity type | quick taps, required | The user's own name has no company or LLP word | Party block; RL2-01, 03, 24, 26 to 28, 31 |
| P2 Firm registration | quick taps, required, inline under P1 | P1 is partnership | RL2-01 |
| P3 Udyam | quick taps, required | The user is the provider | cl. 4.3 and 4.4; RL2-11 |
| O1 On your premises | quick taps | Customer of facility, staffing, BPO or logistics | RL2-06, 32 |
| D1 Data handled (replaces H1 and P6) | quick taps | Category is one that handles data | RL2-04, 05, 28 |
| P9b Freelancers | quick taps | Provider of software, agency or consulting work | RL2-15 |
| P9c Core work | quick taps | Customer of staffing or BPO | RL2-17 |
| P7 Deposit or bank guarantee | quick taps | The user is the provider | RL2-09 |
| P5 Who the customer is | a line on the card, confirmed by the tick | Always; asked as chips before the card if a name or the user's words suggest a regulated customer | Routing to review |
| P8 Group companies | after the result | Either name is a company | RL2-14 |
| P3c Udyam, customer side | after the result | The user is the customer | RL2-12, 27 |
| P9a Guards | after the result | Facility | RL2-07 |
| P4 The other side's paper | after the result | Always | RL2-22 |
| P10 GST status | after the result | Provider with an annual fee of ₹15 lakh or more | RL2-25 |

The quick-taps screen shows at most four rows: required rows first, then by priority. A row that does not fit moves to the step after the result. This replaces the old rule that every due probe must be asked (R-04). The new rule: a required row whose condition is met must be shown, and for every probe not asked the engine uses the unknown value listed in the intake v2 report, each of which was checked to leave no rendered sentence false.

**Routing to review (P5).** Unchanged in effect. If the user taps "It is one of these" on the card, or the chips are shown and the answer is not "None of these", the free draft is not produced and the consultation is offered.

## 4. Conduct questions

Asked only after the result, in the optional step, and only for slots linked to risks that fired. Until then every risk uses its default middle clause, which is a condition ("and you keep working ..."), not a statement about the user. The cap of three now covers the whole optional step: probes first, then conduct questions by the rank of the highest fired risk each would tailor.

## 5. Confirmation card

The card replaces the per-value playback (G-3) and the scope confirmation. It has three parts: Schedule Part A as a numbered list, the key terms, and the P5 line. The user ticks once to approve, or types a change in plain language.

Part A is built from the model's list of deliverables. Each item carries `src`, the user's own words copied exactly, and `text`, the formal wording. Code (`tools/scope_verify.py`) rejects the card if any `src` is not in the user's messages, if a number or a frequency in `text` differs from `src`, if Part A contains liability, payment or termination wording, or if a number-valued slot is not a number the user gave. A number the user gave that nothing on the card accounts for is shown as "not included, add it?". On a reject the model is called once more with the errors; on a second reject the user's own words are used as Part A. Each line is shown beside the words it came from, because code cannot catch a noun added inside a line whose numbers still match.

A typed change is one model call in edit mode. It returns the whole card; code verifies it again and shows only what changed.

## 6. State machine

```mermaid
stateDiagram-v2
  [*] --> PRECHAT
  PRECHAT --> OPENER: 4 answers + consent
  OPENER --> OPENER: required slot still missing (fixed follow-up)
  OPENER --> QUICK_TAPS: required slots settled, rows due
  OPENER --> CARD: required slots settled, no rows due
  QUICK_TAPS --> ROUTED_TO_REVIEW: P5 escalated and not none
  QUICK_TAPS --> CARD: rows answered
  CARD --> CARD: typed change or row tapped
  CARD --> ROUTED_TO_REVIEW: "It is one of these"
  CARD --> READY: ticked
  READY --> COMPLETE: POST /complete
  COMPLETE --> SHARPEN: optional step opened
  SHARPEN --> COMPLETE: new result supersedes the first (D-5)
  ROUTED_TO_REVIEW --> [*]
  OPENER --> ABANDONED: 30 days idle
  QUICK_TAPS --> ABANDONED: 30 days idle
  CARD --> ABANDONED: 30 days idle
```

API changes this needs in `api/openapi.yaml`: the ChatTurn state enum; `/scope-confirmation` becomes `/card-confirmation` with `{accepted, change_text, row_changes}`; ChatTurn carries `quick_taps` (an array of questions) and `card`.

## 7. LLM prompt

One prompt and one tool, `prompts/intake_card_v2.md`, version stored with every result. It replaces extract_v1, next_question_v1 and scope_v1. Party names are replaced with `[USER]` and `[OTHER]` before any call.

## 8. Fallback without the LLM

If the gateway fails (N-03), the opener is replaced by the fixed follow-ups for the five required slots, the quick taps and the card rows work as they are (none needs a model), and Part A is the user's own description, cleaned by code. The golden tests run in this mode.
