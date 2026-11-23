import "server-only";

import {
  closeUnissuedSubscription, lookupSubscription, recordSubscriptionCharge, updateSubscriptionState,
  type BillingSubscription,
} from "../mongo/subscription-store";
import { subscriptionEvent } from "./subscription-events";
import { cancelSubscription, latestSubscriptionCharge, subscriptionCharge, subscriptionState } from "./subscription-providers";
import type { BillingProvider } from "./types";

export async function refreshSubscription(order: BillingSubscription, cancel: boolean) {
  if (!order.reference) return cancel ? closeUnissuedSubscription(order) : { ok: true as const, order };
  const lookup = { ...order, id: order._id, reference: order.reference };
  const state = await subscriptionState(lookup);
  const current = cancel ? await cancelSubscription(lookup, state) : state;
  if (cancel) return updateSubscriptionState(order, current.status, current.subscription);
  const charge = await latestSubscriptionCharge(lookup, current);
  if (charge) {
    const record = await recordSubscriptionCharge(order, charge, new Date());
    if (!record?.ok) return { ok: false as const, error: "store_unavailable" as const };
  }
  return updateSubscriptionState(order, current.status, current.subscription);
}

export async function handleSubscriptionEvent(provider: BillingProvider, payload: Record<string, unknown>) {
  const event = subscriptionEvent(provider, payload);
  if (!event) return "ignored";
  const lookup = await lookupSubscription(provider, event.reference, event.checkout);
  if (!lookup.ok) return "retry";
  const order = lookup.order;
  if (!order) return "handled";
  if (!order.reference) return "retry";
  const expected = { ...order, id: order._id, reference: order.reference };
  const state = await subscriptionState(expected);
  if (event.reference !== order.reference && event.reference !== state.subscription) return "retry";
  if (event.charge) {
    if (!state.subscription) return "retry";
    const charge = await subscriptionCharge(expected, state.subscription, event.charge, event.occurredAt);
    if (!charge) return "retry";
    const recorded = await recordSubscriptionCharge(order, charge, new Date());
    if (!recorded?.ok) return "retry";
  }
  const saved = await updateSubscriptionState(order, state.status, state.subscription);
  return saved.ok ? "handled" : "retry";
}
