import { createHash } from "node:crypto";

import { safeId } from "../contracts/access";
import { plainRecord } from "../contracts/input";
import type { BillingLookup, BillingOutcome, BillingRedirect, BillingStart } from "./types";

export const STRIPE_API_VERSION = "2026-10-28.endive";

export function isStripeSessionId(value: unknown): value is string {
  return typeof value === "string" && /^cs_test_[A-Za-z0-9]{1,120}$/.test(value);
}

type ExpectedOrder = Pick<BillingStart, "id" | "amountMinor" | "currency">;

function validOrder(order: ExpectedOrder): boolean {
  return safeId(order.id)
    && Number.isSafeInteger(order.amountMinor) && order.amountMinor > 0
    && (order.currency === "INR" || order.currency === "USD");
}

export function stripeCheckoutForm(input: BillingStart): URLSearchParams {
  if (!validOrder(input)) throw new Error("checkout_unavailable");
  // Keep the label stable for Stripe's idempotency check across retries.
  const digest = createHash("sha256").update(input.id).digest().subarray(0, 8);
  const suffix = Array.from(digest, (byte) => String.fromCharCode(97 + (byte % 26))).join("");
  return new URLSearchParams({
    mode: "payment",
    ui_mode: "hosted_page",
    client_reference_id: input.id,
    integration_identifier: `contractgenerate-${suffix}`,
    success_url: input.returnUrl,
    cancel_url: input.cancelUrl,
    "adaptive_pricing[enabled]": "false",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": input.currency.toLowerCase(),
    "line_items[0][price_data][unit_amount]": String(input.amountMinor),
    "line_items[0][price_data][product_data][name]": input.title.slice(0, 120),
  });
}

function matchingSession(value: unknown, order: ExpectedOrder) {
  const session = plainRecord(value);
  if (!validOrder(order) || !session || !isStripeSessionId(session.id)
    || session.object !== "checkout.session" || session.livemode !== false || session.mode !== "payment"
    || session.client_reference_id !== order.id || session.amount_total !== order.amountMinor
    || session.currency !== order.currency.toLowerCase()) {
    throw new Error("checkout_unavailable");
  }
  return { session, id: session.id };
}

export function stripeCheckoutRedirect(value: unknown, input: BillingStart): BillingRedirect {
  const { session, id } = matchingSession(value, input);
  if (session.status !== "open" || session.payment_status !== "unpaid" || typeof session.url !== "string") {
    throw new Error("checkout_unavailable");
  }
  const url = URL.parse(session.url);
  if (!url || url.origin !== "https://checkout.stripe.com" || url.username || url.password
    || !/^\/[A-Za-z0-9_-]+\/pay\/[A-Za-z0-9_]+$/.test(url.pathname)
    || url.pathname.split("/").at(-1) !== id) {
    throw new Error("checkout_unavailable");
  }
  return { reference: id, url: url.href };
}

export function stripeCheckoutOutcome(value: unknown, order: BillingLookup): BillingOutcome {
  const { session, id } = matchingSession(value, order);
  if (id === order.reference) {
    const intent = plainRecord(session.payment_intent);
    const receipt = intent?.id ?? session.payment_intent;
    if (session.status === "complete" && session.payment_status === "paid"
      && typeof receipt === "string" && /^pi_[A-Za-z0-9]{1,120}$/.test(receipt)
      && (!intent || (intent.object === "payment_intent" && intent.status === "succeeded"))) {
      return { status: "paid", receipt };
    }
    if (session.payment_status === "unpaid") {
      if (session.status === "expired") return { status: "closed" };
      if (session.status === "complete" && intent?.object === "payment_intent"
        && (intent.status === "canceled" || intent.status === "requires_payment_method")) return { status: "closed" };
      if (session.status === "open" || session.status === "complete") return { status: "pending" };
    }
  }
  throw new Error("checkout_unavailable");
}
