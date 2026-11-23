# 11 · Analytics: funnel events

Events go to the `event` table and to the product analytics tool. No email, phone, names or chat text in any event; use the pseudonymous session and client IDs. UTM parameters are captured on the landing page and attached to `session_started`.

| # | Event | When | Properties |
|---|---|---|---|
| 1 | landing_viewed | Landing page shown | utm_source, utm_campaign, utm_content, device |
| 2 | prechat_started | First field focused | |
| 3 | session_started | POST /sessions succeeded | role, utm_*, marketing_opt_in |
| 4 | deal_slot_settled | A slot settled | slot, source (free_text, chips, typed, default), attempts |
| 5 | llm_fallback_used | Gateway failed, chips shown | purpose |
| 6 | probe_answered | Probe answered | probe_id, value |
| 7 | routed_to_review | P5 not none | customer_type |
| 8 | conduct_answered | Conduct question answered | slot, state |
| 9 | scope_confirmed | Part A accepted or edited | edited (bool) |
| 10 | result_created | /complete succeeded | category, role, risks_fired, other_side_count, free_three, pack_version, seconds_since_start |
| 11 | free_screen_viewed | Free screen rendered | result_id, scroll_depth_max |
| 12 | locked_risk_tapped | User taps a locked risk | risk_id, rank |
| 13 | draft_downloaded | .docx downloaded | |
| 14 | email_opened | Draft email opened (pixel or link) | |
| 15 | quote_viewed | POST /quotes | product, credit_applied |
| 16 | checkout_started | Order created and checkout opened | product, amount_payable |
| 17 | order_paid | Order PAID | product, amount_payable, credit_applied, minutes_since_result |
| 18 | order_failed | Order FAILED or EXPIRED | product, reason |
| 19 | credit_expired | Credit expired unused | amount |
| 20 | consultation_scheduled | Matter SCHEDULED | hours_to_schedule |
| 21 | contract_delivered | Matter DELIVERED | revision_number, hours_from_paid |
| 22 | refund_issued | Refund SUCCESS | product, amount, reason |
| 23 | session_abandoned | 30 days idle | last_state |

## Funnel views

- **Main funnel:** landing_viewed, session_started, result_created, free_screen_viewed, quote_viewed, order_paid, split by product.
- **Primary metric:** consultation bookings (order_paid with product CONSULTATION) per result_created, and paid orders of any product per result_created.
- **Drop-off by chat step:** last deal slot or probe settled before abandonment; median time per slot.
- **Which risks sell:** order_paid within 7 days, grouped by the free three shown and by locked_risk_tapped. This is the evidence for changing tiers or wording, which goes into the rule pack as a new version, never directly into the app.
- **Credit behaviour:** share of upgrades that use credit; credit_expired volume.
