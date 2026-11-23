import { plainRecord } from "../contracts/input";
import type { BillingCurrency, BillingProvider } from "./types";

export type ReversalReason = "refund" | "dispute" | "reversal";
export const REVERSAL_LABELS: Record<ReversalReason, string> = {
  refund: "Refunded", dispute: "Dispute resolved in buyer's favour", reversal: "Reversed",
};
export type PaymentReversal = {
  provider: BillingProvider;
  receipt: string;
  reason: ReversalReason;
  currency: BillingCurrency;
  amountMinor: number;
};

export const STRIPE_CHARGE = /^ch_[A-Za-z0-9]{1,120}$/;
const STRIPE_INTENT = /^pi_[A-Za-z0-9]{1,120}$/;
const STRIPE_DISPUTE = /^dp_[A-Za-z0-9]{1,120}$/;
const RAZORPAY_PAYMENT = /^pay_[A-Za-z0-9]{1,64}$/;
const PAYPAL_CAPTURE = /^[A-Z0-9]{8,64}$/;
const PAYPAL_DISPUTE = /^[A-Za-z0-9-]{1,80}$/;

export type ReversalTarget =
  | { provider: "stripe"; reason: "refund" | "dispute"; id: string }
  | { provider: "razorpay"; reason: "refund"; id: string }
  | { provider: "razorpay"; reason: "dispute"; id: string; amountMinor: number; currency: BillingCurrency }
  | { provider: "paypal"; reason: "refund" | "dispute" | "reversal"; id: string; money?: Money; sale?: true };

type Money = { amountMinor: number; currency: BillingCurrency };

function itemId(value: unknown, format: RegExp): string | null {
  return typeof value === "string" && format.test(value) ? value : null;
}

function minorAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function minorMoney(value: unknown, code: unknown): Money | null {
  if (!minorAmount(value)) return null;
  if (code === "INR" || code === "inr") return { amountMinor: value, currency: "INR" };
  if (code === "USD" || code === "usd") return { amountMinor: value, currency: "USD" };
  return null;
}

function payPalMoney(value: unknown): Money | null {
  const money = plainRecord(value);
  if (typeof money?.value !== "string" || !/^\d{1,12}(?:\.\d{1,2})?$/.test(money.value)) return null;
  const [whole, fraction = ""] = money.value.split(".");
  return minorMoney(Number(whole) * 100 + Number(fraction.padEnd(2, "0")), money.currency_code);
}

function matchesMoney(value: Money | null, expected: Money): boolean {
  return value?.amountMinor === expected.amountMinor && value.currency === expected.currency;
}

function paypalCaptureLink(value: unknown): string | null {
  if (!Array.isArray(value)) return null;
  for (const item of value) {
    const link = plainRecord(item);
    if (link?.rel !== "up" || typeof link.href !== "string") continue;
    const url = URL.parse(link.href);
    if (url && (url.origin === "https://api-m.sandbox.paypal.com" || url.origin === "https://api.sandbox.paypal.com")
      && !url.username && !url.password && !url.search && !url.hash) {
      const match = /^\/v2\/payments\/captures\/([A-Z0-9]{8,64})$/.exec(url.pathname);
      if (match) return match[1];
    }
  }
  return null;
}

// The caller must authenticate the original webhook bytes before selecting a provider object.
export function reversalTarget(provider: BillingProvider, payload: Record<string, unknown>): ReversalTarget | null {
  if (provider === "stripe") {
    if (payload.livemode !== false) return null;
    const object = plainRecord(plainRecord(payload.data)?.object);
    if (payload.type === "charge.refunded") {
      const id = object?.object === "charge" && itemId(object.id, STRIPE_CHARGE);
      return id ? { provider, reason: "refund", id } : null;
    }
    if (payload.type === "refund.updated") {
      const id = object?.object === "refund" && object.status === "succeeded" && itemId(object.charge, STRIPE_CHARGE);
      return id ? { provider, reason: "refund", id } : null;
    }
    const id = payload.type === "charge.dispute.closed" && object?.object === "dispute" && object.status === "lost"
      && itemId(object.id, STRIPE_DISPUTE);
    return id ? { provider, reason: "dispute", id } : null;
  }
  if (provider === "razorpay") {
    const body = plainRecord(payload.payload);
    if (payload.event === "refund.processed") {
      const refund = plainRecord(plainRecord(body?.refund)?.entity);
      const id = refund?.entity === "refund" && refund.status === "processed" && itemId(refund.payment_id, RAZORPAY_PAYMENT);
      return id ? { provider, reason: "refund", id } : null;
    }
    const dispute = plainRecord(plainRecord(body?.dispute)?.entity);
    const id = payload.event === "payment.dispute.lost" && dispute?.entity === "dispute" && dispute.status === "lost"
      && itemId(dispute.payment_id, RAZORPAY_PAYMENT);
    const money = minorMoney(dispute?.amount, dispute?.currency);
    return id && money && dispute?.amount_deducted === money.amountMinor
      ? { provider, reason: "dispute", id, ...money } : null;
  }

  const resource = plainRecord(payload.resource);
  if (payload.event_type === "CUSTOMER.DISPUTE.RESOLVED") {
    const id = itemId(resource?.dispute_id, PAYPAL_DISPUTE);
    return id ? { provider, reason: "dispute", id } : null;
  }
  if (payload.event_type === "PAYMENT.SALE.REFUNDED" || payload.event_type === "PAYMENT.SALE.REVERSED") {
    const reason = payload.event_type === "PAYMENT.SALE.REFUNDED" ? "refund" : "reversal";
    const id = itemId(resource?.sale_id, PAYPAL_CAPTURE)
      ?? (payload.resource_type === "sale" ? itemId(resource?.id, PAYPAL_CAPTURE) : null);
    if (!id) return null;
    const amount = plainRecord(resource?.amount);
    const money = payPalMoney({ value: amount?.total, currency_code: amount?.currency });
    return { provider, reason, id, sale: true, ...(money ? { money } : {}) };
  }
  const refunded = payload.event_type === "PAYMENT.CAPTURE.REFUNDED";
  if (!refunded && payload.event_type !== "PAYMENT.CAPTURE.REVERSED") return null;
  const related = plainRecord(plainRecord(resource?.supplementary_data)?.related_ids);
  const id = itemId(related?.capture_id, PAYPAL_CAPTURE) ?? paypalCaptureLink(resource?.links)
    ?? (payload.resource_type === "capture" ? itemId(resource?.id, PAYPAL_CAPTURE) : null);
  if (!id) return null;
  if (refunded) return { provider, reason: "refund", id };
  const money = payPalMoney(resource?.amount);
  return { provider, reason: "reversal", id, ...(money ? { money } : {}) };
}

export function stripeCharge(value: unknown, chargeId: string) {
  const charge = plainRecord(value);
  const receipt = itemId(charge?.payment_intent, STRIPE_INTENT);
  const money = minorMoney(charge?.amount_captured, charge?.currency);
  if (!receipt || !money || charge?.object !== "charge" || charge.id !== chargeId || charge.livemode !== false
    || charge.status !== "succeeded" || charge.captured !== true || charge.paid !== true) return null;
  return { receipt, ...money, fullRefund: charge.refunded === true && charge.amount_refunded === money.amountMinor };
}

export function stripeLostDispute(value: unknown, disputeId: string) {
  const dispute = plainRecord(value);
  const chargeId = itemId(dispute?.charge, STRIPE_CHARGE);
  const receipt = itemId(dispute?.payment_intent, STRIPE_INTENT);
  const money = minorMoney(dispute?.amount, dispute?.currency);
  return dispute?.id === disputeId && dispute.object === "dispute" && dispute.livemode === false
    && dispute.status === "lost" && chargeId && receipt && money ? { chargeId, receipt, ...money } : null;
}

export function razorpayCapturedPayment(value: unknown, paymentId: string) {
  const payment = plainRecord(value);
  const money = minorMoney(payment?.amount, payment?.currency);
  if (!money || payment?.id !== paymentId || payment.entity !== "payment" || payment.captured !== true
    || (payment.status !== "captured" && payment.status !== "refunded")) return null;
  return { ...money, fullRefund: payment.refund_status === "full" && payment.amount_refunded === money.amountMinor };
}

export function paypalCaptureReversal(value: unknown, target: Extract<ReversalTarget, { provider: "paypal" }>): PaymentReversal | null {
  const capture = plainRecord(value);
  const money = payPalMoney(capture?.amount);
  if (capture?.id !== target.id || !money || target.reason === "dispute") return null;
  const reversed = target.reason === "reversal" && target.money && matchesMoney(money, target.money)
    && (capture.status === "DECLINED" || capture.status === "FAILED");
  if (capture.status !== "REFUNDED" && !reversed) return null;
  return { provider: "paypal", receipt: target.id, reason: target.reason, ...money };
}

export function paypalLostDispute(value: unknown, targetId: string) {
  const dispute = plainRecord(value);
  const outcome = plainRecord(dispute?.dispute_outcome);
  const amount = payPalMoney(outcome?.amount_refunded);
  if (dispute?.dispute_id !== targetId || dispute.status !== "RESOLVED" || !amount
    || (outcome?.outcome_code !== "RESOLVED_BUYER_FAVOUR" && outcome?.outcome_code !== "ACCEPTED")
    || !Array.isArray(dispute.disputed_transactions) || dispute.disputed_transactions.length !== 1) return null;
  const transaction = plainRecord(dispute.disputed_transactions[0]);
  const receipt = itemId(transaction?.seller_transaction_id, PAYPAL_CAPTURE);
  return receipt && matchesMoney(payPalMoney(transaction?.gross_amount), amount) ? { receipt, ...amount } : null;
}

export function paypalSaleReversal(value: unknown, target: Extract<ReversalTarget, { provider: "paypal" }>): PaymentReversal | null {
  const sale = plainRecord(value);
  const amount = plainRecord(sale?.amount);
  const money = payPalMoney({ value: amount?.total, currency_code: amount?.currency });
  if (sale?.id !== target.id || !money || target.reason === "dispute") return null;
  const reversed = target.reason === "reversal" && target.money && matchesMoney(money, target.money)
    && (sale.state === "denied" || sale.state === "reversed");
  if (sale.state !== "refunded" && !reversed) return null;
  return { provider: "paypal", receipt: target.id, reason: target.reason, ...money };
}

export function fullReversal(
  provider: BillingProvider, receipt: string, reason: ReversalReason, payment: Money, reversed: Money,
): PaymentReversal | null {
  return matchesMoney(payment, reversed)
    ? { provider, receipt, reason, currency: reversed.currency, amountMinor: reversed.amountMinor } : null;
}

export function processedRefundTotal(
  items: readonly unknown[], provider: "stripe" | "razorpay", payment: string, currency: BillingCurrency, seen: Set<string>,
): number {
  let total = 0;
  for (const value of items) {
    const refund = plainRecord(value);
    const stripe = provider === "stripe";
    const id = itemId(refund?.id, stripe ? /^re_[A-Za-z0-9]{1,120}$/ : /^rfnd_[A-Za-z0-9]{1,64}$/);
    if (!id || seen.has(id) || (stripe ? refund?.charge : refund?.payment_id) !== payment
      || (stripe ? refund?.object : refund?.entity) !== "refund"
      || refund?.status !== (stripe ? "succeeded" : "processed")) continue;
    const money = minorMoney(refund.amount, refund.currency);
    if (money?.currency !== currency) continue;
    seen.add(id);
    total += money.amountMinor;
  }
  return total;
}
