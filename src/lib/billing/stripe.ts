import "server-only";

import { sandboxProviders } from "./config";
import {
  isStripeSessionId,
  STRIPE_API_VERSION,
  stripeCheckoutForm,
  stripeCheckoutOutcome,
  stripeCheckoutRedirect,
} from "./stripe-session";
import type { BillingLookup, BillingOutcome, BillingRedirect, BillingStart } from "./types";

const API = "https://api.stripe.com";
const SESSIONS = "/v1/checkout/sessions";

export async function stripeRequest(path: string, post?: { id: string; body: URLSearchParams }): Promise<unknown> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !sandboxProviders(process.env).includes("stripe")) throw new Error("checkout_unavailable");

  const headers = new Headers({ authorization: `Bearer ${key}`, "stripe-version": STRIPE_API_VERSION });
  if (post) headers.set("idempotency-key", post.id);

  try {
    const response = await fetch(`${API}${path}`, {
      method: post ? "POST" : "GET",
      body: post?.body,
      headers,
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
      cache: "no-store",
    });
    if (response.ok) return await response.json();
  } catch {
    // Provider failures leave the billing state unchanged.
  }
  throw new Error("checkout_unavailable");
}

export async function startStripe(input: BillingStart): Promise<BillingRedirect> {
  const session = await stripeRequest(SESSIONS, { id: input.id, body: stripeCheckoutForm(input) });
  return stripeCheckoutRedirect(session, input);
}

export async function finishStripe(order: BillingLookup): Promise<BillingOutcome> {
  if (!isStripeSessionId(order.reference)) throw new Error("checkout_unavailable");
  const query = new URLSearchParams({ "expand[]": "payment_intent" });
  const session = await stripeRequest(`${SESSIONS}/${order.reference}?${query}`);
  return stripeCheckoutOutcome(session, order);
}
