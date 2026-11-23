# 06 · Payments and credit

Payment gateway: Cashfree Payments, PG API version `2025-01-01` (sandbox `https://sandbox.cashfree.com/pg`, production `https://api.cashfree.com/pg`). Facts about Cashfree below come from Cashfree's product documentation, searched on 7 Nov 2026; re-check them against the current API reference before building.

**Blocker (OI-02):** who sells the paid tiers and who invoices them (NitiSara the company, or the advocate) is not settled. Bar Council rules on fee-sharing and solicitation bear directly on it. The payments code can be built against the sandbox, but no paid tier goes live until this is answered and the Cashfree merchant account is in the name of the right seller.

## 1. Products

| Code | Name | List price (₹) | Creates a matter | Creates a credit | Entitlement |
|---|---|---|---|---|---|
| RISK_LIST | Full risk list | 200 | no | yes | RISK_LIST on the result |
| CONSULTATION | Consultation with an advocate | 999 | yes | yes | CONSULTATION |
| REVIEWED_CONTRACT | Reviewed contract, 2 revisions | 5,000 | yes | no (top tier) | REVIEWED_CONTRACT; also RISK_LIST |

Buying CONSULTATION or REVIEWED_CONTRACT also grants RISK_LIST for that result, so a client never pays for the list after paying for more.

## 2. Credit rules

These rules turn "credit carried 30 days" into code. Rules marked ASSUMPTION were not settled in the chat and are listed as OI-05.

- **C-1 What becomes credit.** When an order is paid, a credit is created equal to the order's **list price** (cash paid plus any credit applied to it). So ₹200, then ₹999 (paying ₹799), leaves a ₹999 credit, not ₹799.
- **C-2 Expiry.** The day of payment is day 1 in IST. The credit can be used up to 23:59:59 IST on day 30, and is EXPIRED from 00:00 IST on day 31. Paid on 1 Nov 2026: usable through 30 Nov; expired on 1 Dec.
- **C-3 Rolling.** A credit created by an order that itself used credit gets a fresh 30 days from the new payment. ASSUMPTION.
- **C-4 Scope.** Credits belong to the client (email), and apply to any of their results. ASSUMPTION; the alternative is per-result.
- **C-5 Upward only.** Credit applies only to a product with a higher list price than the product that created it. It never pays for the same or a lower tier, and it is never paid out as cash.
- **C-6 One credit at a time.** Apply the single live credit with the highest amount; credits do not stack (C-1 already carries the earlier amount forward).
- **C-7 Reservation.** Applying a credit to an order reserves it for the order's life (30 minutes). If the order is paid, the reservation is consumed, even if the credit's expiry passed meanwhile. If the order fails or expires, the reservation is released.
- **C-8 Zero payable.** If credit covers the whole price, the order is PAID at once with no Cashfree order.

## 3. Order state machine

```mermaid
stateDiagram-v2
  [*] --> CREATED: POST /orders (credit reserved)
  CREATED --> PAID: payable == 0
  CREATED --> PENDING: Cashfree order created
  PENDING --> PAID: verified SUCCESS webhook + GET order shows PAID
  PENDING --> FAILED: FAILED webhook and order expired with no success
  PENDING --> EXPIRED: order_expiry_time passed, no success
  PAID --> REFUND_PENDING: admin refund
  REFUND_PENDING --> REFUNDED: refund SUCCESS, full
  REFUND_PENDING --> PARTIALLY_REFUNDED: refund SUCCESS, partial
  REFUND_PENDING --> PAID: refund FAILED
  FAILED --> [*]
  EXPIRED --> [*]
```

A FAILED webhook does not end an order by itself: Cashfree notes that a customer may retry, so webhooks can arrive as FAILED, then PENDING, then SUCCESS. The order is marked FAILED only when it has expired with no success.

## 4. Credit state machine

```mermaid
stateDiagram-v2
  [*] --> LIVE: order paid (C-1)
  LIVE --> USED: fully applied and consumed
  LIVE --> EXPIRED: 00:00 IST day 31
  LIVE --> REVOKED: source order refunded
  USED --> LIVE: consuming order refunded, before original expiry (R-3)
  USED --> EXPIRED: consuming order refunded, after original expiry (R-3)
```

PARTLY_USED exists in the schema for a future rule; under C-6 a credit is always used whole.

## 5. Flows

### 5.1 Create the order

1. Client calls `POST /v1/quotes` and sees list price, credit applied and amount payable.
2. Client calls `POST /v1/orders` with `Idempotency-Key`, product, result ID and phone (Cashfree requires `customer_phone`; this is the first time the app asks for it).
3. Server, in one database transaction: refuse if an order for this product and result is PAID or PENDING; pick the credit (C-5, C-6); insert the order with `list_price`, `credit_applied`, `amount_payable`; insert the credit application as RESERVED.
4. If payable is 0: mark PAID, run 5.3, return.
5. Otherwise call Cashfree `POST /pg/orders` with headers `x-api-version: 2025-01-01`, `x-client-id`, `x-client-secret`, `x-idempotency-key` (= our idempotency key), and body: `order_id` (ours), `order_amount` (payable, as a number), `order_currency: INR`, `customer_details {customer_id, customer_phone, customer_email}`, `order_meta {return_url, notify_url}`, `order_expiry_time` (now + 30 minutes), `order_note` (product code). Store `cf_order_id` and `payment_session_id`; status PENDING.
6. Client opens Cashfree checkout with `payment_session_id` using Cashfree's JS SDK. The `return_url` page only polls `GET /v1/orders/{id}`; it never marks anything paid (Cashfree: the return URL is a browser redirect and must not drive state).

### 5.2 Payment webhook

1. Read the **raw** request body. Verify: base64(HMAC-SHA256(secret, `x-webhook-timestamp` + raw body)) equals `x-webhook-signature`. On mismatch return 401. (Or use the SDK's `PGVerifyWebhookSignature`.)
2. Reject a timestamp more than 5 minutes old (replay guard; our rule).
3. Insert into `payment` keyed on `cf_payment_id`; on conflict, return 200 and stop (dedupe).
4. Act only if `order_id` is ours, `payment_status` is exactly SUCCESS, and the order is not already PAID. Then confirm with `GET /pg/orders/{order_id}` that `order_status` is PAID and the amount equals `amount_payable`.
5. Run 5.3. Return 200 quickly; do slow work (emails) after commit.

### 5.3 On PAID (one transaction)

Consume the credit reservation; mark the used credit USED; create the new credit (C-1, unless REVIEWED_CONTRACT); create entitlements; open a matter for CONSULTATION or REVIEWED_CONTRACT with `due_at` (docs/07); emit `order_paid`. After commit: receipt email; for the risk list, an email with a link to the unlocked list.

### 5.4 Refund

Only an admin can refund (`POST /v1/console/refunds`). Cashfree: `POST /pg/orders/{order_id}/refunds` with `refund_amount` (at most the amount paid), our unique `refund_id`, `refund_note`, optional `refund_speed`; refunds are possible only within six months of the payment. Refund webhooks update the refund row. In sandbox, `refund_note` values SUCCESS, FAILED, PENDING and ACTIVE simulate outcomes.

Refund rules:

- **R-1 Cash only.** The refund amount is the cash paid on that order (`amount_payable`). Credit applied is never paid out.
- **R-2 Latest first.** If the credit this order created has been consumed by a later order, refuse; refund the later order first. This keeps the chain consistent.
- **R-3 Credit it used.** On a full refund, the credit this order consumed returns to LIVE if its original expiry has not passed, otherwise it becomes EXPIRED.
- **R-4 Credit it created.** Becomes REVOKED.
- **R-5 Entitlements.** Revoked. A refunded RISK_LIST locks the list again. A matter is CANCELLED.
- **R-6 Matters already worked.** The console warns before refunding a matter that is DELIVERED or CLOSED. ASSUMPTION: allowed, with a reason; the refund policy itself is OI-06.

## 6. Edge cases

| # | Situation | Required behaviour |
|---|---|---|
| E-1 | Credit from a payment on 1 Nov; order on 30 Nov 23:59 IST | Credit applies (C-2) |
| E-2 | Same credit; order on 1 Dec 00:00 IST | Credit does not apply; full price |
| E-3 | Order created 30 Nov 23:50 with credit reserved; paid 1 Dec 00:10 | Paid with credit (C-7) |
| E-4 | Order created 30 Nov 23:50; payment fails; retried 1 Dec | Reservation released; credit EXPIRED; new order at full price |
| E-5 | ₹200 paid, then ₹999 paid (₹799 cash), then ₹5,000 | Pays ₹4,001; the ₹999 credit is consumed |
| E-6 | Upgrade mid-revision: reviewed contract delivered, revision 1 open, client asks for a third revision | Not an upgrade. Refuse in the app with "Your 2 revisions are used"; the advocate can open a new matter by a new order. Price of extra revisions: OI-04 |
| E-7 | Upgrade from consultation to reviewed contract before the call is held | Credit ₹999 applies; the consultation matter is CANCELLED with reason UPGRADED; the reviewed contract matter inherits the case file and any scheduled call |
| E-8 | Upgrade from consultation to reviewed contract after the call, within 30 days | Credit applies; the consultation matter stays CLOSED; the new matter links to it |
| E-9 | Refund of the ₹999 order whose ₹999 credit is unused, and which used a ₹200 credit still within its 30 days | Refund ₹799 cash; ₹999 credit REVOKED; ₹200 credit back to LIVE |
| E-10 | Same, but the ₹200 credit's 30 days have passed | Refund ₹799; ₹999 credit REVOKED; ₹200 credit EXPIRED |
| E-11 | Refund of the ₹200 order after its credit paid part of a ₹999 order | Refused (R-2): refund the ₹999 order first |
| E-12 | Duplicate SUCCESS webhooks | One payment row, one set of side effects |
| E-13 | SUCCESS webhook for an order already PAID from credit | Logged, no side effects, alert (should not happen) |
| E-14 | Webhook amount differs from amount_payable | Do not mark PAID; alert admin |
| E-15 | Client buys RISK_LIST after REVIEWED_CONTRACT on the same result | Refused: already entitled |
| E-16 | Refund requested more than six months after payment | Refused by the console (Cashfree limit); handle off-platform |
