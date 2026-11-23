# 12 · Decision records

Format: context, decision, alternatives rejected, consequences. "Decided by" says whose decision it was. Dates are 2026.

---

### ADR-01 · The LLM never writes risk text
- **Context:** the product sells on a risk list that must be "legally founded cogent and accurate" (Rohan). An LLM writing risk text can state law that is wrong or untrue on the client's facts.
- **Decision:** risk wording is fixed in the rule pack and rendered by code. The LLM runs the chat, extracts slots and words Schedule Part A only.
- **Rejected:** free generation of risks from the deal; LLM rewording of fixed risks for tone.
- **Consequences:** new risks need a pack release and advocate sign-off; the app's legal statements are reviewable and reproducible. Decided by: Rohan, 31 Oct (risk list "from your lawyer-written risk library, not from free generation").

### ADR-02 · Four answers before the chat
- **Context:** Rohan: "inserting address, pan number, DIN number, etc. will lead to dropoff."
- **Decision:** the pre-chat form asks side, both names and email. Identity details are dotted blanks completed at signing.
- **Rejected:** the earlier questionnaire's identity fields B3 to B10 and J4.
- **Consequences:** the other side's entity type is read from its name only; Cashfree's phone requirement is met at checkout. Decided by: Rohan, 6 Nov.

### ADR-03 · The deal is learned in a chat; questions only if they change a clause or fire a risk
- **Context:** Rohan expected the transaction information to be "understood through a dynamic chat back and forth with the client".
- **Decision:** deal slots by chat with extraction; one-tap probes asked only when their answer changes the draft or fires a risk.
- **Rejected:** a long form; a single free-text paragraph with no follow-ups.
- **Consequences:** probes cannot be skipped when due (R-04), or risks silently fail to fire. Decided by: Rohan, 6 Nov; the probe list was drafted by Claude in the Free intake (lean) tab.

### ADR-04 · A good free draft, not a weakened one
- **Context:** an earlier idea was to leave the non-payment clause vague so that the risk list would sell. Claude pushed back (Contract Act s. 29 on uncertain terms, harm to users who rely on the draft, regulatory exposure).
- **Decision:** the free draft is sound. Risks come from the client's own facts and the law, not from engineered gaps. When a risk was caused only by the free draft's wording, the draft was fixed and the risk retired (RL2-08 GST, RL2-10 suspension; cl. 4.1 and 4.6 rewritten on 6 Nov).
- **Rejected:** deliberate gaps.
- **Consequences:** conversion depends on deal-specific risks. Decided by: the 31 Oct design moved to this approach; confirmed by the 6 Nov fixes.

### ADR-05 · If / and / then wording
- **Context:** Rohan found the earlier risks "technical instead of legal risks", "not striking at all", and the tone "just okay, not frightning enough".
- **Decision:** each other-side risk is one sentence: If [the other side's move], and [the client's conduct], then [how the other side legally gets away with it], with a rupee figure from the deal and a statute or judgment. Plain words, no transitions (Rohan: "keep it straigntforward").
- **Rejected:** consequence-led paragraphs (31 Oct); the earlier v2 client text.
- **Consequences:** every risk has three wording parts in the pack; the middle part can be tailored (ADR-07). Decided by: Rohan, 6 Nov.

### ADR-06 · The free three are other-side risks only
- **Context:** Rohan: "Keep the third risk also as the risk where the other side is the actor."
- **Decision:** two groups; own duties (TDS, GST, CERT-In, MSME Form I, mediation, licences) are a separate section after all other-side risks and never on the free screen.
- **Rejected:** a mixed list ranked by severity alone.
- **Consequences:** if a deal has fewer than three other-side risks, the free screen shows fewer. On the 30 reference profiles the minimum is four. Decided by: Rohan, 6 Nov.

### ADR-07 · Conduct slots tailor the middle clause; contradiction lowers, never hides
- **Context:** the middle clause assumes typical behaviour; the chat can learn actual behaviour.
- **Decision:** 11 slots; confirmed uses "and, as you told us, ..."; contradicted uses "and you ever ..." and moves the risk to the bottom of its tier; at most three questions, only for fired risks.
- **Rejected:** hiding risks the client says do not apply (the exposure remains while the draft and law stay as they are); more questions (drop-off).
- **Consequences:** contradicted clauses need advocate review (drafted 7 Nov). Decided by: Rohan ("proceed with first and third"), 6 Nov.

### ADR-08 · Ranking by harm tier
- **Context:** severity alone put modest risks above risks that can exceed the deal.
- **Decision:** group, then tier A, B, C, then contradicted last, then severity, then rupees, then ID.
- **Rejected:** severity then rupees only (v2).
- **Consequences:** the ID tie-break was added on 7 Nov to make the order total. It changes the agency sample's third risk from what was reported on 6 Nov (see OI-12). Decided by: Claude's proposal in v3, accepted by Rohan's "proceed".

### ADR-09 · Triggers in CEL, deterministic engine, reference parity
- **Context:** rules must be data (versioned, reviewable) and give the same answer in any language.
- **Decision:** triggers and conditions are CEL expressions over derived facts; the engine is pure; `tools/engine.py` is the reference and the golden fixtures are the contract.
- **Rejected:** rules hand-coded in application code (the prototype's approach); JSONLogic (harder to read for the advocate).
- **Consequences:** the production stack needs a CEL library (available for JavaScript, Python, Go, Java). Decided by: this pack (Claude), 7 Nov; open to Chirag if he keeps parity.

### ADR-10 · Rule pack versioned and signed separately from code; results pinned
- **Decision:** semver pack, manifest checksums, advocate sign-off, results never re-rendered by a later pack (docs/08).
- **Consequences:** legal content can be updated without a code release, and every client-facing statement can be traced. Decided by: this pack (Claude), 7 Nov.

### ADR-11 · Editable watermarked .docx; email carries the draft and the top risk only
- **Context:** image cloaking on a PDF was considered to stop free use.
- **Decision:** editable .docx with a watermark; on-screen top three in full, the rest locked by title and severity; the email carries only the top risk.
- **Rejected:** PDF image cloaking (technically ineffective and harmful to legitimate users).
- **Decided by:** Rohan, 31 Oct (as recalled at turn 1 of the 6 Nov chat).

### ADR-12 · Tiers: ₹200, ₹999, ₹5,000; 30-day credit
- **Decision:** as in docs/01 §3 and docs/06. Reviewed contract includes two revisions.
- **Rejected for v1:** combos (2 for ₹7,000, 3 for ₹10,000) until more contract types exist; a ₹5,000 monthly retainer (being reworked, nothing replaced it).
- **Decided by:** Rohan for the ₹5,000 price ("let's make it 5000 for fixed-fee reviewed contract"). The ₹200, ₹999, two revisions and 30-day credit are the tier structure settled in the 6 Nov chat; the verbatim turn where each was agreed was not re-read for this pack (see docs/14), so Rohan should confirm them.

### ADR-13 · Contract review of the other side's paper is a separate service
- **Decision:** out of scope. P4 records whether the other side sent paper (it fires RL2-22), and the console can hold an upload for context.
- **Decided by:** Rohan, 6 Nov ("We can sell contract review as a different service entirely").

### ADR-14 · Wider qualification tests for risks (6 Nov)
- **Decision:** a consequence that follows from a statute or a binding judgment qualifies without a reported loss; a step the user can take while the deal runs counts as a fix. This added RL2-24 to RL2-40 and widened RL2-06.
- **Consequences:** 38 live risks; 5 to 12 per user on the reference profiles (median 9).

### ADR-15 · Simulation set aside
- **Decision:** the published simulation (sim/) is not updated to v3 and is not part of the build. It remains a behavioural reference for v2-era flow and presets.
- **Decided by:** Rohan, 6 Nov ("leave out the simulation for the time being").

### ADR-16 · Payments on Cashfree
- **Context:** the build brief names Cashfree, and a Cashfree account is connected.
- **Decision:** Cashfree PG orders, webhooks and refunds (docs/06).
- **Open:** the merchant account's legal owner depends on OI-02.
