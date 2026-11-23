import "server-only";

import { CYCLE_META } from "../contracts/checkout";
import { plainRecord } from "../contracts/input";
import { paypalAccessToken } from "./paypal";
import { razorpayRequest } from "./razorpay";
import { stripeRequest } from "./stripe";
import { isStripeSessionId, stripeCheckoutForm } from "./stripe-session";
import { readRazorpayRecurringCharge, readStripeRecurringCharge } from "./subscription-events";
import {
  PAYPAL_SALE, PAYPAL_SUBSCRIPTION, paypalMinor, RAZORPAY_PAYMENT, RAZORPAY_SUBSCRIPTION,
  razorpayCycles, readPayPalSubscriptionCharge, STRIPE_INVOICE, STRIPE_SUBSCRIPTION,
  type SubscriptionCharge, type SubscriptionStatus, type SubscriptionTerms,
} from "./subscription-terms";
import type { BillingRedirect } from "./types";

type Check = { status: SubscriptionStatus; subscription?: string; invoice?: string; customer?: string };
type Lookup = SubscriptionTerms & { reference: string };
const STRIPE_CHECKOUT = "/v1/checkout/sessions";

function unavailable(): never {
  throw new Error("payments_unavailable");
}

async function paypalBilling(path: string, post?: { id: string; body: object }): Promise<unknown> {
  const response = await fetch(`https://api-m.sandbox.paypal.com/v1/billing${path}`, {
    method: post ? "POST" : "GET", body: post ? JSON.stringify(post.body) : undefined,
    headers: {
      authorization: `Bearer ${await paypalAccessToken()}`,
      ...(post ? { "content-type": "application/json", "PayPal-Request-Id": post.id } : {}),
    },
    signal: AbortSignal.timeout(8000), redirect: "error", cache: "no-store",
  });
  if (!response.ok) unavailable();
  return response.status === 204 ? null : response.json();
}

function hostedRedirect(rawUrl: unknown, reference: string, host: string): BillingRedirect {
  const parsed = typeof rawUrl === "string" ? URL.parse(rawUrl) : null;
  if (!parsed || parsed.origin !== host || parsed.username || parsed.password) unavailable();
  return { reference, url: parsed.href };
}

export async function startSubscription(terms: SubscriptionTerms, origin: string): Promise<BillingRedirect> {
  const returnUrl = new URL("/", origin);
  returnUrl.searchParams.set("subscription", terms.id);
  const cancelUrl = new URL(returnUrl);
  cancelUrl.searchParams.set("subscription_cancel", "1");

  if (terms.provider === "stripe") {
    const form = stripeCheckoutForm({ ...terms, title: CYCLE_META[terms.cycle].billName,
      returnUrl: returnUrl.href, cancelUrl: cancelUrl.href });
    form.set("mode", "subscription");
    form.delete("adaptive_pricing[enabled]");
    form.set("line_items[0][price_data][recurring][interval]", terms.cycle === "annual" ? "year" : "month");
    form.set("subscription_data[metadata][checkout_id]", terms.id);
    const session = plainRecord(await stripeRequest(STRIPE_CHECKOUT, { id: terms.id, body: form }));
    if (!session || !isStripeSessionId(session.id) || session.livemode !== false || session.mode !== "subscription"
      || session.client_reference_id !== terms.id || session.status !== "open"
      || session.currency !== "inr" || session.amount_total !== terms.amountMinor) unavailable();
    const checkout = hostedRedirect(session.url, session.id, "https://checkout.stripe.com");
    if (!new URL(checkout.url).pathname.endsWith(`/pay/${checkout.reference}`)) unavailable();
    return checkout;
  }

  if (terms.provider === "razorpay") {
    if (!/^plan_[A-Za-z0-9]{1,64}$/.test(terms.planId)) unavailable();
    const plan = plainRecord(await razorpayRequest(`/plans/${terms.planId}`));
    const item = plainRecord(plan?.item);
    if (plan?.id !== terms.planId || plan.interval !== 1 || plan.period !== (terms.cycle === "annual" ? "yearly" : "monthly")
      || item?.currency !== terms.currency || item.amount !== terms.amountMinor) unavailable();
    const sub = plainRecord(await razorpayRequest("/subscriptions", {
      plan_id: terms.planId, quantity: 1, total_count: razorpayCycles(terms.cycle), customer_notify: false,
      expire_by: Math.floor(Date.now() / 1000) + 1800, notes: { checkout_id: terms.id },
    }));
    if (typeof sub?.id !== "string" || !RAZORPAY_SUBSCRIPTION.test(sub.id) || sub.plan_id !== terms.planId
      || plainRecord(sub.notes)?.checkout_id !== terms.id || sub.status !== "created") unavailable();
    return hostedRedirect(sub.short_url, sub.id, "https://rzp.io");
  }

  if (!/^P-[A-Z0-9]{4,36}$/.test(terms.planId)) unavailable();
  const plan = plainRecord(await paypalBilling(`/plans/${terms.planId}`));
  const cycles = plan?.billing_cycles;
  const cycle = Array.isArray(cycles) && cycles.length === 1 ? plainRecord(cycles[0]) : null;
  const frequency = plainRecord(cycle?.frequency);
  const pricing = plainRecord(cycle?.pricing_scheme);
  const preferences = plainRecord(plan?.payment_preferences);
  if (plan?.id !== terms.planId || plan.status !== "ACTIVE" || cycle?.tenure_type !== "REGULAR"
    || frequency?.interval_unit !== (terms.cycle === "annual" ? "YEAR" : "MONTH")
    || frequency?.interval_count !== 1 || cycle.total_cycles !== 0
    || paypalMinor(pricing?.fixed_price, terms.currency) !== terms.amountMinor
    || (preferences?.setup_fee && paypalMinor(preferences.setup_fee, terms.currency) !== 0)
    || preferences?.auto_bill_outstanding !== false) unavailable();
  const sub = plainRecord(await paypalBilling("/subscriptions", { id: terms.id, body: {
    plan_id: terms.planId, custom_id: terms.id, quantity: "1",
    application_context: { shipping_preference: "NO_SHIPPING", user_action: "SUBSCRIBE_NOW", return_url: returnUrl.href, cancel_url: cancelUrl.href },
  } }));
  if (typeof sub?.id !== "string" || !PAYPAL_SUBSCRIPTION.test(sub.id) || sub.status !== "APPROVAL_PENDING" || !Array.isArray(sub.links)) unavailable();
  const approval = sub.links.map(plainRecord).find((link) => link?.rel === "approve");
  return hostedRedirect(approval?.href, sub.id, "https://www.sandbox.paypal.com");
}

async function stripeState(order: Lookup): Promise<Check> {
  if (!isStripeSessionId(order.reference)) unavailable();
  const checkout = plainRecord(await stripeRequest(`${STRIPE_CHECKOUT}/${order.reference}`));
  if (!checkout || checkout.id !== order.reference || checkout.livemode !== false || checkout.mode !== "subscription"
    || checkout.client_reference_id !== order.id || checkout.currency !== "inr" || checkout.amount_total !== order.amountMinor) unavailable();
  if (checkout.status === "expired") return { status: "closed" };
  if (checkout.status === "open") return { status: "pending" };
  const subscription = checkout.subscription;
  if (checkout.status !== "complete" || typeof subscription !== "string" || !STRIPE_SUBSCRIPTION.test(subscription)) unavailable();
  const data = plainRecord(await stripeRequest(`/v1/subscriptions/${subscription}`));
  if (data?.id !== subscription || data.livemode !== false || plainRecord(data.metadata)?.checkout_id !== order.id) unavailable();
  const invoice = typeof data.latest_invoice === "string" && STRIPE_INVOICE.test(data.latest_invoice) ? data.latest_invoice : undefined;
  const state = data.status;
  if (state === "canceled" || state === "incomplete_expired") return { status: "closed", subscription, invoice };
  if (data.cancel_at_period_end === true) return { status: "canceling", subscription, invoice };
  if (state === "incomplete" || state === "unpaid" || state === "paused") return { status: "pending", subscription };
  if (state === "active" || state === "past_due") return { status: "active", subscription, invoice };
  return unavailable();
}

export async function subscriptionState(order: Lookup): Promise<Check> {
  if (order.provider === "stripe") return stripeState(order);
  const subscription = order.reference;
  if (order.provider === "razorpay") {
    if (!RAZORPAY_SUBSCRIPTION.test(subscription)) unavailable();
    const data = plainRecord(await razorpayRequest(`/subscriptions/${subscription}`));
    if (data?.id !== subscription || data.plan_id !== order.planId || plainRecord(data.notes)?.checkout_id !== order.id) unavailable();
    const customer = typeof data.customer_id === "string" && /^cust_[A-Za-z0-9]{1,64}$/.test(data.customer_id) ? data.customer_id : undefined;
    if (["cancelled", "completed", "expired"].includes(String(data.status))) return { status: "closed", subscription, customer };
    if (data.status === "active") return { status: "active", subscription, customer };
    if (["created", "authenticated", "pending", "halted", "paused"].includes(String(data.status))) return { status: "pending", subscription, customer };
    return unavailable();
  }
  if (!PAYPAL_SUBSCRIPTION.test(subscription)) unavailable();
  const data = plainRecord(await paypalBilling(`/subscriptions/${subscription}`));
  if (data?.id !== subscription || data.plan_id !== order.planId || data.custom_id !== order.id) unavailable();
  if (data.status === "CANCELLED" || data.status === "EXPIRED") return { status: "closed", subscription };
  if (data.status === "ACTIVE") return { status: "active", subscription };
  if (["APPROVAL_PENDING", "APPROVED", "SUSPENDED"].includes(String(data.status))) return { status: "pending", subscription };
  return unavailable();
}

export async function cancelSubscription(order: Lookup, current: Check): Promise<Check> {
  if (current.status === "closed" || current.status === "canceling") return current;
  if (order.provider === "stripe") {
    if (!current.subscription) {
      await stripeRequest(`${STRIPE_CHECKOUT}/${order.reference}/expire`, { id: `${order.id}-expire`, body: new URLSearchParams() });
      return subscriptionState(order);
    }
    await stripeRequest(`/v1/subscriptions/${current.subscription}`, {
      id: `${order.id}-cancel`, body: new URLSearchParams({ cancel_at_period_end: "true" }),
    });
    return subscriptionState(order);
  }
  if (order.provider === "razorpay") {
    const scheduled = current.status === "active";
    const result = plainRecord(await razorpayRequest(`/subscriptions/${order.reference}/cancel`, { cancel_at_cycle_end: scheduled ? 1 : 0 }));
    if (result?.id !== order.reference) unavailable();
    if (result.status === "cancelled") return subscriptionState(order);
    if (scheduled && result.status === "active") return { ...current, status: "canceling" };
    return unavailable();
  }
  await paypalBilling(`/subscriptions/${order.reference}/cancel`, { id: `${order.id}-cancel`, body: { reason: "Cancelled by the subscriber" } });
  return { ...current, status: "closed" };
}

export async function subscriptionCharge(
  order: Lookup, subscription: string, charge: string, occurredAt?: string,
): Promise<SubscriptionCharge | null> {
  if (order.provider === "stripe") {
    if (!STRIPE_SUBSCRIPTION.test(subscription) || !STRIPE_INVOICE.test(charge)) unavailable();
    const query = new URLSearchParams({ "expand[]": "payments" });
    const data = await stripeRequest(`/v1/invoices/${charge}?${query}`);
    return readStripeRecurringCharge(data, order, subscription, charge);
  }
  if (order.provider === "razorpay") {
    if (!RAZORPAY_SUBSCRIPTION.test(subscription) || !RAZORPAY_PAYMENT.test(charge)) unavailable();
    const payment = plainRecord(await razorpayRequest(`/payments/${charge}`));
    if (typeof payment?.invoice_id !== "string" || !/^inv_[A-Za-z0-9]{1,64}$/.test(payment.invoice_id)) return null;
    const invoice = await razorpayRequest(`/invoices/${payment.invoice_id}`);
    return readRazorpayRecurringCharge(payment, invoice, order, subscription, charge);
  }
  if (!PAYPAL_SUBSCRIPTION.test(subscription) || !PAYPAL_SALE.test(charge) || !occurredAt) unavailable();
  const now = Date.now();
  const time = Date.parse(occurredAt);
  if (!Number.isFinite(time) || time > now + 60_000) return null;
  const query = new URLSearchParams({
    start_time: new Date(time - 86_400_000).toISOString(),
    end_time: new Date(Math.min(now, time + 86_400_000)).toISOString(),
  });
  const data = await paypalBilling(`/subscriptions/${subscription}/transactions?${query}`);
  return readPayPalSubscriptionCharge(data, order, charge, now);
}

export async function latestSubscriptionCharge(order: Lookup, state: Check): Promise<SubscriptionCharge | null> {
  if (!state.subscription) return null;
  if (order.provider === "stripe") return state.invoice ? subscriptionCharge(order, state.subscription, state.invoice) : null;
  if (order.provider === "razorpay") {
    if (!state.customer) return null;
    const query = new URLSearchParams({ type: "invoice", customer_id: state.customer, count: "20" });
    const list = plainRecord(await razorpayRequest(`/invoices?${query}`));
    if (!Array.isArray(list?.items)) unavailable();
    const invoices = list.items.map(plainRecord)
      .filter((invoice) => invoice?.subscription_id === state.subscription && invoice?.status === "paid")
      .sort((left, right) => Number(right?.billing_end) - Number(left?.billing_end));
    const receipt = invoices[0]?.payment_id;
    if (typeof receipt !== "string" || !RAZORPAY_PAYMENT.test(receipt)) return null;
    return subscriptionCharge(order, state.subscription, receipt);
  }
  const now = Date.now();
  const query = new URLSearchParams({ start_time: new Date(now - 29 * 86_400_000).toISOString(), end_time: new Date(now).toISOString() });
  const payload = await paypalBilling(`/subscriptions/${state.subscription}/transactions?${query}`);
  const list = plainRecord(payload)?.transactions;
  if (!Array.isArray(list)) unavailable();
  const recent = list.map(plainRecord).filter((entry) => entry?.status === "COMPLETED" && typeof entry.id === "string"
    && PAYPAL_SALE.test(entry.id)).sort((left, right) => Date.parse(String(right?.time)) - Date.parse(String(left?.time)));
  for (const entry of recent) {
    const charge = readPayPalSubscriptionCharge(payload, order, String(entry?.id), now);
    if (charge) return charge;
  }
  return null;
}
