# Risk Library v3: client wording and ranking

This tab holds what the client reads for each of the 38 live risks, and the order they are shown in. Every risk keeps its ID from Risk Library v2, where its trigger, law, limits and fix stay unchanged. Each risk is one plain sentence: **If** the other side does something, **and** the client does something that leaves them exposed, **then** this is what the law lets happen. The free screen shows only risks where the other side is the actor. The client's own legal duties come last, in a separate section of the paid list.

## How the list is ordered

1. **Group.** Risks where the other side is the actor come first. The client's own legal duties come after all of them, and never appear on the free screen.
2. **Harm tier, within the first group.** Tier A: the loss can exceed the whole deal (penalties, personal assets, third-party claims, other people's wages). Tier B: up to the whole value of the contract. Tier C: part of the contract.
3. **Within a tier:** Critical before Serious before Notable, then the larger rupee figure first.
4. **Tailoring.** Where the chat has shown that the client does not behave the way the middle clause assumes, that risk moves to the bottom of its tier (see the last section).

The free screen shows the first three. Every test business in the trigger test has at least four risks in the first group, so the free screen never needs a duty to fill it. If a deal ever produces fewer than three, the screen shows only those.

| ID | Group | Tier | Rupees used for ranking |
|---|---|---|---|
| RL2-01 | Other side | B | contract_value |
| RL2-02 | Other side | B | contract_value |
| RL2-03 | Other side | A | super_cap_amount |
| RL2-04 | Other side | A | ₹250 crore penalty ceiling |
| RL2-05 | Other side | A | ₹200 crore penalty ceiling (customer); super_cap_amount (provider) |
| RL2-06 | Other side | A | annual_fee_value |
| RL2-07 | Other side (customer); own duty (provider) | C | gst_on_fee |
| RL2-09 | Other side | B | contract_value |
| RL2-11 | Other side | C | credit_exposure |
| RL2-12 | Other side | C | annual_fee_value |
| RL2-13 | Other side | C | monthly_fee |
| RL2-14 | Other side | B | contract_value |
| RL2-15 | Other side | B | contract_value |
| RL2-16 | Other side | A | cap_amount |
| RL2-17 | Other side | A | annual_fee_value |
| RL2-18 | Other side | C | monthly_fee |
| RL2-19 | Other side | C | monthly_fee |
| RL2-20 | Other side | B | walkaway_loss |
| RL2-21 | Other side | C | monthly_fee |
| RL2-22 | Other side | C | monthly_fee |
| RL2-23 | Other side | C | credit_exposure |
| RL2-24 | Own duty | | |
| RL2-25 | Own duty | | |
| RL2-26 | Own duty | | |
| RL2-27 | Own duty | | |
| RL2-28 | Own duty | | |
| RL2-29 | Other side | C | credit_exposure |
| RL2-30 | Own duty | | |
| RL2-31 | Other side | B | cap_amount |
| RL2-32 | Other side | A | cap_amount |
| RL2-33 | Other side | B | contract_value |
| RL2-34 | Other side | C | monthly_fee |
| RL2-35 | Other side | C | monthly_fee |
| RL2-36 | Other side | C | monthly_fee |
| RL2-37 | Other side | C | monthly_fee |
| RL2-38 | Other side (customer); own duty (provider) | B | contract_value |
| RL2-39 | Other side | B | contract_value |
| RL2-40 | Other side | A | annual_fee_value |

New values: contract_value = monthly_fee × initial_term_months. walkaway_loss = monthly_fee × (initial_term_months − 2) − notice_cost, the contract lost if the other side gives notice at the start of month three. gst_on_fee = annual_fee_value × 18%.

## The other side as the actor

### RL2-01 · If {{other_party_name}} does not pay, you cannot sue

- **Shown to:** a user whose own business is an unregistered partnership firm.
- **Client sees (provider):** "If {{customer_name}} delays or stops payment, and you keep working because it says the money is coming, then you cannot file a suit to recover what it owes, because {{user_party_name}} is an unregistered partnership firm. Section 69(2) of the Partnership Act bars the suit, and registering later does not fix it (The Chennai Law Firm v Reyvish Associates, SC, 2025)."
- **Client sees (customer):** "If {{provider_name}} fails to deliver or keeps money you paid in advance, and you paid on the strength of its promises, then you cannot file a suit to recover it, because {{user_party_name}} is an unregistered partnership firm. Section 69(2) of the Partnership Act bars the suit, and registering later does not fix it (The Chennai Law Firm v Reyvish Associates, SC, 2025)."
- **Tailored "and":** keeps_working_when_unpaid.

### RL2-02 · You pay {{provider_name}}, but it owns what you paid for

- **Shown to:** customer.
- **Client sees:** "If {{provider_name}} reuses your work or sells it to your competitor, and you pay ₹{{contract_value}} without a signed transfer of ownership, then {{provider_name}} owns it. Copyright moves only by a signed written assignment, and you may only have a right to use the work (Copyright Act, ss. 17 and 19; Pine Labs v Gemalto, Del HC, 2011)."

### RL2-03 · A claim by {{customer_name}} can reach your personal assets

- **Shown to:** provider that is a sole proprietor or partnership firm.
- **Client sees:** "If {{customer_name}} brings a claim against you for a breach of confidentiality or data, and you run the business as a {{user_entity_type}}, then a successful claim can be recovered from your personal assets, up to about ₹{{super_cap_amount}}, including lost profit. A proprietorship is only a trade name for its owner, and each partner is liable for all of the firm's debts (free draft cl. 7.3; Partnership Act s. 25; Ashok Transport Agency v Awadhesh Kumar, SC, 1998)."

### RL2-04 · If {{provider_name}} leaks your data, the penalty is yours

- **Shown to:** customer sharing personal data.
- **Client sees:** "If {{provider_name}} suffers a breach of the personal data you give it, and you hand the data over on its word that it is secure, then from May 2027 you face the penalty, up to ₹250 crore, because the law makes you responsible for your vendor whatever the contract says. Your claim against {{provider_name}} stops at about ₹{{super_cap_amount}} (DPDP Act s. 8(1) and (5) and Schedule; free draft cl. 7.3)."
- **Tailored "and":** checked_data_security.

### RL2-05 · Sensitive data in this deal can cost you crores

- **Shown to:** both, where the data includes {{sensitive_data_categories}}, children's data, or data leaving India.
- **Client sees (customer):** "If {{provider_name}} mishandles the {{sensitive_data_categories}} or moves your data outside India, and you share it without checking how and where it will be held, then from May 2027 you answer for it, with penalties of up to ₹250 crore for failed security safeguards and up to ₹200 crore for breaking the rules on children's data (DPDP Act ss. 8, 9 and 16, and Schedule)."
- **Client sees (provider):** "If {{customer_name}} hands you {{sensitive_data_categories}} without the consents the law requires, and you process it on its instructions without asking, then the affected people can claim compensation from you if your security was negligent, while section 43A of the IT Act remains in force, and no limit in this contract binds them (IT Act s. 43A; SPDI Rules, 2011)."
- **Tailored "and":** checked_data_security (customer).

### RL2-06 · If {{provider_name}} skips its workers' dues, you pay them

- **Shown to:** customer with the provider's workers on its premises.
- **Client sees:** "If {{provider_name}} does not pay the wages, provident fund or ESI of the workers it places with you, and you keep paying its invoices without asking for proof that they were paid, then you must pay those dues yourself and try to recover them from {{provider_name}} afterwards (OSH Code s. 55(3); Code on Social Security ss. 17 and 31; BSNL, Cal HC, 2019)."
- **Tailored "and":** checks_contractor_compliance.

### RL2-07 · An unlicensed guard agency leaves the tax and the trouble with you

- **Shown to:** customer, in a facility deal with security guards. (The provider's version is under own duties.)
- **Client sees:** "If {{provider_name}} supplies guards without a licence under the Private Security Agencies (Regulation) Act, or charges GST on its invoice that the law says you must pay, and you engage it without checking its licence or its GST status, then you are relying on an agency committing an offence, and if it is not a company and you are GST-registered, you still owe the 18% GST on its fees yourself under reverse charge (PSARA ss. 4 and 20; Notification 13/2017-Central Tax (Rate), entry 14)."

### RL2-09 · {{customer_name}} can cash your bank guarantee before any dispute is decided

- **Shown to:** provider asked for a guarantee or deposit.
- **Client sees:** "If {{customer_name}} invokes your bank guarantee over a complaint about your work, and you give an unconditional guarantee, as banks usually issue them, then the bank must pay on demand, and a court will stop it only for egregious fraud or irretrievable injustice (U.P. State Sugar Corporation v Sumac International, SC, 1997; Himadri Chemicals v Coal Tar Refining, SC, 2007)."

### RL2-11 · If {{customer_name}} pays late, you may have no fast way to collect

- **Shown to:** provider not registered on Udyam, or not sure.
- **Client sees:** "If {{customer_name}} pays months late, and you have not registered on Udyam before signing, then you may lose the MSME protections: payment within 45 days, compound interest at about {{msme_rate}}% a year, and recovery through the MSME Facilitation Council instead of a slow civil suit. Courts have refused them for work done before registration, though the Supreme Court has referred the question to a larger bench (Silpi Industries, SC, 2021; NBCC v State of West Bengal, SC, 2025)."
- **Tailored "and":** keeps_working_when_unpaid.

### RL2-12 · {{provider_name}}'s MSME status lets it override your contract

- **Shown to:** customer whose provider is a micro or small enterprise.
- **Client sees:** "If {{provider_name}} takes a payment dispute to the MSME Facilitation Council, and you hold back payment beyond 45 days of accepting the work, then the Council decides the case in its own forum whatever your contract says, compound interest at about {{msme_rate}}% a year runs on the delay, and you must deposit 75% of any award before you can challenge it (MSMED Act ss. 15 to 19; Goodyear India v Norton Intech, SC, 2012; Gujarat State Civil Supplies v Mahakali Foods, SC, 2022)."

### RL2-13 · {{customer_name}} can get extra work from you for free

- **Shown to:** provider with a short scope or paid by milestones.
- **Client sees:** "If {{customer_name}} asks for extra work or refuses to sign off a milestone, and you do the extra work on a call or WhatsApp request without a written price, then you may not be paid for it, because clause 1.2 covers only work agreed in writing, and courts refuse separate claims where a contract already covers the work (Sports Authority of Assam v Larsen and Toubro, Gau HC, 2022; MTNL v Tata Communications, SC, 2019)."
- **Tailored "and":** extra_work_agreed_how.

### RL2-14 · A group company can avoid paying you, or drag you into its dispute

- **Shown to:** both, where another group company will be involved.
- **Client sees:** "If the group company that will {{group_role}} stops paying or turns the deal into a dispute, and you deal with it directly while only the signing company is bound, then your claim lies only against the company that signed, which may not have the money, and in an arbitration a company that never signed can still be brought in (ASF Buildtech v Shapoorji Pallonji, SC, 2025; Cox and Kings v SAP India, SC, 2023)."

### RL2-15 · Your freelancers own what you are selling to {{customer_name}}

- **Shown to:** provider using freelancers in creative or tech work.
- **Client sees:** "If {{customer_name}} demands proof that it owns the work, or a freelancer you used claims it, and you used freelancers without written copyright assignments, then each freelancer owns the part they made, and you cannot pass to {{customer_name}} rights you never received (Copyright Act ss. 17 and 19(1); Shakti Sagar v The Delhi Law House, Del HC, 2026)."

### RL2-16 · If {{provider_name}}'s service fails, you recover at most ₹{{cap_amount}}

- **Shown to:** customer in a business-critical service, or with an annual fee of ₹6 lakh or more.
- **Client sees:** "If {{provider_name}}'s service fails and your business loses sales, and you run your business on the service without a fallback, then you can recover at most about ₹{{cap_amount}}, nothing for lost profit, and no automatic fee reduction, because courts enforce signed limits as written (free draft cl. 7.1 and 7.2; Bharathi Knitting v DHL, SC, 1996)."
- **Tailored "and":** dependence_on_service.

### RL2-17 · {{provider_name}}'s workers can become your employees

- **Shown to:** customer, for staffing or BPO work that is core to its business.
- **Client sees:** "If {{provider_name}} supplies workers for your core business, and your managers direct and supervise them like your own staff, then the arrangement can be treated as a sham and the workers as your employees, with every obligation an employer carries (OSH Code s. 57; Steel Authority of India v National Union Waterfront Workers, SC, 2001)."
- **Tailored "and":** who_supervises_workers.

### RL2-18 · {{customer_name}} can hire away your people

- **Shown to:** provider placing people on the work.
- **Client sees:** "If {{customer_name}} offers jobs to the people you put on this work, and you place your best people on its premises or projects for months, then they can leave you and join {{customer_name}} the day their notice ends, and a court will not stop them (Varun Tyagi v Daffodil Software, Del HC, 2025; Contract Act s. 27)."
- **Tailored "and":** key_people_on_site.

### RL2-19 · Your WhatsApp proof may not count in court

- **Shown to:** both, where problems and approvals go through WhatsApp.
- **Client sees:** "If {{other_party_name}} denies a complaint, an approval or a promise, and you have it only in WhatsApp chats, then the chats cannot be read as evidence without a certificate under section 63(4) of the Bharatiya Sakshya Adhiniyam, and a notice sent on WhatsApp is not valid under clause 9.1 (Dell International Services v Adeel Feroze, Del HC, 2024)."
- **Tailored "and":** how_followups_happen.

### RL2-20 · {{customer_name}} can walk away in {{termination_notice_days}} days

- **Shown to:** provider with a short notice period on a long term.
- **Client sees:** "If {{customer_name}} ends the contract on {{termination_notice_days}} days' notice in month three, and you hire or commit people for the full {{initial_term_months}} months, then you are paid only for the work done and the notice period, and lose about ₹{{walkaway_loss}} of the contract. A court will not award more, even if the termination was wrongful (IOC v Amritsar Gas Service, SC, 1990)."
- **Tailored "and":** hiring_for_contract.

### RL2-21 · Any case against {{other_party_name}} happens in {{court_city}}

- **Shown to:** both, where the court city is not the user's city.
- **Client sees:** "If {{other_party_name}} breaks the contract and you have to sue, and you agree to the courts at {{court_city}} while your business is in {{user_city}}, then you must file and fight the case in {{court_city}}, and the courts in your own city will turn you away (Swastik Gases v Indian Oil Corporation, SC, 2013)."

### RL2-22 · {{other_party_name}}'s paper lets it choose who decides your dispute

- **Shown to:** both, where the other side's terms contain an arbitration clause.
- **Client sees:** "If {{other_party_name}} appoints its own arbitrator under its terms, and you sign its purchase order or agreement without changing the arbitration clause, then you must go to court to remove that arbitrator before your case can begin. A clause letting one side appoint alone is invalid, but undoing it costs time and money (Perkins Eastman v HSCC, SC, 2019; CORE v ECI-SPIC-SMO-MCML, SC, 2024)."

### RL2-23 · If {{customer_name}} goes under, you are paid last

- **Shown to:** provider billing a company after the work, with ₹2 lakh or more at risk.
- **Client sees:** "If {{customer_name}} stops paying and becomes insolvent, and you keep working while invoices are overdue, then about ₹{{credit_exposure}} can be lost, the insolvency proceedings freeze your recovery, and unpaid suppliers are paid after secured lenders, workers and the government (IBC ss. 14 and 53; Mobilox Innovations v Kirusa Software, SC, 2017)."
- **Tailored "and":** keeps_working_when_unpaid.

### RL2-29 · Promises of payment can cost you the whole debt

- **Shown to:** every provider.
- **Client sees:** "If {{customer_name}} keeps saying payment is coming next week, and you keep chasing on calls and WhatsApp without getting a signed acknowledgment of the amount due, then each unpaid invoice becomes unrecoverable three years after it fell due. Reminders do not extend that time (Limitation Act ss. 3, 18 and 19)."
- **Tailored "and":** how_followups_happen.

### RL2-31 · One claim by {{customer_name}} can wipe out years of profit

- **Shown to:** provider that is a company or LLP.
- **Client sees:** "If {{customer_name}} brings a claim for a failure in your service, and you price the deal on a normal margin, then you can be liable for up to ₹{{cap_amount}}, or ₹{{super_cap_amount}} for a breach of confidentiality or data. That is a year's fees, not a year's profit (free draft cl. 7.2 and 7.3; Bharathi Knitting v DHL, SC, 1996)."

### RL2-32 · If {{provider_name}}'s work gets you sued, you pay

- **Shown to:** customer of creative, tech or consulting work, or with the provider's staff on site.
- **Client sees:** "If {{provider_name}}'s work infringes someone else's copyright, or its staff injure someone at your premises, and you use or publish the work without a promise from {{provider_name}} to cover such claims, then the claim is made against you, and you can recover from {{provider_name}} only your proven loss, within the ₹{{cap_amount}} limit (Contract Act ss. 73 and 124; Copyright Act s. 51)."

### RL2-33 · At the end, {{provider_name}} can delete your data

- **Shown to:** customer of SaaS, IT support, BPO or software work.
- **Client sees:** "If {{provider_name}} deletes your records when the contract ends, or offers them back only for a fee, and you keep your business data only on its system, then nothing in this agreement makes it return the data rather than delete it, help you move, or keep the service running while you switch (free draft cl. 5.2 and 6.4)."
- **Tailored "and":** keeps_own_copy.

### RL2-34 · {{provider_name}} can hand your work to people you never chose

- **Shown to:** customer of tech, creative, consulting or BPO work.
- **Client sees:** "If {{provider_name}} passes your work and your data to sub-contractors you never approved, and you share confidential material assuming its own team will do the work, then it is allowed to, because the Contract Act lets a provider use a competent substitute unless the work is personal by nature, and this draft does not stop it (Contract Act s. 40)."

### RL2-35 · Your costs can rise, but your fee cannot

- **Shown to:** provider in a labour-heavy category, or on a term of 24 months or more.
- **Client sees:** "If {{customer_name}} refuses to raise the fee when wages, fuel or other costs go up, and you commit to {{initial_term_months}} months at a fixed price, then you carry the whole increase, because a rise in costs does not release you from the contract (Energy Watchdog v CERC, SC, 2017; Alopi Parshad & Sons v Union of India, SC, 1960)."

### RL2-36 · {{provider_name}} holds the records that prove its failures

- **Shown to:** customer with uptime or business-critical service levels.
- **Client sees:** "If {{provider_name}} denies that it missed a service level, and you report problems informally without keeping your own record, then you must prove the miss in court, while the system logs that show it are in {{provider_name}}'s hands (Bharatiya Sakshya Adhiniyam s. 104)."
- **Tailored "and":** how_followups_happen.

### RL2-37 · After three years, {{other_party_name}} may be free to use your confidential information

- **Shown to:** both, in software, SaaS or consulting.
- **Client sees:** "If {{other_party_name}} uses your source code, pricing, plans or customer lists after the agreement ends, and you share them believing they are protected for good, then the contractual protection ends three years later, and after that you must prove a duty of confidence in equity, which is harder and uncertain (free draft cl. 5.1; John Richard Brady v Chemical Process Equipments, Del HC, 1987)."

### RL2-38 · {{provider_name}}'s borrowed images, fonts or code can get you sued

- **Shown to:** customer, in agency or software work. (The provider's version is under own duties.)
- **Client sees:** "If {{provider_name}} uses images, fonts, music, templates or code without the right licence, and you publish the work believing it is cleared, then the owner can sue you as well as {{provider_name}}, and your recovery from {{provider_name}} stops at ₹{{cap_amount}} (Copyright Act s. 51; free draft cl. 7.2). [If software] Some open-source licences also require you to release your own source code if you distribute software built on them."
- **Tailored "and":** reviews_before_publishing.

### RL2-39 · Misleading ad claims can land on you, whoever wrote them

- **Shown to:** both, in agency work.
- **Client sees (customer):** "If {{provider_name}} writes ad claims you cannot prove, and you approve the ads without checking the evidence, then the CCPA can order the ad withdrawn and impose penalties, and as the business that caused the ad you can be prosecuted, with up to two years in prison and a fine of up to ₹10 lakh (Consumer Protection Act ss. 21 and 89; CCPA Guidelines, 2022)."
- **Client sees (provider):** "If {{customer_name}} gives you claims for its ads that it cannot prove, and you run them without asking for the evidence, then the CCPA guidelines hold the advertising agency to the same duty to make sure the claims are true, and {{customer_name}} will look to you when it is penalised (CCPA Guidelines, 2022, guideline 12)."
- **Tailored "and":** reviews_before_publishing (customer).

### RL2-40 · If {{provider_name}} loses your goods, the law caps what you get back

- **Shown to:** customer of logistics or delivery.
- **Client sees:** "If {{provider_name}} loses or damages your goods in transit, and you hand them over without declaring their value in the goods forwarding note, then its liability is limited by law to ten times the freight, and you cannot sue at all unless you give written notice within 180 days of booking (Carriage by Road Act ss. 10 and 16; Carriage by Road Rules, 2011, r. 12)."

## Your own legal duties in this deal

These follow a shorter form: **If** you do or omit something, **then** this is what the law does. They are shown after every risk in the first group.

### RL2-07 (provider) · Guards without a licence are an offence

- **Client sees:** "If you supply security guards without a licence under the Private Security Agencies (Regulation) Act in each state where you work, then you commit an offence punishable with up to a year in prison and a fine of up to ₹25,000. If your business is not a company, your GST-registered customer pays the GST on your fees under reverse charge, so your invoice must not charge it (PSARA ss. 4 and 20)."

### RL2-24 · Paying without deducting TDS makes the tax yours

- **Client sees:** "If you pay {{provider_name}} without deducting TDS, or deposit it late, then you owe that tax yourself, with interest of 1% a month for not deducting or 1.5% a month for depositing late, and 30% of the fee is disallowed as a business expense (Income-tax Act, 2025, ss. 35, 393 and 398)."

### RL2-25 · Late GST registration comes out of your fees

- **Client sees:** "If your turnover crosses ₹20 lakh (₹10 lakh in some states) and you do not apply for GST registration within 30 days, then you pay the GST on your earlier invoices from your own fees, with interest and a penalty of at least ₹10,000 (CGST Act ss. 22, 25 and 122)."

### RL2-26 · Holding an invoice for 180 days costs you the GST credit

- **Client sees:** "If you hold back payment of a {{provider_name}} invoice for more than 180 days, then you must reverse the GST credit you claimed on it, with interest, until you pay (CGST Act s. 16(2))."

### RL2-27 · Late payment to an MSME supplier must be reported

- **Client sees:** "If you leave any payment to {{provider_name}} unpaid more than 45 days after accepting the work, then your company must report it to the Registrar of Companies in MSME Form I, and failing to file carries penalties for the company and its officers (Companies Act s. 405; MSME Form I Order, 2019)."

### RL2-28 · A cyber incident must be reported within six hours

- **Client sees:** "If a cyber incident hits your systems or data, including through {{other_party_name}}, and you do not report it to CERT-In within six hours, then the failure is punishable with up to a year in prison, a fine of up to ₹1 crore, or both (IT Act s. 70B(7); CERT-In Directions, 2022)."

### RL2-30 · A suit without mediation is thrown out

- **Client sees:** "If you file a suit over this agreement without first applying for mediation under section 12A of the Commercial Courts Act, then the court will reject it, and you start again months later (Patil Automation v Rakheja Engineers, SC, 2022; Dhanbad Fuels v Union of India, SC, 2025)."

### RL2-38 (provider) · Unlicensed material makes you an infringer

- **Client sees:** "If you use images, fonts, music, templates or code outside their licence terms, then you and {{customer_name}} can both be sued, and doing it knowingly is a criminal offence punishable with six months to three years in prison, which the police can act on without a warrant (Copyright Act ss. 51 and 63; Knit Pro International v State of NCT of Delhi, SC, 2022)."

## Tailoring the "and" clause from the chat

The middle clause describes what the client does that leaves them exposed. By default it describes typical conduct. The chat can learn the client's actual conduct, either from what they write in their own words or from a short question asked after the probes. At most three conduct questions are asked in one chat, and only for slots linked to risks that have already fired.

The rule for each slot:

1. **Confirmed.** The client's answer matches the conduct. The clause becomes "and, as you told us, you ..." in the client's terms.
2. **Unknown.** The slot was not asked or not answered. The default clause is used.
3. **Contradicted.** The client says they do the opposite. The clause becomes "and you ever ..." (for example, "and you ever keep working while a payment is late"), and the risk moves to the bottom of its tier. The risk still shows, because the exposure exists while the draft and the law stay as they are.

| Slot | How the chat learns it | Confirmed clause | Risks |
|---|---|---|---|
| keeps_working_when_unpaid | "If a payment is late, what do you usually do?" Keep working and follow up / Pause the work / It depends | "and, as you told us, you usually keep working while a payment is late" | RL2-01, RL2-11, RL2-23 |
| how_followups_happen | "How do you usually chase a late payment or a problem?" Calls and WhatsApp / Email / Formal letter | "and, as you told us, you chase on calls and WhatsApp" | RL2-19, RL2-29, RL2-36 |
| extra_work_agreed_how | "When the client asks for something extra, how is it agreed?" On a call or WhatsApp / By email with a price / We usually just do it | "and, as you told us, extra work is usually agreed on a call or WhatsApp" | RL2-13 |
| hiring_for_contract | "Will you hire or move anyone specifically for this contract?" Yes / No | "and, as you told us, you are hiring for this contract" | RL2-20 |
| key_people_on_site | "Will your senior people work closely with the client's team?" Yes / No | "and, as you told us, your senior people will work closely with its team" | RL2-18 |
| checked_data_security | "Have you seen how and where the vendor will store your data?" Yes / No | "and, as you told us, you have not seen how or where it will store the data" | RL2-04, RL2-05 |
| checks_contractor_compliance | "Do you check each month that the contractor has paid its workers' wages, PF and ESI?" Yes / No | "and, as you told us, you do not check its payments to the workers" | RL2-06 |
| dependence_on_service | "If this service stopped for a day, what would happen to your business?" We would stop / We would manage / Little effect | "and, as you told us, your business stops when the service stops" | RL2-16 |
| who_supervises_workers | "Who gives the contractor's workers their daily instructions?" Our managers / The contractor's supervisor | "and, as you told us, your managers give them their daily instructions" | RL2-17 |
| keeps_own_copy | "Do you keep your own copy of the data held on this system?" Yes / No | "and, as you told us, your data is kept only on its system" | RL2-33 |
| reviews_before_publishing | "Do you check the agency's work and its claims before it goes live?" Yes / No | "and, as you told us, you do not check the work before it goes live" | RL2-38, RL2-39 |

A question is asked only if its risk has fired and the answer could change the clause. For a typical deal, that means one to three conduct questions. They are chat questions, not form fields, and the lean intake stays at four answers before the chat.
