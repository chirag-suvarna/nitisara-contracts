import assert from "node:assert/strict";
import test from "node:test";

import {
  readRazorpayLink,
  readRazorpayPayment,
  readRazorpayRedirect,
  recoverRazorpayRedirect,
} from "../../src/lib/billing/razorpay-response";

const order = { id: "checkout-test", amountMinor: 49900, currency: "INR", reference: "plink_Test" } as const;
const callbackUrl = "https://example.invalid/api/v1/billing/return?id=checkout-test";
const created = {
  id: order.reference,
  reference_id: order.id,
  amount: order.amountMinor,
  currency: order.currency,
  status: "created",
  short_url: "https://rzp.io/i/fixture",
  callback_url: callbackUrl,
  callback_method: "get",
  accept_partial: false,
  expire_by: 1800,
};

test("Razorpay accepts a sandbox link only for the expected order and trusted host", () => {
  assert.deepEqual(readRazorpayRedirect(created, order), { reference: order.reference, url: created.short_url });
  assert.equal(readRazorpayRedirect({ ...created, amount: 1 }, order), null);
  assert.equal(readRazorpayRedirect({ ...created, currency: "USD" }, order), null);
  assert.equal(readRazorpayRedirect({ ...created, reference_id: "another-checkout" }, order), null);
  assert.equal(readRazorpayRedirect({ ...created, short_url: "https://example.invalid/fixture" }, order), null);
  assert.equal(readRazorpayRedirect({ ...created, short_url: "http://rzp.io/i/fixture" }, order), null);
  assert.equal(readRazorpayRedirect({ ...created, id: "pay_Test" }, order), null);
});

test("Razorpay recovers one live link for the exact callback after an ambiguous create", () => {
  const recover = (payment_links: unknown[]) => recoverRazorpayRedirect({ payment_links }, order, callbackUrl, 1000);
  assert.deepEqual(recover([created]), { reference: order.reference, url: created.short_url });
  assert.equal(recover([]), null);
  assert.equal(recover([created, created]), null);
  assert.equal(recover([{ ...created, callback_url: "https://example.invalid/wrong" }]), null);
  assert.equal(recover([{ ...created, callback_method: "post" }]), null);
  assert.equal(recover([{ ...created, accept_partial: true }]), null);
  assert.equal(recover([{ ...created, expire_by: 1000 }]), null);
  assert.equal(recover([{ ...created, status: "paid" }]), null);
});

test("Razorpay checks the link and exact captured payment before activating an order", () => {
  const paymentId = "pay_Test";
  const orderId = "order_Test";
  const link = {
    ...created,
    status: "paid",
    amount_paid: order.amountMinor,
    order_id: orderId,
    payments: [{ payment_id: paymentId, status: "captured", amount: order.amountMinor }],
  };
  assert.deepEqual(readRazorpayLink(created, order), { status: "pending" });
  assert.deepEqual(readRazorpayLink({ ...created, status: "expired" }, order), { status: "closed" });
  assert.deepEqual(readRazorpayLink(link, order), { status: "verify", paymentId, orderId });
  assert.equal(readRazorpayLink({ ...link, id: "plink_Different" }, order), null);
  assert.equal(readRazorpayLink({ ...link, amount_paid: 1 }, order), null);
  assert.equal(readRazorpayLink({ ...link, payments: [] }, order), null);

  const captured = {
    id: paymentId,
    amount: order.amountMinor,
    currency: order.currency,
    order_id: orderId,
    captured: true,
    status: "captured",
    amount_refunded: 0,
  };
  const check = (payment: unknown) => readRazorpayPayment(payment, order, paymentId, orderId);
  assert.deepEqual(check(captured), { status: "paid", receipt: paymentId });
  assert.deepEqual(check({ ...captured, status: "authorized", captured: false }), { status: "pending" });
  assert.deepEqual(check({ ...captured, amount_refunded: 1 }), { status: "closed" });
  assert.equal(check({ ...captured, captured: false }), null);
  assert.equal(check({ ...captured, order_id: "order_Other" }), null);
  assert.equal(check({ ...captured, currency: "USD" }), null);
  assert.equal(check({ ...captured, amount_refunded: -1 }), null);
});
