import assert from "node:assert/strict";
import test from "node:test";

import { subscriptionPlanId } from "../../src/lib/billing/config";
import { readRazorpayRecurringCharge, readStripeRecurringCharge, subscriptionEvent } from "../../src/lib/billing/subscription-events";
import { readPayPalSubscriptionCharge, subscriptionInput, type SubscriptionTerms } from "../../src/lib/billing/subscription-terms";
import { activePlan, SANDBOX_RECURRING } from "../../src/lib/billing/terms";

const id = "2e1e74d7-65e6-4f6c-8537-e6064f51b172";
const order: SubscriptionTerms = { id, provider: "stripe", cycle: "monthly", amountMinor: 49_900, currency: "INR", planId: "" };
const sub = "sub_test";
const invoice = "in_test";
const start = Date.UTC(2028, 0, 1) / 1000;
const end = Date.UTC(2028, 1, 1) / 1000;
const period = { paidAt: new Date(start * 1000).toISOString(), paidThrough: new Date(end * 1000).toISOString() };

test("automatic charges require explicit consent, sandbox configuration, signing and a compatible plan identity", () => {
  const input = { action: "start", id, provider: "stripe", cycle: "monthly" };
  assert.equal(subscriptionInput(input), null);
  assert.equal(subscriptionInput({ ...input, consent: "true" }), null);
  assert.deepEqual(subscriptionInput({ ...input, consent: true, amountMinor: 1 }), input);
  assert.deepEqual(subscriptionInput({ action: "cancel", id, userId: "another" }), { action: "cancel", id });
  const env = { BILLING_MODE: "sandbox", NEXT_PUBLIC_SITE_URL: "https://example.invalid", STRIPE_SECRET_KEY: "sk_test_Example" };
  assert.equal(subscriptionPlanId(env, "stripe", "monthly"), null);
  assert.equal(subscriptionPlanId({ ...env, STRIPE_WEBHOOK_SECRET: "token-for-test" }, "stripe", "monthly"), "");
  const paypal = { ...env, PAYPAL_CLIENT_ID: "token-for-test", PAYPAL_CLIENT_SECRET: "token-for-test", PAYPAL_WEBHOOK_ID: "token-for-test", PAYPAL_MONTHLY_PLAN_ID: "P-TEST" };
  assert.equal(subscriptionPlanId(paypal, "paypal", "monthly"), "P-TEST");
  assert.equal(subscriptionPlanId(paypal, "paypal", "annual"), null);
  assert.equal(activePlan("pro", SANDBOX_RECURRING, period.paidThrough, start * 1000, false), "free");
  assert.equal(activePlan("pro", SANDBOX_RECURRING, period.paidThrough, end * 1000, true), "free");
});

test("Stripe recurring proof binds the paid invoice, one full line, subscription and sandbox invoice payment", () => {
  const parent = { subscription_details: { subscription: sub, metadata: { checkout_id: id } } };
  const payment = { status: "paid", livemode: false, currency: "inr", invoice, amount_paid: order.amountMinor,
    payment: { type: "payment_intent", payment_intent: "pi_test" } };
  const data = { id: invoice, object: "invoice", livemode: false, status: "paid", currency: "inr", amount_paid: order.amountMinor,
    status_transitions: { paid_at: start }, parent, payments: { has_more: false, data: [payment] },
    lines: { has_more: false, data: [{ quantity: 1, amount: order.amountMinor, currency: "inr", period: { start, end },
      parent: { type: "subscription_item_details", subscription_item_details: { subscription: sub, proration: false } } }] } };
  const read = (payload: unknown) => readStripeRecurringCharge(payload, order, sub, invoice);
  assert.deepEqual(read(data), { receipt: "pi_test", ...period });
  for (const changed of [{ currency: "usd" }, { invoice: "in_other" }, { payment: null }, { livemode: true }]) {
    assert.equal(read({ ...data, payments: { has_more: false, data: [{ ...payment, ...changed }] } }), null);
  }
  assert.equal(read({ ...data, amount_paid: 1 }), null);
  assert.equal(readStripeRecurringCharge(data, order, "sub_other", invoice), null);
  const event = { type: "invoice.paid", livemode: false, data: { object: data } };
  assert.deepEqual(subscriptionEvent("stripe", event), { reference: sub, charge: invoice, checkout: id });
  assert.equal(subscriptionEvent("stripe", { ...event, livemode: true }), null);
});

test("Razorpay recurring proof binds the captured payment to its paid invoice and exact service period", () => {
  const receipt = "pay_test";
  const payment = { entity: "payment", id: receipt, captured: true, status: "captured", amount_refunded: 0,
    currency: "INR", amount: order.amountMinor, invoice_id: "inv_test" };
  const inv = { entity: "invoice", id: "inv_test", status: "paid", payment_id: receipt, subscription_id: sub,
    currency: "INR", amount_paid: order.amountMinor, billing_start: start, billing_end: end, paid_at: start };
  const read = (p: unknown, i: unknown) => readRazorpayRecurringCharge(p, i, order, sub, receipt);
  assert.deepEqual(read(payment, inv), { receipt, ...period });
  assert.equal(read({ ...payment, invoice_id: undefined }, null), null);
  assert.equal(read({ ...payment, amount_refunded: 10 }, inv), null);
  assert.equal(read(payment, { ...inv, subscription_id: "sub_other" }), null);
  assert.equal(read(payment, { ...inv, billing_end: start }), null);
  assert.deepEqual(subscriptionEvent("razorpay", { event: "subscription.charged", payload: {
    subscription: { entity: { id: sub } }, payment: { entity: payment } } }), { reference: sub, charge: receipt });
});

test("PayPal recurring settlement requires the matching completed sale and gross USD amount in subscription transactions", () => {
  const receipt = "ABCDEFGH1234";
  const paypal = { ...order, provider: "paypal" as const, currency: "USD" as const };
  const transaction = { id: receipt, status: "COMPLETED", time: period.paidAt,
    amount_with_breakdown: { gross_amount: { currency_code: "USD", value: "499.00" } } };
  const read = (tx: unknown) => readPayPalSubscriptionCharge({ transactions: [tx] }, paypal, receipt, start * 1000);
  assert.deepEqual(read(transaction), { receipt, ...period });
  assert.equal(read({ ...transaction, id: "OTHERID" }), null);
  assert.equal(read({ ...transaction, status: "PENDING" }), null);
  assert.equal(read({ ...transaction, amount_with_breakdown: { gross_amount: { currency_code: "INR", value: "499.00" } } }), null);
  assert.equal(read({ ...transaction, time: period.paidThrough }), null);
  assert.deepEqual(subscriptionEvent("paypal", { event_type: "PAYMENT.SALE.COMPLETED",
    resource: { billing_agreement_id: "I-TEST", id: receipt, create_time: period.paidAt } }),
    { reference: "I-TEST", charge: receipt, occurredAt: period.paidAt });
});
