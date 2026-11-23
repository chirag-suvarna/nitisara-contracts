import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import {
  fullReversal, paypalCaptureReversal, paypalLostDispute, paypalSaleReversal, processedRefundTotal,
  razorpayCapturedPayment, reversalTarget, stripeCharge, stripeLostDispute,
} from "../../src/lib/billing/reversal";
import {
  paypalVerificationBody,
  STRIPE_WEBHOOK_EVENTS,
  stripeWebhookEndpointReady,
  validRazorpayWebhook,
  validStripeWebhook,
  webhookTarget,
} from "../../src/lib/billing/webhook-events";
import { STRIPE_API_VERSION } from "../../src/lib/billing/stripe-session";

const secret = "token-for-test";
const raw = Buffer.from('{ "memo": "₹" }\n');
const now = 1_700_000_000;

test("Stripe readiness requires the sandbox webhook URL and every handled event", () => {
  const url = "https://example.invalid/api/v1/billing/webhook/stripe";
  const endpoint = { url, status: "enabled", livemode: false, api_version: STRIPE_API_VERSION, enabled_events: [...STRIPE_WEBHOOK_EVENTS] };
  assert.equal(stripeWebhookEndpointReady(endpoint, url), true);
  assert.equal(stripeWebhookEndpointReady({ ...endpoint, enabled_events: ["*"] }, url), true);
  assert.equal(stripeWebhookEndpointReady({ ...endpoint, enabled_events: STRIPE_WEBHOOK_EVENTS.slice(0, -1) }, url), false);
  assert.equal(stripeWebhookEndpointReady({ ...endpoint, livemode: true }, url), false);
  assert.equal(stripeWebhookEndpointReady({ ...endpoint, api_version: null }, url), false);
  assert.equal(stripeWebhookEndpointReady({ ...endpoint, status: "disabled" }, url), false);
  assert.equal(stripeWebhookEndpointReady({ ...endpoint, url: "https://example.invalid/other" }, url), false);
  assert.equal(stripeWebhookEndpointReady({ ...endpoint, enabled_events: "*" }, url), false);
});

test("Stripe verifies the original bytes, a current timestamp and one of the v1 signatures", () => {
  const digest = createHmac("sha256", secret).update(`${now}.`).update(raw).digest("hex");
  const header = `t=${now},v1=${"0".repeat(64)},v0=unused,v1=${digest}`;
  assert.equal(validStripeWebhook(secret, header, raw, now), true);
  assert.equal(validStripeWebhook(secret, header, Buffer.from('{"memo":"₹"}'), now), false);
  assert.equal(validStripeWebhook(secret, header, raw, now + 301), false);
  assert.equal(validStripeWebhook(secret, `${header},t=${now}`, raw, now), false);
  assert.equal(validStripeWebhook(secret, `t=${now},v0=${digest}`, raw, now), false);
});

test("Razorpay verifies the HMAC against the raw payment-link notification", () => {
  const digest = createHmac("sha256", secret).update(raw).digest("hex");
  assert.equal(validRazorpayWebhook(secret, digest, raw), true);
  assert.equal(validRazorpayWebhook(secret, digest, Buffer.from('{"memo":"₹"}')), false);
  assert.equal(validRazorpayWebhook(secret, digest.slice(1), raw), false);
});

test("PayPal verification sends the unchanged event and rejects a foreign certificate origin", () => {
  const headers = new Headers({
    "paypal-auth-algo": "SHA256withRSA",
    "paypal-cert-url": "https://api.sandbox.paypal.com/v1/notifications/certs/CERT-fixture",
    "paypal-transmission-id": "example-transmission",
    "paypal-transmission-sig": "Zml4dHVyZQ==",
    "paypal-transmission-time": "2026-11-17T00:00:00Z",
  });
  const event = raw.toString("utf8");
  const body = paypalVerificationBody(headers, "EXAMPLEWEBHOOK", event);
  assert.ok(body?.endsWith(`"webhook_event":${event}}`));
  assert.deepEqual(JSON.parse(body ?? "null").webhook_event, { memo: "₹" });
  headers.set("paypal-cert-url", "https://example.invalid/v1/notifications/certs/CERT-fixture");
  assert.equal(paypalVerificationBody(headers, "EXAMPLEWEBHOOK", event), null);
});

test("billing webhook targets identify the original provider object and distinguish pending settlement", () => {
  const stripeEvent = {
    livemode: false,
    type: "checkout.session.completed",
    data: { object: { object: "checkout.session", id: "cs_test_session", payment_status: "unpaid" } },
  };
  assert.deepEqual(webhookTarget("stripe", stripeEvent), { reference: "cs_test_session", retryPending: false });
  assert.deepEqual(webhookTarget("stripe", { ...stripeEvent, type: "checkout.session.async_payment_succeeded" }), {
    reference: "cs_test_session", retryPending: true,
  });
  assert.deepEqual(webhookTarget("stripe", { ...stripeEvent, type: "checkout.session.async_payment_failed" }), {
    reference: "cs_test_session", retryPending: true,
  });
  assert.equal(webhookTarget("stripe", { ...stripeEvent, livemode: true }), null);
  assert.equal(webhookTarget("stripe", { ...stripeEvent, type: "customer.created" }), null);
  assert.deepEqual(webhookTarget("razorpay", {
    event: "payment_link.paid", payload: { payment_link: { entity: { id: "plink_link" } } },
  }), { reference: "plink_link", retryPending: true });
  assert.deepEqual(webhookTarget("paypal", {
    event_type: "PAYMENT.CAPTURE.COMPLETED",
    resource: { id: "CAPTUREID", supplementary_data: { related_ids: { order_id: "ORDERID" } } },
  }), { reference: "ORDERID", retryPending: true, observeOnly: true });
  assert.deepEqual(webhookTarget("paypal", { event_type: "CHECKOUT.ORDER.APPROVED", resource: { id: "ORDERID" } }), {
    reference: "ORDERID", retryPending: true,
  });
  assert.deepEqual(webhookTarget("paypal", {
    event_type: "CHECKOUT.PAYMENT-APPROVAL.REVERSED", resource: { order_id: "ORDERID" },
  }), { reference: "ORDERID", retryPending: true, observeOnly: true });
  assert.deepEqual(webhookTarget("paypal", {
    event_type: "PAYMENT.CAPTURE.DECLINED",
    resource: { supplementary_data: { related_ids: { order_id: "ORDERID" } } },
  }), { reference: "ORDERID", retryPending: true, observeOnly: true });
});

test("Stripe reversal targets require sandbox and terminal events", () => {
  const refund = {
    livemode: false, type: "refund.updated", data: { object: { object: "refund", status: "succeeded", charge: "ch_example" } },
  };
  assert.deepEqual(reversalTarget("stripe", refund), { provider: "stripe", reason: "refund", id: "ch_example" });
  assert.equal(reversalTarget("stripe", { ...refund, livemode: true }), null);
  assert.equal(reversalTarget("stripe", { ...refund, data: { object: { ...refund.data.object, status: "pending" } } }), null);
  const charge = { id: "ch_example", object: "charge", livemode: false, payment_intent: "pi_example", amount_captured: 49_900,
    currency: "inr", status: "succeeded", captured: true, paid: true, refunded: true, amount_refunded: 49_900 };
  assert.equal(stripeCharge(charge, "ch_example")?.fullRefund, true);
  assert.equal(stripeCharge({ ...charge, paid: false }, "ch_example"), null);
  assert.equal(stripeCharge({ ...charge, amount_refunded: 10_000 }, "ch_example")?.fullRefund, false);
  assert.equal(stripeCharge(charge, "ch_other"), null);
  const dispute = { id: "dp_example", object: "dispute", charge: "ch_example", payment_intent: "pi_example",
    amount: 49_900, currency: "inr", status: "lost", livemode: false };
  assert.deepEqual(reversalTarget("stripe", { type: "charge.dispute.closed", livemode: false, data: { object: dispute } }),
    { provider: "stripe", reason: "dispute", id: "dp_example" });
  assert.equal(stripeLostDispute({ ...dispute, status: "won" }, "dp_example"), null);
  const paid = stripeCharge(charge, "ch_example")!;
  assert.equal(fullReversal("stripe", "pi_example", "dispute", paid, { amountMinor: 10_000, currency: "INR" }), null);
  assert.equal(fullReversal("stripe", "pi_example", "dispute", paid, { amountMinor: 49_900, currency: "USD" }), null);
});

test("refund totals count only final, same-payment entries once", () => {
  for (const provider of ["stripe", "razorpay"] as const) {
    const stripe = provider === "stripe";
    const payment = stripe ? "ch_example" : "pay_example";
    const refund = {
      [stripe ? "charge" : "payment_id"]: payment, [stripe ? "object" : "entity"]: "refund",
      currency: "INR", amount: 25_000, status: stripe ? "succeeded" : "processed",
    };
    const prefix = stripe ? "re_" : "rfnd_";
    const first = { ...refund, id: prefix + "one" };
    const seen = new Set<string>();
    assert.equal(processedRefundTotal([first, { ...first, id: prefix + "two", status: "pending" }], provider, payment, "INR", seen), 25_000);
    assert.equal(processedRefundTotal([first, { ...first, id: prefix + "three", amount: 24_900 }], provider, payment, "INR", seen), 24_900);
  }
});

test("Razorpay reversals match processed refunds and fully deducted final disputes to captured payments", () => {
  const refund = { entity: "refund", payment_id: "pay_example", status: "processed" };
  assert.deepEqual(reversalTarget("razorpay", { event: "refund.processed", payload: { refund: { entity: refund } } }),
    { provider: "razorpay", reason: "refund", id: "pay_example" });
  const dispute = { entity: "dispute", payment_id: "pay_example", status: "lost", amount: 49_900, amount_deducted: 49_900, currency: "INR" };
  const event = (entity: typeof dispute) => ({ event: "payment.dispute.lost", payload: { dispute: { entity } } });
  assert.deepEqual(reversalTarget("razorpay", event(dispute)),
    { provider: "razorpay", reason: "dispute", id: "pay_example", amountMinor: 49_900, currency: "INR" });
  assert.equal(reversalTarget("razorpay", event({ ...dispute, amount_deducted: 48_000 })), null);
  const payment = { id: "pay_example", entity: "payment", amount: 49_900, currency: "INR", captured: true,
    status: "refunded", refund_status: "full", amount_refunded: 49_900 };
  assert.equal(razorpayCapturedPayment(payment, "pay_example")?.fullRefund, true);
  assert.equal(razorpayCapturedPayment({ ...payment, captured: false }, "pay_example"), null);
});

test("PayPal distinguishes capture and subscription sale refunds and uses settled dispute amounts", () => {
  const id = "CAPTURE123";
  const amount = { currency_code: "USD", value: "499.00" };
  const refund = { event_type: "PAYMENT.CAPTURE.REFUNDED", resource: {
    id: "REFUND1234", links: [{ rel: "up", href: "https://api-m.sandbox.paypal.com/v2/payments/captures/" + id }],
  } };
  const target = reversalTarget("paypal", refund);
  assert.deepEqual(target, { provider: "paypal", reason: "refund", id });
  assert.ok(target?.provider === "paypal");
  assert.deepEqual(paypalCaptureReversal({ id, amount, status: "REFUNDED" }, target),
    { provider: "paypal", reason: "refund", receipt: id, currency: "USD", amountMinor: 49_900 });
  assert.equal(paypalCaptureReversal({ id, amount, status: "PARTIALLY_REFUNDED" }, target), null);
  assert.equal(reversalTarget("paypal", { ...refund, resource: { links: [{ rel: "up", href: "https://example.invalid/v2/payments/captures/" + id }] } }), null);
  const sale = reversalTarget("paypal", {
    event_type: "PAYMENT.SALE.REFUNDED", resource: { id: "REFUND1234", sale_id: "SALE123456", amount: { currency: "USD", total: "499.00" } },
  });
  assert.ok(sale?.provider === "paypal" && sale.sale);
  assert.equal(paypalSaleReversal({ id: sale.id, state: "refunded", amount: { currency: "USD", total: "499.00" } }, sale)?.receipt, sale.id);
  assert.equal(paypalSaleReversal({ id: sale.id, state: "partially_refunded", amount: { currency: "USD", total: "499.00" } }, sale), null);
  const dispute = { dispute_id: "PP-D-123", status: "RESOLVED", disputed_transactions: [{ seller_transaction_id: id, gross_amount: amount }],
    dispute_outcome: { outcome_code: "RESOLVED_BUYER_FAVOUR", amount_refunded: amount } };
  assert.deepEqual(paypalLostDispute(dispute, "PP-D-123"), { receipt: id, currency: "USD", amountMinor: 49_900 });
  assert.equal(paypalLostDispute({ ...dispute, dispute_outcome: { ...dispute.dispute_outcome, amount_refunded: { ...amount, value: "14" } } }, "PP-D-123"), null);
});
