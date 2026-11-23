# 07 · Lawyer console

Staff-only part of the app, for the advocates who deliver the consultation (₹999) and the reviewed contract (₹5,000). Sign-in: staff accounts only, through the identity provider Chirag chooses, with two-factor authentication required (ASSUMPTION). Roles: advocate (own and unassigned matters), admin (everything, plus refunds and rule pack releases).

## 1. Queue

One list of matters, sorted by `due_at` ascending, with filters by status, product and assignee. Each row: product, client business name, other side, category, top risk title, status, due time (shown red when under 4 working hours), assignee. An advocate can claim an unassigned matter.

## 2. Matter states

```mermaid
stateDiagram-v2
  [*] --> NEW: order PAID
  NEW --> CONFLICT_CHECK_FAILED: advocate finds a conflict
  NEW --> ACCEPTED: conflict check passed
  CONFLICT_CHECK_FAILED --> CANCELLED: refund issued
  ACCEPTED --> SCHEDULED: consultation time set
  SCHEDULED --> CLOSED: call held, notes saved
  ACCEPTED --> IN_REVIEW: reviewed contract work starts
  IN_REVIEW --> DELIVERED: revised .docx uploaded
  DELIVERED --> REVISION_REQUESTED: client request (revisions_used < 2)
  REVISION_REQUESTED --> DELIVERED: revision uploaded (revisions_used + 1)
  DELIVERED --> CLOSED: client accepts, or 14 days with no request
  NEW --> CANCELLED: refund or upgrade
  ACCEPTED --> CANCELLED: refund or upgrade
  SCHEDULED --> CANCELLED: refund or upgrade
```

The **conflict check** is mandatory before ACCEPTED: the console shows both party names and searches earlier matters for either name. The advocate records that the check was done. ASSUMPTION: the 14-day auto-close is a proposal (OI-04).

## 3. Turnaround

Turnaround was not decided in the chat (OI-04). The app stores a configurable target per product and step, in working hours (Monday to Saturday, 10:00 to 19:00 IST, excluding public holidays: ASSUMPTION):

| Step | Default target (ASSUMPTION) |
|---|---|
| Consultation: NEW to SCHEDULED | 16 working hours |
| Reviewed contract: NEW to DELIVERED | 27 working hours (3 working days) |
| Each revision: REVISION_REQUESTED to DELIVERED | 18 working hours (2 working days) |

`due_at` is recomputed on every transition into a timed state. The client sees the promised date; the queue shows the internal due time.

## 4. Case file

Everything the advocate needs on one screen, read-only except notes and uploads:

1. **Parties:** both names as typed, entity types (derived, with how they were derived), the user's side, city, court city.
2. **Deal:** every settled slot with its source (free text, chips, typed or default) and the defaults used.
3. **Chat transcript:** the full chat, including the scope rewrite and whether the user edited it.
4. **Probe and conduct answers.**
5. **Risks:** the full ranked list as the client saw it, each with tier, severity, the rendered text, limits, fix, the law line, and the authority status (settled, recent, interim, prospective, referred, new statute). Non-settled statuses are highlighted, because those are the points the advocate must re-check before advising.
6. **Free draft:** the .docx the client received.
7. **The other side's paper:** if P4 was yes, an upload slot for the client to add it (contract review of that paper is a separate service; the advocate sees it only as context).
8. **Pack version and audit record ID** (docs/08), so the advocate knows exactly which wording the client saw.
9. **History:** every transition, note, upload and email.

## 5. Delivery

- Reviewed contract: upload a .docx (and optionally a PDF). The client gets an email with a magic link to the matter, the file, and the number of revisions left.
- Revision: the client writes comments in the matter view; the advocate sees them in the case file and uploads the next version.
- Consultation: the advocate sets the time and a call link; the client gets the invite; after the call, private notes are saved to the matter (not shown to the client).

## 6. Not in the console (v1)

Billing of advocates, timesheets, a document editor (advocates edit in Word and upload), chat with the client (email only), and contract review of the other side's paper.
