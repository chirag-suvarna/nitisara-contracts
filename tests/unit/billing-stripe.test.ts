import assert from "node:assert/strict";
import test from "node:test";

import {
  isStripeSessionId,
  STRIPE_API_VERSION,
  stripeCheckoutForm,
  stripeCheckoutOutcome,
  stripeCheckoutRedirect,
} from "../../src/lib/billing/stripe-session";
import type { BillingStart } from "../../src/lib/billing/types";

const checkout: BillingStart = {
  id: "contract-order",
  amountMinor: 49_900,
  currency: "INR",
  title: "Pro monthly access",
  returnUrl: "https://example.invalid/billing?order=contract-order",
  cancelUrl: "https://example.invalid/billing?order=contract-order&cancel=1",
};
const order = { ...checkout, reference: "cs_test_session" };

const session = {
  id: order.reference,
  object: "checkout.session",
  mode: "payment",
  livemode: false,
  client_reference_id: order.id,
  amount_total: order.amountMinor,
  currency: "inr",
  status: "open",
  payment_status: "unpaid",
  url: `https://checkout.stripe.com/c/pay/${order.reference}#fixture`,
};

test("Stripe API version stays on the reviewed application contract", () => {
  assert.equal(STRIPE_API_VERSION, "2026-10-28.endive");
});

test("Stripe creates a one-time hosted checkout with a fixed amount and stable retry inputs", () => {
  const fields = stripeCheckoutForm(checkout);
  assert.equal(fields.get("mode"), "payment");
  assert.equal(fields.get("ui_mode"), "hosted_page");
  assert.equal(fields.get("client_reference_id"), checkout.id);
  assert.equal(fields.get("success_url"), checkout.returnUrl);
  assert.equal(fields.get("cancel_url"), checkout.cancelUrl);
  assert.equal(fields.get("adaptive_pricing[enabled]"), "false");
  assert.equal(fields.get("line_items[0][quantity]"), "1");
  assert.equal(fields.get("line_items[0][price_data][unit_amount]"), "49900");
  assert.equal(fields.get("line_items[0][price_data][currency]"), "inr");
  assert.equal(fields.get("line_items[0][price_data][product_data][name]"), checkout.title);
  assert.equal(stripeCheckoutForm({ ...checkout, title: "T".repeat(121) })
    .get("line_items[0][price_data][product_data][name]")?.length, 120);
  assert.equal(fields.has("payment_method_types[0]"), false);
  assert.match(fields.get("integration_identifier") ?? "", /^contractgenerate-[a-z]{8}$/);
  assert.equal(fields.toString(), stripeCheckoutForm(checkout).toString());
  assert.throws(() => stripeCheckoutForm({ ...checkout, amountMinor: 0 }), /checkout_unavailable/);
  assert.throws(() => stripeCheckoutForm({ ...checkout, amountMinor: -1 }), /checkout_unavailable/);
  assert.throws(() => stripeCheckoutForm({ ...checkout, amountMinor: 0.5 }), /checkout_unavailable/);
  assert.throws(() => stripeCheckoutForm({ ...checkout, id: "invalid id" }), /checkout_unavailable/);
  assert.throws(() => stripeCheckoutForm({ ...checkout, amountMinor: Number.MAX_SAFE_INTEGER + 1 }), /checkout_unavailable/);
  assert.throws(() => stripeCheckoutForm({ ...checkout, currency: "EUR" as BillingStart["currency"] }), /checkout_unavailable/);
  assert.equal(stripeCheckoutForm({ ...checkout, currency: "USD" }).get("line_items[0][price_data][currency]"), "usd");
});

test("Stripe only redirects to the hosted test checkout for the matching order", () => {
  assert.deepEqual(stripeCheckoutRedirect(session, checkout), { reference: order.reference, url: session.url });
  const regionalPath = `https://checkout.stripe.com/region/pay/${order.reference}`;
  assert.equal(stripeCheckoutRedirect({ ...session, url: regionalPath }, checkout).url, regionalPath);
  assert.throws(() => stripeCheckoutRedirect({ ...session, url: "https://example.invalid/other" }, checkout));
  assert.throws(() => stripeCheckoutRedirect({ ...session, url: `https://user:pass@checkout.stripe.com/c/pay/${order.reference}` }, checkout));
  assert.throws(() => stripeCheckoutRedirect({ ...session, url: "https://checkout.stripe.com/c/pay/cs_test_other" }, checkout));
  assert.throws(() => stripeCheckoutRedirect({ ...session, url: `https://checkout.stripe.com/prefix/c/pay/${order.reference}` }, checkout));
  assert.throws(() => stripeCheckoutRedirect({ ...session, livemode: true }, checkout));
  assert.throws(() => stripeCheckoutRedirect({ ...session, status: "complete" }, checkout));
  assert.throws(() => stripeCheckoutRedirect({ ...session, payment_status: "paid" }, checkout));
  for (const change of [
    { object: "payment_intent" }, { mode: "subscription" }, { client_reference_id: "other" },
    { amount_total: 49_899 }, { currency: "usd" },
  ]) {
    assert.throws(() => stripeCheckoutRedirect({ ...session, ...change }, checkout), /checkout_unavailable/);
  }
  assert.equal(isStripeSessionId("cs_live_session"), false);
  assert.equal(isStripeSessionId("cs_test_session"), true);
  assert.equal(isStripeSessionId("prefixcs_test_session"), false);
  assert.equal(isStripeSessionId("cs_test_session-suffix"), false);
});

test("Stripe only grants paid status to a complete order with verified money and receipt", () => {
  const paid = { ...session, status: "complete", payment_status: "paid", payment_intent: "pi_fixture" };
  assert.deepEqual(stripeCheckoutOutcome(paid, order), { status: "paid", receipt: "pi_fixture" });
  const payment_intent = { object: "payment_intent", id: "pi_fixture", status: "succeeded" };
  assert.deepEqual(stripeCheckoutOutcome({ ...paid, payment_intent }, order), { status: "paid", receipt: "pi_fixture" });
  for (const change of [
    { id: "cs_test_other" }, { client_reference_id: "other" }, { livemode: true },
    { amount_total: 49_899 }, { currency: "usd" }, { status: "open" }, { payment_intent: null },
    { payment_intent: "prefixpi_fixture" }, { payment_intent: "pi_fixture-suffix" },
    { payment_status: "no_payment_required" },
  ]) {
    assert.throws(() => stripeCheckoutOutcome({ ...paid, ...change }, order), /checkout_unavailable/);
  }
  assert.deepEqual(stripeCheckoutOutcome(session, order), { status: "pending" });
  assert.deepEqual(stripeCheckoutOutcome({ ...session, status: "complete" }, order), { status: "pending" });
  assert.deepEqual(stripeCheckoutOutcome({ ...session, status: "expired" }, order), { status: "closed" });
});

test("Stripe distinguishes delayed payment failure from a payment still processing", () => {
  const complete = { ...session, status: "complete" };
  const intent = { object: "payment_intent", id: "pi_fixture" };
  assert.deepEqual(stripeCheckoutOutcome({ ...complete, payment_intent: { ...intent, status: "processing" } }, order), { status: "pending" });
  assert.deepEqual(stripeCheckoutOutcome({ ...complete, payment_intent: { ...intent, status: "requires_payment_method" } }, order), { status: "closed" });
});
