import { CYCLE_META, type CheckoutCycle } from "../contracts/checkout";
import { plainRecord, readQuoteInput } from "../contracts/input";
import type { ReversalReason } from "./reversal";
import { BILLING_PROVIDERS, type BillingCurrency, type BillingProvider } from "./types";

export const SANDBOX_TERM = "sandbox_prepaid";
export const SANDBOX_RECURRING = "sandbox_recurring";
export const ADMIN_GRANT = "admin_grant";
export function sandboxPlanState(state: string): boolean {
  return state === SANDBOX_TERM || state === SANDBOX_RECURRING;
}
export const PROVIDER_LABELS: Record<BillingProvider, string> = { stripe: "Stripe", razorpay: "Razorpay", paypal: "PayPal" };

export type PaymentReceipt = {
  id: string;
  provider: BillingProvider;
  cycle: CheckoutCycle;
  currency: BillingCurrency;
  amountMinor: number;
  createdAt: string;
  paidAt: string | null;
  reversal?: { at: string; reason: ReversalReason };
};

export function paymentAmount(amountMinor: number, currency: BillingCurrency): string {
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency", currency, currencyDisplay: "code",
  }).format(amountMinor / 100);
}

type Start = {
  action: "start";
  id: string;
  provider: BillingProvider;
  cycle: CheckoutCycle;
  code: string;
  expectedAmountMinor?: number;
};

export function checkoutId(value: unknown): value is string {
  return typeof value === "string" && /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value);
}

export function sandboxCheckout(value: unknown): Start | { action: "confirm"; id: string } | null {
  const body = plainRecord(value);
  if (!body || !checkoutId(body.id)) return null;
  if (body.action === "confirm") return { action: "confirm", id: body.id };
  const provider = BILLING_PROVIDERS.find((name) => name === body.provider);
  const quote = readQuoteInput(value);
  if (body.action !== "start" || !provider || !quote) return null;
  const expected = body.expectedAmountMinor;
  if (expected !== undefined && (typeof expected !== "number" || !Number.isSafeInteger(expected) || expected < 1)) return null;
  return {
    action: "start", id: body.id, provider, ...quote,
    ...(expected === undefined ? {} : { expectedAmountMinor: expected }),
  };
}

export function checkoutPrice(cycle: CheckoutCycle, amountMinor?: number): number {
  return amountMinor ?? CYCLE_META[cycle].amtNum * 100;
}

export function prepaidEnd(cycle: CheckoutCycle, now: Date, existing: string): string {
  const saved = Date.parse(existing);
  const start = new Date(Math.max(Number.isFinite(saved) ? saved : 0, now.getTime()));
  const day = start.getUTCDate();
  start.setUTCDate(1);
  start.setUTCMonth(start.getUTCMonth() + (cycle === "annual" ? 12 : 1));
  const nextMonth = new Date(start);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1, 0);
  start.setUTCDate(Math.min(day, nextMonth.getUTCDate()));
  return start.toISOString();
}

export function activePlan(plan: string, state: string, paidThrough: string, now: number, sandbox: boolean): string {
  return sandboxPlanState(state) && (!sandbox || !(Date.parse(paidThrough) > now)) ? "free" : plan;
}
