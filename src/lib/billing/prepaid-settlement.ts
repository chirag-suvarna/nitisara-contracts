import "server-only";

import {
  activateBillingOrder, claimPrepaidOrderReview, closeBillingOrder, closeUnstartedBillingOrder,
  markPayPalCaptureAttempt, readBillingOrder, readDuePrepaidOrders, type BillingOrder,
} from "@/lib/mongo/store";

import { finishPayPal } from "./paypal";
import { sandboxCheckoutProviders } from "./providers";
import type { BillingProvider } from "./types";

export async function settlePrepaidOrder(order: BillingOrder, now: Date, observeOnly?: true) {
  if (order.reversedAt) return { ok: true as const, status: "reversed" as const };
  if (order.status === "paid" && order.paidThrough) {
    return { ok: true as const, status: "paid" as const, paidThrough: order.paidThrough };
  }
  if (order.status === "closed") return { ok: true as const, status: "closed" as const };
  const clock = now.toISOString();
  if ((order.status === "starting" && order.reviewAfter && order.reviewAfter <= clock)
    || (order.captureUntil && order.captureUntil <= clock && !order.captureAttempted)) {
    const stopped = await closeUnstartedBillingOrder(order, now);
    if (!stopped.ok) return stopped;
    if (stopped.closed) return { ok: true as const, status: "closed" as const };
  }
  if (!order.reference) return { ok: true as const, status: "pending" as const };
  const lookup = {
    id: order._id, reference: order.reference, currency: order.currency, amountMinor: order.amountMinor, observeOnly,
  };
  const outcome = order.provider === "paypal"
    ? await finishPayPal(lookup, async () => {
      const attempt = await markPayPalCaptureAttempt(order, new Date());
      if (!attempt.ok) throw new Error(attempt.error);
      return attempt.allowed;
    })
    : await sandboxCheckoutProviders[order.provider].finish(lookup);
  if (outcome.status === "paid") {
    const granted = await activateBillingOrder(order, outcome.receipt, now);
    if (!granted.ok) return granted;
    if (granted.reversed) return { ok: true as const, status: "reversed" as const };
    return { ok: true as const, status: "paid" as const, paidThrough: granted.paidThrough };
  }
  if (outcome.status === "closed") {
    const stopped = await closeBillingOrder(order.userId, order._id, order.reference);
    if (!stopped.ok) return stopped;
    if (stopped.closed) return { ok: true as const, status: "closed" as const };
    const fresh = await readBillingOrder(order.userId, order._id);
    if (!fresh.ok) return fresh;
    if (fresh.order?.reversedAt) return { ok: true as const, status: "reversed" as const };
    if (fresh.order?.status === "paid" && fresh.order.paidThrough) {
      return { ok: true as const, status: "paid" as const, paidThrough: fresh.order.paidThrough };
    }
    if (fresh.order?.status === "closed") return { ok: true as const, status: "closed" as const };
  }
  return { ok: true as const, status: "pending" as const };
}

export async function sweepPrepaidOrders(
  providers: readonly BillingProvider[], now: Date, selection?: { userId?: string; promoCode?: string },
): Promise<boolean> {
  if (!providers.length) return true;
  const selected = await readDuePrepaidOrders(providers, now, selection);
  if (!selected.ok) return false;
  const results = await Promise.allSettled(selected.due.map(async (order) => {
    if (order.status === "pending") {
      const claim = await claimPrepaidOrderReview(order, now);
      if (!claim.ok || !claim.claimed) return claim.ok;
    }
    return (await settlePrepaidOrder(order, now, true)).ok;
  }));
  return results.every((result) => result.status === "fulfilled" && result.value);
}
