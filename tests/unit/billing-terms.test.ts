import assert from "node:assert/strict";
import test from "node:test";

import { applyPrepaidGrant, nextPrepaidGrantAt, prepaidAccessAt } from "../../src/lib/billing/prepaid-access";
import { currencyFor, sandboxOrigin, sandboxProviders } from "../../src/lib/billing/config";
import { prepaidPromoPrice } from "../../src/lib/billing/promo";
import { sandboxReceiptPdf } from "../../src/lib/billing/receipt";
import { activePlan, checkoutPrice, prepaidEnd, sandboxCheckout, SANDBOX_TERM } from "../../src/lib/billing/terms";
import { subInfo } from "../../src/lib/contracts/overview";
import { BUILTIN_PLANS, isPaidPlan, mergePlans, planByKey } from "../../src/lib/contracts/plans";
import { BUILTIN_PROMOS } from "../../src/lib/contracts/promos";

const id = "e78cb781-c3fc-43e1-b900-95387977f4d3";

test("built-in paid access is independent of catalog price overlays", () => {
  const plans = mergePlans(BUILTIN_PLANS.map((plan) => ({ ...plan, price: plan.key === "free" ? 999 : 0 })));
  assert.equal(isPaidPlan(planByKey(plans, "free")), false);
  assert.equal(isPaidPlan(planByKey(plans, "pro")), true);
  assert.equal(isPaidPlan(planByKey(plans, "yearly")), true);
});

test("sandbox receipt shows actual currency and labels legacy timestamps", () => {
  const receipt = { id, provider: "paypal", cycle: "annual", currency: "USD", amountMinor: 499_000,
    createdAt: "2028-01-31T10:15:00.000Z", paidAt: null } as const;
  const file = new TextDecoder().decode(sandboxReceiptPdf(receipt, "token-for-test"));
  assert.match(file, /^%PDF-/);
  assert.match(file, /Test transaction\. No money was charged/);
  assert.match(file, /USD\s4,990\.00/);
  assert.ok(file.includes("Checkout created \\(UTC\\): 2028-01-31"));
  assert.match(file, /Payment reference: token-for-test/);
  const confirmed = new TextDecoder().decode(sandboxReceiptPdf({ ...receipt, paidAt: receipt.createdAt }, "token-for-test"));
  assert.ok(confirmed.includes("Confirmed \\(UTC\\)"));
});

test("prepaid access replay preserves independent grants and February calendar clipping", () => {
  const empty = { plan: "free", paidThrough: "" };
  const first = { cycle: "monthly" as const, paidAt: "2028-01-31T10:00:00.000Z" };
  const second = { cycle: "annual" as const, grantAt: "2028-02-04T10:00:00.000Z" };
  const bought = applyPrepaidGrant(applyPrepaidGrant(empty, first), second);
  assert.deepEqual(bought, { plan: "yearly", paidThrough: "2029-02-28T10:00:00.000Z" });
  const retained = applyPrepaidGrant(empty, second);
  assert.deepEqual(retained, { plan: "yearly", paidThrough: "2029-02-04T10:00:00.000Z" });
  assert.deepEqual(prepaidAccessAt(retained, new Date("2029-02-04T10:00:00.000Z")), { ...empty, subState: "" });
  assert.deepEqual(applyPrepaidGrant(empty, { cycle: "monthly", paidThrough: "2028-03-12T10:00:00.000Z" }),
    { plan: "pro", paidThrough: "2028-03-12T10:00:00.000Z" });
  assert.equal(nextPrepaidGrantAt(second.grantAt, new Date(first.paidAt)), "2028-02-04T10:00:00.001Z");
});

test("sandbox uses a canonical return origin and never enables live-mode keys", () => {
  const env = { BILLING_MODE: "sandbox", NEXT_PUBLIC_SITE_URL: "https://example.invalid" };
  assert.equal(sandboxOrigin(env), "https://example.invalid");
  assert.equal(sandboxOrigin({ ...env, NEXT_PUBLIC_SITE_URL: "https://example.invalid/extra" }), null);
  assert.equal(sandboxOrigin({ ...env, NEXT_PUBLIC_SITE_URL: "http://example.invalid" }), null);
  assert.equal(sandboxOrigin({ ...env, NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3141" }), "http://127.0.0.1:3141");
  assert.deepEqual(sandboxProviders({ ...env, STRIPE_SECRET_KEY: "sk_live_Example", RAZORPAY_KEY_ID: "rzp_live_Example", RAZORPAY_KEY_SECRET: "token-for-test" }), []);
  assert.deepEqual(sandboxProviders({ ...env, PAYPAL_CLIENT_ID: "token-for-test", PAYPAL_CLIENT_SECRET: "token-for-test" }), ["paypal"]);
});

test("checkout accepts only a provider, term and owned-id lookup, with amount set by the server", () => {
  assert.deepEqual(sandboxCheckout({ action: "start", id, provider: "paypal", cycle: "annual", amountMinor: 1, currency: "INR" }), {
    action: "start", id, provider: "paypal", cycle: "annual", code: "",
  });
  assert.equal(sandboxCheckout({ action: "start", id, provider: "other", cycle: "annual" }), null);
  assert.equal(sandboxCheckout({ action: "start", id, provider: "paypal", cycle: "annual", expectedAmountMinor: 1.5 }), null);
  assert.deepEqual(sandboxCheckout({ action: "start", id, provider: "paypal", cycle: "annual", code: "WELCOME10", expectedAmountMinor: 449_100 }), {
    action: "start", id, provider: "paypal", cycle: "annual", code: "WELCOME10", expectedAmountMinor: 449_100,
  });
  assert.equal(sandboxCheckout({ action: "confirm", id: "../invalid" }), null);
  assert.deepEqual(sandboxCheckout({ action: "confirm", id, reference: "ignored" }), { action: "confirm", id });
  assert.equal(checkoutPrice("monthly"), 49900);
  assert.equal(checkoutPrice("annual"), 499000);
  assert.equal(currencyFor("paypal"), "USD");
  assert.equal(currencyFor("stripe"), "INR");
});

test("the prepaid promo amount matches the catalogue and reserves only eligible capacity", () => {
  const [welcome, flat] = BUILTIN_PROMOS;
  const today = "2028-01-31";
  const limited = { ...welcome, maxUses: 3, uses: 1 };
  assert.deepEqual(prepaidPromoPrice("monthly", "INR", limited, today, 1), { ok: true, amountMinor: 44_900 });
  assert.deepEqual(prepaidPromoPrice("annual", "USD", limited, today, 1), { ok: true, amountMinor: 449_100 });
  const filled = prepaidPromoPrice("monthly", "INR", limited, today, 2);
  assert.equal(filled.ok, false);
  if (!filled.ok) assert.match(filled.reason, /maximum/);
  assert.equal(prepaidPromoPrice("annual", "INR", { ...welcome, scope: "include", scopePlans: ["pro"] }, today).ok, false);
  assert.equal(prepaidPromoPrice("monthly", "INR", { ...welcome, expiresAt: "2028-01-30" }, today).ok, false);
  assert.deepEqual(prepaidPromoPrice("monthly", "INR", flat, today), { ok: true, amountMinor: 39_900 });
  assert.equal(prepaidPromoPrice("monthly", "USD", flat, today).ok, false);
});

test("a completed term extends current sandbox access, clips month end and expires at the boundary", () => {
  const now = new Date("2028-01-31T10:15:00.000Z");
  const end = prepaidEnd("monthly", now, "");
  assert.equal(end, "2028-02-29T10:15:00.000Z");
  assert.equal(prepaidEnd("annual", now, end), "2029-02-28T10:15:00.000Z");
  assert.equal(activePlan("pro", SANDBOX_TERM, end, now.getTime(), true), "pro");
  assert.equal(activePlan("pro", SANDBOX_TERM, end, Date.parse(end), true), "free");
  assert.equal(activePlan("pro", SANDBOX_TERM, end, now.getTime(), false), "free");
  assert.equal(activePlan("pro", "active", "", Date.parse(end), false), "pro");
  assert.equal(subInfo({
    id, first: "Sandbox", last: "Buyer", email: "buyer@example.invalid", phone: "", plan: "pro",
    acct: "active", memberSince: "", contracts: 0, lastActive: "", status: "Idle", subState: SANDBOX_TERM, paidThrough: end,
  }, BUILTIN_PLANS, now), null);
});
