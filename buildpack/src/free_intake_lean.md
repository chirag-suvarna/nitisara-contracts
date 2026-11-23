# Free intake (lean)

The free draft now needs four answers before the chat starts, and none of them is an address or an ID number. The chat then learns the deal. After that, a few one-tap questions are asked, each only when its answer changes a clause or fires a risk; most users see three to five. Everything else is a default, or a dotted blank that the parties complete on the signed copy.

## The rule

A question stays only if its answer changes a clause of the free draft or fires a risk in Risk Library v2. Identity details fail that test. A contract binds the parties it names who sign it. Addresses, PAN, GSTIN, CIN or LLPIN, DIN and the signatory's designation are not conditions of its validity. The GSTIN belongs on each tax invoice (CGST Rules, 2017, r. 46), not in the agreement, and a DIN identifies a director, not the company. An address matters only for notices, so it sits in the signature block, which clause 9.1 already points to. What does matter is the exact legal name, so both name fields carry helper text.

## Before the chat: four answers

| # | Question shown | Input | Fills |
| --- | --- | --- | --- |
| 1 | Are you providing the service or receiving it? | Two buttons | user\_role (G1) |
| 2 | Your business's name, exactly as on its PAN or GST certificate | Text | provider\_name or customer\_name (B1) |
| 3 | The other side's name, as on its PAN or GST certificate if you know it | Text | The other name (B1) |
| 4 | Email to send the draft to | Email | Delivery. Also pre-fills the user's own email for notices |

Entity type (B2) is read from the name. "Private Limited", "Pvt Ltd", "Limited" or "OPC" means a company; "LLP" means a limited liability partnership. Where the user's own name has none of these, the chat asks probe P1. The other side's type is never asked. Without one of those words it is treated as not a company, and its description is left out.

| Entity type | Description in the party block |
| --- | --- |
| Company | a company |
| LLP | a limited liability partnership |
| Partnership firm | a partnership firm, acting through the partner who signs below |
| Sole proprietorship | a sole proprietorship carried on by the person who signs below as its proprietor |
| Trust or society | a trust or society, acting through the person who signs below |
| Not known | left out, with its comma |

## In the chat: the deal

The chat settles these before it drafts. Where a slot is not settled, the default applies and is shown in the summary that goes out with the draft.

| Slot | Fills | Default if not settled |
| --- | --- | --- |
| What the service is, and what is delivered | C1 services\_description\_legal; G4 service\_category (inferred); scope\_short | None: must be settled |
| What is not included | C2 exclusions\_list | Category chips offered |
| When it starts, and for how long | C8 effective\_date, initial\_term\_months | 12 months |
| Fee: amount, per what, billed how often, before or after the period | F1, F2, F4 fee\_amount, fee\_unit, billing\_frequency, billing\_timing | Amount: none. Monthly, after the period |
| Days to pay an invoice | F5 payment\_days | 30, and never above 45 where provider\_msme |
| Whether uptime is promised, and at what level | D1, D2 sl\_uptime, uptime\_target | No uptime promise |
| How fast problems are answered and fixed | D3 p1 and p2 times | By category |
| How problems are reported, and support and service hours | E1, E2, C5 support\_channels, support\_hours, service\_hours | Email and phone; hours by category |
| Notice to end the agreement without a reason | I4 termination\_notice\_days | 60 days |
| Where the work is done | C3 delivery\_mode | Remote, except facility, staffing and logistics, where it is asked |
| Whether the provider will see personal data of the customer's own customers, staff or users | H1 personal\_data | Must be settled for IT, SaaS, BPO and staffing; otherwise No |
| Which city the user is in, and which city's courts | B5 (city only), J2 court\_city | Courts in the user's city |

## One-tap probes, asked only when relevant

If the chat skips a probe whose condition is met, the risks it drives cannot fire. The trigger test assumes every such probe is asked.

| Probe | Asked when | Answers | Drives |
| --- | --- | --- | --- |
| P1 Entity type | The user's own name has no company or LLP word | Partnership firm / I own it myself / Company or LLP / Trust or society | B2; party description; RL2-01, RL2-03 and the entries that depend on entity type |
| P2 Firm registration | P1 is partnership firm | Registered / Not registered / Not sure | firm\_registered\*; RL2-01 |
| P3 Udyam | Always: providers about themselves, customers about the provider | Yes / No / Not sure | provider\_msme; cl. 4.3 and 4.4; RL2-11, RL2-12, RL2-27 |
| P4 The other side's paper | Always | Has the other side sent its own terms, a purchase order or a master agreement? No / Yes, with arbitration / Yes, no arbitration / Not sure | G5 mode\_msa, po\_or\_vendor\_terms\*; RL2-22 |
| P5 Who the customer is | Always, unless the chat has already made it clear | Bank or NBFC / Insurer / SEBI-registered / Telecom / Government or PSU / Outside India / An individual consumer / None of these | G2, G3: any answer but "None" routes to review |
| P6 Sensitive data or data abroad | H1 is yes | Bank or card details / Health / Biometrics / Passwords / Children's data / May leave India / None | H3, H4; RL2-05 |
| P7 Deposit or bank guarantee | The user is the provider | Has the customer asked for one? Yes / No | security\_asked\*; RL2-09 |
| P8 Group companies | Either name is a company | Will any other company in either group pay for, receive or direct the work? Yes / No | group\_involved\*; RL2-14 |
| P9 Category questions | Facility: security guards? Creative or tech provider: freelancers or sub-contractors? Staffing or BPO customer: is this work core to your business? | Yes / No each | guards, C7 subcontractors, core; RL2-07, RL2-15, RL2-17 |
| P10 GST status | The user is the provider and the annual fee is ₹15 lakh or more | Registered / Not registered | provider\_gst (risk only; no clause depends on it); RL2-25 |

## Not asked: fixed or defaulted

- 30-day cure period (cl. 6.1); 3 missed months in any 6 as the walk-away trigger (cl. 6.3); 48 hours' notice of planned maintenance (cl. 3.3).
- 15 days to dispute an invoice (cl. 4.5); 7 days' notice before suspending for non-payment (cl. 4.6); simple interest at 18% a year on late payment where the provider is not a micro or small enterprise (cl. 4.4).
- Confidentiality for 3 years (cl. 5.1); data incident notice within 4 hours for IT support, SaaS, hosting and software development, 24 hours otherwise (cl. 5.2).
- Liability capped at 12 months' fees, and twice that for breach of clause 5 (cl. 7.2 and 7.3).
- Stamp duty borne by the Customer (cl. 9.8). The state for the stamp duty note in "Before you sign" is taken from the user's city.

## Left blank for signing

These are dotted lines in the draft, completed by the parties on the copy they sign: the place and date of signing (opening line); each party's address for notices; the other side's email for notices (the user's own is pre-filled); the name and designation of each person signing; and, where provider\_msme, the Udyam registration number in clause 4.4. The "Before you sign" box tells the user to fill them in.

## Removed

| Old field | Why it went |
| --- | --- |
| B3 CIN or LLPIN | Changes no clause and fires no risk |
| B4 Name of proprietor or signing partner | The signature line identifies them; the party description refers to the person who signs below |
| B5 Full address with state and PIN | Only the city is used (courts, stamp duty note). The address is a signing blank |
| B6 GST status and GSTIN | Clause 4.1 now works whether or not the provider is registered |
| B7 Signatory name and designation | Signing blank. The Authority note in "Before you sign" stays |
| B8 Address and email for notices | Signing blank, except the user's own email |
| B9 micro or small category, and Udyam number | P3 asks only yes, no or not sure. The number is a signing blank |
| B10 Provider's line of business | The free draft has no recital that uses it |
| J4 Place, state and date of signing | Signing blanks. The state for the stamp duty note comes from the user's city |
| PAN and DIN | Never part of the agreement. A customer deducting TDS will ask for the provider's PAN separately |

## Effect on the risk library

Every live trigger in Risk Library v2 still has its input. Entity type comes from the name or P1 (RL2-01, RL2-03, RL2-24, RL2-26 to RL2-28 and RL2-31), and whether the customer is a company comes from its name (RL2-23). Firm registration comes from P2 (RL2-01), Udyam status from P3 (RL2-11, RL2-12 and RL2-27), and GST status from P10 (RL2-25). The user's city comes from the chat (RL2-21). The deal slots feed the entries that turn on category, fee, term, notice, place of work, uptime and personal data, including most of RL2-29 to RL2-40. Probes P4 to P9 feed RL2-05, RL2-07, RL2-09, RL2-14, RL2-15, RL2-17 and RL2-22. The old flag R19, on the signatory's designation, can no longer fire, which matches the v1 decision to drop that risk (RL-09).
