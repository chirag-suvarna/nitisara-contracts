import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import {
  fullReversal, paypalCaptureReversal, paypalLostDispute, paypalSaleReversal, processedRefundTotal,
  REVERSAL_LABELS, razorpayCapturedPayment, reversalTarget, stripeCharge, stripeLostDispute,
} from "../../src/lib/billing/reversal";
import {
  paypalVerificationBody,
  providerWebhookEventId,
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
  assert.equal(validStripeWebhook(secret, header, raw, now - 300), true);
  assert.equal(validStripeWebhook(secret, header, raw, now + 300), true);
  assert.equal(validStripeWebhook(secret, header, Buffer.from('{"memo":"₹"}'), now), false);
  assert.equal(validStripeWebhook(secret, header, raw, now + 301), false);
  assert.equal(validStripeWebhook(secret, header, raw, now - 301), false);
  assert.equal(validStripeWebhook(secret, `${header},t=${now}`, raw, now), false);
  assert.equal(validStripeWebhook(secret, `t=${now},v0=${digest}`, raw, now), false);
  assert.equal(validStripeWebhook(secret, `t=+${now},v1=${digest}`, raw, now), false);
  assert.equal(validStripeWebhook(secret, `t=${now},v1=${digest.toUpperCase()}`, raw, now), false);
  assert.equal(validStripeWebhook(secret, `t=${now}, v1=${digest}`, raw, now), true);
  const atLimit = `${header},v1=${"0".repeat(2048 - header.length - 4)}`;
  assert.equal(atLimit.length, 2048);
  assert.equal(validStripeWebhook(secret, atLimit, raw, now), true);
  const overLimit = `${atLimit}x`;
  assert.equal(validStripeWebhook(secret, overLimit, raw, now), false);
  for (const timestamp of [`${now}suffix`, `prefix${now}`]) {
    const malformedDigest = createHmac("sha256", secret).update(`${timestamp}.`).update(raw).digest("hex");
    assert.equal(validStripeWebhook(secret, `t=${timestamp},v1=${malformedDigest}`, raw, now), false);
  }
  assert.equal(validStripeWebhook("", header, raw, now), false);
  assert.equal(validStripeWebhook(secret, null, raw, now), false);
});

test("Razorpay verifies the HMAC against the raw payment-link notification", () => {
  const digest = createHmac("sha256", secret).update(raw).digest("hex");
  assert.equal(validRazorpayWebhook(secret, digest, raw), true);
  assert.equal(validRazorpayWebhook(secret, digest, Buffer.from('{"memo":"₹"}')), false);
  assert.equal(validRazorpayWebhook(secret, digest.slice(1), raw), false);
  assert.equal(validRazorpayWebhook(secret, `prefix${digest}`, raw), false);
  assert.equal(validRazorpayWebhook(secret, `${digest}suffix`, raw), false);
});

test("provider webhook event IDs use provider identity and reject missing or malformed values", () => {
  const razorpay = new Headers({ "x-razorpay-event-id": "evt_delivery_123" });
  assert.equal(providerWebhookEventId("stripe", { id: "evt_123" }, new Headers()), "evt_123");
  assert.equal(providerWebhookEventId("stripe", { id: "evt:123" }, new Headers()), null);
  assert.equal(providerWebhookEventId("stripe", { id: "prefixevt_123" }, new Headers()), null);
  assert.equal(providerWebhookEventId("stripe", { id: "evt_123_suffix" }, new Headers()), null);
  assert.equal(providerWebhookEventId("razorpay", {}, razorpay), "evt_delivery_123");
  assert.equal(providerWebhookEventId("razorpay", {}, new Headers()), null);
  assert.equal(providerWebhookEventId("razorpay", {}, new Headers({ "x-razorpay-event-id": "prefix/evt" })), null);
  assert.equal(providerWebhookEventId("razorpay", {}, new Headers({ "x-razorpay-event-id": "x".repeat(161) })), null);
  assert.equal(providerWebhookEventId("paypal", { id: "WH-123-example" }, new Headers()), "WH-123-example");
  assert.equal(providerWebhookEventId("paypal", { id: "bad id" }, new Headers()), null);
  assert.equal(providerWebhookEventId("paypal", { id: "WH-123-example/suffix" }, new Headers()), null);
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
  for (const certUrl of [
    "https://api.sandbox.paypal.com.evil.example/v1/notifications/certs/CERT-fixture",
    "https://api.sandbox.paypal.com/prefix/v1/notifications/certs/CERT-fixture",
    "https://api.sandbox.paypal.com/v1/notifications/certs/CERT-fixture?redirect=1",
    "https://api.sandbox.paypal.com/v1/notifications/certs/CERT-fixture#fragment",
    "https://user@api.sandbox.paypal.com/v1/notifications/certs/CERT-fixture",
    "https://api.sandbox.paypal.com/v1/notifications/certs/CERT-fixture/extra",
  ]) {
    headers.set("paypal-cert-url", certUrl);
    assert.equal(paypalVerificationBody(headers, "EXAMPLEWEBHOOK", event), null, certUrl);
  }
  headers.set("paypal-cert-url", "https://api.sandbox.paypal.com/v1/notifications/certs/CERT-fixture");
  headers.set("paypal-transmission-id", "bad transmission id");
  assert.equal(paypalVerificationBody(headers, "EXAMPLEWEBHOOK", event), null);
  headers.set("paypal-transmission-id", "example-transmission");
  headers.set("paypal-transmission-sig", "not base64!");
  assert.equal(paypalVerificationBody(headers, "EXAMPLEWEBHOOK", event), null);
});

test("PayPal verification rejects malformed identity, signature, and timestamp headers", () => {
  const base = {
    "paypal-auth-algo": "SHA256withRSA",
    "paypal-cert-url": "https://api.sandbox.paypal.com/v1/notifications/certs/CERT-fixture",
    "paypal-transmission-id": "example-transmission",
    "paypal-transmission-sig": "Zml4dHVyZQ==",
    "paypal-transmission-time": "2026-11-17T00:00:00Z",
  };
  const event = raw.toString("utf8");
  const invalidHeaders: Record<string, string>[] = [
    { ...base, "paypal-auth-algo": "SHA1withRSA" },
    { ...base, "paypal-transmission-sig": "not base64!" },
    { ...base, "paypal-transmission-sig": "x".repeat(2049) },
    { ...base, "paypal-transmission-time": "not a timestamp" },
    { ...base, "paypal-transmission-time": `${"2".repeat(51)}T00:00:00Z` },
  ];
  for (const headers of invalidHeaders) {
    assert.equal(paypalVerificationBody(new Headers(headers), "EXAMPLEWEBHOOK", event), null);
  }
  assert.equal(paypalVerificationBody(new Headers(base), "EXAMPLE/WEBHOOK", event), null);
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
  assert.deepEqual(webhookTarget("stripe", { ...stripeEvent, data: { object: { ...stripeEvent.data.object, payment_status: "paid" } } }), {
    reference: "cs_test_session", retryPending: true,
  });
  assert.equal(webhookTarget("stripe", { ...stripeEvent, livemode: true }), null);
  assert.equal(webhookTarget("stripe", { ...stripeEvent, type: "customer.created" }), null);
  assert.equal(webhookTarget("stripe", { ...stripeEvent, data: { object: { ...stripeEvent.data.object, object: "payment_intent" } } }), null);
  assert.equal(webhookTarget("stripe", { ...stripeEvent, data: { object: { ...stripeEvent.data.object, id: "invalid" } } }), null);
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
  assert.equal(webhookTarget("razorpay", { event: "payment.failed", payload: { payment_link: { entity: { id: "plink_link" } } } }), null);
  assert.equal(webhookTarget("razorpay", { event: "payment_link.paid", payload: { payment_link: { entity: { id: "invalid" } } } }), null);
  assert.equal(webhookTarget("paypal", { event_type: "PAYMENT.CAPTURE.COMPLETED", resource: {} }), null);
  assert.equal(webhookTarget("paypal", { event_type: "PAYMENT.CAPTURE.COMPLETED", resource: { supplementary_data: { related_ids: { order_id: "lowercase" } } } }), null);
  assert.equal(webhookTarget("paypal", { event_type: "CHECKOUT.ORDER.APPROVED", resource: { id: "prefixORDERID" } }), null);
  assert.equal(webhookTarget("paypal", { event_type: "CHECKOUT.ORDER.APPROVED", resource: { id: "ORDERIDsuffix" } }), null);
});

test("Razorpay expiry and cancellation remain recognized without settling payment, and PayPal denial is observe-only", () => {
  for (const event of ["payment_link.expired", "payment_link.cancelled"]) {
    assert.deepEqual(webhookTarget("razorpay", {
      event,
      payload: { payment_link: { entity: { id: "plink_link" } } },
    }), { reference: "plink_link", retryPending: false });
  }

  assert.deepEqual(webhookTarget("paypal", {
    event_type: "PAYMENT.CAPTURE.DENIED",
    resource: { supplementary_data: { related_ids: { order_id: "ORDERID" } } },
  }), { reference: "ORDERID", retryPending: true, observeOnly: true });
});

test("webhook routing rejects absent nested provider objects without throwing", () => {
  assert.equal(webhookTarget("stripe", {
    livemode: false, type: "checkout.session.completed", data: null,
  }), null);
  assert.equal(webhookTarget("razorpay", { event: "payment_link.paid", payload: null }), null);
  assert.equal(webhookTarget("paypal", { event_type: "PAYMENT.CAPTURE.COMPLETED", resource: null }), null);
  assert.equal(stripeWebhookEndpointReady(null, "https://example.invalid/webhook"), false);
});

test("Stripe checkout routing accepts only checkout events and classifies retryable settlement", () => {
  const checkoutEvent = (type: string, payment_status = "unpaid") => ({
    livemode: false,
    type,
    data: { object: { object: "checkout.session", id: "cs_test_session", payment_status } },
  });
  const accepted = STRIPE_WEBHOOK_EVENTS.slice(0, 4);
  assert.deepEqual(accepted.map((type) => webhookTarget("stripe", checkoutEvent(type))), [
    { reference: "cs_test_session", retryPending: false },
    { reference: "cs_test_session", retryPending: true },
    { reference: "cs_test_session", retryPending: true },
    { reference: "cs_test_session", retryPending: false },
  ]);
  assert.deepEqual(webhookTarget("stripe", checkoutEvent("checkout.session.completed", "paid")), {
    reference: "cs_test_session", retryPending: true,
  });
  for (const type of STRIPE_WEBHOOK_EVENTS.slice(4)) {
    assert.equal(webhookTarget("stripe", checkoutEvent(type)), null, `${type} must not be handled as a checkout session`);
  }
});

test("Stripe reversal targets require sandbox and terminal events", () => {
  const refund = {
    livemode: false, type: "refund.updated", data: { object: { object: "refund", status: "succeeded", charge: "ch_example" } },
  };
  assert.deepEqual(reversalTarget("stripe", refund), { provider: "stripe", reason: "refund", id: "ch_example" });
  assert.equal(reversalTarget("stripe", { ...refund, livemode: true }), null);
  assert.equal(reversalTarget("stripe", { ...refund, data: { object: { ...refund.data.object, status: "pending" } } }), null);
  assert.equal(reversalTarget("stripe", { ...refund, type: "customer.created" }), null);
  assert.equal(reversalTarget("stripe", { ...refund, data: { object: { ...refund.data.object, object: "charge" } } }), null);
  const charge = { id: "ch_example", object: "charge", livemode: false, payment_intent: "pi_example", amount_captured: 49_900,
    currency: "inr", status: "succeeded", captured: true, paid: true, refunded: true, amount_refunded: 49_900 };
  assert.equal(stripeCharge(charge, "ch_example")?.fullRefund, true);
  assert.equal(stripeCharge({ ...charge, paid: false }, "ch_example"), null);
  assert.equal(stripeCharge({ ...charge, amount_refunded: 10_000 }, "ch_example")?.fullRefund, false);
  assert.equal(stripeCharge(charge, "ch_other"), null);
  assert.equal(stripeCharge({ ...charge, payment_intent: "prefixpi_example" }, "ch_example"), null);
  for (const amount_captured of [0, -1, 49_900.5]) {
    assert.equal(stripeCharge({ ...charge, amount_captured }, "ch_example"), null);
  }
  assert.equal(stripeCharge({ ...charge, currency: "USD" }, "ch_example")?.currency, "USD");
  assert.equal(stripeCharge({ ...charge, currency: "EUR" }, "ch_example"), null);
  const dispute = { id: "dp_example", object: "dispute", charge: "ch_example", payment_intent: "pi_example",
    amount: 49_900, currency: "inr", status: "lost", livemode: false };
  assert.deepEqual(reversalTarget("stripe", { type: "charge.dispute.closed", livemode: false, data: { object: dispute } }),
    { provider: "stripe", reason: "dispute", id: "dp_example" });
  assert.deepEqual(stripeLostDispute(dispute, "dp_example"), {
    chargeId: "ch_example", receipt: "pi_example", amountMinor: 49_900, currency: "INR",
  });
  for (const changed of [
    { type: "charge.dispute.created", data: { object: dispute } },
    { type: "charge.dispute.closed", data: { object: { ...dispute, object: "charge" } } },
    { type: "charge.dispute.closed", data: { object: { ...dispute, status: "won" } } },
    { type: "charge.dispute.closed", data: { object: { ...dispute, id: "prefixdp_example" } } },
    { type: "charge.dispute.closed", data: { object: { ...dispute, id: "dp_example_suffix" } } },
  ]) assert.equal(reversalTarget("stripe", { ...changed, livemode: false }), null);
  assert.equal(stripeLostDispute({ ...dispute, status: "won" }, "dp_example"), null);
  assert.equal(stripeLostDispute({ ...dispute, livemode: true }, "dp_example"), null);
  assert.equal(stripeLostDispute({ ...dispute, charge: "prefixch_example" }, "dp_example"), null);
  assert.equal(stripeLostDispute({ ...dispute, payment_intent: "prefixpi_example" }, "dp_example"), null);
  assert.equal(stripeLostDispute({ ...dispute, payment_intent: "pi_example_suffix" }, "dp_example"), null);
  assert.equal(stripeCharge({ ...charge, payment_intent: "pi_example-suffix" }, "ch_example"), null);
  assert.equal(stripeCharge({ ...charge, amount_captured: Number.MAX_SAFE_INTEGER + 1 }, "ch_example"), null);
  assert.equal(stripeCharge({ ...charge, status: "pending" }, "ch_example"), null);
  const paid = stripeCharge(charge, "ch_example")!;
  assert.deepEqual(fullReversal("stripe", "pi_example", "refund", paid, { amountMinor: 49_900, currency: "INR" }), {
    provider: "stripe", receipt: "pi_example", reason: "refund", amountMinor: 49_900, currency: "INR",
  });
  assert.equal(fullReversal("stripe", "pi_example", "dispute", paid, { amountMinor: 10_000, currency: "INR" }), null);
  assert.equal(fullReversal("stripe", "pi_example", "dispute", paid, { amountMinor: 49_900, currency: "USD" }), null);
  assert.equal(fullReversal("stripe", "pi_example", "refund", paid, { amountMinor: 49_900.5, currency: "INR" }), null);
});

test("reversal event IDs and nested payment IDs reject prefix and suffix lookalikes", () => {
  const stripeChargeRefund = (id: string) => reversalTarget("stripe", {
    livemode: false, type: "charge.refunded", data: { object: { object: "charge", id } },
  });
  assert.deepEqual(stripeChargeRefund("ch_example"), { provider: "stripe", reason: "refund", id: "ch_example" });
  assert.equal(stripeChargeRefund("prefixch_example"), null);
  assert.equal(stripeChargeRefund("ch_example_suffix"), null);

  const razorpayRefund = (paymentId: string) => reversalTarget("razorpay", {
    event: "refund.processed", payload: { refund: { entity: { entity: "refund", status: "processed", payment_id: paymentId } } },
  });
  assert.deepEqual(razorpayRefund("pay_example"), { provider: "razorpay", reason: "refund", id: "pay_example" });
  assert.equal(razorpayRefund("pay_example_suffix"), null);
  assert.equal(razorpayRefund("prefixpay_example"), null);

  const paypalCaptureRefund = (href: string) => reversalTarget("paypal", {
    event_type: "PAYMENT.CAPTURE.REFUNDED", resource: { links: [{ rel: "up", href }] },
  });
  assert.deepEqual(paypalCaptureRefund("https://api.sandbox.paypal.com/v2/payments/captures/CAPTURE123"), {
    provider: "paypal", reason: "refund", id: "CAPTURE123",
  });
  for (const href of [
    "https://api.sandbox.paypal.com/v2/payments/captures/prefixCAPTURE123",
    "https://api.sandbox.paypal.com/v2/payments/captures/CAPTURE123/suffix",
    "https://api.sandbox.paypal.com/v2/payments/captures/CAPTURE123?next=1",
    "https://user@api.sandbox.paypal.com/v2/payments/captures/CAPTURE123",
  ]) assert.equal(paypalCaptureRefund(href), null, href);
  assert.equal(paypalCaptureRefund("https://api.sandbox.paypal.com/prefix/v2/payments/captures/CAPTURE123"), null);
  assert.equal(reversalTarget("paypal", {
    event_type: "PAYMENT.SALE.REFUNDED", resource: { sale_id: "CAPTURE123suffix" },
  }), null);
});

test("provider reversal feeds reject events that do not describe the settled payment", () => {
  const razorpayRefund = { payload: { refund: { entity: { entity: "refund", status: "processed", payment_id: "pay_example" } } } };
  assert.equal(reversalTarget("razorpay", { ...razorpayRefund, event: "refund.created" }), null);
  assert.equal(reversalTarget("razorpay", { event: "refund.processed", payload: { refund: { entity: { ...razorpayRefund.payload.refund.entity, status: "pending" } } } }), null);
  assert.equal(reversalTarget("razorpay", { event: "refund.processed", payload: { refund: { entity: { ...razorpayRefund.payload.refund.entity, entity: "payment" } } } }), null);
  const lostDispute = { entity: "dispute", payment_id: "pay_example", status: "lost", amount: 100, amount_deducted: 100, currency: "INR" };
  assert.equal(reversalTarget("razorpay", { event: "payment.dispute.won", payload: { dispute: { entity: lostDispute } } }), null);
  assert.equal(reversalTarget("razorpay", { event: "payment.dispute.lost", payload: { dispute: { entity: { ...lostDispute, status: "open" } } } }), null);
  assert.equal(reversalTarget("razorpay", { event: "payment.dispute.lost", payload: { dispute: { entity: { ...lostDispute, currency: "EUR" } } } }), null);

  assert.deepEqual(reversalTarget("paypal", { event_type: "CUSTOMER.DISPUTE.RESOLVED", resource: { dispute_id: "PP-D-123" } }), {
    provider: "paypal", reason: "dispute", id: "PP-D-123",
  });
  assert.equal(reversalTarget("paypal", { event_type: "CUSTOMER.DISPUTE.RESOLVED", resource: { dispute_id: "bad id" } }), null);
  assert.equal(reversalTarget("paypal", { event_type: "PAYMENT.CAPTURE.COMPLETED", resource: { id: "CAPTURE123" } }), null);
});

test("reversal helpers fail closed on malformed nested provider payloads", () => {
  assert.equal(reversalTarget("stripe", { livemode: false, type: "charge.refunded", data: null }), null);
  assert.equal(reversalTarget("razorpay", { event: "refund.processed", payload: null }), null);
  assert.equal(reversalTarget("paypal", { event_type: "CUSTOMER.DISPUTE.RESOLVED", resource: null }), null);
  assert.equal(stripeCharge(null, "ch_example"), null);
  assert.equal(stripeLostDispute(null, "dp_example"), null);
  assert.equal(razorpayCapturedPayment(null, "pay_example"), null);
  assert.equal(paypalCaptureReversal(null, { provider: "paypal", reason: "refund", id: "CAPTURE123" }), null);
  assert.equal(paypalLostDispute(null, "PP-D-123"), null);
  assert.equal(paypalSaleReversal(null, { provider: "paypal", reason: "refund", id: "SALE123456", sale: true }), null);
  assert.equal(processedRefundTotal([null, "invalid", 7], "stripe", "ch_example", "INR", new Set()), 0);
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
    assert.equal(processedRefundTotal([
      { ...first, id: `prefix${prefix}invalid` },
      { ...first, id: `${prefix}invalid-suffix` },
    ], provider, payment, "INR", new Set()), 0);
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
  assert.equal(razorpayCapturedPayment({ ...payment, status: "created" }, "pay_example"), null);
  assert.equal(razorpayCapturedPayment({ ...payment, amount: Number.MAX_SAFE_INTEGER + 1 }, "pay_example"), null);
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
  assert.deepEqual(paypalCaptureReversal({ id, amount: { ...amount, value: "499.01" }, status: "REFUNDED" }, target),
    { provider: "paypal", reason: "refund", receipt: id, currency: "USD", amountMinor: 49_901 });
  assert.deepEqual(paypalCaptureReversal({ id, amount: { currency_code: "USD", value: "499" }, status: "REFUNDED" }, target),
    { provider: "paypal", reason: "refund", receipt: id, currency: "USD", amountMinor: 49_900 });
  assert.equal(paypalCaptureReversal({ id, amount: { ...amount, value: " 499.00" }, status: "REFUNDED" }, target), null);
  assert.equal(paypalCaptureReversal({ id, amount: { ...amount, value: "499.00 " }, status: "REFUNDED" }, target), null);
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
  assert.deepEqual(paypalLostDispute({ ...dispute, dispute_outcome: { ...dispute.dispute_outcome, outcome_code: "ACCEPTED" } }, "PP-D-123"), {
    receipt: id, currency: "USD", amountMinor: 49_900,
  });
  assert.equal(paypalLostDispute({ ...dispute, dispute_outcome: { ...dispute.dispute_outcome, amount_refunded: { ...amount, value: "14" } } }, "PP-D-123"), null);
  assert.equal(paypalLostDispute({ ...dispute, status: "OPEN" }, "PP-D-123"), null);
  assert.equal(paypalLostDispute(dispute, "PP-D-other"), null);
  assert.equal(paypalLostDispute({ ...dispute, disputed_transactions: [...dispute.disputed_transactions, ...dispute.disputed_transactions] }, "PP-D-123"), null);
  assert.equal(paypalLostDispute({ ...dispute, dispute_outcome: { ...dispute.dispute_outcome, outcome_code: "RESOLVED_SELLER_FAVOUR" } }, "PP-D-123"), null);
  assert.equal(paypalLostDispute({ ...dispute, disputed_transactions: [{ ...dispute.disputed_transactions[0], seller_transaction_id: "prefixCAPTURE123" }] }, "PP-D-123"), null);
  assert.equal(paypalLostDispute({ ...dispute, disputed_transactions: [{ ...dispute.disputed_transactions[0], gross_amount: { ...amount, value: "498.99" } }] }, "PP-D-123"), null);

  const captureReversalTarget = reversalTarget("paypal", {
    event_type: "PAYMENT.CAPTURE.REVERSED", resource_type: "capture", resource: { id, amount },
  });
  assert.ok(captureReversalTarget?.provider === "paypal");
  assert.deepEqual(paypalCaptureReversal({ id, amount, status: "FAILED" }, captureReversalTarget), {
    provider: "paypal", receipt: id, reason: "reversal", currency: "USD", amountMinor: 49_900,
  });
  assert.deepEqual(paypalCaptureReversal({ id, amount, status: "DECLINED" }, captureReversalTarget), {
    provider: "paypal", receipt: id, reason: "reversal", currency: "USD", amountMinor: 49_900,
  });
  assert.equal(paypalCaptureReversal({ id, amount, status: "COMPLETED" }, captureReversalTarget), null);
  assert.equal(paypalCaptureReversal({ id, amount: { ...amount, value: "498.00" }, status: "FAILED" }, captureReversalTarget), null);

  const saleReversalTarget = reversalTarget("paypal", {
    event_type: "PAYMENT.SALE.REVERSED", resource_type: "sale", resource: { id: "SALE123456", amount: { currency: "USD", total: "499.00" } },
  });
  assert.ok(saleReversalTarget?.provider === "paypal" && saleReversalTarget.sale);
  assert.equal(paypalSaleReversal({ id: saleReversalTarget.id, state: "denied", amount: { currency: "USD", total: "499.00" } }, saleReversalTarget)?.reason, "reversal");
  assert.equal(paypalSaleReversal({ id: saleReversalTarget.id, state: "reversed", amount: { currency: "USD", total: "499.00" } }, saleReversalTarget)?.reason, "reversal");
  assert.equal(paypalSaleReversal({ id: saleReversalTarget.id, state: "completed", amount: { currency: "USD", total: "499.00" } }, saleReversalTarget), null);
  assert.equal(paypalSaleReversal({ id: saleReversalTarget.id, state: "denied", amount: { currency: "USD", total: "498.00" } }, saleReversalTarget), null);
});

test("payment reversal labels stay explicit for owner-facing payment history", () => {
  assert.deepEqual(REVERSAL_LABELS, {
    refund: "Refunded",
    dispute: "Dispute resolved in buyer's favour",
    reversal: "Reversed",
  });
});
