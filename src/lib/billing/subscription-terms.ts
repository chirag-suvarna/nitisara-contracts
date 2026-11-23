import { plainRecord } from "../contracts/input";
import type { CheckoutCycle } from "../contracts/checkout";
import { checkoutId, prepaidEnd } from "./terms";
import { BILLING_PROVIDERS, type BillingCurrency, type BillingProvider } from "./types";

export const SUBSCRIPTION_STATES = ["starting", "pending", "active", "canceling", "closed"] as const;
export type SubscriptionStatus = typeof SUBSCRIPTION_STATES[number];

export type SubscriptionTerms = {
  id: string;
  provider: BillingProvider;
  cycle: CheckoutCycle;
  currency: BillingCurrency;
  amountMinor: number;
  planId: string;
};

export type SubscriptionView = Pick<SubscriptionTerms, "provider" | "cycle"> & {
  id: string;
  status: SubscriptionStatus;
  paidThrough: string | null;
  url: string | null;
};

export type SubscriptionCharge = { receipt: string; paidAt: string; paidThrough: string };

type SubscriptionInput = { action: "start"; id: string; cycle: CheckoutCycle; provider: BillingProvider }
  | { action: "refresh" | "cancel"; id: string };

export function subscriptionInput(value: unknown): SubscriptionInput | null {
  const body = plainRecord(value);
  if (!body || !checkoutId(body.id)) return null;
  if (body.action === "refresh" || body.action === "cancel") return { action: body.action, id: body.id };
  const provider = BILLING_PROVIDERS.find((name) => name === body.provider);
  if (body.action !== "start" || body.consent !== true || !provider || (body.cycle !== "monthly" && body.cycle !== "annual")) return null;
  return { action: "start", id: body.id, provider, cycle: body.cycle };
}

export function razorpayCycles(cycle: CheckoutCycle): number {
  return cycle === "monthly" ? 12 : 5;
}

export const STRIPE_SUBSCRIPTION = /^sub_[A-Za-z0-9]{1,120}$/;
export const STRIPE_INVOICE = /^in_[A-Za-z0-9]{1,120}$/;
export const RAZORPAY_SUBSCRIPTION = /^sub_[A-Za-z0-9]{1,64}$/;
export const RAZORPAY_PAYMENT = /^pay_[A-Za-z0-9]{1,64}$/;
export const PAYPAL_SUBSCRIPTION = /^I-[A-Z0-9]{4,36}$/;
export const PAYPAL_SALE = /^[A-Z0-9]{8,40}$/;

export function unixDate(value: unknown): string | null {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0 || value > 4_102_444_800) return null;
  return new Date(value * 1000).toISOString();
}

export function providerTimestamp(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40 || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

export function paypalMinor(value: unknown, currency: BillingCurrency): number | null {
  const money = plainRecord(value);
  if (money?.currency_code !== currency || typeof money.value !== "string" || !/^\d{1,10}(?:\.\d{1,2})?$/.test(money.value)) return null;
  const [whole, fraction = ""] = money.value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function readPayPalSubscriptionCharge(value: unknown, terms: SubscriptionTerms, receipt: string, now: number): SubscriptionCharge | null {
  const payload = plainRecord(value);
  if (!Array.isArray(payload?.transactions)) return null;
  const tx = payload.transactions.map(plainRecord).find((entry) => entry?.id === receipt);
  const paidAt = providerTimestamp(tx?.time);
  if (tx?.status !== "COMPLETED" || !paidAt || Date.parse(paidAt) > now + 60_000
    || paypalMinor(plainRecord(tx.amount_with_breakdown)?.gross_amount, terms.currency) !== terms.amountMinor) return null;
  return { receipt, paidAt, paidThrough: prepaidEnd(terms.cycle, new Date(paidAt), "") };
}
