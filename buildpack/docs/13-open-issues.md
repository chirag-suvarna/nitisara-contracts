# 13 · Open issues

Each item has an owner and the point at which it must be settled. "Blocks" says what cannot ship until it is.

| ID | Issue | Owner | Settle by | Blocks |
|---|---|---|---|---|
| OI-01 | **Stack, hosting, model provider.** The pack proposes Next.js, Postgres, an Indian cloud region and the Anthropic API (docs/02), all marked ASSUMPTION. The chat leaves these to Chirag. | Chirag | Before sprint 1 | Build start |
| OI-02 | **Who sells and invoices the paid tiers** (NitiSara as a company, or the advocate), and how advocates' services are named, priced and billed on the platform, given the Bar Council rules on fee-sharing, solicitation and advertising (the BCI / P.N. Vignesh question). Also whether prices include GST. | Rohan, with independent advice | Before any paid tier goes live | Cashfree production account, invoices, paid tiers |
| OI-03 | **Category defaults** for support hours, service hours and P1/P2 response and fix times (SLA Schedule Part B). Not defined in any tab. Until set, the chat must ask for them. | Rohan | Before launch | Shorter chat |
| OI-04 | **What ₹5,000 buys, exactly:** turnaround per step, whether a call is included, what counts as a new contract rather than a revision, the price of a third revision, auto-close after delivery. docs/07 proposes defaults. | Rohan | Before paid launch | Console timers, client promises |
| OI-05 | **Credit rules marked ASSUMPTION** in docs/06: credit equals list price (C-1), rolling expiry (C-3), account-level scope (C-4). | Rohan | Before payments build | Ledger |
| OI-06 | **Refund policy** (when refunds are allowed, especially after work is delivered). Needed for the website and for the Cashfree merchant review. | Rohan | Before paid launch | Paid tiers |
| OI-07 | **Milestone fees:** annual value assumes 4 milestones a year unless the chat learns the number. Better: ask for the number of milestones and the total. | Rohan | Before launch | Rupee figures for milestone deals |
| OI-08 | **scope_short** uses "description under 300 characters", a prototype heuristic. It fires RL2-13 for many providers. Replace with a better test (for example, the LLM flags whether deliverables and quantities are stated) and re-run the trigger test. | Rohan and Claude | Next pack minor release | Accuracy of RL2-13 |
| OI-09 | **Regulated customers (P5):** the pack assumes no free draft at all, only the consultation offer. Confirm, or decide to give the draft with a warning. | Rohan | Before launch | P5 flow |
| OI-10 | **Combos** (2 contracts for ₹7,000; 3 for ₹10,000) wait for more contract types. | Rohan | When a second contract type exists | n/a |
| OI-11 | **Privacy:** advocate check of the DPDP references, the notice text, and the retention periods in docs/09; a data processing agreement with the model provider; the incident runbook. | Rohan | Before launch | Launch |
| OI-12 | **Agency sample free three.** On 6 Nov the agency free three were reported as RL2-03, RL2-15, RL2-20. With the ranking in v3 applied exactly, RL2-39 (provider side, tier B, Serious, ₹9,00,000) outranks RL2-20 (tier B, Serious, walk-away loss ₹6,75,000), so the free three are RL2-03, RL2-15, RL2-39. The golden file follows the rule. If RL2-20 should be third, the rule must change (for example, ranking RL2-39 provider by a smaller value), not the golden file. | Rohan | Before the golden files are frozen | Golden fixtures |
| OI-13 | **RL2-03 wording.** The sentence says "A proprietorship is only a trade name for its owner, and each partner is liable for all of the firm's debts" for both proprietors and partnerships. Split it into two variants so each client reads only the part that applies. | Rohan | Next patch release | Wording quality |
| OI-14 | **Contradicted clauses** for the 11 conduct slots were drafted on 7 Nov and are unreviewed. | Rohan | Before pack sign-off | Pack 1.0.0 sign-off |
| OI-15 | **Independent legal review** of all 38 risks for both sides, against each law line, before `signed_off_by` is set. Authorities flagged non-settled: RL2-01, 02, 04, 05, 11, 24. | An advocate other than the drafter | Before production pack | Production |
| OI-16 | **Longer free draft and Advanced SLA template** are not wired into the app and are not in sync with the free draft's 6 Nov fixes. | Rohan | When a "middle" product is wanted | n/a |
| OI-17 | **Contract review service** for the other side's paper, with its own library of traps. | Rohan | Separate project | n/a |
| OI-18 | **Simulation** update to v3. | Rohan | When wanted | n/a |
| OI-19 | **Email copy** for the draft email, receipts, magic links and matter updates is not written. | Rohan | Before launch | Emails |
| OI-20 | **Launch date and the go/stop measure** (ad budget, number of paying clients by a date) are not set. | Rohan | Before ad spend | n/a |
| OI-21 | **RL2-05 customer wording** always mentions the ₹200 crore penalty for children's data, even when the data is health records (SaaS sample). Make that clause an addendum with `when: 'children' in sensitive_list`, so every sentence stays true on the client's facts (R-16). RL2-04 and RL2-05 also both fire for the SaaS sample and overlap; consider showing RL2-05 only when it adds to RL2-04. | Rohan | Next patch release | Wording accuracy |
