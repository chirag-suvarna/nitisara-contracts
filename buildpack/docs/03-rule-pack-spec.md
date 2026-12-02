# 03 · Rule pack specification

The rule pack is the legal content of the app, packaged as data and versioned separately from the code. The engine loads it at boot and refuses to start if the manifest checksums do not match.

The executable reference is `tools/engine.py`. Where this document and that file disagree, the golden fixtures decide, and the disagreement is a bug to fix in whichever is wrong.

## 1. Layout

```
rulepack/
  manifest.yaml              version, sources with revisions, sha256 of every file, sign-off
  values.yaml                constants and computed-value formulas
  risks/RL2-01.yaml ...      38 live risk records (RL2-08 and RL2-10 are retired IDs: never reuse)
  chat/intake.yaml           pre-chat form, deal slots, probes P1 to P10, conduct question rules
  chat/conduct_slots.yaml    11 conduct slots: question, options, clause per state
  sla/template.md            the free SLA, client copy only
  sla/clauses.yaml           the same template split into clauses, with the risks that rely on each
  sla/placeholders.yaml      where every SLA placeholder's value comes from
```

Schemas for each file are in `schemas/`. `tools/lint_and_validate.py` checks all of them.

## 2. Versioning

Semantic versioning on the pack as a whole:

| Change | Bump | Example |
|---|---|---|
| Wording fix that does not change meaning, a citation correction | patch | 1.0.0 to 1.0.1 |
| New risk, changed trigger, changed tier or ranking value, new slot, changed SLA clause | minor | 1.0.0 to 1.1.0 |
| Schema change that the engine must be updated for | major | 1.0.0 to 2.0.0 |

A pack can go to production only when `signed_off_by` in the manifest names the advocate who approved it. The current pack is 2.1.0 with `signed_off_by: null`, so it is a build target, not a production release.

## 3. Derived facts

Triggers and values read **only** derived facts (`schemas/derived_facts.schema.json`), never raw answers. Derivation rules (reference: `engine.derive`):

| Fact | Rule |
|---|---|
| user_entity | From the user's own name: "LLP" means llp; "Private Limited", "Pvt Ltd", "Pvt. Ltd", "Ltd", "Limited" or "OPC" (word match, case-insensitive) means company. Otherwise the P1 answer. If P1 is unanswered: proprietorship. |
| other_entity | Same test on the other side's name; otherwise unknown. The other side's type is never asked. |
| provider_entity, customer_entity | The user's or the other side's entity, by role. |
| customer_is_company | customer_entity is company or llp |
| firm_registered | P2 answer, or not_asked |
| annual_fee_value | fee per month × 12; per year × 1; per milestone × the required milestones_per_year answer (1–52) |
| onsite | service_location is customer_premises or hybrid; legacy inputs may use the onsite boolean |
| fee_model | milestones if fee_unit is milestone, else fixed |
| scope_short | service_description shorter than 300 characters (prototype heuristic; see OI-08) |
| sl_uptime | uptime_target is set and not none |
| chat_only | support_channels is whatsapp_only |
| court_home | court_city equals user_city, ignoring case and surrounding spaces |
| sensitive_data | P6 includes anything other than none and abroad |
| data_abroad | P6 includes abroad |
| group_involved | P8 answer is not no |
| their_arbitration | P4 answer is yes_arbitration |
| provider_gst_registered | P10 answer; true if P10 was not asked |
| breach_notice_hours | 4 for it_support, saas and software; 24 otherwise |
| user_state | Maharashtra if user_city is one of Mumbai, Navi Mumbai, Pune, Thane, Nagpur, Nashik, Aurangabad, Kolhapur, Solapur; else other (drives the stamp duty note) |
| routes_to_review | customer_type is anything but none |

## 4. Computed values

Defined in `rulepack/values.yaml`; restated here.

| Value | Formula |
|---|---|
| monthly_fee | annual_fee_value / 12 |
| contract_value | monthly_fee × initial_term_months |
| cap_amount | monthly_fee × 12 (free draft cl. 7.2) |
| super_cap_amount | cap_amount × 2 (cl. 7.3) |
| notice_cost | monthly_fee × termination_notice_days / 30 |
| walkaway_loss | max(0, monthly_fee × (initial_term_months − 2) − notice_cost) |
| credit_exposure | monthly_fee × (A + (payment_days + 7) / 30), where A = 0 for advance billing; for after-period billing, A is the larger of the invoice cadence (1 month monthly, 3 months quarterly) and 12 / milestones_per_year for milestone fees; fixed fees use the invoice cadence |
| gst_on_fee | annual_fee_value × 18% |
| msme_rate | 17.25 (3 × RBI bank rate of 5.75% from 7 Oct 2026; MSMED Act s. 16). Update when the bank rate changes: that is a patch release. |

**Risk-value display:** round half up to the nearest rupee, Indian grouping (12,34,568), no decimals. `engine.inr` is the reference; lint case L6 pins it. The invoice fee in the SLA is a user-entered deal amount and preserves paise with exactly two decimal places when the paise value is nonzero.

## 5. Risk records

Example (`rulepack/risks/RL2-20.yaml`, abridged):

```yaml
id: RL2-20
trigger: role == 'provider' && termination_notice_days <= 30 && initial_term_months >= 12
variants:
- role: provider
  group: other_side
  severity: Serious
  title: '{{customer_name}} can walk away in {{termination_notice_days}} days'
  tier: B
  ranking_value: walkaway_loss
  wording:
    if:   If {{customer_name}} ends the contract on {{termination_notice_days}} days' notice in month three
    and:  and you hire or commit people for the full {{initial_term_months}} months
    then: then you are paid only for the work done and the notice period, and lose about ₹{{walkaway_loss}} ...
  conduct_slot: hiring_for_contract
authorities: {law: ..., reported_case: ..., status: settled, verified_on: '2026-11-06', verified_by: ...}
limits: fees for services already provided remain payable (cl. 6.4).
fix: a lock-in period, a termination fee, or recovery of set-up costs.
```

Field rules:

- **trigger** is a CEL expression over derived facts. Money thresholds are written as doubles (`600000.0`) because money facts are doubles; days and months are integers.
- **variants** hold the wording per side. `role: any` means one wording for both sides. A risk whose trigger can fire for a side must have wording for that side (lint L3).
- **group** is `other_side` (shown in the first group, eligible for the free screen) or `own_duty` (the client's own legal duty; shown last; never on the free screen). RL2-07 and RL2-38 are other_side for the customer and own_duty for the provider.
- **tier** (other_side only): A, the loss can exceed the whole deal; B, up to the whole contract value; C, part of the contract.
- **ranking_value** (other_side only): the value name whose rupee amount orders risks within a tier and severity, or a constant (RL2-04: 2,500,000,000, the ₹250 crore penalty ceiling; RL2-05 customer: 2,000,000,000).
- **wording** for other_side is three parts that must start with "If ", "and " and "then ". Rendered as `if + ", " + and + ", " + then`. For own_duty it is one sentence in `duty`, starting "If ".
- **addenda** are sentences appended when their CEL `when` is true (RL2-38 adds the open-source sentence for software).
- **conduct_slot** names the slot that may replace the middle clause.
- **authorities.status** is one of settled, recent, interim, prospective, referred, new_statute. The lawyer console shows it beside each risk. Current non-settled entries: RL2-01 recent, RL2-02 interim, RL2-04 and RL2-05 prospective (DPDP from May 2027), RL2-11 referred (Silpi referred to a larger bench in NBCC), RL2-24 new statute (Income-tax Act, 2025 numbering).

The 38 records were generated by `tools/build_rulepack.py` from the v3 wording and the v2 law lines. Edits are made in the YAML from now on; the generator is kept only to show provenance.

## 6. Ranking algorithm

Sort the fired risks by this key, ascending:

1. group: other_side = 0, own_duty = 1
2. tier: A = 0, B = 1, C = 2, none = 3
3. conduct slot contradicted = 1, otherwise 0 (moves the risk to the bottom of its tier)
4. severity: Critical = 0, Serious = 1, Notable = 2
5. ranking rupees, larger first
6. risk ID, ascending (tie-break, so the order is total and stable)

The free three are the first three with group other_side. If fewer than three fired, show only those. Never fill with own duties.

Step 6 was not in the v3 tab; it was added here so the order is fully determined. It matters in the agency sample deal: RL2-15 and RL2-39 tie on tier, severity and rupees (₹9,00,000 each), and RL2-15 wins on ID.

## 7. Conduct slot logic

For a fired risk whose variant names a conduct slot:

| Slot state | Middle clause used |
|---|---|
| unknown (not asked, not answered, or answer maps to unknown) | the variant's default `and` |
| confirmed | the slot's `confirmed_clause` ("and, as you told us, ...") |
| contradicted | the slot's `contradicted_clause` ("and you ever ..."), and the risk takes ranking key 3 = 1 |

Each slot option maps to a state in `conduct_slots.yaml` (for example, for checked_data_security, "No" is confirmed and "Yes" is contradicted). A contradicted risk is never hidden. The contradicted clauses were drafted on 7 Nov 2026 and are marked as not yet reviewed by the advocate.

## 8. Rendering

1. Pick the variant for the user's side (`role` equal to the side, or `any`).
2. Build the sentence (section 5), apply the slot (section 7), append addenda.
3. Replace each `{{name}}` from the text values: names exactly as typed; rupee values formatted; integers plain. An unknown placeholder is a hard error (the result is not produced), never an empty string.
4. Title: the variant's title with placeholders filled.

## 9. SLA template

`src/free_sla_draft.md` is the source for the generated client copy in `rulepack/sla/template.md` and clause records in `rulepack/sla/clauses.yaml`. `tools/lint_and_validate.py` checks that the source, generated template, and clause text stay in sync. Conditionals use `` `[IF expr]` ... `[ELSE]` ... `[END IF]` ``, where expr is a fact name (`provider_msme` means provider_msme == yes; `sl_uptime`) or `name = Value` (`user_state = Maharashtra`). Dotted lines (32 dots) are signing blanks and stay as they are. Placeholder sources are in `sla/placeholders.yaml`; the renderer refuses to produce a draft with any placeholder unfilled unless it is marked `blank_ok`, which renders as a dotted line.

Not decided in any source: the category defaults for support hours, service hours and response and fix times (OI-03). Until they are, the chat asks for them.
