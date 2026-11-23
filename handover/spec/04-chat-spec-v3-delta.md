# Chat spec: changes from v2 to v3

This is a delta, not a rewritten spec. `docs/04-chat-spec.md` (v2) stays the base until these changes are approved.

## Flow

| Step | v2 | v3 |
|---|---|---|
| 1 | Four pre-chat fields | Unchanged |
| 2 | One free-text opening message | Nine-blank paragraph, shown whole; each blank has an edit box first and chips beside it |
| 3 | Follow-up for a missing required fact | One clarification, only when the scope is vague, with the question written by a model and checked by code; category chips only when the model cannot tell |
| 4 | Up to four quick-tap rows | Up to four rows; group companies and the vendor's Udyam status join when a row is free; the on-site row is gone |
| 5 | Card with one tick | Card in four groups with two ticks, then email and WhatsApp (both required) and the send button |
| 6 | Free three | Free three, plus one fixed "terms still open" line when any blank was "Not sure" |
| 7 | Optional questions after the result | The same, plus two stored-only commercial questions |

## State machine

`PARAGRAPH -> (CLARIFY, at most once) -> QUICK_TAPS -> CARD -> DELIVERY -> RESULT -> AFTER_RESULT`

- `PARAGRAPH` ends when all nine blanks hold a value or "Not sure". Only four blanks accept "Not sure".
- `CLARIFY` is entered when `scope_state == 'vague'` and it has not been entered before in the session.
- `DELIVERY` is the last block of the card: the Basic Contract is sent and the result shown only when both ticks are set and the email and WhatsApp number are valid.
- A typed answer that code cannot read keeps the user's words and is treated as an open term.
- `CARD` cannot be approved until both ticks are set. The second tick exists whenever the group "Standard terms we suggest" is not empty, which today is always, because billing, court city and support channel are card defaults.
- Editing a blank from the card returns to `PARAGRAPH` and clears both ticks.

## Provenance (D-10)

Every slot value carries one of three marks.

| Mark | Meaning | Where it shows |
|---|---|---|
| stated | The user typed or tapped it | "Terms you stated" |
| proposed | NitiSara's standard value, accepted by the second tick | "Standard terms we suggest", and marked in the draft |
| open | The user said "Not sure" and has not accepted a proposal, or no proposal exists | "Not settled yet", and marked in the draft |

A proposed value is never stored or shown as stated. The engine receives `open_terms`. No risk reads it yet.

## No-model fallback

If the model call fails twice, Part A is the user's own words split by `scope_check.split_plain`, category is asked by chips, and the scope check and guards detector still run, because neither needs the model.

## Not yet specified

- How the draft marks a proposed or open term (template wording, advocate).
- The "terms still open" sentence (advocate).
- The WhatsApp consent and privacy line (advocate).
- How "Nothing specific" and an open exclusions answer render in the Schedule (D-2).
- Requirements R-02 to R-05 and stories US-04, US-06, US-13 still describe the v1 flow.
