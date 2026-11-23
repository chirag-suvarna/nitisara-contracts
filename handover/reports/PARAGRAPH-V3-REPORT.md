# Is the paragraph enough? Matrix, back-test, rewrite and evidence plan

16 Nov 2026. Built from build pack v1.0.0 (38 risks, the SLA template), the v2 intake, 25 decided disputes and two GeM service level agreements. Nothing here has advocate sign-off, and nothing has been tested on a user.

## 1. The short answer

No. The untested paragraph would not have sufficed, for three reasons the raw material shows.

First, it broke your own rule. Two of its eight blanks, the two business names, repeat the lean inputs.

Second, it left out two facts the pack already consumes. The scope exclusion feeds the "Not included" line of the Schedule, and where the work happens feeds three risk triggers (RL2-06, RL2-18, RL2-32). Providers are never asked the second one in the v2 flow.

Third, it does badly against real disputes. Of the 25 cases I coded, 24 turned on a fact an intake could collect. The untested paragraph captures that fact in 3, partly in 5, and not at all in 16.

The rewritten paragraph lifts that to 5 captured and 6 partly. That is still a minority, and I think that is the honest ceiling for a paragraph. Most service disputes turn on conduct (who objected in writing, who proved the work was done) or on a clause (a deduction, a cap, a rate revision), and neither can be asked in a sentence a relaxed visitor will enjoy. Across the whole flow the matrix collects the deciding fact in 10 cases, partly in 8, leaves 5 to consultation by design, and has 1 it cannot collect at all today.

## 2. What I read, and what I could not

**The pack.** A script parsed every trigger in the 38 risk files and every placeholder in the template. The matrix is generated from those, not retyped.

**Cases.** I coded 25 decided disputes: 11 Supreme Court, 5 High Court and 9 trial or commercial court decisions. Fifteen I opened on Indian Kanoon or the Delhi High Court site. Nine I located on Indian Kanoon or the Supreme Court's own site but saw only the headnote or opening lines. One (Mobilox v Kirusa) I saw only in secondary reports. Six more come from your risk library and were not reopened; they are listed separately and not counted in the 25.

Three limits on the case work:

- I read each judgment through a fetch tool that returns a summary of the page, not line by line. An advocate should open each link before relying on a row.
- The trial court decisions have no precedential weight. I used them only to see which facts decide ordinary service disputes.
- Four cases I found were unusable: two would not load, one was cut off before the findings, and one turned out to be a tender-award challenge. They are named in the workbook.

**Tenders.** I opened two GeM service level agreements (manpower outsourcing, and facility management on a lump sum). I retrieved nothing from CPPP, so the tender evidence is GeM only.

**Statutes.** I did not fetch any section from India Code in this session. Every statute reference is your risk library's own.

**Your template has no recitals.** The paragraph therefore feeds the party block and Schedule Parts A and C, the term and notice clauses, and the triggers. If you want recitals, that is a template change.

## 3. What the matrix shows

The workbook has one row per fact, with formula counts of the triggers and risk wording each fact feeds.

**Cut.** The two name blanks. Nothing else in the old paragraph fed nothing.

**Triggers the flow does not feed before the free result.** No trigger lacks a feeding fact altogether, but 14 of the 38 are not properly fed at the moment the free three are chosen:

- **Six are not fed at all on the free screen:** RL2-07 (guards), RL2-14 (group company), RL2-22 (their arbitration terms), RL2-25 (GST registration), and RL2-12 and RL2-27 (the vendor's MSME status, for recipients). Their questions come after the result.
- **Two are fed only by a card default:** RL2-19 (WhatsApp-only support) and RL2-21 (court city). They fire only if the user edits the card.
- **Three are part-fed and fixed by the new paragraph:** RL2-06, RL2-18 and RL2-32, through the "where the work happens" blank.
- **One is degenerate:** RL2-13 treats any scope under 300 characters as short. A blank answer is almost always shorter, so it fires for nearly every provider.
- **One is weak:** RL2-23 learns that the customer is a company only from words in its name.
- **One is fed on one branch only:** RL2-36 fires correctly by category, but its uptime branch rests on a card default.

**Facts that decide real disputes but feed nothing in the pack.** Seven, all flagged in the workbook: whether third-party costs are included, what counts as "done", agreed deductions, fee revision, whether Udyam registration predates the contract, whether payment depends on compliance proofs, and pay-when-paid. None can be a blank until a template variable or a risk reads it, so they go to consultation for now.

**"Not sure" has no consumer either.** The schema records which blanks a user marked unsure, but no risk reads that list.

## 4. The back-test

The full table, with the fact that decided each case and a link, is the Cases sheet. The pattern:

- **Captured by the new paragraph (5):** notice period (IOC v Amritsar Gas Service), claim value (Patil Automation), a scope exclusion (Y-Axis v Quasar Media), price before tax (HLK Infrastructure v Ajay Kumar), and a retainer with no written amount or period (Heyday v Voir India).
- **Partly (6):** headcount and shifts, milestone payment, term, and who works where. The paragraph gets the fact only if the user types it or the model reads it.
- **Missed by any paragraph (13):** deductions after a theft (KRBL v SRT Innovision), a rate tied to minimum wages (Ashish Sethi v DIPSAR), undisputed invoices for extra work (PERS v Aavanor), proof of wage payment (Dusters v AIIMS), commission on top of agreed rates (NYKS v Promodome), and similar.

One correction to carry into the library review: Sunkari Tirumala Rao (2025 INSC 92) is a suit between partners under section 69(1), not a firm suing a customer.

## 5. The rewritten paragraph

Nine blanks. Three are typed, one is typed or tapped, five are taps. The names appear as fixed text from the lean inputs.

Provider:

> We are **{your name}**, based in **[city]**. The work we do for **{their name}** is **[what, how many, how often]**. Not included: **[what is left out]**. The work happens **[at their premises · at our own place · online]**. They pay us ₹**[amount, before GST]** per **[month · year · milestone]**, due **[within 15 · 30 · 45 days of invoice]**. The deal runs for **[6 · 12 · 24 · 36 months]**, and either side can end it with **[30 · 60 · 90 days' notice]**.

Recipient: the same, with "The work {their name} does for us is", "at our premises · at their own place", and "We pay them".

"Not sure" is offered on four blanks: what is left out, when payment is due, the term, and the notice period. The draft then uses the pack default and flags it. It is not offered on city, the work, place, amount or unit, because a draft cannot be made without them.

Two choices worth knowing:

- **Notice has nothing preselected.** The v2 ledger showed the silent 60-day default caused most wrong free results.
- **The amount blank says "before GST"** instead of adding a GST blank, because clause 4.1 already fixes fees as exclusive of GST.

**Left out, and where each goes:**

| Fact | Where |
|---|---|
| Entity type, firm registration, MSME status, personal data, sub-contractors, deposit | Quick taps after the paragraph (conditional, so they do not read as sentences) |
| Billing cycle, advance or arrears, court city, support channel and hours, response times, start date, regulated customer | Confirmation card |
| Group companies, guards, the other side's paper, GST registration, conduct questions | After the free result |
| Headcount, deliverable type | No question; the model records them from the work blank |
| The seven facts with no consumer | Consultation |

## 6. Why it might be enjoyable: hypotheses, not findings

Each is a named mechanism built into the prototype. None is tested.

| | Hypothesis | Mechanism | How the prototype does it |
|---|---|---|---|
| H1 | People finish what they can see the end of | Goal gradient | Nine progress segments; the paragraph itself fills in |
| H2 | One decision at a time feels lighter than a form | Progressive disclosure | Each sentence appears only when the last is complete; one blank is active |
| H3 | Taps beat typing on a phone | Lower interaction cost | Five of nine blanks are chips |
| H4 | Instant feedback rewards each step | Immediate reinforcement | The blank settles in colour; "1.5 lakh" becomes ₹1,50,000 |
| H5 | People value what they wrote | Endowment effect | Their words stay on screen as the document |
| H6 | A safe exit keeps people moving | Reduced fear of error | "Not sure" on the four hard blanks |
| H7 | A payoff at the end makes it feel worth it | Curiosity gap | Yearly value and what the notice period is worth, computed on the spot |

H6 cuts both ways: an easy "Not sure" may be overused. The live metrics below watch for that.

## 7. The prototype

One HTML page, phone-first, both roles. It checked out in a headless phone-sized browser for both roles, including a "Not sure" answer and an edit after completion, with no script errors.

What it does not do: call a model, show formal wording, or show risks. A "Tester setup" strip stands in for the four lean inputs. It keeps a test log (seconds per blank, how each was answered, which were "not sure", total time) that the tester can show or copy at the end. The log includes the typed answers, so use test data.

## 8. Evidence plan

The thresholds are my proposals, not industry benchmarks. Change them before you start, not after.

| Check | What it is | Pass | Fail | Who runs it |
|---|---|---|---|---|
| Coverage | Every blank feeds a consumer; every placeholder has a source; every trigger is fed or knowingly deferred | 9 of 9 blanks feed something; 28 of 28 placeholders sourced; every non-"FED" row on the Risks sheet has a written advocate decision | Any blank feeding nothing, or any unreviewed row | First two done here (both pass). The third is yours |
| Back-test | The 25 cases, re-coded | A second lawyer, blind, codes 10 of the 25 and agrees on the deciding fact in at least 8. Every deciding fact is collected or has a written decision to leave it to consultation | Agreement below 8, or any deciding fact with no decision | First pass done here. Re-coding is yours |
| Think-aloud | 5 to 8 small-business owners, own phone, at least 2 recipients and 3 kinds of service | At least 5 of 6 finish unaided; median under 60 seconds; no blank misread by 2 or more people; at least 4 of 6 put a number in the work blank | Any blank misread by 2 or more, or fewer than 4 of 6 finishing unaided | You |
| Blind fill | An independent practising lawyer drafts scope and commercial schedule from 6 filled paragraphs alone, then you compare with what each user says the deal is | No wrong amount, unit, term, notice, payment day, place or party in any deal; a median of 2 or fewer questions per deal; none about a paragraph-level fact | Any guessed or invented commercial term | You, with the lawyer |
| Live metrics | A/B against the v2 opener, at least 300 sessions per arm | Completion at least equal to the opener; median fill under 75 seconds; no blank loses more than 8% of those who reach it; chat re-asks a paragraph fact in under 5% of sessions | Completion below the opener, or any blank above the drop-off line | You |

**What to record in the think-aloud:** total time and seconds per blank (from the test log); every pause over 10 seconds and what they said; any blank they read differently from its meaning; each "Not sure" and why; whether the work answer had a quantity and a frequency without prompting; whether they tried to change an earlier blank; their own words on finishing; and whether they would carry on to the next step.

**Also watch live:** the "Not sure" rate per blank (above 40% means the blank belongs in the chat), and how often users edit a paragraph fact on the card (above 10% means the blank is being misread).

## 9. Decisions for you

| | Decision | Why it matters |
|---|---|---|
| D-10 | Should a "Not sure" answer feed a risk, or only a flag on the card? | It has no consumer today |
| D-11 | Replace the 300-character test in RL2-13 | It fires for almost every provider once the scope is a blank |
| D-12 | May code set "guards" when the work blank names guards or security staff? | RL2-07 cannot reach the free screen otherwise |
| D-13 | Ask recipients about the vendor's MSME status before the result? | RL2-12 and RL2-27 cannot fire on the free screen |
| D-14 | Add template variables for third-party costs and for what counts as "done"? | One coded case turned on the first and three on the second; they are the best candidates for a tenth blank later |

## 10. Files

- `NitiSara-intake-matrix.xlsx`: Read me, Facts, Triggers, Risks, Template, Cases, Sources, Paragraph v3.
- `paragraph-prototype.html`: the clickable prototype.
- This report.

The v2 `intake.yaml`, prompt and chat spec are unchanged. They need updating once you settle the paragraph.
